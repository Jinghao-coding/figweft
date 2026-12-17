import { execFile } from "node:child_process";
import { constants, existsSync, promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

function pathApi(platform) {
  return platform === "win32" ? path.win32 : path.posix;
}

function expandHome(value, platform, homeDir) {
  if (!value) return value;
  if (value === "~") return homeDir;
  if (value.startsWith("~/") || value.startsWith("~\\")) {
    const relative = value.slice(2).replace(/[\\/]+/g, pathApi(platform).sep);
    return pathApi(platform).join(homeDir, relative);
  }
  return value;
}

export function drawioExecutableCandidates({ platform = process.platform, env = process.env, homeDir = os.homedir() } = {}) {
  const platformPath = pathApi(platform);
  if (platform === "win32") {
    return [
      env.ProgramFiles && platformPath.join(env.ProgramFiles, "draw.io", "draw.io.exe"),
      env["ProgramFiles(x86)"] && platformPath.join(env["ProgramFiles(x86)"], "draw.io", "draw.io.exe"),
      env.LOCALAPPDATA && platformPath.join(env.LOCALAPPDATA, "Programs", "draw.io", "draw.io.exe"),
      env.LOCALAPPDATA && platformPath.join(env.LOCALAPPDATA, "draw.io", "draw.io.exe"),
    ].filter(Boolean);
  }

  if (platform === "darwin") {
    return [
      "/Applications/draw.io.app/Contents/MacOS/draw.io",
      platformPath.join(homeDir, "Applications", "draw.io.app", "Contents", "MacOS", "draw.io"),
    ];
  }

  return ["/usr/bin/drawio", "/usr/local/bin/drawio", "/snap/bin/drawio", "/opt/drawio/drawio"];
}

export function resolveDrawioExecutable({
  platform = process.platform,
  env = process.env,
  homeDir = os.homedir(),
  exists = existsSync,
} = {}) {
  const configured = expandHome(env.DRAWIO_PATH?.trim(), platform, homeDir);
  if (configured) return { executable: configured, source: "DRAWIO_PATH" };

  for (const candidate of drawioExecutableCandidates({ platform, env, homeDir })) {
    if (exists(candidate)) return { executable: candidate, source: "auto-detected" };
  }

  return {
    executable: platform === "win32" ? "draw.io.exe" : "drawio",
    source: "PATH fallback",
  };
}

export function drawioInstallHint() {
  return "Install the draw.io desktop app from https://www.drawio.com/ or set DRAWIO_PATH to its executable.";
}

async function executableFile(executable) {
  const candidates = path.basename(executable) === executable
    ? (process.env.PATH || "").split(path.delimiter).filter(Boolean).map(dir => path.resolve(dir, executable))
    : [executable];
  const suffixes = process.platform === "win32" && !/\.(exe|com)$/i.test(executable) ? [".com", ".exe"] : [""];
  for (const candidate of candidates) {
    for (const suffix of suffixes) {
      const file = candidate + suffix;
      try {
        if (!(await fs.stat(file)).isFile()) continue;
        await fs.access(file, constants.X_OK);
        return file;
      } catch {
        // A missing or inaccessible PATH entry does not rule out a later match.
      }
    }
  }
  return null;
}

// Electron initializes the application even for --version. Read bundle metadata
// when available and keep routine status checks independent of the desktop.
async function bundleVersion(file) {
  if (process.platform !== "darwin") return "unknown";
  try {
    const resolved = await fs.realpath(file);
    if (/\.app\/Contents\/MacOS\/[^/]+$/.test(resolved)) {
      const plist = path.resolve(path.dirname(resolved), "..", "Info.plist");
      const { stdout } = await execFileAsync("/usr/bin/plutil",
        ["-extract", "CFBundleShortVersionString", "raw", plist], { timeout: 3000 });
      return stdout.trim() || "unknown";
    }
  } catch {
    // A readable version is optional for discovery.
  }
  return "unknown";
}

export async function inspectDrawioExecutable({ executable, source }) {
  const file = await executableFile(executable);
  return {
    available: Boolean(file), path: file || executable, detection: source,
    version: file ? await bundleVersion(file) : "unknown",
    ...(!file && { error: `No executable draw.io file found at ${executable}. ${drawioInstallHint()}` }),
  };
}
