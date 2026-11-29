# Severity Prediction HTTP Server

> 6 nodes · cohesion 0.53

## Key Concepts

- **SeverityAPIHandler** (6 connections) — `ml/severity_prediction/api.py`
- **._set_cors_headers()** (4 connections) — `ml/severity_prediction/api.py`
- **.do_GET()** (2 connections) — `ml/severity_prediction/api.py`
- **.do_OPTIONS()** (2 connections) — `ml/severity_prediction/api.py`
- **.do_POST()** (2 connections) — `ml/severity_prediction/api.py`
- **BaseHTTPRequestHandler** (1 connections)

## Relationships

- [Severity Model Evaluation & Ablation](Severity_Model_Evaluation_&_Ablation.md) (1 shared connections)

## Source Files

- `ml/severity_prediction/api.py`

## Audit Trail

- EXTRACTED: 9 (100%)
- INFERRED: 0 (0%)
- AMBIGUOUS: 0 (0%)

---

*Part of the graphify knowledge wiki. See [index](index.md) to navigate.*