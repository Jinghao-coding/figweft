import { readFile } from "node:fs/promises";

const { version } = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));
const changelog = await readFile(new URL("../CHANGELOG.md", import.meta.url), "utf8");

// Keep the preview and earlier releases out of the text published for this version.
const release = changelog.split(/^## /m).slice(1).find(entry => entry.split(/\s/, 1)[0] === version);
if (!release) throw new Error(`Add release notes for ## ${version} to CHANGELOG.md.`);

const [heading, ...sections] = release.trim().split(/^### /m);
for (const [index, language] of ["English", "中文"].entries()) {
  const [title, ...body] = (sections[index] || "").split(/\r?\n/);
  if (title.trim() !== language || !body.join("").trim()) {
    throw new Error(`CHANGELOG.md needs a nonempty ### ${language} section for ${version}. Put English first, then 中文.`);
  }
}

if (!process.argv.includes("--check")) {
  console.log(`# FigWeft v${heading.trim()}\n\n${sections.map(section => "## " + section.trim()).join("\n\n")}`);
}
