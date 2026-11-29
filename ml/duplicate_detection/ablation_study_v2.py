"""
NagarMitra AI - Controlled Ablation Study V2

Evaluates text, location, and image modalities separately.
Reports DEV and held-out TEST results independently.

Dataset: Synthetic ground-truth pairs.
Threshold: Fixed at 0.75.
Production engine: Not modified.
"""

import os
import csv
import sys
from PIL import Image

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from duplicate_engine import (
    MultimodalDuplicateEngine,
    extract_coordinates,
)

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
EVAL_DIR = os.path.join(BASE_DIR, "evaluation")

GROUND_TRUTH = os.path.join(EVAL_DIR, "ground_truth.csv")
OUTPUT_CSV = os.path.join(EVAL_DIR, "ablation_results_v2.csv")

THRESHOLD = 0.75

engine = MultimodalDuplicateEngine()

EXPERIMENTS = [
    ("EXP_A", "Text Only", ("text",)),
    ("EXP_B", "Location Only", ("location",)),
    ("EXP_C", "Image Only", ("image",)),
    ("EXP_D", "Text + Location", ("text", "location")),
    ("EXP_E", "Text + Image", ("text", "image")),
    ("EXP_F", "Location + Image", ("location", "image")),
    ("EXP_G", "All Three Modalities", ("text", "location", "image")),
]


def get_text_similarity(row):
    text_a = f"{row['title_a']} {row['desc_a']}".strip()
    text_b = f"{row['title_b']} {row['desc_b']}".strip()

    return engine.calculate_text_similarity(text_a, text_b)


def get_location_similarity(row):
    def get_coords(prefix):
        lat_value = row.get(f"lat_{prefix}", "")
        lng_value = row.get(f"lng_{prefix}", "")

        lat = float(lat_value) if lat_value else None
        lng = float(lng_value) if lng_value else None

        return extract_coordinates({"lat": lat, "lng": lng})

    lat1, lng1 = get_coords("a")
    lat2, lng2 = get_coords("b")

    return engine.calculate_location_similarity(
        lat1, lng1, lat2, lng2
    )


def resolve_image_path(path):
    if not path:
        return None

    if not os.path.isabs(path):
        path = os.path.join(BASE_DIR, path)

    return os.path.abspath(path)


def get_image_similarity(row):
    path_a = resolve_image_path(
        (row.get("image_a") or "").strip()
    )
    path_b = resolve_image_path(
        (row.get("image_b") or "").strip()
    )

    if not path_a or not path_b:
        return None

    if not os.path.isfile(path_a) or not os.path.isfile(path_b):
        return None

    try:
        with Image.open(path_a) as image_a:
            image_a.verify()

        with Image.open(path_b) as image_b:
            image_b.verify()

        return engine.calculate_image_similarity(path_a, path_b)

    except Exception:
        return None


def calculate_metrics(pairs):
    total = len(pairs)

    tp = sum(
        p["gt"] == 1 and p["pred"] == 1
        for p in pairs
    )
    tn = sum(
        p["gt"] == 0 and p["pred"] == 0
        for p in pairs
    )
    fp = sum(
        p["gt"] == 0 and p["pred"] == 1
        for p in pairs
    )
    fn = sum(
        p["gt"] == 1 and p["pred"] == 0
        for p in pairs
    )

    precision = tp / (tp + fp) if tp + fp else 0.0
    recall = tp / (tp + fn) if tp + fn else 0.0
    accuracy = (tp + tn) / total if total else 0.0

    f1 = (
        2 * precision * recall / (precision + recall)
        if precision + recall else 0.0
    )

    return {
        "samples": total,
        "accuracy": round(accuracy, 4),
        "precision": round(precision, 4),
        "recall": round(recall, 4),
        "f1_score": round(f1, 4),
        "tp": tp,
        "tn": tn,
        "fp": fp,
        "fn": fn,
        "false_positive_rate": (
            round(fp / (fp + tn), 4)
            if fp + tn else 0.0
        ),
        "false_merge_rate": (
            round(fp / (tp + fp), 4)
            if tp + fp else 0.0
        ),
    }


def run_ablation():
    if not os.path.isfile(GROUND_TRUTH):
        raise FileNotFoundError(
            f"Ground-truth file not found: {GROUND_TRUTH}"
        )

    with open(
        GROUND_TRUTH, newline="", encoding="utf-8-sig"
    ) as file:
        rows = list(csv.DictReader(file))

    # Calculate modality scores once for each pair.
    scored_rows = []

    for row in rows:
        split = (row.get("split") or "").strip().upper()

        if split not in ("DEV", "TEST"):
            raise ValueError(
                f"Unexpected split value {split!r} "
                f"for pair {row.get('pair_id', 'unknown')}"
            )

        scored_rows.append({
            "split": split,
            "gt": int(row["ground_truth"]),
            "text": get_text_similarity(row),
            "location": get_location_similarity(row),
            "image": get_image_similarity(row),
        })

    results = []

    for exp_id, method, modalities in EXPERIMENTS:
        for split in ("DEV", "TEST"):
            predictions = []
            skipped = 0

            split_rows = [
                item for item in scored_rows
                if item["split"] == split
            ]

            for item in split_rows:
                # Do not fabricate image results when image evidence is absent.
                if any(item[m] is None for m in modalities):
                    skipped += 1
                    continue

                # Equal-weight average for the selected modalities.
                score = sum(
                    item[m] for m in modalities
                ) / len(modalities)

                predictions.append({
                    "gt": item["gt"],
                    "pred": int(score >= THRESHOLD),
                })

            metrics = calculate_metrics(predictions)

            # None represents unavailable metrics, not zero performance.
            if not predictions:
                for key in (
                    "accuracy",
                    "precision",
                    "recall",
                    "f1_score",
                    "false_positive_rate",
                    "false_merge_rate",
                ):
                    metrics[key] = None

            results.append({
                "experiment_id": exp_id,
                "method": method,
                "split": split,
                "modalities": "+".join(modalities),
                "threshold": THRESHOLD,
                "dataset_pairs": len(split_rows),
                "evaluated_pairs": len(predictions),
                "skipped_pairs": skipped,
                **metrics,
            })

    os.makedirs(EVAL_DIR, exist_ok=True)

    with open(
        OUTPUT_CSV, "w", newline="", encoding="utf-8"
    ) as file:
        writer = csv.DictWriter(
            file,
            fieldnames=list(results[0].keys()),
        )
        writer.writeheader()
        writer.writerows(results)

    print("\nCONTROLLED ABLATION STUDY V2")
    print("Dataset: Synthetic ground-truth complaint pairs")
    print(f"Fixed threshold: {THRESHOLD}")
    print("Fusion: Equal weights across selected modalities")
    print("-" * 120)

    for result in results:
        if result["evaluated_pairs"] == 0:
            print(
                f"{result['experiment_id']} | "
                f"{result['method']:<25} | "
                f"{result['split']} | N/A "
                f"(no usable pairs; skipped={result['skipped_pairs']})"
            )
            continue

        print(
            f"{result['experiment_id']} | "
            f"{result['method']:<25} | "
            f"{result['split']:<4} | "
            f"Accuracy={result['accuracy']:.1%} | "
            f"Precision={result['precision']:.1%} | "
            f"Recall={result['recall']:.1%} | "
            f"F1={result['f1_score']:.1%} | "
            f"Evaluated={result['evaluated_pairs']} | "
            f"Skipped={result['skipped_pairs']}"
        )

    print(f"\nSaved results to: {OUTPUT_CSV}")
    print("\nInterpretation:")
    print("- DEV and TEST are reported separately.")
    print("- Image metrics are N/A when no pairs can be evaluated.")
    print("- Scores use equal-weight averaging, not production fusion.")
    print("- Results on synthetic pairs do not establish real-world accuracy.")


if __name__ == "__main__":
    run_ablation()