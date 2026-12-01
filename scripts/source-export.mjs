import { execFile } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const execute = promisify(execFile);
const exporter = fileURLToPath(new URL("./export_figure.py", import.meta.url));

export function sourceExportTool(name, extension) {
  return {
    name,
    description: "Export the objects of a saved " + extension + " file as editable, standalone Python 3 source.",
    inputSchema: {
      type: "object",
      required: ["input_path", "output_path"],
      properties: {
        input_path: { type: "string", description: "Path to the saved " + extension + " file." },
        output_path: { type: "string", description: "New .py file for the generated source." },
      },
      additionalProperties: false,
    },
  };
}

export async function exportSource(args, extension) {
  if (path.extname(args.input_path).toLowerCase() !== extension) throw new Error("Expected a " + extension + " input.");
  return runPythonJson(exporter, [path.resolve(args.input_path), path.resolve(args.output_path)]);
}

export async function runPythonJson(script, argv, python, input) {
  const candidates = python ? [[python.executable, ...python.args]] : process.env.FIGWEFT_PYTHON ? [[process.env.FIGWEFT_PYTHON]] :
    process.platform === "win32" ? [["py", "-3"], ["python"]] : [["python3"]];
  for (const [command, ...prefix] of candidates) {
    try {
      const job = execute(command, [...prefix, script, ...argv], {
        windowsHide: true, ...(input === undefined ? {} : { maxBuffer: 16 * 1024 * 1024 }),
      });
      if (input !== undefined) {
        job.child.stdin.on("error", () => {}); // A failed interpreter can exit before reading stdin.
        job.child.stdin.end(input, "utf8");
      }
      const { stdout } = await job;
      return JSON.parse(stdout);
    } catch (error) {
      if (error.code !== "ENOENT") throw new Error(error.stderr?.trim() || error.message);
    }
  }
  throw new Error("Install Python 3 or set FIGWEFT_PYTHON to its executable.");
}
