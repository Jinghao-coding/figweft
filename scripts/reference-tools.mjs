import { promises as fs } from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";
import { atomicWrite } from "./file-access.mjs";
import { pythonWith } from "./python-runtime.mjs";
import { runPythonJson } from "./source-export.mjs";

const imageScript = fileURLToPath(new URL("./reference_compare.py", import.meta.url));
const pptScript = fileURLToPath(new URL("./powerpoint-mac-bridge.py", import.meta.url));
const string = { type: "string", minLength: 1 };
const positive = { type: "integer", minimum: 1 };
const pixel = { type: "integer", minimum: 0 };
const point = { type: "object", additionalProperties: false, required: ["x", "y"], properties: { x: pixel, y: pixel } };
const box = { type: "object", additionalProperties: false, required: ["x", "y", "width", "height"],
  properties: { ...point.properties, width: positive, height: positive } };
const common = {
  input_path: string, reference_path: { ...string, description: "Original raster image. All coordinates are pixels, measured from the top left." },
  reference_box: { ...box, description: "Optional crop in the original image." },
  render_box: { ...box, description: "Matching crop in the rendered document. Region and sample coordinates stay in full render pixels." },
  fit_reference: { type: "boolean", default: false, description: "Resize the reference crop to match the render crop if their aspect ratios agree within 1%." },
  threshold: { ...pixel, maximum: 254, default: 12, description: "Count a pixel when any RGB channel differs by more than this amount." },
  page_id: { ...string, description: "Required for multi-page draw.io documents." },
  scale: { type: "number", minimum: 0.1, maximum: 8, default: 1, description: "draw.io export scale." },
  slide_index: { ...positive, description: "1-based slide index, required for .pptx." },
  width: { ...positive, maximum: 8192, default: 1920, description: "PPTX render width in pixels. Uses LibreOffice and Poppler." },
};

export const referenceTools = [
  {
    name: "drawio_compare_reference",
    description: "Compare a raster, saved .drawio page or .pptx slide against an original image. Report ranked differences and regional RGB errors. Optionally save a highlighted PNG to a new output_path.",
    inputSchema: { type: "object", additionalProperties: false, required: ["input_path", "reference_path"], properties: {
      ...common, output_path: string,
      regions: { type: "array", items: { ...box, properties: { ...box.properties, name: string } } },
    } },
  },
  {
    name: "drawio_correct_local",
    description: "Measure and correct one named native object in a saved .drawio or .pptx copy. Supply a region enclosing the full change with padding. Accept only a verified improvement with no changed pixels outside. Refuses to overwrite files.",
    inputSchema: { type: "object", additionalProperties: false, required: ["input_path", "reference_path", "output_path", "region", "mode"], properties: {
      ...common, output_path: string, region: box, mode: { type: "string", enum: ["position", "fill_color", "line_width"] },
      cell_id: string, shape_name: string, shape_id: positive,
      start: { ...point, description: "For line_width, sample an isolated shaft in render pixels, away from intersections." },
      end: point, radius: { type: "integer", minimum: 3, maximum: 64, default: 8 },
      max_shift_px: { ...positive, maximum: 256, default: 32 },
    } },
  },
];

function diagramPage(xml, pageId, inspectXml) {
  const report = inspectXml(xml);
  if (!report.valid) throw new Error(report.errors.join("\n"));
  const pages = report._pages;
  const matches = pages.filter(p => pageId === undefined || p.id === pageId);
  if (matches.length !== 1) throw new Error("Select a single existing draw.io page using page_id.");
  return { page: matches[0], index: pages.indexOf(matches[0]) };
}

function diagramPatch(page, id, proposal, scale) {
  const cell = page.cells.find(c => c.id === id);
  if (!cell || !(cell.vertex || cell.edge)) throw new Error("Select a native draw.io object using cell_id.");
  const patch = { id, page_id: page.id };
  const style = Object.fromEntries(cell.style.split(";").map(entry => entry.split("=")));
  const before = {};
  if (proposal.mode === "position") {
    if (!cell.vertex || cell.geometry.relative || page.cells.some(c =>
        c.parent === id || c.source === id || c.target === id || (c.id === cell.parent && c.vertex))) {
      throw new Error("Position correction requires a free top-level vertex without attached connectors.");
    }
    before.x = cell.geometry.x ?? 0;
    before.y = cell.geometry.y ?? 0;
    patch.x = before.x + proposal.dx_px / scale;
    patch.y = before.y + proposal.dy_px / scale;
  } else if (proposal.mode === "fill_color") {
    if (!cell.vertex || !/^#[0-9a-f]{6}$/i.test(style.fillColor) ||
        (style.gradientColor && style.gradientColor !== "none") ||
        [style.opacity, style.fillOpacity].some(n => n !== undefined && Number(n) !== 100)) {
      throw new Error("Fill correction requires an opaque RGB vertex fill.");
    }
    before.fillColor = style.fillColor;
    patch.style_updates = { fillColor: proposal.color };
  } else {
    if (!cell.edge) throw new Error("Line width correction requires a native draw.io edge.");
    before.strokeWidth = Number(style.strokeWidth ?? 1);
    patch.style_updates = { strokeWidth: proposal.calibrated_width ?? Number((proposal.width_px / scale).toFixed(3)) };
  }
  return { before, patch };
}

async function nativeRenderer(input, args, api) {
  const ext = path.extname(input).toLowerCase();
  if (ext === ".drawio") {
    const xml = await fs.readFile(input, "utf8");
    const { page, index } = diagramPage(xml, args.page_id, api.inspectXml);
    // PNG export defaults to page one. Newer Desktop releases number pages from 1.
    let pageIndex;
    if (index > 0) {
      const { version } = await api.drawioVersion();
      const match = version?.match(/(\d+)\.(\d+)\.(\d+)/);
      if (!match) throw new Error("Cannot determine the draw.io Desktop page numbering for this version.");
      const [major, minor, patch] = match.slice(1).map(Number);
      const oneBased = major > 27 || (major === 27 && (minor > 0 || patch >= 2));
      pageIndex = index + Number(oneBased);
    }
    const scale = args.scale ?? 1;
    if (!Number.isFinite(scale) || scale < .1 || scale > 8) throw new Error("Choose a draw.io scale from 0.1 to 8.");
    return async (output, proposal, candidate) => {
      let patch;
      if (proposal) {
        const edit = diagramPatch(page, args.cell_id, proposal, scale);
        const updated = api.patchDiagramXml(xml, [edit.patch]);
        await api.writeValidatedXml(candidate, updated, false);
        patch = { cell_id: args.cell_id, mode: proposal.mode, before: edit.before,
          after: edit.patch.style_updates ?? { x: edit.patch.x, y: edit.patch.y } };
      }
      await api.exportDiagram({ input_path: candidate ?? input, output_path: output, format: "png", page_index: pageIndex, scale });
      return { renderer: "draw.io", page_id: page.id, scale, ...(patch ? { patch } : {}) };
    };
  }
  if (ext !== ".pptx") return null;
  const { slide_index, shape_name, shape_id, width = 1920 } = args;
  if (!Number.isSafeInteger(slide_index) || slide_index < 1) throw new Error("Choose a 1-based slide_index.");
  if (!Number.isSafeInteger(width) || width < 1 || width > 8192) throw new Error("Choose a render width from 1 to 8192.");
  const python = await pythonWith("pptx", "PPTX rendering needs python-pptx.");
  return (output, proposal, candidate) => runPythonJson(pptScript, ["-"], python, JSON.stringify({
    action: "render_reference_copy", arguments: { input_path: input, output_path: output, candidate_path: candidate,
      slide_index, width, shape_name, shape_id, proposal },
  }));
}

// Estimate the renderer's local response using two actual widths. At most one
// additional render is useful for a diagonal or anti-aliased line.
function calibratedWidth({ patch, proposal, measured_width_px: measured, after, outside_changed_pixels }) {
  if (proposal.mode !== "line_width" || !measured || !after?.changed_pixels || outside_changed_pixels) return null;
  const first = patch.before?.strokeWidth ?? patch.before;
  const second = patch.after?.strokeWidth ?? patch.after;
  if (!(first > 0) || first === second || Math.abs(measured - proposal.before_px) < .1) return null;
  const fraction = (proposal.width_px - proposal.before_px) / (measured - proposal.before_px);
  if (!(fraction > 0 && fraction <= 2)) return null;
  const width = Number((first + fraction * (second - first)).toFixed(3));
  if (!(width > 0) || width === second || (patch.unit === "pt" && width > 50)) return null;
  return width;
}

export async function referenceTool(name, args, api) {
  const schema = referenceTools.find(tool => tool.name === name).inputSchema;
  const missing = schema.required.filter(key => args[key] == null);
  if (missing.length) throw new Error("Missing required fields: " + missing.join(", "));
  const correcting = name === "drawio_correct_local";
  const input = api.normalizeOutputPath(args.input_path, null);
  const original = api.normalizeOutputPath(args.reference_path, null);
  const ext = path.extname(input).toLowerCase();
  if (correcting) {
    if (![".drawio", ".pptx"].includes(ext)) throw new Error("Local correction needs an editable .drawio or .pptx source.");
    if (!schema.properties.mode.enum.includes(args.mode)) throw new Error("Choose position, fill_color or line_width.");
    if (ext === ".drawio" ? !args.cell_id : !(args.shape_name || Number.isSafeInteger(args.shape_id))) {
      throw new Error("Select a draw.io cell_id or PPTX shape_name/shape_id.");
    }
    if (ext === ".pptx" && args.shape_id !== undefined && !(Number.isSafeInteger(args.shape_id) && args.shape_id > 0)) {
      throw new Error("Choose a positive numeric shape_id.");
    }
    if (args.mode === "line_width" && (!args.start || !args.end)) throw new Error("Supply start and end along an isolated shaft.");
  }
  const output = args.output_path == null ? null : api.normalizeOutputPath(args.output_path, correcting ? ext : ".png");
  if (output && await fs.lstat(output).catch(error => { if (error.code !== "ENOENT") throw error; })) {
    throw new Error("Choose a new output_path. The selected file already exists.");
  }
  const python = await pythonWith("PIL", "Reference comparison needs Pillow.");
  const scratch = await fs.mkdtemp(path.join(os.tmpdir(), "figweft-reference-"));
  const tmp = file => path.join(scratch, file);
  try {
    // Render and validate the same snapshot even if another editor saves the document.
    const editable = [".drawio", ".pptx"].includes(ext);
    const source = editable ? tmp("source" + ext) : input;
    if (editable) await fs.copyFile(input, source);
    const render = await nativeRenderer(source, args, api);
    const baseline = render ? tmp("baseline.png") : input;
    const info = render ? await render(baseline) : { renderer: "raster" };
    const settings = Object.fromEntries(Object.keys(schema.properties).map(key => [key, args[key]]));
    const reference = correcting ? tmp("reference") : original;
    if (correcting) await fs.copyFile(original, reference);
    const evaluate = options => runPythonJson(imageScript, [], python, JSON.stringify({
      ...settings, input_path: baseline, reference_path: reference, ...options,
    }));
    const diff = !correcting && output ? tmp("difference.png") : undefined;
    const report = await evaluate({ diff_path: diff });
    if (!correcting) {
      if (diff) await atomicWrite(output, await fs.readFile(diff));
      return { ...info, ...report, output_path: output };
    }
    if (!report.proposal) return { ...info, ...report, output_path: null };
    let attempts = 0;
    async function attempt(proposal) {
      const stem = "candidate-" + (++attempts);
      const file = tmp(stem + ext);
      const preview = tmp(stem + ".png");
      const changed = await render(preview, proposal, file);
      const verified = await evaluate({ candidate_path: preview });
      return { file, result: { ...changed, proposal, ...verified } };
    }
    let best = await attempt(report.proposal);
    const width = calibratedWidth(best.result);
    if (width !== null) {
      const retry = await attempt({ ...report.proposal, calibrated_width: width });
      if (retry.result.accepted && (!best.result.accepted ||
          (retry.result.after.mean_absolute_error < best.result.after.mean_absolute_error &&
           retry.result.after.changed_pixels <= best.result.after.changed_pixels))) best = retry;
    }
    if (best.result.accepted) await atomicWrite(output, await fs.readFile(best.file));
    return { ...best.result, attempts, output_path: best.result.accepted ? output : null };
  } finally {
    await fs.rm(scratch, { recursive: true, force: true });
  }
}
