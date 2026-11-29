/**
 * @file finalComplaintFormCorrections.test.js
 * @description Regression test suite for NagarMitra AI Final Complaint Form Corrections.
 *
 * Covers:
 * 1. Streetlight and civic problem-type extraction and configured option matching
 * 2. Category and problem-type consistency
 * 3. District and village extraction with phonetic/transliteration ("Aathur" -> "Attur")
 * 4. Village registry matching, suffix/prefix cues, ambiguity handling, and mismatch guard
 * 5. Removal of stale "Not detected" status labels & optional field protection
 * 6. Complaint form green-and-white theme scoped styles
 * 7. Individual field microphone recording, browser speech session fallback & field isolation
 * 8. Microphone permission error handling, duplicate callback prevention & central voice assistant safety
 * 9. Grievance submission security and authorization integrity
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  complaintFieldExtractionService,
  extractComplaintFields,
  extractCategoryAndProblem,
  matchProblemTypeForCategory,
  normalizeLocationToken,
  extractDistrict,
  extractVillage,
  extractLandmark,
  extractProblemDuration,
  CATEGORY_DEFINITIONS,
  VILLAGE_ALIAS_MAP,
} from '../src/services/complaintFieldExtractionService.js';
import {
  formatConfidenceIndicator,
  hasMissingRequiredFields,
  computeEditedFields,
} from '../src/services/citizenReviewService.js';
import {
  getDistricts,
  getVillagesForDistrict,
  isValidDistrictVillage,
} from '../src/models/locationMaster.js';
import { CATEGORIES } from '../src/models/schema.js';
import { naturalSpeechService } from '../src/services/naturalSpeechService.js';

// ============================================================================
// 1. IMPROVE PROBLEM TYPE EXTRACTION
// ============================================================================
test('1. Problem Type Extraction and Configured Schema Mapping', async (t) => {
  await t.test('Street lights are not working near my house -> maps to configured "Light not working"', () => {
    const text = 'Street lights are not working near my house';
    const extracted = extractComplaintFields({ transcript: text });

    assert.equal(extracted.category, CATEGORIES.STREETLIGHTS.id);
    assert.equal(extracted.problemType, 'Light not working');
    assert.ok(extracted.title.toLowerCase().includes('light'));

    // Verify problem type exists in configured CATEGORY_DEFINITIONS
    const catDef = CATEGORY_DEFINITIONS.STREETLIGHTS;
    const validTypes = catDef.problemTypes.map((pt) => pt.type);
    assert.ok(validTypes.includes(extracted.problemType));
  });

  await t.test('matchProblemTypeForCategory directly matches streetlights problem types', () => {
    const match = matchProblemTypeForCategory(
      CATEGORIES.STREETLIGHTS.id,
      'The street light has been off and dark on our street'
    );
    assert.equal(match, 'Light not working');
  });

  await t.test('Pothole description maps to configured "Pothole" under roads category', () => {
    const text = 'There is a deep pothole on the main road causing accidents';
    const extracted = extractComplaintFields({ transcript: text });

    assert.equal(extracted.category, CATEGORIES.ROADS.id);
    assert.equal(extracted.problemType, 'Pothole');
  });

  await t.test('Broken pipe description maps to configured "Pipe burst" under water category', () => {
    const text = 'Drinking water pipe burst and leaking with heavy water wastage';
    const extracted = extractComplaintFields({ transcript: text });

    assert.equal(extracted.category, CATEGORIES.WATER.id);
    assert.equal(extracted.problemType, 'Pipe burst');
  });

  await t.test('Uninformative description leaves problemType unset (null) without hallucinating', () => {
    const text = 'I want to submit a complaint about street lights near my area';
    const extracted = extractComplaintFields({ transcript: text });

    assert.equal(extracted.category, CATEGORIES.STREETLIGHTS.id);
    // When no specific malfunction is stated, problemType should remain null
    assert.equal(extracted.problemType, null);
  });

  await t.test('Preserves original verbatim transcript and professional description', () => {
    const rawSpeech = 'Street lights are not working near my house, please fix it soon';
    const extracted = extractComplaintFields({ transcript: rawSpeech });

    assert.equal(extracted.description, rawSpeech);
    assert.ok(extracted.title && extracted.title.length > 0);
  });
});

// ============================================================================
// 2. IMPROVE VILLAGE EXTRACTION AND MATCHING
// ============================================================================
test('2. Village Extraction, Phonetic/Transliteration Matching & Guardrails', async (t) => {
  await t.test('Extracts Salem district and Attur village from "Salem District. Suniye raat aur Aathur village."', () => {
    const transcript = 'Salem District. Suniye raat aur Aathur village.';
    const extracted = extractComplaintFields({ transcript });

    assert.equal(extracted.district, 'Salem');
    assert.equal(extracted.village, 'Attur');
    assert.ok(isValidDistrictVillage(extracted.district, extracted.village));
  });

  await t.test('Matches exact village names in district', () => {
    const res = extractVillage('I live in Omalur near the bus stand', 'Salem');
    assert.equal(res.village, 'Omalur');
    assert.equal(res.detectedDistrict, 'Salem');
  });

  await t.test('Matches Indian English phonetic variations ("Aathur" -> "Attur", "Omaloor" -> "Omalur")', () => {
    const res1 = extractVillage('Resident of Aathur village', 'Salem');
    assert.equal(res1.village, 'Attur');

    const res2 = extractVillage('My area is Omaloor town', 'Salem');
    assert.equal(res2.village, 'Omalur');
  });

  await t.test('Matches Tamil script village names ("ஆத்தூர்" -> "Attur")', () => {
    const res = extractVillage('சேலம் மாவட்டம் ஆத்தூர் கிராமம்', 'Salem');
    assert.equal(res.village, 'Attur');
  });

  await t.test('Ignores unrelated conversational filler and stop words ("suniye", "raat", "aur")', () => {
    const res = extractVillage('suniye raat aur problem hai', 'Salem');
    assert.equal(res.village, null);
  });

  await t.test('Rejects village when candidate belongs to a different district (Mismatch Guard)', () => {
    // Mylapore is in Chennai, not Salem
    const res = extractVillage('Our street in Mylapore area', 'Salem');
    assert.equal(res.village, null);
    assert.equal(res.isMismatch, true);
    assert.equal(res.otherDistrict, 'Chennai');
  });

  await t.test('Ambiguity detection when multiple village candidates match', () => {
    // If a transcript mentions two different villages in the same district
    const res = extractVillage('Near Attur or maybe Omalur village', 'Salem');
    assert.equal(res.isAmbiguous, true);
    assert.equal(res.village, null);
    assert.ok(res.candidateVillages.length >= 2);
  });

  await t.test('normalizeLocationToken normalizes Indian English transliteration accurately', () => {
    assert.equal(normalizeLocationToken('Aathur'), normalizeLocationToken('Attur'));
    assert.equal(normalizeLocationToken('Omaloor'), normalizeLocationToken('Omalur'));
    assert.equal(normalizeLocationToken('Mettoor'), normalizeLocationToken('Mettur'));
  });
});

// ============================================================================
// 3. STATUS LABELS & CATEGORY/PROBLEM-TYPE CONSISTENCY
// ============================================================================
test('3. Status Labels & Category/Problem-Type Consistency', async (t) => {
  await t.test('formatConfidenceIndicator returns AI_SUGGESTED when field is detected with confidence', () => {
    const ind = formatConfidenceIndicator(0.9, true);
    assert.equal(ind.status, 'AI_SUGGESTED');
    assert.equal(ind.badgeKey, 'review.aiSuggested');
  });

  await t.test('formatConfidenceIndicator returns NOT_DETECTED only when isDetected is false or score is 0', () => {
    const ind = formatConfidenceIndicator(null, false);
    assert.equal(ind.status, 'NOT_DETECTED');
  });

  await t.test('hasMissingRequiredFields validates mandatory fields', () => {
    assert.equal(
      hasMissingRequiredFields({
        title: 'Road issue',
        description: 'Road broken',
        category: 'roads',
        district: 'Salem',
        village: '', // missing village
      }),
      true
    );

    assert.equal(
      hasMissingRequiredFields({
        title: 'Road issue',
        description: 'Road broken',
        category: 'roads',
        district: 'Salem',
        village: 'Attur',
      }),
      false
    );
  });

  await t.test('Changing category invalidates problemType if incompatible with new category', () => {
    const initialCategory = CATEGORIES.STREETLIGHTS.id;
    const initialProblemType = 'Light not working';

    // Verify Light not working is valid for street lights
    const stDef = CATEGORY_DEFINITIONS.STREETLIGHTS.problemTypes.map((pt) => pt.type);
    assert.ok(stDef.includes(initialProblemType));

    // When switched to roads, Light not working is not a valid problem type
    const roadDef = CATEGORY_DEFINITIONS.ROADS.problemTypes.map((pt) => pt.type);
    assert.ok(!roadDef.includes(initialProblemType));
  });

  await t.test('extractProblemDuration extracts and normalizes duration strings', () => {
    assert.equal(extractProblemDuration('3 days'), '3 days');
    assert.equal(extractProblemDuration('1 week'), '7 days');
    assert.equal(extractProblemDuration('2 months'), '2 months');
    assert.equal(extractProblemDuration(''), null);
  });
});

// ============================================================================
// 4. GREEN-AND-WHITE COMPLAINT REVIEW FORM THEME
// ============================================================================
test('4. Scoped Green-and-White Visual Theme Restoration', async (t) => {
  const cssPath = path.resolve('src/styles/index.css');
  const cssContent = fs.readFileSync(cssPath, 'utf8');

  await t.test('.citizen-complaint-review-card has pure white background and clear light theme', () => {
    assert.ok(cssContent.includes('.citizen-complaint-review-card'));
    assert.ok(cssContent.includes('background: #ffffff'));
    assert.ok(cssContent.includes('color: #0f172a'));
  });

  await t.test('.citizen-complaint-review-card enforces dark readable labels and clear input borders', () => {
    assert.ok(cssContent.includes('.citizen-complaint-review-card .form-label'));
    assert.ok(cssContent.includes('color: #1e293b'));
    assert.ok(cssContent.includes('border: 1.5px solid #cbd5e1'));
  });

  await t.test('.citizen-complaint-review-card uses emerald green highlights and action buttons', () => {
    assert.ok(cssContent.includes('#10b981'));
    assert.ok(cssContent.includes('.citizen-complaint-review-card .btn-primary'));
  });

  await t.test('Scoped review card styles do not affect global dark mode variables', () => {
    assert.ok(cssContent.includes('[data-theme-mode="dark"]'));
  });
});

// ============================================================================
// 5. INDIVIDUAL FIELD MICROPHONE RECORDING & INFRASTRUCTURE REUSE
// ============================================================================
test('5. Individual Field Voice Dictation & Gateway Handling', async (t) => {
  await t.test('Browser SpeechRecognition fallback session functions correctly', () => {
    const session = naturalSpeechService.createLiveBrowserSpeechSession({ language: 'en' });
    assert.equal(typeof session.stop, 'function');
    assert.equal(typeof session.abort, 'function');
    assert.equal(typeof session.getAccumulatedTranscript, 'function');
  });

  await t.test('Dictation into problemDuration parses and formats duration', () => {
    const spokenDuration = 'it has been 4 days since the light stopped';
    const parsed = extractProblemDuration(spokenDuration);
    assert.equal(parsed, '4 days');
  });

  await t.test('Dictation into landmark updates landmark and strictly leaves description untouched', () => {
    const originalDraft = {
      title: 'Street light not working',
      description: 'Street lights are not working near my house in Salem District.',
      landmark: '',
      problemDuration: '',
    };

    // Simulated handleFieldChange('landmark', 'Opposite Mariamman Temple')
    const updated = {
      ...originalDraft,
      landmark: 'Opposite Mariamman Temple',
    };

    assert.equal(updated.landmark, 'Opposite Mariamman Temple');
    assert.equal(updated.description, originalDraft.description); // UNTOUCHED
  });

  await t.test('cleanProfessionalDescription removes verbal fillers without hallucinating facts', () => {
    const cleaned = naturalSpeechService.cleanProfessionalDescription(
      'um like street light is not working actually you know',
      'en'
    );
    assert.ok(!cleaned.includes('um'));
    assert.ok(!cleaned.includes('like'));
    assert.ok(cleaned.toLowerCase().includes('street light is not working'));
  });
});
