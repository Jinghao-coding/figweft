import path from "node:path";
import { fileURLToPath } from "node:url";
import { atomicWrite } from "./file-access.mjs";
import { pythonWith } from "./python-runtime.mjs";
import { runPythonJson } from "./source-export.mjs";
import { ink, muted, neutral, primary, retained, rule, secondary, white } from "./paper-graphics/palette.mjs";

const bridge = fileURLToPath(new URL("./powerpoint-mac-bridge.py", import.meta.url));
// Use the same visual roles and line conventions in all three formats.
const themes = {
  auto: {
    ink, arrow: neutral.color, back: secondary.color,
    input: [white, muted, ink],
    inner: [neutral.fill, muted, ink],
    branch: [primary.fill, primary.color, primary.color],
    output: [retained.fill, retained.color, retained.color],
    header: [white, rule, ink],
  },
  mono: {
    ink: "#202020", arrow: "#393939", back: "#484848",
    input: ["#FFFFFF", "#575757", "#111111"],
    inner: ["#F1F1F1", "#575757", "#111111"],
    branch: ["#333333", "#202020", "#FFFFFF"],
    output: ["#DDDDDD", "#494949", "#111111"],
    header: ["#EEEEEE", "#CCCCCC", "#141414"],
  },
};

function colors([fill, stroke, text]) { return { fill, stroke, text }; }

function styleLayout(layout, theme) {
  const palette = themes[theme];
  const { ink, arrow, back } = palette;
  const nodes = layout.nodes.map(node => {
    const outputs = new Set(layout.edges.filter(e => e.source === node.id).map(e => e.target));
    const inputs = new Set(layout.edges.filter(e => e.target === node.id).map(e => e.source));
    const role = outputs.size > 1 ? "branch" : !outputs.size ? "output" : !inputs.size ? "input" : "inner";
    const radius = role === "input" || role === "output" ? 15 : 7;
    return { ...node, role, radius, ...colors(palette[role]) };
  });
  const edges = layout.edges.map(edge => ({
    ...edge, color: edge.feedback ? back : arrow, text: edge.feedback ? back : ink,
  }));
  const header = layout.header && { ...layout.header, ...colors(palette.header) };
  return { ...layout, nodes, edges, ink, arrow, back, header };
}

function svg(title, { width, height, nodes, edges, arrow, back, header }, escape) {
  const marker = (name, color) => `<marker id="${name}" markerUnits="userSpaceOnUse" markerWidth="10" markerHeight="10" refX="9.5" refY="5" orient="auto"><path d="M0 0 L10 5 L0 10 Z" fill="${color}"/></marker>`;
  const xml = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="Arial, Helvetica, sans-serif">`,
    `  <title>${escape(title.replace(/[\p{Cc}\p{Cs}\uFFFE\uFFFF]/gu, " "))}</title>`,
    `  <desc>Architecture with ${nodes.length} components and ${edges.length} directed flows. The data-evidence attributes identify source passages.</desc>`,
    `  <defs>${marker("arrow", arrow)}${marker("back", back)}</defs>`,
    `  <rect width="100%" height="100%" fill="#FFFFFF"/>`,
  ];
  function text(box, font, spacing, color, weight) {
    const center = box.x + box.width / 2;
    const top = box.y + (box.height - (box.lines.length - 1) * spacing) / 2;
    box.lines.forEach((line, index) => {
      const y = +(top + index * spacing + font * 0.34).toFixed(2);
      xml.push(`    <text x="${center}" y="${y}" text-anchor="middle" font-size="${font}" font-weight="${weight}" fill="${color}">${escape(line)}</text>`);
    });
  }
  if (header) {
    xml.push('  <g id="condition">', `    <rect x="${header.x}" y="${header.y}" width="${header.width}" height="${header.height}" rx="6" fill="${header.fill}" stroke="${header.stroke}"/>`);
    text(header, 14, 18, header.text, 700);
    xml.push("  </g>");
  }
  edges.forEach((edge, i) => {
    const path = edge.points.map(({ x, y }) => x + " " + y).join(" L");
    xml.push(`  <g id="flow-${i + 1}" data-source="${edge.source}" data-target="${edge.target}" data-evidence="${edge.evidence.join(" ")}">`,
      `    <path d="M${path}" stroke="${edge.color}" stroke-width="2" fill="none" stroke-linejoin="round"${edge.feedback ? ' stroke-dasharray="7 4"' : ''} marker-end="url(#${edge.feedback ? "back" : "arrow"})"/>`, "  </g>");
  });
  for (const node of nodes) {
    xml.push(`  <g id="node-${node.id}" data-evidence="${node.evidence.join(" ")}">`,
      `    <rect x="${node.x}" y="${node.y}" width="${node.width}" height="${node.height}" rx="${node.radius}" fill="${node.fill}" stroke="${node.stroke}" stroke-width="1.6"/>`);
    text(node, 17, 22, node.text, 700);
    xml.push("  </g>");
  }
  edges.forEach(({ labelBox: box, text: color }, i) => {
    if (!box) return;
    xml.push(`  <g id="label-${i + 1}">`,
      `    <rect x="${box.x}" y="${box.y}" width="${box.width}" height="${box.height}" fill="#FFFFFF"/>`);
    text(box, 13, 17, color, 400);
    xml.push("  </g>");
  });
  return [...xml, "</svg>", ""].join("\n");
}

function drawio({ width, height, nodes, edges, header }) {
  const boxes = new Map(nodes.map(n => [n.id, n]));
  const type = "html=0;align=center;verticalAlign=middle;fontFamily=Arial;spacing=0;";
  const vertices = nodes.map(n => ({
    id: "node-" + n.id, label: n.lines.join("\n"), x: n.x, y: n.y, width: n.width, height: n.height,
    style: `rounded=1;absoluteArcSize=1;arcSize=${2 * n.radius};` + type,
    fill_color: n.fill, stroke_color: n.stroke, stroke_width: 1.6, font_size: 17, font_style: 1, font_color: n.text,
  }));
  if (header) vertices.push({
    id: "condition", label: header.lines.join("\n"), x: header.x, y: header.y, width: header.width, height: header.height,
    style: "rounded=1;absoluteArcSize=1;arcSize=12;" + type, font_size: 14, font_style: 1,
    fill_color: header.fill, stroke_color: header.stroke, font_color: header.text,
  });
  const connections = edges.map(({ source, target, points, labelBox: box, color, text, feedback }, i) => {
    const a = boxes.get(source), b = boxes.get(target);
    const start = points[0], end = points.at(-1);
    if (box) vertices.push({
      id: "label-" + (i + 1), label: box.lines.join("\n"), x: box.x, y: box.y, width: box.width, height: box.height,
      style: "text;strokeColor=none;fillColor=#FFFFFF;" + type, font_size: 13, font_color: text,
    });
    return {
      id: "flow-" + (i + 1), source: "node-" + source, target: "node-" + target,
      style: "noEdgeStyle=1;rounded=0;html=0;exitPerimeter=0;entryPerimeter=0;endSize=7;endFill=1;",
      exit_x: (start.x - a.x) / a.width, exit_y: (start.y - a.y) / a.height,
      entry_x: (end.x - b.x) / b.width, entry_y: (end.y - b.y) / b.height,
      waypoints: points.slice(1, -1), end_arrow: "block", color, dashed: Boolean(feedback), width: 2,
    };
  });
  return { canvas: { width, height, grid: false, background: "#FFFFFF" }, page_name: "Architecture", vertices, edges: connections };
}

async function presentation(layout) {
  const python = await pythonWith("pptx", "PPTX generation requires python-pptx.");
  const result = await runPythonJson(bridge, ["-"], python, JSON.stringify({ action: "paper_presentation", arguments: layout }));
  return Buffer.from(result.pptx, "base64");
}

export async function renderArchitecture(output, title, layout, api, theme = "auto") {
  const model = styleLayout(layout, theme);
  const extension = path.extname(output).toLowerCase();
  if (extension === ".drawio") {
    const xml = await api.buildDiagram(drawio(model), { includeTitle: false });
    return api.writeValidatedXml(output, xml, false);
  }
  const data = extension === ".pptx" ? await presentation(model) : svg(title, model, api.xmlEscape);
  await atomicWrite(output, data);
  return { output_path: output, bytes: Buffer.byteLength(data) };
}
