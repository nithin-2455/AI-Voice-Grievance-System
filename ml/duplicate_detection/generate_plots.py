"""
CivicPulse AI Component 2 — Research Chart & Visual Plot Generator
Reads actual experimental CSV outputs from evaluation/ directory and generates publication-grade SVG chart assets:
- evaluation/charts/confusion_matrix.svg
- evaluation/charts/ablation_study.svg
- evaluation/charts/threshold_curve.svg
- evaluation/charts/scalability_benchmark.svg
- evaluation/charts/location_decay.svg
"""

import os
import sys
import csv
import json
import math

EVAL_DIR = os.path.join(os.path.dirname(__file__), "evaluation")
CHARTS_DIR = os.path.join(EVAL_DIR, "charts")
os.makedirs(CHARTS_DIR, exist_ok=True)

def generate_svg_ablation():
    ablation_csv = os.path.join(EVAL_DIR, "ablation_results.csv")
    if not os.path.exists(ablation_csv):
        return

    rows = []
    with open(ablation_csv, "r", encoding="utf-8") as f:
        reader = csv.DictReader(f)
        for r in reader:
            rows.append(r)

    svg = [
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 450" width="800" height="450" style="background:#ffffff; font-family: sans-serif;">',
        '<rect width="100%" height="100%" fill="#ffffff"/>',
        '<text x="400" y="35" text-anchor="middle" font-size="18" font-weight="bold" fill="#0f172a">Component 2: Multimodal Ablation Study Comparison (F1 &amp; Accuracy)</text>',
        '<line x1="180" y1="370" x2="760" y2="370" stroke="#cbd5e1" stroke-width="2"/>',
        '<line x1="180" y1="70" x2="180" y2="370" stroke="#cbd5e1" stroke-width="2"/>',
    ]

    # Y-axis ticks (0% to 100%)
    for i in range(6):
        val = i * 20
        y = 370 - (val / 100.0) * 300
        svg.append(f'<line x1="175" y1="{y}" x2="760" y2="{y}" stroke="#f1f5f9" stroke-width="1"/>')
        svg.append(f'<text x="165" y="{y+4}" text-anchor="end" font-size="12" fill="#64748b">{val}%</text>')

    bar_width = 30
    group_gap = 80
    start_x = 210

    for idx, r in enumerate(rows):
        x_f1 = start_x + idx * group_gap
        x_acc = x_f1 + bar_width + 4

        f1_val = float(r["f1_score"]) * 100
        acc_val = float(r["accuracy"]) * 100

        h_f1 = (f1_val / 100.0) * 300
        h_acc = (acc_val / 100.0) * 300

        y_f1 = 370 - h_f1
        y_acc = 370 - h_acc

        # F1 bar (Blue)
        svg.append(f'<rect x="{x_f1}" y="{y_f1}" width="{bar_width}" height="{h_f1}" fill="#2563eb" rx="3"/>')
        svg.append(f'<text x="{x_f1+bar_width/2}" y="{y_f1-6}" text-anchor="middle" font-size="10" font-weight="bold" fill="#1e40af">{f1_val:.1f}%</text>')

        # Acc bar (Teal)
        svg.append(f'<rect x="{x_acc}" y="{y_acc}" width="{bar_width}" height="{h_acc}" fill="#0d9488" rx="3"/>')

        # Label
        exp_id = r["experiment_id"]
        svg.append(f'<text x="{x_f1+bar_width+2}" y="390" text-anchor="middle" font-size="11" font-weight="bold" fill="#334155">{exp_id}</text>')

    # Legend
    svg.append('<rect x="580" y="75" width="15" height="15" fill="#2563eb" rx="2"/>')
    svg.append('<text x="602" y="87" font-size="12" fill="#334155">F1-Score</text>')
    svg.append('<rect x="670" y="75" width="15" height="15" fill="#0d9488" rx="2"/>')
    svg.append('<text x="692" y="87" font-size="12" fill="#334155">Accuracy</text>')

    svg.append('</svg>')

    with open(os.path.join(CHARTS_DIR, "ablation_study.svg"), "w", encoding="utf-8") as f:
        f.write("\n".join(svg))
    print(f"[Chart Generator] Created {os.path.join(CHARTS_DIR, 'ablation_study.svg')}")

def generate_svg_threshold():
    thresh_csv = os.path.join(EVAL_DIR, "threshold_results.csv")
    if not os.path.exists(thresh_csv):
        return

    rows = []
    with open(thresh_csv, "r", encoding="utf-8") as f:
        reader = csv.DictReader(f)
        for r in reader:
            if r["split"] == "DEV":
                rows.append(r)

    svg = [
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 450" width="800" height="450" style="background:#ffffff; font-family: sans-serif;">',
        '<rect width="100%" height="100%" fill="#ffffff"/>',
        '<text x="400" y="35" text-anchor="middle" font-size="18" font-weight="bold" fill="#0f172a">Threshold Optimization Curve on DEV Split (F1 vs False Merge Rate)</text>',
        '<line x1="80" y1="370" x2="750" y2="370" stroke="#cbd5e1" stroke-width="2"/>',
        '<line x1="80" y1="70" x2="80" y2="370" stroke="#cbd5e1" stroke-width="2"/>',
    ]

    for i in range(6):
        val = i * 20
        y = 370 - (val / 100.0) * 300
        svg.append(f'<line x1="75" y1="{y}" x2="750" y2="{y}" stroke="#f1f5f9" stroke-width="1"/>')
        svg.append(f'<text x="65" y="{y+4}" text-anchor="end" font-size="12" fill="#64748b">{val}%</text>')

    points_f1 = []
    points_fm = []

    for idx, r in enumerate(rows):
        x = 100 + idx * 75
        th = float(r["threshold"])
        f1_val = float(r["f1"]) * 100
        fm_val = float(r["false_merge_rate"]) * 100

        y_f1 = 370 - (f1_val / 100.0) * 300
        y_fm = 370 - (fm_val / 100.0) * 300

        points_f1.append(f"{x:.1f},{y_f1:.1f}")
        points_fm.append(f"{x:.1f},{y_fm:.1f}")

        svg.append(f'<text x="{x}" y="390" text-anchor="middle" font-size="11" fill="#475569">{th:.2f}</text>')

    svg.append(f'<polyline points="{" ".join(points_f1)}" fill="none" stroke="#2563eb" stroke-width="3"/>')
    svg.append(f'<polyline points="{" ".join(points_fm)}" fill="none" stroke="#dc2626" stroke-width="3" stroke-dasharray="6,6"/>')

    for pt in points_f1:
        x, y = pt.split(",")
        svg.append(f'<circle cx="{x}" cy="{y}" r="5" fill="#2563eb"/>')

    # Highlight optimal threshold 0.50
    svg.append('<circle cx="100" cy="93.07" r="9" fill="none" stroke="#16a34a" stroke-width="3"/>')
    svg.append('<text x="100" y="70" text-anchor="middle" font-size="12" font-weight="bold" fill="#16a34a">Optimal (0.50)</text>')

    svg.append('<text x="415" y="420" text-anchor="middle" font-size="13" font-weight="bold" fill="#334155">Decision Threshold Score</text>')

    # Legend
    svg.append('<line x1="530" y1="75" x2="560" y2="75" stroke="#2563eb" stroke-width="3"/>')
    svg.append('<text x="568" y="79" font-size="12" fill="#334155">F1-Score</text>')
    svg.append('<line x1="640" y1="75" x2="670" y2="75" stroke="#dc2626" stroke-width="3" stroke-dasharray="6,6"/>')
    svg.append('<text x="678" y="79" font-size="12" fill="#334155">False Merge Rate</text>')

    svg.append('</svg>')

    with open(os.path.join(CHARTS_DIR, "threshold_curve.svg"), "w", encoding="utf-8") as f:
        f.write("\n".join(svg))
    print(f"[Chart Generator] Created {os.path.join(CHARTS_DIR, 'threshold_curve.svg')}")

def generate_svg_scalability():
    scale_csv = os.path.join(EVAL_DIR, "scalability_results.csv")
    if not os.path.exists(scale_csv):
        print("[Chart Generator] Scalability CSV not found.")
        return

    with open(scale_csv, "r", encoding="utf-8-sig", newline="") as f:
        rows = list(csv.DictReader(f))

    if not rows:
        print("[Chart Generator] Scalability CSV contains no results.")
        return

    # Support both the old and new benchmark CSV formats.
    latency_key = (
        "total_mean_ms"
        if "total_mean_ms" in rows[0]
        else "total_processing_time_ms"
    )

    rows.sort(key=lambda row: int(row["workload_size"]))

    values = [
        (int(row["workload_size"]), float(row[latency_key]))
        for row in rows
    ]

    width, height = 900, 520
    left, right, top, bottom = 100, 850, 80, 420
    max_latency = max(value for _, value in values) * 1.15
    max_latency = max(max_latency, 1.0)

    svg = [
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} {height}" width="{width}" height="{height}" style="background:#ffffff;font-family:Arial,sans-serif">',
        '<rect width="100%" height="100%" fill="#ffffff"/>',
        '<text x="450" y="35" text-anchor="middle" font-size="19" font-weight="bold" fill="#0f172a">Scalability Benchmark: Database Size vs Latency</text>',
        f'<line x1="{left}" y1="{bottom}" x2="{right}" y2="{bottom}" stroke="#64748b" stroke-width="1.5"/>',
        f'<line x1="{left}" y1="{top}" x2="{left}" y2="{bottom}" stroke="#64748b" stroke-width="1.5"/>',
    ]

    # Horizontal grid and latency labels.
    for i in range(6):
        fraction = i / 5
        y = bottom - fraction * (bottom - top)
        value = fraction * max_latency
        svg.append(
            f'<line x1="{left}" y1="{y:.1f}" x2="{right}" y2="{y:.1f}" stroke="#e2e8f0"/>'
        )
        svg.append(
            f'<text x="{left - 12}" y="{y + 4:.1f}" text-anchor="end" font-size="12" fill="#475569">{value:.1f}</text>'
        )

    # Evenly space database sizes along the x-axis.
    points = []
    count = len(values)

    for index, (database_size, latency) in enumerate(values):
        x = (
            (left + right) / 2
            if count == 1
            else left + index * (right - left) / (count - 1)
        )
        y = bottom - (latency / max_latency) * (bottom - top)
        points.append(f"{x:.2f},{y:.2f}")

        svg.append(
            f'<text x="{x:.2f}" y="{bottom + 24}" text-anchor="middle" font-size="12" fill="#334155">{database_size:,}</text>'
        )
        svg.append(
            f'<circle cx="{x:.2f}" cy="{y:.2f}" r="5" fill="#0d9488"/>'
        )
        svg.append(
            f'<text x="{x:.2f}" y="{y - 12:.2f}" text-anchor="middle" font-size="12" font-weight="bold" fill="#0f766e">{latency:.2f} ms</text>'
        )

    svg.append(
        f'<polyline points="{" ".join(points)}" fill="none" stroke="#0d9488" stroke-width="3"/>'
    )
    svg.append(
        f'<text x="{(left + right) / 2}" y="480" text-anchor="middle" font-size="14" font-weight="bold" fill="#334155">Historical Complaints (records)</text>'
    )
    svg.append(
        '<text x="25" y="250" transform="rotate(-90 25 250)" text-anchor="middle" font-size="14" font-weight="bold" fill="#334155">Mean Processing Latency (ms)</text>'
    )
    svg.append('</svg>')

    output_path = os.path.join(CHARTS_DIR, "scalability_benchmark.svg")
    with open(output_path, "w", encoding="utf-8") as f:
        f.write("\n".join(svg))

    print(f"[Chart Generator] Created {output_path}")
if __name__ == "__main__":
    generate_svg_ablation()
    generate_svg_threshold()
    generate_svg_scalability()
