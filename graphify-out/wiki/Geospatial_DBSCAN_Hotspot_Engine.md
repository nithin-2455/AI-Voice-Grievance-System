# Geospatial DBSCAN Hotspot Engine

> 43 nodes · cohesion 0.10

## Key Concepts

- **sys** (37 connections)
- **random** (29 connections)
- **LocationHotspotEngine** (20 connections) — `ml/location_hotspot/hotspot_engine.py`
- **hotspot_engine.py** (17 connections) — `ml/location_hotspot/hotspot_engine.py`
- **location_hotspot/benchmark_scalability.py** (12 connections) — `ml/location_hotspot/benchmark_scalability.py`
- **evaluate_hotspots.py** (12 connections) — `ml/location_hotspot/evaluate_hotspots.py`
- **stability_analysis.py** (12 connections) — `ml/location_hotspot/stability_analysis.py`
- **.detect_hotspots()** (10 connections) — `ml/location_hotspot/hotspot_engine.py`
- **master_vs_raw_experiment.py** (10 connections) — `ml/location_hotspot/master_vs_raw_experiment.py`
- **math** (9 connections)
- **build_ground_truth.py** (9 connections) — `ml/duplicate_detection/build_ground_truth.py`
- **location_hotspot/api.py** (9 connections) — `ml/location_hotspot/api.py`
- **generate_benchmark_dataset()** (8 connections) — `ml/location_hotspot/evaluate_hotspots.py`
- **run_stability_analysis()** (8 connections) — `ml/location_hotspot/stability_analysis.py`
- **test_hotspot_engine.py** (8 connections) — `ml/location_hotspot/test_hotspot_engine.py`
- **run_scalability_benchmark()** (7 connections) — `ml/location_hotspot/benchmark_scalability.py`
- **generate_offset_location()** (5 connections) — `ml/duplicate_detection/build_ground_truth.py`
- **run_parameter_grid_search()** (5 connections) — `ml/location_hotspot/evaluate_hotspots.py`
- **.haversine_distance_meters()** (5 connections) — `ml/location_hotspot/hotspot_engine.py`
- **run_comparative_experiment()** (5 connections) — `ml/location_hotspot/master_vs_raw_experiment.py`
- **build_dataset()** (4 connections) — `ml/duplicate_detection/build_ground_truth.py`
- **generate_duplicate_heavy_dataset()** (4 connections) — `ml/location_hotspot/master_vs_raw_experiment.py`
- **.preprocess_complaints()** (3 connections) — `ml/location_hotspot/hotspot_engine.py`
- **round_1dp()** (3 connections) — `ml/location_hotspot/hotspot_engine.py`
- **.test_09_master_vs_raw_mode()** (3 connections) — `ml/location_hotspot/test_hotspot_engine.py`
- *... and 18 more nodes in this community*

## Relationships

- [Duplicate Detection Algorithms](Duplicate_Detection_Algorithms.md) (33 shared connections)
- [Model Leakage Audit & Test Servers](Model_Leakage_Audit_&_Test_Servers.md) (19 shared connections)
- [Research Figures & Plot Generation](Research_Figures_&_Plot_Generation.md) (14 shared connections)
- [ML Training Pipelines & Feature Preprocessing](ML_Training_Pipelines_&_Feature_Preprocessing.md) (9 shared connections)
- [Severity Model Evaluation & Ablation](Severity_Model_Evaluation_&_Ablation.md) (9 shared connections)
- [Hotspot Engine Spatial Clustering Tests](Hotspot_Engine_Spatial_Clustering_Tests.md) (5 shared connections)
- [Anomaly Detection Engine & Preprocessor](Anomaly_Detection_Engine_&_Preprocessor.md) (3 shared connections)
- [Hotspot Prediction HTTP Server](Hotspot_Prediction_HTTP_Server.md) (1 shared connections)
- [Multimodal Duplicate Ablation Study](Multimodal_Duplicate_Ablation_Study.md) (1 shared connections)
- [SLA Prediction API Server](SLA_Prediction_API_Server.md) (1 shared connections)

## Source Files

- `ml/duplicate_detection/build_ground_truth.py`
- `ml/location_hotspot/api.py`
- `ml/location_hotspot/benchmark_scalability.py`
- `ml/location_hotspot/evaluate_hotspots.py`
- `ml/location_hotspot/hotspot_engine.py`
- `ml/location_hotspot/master_vs_raw_experiment.py`
- `ml/location_hotspot/stability_analysis.py`
- `ml/location_hotspot/test_hotspot_engine.py`

## Audit Trail

- EXTRACTED: 177 (96%)
- INFERRED: 7 (4%)
- AMBIGUOUS: 0 (0%)

---

*Part of the graphify knowledge wiki. See [index](index.md) to navigate.*