// Invoked by osascript -l JavaScript. Operate only on the uniquely named WPS preview.
ObjC.import("CoreGraphics");

function run([action, title, pid]) {
  if (action === "check") {
    const session = ObjC.deepUnwrap(ObjC.castRefToObject($.CGSessionCopyCurrentDictionary()));
    if (!session || session.CGSSessionScreenIsLocked) throw new Error("Unlock the desktop to verify a WPS preview.");
    return "ready";
  }
  if (action === "lookup" || action === "capture") {
    const info = ObjC.deepUnwrap(ObjC.castRefToObject($.CGWindowListCopyWindowInfo(17, 0)));
    const matches = info.filter(w => w.kCGWindowOwnerPID === Number(pid) &&
      w.kCGWindowLayer === 0 && w.kCGWindowName === title);
    if (action === "lookup" && matches.length === 0) return "";
    if (matches.length !== 1) throw new Error("The WPS preview is not visible. Check Screen Recording access.");
    return String(matches[0].kCGWindowNumber);
  }
  if (action !== "close") throw new Error("Unknown WPS preview operation.");
  const proc = Application("System Events").applicationProcesses.whose({unixId: Number(pid)})()[0];
  if (!proc || !proc.windows.length || proc.windows[0].name() !== title) {
    throw new Error("The verified preview is not the selected WPS tab.");
  }
  const bars = proc.menuBars[0].menuBarItems;
  const file = ["File", "文件", "檔案"].map(name => bars.byName(name)).find(menu => menu.exists());
  if (!file) throw new Error("WPS File menu not found.");
  const items = file.menus[0].menuItems;
  const close = ["Close", "关闭", "關閉", "Close Document", "关闭文档"].map(name => items.byName(name))
    .find(item => item.exists() && item.enabled());
  if (!close || proc.windows[0].name() !== title) throw new Error("WPS preview close action unavailable.");
  close.actions.byName("AXPress").perform();
  return "requested";
}
