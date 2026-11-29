
"""
CivicPulse AI Component 2 — Scalability Benchmark

Measures synthetic candidate-retrieval and duplicate-matching performance
at increasing database sizes.

Reports:
- Average and median retrieval latency
- Average and median matching latency
- Total latency
- Candidate reduction percentage
- Number of candidates evaluated

IMPORTANT:
This benchmark uses synthetic data and linear-scan filtering.
Results are not production-scale or real-world performance claims.
"""

import os
import sys
import time
import csv
import random
import statistics

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from duplicate_engine import MultimodalDuplicateEngine


EVAL_DIR = os.path.join(os.path.dirname(__file__), "evaluation")
RESULTS_CSV = os.path.join(EVAL_DIR, "scalability_results.csv")

DATABASE_SIZES = [1000, 5000, 10000, 50000, 100000]
REPETITIONS = 5
RANDOM_SEED = 42

BASE_LAT = 13.0827
BASE_LNG = 80.2707
CATEGORIES = [
    "roads",
    "water",
    "drainage",
    "garbage",
    "streetlights",
    "infrastructure",
]


def generate_synthetic_database(num_records, rng):
    """Generate reproducible synthetic historical complaints."""
    records = []

    for i in range(num_records):
        category = CATEGORIES[i % len(CATEGORIES)]

        lat = BASE_LAT + (rng.random() - 0.5) * 0.18
        lng = BASE_LNG + (rng.random() - 0.5) * 0.18

        records.append({
            "id": f"CP-HIST-{i:06d}",
            "masterComplaintId": f"CP-HIST-{i:06d}",
            "title": f"{category.capitalize()} issue reported on road #{i}",
            "description": (
                f"Detailed municipal complaint regarding "
                f"{category} infrastructure."
            ),
            "categoryId": category,
            "departmentId": category,
            "lat": round(lat, 6),
            "lng": round(lng, 6),
            "isMasterIssue": True,
            "status": "SUBMITTED",
        })

    return records


def retrieve_candidates(records, target_category, target_lat, target_lng):
    """
    Linear-scan candidate retrieval using department and bounding-box filters.

    The approximately 0.01-degree bounding box is a coarse prefilter,
    not an exact 1-km circular geospatial query.
    """
    candidates = []

    for record in records:
        if (
            record["departmentId"] == target_category
            and record["isMasterIssue"]
            and abs(record["lat"] - target_lat) <= 0.01
            and abs(record["lng"] - target_lng) <= 0.01
        ):
            candidates.append(record)

    return candidates


def summarize(values):
    """Return mean and median for a list of measurements."""
    return statistics.mean(values), statistics.median(values)


def run_scalability_benchmark():
    os.makedirs(EVAL_DIR, exist_ok=True)

    rng = random.Random(RANDOM_SEED)
    engine = MultimodalDuplicateEngine()
    results = []

    target_category = "roads"

    new_complaint = {
        "title": "Large pothole near main college gate",
        "description": (
            "Deep crater on Anna Salai creating a hazard "
            "for two-wheelers."
        ),
        "categoryId": target_category,
        "departmentId": target_category,
        "lat": BASE_LAT,
        "lng": BASE_LNG,
    }

    print("=" * 95)
    print("CIVICPULSE AI — SYNTHETIC SCALABILITY BENCHMARK")
    print(f"Repetitions per database size: {REPETITIONS}")
    print("Retrieval method: linear scan with department and bounding-box filters")
    print("=" * 95)

    for size in DATABASE_SIZES:
        print(f"\nGenerating {size:,} synthetic complaints...")
        records = generate_synthetic_database(size, rng)

        retrieval_times = []
        decision_times = []
        total_times = []
        candidate_counts = []

        # Warm-up the matching engine separately from measured runs.
        warmup_candidates = retrieve_candidates(
            records, target_category, BASE_LAT, BASE_LNG
        )
        engine.find_best_master_match(new_complaint, warmup_candidates[:5])

        for _ in range(REPETITIONS):
            start_total = time.perf_counter()

            start_retrieval = time.perf_counter()
            candidates = retrieve_candidates(
                records, target_category, BASE_LAT, BASE_LNG
            )
            retrieval_ms = (
                time.perf_counter() - start_retrieval
            ) * 1000.0

            start_decision = time.perf_counter()
            engine.find_best_master_match(new_complaint, candidates)
            decision_ms = (
                time.perf_counter() - start_decision
            ) * 1000.0

            total_ms = (time.perf_counter() - start_total) * 1000.0

            retrieval_times.append(retrieval_ms)
            decision_times.append(decision_ms)
            total_times.append(total_ms)
            candidate_counts.append(len(candidates))

        retrieval_mean, retrieval_median = summarize(retrieval_times)
        decision_mean, decision_median = summarize(decision_times)
        total_mean, total_median = summarize(total_times)

        average_candidates = statistics.mean(candidate_counts)
        reduction_pct = (
            (size - average_candidates) / size
        ) * 100.0

        result = {
            "workload_size": size,
            "repetitions": REPETITIONS,
            "average_candidates_evaluated": round(average_candidates, 2),
            "candidate_reduction_rate_pct": round(reduction_pct, 2),
            "retrieval_mean_ms": round(retrieval_mean, 3),
            "retrieval_median_ms": round(retrieval_median, 3),
            "decision_mean_ms": round(decision_mean, 3),
            "decision_median_ms": round(decision_median, 3),
            "total_mean_ms": round(total_mean, 3),
            "total_median_ms": round(total_median, 3),
        }

        results.append(result)

        print(
            f"Database: {size:>7,} | "
            f"Candidates: {average_candidates:>8.2f} | "
            f"Reduction: {reduction_pct:>6.2f}% | "
            f"Retrieval mean: {retrieval_mean:>9.3f} ms | "
            f"Decision mean: {decision_mean:>9.3f} ms | "
            f"Total mean: {total_mean:>9.3f} ms"
        )

        # Release the current synthetic database before the next workload.
        del records

    fieldnames = list(results[0].keys())

    with open(RESULTS_CSV, "w", newline="", encoding="utf-8") as file:
        writer = csv.DictWriter(file, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(results)

    print("\nBenchmark completed.")
    print(f"Results saved to:\n{RESULTS_CSV}")
    print(
        "\nInterpretation note: these measurements describe a synthetic "
        "workload on this machine. They do not establish real-world "
        "or indexed-database scalability."
    )


if __name__ == "__main__":
    run_scalability_benchmark()

