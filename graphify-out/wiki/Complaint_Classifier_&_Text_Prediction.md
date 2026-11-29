# Complaint Classifier & Text Prediction

> 18 nodes · cohesion 0.14

## Key Concepts

- **TestComplaintClassifier** (14 connections) — `ml/complaint_classifier/test_classifier.py`
- **ComplaintClassifier** (11 connections) — `ml/complaint_classifier/predict.py`
- **.predict()** (3 connections) — `ml/complaint_classifier/predict.py`
- **.test_11_configurable_threshold_and_manual_selection_message()** (3 connections) — `ml/complaint_classifier/test_classifier.py`
- **run_server()** (2 connections) — `ml/complaint_classifier/api.py`
- **.preprocess()** (2 connections) — `ml/complaint_classifier/predict.py`
- **.setUpClass()** (2 connections) — `ml/complaint_classifier/test_classifier.py`
- **.__init__()** (1 connections) — `ml/complaint_classifier/predict.py`
- **.test_01_model_loads_successfully()** (1 connections) — `ml/complaint_classifier/test_classifier.py`
- **.test_02_predict_pothole_road_complaint()** (1 connections) — `ml/complaint_classifier/test_classifier.py`
- **.test_03_predict_sewage_drainage_complaint()** (1 connections) — `ml/complaint_classifier/test_classifier.py`
- **.test_04_predict_garbage_complaint()** (1 connections) — `ml/complaint_classifier/test_classifier.py`
- **.test_05_predict_water_burst_complaint()** (1 connections) — `ml/complaint_classifier/test_classifier.py`
- **.test_06_predict_streetlight_complaint()** (1 connections) — `ml/complaint_classifier/test_classifier.py`
- **.test_07_handle_empty_input()** (1 connections) — `ml/complaint_classifier/test_classifier.py`
- **.test_08_handle_unusual_noise_text()** (1 connections) — `ml/complaint_classifier/test_classifier.py`
- **.test_09_low_confidence_flag_and_recommendation_note()** (1 connections) — `ml/complaint_classifier/test_classifier.py`
- **.test_10_municipal_routing_benchmarks()** (1 connections) — `ml/complaint_classifier/test_classifier.py`

## Relationships

- [Model Leakage Audit & Test Servers](Model_Leakage_Audit_&_Test_Servers.md) (5 shared connections)
- [ML Training Pipelines & Feature Preprocessing](ML_Training_Pipelines_&_Feature_Preprocessing.md) (1 shared connections)

## Source Files

- `ml/complaint_classifier/api.py`
- `ml/complaint_classifier/predict.py`
- `ml/complaint_classifier/test_classifier.py`

## Audit Trail

- EXTRACTED: 24 (89%)
- INFERRED: 3 (11%)
- AMBIGUOUS: 0 (0%)

---

*Part of the graphify knowledge wiki. See [index](index.md) to navigate.*