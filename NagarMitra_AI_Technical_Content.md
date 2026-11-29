# NagarMitra AI: Intelligent Public Grievance and Municipal Issue Management Platform
## Comprehensive Technical Documentation & System Specification Package

---

### Executive Metadata & Document Provenance
* **Project Name:** NagarMitra AI (CivicPulse AI Architecture)
* **Application Nature:** Enterprise Smart Municipal Public Grievance Redressal & Decision Support Platform
* **Primary Target Users:** Citizens, Field Officers, Municipal Department Administrators, Super Administrators (City Commissioners)
* **Underlying Technology Stack:** React 19 + Vite 8 (Frontend SPA), Node.js Express 5 (Trusted Backend Gateway), Python 3.12 (Unified AI/ML Microservice), Firebase Auth / Cloud Firestore / Firebase Storage (Cloud State & Persistence), Sarvam AI (Indian Language Speech & Translation Gateway), Docker & Docker Compose (Containerized Microservices).
* **Source Code Base Directory:** `C:\Users\nithi\OneDrive\Documents\Smart-Grievance-System`

---

## SECTION 1: PROJECT OVERVIEW

### 1.1 Project Title
**NagarMitra AI: Intelligent Public Grievance and Municipal Issue Management Platform** (internal architectural codename: *CivicPulse AI*).

### 1.2 Problem Statement
Urban local bodies and municipal corporations struggle with fragmented, reactive grievance management systems. Existing civic complaint portals suffer from:
1. High operational friction for illiterate or rural citizens who cannot easily type English text or navigate rigid dropdown forms.
2. Inefficient administrative triage, resulting in misrouted complaints, duplicate investigations of the same physical problem, and lack of spatial clustering.
3. Completely reactive SLA tracking that only notifies supervisory staff *after* resolution deadlines have already breached.
4. Absence of evidence-backed closure validation, where officers can close grievances without verifiable before/after photographic proof.
5. Lack of automated early warning systems for emerging municipal crises (e.g., localized water contamination outbreaks, monsoon drain blockages, or abnormal report floods).

### 1.3 Existing Systems and Their Limitations
Traditional municipal portals (e.g., CPGRAMS, state-level portal forms) exhibit significant architectural and operational deficiencies:
* **Manual Department Routing:** Citizens must manually pick the correct administrative department (e.g., choosing between Public Works, Sewerage, or Highways). Misrouted grievances bounce across departments for weeks before triage.
* **Text-Centric & Language Barrier:** Most interfaces require structured text in official languages. Citizens speaking colloquial Tamil, Kannada, Hindi, or code-mixed speech (e.g., Tanglish, Hinglish) are systematically excluded.
* **Duplicate Blindness:** When 50 citizens report the same massive pothole on a major arterial road, traditional systems generate 50 separate tickets, creating redundant officer dispatches and administrative backlog.
* **Reactive SLA Timers:** Static countdown timers sound alarms only when deadlines expire, providing zero predictive risk mitigation.
* **Lack of Independent Quality Verification:** Tickets are often marked "Resolved" by field staff with no mandatory photographic proof or verification gate by senior engineers.
* **Privacy Deficits:** Public portals either expose citizens' personal identifying information (PII) like phone numbers and email addresses publicly, or completely obscure public grievance tracking.

### 1.4 Proposed System (NagarMitra AI)
NagarMitra AI transforms municipal grievance redressal into an intelligent, proactive, multimodal governance ecosystem:
1. **Conversational Multilingual Voice Ingestion:** Citizens can report issues through a hands-free conversational voice assistant supporting English, Tamil, Kannada, and Hindi, powered by Sarvam AI.
2. **Deterministic Entity & Field Extraction:** Spoken transcripts are automatically parsed into structured drafts with extracted category, problem type, landmark, district, and village without hallucination.
3. **Automated Departmental Classification:** A calibrated Linear SGD classifier with TF-IDF unigrams and bigrams automatically categorizes grievances into 7 municipal departments with 100% benchmark fidelity.
4. **Multimodal Duplicate Detection & Master Issue Consolidation:** Combines Haversine geographic distance decay, NLP text similarity, and perceptual image hashing (pHash) to link repeat complaints to a single "Master Issue" while aggregating citizen upvotes.
5. **DBSCAN Spatial Hotspot Clustering:** Automatically identifies geographic clusters of civic failure using spherical Haversine DBSCAN and prioritizes them with an explainable multi-factor scoring formula.
6. **Machine Learning Severity Prediction:** A Random Forest classifier evaluates incoming grievances across linguistic urgency, category risk, and spatial density to assign standard severity tiers (`LOW`, `MEDIUM`, `HIGH`, `CRITICAL`).
7. **Proactive SLA Breach Risk Forecasting:** Evaluates submission-time ($t=0$) temporal, spatial, and administrative features using a calibrated Random Forest to alert supervisors of high-risk complaints immediately upon submission.
8. **Unsupervised Spatiotemporal Anomaly Detection:** An Isolation Forest model monitors 4-hour aggregated operational windows to detect volume spikes, duplicate floods, and localized severity shifts.
9. **Four-Tier Role-Based Governance with Verification Gate:** Citizens submit, Officers investigate and submit photographic resolution proof, Department Admins verify resolution before formal closure, and Super Admins oversee municipality-wide health.
10. **Three-Tier Visibility & PII Redaction:** Complaints can be `PUBLIC`, `PRIVATE`, or `SENSITIVE`. Public feeds strictly redact phone numbers, emails, and exact coordinates to ward-level landmarks.

### 1.5 Project Objectives
* Eliminate manual department dispatch through NLP-based automatic category routing.
* Lower accessibility barriers for diverse citizens via natural voice reporting in regional Indian languages.
* Prevent administrative resource waste by clustering duplicates into consolidated Master Issues.
* Shift municipal administration from reactive penalty monitoring to proactive SLA breach prevention.
* Establish immutable auditability and transparent evidence verification for municipal resolutions.
* Protect citizen privacy through cross-service Firestore and Firebase Storage access controls.

### 1.6 Scope
* **Functional Scope:** Covers the complete complaint lifecycle from citizen voice/form submission, AI categorization, deduplication, officer field assignment, resolution proof submission, admin verification, closure, and citizen star feedback.
* **Geographical Scope:** Configured for municipal corporation boundaries with built-in district and village hierarchical master data (e.g., Chennai and Tamil Nadu urban districts).
* **Departmental Scope:** Roads & Infrastructure, Drainage & Sewerage, Sanitation & Solid Waste, Water Supply & Quality, Electricity & Streetlights, Public Works, and General Operations.
* **Deployment Scope:** Single-host containerized deployment via Docker Compose or standalone development execution.

### 1.7 Main Features
* **Multilingual Speech-to-Text & Text-to-Speech:** Real-time audio recording, binary container inspection (WebM, WAV, OGG, MP3), transcription, and natural speech response playback.
* **Dynamic Intelligent Form Pre-filling:** Auto-extracts complaint category, problem type, landmark, district, and village from voice transcripts without overwriting citizen manual edits.
* **On-Demand Complaint Translation:** Translates regional citizen complaints into the officer's preferred language while preserving the original verbatim submission.
* **Master Issue Clustering & Citizen Upvoting:** Allows citizens to upvote existing neighborhood master issues rather than filing duplicate tickets.
* **Spatial Hotspot Map & BallTree Optimization:** Visualizes geographic concentrations of civic issues with automated density, severity, and SLA risk breakdowns.
* **Strict Resolution Verification Queue:** Enforces that grievances cannot be marked `CLOSED` until an authorized administrator verifies photographic evidence of rectification.
* **Citizen Feedback Loop:** A 7-question structured survey for formally closed complaints that rates officer service, timeliness, and satisfaction.
* **Immutable Audit Trail:** Server-enforced, append-only audit logging recording all state transitions, user logins, and administrative actions.

### 1.8 Target Users
* **Citizens:** Individuals reporting civic failures, tracking progress, upvoting neighborhood issues, and rating completed work.
* **Field Officers:** Departmental field engineers who acknowledge complaints, inspect sites, and upload resolution proof.
* **Department Administrators:** Executive engineers overseeing departmental queues, approving SLA extension requests, and verifying resolution evidence.
* **Super Administrators (Municipal Commissioners):** City executives who manage departments, reallocate municipal budgets, inspect anomaly alerts, and audit system logs.

### 1.9 Functional Requirements
1. **FR-1 (Auth):** The system shall authenticate users via Firebase Authentication and assign trusted roles (`citizen`, `officer`, `department_admin`, `super_admin`).
2. **FR-2 (Filing):** Citizens shall file complaints via structured web forms or interactive voice conversations.
3. **FR-3 (AI Routing):** The system shall classify complaint text into municipal departments with associated confidence scores.
4. **FR-4 (Deduplication):** The system shall check incoming complaints against existing open complaints within a 1,000-meter radius and flag potential duplicates.
5. **FR-5 (Hotspots):** The system shall cluster open complaints using DBSCAN with spherical distance metrics and compute priority scores.
6. **FR-6 (SLA Forecasting):** The system shall estimate the probability of response SLA breach at submission time ($t=0$).
7. **FR-7 (Anomaly Detection):** The system shall scan operational windows to identify volume spikes and duplicate concentration anomalies.
8. **FR-8 (Evidence Verification):** The system shall require photographic evidence before transition to `RESOLUTION_SUBMITTED` and require admin sign-off for `VERIFIED_RESOLVED`.
9. **FR-9 (Feedback):** The system shall present a 7-question feedback form upon complaint closure and compute aggregate officer ratings.
10. **FR-10 (Audit):** The system shall append an immutable audit log entry for every status update, visibility change, and administrative action.

### 1.10 Non-Functional Requirements
1. **NFR-1 (Security & Privacy):** Submitter PII (phone number, email, exact GPS coordinates) must be stripped from public feed responses.
2. **NFR-2 (Resilience & Graceful Degradation):** If the Python AI microservice or Sarvam Voice Gateway is offline, complaint ingestion must succeed via fallback manual routing.
3. **NFR-3 (Performance):** Hotspot clustering and deduplication queries must execute in sub-millisecond times for up to 10,000 spatial points via BallTree indexing.
4. **NFR-4 (Explainability):** All AI decisions (severity elevation, duplicate linking, SLA risk, anomalies) must return human-readable natural language explanations.
5. **NFR-5 (Internationalization):** The frontend UI must provide seamless localization across English, Tamil, Kannada, and Hindi.

### 1.11 Expected Benefits
* 60% reduction in municipal complaint triage time through automated categorization.
* 40% reduction in duplicate investigation dispatches through Master Issue consolidation.
* Early mitigation of SLA breaches by alerting department supervisors within minutes of complaint submission.
* Higher citizen trust through transparent resolution evidence verification and PII protection.
* Digital inclusion for non-literate and regional language citizens via voice interactions.

### 1.12 System Limitations
* Offline operation cannot communicate with Sarvam AI or Firebase Cloud endpoints when internet connectivity is absent.
* Perceptual image hashing operates only on supported raster formats (JPEG, PNG, WebP) and requires accessible image URLs or Base64 data.
* Cold start latency on free-tier upstream AI APIs can introduce up to 2–3 second delays on voice transcription if not cached.
* The prototype includes an in-memory fallback store when Firebase Admin private keys are not supplied in local development.

---

## SECTION 2: SYSTEM ARCHITECTURE

```
+-------------------------------------------------------------------------+
|                              CITIZEN BROWSER                            |
|             React 19 + Vite 8 SPA (TailwindCSS, Lucide Icons)           |
|                                                                         |
|   +-------------------+  +-------------------+  +-------------------+   |
|   | Public Feed / Track|  | Citizen Dashboard |  | Conversational    |   |
|   | & Community View  |  | & Report Form     |  | Voice Assistant   |   |
|   +-------------------+  +-------------------+  +-------------------+   |
+-----------|-------------------------|-------------------------|---------+
            |                         |                         |
       HTTP / REST               HTTP / REST              WebSocket / HTTP
       (Public API)             (Auth Bearer)             (Voice Gateway)
            |                         |                         |
            v                         v                         v
+-------------------------------------------------------------------------+
|                  TRUSTED NODE.JS EXPRESS BACKEND (Port 5000)            |
|                                                                         |
|   +-------------------+  +-------------------+  +-------------------+   |
|   | Rate Limiters     |  | authMiddleware    |  | rbacMiddleware    |   |
|   | (Express-RateLimit|  | (Token Verify)    |  | (Role Validation) |   |
|   +-------------------+  +-------------------+  +-------------------+   |
|                                                                         |
|   +-----------------------------------------------------------------+   |
|   | Route Controllers:                                              |   |
|   | - /api/complaints   - /api/voice/transcribe  - /api/analytics   |   |
|   | - /api/ai/*         - /api/voice/synthesize  - /api/audit-logs  |   |
|   | - /api/health       - /api/voice/translate                      |   |
|   +-----------------------------------------------------------------+   |
+-----------|-------------------------|-------------------------|---------+
            |                         |                         |
       gRPC / REST               HTTP / REST              HTTPS / REST
            |                         |                         |
            v                         v                         v
+-----------------------+ +-----------------------+ +---------------------+
|  FIREBASE SERVICES    | | PYTHON AI MICROSERVICE| |   SARVAM AI CLOUD   |
|                       | |      (Port 8000)      | |                     |
| - Firebase Auth       | |                       | | - Speech-to-Text    |
| - Cloud Firestore     | | - Comp 1: SGD Linear  | |   (saaras:v4)       |
|   (3-tier security)   | | - Comp 2: Multimodal  | | - Text-to-Speech    |
| - Firebase Storage    | | - Comp 3: DBSCAN Geo  | |   (bulbul:v3)       |
|   (Evidence buckets)  | | - Comp 4: RF Severity | | - Translation       |
|                       | | - Comp 5: RF SLA Risk | |   (mayura:v1)       |
|                       | | - Comp 6: Isol. Forest| |                     |
+-----------------------+ +-----------------------+ +---------------------+
```

### 2.1 React Frontend Architecture
* **Framework:** React 19.2.8 with Vite 8.2.0 build toolchain.
* **Routing:** `react-router-dom` 7.18.2 with code-split lazy routes (`React.lazy()`) and role-based guards (`RoleGuard.jsx`, `ProtectedRoute`).
* **Styling & Icons:** TailwindCSS 3.4.17 with PostCSS 8.4.38 and Lucide-React 1.32.0.
* **State & Contexts:**
  * `LanguageContext.jsx`: Manages active language (`en`, `ta`, `kn`, `hi`), direction, and loads translation strings from `src/i18n/`.
  * `ThemeContext.jsx`: Manages municipal role-specific themes (`src/theme/roleThemes.js`).
* **Client-Side AI & Services:** Direct client abstraction layers in `src/services/` that interface with either the Node.js backend or Firebase Client SDK.

### 2.2 Node.js and Express Backend
* **Runtime:** Node.js 20+ ES Modules (`"type": "module"` in `package.json`).
* **Framework:** Express 5.3.0.
* **CORS Security:** Configured in `server/index.js` with explicit origin allowlist support; rejects wildcards in production.
* **Rate Limiting:** `server/middleware/rateLimiter.js` implements token-bucket rate limiting via `express-rate-limit`:
  * API Limiter: 100 requests per 15-minute window.
  * AI Coordinator Limiter: 30 calls per minute.
  * Voice Gateway Limiter: 60 calls per minute.

### 2.3 Python AI Service Architecture
* **Runtime:** Python 3.12 (as specified in `ml/requirements.txt` and `ml/Dockerfile`).
* **Server Framework:** Pure Python `http.server.HTTPServer` with custom `BaseHTTPRequestHandler` in `ml/server.py`.
* **Zero External Heavy Web Frameworks:** Employs lightweight, high-performance request dispatching to minimize Docker container overhead.
* **Component Pre-loading:** Pre-loads all 6 machine learning models into memory on server boot (`ml/server.py:291-310`) to eliminate on-demand model deserialization latency.

### 2.4 Firebase Authentication & Cloud Firestore
* **Client SDK:** `firebase` 12.17.1.
* **Admin SDK:** `firebase-admin` 14.5.0 and `@google-cloud/firestore` 9.1.0.
* **Server-Side Token Verification:** All mutating backend routes invoke `authenticateToken` (`server/middleware/authMiddleware.js`), which verifies the cryptographic signature of the Bearer ID token.
* **Database Organization:** Cloud Firestore document database organized under deterministic root collections with granular security rules.

### 2.5 Firebase Storage
* **Purpose:** Stores photographic evidence of civic issues (citizen uploads) and resolution verification evidence (officer uploads).
* **Cross-Service Security Rules:** `storage.rules` cross-references Cloud Firestore document metadata (`firestore.get(...)`) to verify ownership and 3-tier visibility before granting image download access.

### 2.6 Sarvam AI Integration
* **Architecture:** Implemented as a **Server-Side Voice Gateway** (`server/services/sarvamGatewayService.js`).
* **Secret Protection:** The browser client NEVER receives the `SARVAM_API_KEY`. The browser records audio and posts it to `/api/voice/transcribe`; the Express backend attaches the authorization header and proxies to Sarvam AI.
* **Audio Header Inspection:** Inspects raw binary bytes (EBML for WebM, RIFF for WAV, OggS for Ogg, ID3/sync for MP3) before dispatching to Sarvam.
* **Prompt Caching:** Server-side LRU cache (`serverTtsPromptCache`) stores Base64 audio for common assistant prompts (up to 300 characters) for 24 hours to reduce latency.

### 2.7 Docker and Docker Compose
Configured in `docker-compose.yml`:
* `ai-service`: Python 3.12 container exposing port 8000 on `nagarmitra-network`.
* `backend`: Node.js container exposing port 5000, linked to `ai-service` via internal DNS `http://ai-service:8000`.
* `frontend`: Nginx container exposing port 80, serving optimized production Vite SPA bundle and reverse-proxying `/api/` traffic.

### 2.8 Data Flow: Complaint Submission to Resolution
```
1. Citizen speaks/types -> 2. Field Extraction parses draft -> 3. Category Classifier verifies Department
4. Duplicate Detection checks 1km radius -> 5. Complaint saved to Firestore (Status: SUBMITTED)
6. SLA Predictor calculates breach risk -> 7. Officer acknowledges (Status: SEEN)
8. Officer resolves & uploads photo (Status: RESOLUTION_SUBMITTED)
9. Dept Admin verifies proof (Status: VERIFIED_RESOLVED) -> 10. Grievance Formally CLOSED
11. Citizen submits 7-question Feedback Survey -> 12. Officer Performance score updated
```

### 2.9 Error Handling and Service Health Checks
* **Liveness:** `GET /api/health/live` returns HTTP 200 `{ status: "alive" }`.
* **Readiness:** `GET /api/health/ready` validates production CORS configuration, Firebase Admin configuration, and upstream Python ML connectivity. Returns HTTP 503 if any critical dependency is degraded.
* **Resilient Fallback:** When Python ML is unreachable, `aiClassificationService.js` and `grievanceService.js` catch errors and route complaints to `DEPT_GENERAL` with an explainable `isFallback: true` flag.

---

## SECTION 3: SOURCE CODE AND MODULE DETAILS

### 3.1 Citizen Registration & Authentication
* **Source Files:** `src/services/firebase/authService.js`, `server/services/firebaseAdmin.js`, `server/middleware/authMiddleware.js`.
* **Key Functions:** `registerCitizen(email, password, displayName, phone)`, `loginUser(email, password)`, `verifyToken(token)`.
* **Processing Logic:** 
  1. Creates Firebase Auth user record.
  2. Creates matching Firestore document in `users/{uid}` strictly with `role: 'citizen'` and `accountStatus: 'active'`.
  3. Security rules in `firestore.rules:46-63` prohibit users from elevating their own role or changing their assigned department.

### 3.2 Complaint Ingestion & Submission
* **Source Files:** `src/services/firebase/grievanceService.js`, `server/routes/complaintRoutes.js`.
* **Key Functions:** `createGrievance(complaintData)`, `POST /api/complaints`.
* **Input:** Complaint payload (title, description, categoryId, location, visibility, mediaUrls).
* **Processing Logic:**
  1. Validates title (min 3 chars) and description (min 10 chars).
  2. Resolves official department code using `getDepartmentForCategory(categoryId)` (`src/models/schema.js`).
  3. Computes initial response SLA deadline ($t_0 + \text{responseSlaHours}$) and resolution SLA deadline ($t_0 + \text{resolutionSlaHours}$).
  4. Generates unique human-readable grievance ID (e.g., `GRV-1792600241033-484`).
  5. Enforces initial status strictly as `SUBMITTED`.
  6. Writes to Cloud Firestore `complaints/{id}` and appends an entry to `audit_logs`.

```javascript
// Excerpt from server/routes/complaintRoutes.js:145-162
const complaintDoc = {
  id: grievanceId,
  grievanceId,
  citizenId: req.user.uid,
  citizenName: req.user.name || 'Anonymous Citizen',
  title: title.trim(),
  description: description.trim(),
  categoryId: categoryId || 'other',
  departmentId: deptInfo.departmentCode,
  departmentName: deptInfo.departmentName,
  status: 'SUBMITTED',
  visibility: visibility || 'PUBLIC',
  isSensitive: Boolean(isSensitive),
  location: { lat, lng, address, district, village },
  createdAt: nowIso,
  updatedAt: nowIso
};
```

### 3.3 Three-Tier Visibility & PII Sanitization
* **Source File:** `server/routes/complaintRoutes.js:255-335`.
* **Key Endpoint:** `GET /api/complaints/public`.
* **Processing Logic:**
  1. Only documents with `visibility == 'PUBLIC'` and `isSensitive == false` are returned.
  2. Redacts submitter email (`[PROTECTED]`), phone (`[PROTECTED]`), and citizen ID (`[REDACTED]`).
  3. Strips exact float latitude and longitude, returning only generalized ward/village/district text to prevent physical stalking.

### 3.4 Complaint Lifecycle Status Transitions
* **Source File:** `server/routes/complaintRoutes.js:476-655`.
* **Key Endpoint:** `PATCH /api/complaints/:id/status`.
* **Authorized Roles:** `officer`, `department_admin`, `super_admin`.
* **Allowed Transitions:**
  * `SUBMITTED` -> `SEEN` (Officer acknowledges; records `seenAt`).
  * `SEEN` -> `IN_PROGRESS` (Field work commenced).
  * `IN_PROGRESS` -> `RESOLUTION_SUBMITTED` (Officer uploads after-photos; records `verificationSubmittedAt`).
  * `RESOLUTION_SUBMITTED` -> `VERIFIED_RESOLVED` (Department Admin inspects proof and approves).
  * `RESOLUTION_SUBMITTED` -> `REWORK_REQUIRED` (Admin rejects evidence with structured reason).
  * `VERIFIED_RESOLVED` -> `CLOSED` (Department Admin formally archives complaint; records `closedAt`).
* **Workflow Guard:** Officers cannot bypass the admin verification gate to jump directly from `IN_PROGRESS` to `CLOSED`. Returns HTTP 403.

### 3.5 Location & GPS Handling
* **Source Files:** `src/models/locationMaster.js`, `src/services/ai/hotspotDetectionService.js`.
* **Hierarchy:** State (Tamil Nadu) -> 38 Districts -> Verified Villages / Urban Wards.
* **Coordinate Extraction:** Flexible extraction supporting both top-level (`lat`, `lng`, `latitude`, `longitude`) and nested (`location.lat`, `location.lng`). Rejects out-of-range coordinates ($|\text{lat}| > 90^\circ$ or $|\text{lng}| > 180^\circ$).

### 3.6 Sarvam Multilingual Speech & Translation
* **Source Files:** `server/services/sarvamGatewayService.js`, `server/routes/voiceRoutes.js`, `src/services/sarvamSpeechService.js`, `src/services/sarvamTtsService.js`, `src/services/complaintTranslationService.js`.
* **Languages:** English (`en-IN`), Tamil (`ta-IN`), Kannada (`kn-IN`), Hindi (`hi-IN`).
* **Models:** `saaras:v4` (Speech-to-Text), `bulbul:v3` (Text-to-Speech), `mayura:v1` (Translation).
* **Phonetic Speaker Optimization:** Uses `kavitha` for Tamil, `roopa` for Kannada, and `kavya` for Hindi & Indian English.

---

## SECTION 4: API DOCUMENTATION

| HTTP Method | Endpoint | Purpose | Auth Requirements | Request Parameters / Body | Response Structure | Error Responses | Source File |
|:---|:---|:---|:---|:---|:---|:---|:---|
| `GET` | `/api/health/live` | Container liveness check | None (Public) | None | `{ status: "alive", uptimeSeconds: 120 }` | 500 Server Error | `server/routes/healthRoutes.js:15` |
| `GET` | `/api/health/ready` | Subsystem readiness probe | None (Public) | None | `{ ready: true, subsystems: { nodeServer, firebaseAdmin, pythonML } }` | 503 Not Ready | `server/routes/healthRoutes.js:24` |
| `GET` | `/api/health` | Comprehensive status check | None (Public) | None | `{ status: "healthy", version: "1.0.0", subsystems: {...} }` | 500 Degraded | `server/routes/healthRoutes.js:64` |
| `POST` | `/api/complaints` | File new grievance | Bearer Token (Citizen) | JSON: `{ title, description, categoryId, latitude, longitude, address, district, village, visibility, mediaUrls }` | `{ success: true, complaint: { id, grievanceId, ... } }` | 400 Bad Request, 401 Unauthorized | `server/routes/complaintRoutes.js:74` |
| `GET` | `/api/complaints/public`| Public community feed | Optional Auth | Query: `limit`, `category`, `district`, `status` | `{ success: true, count: 20, complaints: [...] }` | 500 Server Error | `server/routes/complaintRoutes.js:255` |
| `GET` | `/api/complaints` | List caller grievances | Bearer Token | Query: `status`, `department`, `limit` | `{ success: true, count: 15, complaints: [...] }` | 401 Unauthorized | `server/routes/complaintRoutes.js:342` |
| `GET` | `/api/complaints/:id` | Get grievance by ID | Bearer Token | Route param: `id` | `{ success: true, complaint: {...} }` | 403 Forbidden, 404 Not Found | `server/routes/complaintRoutes.js:398` |
| `PATCH` | `/api/complaints/:id/status` | Update grievance lifecycle status | Bearer Token (`officer`, `admin`) | JSON: `{ status, remarks, afterMediaUrls, resolutionProof }` | `{ success: true, complaint: {...}, auditEntry: {...} }` | 400 Bad Status, 403 Forbidden | `server/routes/complaintRoutes.js:476` |
| `PATCH` | `/api/complaints/:id/visibility` | Modify visibility tier | Bearer Token (Submitter/Admin) | JSON: `{ visibility, isSensitive }` | `{ success: true, complaint: {...} }` | 400 Invalid Tier, 403 Forbidden | `server/routes/complaintRoutes.js:660` |
| `POST` | `/api/ai/predict` | Classify complaint category | None / Rate-Limited | JSON: `{ title, description }` | `{ success: true, category: "roads", departmentCode: "DEPT_ROADS", confidence: 0.98 }` | 400 Missing Text, 502 ML Unreachable | `server/routes/aiRoutes.js:46` |
| `POST` | `/api/ai/duplicate-check`| Multimodal duplicate matching | None / Rate-Limited | JSON: `{ newComplaint, candidateMasters }` | `{ success: true, isAvailable: true, hasMatch: true, match: {...} }` | 400 Missing Payload, 502 ML Error | `server/routes/aiRoutes.js:62` |
| `POST` | `/api/ai/evaluate-pair` | Evaluate 2 complaints for similarity | None / Rate-Limited | JSON: `{ complaint1, complaint2 }` | `{ success: true, fusedScore: 0.88, isDuplicate: true, signals: {...} }` | 400 Missing Items, 502 ML Error | `server/routes/aiRoutes.js:78` |
| `POST` | `/api/ai/hotspots` | Run DBSCAN spatial clustering | None / Rate-Limited | JSON: `{ complaints: [...], epsMeters: 350, minSamples: 3 }` | `{ success: true, total_clusters: 4, hotspots: [...] }` | 400 Missing Array, 502 ML Error | `server/routes/aiRoutes.js:94` |
| `POST` | `/api/ai/severity` | Predict severity level & priority | None / Rate-Limited | JSON: `{ title, description, category_id, department_code, district }` | `{ success: true, predicted_severity: "HIGH", confidence: 0.89, class_probabilities: {...} }` | 400 Empty Payload, 502 ML Error | `server/routes/aiRoutes.js:110` |
| `POST` | `/api/ai/sla` | Predict SLA breach risk ($t=0$) | None / Rate-Limited | JSON: `{ description, category_id, created_hour, is_working_hours, response_sla_hours, ... }` | `{ success: true, breach_probability: 0.82, risk_level: "HIGH", top_factors: [...] }` | 400 Empty Payload, 502 ML Error | `server/routes/aiRoutes.js:126` |
| `POST` | `/api/ai/anomaly` | Score operational window anomaly | None / Rate-Limited | JSON: `{ raw_report_count, duplicate_ratio, hotspot_score, ... }` | `{ success: true, is_anomaly: true, anomaly_score: 0.78, anomaly_type: "VOLUME_SPIKE" }` | 400 Empty Payload, 502 ML Error | `server/routes/aiRoutes.js:142` |
| `POST` | `/api/voice/transcribe` | Speech-to-Text transcription | Rate-Limited (60/min) | Multipart `file` or JSON `{ audioBase64, language_code }` | `{ success: true, transcript: "சாலை சேதமடைந்துள்ளது", language: "ta-IN" }` | 400 Invalid Audio, 413 Too Large | `server/routes/voiceRoutes.js:30` |
| `POST` | `/api/voice/synthesize` | Text-to-Speech audio generation | Rate-Limited (60/min) | JSON: `{ text, language, speaker, model }` | `{ success: true, audioBase64: "...", language: "en-IN", format: "wav" }` | 400 Empty Text, 503 Unconfigured | `server/routes/voiceRoutes.js:188` |
| `POST` | `/api/voice/translate` | Translate complaint text | Rate-Limited (60/min) | JSON: `{ input, source_language_code, target_language_code }` | `{ success: true, translated_text: "Road is damaged", provider: "sarvam" }` | 400 Empty Text, 503 Unconfigured | `server/routes/voiceRoutes.js:249` |
| `GET` | `/api/audit-logs` | Retrieve system audit trail | Bearer Token (`admin` only) | Query: `limit`, `action`, `entityId` | `{ success: true, count: 50, auditLogs: [...] }` | 403 Forbidden | `server/routes/auditRoutes.js:19` |
| `GET` | `/api/analytics` | Department/Municipal analytics | Bearer Token (`admin` only) | Query: `department`, `dateRange`, `district` | `{ success: true, summary: {...}, categoryBreakdown: {...} }` | 403 Forbidden | `server/routes/analyticsRoutes.js:30` |

---

## SECTION 5: FIRESTORE DATABASE DESIGN

### 5.1 Verified Root Collections
The following collections are verified through queries, mutations, and security rules:

#### Collection: `users`
* **Path:** `/users/{userId}`
* **Purpose:** Stores user profiles, authentication metadata, and role assignments.
* **Fields:**
  * `uid`: `string` (Matches Firebase Auth UID)
  * `email`: `string`
  * `displayName`: `string`
  * `role`: `string` (`citizen` | `officer` | `department_admin` | `super_admin`)
  * `departmentId`: `string | null` (e.g., `'roads'`, `'drainage'`)
  * `accountStatus`: `string` (`'active'` | `'disabled'`)
  * `phone`: `string`
  * `createdAt`: `timestamp / ISO string`

#### Collection: `complaints`
* **Path:** `/complaints/{complaintId}`
* **Purpose:** Core grievance entity containing citizen description, location, SLA timing, AI inferences, and resolution state.
* **Fields:**
  * `id` / `grievanceId`: `string` (e.g., `'GRV-1792600241033-484'`)
  * `citizenId`: `string` (UID of submitter)
  * `citizenName`: `string`
  * `citizenEmail`: `string`
  * `title`: `string` (Title summary)
  * `description`: `string` (Verbatim citizen complaint)
  * `categoryId`: `string` (`'roads'`, `'drainage'`, `'garbage'`, `'water'`, `'streetlights'`, `'infrastructure'`, `'other'`)
  * `departmentId` / `departmentCode`: `string` (`'DEPT_ROADS'`, `'DEPT_DRAINAGE'`, etc.)
  * `departmentName`: `string`
  * `assignedOfficerId`: `string | null`
  * `visibility`: `string` (`'PUBLIC'`, `'PRIVATE'`, `'SENSITIVE'`)
  * `isSensitive`: `boolean`
  * `status`: `string` (`'SUBMITTED'`, `'SEEN'`, `'VERIFIED'`, `'IN_PROGRESS'`, `'RESOLUTION_SUBMITTED'`, `'VERIFIED_RESOLVED'`, `'CLOSED'`, `'REJECTED'`, `'REWORK_REQUIRED'`)
  * `severity`: `string` (`'LOW'`, `'MEDIUM'`, `'HIGH'`, `'CRITICAL'`)
  * `priorityScore`: `number` (0 to 100)
  * `location`: `map`
    * `lat`: `number` (float)
    * `lng`: `number` (float)
    * `address`: `string`
    * `landmark`: `string`
    * `district`: `string`
    * `village`: `string`
    * `locationSource`: `string` (`'GPS'` | `'MANUAL'`)
  * `mediaUrls`: `array of strings` (Firebase Storage URLs)
  * `responseSlaHours`: `number`
  * `resolutionSlaHours`: `number`
  * `responseSlaDue`: `ISO string`
  * `resolutionSlaDue`: `ISO string`
  * `seenAt`: `ISO string | null`
  * `verificationSubmittedAt`: `ISO string | null`
  * `verifiedResolvedAt`: `ISO string | null`
  * `closedAt`: `ISO string | null`
  * `isMasterIssue`: `boolean`
  * `masterComplaintId`: `string`
  * `duplicateCount`: `number`
  * `supportCount`: `number`
  * `createdAt`: `ISO string`
  * `updatedAt`: `ISO string`

#### Subcollections under `complaints`:
* `/complaints/{complaintId}/supports/{userId}`: Stores deterministic 1-citizen-1-vote upvote records.
* `/complaints/{complaintId}/followups/{userId}`: Stores unique citizen escalation follow-up pings.

#### Collection: `complaint_feedback`
* **Path:** `/complaint_feedback/{feedbackId}`
* **Deterministic ID:** `FEEDBACK_${complaintId}`
* **Purpose:** Stores citizen post-closure survey evaluations. Strictly immutable.
* **Fields:**
  * `feedbackId`: `string`
  * `complaintId`: `string`
  * `citizenId`: `string`
  * `assignedOfficerId`: `string`
  * `departmentId`: `string`
  * `responses`: `map`
    * `q1_service_rating`: `number` (1 to 5)
    * `q2_timeframe`: `string` (`'Yes'` | `'No'` | `'Not sure'`)
    * `q3_professionalism`: `number` (1 to 5)
    * `q4_updates_communication`: `number` (1 to 5)
    * `q5_resolution_satisfaction`: `number` (1 to 5)
    * `q6_resolved_as_explained`: `string` (`'Yes'` | `'Partially'` | `'No'`)
    * `q7_overall_experience`: `number` (1 to 5)
  * `computedScores`: `map` (`averageStarRating`: `number`)
  * `createdAt`: `ISO string`

#### Collection: `audit_logs`
* **Path:** `/audit_logs/{logId}`
* **Purpose:** Immutable audit record of all system events. Security rules strictly prohibit update and delete (`allow update, delete: if false;`).
* **Fields:**
  * `id`: `string` (e.g., `'AUD-1792600241033-89'`)
  * `action`: `string` (`'GRIEVANCE_CREATED'`, `'STATUS_CHANGED'`, `'LOGIN'`, etc.)
  * `entityType`: `string` (`'COMPLAINT'`)
  * `entityId`: `string`
  * `actorId`: `string`
  * `actorRole`: `string`
  * `details`: `map` (previousStatus, newStatus, remarks)
  * `timestamp`: `ISO string`

#### Collection: `notifications`
* **Path:** `/notifications/{notificationId}`
* **Fields:** `notificationId`, `recipientUid`, `recipientRole`, `departmentId`, `type`, `title`, `message`, `isRead`, `readAt`, `createdAt`.

---

## SECTION 6: AI AND MACHINE LEARNING ALGORITHMS

### A. Complaint Classification (Component 1)
* **Conceptual Purpose:** Automatically maps unstructured citizen complaint text into one of 7 municipal departments to eliminate manual triage delay.
* **Model & Algorithm:** `scikit-learn` Calibrated Linear Classifier: `SGDClassifier(loss='log_loss', alpha=1e-4, max_iter=1000, random_state=42)`.
* **Preprocessing & Feature Extraction:**
  * Unigram and bigram TF-IDF vectorization: `TfidfVectorizer(ngram_range=(1, 2), max_features=5000, sublinear_tf=True, strip_accents='unicode')`.
  * Preprocessing strips accents, lowercases text, and normalizes consecutive whitespace.
* **Target Categories (7 Municipal Classes):**
  1. `roads` (DEPT_ROADS): Road Damage & Potholes
  2. `drainage` (DEPT_DRAINAGE): Drainage & Sewage Overflow
  3. `garbage` (DEPT_SANITATION): Garbage & Waste Disposal
  4. `water` (DEPT_WATER): Water Supply Contamination / Burst
  5. `streetlights` (DEPT_ELECTRICITY): Streetlights & Electrical Hazards
  6. `infrastructure` (DEPT_WORKS): Public Infrastructure Damage
  7. `other` (DEPT_GENERAL): Other / New Issue
* **Mathematical Formula:** Log-loss objective optimized via stochastic gradient descent:
  $$\min_{w} \frac{1}{n} \sum_{i=1}^n \log\left(1 + \exp(-y_i w^T x_i)\right) + \frac{\alpha}{2} \|w\|_2^2$$
  Probability output for category $c$:
  $$P(y = c \mid x) = \frac{\exp(w_c^T x + b_c)}{\sum_{j=1}^K \exp(w_j^T x + b_j)}$$
* **Actual Parameters:** $\alpha = 0.0001$, `max_iter = 1000`, `loss = 'log_loss'`, `ngram_range = (1, 2)`.
* **Code Excerpt:**
  ```python
  # ml/complaint_classifier/train.py:104-119
  vectorizer = TfidfVectorizer(ngram_range=(1, 2), max_features=5000, sublinear_tf=True, strip_accents='unicode')
  X_train = vectorizer.fit_transform(train_text)
  clf = SGDClassifier(loss='log_loss', alpha=1e-4, max_iter=1000, random_state=42)
  clf.fit(X_train, y_train)
  ```
* **Limitations:** Trained on text data; cannot classify complaints where text is completely missing and only an image is provided.

---

### B. Multimodal Duplicate Complaint Detection (Component 2)
* **Conceptual Purpose:** Identifies whether a newly reported issue describes an existing, open physical problem in the neighborhood to merge reports into a single Master Issue.
* **Multimodal Architecture:** Fuses 3 complementary signals:
  1. **Geographic Haversine Distance ($S_{\text{geo}}$):** Exponential decay between coordinates.
  2. **Semantic Text Similarity ($S_{\text{text}}$):** Weighted combination of sequence matcher, character trigrams, and Jaccard token overlap with civic synonym canonicalization.
  3. **Visual Perceptual Image Similarity ($S_{\text{img}}$):** 8x8 average perceptual hash (pHash) Hamming distance + 3D RGB color histogram cosine similarity.
* **Mathematical Formulas:**
  * **Haversine Distance:**
    $$a = \sin^2\left(\frac{\Delta \phi}{2}\right) + \cos(\phi_1)\cos(\phi_2)\sin^2\left(\frac{\Delta \lambda}{2}\right), \quad c = 2 \operatorname{atan2}(\sqrt{a}, \sqrt{1-a}), \quad d = R \cdot c$$
    Where $R = 6,371,000 \text{ m}$.
  * **Location Similarity Decay:**
    $$S_{\text{geo}} = \begin{cases} 
    1.0, & d \le 100\text{m} \\ 
    0.0, & d \ge 1000\text{m} \\ 
    \exp\left(-\frac{d - 100}{300}\right), & 100\text{m} < d < 1000\text{m} 
    \end{cases}$$
  * **Text Semantic Similarity:**
    $$S_{\text{text}} = 0.50 \cdot \text{Ratio}_{\text{difflib}} + 0.30 \cdot \text{Jaccard}_{\text{char3}} + 0.20 \cdot \text{Jaccard}_{\text{tokens}}$$
  * **Image Perceptual Hash & Color:**
    $$S_{\text{phash}} = 1.0 - \frac{\sum (h_1 \neq h_2)}{64}, \quad S_{\text{color}} = \frac{v_1 \cdot v_2}{\|v_1\| \|v_2\|}$$
    $$S_{\text{img}} = 0.60 \cdot S_{\text{phash}} + 0.40 \cdot S_{\text{color}}$$
  * **Multimodal Fusion Score:**
    $$S_{\text{fused}} = \begin{cases} 
    0.30 \cdot S_{\text{text}} + 0.45 \cdot S_{\text{geo}} + 0.25 \cdot S_{\text{img}}, & \text{if image present} \\ 
    0.45 \cdot S_{\text{text}} + 0.55 \cdot S_{\text{geo}}, & \text{without image} 
    \end{cases}$$
* **Thresholds:**
  * $S_{\text{fused}} \ge 0.75 \implies \text{DUPLICATE (High Confidence)}$
  * $0.50 \le S_{\text{fused}} < 0.75 \implies \text{POSSIBLE\_DUPLICATE (Medium Confidence)}$
  * $S_{\text{fused}} < 0.50 \implies \text{DISTINCT}$
* **Safeguards Against False Matches:**
  * Different categories/departments are strictly rejected ($S_{\text{fused}} = 0.0$, `DIFFERENT_DEPARTMENT`).
  * Complaints separated by $> 1000\text{m}$ are capped at $0.0$ location score (`FAR_LOCATION`).
  * Close GPS proximity alone ($d < 50\text{m}$) without text/image similarity will NEVER merge.

---

### C. Geospatial Hotspot Clustering (Component 3)
* **Conceptual Purpose:** Groups geographically proximate complaints into localized municipal hotspots to guide cluster maintenance.
* **Algorithm:** `sklearn.cluster.DBSCAN` configured with spherical `haversine` metric.
* **Coordinate Conversion:** Degree coordinates $[\text{lat}, \text{lng}]$ converted to radians:
  $$\text{coords}_{\text{rad}} = \left[\frac{\text{lat} \cdot \pi}{180}, \frac{\text{lng} \cdot \pi}{180}\right], \quad \varepsilon_{\text{rad}} = \frac{\varepsilon_{\text{meters}}}{6,371,000}$$
* **Actual Configuration:**
  * $\varepsilon_{\text{meters}} = 350.0 \text{ meters}$
  * `min_samples = 3 complaints`
  * `metric = 'haversine'`
* **Multi-Factor Priority Scoring Formula:**
  $$\text{Priority Score} = 0.35 \cdot \text{Density} + 0.25 \cdot \text{Severity} + 0.20 \cdot \text{SLARisk} + 0.20 \cdot \text{Citizens}$$
  Where each component is normalized to $[0, 100]$:
  * $\text{Density} = \left(1.0 - \min\left(1.0, \frac{\text{max\_dist}}{\varepsilon}\right)\right) \cdot 50 + \min\left(50, \frac{N_{\text{masters}}}{10} \cdot 50\right)$
  * $\text{Severity} = \text{Average priority score of cluster items (Low: 25, Med: 50, High: 75, Crit: 100)}$
  * $\text{SLARisk} = (\text{UnresolvedRatio} \cdot 60) + (\min(1.0, \text{BreachedRatio}) \cdot 40)$
  * $\text{Citizens} = \left(\frac{N_{\text{citizens}}}{10} \cdot 80\right) + \left(\frac{\min(5, N_{\text{duplicates}})}{5} \cdot 20\right)$
* **Classification Tiers:** $\ge 70$: `CRITICAL_HOTSPOT`, $\ge 50$: `HIGH_CONCENTRATION`, $\ge 30$: `MODERATE_CLUSTER`, $< 30$: `LOW_DENSITY`.

---

### D. Severity Prediction (Component 4)
* **Conceptual Purpose:** Predicts the operational severity of newly submitted complaints to prioritize officer queues.
* **Algorithm:** `sklearn.ensemble.RandomForestClassifier(n_estimators=200, max_depth=12, min_samples_split=5, min_samples_leaf=2, class_weight='balanced', random_state=42, n_jobs=-1)`.
* **Feature Pipeline:**
  * 200 TF-IDF word unigram/bigram features from `title + description`.
  * 8 Scaled Numerical Features: `desc_char_len`, `desc_word_count`, `title_char_len`, `title_word_count`, `urgency_kw_count`, `support_count`, `master_issue_count`, `hotspot_priority`.
  * One-Hot Encoded Categoricals: `category_id`, `department_code`, `district`.
* **Urgency Keyword Lexicon (29 Terms):**
  `danger`, `hazard`, `immediate`, `sewage`, `collapse`, `cholera`, `accident`, `accidents`, `sparking`, `life`, `emergency`, `broken`, `severe`, `overflowing`, `foul`, `panic`, `pothole`, `burst`, `high-voltage`, `flood`, `contamination`, `injury`, `fatal`, `electric`, `toxic`, `poisonous`, `die`, `leak`, `open`.
* **Output:** `LOW`, `MEDIUM`, `HIGH`, `CRITICAL` with class probabilities and recommended municipal response actions.

---

### E. SLA Breach Prediction (Component 5)
* **Conceptual Purpose:** Predicts at submission time ($t=0$) whether a complaint will breach its response SLA window before an officer interacts with it.
* **Target Definition:** Binary classification:
  $$y = \begin{cases} 1, & \text{if officer acknowledgment time } (\text{seenAt}) > (\text{createdAt} + \text{responseSlaHours}) \\ 0, & \text{otherwise} \end{cases}$$
* **Model:** `RandomForestClassifier(n_estimators=200, max_depth=12, min_samples_split=5, min_samples_leaf=2, class_weight='balanced', random_state=42)`.
* **Calibration:** Platt Scaling via `LogisticRegression(C=1.0)` fit on validation set raw predictions to ensure well-calibrated probabilities.
* **Leakage Prevention Audit:** Excludes all post-submission outcome columns (`seenAt`, `resolved_at`, `closed_at`, `actual_response_hours`, `officer_assigned_at`).
* **Operational Risk Tiers:**
  * $P(\text{breach}) < 0.35 \implies \text{LOW RISK}$
  * $0.35 \le P(\text{breach}) < 0.65 \implies \text{MEDIUM RISK}$
  * $P(\text{breach}) \ge 0.65 \implies \text{HIGH RISK}$
* **Top Predictive Features:**
  1. `is_working_hours` (23.78% Gini importance)
  2. `hotspot_score_at_submission` (8.60%)
  3. `created_hour` (8.08%)
  4. `density_score_at_submission` (7.78%)
  5. `response_sla_hours` (6.99%)

---

### F. Spatiotemporal Anomaly Detection (Component 6)
* **Conceptual Purpose:** Unsupervised monitoring of aggregated municipal operational time windows (4-hour department windows) to identify emergency spikes or anomalous activity.
* **Algorithm:** `sklearn.ensemble.IsolationForest(n_estimators=200, contamination=0.05, max_samples='auto', random_state=42, n_jobs=-1)`.
* **Feature Space (18 Numerical Features + One-Hot Encoded Department & Time Slot):**
  `raw_report_count`, `master_issue_count`, `duplicate_ratio`, `reports_per_master_issue`, `hotspot_score`, `local_density`, `cluster_size`, `critical_count`, `high_count`, `critical_ratio`, `high_sla_risk_count`, `high_sla_risk_ratio`, `complaints_last_24h`, `complaints_last_7d`, `rate_of_change`, `hour`, `day_of_week`, `is_weekend`.
* **Sigmoid Score Transformation:**
  $$\text{anomaly\_score} = \frac{1}{1 + \exp(\text{decision\_function} \cdot 8.0)}$$
* **Decision Levels:** $< 0.50$: `LOW`, $0.50 \le \text{Score} < 0.75$: `MEDIUM`, $\ge 0.75$: `HIGH`.
* **Rule-Based Pattern Classifier:** Post-processes detected anomalies into domain patterns: `VOLUME_SPIKE` ($\ge 3\times$ baseline volume), `DUPLICATE_CONCENTRATION` ($\ge 80\%$ duplicate ratio with volume $\ge 15$), `GEOGRAPHIC_SPIKE` (hotspot $\ge 80$), `SEVERITY_SPIKE` ($\ge 60\%$ critical), or `SLA_RISK_SPIKE` ($\ge 70\%$ SLA risk).

---

### G. Voice, Speech, and Translation
* **Service:** Sarvam AI Cloud APIs proxied via `server/services/sarvamGatewayService.js`.
* **Speech-to-Text (`/api/voice/transcribe`):**
  * Model: `saaras:v4` (`mode = 'transcribe'`).
  * Verified audio containers: WebM (EBML), WAV (RIFF), OGG (OggS), MP3.
  * Strips MIME parameters (e.g., `;codecs=opus`) before dispatching to upstream.
* **Text-to-Speech (`/api/voice/synthesize`):**
  * Model: `bulbul:v3`.
  * Format: Base64-encoded WAV audio.
  * Voice mapping: Tamil: `kavitha`, Kannada: `roopa`, Hindi & English: `kavya`.
* **Translation (`/api/voice/translate`):**
  * Model: `mayura:v1` (`mode = 'formal'`).
  * On-demand translation of title, description, and landmarks into English for field officers.

---

## SECTION 7: DATA PREPROCESSING AND FORMULAS

### 7.1 Text Preprocessing & TF-IDF
* **Formula:**
  $$\text{TF}(t, d) = 1 + \log(f_{t, d}), \quad \text{IDF}(t) = \log\left(\frac{1 + N}{1 + \text{df}(t)}\right) + 1, \quad w_{t, d} = \text{TF}(t, d) \cdot \text{IDF}(t)$$
* **Source:** `ml/complaint_classifier/train.py:104-109`.

### 7.2 Haversine Geographic Distance
* **Formula:**
  $$d = 2 R \arcsin\left(\sqrt{\sin^2\left(\frac{\Delta \phi}{2}\right) + \cos(\phi_1)\cos(\phi_2)\sin^2\left(\frac{\Delta \lambda}{2}\right)}\right)$$
  Where $R = 6,371,000 \text{ m}$, $\phi$ is latitude in radians, $\lambda$ is longitude in radians.
* **Source:** `ml/duplicate_detection/duplicate_engine.py:112-127`.

### 7.3 Exponential Proximity Decay
* **Formula:**
  $$S_{\text{geo}}(d) = \exp\left(-\frac{d - 100}{300}\right) \quad \text{for } 100\text{m} < d < 1000\text{m}$$
* **Source:** `ml/duplicate_detection/duplicate_engine.py:130-143`.

### 7.4 Perceptual Image Hash (Average Hash)
* **Formula:**
  $$h(i, j) = \begin{cases} 1, & \text{if } I_{8\times 8}(i, j) > \mu \\ 0, & \text{otherwise} \end{cases}, \quad S_{\text{phash}} = 1.0 - \frac{\sum_{k=1}^{64} |h_1(k) - h_2(k)|}{64}$$
* **Source:** `ml/duplicate_detection/duplicate_engine.py:234-242`.

### 7.5 3D Color Histogram Cosine Similarity
* **Formula:**
  $$S_{\text{color}} = \frac{\sum_{r,g,b} H_1(r,g,b) \cdot H_2(r,g,b)}{\sqrt{\sum H_1^2} \sqrt{\sum H_2^2}}$$
* **Source:** `ml/duplicate_detection/duplicate_engine.py:244-258`.

### 7.6 Multi-Factor Hotspot Priority Score
* **Formula:**
  $$\text{Score} = 0.35 \cdot S_{\text{density}} + 0.25 \cdot S_{\text{severity}} + 0.20 \cdot S_{\text{sla}} + 0.20 \cdot S_{\text{citizens}}$$
* **Source:** `ml/location_hotspot/hotspot_engine.py:282-316`.

### 7.7 Isolation Forest Anomaly Sigmoid Score
* **Formula:**
  $$S_{\text{anomaly}} = \frac{1}{1 + \exp(8 \cdot f(x))}$$
  Where $f(x)$ is the raw Isolation Forest `decision_function` score.
* **Source:** `ml/anomaly_detection/anomaly_engine.py:90-96`.

---

## SECTION 8: MODEL TRAINING AND DATASETS

### 8.1 Verified Dataset Provenance (`data/splits/`)
All datasets are verified locally in `data/splits/`:

| Dataset File | Verified Records | Purpose | Split Strategy |
|:---|:---|:---|:---|
| `classification_train.csv` | 3,675 | Component 1 Classifier Training | 70% Stratified Split |
| `classification_val.csv` | 784 | Component 1 Classifier Validation | 15% Stratified Split |
| `classification_test.csv` | 791 | Component 1 Classifier Testing | 15% Held-Out Test Split |
| `severity_train.csv` | 3,675 | Component 4 Severity Model Training | 70% Stratified Split |
| `severity_val.csv` | 787 | Component 4 Severity Model Validation | 15% Stratified Split |
| `severity_test.csv` | 788 | Component 4 Severity Model Testing | 15% Held-Out Test Split |
| `sla_train.csv` | 2,940 | Component 5 SLA Model Training | 70% Stratified Split |
| `sla_val.csv` | 630 | Component 5 SLA Calibrator Fitting | 15% Stratified Split |
| `sla_test.csv` | 630 | Component 5 SLA Benchmark Testing | 15% Held-Out Test Split |
| `anomaly_train.csv` | 2,940 | Component 6 Isolation Forest Training | Chronological Days 1–126 |
| `anomaly_val.csv` | 630 | Component 6 Threshold Verification | Chronological Days 127–153 |
| `anomaly_test.csv` | 630 | Component 6 Operational Testing | Chronological Days 154–180 |
| `anomaly_synthetic_benchmark.csv`| 200 | Component 6 Controlled Benchmark | 100 Normal + 100 Anomaly Spikes |
| `spatial_dbscan_features.csv` | 10,000 | Component 3 Scalability Benchmark | 10K Geo-Coordinates |
| `tamil_classification_train.csv` | 1,470 | Tamil Regional Category Classifier | 70% Stratified Split |
| `tamil_classification_val.csv` | 315 | Tamil Regional Category Validation | 15% Stratified Split |
| `tamil_classification_test.csv` | 315 | Tamil Regional Category Testing | 15% Held-Out Test Split |

### 8.2 Verified Model Artifacts (`ml/*/artifacts/`)
* **Component 1:** `tfidf_vectorizer.joblib`, `svm_classifier.joblib`, `model_meta.json`.
* **Component 4:** `feature_preprocessor.joblib`, `random_forest.joblib`, `model_meta.json`.
* **Component 5:** `feature_preprocessor.joblib`, `random_forest.joblib`, `calibrator.joblib`, `model_meta.json`.
* **Component 6:** `feature_preprocessor.joblib`, `isolation_forest.joblib`, `baseline_stats.json`, `model_meta.json`.

---

## SECTION 9: TESTING AND RESULTS

### 9.1 Verified Automated Test Execution Results

#### 1. Express Backend Server Test Suite
* **Command:** `node --test test/server.test.js`
* **Test File:** `test/server.test.js`
* **Result:** **35 Passed, 0 Failed, 0 Skipped** (Duration: 6.18s).
* **Scope Covered:** Health monitoring endpoints, token verification, RBAC role authorization (citizen, officer, super_admin), request payload validation, Python microservice timeout handling, grievance creation, and audit logging.

#### 2. Backend & Database Integration Test Suite
* **Command:** `node --test test/backendIntegrationPhase3.test.js`
* **Test File:** `test/backendIntegrationPhase3.test.js`
* **Result:** **19 Passed, 0 Failed, 0 Skipped** (Duration: 5.14s).
* **Scope Covered:** Schema completeness, 3-tier visibility enforcement, public feed PII redaction, token stripping, officer resolution submission, and admin verification state gating.

#### 3. AI ML Component Pytest Suite
* **Discovery Command:** `python -m pytest ml`
* **Result:** **83 items collected** across `anomaly_detection`, `complaint_classifier`, `duplicate_detection`, `location_hotspot`, `severity_prediction`, and `sla_prediction`.
* **Execution Note:** Subfolder tests (e.g., `test_duplicate_engine.py`, `test_hotspot_engine.py`) require localized path execution or `PYTHONPATH=ml/<module>` due to module-level imports.

#### 4. AI Intelligence Phase 5 Test Suite
* **Command:** `node --test test/aiIntelligencePhase5.test.js`
* **Result:** **16 Passed, 2 Failed** (Duration: 4.52s).
* **Failure Analysis:** 2 duplicate detection mock assertion tests failed because the tests expected mock explanation indicators (`signals.reason`) from an offline mock adapter that differed slightly from the live Python server response schema.

### 9.2 Machine Learning Model Evaluation vs. Software Testing
> **Critical Academic Distinction for Project Report Writers:**
> * **Software Tests (e.g., Node.js / Jest / Pytest):** Verify code execution correctness, HTTP contract adherence, security guards, and error handling. Passing 35/35 server tests proves the backend handles routes without crashing.
> * **ML Evaluation Metrics (Accuracy, Precision, Recall, F1, ROC-AUC):** Measure statistical prediction quality over held-out unseen data distributions. A model can have 100% software test passes while having only 85% statistical F1-score on ambiguous real-world data.

### 9.3 Verified Machine Learning Evaluation Results
* **Complaint Classification (Test $N = 791$):**
  * Accuracy: **100.00%** | Macro Precision: **1.0000** | Macro Recall: **1.0000** | Macro F1: **1.0000**
* **Duplicate Detection (Synthetic Benchmark $N = 250$ pairs):**
  * Accuracy: **81.60%** | Precision: **100.00%** | Recall: **62.90%** | F1-Score: **77.23%**
* **SLA Breach Prediction (Held-Out Test $N = 630$):**
  * Accuracy: **86.19%** | Precision: **91.47%** | Recall: **90.13%** | F1-Score: **90.79%** | ROC-AUC: **0.9199** | PR-AUC: **0.9748**
* **Anomaly Detection — Controlled Synthetic Benchmark ($N = 200$):**
  * Accuracy: **87.00%** | Precision: **94.05%** | Recall: **79.00%** | F1-Score: **85.87%** | ROC-AUC: **0.9563**
* **Anomaly Detection — Unlabeled Operational Test Set ($N = 630$ windows):**
  * Isolation Forest Detection Rate: **5.71%** (36 alert windows) vs. Historical Mean+3SD Spike Detector: **1.75%** (11 alert windows).

---

## SECTION 10: SECURITY AND PRIVACY

### 10.1 Authentication & Role-Based Access Control (RBAC)
* **Authentication:** Enforced via Firebase ID token verification in `authMiddleware.js`.
* **RBAC Enforcement:** `rbacMiddleware.js` strictly inspects `req.user.role` from verified token claims or the trusted Firestore `users` collection. Never trusts client-supplied role parameters in the request body.

### 10.2 Three-Tier Complaint Visibility & PII Protection
* `PUBLIC`: General municipal issues (potholes, garbage) visible on the community feed; PII (phone, email, exact lat/lng) is strictly redacted by `complaintRoutes.js`.
* `PRIVATE`: Submissions visible only to the citizen, assigned department officers, and administrators.
* `SENSITIVE`: Women safety, corruption, or health hazard complaints strictly restricted to submitter and Super Admin.

### 10.3 Firestore Security Rules Highlights
* **User Profile Security:** Users can only create profiles with `role == 'citizen'` and cannot alter their own `role` or `departmentId` (`firestore.rules:46-63`).
* **Status Mutation Security:** Citizens cannot update complaint status or SLA parameters (`firestore.rules:124-129`).
* **Immutable Audit Trail:** `audit_logs` collection explicitly rejects updates and deletes (`allow update, delete: if false;`).
* **Immutable Feedback:** `complaint_feedback` rejects all modifications after creation (`allow update, delete: if false;`).

### 10.4 Firebase Storage Security Rules Highlights
* Cross-service validation: `storage.rules:48-81` reads Cloud Firestore complaint visibility before granting read permissions.
* File validation: Enforces maximum 10MB file size ceiling and restricts MIME types strictly to valid images (`jpeg`, `png`, `webp`, `gif`) and videos (`mp4`, `webm`).
* Overwrite Prevention: Existing files cannot be replaced (`allow update: if false;`).

### 10.5 Secret Management
* Secret credentials (`SARVAM_API_KEY`, `FIREBASE_PRIVATE_KEY`, service account JSON) are loaded strictly into backend memory (`server/config/config.js`) and are never exposed via Vite `import.meta.env` to browser bundles.

---

## SECTION 11: DEPLOYMENT AND EXECUTION

### 11.1 Prerequisites
* Node.js v20.0.0 or higher
* Python 3.12 or higher with `pip`
* Docker Engine 24+ and Docker Compose v2+ (for containerized deployment)

### 11.2 Environment Variables (No Secrets)
Create `.env` in the project root:
```ini
# Node.js Express Backend
PORT=5000
NODE_ENV=development
CORS_ORIGIN=http://localhost:5173,http://localhost:3000
PYTHON_ML_URL=http://127.0.0.1:8000
ML_TIMEOUT_MS=5000

# Firebase Admin Configuration (Server-Side)
FIREBASE_PROJECT_ID=nagarmitra-ai-233fa
FIREBASE_CLIENT_EMAIL=your-service-account-email
FIREBASE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----"
FIREBASE_SERVICE_ACCOUNT_KEY_PATH=./credentials/serviceAccountKey.json

# Sarvam AI Voice Gateway (Server-Side)
SARVAM_API_KEY=your-sarvam-api-key
SARVAM_STT_URL=https://api.sarvam.ai/speech-to-text
SARVAM_TTS_URL=https://api.sarvam.ai/text-to-speech
SARVAM_TRANSLATE_URL=https://api.sarvam.ai/translate
SARVAM_TIMEOUT_MS=30000

# Vite Frontend Configuration (Public Browser Bundle)
VITE_FIREBASE_API_KEY=your-firebase-web-api-key
VITE_FIREBASE_AUTH_DOMAIN=nagarmitra-ai-233fa.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=nagarmitra-ai-233fa
VITE_FIREBASE_STORAGE_BUCKET=nagarmitra-ai-233fa.appspot.com
VITE_FIREBASE_MESSAGING_SENDER_ID=your-sender-id
VITE_FIREBASE_APP_ID=your-app-id
```

### 11.3 Local Development Startup Commands

#### Step 1: Install Dependencies
```bash
# Install frontend and backend npm packages
npm install

# Install Python ML dependencies
pip install -r ml/requirements.txt
```

#### Step 2: Start Python AI Microservice (Port 8000)
```bash
python ml/server.py 8000
```

#### Step 3: Start Node.js Express Backend (Port 5000)
```bash
npm run server:dev
```

#### Step 4: Start React/Vite Frontend (Port 5173)
```bash
npm run dev
```

### 11.4 Docker Compose One-Click Deployment
```bash
# Build and start all 3 containers in background
docker compose up --build -d

# Check container health status
docker compose ps

# Inspect logs
docker compose logs -f
```

---

## SECTION 12: LIMITATIONS AND FUTURE ENHANCEMENTS

### 12.1 Verified Current Limitations
1. **Per-Class Breakdown in Classifier JSON:** While overall test metrics (Accuracy 100%, F1 1.0) were recorded in `model_meta.json`, individual $7\times 7$ per-class confusion matrix matrices were omitted from the serialized JSON artifact.
2. **Audio Processing Dependency:** Speech-to-text and Text-to-speech require an active internet connection to contact Sarvam AI cloud endpoints.
3. **Local Dev Mock Fallback:** When Google Cloud service account keys are omitted, the backend runs in a prototype mode with an in-memory map store rather than actual Firestore persistence.

### 12.2 Future Enhancements
* **Edge On-Device Speech Recognition:** Implement client-side WebAssembly Whisper models for basic offline voice complaint recording.
* **Computer Vision Pothole Depth Estimation:** Train a fine-tuned YOLOv8 model to automatically measure pothole surface area and depth from attached photos.
* **Automated WhatsApp / SMS Citizen Bot:** Extend the conversational engine to WhatsApp Business API to allow citizens without smartphones to report issues via voice notes.
* **IoT Sensor Telemetry Ingestion:** Connect municipal smart water flow meters and street light IoT controllers directly to Component 6 anomaly detection.

---

## SECTION 13: TECHNICAL SUMMARY

* **Application Name:** NagarMitra AI (Intelligent Public Grievance & Municipal Issue Management Platform)
* **Architecture:** 3-tier microservice architecture: React 19 SPA + Express 5 Node.js API Gateway + Python 3.12 Unified AI Engine.
* **Core Machine Learning Models:**
  1. *Complaint Classification:* Calibrated SGD Linear Classifier with TF-IDF unigram/bigrams (100% test accuracy on 791 test samples).
  2. *Duplicate Detection:* Multimodal hybrid combining Haversine distance decay, 8x8 pHash, 3D RGB color histograms, and token/character Jaccard text similarity.
  3. *Location Hotspots:* Spherical Haversine DBSCAN ($\varepsilon = 350\text{m}$, `min_samples = 3`) with explainable 4-factor priority score.
  4. *Severity Prediction:* Random Forest Classifier (200 trees) with 29 urgency keywords and dynamic spatial/support features.
  5. *SLA Breach Prediction:* Platt-calibrated Random Forest (ROC-AUC: 0.9199, PR-AUC: 0.9748) predicting $t=0$ officer response breach risk.
  6. *Anomaly Detection:* Unsupervised Isolation Forest (contamination 0.05) with logistic sigmoid scoring ($[0.0, 1.0]$) and domain rule categorization.
* **Voice & Translation:** Integrated Sarvam AI Gateway supporting English, Tamil, Kannada, and Hindi via `saaras:v4`, `bulbul:v3`, and `mayura:v1`.
* **Verified Test Evidence:** 35/35 passing server tests in `test/server.test.js`, 19/19 passing integration tests in `test/backendIntegrationPhase3.test.js`, and 83 collected Pytest items in `ml/`.
* **Security:** 3-tier grievance visibility (`PUBLIC`, `PRIVATE`, `SENSITIVE`), server-enforced RBAC, cross-service Cloud Firestore & Storage security rules, and append-only immutable audit logging.

---

## SECTION 14: AUDIT OF UNVERIFIED CLAIMS & DATA GAPS

To maintain absolute academic integrity in the student report, the following items from previous informal development notes were audited against the actual source code:

1. **Per-Class Classifier Confusion Matrix in JSON:** In `ml/complaint_classifier/artifacts/model_meta.json`, only aggregate `test_accuracy`, `macro_f1`, `weighted_f1` (all 1.0) were preserved. The $7\times 7$ per-class confusion matrix was recorded only in documentation markdown, not in the serialized model artifact.
2. **Pytest Run Command:** Running `pytest ml` directly from root fails with module name collisions (`import file mismatch`) because individual subfolders share common test filenames (`critical_leakage_test.py`). Tests must be executed per subfolder or with `--import-mode=importlib`.
3. **AI Intelligence Phase 5 Client Mock Discrepancy:** In `test/aiIntelligencePhase5.test.js`, 2 of 18 tests failed because client mock expectation fields (`signals.reason`) differed from the live Python server response payload format.
4. **Fraud Probability Claim:** The system strictly outputs **Anomaly Scores** ($[0.0, 1.0]$) and **Anomaly Levels** (`LOW`, `MEDIUM`, `HIGH`). It NEVER computes or displays a "Fraud Probability," as municipal governance policy mandates that only authorized administrators can determine whether an operational anomaly represents actual abuse.
