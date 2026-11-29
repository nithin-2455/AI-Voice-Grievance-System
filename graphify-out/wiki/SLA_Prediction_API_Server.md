# SLA Prediction API Server

> 40 nodes · cohesion 0.09

## Key Concepts

- **SLAPredictor** (24 connections) — `ml/sla_prediction/sla_engine.py`
- **sla_engine.py** (23 connections) — `ml/sla_prediction/sla_engine.py`
- **evaluate_sla.py** (12 connections) — `ml/sla_prediction/evaluate_sla.py`
- **main()** (10 connections) — `ml/sla_prediction/evaluate_sla.py`
- **sla_prediction/benchmark_scalability.py** (9 connections) — `ml/sla_prediction/benchmark_scalability.py`
- **test_sla_model.py** (9 connections) — `ml/sla_prediction/test_sla_model.py`
- **train_sla_model.py** (9 connections) — `ml/sla_prediction/train_sla_model.py`
- **run_ablation()** (8 connections) — `ml/sla_prediction/ablation_study.py`
- **FeaturePreprocessor** (8 connections) — `ml/sla_prediction/sla_engine.py`
- **.predict_proba()** (8 connections) — `ml/sla_prediction/sla_engine.py`
- **sla_prediction/api.py** (7 connections) — `ml/sla_prediction/api.py`
- **run_benchmark()** (7 connections) — `ml/sla_prediction/benchmark_scalability.py`
- **sla_prediction/independent_unseen_test.py** (6 connections) — `ml/sla_prediction/independent_unseen_test.py`
- **.predict_single()** (6 connections) — `ml/sla_prediction/sla_engine.py`
- **main()** (6 connections) — `ml/sla_prediction/train_sla_model.py`
- **main()** (5 connections) — `ml/sla_prediction/independent_unseen_test.py`
- **.fit()** (4 connections) — `ml/sla_prediction/sla_engine.py`
- **.load_artifacts()** (4 connections) — `ml/sla_prediction/sla_engine.py`
- **get_predictor()** (3 connections) — `ml/sla_prediction/api.py`
- **predict_sla_breach()** (3 connections) — `ml/sla_prediction/api.py`
- **format_sla_factor()** (3 connections) — `ml/sla_prediction/sla_engine.py`
- **flask** (2 connections)
- **.fit()** (2 connections) — `ml/sla_prediction/sla_engine.py`
- **.transform()** (2 connections) — `ml/sla_prediction/sla_engine.py`
- **.map_risk_level()** (2 connections) — `ml/sla_prediction/sla_engine.py`
- *... and 15 more nodes in this community*

## Relationships

- [Severity Model Evaluation & Ablation](Severity_Model_Evaluation_&_Ablation.md) (21 shared connections)
- [Model Leakage Audit & Test Servers](Model_Leakage_Audit_&_Test_Servers.md) (11 shared connections)
- [ML Training Pipelines & Feature Preprocessing](ML_Training_Pipelines_&_Feature_Preprocessing.md) (8 shared connections)
- [Research Figures & Plot Generation](Research_Figures_&_Plot_Generation.md) (6 shared connections)
- [Anomaly Detection Engine & Preprocessor](Anomaly_Detection_Engine_&_Preprocessor.md) (3 shared connections)
- [TestSLAPrediction](TestSLAPrediction.md) (3 shared connections)
- [CivicPulse AI Component 1 — Rigorous Verification & Leakage Audit Report](CivicPulse_AI_Component_1_—_Rigorous_Verification_&_Leakage_Audit_Report.md) (2 shared connections)
- [Component 5 — AI SLA Breach Prediction: Research Leakage Audit Report](Component_5_—_AI_SLA_Breach_Prediction-_Research_Leakage_Audit_Report.md) (1 shared connections)
- [Geospatial DBSCAN Hotspot Engine](Geospatial_DBSCAN_Hotspot_Engine.md) (1 shared connections)

## Source Files

- `ml/sla_prediction/ablation_study.py`
- `ml/sla_prediction/api.py`
- `ml/sla_prediction/benchmark_scalability.py`
- `ml/sla_prediction/evaluate_sla.py`
- `ml/sla_prediction/independent_unseen_test.py`
- `ml/sla_prediction/sla_engine.py`
- `ml/sla_prediction/test_sla_model.py`
- `ml/sla_prediction/train_sla_model.py`

## Audit Trail

- EXTRACTED: 108 (85%)
- INFERRED: 19 (15%)
- AMBIGUOUS: 0 (0%)

---

*Part of the graphify knowledge wiki. See [index](index.md) to navigate.*