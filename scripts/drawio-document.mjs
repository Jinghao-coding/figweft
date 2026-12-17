import { realpath } from "node:fs/promises";

// mxGraph uses semicolons between style properties. draw.io restores the
// standard ;base64 marker when it renders a native image style value.
export const drawioImageValue = dataUri => dataUri.replace(";base64,", ",");

// Runs in the draw.io renderer. Match the editor attached to the displayed graph.
function locateEditor() {
  return this.find(ui => ui.editor?.graph === window.__codexDrawioGraph && typeof ui.getCurrentFile === "function");
}

function fileStatus() {
  const file = this.getCurrentFile();
  // A different unsaved tab has the same null path. Track the in-memory file
  // object without putting an identifier into the diagram itself.
  const ids = window.__figweftDocumentIds ??= new WeakMap();
  const active = file || this.editor.graph;
  if (!ids.has(active)) ids.set(active, crypto.randomUUID());
  return { file_path: file?.fileObject?.path || null, document_id: ids.get(active),
    page: this.currentPage?.getName?.() || null, modified: file?.isModified?.() ?? null,
    saving: Boolean(file?.savingFile) };
}

// Runs in the same renderer as the editor. The native file object handles both
// compressed and uncompressed diagrams and the desktop file watcher.
export async function syncDocument(expectedPath) {
  const ui = this;
  const file = ui.getCurrentFile();
  if (!file || file.fileObject?.path !== expectedPath) throw new Error("The visible document changed before reload.");
  if (file.isModified() || file.savingFile) throw new Error("Save the pending draw.io edits before reloading from disk.");
  const latest = await new Promise((resolve, reject) => file.getLatestVersion(resolve, reject));
  if (!latest || file !== ui.getCurrentFile() || file.isModified() || file.savingFile) throw new Error("The visible document changed while reading the disk version.");
  const expected = latest.getShadowPages();
  if (!expected?.length || expected.some(page => !page)) throw new Error("Could not read all pages of the saved diagram.");
  function contents(pages) {
    return pages.map(page => {
      ui.updatePageRoot(page);
      const model = new mxGraphModel();
      model.root = page.root;
      const xml = new mxCodec().encode(model);
      const view = page.viewState || {};
      return [page.getId(), page.getName(), view.pageFormat, view.background, mxUtils.getXml(xml)];
    });
  }
  const expectedContents = JSON.stringify(contents(expected));
  const matches = () => JSON.stringify(contents(ui.getPagesForXml(ui.getFileData(true)))) === expectedContents;
  const current = matches();
  if (!current) {
    await new Promise((resolve, reject) => file.synchronizeFile(resolve, reject, latest));
    if (file !== ui.getCurrentFile() || !matches()) throw new Error("The displayed pages still differ from the disk version.");
    file.handleFileSuccess?.(false);
  }
  return { verified: true, already_current: current, pages: expected.length, file_path: expectedPath };
}

export async function withEditor(cdp, action, args = []) {
  const group = "figweft-current-editor";
  async function remote(method, params) {
    const reply = await cdp(method, params);
    if (reply.exceptionDetails) throw new Error(reply.exceptionDetails.exception?.description || reply.exceptionDetails.text);
    return reply;
  }
  try {
    const proto = await remote("Runtime.evaluate", { expression: "EditorUi.prototype", objectGroup: group });
    const instances = await remote("Runtime.queryObjects", { prototypeObjectId: proto.result.objectId, objectGroup: group });
    const editor = await remote("Runtime.callFunctionOn", {
      objectId: instances.objects.objectId, functionDeclaration: locateEditor.toString(), objectGroup: group,
    });
    if (!editor.result.objectId) throw new Error("The current draw.io file could not be identified.");
    const result = await remote("Runtime.callFunctionOn", {
      objectId: editor.result.objectId, functionDeclaration: action.toString(), arguments: args.map(value => ({ value })),
      awaitPromise: true, returnByValue: true,
    });
    return result.result.value;
  } finally { await cdp("Runtime.releaseObjectGroup", { objectGroup: group }).catch(() => {}); }
}

export const currentDocument = (cdp) => withEditor(cdp, fileStatus);

// Runs in the renderer. The editor merges the live active page with every
// other page, including edits made before the user switched tabs.
export function snapshotData(pageName, currentPageOnly) {
  let root = this.getXmlFileData(true, currentPageOnly, true);
  if (root.nodeName === "mxGraphModel") {
    const model = root;
    root = model.ownerDocument.createElement("mxfile");
    const page = model.ownerDocument.createElement("diagram");
    page.setAttribute("id", this.currentPage?.getId() || "live-page");
    page.setAttribute("name", this.currentPage?.getName() || "Live drawing");
    page.appendChild(model);
    root.appendChild(page);
  }
  const pages = Array.from(root.getElementsByTagName("diagram"));
  if (!pages.length || pages.some(page => !page.getElementsByTagName("mxGraphModel").length)) {
    throw new Error("draw.io could not serialize every requested page.");
  }
  if (pageName) {
    const active = pages.find(page => page.getAttribute("id") === this.currentPage?.getId()) || pages[0];
    active.setAttribute("name", pageName);
  }
  for (const cell of root.getElementsByTagName("mxCell")) {
    const style = cell.getAttribute("style");
    if (style?.includes(";base64,")) {
      const repaired = style.replace(/((?:^|;)image=data:image\/[^;,]+);base64,/g, "$1,");
      if (repaired !== style) cell.setAttribute("style", repaired);
    }
  }
  root.setAttribute("compressed", "false");
  return { xml: mxUtils.getXml(root), pages: pages.length, documentPages: this.pages?.length || 1,
    sourcePath: this.getCurrentFile()?.fileObject?.path || null };
}

export async function reloadFromDisk(cdp, target) {
  const state = await currentDocument(cdp);
  if (!state.file_path || await realpath(target) !== await realpath(state.file_path)) {
    throw new Error("Open the requested .drawio file in the connected window before reload.");
  }
  return withEditor(cdp, syncDocument, [state.file_path]);
}
const markerSize = { type: "number", minimum: 0, description: "Arrowhead size in draw.io canvas units." };
export const markerProperties = {
  start_arrow_size: markerSize, end_arrow_size: markerSize,
  start_arrow_filled: { type: "boolean" }, end_arrow_filled: { type: "boolean" },
};

export function markerStyle(args) {
  const result = {};
  for (const end of ["start", "end"]) {
    const size = args[end + "_arrow_size"];
    const filled = args[end + "_arrow_filled"];
    if (size !== undefined) {
      if (!Number.isFinite(size) || size < 0) throw new Error("Arrowhead size must be a nonnegative number.");
      result[end + "Size"] = size;
    }
    if (filled !== undefined) {
      if (typeof filled !== "boolean") throw new Error("Arrowhead fill must be true or false.");
      result[end + "Fill"] = Number(filled);
    }
  }
  return result;
}
