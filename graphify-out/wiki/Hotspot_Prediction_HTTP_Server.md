# Hotspot Prediction HTTP Server

> 6 nodes · cohesion 0.53

## Key Concepts

- **HotspotAPIHandler** (6 connections) — `ml/location_hotspot/api.py`
- **._set_cors_headers()** (4 connections) — `ml/location_hotspot/api.py`
- **.do_GET()** (2 connections) — `ml/location_hotspot/api.py`
- **.do_OPTIONS()** (2 connections) — `ml/location_hotspot/api.py`
- **.do_POST()** (2 connections) — `ml/location_hotspot/api.py`
- **BaseHTTPRequestHandler** (1 connections)

## Relationships

- [Geospatial DBSCAN Hotspot Engine](Geospatial_DBSCAN_Hotspot_Engine.md) (1 shared connections)

## Source Files

- `ml/location_hotspot/api.py`

## Audit Trail

- EXTRACTED: 9 (100%)
- INFERRED: 0 (0%)
- AMBIGUOUS: 0 (0%)

---

*Part of the graphify knowledge wiki. See [index](index.md) to navigate.*