"""
@file severity_engine.py
@description Core Machine Learning Engine for CivicPulse Component 4 (Severity / Priority Prediction).
Implements feature engineering, TF-IDF + structured feature preprocessing, Random Forest classification,
baseline models, dynamic reprioritization, and artifact persistence.

NOTE ON MULTIMODAL CAPABILITY:
This engine processes structured metadata and textual features. Attached photographic evidence
is evaluated strictly as an administrative presence flag (`has_evidence`). Pixel-level computer
vision is not implemented in this component.
"""

import os
import re
import json
import joblib
import numpy as np
import pandas as pd
from datetime import datetime

from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.preprocessing import OneHotEncoder, StandardScaler
from sklearn.compose import ColumnTransformer
from sklearn.pipeline import Pipeline
from sklearn.ensemble import RandomForestClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.dummy import DummyClassifier

# Severity label constants matching schema
SEVERITY_CLASSES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']

# High-consequence acute emergency terms posing immediate threat to life, public safety, or critical infrastructure
ACUTE_HAZARD_KEYWORDS = [
    'live wire', 'snapped wire', 'sparking', 'electrocution', 'electric shock', 'high-voltage',
    'collapse', 'collapsed', 'caving in', 'cave-in', 'sinkhole',
    'explosion', 'exploded', 'fire', 'gas leak', 'chemical leak',
    'toxic', 'poisonous', 'chemical effluent', 'fatal', 'fatality',
    'casualty', 'unconscious', 'cholera', 'severe illness', 'suffocation'
]

# Elevated civic disruption terms (significant community impact or widespread contamination)
ELEVATED_RISK_KEYWORDS = [
    'flooding', 'contamination', 'burst', 'ruptured', 'sewage backup',
    'prolonged', 'chronic', 'weeks', 'months', 'hazard', 'danger',
    'emergency', 'severe'
]

# Combined keyword list for general linguistic urgency tracking
# Explicitly EXCLUDES routine civic maintenance words (pothole, leak, broken, traffic, foul, open, blocked)
URGENCY_KEYWORDS = ACUTE_HAZARD_KEYWORDS + ELEVATED_RISK_KEYWORDS

DURATION_WORDS = {
    'one': 1, 'two': 2, 'three': 3, 'four': 4, 'five': 5,
    'six': 6, 'seven': 7, 'eight': 8, 'nine': 9, 'ten': 10,
    'eleven': 11, 'twelve': 12
}

def parse_duration_info(val="", text=""):
    """
    Parses duration into elapsed days and returns (days: float, has_duration: float).
    Handles '5 weeks', 'five weeks', '3 days', '2 months', '48 hours', 'few hours', etc.
    If no duration is mentioned in val or text, returns (0.0, 0.0).
    """
    candidates = []
    if val is not None and str(val).strip():
        candidates.append(str(val).lower().strip())
    if text is not None and str(text).strip():
        candidates.append(str(text).lower().strip())

    for target in candidates:
        m_month = re.search(r'(\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\s*(?:months?|mths?)', target)
        if m_month:
            num_str = m_month.group(1)
            num = int(num_str) if num_str.isdigit() else DURATION_WORDS.get(num_str, 1)
            return float(num * 30), 1.0

        m_week = re.search(r'(\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\s*(?:weeks?|wks?)', target)
        if m_week:
            num_str = m_week.group(1)
            num = int(num_str) if num_str.isdigit() else DURATION_WORDS.get(num_str, 1)
            return float(num * 7), 1.0

        m_day = re.search(r'(\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\s*(?:days?)', target)
        if m_day:
            num_str = m_day.group(1)
            num = int(num_str) if num_str.isdigit() else DURATION_WORDS.get(num_str, 1)
            return float(num), 1.0

        m_hour = re.search(r'(\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|few)\s*(?:hours?|hrs?)', target)
        if m_hour:
            num_str = m_hour.group(1)
            num = 2 if num_str == 'few' else (int(num_str) if num_str.isdigit() else DURATION_WORDS.get(num_str, 2))
            return round(float(num) / 24.0, 2), 1.0

        if 'immediate' in target or 'emergency' in target:
            return 0.1, 1.0

    return 0.0, 0.0

def parse_duration_to_days(val="", text=""):
    """
    Backward-compatible duration parser returning float days.
    """
    days, _ = parse_duration_info(val, text)
    return days

def extract_engineered_features(df):
    """
    Extracts structured, linguistic, spatial, temporal, and operational features
    from complaint records without post-event data leakage.
    """
    df = df.copy()

    # 1. Linguistic & Text Metrics
    if 'description' not in df.columns:
        df['description'] = ''
    else:
        df['description'] = df['description'].fillna('')

    if 'title' not in df.columns:
        df['title'] = ''
    else:
        df['title'] = df['title'].fillna('')

    df['desc_char_len'] = df['description'].str.len()
    df['desc_word_count'] = df['description'].apply(lambda s: len(s.split()))
    df['title_char_len'] = df['title'].str.len()
    df['title_word_count'] = df['title'].apply(lambda s: len(s.split()))

    def count_acute_hazard_keywords(text):
        text_lower = str(text).lower()
        return sum(1 for kw in ACUTE_HAZARD_KEYWORDS if kw in text_lower)

    def count_urgency_keywords(text):
        text_lower = str(text).lower()
        return sum(1 for kw in URGENCY_KEYWORDS if kw in text_lower)

    combined_text = df['title'] + ' ' + df['description']
    df['acute_hazard_kw_count'] = combined_text.apply(count_acute_hazard_keywords)
    df['urgency_kw_count'] = combined_text.apply(count_urgency_keywords)

    # 2. Categorical Standardizations
    if 'category_id' not in df.columns:
        df['category_id'] = 'other'
    else:
        df['category_id'] = df['category_id'].fillna('other')

    if 'department_code' not in df.columns:
        df['department_code'] = 'DEPT_GENERAL'
    else:
        df['department_code'] = df['department_code'].fillna('DEPT_GENERAL')

    if 'district' not in df.columns:
        df['district'] = 'Salem'
    else:
        df['district'] = df['district'].fillna('Salem')

    # 3. Operational Features & Evidence
    if 'support_count' in df.columns:
        df['support_count'] = df['support_count'].fillna(0).astype(float)
    else:
        df['support_count'] = 0.0

    if 'master_issue_count' in df.columns:
        df['master_issue_count'] = df['master_issue_count'].fillna(1).astype(float)
    else:
        df['master_issue_count'] = 1.0

    if 'hotspot_priority' in df.columns:
        df['hotspot_priority'] = df['hotspot_priority'].fillna(0.0).astype(float)
    else:
        df['hotspot_priority'] = 0.0

    # Administrative evidence flag (Note: purely presence flag, no computer vision)
    def check_has_evidence(row):
        val = row.get('has_evidence') if 'has_evidence' in row else row.get('hasEvidence')
        if val is not None:
            if isinstance(val, bool):
                return 1.0 if val else 0.0
            if str(val).lower() in ['true', '1', 'yes']:
                return 1.0
        ev_cnt = row.get('evidence_count') if 'evidence_count' in row else row.get('evidenceCount', 0)
        try:
            if ev_cnt and float(ev_cnt) > 0:
                return 1.0
        except (ValueError, TypeError):
            pass
        media = row.get('mediaUrls') if 'mediaUrls' in row else row.get('media_urls')
        if media and isinstance(media, list) and len(media) > 0:
            return 1.0
        return 0.0

    df['has_evidence'] = df.apply(check_has_evidence, axis=1).astype(float)

    # 4. Duration and Missing Duration Flag
    def get_duration_tuple(row):
        val = row.get('problem_duration') if 'problem_duration' in row else row.get('problemDuration', '')
        if (val is None or val == '') and 'duration_days' in row:
            val = row.get('duration_days')
        text = f"{row.get('title', '')} {row.get('description', '')}"
        return parse_duration_info(val, text)

    dur_tuples = df.apply(get_duration_tuple, axis=1)
    df['duration_days'] = [float(t[0]) for t in dur_tuples]
    df['has_duration'] = [float(t[1]) for t in dur_tuples]

    # 5. Combined Text field for TF-IDF
    df['full_text'] = df['title'] + ' ' + df['description']

    return df


class SeverityFeaturePipeline:
    """
    Handles feature preprocessing: text TF-IDF + categorical encoding + numerical scaling.
    """
    def __init__(self, max_tfidf_features=500):
        self.max_tfidf_features = max_tfidf_features
        self.tfidf_vectorizer = TfidfVectorizer(
            max_features=max_tfidf_features,
            ngram_range=(1, 2),
            stop_words='english'
        )

        self.num_cols = [
            'desc_char_len', 'desc_word_count', 'title_char_len',
            'title_word_count', 'urgency_kw_count', 'acute_hazard_kw_count',
            'support_count', 'master_issue_count', 'hotspot_priority',
            'duration_days', 'has_duration', 'has_evidence'
        ]
        self.cat_cols = ['category_id', 'department_code', 'district']

        self.scaler = StandardScaler()
        self.ohe = OneHotEncoder(handle_unknown='ignore', sparse_output=False)
        self.is_fitted = False

    def fit(self, df):
        df_feat = extract_engineered_features(df)

        # Fit TF-IDF on full text
        self.tfidf_vectorizer.fit(df_feat['full_text'])

        # Fit Scaler on Numerical Features
        self.scaler.fit(df_feat[self.num_cols])

        # Fit OneHotEncoder on Categorical Features
        self.ohe.fit(df_feat[self.cat_cols])

        self.is_fitted = True
        return self

    def transform(self, df, feature_subset='FULL'):
        if not self.is_fitted:
            raise RuntimeError("SeverityFeaturePipeline must be fitted before calling transform().")

        df_feat = extract_engineered_features(df)

        # Text TF-IDF matrix
        tfidf_mat = self.tfidf_vectorizer.transform(df_feat['full_text']).toarray()

        # Numerical matrix
        num_mat = self.scaler.transform(df_feat[self.num_cols])

        # Categorical matrix
        cat_mat = self.ohe.transform(df_feat[self.cat_cols])

        if feature_subset == 'TEXT_ONLY':
            return tfidf_mat
        elif feature_subset == 'STRUCTURED_ONLY':
            return np.hstack([num_mat, cat_mat])
        elif feature_subset == 'SPATIAL_TEMPORAL_ONLY':
            # Subset containing location/district and density/hotspot features
            dist_idx = [i for i, c in enumerate(self.ohe.get_feature_names_out(self.cat_cols)) if c.startswith('district')]
            cat_dist = cat_mat[:, dist_idx] if len(dist_idx) > 0 else np.zeros((len(df), 1))
            num_spat = num_mat[:, [6, 7, 8]]  # support_count, master_issue_count, hotspot_priority
            return np.hstack([num_spat, cat_dist])
        elif feature_subset == 'NO_COMPONENTS':
            # Exclude support_count (6), master_issue_count (7), hotspot_priority (8)
            num_base = num_mat[:, [0, 1, 2, 3, 4, 5, 9, 10, 11]]
            return np.hstack([tfidf_mat, num_base, cat_mat])
        else: # FULL
            return np.hstack([tfidf_mat, num_mat, cat_mat])

    def fit_transform(self, df, feature_subset='FULL'):
        return self.fit(df).transform(df, feature_subset=feature_subset)

    def get_feature_names(self):
        tfidf_names = [f"tfidf_{w}" for w in self.tfidf_vectorizer.get_feature_names_out()]
        num_names = self.num_cols
        cat_names = list(self.ohe.get_feature_names_out(self.cat_cols))
        return tfidf_names + num_names + cat_names


class SeverityPredictor:
    """
    Main Machine Learning Predictor for Component 4.
    Encapsulates Random Forest model, feature pipeline, hyperparameter configuration,
    and prediction methods.
    """
    def __init__(
        self,
        n_estimators=200,
        max_depth=12,
        min_samples_split=5,
        min_samples_leaf=2,
        class_weight='balanced',
        random_state=42,
        n_jobs=-1
    ):
        self.random_state = random_state
        self.model_params = {
            'n_estimators': n_estimators,
            'max_depth': max_depth,
            'min_samples_split': min_samples_split,
            'min_samples_leaf': min_samples_leaf,
            'class_weight': class_weight,
            'random_state': random_state,
            'n_jobs': n_jobs
        }
        self.feature_pipeline = SeverityFeaturePipeline()
        self.model = RandomForestClassifier(**self.model_params)
        self.classes_ = np.array(SEVERITY_CLASSES)

    def fit(self, train_df, feature_subset='FULL'):
        X_train = self.feature_pipeline.fit_transform(train_df, feature_subset=feature_subset)
        y_train = train_df['urgency_level'].values
        self.model.fit(X_train, y_train)
        return self

    def predict(self, df_or_dict, feature_subset='FULL'):
        if isinstance(df_or_dict, dict):
            df = pd.DataFrame([df_or_dict])
        elif isinstance(df_or_dict, list):
            df = pd.DataFrame(df_or_dict)
        else:
            df = df_or_dict.copy()

        df_feat = extract_engineered_features(df)
        X = self.feature_pipeline.transform(df, feature_subset=feature_subset)
        preds = self.model.predict(X)
        probs = self.model.predict_proba(X)

        results = []
        for i in range(len(df)):
            pred_class = preds[i]
            prob_dict = {cls: float(p) for cls, p in zip(self.model.classes_, probs[i])}
            confidence = float(np.max(probs[i]))

            row_feat = df_feat.iloc[i]
            dur_days = float(row_feat.get('duration_days', 0.0))
            has_dur = float(row_feat.get('has_duration', 0.0))
            has_evid = float(row_feat.get('has_evidence', 0.0))
            kw_cnt = int(row_feat.get('urgency_kw_count', 0))
            acute_kw_cnt = int(row_feat.get('acute_hazard_kw_count', 0))
            sup_cnt = float(row_feat.get('support_count', 0.0))
            mast_cnt = float(row_feat.get('master_issue_count', 1.0))
            hot_score = float(row_feat.get('hotspot_priority', 0.0))

            # Urgent hazard guard: ONLY fires when acute hazard keywords are present
            # and combined hazard probability (CRITICAL + HIGH) indicates substantial hazard risk (>= 0.45).
            # Routine civic issues (potholes, standard leaks, broken curbs, traffic) do NOT trigger this guard.
            hazard_prob = prob_dict.get('CRITICAL', 0.0) + prob_dict.get('HIGH', 0.0)
            if acute_kw_cnt > 0 and pred_class in ['LOW', 'MEDIUM'] and hazard_prob > prob_dict.get(pred_class, 0.0) and hazard_prob >= 0.45:
                pred_class = 'CRITICAL' if prob_dict.get('CRITICAL', 0.0) >= prob_dict.get('HIGH', 0.0) else 'HIGH'
                confidence = float(prob_dict[pred_class])

            factors = []
            if has_dur > 0:
                if dur_days >= 14:
                    factors.append(f"prolonged unresolved duration ({int(dur_days)} days)")
                elif dur_days >= 3:
                    factors.append(f"persisting issue duration ({int(dur_days)} days)")
                elif dur_days < 1:
                    factors.append(f"acute incident timing ({round(dur_days * 24)} hours)")

            if acute_kw_cnt > 0:
                factors.append(f"{acute_kw_cnt} acute emergency hazard indicator(s) in report text")
            elif kw_cnt > 0:
                factors.append(f"{kw_cnt} elevated civic disruption indicator(s) in report text")

            if mast_cnt > 1 or sup_cnt > 5:
                factors.append(f"public impact ({int(mast_cnt)} citizen report(s), {int(sup_cnt)} support endorsement(s))")

            if hot_score >= 50:
                factors.append(f"active municipal hotspot area (score {hot_score:.1f})")

            if has_evid > 0:
                factors.append("citizen photographic evidence attached for verification")

            if not factors:
                factors.append("standard routine municipal maintenance parameters")

            explanation = f"AI severity assessed as {pred_class} ({int(confidence * 100)}% model confidence) driven by: " + "; ".join(factors) + "."

            # Civic response recommendation mapping
            rec_map = {
                'LOW': 'Standard Scheduled Maintenance (Routine Queue)',
                'MEDIUM': 'Priority Inspection within 48 Hours',
                'HIGH': 'Urgent Field Deployment within 24 Hours',
                'CRITICAL': 'IMMEDIATE EMERGENCY RESPONSE & ESCALATION'
            }

            # Human review guardrail for high-consequence hazards with sub-50% confidence
            requires_human_review = bool(pred_class in ['CRITICAL', 'HIGH'] and confidence < 0.50)
            rec_action = rec_map.get(pred_class, 'Standard Review')
            if requires_human_review:
                rec_action = f"URGENT MANUAL REVIEW: {rec_action} (Low Model Confidence: {int(confidence * 100)}%)"
                explanation += " [URGENT HUMAN REVIEW REQUIRED: High-impact hazard flagged with low model confidence.]"

            results.append({
                'predicted_severity': pred_class,
                'confidence': confidence,
                'class_probabilities': prob_dict,
                'requires_human_review': requires_human_review,
                'recommended_action': rec_action,
                'explanation': explanation,
                'factors': factors,
                'features_considered': {
                    'duration_days': dur_days,
                    'has_duration': bool(has_dur),
                    'has_evidence': bool(has_evid),
                    'urgency_keywords': kw_cnt,
                    'acute_hazard_keywords': acute_kw_cnt,
                    'support_count': sup_cnt,
                    'master_issue_count': mast_cnt,
                    'hotspot_priority': hot_score,
                },
                'evidence_metadata': {
                    'has_evidence': bool(has_evid),
                    'evidence_analysis_type': 'ATTACHMENT_FLAG_ONLY',
                    'has_computer_vision': False,
                    'note': 'Image attachment verified as administrative presence; pixel computer vision is not implemented.'
                },
                'model_version': '1.0.0-rf-component4',
                'prediction_timestamp': datetime.now().isoformat()
            })

        if isinstance(df_or_dict, dict):
            return results[0]
        return results

    def get_feature_importances(self):
        if not hasattr(self.model, 'feature_importances_'):
            return None
        importances = self.model.feature_importances_
        feature_names = self.feature_pipeline.get_feature_names()
        fi_df = pd.DataFrame({
            'feature': feature_names,
            'importance': importances
        }).sort_values(by='importance', ascending=False).reset_index(drop=True)
        return fi_df

    def save_artifacts(self, artifact_dir="ml/severity_prediction/artifacts"):
        os.makedirs(artifact_dir, exist_ok=True)
        model_path = os.path.join(artifact_dir, "random_forest.joblib")
        pipeline_path = os.path.join(artifact_dir, "feature_preprocessor.joblib")
        meta_path = os.path.join(artifact_dir, "model_meta.json")

        joblib.dump(self.model, model_path)
        joblib.dump(self.feature_pipeline, pipeline_path)

        meta = {
            "model_type": "RandomForestClassifier",
            "model_version": "1.0.0-rf-component4",
            "classes": SEVERITY_CLASSES,
            "hyperparameters": self.model_params,
            "training_timestamp": datetime.now().isoformat(),
            "random_state": self.random_state
        }
        with open(meta_path, "w") as f:
            json.dump(meta, f, indent=2)

        print(f"[SUCCESS] Saved Component 4 severity artifacts to {artifact_dir}")

    def load_artifacts(self, artifact_dir="ml/severity_prediction/artifacts"):
        model_path = os.path.join(artifact_dir, "random_forest.joblib")
        pipeline_path = os.path.join(artifact_dir, "feature_preprocessor.joblib")

        if not (os.path.exists(model_path) and os.path.exists(pipeline_path)):
            raise FileNotFoundError(f"Model artifacts missing in {artifact_dir}")

        self.model = joblib.load(model_path)
        self.feature_pipeline = joblib.load(pipeline_path)
        print(f"[SUCCESS] Loaded Component 4 severity model from {artifact_dir}")
        return self
