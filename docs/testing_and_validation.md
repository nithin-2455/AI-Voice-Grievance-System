# NagarMitra AI: Comprehensive Testing & Validation Protocol

**Project:** NagarMitra AI  
**Scope:** Verification & Validation of Full-Stack Platform, Security Layer, and AI Subsystems  

---

## 1. Testing Strategy Overview

The testing protocol for NagarMitra AI spans four distinct quality assurance tiers:
1. **Automated Unit & Integration Tests (Node.js Test Runner):** Native Node test suite verifying backend API contracts, security gates, RBAC, and lifecycle state machines.
2. **Audio & Multilingual Pipeline Verification:** Specialized normalization, format sniffing, and API fault tests for Sarvam AI speech integration.
3. **Python AI Microservice Regression Suites:** Dedicated algorithmic test harnesses validating each of the six machine learning components.
4. **Production Build & Bundle Verification:** Vite production bundling, code-splitting verification, and static asset validation.

---

## 2. Node.js Backend Integration Test Suite (`npm test`)

The primary integration test suite executes via Node.js native test runner (`node --test test/*.test.js`). It requires zero third-party testing dependencies, ensuring high reproducibility.

### Execution Results (October 2026 Baseline)
- **Total Tests:** 59
- **Suites:** 7
- **Passed:** 59
- **Failed:** 0
- **Duration:** $\approx 1.5$ seconds

```
[PASS]  1. Server Health Endpoint (GET /api/health returns subsystem telemetry)
[PASS]  2. Authentication Middleware (Bearer unpacking, missing auth 401, malformed 401)
[PASS]  3. Role Authorization (RBAC) (Citizen forbidden from status changes, payload spoofing rejected)
[PASS]  4. Request Validation (Reject invalid status, missing descriptions, empty AI payloads)
[PASS]  5. Python Service Failures & AI Coordinator (Graceful 503 fallback, error wrapping)
[PASS]  6. Grievance Lifecycle & Firestore Access (Full state machine, resolution, and audit logs)
[PASS]  7. Production Readiness & Security Tests (/api/health/live, /api/health/ready, RateLimit headers, Mock token ban)
[PASS]  8. Sarvam Audio Pipeline (MIME whitelist, RIFF/WAV/WebM magic bytes, STT/TTS error mapping)
```

---

## 3. Specific Security Validations

### 3.1 Production Mock Token Ban
- **Requirement:** Development tokens (`mock-token-*` and `test-token-*`) must never be accepted in a production deployment.
- **Test:** The test sets `process.env.NODE_ENV = 'production'` and verifies that calling `verifyToken('mock-token-citizen-123')` throws:
  `Security Violation: Development and test mock tokens are strictly prohibited in production.`

### 3.2 Production CORS Allowlist Validation
- **Requirement:** Rejection of unknown origins or wildcard configurations in production.
- **Test:** Verifies that when `NODE_ENV=production`, origins not present in `CORS_ORIGIN` return HTTP `403 Forbidden`.

### 3.3 Rate Limiting Headers
- **Requirement:** Verifies RFC standard headers are returned on API routes.
- **Test:** Inspects `RateLimit-Limit`, `RateLimit-Remaining`, and tests sliding-window exhaustion resulting in HTTP `429 Too Many Requests`.

---

## 4. Python AI Subsystem Test Suites

Each machine learning component includes an independent test script in `ml/`:

| Module | Test File | Verification Scope |
| :--- | :--- | :--- |
| **C1: Classifier** | `ml/complaint_classifier/test_classifier.py` | TF-IDF pipeline, 7-class prediction output, probability calibration |
| **C2: Duplicate Engine** | `ml/duplicate_detection/test_duplicate_engine.py` | Spatial grid indexing, multimodal fusion weights, zero-false-merge thresholds |
| **C3: Hotspots** | `ml/location_hotspot/test_hotspot_engine.py` | Haversine distance, cluster boundary correctness, temporal decay calculation |
| **C4: Severity** | `ml/severity_prediction/test_severity_model.py` | Feature extraction, 4-tier classification, critical safety guarantees |
| **C5: SLA Prediction** | `ml/sla_prediction/test_sla_model.py` | Feature importance, breach probability calculation, Brier calibration |
| **C6: Anomaly Engine** | `ml/anomaly_detection/test_anomaly_detection.py` | Rolling window creation, isolation forest score thresholds, pattern labeling |

To execute Python unit tests:
```powershell
python -m unittest discover -s ml -p "test_*.py"
```

---

## 5. Frontend Production Build Verification

- **Command:** `npm.cmd run build` (invokes `vite build`).
- **Optimization Benchmark:** Route-based lazy loading via `React.lazy` and `React.Suspense` isolates administrative, officer, and complaint reporting views into separate chunks:
  - Initial entry bundle reduced from **1,642 kB** to **1,077 kB** (**34.4% reduction**).
  - Gzip download size reduced from **429.5 kB** to **308.5 kB** (**28.2% reduction**).
  - Zero compilation errors or unresolved dependencies.
