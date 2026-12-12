"""Document-level evidence for inspection of saved PPTX files."""
import math
from types import SimpleNamespace

from pptx.enum.shapes import MSO_SHAPE_TYPE
from pptx.oxml.ns import qn
from pptx.oxml.xmlchemy import OxmlElement
from pptx.util import Emu

_RASTER_TAG = "{urn:figweft:drawingml:v1}raster"


def declare_raster(shape, declaration):
    """Store only provenance that cannot be recovered from the native picture."""
    props = shape._element.nvPicPr.cNvPr
    extensions = props.find(qn("a:extLst"))
    if extensions is None:
        extensions = OxmlElement("a:extLst")
        props.append(extensions)
    extension = OxmlElement("a:ext")
    extension.set("uri", "{ED4AE5D3-57B3-48D2-8287-6E062F7F4A86}")
    marker = extension.makeelement(_RASTER_TAG, nsmap={"fw": "urn:figweft:drawingml:v1"})
    for key in ("raster_reason", "decomposition_note"):
        marker.set(key, declaration[key])
    marker.set("source_is_tightly_cropped", "1" if declaration["source_is_tightly_cropped"] else "0")
    extension.append(marker)
    extensions.append(extension)


def raster_declaration(shape):
    marker = shape._element.nvPicPr.cNvPr.find(qn("a:extLst") + "/*/" + _RASTER_TAG)
    if marker is None:
        return None
    return {
        "atomic_raster_unit": True, "contains_reconstructable_content": False,
        "raster_reason": marker.get("raster_reason", ""),
        "decomposition_note": marker.get("decomposition_note", ""),
        "source_is_tightly_cropped": marker.get("source_is_tightly_cropped") == "1",
        "crop": {side: getattr(shape, "crop_" + side) for side in ("left", "right", "top", "bottom")},
    }


def straight(shape):
    if shape._element.tag != qn("p:cxnSp"):
        return False
    preset = shape._element.spPr.find(qn("a:prstGeom"))
    return preset is not None and preset.get("prst") in ("line", "straightConnector1")


def slide_bounds(shape, to_slide):
    """Convert a group's local coordinates to an axis-aligned box on the slide."""
    if shape._element.getparent().tag != qn("p:grpSp"):
        return shape
    points = [to_slide((x, y), shape._element)
              for x in (shape.left, shape.left + shape.width)
              for y in (shape.top, shape.top + shape.height)]
    xs, ys = zip(*points)
    return SimpleNamespace(left=Emu(min(xs)), top=Emu(min(ys)), width=Emu(max(xs) - min(xs)),
                           height=Emu(max(ys) - min(ys)), shape_id=shape.shape_id,
                           shape_type=shape.shape_type, name=shape.name)


class Findings:
    """Count the full audit, retaining bounded examples with hard failures first."""
    def __init__(self, limit):
        self.limit = limit
        self.hard = []
        self.warnings = []
        self.failures = self.warning_count = 0

    def append(self, item):
        if item["severity"] == "hard":
            self.failures += 1
            bucket = self.hard
        else:
            self.warning_count += 1
            bucket = self.warnings
        if len(bucket) < self.limit:
            bucket.append(item)

    def report(self):
        return {
            "findings": (self.hard + self.warnings)[:self.limit],
            "findings_truncated": self.failures + self.warning_count > self.limit,
            "hard_failure_count": self.failures, "warning_count": self.warning_count,
            "passed_deterministic_gate": self.failures == 0,
        }


def _segment_intersects_rect(x1: float, y1: float, x2: float, y2: float, shape, inset: float) -> bool:
    margin = max(0.0, inset)
    if shape.width.pt <= 2 * margin or shape.height.pt <= 2 * margin:
        margin = 0.0
    left, right = shape.left.pt + margin, shape.left.pt + shape.width.pt - margin
    top, bottom = shape.top.pt + margin, shape.top.pt + shape.height.pt - margin
    if (left < x1 < right and top < y1 < bottom) or (left < x2 < right and top < y2 < bottom):
        return True
    dx, dy = x2 - x1, y2 - y1
    p = (-dx, dx, -dy, dy)
    q = (x1 - left, right - x1, y1 - top, bottom - y1)
    minimum, maximum = 0.0, 1.0
    for direction, distance in zip(p, q):
        if abs(direction) < 1e-9:
            if distance < 0:
                return False
            continue
        ratio = distance / direction
        if direction < 0:
            minimum = max(minimum, ratio)
        else:
            maximum = min(maximum, ratio)
        if minimum > maximum:
            return False
    return maximum - minimum > 1e-6


def _strict_segment_crossing(first: tuple[float, float, float, float], second: tuple[float, float, float, float], clearance: float) -> tuple[float, float] | None:
    ax1, ay1, ax2, ay2 = first
    bx1, by1, bx2, by2 = second
    adx, ady, bdx, bdy = ax2 - ax1, ay2 - ay1, bx2 - bx1, by2 - by1
    denominator = adx * bdy - ady * bdx
    if abs(denominator) < 1e-9:
        return None
    cx, cy = bx1 - ax1, by1 - ay1
    a_ratio = (cx * bdy - cy * bdx) / denominator
    b_ratio = (cx * ady - cy * adx) / denominator
    if not 1e-6 < a_ratio < 1 - 1e-6 or not 1e-6 < b_ratio < 1 - 1e-6:
        return None
    a_length, b_length = math.hypot(adx, ady), math.hypot(bdx, bdy)
    endpoint_distance = min(a_ratio * a_length, (1 - a_ratio) * a_length, b_ratio * b_length, (1 - b_ratio) * b_length)
    if endpoint_distance <= clearance:
        return None
    return ax1 + a_ratio * adx, ay1 + a_ratio * ady


def _is_route_obstacle(shape, slide_area: float) -> bool:
    if shape.shape_type in (MSO_SHAPE_TYPE.LINE, MSO_SHAPE_TYPE.GROUP) or shape.width.pt <= 2 or shape.height.pt <= 2:
        return False
    name_tokens = shape.name.lower().replace("-", "_").split("_")
    if any(token in {"panel", "background", "bg", "container", "region", "frame"} for token in name_tokens):
        return False
    return (shape.width * shape.height) / slide_area < 0.18
