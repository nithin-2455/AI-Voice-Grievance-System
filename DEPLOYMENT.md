# NagarMitra AI - Production Deployment & Operations Guide

## 1. System Architecture Overview

NagarMitra AI is an enterprise-grade municipal grievance redressal platform structured into three decoupled, container-ready tiers:

```
[ Citizen / Officer Web Browser ]
               │
               ▼ HTTP Port 80
 ┌─────────────────────────────────────────────────────────────┐
 │  Frontend Service (Docker: nagarmitra-frontend)             │
 │  - High-performance Nginx Alpine web server                 │
 │  - Single Page Application (SPA) HTML5 routing              │
 │  - Reverse proxy /api/ requests to the backend container    │
 └──────────────────────────────┬──────────────────────────────┘
                                │ HTTP /api/
                                ▼
 ┌─────────────────────────────────────────────────────────────┐
 │  Backend Service (Docker: nagarmitra-backend)               │
 │  - Node.js 20 Express REST API                              │
 │  - Security: Rate limiting, Strict CORS allowlist           │
 │  - Firebase Admin SDK (Cloud Firestore & Auth RBAC)         │
 └──────────────────────────────┬──────────────────────────────┘
                                │ HTTP /predict, /health
                                ▼
 ┌─────────────────────────────────────────────────────────────┐
 │  AI/ML Microservice (Docker: nagarmitra-ai)                 │
 │  - Python 3.12 HTTP Server (Port 8000)                      │
 │  - Pre-loaded local Scikit-Learn model artifacts:           │
 │    1. Complaint Classifier (Department routing)             │
 │    2. Multimodal Duplicate Engine                           │
 │    3. Location Hotspot Engine                               │
 │    4. Severity Predictor                                    │
 │    5. SLA Breach Predictor                                  │
 │    6. Isolation Forest Anomaly Detector                     │
 └─────────────────────────────────────────────────────────────┘
```

---

## 2. Environment Configuration

1. Copy the template `.env.example` to `.env`:
   ```bash
   cp .env.example .env
   ```
2. Configure mandatory production variables:

| Variable | Description | Example / Default |
| :--- | :--- | :--- |
| `NODE_ENV` | Application environment mode | `production` |
| `CORS_ORIGIN` | Strict comma-separated origin allowlist | `http://localhost,https://nagarmitra.gov.in` |
| `PYTHON_ML_URL` | Upstream AI service URL | `http://ai-service:8000` (Docker) / `http://127.0.0.1:8000` (Local) |
| `FIREBASE_PROJECT_ID` | Google Cloud Firebase Project ID | `smart-grievance-system-demo` |
| `FIREBASE_CLIENT_EMAIL` | Service Account Email | `firebase-adminsdk@project.iam.gserviceaccount.com` |
| `FIREBASE_PRIVATE_KEY` | Service Account RSA Private Key | `"-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n"` |
| `VITE_FIREBASE_API_KEY` | Client-side Firebase Web API Key | `AIzaSy...` |
| `VITE_SARVAM_API_KEY` | Sarvam AI Speech-to-Text API Key | `sk_...` |

> **Security Note**: Never commit `.env` or Firebase Service Account JSON files into git. `.dockerignore` and `.gitignore` ensure these credentials remain excluded from images and repositories.

---

## 3. Running Locally (Without Docker)

To run the full stack on a development machine:

### Terminal 1: Python AI Service
```bash
# Optional: Activate virtual environment
python ml/server.py 8000
```
- Listens on `http://127.0.0.1:8000`
- Verifies model loading and exposes `/health`

### Terminal 2: Node.js Express Backend
```bash
npm run server
```
- Listens on `http://127.0.0.1:5000`
- Exposes REST API, rate limiters, and `/api/health` probes

### Terminal 3: React + Vite Frontend
```bash
npm run dev
```
- Listens on `http://localhost:5173`
- Proxies `/api` calls directly to `http://localhost:5000`

---

## 4. Containerized Deployment (Docker & Docker Compose)

Docker Compose orchestrates all three services on an isolated bridge network (`nagarmitra-network`), allowing inter-service communication via Docker service hostnames (`http://ai-service:8000` and `http://backend:5000`).

### Starting the Services
```bash
# Build and run containers in detached mode
docker-compose up --build -d
```

### Inspecting Container Status
```bash
docker-compose ps
```

### Monitoring Application Logs
```bash
# Stream all logs
docker-compose logs -f

# Stream backend logs only
docker-compose logs -f backend
```

### Stopping the Services
```bash
docker-compose down
```

---

## 5. Health Check & Readiness Endpoints

The system provides dedicated liveness and readiness probes designed for Kubernetes, AWS ECS, or Docker Compose health monitoring:

### 1. Express Backend Liveness Probe: `GET /api/health/live`
- **Purpose**: Verifies that the Node process is running and accepting HTTP requests.
- **Response**: `200 OK`
  ```json
  {
    "status": "alive",
    "timestamp": "2026-10-17T07:55:00.000Z",
    "uptimeSeconds": 142
  }
  ```

### 2. Express Backend Readiness Probe: `GET /api/health/ready`
- **Purpose**: Verifies that the backend is ready for customer traffic. Checks:
  - Production CORS allowlist configuration (fails if unconfigured or wildcard `*`).
  - Upstream connectivity to the Python ML microservice.
- **Response**: `200 OK` (when fully ready) or `503 Service Unavailable` (if misconfigured or degraded).

### 3. Full Health Telemetry: `GET /api/health`
- **Purpose**: Comprehensive telemetry of connected subsystems (Firebase Admin, Python AI engines).

### 4. Python ML Service Health Probe: `GET http://localhost:8000/health`
- **Purpose**: Inspects all 6 AI engines (`classifier`, `duplicate_engine`, `hotspot_engine`, `severity_predictor`, `sla_predictor`, `anomaly_predictor`). Returns `503 Degraded` if any model failed to initialize.

### 5. Frontend Nginx Health Probe: `GET http://localhost/healthz`
- **Response**: `200 OK`

---

## 6. Security Hardening Measures Implemented

1. **Production CORS Allowlist**: In `production`, origins are strictly validated against `CORS_ORIGIN`. Wildcards (`*`) or unconfigured allowlists safely reject incoming cross-origin requests with `403 Forbidden`.
2. **Rate Limiting**: Sliding window in-memory rate limiting:
   - General API: 180 requests/minute per IP with RFC standard headers (`RateLimit-Limit`, `RateLimit-Remaining`).
   - AI endpoints (`/api/ai/*`): 60 requests/minute per IP.
3. **Mock Token Ban in Production**: The token verification service strictly rejects development tokens (`mock-token-*` and `test-token-*`) in production with a `Security Violation` error.
4. **Credential Isolation**: Firebase Admin credentials and private keys are never exposed in logs, client responses, or Vite client bundles.
5. **Least Privilege Containers**: Python AI container runs as `mluser` (UID 1001) and Node backend container runs as `node` (UID 1000). Neither container executes with root privileges.
