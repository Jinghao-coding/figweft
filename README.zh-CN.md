# FigWeft · 图纬

**让 AI Agent 帮你画科研图。** 给它论文 PDF、LaTeX 源码或一段描述，就能生成可编辑的架构图。你也可以让它在 **draw.io、WPS 演示或 PowerPoint** 里画图，或用 **Python 和 Jupyter** 把实验数据画成图表。

[English](README.md) · **简体中文**　|　[论文自动绘图](#从论文到架构图与机制图) · [试画一张图](#试画一张图) · [论文重绘](#论文架构图) · [安装](#安装) · [使用指南](docs/guide.zh-CN.md) · [发布说明](CHANGELOG.md)

[![FigWeft 与 SteerVTE 架构图的可编辑重绘。五处场景图像分布在模型模块和条件输入路径之间。](examples/readme/figweft-cover.png)](examples/paper-figures/neurips26-steervte.png)

*SteerVTE，NeurIPS 2026。* 从参考帧出发，沿着风格编码器追踪条件信息怎样进入扩散模型。图中五处场景画面保留为图片，模块、标签和连线都可以单独编辑。[获取 draw.io 源图](examples/paper-figures/neurips26-steervte.drawio?raw=1) · [下载 PowerPoint / WPS 演示文稿](examples/paper-figures/paper-figures-editable.pptx?raw=1) · [论文图 2](https://arxiv.org/html/2606.23254v2#S3.F2)

## 从论文到架构图与机制图

**[v0.2.0 新增](https://github.com/Jinghao-coding/figweft/releases/tag/v0.2.0)** · 把论文 PDF 或 LaTeX 源码交给 AI 助手，让它选择最值得解释的机制，自主决定构图、配色和每种颜色的含义。FigWeft 将图中各个区域与论文段落关联起来，并在导出前检查版式。

> 阅读这篇论文，找出最能体现其创新点的核心机制，画一张适合发表在计算机系统顶会的架构图。自主决定构图、图形和配色，对照论文检查准确性，最后导出 draw.io 和 PPT。

下面四张图都用同一套流程生成。点击预览可看大图，打开 draw.io 或 SVG 源文件可以单独修改图中的元素。

| **Ring Attention** | **Swin Transformer** |
| :---: | :---: |
| [![Ring Attention · 查询保留在主机上，四个 KV 块沿设备环传递。](examples/paper-architecture/model/ring-attention.png)](examples/paper-architecture/model/ring-attention.png) | [![Swin Transformer · 平移后的一个窗口覆盖原来四个窗口的局部区域。](examples/paper-architecture/model/swin-transformer.png)](examples/paper-architecture/model/swin-transformer.png) |
| [论文图 2](https://arxiv.org/pdf/2310.01889#page=4) · [draw.io](examples/paper-architecture/model/ring-attention.drawio?raw=1) · [SVG](examples/paper-architecture/model/ring-attention.svg) | [论文图 2](https://arxiv.org/pdf/2103.14030#page=2) · [draw.io](examples/paper-architecture/model/swin-transformer.drawio?raw=1) · [SVG](examples/paper-architecture/model/swin-transformer.svg) |
| **LoRA** | **StreamingLLM** |
| [![LoRA · 两个可训练的窄矩阵相乘，得到与冻结权重同形的更新矩阵。](examples/paper-architecture/model/lora.png)](examples/paper-architecture/model/lora.png) | [![StreamingLLM · 缓存保留起始词元，将词元 9 映射到位置 7。](examples/paper-architecture/model/streamingllm.png)](examples/paper-architecture/model/streamingllm.png) |
| [论文第 4.1 节](https://arxiv.org/pdf/2106.09685#page=4) · [draw.io](examples/paper-architecture/model/lora.drawio?raw=1) · [SVG](examples/paper-architecture/model/lora.svg) | [论文图 4](https://arxiv.org/pdf/2309.17453#page=5) · [draw.io](examples/paper-architecture/model/streamingllm.drawio?raw=1) · [SVG](examples/paper-architecture/model/streamingllm.svg) |

[下载四页 PowerPoint / WPS 演示文稿](examples/paper-architecture/model/figures.pptx?raw=1) · [让模型自主设计](docs/guide.zh-CN.md#让模型自主设计) · [多会话后台编辑](docs/guide.zh-CN.md#多会话后台编辑)

每页幻灯片保留一个矢量图对象，方便在 PowerPoint 或 WPS 中整体缩放和排版。

## 试画一张图

### 给一段描述，从零画图

> 画一套把 prefill 和 decode 放在不同 GPU 上的推理系统。沿同一个请求画出完整路径，让人看懂两组 GPU 之间传了什么，以及解码时怎样复用 KV 缓存。

预填充引擎先处理整段输入，解码引擎接收 KV 缓存后逐个生成后续 token。打开 SVG 可以分别改 token、矩阵和连线。 [可编辑 SVG](examples/original/split-inference.svg) · [原创科研图设计技能](skills/design-scientific-figure/SKILL.md)

[![请求经过预填充 GPU，KV 缓存传至解码 GPU，后续 token 逐个生成。](examples/original/split-inference.png)](examples/original/split-inference.svg)

这张图演示了 DistServe 等系统采用的预填充与解码分离机制。另一张原创图把镜头移到显存内部，沿两张页表就能看到两个请求怎样共享一页物理缓存。[DistServe，OSDI 2024](https://www.usenix.org/conference/osdi24/presentation/zhong-yinmin) · [共享 KV 页，可编辑 SVG](examples/original/paged-kv-cache.svg) · [PNG 预览](examples/original/paged-kv-cache.png)

### 指定软件，让 Agent 在里面画

> 用 WPS 把 SmallEP 的交换过程重绘成一页。把 token 块、rank 标签和箭头画成可编辑对象，让四个交叉箭头在投影时也看得清。

下面是 WPS 在相同缩放下的实拍。四个箭头尖从中号变成大号，线宽保持 1.65 磅。用 WPS 或 PowerPoint 打开示例，就能选中任意一支交叉箭头继续改。[下载这页幻灯片](examples/readme/smallep-arrowheads.pptx?raw=1) · [演示文稿绘图技能](skills/edit-powerpoint-live/SKILL.md)

[![左侧为 SmallEP 论文原图，中间是 WPS 重绘，右侧放大显示箭头尖随设置而变化。](examples/readme/wps-arrowheads.gif)](examples/readme/smallep-arrowheads.pptx?raw=1)

把保存的页面或幻灯片与原图对比后，可以选中一个对象，自动修正它的位置、填充色或线宽，另存为可编辑副本。[原图对比与局部自动修正](docs/guide.zh-CN.md#原图对比与局部自动修正)

习惯用 **draw.io** 的话，可以试试：“打开 Ray 架构图，把节点 A 里的 Local Scheduler 改为 Scheduler A，保留节点 B 和原有连线。” 可以在画布上改，也可以运行 notebook 查看修改前后的图。[Ray 源图](examples/paper-figures/osdi18-ray.drawio?raw=1) · [draw.io 技能](skills/recreate-scientific-figure-in-drawio/SKILL.md) · [Ray notebook](examples/jupyter/edit-ray.ipynb)

### 给实验数据，画出数据图

> 把 WPS 箭头加粗前后的实测线宽画成横条图。横轴用像素，两行分别标出在 WPS 中设置的磅数。

两次截图采用相同缩放。线宽设置为 1.75 磅时，图中实测为 2.01 像素。调到 3 磅后，实测为 3.53 像素。可以把自己的 CSV 或 Excel 表交给同一个 Python 脚本，也可以在 Jupyter 单元格中修改图表。[Python 源码](examples/data/plot_strokes.py) · [已运行的 notebook](examples/jupyter/plot-strokes.ipynb) · [数据绘图技能](skills/plot-research-data/SKILL.md) · [Jupyter 技能](skills/draw-in-jupyter/SKILL.md)

[![对比两种 WPS 设置下的实测线宽，分别为 2.01 和 3.53 像素。](examples/data/stroke-width.png)](examples/data/stroke-width.svg)

## 论文架构图

点击预览可看大图。每个案例都附论文原图和可编辑源文件。

| SmallEP · OSDI 2026 | SteerVTE · NeurIPS 2026 |
| --- | --- |
| [![SmallEP 中两个 rank 之间的分发和回传路径](examples/paper-figures/osdi26-smallep.png)](examples/paper-figures/osdi26-smallep.png) | [![SteerVTE 的条件编码、损失函数和扩散模型](examples/paper-figures/neurips26-steervte.png)](examples/paper-figures/neurips26-steervte.png) |
| 沿交叉箭头追踪 token 如何分发、结果如何回传。[论文图 6](https://www.usenix.org/system/files/osdi26-wang-wenxin.pdf#page=8) · [draw.io 源图](examples/paper-figures/osdi26-smallep.drawio?raw=1) | 分别追踪四条虚线文字输入和三条实线残差路径。[论文图 2](https://arxiv.org/html/2606.23254v2#S3.F2) · [draw.io 源图](examples/paper-figures/neurips26-steervte.drawio?raw=1) |

| Borg · EuroSys 2015 | Ray · OSDI 2018 |
| --- | --- |
| [![Borgmaster 副本、工作节点与任务](examples/paper-figures/eurosys15-borg.png)](examples/paper-figures/eurosys15-borg.png) | [![Ray 对象存储、本地调度器与全局控制存储](examples/paper-figures/osdi18-ray.png)](examples/paper-figures/osdi18-ray.png) |
| 查看堆叠的主控副本与各台机器上的任务布局。[论文图 1](https://research.google.com/pubs/archive/43438.pdf#page=1) · [draw.io 源图](examples/paper-figures/eurosys15-borg.drawio?raw=1) | 从本地调度器追踪任务，再查看两个对象存储之间的数据路径。[论文图 5](https://www.usenix.org/system/files/osdi18-moritz.pdf#page=7) · [draw.io 源图](examples/paper-figures/osdi18-ray.drawio?raw=1) |

四个案例也收录在同一份演示文稿里。第 5、6 页把论文原图与可编辑局部并排放置，方便按相同尺度核对连线。[下载六页演示文稿](examples/paper-figures/paper-figures-editable.pptx?raw=1) · [绘图提示词与线宽实测记录](examples/paper-figures/stroke-comparison.json)

## 安装

安装 Node.js 22 或更高版本后，在终端添加 FigWeft 的 GitHub 插件源，安装已发布版本。

```sh
codex plugin marketplace add Jinghao-coding/figweft --ref main
codex plugin add figweft@figweft
```

要使用本地工作区版本，在仓库根目录运行 `codex plugin marketplace add .`，再运行 `codex plugin add figweft@figweft`。新开一个 Codex 对话，选择 **FigWeft**。Claude Code、OpenCode、DeepSeek Harness 和 Antigravity CLI 的接入步骤见[客户端配置](docs/guide.zh-CN.md#其他客户端)。

## 画自己的论文图

把 PDF 或 `main.tex` 交给 Agent，直接说“根据系统设计画一张架构图，沿一个请求标出各模块传递的数据，列出每条箭头对应的原文位置”。Agent 会阅读方法章节，核对分散在不同段落中的关系。输出可选 SVG、draw.io 或 PPTX。

Agent 通过 `paper_brief` 阅读论文，自主选择构图、颜色及其含义。FigWeft 检查设计并输出多种格式。下方命令未提供模型方案时使用本地规则。[示例源码](examples/paper-architecture/serving.tex) · [PDF 和 LaTeX 使用方法](docs/guide.zh-CN.md#从论文自动生成架构图)

```sh
node scripts/figweft.mjs paper audit examples/paper-architecture/serving.tex
node scripts/figweft.mjs paper architecture examples/paper-architecture/serving.tex --output serving.svg
```

![自动生成的架构图中，路由器先查询缓存，只把未命中的 token 发给预填充节点。](examples/paper-architecture/serving.svg)

附上方法段和图注，说明希望用什么软件画。例如，“用 draw.io 画出调度器、工作节点池和任务队列，在箭头上标明传递的消息。” 已经有图时，可以直接附源文件，指出需要修改的区域。[设计新图](skills/design-scientific-figure/SKILL.md) · [复现参考图](skills/recreate-scientific-figure/SKILL.md) · [审图](skills/audit-scientific-figure/SKILL.md) · [局部修图](skills/correct-scientific-figure/SKILL.md)

### 在 Word 里记录审图结果

“把 SmallEP 这一行的状态改成 Reviewed，保留其他行。” Word 技能定位表格单元格，将修改保存到新的 DOCX，可用 Word 或 WPS 文字继续编辑。[下载审图表](examples/word/figure-review.docx?raw=1) · [Word 技能](skills/edit-word-document/SKILL.md) · [命令行示例](docs/guide.zh-CN.md#word-文档)

[![SmallEP 的状态从 Pending 改为 Reviewed，SteerVTE 和 Ray 两行的原文与样式得到保留。](examples/readme/word-review.png)](examples/word/figure-review.docx?raw=1)

## 项目

FigWeft 由 [Jinghao-coding](https://github.com/Jinghao-coding) 独立维护。

- 更新版本时，在 [CHANGELOG.md](CHANGELOG.md) 中写明用户能看到的改动和使用方法，先写完整英文版，再写对应的中文版。运行 `node --run release-notes` 可输出当前版本的 GitHub 发布说明。
- [测试与性能](PERFORMANCE.md)
- [图标与字标](assets/README.md)
- [隐私说明](PRIVACY.md)与 [MIT 许可证](LICENSE)

## 致谢

- **「一个地质博士」（icebird1998）** 创建了 Scientific Illustrator。FigWeft 的 draw.io 绘图与演示文稿编辑功能建立在其绘图引擎之上。[Scientific Illustrator 原项目](https://github.com/icebird1998/scientific-illustrator)
- **Sivia** 启发了 FigWeft 选取参考图、预览初稿和局部修图的工作方式。[Sivia 原项目](https://github.com/exsinger-hub/Sivia)
- **上游社区贡献者** 反馈了绘图与安装中的问题，并参与修复。[贡献者名单、问题报告与合并请求](CREDITS.md)
