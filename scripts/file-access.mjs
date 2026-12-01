import { randomUUID } from "node:crypto";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";

async function resolveTarget(file) {
  // Resolve existing components, including symlinks. A missing final name is
  // valid for outputs, while a dangling link must not become an output target.
  try {
    return await fs.realpath(file);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    const info = await fs.lstat(file).catch((e) => {
      if (e.code !== "ENOENT") throw e;
    });
    if (info?.isSymbolicLink()) throw new Error("The selected file is a dangling symbolic link.");
    const parent = path.dirname(file);
    if (parent === file) throw error;
    return path.join(await resolveTarget(parent), path.basename(file));
  }
}

export async function checkFileArgs(args) {
  const configured = process.env.FIGWEFT_ALLOWED_ROOT;
  if (!configured) return args;
  const root = await fs.realpath(path.resolve(configured));
  async function resolveArgs(value) {
    if (Array.isArray(value)) return Promise.all(value.map(resolveArgs));
    if (!value || typeof value !== "object") return value;
    const result = { ...value };
    for (const [key, item] of Object.entries(value)) {
      if (["file_path", "input_path", "output_path", "image_path", "reference_path"].includes(key) && typeof item === "string" && item) {
        const expanded = /^~[\\/]/.test(item) ? path.join(os.homedir(), item.slice(2)) : item;
        const resolved = await resolveTarget(path.resolve(expanded));
        const relative = path.relative(root, resolved);
        if (relative === ".." || relative.startsWith(".." + path.sep) || path.isAbsolute(relative)) {
          throw new Error("File is outside FIGWEFT_ALLOWED_ROOT: " + item);
        }
        result[key] = resolved;
      } else if (item && typeof item === "object") {
        result[key] = await resolveArgs(item);
      }
    }
    return result;
  }
  return resolveArgs(args);
}

export async function atomicWrite(target, data, overwrite = false) {
  const dir = path.dirname(target);
  await fs.mkdir(dir, { recursive: true });
  const temporary = path.join(dir, ".figweft-" + randomUUID() + ".tmp");
  try {
    await fs.writeFile(temporary, data, { flag: "wx" });
    if (overwrite) await fs.rename(temporary, target);
    else await fs.link(temporary, target);
  } finally {
    await fs.rm(temporary, { force: true });
  }
}

export async function readImage(file, mime) {
  const maxBytes = Number(process.env.FIGWEFT_MAX_IMAGE_BYTES || 64 * 1024 * 1024);
  if (!Number.isSafeInteger(maxBytes) || maxBytes <= 0) throw new Error("FIGWEFT_MAX_IMAGE_BYTES must be a positive integer.");
  const handle = await fs.open(file);
  try {
    if ((await handle.stat()).size > maxBytes) throw new Error("Image exceeds FIGWEFT_MAX_IMAGE_BYTES.");
    const data = await handle.readFile();
    if (data.length > maxBytes) throw new Error("Image exceeds FIGWEFT_MAX_IMAGE_BYTES.");
    const signatures = {
      "image/png": () => data.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])),
      "image/jpeg": () => data[0] === 255 && data[1] === 216 && data[2] === 255,
      "image/gif": () => /^GIF8[79]a/.test(data.toString("ascii", 0, 6)),
      "image/webp": () => data.toString("ascii", 0, 4) === "RIFF" && data.toString("ascii", 8, 12) === "WEBP",
      "image/svg+xml": () => /<svg(?:\s|>)/i.test(data.toString("utf8", 0, 8192)),
    };
    if (!signatures[mime]?.()) throw new Error("Image contents do not match " + mime + ": " + file);
    return data;
  } finally {
    await handle.close();
  }
}
