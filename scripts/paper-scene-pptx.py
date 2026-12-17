"""Embed an architecture as one SVG picture with an Office-compatible PNG preview."""
import base64
from functools import lru_cache
from io import BytesIO
import json
import math
import re
import sys
import unicodedata

try:
    from lxml import etree
    from PIL import Image, ImageDraw, ImageFont
    from pptx import Presentation
    from pptx.opc.constants import RELATIONSHIP_TYPE as RT
    from pptx.opc.package import Part
    from pptx.opc.packuri import PackURI
    from pptx.oxml.ns import qn
except ImportError as exc:
    sys.exit(f"Layered PPTX requires python-pptx with Pillow and lxml ({exc}).")

SVG = "{http://www.w3.org/2000/svg}"
ANCHOR = {"start": "ls", "end": "rs", "middle": "ms"}


def cjk(text):
    return any(unicodedata.east_asian_width(c) in ("W", "F") for c in text)


@lru_cache(maxsize=64)
def font(size, bold, chinese, subscript=False):
    # Pillow searches system font directories for a matching file name.
    if chinese:
        names = ["msyhbd.ttc", "STHeiti Medium.ttc", "NotoSansCJK-Bold.ttc"] if bold else []
        names += ["msyh.ttc", "STHeiti Light.ttc", "NotoSansCJK-Regular.ttc", "wqy-zenhei.ttc",
                  "Arial Unicode.ttf", "simsun.ttc"]
    else:
        names = ["Arial Bold.ttf", "arialbd.ttf", "LiberationSans-Bold.ttf", "DejaVuSans-Bold.ttf"] if bold else []
        names += ["Arial.ttf", "arial.ttf", "LiberationSans-Regular.ttf", "DejaVuSans.ttf"]
        if subscript:
            names = ["DejaVuSans.ttf", "SFNS.ttf", "segoeui.ttf", "Arial Unicode.ttf"] + names
    for name in names:
        try:
            # Choose the Simplified Chinese face in system font collections.
            index = 1 if name.startswith("STHeiti") else 2 if name.startswith("NotoSansCJK") else 0
            return ImageFont.truetype(name, size, index=index)
        except OSError:
            continue
    raise ValueError("Install Noto Sans CJK to render CJK labels." if chinese else
                     "Install Arial, Liberation Sans or DejaVu Sans to render labels.")


def arrows(s):
    points = s["points"]
    size = max(10, 7 + math.ceil(s["sw"]) * 2)
    pairs = [(points[-2], points[-1])] if s["arrow"] in ("both", "end") else []
    if s["arrow"] == "both":
        pairs.append((points[1], points[0]))
    for a, b in pairs:
        angle = math.atan2(b[1] - a[1], b[0] - a[0])
        dx, dy = size * math.cos(angle) / 12, size * math.sin(angle) / 12
        yield [(b[0] + x*dx - y*dy, b[1] + x*dy + y*dx) for x, y in [(1, 0), (-11, 5), (-11, -5)]]


def segments(points, dash):
    if not dash:
        yield points
        return
    index, remaining = 0, dash[0]
    for (x, y), (u, v) in zip(points, points[1:]):
        length = math.hypot(u - x, v - y)
        pos = 0
        while pos < length:
            end = min(length, pos + remaining)
            if index % 2 == 0:
                yield [(x + (u-x)*t/length, y + (v-y)*t/length) for t in [pos, end]]
            remaining -= end - pos
            pos = end
            if remaining < 1e-6:
                index = (index + 1) % len(dash)
                remaining = dash[index]


def preview(scene):
    # Both vector and fallback use the same absolute scene coordinates.
    w, h = scene["width"], scene["height"]
    scale = 3840 / max(w, h)
    image = Image.new("RGB", (round(w * scale), round(h * scale)), "white")
    draw = ImageDraw.Draw(image)
    for group in scene["groups"]:
        for s in group["shapes"]:
            kind = s["kind"]
            ink = s.get("stroke")
            ink = None if ink == "none" else ink
            fill = None if s.get("fill") == "none" else s.get("fill")
            sw = max(1, round(s.get("sw", 1) * scale))
            if kind == "text":
                face = font(round(s["size"] * scale), s["bold"], cjk(s["value"]),
                            any("\u2070" <= c <= "\u209f" for c in s["value"]))
                pos = s["x"] * scale, (s["y"] + s["size"]*0.34) * scale
                draw.text(pos, s["value"], font=face, fill=fill, anchor=ANCHOR[s["align"]])
            elif kind in ("rect", "ellipse"):
                x, y = s["x"], s["y"]
                extra = sw / 2 if ink else 0  # Pillow strokes inward, SVG centers the stroke.
                box = (x * scale - extra, y * scale - extra,
                       (x + s["w"]) * scale + extra, (y + s["h"]) * scale + extra)
                if kind == "ellipse":
                    draw.ellipse(box, fill=fill, outline=ink, width=sw)
                else:
                    draw.rounded_rectangle(box, radius=s["r"] * scale, fill=fill, outline=ink, width=sw)
            elif kind in ("line", "polygon"):
                points = [(x * scale, y * scale) for x, y in s["points"]]
                if kind == "polygon":
                    draw.polygon(points, fill=fill, outline=ink, width=sw)
                    continue
                dash = [float(n) * scale for n in s["dash"].split()]
                if any(n <= 0 for n in dash):
                    raise ValueError("Dash lengths must be positive.")
                for segment in segments(points, dash):
                    draw.line(segment, fill=ink, width=sw, joint="curve")
                for triangle in arrows(s):
                    draw.polygon([(x * scale, y * scale) for x, y in triangle], fill=ink)
            else:
                raise ValueError(f"Unsupported architecture shape {kind}.")
    if image.convert("L").getextrema()[0] == 255:
        raise ValueError("The scene produced an empty slide.")
    png = BytesIO()
    image.thumbnail((2560, 2560), Image.Resampling.LANCZOS)
    image.save(png, format="PNG")
    return png


def office_svg(scene):
    root = etree.fromstring(scene["svg"].encode("utf-8"))
    # Some slide renderers ignore auto-start-reverse and flip the first arrow.
    # Emit the two endpoints explicitly, using the same geometry as the PNG.
    lines = (s for group in scene["groups"] for s in group["shapes"] if s["kind"] == "line")
    for line, s in zip(root.findall(f".//{SVG}polyline"), lines):
        line.attrib.pop("marker-start", None)
        line.attrib.pop("marker-end", None)
        for triangle in arrows(s):
            points = " ".join(f"{x:.2f},{y:.2f}" for x, y in triangle)
            line.addnext(etree.Element(SVG + "polygon", points=points, fill=s["stroke"]))

    # A viewer without CJK fonts can accept an SVG yet drop all Chinese glyphs.
    # Pack the ink of those labels into compound vector paths. Pillow supplies
    # the font rasterizer already used for the PNG, without a second font engine.
    for t in root.findall(f".//{SVG}text"):
        if not t.text or not cjk(t.text):
            continue
        scale = 4
        face = font(round(float(t.get("font-size")) * scale), t.get("font-weight") == "700", True)
        anchor = ANCHOR[t.get("text-anchor")]
        mask, (left, top) = face.getmask2(t.text, mode="1", anchor=anchor)
        x = float(t.get("x")) + left / scale
        y = float(t.get("y")) + top / scale
        width, height = mask.size
        ink = bytes(mask)
        path, active = [], {}
        # Merge repeated horizontal runs into a single rectangle per stroke.
        for row in range(height + 1):
            spans = {run.span() for run in re.finditer(b"[^\0]+", ink[row * width:(row+1) * width])}
            for start, end in sorted(active.keys() - spans):
                y0 = active.pop((start, end))
                path.append(f"M{start} {y0}h{end-start}v{row-y0}h{start-end}Z")
            for span in spans:
                active.setdefault(span, row)
        replacement = etree.Element(SVG + "path", d="".join(path),
                                    transform=f"translate({x} {y}) scale({1/scale})", fill=t.get("fill"))
        etree.SubElement(replacement, SVG + "title").text = t.text
        t.getparent().replace(t, replacement)
    return etree.tostring(root, encoding="utf-8")


def presentation(scene):
    deck = Presentation()
    scale = 12192000 / max(scene["width"], scene["height"])
    deck.slide_width = round(scene["width"] * scale)
    deck.slide_height = round(scene["height"] * scale)
    deck.core_properties.author = "FigWeft"
    deck.core_properties.title = scene["title"][:255]
    slide = deck.slides.add_slide(deck.slide_layouts[6])
    picture = slide.shapes.add_picture(preview(scene), 0, 0, deck.slide_width, deck.slide_height)
    picture.name = scene["title"][:255]
    picture._element.nvPicPr.cNvPr.set("descr", scene["description"])
    svg = Part(PackURI("/ppt/media/architecture.svg"), "image/svg+xml",
               deck.part.package, office_svg(scene))
    rid = slide.part.relate_to(svg, RT.IMAGE)
    extensions = etree.SubElement(picture._element.blipFill.blip, qn("a:extLst"))
    ext = etree.SubElement(extensions, qn("a:ext"), uri="{96DAC541-7B7A-43D3-8B79-37D633B846F1}")
    ns = "http://schemas.microsoft.com/office/drawing/2016/SVG/main"
    etree.SubElement(ext, f"{{{ns}}}svgBlip", nsmap={"asvg": ns}).set(qn("r:embed"), rid)
    output = BytesIO()
    deck.save(output)
    return output.getvalue()


if __name__ == "__main__":
    try:
        data = presentation(json.load(sys.stdin.buffer))
        print(json.dumps({"pptx": base64.b64encode(data).decode("ascii")}))
    except (ValueError, KeyError, OSError) as exc:
        sys.exit(f"Cannot render layered PPTX: {exc}")
