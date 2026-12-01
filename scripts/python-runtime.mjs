import { execFile } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const execute = promisify(execFile);
const scripts = path.dirname(fileURLToPath(import.meta.url));
const found = new Map();

export async function pythonWith(moduleName, requirement) {
  if (found.has(moduleName)) return found.get(moduleName);
  const candidates = [
    { executable: process.env.FIGWEFT_PYTHON, args: [] },
    { executable: path.join(os.homedir(), ".local", "share", "figweft", "python", process.platform === "win32" ? "Scripts/python.exe" : "bin/python3"), args: [] },
    { executable: path.join(scripts, ".venv", process.platform === "win32" ? "Scripts/python.exe" : "bin/python3"), args: [] },
    {
      executable: process.platform === "win32"
        ? path.join(os.homedir(), ".cache", "codex-runtimes", "codex-primary-runtime", "dependencies", "python", "python.exe")
        : path.join(os.homedir(), ".cache", "codex-runtimes", "codex-primary-runtime", "dependencies", "python", "bin", "python3"),
      args: [],
    },
    {
      executable: process.platform === "win32"
        ? path.join(os.homedir(), ".cache", "codex-runtimes", "codex-primary-runtime", "dependencies", "python", "bin", "python.exe")
        : null,
      args: [],
    },
    { executable: process.platform === "win32" ? "python.exe" : "python3", args: [] },
    { executable: process.platform === "win32" ? "py.exe" : "/opt/homebrew/bin/python3", args: process.platform === "win32" ? ["-3"] : [] },
    { executable: process.platform === "win32" ? null : "/usr/local/bin/python3", args: [] },
  ].filter((candidate) => candidate.executable);
  const failures = [];
  for (const candidate of candidates) {
    try {
      await execute(candidate.executable, [...candidate.args, "-c", "import " + moduleName], { windowsHide: true });
      found.set(moduleName, candidate);
      return candidate;
    } catch (error) {
      failures.push(candidate.executable + ": " + String(error.message || error).split("\n")[0]);
    }
  }
  throw new Error(requirement + " Set FIGWEFT_PYTHON to a compatible interpreter. Checked " + failures.join(", "));
}
