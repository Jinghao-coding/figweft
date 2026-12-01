---
name: plot-research-data
description: Plot research measurements from CSV, TSV, Excel sheets, JSON records or supplied tables. Use for comparisons, time series, distribution plots or scatterplots in Python or Jupyter, with labeled units and exportable PNG or SVG.
---

# Plot research data

Read the supplied records and identify what one row measures. Record the column names, units, comparison conditions and baseline. For a workbook, use the intended sheet and header row. For a pasted table, retain the supplied numbers in a readable data cell or CSV. Check missing values, repeated conditions and units before aggregating.

Choose a chart that answers the question. Use bars on a zero baseline for categorical magnitudes, lines for a time series, a scatterplot for paired observations, or an empirical CDF for a latency distribution. Include replicates and error bars when the underlying measurements support them. For a normalized result, state the baseline and direction of the ratio.

Use the [standalone Matplotlib example](../../examples/data/plot_strokes.py) for a simple comparison or the [executed notebook](../../examples/jupyter/plot-strokes.ipynb) for interactive work. Both use the measured shaft widths from the same WPS captures. Native line weight is in points, and displayed width is in pixels. The example borrows the video-token lavender (`#DAE2F5`) and loss-heading rose (`#EB808D`) from [SteerVTE Figure 2](https://arxiv.org/html/2606.23254v2#S3.F2). A dark border and written phase labels distinguish the bars.

From the checkout, reproduce the example or substitute one row per condition:

```sh
python examples/data/plot_strokes.py --output figures/stroke-width
python examples/data/plot_strokes.py --input results.csv --category system --value p95_ms --metric "p95 latency (ms)" --output figures/latency
```

The script produces a PNG and a vector SVG from each output prefix. Use `--input -` for CSV on stdin or `--input results.xlsx --sheet Summary` for Excel with `openpyxl` installed. For a different chart type, use the original observations and adapt the plotting cell. Execute the script or notebook and inspect the final-size plot for units, tick labels, legend ordering and legibility.
