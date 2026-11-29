# Severity Model Evaluation & Ablation

> 70 nodes · cohesion 0.06

## Key Concepts

- **pandas** (60 connections)
- **numpy** (53 connections)
- **severity_engine.py** (31 connections) — `ml/severity_prediction/severity_engine.py`
- **SeverityPredictor** (30 connections) — `ml/severity_prediction/severity_engine.py`
- **evaluate_severity.py** (12 connections) — `ml/severity_prediction/evaluate_severity.py`
- **evaluate_on_held_out_test()** (12 connections) — `ml/severity_prediction/evaluate_severity.py`
- **extract_engineered_features()** (11 connections) — `ml/severity_prediction/severity_engine.py`
- **SeverityFeaturePipeline** (11 connections) — `ml/severity_prediction/severity_engine.py`
- **test_severity_model.py** (11 connections) — `ml/severity_prediction/test_severity_model.py`
- **.predict()** (10 connections) — `ml/severity_prediction/severity_engine.py`
- **severity_prediction/ablation_study.py** (9 connections) — `ml/severity_prediction/ablation_study.py`
- **severity_prediction/api.py** (9 connections) — `ml/severity_prediction/api.py`
- **severity_prediction/benchmark_scalability.py** (9 connections) — `ml/severity_prediction/benchmark_scalability.py`
- **datetime** (8 connections)
- **run_ablation_study()** (8 connections) — `ml/severity_prediction/ablation_study.py`
- **benchmark_scalability()** (8 connections) — `ml/severity_prediction/benchmark_scalability.py`
- **error_analysis.py** (8 connections) — `ml/severity_prediction/error_analysis.py`
- **generate_anomaly_dataset.py** (7 connections) — `ml/anomaly_detection/generate_anomaly_dataset.py`
- **perform_error_analysis()** (7 connections) — `ml/severity_prediction/error_analysis.py`
- **tune_model.py** (7 connections) — `ml/severity_prediction/tune_model.py`
- **generate_sla_dataset.py** (7 connections) — `ml/sla_prediction/generate_sla_dataset.py`
- **category_invariance_test.py** (6 connections) — `ml/severity_prediction/category_invariance_test.py`
- **independent_sanity_test.py** (6 connections) — `ml/severity_prediction/independent_sanity_test.py`
- **severity_prediction/independent_unseen_test.py** (6 connections) — `ml/severity_prediction/independent_unseen_test.py`
- **.load_artifacts()** (6 connections) — `ml/severity_prediction/severity_engine.py`
- *... and 45 more nodes in this community*

## Relationships

- [Model Leakage Audit & Test Servers](Model_Leakage_Audit_&_Test_Servers.md) (30 shared connections)
- [ML Training Pipelines & Feature Preprocessing](ML_Training_Pipelines_&_Feature_Preprocessing.md) (29 shared connections)
- [Research Figures & Plot Generation](Research_Figures_&_Plot_Generation.md) (21 shared connections)
- [SLA Prediction API Server](SLA_Prediction_API_Server.md) (21 shared connections)
- [Anomaly Detection Engine & Preprocessor](Anomaly_Detection_Engine_&_Preprocessor.md) (18 shared connections)
- [Geospatial DBSCAN Hotspot Engine](Geospatial_DBSCAN_Hotspot_Engine.md) (9 shared connections)
- [Severity Prediction Unit Tests](Severity_Prediction_Unit_Tests.md) (4 shared connections)
- [Duplicate Detection Algorithms](Duplicate_Detection_Algorithms.md) (3 shared connections)
- [Severity Prediction HTTP Server](Severity_Prediction_HTTP_Server.md) (1 shared connections)

## Source Files

- `ml/anomaly_detection/generate_anomaly_dataset.py`
- `ml/severity_prediction/ablation_study.py`
- `ml/severity_prediction/api.py`
- `ml/severity_prediction/benchmark_scalability.py`
- `ml/severity_prediction/category_invariance_test.py`
- `ml/severity_prediction/critical_leakage_test.py`
- `ml/severity_prediction/error_analysis.py`
- `ml/severity_prediction/evaluate_severity.py`
- `ml/severity_prediction/independent_sanity_test.py`
- `ml/severity_prediction/independent_unseen_test.py`
- `ml/severity_prediction/severity_engine.py`
- `ml/severity_prediction/test_severity_model.py`
- `ml/severity_prediction/tune_model.py`
- `ml/sla_prediction/generate_sla_dataset.py`

## Audit Trail

- EXTRACTED: 265 (91%)
- INFERRED: 25 (9%)
- AMBIGUOUS: 0 (0%)

---

*Part of the graphify knowledge wiki. See [index](index.md) to navigate.*