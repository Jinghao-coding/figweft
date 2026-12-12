# FigWeft user guide

[Home](../README.md) · [简体中文](guide.zh-CN.md)

Run shell examples from the repository root.

## Other clients

### Claude Code

Run these commands inside Claude Code.

```text
/plugin marketplace add Jinghao-coding/figweft
/plugin install figweft@figweft
/reload-plugins
```

### OpenCode, DeepSeek Harness, and Antigravity CLI

Keep a local checkout for the server scripts and drawing skills.

```sh
git clone https://github.com/Jinghao-coding/figweft.git
cd figweft
```

| Client | Run from the checkout | What to copy into the client configuration |
| --- | --- | --- |
| OpenCode 2 | `node scripts/figweft.mjs opencode-config` | Merge `mcp.servers` and `skills` into your OpenCode configuration. Run `opencode mcp list` to see the connections. [OpenCode configuration](https://opencode.ai/docs/mcp-servers/#config) |
| DeepSeek Harness | `node scripts/figweft.mjs dsh-config > figweft.patch.yml` | Run `dsh web --patch ./figweft.patch.yml`. For a persistent installation, append the generated YAML list item once to the profile’s `cordis.patch.yml`. [Harness MCP client](https://github.com/deepseek-ai/deepseek-harness/tree/master/packages/mcp/mcp-client) |
| Google Antigravity CLI | `node scripts/figweft.mjs mcp-config` | Merge the entries into `mcpServers` in `~/.gemini/config/mcp_config.json` and open `/mcp` in the CLI. [Antigravity MCP configuration](https://antigravity.google/docs/mcp) |
| Other MCP clients with stdio support | `node scripts/figweft.mjs mcp-config` | Add the three `mcpServers` entries using the absolute paths in the output. |

DeepSeek Harness discovers skills under `~/.dsh/skills/<skill-name>/`. Each skill directory can link to this checkout. On a cold OpenCode start, repeat `opencode mcp list` in the same project after initialization. [Harness skill discovery](https://github.com/deepseek-ai/deepseek-harness/tree/master/packages/skill/skill-filesystem) · [OpenCode startup issue](https://github.com/anomalyco/opencode/issues/63053)

## Drawing applications

| Target | Setup | Where edits appear |
| --- | --- | --- |
| draw.io | draw.io Desktop | On the canvas, as editable nodes, labels, and connectors. |
| PowerPoint on Windows | Desktop Microsoft PowerPoint | In the open presentation through COM. |
| PowerPoint on macOS | PowerPoint with the FigWeft Live task pane, or Python 3 with `python-pptx` for file editing | In the open presentation through Office.js, or in a PPTX working copy. |
| WPS Presentation on Windows or macOS | WPS and Python 3 with `python-pptx` | In a separate PPTX working copy that you can open in WPS. |
| Word or WPS Writer | Python 3 with `lxml` | Body and table edits in a new DOCX copy. |

Specify which parts of a slide you want to edit later. For example, attach an illustration and a data table and ask for the following slide.

> Make one WPS slide. Keep the illustration as one picture, put the title in an editable text box, and use a native table for the data. Save it as `slides.pptx`.

For a diagram you intend to edit in WPS, ask “Redraw this architecture in WPS with editable modules, labels and connectors.” FigWeft uses native slide objects. Select a connector to change its line weight or arrowhead.

<details>
<summary>Connect the macOS PowerPoint task pane</summary>

1. From the repository root, run `npm run officejs:prepare`. Review the generated localhost certificate at the reported path and trust it in Keychain Access.
2. Run `npm run officejs:sideload` and restart PowerPoint.
3. In your FigWeft chat, call `powerpoint_officejs_status` to start the bridge. Open **FigWeft Live** under **Insert → My Add-ins** in PowerPoint. Call the status tool again and check that `connected` is `true`.

</details>

<details>
<summary>Batch edits and refresh an open document</summary>

- **draw.io.** `drawio_live_draw_sequence` applies a batch of edits in order. If another program changes the open file, pass its path to `drawio_live_reload_from_disk`. The tool checks for pending edits and verifies the displayed pages against the saved file.
- **Fonts and alignment in draw.io.** Change a cell’s `font_family`, `font_size`, `text_align`, or `vertical_align` while keeping its other styles. Call `drawio_live_inspect_fonts` with its `cell_id` to see the requested font and the fonts actually used for the label. To align a row around a fixed reference shape, include its ID in `cell_ids` and pass it as `anchor_id` to `drawio_live_align_cells`.
- **Stroke widths.** For a paper image, use `file measure-reference-stroke` with `input_path`, `start` and `end` pixel coordinates on one shaft. It reports an estimated width in pixels, ink color, and interruptions. On a native draw.io diagram, pass `cell_ids` and `include_line_styles=true` to `live inspect`, then set `stroke_width` on `live update-cell`. In WPS use `ppt inspect` with `include_line_styles=true` and set `line_width` in points on `ppt update-shape`. A width-only edit keeps the dash and arrowhead settings.
- **SVG labels in slides and vector editors.** On a formatted label such as `<b>Scheduler</b> ABC`, set `convert_to_svg=true`, save the diagram, and export with `drawio_export`. Supported labels become native SVG text. [SVG text compatibility](https://www.drawio.com/docs/manual/export/svg-export-text-problems/)
- **Multi-page diagrams.** `drawio_live_save_snapshot` saves all pages and the current canvas edits. To export just the visible page, set `current_page_only=true` and choose a separate output file.
- **Editing a PPTX template.** In the OOXML backend, update a text box or table cell by name to retain existing paragraph settings, character formatting, and links on unchanged text. Set `font_name` to apply the same typeface to Chinese and Latin text.
- **Edit one arrow.** In draw.io, use `live update-cell` with the edge ID and a new `target`. To move only the second bend, pass `"waypoint":{"index":1,"y":110}`. In PowerPoint or WPS, use `ppt update-shape` with the connector’s name, slide index and `target_name`. The other end keeps its attachment. In Office.js, FigWeft can reroute connectors it created when a linked shape moves through the add-in.
- **Check the WPS rendering.** Open the deck with `host_application=wps`, then call `ppt verify-wps-slide` with `slide_index` and an absolute PNG `output_path`. On macOS this captures the WPS window, including the editor controls. On Windows it uses WPS Presentation COM to export the slide. The verification copy closes after capture. To leave a preview open for another person, use `ppt refresh` with `preview_copy=true`. Close that snapshot later with `ppt close-presentation`, its `preview_id` and `confirm=true`.

</details>

## Export to Python

Run either example from the repository root. Set `input_path` to your saved file if it lives elsewhere. After the first command, edit a label or coordinate in one of the `obj_…` variables in the generated `.py` file. The second command builds a new document. The exporter and generated scripts use only the Python 3 standard library. Choose a new filename for each output.

**draw.io diagram**

```sh
node scripts/figweft.mjs file export-python --json '{"input_path":"scheduler.drawio","output_path":"scheduler.py"}'
python3 scheduler.py scheduler-revised.drawio
```

**PowerPoint or WPS presentation**

```sh
node scripts/figweft.mjs ppt export-python --json '{"input_path":"slides.pptx","output_path":"slides.py"}'
python3 slides.py slides-revised.pptx
```

The PPTX script exposes slide and chart XML as Python functions and preserves images, embedded workbooks, and their relationships. Use **Edit Data** in Office to update chart values and the embedded workbook together.

## CLI and diagnostics

The CLI calls the same three local MCP services as the plugins. You can use it directly in a terminal, including with clients that lack a `node_repl` tool. Run the commands from the repository root.

| Command | When to use it |
| --- | --- |
| `node scripts/figweft.mjs doctor` | If a client reports `unsupported call`, test each service's handshake, tool discovery, and a read-only call. |
| `node scripts/figweft.mjs live list` | List draw.io canvas tools. Use `file list` for saved diagrams, `ppt list` for presentations and `word list` for documents. |
| `node scripts/figweft.mjs ppt session` | Keep one connection open for multiple commands. Enter one JSON object with `tool` and `arguments` per line. |

Use `--state-dir` for independent PPTX working copies, `FIGWEFT_PYTHON` to select a Python environment with `python-pptx`, and `FIGWEFT_ALLOWED_ROOT` to limit the file paths accepted by the services.


## Word documents

Start with the [native Word worksheet](../examples/word/figure-review.docx). These commands use Python with lxml to locate the review table, change SmallEP’s status to `Reviewed` and save a new document.

```sh
node scripts/figweft.mjs word inspect --json '{"input_path":"examples/word/figure-review.docx"}'
node scripts/figweft.mjs word edit --json '{"input_path":"examples/word/figure-review.docx","output_path":"figure-review-edited.docx","edits":[{"paragraph":11,"find":"Pending","replacement":"Reviewed"}]}'
```

Paragraph 11 is in row 2, cell 3 of the table. You can also insert a paragraph in the body or a cell, or apply an existing heading style listed by `include_styles`. An edit batch uses paragraph numbers from the original inspection. [Word editing skill](../skills/edit-word-document/SKILL.md)

## Measure a stroke from a paper figure

Measure the middle residual arrow in the bundled WPS capture. At the stored image size the result is approximately 2.01 pixels.

```sh
node scripts/figweft.mjs file measure-reference-stroke --json '{"input_path":"examples/paper-figures/neurips26-steervte-wps.png","start":{"x":683,"y":235},"end":{"x":697,"y":235},"radius":6}'
```

## Inspect and audit a saved PPTX

On the OOXML backend, `ppt inspect` reports `shape_count` for top-level objects, `total_shape_count` including group members, and `truncated`. Raise `max_shapes_per_slide` or `max_slides` when either a slide or the presentation is incomplete. Use `shape_id` to disambiguate duplicate names. When both selectors are present, both must match. Table indices start at 1. For `ppt add-image` with OOXML, use a supported raster format such as PNG or JPEG. Reconstruct editable SVG elements as native shapes.

The example below acknowledges just the dispatch crossing on SmallEP slide 1. The combine crossing is still checked. `max_findings` limits the returned examples, while counts and the pass decision use the full audit.

```sh
node scripts/figweft.mjs ppt launch --backend ooxml --json '{"file_path":"examples/paper-figures/paper-figures-editable.pptx","visible":false}'
node scripts/figweft.mjs ppt audit-figure --backend ooxml --json '{"slide_index":1,"intentional_crossings":[{"shape_names":["dispatch-cross-a","dispatch-cross-b"],"reason":"Cross-rank dispatch"}]}'
```

## Verify the installation

Run `node scripts/figweft.mjs doctor` to probe the three local services. To run the project tests, use `npm test`. With draw.io Desktop installed, `node tests/drawio-live-performance-smoke.mjs --run` checks canvas changes and export in an isolated window. [Performance measurements](../PERFORMANCE.md)
