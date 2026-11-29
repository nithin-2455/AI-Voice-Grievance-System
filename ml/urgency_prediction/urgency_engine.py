"""
@file urgency_engine.py
@description Core Engine for NagarMitra AI Component (AI-Predicted Urgency Engine).
Provides simplified, explainable urgency assessment with 3 operational levels:
- Urgent: Immediate danger or serious public risk, such as an open manhole, live electrical wire, or dangerous flooding.
- Soon: Needs timely attention but has no immediate danger, such as overflowing garbage or a broken streetlight.
- Routine: Can follow the normal queue, such as a minor pothole or damaged public bench.

CRITICAL ARCHITECTURAL CONSTRAINTS:
1. Simplified 3-level operational urgency: Urgent, Soon, Routine.
2. Straightforward rule-based text analysis using documented danger and timely keywords.
3. Decoupled from probability scores or complex duration formulas.
4. Image pixels are NOT analyzed: predictions explicitly disclaim computer vision.
"""

from datetime import datetime

# Standard 3 Urgency Levels
URGENCY_LEVELS = ['Routine', 'Soon', 'Urgent']

DANGER_KEYWORDS = [
    'open manhole',
    'manhole open',
    'missing manhole cover',
    'uncovered manhole',
    'live wire',
    'snapped wire',
    'live electrical wire',
    'sparking',
    'electric shock',
    'electrocution',
    'high-voltage',
    'dangerous flooding',
    'flooding',
    'submerged',
    'waterlogging',
    'cave-in',
    'sinkhole',
    'collapse',
    'collapsed',
    'gas leak',
    'chemical leak',
    'explosion',
    'fire',
    'flames',
    'blaze',
    'toxic',
    'poisonous',
    'unconscious',
    'severe illness',
    'cholera',
    'contaminated water',
    'water contamination',
    'burst pipe',
    'major burst',
    'sewage backup',
    'sewage overflow',
]

TIMELY_ATTENTION_KEYWORDS = [
    'overflowing garbage',
    'garbage overflow',
    'garbage dump',
    'waste accumulation',
    'uncollected garbage',
    'trash dump',
    'broken streetlight',
    'streetlight broken',
    'streetlight not working',
    'street light off',
    'fused bulb',
    'dark street',
    'street light',
    'streetlight',
    'water leakage',
    'water leak',
    'leaking pipe',
    'pipe leak',
    'low water pressure',
    'water supply',
    'clogged drain',
    'blocked drain',
    'drain blockage',
    'drain',
    'pothole',
    'road damage',
    'cracked road',
    'damaged road',
    'road obstruction',
    'traffic signal',
    'stagnant water',
]

ROUTINE_KEYWORDS = [
    'minor pothole',
    'small pothole',
    'damaged public bench',
    'broken bench',
    'public bench',
    'park bench',
    'bench',
    'minor',
    'cosmetic',
    'paint',
    'faded',
    'scratch',
    'scratched',
    'slight',
    'dim',
    'loose gravel',
    'dusty',
    'sticker',
    'leaf',
    'leaves',
    'litter',
    'dustbin lid',
    'trash can lid',
    'bin lid',
    'lid missing',
    'plastic lid',
    'pruning',
    'grass trimming',
]


class UrgencyPredictor:
    """
    AI-Predicted Urgency Engine for NagarMitra AI.
    Assesses time-sensitivity based on explainable danger and maintenance keyword rules.
    """
    def __init__(self):
        self.classes_ = URGENCY_LEVELS

    def predict(self, complaint_or_dict):
        """
        Predict urgency for a single complaint record or dictionary.
        Returns a simplified, explainable 3-level urgency assessment.
        """
        data = complaint_or_dict if isinstance(complaint_or_dict, dict) else dict(complaint_or_dict)

        title = str(data.get('title') or '').strip()
        description = str(data.get('description') or '').strip()
        full_text = f"{title} {description}".lower().strip()

        # Handle empty or missing text safely
        if not full_text:
            return {
                'urgency': 'Routine',
                'urgencyExplanation': 'No complaint description provided; scheduled for normal operational queue.',
                'evidenceMetadata': {
                    'hasEvidence': False,
                    'hasComputerVision': False,
                    'note': 'Urgency assessment is based on non-image text only; image pixels were not analyzed.'
                },
                'modelVersion': '2.0.0-py-simplified-urgency',
                'predictionTimestamp': datetime.now().isoformat()
            }

        # 1. Analyze description using documented danger keywords/phrases
        matched_danger = next((kw for kw in DANGER_KEYWORDS if kw in full_text), None)
        if matched_danger:
            urgency = 'Urgent'
            explanation = f"[Urgent] Immediate danger or serious public risk detected ({matched_danger}). Requires urgent attention."
        else:
            # Check if explicit routine / cosmetic item is specified
            matched_routine = next((kw for kw in ROUTINE_KEYWORDS if kw in full_text), None)
            if matched_routine:
                urgency = 'Routine'
                explanation = f"[Routine] Routine civic maintenance item ({matched_routine}); follows normal operational queue."
            else:
                # 2. Analyze if complaint indicates a problem needing timely attention
                matched_timely = next((kw for kw in TIMELY_ATTENTION_KEYWORDS if kw in full_text), None)
                if matched_timely:
                    urgency = 'Soon'
                    explanation = f"[Soon] Needs timely attention for municipal repair ({matched_timely}), but presents no immediate danger."
                else:
                    urgency = 'Routine'
                    explanation = "[Routine] Standard civic maintenance item with no immediate danger; follows normal operational queue."

        has_evid = bool(data.get('has_evidence') or data.get('hasEvidence') or data.get('mediaUrls'))

        return {
            'urgency': urgency,
            'urgencyExplanation': explanation,
            'evidenceMetadata': {
                'hasEvidence': has_evid,
                'hasComputerVision': False,
                'note': 'Urgency assessment is based on non-image text only; image pixels were not analyzed.'
            },
            'modelVersion': '2.0.0-py-simplified-urgency',
            'predictionTimestamp': datetime.now().isoformat()
        }
