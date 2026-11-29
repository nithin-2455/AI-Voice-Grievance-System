# sona-final-year-mini-it-aids-d-nithin-m-149
StartupFair hackathon: Solo Participant 56 (Final year mini project (IT / AIDS Dept))

# NagarMitra AI (नगर मित्र)
### Intelligent Public Grievance and Municipal Issue Management Platform

NagarMitra AI is an enterprise-grade municipal grievance redressal and civic governance platform. It empowers citizens to report civic infrastructure issues seamlessly—via voice in multiple Indic languages or structured web forms—while equipping municipal departments with automated AI triage, strict SLA enforcement, tamper-evident resolution verification, citizen feedback loops, and officer performance analytics.

---

## 🌟 Key Capabilities & System Highlights

1. **Multilingual Conversational Voice Assistant**:
   - Voice-based grievance filing supporting **Tamil, Kannada, Hindi, and English**.
   - Powered by Sarvam AI Speech-to-Text and Text-to-Speech gateway with client/server LRU audio caching and native speaker personas.
   - Dynamic interactive interview to collect missing information (location, landmark, severity).

2. **6-Engine Machine Learning Suite**:
   - **Department Routing Classifier**: Automated TF-IDF + Logistic Regression classification across municipal departments.
   - **Duplicate Detection & Consolidation**: Multimodal text similarity + geospatial proximity matching (Haversine distance within 150m) to group duplicate complaints into master issue clusters.
   - **Geographic Hotspot Engine**: Density-based clustering (DBSCAN) detecting emerging infrastructure crises.
   - **Severity Scoring**: Dynamic predictive severity rating based on risk factors and civic impact.
   - **SLA Breach Predictor**: Early-warning probability engine flagging at-risk tickets before statutory deadlines lapse.
   - **Isolation Forest Anomaly Detection**: Unsupervised detection of anomalous grievance patterns and systemic departmental bottlenecks.

3. **Statutory SLA & Escalation Governance**:
   - Multi-tier SLA clocks: **Response SLA** (halts upon officer acknowledgment), **Resolution SLA** (halts upon verified administrative approval), and **Verification SLA**.
   - Automated hourly response reminders, multi-stage warning alerts (Warning 1 & Warning 2), and hierarchical departmental escalation.
   - Formal extension request workflow requiring administrative review and auditable reasons.

4. **Rigorous Two-Tier Resolution Verification**:
   - Compulsory after-rectification photographic proof and engineering completion remarks from field officers.
   - Department Admin / Super Admin verification gate with side-by-side before/after evidence inspection.
   - Formal administrative closure (`CLOSED`) gate preventing premature ticket finalization.

5. **Citizen Feedback System (Phase 10)**:
   - **Formal Closure Requirement**: Feedback is strictly gated behind administrative `CLOSED` status.
   - **Verified Ownership Gate**: Only the authenticated citizen who filed the grievance can submit feedback.
   - **Deterministic Single Submission**: Deterministic document ID (`FEEDBACK_${complaintId}`) with Firestore security rules preventing duplicate submissions or post-submission edits.
   - **Exact 7-Question Closed Schema**:
     1. Overall officer service rating (1–5 Stars)
     2. Timeliness of service attendance (`Yes`, `No`, `Not sure`)
     3. Officer professionalism and conduct (1–5 Stars)
     4. Frequency of status updates & communication (1–5 Stars, or `Not applicable`)
     5. Satisfaction with physical resolution (1–5 Stars)
     6. Issue resolved as explained (`Yes`, `Partially`, `No`)
     7. Overall municipal experience (1–5 Stars)
     *(No free-text comment boxes to eliminate unvalidated PII exposure and subjective bias).*
   - **Retaliation Protection**: Individual feedback documents are strictly restricted from field officer read access. Only the citizen owner, Department Admin, and Super Admin may access feedback records.

6. **Officer Performance Analytics (Phase 10)**:
   - Accessible via Admin Command Center under the "Officer Performance & Citizen Feedback" analytics tab.
   - **RBAC Department Isolation**: Department Admins only see aggregated metrics for officers in their department; Super Admins have city-wide municipal visibility.
   - **Transparent Handling of Unassigned Queues**: Complaints resolved without an assigned field officer are cleanly attributed to "Unassigned / General Queue" without distorting officer metrics.
   - **Multidimensional Metrics**: Mean star ratings, timeframe compliance percentages, resolution explanation fidelity, question-by-question distribution bars, and chronological response trends.
   - **Fairness Protocol & Review Threshold**: Clear advisory notices indicating metrics are statistical aggregations and highlighting officers requiring minimum evaluation thresholds.

---

## 🏗️ System Architecture

```
[ Citizen / Officer Web Browser ]
               │
               ▼ HTTP Port 80
 ┌─────────────────────────────────────────────────────────────┐
 │  Frontend Service (Docker: nagarmitra-frontend)             │
 │  - React 19 + Vite SPA with TailwindCSS & Lucide icons      │
 │  - Nginx Alpine Reverse Proxy                               │
 └──────────────────────────────┬──────────────────────────────┘
                                │ HTTP /api/
                                ▼
 ┌─────────────────────────────────────────────────────────────┐
 │  Backend Service (Docker: nagarmitra-backend)               │
 │  - Node.js Express REST API (Port 5000)                     │
 │  - Voice Assistant Gateway (Sarvam AI STT/TTS + Cache)      │
 │  - Google Cloud Firestore & Firebase Admin RBAC             │
 └──────────────────────────────┬──────────────────────────────┘
                                │ HTTP /predict, /health
                                ▼
 ┌─────────────────────────────────────────────────────────────┐
 │  AI/ML Microservice (Docker: nagarmitra-ai)                 │
 │  - Python 3.12 HTTP Server (Port 8000)                      │
 │  - 6 Scikit-Learn Pre-trained AI Models                     │
 └─────────────────────────────────────────────────────────────┘
```

---

## 👥 Role-Based Access Control (RBAC) Matrix

| Feature / Action | Citizen | Field Officer | Department Admin | Super Admin |
| :--- | :---: | :---: | :---: | :---: |
| File Grievance (Voice / Web) | ✅ | ❌ | ❌ | ❌ |
| Track Grievance Status | ✅ (Owned/Public) | ✅ (Dept) | ✅ (Dept) | ✅ (All) |
| Submit Resolution Proof | ❌ | ✅ (Assigned Dept) | ✅ (Dept) | ✅ |
| Verify Resolution & Rework | ❌ | ❌ | ✅ (Assigned Dept) | ✅ (All) |
| Formally Close Complaint | ❌ | ❌ | ✅ (Assigned Dept) | ✅ (All) |
| Submit 7-Question Feedback | ✅ (Closed & Owned) | ❌ | ❌ | ❌ |
| View Individual Feedback | ✅ (Own Feedback) | ❌ (Retaliation Guard) | ✅ (Assigned Dept) | ✅ (All) |
| Officer Performance Analytics | ❌ | ❌ | ✅ (Assigned Dept) | ✅ (All) |
| Hotspot / Anomaly Analytics | ❌ | ❌ | ✅ (Assigned Dept) | ✅ (All) |
| User & System Configuration | ❌ | ❌ | ❌ | ✅ |

---

## 🚀 Getting Started

### Prerequisites
- **Node.js**: v20 or higher
- **Python**: 3.10+ (for local AI server)
- **Docker & Docker Compose** (for containerized deployment)

### 1. Environment Setup
Copy `.env.example` to `.env`:
```bash
cp .env.example .env
```
Ensure required environment variables are set:
- `VITE_FIREBASE_API_KEY`, `FIREBASE_PROJECT_ID` (Firebase configuration)
- `SARVAM_API_KEY` (for voice assistant features)
- `PYTHON_ML_URL` (`http://127.0.0.1:8000` or `http://ai-service:8000`)

### 2. Running Locally

#### Terminal 1: Python AI Service
```bash
python ml/server.py 8000
```
Verifies model weights and starts HTTP server on port 8000.

#### Terminal 2: Node.js Express Backend
```bash
npm run server
```
Starts Express API gateway on port 5000.

#### Terminal 3: React Frontend
```bash
npm run dev
```
Starts Vite development server on `http://localhost:5173`.

### 3. Containerized Run (Docker Compose)
```bash
docker-compose up --build -d
```
Starts the frontend (`http://localhost:8080`), backend (`http://localhost:5001`), and AI microservice (`http://localhost:8001`) in isolated containers without requiring a `.env` file. (Override host ports via `FRONTEND_PORT` / `PORT` in `.env` if needed.)

---

## 🎯 Hackathon Evaluator Guide & Sample Accounts

To make evaluation fast and secure, **Evaluator / Dept Login** is accessible directly from the top navigation bar and the quick-access bar near the top of the homepage (`/auth` modal tabs: **Citizen**, **Field Officer**, **Admin / Super Admin**).

- **Citizens** self-register directly via the **Register** button (`Citizen` role only — privileged roles cannot be chosen during self-registration).
- **Citizen Complaint Intake** uses the voice-first **Conversational Voice Assistant** on `/citizen/report` (supports English, Tamil, Kannada, Hindi, and code-mixed speech with browser fallback when optional Sarvam AI keys are omitted).

### Sample Evaluator Accounts (Prototype / Offline Demo Mode)

When running without live Firebase credentials configured (`!isFirebaseConfigured()`), the app uses the local prototype directory seeded with three active municipal departments (**Water Supply**, **Roads & Infrastructure**, **Sanitation & Solid Waste**) and pre-populated sample grievances (`CP-2026-0001`..`CP-2026-0003`):

| Role | Department Scope | Email | Prototype Password | Capabilities |
| :--- | :--- | :--- | :--- | :--- |
| **Super Admin** | All Departments | `superadmin@civicpulse.org` (alias: `admin@civicpulse.org`) | `Admin@123` | Manage departments & SLAs (`/admin/departments`), create Department Admin & Officer accounts (`/admin/users`), view platform analytics |
| **Department Admin** | Water Supply (`water`) | `admin.water@civicpulse.org` | `Admin@123` | Create/manage Officers strictly in `water`, verify & close Water grievances |
| **Department Admin** | Roads (`roads`) | `admin.roads@civicpulse.org` | `Admin@123` | Create/manage Officers strictly in `roads`, verify & close Roads grievances |
| **Department Admin** | Sanitation (`garbage`) | `admin.sanitation@civicpulse.org` | `Admin@123` | Create/manage Officers strictly in `garbage`, verify & close Sanitation grievances |
| **Field Officer** | Water Supply (`water`) | `officer.water@civicpulse.org` | `Officer@123` | Acknowledge & resolve assigned `water` grievances only |
| **Field Officer** | Roads (`roads`) | `officer.roads@civicpulse.org` | `Officer@123` | Acknowledge & resolve assigned `roads` grievances only |
| **Field Officer** | Sanitation (`garbage`) | `officer.sanitation@civicpulse.org` | `Officer@123` | Acknowledge & resolve assigned `garbage` grievances only |

> **Important — Prototype Mode vs. Live Firebase Mode:**
> - **Prototype / Offline Mode**: Works immediately after `docker-compose up` or `npm run dev` with zero `.env` secrets. Account creation/suspension in `/admin/users` persists in browser storage for live demonstration.
> - **Live Firebase / Production Mode**: Hardcoded prototype passwords are **disabled** for wrong-password errors whenever `VITE_FIREBASE_*` is configured. Before evaluating against a real Firebase project:
>   1. Place your Firebase Admin service account JSON at `credentials/serviceAccountKey.json` (git-ignored) and configure `VITE_FIREBASE_*` in `.env`.
>   2. Run `node scripts/provisionDevAccounts.js` and `node scripts/provisionAdmin.js` to create the real Firebase Auth users, custom claims, and Firestore profiles with generated strong passwords (written only to the git-ignored `scratch/nagarmitra-test-credentials.txt`).
>   3. Once signed in as Super Admin or Department Admin with Firebase Admin SDK configured on the backend (`/api/admin/users`), admins can create new Department Admin / Officer accounts directly from `/admin/users`.

---

## 🧪 Testing & Verification

The test suite covers all 10 project phases with comprehensive unit, integration, and security tests:

```bash
# Run complete test suite (486 tests across 72 suites)
cmd.exe /c npm test

# Run Phase 10 Feedback & Performance Analytics suite specifically
cmd.exe /c node --test test/feedbackAndOfficerAnalyticsPhase10.test.js

# Verify production bundle build
cmd.exe /c npm run build
```

---

## 🎬 End-to-End Demonstration Sequence

Follow this standard flow to demonstrate NagarMitra AI in action:

1. **Intake (Citizen)**:
   - Sign in as Citizen (`citizen.feedback@example.com` or register a new citizen account).
   - Navigate to **"Report Grievance"**.
   - Use voice input or fill details (e.g. Category: *Roads & Infrastructure*, Title: *"Large Pothole near Bus Stand"*, Location: *Salem, Hasthampatti*).
   - AI automatically classifies category, estimates severity, predicts SLA due date, and checks for duplicate issues.

2. **Acknowledgment (Officer)**:
   - Sign in as Roads Officer (`officer.roads@civicpulse.org` / `Officer@123`).
   - Open **"Officer Inbox"** or **"Officer Action"** page for the ticket.
   - Click **"Acknowledge / Mark as Seen"**.
   - Notice: Response SLA timer halts; status transitions to `SEEN / IN_PROGRESS`.

3. **Resolution Evidence (Officer)**:
   - On the same ticket, upload after-rectification photo proof and enter mandatory engineering remarks (e.g., *"Asphalt leveled and compacted"*).
   - Submit resolution evidence.
   - Notice: Complaint status transitions to `VERIFICATION`; Verification SLA timer activates.

4. **Verification & Formal Closure (Department Admin)**:
   - Sign in as Roads Admin (`admin.roads@civicpulse.org` / `Admin@123`).
   - Navigate to **"Verification Queue"**. Inspect before and after photographic proof.
   - Click **"Approve & Verify Resolution"**. Ticket status transitions to `VERIFIED_RESOLVED`.
   - On Grievance Detail, click **"Close Complaint"** and enter closure notes.
   - Notice: Ticket status transitions to `CLOSED`. Citizen receives an automated feedback invitation notification.

5. **Citizen Feedback (Citizen)**:
   - Switch back to Citizen account. Open the closed complaint on **"Track Grievance"** or **"My Grievances"**.
   - The interactive **Citizen Feedback Form** is now unlocked.
   - Complete the 7 mandatory questions (star ratings and single-choice options).
   - Click **"Submit Official Feedback"**.
   - Notice: Feedback is saved deterministically (`FEEDBACK_${complaintId}`); a confirmation badge and notification are displayed; duplicate submissions are strictly blocked.

6. **Performance Analytics (Admin / Super Admin)**:
   - Sign in as Admin (`admin@civicpulse.org` / `Admin@123`).
   - Navigate to **"Analytics"** -> Select tab **"Officer Performance & Citizen Feedback"**.
   - View aggregated metrics: Average Service Rating, Professionalism Score, Timeframe Compliance %, Resolution Satisfaction %, Officer Breakdown Table, and Question Distribution Charts.
   - Test department and district filter dropdowns to observe strict RBAC scoping.
