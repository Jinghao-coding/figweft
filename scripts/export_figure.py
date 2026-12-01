#!/usr/bin/env python3
"""Export an editable draw.io or PowerPoint document as standalone Python source."""

import argparse
import ast
import base64
import json
import os
import re
import tempfile
import textwrap
import zlib
from pathlib import Path
from urllib.parse import unquote
from xml.dom import Node, minidom
from zipfile import ZIP_DEFLATED, ZipFile


GENERATED_HEADER = '''#!/usr/bin/env python3
"""Rebuild this figure with Python 3. Edit object attributes and text below."""
import argparse
from base64 import b64decode
from xml.sax.saxutils import escape, quoteattr
from zipfile import ZIP_DEFLATED, ZipFile


def element(tag, attributes, *children):
    attrs = "".join(" " + name + "=" + quoteattr(value) for name, value in attributes.items())
    if not children:
        return "<" + tag + attrs + "/>"
    return "<" + tag + attrs + ">" + "".join(children) + "</" + tag + ">"


'''

PRESENTATION_NS = "http://schemas.openxmlformats.org/presentationml/2006/main"
SHAPE_TAGS = {"sp", "grpSp", "pic", "graphicFrame", "cxnSp", "contentPart"}


def parse_xml(data):
    doc = minidom.parseString(data)
    if doc.doctype:
        raise ValueError("A figure must be a self-contained XML document without a DTD.")
    return doc


def open_drawio(data):
    doc = parse_xml(data)
    if doc.documentElement.tagName not in {"mxfile", "mxGraphModel"}:
        raise ValueError("Expected a draw.io mxfile or mxGraphModel.")
    for diagram in doc.getElementsByTagName("diagram"):
        if any(child.nodeType == Node.ELEMENT_NODE for child in diagram.childNodes):
            continue
        content = "".join(c.data for c in diagram.childNodes if c.nodeType in (Node.TEXT_NODE, Node.CDATA_SECTION_NODE)).strip()
        if not content:
            continue
        if not content.startswith("<"):
            content = unquote(zlib.decompress(base64.b64decode(content), -15).decode("utf-8"))
        model = parse_xml(content).documentElement
        if model.tagName != "mxGraphModel":
            raise ValueError("Expected an mxGraphModel on each diagram page.")
        while diagram.firstChild:
            diagram.removeChild(diagram.firstChild)
        diagram.appendChild(doc.importNode(model, True))
    if doc.documentElement.tagName == "mxfile":
        doc.documentElement.setAttribute("compressed", "false")
    return doc


def object_name(node):
    if node.tagName == "mxCell":
        return "cell_" + node.getAttribute("id")
    if node.namespaceURI == PRESENTATION_NS and node.localName in SHAPE_TAGS:
        for child in node.childNodes:
            if child.nodeType == Node.ELEMENT_NODE and child.localName.startswith("nv"):
                props = child.getElementsByTagNameNS(PRESENTATION_NS, "cNvPr")
                if props:
                    return props[0].getAttribute("name") or "shape_" + props[0].getAttribute("id")
        return node.localName
    return None


def xml_function(doc, function_name):
    definitions = []
    used_names = set()

    def emit(node):
        if node.nodeType == Node.TEXT_NODE:
            return "escape(" + repr(node.data) + ")"
        if node.nodeType != Node.ELEMENT_NODE:
            return repr(node.toxml())
        attrs = dict(node.attributes.items())
        children = [emit(child) for child in node.childNodes]
        start = "element(" + repr(node.tagName) + ", " + repr(attrs)
        body = start + (",\n" + ",\n".join(textwrap.indent(c, "    ") for c in children) + "\n" if children else "") + ")"
        name = object_name(node)
        if name is None:
            return body
        base = "obj_" + re.sub(r"[^A-Za-z0-9_]+", "_", name).strip("_")[:70]
        variable = base
        suffix = 2
        while variable in used_names:
            variable = f"{base}_{suffix}"
            suffix += 1
        used_names.add(variable)
        definitions.append(variable + " = " + body)
        return variable

    pieces = [emit(child) for child in doc.childNodes]
    result = " + ".join(pieces)
    code = "\n\n".join(definitions + ["return (" + result + ").encode('utf-8')"])
    return f"def {function_name}():\n" + textwrap.indent(code, "    ") + "\n\n", len(definitions)


def binary_part(data):
    encoded = base64.b64encode(data).decode("ascii")
    chunks = textwrap.wrap(encoded, width=96)
    return "b64decode(\n" + "\n".join("    " + repr(chunk) for chunk in chunks) + "\n)"


def export_source(source, output):
    suffix = source.suffix.lower()
    parts = [GENERATED_HEADER]
    count = 0
    if suffix == ".drawio":
        function, count = xml_function(open_drawio(source.read_bytes()), "diagram")
        parts.extend([function, 'def build(target):\n    with open(target, "xb") as out:\n        out.write(diagram())\n'])
    elif suffix == ".pptx":
        writes = []
        with ZipFile(source) as deck:
            if "ppt/presentation.xml" not in deck.namelist():
                raise ValueError("Expected a PowerPoint presentation package.")
            for entry in deck.infolist():
                name = entry.filename
                data = deck.read(entry)
                editable = re.fullmatch(r"ppt/(slides/slide|charts/chart)([0-9]+)\.xml", name)
                if editable:
                    fn = editable[1].split("/")[1] + "_" + editable[2]
                    function, objects = xml_function(parse_xml(data), fn)
                    parts.append(function)
                    count += objects
                    expression = fn + "()"
                else:
                    expression = binary_part(data)
                writes.append(f"out.writestr({name!r}, {expression})")
        parts.append('def build(target):\n    with ZipFile(target, "x", compression=ZIP_DEFLATED) as out:\n')
        parts.append(textwrap.indent("\n".join(writes), "        "))
    else:
        raise ValueError("Input must end in .drawio or .pptx.")
    parts.append('\n\nif __name__ == "__main__":\n    parser = argparse.ArgumentParser(description=__doc__)\n    parser.add_argument("output", help="New output file")\n    build(parser.parse_args().output)\n')
    script = "".join(parts)
    ast.parse(script)
    if output.suffix.lower() != ".py":
        raise ValueError("The source output must end in .py.")
    output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=output.parent, delete=False) as handle:
        temp = Path(handle.name)
    try:
        temp.write_text(script, encoding="utf-8")
        os.link(temp, output)
    finally:
        temp.unlink()
    return {"input_path": str(source), "output_path": str(output), "objects": count, "language": "python"}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    try:
        print(json.dumps(export_source(args.input, args.output), ensure_ascii=True))
    except Exception as exc:
        parser.exit(1, str(exc) + "\n")
