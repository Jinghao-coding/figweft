"""Plot the WPS measurements or a table of named values. Requires Matplotlib."""

import argparse
import csv
import json
import math
import sys
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt


def example():
    source = Path(__file__).resolve().parents[1] / "paper-figures/stroke-comparison.json"
    edit = json.loads(source.read_text(encoding="utf-8"))["width_edit"]
    measured = edit["wps_render_difference"]["measured_shaft_width_px"]
    labels = [f"Original · {edit['before_pt']:g} pt", f"Thicker · {edit['test_pt']:g} pt"]
    return labels, [measured["before"], measured["thicker"]]


def read_table(source, sheet):
    if source == "-":
        return list(csv.DictReader(sys.stdin))
    path = Path(source)
    if path.suffix.lower() == ".xlsx":
        from openpyxl import load_workbook

        book = load_workbook(path, read_only=True, data_only=True)
        try:
            rows = (book[sheet] if sheet else book.active).values
            header = next(rows, ())
            return [dict(zip(header, row)) for row in rows if any(v is not None for v in row)]
        finally:
            book.close()
    delimiter = "\t" if path.suffix.lower() == ".tsv" else ","
    with path.open(encoding="utf-8-sig", newline="") as stream:
        return list(csv.DictReader(stream, delimiter=delimiter))


def draw(labels, values, title, metric, output, value_suffix=""):
    if not values or any(not math.isfinite(v) for v in values):
        raise ValueError("Supply at least one finite measurement.")
    if any(not label.strip() for label in labels) or len(set(labels)) != len(labels):
        raise ValueError("Give each plotted condition a distinct, nonempty label.")

    plt.rcParams["svg.fonttype"] = "none"
    fig, ax = plt.subplots(figsize=(7.5, 1.95 + 0.49 * len(labels)), layout="constrained")
    positions = range(len(values))
    colors = ["#DAE2F5", "#EB808D"] if len(values) == 2 else "#DAE2F5"
    bars = ax.barh(positions, values, height=0.48, color=colors, edgecolor="#403A47", linewidth=1.5)
    ax.set_yticks(positions, labels)
    ax.invert_yaxis()
    ax.bar_label(bars, labels=[f"{v:g}{value_suffix}" for v in values], padding=6, color="#302D36")
    ax.margins(x=0.22)
    ax.set_xlabel(metric, labelpad=8)
    ax.set_title(title, loc="left", fontsize=15, weight="bold", color="#302D36", pad=12)
    ax.grid(axis="x", color="#DFE6E8")
    ax.set_axisbelow(True)
    ax.spines[["top", "right", "left"]].set_visible(False)
    ax.tick_params(axis="y", length=0, pad=7)
    output.parent.mkdir(parents=True, exist_ok=True)
    for suffix in (".png", ".svg"):
        path = output.parent / (output.name + suffix)
        fig.savefig(path, dpi=160)
        print(path)
    plt.close(fig)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", help="Optional CSV, TSV or XLSX input. Use - for CSV on stdin.")
    parser.add_argument("--sheet", help="Excel sheet name (defaults to the active sheet).")
    parser.add_argument("--category", default="label", help="Column naming the comparison conditions.")
    parser.add_argument("--value", default="value", help="Numeric measurement column.")
    parser.add_argument("--metric", help="Axis label with units, e.g. 'Request latency (ms)'.")
    parser.add_argument("--title")
    parser.add_argument("--output", type=Path, default=Path("stroke-width"), help="Output prefix for PNG and SVG.")
    args = parser.parse_args()

    if args.input:
        if not args.metric:
            parser.error("Specify --metric to label the values from your table.")
        rows = read_table(args.input, args.sheet)
        if not rows or not {args.category, args.value}.issubset(rows[0]):
            parser.error("Choose --category and --value columns from a nonempty table.")
        labels = [str(row[args.category]) if row[args.category] is not None else "" for row in rows]
        values = [float(row[args.value]) for row in rows]
        title, metric = args.title or args.metric, args.metric
    else:
        labels, values = example()
        title = args.title or "SteerVTE · middle residual arrow"
        metric = args.metric or "Measured shaft width in WPS (pixels)"
    draw(labels, values, title, metric, args.output, "" if args.input else " px")


if __name__ == "__main__":
    main()
