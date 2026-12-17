"""Compare aligned figures in render pixels and measure one local correction."""
import json
import math
import sys
from statistics import median

from PIL import Image, ImageChops, ImageOps, ImageStat

from measure_stroke import measure


def load_image(path):
    with Image.open(path) as source:
        rgba = ImageOps.exif_transpose(source).convert("RGBA")
        rgb = Image.new("RGB", rgba.size, "white")
        rgb.paste(rgba, mask=rgba.getchannel("A"))
        return rgb


def rect(box):
    x, y, right, bottom = box
    return dict(x=x, y=y, width=right - x, height=bottom - y)


def bounds(value, frame):
    x, y, w, h = (value[k] for k in ("x", "y", "width", "height"))
    if (not all(type(n) is int for n in (x, y, w, h)) or w <= 0 or h <= 0 or
            x < frame[0] or y < frame[1] or x + w > frame[2] or y + h > frame[3]):
        raise ValueError(f"Region must have integer pixel bounds inside {rect(frame)}.")
    return x, y, x + w, y + h


def relative(box, frame):
    return box[0] - frame[0], box[1] - frame[1], box[2] - frame[0], box[3] - frame[1]


def offset(box, origin):
    return rect((box[0] + origin[0], box[1] + origin[1], box[2] + origin[0], box[3] + origin[1]))


def aligned(reference, render, args):
    ref = (0, 0, *reference.size)
    canvas = (0, 0, *render.size)
    if "reference_box" in args:
        ref = bounds(args["reference_box"], ref)
        reference = reference.crop(ref)
    if "render_box" in args:
        canvas = bounds(args["render_box"], canvas)
        render = render.crop(canvas)
    if reference.size != render.size:
        if not args.get("fit_reference"):
            raise ValueError(f"Reference {reference.size} and render {render.size} differ. "
                             "Select matching crops or set fit_reference=true for the same aspect ratio.")
        expected_height = reference.height * render.width / reference.width
        if abs(expected_height - render.height) > max(1, .01 * render.height):
            raise ValueError("Aspect ratios differ. Use reference_box and render_box to align the same content.")
        reference = reference.resize(render.size, Image.Resampling.LANCZOS)
    return reference, render, ref, canvas


def channel_max(delta):
    r, g, b = delta.split()
    return ImageChops.lighter(ImageChops.lighter(r, g), b)


def metrics(delta, mask, origin):
    count = mask.histogram()[255]
    n = mask.width * mask.height
    box = mask.getbbox()
    error = sum(ImageStat.Stat(delta).sum)
    return dict(pixels=n, changed_pixels=count, changed_ratio=round(count / n, 8),
                mean_absolute_error=round(error / (3 * n), 8),
                changed_box=offset(box, origin) if box else None)


def hotspots(mask, origin, step=24):
    """Cluster neighboring occupied tiles. Count the pixels in each cluster only."""
    cells = {}
    for y in range(0, mask.height, step):
        for x in range(0, mask.width, step):
            block = mask.crop((x, y, min(x + step, mask.width), min(y + step, mask.height)))
            box = block.getbbox()
            if box:
                cells[x, y] = offset(box, (x, y)), block.histogram()[255]
    groups = []
    while cells:
        pending = [next(iter(cells))]
        left, top, right, bottom, total = mask.width, mask.height, 0, 0, 0
        while pending:
            key = pending.pop()
            if key not in cells:
                continue
            box, count = cells.pop(key)
            total += count
            left, top = min(left, box["x"]), min(top, box["y"])
            right = max(right, box["x"] + box["width"])
            bottom = max(bottom, box["y"] + box["height"])
            x, y = key
            pending.extend((x + dx, y + dy) for dx in (-step, 0, step) for dy in (-step, 0, step)
                           if (x + dx, y + dy) in cells)
        groups.append(dict(box=offset((left, top, right, bottom), origin), changed_pixels=total))
    groups.sort(key=lambda item: -item["changed_pixels"])
    return dict(hotspots=groups[:12], hotspot_count=len(groups))


def compare(reference, render, canvas, args):
    threshold = args.get("threshold", 12)
    if type(threshold) is not int or not 0 <= threshold <= 254:
        raise ValueError("threshold must be an integer between 0 and 254.")
    delta = ImageChops.difference(reference, render)
    mask = channel_max(delta).point(lambda c: 255 if c > threshold else 0)
    report = metrics(delta, mask, canvas)
    regions = []
    for region in args.get("regions", []):
        box = bounds(region, canvas)
        crop = relative(box, canvas)
        regions.append(dict(name=region.get("name"), box=rect(box),
                            **metrics(delta.crop(crop), mask.crop(crop), box)))
    if args.get("diff_path"):
        # A review overlay only. Native documents never receive any raster content.
        background = ImageOps.grayscale(render).point(lambda c: 152 + .4 * c).convert("RGB")
        background.paste("#D81B49", mask=mask)
        background.save(args["diff_path"], "PNG")
    return dict(threshold=threshold, **report, regions=regions, **hotspots(mask, canvas))


def foreground(image):
    w, h = image.size
    corners = [image.getpixel((x, y)) for x in (0, w - 1) for y in (0, h - 1)]
    bg = tuple(round(median(c)) for c in zip(*corners, strict=True))
    contrast = channel_max(ImageChops.difference(image, Image.new("RGB", image.size, bg)))
    mask = contrast.point(lambda p: 255 if p > 22 else 0)
    box = mask.getbbox()
    if not box or box[0] == 0 or box[1] == 0 or box[2] == w or box[3] == h:
        raise ValueError("Isolate one object with clear background on every side in both images.")
    return box, mask


def stroke_width(image, region, args):
    def local(point):
        return {"x": point["x"] - region[0], "y": point["y"] - region[1]}
    scan = measure(image, local(args["start"]), local(args["end"]), args.get("radius", 8))
    return scan["width_px"]


def propose(reference, render, region, args):
    mode = args["mode"]
    if mode == "line_width":
        desired = stroke_width(reference, region, args)
        current = stroke_width(render, region, args)
        if desired is None or current is None:
            raise ValueError("No isolated shaft detected in both images. Check the sample and radius.")
        return dict(mode=mode, width_px=desired, before_px=current) if current != desired else None
    target, target_mask = foreground(reference)
    current, current_mask = foreground(render)
    if any(abs((target[i + 2] - target[i]) - (current[i + 2] - current[i])) > 2 for i in (0, 1)):
        raise ValueError("Object dimensions differ. Check alignment and crop before correcting one property.")
    if mode == "position":
        dx, dy = (round((target[i] + target[i + 2] - current[i] - current[i + 2]) / 2) for i in (0, 1))
        limit = args.get("max_shift_px", 32)
        if type(limit) is not int or not 1 <= limit <= 256 or math.hypot(dx, dy) > limit:
            raise ValueError(f"Measured displacement ({dx}, {dy}) exceeds the allowed max_shift_px (1..256).")
        shifted = ImageChops.offset(current_mask, dx, dy)
        overlap = ImageChops.darker(shifted, target_mask).histogram()[255]
        if overlap < .8 * max(current_mask.histogram()[255], target_mask.histogram()[255]):
            raise ValueError("The two foreground silhouettes do not match closely enough for translation.")
        return dict(mode=mode, dx_px=dx, dy_px=dy) if dx or dy else None
    if mode == "fill_color":
        def dominant(img, mask):
            quantized = img.quantize(colors=32, dither=Image.Dither.NONE)
            hist = quantized.histogram(mask=mask)
            index = hist.index(max(hist))
            if max(hist) < .55 * sum(hist) or sum(hist) < img.width * img.height * .05:
                raise ValueError("Select a region with a dominant solid foreground fill.")
            rgb = quantized.getpalette()[index * 3:index * 3 + 3]
            return "#%02X%02X%02X" % tuple(rgb)
        desired, previous = dominant(reference, target_mask), dominant(render, current_mask)
        return dict(mode=mode, color=desired, before_color=previous) if desired != previous else None
    raise ValueError("Choose position, fill_color or line_width.")


def evaluate(args):
    reference = load_image(args["reference_path"])
    source = load_image(args["input_path"])
    expected, current, ref, canvas = aligned(reference, source, args)
    frame = dict(reference_box=rect(ref), render_box=rect(canvas),
                 render_size=dict(width=source.width, height=source.height))
    if "mode" not in args:
        return dict(**frame, **compare(expected, current, canvas, args))
    region = bounds(args["region"], canvas)
    crop = relative(region, canvas)
    expected, current = expected.crop(crop), current.crop(crop)
    options = {"threshold": args.get("threshold", 12)}
    before = compare(expected, current, region, options)
    result = dict(**frame, region=rect(region), before=before, accepted=False)
    if "candidate_path" not in args:
        if before["changed_pixels"] == 0:
            return dict(**result, reason="already_within_threshold")
        suggestion = propose(expected, current, region, args)
        if not suggestion:
            return dict(**result, reason="no_measurable_change")
        return dict(**result, proposal=suggestion)
    candidate = load_image(args["candidate_path"])
    if candidate.size != source.size:
        return dict(**result, reason="canvas_size_changed")
    outside = ImageChops.difference(candidate, source)
    outside.paste((0, 0, 0), region)
    result["outside_changed_pixels"] = source.width * source.height - channel_max(outside).histogram()[0]
    updated = candidate.crop(region)
    shaft_improved = True
    if args["mode"] == "line_width":
        desired = stroke_width(expected, region, args)
        current_width = stroke_width(current, region, args)
        measured = stroke_width(updated, region, args)
        result["measured_width_px"] = measured
        shaft_improved = measured is not None and abs(measured - desired) < abs(current_width - desired)
    after = compare(expected, updated, region, options)
    result["after"] = after
    if result["outside_changed_pixels"]:
        result["reason"] = "changed_outside_region"
    elif not shaft_improved:
        result["reason"] = "shaft_not_improved"
    elif (after["mean_absolute_error"] >= before["mean_absolute_error"] or
          after["changed_pixels"] > before["changed_pixels"]):
        result["reason"] = "no_improvement"
    else:
        result.update(accepted=True, reason="improved")
    return result


if __name__ == "__main__":
    try:
        print(json.dumps(evaluate(json.loads(sys.stdin.buffer.read()))))
    except (ValueError, KeyError, TypeError, OSError, Image.DecompressionBombError) as exc:
        sys.exit(str(exc))
