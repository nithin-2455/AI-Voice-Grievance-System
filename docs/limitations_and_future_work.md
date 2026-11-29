# NagarMitra AI: Technical Limitations & Future Research Roadmap

**Project:** NagarMitra AI  
**Context:** Engineering Constraints, Algorithmic Boundary Conditions, and Future Work  

---

## 1. Data and Dataset Limitations

1. **Synthetic & Semi-Supervised Ground Truth:**
   - While the canonical test sets and ground-truth pairs ($500$ duplicate pairs, $630$ severity records, $630$ SLA/anomaly windows) rigorously measure relative algorithmic performance, they were curated in a controlled academic environment.
   - Real-world citizen complaints frequently contain code-mixed vernacular (e.g., "Hinglish", "Kanglish"), extreme typographical errors, and ambiguous colloquial descriptions.
2. **Visual Modality Constraints:**
   - Visual duplicate matching relies on 64-bit perceptual image hashing (`dHash` / `pHash`). While effective for detecting cropped, compressed, or identical photographs, perceptual hashing degrades when citizens photograph the same pothole from wildly different angles or under contrasting lighting conditions.

---

## 2. Machine Learning Model Limitations

1. **Category Classification (C1):**
   - The current engine uses Sublinear TF-IDF + SGDClassifier. While lightweight, highly calibrated, and fast ($<3\text{ms}$ inference), it relies on upfront translation of non-English text via the Sarvam translation service.
   - **Future Improvement:** Deploying a fine-tuned multilingual transformer (e.g., `IndicBERT` or `MuRIL`) to process Indian regional languages natively without an intermediate translation hop.
2. **Spatial Clustering (C3):**
   - DBSCAN operates with fixed spatial distance ($\epsilon = 350\text{ meters}$). In hyper-dense urban cores, 350m may bridge separate intersections; in sparse suburban wards, 350m may artificially fragment true clusters.
   - **Future Improvement:** Migration to Hierarchical DBSCAN (`HDBSCAN`) to automatically extract clusters across varying spatial density gradients.
3. **SLA Breach and Severity Predictors (C4 & C5):**
   - Random Forest classifiers depend on feature distributions derived from typical municipal working hours and historical turnaround logs. Unexpected external shocks (e.g., unseasonal monsoon storms or contractor strikes) require continuous online model retraining.

---

## 3. Infrastructure & Deployment Limitations

1. **In-Memory Rate Limiting:**
   - The current Express rate limiter maintains sliding-window hit counts in the Node process heap. While optimal for single-instance demonstrations, a horizontally scaled Kubernetes deployment with multiple backend replicas would fragment rate-limit state across instances unless backed by a centralized Redis cluster (`rate-limit-redis`).
2. **Local Model Artifact Packaging:**
   - Serialized `.joblib` model weights and vectorizers currently reside directly in the `ml/*/artifacts/` repository directories. In an enterprise multi-region cloud deployment, model artifacts should be pulled during container startup from Google Cloud Storage (GCS) or an S3 bucket with versioned artifact hashing.
3. **Local Docker Environment:**
   - Docker CLI was absent on the development workstation during Phase 5A audit. Container definitions have been verified against Open Container Initiative (OCI) and Docker Compose standards, but full orchestration tests must be executed on a host running Docker Engine.

---

## 4. Future Research Directions

1. **Deep Multimodal Representation Learning:**
   - Replacing perceptual hashing and TF-IDF with a unified multimodal embedding space (e.g., fine-tuned CLIP or Multimodal Transformers) that projects images, geographic coordinates, and textual descriptions into a shared latent metric space.
2. **Automated Field Officer Dispatch & Vehicle Routing (VRP):**
   - Augmenting the Officer Workstation with routing optimization algorithms (e.g., OR-Tools) to sequence daily grievance inspections along fuel-optimal municipal routes.
3. **Edge IoT Sensor Integration:**
   - Integrating municipal SCADA systems and IoT water-level sensors directly with the `/api/complaints` gateway to trigger automated preventative maintenance tickets before citizen discovery.
4. **Conversational Multi-Turn Voice Agents:**
   - Extending the Sarvam AI STT/TTS pipeline into an autonomous interactive IVR voice agent capable of clarifying ambiguous locations via real-time speech.
