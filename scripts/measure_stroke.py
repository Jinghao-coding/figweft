"""Measure one isolated raster stroke along the supplied image coordinates."""
import json
import math
import sys
from statistics import median


def measure(image, start, end, radius):
    from PIL import Image

    x, y = start["x"], start["y"]
    dx, dy = end["x"] - x, end["y"] - y
    length = math.hypot(dx, dy)
    if length < 3 or not 3 <= radius <= 64:
        raise ValueError("Select at least three pixels along one shaft and a scan radius from 3 to 64.")
    nx, ny = -dy / length, dx / length
    for px, py in ((x, y), (x + dx, y + dy)):
        for offset in (-radius, radius):
            if not (0 <= px + offset * nx < image.width and 0 <= py + offset * ny < image.height):
                raise ValueError("The perpendicular scan extends beyond the image.")
    count = min(2048, round(length) + 1)
    step_x, step_y = dx / (count - 1), dy / (count - 1)
    # Pillow samples output pixel centers. Align their centers with the caller's source pixels.
    matrix = (step_x, nx, x + .5 - .5 * step_x - (radius + .5) * nx,
              step_y, ny, y + .5 - .5 * step_y - (radius + .5) * ny)
    strip = image.transform((count, radius * 2 + 1), Image.Transform.AFFINE, matrix, Image.Resampling.BILINEAR)
    profiles = []
    for column in range(count):
        pixels = [strip.getpixel((column, row)) for row in range(strip.height)]
        background = [median((pixels[0][c], pixels[-1][c])) for c in range(3)]
        contrast = [math.dist(pixel, background) for pixel in pixels]
        peak = max(range(radius - 2, radius + 3), key=contrast.__getitem__)
        profiles.append((contrast, peak, pixels[peak]))
    strengths = sorted(contrast[peak] for contrast, peak, _ in profiles)
    reference = strengths[round(.9 * (count - 1))]
    empty = {"detected": False, "samples": count, "width_px": None}
    if reference < 18:
        return empty
    half = reference / 2
    widths, colors, occupied = [], [], []
    for contrast, peak, color in profiles:
        hit = contrast[peak] >= half
        occupied.append(hit)
        if not hit:
            continue
        lo = hi = peak
        while lo > 0 and contrast[lo - 1] >= half:
            lo -= 1
        while hi + 1 < len(contrast) and contrast[hi + 1] >= half:
            hi += 1
        if lo == 0 or hi + 1 == len(contrast):
            continue
        left = lo - (contrast[lo] - half) / (contrast[lo] - contrast[lo - 1])
        right = hi + (contrast[hi] - half) / (contrast[hi] - contrast[hi + 1])
        widths.append(right - left)
        colors.append(color)
    if len(widths) < 3:
        return empty
    rgb = tuple(round(median(col[channel] for col in colors)) for channel in range(3))
    runs = sum(value and (not i or not occupied[i - 1]) for i, value in enumerate(occupied))
    return {"detected": True, "samples": count, "width_px": round(median(widths), 2),
            "color_estimate": "#%02X%02X%02X" % rgb, "ink_coverage": round(sum(occupied) / count, 3),
            "ink_runs": runs, "pattern": "interrupted" if runs >= 2 and sum(occupied) < count * .92 else "continuous"}


if __name__ == "__main__":
    try:
        from PIL import Image, ImageOps
        args = json.loads(sys.argv[1])
        with Image.open(args["input_path"]) as source:
            rgba = ImageOps.exif_transpose(source).convert("RGBA")
            white = Image.new("RGBA", rgba.size, "white")
            white.alpha_composite(rgba)
            print(json.dumps(measure(white.convert("RGB"), args["start"], args["end"], args.get("radius", 8))))
    except ImportError:
        sys.exit("Reference stroke measurement needs Python with Pillow. Set FIGWEFT_PYTHON to that interpreter.")
    except (ValueError, OSError, KeyError, TypeError) as exc:
        sys.exit(str(exc))
