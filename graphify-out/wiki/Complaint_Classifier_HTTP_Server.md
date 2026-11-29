# Complaint Classifier HTTP Server

> 6 nodes · cohesion 0.53

## Key Concepts

- **PredictionAPIHandler** (6 connections) — `ml/complaint_classifier/api.py`
- **._set_cors_headers()** (4 connections) — `ml/complaint_classifier/api.py`
- **.do_GET()** (2 connections) — `ml/complaint_classifier/api.py`
- **.do_OPTIONS()** (2 connections) — `ml/complaint_classifier/api.py`
- **.do_POST()** (2 connections) — `ml/complaint_classifier/api.py`
- **BaseHTTPRequestHandler** (1 connections)

## Relationships

- [Model Leakage Audit & Test Servers](Model_Leakage_Audit_&_Test_Servers.md) (1 shared connections)

## Source Files

- `ml/complaint_classifier/api.py`

## Audit Trail

- EXTRACTED: 9 (100%)
- INFERRED: 0 (0%)
- AMBIGUOUS: 0 (0%)

---

*Part of the graphify knowledge wiki. See [index](index.md) to navigate.*