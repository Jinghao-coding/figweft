---
name: draw-in-jupyter
description: Create and run Python Jupyter notebooks for scientific plots or editable draw.io architecture diagrams. Use for Matplotlib charts from measured data, named-object diagram edits, inline previews, and reproducible notebook examples.
---

# Draw in Jupyter

## Plot measured data with Python

Start with the [line-width notebook](../../examples/jupyter/plot-strokes.ipynb) for a standalone Matplotlib example. Read observations from the supplied data, label units and experimental conditions, and render the figure inline. The example uses recorded WPS measurements as its input and only needs Python, Jupyter and Matplotlib. Keep the data loading and plotting cells editable. Run from a fresh kernel and inspect the saved output.

## Edit a draw.io architecture diagram

Start with the [Ray notebook](../../examples/jupyter/edit-ray.ipynb). It exports a saved diagram as Python, edits the scheduler in the first node, and opens the result as an inline PNG. The resulting `.drawio` retains its native objects and connections.

1. Find the FigWeft checkout, the input diagram and the target cell ID. Set `FIGWEFT_ROOT` before starting Jupyter if the kernel runs outside the checkout. For an arbitrary diagram, inspect the reconstructed cells to distinguish repeated labels.
2. Call `figweft file export-python` with the saved diagram and a new Python output path as shown in the example. Load the generated program’s `diagram()` and address the cell by ID. Keep the original and save the edited object tree to a new `.drawio` file.
3. Export the revised file with `figweft file export` using `format="png"`. Display the PNG inline, then reopen the saved diagram and confirm the target’s value and the endpoints of any edited edges. Execute the notebook from a fresh kernel before delivery.

This workflow edits a saved file. To work in an already open canvas, use the [draw.io desktop skill](../recreate-scientific-figure-in-drawio/SKILL.md).
