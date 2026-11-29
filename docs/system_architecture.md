# NagarMitra AI: System Architecture & Engineering Design

**Project Name:** NagarMitra AI (Intelligent Public Grievance and Municipal Issue Management Platform)  
**Academic Context:** Final-Year B.Tech Major Project / IEEE Research Engineering  
**Version:** 5.0 (Production Architecture)

---

## 1. High-Level Architecture Overview

NagarMitra AI is architected as an event-driven, decoupled three-tier system integrating modern web technologies, asynchronous microservices, cloud-native storage, and automated machine learning pipelines:

```
[ Citizens / Field Officers / Municipal Administrators ]
                         │
                         ▼ HTTPS / HTTP (Port 80)
┌────────────────────────────────────────────────────────────────────────┐
│                        TIER 1: PRESENTATION LAYER                      │
│ - React 19 + Vite 8 Single Page Application (SPA)                      │
│ - Nginx Alpine Production Web Server & Reverse Proxy                   │
│ - Route-level code-splitting (React.lazy + Suspense)                   │
│ - Multilingual UI (English, Hindi, Kannada, Telugu)                    │
│ - Dual State Management (Client Contexts + Cloud Firestore Realtime)   │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │ /api/* Reverse Proxy
                                    ▼ HTTP (Port 5000)
┌────────────────────────────────────────────────────────────────────────┐
│                        TIER 2: BACKEND & API GATEWAY                   │
│ - Node.js 20 LTS + Express 5 Core API Engine                           │
│ - Sliding-Window In-Memory Rate Limiting (RFC Standard Headers)        │
│ - Production CORS Validation (Strict Domain Allowlist)                 │
│ - Role-Based Access Control (RBAC): citizen, officer, admin            │
│ - State Machine Transitions & Tamper-Evident Audit Logging             │
│ - Firebase Admin SDK (Privileged Backend Operations)                   │
└───────────────────────────────────┬────────────────────────────────────┘
         │                          │
         │ Direct Sync              │ Upstream HTTP JSON-RPC
         ▼                          ▼ (Port 8000)
┌────────────────────────┐  ┌────────────────────────────────────────────┐
│   CLOUD DATA STORAGE   │  │        TIER 3: AI/ML RESEARCH ENGINE       │
│ - Google Cloud         │  │ - Python 3.12 HTTP Server (Unified Daemon) │
│   Firestore (NoSQL DB) │  │ - C1: SGD Log-Loss Category Classifier     │
│ - Firebase Auth (JWT)  │  │ - C2: Multimodal Duplicate Engine          │
│ - Firebase Storage     │  │ - C3: DBSCAN Spatial Hotspot Engine        │
│   (Grievance Media)    │  │ - C4: Balanced Random Forest Severity      │
│                        │  │ - C5: SLA Breach Risk Predictor (RF)       │
│                        │  │ - C6: Spatiotemporal Isolation Forest      │
└────────────────────────┘  └────────────────────────────────────────────┘
```

---

## 2. Tier 1: React Frontend Architecture

- **Framework:** React 19 with Vite 8 bundler.
- **Styling Architecture:** Custom responsive design system coupled with utility-first Tailwind CSS.
- **Routing & Code Splitting:** `react-router-dom` v7. Route-based code-splitting is enforced using `React.lazy()` and `React.Suspense` with fallback spinners. High-complexity administrative modules (e.g., `ReportGrievancePage`, `AdminHotspotsPage`, `VerificationQueuePage`) are isolated into independent lazy chunks, reducing initial bundle weight by **34.4%** (from 1,642 kB to 1,077 kB uncompressed; 308 kB gzipped).
- **Client Services:**
  - `src/services/firebase/authService.js`: Authentication state listener, session persistence.
  - `src/services/firebase/grievanceService.js`: Grievance creation, client-side queries, realtime subscriptions.
  - `src/services/ai/aiClassificationService.js`: Client-to-Backend proxy for AI triage.
  - `src/services/sarvamSpeechService.js`: Automatic speech recognition and text-to-speech supporting Indian languages (Hindi, Kannada, Telugu, English).
- **Internationalization (`src/context/LanguageContext.jsx`):** Context-driven multilingual localization providing realtime translation and voice output.

---

## 3. Tier 2: Express Backend & Security Layer

- **Engine:** Node.js 20 runtime with Express.js 5.
- **Security Middlewares:**
  1. **Strict CORS Allowlist:** Evaluated dynamically at request inception (`server/index.js`). In production mode (`NODE_ENV=production`), wildcard origins (`*`) and unlisted origins fail safely with `403 Forbidden`.
  2. **Sliding-Window Rate Limiting (`server/middleware/rateLimiter.js`):** In-memory per-IP traffic regulation. General API endpoints are throttled to 180 requests/minute; compute-heavy AI microservice endpoints are capped at 60 requests/minute.
  3. **Mock Token Elimination:** Development tokens (`mock-token-*`, `test-token-*`) are strictly rejected with an exception when `NODE_ENV === 'production'`.
  4. **Payload Limiter:** Strict 10MB JSON and URL-encoded limits to prevent memory exhaustion attacks.
- **API Routing:**
  - `/api/health`, `/api/health/live`, `/api/health/ready`: Liveness and readiness monitoring.
  - `/api/complaints`: Secure grievance registration, officer progression, and verification.
  - `/api/ai/*`: Orchestrated coordinator routes dispatching to the Python AI engine with automatic fallback handling.
  - `/api/audit-logs`: RBAC-protected administrative audit trail.

---

## 4. Tier 3: Python AI/ML Microservice Architecture

- **Runtime:** Python 3.12 HTTP Server (`UnifiedAIHandler`).
- **Engine Execution Model:** Synchronous HTTP server listening on port 8000. All models are trained locally, serialized via `joblib`, and loaded into persistent memory during startup to eliminate cold-start latency.
- **Graceful Degradation:** If the Python microservice is down or unresponsive, `mlClient.js` catches the error, marks the AI subsystem as unavailable, and allows standard municipal workflow operations (such as manual complaint filing) to proceed without throwing 500 errors to citizens.

---

## 5. Grievance State Machine & Role-Based Access Control (RBAC)

The complaint lifecycle is governed by an explicit finite state machine enforced server-side:

```
[ Citizen Submits Grievance ]
             │
             ▼
       ┌───────────┐
       │ SUBMITTED │
       └─────┬─────┘
             │ Assigned to Field Officer
             ▼
       ┌───────────┐
       │ ASSIGNED  │
       └─────┬─────┘
             │ Officer Begins Work
             ▼
      ┌─────────────┐
      │ IN_PROGRESS │
      └──────┬──────┘
             │ Officer Submits Resolution Proof
             ▼
┌────────────────────────┐
│  RESOLUTION_SUBMITTED  │
└────────────┬───────────┘
             │ Department Admin Verifies Evidence
             ▼
┌────────────────────────┐
│   VERIFIED_RESOLVED    │
└────────────┬───────────┘
             │ Department Admin / Super Admin Final Sign-off
             ▼
        ┌──────────┐
        │  CLOSED  │ ◄─── (Terminal state; immutable)
        └──────────┘
```

### Role Authorization Matrix
| Action | Citizen | Field Officer | Dept Admin | Super Admin |
| :--- | :---: | :---: | :---: | :---: |
| Submit Grievance | Yes | No | No | No |
| View Own Submissions | Yes | N/A | N/A | N/A |
| View Department Inbox | No | Yes (Assigned Dept) | Yes (Assigned Dept) | Yes (All Depts) |
| Transition to IN_PROGRESS | No | Yes | Yes | Yes |
| Submit Resolution Evidence | No | Yes | Yes | Yes |
| Verify Resolution | No | No | Yes | Yes |
| Final Closure (CLOSED) | No | No | Yes | Yes |
| View Audit Logs | No | No | No | Yes |
| Anomaly / Hotspot Intelligence | No | No | Yes | Yes |

---

## 6. Audit Logging & Security Assurance

Every state transition and privileged action triggers an immutable audit log record containing:
- `complaintId`
- `actorId` & `actorRole`
- `action` (`COMPLAINT_CREATED`, `STATUS_CHANGED`, `ROLE_UPDATED`, etc.)
- `previousState` & `newState`
- `timestamp` (ISO 8601 UTC)
- `ipAddress`
These logs are indexed and restricted exclusively to Super Administrators.
