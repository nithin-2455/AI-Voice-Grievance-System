"""
@file test_severity_model.py
@description Unit test suite for Component 4 (AI Severity / Priority Prediction).
Verifies feature extraction, prediction output structure, category invariance,
acute emergency escalation, routine complaint non-escalation, missing duration resilience,
and evidence metadata transparency.
"""

import unittest
import os
import sys
import pandas as pd
import numpy as np

sys.path.insert(0, os.path.dirname(__file__))
from severity_engine import SeverityPredictor, SeverityFeaturePipeline, SEVERITY_CLASSES, extract_engineered_features

class TestSeverityEngine(unittest.TestCase):

    @classmethod
    def setUpClass(cls):
        cls.artifact_dir = os.path.join(os.path.dirname(__file__), "artifacts")
        cls.predictor = SeverityPredictor()
        cls.predictor.load_artifacts(cls.artifact_dir)

    def test_01_artifact_existence(self):
        """Verify model artifact files exist on disk"""
        self.assertTrue(os.path.exists(os.path.join(self.artifact_dir, "random_forest.joblib")))
        self.assertTrue(os.path.exists(os.path.join(self.artifact_dir, "feature_preprocessor.joblib")))
        self.assertTrue(os.path.exists(os.path.join(self.artifact_dir, "model_meta.json")))

    def test_02_feature_extraction(self):
        """Verify engineered features are cleanly extracted without leakage and routine terms excluded"""
        sample_df = pd.DataFrame([{
            'title': 'Road Damage & Pothole',
            'description': 'Severe dangerous pothole causing accidents near metro station',
            'category_id': 'roads',
            'department_code': 'DEPT_ROADS',
            'district': 'Salem Central',
            'support_count': 15,
            'master_issue_count': 4,
            'hotspot_priority': 85.0,
            'has_evidence': True
        }])
        df_feat = extract_engineered_features(sample_df)
        self.assertIn('desc_char_len', df_feat.columns)
        self.assertIn('urgency_kw_count', df_feat.columns)
        self.assertIn('acute_hazard_kw_count', df_feat.columns)
        self.assertIn('has_duration', df_feat.columns)
        self.assertIn('has_evidence', df_feat.columns)

        # 'severe' and 'danger' match elevated risk keywords; 'pothole', 'accident', 'damage' are routine words
        self.assertEqual(df_feat['urgency_kw_count'].iloc[0], 2)
        # No acute life-safety emergency terms (like live wire, collapse, explosion)
        self.assertEqual(df_feat['acute_hazard_kw_count'].iloc[0], 0)
        # Duration was not provided in sample_df
        self.assertEqual(df_feat['has_duration'].iloc[0], 0.0)
        self.assertEqual(df_feat['has_evidence'].iloc[0], 1.0)

    def test_03_prediction_output_structure(self):
        """Verify single record prediction output format"""
        complaint = {
            'title': 'Sewage Pipe Burst',
            'description': 'Sewage water leaking onto main road causing extreme health hazard and smell.',
            'category_id': 'water',
            'department_code': 'DEPT_WATER'
        }
        res = self.predictor.predict(complaint)
        self.assertIn('predicted_severity', res)
        self.assertIn(res['predicted_severity'], SEVERITY_CLASSES)
        self.assertIn('confidence', res)
        self.assertGreaterEqual(res['confidence'], 0.0)
        self.assertLessEqual(res['confidence'], 1.0)
        self.assertIn('class_probabilities', res)
        self.assertEqual(len(res['class_probabilities']), 4)
        self.assertIn('evidence_metadata', res)
        self.assertEqual(res['evidence_metadata']['has_computer_vision'], False)
        self.assertEqual(res['evidence_metadata']['evidence_analysis_type'], 'ATTACHMENT_FLAG_ONLY')

    def test_04_four_severity_classes(self):
        """Verify model output covers standard 4 severity classes"""
        for cls_label in SEVERITY_CLASSES:
            self.assertIn(cls_label, self.predictor.classes_)

    def test_05_missing_fields_resilience(self):
        """Verify model gracefully handles missing optional fields"""
        minimal_complaint = {
            'description': 'General complaint regarding trash overflow.'
        }
        res = self.predictor.predict(minimal_complaint)
        self.assertIn('predicted_severity', res)
        self.assertEqual(res['features_considered']['has_duration'], False)

    def test_06_batch_prediction(self):
        """Verify batch prediction on DataFrame"""
        df = pd.DataFrame([
            {'title': 'Issue 1', 'description': 'Minor street light timing issue', 'category_id': 'streetlights'},
            {'title': 'Issue 2', 'description': 'Dangerous open high voltage wire sparking', 'category_id': 'streetlights'}
        ])
        results = self.predictor.predict(df)
        self.assertEqual(len(results), 2)

    def test_07_deterministic_inference(self):
        """Verify deterministic predictions across repeated calls"""
        complaint = {
            'title': 'Broken Bridge Wall',
            'description': 'Bridge wall collapse hazard on river bank',
            'category_id': 'infrastructure'
        }
        res1 = self.predictor.predict(complaint)
        res2 = self.predictor.predict(complaint)
        self.assertEqual(res1['predicted_severity'], res2['predicted_severity'])
        self.assertAlmostEqual(res1['confidence'], res2['confidence'], places=5)

    def test_08_component_2_and_3_features(self):
        """Verify inclusion of master issue count and hotspot priority score"""
        complaint = {
            'title': 'Pothole report',
            'description': 'Deep pothole on main road',
            'category_id': 'roads',
            'master_issue_count': 12,
            'hotspot_priority': 92.5
        }
        res = self.predictor.predict(complaint)
        self.assertIn(res['predicted_severity'], SEVERITY_CLASSES)

    def test_09_prolonged_road_obstruction_five_weeks(self):
        """Verify that a road obstruction continued for five weeks is predicted as HIGH with meaningful explanation"""
        complaint = {
            'title': 'Road obstruction',
            'description': 'Road obstruction has continued for five weeks on transit corridor blocking vehicular movement.',
            'category_id': 'roads',
            'department_code': 'DEPT_ROADS'
        }
        res = self.predictor.predict(complaint)
        self.assertEqual(res['predicted_severity'], 'HIGH')
        self.assertGreater(res['confidence'], 0.0)
        self.assertIn('duration', res['explanation'])
        self.assertEqual(res['features_considered']['duration_days'], 35.0)
        self.assertEqual(res['features_considered']['has_duration'], True)

    def test_10_low_confidence_hazard_human_review_flag(self):
        """Verify that high-impact hazards with low model confidence (<0.50) trigger requires_human_review flag"""
        complaint = {
            'title': 'Live 440V wire collapse sparking',
            'description': 'High voltage live electric wire snapped and hanging dangerously across street near primary school with sparking',
            'category_id': 'streetlights',
            'problem_duration': '2 hours'
        }
        res = self.predictor.predict(complaint)
        self.assertIn('requires_human_review', res)
        if res['predicted_severity'] in ['CRITICAL', 'HIGH'] and res['confidence'] < 0.50:
            self.assertTrue(res['requires_human_review'])
            self.assertIn('URGENT MANUAL REVIEW', res['recommended_action'])
            self.assertIn('URGENT HUMAN REVIEW REQUIRED', res['explanation'])

    def test_11_routine_complaints_not_escalated_to_critical(self):
        """Verify routine civic complaints (pothole, dripping tap, missing bin lid) are NOT falsely escalated to CRITICAL"""
        routine_pothole = {
            'title': 'Pothole on neighborhood lane',
            'description': 'Pothole approximately 1 foot wide causing discomfort for two-wheelers in neighborhood street.',
            'category_id': 'roads',
            'department_code': 'DEPT_ROADS'
        }
        res_pothole = self.predictor.predict(routine_pothole)
        self.assertNotEqual(res_pothole['predicted_severity'], 'CRITICAL')
        self.assertEqual(res_pothole['features_considered']['acute_hazard_keywords'], 0)

        routine_water = {
            'title': 'Minor street tap valve dripping',
            'description': 'Public street tap dripping slowly near community park.',
            'category_id': 'water',
            'department_code': 'DEPT_WATER'
        }
        res_water = self.predictor.predict(routine_water)
        self.assertIn(res_water['predicted_severity'], ['LOW', 'MEDIUM'])
        self.assertEqual(res_water['features_considered']['acute_hazard_keywords'], 0)

        routine_garbage = {
            'title': 'Public dustbin lid missing',
            'description': 'Plastic dustbin lid missing at street corner bin.',
            'category_id': 'garbage',
            'department_code': 'DEPT_SANITATION'
        }
        res_garbage = self.predictor.predict(routine_garbage)
        self.assertIn(res_garbage['predicted_severity'], ['LOW', 'MEDIUM'])

    def test_12_acute_hazard_emergency_escalation(self):
        """Verify acute life-safety emergencies (snapped live wire, collapse, toxic effluent) are classified as CRITICAL"""
        acute_electric = {
            'title': 'High-voltage 11kV live wire snapped hanging across school gate',
            'description': 'Sparking live electrical cable hanging at chest height right outside primary school entrance.',
            'category_id': 'streetlights',
            'department_code': 'DEPT_LIGHTING'
        }
        res = self.predictor.predict(acute_electric)
        self.assertEqual(res['predicted_severity'], 'CRITICAL')
        self.assertGreaterEqual(res['features_considered']['acute_hazard_keywords'], 1)

        acute_collapse = {
            'title': 'Catastrophic road cave-in and asphalt collapse',
            'description': 'Massive crater opened up on main arterial road causing vehicle overturn and imminent life hazard.',
            'category_id': 'roads',
            'department_code': 'DEPT_ROADS'
        }
        res_collapse = self.predictor.predict(acute_collapse)
        self.assertEqual(res_collapse['predicted_severity'], 'CRITICAL')

    def test_13_missing_duration_and_evidence_transparency(self):
        """Verify complaints with missing duration do not fabricate duration factors, and evidence metadata is transparent"""
        complaint = {
            'title': 'Uneven road paver block near bus stop',
            'description': 'Interlocking paver blocks displaced near local bus shelter area.',
            'category_id': 'roads',
            'department_code': 'DEPT_ROADS',
            'has_evidence': True
        }
        res = self.predictor.predict(complaint)
        self.assertEqual(res['features_considered']['has_duration'], False)
        self.assertEqual(res['features_considered']['has_evidence'], True)
        self.assertNotIn('duration', res['explanation'].lower())
        self.assertTrue(any('evidence' in factor.lower() for factor in res['factors']))
        self.assertEqual(res['evidence_metadata']['has_computer_vision'], False)


if __name__ == "__main__":
    unittest.main()
