# Model Leakage Audit & Test Servers

> 35 nodes · cohesion 0.07

## Key Concepts

- **os** (74 connections)
- **server.py** (15 connections) — `ml/server.py`
- **complaint_classifier/api.py** (9 connections) — `ml/complaint_classifier/api.py`
- **init_models()** (9 connections) — `ml/server.py`
- **urgency_engine.py** (9 connections) — `ml/urgency_prediction/urgency_engine.py`
- **test_classifier.py** (8 connections) — `ml/complaint_classifier/test_classifier.py`
- **test_urgency_engine.py** (7 connections) — `ml/urgency_prediction/test_urgency_engine.py`
- **verify_leakage.py** (7 connections) — `scripts/verify_leakage.py`
- **unittest** (7 connections)
- **generate_severity_dataset.py** (6 connections) — `ml/severity_prediction/generate_severity_dataset.py`
- **http_server** (5 connections)
- **anomaly_detection/critical_leakage_test.py** (5 connections) — `ml/anomaly_detection/critical_leakage_test.py`
- **leakage_audit.py** (5 connections) — `ml/severity_prediction/leakage_audit.py`
- **sla_prediction/critical_leakage_test.py** (5 connections) — `ml/sla_prediction/critical_leakage_test.py`
- **build_leakage_controlled_dataset()** (4 connections) — `ml/severity_prediction/generate_severity_dataset.py`
- **parse_duration_info()** (4 connections) — `ml/urgency_prediction/urgency_engine.py`
- **severity_prediction/generate_plots.py** (3 connections) — `ml/severity_prediction/generate_plots.py`
- **perform_leakage_audit()** (3 connections) — `ml/severity_prediction/leakage_audit.py`
- **test_leakage()** (2 connections) — `ml/anomaly_detection/critical_leakage_test.py`
- **run_server()** (2 connections) — `ml/server.py`
- **generate_svg_charts()** (2 connections) — `ml/severity_prediction/generate_plots.py`
- **test_leakage()** (2 connections) — `ml/sla_prediction/critical_leakage_test.py`
- **critical_leakage_test.py Audits Component 6 feature extraction pipeline to…** (1 connections) — `ml/anomaly_detection/critical_leakage_test.py`
- **CivicPulse AI Component 1 — Lightweight HTTP Prediction API Server Serves POST…** (1 connections) — `ml/complaint_classifier/api.py`
- **CivicPulse AI Component 1 — Python ML Unit Test Suite** (1 connections) — `ml/complaint_classifier/test_classifier.py`
- *... and 10 more nodes in this community*

## Relationships

- [Severity Model Evaluation & Ablation](Severity_Model_Evaluation_&_Ablation.md) (30 shared connections)
- [Duplicate Detection Algorithms](Duplicate_Detection_Algorithms.md) (21 shared connections)
- [Geospatial DBSCAN Hotspot Engine](Geospatial_DBSCAN_Hotspot_Engine.md) (19 shared connections)
- [SLA Prediction API Server](SLA_Prediction_API_Server.md) (11 shared connections)
- [Anomaly Detection Engine & Preprocessor](Anomaly_Detection_Engine_&_Preprocessor.md) (10 shared connections)
- [Research Figures & Plot Generation](Research_Figures_&_Plot_Generation.md) (8 shared connections)
- [ML Training Pipelines & Feature Preprocessing](ML_Training_Pipelines_&_Feature_Preprocessing.md) (8 shared connections)
- [Urgency & Duration Parsing Engine](Urgency_&_Duration_Parsing_Engine.md) (6 shared connections)
- [Complaint Classifier & Text Prediction](Complaint_Classifier_&_Text_Prediction.md) (5 shared connections)
- [Multimodal Duplicate Ablation Study](Multimodal_Duplicate_Ablation_Study.md) (2 shared connections)
- [Complaint Classifier HTTP Server](Complaint_Classifier_HTTP_Server.md) (1 shared connections)
- [NagarMitra AI: System Architecture & Engineering Design](NagarMitra_AI-_System_Architecture_&_Engineering_Design.md) (1 shared connections)

## Source Files

- `ml/anomaly_detection/critical_leakage_test.py`
- `ml/complaint_classifier/api.py`
- `ml/complaint_classifier/test_classifier.py`
- `ml/server.py`
- `ml/severity_prediction/generate_plots.py`
- `ml/severity_prediction/generate_severity_dataset.py`
- `ml/severity_prediction/leakage_audit.py`
- `ml/sla_prediction/critical_leakage_test.py`
- `ml/urgency_prediction/test_urgency_engine.py`
- `ml/urgency_prediction/urgency_engine.py`
- `scripts/verify_leakage.py`

## Audit Trail

- EXTRACTED: 157 (96%)
- INFERRED: 7 (4%)
- AMBIGUOUS: 0 (0%)

---

*Part of the graphify knowledge wiki. See [index](index.md) to navigate.*