#!/usr/bin/env node
import { spawn } from "node:child_process";
import { promises as fs } from "node:fs";
import os from "node:os";
import { checkFileArgs, atomicWrite } from "./file-access.mjs";
import path from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const endpoints = {
  file: ["server.mjs", "drawio_"],
  word: ["server.mjs", "word_"],
  live: ["live-server.mjs", "drawio_live_"],
  ppt: ["powerpoint-server.mjs", "powerpoint_"],
};
const usage = `figweft doctor
figweft <file|live|ppt|word> list
figweft <group> <tool> --json '{"key":"value"}' [--output preview.png]
figweft <group> session     (one {"tool":"…","arguments":{…}} per input line)
figweft mcp-config | opencode-config | dsh-config   (print configuration for this checkout)
Use --state-dir DIR to select the OOXML working session and --backend ooxml|officejs|com|auto for presentations.`;
const here = path.dirname(fileURLToPath(import.meta.url));
const version = JSON.parse(await fs.readFile(new URL("../package.json", import.meta.url))).version;

function connect(group, env) {
  const server = spawn(process.execPath, [path.join(here, endpoints[group][0])], { stdio: ["pipe", "pipe", "inherit"], env });
  const output = createInterface({ input: server.stdout });
  let serial = 0;
  const pending = new Map();
  function rejectAll(error) {
    for (const wait of pending.values()) wait.reject(error);
    pending.clear();
  }
  server.on("error", rejectAll);
  server.stdin.on("error", rejectAll);
  server.on("exit", (code, signal) => rejectAll(new Error(group + " MCP server exited: " + (signal || code))));
  output.on("line", line => {
    try {
      const reply = JSON.parse(line);
      const wait = pending.get(reply.id);
      if (!wait) return;
      pending.delete(reply.id);
      if (reply.error) wait.reject(new Error(reply.error.message));
      else wait.resolve(reply.result);
    } catch (error) { rejectAll(error); }
  });
  function request(method, params, timeout = 300000) {
    const id = ++serial;
    let timer;
    return new Promise((resolve, reject) => {
      timer = setTimeout(() => reject(new Error(group + " timed out during " + method)), timeout);
      pending.set(id, { resolve, reject });
      server.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
    }).finally(() => { clearTimeout(timer); pending.delete(id); });
  }
  return {
    request,
    async initialize() {
      const handshake = await request("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "figweft", version } }, 15000);
      server.stdin.write('{"jsonrpc":"2.0","method":"notifications/initialized"}\n');
      return handshake.serverInfo;
    },
    close() { output.close(); server.stdin.end(); server.kill(); },
  };
}

async function diagnose() {
  const checks = [];
  const probes = { file: "drawio_status", live: "drawio_live_get_capabilities", ppt: "powerpoint_officejs_status" };
  for (const [group, name] of Object.entries(probes)) {
    const client = connect(group, process.env);
    try {
      const server = await client.initialize();
      const { tools } = await client.request("tools/list", {}, 15000);
      const reply = await client.request("tools/call", { name, arguments: {} }, 20000);
      if (reply.isError) throw new Error(reply.content?.[0]?.text || "Tool call failed.");
      const status = reply.structuredContent ?? {};
      checks.push({ group, server: server.name, version: server.version, tools: tools.length, probe: name, ok: true,
        ...(group === "ppt" ? { officejs_connected: status.connected } : {}) });
    } catch (err) { checks.push({ group, ok: false, error: err.message }); }
    finally { client.close(); }
  }
  return { ok: checks.every(c => c.ok), servers: checks };
}

async function runTool(client, group, command, args, outPath) {
  if (!command || !args || typeof args !== "object" || Array.isArray(args)) throw new Error("Expected a tool name and an arguments object.");
  const prefix = endpoints[group][1];
  const name = command.startsWith(prefix) ? command : prefix + command.replaceAll("-", "_");
  const reply = await client.request("tools/call", { name, arguments: args });
  if (reply.isError) throw new Error(reply.structuredContent?.error || reply.content?.[0]?.text || "Tool call failed.");
  const result = reply.structuredContent ?? reply.content?.find(item => item.type === "text")?.text;
  const image = reply.content?.find(item => item.type === "image");
  if (image && outPath) {
    const { output_path } = await checkFileArgs({ output_path: outPath });
    await atomicWrite(output_path, Buffer.from(image.data, "base64"));
  }
  return { ok: true, tool: name, result, ...(image ? (outPath ? { image_path: outPath } : { image }) : {}) };
}

async function main() {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: {
    json: { type: "string", default: "{}" }, output: { type: "string" }, backend: { type: "string" },
    "state-dir": { type: "string" }, help: { type: "boolean" }, version: { type: "boolean" },
  } });
  const [group, command] = positionals;
  const print = (value) => console.log(JSON.stringify(value));
  if (values.version) return console.log(version);
  if (values.help || !group || group === "help") return console.log(usage);
  if (["mcp-config", "opencode-config", "dsh-config"].includes(group)) {
    const { mcpServers } = JSON.parse(await fs.readFile(new URL("../.codex-plugin/servers.json", import.meta.url)));
    const entries = Object.entries(mcpServers).map(([name, server]) => [
      name, { command: process.execPath, args: [path.resolve(here, "..", server.args[0])] },
    ]);
    if (group === "dsh-config") {
      // Quoted JSON strings and arrays are valid YAML, including Windows paths.
      const rows = entries.flatMap(([name, { command, args }]) => [
        "    - id: " + name, "      name: '@deepseek-ai/dsh-mcp-client'", "      config:",
        "        serverName: " + name, "        transport: stdio", "        command: " + JSON.stringify(command),
        "        args: " + JSON.stringify(args),
      ]);
      return console.log(["- insert:", ...rows].join("\n"));
    }
    if (group === "opencode-config") {
      const servers = Object.fromEntries(entries.map(([name, { command, args }]) => [name, { type: "local", command: [command, ...args] }]));
      return console.log(JSON.stringify({ $schema: "https://opencode.ai/config.json", mcp: { servers }, skills: [path.resolve(here, "..", "skills")] }, null, 2));
    }
    return console.log(JSON.stringify({ mcpServers: Object.fromEntries(entries) }, null, 2));
  }
  if (group === "doctor") {
    const result = await diagnose();
    print(result);
    if (!result.ok) process.exitCode = 1;
    return;
  }
  if (!Object.hasOwn(endpoints, group) || !command) throw new Error(usage);
  const env = { ...process.env };
  if (values.backend) {
    if (!["auto", "officejs", "ooxml", "com"].includes(values.backend)) throw new Error("Unknown presentation backend.");
    env.FIGWEFT_PPT_BACKEND = values.backend;
  }
  if (group === "ppt") env.FIGWEFT_STATE_DIR = path.resolve(values["state-dir"] || env.FIGWEFT_STATE_DIR || path.join(os.homedir(), ".local", "state", "figweft", "cli"));
  const client = connect(group, env);
  try {
    await client.initialize();
    if (command === "list") {
      const list = await client.request("tools/list", {});
      return print({ ...list, tools: list.tools.filter(tool => tool.name.startsWith(endpoints[group][1])) });
    }
    if (command === "session") {
      const input = createInterface({ input: process.stdin, crlfDelay: Infinity });
      for await (const line of input) {
        if (!line.trim()) continue;
        try {
          const item = JSON.parse(line);
          print(await runTool(client, group, item.tool, item.arguments || {}, item.output));
        } catch (err) { print({ ok: false, error: err.message }); process.exitCode = 1; break; }
      }
    } else print(await runTool(client, group, command, JSON.parse(values.json), values.output));
  } finally { client.close(); }
}
main().catch(error => { console.error(JSON.stringify({ ok: false, error: error.message })); process.exitCode = 1; });
