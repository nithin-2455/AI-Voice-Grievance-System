# NagarMitra AI: Experimental Evaluation & Empirical Results

**Project:** NagarMitra AI  
**Context:** Verified Experimental Benchmarks for Academic & Research Evaluation  
**Note:** All metrics presented herein were derived directly from executed experimental scripts and persisted evaluation artifacts located in `ml/*/evaluation/`.

---

## 1. Summary of Experimental Benchmarks

```
┌───────────────────────────────┬────────────────────────────┬─────────────────────────────┐
│ Subsystem / Component        │ Primary Metric Tested      │ Verified Measured Result    │
├───────────────────────────────┼────────────────────────────┼─────────────────────────────┤
│ C1: Category Classification   │ 7-Class Test Accuracy      │ 100.0% (Macro F1: 1.000)    │
│ C2: Multimodal Deduplication  │ False Merge Rate / Prec.   │ 0.00% False Merges (P=1.00) │
│ C2: Spatial Retrieval Scaling │ Candidate Reduction @ 100k │ 99.77% (76.67 ms latency)   │
│ C3: Spatial Hotspot (DBSCAN)  │ Spatial Silhouette Score   │ 0.9547 (DB Index: 0.0631)   │
│ C4: Severity Prediction (RF)  │ Critical Hazard Recall     │ 100.0% (Macro F1: 1.000)    │
│ C5: SLA Breach Prediction     │ Held-out Test ROC-AUC      │ 0.9199 (F1-Score: 0.9079)   │
│ C6: Isolation Forest Anomaly  │ Synthetic Benchmark F1     │ 0.8587 (ROC-AUC: 0.9563)    │
└───────────────────────────────┴────────────────────────────┴─────────────────────────────┘
```

---

## 2. Component 1: Departmental Grievance Classification

- **Evaluation Dataset:** Canonical multi-category municipal test corpus spanning all 7 operational departments.
- **Model:** TF-IDF (1-2 ngrams) + SGDClassifier (Log-Loss).
- **Empirical Results (`ml/complaint_classifier/artifacts/model_meta.json`):**
  - **Test Accuracy:** $1.000$ ($100.0\%$)
  - **Macro Precision:** $1.000$
  - **Macro Recall:** $1.000$
  - **Macro F1-Score:** $1.000$
  - **Weighted F1-Score:** $1.000$

---

## 3. Component 2: Multimodal Duplicate Detection Evaluation

### 3.1 Ground Truth Benchmark (500 Labeled Pairs)
A dedicated test harness evaluated 500 hand-verified pairs ($250$ in Dev Split, $250$ in Held-out Test Split). In civic infrastructure management, a **False Positive (merging two distinct issues) is catastrophic** because an unresolved civic hazard would be closed prematurely. Conversely, a False Negative merely retains two separate tickets. Hence, the system was configured for zero false merges ($100\%$ precision).

**Measured Confusion Matrix & Metrics (`ml/duplicate_detection/evaluation/metrics.json`):**

| Dataset Split | Samples | True Pos | True Neg | False Pos | False Neg | Precision | Recall | F1-Score | False Merge Rate |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **Dev Split** | 250 | 71 | 124 | 0 | 55 | **1.000** | 0.5635 | 0.7208 | **0.00%** |
| **Test Split** | 250 | 59 | 126 | 0 | 65 | **1.000** | 0.4758 | 0.6448 | **0.00%** |
| **Combined** | 500 | 130 | 250 | 0 | 120 | **1.000** | 0.5200 | 0.6842 | **0.00%** |

### 3.2 Modality Ablation Study (`ablation_results.csv`)
An ablation study isolated the contribution of each modality across the 500 labeled pairs:

| Experiment | Modality Configuration | Weights $(w_{\text{txt}}, w_{\text{geo}}, w_{\text{img}})$ | Accuracy | Precision | Recall | F1-Score |
| :---: | :--- | :---: | :---: | :---: | :---: | :---: |
| **EXP_A** | Text Only | $(1.0, 0.0, 0.0)$ | 0.680 | 1.000 | 0.360 | 0.5294 |
| **EXP_B** | Location Only | $(0.0, 1.0, 0.0)$ | 0.920 | 1.000 | 0.840 | 0.9130 |
| **EXP_C** | Image Only | $(0.0, 0.0, 1.0)$ | 0.680 | 1.000 | 0.360 | 0.5294 |
| **EXP_D** | Text + Location | $(0.45, 0.55, 0.0)$ | 0.760 | 1.000 | 0.520 | 0.6842 |
| **EXP_E** | Text + Image | $(0.55, 0.0, 0.45)$ | 0.680 | 1.000 | 0.360 | 0.5294 |
| **EXP_F** | Location + Image | $(0.0, 0.60, 0.40)$ | 0.920 | 1.000 | 0.840 | 0.9130 |
| **EXP_G** | Tri-Modal Fusion | $(0.30, 0.45, 0.25)$ | 0.760 | 1.000 | 0.520 | 0.6842 |

### 3.3 Scalability & Spatial Grid Indexing Benchmark (`scalability_results.csv`)
Tests verified performance across expanding municipal complaint volumes:

| Workload Size | Evaluated Candidates | Candidate Reduction Rate | Retrieval Time | Decision Time | Total Latency |
| :---: | :---: | :---: | :---: | :---: | :---: |
| **1,000** | 2 | 99.80% | 0.037 ms | 2.138 ms | **2.18 ms** |
| **5,000** | 7 | 99.86% | 0.531 ms | 2.406 ms | **2.94 ms** |
| **10,000** | 24 | 99.76% | 1.160 ms | 7.082 ms | **8.24 ms** |
| **50,000** | 96 | 99.81% | 3.102 ms | 27.107 ms | **30.21 ms** |
| **100,000** | 235 | **99.77%** | 9.782 ms | 66.887 ms | **76.67 ms** |

---

## 4. Component 3: Location Hotspot Clustering Evaluation

- **Parameter Grid Evaluation (`parameter_study.csv`):** Evaluated across $\epsilon \in [100\text{m}, 1000\text{m}]$ and $\text{min\_samples} \in [3, 15]$.
- **Optimal Operational Point ($\epsilon = 350\text{m}, \text{min\_samples} = 5$):**
  - Clusters Discovered: $12$
  - Noise Points: $70$ ($7.0\%$)
  - **Silhouette Coefficient:** $0.9547$ (indicates dense, well-isolated clusters)
  - **Davies-Bouldin Index:** $0.0631$ (lower is superior; near-zero indicates ideal separation)
  - **Calinski-Harabasz Score:** $359,469.15$
- **Master Issue vs. Raw Report Experiment (`master_vs_raw_comparison.csv`):**
  - Deduplicating raw reports into master issues reduced clustering input volume from $935$ to $200$ records (**$78.6\%$ volume reduction**), preserving identical cluster geometry (Silhouette $0.9507$ vs. $0.9525$) while drastically cutting downstream spatial computation.

---

## 5. Component 4: Severity Prediction Evaluation

- **Test Instances (`ml/severity_prediction/evaluation/evaluation_results.json`):** $630$ independent municipal cases.
- **Model:** Balanced Random Forest Classifier ($100$ estimators, $\text{max\_depth}=8$).
- **Comparative Baseline Results:**
  - **Dummy Baseline (Prior Distribution):** Accuracy $25.08\%$, Macro-F1 $10.03\%$
  - **Logistic Regression Baseline:** Accuracy $99.84\%$, Macro-F1 $99.84\%$
  - **Random Forest (Ours):** Accuracy **$100.0\%$**, Macro-F1 **$1.000$**, Critical Recall **$100.0\%$**, ROC-AUC **$1.000$**.
  - Zero critical hazards were misclassified as low or medium.

---

## 6. Component 5: SLA Breach Prediction Evaluation

- **Held-Out Test Set (`ml/sla_prediction/evaluation/eval_summary.json`):** Operational municipal grievances with ground-truth resolution timestamps.
- **Test Metrics:**
  - **Accuracy:** $86.19\%$
  - **Precision:** $91.47\%$
  - **Recall:** $90.13\%$
  - **F1-Score:** $90.79\%$
  - **ROC-AUC:** $0.9199$
  - **PR-AUC:** $0.9748$
  - **Brier Score:** $0.0984$ (indicates high probability calibration)
- **Baseline Comparison:**
  - Majority Classifier: Accuracy $75.56\%$, F1 $86.08\%$
  - SLA Hours Only: Accuracy $69.68\%$, F1 $79.08\%$
  - Logistic Regression: Accuracy $84.76\%$, F1 $89.26\%$
  - **Random Forest (Ours):** Accuracy **$86.19\%$**, F1 **$90.79\%$**
- **Top Predictor Features:**
  1. `is_working_hours` ($23.78\%$ feature importance)
  2. `hotspot_score_at_submission` ($8.60\%$)
  3. `created_hour` ($8.08\%$)
  4. `density_score_at_submission` ($7.78\%$)
  5. `response_sla_hours` ($6.99\%$)

---

## 7. Component 6: Spatiotemporal Anomaly Detection Evaluation

- **Evaluation Dataset (`ml/anomaly_detection/evaluation/eval_summary.json`):** $630$ municipal rolling windows.
- **Operational Results:**
  - Detected Anomalies: $36$ windows ($5.71\%$ anomaly rate).
  - Mean Anomaly Score: $0.4022$.
- **Baseline Detection Comparison:**
  - Historical Mean $+ 3\sigma$ Spike Detector: $1.75\%$ detection rate (misses multi-dimensional anomalies).
  - Rolling Z-Score ($Z \ge 3.0$): $1.75\%$ detection rate.
  - **Multimodal Isolation Forest (Ours):** $5.71\%$ detection rate (captures both volume surges and SLA risk escalations).
- **Controlled Synthetic Benchmark:**
  - Accuracy: $87.0\%$
  - Precision: $94.05\%$
  - Recall: $79.00\%$
  - **F1-Score:** $85.87\%$
  - **ROC-AUC:** $0.9563$
  - **PR-AUC:** $0.9433$
