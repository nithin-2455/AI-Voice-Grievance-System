# Multimodal Duplicate Engine Tests

> 21 nodes · cohesion 0.10

## Key Concepts

- **TestMultimodalDuplicateEngine** (23 connections) — `ml/duplicate_detection/test_duplicate_engine.py`
- **.setUpClass()** (2 connections) — `ml/duplicate_detection/test_duplicate_engine.py`
- **.test_01_same_text_location_image_duplicate()** (1 connections) — `ml/duplicate_detection/test_duplicate_engine.py`
- **.test_02_different_wording_same_location_image()** (1 connections) — `ml/duplicate_detection/test_duplicate_engine.py`
- **.test_03_nearby_location_30m_duplicate()** (1 connections) — `ml/duplicate_detection/test_duplicate_engine.py`
- **.test_04_far_location_5km_not_duplicate()** (1 connections) — `ml/duplicate_detection/test_duplicate_engine.py`
- **.test_05_similar_text_3km_not_duplicate()** (1 connections) — `ml/duplicate_detection/test_duplicate_engine.py`
- **.test_06_same_location_different_category_safeguard()** (1 connections) — `ml/duplicate_detection/test_duplicate_engine.py`
- **.test_07_same_image_far_location_safeguard()** (1 connections) — `ml/duplicate_detection/test_duplicate_engine.py`
- **.test_08_no_image_pipeline_works()** (1 connections) — `ml/duplicate_detection/test_duplicate_engine.py`
- **.test_09_canonical_master_resolution()** (1 connections) — `ml/duplicate_detection/test_duplicate_engine.py`
- **.test_10_multiple_matches_selects_best()** (1 connections) — `ml/duplicate_detection/test_duplicate_engine.py`
- **.test_11_haversine_distance_accuracy()** (1 connections) — `ml/duplicate_detection/test_duplicate_engine.py`
- **.test_12_location_similarity_50m()** (1 connections) — `ml/duplicate_detection/test_duplicate_engine.py`
- **.test_13_location_similarity_500m()** (1 connections) — `ml/duplicate_detection/test_duplicate_engine.py`
- **.test_14_text_ngram_similarity_typos()** (1 connections) — `ml/duplicate_detection/test_duplicate_engine.py`
- **.test_16_missing_field_safety()** (1 connections) — `ml/duplicate_detection/test_duplicate_engine.py`
- **.test_17_candidate_retrieval_empty()** (1 connections) — `ml/duplicate_detection/test_duplicate_engine.py`
- **.test_18_similarity_score_transparency()** (1 connections) — `ml/duplicate_detection/test_duplicate_engine.py`
- **.test_19_medium_confidence_review()** (1 connections) — `ml/duplicate_detection/test_duplicate_engine.py`
- **.test_20_master_group_id_assignment()** (1 connections) — `ml/duplicate_detection/test_duplicate_engine.py`

## Relationships

- [Duplicate Detection Algorithms](Duplicate_Detection_Algorithms.md) (4 shared connections)

## Source Files

- `ml/duplicate_detection/test_duplicate_engine.py`

## Audit Trail

- EXTRACTED: 23 (96%)
- INFERRED: 1 (4%)
- AMBIGUOUS: 0 (0%)

---

*Part of the graphify knowledge wiki. See [index](index.md) to navigate.*