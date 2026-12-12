import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const taskpane = await readFile(new URL("../officejs/taskpane.js", import.meta.url), "utf8");
const testable = taskpane.replace('  reconnectButton.addEventListener(', `
  globalThis.actions = { addConnectorAction, updateShapeAction, updateTableCellAction, exactLayoutAction, inspectAction, auditAction };
  reconnectButton.addEventListener(`);
const load = () => {};

function office(minor) {
  let nextId = 0;
  const shapes = { items: [], load };
  function shape(name, type, bounds = {}) {
    const tags = new Map();
    const value = {
      id: String(++nextId), name, type, left: 0, top: 0, width: 20, height: 10, rotation: 0, load, ...bounds,
      tags: { load, getItemOrNullObject: key => ({ load, isNullObject: !tags.has(key), value: tags.get(key) }), add: (key, value) => tags.set(key, value), get items() { return [...tags].map(([key, value]) => ({ key, value })); } },
      lineFormat: { load }, fill: { clear() {}, setSolidColor(color) { this.foregroundColor = color; } },
      textFrame: { hasText: true, load, textRange: { text: "", font: {}, paragraphFormat: {} } },
    };
    shapes.items.push(value);
    return value;
  }
  shapes.addLine = (_, bounds) => shape("line", "Line", bounds);
  shapes.addGeometricShape = (_, bounds) => shape("shape", "GeometricShape", bounds);
  shapes.addGroup = members => {
    shapes.items = shapes.items.filter(item => !members.includes(item));
    const group = shape("group", "Group");
    group.group = { shapes: { load, items: [...members] } };
    return group;
  };
  const slide = { id: "slide", shapes };
  const slides = { load, items: [slide], getItemAt: () => slide };
  const presentation = { load, slides, pageSetup: { load, slideWidth: 960, slideHeight: 540 } };
  const context = { presentation, async sync() {} };
  function connect() {
    const sandbox = {
      document: { querySelector() {}, getElementById: () => ({ addEventListener() {} }) },
      Office: { onReady() {}, context: { requirements: { isSetSupported: (_, version) => Number(version.split(".")[1]) <= minor } } },
      PowerPoint: { run: fn => fn(context) },
    };
    vm.runInNewContext(testable, sandbox);
    return sandbox.actions;
  }
  return { shape, shapes, connect, actions: connect() };
}

function tableWithCell(env) {
  const shape = env.shape("Table", "Table");
  const cell = { text: "Alpha", font: {}, fill: { foregroundColor: "#ffffff", setSolidColor(color) { this.foregroundColor = color; } },
    margins: { load, set(value) { Object.assign(this, value); } }, load };
  shape.getTable = () => ({ getCellOrNullObject: () => cell });
  return cell;
}

const cellTarget = { slide_index: 1, shape_name: "Table", row: 1, column: 1 };
test("Office 1.8 rejects mixed text and style before altering a cell and supports text-only edits", async () => {
  const env = office(8);
  const cell = tableWithCell(env);
  await assert.rejects(env.actions.updateTableCellAction({ ...cellTarget, text: "Beta", fill_color: "#aabbcc" }), /require PowerPointApi 1.9/);
  assert.equal(cell.text, "Alpha");
  const result = await env.actions.updateTableCellAction({ ...cellTarget, text: "Beta" });
  assert.equal(result.observed.text, "Beta");
});

test("Office 1.9 reads back all requested styles and detects an ignored style", async () => {
  const env = office(9);
  const cell = tableWithCell(env);
  const result = await env.actions.updateTableCellAction({ ...cellTarget, text: "Beta", font_name: "Arial", font_size: 13,
    bold: true, italic: true, font_color: "#123456", alignment: "right", vertical_alignment: "bottom",
    fill_color: "#AABBCC", fill_transparency: 25, cell_margin: 3.5 });
  assert.equal(result.observed.alignment, "Right");
  assert.equal(result.observed.fill_color, "#AABBCC");
  assert.equal(result.observed.cell_margin.left, 3.5);
  assert.equal(result.observed.fill_transparency, 25);
  cell.fill.setSolidColor = () => {};
  await assert.rejects(env.actions.updateTableCellAction({ ...cellTarget, fill_color: "#111111" }), /readback differs for fill_color/);
});

for (const minor of [8, 10]) {
  test(`Office 1.${minor} reads and edits a title placeholder and protects a picture placeholder`, async () => {
    const env = office(minor);
    for (const [name, type, containedType, isNullObject] of [["Heading", "Title", null, false], ["Image", "Picture", "Image", true]]) {
      const item = env.shape(name, "Placeholder");
      item.placeholderFormat = { type, containedType, load };
      item.getTextFrameOrNullObject = () => ({ isNullObject, load });
      item.textFrame.textRange.text = "Original";
    }
    const [heading, picture] = env.shapes.items;
    await env.actions.updateShapeAction({ slide_index: 1, shape_name: heading.name, text: "Updated" });
    const report = await env.actions.inspectAction({});
    assert.equal(report.slides[0].shapes[0].text, "Updated");
    assert.equal(report.slides[0].shapes[1].text, undefined);
    await assert.rejects(env.actions.updateShapeAction({ slide_index: 1, shape_name: picture.name, text: "Wrong", left: 60 }), /does not support editable text/);
    assert.equal(picture.left, 0);
  });
}

test("geometric elbows keep endpoint IDs, member IDs, arrow and dash across reconnect, move, align and rebind", async () => {
  const env = office(10);
  const source = env.shape("Sender", "GeometricShape");
  const target = env.shape("Worker", "GeometricShape", { left: 100 });
  const replacement = env.shape("Replica", "GeometricShape", { left: 200, top: 90 });
  const created = await env.actions.addConnectorAction({ slide_index: 1, name: "Route", source_name: "Sender", target_name: "Worker",
    source_site: 2, target_site: 4, line_width: 3, line_dash: "dash", end_arrow: "open" });
  const route = env.shapes.items.find(s => s.id === created.shape_id);
  const members = route.group.shapes.items;
  const parts = new Map(members.map(s => [s.name, s]));
  const ids = members.map(s => s.id);
  const middle = parts.get("Route.segment.2");
  assert.equal(middle.visible, false);
  assert.equal(parts.get("Route.segment.1").lineFormat.weight, 3);
  const actions = env.connect();
  const edit = args => actions.updateShapeAction({ slide_index: 1, ...args });
  const moved = await edit({ shape_id: target.id, top: 40, new_name: "Renamed worker" });
  assert.equal(moved.rerouted_connectors, 1);
  assert.equal(middle.visible, true);
  assert.equal(middle.width, 40);
  const right = parts.get("Route.segment.3");
  assert.equal(right.left + right.width, target.left);
  assert.ok(Math.abs(parts.get("Route.end.1").lineFormat.weight - 1.95) < 0.0001);
  const rebound = await edit({ shape_id: route.id, target_name: "Replica", target_site: 1 });
  assert.equal(rebound.connections.source.shape_id, source.id);
  assert.equal(rebound.connections.source.site, 2);
  assert.equal(rebound.connections.target.shape_id, replacement.id);
  assert.equal(rebound.connections.target.site, 1);
  assert.equal(right.lineFormat.dashStyle, "Dash");
  assert.deepEqual(members.map(s => s.id), ids);
  const oldWidth = right.width;
  await edit({ shape_id: target.id, left: 300 });
  assert.equal(right.width, oldWidth);
  await actions.exactLayoutAction({ slide_index: 1, shape_names: ["Sender", "Replica"], alignment: "top" }, false);
  assert.equal(replacement.top, 0);
  assert.equal(middle.width, 5);
  const inventory = await actions.inspectAction({ include_text: false });
  assert.equal(inventory.slides[0].shapes.find(s => s.shape_id === route.id).connections.target.shape_name, "Replica");
  env.shape("Replica", "GeometricShape");
  await assert.rejects(edit({ shape_id: route.id, target_name: "Replica", new_name: "Oops" }), /missing or ambiguous/);
  assert.equal(route.name, "Route");
});

test("a single straight line retains identity on site-only edits, and curved routes fail before creation", async () => {
  const env = office(10);
  env.shape("A", "GeometricShape");
  env.shape("B", "GeometricShape", { left: 100, top: 60 });
  const args = { slide_index: 1, source_name: "A", target_name: "B", connector_type: "straight", end_arrow: "none" };
  const created = await env.actions.addConnectorAction(args);
  const result = await env.actions.updateShapeAction({ slide_index: 1, shape_id: created.shape_id, source_site: 1 });
  assert.equal(result.shape_type, "Line");
  assert.equal(result.shape_id, created.shape_id);
  assert.equal(result.connections.target.shape_name, "B");
  await assert.rejects(env.actions.addConnectorAction({ ...args, connector_type: "curve" }), /straight and elbow/);
  assert.equal(env.shapes.items.length, 3);
});


test("coincident bound endpoints collapse and reappear when a module moves again", async () => {
  const env = office(10);
  env.shape("A", "GeometricShape");
  const b = env.shape("B", "GeometricShape", { left: 80 });
  const created = await env.actions.addConnectorAction({ slide_index: 1, source_name: "A", target_name: "B" });
  const members = env.shapes.items.find(shape => shape.id === created.shape_id).group.shapes.items;
  await env.actions.updateShapeAction({ slide_index: 1, shape_id: b.id, left: 0 });
  assert.ok(members.every(part => part.visible === false));
  await env.actions.updateShapeAction({ slide_index: 1, shape_id: b.id, left: 80 });
  assert.ok(members.some(part => part.visible));
});

const powershell = process.platform === "win32" ? "powershell.exe" : "pwsh";
const hasPowershell = !spawnSync(powershell, ["-NoProfile", "-Command", "exit 0"]).error;
test("PowerShell COM adapter validates, preserves and rolls back single-end connections", { skip: !hasPowershell && process.platform !== "win32" }, () => {
  const fixture = fileURLToPath(new URL("./powerpoint-com-local-edits.ps1", import.meta.url));
  const result = spawnSync(powershell, ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", fixture], { encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr || result.stdout || result.error?.message);
});

test("Office.js requires a supplied shape name and ID to match the same object", async () => {
  const env = office(10);
  const node = env.shape("current", "GeometricShape");
  await assert.rejects(env.actions.updateShapeAction({ slide_index: 1, shape_id: node.id, shape_name: "stale", left: 90 }), /not found/);
  assert.equal(node.left, 0);
});

test("Office.js limits inventory and audit output without hiding a late error", async () => {
  const env = office(10);
  env.shape("warning", "TextBox", { left: -1 });
  env.shape("error", "GeometricShape", { width: 0 });
  const inventory = await env.actions.inspectAction({ max_shapes_per_slide: 1 });
  assert.equal(inventory.slides[0].truncated, true);
  const audit = await env.actions.auditAction({ slide_index: 1, max_findings: 1 });
  assert.equal(audit.passed_deterministic_gate, false);
  assert.equal(audit.findings_truncated, true);
  assert.equal(audit.findings[0].category, "geometry");
  assert.equal(audit.warning_count, 1);
});
