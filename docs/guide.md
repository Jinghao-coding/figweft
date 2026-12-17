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
| PowerPoint on Windows | Python 3 with `python-pptx` for file editing, desktop PowerPoint for COM | In a PPTX working copy by default. Use `--backend com` for live editing. |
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


## Architecture diagrams from papers

Give the agent the paper PDF or main `.tex` file and ask for an editable architecture diagram. Specify the path to follow, such as a cache hit and a cache miss. The [design skill](../skills/design-scientific-figure/SKILL.md) reads the relevant passages, resolves references across paragraphs, and checks each arrow against the paper. SVG is the default for an agent request.

### Let the model design the figure

Ask the agent to read the paper, choose the contribution, design a figure and explain the choice. The agent starts with `paper_brief`, reads additional passages with `paper_extract`, and authors a JSON `design`. It chooses the layout, shapes and color names, values and meanings. Each region cites numbered passages. `paper_audit` reports label and contrast issues. Reuse its exact `design` with `paper_architecture` for SVG, draw.io and PPTX. The model-designed PPTX contains one SVG with a PNG fallback.

An MCP client advertising sampling can explicitly call `paper_audit` with `view="model"` and no design to request a proposal from the client model. The request includes up to 48,000 characters of matching passage text. Use `query` to scope it. If the client declines, no rule-based substitute is generated. The CLI does not request sampling. Its first command below returns the task and excerpts. The next two replay the model's JSON object saved as `plan.json`.

```sh
node scripts/figweft.mjs paper brief paper.pdf
node scripts/figweft.mjs paper audit paper.pdf --design plan.json
node scripts/figweft.mjs paper architecture paper.pdf --design plan.json --output figure.svg
```

The model decides the spatial arrangement. FigWeft lays out grid cells and fits labels locally. Inspect the rendered result, including crossings and numerical claims. A passage reference establishes where to review a claim. Strict semantic mode blocks these designs. To replay saved designs with matching PDF basenames, run `node research/architecture-fidelity/render-directory.mjs ./papers ./new-results ./designs`.

### Local rules

With `view="auto"`, local rules look for a topic and the operations that explain it. The current families are iteration-level scheduling, pipeline parallelism, speculative decoding, expert routing, tiled attention, state partitioning and prefix reuse. FigWeft uses the matches to construct an illustrative execution. If none fits, it tries a layered overview or a flow. Choose `--json '{"view":"mechanism"}'` to stop on insufficient evidence, `"layered"` for boundaries or `"flow"` for transfers.

Compare `result.mechanism.facts`, `result.mechanism.illustration` and `result.structure.regions` with the method and its worked example. An operation mentioned as background can outrank the contribution. IDs, counts, scores and times may be illustrative. Inferred claims are marked `review`. The strict semantic check stops before exporting them. For layered views inspect `result.structure.layers` and `result.structure.glyphs`. Use `result.layout.candidates` to compare layouts.

An agent can use `paper_extract` and pass `focus_evidence` with the passage IDs of the contribution. For a different execution, supply `observations` instead. Give 2–8 ordered snapshots with stable IDs, full contents per owner and citations. Omitted owners are empty. The renderer infers shared items and changes in ownership, then compares the two reading directions. Do not combine these options with `graph`. This fictional move assumes the sender releases the block. Replace both the states and the passage IDs with evidence from your source.

```json
{"observations":[
  {"event":"Before transfer","state":[{"owner":"Prefill","items":["KV 1"]}],"evidence":["p3"]},
  {"event":"After receipt","state":[{"owner":"Decode","items":["KV 1"]}],"evidence":["p3"]}
]}
```

To preserve unassisted results, run `node research/architecture-fidelity/render-directory.mjs ./papers ./new-results` from the checkout. It applies identical settings to all PDFs, records the source fingerprints and checks consistency across SVG, draw.io and PPTX. Save any agent revisions separately.

For explicit transfers in English or Chinese, the CLI runs locally without a model. Try the first command on the [sample paper](../examples/paper-architecture/serving.tex). Replace the other paths with your own files.

```sh
node scripts/figweft.mjs paper architecture examples/paper-architecture/serving.tex --output serving.svg
node scripts/figweft.mjs paper architecture paper.pdf --output overview.drawio
node scripts/figweft.mjs paper architecture main.tex --output design.pptx --json '{"query":"System design","direction":"TB"}'
node scripts/figweft.mjs paper extract main.tex --json '{"query":"design","limit":5}'
```

- **Input.** PDFs need selectable text and Poppler's `pdftotext` on `PATH`. Run OCR on scanned pages first. The LaTeX reader follows local `\input` and `\include` under the main file's directory and reads simple name macros. It never runs TeX. Check the warnings for missing sources.
- **Scope.** `query` filters section names and passage text using a case-insensitive substring. `paper_extract` returns section names and numbered passages. Use `next_offset` as the next `offset` with the same filter. Passage numbers refer to the full paper. PDF pages count from one. LaTeX locations point to the start of a paragraph, even when a long paragraph is split.
- **Output.** Use a new path for each run. All formats are written without opening an editor. `LR` runs left to right and `TB` runs top to bottom. Omit the direction to compare horizontal, vertical and folded layouts. Check the returned warnings for remaining collisions. In flow diagrams, draw.io connectors attach to components. Mechanism and layered PPTX use one SVG picture with a PNG fallback. Use draw.io to edit individual components. Flow PPTX uses one editable shape per component, flow and label. Both require `python-pptx`. Bent paths retain their geometry as freeforms. Adjust those paths and their separate labels after moving a box.
- **Review.** For flow and layered views, CLI output contains `result.graph` and `result.evidence`. Match the IDs on each flow to the reported locations. The local rules recognize named transfers, calls and arrow chains. Lists of components alone do not establish direction. If no flow is explicit, read the design using `paper_extract` and let the agent supply `graph`. Check semantic support, especially for a flow that spans multiple paragraphs.

Here is an example `paper_architecture` tool call for one part of the sample. Use absolute file paths with MCP when its working directory differs. Keep each view to 20 components and 32 flows. Each flow needs a source and target component ID and at least one passage ID from the same source revision. Reuse a reviewed graph for the other formats.

```json
{
  "input_path": "examples/paper-architecture/serving.tex",
  "output_path": "prefill.svg",
  "graph": {
    "nodes": [
      {"id":"router","label":"Router"},
      {"id":"prefill","label":"Prefill worker"},
      {"id":"decode","label":"Decode worker"}
    ],
    "edges": [
      {"source":"router","target":"prefill","label":"Uncached tokens","evidence":["p3"]},
      {"source":"prefill","target":"decode","label":"KV blocks","evidence":["p3"]},
      {"source":"router","target":"decode","label":"Cached blocks","evidence":["p2","p3"]}
    ]
  }
}
```

### Compare layouts and check the arrows

```sh
node scripts/figweft.mjs paper audit examples/paper-architecture/serving.tex --json '{"aspect_ratio":1.5}'
node scripts/figweft.mjs paper architecture examples/paper-architecture/serving.tex --output print.svg --json '{"aspect_ratio":1.5,"theme":"mono","semantic_check":"strict"}'
```

`paper audit` returns the graph, citations, per-edge findings and ranked layouts without writing a file. Use `layout.candidates` to compare dimensions and metrics. Ranking minimizes overlaps, shared segments and crossings in that order. With those tied, a lower cost favors fewer bends, shorter wires, a smaller canvas and a closer fit to `aspect_ratio` (default 16/9). This ratio guides selection without stretching nodes. Pass `layout_id` from the same graph and options to render an alternative. A fixed `direction` keeps the reading direction and excludes folds.

Colors distinguish sources, branches and destinations. Dashed arrows show return paths in the chosen drawing order. Use `theme: "mono"` for grayscale. For branches such as “If busy, Router sends jobs to Queue”, keep `label: "jobs"` and `condition: "If busy"` separate. A condition shared by every edge appears once above the diagram.

`semantics.edges` checks each arrow against explicit clauses in its cited passages. A rule match is `supported`. A reversal, explicit denial or swapped payload or condition can result in `conflict`. Check `observed` for the matching clauses' fields. An ambiguous name, missing condition or paraphrase that the rules cannot resolve needs `review`. Extraction and checking share the same grammar. Read the passages to check scope and completeness. By default a draft includes a report. Strict mode stops before writing if any edge needs review or conflicts with the text.

[Replay six figures from four systems papers](../research/architecture-fidelity/README.md#replay-the-six-diagrams)

## Concurrent background work

With `auto` or `ooxml`, FigWeft edits a separate PPTX with Python and `python-pptx`. It leaves the editor closed by default. To display the copy outside an isolated session, pass `"visible":true` to `ppt launch` or `ppt new-presentation`. This setting lasts for the current server process. Select `--backend com` or `--backend officejs` explicitly to edit a live PowerPoint presentation. Office.js operates on the connected deck only.

To generate an isolated MCP configuration, run `node scripts/figweft.mjs mcp-config --isolated figure-a`. The `opencode-config` and `dsh-config` commands accept the same option. An isolated service omits desktop actions from its tool list and rejects direct calls to those actions.

Use a distinct `--isolated NAME` for each task. Reuse that name for its later commands. For example, run these from the checkout.

```sh
node scripts/figweft.mjs ppt launch --isolated figure-a --json '{"file_path":"examples/paper-figures/paper-figures-editable.pptx"}'
node scripts/figweft.mjs ppt inspect --isolated figure-a --json '{"max_slides":1}'
node scripts/figweft.mjs ppt launch --isolated figure-b --json '{"file_path":"examples/paper-figures/paper-figures-editable.pptx"}'
```

PowerPoint and WPS jobs use independent OOXML working copies. They skip foreground activation, live connections, window refresh, close and quit. Export to a new path for each result. For draw.io files, an isolated `file update-cells` writes a new diagram and returns `output_path` if you omit it. If you set `FIGWEFT_ALLOWED_ROOT`, select an output or state directory under that root. Use pre-rendered images for draw.io comparisons in this mode. Desktop drawing, export and WPS window verification require a separate live session.

The CLI scopes its default state to the available Codex thread or terminal session. An explicit `--state-dir` selects the root. For MCP, set `FIGWEFT_ISOLATED_SESSION` separately for each background task when starting the service. For live draw.io work, keep the same connection with `live session` or use a distinct state directory per editor. A new editor gets a private profile and port. The service checks the window and document before editing. A close request reports `closed: false` if edits are pending, another window is present or process exit is unconfirmed. A snapshot file alone does not clear the editor's unsaved state.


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

## Compare a reference and correct one object

`file compare-reference` compares an image, uncompressed draw.io page or PPTX slide with a raster reference. It returns the changed pixel count and fraction, mean absolute RGB channel error (0–255), a bounding box, up to 12 areas ranked by changed pixels, and measurements for any named `regions`. The optional PNG marks differences in red. A pixel counts when at least one channel differs by more than `threshold` (default 12). Transparent pixels are composited on white. The mean error includes every pixel.

Use `reference_box` and `render_box` to select matching content. Each box uses top-left pixel coordinates plus width and height. If crops differ in resolution, `fit_reference=true` allows resizing within 1% of the same aspect ratio. All region and sample coordinates refer to the **full render**, even when cropped. Check registration visually before applying a correction.

`file correct-local` measures one property, edits a native copy and renders it again. Choose a `cell_id` and, for multiple pages, a `page_id` for draw.io. For PPTX, choose a 1-based `slide_index` and a unique `shape_name` or `shape_id`. Include the entire affected object and some margin in `region`.

| Mode | Suitable target and input |
| --- | --- |
| `position` | One free top-level shape with no attached connectors. Include both positions against a clear background. The default displacement limit is 32 px. |
| `fill_color` | A shape with an explicit opaque RGB fill and a dominant solid foreground color. |
| `line_width` | A native line or edge. Pick `start` and `end` on the same isolated shaft, away from tips or crossings. Include background in the scan `radius`. A second render can calibrate antialiasing. |

In this SmallEP example, `reference.png` is slide 5 rendered at 1440 × 810. The original paper panel on the left provides the reference. In `wide.pptx`, a test copy of the [example deck](../examples/paper-figures/paper-figures-editable.pptx), the right-hand dispatch arrow has been widened to 3.5 pt.

```sh
node scripts/figweft.mjs file compare-reference --json '{"input_path":"wide.pptx","slide_index":5,"width":1440,"reference_path":"reference.png","reference_box":{"x":205,"y":122,"width":349,"height":579},"render_box":{"x":890,"y":122,"width":349,"height":579},"regions":[{"name":"dispatch","x":1010,"y":196,"width":143,"height":107}],"output_path":"difference.png"}'
node scripts/figweft.mjs file correct-local --json '{"input_path":"wide.pptx","slide_index":5,"width":1440,"reference_path":"reference.png","reference_box":{"x":205,"y":122,"width":349,"height":579},"render_box":{"x":890,"y":122,"width":349,"height":579},"shape_name":"dispatch-cross-a","mode":"line_width","region":{"x":1010,"y":196,"width":143,"height":107},"start":{"x":1038,"y":224},"end":{"x":1056,"y":235},"radius":9,"output_path":"corrected.pptx"}'
```

Pillow reads images, draw.io Desktop exports saved diagrams at `scale` (default 1), and python-pptx, LibreOffice and Poppler render slides at `width` (default 1920 px). Use a new output path. A correction is saved only if mean error falls, the changed-pixel count does not rise, and every pixel outside the region on the rendered page is unchanged. Check `accepted`, `reason`, `patch`, `before`, `after` and `outside_changed_pixels`. The source and live session stay untouched. Check fonts, labels and scientific meaning separately in the intended application.

## Inspect and audit a saved PPTX

On the OOXML backend, `ppt inspect` reports `shape_count` for top-level objects, `total_shape_count` including group members, and `truncated`. Raise `max_shapes_per_slide` or `max_slides` when either a slide or the presentation is incomplete. Use `shape_id` to disambiguate duplicate names. When both selectors are present, both must match. Table indices start at 1. For `ppt add-image` with OOXML, use a supported raster format such as PNG or JPEG. Reconstruct editable SVG elements as native shapes.

The example below acknowledges just the dispatch crossing on SmallEP slide 1. The combine crossing is still checked. `max_findings` limits the returned examples, while counts and the pass decision use the full audit.

```sh
node scripts/figweft.mjs ppt launch --backend ooxml --json '{"file_path":"examples/paper-figures/paper-figures-editable.pptx","visible":false}'
node scripts/figweft.mjs ppt audit-figure --backend ooxml --json '{"slide_index":1,"intentional_crossings":[{"shape_names":["dispatch-cross-a","dispatch-cross-b"],"reason":"Cross-rank dispatch"}]}'
```

## Verify the installation

Run `node scripts/figweft.mjs doctor` to probe the three local services. To run the project tests, use `npm test`. With draw.io Desktop installed, `node tests/drawio-live-performance-smoke.mjs --run` checks canvas changes and export in an isolated window. [Performance measurements](../PERFORMANCE.md)
