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
| Windows PowerPoint | 桌面版 Microsoft PowerPoint | 通过 COM 修改已打开的演示文稿。 |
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

## 检查已保存的 PPTX

使用 OOXML 后端时，`ppt inspect` 的 `shape_count` 统计顶层对象，`total_shape_count` 包含组内成员。若 `truncated` 或 `slides_truncated` 为真，可提高 `max_shapes_per_slide` 或 `max_slides`。同名对象可用 `shape_id` 区分，同时提供名称和 ID 时必须一致。表格行列从 1 开始编号。OOXML 的 `ppt add-image` 可插入 PNG、JPEG 等位图，SVG 中需要编辑的元素应重建为原生对象。

下面的示例只确认 SmallEP 第 1 页的 dispatch 交叉，仍会检查 combine 交叉。`max_findings` 只限制返回的明细条数，审图统计和通过判定使用全部结果。

```sh
node scripts/figweft.mjs ppt launch --backend ooxml --json '{"file_path":"examples/paper-figures/paper-figures-editable.pptx","visible":false}'
node scripts/figweft.mjs ppt audit-figure --backend ooxml --json '{"slide_index":1,"intentional_crossings":[{"shape_names":["dispatch-cross-a","dispatch-cross-b"],"reason":"Cross-rank dispatch"}]}'
```

## 检查安装

运行 `node scripts/figweft.mjs doctor` 检查三个本地服务。项目测试使用 `npm test`。装有 draw.io Desktop 时，可用 `node tests/drawio-live-performance-smoke.mjs --run` 在独立窗口检查画布修改和导出。[性能测量](../PERFORMANCE.md)
