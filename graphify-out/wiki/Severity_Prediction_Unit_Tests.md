# Severity Prediction Unit Tests

> 28 nodes · cohesion 0.07

## Key Concepts

- **TestSeverityEngine** (16 connections) — `ml/severity_prediction/test_severity_model.py`
- **.test_02_feature_extraction()** (3 connections) — `ml/severity_prediction/test_severity_model.py`
- **.setUpClass()** (2 connections) — `ml/severity_prediction/test_severity_model.py`
- **.test_01_artifact_existence()** (2 connections) — `ml/severity_prediction/test_severity_model.py`
- **.test_03_prediction_output_structure()** (2 connections) — `ml/severity_prediction/test_severity_model.py`
- **.test_04_four_severity_classes()** (2 connections) — `ml/severity_prediction/test_severity_model.py`
- **.test_05_missing_fields_resilience()** (2 connections) — `ml/severity_prediction/test_severity_model.py`
- **.test_06_batch_prediction()** (2 connections) — `ml/severity_prediction/test_severity_model.py`
- **.test_07_deterministic_inference()** (2 connections) — `ml/severity_prediction/test_severity_model.py`
- **.test_08_component_2_and_3_features()** (2 connections) — `ml/severity_prediction/test_severity_model.py`
- **.test_09_prolonged_road_obstruction_five_weeks()** (2 connections) — `ml/severity_prediction/test_severity_model.py`
- **.test_10_low_confidence_hazard_human_review_flag()** (2 connections) — `ml/severity_prediction/test_severity_model.py`
- **.test_11_routine_complaints_not_escalated_to_critical()** (2 connections) — `ml/severity_prediction/test_severity_model.py`
- **.test_12_acute_hazard_emergency_escalation()** (2 connections) — `ml/severity_prediction/test_severity_model.py`
- **.test_13_missing_duration_and_evidence_transparency()** (2 connections) — `ml/severity_prediction/test_severity_model.py`
- **Verify deterministic predictions across repeated calls** (1 connections) — `ml/severity_prediction/test_severity_model.py`
- **Verify inclusion of master issue count and hotspot priority score** (1 connections) — `ml/severity_prediction/test_severity_model.py`
- **Verify that a road obstruction continued for five weeks is predicted as HIGH…** (1 connections) — `ml/severity_prediction/test_severity_model.py`
- **Verify that high-impact hazards with low model confidence (<0.50) trigger…** (1 connections) — `ml/severity_prediction/test_severity_model.py`
- **Verify routine civic complaints (pothole, dripping tap, missing bin lid) are…** (1 connections) — `ml/severity_prediction/test_severity_model.py`
- **Verify acute life-safety emergencies (snapped live wire, collapse, toxic…** (1 connections) — `ml/severity_prediction/test_severity_model.py`
- **Verify complaints with missing duration do not fabricate duration factors, and…** (1 connections) — `ml/severity_prediction/test_severity_model.py`
- **Verify model artifact files exist on disk** (1 connections) — `ml/severity_prediction/test_severity_model.py`
- **Verify engineered features are cleanly extracted without leakage and routine…** (1 connections) — `ml/severity_prediction/test_severity_model.py`
- **Verify single record prediction output format** (1 connections) — `ml/severity_prediction/test_severity_model.py`
- *... and 3 more nodes in this community*

## Relationships

- [Severity Model Evaluation & Ablation](Severity_Model_Evaluation_&_Ablation.md) (4 shared connections)

## Source Files

- `ml/severity_prediction/test_severity_model.py`

## Audit Trail

- EXTRACTED: 30 (97%)
- INFERRED: 1 (3%)
- AMBIGUOUS: 0 (0%)

---

*Part of the graphify knowledge wiki. See [index](index.md) to navigate.*