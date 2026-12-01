import { fileURLToPath } from "node:url";
import { pythonWith } from "./python-runtime.mjs";
import { runPythonJson } from "./source-export.mjs";

const inputPath = { type: "string", description: "Existing Word or WPS Writer .docx file." };
const paragraph = {
  type: "integer",
  minimum: 1,
  description: "Paragraph number from word_inspect, including paragraphs in table cells.",
};

const edit = {
  type: "object",
  additionalProperties: false,
  required: ["paragraph"],
  anyOf: [
    { required: ["find", "replacement"], properties: { type: { const: "replace_text" } } },
    { required: ["type", "style"], properties: { type: { const: "set_paragraph_style" } } },
    { required: ["type", "text"], properties: { type: { const: "insert_paragraph_after" } } },
  ],
  properties: {
    paragraph,
    type: { type: "string", enum: ["replace_text", "set_paragraph_style", "insert_paragraph_after"] },
    find: { type: "string", minLength: 1 },
    replacement: { type: "string" },
    text: { type: "string" },
    style: { type: "string", description: "An existing paragraph style ID." },
    occurrence: { type: "integer", minimum: 1, description: "Select a repeated match in the paragraph (1-based)." },
  },
};

export const wordTools = [
  {
    name: "word_inspect",
    description: "Read numbered body paragraphs, heading style IDs and table cell locations from a native DOCX.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["input_path"],
      properties: {
        input_path: inputPath,
        offset: { type: "integer", minimum: 0, default: 0 },
        limit: { type: "integer", minimum: 1, maximum: 500, default: 100 },
        include_styles: { type: "boolean", default: false, description: "List this document’s paragraph style IDs and display names." },
      },
    },
  },
  {
    name: "word_edit",
    description: "Replace text, apply a paragraph style or insert a paragraph in a native DOCX. Address body and table-cell paragraphs by their original inspection numbers. Write a new file after all edits succeed.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["input_path", "output_path", "edits"],
      properties: {
        input_path: inputPath,
        output_path: { type: "string", description: "New .docx file." },
        edits: { type: "array", minItems: 1, items: edit },
      },
    },
  },
];

export async function wordDocument(action, args) {
  const python = await pythonWith("lxml.etree", "Native Word editing requires Python with lxml.");
  const script = fileURLToPath(new URL("./word_document.py", import.meta.url));
  return runPythonJson(script, [action], python, JSON.stringify(args));
}
