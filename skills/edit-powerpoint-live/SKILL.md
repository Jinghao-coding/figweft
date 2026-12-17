---
name: edit-powerpoint-live
description: Create, reconstruct, inspect, or edit scientific figures in PowerPoint or WPS through COM, Office.js, or an OOXML working copy. Use for editable objects, adaptive source crops, batched drawing, visual checks, and truthful application-state reporting.
---

# Edit PowerPoint or WPS Presentation

Use MCP tools beginning with `powerpoint_` for both Microsoft PowerPoint and WPS Presentation. Match the draw.io adapter's scientific meaning and editability requirements. Planning, drawing, review, and correction can stay in one agent.

For complex reconstruction, read [Adaptive reconstruction workflow](../recreate-scientific-figure/references/adaptive-workflow.md). Use `powerpoint_plan_reconstruction` only when uncertain or complex modules benefit from explicit routing. The planner consumes model observations; it does not inspect images or draw objects.

## Select the host backend

Default to an OOXML working copy in the background. For concurrent tasks or uninterrupted work, use a separate `ppt … --isolated NAME` CLI job per task. Keep its name for the complete edit. Inspect and render the saved copy in the background. Skip window activation, WPS previews, application quit and live COM or Office.js handoff in that mode. Report which renderer you used. Use the following desktop options only when the user asks to see the work or edit a live presentation. A request for a PPTX alone calls for background file editing.

A request to redraw a paper figure in WPS or PowerPoint, including “用 WPS 重绘” or “像 draw.io 一样画”, calls for native diagram objects. Use `powerpoint_draw_sequence` to draw module shapes, labels and connectors on a blank slide. Preserve the paper’s scene photographs as separate pictures. On comparison slides use the original crop on the reference side and native objects on the reconstruction side. If the request names just one line in an existing slide, edit that line and preserve the surrounding artwork.

Read widths in points with `powerpoint_inspect` and `include_line_styles=true`. Change a named line using `powerpoint_update_shape` and `line_width`. Reopen a test copy, select an interior label or connector and verify the requested edit after saving. [SmallEP and SteerVTE cases](../../examples/paper-figures/stroke-comparison.json)

Use `start_arrow_length`, `start_arrow_width`, `end_arrow_length` and `end_arrow_width` to size each tip independently of the shaft. Choose `small`, `medium` or `large`, then check the result at the figure’s reading size. On the Office.js backend, set tip sizes when drawing the line and recreate the composite to change them later. For a broad two-way transfer arrow like Ray’s, use a native `left_right_arrow` shape with a white fill and a dark outline.

When inspecting a saved PPTX through the OOXML backend, `include_line_styles=true` also reports each connector’s `connections.source` and `connections.target`. Confirm that each functional endpoint names the intended module. A null endpoint on a free-standing callout can be intentional. Move the module in a working copy to check attachment in the target application.

Call `powerpoint_status` and `powerpoint_get_capabilities` with `host_application=auto` unless the user explicitly chooses `powerpoint` or `wps`. Apply these backend rules:

- Keep `auto` or `ooxml` for background editing. To show this copy in PowerPoint or WPS on request, launch it with `visible=true` outside an isolated session.
- For live Windows PowerPoint, select `com` with `powerpoint_set_backend` before opening or editing the presentation.
- For the current Mac PowerPoint deck, confirm the connected task pane belongs to the intended document and select `officejs`. Wait for each `context.sync()`. For a named file use the OOXML backend.

An explicit `host_application` selected by status/capability detection persists for later calls in that MCP session. After the first document mutation, require both `backend_selection.locked` and `backend_selection.locked_host` to match the intended software; the adapter must reject any attempt to switch between PowerPoint and WPS in the same task. Set `FIGWEFT_PPT_HOST=wps` only when a task must also force WPS through the environment. Do not claim COM-style in-memory attachment in file-backed mode. Report `target_application`, `microsoft_powerpoint_used`, `backend`, managed path, and renderer from tool results.

For WPS, distinguish every state explicitly: `installed`, `main_process_running`, `managed_file_exists`, `open_dispatched`, `document_open_verified`, and `refresh_verified`. Never infer an open deck from a file on disk or from a WPS helper process. A `null` verification value means the platform cannot prove the state; it is not success. On macOS, require the exact WPS main process and open-file verification. On Windows, report that document-open verification is unavailable when the result is `null`.

In every file-backed OOXML result, `connected_to_active_application=false` is intentional: the bridge edits a managed PPTX and dispatches file-open or refresh requests, but it does not hold an in-memory automation connection to WPS or PowerPoint. Each MCP process uses an isolated working-copy state by default so concurrent Codex tasks cannot redirect one another. Use `main_process_running` and `document_open_verified` for their narrower meanings instead of reinterpreting this field.

Ordinary drawing must not monopolize the desktop. Keep the default `powerpoint_set_focus_policy` value `preserve`, which updates COM, Office.js, or the OOXML working copy without repeatedly foregrounding PowerPoint/WPS. Use `foreground` only when the user explicitly asks to watch every step and accepts that the presentation stays in front. `powerpoint_activate_slide` is an explicit one-time foreground request; in WPS file-backed mode, inspect its verification fields instead of assuming exact slide selection succeeded. Focus policy may change during a session because it does not mix document backends or object models.

For live Mac PowerPoint work:

1. Call `powerpoint_officejs_status` before any presentation mutation.
2. If the certificate or manifest is not prepared, give the user the reported `officejs-setup.mjs prepare` and `sideload` commands. Never alter macOS certificate trust automatically.
3. Ask the user to trust the reviewed localhost certificate, restart PowerPoint, open **FigWeft Live** from **Insert > My Add-ins**, and keep the task pane open.
4. Call `powerpoint_set_backend` with `backend=officejs` and wait for connection. Do not start drawing unless it succeeds.
5. Keep one backend for the entire task. If the session is locked to OOXML or Office.js, start a new Codex task before switching.

## Respect read-only requests

If the user requests inspection only, call `powerpoint_status`, `powerpoint_get_capabilities`, and `powerpoint_inspect`, then stop without creating, editing, exporting, or saving.

## Establish a safe session

1. Call `powerpoint_status` first.
2. Call `powerpoint_get_capabilities` before selecting object types.
3. Call `powerpoint_inspect` before editing an existing deck.
4. Keep `powerpoint_set_focus_policy(preserve)` unless the user explicitly requests foreground drawing. For new COM/OOXML work, call `powerpoint_new_presentation` with the selected `host_application` so an unrelated open deck is not modified. Office.js cannot create a desktop presentation; require the user to open a blank deck and connect its task pane first.
5. For an existing WPS deck, require its absolute file path and call `powerpoint_launch` to create a managed working copy. The OOXML backend cannot attach to an arbitrary unsaved “current WPS window.” If no path is supplied, create a new managed deck and say so.
6. After a WPS launch, require `open_dispatched=true`; on macOS also require `document_open_verified=true`. If verification is false, stop and report the failed open. If it is `null`, continue only as file generation and disclose that application-open state is unverified.
7. Preserve an input deck by default and save an edited copy unless in-place save is explicit.
8. Use absolute paths and never use operating-system mouse, keyboard, or screen automation.
9. In file-backed mode, treat the managed working copy as authoritative. The automated preview uses LibreOffice/Poppler, not WPS or PowerPoint; report that renderer and retain application-specific font/chart uncertainty unless the target application is separately inspected.
10. In Office.js mode, use an absolute `.pptx` output path with `powerpoint_save`; PowerPointApi 1.10 exports the current editable presentation through the task pane.

Do not close a presentation unless explicitly requested. Closing and quitting require their tool safeguards.

## Map the shared semantic contract

| Semantic object/operation | PowerPoint implementation |
|---|---|
| Editable text | `powerpoint_add_textbox` (native PPTX text box in every backend) |
| Editable symbol/panel | `powerpoint_add_shape` using capability ids/names |
| Free arrow/axis/tick | `powerpoint_add_line` with endpoint clearances |
| Attached relationship | COM/OOXML: `powerpoint_add_connector` with explicit sites; Office.js: a named geometry-backed routed group because the API exposes no connection-site binding |
| Editable table | `powerpoint_add_table`, cell updates, and `powerpoint_update_table_layout` |
| Editable regular chart | COM/OOXML: native chart with verified embedded data; Office.js: named editable shape composite because the API exposes no chart insertion |
| Repeated motif | duplicate, group/ungroup, and z-order tools; in OOXML mode recreate native charts from their series instead of duplicating a shared chart data part |
| Exact layout | `powerpoint_align_shapes` and `powerpoint_distribute_shapes` |
| Bounded operation batch | `powerpoint_draw_sequence` |
| Structure review | `powerpoint_audit_figure` plus `powerpoint_inspect` |
| Renderer review | `powerpoint_export_slide_image` |

Choose the edit scope before planning shapes. Base quantitative charts on verified source data.

## Inventory before drawing

Use the design specification or inspect the reference. Record stable module ids, bounds, exact text/topology, source, representation, and acceptance conditions. Expand object geometry for the next batch and reuse proven motifs. Choose native, crop, hybrid, or inspect using the shared workflow; do not run the planner for each simple object.

## Choose the intended edit scope

For OOXML template edits, target the existing text box or table cell by name and supply the revised text. Unchanged text retains its formatting and links. Specify `font_name` when the user wants to change the Chinese and Latin typefaces together.

For slide composition with finished artwork, keep the title, body and requested labels editable. Place the supplied artwork as one picture or a few complete regions. Start with a few major objects and add more when a reader needs to edit the detail. Use a native table or chart for data that will change. Use the OOXML or COM backend when a single native chart is required.

Pass `image_role=figure_panel` to `powerpoint_add_image` for a complete illustration. Give it a semantic name and descriptive alt text. Check its final dimensions, aspect ratio and readability. Count both slide-level objects and members inside groups when evaluating complexity.

When the user requests element-by-element editing, draw the requested components natively. For photographic or measured evidence in that mode, use `image_role=atomic_raster` with a precise `raster_reason`, crop metadata, `atomic_raster_unit=true`, `contains_reconstructable_content=false` and a `decomposition_note`. Keep quantitative data and scientific relationships faithful to the source.

## Draw in bounded batches

1. Establish slide size, margins, panel bounds, alignment anchors, spacing tokens, z-order, and connector lanes.
2. Draw bounded batches from background to foreground with stable names. Prefer `powerpoint_draw_sequence` with `step_delay_ms=0`. Use planner batch limits when provided; keep uncertain modules small. In OOXML, prefer `checkpoint` refresh at meaningful boundaries or `fast` for one refresh after a low-risk batch. Use `per_object` and nonzero pacing only when the user wants an animation. Office.js synchronization remains required even with zero artificial delay.
3. Use fixed text geometry, explicit margins, wrapping, alignment, and controlled autofit.
4. To reconnect one end of an existing arrow, use `powerpoint_update_shape` with the slide index, connector name and the new `source_name` or `target_name`. COM and OOXML expose native connectors. Office.js stores endpoint information for FigWeft-created connectors and recomputes their geometry when nodes move through the add-in. Verify the route after manual edits in PowerPoint.
5. Apply start/end clearance so free arrowheads do not enter rectangles.
6. Use exact align/distribute and table-layout tools instead of visual guessing.
7. Group coherent modules while retaining individually editable members. Inspect a new uncertain motif before duplicating it.

## Inspect and adapt

At a meaningful checkpoint:

1. In OOXML mode, inspect the latest refresh result (`open_dispatched`, `document_open_verified`, `refresh_verified`). Call `powerpoint_refresh` only when pending changes have not already been refreshed by the sequence. When WPS has the older revision open and the user wants to see the changes, call `powerpoint_refresh` with `preview_copy=true` for a separate, verifiable preview.
2. For WPS renderer review, call `powerpoint_verify_wps_slide` with the slide index and an absolute PNG output path. Inspect its image and `close_verified` result. If the workflow opened a separate WPS snapshot using `preview_copy=true`, close that snapshot by passing its `preview_id` and `confirm=true` to `powerpoint_close_presentation`. For other renderers use `powerpoint_export_slide_image`.
3. Run `powerpoint_audit_figure` and inspect named objects.
4. Compare changed modules with the source and whole-slide context. Use `$audit-scientific-figure` for detailed review and `$correct-scientific-figure` when an explicit operation plan is needed; these phases do not require separate agents.
5. Prioritize semantic/data/text and topology failures. Collect minor cosmetic corrections into a batch; fix affected objects and dependent connectors.
6. Rerender changed content and inspect the relevant structure. Replan a failing representation with `powerpoint_plan_reconstruction` when needed.

Batch predictable content across nearby regions and retain accepted modules. Do not repeat unchanged full-deck inspections or export after every object. Follow the shared correction budget; ineffective repeated changes must lead to inspection, a valid alternative representation, or an explicit unresolved result.

## Acceptance gate

Run a final whole-slide structure audit and visual comparison. Require accurate readable text, verified data, intended topology, editability at the agreed scope, and no unresolved hard failure or material visual mismatch. Address material warnings and report justified minor discrepancies or source limitations. The model evaluates appearance from current renders; a subjective confidence number is not an automated similarity measurement.

## Delivery

Save the editable `.pptx` with `powerpoint_save` and export PDF only when requested. Report the application/backend, WPS verification state, object/picture counts, important routing decisions and raster declarations, final validation, preview renderer, and limitations. Reuse a final inspection if the document has not changed since that inspection.
