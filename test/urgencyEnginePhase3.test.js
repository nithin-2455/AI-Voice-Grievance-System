/**
 * @file urgencyEnginePhase3.test.js
 * @description Unit and integration tests for Simplified 3-Level Urgency Engine.
 *
 * Verifies:
 * 1. Urgency Levels: Routine, Soon, Urgent (with backward compatibility alias)
 * 2. Routine civic complaints classified as Routine (minor pothole, damaged bench, cosmetic paint)
 * 3. Significant municipal defects without immediate danger classified as Soon (overflowing garbage, broken streetlight)
 * 4. Immediate danger or serious public risk classified as Urgent (open manhole, live electrical wire, dangerous flooding)
 * 5. Straightforward, explainable rule evaluation with clear short explanations
 * 6. Resilience on empty text or missing duration
 * 7. Absence of ungrounded urgency probability scores or complex duration formulas
 * 8. Evidence metadata transparency (explicit disclaimer: image pixels are NOT analyzed)
 * 9. Severity and Urgency independence (orthogonal operational dimensions)
 */

import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  urgencyPredictionService,
  URGENCY_LEVELS,
  DANGER_KEYWORDS,
  TIMELY_ATTENTION_KEYWORDS,
  ROUTINE_KEYWORDS,
  evaluateUrgencyRules,
  parseDurationInfo,
} from '../src/services/ai/urgencyPredictionService.js';
import { severityPredictionService } from '../src/services/ai/severityPredictionService.js';

describe('Simplified AI-Predicted Urgency Engine', () => {

  // ==========================================================================
  // 1. Urgency Levels & Taxonomy
  // ==========================================================================
  describe('1. Urgency Levels & Taxonomy', () => {
    test('defines the 3 standard NagarMitra AI operational urgency levels', () => {
      assert.equal(URGENCY_LEVELS.ROUTINE, 'Routine');
      assert.equal(URGENCY_LEVELS.SOON, 'Soon');
      assert.equal(URGENCY_LEVELS.URGENT, 'Urgent');
    });

    test('preserves backward compatibility alias for legacy Immediate records', () => {
      assert.ok(URGENCY_LEVELS.IMMEDIATE != null);
    });

    test('exports documented keyword lists for danger, timely attention, and routine items', () => {
      assert.ok(Array.isArray(DANGER_KEYWORDS) && DANGER_KEYWORDS.length > 0);
      assert.ok(Array.isArray(TIMELY_ATTENTION_KEYWORDS) && TIMELY_ATTENTION_KEYWORDS.length > 0);
      assert.ok(Array.isArray(ROUTINE_KEYWORDS) && ROUTINE_KEYWORDS.length > 0);
      assert.ok(DANGER_KEYWORDS.includes('open manhole'));
      assert.ok(DANGER_KEYWORDS.includes('live electrical wire'));
      assert.ok(DANGER_KEYWORDS.includes('dangerous flooding'));
      assert.ok(TIMELY_ATTENTION_KEYWORDS.includes('overflowing garbage'));
      assert.ok(TIMELY_ATTENTION_KEYWORDS.includes('broken streetlight'));
      assert.ok(ROUTINE_KEYWORDS.includes('minor pothole'));
      assert.ok(ROUTINE_KEYWORDS.includes('damaged public bench'));
    });
  });

  // ==========================================================================
  // 2. Routine Civic Complaints
  // ==========================================================================
  describe('2. Routine Civic Complaints (Normal Queue)', () => {
    test('minor cosmetic paint peeling on speed breaker is classified as Routine', async () => {
      const complaint = {
        title: 'Minor cosmetic paint peeling on speed breaker',
        description: 'Faded paint on speed bump near residential lane, requires routine repaint.',
        categoryId: 'roads',
        departmentId: 'roads'
      };

      const result = await urgencyPredictionService.predictUrgency(complaint);
      assert.equal(result.urgency, URGENCY_LEVELS.ROUTINE);
      assert.ok(result.urgencyExplanation.includes('Routine'));
    });

    test('missing plastic dustbin lid is classified as Routine', async () => {
      const complaint = {
        title: 'Public dustbin lid missing',
        description: 'Plastic dustbin lid missing at street corner bin in park.',
        categoryId: 'garbage',
        departmentId: 'garbage'
      };

      const result = await urgencyPredictionService.predictUrgency(complaint);
      assert.equal(result.urgency, URGENCY_LEVELS.ROUTINE);
      assert.ok(result.urgencyExplanation.includes('Routine'));
    });

    test('damaged public bench in garden is classified as Routine', async () => {
      const complaint = {
        title: 'Damaged public bench in ward park',
        description: 'Wooden slat loose on public bench in neighborhood garden.',
        categoryId: 'other'
      };

      const result = await urgencyPredictionService.predictUrgency(complaint);
      assert.equal(result.urgency, URGENCY_LEVELS.ROUTINE);
      assert.ok(result.urgencyExplanation.includes('Routine'));
    });

    test('minor pothole is classified as Routine', async () => {
      const rule = evaluateUrgencyRules('Minor pothole on side alley');
      assert.equal(rule.urgency, URGENCY_LEVELS.ROUTINE);
      assert.ok(rule.urgencyExplanation.includes('Routine'));
    });
  });

  // ==========================================================================
  // 3. Soon — Timely Attention Needed Without Immediate Danger
  // ==========================================================================
  describe('3. Soon: Timely Attention Needed (No Immediate Danger)', () => {
    test('moderate pothole on residential road is classified as Soon', async () => {
      const complaint = {
        title: 'Moderate pothole on residential lane',
        description: 'Pothole approximately 1 foot wide causing bump for two-wheelers in neighborhood street.',
        categoryId: 'roads',
      };

      const result = await urgencyPredictionService.predictUrgency(complaint);
      assert.equal(result.urgency, URGENCY_LEVELS.SOON);
      assert.ok(result.urgencyExplanation.includes('Soon'));
    });

    test('broken streetlight is classified as Soon', async () => {
      const complaint = {
        title: 'Broken streetlight outside house',
        description: 'Single streetlight broken and not working outside house on quiet road.',
        categoryId: 'streetlights',
      };

      const result = await urgencyPredictionService.predictUrgency(complaint);
      assert.equal(result.urgency, URGENCY_LEVELS.SOON);
      assert.ok(result.urgencyExplanation.includes('Soon'));
    });

    test('overflowing garbage at community bin is classified as Soon', async () => {
      const complaint = {
        title: 'Overflowing garbage at street corner',
        description: 'Community waste bin has overflowing garbage that needs timely clearance.',
        categoryId: 'garbage',
      };

      const result = await urgencyPredictionService.predictUrgency(complaint);
      assert.equal(result.urgency, URGENCY_LEVELS.SOON);
      assert.ok(result.urgencyExplanation.includes('Soon'));
    });
  });

  // ==========================================================================
  // 4. Urgent — Immediate Danger or Serious Public Risk
  // ==========================================================================
  describe('4. Urgent: Immediate Danger or Serious Public Risk', () => {
    test('snapped live electrical wire sparking is classified as Urgent', async () => {
      const complaint = {
        title: 'Live electrical wire snapped hanging across school gate',
        description: 'Sparking live electrical wire hanging right outside primary school with electrocution risk!',
        categoryId: 'streetlights',
        hasEvidence: true
      };

      const result = await urgencyPredictionService.predictUrgency(complaint);
      assert.equal(result.urgency, URGENCY_LEVELS.URGENT);
      assert.ok(result.urgencyExplanation.includes('Urgent'));
      assert.ok(result.urgencyExplanation.includes('danger') || result.urgencyExplanation.includes('risk'));
    });

    test('open manhole is classified as Urgent', async () => {
      const complaint = {
        title: 'Open manhole on pedestrian pathway',
        description: 'Missing manhole cover leaving deep open manhole on busy footpath, acute hazard of falling in.',
        categoryId: 'drainage'
      };

      const result = await urgencyPredictionService.predictUrgency(complaint);
      assert.equal(result.urgency, URGENCY_LEVELS.URGENT);
      assert.ok(result.urgencyExplanation.includes('Urgent'));
    });

    test('dangerous flooding on underpass road is classified as Urgent', async () => {
      const complaint = {
        title: 'Dangerous flooding under railway bridge',
        description: 'Severe waterlogging and dangerous flooding submerged road blocking ambulances and vehicles.',
        categoryId: 'drainage'
      };

      const result = await urgencyPredictionService.predictUrgency(complaint);
      assert.equal(result.urgency, URGENCY_LEVELS.URGENT);
      assert.ok(result.urgencyExplanation.includes('Urgent'));
    });

    test('gas leak in residential area is classified as Urgent', async () => {
      const complaint = {
        title: 'Chemical gas leak from pipeline',
        description: 'Pungent chemical gas leak causing breathing panic in colony.',
        categoryId: 'other'
      };

      const result = await urgencyPredictionService.predictUrgency(complaint);
      assert.equal(result.urgency, URGENCY_LEVELS.URGENT);
      assert.ok(result.urgencyExplanation.includes('Urgent'));
    });
  });

  // ==========================================================================
  // 5. Resilience & Edge Cases
  // ==========================================================================
  describe('5. Edge Cases & Missing Input Handling', () => {
    test('handles missing duration gracefully without fabricating duration rules', async () => {
      const complaint = {
        title: 'Moderate road pothole',
        description: 'Pothole on 2nd cross street near junction.',
        categoryId: 'roads'
      };

      const result = await urgencyPredictionService.predictUrgency(complaint);
      assert.ok([URGENCY_LEVELS.SOON, URGENCY_LEVELS.ROUTINE].includes(result.urgency));
    });

    test('handles completely empty text with safe Routine baseline', async () => {
      const emptyComplaint = {
        title: '',
        description: ''
      };

      const result = await urgencyPredictionService.predictUrgency(emptyComplaint);
      assert.equal(result.urgency, URGENCY_LEVELS.ROUTINE);
      assert.ok(result.urgencyExplanation.includes('No complaint'));
    });

    test('does not emit separate probability scores in simplified assessment', async () => {
      const complaint = {
        title: 'Broken streetlight',
        description: 'Sodium bulb broken on road',
        categoryId: 'streetlights'
      };

      const result = await urgencyPredictionService.predictUrgency(complaint);
      assert.equal(result.urgencyProbability, undefined);
      assert.equal(result.probabilityScore, undefined);
    });
  });

  // ==========================================================================
  // 6. Evidence Transparency & Absence of Computer Vision
  // ==========================================================================
  describe('6. Evidence Transparency', () => {
    test('explicitly reports urgency is based on non-image text only and image pixels were not analyzed', async () => {
      const complaint = {
        title: 'Fallen tree blocking lane',
        description: 'Uprooted tree blocking residential lane.',
        hasEvidence: true,
        mediaUrls: ['https://example.com/tree.jpg']
      };

      const result = await urgencyPredictionService.predictUrgency(complaint);
      assert.ok(result.evidenceMetadata);
      assert.equal(result.evidenceMetadata.hasEvidence, true);
      assert.equal(result.evidenceMetadata.hasComputerVision, false);
      assert.ok(result.evidenceMetadata.note.includes('image pixels were not analyzed'));
    });
  });

  // ==========================================================================
  // 7. Severity vs Urgency Independence
  // ==========================================================================
  describe('7. Independence of Severity and Urgency', () => {
    test('demonstrates severity and urgency measure distinct operational dimensions', async () => {
      // Live wire has HIGH severity and URGENT urgency
      const acuteComplaint = {
        title: 'Live wire snapped',
        description: 'Live wire snapped hanging dangerously across roadway.',
        categoryId: 'streetlights'
      };

      const urgencyRes1 = await urgencyPredictionService.predictUrgency(acuteComplaint);
      const severityRes1 = await severityPredictionService.predictSeverity(acuteComplaint);

      assert.equal(urgencyRes1.urgency, URGENCY_LEVELS.URGENT);
      assert.ok(['HIGH', 'CRITICAL'].includes(severityRes1.predicted_severity));

      // Moderate residential pothole has MEDIUM severity and SOON urgency
      const moderateComplaint = {
        title: 'Moderate pothole on residential lane',
        description: 'Pothole approximately 1 foot wide in neighborhood street.',
        categoryId: 'roads',
      };

      const urgencyRes2 = await urgencyPredictionService.predictUrgency(moderateComplaint);
      const severityRes2 = await severityPredictionService.predictSeverity(moderateComplaint);

      assert.equal(urgencyRes2.urgency, URGENCY_LEVELS.SOON);
      assert.equal(severityRes2.predicted_severity, 'MEDIUM');

      assert.notEqual(urgencyRes1.urgency, urgencyRes2.urgency);
      assert.notEqual(severityRes1.predicted_severity, severityRes2.predicted_severity);
    });
  });
});
