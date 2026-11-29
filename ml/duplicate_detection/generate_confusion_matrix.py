"""
Generate a confusion-matrix SVG from the existing baseline evaluation.
Uses the held-out TEST split from confusion_matrix.csv.
"""

import os
import csv

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
EVAL_DIR = os.path.join(BASE_DIR, "evaluation")
CHARTS_DIR = os.path.join(EVAL_DIR, "charts")
CSV_PATH = os.path.join(EVAL_DIR, "confusion_matrix.csv")
OUTPUT_PATH = os.path.join(CHARTS_DIR, "confusion_matrix.svg")


def main():
    os.makedirs(CHARTS_DIR, exist_ok=True)

    with open(CSV_PATH, "r", encoding="utf-8-sig", newline="") as file:
        rows = list(csv.DictReader(file))

    test_row = next(
        (row for row in rows if row.get("Split", "").upper() == "TEST"),
        None,
    )

    if test_row is None:
        raise ValueError("TEST split not found in confusion_matrix.csv")

    tp = int(test_row["TP"])
    fn = int(test_row["FN"])
    fp = int(test_row["FP"])
    tn = int(test_row["TN"])

    matrix = [
        ["", "Predicted duplicate", "Predicted non-duplicate"],
        ["Actual duplicate", tp, fn],
        ["Actual non-duplicate", fp, tn],
    ]

    cell_width = 230
    cell_height = 100
    x0 = 260
    y0 = 125

    svg = [
        '<svg xmlns="http://www.w3.org/2000/svg" width="900" height="500" viewBox="0 0 900 500">',
        '<rect width="900" height="500" fill="white"/>',
        '<text x="450" y="40" text-anchor="middle" font-family="Arial" font-size="22" font-weight="bold" fill="#172554">Confusion Matrix — TEST Split</text>',
        '<text x="450" y="70" text-anchor="middle" font-family="Arial" font-size="13" fill="#475569">Synthetic complaint-pair benchmark (n = 250)</text>',
    ]

    # Column headers
    for col in range(2):
        x = x0 + col * cell_width
        svg.append(
            f'<rect x="{x}" y="{y0}" width="{cell_width}" height="65" fill="#e2e8f0" stroke="#ffffff"/>'
        )
        label = matrix[0][col + 1]
        svg.append(
            f'<text x="{x + cell_width / 2}" y="{y0 + 37}" text-anchor="middle" font-family="Arial" font-size="14" font-weight="bold" fill="#1e293b">{label}</text>'
        )

    # Row labels and matrix cells
    row_labels = ["Actual duplicate", "Actual non-duplicate"]
    values = [[tp, fn], [fp, tn]]
    cell_colors = [["#bbf7d0", "#fecaca"], ["#fecaca", "#bbf7d0"]]

    for row in range(2):
        y = y0 + 65 + row * cell_height

        svg.append(
            f'<rect x="30" y="{y}" width="{x0 - 30}" height="{cell_height}" fill="#f1f5f9" stroke="#ffffff"/>'
        )
        svg.append(
            f'<text x="{(30 + x0) / 2}" y="{y + 54}" text-anchor="middle" font-family="Arial" font-size="14" font-weight="bold" fill="#334155">{row_labels[row]}</text>'
        )

        for col in range(2):
            x = x0 + col * cell_width
            value = values[row][col]

            svg.append(
                f'<rect x="{x}" y="{y}" width="{cell_width}" height="{cell_height}" fill="{cell_colors[row][col]}" stroke="white" stroke-width="3"/>'
            )
            svg.append(
                f'<text x="{x + cell_width / 2}" y="{y + 45}" text-anchor="middle" font-family="Arial" font-size="28" font-weight="bold" fill="#0f172a">{value}</text>'
            )

            descriptions = [
                ["True positive", "False negative"],
                ["False positive", "True negative"],
            ]
            svg.append(
                f'<text x="{x + cell_width / 2}" y="{y + 72}" text-anchor="middle" font-family="Arial" font-size="13" fill="#334155">{descriptions[row][col]}</text>'
            )

    svg.append(
        '<text x="450" y="430" text-anchor="middle" font-family="Arial" font-size="14" fill="#334155">Accuracy: 81.60% | Precision: 100.00% | Recall: 62.90% | F1-score: 77.23%</text>'
    )
    svg.append(
        '<text x="450" y="460" text-anchor="middle" font-family="Arial" font-size="12" fill="#64748b">Results are from a synthetic test split; real-world validation is required.</text>'
    )
    svg.append("</svg>")

    with open(OUTPUT_PATH, "w", encoding="utf-8") as file:
        file.write("\n".join(svg))

    print("Confusion matrix generated successfully:")
    print(OUTPUT_PATH)
    print(f"TP={tp}, FN={fn}, FP={fp}, TN={tn}")


if __name__ == "__main__":
    main()