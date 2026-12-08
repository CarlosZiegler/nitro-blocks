#!/usr/bin/env python3
"""Encode the captured promo takes. Requires ffmpeg, Pillow, fonttools and Brotli."""
import argparse
import concurrent.futures
import json
from pathlib import Path
import statistics
import subprocess
import tempfile

from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from PIL import Image, ImageDraw, ImageFont, ImageOps

ROOT = Path(__file__).resolve().parents[2]
INTER = ROOT / "site/node_modules/@fontsource-variable/inter/files/inter-latin-opsz-normal.woff2"
PALETTE = {
    "dark": ("#151515", "#f9f9f9", "#ff894f"),
    "light": ("#f9f9f9", "#262626", "#e65316"),
}
MATTE = {"dark": "#090a0c", "light": "#f5f6f8"}


def command(*args):
    return subprocess.check_output(args, text=True)


def profile(source):
    raw = json.loads(command(
        "ffprobe", "-v", "error", "-select_streams", "v:0", "-show_frames", "-show_streams",
        "-show_entries", "stream=duration:frame=best_effort_timestamp_time", "-of", "json", source,
    ))
    times = [float(frame["best_effort_timestamp_time"]) for frame in raw["frames"]]
    intervals = [b - a for a, b in zip(times, times[1:]) if 0.009 < b - a < 0.05]
    fps = 60 if intervals and statistics.median(intervals) < 0.024 else 30
    return fps, float(raw["streams"][0]["duration"])


def inter_font(directory):
    font = TTFont(INTER)
    font = instantiateVariableFont(font, {"wght": 680, "opsz": 30})
    font.flavor = None
    target = directory / "inter.ttf"
    font.save(target)
    return target


def title_card(take, font_file, destination):
    paper, ink, accent = PALETTE[take["scheme"]]
    title = take["title"]
    canvas = Image.new("RGB", (1080, 1920), paper)
    draw = ImageDraw.Draw(canvas)
    size = 86
    while True:
        font = ImageFont.truetype(font_file, size)
        if draw.textlength(title, font) <= 928:
            break
        size -= 2
    draw.rounded_rectangle((518, 866, 562, 872), radius=3, fill=accent)
    draw.text((540, 956), title, anchor="mm", fill=ink, font=font)
    canvas.save(destination)


def ffmpeg(*args):
    subprocess.run(
        ["ffmpeg", "-hide_banner", "-loglevel", "error", "-nostdin", "-y", *args],
        check=True,
    )


def encode(take, source, output, scratch, font_file, edit):
    name = take["name"]
    fps, recorded = profile(source)
    if take["group"] != "Showcase":
        fps = 60
    start = edit.get("start", 0.08)
    length = min(edit.get("length", recorded), recorded - start)
    upper = 60 if take["group"] == "Showcase" else 15
    lower = 30 if take["group"] == "Showcase" else 6
    length = min(length, upper - 1)
    if length + 1 < lower:
        raise ValueError(f"{name}: capture is too short ({length + 1:.2f} seconds)")
    frames = int(length * fps)
    paper = edit.get("matte", MATTE[take["scheme"]]).replace("#", "0x")
    square_position = edit.get("square", 0.5)

    card = scratch / f"{name}-title.png"
    title_card(take, font_file, card)
    duration = None
    for suffix, height, geometry, card_crop in (
        ("", 1920, f"scale=-2:1920:flags=lanczos,pad=1080:1920:(ow-iw)/2:0:{paper}", ""),
        ("-square", 1080, f"scale=1080:-2:flags=lanczos,crop=1080:1080:0:'(ih-oh)*({square_position})'",
         ",crop=1080:1080:0:(ih-oh)/2"),
    ):
        graph = (
            f"[0:v]fps={fps},trim=end_frame={fps},setpts=PTS-STARTPTS{card_crop},"
            "scale=out_color_matrix=bt709,format=yuv420p,setsar=1[card];"
            f"[1:v]fps={fps}:round=near,trim=end_frame={frames},setpts=PTS-STARTPTS,{geometry},"
            "scale=out_color_matrix=bt709,format=yuv420p,setsar=1[footage];"
            "[card][footage]concat=n=2:v=1:a=0[v]"
        )
        target = output / f"{name}{suffix}.mp4"
        ffmpeg(
            "-filter_complex_threads", "2", "-loop", "1", "-framerate", str(fps), "-i", card,
            "-ss", str(start), "-t", f"{length + 0.1:.4f}", "-i", source,
            "-filter_complex", graph, "-map", "[v]", "-an",
            "-c:v", "libx264", "-threads", "4", "-crf", "17", "-preset", "veryfast",
            "-pix_fmt", "yuv420p", "-color_range", "tv", "-colorspace", "bt709",
            "-color_trc", "bt709", "-color_primaries", "bt709", "-movflags", "+faststart", target,
        )
        meta = json.loads(command(
            "ffprobe", "-v", "error", "-show_entries",
            "stream=codec_name,width,height,pix_fmt,avg_frame_rate,duration", "-of", "json", target,
        ))["streams"]
        video, = meta
        if (video["codec_name"], video["width"], video["height"], video["pix_fmt"], video["avg_frame_rate"]) != (
            "h264", 1080, height, "yuv420p", f"{fps}/1",
        ):
            raise ValueError(f"Unexpected output format for {target}: {video}")
        # Simctl's variable-rate recordings may end with a held frame in the MOV edit list.
        # Use the actual export length and require the square and vertical cuts to agree.
        actual = float(video["duration"])
        if not lower <= actual <= upper:
            raise ValueError(f"Unexpected duration for {target}: {actual:.2f} seconds")
        if duration is not None and actual != duration:
            raise ValueError(f"Square and vertical durations differ for {name}")
        duration = actual

    time = min(edit.get("poster", 2.5), duration - 0.5)
    ffmpeg("-ss", str(time), "-i", output / f"{name}.mp4", "-frames:v", "1",
           "-update", "1", output / f"{name}-poster.png")
    return duration, fps


def contact_sheet(items, output, font_file):
    columns = 5
    width, height, margin, gap, caption = 216, 384, 32, 24, 44
    rows = (len(items) + columns - 1) // columns
    canvas = Image.new("RGB", (
        margin * 2 + columns * width + (columns - 1) * gap,
        margin * 2 + rows * (height + caption) + (rows - 1) * gap,
    ), "#151515")
    draw = ImageDraw.Draw(canvas)
    font = ImageFont.truetype(font_file, 17)
    for index, (take, *_) in enumerate(items):
        x = margin + (index % columns) * (width + gap)
        y = margin + (index // columns) * (height + caption + gap)
        with Image.open(output / f"{take['name']}-poster.png") as poster:
            canvas.paste(ImageOps.contain(poster, (width, height), Image.Resampling.LANCZOS), (x, y))
        label = take["title"] + (" (light)" if take["scheme"] == "light" else "")
        size = 17
        while draw.textlength(label, font=font) > width:
            size -= 1
            font = ImageFont.truetype(font_file, size)
        draw.text((x, y + height + 12), label, font=font, fill="#f9f9f9")
        font = ImageFont.truetype(font_file, 17)
    canvas.save(output / "contact-sheet.png")


def write_index(items, output, issues):
    lines = [
        "# NitroUI promotional videos", "",
        "Recorded on an iPhone 17 Pro simulator with a Release build of the example app. "
        "Each take includes a one-second Inter title card and silent H.264 video in vertical and square formats.",
        "", "[Contact sheet](contact-sheet.png)",
    ]
    for group in ("Effects", "Charts", "Showcase"):
        lines.extend(["", f"## {group}", "",
                      "| Component | Duration | Files | What it shows |",
                      "| --- | ---: | --- | --- |"])
        for take, duration, fps in items:
            if take["group"] != group:
                continue
            name = take["name"]
            title = take["title"] + (" (light)" if take["scheme"] == "light" else "")
            files = f"[Vertical]({name}.mp4) · [Square]({name}-square.mp4) · [Poster]({name}-poster.png)"
            lines.append(f"| {title} | {duration:.2f} s · {fps} fps | {files} | {take['description']} |")
    lines.extend(["", "## Issues seen", "", issues.strip() or "None observed in the delivered takes.", ""])
    (output / "INDEX.md").write_text("\n".join(lines))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--raw", type=Path, action="append", required=True)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--edits", type=Path, default=Path(__file__).with_name("promo-edits.json"))
    parser.add_argument("--issues", type=Path, help="Markdown for the Issues seen section.")
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    edits = json.loads(args.edits.read_text())
    issues = args.issues.read_text() if args.issues else ""

    captures = {}
    for folder in args.raw:
        for take in json.loads((folder / "plan.json").read_text()):
            name = take["name"]
            if (folder / f"{name}.saved").exists():
                captures[name] = (take, folder / f"{name}.mov")
    if not captures:
        parser.error("No finalized takes were found in the capture directories.")
    with tempfile.TemporaryDirectory(prefix="nitro-promo-") as directory:
        scratch = Path(directory)
        font = inter_font(scratch)
        with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
            jobs = [
                (take, pool.submit(encode, take, source, args.out, scratch, font,
                                   {**take.get("post", {}), **edits.get(name, {})}))
                for name, (take, source) in captures.items()
            ]
            items = []
            for take, job in jobs:
                duration, fps = job.result()
                print(f"{take['name']}: {duration:.2f} s, {fps} fps", flush=True)
                items.append((take, duration, fps))
        contact_sheet(items, args.out, font)
        write_index(items, args.out, issues)


if __name__ == "__main__":
    main()
