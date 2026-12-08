#!/usr/bin/env python3
"""Compose a polished 1080p video from a raw simulator recording of an example-app tour.

The tour shows a magenta marker frame at its start and end. This script finds both markers,
keeps the recording between them, frames the phone on a branded background, overlays the
tour script's chapter and caption text with fades, adds a title card, an end card and a
progress line, and encodes H.264 (yuv420p, faststart).

Usage: compose.py --raw raw.mov --script tour.json --out out.mp4 --title T --subtitle S
       [--mark mark.png] [--fps 30] [--marker-seconds 0.5]
Requires ffmpeg/ffprobe and Pillow. Paths are passed as arguments; nothing is read from cwd.
"""
import argparse
import json
import subprocess
import sys
from PIL import Image, ImageDraw, ImageFilter, ImageFont

W, H = 1920, 1080
BG_TOP, BG_BOTTOM = (22, 16, 12), (30, 22, 17)
EMBER = (255, 122, 51)
INK = (245, 241, 234)
MUTED = (179, 163, 150)
SANS = "/System/Library/Fonts/SFNS.ttf"
SERIF = "/System/Library/Fonts/NewYork.ttf"
PHONE_H = 960
TITLE_SECONDS, END_SECONDS, CROSSFADE = 2.4, 2.6, 0.5
CARD_ZOOM = 0.04
FADE = 0.3
START_TRIM, END_TRIM = 0.1, 0.3


def font(path, size, weight=None):
    face = ImageFont.truetype(path, size)
    if weight is not None:
        try:
            face.set_variation_by_axes([weight])
        except (OSError, ValueError):
            pass
    return face


def probe_size(path):
    out = subprocess.check_output([
        "ffprobe", "-v", "error", "-select_streams", "v:0",
        "-show_entries", "stream=width,height", "-of", "csv=p=0", path,
    ]).decode().strip().split(",")
    return int(out[0]), int(out[1])


def find_markers(raw, fps, marker_seconds):
    """Return (start, end) seconds of the content between the first and last magenta runs."""
    w, h = 8, 16
    proc = subprocess.Popen([
        "ffmpeg", "-v", "error", "-i", raw, "-vf", f"fps={fps},scale={w}:{h}",
        "-f", "rawvideo", "-pix_fmt", "rgb24", "-",
    ], stdout=subprocess.PIPE)
    flags = []
    size = w * h * 3
    while True:
        chunk = proc.stdout.read(size)
        if len(chunk) < size:
            break
        pixels = [chunk[i:i + 3] for i in range(0, size, 3)]
        magenta = sum(1 for r, g, b in pixels if r > 200 and g < 80 and b > 200)
        flags.append(magenta > len(pixels) * 0.8)
    proc.wait()
    runs, start = [], None
    for index, flag in enumerate(flags + [False]):
        if flag and start is None:
            start = index
        elif not flag and start is not None:
            runs.append((start, index))
            start = None
    if len(runs) < 2:
        sys.exit(f"expected two marker runs, found {len(runs)}")
    # The recorder catches the marker mid-draw for a few frames on each side: trim a short margin
    # (0.1 s after the start marker, 0.3 s before the end marker) so no tinted frame remains.
    return runs[0][1] / fps + START_TRIM, runs[-1][0] / fps - END_TRIM


def step_seconds(step, marker_seconds):
    kind = step["type"]
    if kind == "marker":
        return marker_seconds
    if kind in ("wait", "scroll", "scrollTop"):
        return step["seconds"]
    if kind in ("open", "back", "tab"):
        return step.get("seconds", 1.2)
    return step.get("seconds", 1.5)


def caption_windows(script, marker_seconds, total):
    """Chapter/caption windows on the content timeline (0 = end of the first marker).

    The app's timers drift slightly from the script, so script time is scaled to the recorded
    length between the markers (including the trim margins of `find_markers`).
    """
    steps = script[1:-1]
    scripted = sum(step_seconds(step, marker_seconds) for step in steps) or 1
    scale = (total + START_TRIM + END_TRIM) / scripted
    t, windows = 0.0, []
    for step in steps:
        if step.get("caption") or step.get("chapter"):
            at = max(0.0, t * scale - START_TRIM)
            if windows:
                windows[-1]["end"] = at
            windows.append({"start": at, "end": total, "caption": step.get("caption", ""),
                            "chapter": step.get("chapter", "")})
        t += step_seconds(step, marker_seconds)
    return windows


def background():
    image = Image.new("RGB", (W, H))
    draw = ImageDraw.Draw(image)
    for y in range(H):
        f = y / (H - 1)
        draw.line([(0, y), (W, y)], fill=tuple(int(a + (b - a) * f) for a, b in zip(BG_TOP, BG_BOTTOM)))
    glow = Image.new("L", (W, H), 0)
    ImageDraw.Draw(glow).ellipse([W * 0.42, H * 0.05, W * 0.98, H * 1.05], fill=70)
    glow = glow.filter(ImageFilter.GaussianBlur(160))
    ember = Image.new("RGB", (W, H), (120, 48, 14))
    return Image.composite(ember, image, glow)


def rounded_mask(size, radius):
    mask = Image.new("L", size, 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, size[0] - 1, size[1] - 1], radius, fill=255)
    return mask


def wrap(text, face, width, draw):
    words, lines, line = text.split(), [], ""
    for word in words:
        trial = f"{line} {word}".strip()
        if draw.textlength(trial, font=face) <= width or not line:
            line = trial
        else:
            lines.append(line)
            line = word
    if line:
        lines.append(line)
    return lines


def caption_layer(chapter, caption):
    layer = Image.new("RGBA", (760, 520), (0, 0, 0, 0))
    draw = ImageDraw.Draw(layer)
    y = 0
    if chapter:
        face = font(SANS, 26, 650)
        draw.text((0, y), chapter.upper(), font=face, fill=EMBER + (255,))
        y += 50
    face = font(SERIF, 62, 560)
    for line in wrap(caption, face, 740, draw):
        draw.text((0, y), line, font=face, fill=INK + (255,))
        y += 76
    return layer


def with_alpha(layer, factor):
    if factor >= 0.999:
        return layer
    faded = layer.copy()
    faded.putalpha(layer.getchannel("A").point(lambda v: int(v * factor)))
    return faded


def card(title, subtitle, mark):
    image = background().convert("RGBA")
    draw = ImageDraw.Draw(image)
    y = H // 2 - 150
    if mark is not None:
        logo = mark.copy()
        logo.thumbnail((148, 148))
        image.alpha_composite(logo, ((W - logo.width) // 2, y - 40))
        y += logo.height
    face = font(SERIF, 92, 600)
    width = draw.textlength(title, font=face)
    draw.text(((W - width) / 2, y), title, font=face, fill=INK)
    face = font(SANS, 34, 450)
    width = draw.textlength(subtitle, font=face)
    draw.text(((W - width) / 2, y + 124), subtitle, font=face, fill=MUTED)
    return image.convert("RGB")


def card_frames(image, seconds, fps):
    """Yields a card with its text fading in and a slow push-in, so cards never sit still."""
    count = int(seconds * fps)
    plain = background().convert("RGB")
    for i in range(count):
        progress = i / max(1, count - 1)
        scale = 1 + CARD_ZOOM * progress
        w, h = round(W / scale), round(H / scale)
        left, top = (W - w) // 2, (H - h) // 2
        zoomed = image.crop((left, top, left + w, top + h)).resize((W, H), Image.LANCZOS)
        reveal = min(1, i / (0.5 * fps))
        yield zoomed if reveal >= 1 else Image.blend(plain, zoomed, reveal)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--raw", required=True)
    parser.add_argument("--script", required=True)
    parser.add_argument("--out", required=True)
    parser.add_argument("--title", required=True)
    parser.add_argument("--subtitle", required=True)
    parser.add_argument("--end-title", default="nitroui.zietec.dev")
    parser.add_argument("--mark")
    parser.add_argument("--fps", type=int, default=30)
    parser.add_argument("--marker-seconds", type=float, default=0.5)
    parser.add_argument("--no-cards", action="store_true")
    args = parser.parse_args()

    script = json.load(open(args.script))
    start, end = find_markers(args.raw, args.fps, args.marker_seconds)
    total = end - start
    windows = caption_windows(script, args.marker_seconds, total)
    print(f"content {start:.2f}s → {end:.2f}s ({total:.1f}s), {len(windows)} captions", file=sys.stderr)

    raw_w, raw_h = probe_size(args.raw)
    phone_w = round(PHONE_H * raw_w / raw_h / 2) * 2
    phone_x, phone_y = 1080, (H - PHONE_H) // 2
    radius = int(phone_w * 0.135)
    base = background()
    bezel = 12
    shadow = Image.new("L", (W, H), 0)
    ImageDraw.Draw(shadow).rounded_rectangle(
        [phone_x - bezel, phone_y - bezel + 18, phone_x + phone_w + bezel, phone_y + PHONE_H + bezel + 18],
        radius + bezel, fill=150)
    base.paste((0, 0, 0), (0, 0), shadow.filter(ImageFilter.GaussianBlur(36)))
    ImageDraw.Draw(base).rounded_rectangle(
        [phone_x - bezel, phone_y - bezel, phone_x + phone_w + bezel, phone_y + PHONE_H + bezel],
        radius + bezel, fill=(10, 8, 7), outline=(70, 58, 50), width=2)
    screen_mask = rounded_mask((phone_w, PHONE_H), radius)
    layers = [dict(w, layer=caption_layer(w["chapter"], w["caption"])) for w in windows]
    mark = Image.open(args.mark).convert("RGBA") if args.mark else None
    title = None if args.no_cards else card(args.title, args.subtitle, mark)
    ending = None if args.no_cards else card(args.title, args.end_title, mark)

    encoder = subprocess.Popen([
        "ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}",
        "-r", str(args.fps), "-i", "-", "-c:v", "libx264", "-preset", "slow", "-crf", "21",
        "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-profile:v", "high", args.out,
    ], stdin=subprocess.PIPE)
    decoder = subprocess.Popen([
        "ffmpeg", "-v", "error", "-ss", f"{start:.3f}", "-t", f"{total:.3f}", "-i", args.raw,
        "-vf", f"fps={args.fps},scale={phone_w}:{PHONE_H}:flags=lanczos",
        "-f", "rawvideo", "-pix_fmt", "rgb24", "-",
    ], stdout=subprocess.PIPE)

    def emit(frame):
        encoder.stdin.write(frame.tobytes())

    frame_bytes = phone_w * PHONE_H * 3
    first = last = None
    index = 0
    while True:
        chunk = decoder.stdout.read(frame_bytes)
        if len(chunk) < frame_bytes:
            break
        t = index / args.fps
        screen = Image.frombytes("RGB", (phone_w, PHONE_H), chunk)
        frame = base.copy()
        frame.paste(screen, (phone_x, phone_y), screen_mask)
        frame = frame.convert("RGBA")
        for window in layers:
            if window["start"] - FADE <= t <= window["end"]:
                fade_in = min(1, (t - window["start"] + FADE) / FADE)
                fade_out = min(1, (window["end"] - t) / FADE)
                frame.alpha_composite(with_alpha(window["layer"], max(0, min(fade_in, fade_out))), (170, 400))
        progress = int(W * t / total)
        ImageDraw.Draw(frame).rectangle([0, H - 4, progress, H], fill=EMBER + (255,))
        frame = frame.convert("RGB")
        if first is None:
            first = frame
            if title is not None:
                for held in card_frames(title, TITLE_SECONDS, args.fps):
                    emit(held)
                for i in range(int(CROSSFADE * args.fps)):
                    emit(Image.blend(held, frame, i / (CROSSFADE * args.fps)))
        emit(frame)
        last = frame
        index += 1
    decoder.wait()
    if ending is not None and last is not None:
        frames = card_frames(ending, END_SECONDS, args.fps)
        opening = next(frames)
        for i in range(int(CROSSFADE * args.fps)):
            emit(Image.blend(last, opening, i / (CROSSFADE * args.fps)))
        for held in frames:
            emit(held)
    encoder.stdin.close()
    encoder.wait()
    print(f"wrote {args.out} ({index} content frames)", file=sys.stderr)


if __name__ == "__main__":
    main()
