/**
 * @file severityPipelineRefinement.test.js
 * @description Unit tests for Phase 2: Severity Pipeline Refinement.
 *
 * Verifies:
 * 1. Removal of hardcoded category-to-severity mappings in client fallback
 * 2. Conservative uncalibrated confidence (no fabricated 92%, 85%, 75%)
 * 3. Separation of acute hazard emergencies from routine civic maintenance complaints
 * 4. Transparent multimodal signals explicitly stating no computer vision pixel analysis
 * 5. Safe handling of missing, empty, or malformed complaint text
 */

import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  severityPredictionService,
  ACUTE_HAZARD_KEYWORDS,
  ELEVATED_RISK_KEYWORDS,
  MINOR_COSMETIC_KEYWORDS,
} from '../src/services/ai/severityPredictionService.js';

describe('Phase 2: Severity Pipeline Refinement', () => {

  // ==========================================================================
  // 1. Keyword Dictionary Auditing & Separation
  // ==========================================================================
  describe('1. Hazard Keyword Separation', () => {
    test('routine civic maintenance terms are excluded from acute hazard and elevated risk dictionaries', () => {
      const routineCivicTerms = ['pothole', 'leak', 'broken', 'traffic', 'foul', 'dustbin', 'litter', 'open', 'debris'];
      routineCivicTerms.forEach((term) => {
        assert.equal(
          ACUTE_HAZARD_KEYWORDS.includes(term),
          false,
          `Routine term "${term}" must not be in ACUTE_HAZARD_KEYWORDS`
        );
        assert.equal(
          ELEVATED_RISK_KEYWORDS.includes(term),
          false,
          `Routine term "${term}" must not be in ELEVATED_RISK_KEYWORDS`
        );
      });
    });

    test('acute hazard keywords specifically cover acute life-safety and structural emergencies', () => {
      const acuteTerms = ['live wire', 'electrocution', 'sparking', 'collapse', 'explosion', 'toxic', 'fatal', 'unconscious'];
      acuteTerms.forEach((term) => {
        assert.ok(
          ACUTE_HAZARD_KEYWORDS.includes(term),
          `Acute emergency term "${term}" must be in ACUTE_HAZARD_KEYWORDS`
        );
      });
    });
  });

  // ==========================================================================
  // 2. Client-Side Fallback Heuristic Engine
  // ==========================================================================
  describe('2. Client Fallback - No Hardcoded Category Mappings', () => {
    test('routine water complaint does NOT get forced to CRITICAL with 92% confidence in client fallback', async () => {
      const routineWaterComplaint = {
        title: 'Minor street tap valve dripping',
        description: 'Public street tap dripping slowly near community park during supply hours.',
        categoryId: 'water',
        departmentId: 'water',
        hasEvidence: false
      };

      // Since backend ML server is not running during local test, this invokes the client fallback
      const result = await severityPredictionService.predictSeverity(routineWaterComplaint);

      assert.equal(result.isFallback, true);
      assert.notEqual(result.severity, 'CRITICAL', 'Routine water drip must not be forced to CRITICAL');
      assert.notEqual(result.confidence, 0.92, 'Must not return fabricated 92% confidence');
      assert.equal(result.isCalibratedConfidence, false);
      assert.ok(result.confidence <= 0.50, 'Fallback confidence must be conservative (<= 0.50)');
    });

    test('routine road pothole complaint does NOT get forced to HIGH with 85% confidence in client fallback', async () => {
      const routineRoadComplaint = {
        title: 'Moderate pothole on residential lane',
        description: 'Pothole approximately 1 foot wide causing bump for two-wheelers in quiet neighborhood lane.',
        categoryId: 'roads',
        departmentId: 'roads',
        hasEvidence: false
      };

      const result = await severityPredictionService.predictSeverity(routineRoadComplaint);

      assert.equal(result.isFallback, true);
      assert.equal(result.severity, 'MEDIUM', 'Standard routine pothole should default to safe municipal baseline (MEDIUM)');
      assert.notEqual(result.confidence, 0.85, 'Must not return fabricated 85% confidence');
      assert.equal(result.isCalibratedConfidence, false);
      assert.equal(result.confidence, 0.45);
    });

    test('minor cosmetic complaints fall back to LOW severity', async () => {
      const minorComplaint = {
        title: 'Minor cosmetic paint peeling on speed breaker',
        description: 'Faded yellow paint on speed bump near residential corner, slight repaint requested.',
        categoryId: 'roads',
        departmentId: 'roads'
      };

      const result = await severityPredictionService.predictSeverity(minorComplaint);

      assert.equal(result.isFallback, true);
      assert.equal(result.severity, 'LOW');
      assert.equal(result.isCalibratedConfidence, false);
      assert.equal(result.confidence, 0.45);
    });

    test('acute life-safety emergency correctly escalates to CRITICAL in client fallback', async () => {
      const emergencyComplaint = {
        title: 'Live sparking wire hanging low near school gate',
        description: 'High voltage electric wire snapped and sparking with immediate risk of electrocution!',
        categoryId: 'streetlights',
        departmentId: 'streetlights',
        hasEvidence: true
      };

      const result = await severityPredictionService.predictSeverity(emergencyComplaint);

      assert.equal(result.isFallback, true);
      assert.equal(result.severity, 'CRITICAL');
      assert.equal(result.isCalibratedConfidence, false);
      assert.ok(result.recommended_action.includes('FIELD SAFETY CHECK'));
    });
  });

  // ==========================================================================
  // 3. Multimodal Signals & Computer Vision Transparency
  // ==========================================================================
  describe('3. Multimodal Signals Transparency', () => {
    test('truthfully reflects attached evidence without claiming computer vision pixel analysis', async () => {
      const complaintWithPhoto = {
        title: 'Pothole on main avenue',
        description: 'Medium pothole causing traffic slowdown.',
        categoryId: 'roads',
        hasEvidence: true,
        mediaUrls: ['https://example.com/storage/pothole.jpg']
      };

      const result = await severityPredictionService.predictSeverity(complaintWithPhoto);

      assert.ok(result.multimodalSignals);
      assert.equal(result.multimodalSignals.evidenceAttached, true);
      assert.equal(result.multimodalSignals.hasComputerVision, false);
      assert.equal(result.multimodalSignals.imageAnalysisType, 'ATTACHMENT_FLAG_ONLY');
    });

    test('handles complaints with zero evidence cleanly', async () => {
      const complaintNoPhoto = {
        title: 'Streetlight timer offset',
        description: 'Streetlights turning off 30 minutes early.',
        categoryId: 'streetlights',
        hasEvidence: false
      };

      const result = await severityPredictionService.predictSeverity(complaintNoPhoto);

      assert.ok(result.multimodalSignals);
      assert.equal(result.multimodalSignals.evidenceAttached, false);
      assert.equal(result.multimodalSignals.hasComputerVision, false);
    });
  });

  // ==========================================================================
  // 4. Missing and Empty Input Resilience
  // ==========================================================================
  describe('4. Missing and Empty Input Resilience', () => {
    test('returns conservative safe baseline when title and description are empty', async () => {
      const emptyComplaint = {
        title: '',
        description: '',
        categoryId: 'water'
      };

      const result = await severityPredictionService.predictSeverity(emptyComplaint);

      assert.equal(result.isAvailable, true);
      assert.equal(result.severity, 'MEDIUM');
      assert.equal(result.isFallback, true);
      assert.equal(result.isLowConfidence, true);
      assert.equal(result.isCalibratedConfidence, false);
      assert.equal(result.confidence, 0.35);
      assert.ok(result.message.includes('No description text'));
    });
  });
});

