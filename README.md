# FigWeft · 图纬

FigWeft 是面向科研绘图的本地工具。它能在 draw.io Desktop 中编辑节点和连线，也能在 PowerPoint 或 WPS 中制作可编辑的演示文稿。已有的 `.drawio` 和 `.pptx` 可以导出为 Python 源码，改完对象、文字或坐标后重新生成。

本项目由 Jinghao-coding 独立维护。绘图引擎源自「一个地质博士」的 Scientific Illustrator，感谢原作者和提交改进的贡献者。[原项目](https://github.com/icebird1998/scientific-illustrator) · [贡献致谢](CREDITS.md) · [MIT 许可证](LICENSE)

## 安装

运行环境为 Node.js 22 或更高版本。draw.io 实时绘图需要 draw.io Desktop。WPS 和文件方式编辑 PPTX 需要 Python 3 和 `python-pptx`。Python 源码导出和生成的脚本只用 Python 标准库。

**Codex**

```sh
codex plugin marketplace add Jinghao-coding/figweft --ref main
codex plugin add figweft@figweft
```

新开一个对话，选择 FigWeft，附上参考图或指定文件。

**Claude Code**

```text
/plugin marketplace add Jinghao-coding/figweft
/plugin install figweft@figweft
/reload-plugins
```

**Gemini CLI**

```sh
gemini extensions install https://github.com/Jinghao-coding/figweft
```

若 Gemini CLI 报告 GitHub 下载地址被拦截，从[发布页](https://github.com/Jinghao-coding/figweft/releases/latest)下载 `figweft-<版本>.tar.gz`，解压到空目录，再运行 `gemini extensions install <解压目录>`。用 `gemini extensions list` 确认 FigWeft 已启用。

**OpenCode 和其他 MCP 客户端**

```sh
git clone https://github.com/Jinghao-coding/figweft.git
cd figweft
node scripts/figweft.mjs opencode-config
node scripts/figweft.mjs mcp-config
node scripts/figweft.mjs doctor
```

OpenCode 用户把第一份输出中的 `mcp` 和 `skills` 合入自己的配置文件。支持 MCP stdio 的其他客户端可导入第二份输出。两个命令都输出当前检出的绝对路径。若模型端显示 `unsupported call`，先运行 `doctor` 检查三个服务的握手、工具发现与只读调用，再用下方 CLI 直接操作。`node_repl` 属于宿主提供的工具，FigWeft 的绘图服务可以独立运行。

若需要为 OOXML 单独配置 Python，可以用虚拟环境安装依赖，将 `FIGWEFT_PYTHON` 指向其中的解释器。Windows 桌面 PowerPoint 可使用 COM。macOS PowerPoint 的实时模式使用 Office.js，在检出目录运行 `npm run officejs:prepare`，检查并信任生成的本机证书后运行 `npm run officejs:sideload`。打开 PowerPoint 中的 FigWeft Live 任务窗格，调用 `powerpoint_officejs_status` 检查连接。

## 用它改一张图

| 工作 | 可以直接交给绘图助手的指令 |
| --- | --- |
| draw.io 局部修改 | 把“调度器”向右移动 40 个单位，保留现有连接。保存可编辑文件，检查箭头是否压住文字。 |
| WPS 演示配图 | 标题和说明保留可编辑文字，把这张复杂配图作为一个完整对象。数据表用原生表格，保存 PPTX。 |
| 源码交付 | 把保存好的图导出成 Python，我要在代码里修改标签和位置。 |

draw.io 通过 `drawio_live_draw_sequence` 分批执行，保留节点标识、顺序和连接关系。外部程序更新磁盘文件后，调用 `drawio_live_reload_from_disk` 并给出当前文档路径。工具读取 draw.io 的文件状态，保护未保存的手工修改，并核对刷新后的页面和对象。

WPS 使用独立的 PPTX 工作副本。用 `host_application=wps` 锁定目标，用 `powerpoint_draw_sequence` 批量更新对象。普通演示使用 `powerpoint_add_image` 的 `image_role=figure_panel` 把复杂插图作为单个图片对象。需要修改的数据使用原生表格或图表。精细复刻可另外指定哪些文字、几何图形与连接器需要独立编辑。`powerpoint_status` 和 `powerpoint_refresh` 分别报告文件写入、窗口打开和重载的证据。如果 WPS 已经打开旧版本，向 `powerpoint_refresh` 传入 `preview_copy=true`，可以在新窗口打开当前修订的快照，后续编辑仍写入原工作副本。

## 命令行与 Python

CLI 直接调用与插件相同的三个 MCP 服务。下例适用于检出后的仓库根目录。

```sh
node scripts/figweft.mjs live list
node scripts/figweft.mjs file export-python --json '{"input_path":"diagram.drawio","output_path":"diagram.py"}'
python3 diagram.py revised.drawio
node scripts/figweft.mjs ppt export-python --json '{"input_path":"slides.pptx","output_path":"slides.py"}'
python3 slides.py revised.pptx
```

脚本中的 `obj_…` 变量对应 draw.io 单元格或幻灯片原生对象。PPTX 图表部件可以编辑，嵌入工作簿、图片和部件关系随源文件一并保存。要修改图表数据并保持工作簿与显示值一致，可以在 Office 中使用“编辑数据”。生成的脚本要求新的输出文件名。

运行 `node scripts/figweft.mjs ppt session` 可在一个进程里连续执行多条指令。每行输入一个含 `tool` 和 `arguments` 的 JSON 对象。Office.js 连接会在会话期间保持打开。独立的 PPTX 编辑任务可以用不同的 `--state-dir` 隔离工作副本。`FIGWEFT_ALLOWED_ROOT` 可限制 MCP 调用中传入的文件路径。

## 验证与历史

```sh
npm test
node tests/drawio-live-performance-smoke.mjs --run
```

第二条命令会启动单独的 draw.io 测试窗口，验证磁盘刷新、批处理、画布对象和渲染。版本改动和上游 issue、PR 的对应关系见[更新记录](CHANGELOG.md)和[来源说明](CREDITS.md)。数据处理说明见[隐私文档](PRIVACY.md)。
