import { realpath } from "node:fs/promises";

// Runs in the draw.io renderer. Match the editor attached to the displayed graph.
function locateEditor() {
  return this.find(ui => ui.editor?.graph === window.__codexDrawioGraph && typeof ui.getCurrentFile === "function");
}

function fileStatus() {
  const file = this.getCurrentFile();
  return { file_path: file?.fileObject?.path || null, page: this.currentPage?.getName?.() || null, modified: file?.isModified?.() ?? null };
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

export async function reloadFromDisk(cdp, target) {
  const state = await currentDocument(cdp);
  if (!state.file_path || await realpath(target) !== await realpath(state.file_path)) {
    throw new Error("Open the requested .drawio file in the connected window before reload.");
  }
  return withEditor(cdp, syncDocument, [state.file_path]);
}
