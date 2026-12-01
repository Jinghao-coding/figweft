---
name: design-scientific-figure
description: Draw an original architecture diagram, workflow or scientific figure from a text brief. Create a standalone editable SVG directly, or use draw.io, PowerPoint or WPS for a requested application format.
---

# Design Scientific Figure

Work from the brief to a finished editable figure. Choose the scientific message and a reading order. When the user wants the agent to draw directly or gives no target application, write a standalone SVG. When they ask for a specific editor or file format, follow that route.

## Draw a standalone SVG from a brief

For a paper-style overview, start with a white page and show what each module computes or stores. Draw the consequential details inside the modules, such as a causal mask, a K/V page or a cache append. Trace a representative request between them.

For an example brief, try “Draw an LLM serving system with separate prefill and decode GPUs. Follow one prompt through both engines. Show what crosses the link and how decoding reuses the KV cache.” Identify the objects, the data each relationship carries and the order in which to read the figure.

1. Compose the figure from these relationships on a blank canvas. Reserve space for labels, branches and feedback paths at the intended reading size.
2. Write a UTF-8 `.svg` with a `viewBox`, title and description. Use native `<text>` labels, editable geometry and named `<g id="…">` groups for modules and connections. Define arrowheads in `<defs>`. Keep styles and markers inside the file so it opens locally in a browser or vector editor.
3. Render the SVG in a browser or an available SVG renderer. Check the preview at reading size for text overflow, incorrect flow direction, unintended crossings and clipped arrowheads. Correct the source and render again after a change.
4. Deliver the SVG and a PNG preview rendered from the final source. For a local revision, edit the named group and its incident paths, preserving the other regions. This route can run entirely from the filesystem and a headless renderer.

[Split inference SVG](../../examples/original/split-inference.svg) · [Rendered preview](../../examples/original/split-inference.png) · [Shared KV pages](../../examples/original/paged-kv-cache.svg)

## Choose colors for an original figure

When the brief calls for a paper-inspired palette, inspect the authors’ figure and sample a few solid fill interiors. Assign each selected color a role in the new drawing. Keep a task the same color as it moves between stages. Use a label or line pattern to communicate its state at print size and in grayscale. The FigWeft cover has its own brand palette.

SteerVTE uses pale rose for the loss region (`#FAE2E5`), pale green for conditioning inputs (`#E2F1D9`), and light blue for the central DiT module (`#C5DFF5`). The Transformer overview uses a different convention. It uses apricot for attention (`#FFE2BB`), blue for feed-forward layers (`#C2E8F7`), and pink for embeddings (`#FCE0E1`). These values were sampled inside the authors’ original figures. Pick the distinctions the new figure needs and keep labels legible on their fills. [SteerVTE, NeurIPS 2026, Fig. 2](https://arxiv.org/html/2606.23254v2#S3.F2) · [Attention Is All You Need, NeurIPS 2017, Fig. 1](https://papers.nips.cc/paper/7181-attention-is-all-you-need.pdf#page=3)

For a draw.io or presentation project with supplied artwork, use the checkpoints in [Adaptive reconstruction workflow](../recreate-scientific-figure/references/adaptive-workflow.md).

## Detect constraints

For a paper overview, identify the input, the decision or transformation, and its output in the manuscript. If a reference would help, choose one with a similar relationship. The bundled cases pair each reference with a drawing prompt, editable file, and WPS rendering. SmallEP illustrates a two-way exchange. SteerVTE shows a shared input bus feeding several blocks. Use the current paper for names, data, and arrow direction. [Reference cases](../../examples/paper-figures/stroke-comparison.json)

If the user requests a visual draft first, deliver one rendered image at its intended reading size and use it as the starting point for their revisions. A request for an editable figure can go directly to the chosen editor. For a local correction, identify the named objects and their incident connectors and reuse the surrounding layout.

For draw.io and presentation work, read the selected backend’s capabilities first. Use `powerpoint_status` then `powerpoint_get_capabilities` for PowerPoint/WPS, or `drawio_live_get_capabilities` for draw.io. When live Mac PowerPoint is requested, also require `powerpoint_officejs_status` to report a connected task pane. Design only with semantic objects the selected adapter can create editably; use declared editable composites when a native monolithic object is unavailable.

## Define the message

Record:

- one sentence stating the scientific message;
- intended audience and reading order;
- required stages, entities, evidence, comparisons, and causal links;
- target aspect ratio and output size;
- labels or facts that must remain exact;
- uncertainty or content still needing user input.

## Build the layout system

Specify before drawing:

- outer margins, panel grid, gutters, and shared alignment anchors;
- panel ids, bounds, hierarchy, and construction order;
- standard node sizes, corner radii, stroke widths, and spacing tokens;
- title, section, label, annotation, and caption typography;
- a limited semantic palette with accessible contrast;
- reserved connector lanes and permitted entry/exit sides;
- legend, annotation, table, chart, and raster-evidence locations;
- z-order and meaningful grouping.

Prefer one clear reading path: left-to-right, top-to-bottom, or an explicitly labeled cycle. Use no more than three primary hierarchy levels.

## Design connectors

- Route process flow through reserved orthogonal lanes with few bends.
- Connect from the side facing the destination and avoid immediate backtracking.
- Keep arrows outside unrelated shapes and labels.
- Separate parallel routes by a consistent lane gap.
- Avoid crossings; if scientific topology makes one unavoidable, redesign the node placement before accepting it.
- Distinguish process, inhibition, feedback, grouping, and association with consistent conventions.
- Reserve endpoint clearance so arrowheads touch a boundary without covering the target fill or text.

## Plan editability

For presentations, plan title, text, data and whole illustration objects at their intended edit scope. Use a native table or chart for editable data. For element-by-element reconstruction, classify every planned element as editable text, shape, line, connector, table/chart, repeated motif, or irreducible raster evidence. Split any multi-image evidence block into one atomic image per field and plan its title, border, grid, legend, arrows, and annotations as editable objects.

Use verified data for quantitative charts and supplied evidence for retained raster fields. Do not invent experimental results or use image synthesis to manufacture evidence. Distinguish illustrative artwork from scientific observations. Intricate non-semantic artwork can be a supplied atomic image with editable semantic overlays; a no-reference design does not authorize claiming a nonexistent source crop.

## Produce the design handoff

For a handoff to a drawing agent, include the following in the `design_spec`:

- canvas/slide geometry and layout tokens;
- region and object ids with bounds and styles;
- exact text and scientific topology;
- connector source, target, sites, waypoints, lanes, and arrow convention;
- grouping and z-order;
- raster decomposition declarations;
- local construction order and acceptance conditions.

Set the shared layout and topology before drawing; specify fine object geometry just before its batch. Adjust the design from rendered evidence while preserving scientific meaning and accepted modules.

## Enter the construction loop

For a presentation or draw.io diagram, use `$edit-powerpoint-live` or `$recreate-scientific-figure-in-drawio` to execute bounded sequences with zero artificial delay. Inspect the first uncertain motif before reuse, then review predictable objects by batch and cross-panel connectors at dependency boundaries. Use `$audit-scientific-figure` for detailed findings and `$correct-scientific-figure` when needed to resolve them. Correct affected objects, inspect fresh evidence, and follow the shared retry budget.

Finish with a whole-figure structure and visual check for accurate semantics/text/data, intended topology, required editability, clear layout and connectors, and no unresolved hard failure or material visual defect. Document residual minor warnings and content ambiguity. Subjective confidence scores do not replace visible evidence.

## Delivery

Save the editable source and requested exports. Report the backend, key design choices, object counts, raster declarations, final validation, and remaining limitations.
