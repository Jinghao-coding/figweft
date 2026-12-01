"""Inspect and edit the main text and tables of a DOCX while retaining the package."""

import argparse
import json
import os
import posixpath
import sys
import tempfile
from pathlib import Path
from zipfile import BadZipFile, ZipFile

from lxml import etree as ET

WML = {
    "http://schemas.openxmlformats.org/wordprocessingml/2006/main",
    "http://purl.oclc.org/ooxml/wordprocessingml/main",
}
SPACE = "{http://www.w3.org/XML/1998/namespace}space"


def parse(data):
    root = ET.fromstring(data, ET.XMLParser(resolve_entities=False, no_network=True))
    if root.getroottree().docinfo.doctype:
        raise ValueError("DOCX XML parts cannot contain a DTD")
    return root


class Document:
    def __init__(self, package):
        relations = parse(package.read("_rels/.rels"))
        rel = next((r for r in relations if r.get("Type", "").endswith("/officeDocument")), None)
        if rel is None or rel.get("TargetMode") == "External":
            raise ValueError("Expected a Word document part in the package")
        self.part = posixpath.normpath(rel.get("Target", "").lstrip("/"))
        self.root = parse(package.read(self.part))
        uri = ET.QName(self.root).namespace
        if uri not in WML or ET.QName(self.root).localname != "document":
            raise ValueError("Expected a WordprocessingML document")
        self.w = "{" + uri + "}"
        self.blocks = []
        self.locations = {}
        self.tables = 0
        self.after = {}
        self.styles = {}
        part_dir, filename = posixpath.split(self.part)
        rels_part = posixpath.join(part_dir, "_rels", filename + ".rels")
        if rels_part in package.namelist():
            for rel in parse(package.read(rels_part)):
                if rel.get("Type", "").endswith("/styles") and rel.get("TargetMode") != "External":
                    target = rel.get("Target", "")
                    path = posixpath.normpath(posixpath.join(part_dir, target)).lstrip("/")
                    for style in parse(package.read(path)).findall(self.w + "style"):
                        if style.get(self.w + "type") == "paragraph":
                            name = style.find(self.w + "name")
                            sid = style.get(self.w + "styleId")
                            self.styles[sid] = (
                                name.get(self.w + "val", sid) if name is not None else sid
                            )
                    break
        self.field_text = set()
        field_depth = 0
        body = self.root.find(self.w + "body")
        if body is None:
            raise ValueError("The document has no body")
        for node in body.iter():
            if node.tag == self.w + "fldChar":
                action = node.get(self.w + "fldCharType")
                if action == "begin":
                    field_depth += 1
                elif action == "end":
                    field_depth = max(0, field_depth - 1)
            elif field_depth and node.tag == self.w + "t":
                self.field_text.add(node)
        self._collect(body)

    def _collect(self, container, location=None):
        for node in container:
            if node.tag == self.w + "p":
                self.blocks.append(node)
                if location:
                    self.locations[node] = location
            elif node.tag == self.w + "tbl":
                self.tables += 1
                table = self.tables
                for row, tr in enumerate(node.findall(self.w + "tr"), 1):
                    for cell, tc in enumerate(tr.findall(self.w + "tc"), 1):
                        self._collect(tc, {"table": table, "row": row, "cell": cell})

    def content(self, p):
        """Return the visible text and writable ranges; keep field and link boundaries."""
        w = self.w
        pieces, spans = [], []
        offset = group = 0

        def append(text, node=None):
            nonlocal offset
            if text:
                if node is not None:
                    spans.append((offset, offset + len(text), node, group))
                pieces.append(text)
                offset += len(text)

        def read_run(run):
            nonlocal group
            for item in run:
                if item.tag == w + "t":
                    if item in self.field_text:
                        group += 1
                        append(item.text or "")
                    else:
                        append(item.text or "", item)
                elif item.tag != w + "rPr":
                    group += 1
                    markers = {
                        w + "tab": "\t",
                        w + "br": "\n",
                        w + "cr": "\n",
                        w + "noBreakHyphen": "\u2011",
                        w + "drawing": "\ufffc",
                        w + "pict": "\ufffc",
                        w + "object": "\ufffc",
                    }
                    append(markers.get(item.tag, ""))

        for obj in p:
            if obj.tag == w + "r":
                read_run(obj)
            elif obj.tag != w + "pPr":
                group += 1
                if obj.tag == w + "hyperlink":
                    for run in obj:
                        if run.tag == w + "r":
                            read_run(run)
                        else:
                            group += 1
                elif obj.tag not in (w + "del", w + "moveFrom"):
                    # Field results, tracked insertions and content controls are visible but protected.
                    if isinstance(obj.tag, str) and ET.QName(obj).namespace in WML:
                        for leaf in obj.iter(w + "t"):
                            append(leaf.text or "")
                    else:
                        append("\ufffc")
                group += 1
        return "".join(pieces), spans

    def inspect(self, offset=0, limit=100, include_styles=False):
        if type(offset) is not int or offset < 0 or type(limit) is not int or not 1 <= limit <= 500:
            raise ValueError("offset must be nonnegative and limit must be between 1 and 500")
        end = min(len(self.blocks), offset + limit)
        items = []
        for index in range(offset, end):
            p = self.blocks[index]
            text, _ = self.content(p)
            style = p.find(self.w + "pPr/" + self.w + "pStyle")
            item = {"paragraph": index + 1, "text": text}
            if style is not None:
                item["style"] = style.get(self.w + "val")
            if p in self.locations:
                item["table_cell"] = self.locations[p]
            items.append(item)
        result = {
            "paragraph_count": len(self.blocks),
            "table_count": self.tables,
            "paragraphs": items,
            "next_offset": end if end < len(self.blocks) else None,
        }
        if include_styles:
            result["paragraph_styles"] = self.styles
        return result

    def set_style(self, p, style):
        if not isinstance(style, str) or style not in self.styles:
            raise ValueError("Choose a paragraph style ID returned by inspect with include_styles")
        props = p.find(self.w + "pPr")
        if props is None:
            props = ET.Element(self.w + "pPr")
            p.insert(0, props)
        element = props.find(self.w + "pStyle")
        if element is None:
            element = ET.Element(self.w + "pStyle")
            props.insert(0, element)
        element.set(self.w + "val", style)

    def apply(self, edit):
        if not isinstance(edit, dict):
            raise TypeError("Expected an edit object")
        index = edit.get("paragraph")
        if type(index) is not int or not 1 <= index <= len(self.blocks):
            raise ValueError(f"Unknown body paragraph {index}")
        p = self.blocks[index - 1]
        kind = edit.get("type", "replace_text")
        if kind == "set_paragraph_style":
            self.set_style(p, edit.get("style"))
        elif kind == "insert_paragraph_after":
            text = edit.get("text")
            if not isinstance(text, str) or any(c in text for c in "\t\r\n"):
                raise ValueError("Supply the text for one new paragraph")
            added = ET.Element(self.w + "p")
            if "style" in edit:
                self.set_style(added, edit["style"])
            self.set_text(ET.SubElement(ET.SubElement(added, self.w + "r"), self.w + "t"), text)
            # All operations address the original inventory, even after earlier insertions.
            self.after.get(p, p).addnext(added)
            self.after[p] = added
        elif kind == "replace_text":
            self.replace(p, index, edit)
        else:
            raise ValueError(f"Unknown edit type {kind!r}")

    def replace(self, p, index, edit):
        old, new = edit.get("find"), edit.get("replacement")
        if not isinstance(old, str) or not old or not isinstance(new, str):
            raise ValueError("Each edit requires find text and a replacement string")
        if any(c in new for c in "\t\r\n"):
            raise ValueError("Use a single line of replacement text")
        text, spans = self.content(p)
        found = text.find(old)
        occurrence = edit.get("occurrence")
        if occurrence is not None:
            if type(occurrence) is not int or occurrence < 1:
                raise ValueError("occurrence is 1-based")
            for _ in range(occurrence - 1):
                if found < 0:
                    break
                found = text.find(old, found + len(old))
        elif found >= 0 and text.find(old, found + len(old)) >= 0:
            raise ValueError(f"Paragraph {index} contains the text more than once; specify occurrence")
        if found < 0:
            raise ValueError(f"The requested text was not found in paragraph {index}")
        end = found + len(old)
        selected = [(a, b, n, g) for a, b, n, g in spans if a < end and b > found]
        if (
            not selected
            or len({g for _, _, _, g in selected}) != 1
            or sum(min(b, end) - max(a, found) for a, b, _, _ in selected) != len(old)
        ):
            raise ValueError(f"Edit in paragraph {index} crosses a field, object or markup boundary")

        # Keep identical prefix/suffix characters in their original runs. New characters
        # inherit the first changed character's formatting; other runs keep their properties.
        prefix = 0
        while prefix < min(len(old), len(new)) and old[prefix] == new[prefix]:
            prefix += 1
        if prefix == len(old) == len(new):
            return
        suffix = 0
        while suffix < min(len(old), len(new)) - prefix and old[-1 - suffix] == new[-1 - suffix]:
            suffix += 1
        start, stop = found + prefix, end - suffix
        incoming = new[prefix : len(new) - suffix]
        if start == stop:
            item = next((s for s in selected if s[0] <= start < s[1]), selected[-1])
            a, _, node, _ = item
            value = node.text or ""
            self.set_text(node, value[: start - a] + incoming + value[start - a :])
            return
        for a, b, node, _ in selected:
            if a >= stop or b <= start:
                continue
            value = node.text or ""
            lo, hi = max(0, start - a), min(len(value), stop - a)
            self.set_text(node, value[:lo] + incoming + value[hi:])
            incoming = ""

    @staticmethod
    def set_text(node, value):
        node.text = value
        if value.startswith(" ") or value.endswith(" "):
            node.set(SPACE, "preserve")

    def save(self, package, output):
        output.parent.mkdir(parents=True, exist_ok=True)
        with tempfile.NamedTemporaryFile(dir=output.parent, delete=False) as tmp:
            staged = Path(tmp.name)
        try:
            with ZipFile(staged, "w") as out:
                out.comment = package.comment
                xml = ET.tostring(
                    self.root.getroottree(), encoding="UTF-8", xml_declaration=True, standalone=True
                )
                for item in package.infolist():
                    out.writestr(item, xml if item.filename == self.part else package.read(item))
            os.link(staged, output)
        finally:
            staged.unlink()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=("inspect", "edit"))
    action = parser.parse_args().action
    args = json.load(sys.stdin.buffer)
    src = Path(args["input_path"])
    if src.suffix.lower() != ".docx":
        raise ValueError("Choose a .docx input file")
    with ZipFile(src) as package:
        doc = Document(package)
        if action == "inspect":
            result = doc.inspect(
                args.get("offset", 0), args.get("limit", 100), args.get("include_styles", False)
            )
        else:
            output = Path(args["output_path"])
            if output.suffix.lower() != ".docx" or output.resolve() == src.resolve():
                raise ValueError("Choose a separate .docx output path")
            edits = args.get("edits")
            if not isinstance(edits, list) or not edits:
                raise ValueError("Supply at least one text edit")
            for n, edit in enumerate(edits, 1):
                try:
                    doc.apply(edit)
                except (ValueError, TypeError) as exc:
                    raise ValueError(f"Edit {n}: {exc}") from exc
            doc.save(package, output)
            result = {"output_path": str(output.resolve()), "edits_applied": len(edits)}
    print(json.dumps(result, ensure_ascii=True))


if __name__ == "__main__":
    try:
        main()
    except (ValueError, KeyError, TypeError, OSError, BadZipFile, ET.XMLSyntaxError) as exc:
        sys.exit(str(exc))
