# ML Training Pipelines & Feature Preprocessing

> 30 nodes · cohesion 0.09

## Key Concepts

- **step4_train_all.py** (23 connections) — `scripts/step4_train_all.py`
- **train.py** (13 connections) — `ml/complaint_classifier/train.py`
- **sklearn_metrics** (13 connections)
- **predict.py** (11 connections) — `ml/complaint_classifier/predict.py`
- **sla_prediction/ablation_study.py** (11 connections) — `ml/sla_prediction/ablation_study.py`
- **single_feature_baseline.py** (8 connections) — `ml/severity_prediction/single_feature_baseline.py`
- **verify_model_evaluation.py** (8 connections) — `scripts/verify_model_evaluation.py`
- **joblib** (7 connections)
- **severity_prediction/critical_leakage_test.py** (7 connections) — `ml/severity_prediction/critical_leakage_test.py`
- **sklearn_feature_extraction_text** (6 connections)
- **sklearn_preprocessing** (6 connections)
- **sklearn_ensemble** (5 connections)
- **run_single_feature_baselines()** (3 connections) — `ml/severity_prediction/single_feature_baseline.py`
- **preprocess_text()** (2 connections) — `ml/complaint_classifier/train.py`
- **extract_sev_features()** (2 connections) — `scripts/step4_train_all.py`
- **extract_sla_features()** (2 connections) — `scripts/step4_train_all.py`
- **get_image_hash()** (2 connections) — `scripts/step4_train_all.py`
- **sklearn** (2 connections)
- **sklearn_cluster** (2 connections)
- **sklearn_tree** (2 connections)
- **CivicPulse AI Component 1 — Complaint Classifier Prediction Engine Loads…** (1 connections) — `ml/complaint_classifier/predict.py`
- **CivicPulse AI Component 1 — Complaint Classification Training Script Model…** (1 connections) — `ml/complaint_classifier/train.py`
- **@file critical_leakage_test.py @description Critical Leakage Test for Component…** (1 connections) — `ml/severity_prediction/critical_leakage_test.py`
- **@file single_feature_baseline.py @description Single-Feature Baseline…** (1 connections) — `ml/severity_prediction/single_feature_baseline.py`
- **get_kw_count()** (1 connections) — `ml/severity_prediction/single_feature_baseline.py`
- *... and 5 more nodes in this community*

## Relationships

- [Severity Model Evaluation & Ablation](Severity_Model_Evaluation_&_Ablation.md) (29 shared connections)
- [Geospatial DBSCAN Hotspot Engine](Geospatial_DBSCAN_Hotspot_Engine.md) (9 shared connections)
- [SLA Prediction API Server](SLA_Prediction_API_Server.md) (8 shared connections)
- [Model Leakage Audit & Test Servers](Model_Leakage_Audit_&_Test_Servers.md) (8 shared connections)
- [Research Figures & Plot Generation](Research_Figures_&_Plot_Generation.md) (7 shared connections)
- [Anomaly Detection Engine & Preprocessor](Anomaly_Detection_Engine_&_Preprocessor.md) (4 shared connections)
- [Complaint Classifier & Text Prediction](Complaint_Classifier_&_Text_Prediction.md) (1 shared connections)
- [Duplicate Detection Algorithms](Duplicate_Detection_Algorithms.md) (1 shared connections)

## Source Files

- `ml/complaint_classifier/predict.py`
- `ml/complaint_classifier/train.py`
- `ml/severity_prediction/critical_leakage_test.py`
- `ml/severity_prediction/single_feature_baseline.py`
- `ml/sla_prediction/ablation_study.py`
- `scripts/step4_train_all.py`
- `scripts/verify_model_evaluation.py`

## Audit Trail

- EXTRACTED: 106 (100%)
- INFERRED: 0 (0%)
- AMBIGUOUS: 0 (0%)

---

*Part of the graphify knowledge wiki. See [index](index.md) to navigate.*