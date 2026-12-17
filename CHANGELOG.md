# FigWeft changelog · 更新记录

## 0.2.0 · 2026-12-17

### English

**Give FigWeft a paper. Let your AI assistant decide how to draw it.**

FigWeft v0.2.0 introduces a new workflow for turning research papers into scientific figures. Starting from a PDF or LaTeX source, your AI assistant can identify the key mechanism, choose a visual representation, design the layout, and decide how to use color.

Different ideas call for different figures.

| **Ring Attention** | **Swin Transformer** |
| :---: | :---: |
| [![Ring Attention · A query stays on one host while four KV blocks circulate around the ring.](https://raw.githubusercontent.com/Jinghao-coding/figweft/v0.2.0/examples/paper-architecture/model/ring-attention.png)](https://raw.githubusercontent.com/Jinghao-coding/figweft/v0.2.0/examples/paper-architecture/model/ring-attention.png) | [![Swin Transformer · One shifted window spans four of the original windows.](https://raw.githubusercontent.com/Jinghao-coding/figweft/v0.2.0/examples/paper-architecture/model/swin-transformer.png)](https://raw.githubusercontent.com/Jinghao-coding/figweft/v0.2.0/examples/paper-architecture/model/swin-transformer.png) |
| A device ring and an execution timeline illustrate how KV blocks circulate during computation. | Spatial grids and a magnified view explain shifted-window attention. |
| **LoRA** | **StreamingLLM** |
| [![LoRA · Two thin trainable matrices produce an update the same size as the frozen weights.](https://raw.githubusercontent.com/Jinghao-coding/figweft/v0.2.0/examples/paper-architecture/model/lora.png)](https://raw.githubusercontent.com/Jinghao-coding/figweft/v0.2.0/examples/paper-architecture/model/lora.png) | [![StreamingLLM · The cache retains the initial tokens and maps token 9 to position 7.](https://raw.githubusercontent.com/Jinghao-coding/figweft/v0.2.0/examples/paper-architecture/model/streamingllm.png)](https://raw.githubusercontent.com/Jinghao-coding/figweft/v0.2.0/examples/paper-architecture/model/streamingllm.png) |
| Matrix dimensions and multiplication illustrate low-rank adaptation. | Token sequences and cache mappings show how attention sinks are preserved. |

[Download all four slides (PPTX)](https://raw.githubusercontent.com/Jinghao-coding/figweft/v0.2.0/examples/paper-architecture/model/figures.pptx) · [Editable draw.io and SVG files](https://github.com/Jinghao-coding/figweft/tree/v0.2.0/examples/paper-architecture/model)

**What's new**

- **AI-driven figure design** — Let the model choose the composition, shapes, colors, and visual relationships based on the paper.
- **Source-grounded figures** — Trace individual regions of a figure back to supporting passages in the original paper.
- **Layout and semantic checks** — Compare candidate layouts, identify visual issues, and check extracted connections against the source text.
- **Reference comparison and local correction** — Highlight visual differences and adjust individual objects while preserving surrounding content.
- **Background and parallel editing** — Work on independent PowerPoint, WPS, and draw.io files without interrupting your active workspace.
- **Multiple export formats** — Export to SVG, draw.io, and PowerPoint.

**Try it**

> Read this paper and draw the mechanism that best explains its contribution. Choose the composition and colors yourself, verify the figure against the paper, and export it as a draw.io file and a PowerPoint slide.

### 中文

**把论文交给 FigWeft，让 AI 自己决定怎么画。**

FigWeft v0.2.0 新增了从论文生成科研配图的能力。提供 PDF 或 LaTeX 源码后，大模型可以阅读论文、提炼核心机制，自主选择表达方式、图形结构、布局和配色。

不同的论文，可以有不同的画法。

- **[Ring Attention](https://raw.githubusercontent.com/Jinghao-coding/figweft/v0.2.0/examples/paper-architecture/model/ring-attention.png)** — 通过设备环和执行时间线，展示 KV 块在计算过程中的循环传递。
- **[Swin Transformer](https://raw.githubusercontent.com/Jinghao-coding/figweft/v0.2.0/examples/paper-architecture/model/swin-transformer.png)** — 通过空间网格与局部放大，解释窗口平移如何建立跨窗口联系。
- **[LoRA](https://raw.githubusercontent.com/Jinghao-coding/figweft/v0.2.0/examples/paper-architecture/model/lora.png)** — 通过矩阵形状与乘法关系，直观展示低秩适配机制。
- **[StreamingLLM](https://raw.githubusercontent.com/Jinghao-coding/figweft/v0.2.0/examples/paper-architecture/model/streamingllm.png)** — 通过词元序列与缓存映射，展示注意力汇聚点的保留机制。

[下载四页演示文稿（PPTX）](https://raw.githubusercontent.com/Jinghao-coding/figweft/v0.2.0/examples/paper-architecture/model/figures.pptx) · [获取可编辑的 draw.io 和 SVG 源图](https://github.com/Jinghao-coding/figweft/tree/v0.2.0/examples/paper-architecture/model)

**本次更新**

- **大模型自主绘图** — 根据论文内容自主决定构图、图元、颜色及其含义，支持多种科研图形的表达方式。
- **论文原文追溯** — 图中各个区域可以关联论文原文，方便核对组件关系与技术细节。
- **自动排版与语义检查** — 比较候选布局，检查文字遮挡、连线交叉和颜色对比度，并支持对照原文核查自动提取的连接关系。
- **原图对比与局部修正** — 自动定位重绘结果与原图的差异，单独修正图形位置、填充色和线宽，保护其他区域。
- **后台绘图与多会话隔离** — 支持多个任务独立处理 PowerPoint、WPS 和 draw.io 文件，减少绘图过程对日常工作的干扰。
- **多格式导出** — 支持 SVG、draw.io 和 PowerPoint，可根据后续编辑需求选择输出格式。

**试试看**

> 阅读这篇论文，找出最能体现其创新点的核心机制，画一张适合发表在计算机系统顶会的架构图。自主决定构图、图形和配色，对照论文检查准确性，最后导出 draw.io 和 PPT。

## 0.1.1 · 2026-12-12

### English

FigWeft v0.1.1 fixes lost edits when several clients write to the same PPTX working copy. It also fixes cases where a short audit report could hide a serious error or fail a diagram with only a warning.

**Editing in PowerPoint and WPS**

- The OOXML backend saves concurrent edits in sequence. If a batch stops, the CLI reports which operations succeeded and where it stopped. Resume at the failed operation to avoid duplicating shapes.
- When you pass both a shape name and an ID, they must identify the same object. To edit text inside a group, select the child shape. Ungrouping preserves the group’s position in the layer order. Table row and column numbers start at 1.
- After reopening a PPTX, FigWeft remembers which images should stay intact and why. Inspection lists group members and flags truncated results. The OOXML backend lists supported image formats and suggests a PNG when you supply an SVG.

**Checking figures**

- In draw.io and presentation audits, `max_findings` limits the details displayed. The totals include every finding, with serious errors shown first. A single warning at a limit of one no longer fails the draw.io audit.
- The OOXML audit checks saved lines and connectors after reopening. For an intentional crossing, pass both connector names and a reason in `intentional_crossings`. Other crossings are still checked.
- Horizontal draw.io bar charts now put values on the horizontal axis. File edits reject zero or negative dimensions. Run `node scripts/figweft.mjs doctor` to check draw.io availability and Python dependencies.

### 中文

FigWeft v0.1.1 修复了多个客户端同时编辑同一份 PPTX 工作副本时可能丢失修改的问题，也修复了审图明细过短时漏报严重错误、仅有警告却判定失败的问题。

**在 PowerPoint 和 WPS 中编辑**

- OOXML 后端按顺序保存并发修改。批量操作中断时，命令行会列出已完成的操作和失败位置。从失败的操作继续，即可避免重复插入图形。
- 同时指定图形名称和 ID 时，两者必须指向同一对象。要修改组合内的文字，请选中对应的子图形。取消组合后，图形保留原有的图层顺序。表格行号和列号从 1 开始。
- 重新打开 PPTX 后，FigWeft 仍能识别哪些图片需要整体保留，并读出保留原因。检查结果会列出组合内的对象，并标明列表是否已截断。OOXML 后端会列出支持的图片格式，遇到 SVG 时提示可改用 PNG。

**检查图形**

- 在 draw.io 和演示文稿中，`max_findings` 只限制展示的明细条数。审图会统计全部问题，并优先展示严重错误。将上限设为 1 时，只有一条警告的 draw.io 图也能通过检查。
- 重新打开 PPTX 后，OOXML 后端会检查文件里保存的直线和连接线。若两条连线需要交叉，可在 `intentional_crossings` 中填写两条线的名称和交叉原因。其余交叉仍会接受检查。
- draw.io 横向条形图改用横轴表示数值。编辑文件时，宽度和高度必须大于零。运行 `node scripts/figweft.mjs doctor` 可检查 draw.io 是否可用，以及 Python 依赖是否齐全。

## 0.1.0 · 2026-12-01

### English

FigWeft’s 0.x series starts at 0.1.0. The earlier 2.0.0 release is listed below under its original tag.

- Edit one draw.io edge endpoint or bend in place. Offline edits recognize desktop object wrappers and can target a specific page when IDs repeat. Ray, SteerVTE, SmallEP and Borg passed file validation.
- Repair one PowerPoint or WPS connector endpoint by name. On a SteerVTE working copy, the PPTX audit found three one-ended connectors. All three cleared after repair. Moving the video frame 15 pt preserved the opposite endpoint, route bends and line styling.
- In the PowerPoint add-in, edit template placeholders and existing table cells, and reroute FigWeft connectors when moving or aligning linked modules. FigWeft checks the host API version before applying table formatting. Windows PowerPoint uses its native COM connection sites.
- Run `ppt verify-wps-slide` to inspect a slide in WPS. On macOS the SteerVTE check captured the WPS editor displaying slide 2, then confirmed its verification copy had closed. A separate preview opened with `ppt refresh` also closed by its returned ID.

- Draw original diagrams as editable SVGs, edit native figures in desktop applications, and plot measured data with Python or Jupyter. The examples include a disaggregated LLM inference diagram, two executed notebooks and a Matplotlib plot generated from WPS measurements. The English and Chinese homepages use the same FigWeft cover, and the plugin and PowerPoint add-in use the woven icon. [Drawing examples](README.md#try-a-figure)
- Inspect and edit body paragraphs and table cells in Word or WPS Writer. Use `figweft word edit` to replace text across runs, insert a paragraph, or apply an existing style. Microsoft Word and WPS Writer opened the edited worksheet with the revised table entry and added paragraph. [Word skill](skills/edit-word-document/SKILL.md) · [Sample worksheet](examples/word/figure-review.docx)
- Size and fill arrowheads in draw.io independently of shaft weight. Set each presentation arrowhead’s length and width separately. In WPS the four SmallEP arrowheads grew while their shafts retained the same 1.65 pt weight. Inspect a saved PPTX with `include_line_styles=true` to read each connector’s attached objects. [WPS comparison](README.md#paper-figures)
- Sample an isolated shaft in a reference image with `file measure-reference-stroke`. Inspect native strokes with `include_line_styles=true`, then change a named draw.io or WPS line’s width while preserving its route and arrowheads.
- Redraw SmallEP, SteerVTE, Borg and Ray as editable WPS diagrams. The four slides contain 46, 67, 8 and 18 native connectors. On test copies, WPS saved a new Borg label and a moved SmallEP module. Changing the SteerVTE residual arrow from 1.75 to 3 pt increased its displayed shaft from 2.01 to 3.53 pixels at the same zoom. [Editable deck and WPS comparisons](README.md#paper-figures)
- Start a manuscript overview from a case with a similar relationship, request an image preview, or revise a named region of an existing figure. The two cases pair an original prompt with the paper, editable result, and native-line checks. [Case records](examples/paper-figures/stroke-comparison.json)
- Embedded PNGs now survive draw.io snapshot and SVG export. The SteerVTE reconstruction exposed five broken scene images. After the fix, all five exported payloads matched the source crops byte for byte. [Figure and editable source](README.md#paper-figures)
- The layout audit distinguishes stacked replicas from misaligned rows. For a crossing that carries meaning, pass the two connector IDs and a reason in `intentional_crossings`. The audit records the crossing and continues checking other pairs. This retained both cross-rank exchanges in SmallEP and removed false alignment findings on Borg.
- Set `convert_to_svg=true` on supported formatted labels to export native SVG text. A desktop export retained the Chinese and Latin text and its bold formatting. [SVG compatibility](https://www.drawio.com/docs/manual/export/svg-export-text-problems/)
- Save a complete multi-page draw.io document after editing the visible page. To export one page, set `current_page_only=true` and choose a separate destination. [Multi-page save report](https://github.com/growilabs/growi/issues/11522)
- Change a draw.io label’s font or alignment while retaining the shape style. `drawio_live_inspect_fonts` reports the requested family and the fonts the desktop renderer actually used. Set `anchor_id` to keep a reference shape fixed while aligning its neighbors. [Font substitution](https://github.com/jgraph/drawio/issues/5531) · [AI-generated layout feedback](https://github.com/DayuanJiang/next-ai-draw-io/issues/655)
- Edit PPTX text boxes and table cells through the OOXML backend while preserving paragraph alignment, mixed formatting, and links on unchanged text. An explicit `font_name` applies to both East Asian and Latin text in WPS. [Template text replacement](https://github.com/scanny/python-pptx/issues/684) · [Chinese typeface in WPS](https://github.com/scanny/python-pptx/issues/720)
- Generate a DeepSeek Harness profile patch with `figweft dsh-config`. Both READMEs include connection instructions for OpenCode 2, DeepSeek Harness, and Google Antigravity CLI.

The desktop regression saved both pages, checked a missing font and an installed Chinese font, and aligned two boxes around a fixed center. In WPS for Mac, the source, preview, and working copy retained their respective values after two edits. OpenCode and DeepSeek Harness connected to all three services. The current `figweft doctor` check discovered 29 live draw.io tools, 13 file tools including Word, and 37 presentation tools.

### 中文

FigWeft 的 0.x 系列从 0.1.0 开始。下方按原标签保留了早期 2.0.0 的发布记录。

- draw.io 可原位改接连线的一端、移动一个折点。文件编辑支持桌面版保存的包装节点，跨页重名图元可按页定位。Ray、SteerVTE、SmallEP 和 Borg 四份源图均通过文件校验。
- PowerPoint 和 WPS 可按对象名称重接连接符的一端。对 SteerVTE 工作副本的审计找出三处单端未绑定，修复后复查均已绑定。将视频帧移动 15 pt 后，另一端、原有折点和线型均保留。
- PowerPoint 加载项支持修改模板占位符和已有表格单元格，通过加载项移动或对齐模块时，FigWeft 创建的连接线会跟随更新。设置表格格式前会检查宿主 API 版本。Windows PowerPoint 使用原生 COM 连接点。
- 调用 `ppt verify-wps-slide` 可查看 WPS 的实际显示效果。macOS 实测取得 WPS 编辑器显示 SteerVTE 第 2 页的截图，并确认验证副本已关闭。另用 `ppt refresh` 打开的预览也按返回的 ID 单独关闭。

- 原创架构图可直接绘制为可编辑 SVG，也可以在桌面软件里绘图，或用 Python 和 Jupyter 绘制实验数据。示例包括LLM 分离式推理图、两份已运行的 notebook 和基于 WPS 实测数据的 Matplotlib 图。中英文首页共用 FigWeft 封面，插件和 PowerPoint 加载项共用织纹图标。[绘图示例](README.zh-CN.md#试画一张图)
- 可定位和编辑 Word、WPS 文字文档中的正文和表格段落。用 `figweft word edit` 跨文字片段替换内容、插入段落或应用已有样式。Microsoft Word 和 WPS 文字均已打开修改后的审图表，确认了新的单元格内容和插入的段落。[Word 技能](skills/edit-word-document/SKILL.md) · [审图表示例](examples/word/figure-review.docx)
- draw.io 可分别设置箭头大小、填充和线宽。演示文稿可分别调整起点和终点箭头的长度及宽度。WPS 实测中，SmallEP 的四个箭头尖随设置放大，线宽保持 1.65 pt。检查已保存的 PPTX 时传入 `include_line_styles=true` 即可读取连接符两端绑定的对象。[WPS 对照](README.zh-CN.md#论文架构图)
- 使用 `file measure-reference-stroke` 在参考图片的一段线身上估计线宽。对原生对象，设置 `include_line_styles=true` 读取线型，再按名称修改 draw.io 或 WPS 的线宽，保留走线和箭头。
- 用 WPS 原生对象重绘 SmallEP、SteerVTE、Borg 和 Ray，四页分别包含 46、67、8 和 18 条原生连接符。在测试副本里用 WPS 修改 Borg 模块文字、移动 SmallEP 模块后，重新打开均保留了修改。将 SteerVTE 的残差箭头从 1.75 pt 加粗到 3 pt，同一缩放下线身从 2.01 像素增至 3.53 像素。[可编辑演示文稿与 WPS 对照](README.zh-CN.md#论文架构图)
- 从论文设计架构图时，可按连接关系选案例、先出预览，或只修改已有图的指定区域。两个案例配有独立编写的绘图提示、论文出处、可编辑结果和线型实测记录。[案例记录](examples/paper-figures/stroke-comparison.json)
- 修复 draw.io 快照和 SVG 导出中嵌入 PNG 显示为破图的问题。SteerVTE 重绘中的五处场景画面均受影响。修复后，五处导出内容均与对应源图逐字节相同。[重绘图与可编辑源文件](README.zh-CN.md#论文架构图)
- 布局检查能区分有意叠放的副本和未对齐的行。对于有明确含义的交叉，可通过 `intentional_crossings` 传入两条连线的 ID 和理由。检查结果会记录这处交叉，并继续检查其他线对。SmallEP 的两处跨 rank 交换得以保留，Borg 的对齐误报也已消除。
- 对支持的格式化标签设置 `convert_to_svg=true` 可导出原生 SVG 文字。桌面导出保留了中英文和粗体。[SVG 兼容性说明](https://www.drawio.com/docs/manual/export/svg-export-text-problems/)
- 在 draw.io 当前页编辑后，保存快照会保留全部页面。单独导出当前页时，设置 `current_page_only=true` 并指定另一个文件。[多页图保存反馈](https://github.com/growilabs/growi/issues/11522)
- 支持单独修改 draw.io 标签的字体和对齐方式，保留原有图元样式。`drawio_live_inspect_fonts` 可查询指定字体和桌面画布实际使用的字体。指定 `anchor_id` 后，参考框保持原位，其他框向它对齐。[字体替换反馈](https://github.com/jgraph/drawio/issues/5531) · [AI 布局反馈](https://github.com/DayuanJiang/next-ai-draw-io/issues/655)
- 通过 OOXML 后端修改 PPTX 文本框和表格单元格时，可保留段落对齐、混合格式及未改文字的链接。显式设置 `font_name` 会同时写入 WPS 使用的东亚和西文字体。[模板文字替换反馈](https://github.com/scanny/python-pptx/issues/684) · [WPS 中文字体反馈](https://github.com/scanny/python-pptx/issues/720)
- 可用 `figweft dsh-config` 生成 DeepSeek Harness 的配置。中英文 README 均已补充 OpenCode 2、DeepSeek Harness 和 Google Antigravity CLI 的接入方法。

桌面回归验证了两页图完整保存、缺失字体和已安装中文字体的识别，以及固定参考框的居中对齐。macOS WPS 实测中，连续两次修改后，原件、预览和工作副本分别保留了预期值。OpenCode 和 DeepSeek Harness 均已连接三个服务。本次 `figweft doctor` 检查发现了 29 个画布工具、13 个文件工具（含 Word）和 37 个演示工具。

## 2.0.0 · 2026-12-01

### English

- Install FigWeft in Codex, Claude Code, or Gemini CLI, generate an OpenCode configuration, or use the standalone CLI. Run `doctor` to check the handshake, tool discovery, and a read-only call for each MCP service.
- Export a saved draw.io diagram or PPTX presentation as a standalone Python program. Edit a named object and run the program to build a new editable document.
- Batch edits in draw.io preserve operation order. Reloading from disk checks the active document and pending changes, then verifies the displayed pages. Preview exports are written to a temporary file before replacing the destination.
- Batch slide edits in PowerPoint and WPS. Keep an illustration as one picture and edit titles, body text, and data tables separately. If WPS has an older revision open, open a preview of the current revision while continuing to edit the working copy.
- The MCP services share tool schema conventions and file path restrictions. The Office add-in uses local authorization. FigWeft has its own installation identifiers, Office add-in ID, ports, and working directories.

`npm test` passed the checks for all three MCP services, Python export and rebuild, native OOXML parts, recovery after drawing failures, Office.js command acknowledgements, and WPS refresh state. [Contributors and upstream changes](CREDITS.md)

### 中文

- 支持在 Codex、Claude Code 和 Gemini CLI 中安装 FigWeft，也可以生成 OpenCode 配置或使用独立 CLI。运行 `doctor` 可逐个检查 MCP 服务的握手、工具发现和只读调用。
- 将保存好的 draw.io 图或 PPTX 演示文稿导出为独立 Python 程序。修改命名对象后运行程序，即可生成新的可编辑文档。
- draw.io 按原有操作顺序执行批量修改。从磁盘刷新时，工具先检查活动文档和未保存的修改，再核对显示的页面。预览先导出到临时文件，成功后再替换目标文件。
- PowerPoint 和 WPS 支持批量修改幻灯片。整幅配图可以保留为一个图片对象，标题、正文和数据表仍可单独编辑。如果 WPS 打开的是旧版本，可以另开当前修订的预览，后续编辑继续写入工作副本。
- MCP 服务采用统一的工具 schema 约定和文件路径限制。Office 加载项使用本机授权。FigWeft 拥有独立的安装标识、Office 加载项 ID、端口和工作目录。

`npm test` 已通过，覆盖三个 MCP 服务、Python 源码导出与重建、OOXML 原生部件、绘制失败恢复、Office.js 命令确认及 WPS 刷新状态。[贡献者与上游改动](CREDITS.md)
