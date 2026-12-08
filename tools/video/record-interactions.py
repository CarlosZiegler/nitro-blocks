"""Record portrait tours from an installed example app on a specific iOS simulator.

Usage: python3 tools/video/record-interactions.py UDID OUTPUT_DIR [slug ...]
Requires Bun, simctl, ffmpeg and ffprobe. Re-run a slug to replace its clip.
"""
import argparse
import os
import json
import shutil
import signal
import subprocess
import sys
import tempfile
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
BUNDLE = os.environ.get("NITROUI_APP_ID", "com.example.nitroui")
SHOWCASE = "showcase"
PIXEL_FORMAT = "yuv420p"
MAX_BYTES = 1_500_000


def sim(*args, **kwargs):
    return subprocess.run(["xcrun", "simctl", *args], check=True, timeout=100, **kwargs)


def marker_window(path):
    fps = 20
    # The system keyboard may cover the lower part of the end marker.
    frames = subprocess.check_output([
        "ffmpeg", "-v", "error", "-i", path, "-vf",
        f"fps={fps},crop=iw:ih/4:0:ih/4,scale=1:1",
        "-f", "rawvideo", "-pix_fmt", "rgb24", "-",
    ])
    runs = []
    start = None
    for i in range(len(frames) // 3 + 1):
        rgb = frames[i * 3:i * 3 + 3]
        marked = len(rgb) == 3 and rgb[0] > 200 and rgb[1] < 75 and rgb[2] > 200
        if marked and start is None:
            start = i
        if not marked and start is not None:
            runs.append((start, i))
            start = None
    if len(runs) != 2:
        raise ValueError(f"Expected two tour markers, found {len(runs)}")
    return runs[0][1] / fps + 0.12, runs[1][0] / fps - 0.15


def wait_for_tour(status, timeout):
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        if status.exists():
            result = status.read_text()
            if result == "complete":
                return
            if result != "pending":
                raise RuntimeError(result)
        time.sleep(0.18)
    raise TimeoutError("Tour did not finish")


def capture(device, slug, item, raw):
    container = sim("get_app_container", device, BUNDLE, "data", capture_output=True, text=True)
    status = Path(container.stdout.strip()) / "Documents/example-tour-status.txt"
    status.unlink(missing_ok=True)
    tour = "fernway" if slug == SHOWCASE else "interaction"
    args = ["-exampleTour", tour, "-exampleRoute", slug, "-exampleScheme", "light", "-exampleGlass", "on"]
    if item.get("section"):
        args.extend(["-exampleSection", item["section"]])

    recorder = subprocess.Popen(
        ["xcrun", "simctl", "io", device, "recordVideo", "--force", "--codec=h264", raw],
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    )
    try:
        time.sleep(0.65)
        sim("launch", "--terminate-running-process", device, BUNDLE, *args, stdout=subprocess.DEVNULL)
        wait_for_tour(status, 75 if slug == SHOWCASE else 25)
        time.sleep(0.45)
    finally:
        if recorder.poll() is None:
            recorder.send_signal(signal.SIGINT)
        try:
            recorder.wait(timeout=20)
        except subprocess.TimeoutExpired:
            recorder.kill()
            recorder.wait()
            raise


def record(device, folder, slug, item, scratch):
    raw = scratch / "screen.mov"
    capture(device, slug, item, raw)
    start, end = marker_window(raw)
    low, high = (30, 45) if slug == SHOWCASE else (4, 8)
    duration = end - start
    if not low <= duration <= high:
        raise ValueError(f"Recorded {duration:.2f} seconds, expected {low}–{high}")

    video = scratch / f"{slug}.mp4"
    poster = scratch / f"{slug}.jpg"
    rate = min(1400, int(11000 / duration))
    subprocess.run([
        "ffmpeg", "-v", "error", "-y", "-ss", str(start), "-i", raw, "-t", str(duration),
        "-vf", "fps=30,scale=590:-2:flags=lanczos", "-an", "-c:v", "libx264", "-preset", "fast",
        "-crf", "23", "-maxrate", f"{rate}k", "-bufsize", f"{rate}k", "-pix_fmt", PIXEL_FORMAT,
        "-movflags", "+faststart", video,
    ], check=True)
    subprocess.run([
        "ffmpeg", "-v", "error", "-y", "-ss", str(min(2.2, duration / 2)), "-i", video,
        "-frames:v", "1", "-q:v", "3", poster,
    ], check=True)
    seconds = float(subprocess.check_output([
        "ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", video,
    ], text=True))
    size = video.stat().st_size
    if size > MAX_BYTES or not low <= seconds <= high:
        raise ValueError(f"Export outside limits: {seconds}s, {size} bytes")

    for path in (video, poster):
        # Stage beside the final path to support output folders on other volumes.
        staged = folder / f".{path.name}.tmp"
        try:
            shutil.copyfile(path, staged)
            staged.replace(folder / path.name)
        finally:
            staged.unlink(missing_ok=True)
    return {
        "slug": slug, "file": video.name, "poster": poster.name, "seconds": round(seconds, 3),
        "bytes": size, "description": item["description"],
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("device")
    parser.add_argument("folder", type=Path)
    parser.add_argument("slugs", nargs="*")
    args = parser.parse_args()
    items = json.loads(subprocess.check_output([
        "bun", "-e", 'import {interactions} from "./apps/example/src/tour/interactions";'
        'console.log(JSON.stringify(interactions))',
    ], cwd=ROOT, text=True))
    items[SHOWCASE] = {
        "description": "Explore Fernway, review spending, filter activity, enter an amount and manage a card."
    }
    unknown = set(args.slugs) - items.keys()
    if unknown:
        parser.error(f"Unknown slug(s): {', '.join(sorted(unknown))}")

    args.folder.mkdir(parents=True, exist_ok=True)
    manifest = args.folder / "manifest.json"
    records = {r["slug"]: r for r in json.loads(manifest.read_text())} if manifest.exists() else {}
    errors = []
    with tempfile.TemporaryDirectory(prefix="nitroui-interactions-") as work:
        for slug in args.slugs or items:
            try:
                entry = record(args.device, args.folder, slug, items[slug], Path(work))
                records[slug] = entry
                staged = manifest.with_suffix(".tmp")
                ordered = sorted(records.values(), key=lambda row: row["slug"])
                staged.write_text(json.dumps(ordered, indent=2) + "\n")
                staged.replace(manifest)
                print(slug, entry["seconds"], entry["bytes"], flush=True)
            except (OSError, ValueError, RuntimeError, subprocess.SubprocessError) as error:
                errors.append(slug)
                print(f"{slug} failed: {error}", file=sys.stderr, flush=True)
    if errors:
        raise SystemExit("Unrecorded: " + ", ".join(errors))


if __name__ == "__main__":
    main()
