# FigWeft · 图纬

**Let your AI agent draw scientific figures.** Start with a description and get an editable SVG, draw in **draw.io, WPS Presentation or PowerPoint**, or plot experimental data with **Python and Jupyter**.

**English** · [简体中文](README.zh-CN.md)　|　[Try a figure](#try-a-figure) · [Paper gallery](#paper-figures) · [Install](#install) · [User guide](docs/guide.md) · [Release notes](CHANGELOG.md)

[![FigWeft beside its editable reconstruction of the SteerVTE architecture. Five scene images sit among the model blocks and conditioning paths.](examples/readme/figweft-cover.png)](examples/paper-figures/neurips26-steervte.png)

*SteerVTE, NeurIPS 2026.* Follow a reference frame through the style encoder, then trace the conditioning path to the diffusion backbone. The five photographic crops are images. The blocks, labels and connections are editable. [Open the draw.io source](examples/paper-figures/neurips26-steervte.drawio?raw=1) · [Download the PowerPoint / WPS deck](examples/paper-figures/paper-figures-editable.pptx?raw=1) · [Paper, Fig. 2](https://arxiv.org/html/2606.23254v2#S3.F2)

## Try a figure

### Draw from a description

> Draw an LLM serving system with separate prefill and decode GPUs. Follow one prompt through both engines. Show what crosses the link and how decoding reuses the KV cache.

The prefill engine processes the prompt. The decode engine receives its KV cache and generates subsequent tokens. Open the SVG to edit the tokens, matrices or paths. [Editable SVG](examples/original/split-inference.svg) · [Scientific figure design skill](skills/design-scientific-figure/SKILL.md)

[![Prompt tokens, prefill computation, KV-cache transfer and token-by-token decoding on a second GPU.](examples/original/split-inference.png)](examples/original/split-inference.svg)

The GPU diagram illustrates prefill/decode disaggregation, as used in DistServe. For a closer look at memory, follow two requests to the same physical page in the second original drawing. [DistServe, OSDI 2024](https://www.usenix.org/conference/osdi24/presentation/zhong-yinmin) · [Shared KV pages, editable SVG](examples/original/paged-kv-cache.svg) · [PNG](examples/original/paged-kv-cache.png)

### Draw in the application you use

> Redraw the SmallEP exchange on a WPS slide. Keep the token blocks, rank labels and arrows editable. Make the four crossing arrowheads legible on a projector.

The WPS captures below show the tips changing from medium to large while the lines stay at 1.65 pt. Open the example in WPS or PowerPoint and select any of the four crossing arrows. [Download this slide](examples/readme/smallep-arrowheads.pptx?raw=1) · [Presentation skill](skills/edit-powerpoint-live/SKILL.md)

[![Published reference, editable WPS drawing and magnified arrowhead at the same zoom.](examples/readme/wps-arrowheads.gif)](examples/readme/smallep-arrowheads.pptx?raw=1)

Prefer **draw.io**? Try “In Ray, rename the Local Scheduler on Node A to Scheduler A and leave Node B alone.” Make the edit on the canvas, or run the Ray notebook to see the before and after images. [Ray source](examples/paper-figures/osdi18-ray.drawio?raw=1) · [draw.io skill](skills/recreate-scientific-figure-in-drawio/SKILL.md) · [Ray notebook](examples/jupyter/edit-ray.ipynb)

### Plot experimental data

> Draw horizontal bars for the WPS line widths before and after the edit. Use pixels on the x-axis and label each row with the point size set in WPS.

The two WPS captures were taken at the same zoom. Setting the line to 1.75 pt gave a measured width of 2.01 pixels. At 3 pt it measured 3.53 pixels. Use the same script with your own CSV or Excel sheet, or change the chart in Jupyter. [Python source](examples/data/plot_strokes.py) · [Executed notebook](examples/jupyter/plot-strokes.ipynb) · [Data plotting skill](skills/plot-research-data/SKILL.md) · [Jupyter skill](skills/draw-in-jupyter/SKILL.md)

[![Measured widths of 2.01 and 3.53 pixels for the two WPS line settings.](examples/data/stroke-width.png)](examples/data/stroke-width.svg)

## Paper figures

Select a preview to see the drawing at full size. Each paper link points to the published figure or the authors’ manuscript.

| SmallEP · OSDI 2026 | SteerVTE · NeurIPS 2026 |
| --- | --- |
| [![SmallEP dispatch and combine across two ranks](examples/paper-figures/osdi26-smallep.png)](examples/paper-figures/osdi26-smallep.png) | [![SteerVTE conditioning encoders, losses and diffusion backbone](examples/paper-figures/neurips26-steervte.png)](examples/paper-figures/neurips26-steervte.png) |
| Follow the crossing paths through dispatch and combine. [Fig. 6](https://www.usenix.org/system/files/osdi26-wang-wenxin.pdf#page=8) · [draw.io](examples/paper-figures/osdi26-smallep.drawio?raw=1) | Trace the four dashed text inputs and three solid residuals. [Fig. 2](https://arxiv.org/html/2606.23254v2#S3.F2) · [draw.io](examples/paper-figures/neurips26-steervte.drawio?raw=1) |

| Borg · EuroSys 2015 | Ray · OSDI 2018 |
| --- | --- |
| [![Borgmaster replicas, workers and tasks](examples/paper-figures/eurosys15-borg.png)](examples/paper-figures/eurosys15-borg.png) | [![Ray object stores, local schedulers and global control store](examples/paper-figures/osdi18-ray.png)](examples/paper-figures/osdi18-ray.png) |
| Inspect the replica stacks and the tasks placed on each machine. [Fig. 1](https://research.google.com/pubs/archive/43438.pdf#page=1) · [draw.io](examples/paper-figures/eurosys15-borg.drawio?raw=1) | Trace a task from a local scheduler and follow data between object stores. [Fig. 5](https://www.usenix.org/system/files/osdi18-moritz.pdf#page=7) · [draw.io](examples/paper-figures/osdi18-ray.drawio?raw=1) |

All four reconstructions are also available in one presentation. Slides 5 and 6 place the paper reference beside an editable detail so you can compare the lines at the same scale. [Six-slide deck](examples/paper-figures/paper-figures-editable.pptx?raw=1) · [Drawing prompts and measurements](examples/paper-figures/stroke-comparison.json)

## Install

From a terminal with Node.js 22 or later, add FigWeft’s GitHub marketplace and install the published plugin.

```sh
codex plugin marketplace add Jinghao-coding/figweft --ref main
codex plugin add figweft@figweft
```

For the version in your local checkout, run `codex plugin marketplace add .` from the repository root, then `codex plugin add figweft@figweft`. Start a new Codex chat and select **FigWeft**. For Claude Code, OpenCode, DeepSeek Harness or Antigravity CLI, follow the [client setup guide](docs/guide.md#other-clients).

## Work from your own paper

Attach your method section and figure caption, then name the output you need. For example, “Draw the scheduler, worker pool and task queues in draw.io. Label the messages on each arrow.” For an existing figure, attach the source and describe the region to change. [Design a figure](skills/design-scientific-figure/SKILL.md) · [Reconstruct a reference](skills/recreate-scientific-figure/SKILL.md) · [Review a drawing](skills/audit-scientific-figure/SKILL.md) · [Correct a region](skills/correct-scientific-figure/SKILL.md)

### Keep a review record in Word

“Mark the SmallEP row as Reviewed and keep the other rows as they are.” The Word skill finds the cell and saves a new DOCX that you can open in Word or WPS Writer. [Sample worksheet](examples/word/figure-review.docx?raw=1) · [Word skill](skills/edit-word-document/SKILL.md) · [CLI example](docs/guide.md#word-documents)

[![SmallEP changes from Pending to Reviewed. SteerVTE and Ray retain their original text and table formatting.](examples/readme/word-review.png)](examples/word/figure-review.docx?raw=1)

## Project

FigWeft is maintained by [Jinghao-coding](https://github.com/Jinghao-coding).

- When changing the version, describe user-facing changes and how to use them in [CHANGELOG.md](CHANGELOG.md), first in English and then in Chinese. Run `node --run release-notes` to print the current version’s GitHub Release text.
- [Tests and benchmarks](PERFORMANCE.md)
- [Logo and wordmark](assets/README.md)
- [Privacy](PRIVACY.md) and [MIT license](LICENSE)

## Acknowledgments

- **一个地质博士 (icebird1998)** created the drawing engine that FigWeft builds on for draw.io and presentation editing. [Scientific Illustrator](https://github.com/icebird1998/scientific-illustrator)
- **Sivia** inspired FigWeft’s workflow for choosing a reference figure, previewing a draft, and revising one region at a time. [Sivia](https://github.com/exsinger-hub/Sivia)
- **Upstream contributors** reported drawing and installation problems and contributed fixes. [Contributor credits, issues, and pull requests](CREDITS.md)
