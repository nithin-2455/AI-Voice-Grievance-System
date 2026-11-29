# Urgency & Duration Parsing Engine

> 27 nodes · cohesion 0.10

## Key Concepts

- **TestUrgencyEngine** (12 connections) — `ml/urgency_prediction/test_urgency_engine.py`
- **.predict()** (12 connections) — `ml/urgency_prediction/urgency_engine.py`
- **UrgencyPredictor** (8 connections) — `ml/urgency_prediction/urgency_engine.py`
- **.test_02_routine_civic_complaint()** (3 connections) — `ml/urgency_prediction/test_urgency_engine.py`
- **.test_03_soon_significant_defect()** (3 connections) — `ml/urgency_prediction/test_urgency_engine.py`
- **.test_04_urgent_worsening_or_chronic_disruption()** (3 connections) — `ml/urgency_prediction/test_urgency_engine.py`
- **.test_05_immediate_acute_life_safety_hazard()** (3 connections) — `ml/urgency_prediction/test_urgency_engine.py`
- **.test_06_missing_duration_graceful_handling()** (3 connections) — `ml/urgency_prediction/test_urgency_engine.py`
- **.test_07_empty_text_fallback_baseline()** (3 connections) — `ml/urgency_prediction/test_urgency_engine.py`
- **.test_08_evidence_transparency_no_computer_vision()** (3 connections) — `ml/urgency_prediction/test_urgency_engine.py`
- **.test_09_severity_and_urgency_independence()** (3 connections) — `ml/urgency_prediction/test_urgency_engine.py`
- **check_has_evidence()** (3 connections) — `ml/urgency_prediction/urgency_engine.py`
- **.setUp()** (2 connections) — `ml/urgency_prediction/test_urgency_engine.py`
- **.test_01_urgency_levels_coverage()** (2 connections) — `ml/urgency_prediction/test_urgency_engine.py`
- **Verify evidence metadata transparently discloses absence of computer vision…** (1 connections) — `ml/urgency_prediction/test_urgency_engine.py`
- **Verify severity and urgency represent independent dimensions** (1 connections) — `ml/urgency_prediction/test_urgency_engine.py`
- **Verify all 4 standard urgency levels are defined** (1 connections) — `ml/urgency_prediction/test_urgency_engine.py`
- **Verify minor or cosmetic issues are classified as Routine** (1 connections) — `ml/urgency_prediction/test_urgency_engine.py`
- **Verify standard municipal defects without acute danger are classified as Soon** (1 connections) — `ml/urgency_prediction/test_urgency_engine.py`
- **Verify serious disruption or chronic prolonged delay is classified as Urgent** (1 connections) — `ml/urgency_prediction/test_urgency_engine.py`
- **Verify acute life-safety emergencies (snapped live wire, collapse) are…** (1 connections) — `ml/urgency_prediction/test_urgency_engine.py`
- **Verify complaints with no duration do not crash and do not fabricate duration…** (1 connections) — `ml/urgency_prediction/test_urgency_engine.py`
- **Verify empty input returns Routine baseline with uncalibrated confidence flag** (1 connections) — `ml/urgency_prediction/test_urgency_engine.py`
- **Extracts administrative evidence presence flag. Does NOT analyze image pixels.** (1 connections) — `ml/urgency_prediction/urgency_engine.py`
- **AI-Predicted Urgency Engine for NagarMitra AI. Assesses time-sensitivity based…** (1 connections) — `ml/urgency_prediction/urgency_engine.py`
- *... and 2 more nodes in this community*

## Relationships

- [Model Leakage Audit & Test Servers](Model_Leakage_Audit_&_Test_Servers.md) (6 shared connections)

## Source Files

- `ml/urgency_prediction/test_urgency_engine.py`
- `ml/urgency_prediction/urgency_engine.py`

## Audit Trail

- EXTRACTED: 31 (76%)
- INFERRED: 10 (24%)
- AMBIGUOUS: 0 (0%)

---

*Part of the graphify knowledge wiki. See [index](index.md) to navigate.*