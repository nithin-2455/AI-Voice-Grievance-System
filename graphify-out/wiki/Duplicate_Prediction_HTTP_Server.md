# Duplicate Prediction HTTP Server

> 6 nodes · cohesion 0.53

## Key Concepts

- **DuplicateAPIHandler** (6 connections) — `ml/duplicate_detection/api.py`
- **._set_cors_headers()** (4 connections) — `ml/duplicate_detection/api.py`
- **.do_GET()** (2 connections) — `ml/duplicate_detection/api.py`
- **.do_OPTIONS()** (2 connections) — `ml/duplicate_detection/api.py`
- **.do_POST()** (2 connections) — `ml/duplicate_detection/api.py`
- **BaseHTTPRequestHandler** (1 connections)

## Relationships

- [Duplicate Detection Algorithms](Duplicate_Detection_Algorithms.md) (1 shared connections)

## Source Files

- `ml/duplicate_detection/api.py`

## Audit Trail

- EXTRACTED: 9 (100%)
- INFERRED: 0 (0%)
- AMBIGUOUS: 0 (0%)

---

*Part of the graphify knowledge wiki. See [index](index.md) to navigate.*