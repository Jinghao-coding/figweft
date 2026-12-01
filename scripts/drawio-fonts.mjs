import { randomUUID } from "node:crypto";

// Chromium reports the fonts used to paint glyphs, including fallback inside
// a mixed-script label. The cell's fontFamily alone only names the requested face.
export async function renderedFonts(cdp, graphLookup, cellId) {
  const group = "figweft-fonts-" + randomUUID();
  try {
    await cdp("DOM.enable");
    await cdp("CSS.enable");
    await cdp("DOM.getDocument", { depth: 0 });
    const remote = await cdp("Runtime.evaluate", { objectGroup: group, awaitPromise: true, expression: `(async () => {
      ${graphLookup}
      const cell = graph.getModel().getCell(${JSON.stringify(cellId)});
      if (!cell) throw new Error("Cell not found: " + ${JSON.stringify(cellId)});
      await document.fonts.ready;
      graph.view.validate();
      const text = graph.view.getState(cell)?.text;
      if (!text?.node) throw new Error("The cell has no visible rendered label.");
      return { node: text.node, family: graph.getCellStyle(cell).fontFamily || text.family || "" };
    })()` });
    if (remote.exceptionDetails) throw new Error(remote.exceptionDetails.exception?.description || remote.exceptionDetails.text);
    const { result } = await cdp("Runtime.getProperties", { objectId: remote.result.objectId, ownProperties: true });
    const get = name => result.find(prop => prop.name === name).value;
    const { node } = await cdp("DOM.describeNode", { objectId: get("node").objectId, depth: -1 });
    const parents = [];
    function visit(element) {
      const children = element.children || [];
      if (children.some(child => child.nodeType === 3 && child.nodeValue.trim())) parents.push(element.backendNodeId);
      for (const child of children) if (child.nodeType === 1) visit(child);
    }
    visit(node);
    const families = new Set();
    if (parents.length) {
      const { nodeIds } = await cdp("DOM.pushNodesByBackendIdsToFrontend", { backendNodeIds: parents });
      for (const nodeId of nodeIds) {
        const { fonts } = await cdp("CSS.getPlatformFontsForNode", { nodeId });
        for (const font of fonts) if (font.glyphCount > 0) families.add(font.familyName);
      }
    }
    return { cell_id: cellId, requested_family: get("family").value, rendered_families: [...families] };
  } finally {
    await cdp("Runtime.releaseObjectGroup", { objectGroup: group }).catch(() => {});
  }
}
