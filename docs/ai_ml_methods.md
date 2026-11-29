# NagarMitra AI: Machine Learning Methodologies & Mathematical Formulation

**Project:** NagarMitra AI  
**Context:** Research Methodologies for Intelligent Municipal Redressal  
**Source Code Reference:** `ml/` microservice repository  

---

## 1. Executive Summary of AI Subsystems

The NagarMitra AI microservice incorporates six specialized machine learning and spatial intelligence modules:

| Component | Module Name | Algorithm / Model | Core Objective |
| :---: | :--- | :--- | :--- |
| **C1** | Complaint Classifier | TF-IDF + SGDClassifier (Log-Loss) | Automated department triage |
| **C2** | Duplicate Detection | Multimodal Fusion (Text, Geo, Image) | Deduplication & citizen demand aggregation |
| **C3** | Location Hotspots | DBSCAN (Haversine Metric) | Spatial density clustering of municipal failures |
| **C4** | Severity Predictor | Balanced Random Forest (100 Trees) | Urgency & safety triage (4-class classification) |
| **C5** | SLA Breach Predictor | Calibrated Random Forest Classifier | Early warning for statutory resolution breaches |
| **C6** | Anomaly Detector | Multimodal Isolation Forest | Municipal emergency & volume spike detection |

---

## 2. Component 1: Complaint Classification

### 2.1 Purpose & Role
When a citizen registers a grievance, unstructured text must be mapped instantly to the responsible municipal department (Roads, Drainage, Sanitation, Water, Electricity, Works, or General).

### 2.2 Mathematical Formulation
- **Feature Extraction:** Sublinear TF-IDF vectorization:
  $$\text{TF-IDF}(t, d, D) = (1 + \log(\text{tf}(t, d))) \cdot \log\left(\frac{1 + |D|}{1 + |\{d \in D : t \in d\}|}\right)$$
  N-gram range: $(1, 2)$, English stop-words removed, sublinear term-frequency enabled.
- **Classification Engine:** Stochastic Gradient Descent with Logistic Loss (Calibrated Support Vector / Logistic Loss):
  $$\min_{w} \frac{1}{n} \sum_{i=1}^n \log\left(1 + \exp\left(-y_i w^T x_i\right)\right) + \frac{\alpha}{2} \|w\|_2^2$$
  Yields well-calibrated class probability distributions across all 7 target departments.

### 2.3 Integration
Dispatched via Express `POST /api/ai/predict` to Python `POST /predict`. The Express layer validates input length and caches results.

---

## 3. Component 2: Multimodal Duplicate Detection

### 3.1 Purpose & Role
Identifies when multiple citizens report the same real-world issue (e.g., the same flooded underpass or broken water main) to avoid redundant municipal crew dispatch.

### 3.2 Multimodal Fusion Equation
For an incoming query complaint $q$ and candidate historical complaint $c$, total similarity $S(q, c)$ is computed as a weighted convex combination:

$$S(q, c) = w_{\text{text}} \cdot S_{\text{text}}(q, c) + w_{\text{geo}} \cdot S_{\text{geo}}(q, c) + w_{\text{img}} \cdot S_{\text{img}}(q, c)$$

Where weights satisfy $\sum w_i = 1.0$:
- **Default (Tri-Modal):** $w_{\text{text}} = 0.30$, $w_{\text{geo}} = 0.45$, $w_{\text{img}} = 0.25$.
- **Text + Location (No Image):** $w_{\text{text}} = 0.45$, $w_{\text{geo}} = 0.55$, $w_{\text{img}} = 0.0$.

#### Sub-Modality Similarity Metrics:
1. **Text Similarity ($S_{\text{text}}$):** Cosine similarity over TF-IDF vectors:
   $$S_{\text{text}} = \frac{v_q \cdot v_c}{\|v_q\| \|v_c\|}$$
2. **Spatial Distance Decay ($S_{\text{geo}}$):** Haversine great-circle distance $d(q, c)$ with exponential distance penalty:
   $$S_{\text{geo}} = \max\left(0, 1 - \frac{d(q, c)}{d_{\text{max}}}\right), \quad d_{\text{max}} = 1000\text{ meters}$$
   If $d(q, c) \le 100\text{m}$, spatial confidence is weighted at $1.0$.
3. **Visual Similarity ($S_{\text{img}}$):** Normalized Hamming distance between 64-bit perceptual image hashes (pHash):
   $$S_{\text{img}} = 1 - \frac{\text{HammingDistance}(\text{pHash}_q, \text{pHash}_c)}{64}$$

### 3.3 Scalability Architecture (Spatial Grid Indexing)
To prevent $O(N^2)$ cross-comparison at municipal scale, candidates are pre-filtered using a geospatial bounding-box hash bucket ($0.01^\circ \approx 1.1\text{km}$). This eliminates $99.8\%$ of non-relevant candidates before computing costly text or image similarities.

---

## 4. Component 3: Location Hotspot Engine

### 4.1 Purpose & Role
Aggregates geographical coordinates of grievances to identify localized, high-density failure clusters indicating structural municipal decay.

### 4.2 Algorithm: Density-Based Spatial Clustering of Applications with Noise (DBSCAN)
- **Metric:** Haversine metric on radian coordinates:
  $$D(\text{pt}_1, \text{pt}_2) = 2R \arcsin\left(\sqrt{\sin^2\left(\frac{\Delta \phi}{2}\right) + \cos \phi_1 \cos \phi_2 \sin^2\left(\frac{\Delta \lambda}{2}\right)}\right)$$
- **Parameters:**
  - $\epsilon = 350\text{ meters}$ ($\approx 0.0000549\text{ radians}$)
  - $\text{min\_samples} = 5$
- **Hotspot Priority Scoring:**
  For each discovered cluster $C_k$, the municipal severity score is calculated:
  $$\text{HotspotScore}(C_k) = \ln(|C_k| + 1) \cdot \left(\frac{1}{|C_k|} \sum_{i \in C_k} \text{SeverityWeight}_i\right) \cdot \exp(-\lambda \cdot \Delta t)$$
  Where $\lambda$ is a temporal decay parameter prioritizing active grievances over historical resolved clusters.

---

## 5. Component 4: Severity Prediction Engine

### 5.1 Purpose & Role
Classifies citizen grievance urgency into 4 ordinal tiers:
- **LOW:** Minor cosmetic flaws, street sweeping requests.
- **MEDIUM:** Non-hazardous potholes, slow storm drains.
- **HIGH:** Blocked main roads, widespread water supply failure.
- **CRITICAL:** High-voltage live wire fall, major gas leak, collapsing bridge.

### 5.2 Model Architecture
- **Model:** Balanced Random Forest Classifier ($N_{\text{trees}} = 100$, $\text{max\_depth} = 8$, `class_weight="balanced"`).
- **Features:** 40+ engineering signals:
  - Lexical urgency keyword indicators (`life_threat`, `hazard`, `flooding`, `sparking`).
  - Sentiment polarity and subjectivity.
  - Category one-hot embeddings.
  - Temporal hour and day features.

---

## 6. Component 5: SLA Breach Prediction Engine

### 6.1 Purpose & Role
Provides predictive governance intelligence by forecasting whether a newly filed complaint will violate its statutory Service Level Agreement (SLA) before work begins.

### 6.2 Model Architecture
- **Model:** Random Forest Classifier trained on operational municipal resolution logs.
- **Key Predictor Features:**
  - `is_working_hours` (Feature Importance: $0.2378$)
  - `hotspot_score_at_submission` ($0.0860$)
  - `created_hour` ($0.0808$)
  - `density_score_at_submission` ($0.0778$)
  - `response_sla_hours` ($0.0699$)
  - Spatial coordinates and historical department resolution backlog.

---

## 7. Component 6: Spatiotemporal Anomaly Detection Engine

### 7.1 Purpose & Role
Detects municipal emergencies (such as flash floods, burst water mains, or coordinated spam attacks) by identifying statistical anomalies across rolling spatiotemporal time windows.

### 7.2 Model Architecture
- **Algorithm:** Multi-dimensional Isolation Forest (`contamination=0.05`).
- **Input Feature Vector per Window:**
  $$X_w = [\text{RawVolume}, \text{UniqueRatio}, \text{DuplicateRatio}, \text{MeanHotspotScore}, \text{SLARiskRate}, \text{CriticalSeverityRate}]$$
- **Pattern Classification:**
  - `VOLUME_SPIKE`: Observed volume $\ge 3\times$ baseline.
  - `DUPLICATE_STORM`: Unusually high duplicate ratio ($>0.70$).
  - `SLA_RISK_SPIKE`: Severe escalation in SLA breach probability ($>0.65$).
  - `SEVERITY_CONCENTRATION`: Sudden surge in CRITICAL grievances.
