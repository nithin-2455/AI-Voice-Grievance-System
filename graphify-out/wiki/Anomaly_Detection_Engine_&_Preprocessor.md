# Anomaly Detection Engine & Preprocessor

> 35 nodes · cohesion 0.11

## Key Concepts

- **IsolationForestPredictor** (24 connections) — `ml/anomaly_detection/anomaly_engine.py`
- **anomaly_engine.py** (17 connections) — `ml/anomaly_detection/anomaly_engine.py`
- **time** (15 connections)
- **anomaly_detection/api.py** (9 connections) — `ml/anomaly_detection/api.py`
- **anomaly_detection/benchmark_scalability.py** (9 connections) — `ml/anomaly_detection/benchmark_scalability.py`
- **evaluate_anomaly.py** (9 connections) — `ml/anomaly_detection/evaluate_anomaly.py`
- **test_anomaly_detection.py** (9 connections) — `ml/anomaly_detection/test_anomaly_detection.py`
- **train_anomaly_model.py** (9 connections) — `ml/anomaly_detection/train_anomaly_model.py`
- **main()** (8 connections) — `ml/anomaly_detection/evaluate_anomaly.py`
- **main()** (8 connections) — `ml/anomaly_detection/train_anomaly_model.py`
- **.predict_single()** (7 connections) — `ml/anomaly_detection/anomaly_engine.py`
- **run_benchmark()** (7 connections) — `ml/anomaly_detection/benchmark_scalability.py`
- **.predict_anomaly_score()** (6 connections) — `ml/anomaly_detection/anomaly_engine.py`
- **AnomalyPreprocessor** (5 connections) — `ml/anomaly_detection/anomaly_engine.py`
- **get_predictor()** (4 connections) — `ml/anomaly_detection/api.py`
- **.fit()** (3 connections) — `ml/anomaly_detection/anomaly_engine.py`
- **.load_artifacts()** (3 connections) — `ml/anomaly_detection/anomaly_engine.py`
- **analyze_anomalies()** (3 connections) — `ml/anomaly_detection/api.py`
- **predict_anomaly()** (3 connections) — `ml/anomaly_detection/api.py`
- **.classify_anomaly_pattern()** (2 connections) — `ml/anomaly_detection/anomaly_engine.py`
- **.decision_function()** (2 connections) — `ml/anomaly_detection/anomaly_engine.py`
- **.generate_contributing_indicators()** (2 connections) — `ml/anomaly_detection/anomaly_engine.py`
- **.map_anomaly_level()** (2 connections) — `ml/anomaly_detection/anomaly_engine.py`
- **.save_artifacts()** (2 connections) — `ml/anomaly_detection/anomaly_engine.py`
- **route** (2 connections)
- *... and 10 more nodes in this community*

## Relationships

- [Severity Model Evaluation & Ablation](Severity_Model_Evaluation_&_Ablation.md) (18 shared connections)
- [Model Leakage Audit & Test Servers](Model_Leakage_Audit_&_Test_Servers.md) (10 shared connections)
- [Research Figures & Plot Generation](Research_Figures_&_Plot_Generation.md) (6 shared connections)
- [ML Training Pipelines & Feature Preprocessing](ML_Training_Pipelines_&_Feature_Preprocessing.md) (4 shared connections)
- [Duplicate Detection Algorithms](Duplicate_Detection_Algorithms.md) (4 shared connections)
- [Anomaly Detection Test Suite](Anomaly_Detection_Test_Suite.md) (3 shared connections)
- [SLA Prediction API Server](SLA_Prediction_API_Server.md) (3 shared connections)
- [Geospatial DBSCAN Hotspot Engine](Geospatial_DBSCAN_Hotspot_Engine.md) (3 shared connections)
- [Component 6 — AI Anomaly & Suspicious Pattern Detection: Research Leakage & Data Provenance Audit Report](Component_6_—_AI_Anomaly_&_Suspicious_Pattern_Detection-_Research_Leakage_&_Data_Provenance_Audit_Report.md) (1 shared connections)

## Source Files

- `ml/anomaly_detection/anomaly_engine.py`
- `ml/anomaly_detection/api.py`
- `ml/anomaly_detection/benchmark_scalability.py`
- `ml/anomaly_detection/evaluate_anomaly.py`
- `ml/anomaly_detection/test_anomaly_detection.py`
- `ml/anomaly_detection/train_anomaly_model.py`

## Audit Trail

- EXTRACTED: 104 (90%)
- INFERRED: 12 (10%)
- AMBIGUOUS: 0 (0%)

---

*Part of the graphify knowledge wiki. See [index](index.md) to navigate.*