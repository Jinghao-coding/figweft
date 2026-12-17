import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import vm from "node:vm";
import { EventEmitter } from "node:events";
import { cliRoot, sessionTools, checkBackgroundTool } from "../scripts/session-scope.mjs";
import { checkFileArgs } from "../scripts/file-access.mjs";
import { fileURLToPath } from "node:url";
import { planReconstruction, reconstructionPlanTool } from "../scripts/adaptive-planner.mjs";
import { markerProperties, markerStyle } from "../scripts/drawio-document.mjs";

// Run the real MCP dispatch and generated renderer expressions against a small
// deterministic mxGraph fake. This measures transport/delay overhead, not UI FPS.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const source = await readFile(path.join(root, "scripts/live-server.mjs"), "utf8");
const serverBody = source.slice(source.indexOf("const SERVER_NAME"), source.indexOf("const rl ="));
const plain = (value) => JSON.parse(JSON.stringify(value));

function createHarness({ screenshotFailure = false, transportFailure = false } = {}) {
  const metrics = { calls: [], delays: [], renderCommits: 0, selections: 0, scrolls: 0, screenshots: 0 };
  class Geometry {
    constructor(x = 0, y = 0, width = 0, height = 0) { Object.assign(this, { x, y, width, height }); }
    clone() { return Object.assign(new Geometry(), this); }
    setTerminalPoint(point, source) { this[source ? "sourcePoint" : "targetPoint"] = point; }
  }
  class Cell {
    constructor(value = "", geometry = null, style = "") { Object.assign(this, { value, geometry, style, children: [] }); }
    setVertex(value) { this.vertex = value; }
    setId(id) { this.id = id; }
    setGeometry(geometry) { this.geometry = geometry; }
    getGeometry() { return this.geometry; }
    getChildCount() { return this.children.length; }
    getChildAt(index) { return this.children[index]; }
  }
  const cells = new Map();
  const parent = new Cell(); parent.id = "root";
  let updateLevel = 0;
  const model = {
    getCell: (id) => cells.get(id),
    beginUpdate() { updateLevel += 1; },
    endUpdate() { updateLevel -= 1; assert.ok(updateLevel >= 0); if (!updateLevel) metrics.renderCommits += 1; },
    setGeometry(cell, geometry) { cell.geometry = geometry; },
    setStyle(cell, style) { cell.style = style; },
    setTerminal(cell, terminal, source) { cell[source ? "source" : "target"] = terminal; },
    add(container, cell) { cells.set(cell.id, cell); container.children.push(cell); cell.parent = container; return cell; },
  };
  const renderers = Object.fromEntries(["rectangle", "ellipse", "rhombus", "text", "image", "triangle"].map((name) => [name, {}]));
  const graph = {
    getModel: () => model,
    getDefaultParent: () => parent,
    getStylesheet: () => ({ styles: {} }),
    getCellStyle(cell) {
      const style = {};
      for (const token of cell.style.split(";")) {
        if (token.includes("=")) { const [key, value] = token.split("="); style[key] = value; }
        else if (renderers[token]) style.shape = token;
      }
      return style;
    },
    insertVertex(container, id, value, x, y, width, height, style) {
      const cell = new Cell(value, new Geometry(x, y, width, height), style);
      cell.id = id; cell.vertex = true; return model.add(container, cell);
    },
    insertEdge(container, id, value, source, target, style) {
      const cell = new Cell(value, new Geometry(), style);
      Object.assign(cell, { id, source, target, edge: true }); return model.add(container, cell);
    },
    convertValueToString: (cell) => typeof cell.value === "string" ? cell.value : cell.value.getAttribute("label"),
    cellLabelChanged(cell, value) { cell.value = value; },
    setSelectionCell(cell) { metrics.selections += 1; graph.selection = cell; },
    setSelectionCells(items) { metrics.selections += 1; graph.selection = items.at(-1); },
    clearSelection() { graph.selection = null; },
    scrollCellToVisible() { metrics.scrolls += 1; },
    view: { scale: 1 },
    fit() { graph.view.scale = 0.8; },
    zoomTo(value) { graph.view.scale = value; },
  };
  const renderer = vm.createContext({
    window: { __codexDrawioGraph: graph, ui: { editor: { graph } } },
    mxCell: Cell, mxGeometry: Geometry, mxPoint: class { constructor(x, y) { Object.assign(this, { x, y }); } },
    mxConstants: { STYLE_SHAPE: "shape" }, mxCellRenderer: { defaultShapes: renderers },
    mxStencilRegistry: { stencils: {}, getStencil: () => undefined },
    mxUtils: { createXmlDocument: () => ({ createElement: () => { const attrs = {}; return { setAttribute: (key, value) => { attrs[key] = value; }, getAttribute: (key) => attrs[key] || "" }; } }) },
    document: { title: "fake draw.io" }, location: { href: "file:///drawio/index.html" }, innerWidth: 1000, innerHeight: 800,
    requestAnimationFrame: (callback) => callback(0), setTimeout: (callback) => callback(), performance,
  });
  const server = vm.createContext({
    process, Buffer, console, path, os, performance, AbortSignal, sessionTools, checkBackgroundTool, planReconstruction, reconstructionPlanTool, checkFileArgs,
    markerProperties, markerStyle,
    resolveDrawioExecutable: () => ({ executable: "fake-drawio", source: "test" }),
    WebSocket: { OPEN: 1 },
    setTimeout: (callback, ms) => { metrics.delays.push(ms); callback(); return 0; }, clearTimeout: () => {},
  });
  vm.runInContext(`${serverBody}\nglobalThis.harness = { handleTool, handleMessage, live, tools, findTarget };`, server);
  server.harness.live.cdp = {
    ws: { readyState: 1 },
    async call(method, params) {
      metrics.calls.push(method);
      if (method === "Page.captureScreenshot") { metrics.screenshots += 1; if (screenshotFailure) throw new Error("Screenshot timed out"); return { data: "ZmFrZQ==" }; }
      assert.equal(method, "Runtime.evaluate");
      if (transportFailure) throw new Error("Debugging channel closed");
      try { return { result: { value: plain(await vm.runInContext(params.expression, renderer)) } }; }
      catch (error) { return { exceptionDetails: { exception: { description: error.message } } }; }
    },
  };
  return { ...server.harness, cells, graph, metrics, renderer, server };
}

const shapes = (count) => Array.from({ length: count }, (_, index) => ({ type: "shape", id: `node-${index}`, label: `Node ${index}`, x: index * 20, y: 10, width: 18, height: 12, shape: "rectangle" }));
const snapshot = (harness) => [...harness.cells.values()].map((cell) => ({ id: cell.id, value: typeof cell.value === "string" ? cell.value : cell.value.getAttribute("label"), geometry: plain(cell.geometry), style: cell.style, source: cell.source?.id, target: cell.target?.id }));
const tests = [];
const test = (name, run) => tests.push({ name, run });

test("default sequence batches identical editable objects without per-object delay", async () => {
  const input = shapes(100);
  const harness = createHarness();
  const result = await harness.handleTool("drawio_live_draw_sequence", { operations: input, screenshot_after: false });
  assert.equal(result.value.operations_applied, 100);
  assert.deepEqual([...harness.cells.keys()], input.map((item) => item.id));
  console.log(`100 default shapes: ${harness.metrics.calls.length} CDP calls, ${harness.metrics.delays.reduce((sum, value) => sum + value, 0)} ms requested waits, ${harness.metrics.renderCommits} render commits`);
  assert.equal(harness.metrics.delays.reduce((sum, value) => sum + value, 0), 0);
  assert.ok(harness.metrics.calls.length <= 4);
  assert.ok(harness.metrics.renderCommits <= 4);
  assert.equal(result.value.execution.mode, "batched");
  assert.equal(result.value.execution.batches, 4);
});

test("paced and batched modes produce the same ordered shape, edge, update and line data", async () => {
  const input = [...shapes(4), { type: "edge", id: "link", source: "node-0", target: "node-3" }, { type: "update", id: "node-0", label: "Edited", x: 12 }, { type: "line", id: "axis", begin_x: 0, begin_y: 0, end_x: 20, end_y: 0, end_clearance: 2 }];
  const paced = createHarness(); const batched = createHarness();
  await paced.handleTool("drawio_live_draw_sequence", { operations: input, execution_mode: "paced", step_delay_ms: 20, screenshot_after: false });
  await batched.handleTool("drawio_live_draw_sequence", { operations: input, execution_mode: "batched", batch_size: 3, screenshot_after: false });
  assert.deepEqual(snapshot(batched), snapshot(paced));
  assert.equal(paced.metrics.delays.reduce((sum, value) => sum + value, 0), input.length * 20);
  assert.equal(batched.metrics.delays.reduce((sum, value) => sum + value, 0), 0);
});

test("explicit positive delays retain paced playback and zero disables timer scheduling", async () => {
  const harness = createHarness();
  const result = await harness.handleTool("drawio_live_draw_sequence", { operations: shapes(3), step_delay_ms: 9, screenshot_after: false });
  assert.equal(result.value.execution.mode, "paced");
  assert.deepEqual(harness.metrics.delays, [9, 9, 9]);
  const zero = createHarness();
  await zero.handleTool("drawio_live_add_shape", { ...shapes(1)[0], pause_after_ms: 0 });
  assert.deepEqual(zero.metrics.delays, []);
});

test("batch stops at duplicate id with exact failure and no replay or later mutation", async () => {
  const harness = createHarness();
  const operations = [...shapes(2), { ...shapes(1)[0] }, { ...shapes(1)[0], id: "after-failure" }];
  const response = await harness.handleMessage({ id: 1, method: "tools/call", params: { name: "drawio_live_draw_sequence", arguments: { operations, execution_mode: "batched", screenshot_after: false } } });
  assert.equal(response.result.isError, true);
  const result = response.result.structuredContent;
  assert.equal(result.operations_applied, 2);
  assert.equal(result.failure.index, 2);
  assert.equal(result.failure.id, "node-0");
  assert.match(result.failure.error, /already exists/);
  assert.deepEqual([...harness.cells.keys()], ["node-0", "node-1"]);
  assert.equal(harness.metrics.renderCommits, 1);
});

test("batch validates renderer names and explicit styles before inserting the failed object", async () => {
  for (const extra of [{ shape: "imaginary-shape" }, { style: "shape=imaginary-shape;" }, { style: "imaginary-style;" }]) {
    const harness = createHarness();
    const response = await harness.handleMessage({ id: 1, method: "tools/call", params: { name: "drawio_live_draw_sequence", arguments: { operations: [{ ...shapes(1)[0], ...extra }], execution_mode: "batched", screenshot_after: false } } });
    assert.equal(response.result.isError, true);
    assert.equal(harness.cells.size, 0);
    assert.equal(response.result.structuredContent.failure.index, 0);
  }
});

test("wait and fit preserve ordering and a successful sequence captures only one screenshot", async () => {
  const harness = createHarness();
  const response = await harness.handleTool("drawio_live_draw_sequence", { operations: [...shapes(2), { type: "wait", ms: 15 }, { type: "fit", zoom_percent: 125 }, { type: "update", id: "node-1", label: "Last" }], execution_mode: "batched", batch_size: 100 });
  assert.equal(response.value.operations_applied, 5);
  assert.equal(harness.graph.view.scale, 1.25);
  assert.deepEqual(harness.metrics.delays, [15]);
  assert.equal(harness.metrics.screenshots, 1);
  assert.equal(harness.cells.get("node-1").value, "Last");
});

test("invalid sequence bounds and unsupported operations are rejected before any canvas mutation", async () => {
  for (const args of [{ batch_size: 0 }, { batch_size: 101 }, { batch_size: 2.5 }, { execution_mode: "unknown" }, { step_delay_ms: -1 }, { operations: [...shapes(1), { type: "unknown" }] }]) {
    const harness = createHarness();
    const response = await harness.handleMessage({ id: 1, method: "tools/call", params: { name: "drawio_live_draw_sequence", arguments: { operations: shapes(1), ...args } } });
    assert.equal(response.result.isError, true);
    assert.equal(harness.cells.size, 0);
  }
});

test("screenshot failure retains successful drawing results so clients do not replay mutations", async () => {
  const harness = createHarness({ screenshotFailure: true });
  const response = await harness.handleMessage({ id: 1, method: "tools/call", params: { name: "drawio_live_draw_sequence", arguments: { operations: shapes(3) } } });
  assert.equal(response.result.isError, false);
  assert.equal(response.result.structuredContent.operations_applied, 3);
  assert.match(response.result.structuredContent.screenshot_error, /Screenshot timed out/);
  assert.equal(harness.cells.size, 3);
});

test("a transport error never retries a possibly applied batch and reports uncertain indexes", async () => {
  const harness = createHarness({ transportFailure: true });
  const response = await harness.handleMessage({ id: 1, method: "tools/call", params: { name: "drawio_live_draw_sequence", arguments: { operations: shapes(3), screenshot_after: false } } });
  assert.equal(response.result.isError, true);
  assert.equal(response.result.structuredContent.failure.outcome_unknown, true);
  assert.deepEqual(plain(response.result.structuredContent.failure.attempted_indexes), [0, 1, 2]);
  assert.equal(harness.metrics.calls.length, 1);
});

test("reconnect an edge and move one waypoint, retaining its ID, style and opposite end", async () => {
  const h = createHarness();
  const points = [{x: 10, y: 20}, {x: 30, y: 40}];
  const created = await h.handleTool("drawio_live_draw_sequence", { operations: [
    ...shapes(3), { type: "edge", id: "link", source: "node-0", target: "node-1", label: "send", end_arrow: "open", waypoints: points },
  ], screenshot_after: false });
  assert.equal(created.value.operations_applied, 4);
  const edge = h.cells.get("link");
  const oldStyle = edge.style;
  const runUpdate = (args) => h.handleTool("drawio_live_update_cell", { id: "link", ...args });
  await runUpdate({ target: "node-2", waypoint: { index: 1, x: 99 } });
  assert.equal(h.cells.get("link"), edge);
  assert.equal(edge.value, "send");
  assert.equal(edge.style, oldStyle);
  assert.equal(edge.source.id, "node-0");
  assert.equal(edge.target.id, "node-2");
  assert.deepEqual(plain(edge.geometry.points), [points[0], { x: 99, y: 40 }]);
  const failure = await h.handleMessage({ id: 1, method: "tools/call", params: {
    name: "drawio_live_update_cell", arguments: { id: "link", label: "changed", source: "node-1", target: "missing" },
  } });
  assert.equal(failure.result.isError, true);
  assert.equal(edge.value, "send");
  assert.equal(edge.source.id, "node-0");
  await runUpdate({ source: "node-1", waypoints: [] });
  assert.equal(edge.source.id, "node-1");
  assert.equal(edge.target.id, "node-2");
  assert.deepEqual(plain(edge.geometry.points), []);
});

test("horizontal bars use X ticks, a vertical zero baseline and separate category labels", async () => {
  const h = createHarness();
  await h.handleTool("drawio_live_add_chart", {
    id: "bar", chart_type: "bar_clustered", categories: ["Server A", "Server B"], series: [{ name: "Delay", values: [-10, 30] }],
    x: 0, y: 0, width: 550, height: 320, value_axis_title: "Latency (ms)", category_axis_title: "Server",
  });
  const cell = key => h.cells.get("bar-" + key);
  const geom = key => cell(key).geometry;
  assert.equal(geom("value-label-0").y, geom("value-label-4").y);
  assert.ok(geom("value-label-0").x < geom("value-label-4").x);
  assert.equal(geom("grid-1").x, geom("y-axis").x);
  assert.equal(geom("grid-1").width, 1);
  assert.equal(geom("s1-p1").width * 3, geom("s1-p2").width);
  assert.equal(geom("s1-p1").x + geom("s1-p1").width, geom("s1-p2").x);
  assert.ok(geom("category-2").y + geom("category-2").height < geom("value-label-0").y);
  assert.match(cell("category-axis-title").style, /rotation=270/);
  assert.doesNotMatch(cell("value-axis-title").style, /rotation/);
});

test("audit caps examples only, counts every finding and puts hard failures first", async () => {
  const harness = createHarness();
  harness.graph.view.validate = () => {};
  harness.graph.view.getState = () => null;
  const row = (prefix, xs, ys) => xs.map((x, i) => ({
    type: "shape", shape: "rectangle", id: prefix + "-" + i, label: prefix, x, y: ys[i], width: 85, height: 42,
  }));
  const draw = operations => harness.handleTool("drawio_live_draw_sequence", { operations, screenshot_after: false });
  const audit = async max_findings => (await harness.handleTool("drawio_live_audit_figure", { max_findings })).value;
  await draw(row("front", [85, 215, 370], [80, 80, 80]));
  const warning = await audit(1);
  assert.equal(warning.warning_count, 1);
  assert.equal(warning.findings_truncated, false);
  assert.equal(warning.passed, true);
  await draw(row("next", [85, 215, 345], [194, 202, 194]));
  const limited = await audit(1);
  assert.equal(limited.hard_failure_count, 1);
  assert.equal(limited.warning_count, 1);
  assert.equal(limited.findings_truncated, true);
  assert.equal(limited.passed, false);
  assert.deepEqual(plain(limited.findings).map(f => f.category), ["repeated-series-misalignment"]);
  const complete = await audit(2);
  assert.equal(complete.findings_truncated, false);
  assert.equal(complete.findings.length, 2);
});

test("a CLI thread gets a stable private root unless the user chose a directory", () => {
  const env = { CODEX_THREAD_ID: "A" };
  assert.equal(cliRoot(env), cliRoot({ ...env }));
  assert.notEqual(cliRoot(env), cliRoot({ CODEX_THREAD_ID: "B" }));
  assert.equal(cliRoot({ ...env, FIGWEFT_STATE_DIR: "." }), path.resolve("."));
});

test("only the recorded draw.io window and document may receive edits", async () => {
  const h = createHarness();
  const pages = ["other", "mine"].map(id => ({ type: "page", id, webSocketDebuggerUrl: "ws://test", title: "draw.io" }));
  h.server.fetch = async () => ({ ok: true, json: () => pages });
  assert.equal((await h.findTarget(18000, "mine")).id, "mine");
  assert.equal(await h.findTarget(18000, "missing"), null);
  Object.assign(h.live, { target: { id: "mine" }, file: null, document: "doc1" });
  for (const state of [{ document_id: "doc2" }, { document_id: "doc1", file_path: "/other.drawio" }]) {
    h.server.currentDocument = async () => state;
    await assert.rejects(h.handleTool("drawio_live_draw_sequence", { operations: shapes(1) }), /document changed/);
  }
  assert.equal(h.cells.size, 0);
});

test("closing a scratch window requires a clean sole document and a confirmed exit", async () => {
  const h = createHarness();
  const child = new EventEmitter();
  let exits = false, requests = 0;
  Object.assign(child, { exitCode: null, signalCode: null, pid: 31,
    kill() { requests++; if (exits) child.emit("exit", 0); return true; } });
  Object.assign(h.live, { process: child, target: { id: "mine" }, file: null, document: "doc1" });
  h.live.cdp.ws.close = () => {};
  const close = async () => (await h.handleTool("drawio_live_close_session", { confirm: true })).value;
  for (const state of [{ modified: true }, { modified: false, saving: true }, {}]) {
    h.server.currentDocument = async () => ({ document_id: "doc1", ...state });
    const result = await close();
    assert.equal(result.closed, false);
    assert.equal(result.reason, "unsaved_or_unverified");
  }
  h.server.currentDocument = async () => ({ document_id: "doc1", modified: false });
  const pages = ["mine", "other"].map(id => ({ type: "page", id }));
  h.server.fetch = async () => ({ ok: true, json: () => pages });
  assert.equal((await close()).reason, "other_windows_present");
  assert.equal(requests, 0);
  pages.pop();
  h.server.setTimeout = callback => setImmediate(callback);
  h.server.clearTimeout = clearImmediate;
  const pending = await close();
  assert.equal(pending.closed, false);
  assert.equal(pending.reason, "exit_not_confirmed");
  assert.equal(h.live.process, child);
  exits = true;
  assert.equal((await close()).closed, true);
  assert.equal(h.live.process, null);
});

let failures = 0;
for (const { name, run } of tests) {
  try { await run(); console.log(`PASS ${name}`); }
  catch (error) { failures += 1; console.error(`FAIL ${name}\n${error.stack}`); }
}
if (failures) process.exitCode = 1;
else console.log(`Draw.io performance regression tests passed (${tests.length}).`);
