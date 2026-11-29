"""
@file test_urgency_engine.py
@description Unit test suite for Component: AI-Predicted Urgency Engine.
Verifies simplified 3-level urgency (Routine, Soon, Urgent), explainable rule matching,
empty text resilience, evidence transparency without computer vision, and no ungrounded probability scores.
"""

import unittest
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
from urgency_engine import UrgencyPredictor, URGENCY_LEVELS, DANGER_KEYWORDS, TIMELY_ATTENTION_KEYWORDS, ROUTINE_KEYWORDS

class TestUrgencyEngine(unittest.TestCase):

    def setUp(self):
        self.predictor = UrgencyPredictor()

    def test_01_urgency_levels_coverage(self):
        """Verify all 3 standard urgency levels are defined"""
        self.assertEqual(self.predictor.classes_, ['Routine', 'Soon', 'Urgent'])
        self.assertEqual(URGENCY_LEVELS, ['Routine', 'Soon', 'Urgent'])

    def test_02_routine_civic_complaint(self):
        """Verify minor or cosmetic issues are classified as Routine"""
        complaint = {
            'title': 'Minor cosmetic paint peeling on speed breaker',
            'description': 'Faded paint on speed bump near residential corner, slight repaint requested.',
            'category_id': 'roads'
        }
        res = self.predictor.predict(complaint)
        self.assertEqual(res['urgency'], 'Routine')
        self.assertIn('Routine', res['urgencyExplanation'])

    def test_03_soon_significant_defect(self):
        """Verify standard municipal defects without acute danger are classified as Soon"""
        complaint = {
            'title': 'Moderate pothole on residential lane',
            'description': 'Pothole approximately 1 foot wide causing bump for two-wheelers in neighborhood street.',
            'category_id': 'roads',
            'problem_duration': '3 days'
        }
        res = self.predictor.predict(complaint)
        self.assertEqual(res['urgency'], 'Soon')
        self.assertIn('Soon', res['urgencyExplanation'])

    def test_04_urgent_immediate_danger(self):
        """Verify immediate danger or serious public risk (open manhole, live wire, flooding) is classified as Urgent"""
        # Case A: Live electrical wire
        acute_electric = {
            'title': 'High-voltage 11kV live wire snapped hanging across school gate',
            'description': 'Sparking live electrical cable hanging dangerously with risk of electrocution!',
            'category_id': 'streetlights',
            'has_evidence': True
        }
        res_electric = self.predictor.predict(acute_electric)
        self.assertEqual(res_electric['urgency'], 'Urgent')
        self.assertIn('Urgent', res_electric['urgencyExplanation'])

        # Case B: Open manhole
        manhole_complaint = {
            'title': 'Open manhole on busy road',
            'description': 'Deep uncovered manhole on main pedestrian path, risk of vehicle or pedestrian falling in.',
            'category_id': 'drainage'
        }
        res_manhole = self.predictor.predict(manhole_complaint)
        self.assertEqual(res_manhole['urgency'], 'Urgent')
        self.assertIn('Urgent', res_manhole['urgencyExplanation'])

        # Case C: Dangerous flooding
        flooding_complaint = {
            'title': 'Dangerous flooding on underpass road',
            'description': 'Severe waterlogging and dangerous flooding submerged street making passage impossible.',
            'category_id': 'drainage'
        }
        res_flooding = self.predictor.predict(flooding_complaint)
        self.assertEqual(res_flooding['urgency'], 'Urgent')
        self.assertIn('Urgent', res_flooding['urgencyExplanation'])

    def test_05_empty_text_fallback_baseline(self):
        """Verify empty input returns Routine baseline without error"""
        empty_complaint = {
            'title': '',
            'description': ''
        }
        res = self.predictor.predict(empty_complaint)
        self.assertEqual(res['urgency'], 'Routine')
        self.assertIn('No complaint description', res['urgencyExplanation'])

    def test_06_evidence_transparency_no_computer_vision(self):
        """Verify evidence metadata transparently discloses absence of computer vision pixel analysis"""
        complaint = {
            'title': 'Large pothole on avenue',
            'description': 'Dangerous pothole on bus route.',
            'has_evidence': True,
            'mediaUrls': ['https://example.com/pothole.jpg']
        }
        res = self.predictor.predict(complaint)
        self.assertIn('evidenceMetadata', res)
        meta = res['evidenceMetadata']
        self.assertEqual(meta['hasEvidence'], True)
        self.assertEqual(meta['hasComputerVision'], False)
        self.assertIn('image pixels were not analyzed', meta['note'])

    def test_07_no_separate_probability_score(self):
        """Verify no ungrounded probability score is emitted in prediction output"""
        complaint = {
            'title': 'Broken streetlight on residential lane',
            'description': 'Streetlight broken and not working outside house.',
            'category_id': 'streetlights'
        }
        res = self.predictor.predict(complaint)
        self.assertNotIn('urgencyConfidence', res)
        self.assertNotIn('probabilityScore', res)


if __name__ == "__main__":
    unittest.main()
