import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { promisify } from "node:util";
import { createInterface } from "node:readline";
import { promises as fs } from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { resolveDrawioExecutable } from "../scripts/drawio-path.mjs";

// Opt-in: launches and closes only a new isolated draw.io test profile.
// Kept out of npm test because a desktop app is not available on every CI host.
if (!process.argv.includes("--run")) {
  console.log("Pass --run to verify paced/batched drawing in an isolated visible draw.io desktop session.");
  process.exit(0);
}
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const output = await fs.mkdtemp(path.join(os.tmpdir(), "drawio-performance-"));
// Empty fixture bypasses the first-run welcome dialog; every actual drawing
// object is still created live by the tested graph API operations below.
const blankPath = path.join(await fs.realpath(output), "empty-fixture.drawio");
const blankRoot = '<mxCell id="0"/><mxCell id="1" parent="0"/>';
const otherCell = '<mxCell id="other-node" value="Keep this label" vertex="1" parent="1"><mxGeometry x="20" y="20" width="70" height="30" as="geometry"/></mxCell>';
await fs.writeFile(blankPath, `<mxfile><diagram id="perf" name="Performance verification"><mxGraphModel><root>${blankRoot}</root></mxGraphModel></diagram><diagram id="other-page" name="Appendix"><mxGraphModel><root>${blankRoot}${otherCell}</root></mxGraphModel></diagram></mxfile>`);
const port = await new Promise((resolve, reject) => {
  const server = net.createServer();
  server.once("error", reject);
  server.listen(0, "127.0.0.1", () => { const value = server.address().port; server.close(() => resolve(value)); });
});
const child = spawn(process.execPath, [path.join(root, "scripts/live-server.mjs")], {
  cwd: root, windowsHide: true, stdio: ["pipe", "pipe", "pipe"],
  env: { ...process.env, DRAWIO_LIVE_PORT: String(port), DRAWIO_LIVE_PROFILE: path.join(output, "profile") },
});
const lines = createInterface({ input: child.stdout });
const pending = new Map();
let nextId = 0;
child.stderr.on("data", (chunk) => process.stderr.write(chunk));
lines.on("line", (line) => {
  const response = JSON.parse(line);
  const waiting = pending.get(response.id);
  if (waiting) { clearTimeout(waiting.timer); pending.delete(response.id); waiting.resolve(response); }
});
function rpc(method, params) {
  return new Promise((resolve, reject) => {
    const id = ++nextId;
    const timer = setTimeout(() => { pending.delete(id); reject(new Error(`Timed out: ${method} ${params?.name || ""}`)); }, 60000);
    pending.set(id, { resolve, reject, timer });
    child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`);
  });
}
async function call(name, args = {}) {
  const response = await rpc("tools/call", { name, arguments: args });
  if (response.error || response.result?.isError) throw new Error(JSON.stringify(response.error || response.result?.structuredContent));
  return response.result;
}
async function testDocument(targetId, save = false) {
  const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const target = targets.find((item) => item.id === targetId);
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.addEventListener("open", resolve, { once: true }); socket.addEventListener("error", reject, { once: true }); });
  let id = 0;
  const send = (method, params) => new Promise((resolve, reject) => {
    const currentId = ++id;
    const listener = (event) => {
      const response = JSON.parse(String(event.data));
      if (response.id !== currentId) return;
      socket.removeEventListener("message", listener);
      if (response.error) reject(new Error(JSON.stringify(response.error)));
      else resolve(response.result);
    };
    socket.addEventListener("message", listener);
    socket.send(JSON.stringify({ id: currentId, method, params }));
  });
  try {
    // Only the exact scratch file in the originally bound renderer may be
    // saved. Never replace it with a newly loaded tab just to dismiss a dialog.
    const prototype = await send("Runtime.evaluate", { expression: "EditorUi.prototype" });
    const instances = await send("Runtime.queryObjects", { prototypeObjectId: prototype.result.objectId });
    const response = await send("Runtime.callFunctionOn", {
      objectId: instances.objects.objectId, returnByValue: true, awaitPromise: true,
      functionDeclaration: `function() {
        const ui = this.find(item => item.editor?.graph === window.__codexDrawioGraph);
        if (!ui) throw new Error('Unable to find the isolated EditorUi instance');
        const file = ui.getCurrentFile();
        if (!file?.fileObject?.path || file.fileObject.path !== ${JSON.stringify(blankPath)}) {
          throw new Error("The scratch document changed");
        }
        if (${save}) {
          if (file.savingFile || !file.isEditable()) throw new Error("Cannot save the scratch document");
          if (file.isModified()) return new Promise((resolve, reject) => file.save(false,
            () => resolve({ clean: ui.getCurrentFile() === file && !file.isModified() }), reject));
          return { clean: true };
        }
        ui.hideDialog();
        return { enabled: ui.editor.graph.isEnabled() };
      }`,
    });
    if (response.exceptionDetails) throw new Error(JSON.stringify(response.exceptionDetails));
    assert.equal(save ? response.result.value.clean : response.result.value.enabled, true);
  } finally { socket.close(); }
}
const operations = [
  { type: "shape", id: "title", shape: "text", label: "Editable scientific workflow", x: 40, y: 20, width: 650, height: 35, font_size: 24 },
  ...Array.from({ length: 100 }, (_, index) => ({
    type: "shape", id: `node-${index}`, shape: index % 3 === 0 ? "ellipse" : "rounded", label: `N${index + 1}`,
    x: 50 + (index % 10) * 65, y: 80 + Math.floor(index / 10) * 42, width: 48, height: 28,
    fill_color: index % 3 === 0 ? "#DCECF7" : "#E6F0DF", stroke_color: "#547482", font_size: 11,
  })),
  { type: "edge", id: "relationship", source: "node-80", target: "node-81", end_arrow: "block", color: "#547482" },
  { type: "line", id: "scale", begin_x: 50, begin_y: 525, end_x: 220, end_y: 525, end_clearance: 4, end_arrow: "block", color: "#547482" },
  { type: "shape", id: "annotation", shape: "text", label: "Native cells, editable labels and connectors", x: 240, y: 507, width: 420, height: 34, font_size: 16 },
  { type: "update", id: "node-0", label: "Start" },
  { type: "group", id: "motif", cell_ids: ["node-0", "node-1"] },
  { type: "fit", zoom_percent: 100 },
];
let launched = false;
try {
  await rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "drawio-performance-smoke", version: "1.0.0" } });
  await call("drawio_live_get_capabilities");
  const launch = (await call("drawio_live_launch", { port, file_path: blankPath, step_delay_ms: 0, maximize: false, include_screenshot: false })).structuredContent;
  launched = Boolean(launch.spawned_process_id);
  assert.ok(launched, "Refuse to test an externally owned session");
  assert.equal(launch.status.graph_ready, true, "A blank diagram must be ready in the isolated profile");
  await testDocument(launch.target.id);
  const changed = (await fs.readFile(blankPath, "utf8")).replace("</root>", '<mxCell id="disk-cell" vertex="1" parent="1" value="From disk"><mxGeometry x="12" y="10" width="30" height="20" as="geometry"/></mxCell></root>');
  await fs.writeFile(blankPath, changed);
  const reload = await call("drawio_live_reload_from_disk", { file_path: blankPath });
  assert.equal(reload.structuredContent.verified, true);
  assert.equal((await call("drawio_live_inspect")).structuredContent.total, 1);
  const savedPath = path.join(output, "edited-document.drawio");
  await call("drawio_live_draw_sequence", { operations: [{ type: "update", id: "disk-cell", label: "Edited on canvas" }], screenshot_after: false });
  const saved = await call("drawio_live_save_snapshot", { output_path: savedPath });
  assert.equal(saved.structuredContent.pages, 2);
  const savedDocument = await fs.readFile(savedPath, "utf8");
  assert.equal([...savedDocument.matchAll(/<diagram\b/g)].length, 2, "Saving the open document must keep its other pages");
  for (const value of ['id="perf"', 'name="Appendix"', 'id="other-page"', 'value="Edited on canvas"', 'value="Keep this label"']) assert.ok(savedDocument.includes(value), value);
  const pagePath = path.join(output, "single-page.drawio");
  const page = await call("drawio_live_save_snapshot", { output_path: pagePath, current_page_only: true, page_name: "One page" });
  assert.equal(page.structuredContent.pages, 1);
  const singlePage = await fs.readFile(pagePath, "utf8");
  assert.match(singlePage, /name="One page"/);
  assert.match(singlePage, /value="Edited on canvas"/);
  assert.doesNotMatch(singlePage, /other-page/);
  await assert.rejects(call("drawio_live_save_snapshot", {
    output_path: blankPath, current_page_only: true, overwrite: true,
  }), /separate output file/);
  assert.equal(await fs.readFile(blankPath, "utf8"), changed);
  await call("drawio_live_draw_sequence", { operations: [
    { type: "shape", id: "anchor", label: "<b>标题</b> ABC", x: 160, y: 50, width: 120, height: 44, fill_color: "#dae8fc", font_family: "PingFang SC", convert_to_svg: true },
    { type: "shape", id: "caption", label: "Caption", x: 12, y: 130, width: 64, height: 30 },
    { type: "update", id: "caption", font_family: "FigWeft Missing Font", font_size: 14, text_align: "left", vertical_align: "top" },
  ], screenshot_after: false });
  const aligned = (await call("drawio_live_align_cells", { cell_ids: ["anchor", "caption"], alignment: "center", anchor_id: "anchor" })).structuredContent;
  assert.equal(aligned.target_coordinate, 220);
  assert.equal(aligned.cells[0].geometry.x, 160);
  assert.equal(aligned.cells[1].geometry.x, 188);
  const caption = (await call("drawio_live_inspect_fonts", { cell_id: "caption" })).structuredContent;
  assert.equal(caption.requested_family, "FigWeft Missing Font");
  assert.ok(caption.rendered_families.length && !caption.rendered_families.includes(caption.requested_family));
  const anchor = (await call("drawio_live_inspect_fonts", { cell_id: "anchor" })).structuredContent;
  assert.ok(anchor.rendered_families.some(name => /PingFang/i.test(name)) || process.platform !== "darwin");
  const sampleImage = path.join(output, "image.png");
  await fs.copyFile(path.join(root, "officejs/assets/icon-32.png"), sampleImage);
  await call("drawio_live_add_image", {
    id: "embedded-image", image_path: sampleImage, x: 350, y: 60, width: 32, height: 32,
    raster_reason: "Preserve the original icon pixels.", source_is_tightly_cropped: true,
    atomic_raster_unit: true, contains_reconstructable_content: false, decomposition_note: "The source contains only the icon.",
  });
  const styled = path.join(output, "typography.drawio");
  await call("drawio_live_save_snapshot", { output_path: styled });
  const styledXml = await fs.readFile(styled, "utf8");
  for (const property of ["fontFamily=FigWeft Missing Font", "fontSize=14", "align=left", "verticalAlign=top", "fillColor=#dae8fc"]) assert.ok(styledXml.includes(property), property);
  const svgPath = path.join(output, "typography.svg");
  await promisify(execFile)(process.execPath, [path.join(root, "scripts/figweft.mjs"), "file", "export", "--json",
    JSON.stringify({ input_path: styled, output_path: svgPath, format: "svg" })], {
    env: { ...process.env, FIGWEFT_ALLOWED_ROOT: output }, timeout: 120000,
  });
  const svg = await fs.readFile(svgPath, "utf8");
  const nativeLabels = [...svg.matchAll(/<text\b[^>]*>([\s\S]*?)<\/text>/g)].map(match => match[1].replace(/<[^>]+>/g, ""));
  assert.ok(nativeLabels.includes("标题 ABC"), "A reader supporting native SVG text can read the formatted label");
  const originalBytes = await fs.readFile(sampleImage);
  assert.ok(svg.includes("data:image/png;base64," + originalBytes.toString("base64")), "The exported SVG must carry all source image bytes");
  const series = Array.from({ length: 3 }, (_, i) => [
    { type: "shape", id: "replica-" + i, x: 30 + i * 6, y: 220 - i * 6, width: 80, height: 50 },
    { type: "shape", id: "row-" + i, x: 140 + 80 * i, y: 215 + (i === 1 ? 6 : 0), width: 40, height: 30 },
    { type: "shape", id: "centered-" + i, x: 140 + 80 * i, y: 295 - i * 3, width: 40, height: 30 + i * 6 },
  ]).flat();
  await call("drawio_live_draw_sequence", { operations: series, screenshot_after: false });
  const findings = (await call("drawio_live_audit_figure")).structuredContent.findings;
  const misaligned = findings.filter(item => item.category === "repeated-series-misalignment");
  assert.deepEqual(misaligned.map(item => item.objects.toSorted()), [["row-0", "row-1", "row-2"]]);
  assert.ok(!findings.some(item => item.category.startsWith("repeated-series") && item.objects.includes("replica-0")));
  await call("drawio_live_draw_sequence", { operations: [
    { type: "line", id: "dispatch-out", begin_x: 440, begin_y: 290, end_x: 540, end_y: 350 },
    { type: "line", id: "dispatch-in", begin_x: 540, begin_y: 290, end_x: 440, end_y: 350 },
    { type: "line", id: "stray-line", begin_x: 500, begin_y: 282, end_x: 500, end_y: 360 },
  ], screenshot_after: false });
  const exchange = { edge_ids: ["dispatch-in", "dispatch-out"], reason: "The source shows a two-rank exchange." };
  const inspectStroke = async () => (await call("drawio_live_inspect", {
    cell_ids: ["dispatch-out"], include_line_styles: true,
  })).structuredContent.cells[0];
  const originalLine = await inspectStroke();
  await call("drawio_live_update_cell", { id: "dispatch-out", stroke_width: 3.5, stroke_color: "#314159", dashed: true, end_arrow: "block", end_arrow_size: 15, end_arrow_filled: false });
  const restyled = await inspectStroke();
  assert.deepEqual(restyled.geometry, originalLine.geometry);
  assert.deepEqual(restyled.line_style, {
    stroke_width: 3.5, unit: "canvas", stroke_color: "#314159", dashed: true, dash_pattern: "3 3", start_arrow: "none", end_arrow: "block",
    start_arrow_size: originalLine.line_style.start_arrow_size, start_arrow_filled: originalLine.line_style.start_arrow_filled,
    end_arrow_size: 15, end_arrow_filled: false,
  });
  await call("drawio_live_draw_sequence", { operations: [{ type: "update", id: "dispatch-out", stroke_width: 2 }], screenshot_after: false });
  assert.deepEqual((await inspectStroke()).line_style, { ...restyled.line_style, stroke_width: 2 });
  const routed = (await call("drawio_live_audit_figure", { intentional_crossings: [exchange] })).structuredContent;
  assert.deepEqual(routed.intentional_crossings.map(item => item.edge_ids.toSorted()), [exchange.edge_ids]);
  assert.ok(routed.findings.some(item => item.category === "connector-crossing" && item.objects.includes("stray-line")));
  const route = { id: "editable-route", source: "row-0", target: "row-1", label: "dispatch", end_arrow: "open", waypoints: [{ x: 200, y: 90 }, { x: 260, y: 90 }] };
  await call("drawio_live_add_edge", route);
  const inspectRoute = async () => (await call("drawio_live_inspect", { cell_ids: [route.id], include_line_styles: true })).structuredContent.cells[0];
  const beforeRoute = await inspectRoute();
  await call("drawio_live_update_cell", { id: route.id, target: "row-2", waypoint: { index: 1, y: 110 } });
  const afterRoute = await inspectRoute();
  assert.equal(afterRoute.id, beforeRoute.id);
  assert.equal(afterRoute.source, beforeRoute.source);
  assert.equal(afterRoute.target, "row-2");
  assert.equal(afterRoute.label, beforeRoute.label);
  assert.deepEqual(afterRoute.line_style, beforeRoute.line_style);
  assert.deepEqual(afterRoute.geometry.points, [route.waypoints[0], { x: 260, y: 110 }]);
  console.log("Verified an existing connector retained its ID and style after rebinding one terminal and moving one waypoint.");
  await call("drawio_live_clear", { confirm: true });
  console.log("Verified two-page save, single-page export, anchored alignment, actual rendered fonts, and native SVG text in draw.io Desktop.");
  const initial = (await call("drawio_live_inspect")).structuredContent;
  assert.equal(initial.total, 0, "Refuse to alter any existing diagram");
  const summaries = {};
  let expectedInspect;
  let expectedModel;
  for (const mode of ["paced", "batched"]) {
    if (mode === "batched") await call("drawio_live_clear", { confirm: true });
    const started = performance.now();
    const response = await call("drawio_live_draw_sequence", { operations, execution_mode: mode, step_delay_ms: 0, batch_size: 32, screenshot_after: false });
    const wallMs = performance.now() - started;
    const inspection = (await call("drawio_live_inspect", { max_cells: 500 })).structuredContent;
    const screenshot = await call("drawio_live_screenshot");
    const image = screenshot.content.find((item) => item.type === "image");
    assert.ok(image, "A renderer screenshot is required");
    await fs.writeFile(path.join(output, `${mode}.png`), Buffer.from(image.data, "base64"));
    const diagramPath = path.join(output, `${mode}.drawio`);
    await call("drawio_live_save_snapshot", { output_path: diagramPath });
    const xml = await fs.readFile(diagramPath, "utf8");
    const model = xml.match(/<mxGraphModel[\s\S]*?<\/mxGraphModel>/)?.[0];
    assert.ok(model);
    if (mode === "paced") { expectedInspect = inspection; expectedModel = model; }
    else {
      assert.deepEqual(inspection, expectedInspect, "Paced and batched graph inspections must be identical");
      assert.equal(model, expectedModel, "Paced and batched saved graph XML must be identical");
    }
    summaries[mode] = { wall_ms: Math.round(wallMs * 100) / 100, ...response.structuredContent.execution, objects: inspection.total };
    console.log(`${mode}: ${JSON.stringify(summaries[mode])}`);
  }
  await testDocument(launch.target.id, true);
  const summary = { executable: resolveDrawioExecutable(), operations: operations.length, results: summaries, inspect_equal: true, graph_xml_equal: true, output };
  await fs.writeFile(path.join(output, "summary.json"), `${JSON.stringify(summary, null, 2)}\n`);
  console.log(`Verified live renderer results: ${output}`);
} finally {
  try {
    if (launched) {
      const result = (await call("drawio_live_close_session", { confirm: true })).structuredContent;
      assert.equal(result.closed, true, result.reason);
    }
  } finally {
    lines.close();
    child.kill();
  }
}
