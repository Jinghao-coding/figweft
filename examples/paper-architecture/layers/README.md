# Layered architecture diagrams

For a new paper, run `node scripts/figweft.mjs paper architecture paper.pdf --output overview.svg`. The [automatic planner](../../../docs/guide.md#architecture-diagrams-from-papers) infers layers, symbols and geometry from paper text. The two older manually composed examples below illustrate worked request sequences. The automatic planner never imports their compositions.

## DistServe

The controller makes two decisions at different times. The decoding instance requests the cache, then the prefill instance transfers the data in the opposite direction. The example follows request A across the two GPU pools. The queue contents, GPU counts and device IDs are illustrative. See [Fig. 6 and §4.3](https://www.usenix.org/system/files/osdi24-zhong-yinmin.pdf#page=9).

![DistServe scheduling and KV transfer](distserve.svg)

## vLLM

The workers use a common block mapping and store different attention heads. The example below them follows two requests from logical blocks to physical slots. A full block triggers the allocation of P3 for request A. The worker count and waiting queue are illustrative. See [Fig. 4](https://arxiv.org/pdf/2309.06180#page=5), [Figs. 6–7](https://arxiv.org/pdf/2309.06180#page=6) and [§4.6](https://arxiv.org/pdf/2309.06180#page=9).

![vLLM workers and block table translation](vllm.svg)

## Reproduce the drawings

Save the linked papers as `distserve.pdf` and `vllm.pdf` in one directory. From the repository root, with Node.js and Poppler's `pdftotext` on the path, choose a fresh output directory.

```sh
node examples/paper-architecture/layers/render.mjs /path/to/pdfs /path/to/new-output
```

The script checks the PDF editions against [cases.json](../../../research/architecture-fidelity/cases.json) and checks the cited passages before writing the files. Each SVG and draw.io group carries the passage IDs listed with page numbers in the companion `.sources.json`. Queue entries and GPU cards remain vector shapes. The diagrams use positioned paths, so check the line endpoints after moving a group in draw.io.

Edit the two composition files to change placement. The shared [hardware drawing functions](../../../scripts/paper-graphics/hardware.mjs) use [scene primitives](../../../scripts/paper-graphics/scene.mjs) with a common coordinate system for SVG and [draw.io](../../../scripts/paper-graphics/drawio.mjs).
