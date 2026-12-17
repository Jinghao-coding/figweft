# FigWeft 使用指南

[首页](../README.zh-CN.md) · [English](guide.md)

以下终端示例在仓库根目录运行。

## 其他客户端

### Claude Code

在 Claude Code 对话中运行以下命令。

```text
/plugin marketplace add Jinghao-coding/figweft
/plugin install figweft@figweft
/reload-plugins
```

### OpenCode、DeepSeek Harness 和 Antigravity CLI

先把仓库克隆到本机。客户端启动服务和读取绘图技能时会用到这份仓库。

```sh
git clone https://github.com/Jinghao-coding/figweft.git
cd figweft
```

| 客户端 | 在仓库根目录运行 | 如何使用输出 |
| --- | --- | --- |
| OpenCode 2 | `node scripts/figweft.mjs opencode-config` | 将 `mcp.servers` 和 `skills` 合入 OpenCode 配置，运行 `opencode mcp list` 查看连接状态。[OpenCode 配置说明](https://opencode.ai/docs/mcp-servers/#config) |
| DeepSeek Harness | `node scripts/figweft.mjs dsh-config > figweft.patch.yml` | 运行 `dsh web --patch ./figweft.patch.yml`。如需长期使用，将生成的 YAML 列表项追加一次到对应 profile 的 `cordis.patch.yml`。[Harness MCP 客户端](https://github.com/deepseek-ai/deepseek-harness/tree/master/packages/mcp/mcp-client) |
| Google Antigravity CLI | `node scripts/figweft.mjs mcp-config` | 将三个服务合入 `~/.gemini/config/mcp_config.json` 的 `mcpServers`，在 CLI 中输入 `/mcp` 查看。[Antigravity MCP 配置说明](https://antigravity.google/docs/mcp) |
| 支持 stdio 的其他 MCP 客户端 | `node scripts/figweft.mjs mcp-config` | 将三个 `mcpServers` 条目加入客户端配置，使用输出中的绝对路径。 |

DeepSeek Harness 会发现 `~/.dsh/skills/<技能名>/` 下的技能，可将本仓库中的各个技能目录链接到这里。OpenCode 首次启动时可能暂时显示没有服务，待连接初始化后，在同一项目再次运行 `opencode mcp list` 即可查看实际状态。[Harness 技能发现规则](https://github.com/deepseek-ai/deepseek-harness/tree/master/packages/skill/skill-filesystem) · [OpenCode 启动时的显示问题](https://github.com/anomalyco/opencode/issues/63053)

## 绘图应用

| 目标应用 | 所需环境 | 修改写到哪里 |
| --- | --- | --- |
| draw.io | draw.io Desktop | 直接修改画布上的节点、文字和连线。 |
| Windows PowerPoint | 文件编辑需要 Python 3 和 `python-pptx`，实时编辑需要桌面版 PowerPoint。 | 默认编辑 PPTX 工作副本。使用 `--backend com` 实时编辑。 |
| macOS PowerPoint | PowerPoint 和 FigWeft Live 任务窗格。文件编辑需要 Python 3 和 `python-pptx`。 | 通过 Office.js 修改已打开的演示文稿，也可以编辑 PPTX 工作副本。 |
| Windows 或 macOS 上的 WPS 演示 | WPS、Python 3 和 `python-pptx` | 写入独立的 PPTX 工作副本，可以在 WPS 中打开。 |
| Word 或 WPS 文字 | Python 3、`lxml` | 将正文和表格的修改保存到新的 DOCX 副本。 |

做演示文稿时，可以直接指定哪些内容需要单独编辑。例如，附上一张插图和一份数据表，再输入这条指令。

> 用 WPS 做一页演示文稿。插图整张保留，标题使用可编辑文本框，数据使用原生表格。保存为 `slides.pptx`。

要在 WPS 里继续改架构图，可以直接说“用 WPS 重绘这张架构图，保留可编辑的模块、文字和连线”。FigWeft 会使用原生幻灯片对象，选中连接符就能调整线宽和箭头。

<details>
<summary>连接 macOS PowerPoint 任务窗格</summary>

1. 在仓库根目录运行 `npm run officejs:prepare`。按输出路径查看生成的 localhost 证书，在“钥匙串访问”中确认并信任它。
2. 运行 `npm run officejs:sideload`，然后重启 PowerPoint。
3. 在 FigWeft 对话中调用 `powerpoint_officejs_status` 启动本地服务。在 PowerPoint 的“插入 → 我的加载项”中打开 **FigWeft Live**。再次调用状态工具，确认 `connected` 为 `true`。

</details>

<details>
<summary>批量修改与刷新已打开的文档</summary>

- **draw.io** 使用 `drawio_live_draw_sequence` 按顺序批量修改对象。外部程序更新了当前文件时，将文件路径传给 `drawio_live_reload_from_disk`。工具会检查是否有未保存的编辑，并核对刷新后的页面与磁盘文件是否一致。
- **字体与对齐** 可以单独修改图元的 `font_family`、`font_size`、`text_align` 或 `vertical_align`，保留原有形状和配色。把图元 ID 传给 `drawio_live_inspect_fonts`，可查看指定字体和画布实际用到的字体。要固定一个框作为对齐基准，把它的 ID 放入 `cell_ids`，同时作为 `anchor_id` 传给 `drawio_live_align_cells`。
- **识别和设置线条** 对论文图片，在同一段线身上选两个像素坐标，将 `input_path`、`start`、`end` 传给 `file measure-reference-stroke`，可估计线宽、墨色和虚实。对原生 draw.io 对象，用 `live inspect` 传入 `cell_ids` 和 `include_line_styles=true`，再用 `live update-cell` 设置画布单位的 `stroke_width`。在 WPS 中，用 `ppt inspect` 读取线型，用 `ppt update-shape` 设置以磅为单位的 `line_width`。只改宽度会保留虚线和箭头设置。
- **将 SVG 插入幻灯片或矢量编辑器** 对 `<b>调度器</b> ABC` 这样的格式化标签设置 `convert_to_svg=true`，保存图，再用 `drawio_export` 导出。支持的标签会生成原生 SVG 文字。[SVG 文字兼容性说明](https://www.drawio.com/docs/manual/export/svg-export-text-problems/)
- **多页图** 使用 `drawio_live_save_snapshot` 保存全部页面和当前画布上的修改。只导出当前页时，设置 `current_page_only=true` 并指定新文件。
- **修改 PPTX 模板** 使用 OOXML 后端按名称更新文本框或表格单元格时，保留原有段落设置及未改文字的字符格式和链接。设置 `font_name` 可同时指定中文和西文字体。
- **只改一根箭头。** 在 draw.io 中，用 `live update-cell` 指定连线 ID 和新的 `target` 即可改接终点。要只移动第二个折点，可传入 `"waypoint":{"index":1,"y":110}`。在 PowerPoint 或 WPS 中，用 `ppt update-shape` 指定页码、连接符名称和新的 `target_name`，起点会保留原有绑定。在 Office.js 中，通过加载项移动模块时，FigWeft 会更新自己创建的连接线。
- **查看 WPS 实际显示效果。** 用 `host_application=wps` 打开文件后，调用 `ppt verify-wps-slide`，传入页码 `slide_index` 和 PNG 绝对路径 `output_path`。macOS 返回含编辑控件的 WPS 窗口截图，Windows 通过 WPS 演示的 COM 接口导出该页。验证副本在截图后关闭。如果需要把预览留给别人查看，用 `ppt refresh` 并传入 `preview_copy=true`，之后可凭返回的 `preview_id` 和 `confirm=true` 调用 `ppt close-presentation` 关闭该副本。

</details>

## 导出为 Python

在仓库根目录按文件格式选择一组命令。如果源文件在别处，将 `input_path` 换成实际路径。执行第一条后，打开生成的 `.py`，在 `obj_…` 变量中修改标签或坐标，再执行第二条重建文档。导出器和生成的脚本都只依赖 Python 3 标准库。脚本和重建文档各用一个新文件名。

**draw.io 图**

```sh
node scripts/figweft.mjs file export-python --json '{"input_path":"scheduler.drawio","output_path":"scheduler.py"}'
python3 scheduler.py scheduler-revised.drawio
```

**PowerPoint 或 WPS 演示文稿**

```sh
node scripts/figweft.mjs ppt export-python --json '{"input_path":"slides.pptx","output_path":"slides.py"}'
python3 slides.py slides-revised.pptx
```

PPTX 脚本用 Python 函数生成幻灯片和图表的 XML，并保留图片、嵌入的工作簿和部件之间的关系。需要同步修改图表数值和工作簿时，可在 Office 中使用“编辑数据”。

## 命令行与诊断

CLI 和插件调用同一组三个本地 MCP 服务。即使客户端没有提供 `node_repl`，也可以直接在终端运行 CLI。以下命令均在仓库根目录执行。

| 命令 | 何时使用 |
| --- | --- |
| `node scripts/figweft.mjs doctor` | 客户端报告 `unsupported call` 时，检查三个服务的握手、工具发现和各自的一次只读调用。 |
| `node scripts/figweft.mjs live list` | 查看 draw.io 画布工具。使用 `word list` 查看 Word 编辑工具，使用 `file list` 查看文件工具，使用 `ppt list` 查看演示文稿工具。 |
| `node scripts/figweft.mjs ppt session` | 在同一连接中执行多条指令，每行输入一个含 `tool` 和 `arguments` 的 JSON 对象。 |

多项 PPTX 任务可用 `--state-dir` 指定各自的工作目录。`FIGWEFT_PYTHON` 可以指向已安装 `python-pptx` 的解释器，`FIGWEFT_ALLOWED_ROOT` 可以限制服务接受的文件路径。


## 从论文自动生成架构图

把 PDF 或 LaTeX 主文件交给 Agent，说明图中要追踪的路径，例如“画出一次缓存命中和一次未命中的处理过程”。[科研图设计技能](../skills/design-scientific-figure/SKILL.md)会阅读相关段落，结合上下文确定模块、连线方向和传递内容，再逐条核对。没有指定格式时，Agent 默认生成可编辑 SVG。

### 让模型自主设计

直接告诉 Agent “读论文，选出最值得解释的机制，自主构图和配色，画好后说明选择依据”。Agent 调用 `paper_brief` 获取任务和原文，按需用 `paper_extract` 补读上下文，自行生成 JSON 格式的 `design`。图形结构、颜色名称、色值和含义均由模型决定，每个区域附段落编号。`paper_audit` 提示文字布局和对比度问题。将同一份 `design` 传给 `paper_architecture`，即可导出 SVG、draw.io 和 PPTX。模型设计的 PPTX 每页包含一个带 PNG 兼容预览的 SVG 对象。

支持 MCP 采样的客户端可显式调用 `paper_audit`，传入 `view="model"` 并省略设计，向客户端模型请求方案。采样最多包含 48,000 个字符的匹配原文，可用 `query` 缩小范围。客户端拒绝时停止。命令行本身不发起采样。下方第一条命令给出任务和原文，后两条复用模型保存在 `plan.json` 里的设计对象。

```sh
node scripts/figweft.mjs paper brief paper.pdf
node scripts/figweft.mjs paper audit paper.pdf --design plan.json
node scripts/figweft.mjs paper architecture paper.pdf --design plan.json --output figure.svg
```

模型决定空间关系，FigWeft 负责网格排布和文字适配。仍需看图核对连线、具体数字和原文含义。段落编号仅供追溯，严格语义检查会在导出这类图前停止。批量复用与 PDF 同名的 JSON 方案可运行 `node research/architecture-fidelity/render-directory.mjs ./papers ./new-results ./designs`。

### 本地规则

默认的 `view="auto"` 会在原文中查找主题和关键操作，用本地规则构造一个示例。目前支持逐轮调度、流水线并行、投机解码、专家路由、分块注意力、状态分片和前缀复用。未匹配时再尝试分层图或流程图。添加 `--json '{"view":"mechanism"}'` 可在机制证据不足时停止。只需展示系统边界或传输关系时，分别选用 `"layered"` 或 `"flow"`。

请结合论文的方法章节和示例核对 `result.mechanism.facts` 中的段落编号、`result.mechanism.illustration` 中的示意过程和 `result.structure.regions` 中的区域。背景技术可能被误选为主要贡献。编号、数量、分数和时间可能仅作示意。机制推断标为 `review`，严格语义检查会在导出前停止。分层图的分组依据和内部资源分别见 `result.structure.layers` 和 `result.structure.glyphs`，候选布局见 `result.layout.candidates`。

Agent 可以先读 `paper_extract`，用 `focus_evidence` 指定核心段落编号。若要表达另一种执行过程，可改用 `observations` 提供 2–8 个有原文依据的有序快照。每个快照列出各资源的完整内容，对象编号保持一致，未列出的资源视为空。FigWeft 据此识别共享、转移和局部变化，比较横竖两种排布。两种参数只能选其一，且都不能与 `graph` 混用。下例假设传输后发送端释放了数据块。使用时请按实际原文替换状态和段落编号。

```json
{"observations":[
  {"event":"传输前","state":[{"owner":"Prefill","items":["KV 1"]}],"evidence":["p3"]},
  {"event":"接收后","state":[{"owner":"Decode","items":["KV 1"]}],"evidence":["p3"]}
]}
```

在仓库根目录执行 `node research/architecture-fidelity/render-directory.mjs ./papers ./new-results` 可保留一批 PDF 的自动初稿。脚本对每篇论文使用相同配置，记录源文件摘要，并核对 SVG、draw.io 和 PPTX 的生成方案。Agent 补充的结果应另存。

论文用中文或英文明确描述了传输关系时，命令行可以在本机直接出图，无需调用模型。第一条命令使用仓库中的[示例论文](../examples/paper-architecture/serving.tex)，其余命令请换成实际文件路径。

```sh
node scripts/figweft.mjs paper architecture examples/paper-architecture/serving.tex --output serving.svg
node scripts/figweft.mjs paper architecture paper.pdf --output overview.drawio
node scripts/figweft.mjs paper architecture main.tex --output design.pptx --json '{"query":"System design","direction":"TB"}'
node scripts/figweft.mjs paper extract main.tex --json '{"query":"design","limit":5}'
```

- **输入**　PDF 需要可提取的文字，并在 `PATH` 中提供 Poppler 的 `pdftotext`。扫描件请先做 OCR。LaTeX 读取器支持主文件所在目录树下的 `\input` 和 `\include`，可识别简单名称宏，不执行 TeX。缺少引用文件时会给出提示。
- **范围**　`query` 在章节标题和段落正文中匹配子串，忽略英文大小写。`paper_extract` 返回章节名和带编号的段落。翻页时保留原查询，把 `next_offset` 传给 `offset`。段落编号按全文计算。PDF 页码从文件第一页算起。LaTeX 行号指向段落起始行，超长段落拆开后仍共用起始行号。
- **输出**　每次指定新路径，生成过程不会打开编辑器。`LR` 从左向右排布，`TB` 从上向下排布。省略方向时，工具会比较横排、竖排和适用于链式结构的折返排版，并报告仍需检查的连线。流程图的 draw.io 连接线绑定到模块。PPTX 依赖 `python-pptx`。机制图和分层图在每页放一个 SVG 图片对象，内含 PNG 兼容预览。需要分别编辑组件时可使用 draw.io。流程图的 PPTX 为每个模块、箭头和连线标签各保留一个可编辑对象。折线用自由曲线形状保存路径，移动模块后要相应调整折线和单独的文字标签。
- **核对**　分层图和流程图会返回 `result.graph` 和 `result.evidence`。根据每条边上的证据编号查找原文位置。本地规则能识别明确的收发、调用关系和箭头序列，只有模块清单时不会按顺序连线。如果没有找到明确关系，Agent 可调用 `paper_extract` 阅读系统设计，结合原文补全 `graph`。尤其要核对跨段落关系的实际含义和方向。

以下是从示例论文选出一部分数据流的 `paper_architecture` 调用参数。MCP 的工作目录与仓库不同时请使用绝对路径。每张图最多包含 20 个模块和 32 条连线。每条连线都要指定起点、终点和至少一个来自同一版论文的段落编号。核对后的 `graph` 可以复用于其他输出格式。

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

### 比较版式并核对箭头

```sh
node scripts/figweft.mjs paper audit examples/paper-architecture/serving.tex --json '{"aspect_ratio":1.5}'
node scripts/figweft.mjs paper architecture examples/paper-architecture/serving.tex --output print.svg --json '{"aspect_ratio":1.5,"theme":"mono","semantic_check":"strict"}'
```

`paper audit` 只返回结构、来源、逐条校验结果和候选版式，不写文件。`layout.candidates` 按推荐顺序列出尺寸和指标。先依次比较遮挡、线段共线重叠、交叉，再综合比较折弯次数、线长、画布面积和目标宽高比偏差，代价越小越优。`aspect_ratio` 默认为 16/9，影响排序，图形不会被强行拉伸。保持图结构与排版参数不变，传入候选的 `layout_id` 即可生成其他版本。指定 `direction` 后不做折返。

默认按输入、分支和输出分配颜色，虚线表示布局中返回前序节点的连线。打印时可用 `theme: "mono"` 切换灰度。对于“当队列已满时，路由器将请求发送给备份节点”，把“请求”写到边的 `label`，把“当队列已满时”写到 `condition`。多条边共用同一条件时，整图只在顶部显示一次。

`semantics.edges` 根据每条边引用的段落核对方向、传递内容和条件。明确匹配记为 `supported`。方向反转、原文明示否定、传递内容或条件错配可判为 `conflict`，可查看 `observed` 中识别出的原文关系。别名不明、缺失条件、跨句概括等情况标为 `review`。自动提取与校验共用句法规则，仍需对照原文核实范围和遗漏。默认生成草图并附报告。严格模式遇到冲突或待核项时停止写文件。

[用四篇系统论文复现六张图](../research/architecture-fidelity/README.md#replay-the-six-diagrams)

## 多会话后台编辑

`auto` 和 `ooxml` 默认用 Python 与 `python-pptx` 在后台编辑独立的 PPTX 副本。需要看到副本时，在非隔离会话中给 `ppt launch` 或 `ppt new-presentation` 传入 `"visible":true`，该设置在当前服务进程中生效。要实时编辑 PowerPoint，请显式选择 `--backend com` 或 `--backend officejs`。Office.js 只能操作已连接的演示文稿。

用 `node scripts/figweft.mjs mcp-config --isolated figure-a` 生成隔离配置。`opencode-config` 和 `dsh-config` 也接受同一参数。隔离服务会从工具列表中隐藏桌面操作，并拒绝直接调用这些操作。

为每个任务选择不同的 `--isolated 名称`，同一任务的后续命令沿用该名称。在仓库根目录运行以下示例，可以从同一份 PPTX 创建两个独立副本。

```sh
node scripts/figweft.mjs ppt launch --isolated figure-a --json '{"file_path":"examples/paper-figures/paper-figures-editable.pptx"}'
node scripts/figweft.mjs ppt inspect --isolated figure-a --json '{"max_slides":1}'
node scripts/figweft.mjs ppt launch --isolated figure-b --json '{"file_path":"examples/paper-figures/paper-figures-editable.pptx"}'
```

PowerPoint 和 WPS 任务只编辑各自的 OOXML 副本，跳过窗口激活、实时连接、刷新、关闭和退出。保存结果时给每个任务指定新路径。后台修改 draw.io 文件时，`file update-cells` 省略输出路径会生成新文件并返回 `output_path`。设置了 `FIGWEFT_ALLOWED_ROOT` 时，请把输出或状态目录放在该目录下。后台对比 draw.io 原图时使用已渲染的图片。桌面绘图、draw.io 桌面版导出和 WPS 窗口验收需要另开实时会话。

命令行默认按可用的 Codex 会话或终端会话标识划分目录。显式传入 `--state-dir` 时以指定目录为准。MCP 后台任务在各自的服务进程启动时设置不同的 `FIGWEFT_ISOLATED_SESSION`。现场操作 draw.io 时用 `live session` 保持连接，或为每个编辑器指定单独的状态目录。新窗口使用独立配置目录和端口。每次编辑前核对窗口和文档。存在未保存修改、其他窗口或进程退出未确认时，关闭请求返回 `closed: false`。另存快照不会清除编辑器的未保存状态。


## Word 文档

从[原生 Word 审图表](../examples/word/figure-review.docx)开始。下面的命令用 Python 和 lxml 读取段落号和表格位置，然后将 SmallEP 的状态改为 `Reviewed`，输出一个新文件。

```sh
node scripts/figweft.mjs word inspect --json '{"input_path":"examples/word/figure-review.docx"}'
node scripts/figweft.mjs word edit --json '{"input_path":"examples/word/figure-review.docx","output_path":"figure-review-edited.docx","edits":[{"paragraph":11,"find":"Pending","replacement":"Reviewed"}]}'
```

第 11 段对应表格第 2 行第 3 个单元格。也可以在正文或表格中插入段落，或通过 `include_styles` 查询并应用文档已有的标题样式。所有操作都按首次检查得到的段落号定位。[Word 编辑技能](../skills/edit-word-document/SKILL.md)

## 从参考图测量线宽

在仓库根目录执行下列命令，可测量 WPS 截图中间的残差箭头。在截图原始尺寸下，结果约为 2.01 像素。

```sh
node scripts/figweft.mjs file measure-reference-stroke --json '{"input_path":"examples/paper-figures/neurips26-steervte-wps.png","start":{"x":683,"y":235},"end":{"x":697,"y":235},"radius":6}'
```

## 原图对比与局部自动修正

`file compare-reference` 可以将图片、未压缩的 draw.io 页面或 PPTX 幻灯片与位图原图比较。返回结果包括差异像素数及占比、RGB 各通道绝对误差的均值（0–255）、差异范围、按差异像素数排序的前 12 个区域，以及 `regions` 中各指定区域的统计。可选的 PNG 用红色标出差异。任一通道差值超过 `threshold`（默认 12）就计入差异像素。透明部分按白底合成，平均误差统计所有像素。

用 `reference_box` 和 `render_box` 选择两幅图中对应的内容。矩形用左上角像素坐标、宽和高表示。分辨率不同时，若宽高比偏差在 1% 以内，可设置 `fit_reference=true` 缩放参考图。即使选择了局部，区域和采样点坐标都以**整张渲染图**为准。修正前先确认两幅图的位置对齐。

`file correct-local` 每次测量一个属性，修改可编辑副本后重新渲染。draw.io 对象用 `cell_id` 指定，多页文件还需提供 `page_id`。PPTX 用从 1 开始的 `slide_index` 指定页码，再用唯一的 `shape_name` 或 `shape_id` 选择对象。`region` 应覆盖整个改动范围，并在四周留出余量。

| 模式 | 适用对象与输入 |
| --- | --- |
| `position` | 无连接线绑定的独立顶层形状。选区含移动前后的位置，背景清晰。默认最大位移 32 像素。 |
| `fill_color` | 显式设置不透明 RGB 填充的形状，前景应有明确的主色。 |
| `line_width` | 原生线条或连接线。沿同一段线身选 `start` 和 `end`，避开箭头和交叉点。`radius` 覆盖线身两侧背景。必要时再渲染一次，校准抗锯齿带来的测量偏差。 |

下面用 SmallEP 第 5 页演示。`reference.png` 是 1440 × 810 像素的幻灯片渲染图，以左侧论文原图为参照。`wide.pptx` 是[示例文稿](../examples/paper-figures/paper-figures-editable.pptx)的测试副本，右侧的 dispatch 箭头已加粗到 3.5 磅。

```sh
node scripts/figweft.mjs file compare-reference --json '{"input_path":"wide.pptx","slide_index":5,"width":1440,"reference_path":"reference.png","reference_box":{"x":205,"y":122,"width":349,"height":579},"render_box":{"x":890,"y":122,"width":349,"height":579},"regions":[{"name":"dispatch","x":1010,"y":196,"width":143,"height":107}],"output_path":"difference.png"}'
node scripts/figweft.mjs file correct-local --json '{"input_path":"wide.pptx","slide_index":5,"width":1440,"reference_path":"reference.png","reference_box":{"x":205,"y":122,"width":349,"height":579},"render_box":{"x":890,"y":122,"width":349,"height":579},"shape_name":"dispatch-cross-a","mode":"line_width","region":{"x":1010,"y":196,"width":143,"height":107},"start":{"x":1038,"y":224},"end":{"x":1056,"y":235},"radius":9,"output_path":"corrected.pptx"}'
```

图片读取需要 Pillow，draw.io 页面由桌面版按 `scale`（默认 1）导出，PPTX 需要 python-pptx、LibreOffice 和 Poppler，默认渲染宽度 `width` 为 1920 像素。请选用新输出路径。只有区域内平均误差下降、差异像素数未增加、同页区域外所有像素完全不变时，工具才会保存修正副本。可查看 `accepted`、`reason`、`patch`、`before`、`after` 和 `outside_changed_pixels`。源文件和当前编辑会话保持不变。字体、标签和科学含义仍需在目标应用中复核。

## 检查已保存的 PPTX

使用 OOXML 后端时，`ppt inspect` 的 `shape_count` 统计顶层对象，`total_shape_count` 包含组内成员。若 `truncated` 或 `slides_truncated` 为真，可提高 `max_shapes_per_slide` 或 `max_slides`。同名对象可用 `shape_id` 区分，同时提供名称和 ID 时必须一致。表格行列从 1 开始编号。OOXML 的 `ppt add-image` 可插入 PNG、JPEG 等位图，SVG 中需要编辑的元素应重建为原生对象。

下面的示例只确认 SmallEP 第 1 页的 dispatch 交叉，仍会检查 combine 交叉。`max_findings` 只限制返回的明细条数，审图统计和通过判定使用全部结果。

```sh
node scripts/figweft.mjs ppt launch --backend ooxml --json '{"file_path":"examples/paper-figures/paper-figures-editable.pptx","visible":false}'
node scripts/figweft.mjs ppt audit-figure --backend ooxml --json '{"slide_index":1,"intentional_crossings":[{"shape_names":["dispatch-cross-a","dispatch-cross-b"],"reason":"Cross-rank dispatch"}]}'
```

## 检查安装

运行 `node scripts/figweft.mjs doctor` 检查三个本地服务。项目测试使用 `npm test`。装有 draw.io Desktop 时，可用 `node tests/drawio-live-performance-smoke.mjs --run` 在独立窗口检查画布修改和导出。[性能测量](../PERFORMANCE.md)
