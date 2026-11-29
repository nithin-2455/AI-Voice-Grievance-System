# NagarMitra AI / CivicPulse AI — Research Figures & Captions Index
**Target Venue:** 5-Page IEEE Conference / Transactions Paper  
**Design Resolution:** High-Resolution Raster (300 DPI PNG) & Vector Format (PDF)  
**Generation Strategy:** Strict adherence to saved evaluation results without hallucination. Reuses existing vector graphs for duplicate detection, hotspot clustering, and severity prediction.

---

## 1. Newly Generated Publication Figures (Tasks 3–7)

### Figure 1: Complaint Classification Evaluation Metrics
- **Files:** `fig_complaint_classification_metrics.png` (300 DPI), `fig_complaint_classification_metrics.pdf`
- **Data Source:** `ml/complaint_classifier/artifacts/model_meta.json` (and `docs/ai-ml/complaint-classification-results.md`)
- **Evaluated Samples:** Held-out test split, $N = 791$ records (113 balanced samples across 7 departments).
- **IEEE Caption:**  
  `Fig. 1. Municipal complaint classification performance of the calibrated linear SGD classifier on the held-out test split (N = 791 records across 7 municipal departments). (a) Global test performance metrics (Accuracy, Macro/Weighted Precision, Recall, and F1-score all achieve 100.0% on the benchmark evaluation split). (b) Target category coverage across key municipal departments: Roads & Infrastructure, Drainage & Sewerage, Sanitation & Solid Waste, Water Supply & Quality, Electricity & Streetlights, Public Works, and General Operations. Note: Per-class confusion matrices were not serialized into the model_meta.json artifact.`

---

### Figure 2: SLA Breach Prediction — Baseline & Model Comparison
- **Files:** `fig_sla_model_comparison.png` (300 DPI), `fig_sla_model_comparison.pdf`
- **Data Source:** `ml/sla_prediction/evaluation/eval_summary.json`
- **Evaluated Samples:** Held-out test split, $N = 630$ records.
- **IEEE Caption:**  
  `Fig. 2. Performance benchmark comparison for SLA breach risk prediction on the held-out test split (N = 630). Evaluated across Majority Baseline (Accuracy: 75.56%, F1: 86.08%), SLA Hours Only baseline (Accuracy: 69.68%, F1: 79.08%), Logistic Regression baseline (Accuracy: 84.76%, Recall: 83.82%, F1: 89.26%, ROC-AUC: 0.9237), and the proposed Random Forest classifier (Accuracy: 86.19%, Recall: 90.13%, F1: 90.79%, ROC-AUC: 0.9199). Non-probabilistic baseline models cannot rank probabilities; their ROC-AUC is explicitly marked as N/A.`

---

### Figure 3: SLA Breach Prediction — Held-Out Test Confusion Matrix
- **Files:** `fig_sla_confusion_matrix.png` (300 DPI), `fig_sla_confusion_matrix.pdf`
- **Data Source:** `ml/sla_prediction/evaluation/eval_summary.json`
- **Evaluated Samples:** Held-out test split, $N = 630$ records ($154$ Met, $476$ Breached).
- **IEEE Caption:**  
  `Fig. 3. Confusion matrix of the calibrated Random Forest SLA breach prediction model on the held-out test split (N = 630). At default decision threshold T = 0.50, the model correctly identifies 429 of 476 breaches (True Positive, 68.1% of all cases) and 114 of 154 timely responses (True Negative, 18.1%), yielding an overall accuracy of 86.19%, precision of 91.47%, breach recall of 90.13%, and F1-score of 90.79%.`

---

### Figure 4: SLA Breach Prediction — Decision Threshold Analysis
- **Files:** `fig_sla_threshold_analysis.png` (300 DPI), `fig_sla_threshold_analysis.pdf`
- **Data Source:** `ml/sla_prediction/evaluation/eval_summary.json`
- **Evaluated Samples:** Held-out test split, $N = 630$ records over decision thresholds $T \in [0.30, 0.70]$.
- **IEEE Caption:**  
  `Fig. 4. Operating characteristic curves across varying decision thresholds T in [0.30, 0.70] for proactive SLA breach prediction. (a) Precision, recall, and F1-score trade-offs: lowering the threshold to T = 0.30 maximizes breach detection recall to 98.95% at the expense of precision (77.59%), whereas the default threshold T = 0.50 achieves optimal balance (Precision: 91.47%, Recall: 90.13%, F1: 90.79%). (b) False positive rate (FPR) versus false negative rate (FNR) operational trade-offs, enabling municipal administrators to tune tolerance between officer alert fatigue and missed breach penalties.`

---

### Figure 5: SLA Breach Prediction — Top 15 Feature Importances
- **Files:** `fig_sla_feature_importance.png` (300 DPI), `fig_sla_feature_importance.pdf`
- **Data Source:** `ml/sla_prediction/evaluation/eval_summary.json`
- **IEEE Caption:**  
  `Fig. 5. Gini importance ranking of the top 15 predictive features in the Random Forest SLA breach model. Temporal submission characteristics (Working Hours submission: 23.78%, Created Hour: 8.08%, Day of Week: 4.71%) constitute 39.8% of aggregate importance, highlighting off-hours officer delays as the primary breach driver. Spatial cluster density and hotspot indicators from Component 3 account for 25.7% of total importance, demonstrating that localized complaint saturation strongly impairs departmental resolution capacity.`

---

### Figure 6: Anomaly Detection — Controlled Synthetic Benchmark
- **Files:** `fig_anomaly_synthetic_benchmark.png` (300 DPI), `fig_anomaly_synthetic_benchmark.pdf`
- **Data Source:** `ml/anomaly_detection/evaluation/eval_summary.json`
- **Dataset Label:** `CONTROLLED SYNTHETIC BENCHMARK` ($N = 200$ operational windows with labeled ground truth: 100 normal, 100 injected anomalies).
- **IEEE Caption:**  
  `Fig. 6. Evaluation of the Multimodal Isolation Forest on the controlled synthetic anomaly benchmark (N = 200 windows with injected ground-truth anomalies). (a) Classification and ranking metrics against known multi-attribute anomaly patterns: Accuracy: 87.00%, Precision: 94.05%, Recall: 79.00%, F1-score: 85.87%, ROC-AUC: 0.9563, and PR-AUC: 0.9433. (b) Subsampling stability analysis across 10 random seeds, demonstrating consistent top-5% anomaly ranking fidelity with 72.69% mean Jaccard similarity under 80% subsampling and 87.45% under 90% subsampling.`

---

### Figure 7: Anomaly Detection — Operational Detector Comparison
- **Files:** `fig_anomaly_operational_detector_comparison.png` (300 DPI), `fig_anomaly_operational_detector_comparison.pdf`
- **Data Source:** `ml/anomaly_detection/evaluation/eval_summary.json`
- **Dataset Label:** `OPERATIONAL DETECTION RATE (UNLABELED CHRONOLOGICAL DATA)` ($N = 630$ operational windows, Days 154–180).
- **IEEE Caption:**  
  `Fig. 7. Comparison of operational alert detection rates across N = 630 unlabeled real-world chronological operational windows (Days 154–180). Historical Mean + 3SD and Rolling Z-score baselines (computing thresholds strictly from training set statistics) trigger alerts on only 11 windows (1.75% detection rate), strictly restricted to 1D raw volume surges. The proposed Multimodal Isolation Forest flags 36 operational windows (5.71% detection rate at 0.05 contamination), successfully capturing multi-dimensional anomalies including high-duplicate clusters and localized SLA risk concentrations with normal overall complaint volumes.`

---

## 2. Reused Existing Figures (Task 2)
To prevent duplicate generation and preserve original vector representations, the following existing vector SVG evaluation charts have been organized into `ml/research_figures/reused_existing/`:

1. **Duplicate Detection:**
   - `reused_duplicate_confusion_matrix.svg`: Synthetic pair test split ($N = 250$), Accuracy: 81.60%, Precision: 100.0%, Recall: 62.90%, F1: 77.23%.
   - `reused_duplicate_threshold_curve.svg`: Cosine & Jaccard threshold variation from $0.40$ to $0.90$.
   - `reused_duplicate_ablation_study.svg`: Isolated text, location, and multimodal feature ablations.
   - `reused_duplicate_scalability_benchmark.svg`: Index query latency scaling from $1\\text{K}$ to $100\\text{K}$ complaints.

2. **Location Hotspot Clustering:**
   - `reused_hotspot_parameter_sensitivity.svg`: DBSCAN eps ($100\\text{m}$ to $1000\\text{m}$) and min_samples ($3$ to $15$) sensitivity analysis.
   - `reused_hotspot_scalability_benchmark.svg`: Spatial indexing runtimes across $1\\text{K}$ to $100\\text{K}$ geo-coordinates.

3. **Severity Prediction:**
   - `reused_severity_class_distribution.svg`: Severity label distribution ($N = 5,250$ records: Low $14.3\\%$, Medium $28.6\\%$, High $28.6\\%$, Critical $28.6\\%$).
   - `reused_severity_baseline_comparison.svg`: Test set performance comparing Majority Baseline, Logistic Regression, and Random Forest.
   - `reused_severity_scalability_benchmark.svg`: Random Forest training scalability across $1\\text{K}$ to $100\\text{K}$ complaints.

---

## 3. Data Integrity & Metrics Availability Audit (Task 10)
| Component | Metric Status | Documented Notes |
|:---|:---|:---|
| **Complaint Classification** | Global metrics available; Per-class matrix omitted in JSON | `model_meta.json` recorded global test accuracy ($1.0$), macro precision ($1.0$), recall ($1.0$), and F1 ($1.0$). Per-class confusion matrix and error breakdowns were omitted from the serialized artifact (though recorded in docs as balanced $113$ support per class). |
| **SLA Breach Prediction** | Fully available | Baseline comparison, confusion matrix ($2\\times 2$), threshold sweep ($T \\in [0.3, 0.7]$), and top 20 feature importances all present in `eval_summary.json`. |
| **Anomaly Detection** | Fully available with dual-benchmark separation | Synthetic benchmark metrics ($N=200$, ROC-AUC: $0.9563$) and operational detection rates ($N=630$, $5.71\\%$) clearly segregated to prevent misleading ground-truth equivalency. |
