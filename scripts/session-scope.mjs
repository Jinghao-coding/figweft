import { createHash } from "node:crypto";
import os from "node:os";
import path from "node:path";

function key(id) {
  return createHash("sha256").update(id).digest("hex").slice(0, 24);
}

// Commands in one chat can resume a document. Unrelated chats must never
// inherit its active working copy, even when run from the same checkout.
export function sessionIdentity(env = process.env) {
  return env.CODEX_THREAD_ID || env.CODEX_SESSION_ID || env.TERM_SESSION_ID;
}

export function cliRoot(env = process.env) {
  const explicit = env.FIGWEFT_STATE_DIR || env.FIGWEFT_MAC_DIR;
  if (explicit) return path.resolve(explicit);
  const root = path.join(os.homedir(), ".local", "state", "figweft", "cli");
  const thread = sessionIdentity(env);
  return thread ? path.join(root, key(thread)) : root;
}

export function isolatedDirectory(env = process.env) {
  const id = env.FIGWEFT_ISOLATED_SESSION;
  if (id == null) return null;
  if (!id.trim()) throw new Error("Choose a non-empty isolated session name.");
  return path.join(cliRoot(env), "isolated", key(id));
}

// Generated stdio configurations use the same Node arguments in each client.
// Apply the scope before any server resolves its state directory or backend.
export function configureServerSession() {
  if (process.argv[2] === "--isolated") {
    const name = process.argv[3];
    if (!name?.trim()) throw new Error("--isolated needs a session name.");
    process.env.FIGWEFT_ISOLATED_SESSION = name;
  }
}

function desktopOnly(name) {
  if (name.startsWith("drawio_live_")) {
    return !["drawio_live_get_capabilities", "drawio_live_plan_reconstruction"].includes(name);
  }
  return ["drawio_open", "drawio_export", "powerpoint_activate_slide", "powerpoint_close_presentation",
    "powerpoint_quit_application", "powerpoint_refresh", "powerpoint_verify_wps_slide", "powerpoint_officejs_status"].includes(name);
}

export function sessionTools(tools) {
  return process.env.FIGWEFT_ISOLATED_SESSION == null ? tools : tools.filter(tool => !desktopOnly(tool.name));
}

export function checkBackgroundTool(name, args) {
  if (process.env.FIGWEFT_ISOLATED_SESSION == null) return;
  if (desktopOnly(name)) {
    throw new Error("An isolated background session does not open, close or control desktop windows.");
  }
  if (args.overwrite) throw new Error("Use a new output path in an isolated session.");
  if (name === "powerpoint_set_focus_policy" && args.focus_policy !== "preserve") {
    throw new Error("An isolated background session cannot foreground a window.");
  }
  if (name === "powerpoint_set_backend" && !["auto", "ooxml"].includes(args.backend)) {
    throw new Error("An isolated session uses editable OOXML copies only.");
  }
}
