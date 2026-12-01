/**
 * @file complaintSubmissionValidation.test.js
 * @description Regression test suite for NagarMitra AI Grievance Submission Null-Safety & Validation.
 *
 * Covers:
 * 1. safeTrim utility behavior with null, undefined, whitespace, numbers, booleans.
 *    - Verifies null is never converted to the literal string "null".
 * 2. Form submission field validation:
 *    - Required fields: title, description, category, district, village, customCategory (when category='other').
 *    - Validation messages returned instead of throwing unhandled TypeErrors.
 * 3. Optional fields: problemType, problemDuration, landmark (in GPS mode) with null/undefined values.
 * 4. Controlled select components non-null value verification across source files.
 * 5. Complete grievance submission workflow resilience against null/undefined drafts.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { safeTrim, validateGrievanceForm } from '../src/utils/formUtils.js';
import { isValidDistrictVillage } from '../src/models/locationMaster.js';
import { CATEGORIES, COMPLAINT_VISIBILITY } from '../src/models/schema.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

// ============================================================================
// 1. safeTrim UTILITY TESTS (Null-Safety & Literal "null" Prevention)
// ============================================================================
test('1. safeTrim utility correctly handles null, undefined, whitespace, and primitives', async (t) => {
  await t.test('null returns empty string, never literal "null"', () => {
    const result = safeTrim(null);
    assert.strictEqual(result, '');
    assert.notStrictEqual(result, 'null');
  });

  await t.test('undefined returns empty string, never literal "undefined"', () => {
    const result = safeTrim(undefined);
    assert.strictEqual(result, '');
    assert.notStrictEqual(result, 'undefined');
  });

  await t.test('empty string returns empty string', () => {
    assert.strictEqual(safeTrim(''), '');
  });

  await t.test('whitespace-only string returns empty string', () => {
    assert.strictEqual(safeTrim('   \t\n   '), '');
  });

  await t.test('trims leading and trailing whitespace from valid string', () => {
    assert.strictEqual(safeTrim('   Salem North   '), 'Salem North');
  });

  await t.test('preserves internal spacing in valid string', () => {
    assert.strictEqual(
      safeTrim('   Broken street light near bus stop   '),
      'Broken street light near bus stop'
    );
  });

  await t.test('safely converts number to trimmed string', () => {
    assert.strictEqual(safeTrim(123), '123');
    assert.strictEqual(safeTrim(0), '0');
  });

  await t.test('safely converts boolean to trimmed string', () => {
    assert.strictEqual(safeTrim(false), 'false');
    assert.strictEqual(safeTrim(true), 'true');
  });
});

// ============================================================================
// 2. REQUIRED FIELDS VALIDATION (No Uncaught TypeErrors)
// ============================================================================
test('2. Form validation for required fields with null, undefined, and empty values', async (t) => {
  const baseValidFields = {
    title: 'Severe pothole on main transit road',
    description: 'Deep road cavity causing hazard for school buses and two-wheelers.',
    category: CATEGORIES.ROADS.id,
    district: 'Salem',
    village: 'Salem North',
    landmark: 'Opposite State Bank ATM',
    locationSource: 'MANUAL',
  };

  await t.test('Fails with friendly message when title is null', () => {
    const res = validateGrievanceForm({ ...baseValidFields, title: null });
    assert.strictEqual(res.isValid, false);
    assert.strictEqual(res.errorKey, 'complaint.validation.titleRequired');
  });

  await t.test('Fails with friendly message when title is undefined', () => {
    const res = validateGrievanceForm({ ...baseValidFields, title: undefined });
    assert.strictEqual(res.isValid, false);
    assert.strictEqual(res.errorKey, 'complaint.validation.titleRequired');
  });

  await t.test('Fails with friendly message when title is empty or whitespace', () => {
    const res = validateGrievanceForm({ ...baseValidFields, title: '    ' });
    assert.strictEqual(res.isValid, false);
    assert.strictEqual(res.errorKey, 'complaint.validation.titleRequired');
  });

  await t.test('Fails with friendly message when description is null', () => {
    const res = validateGrievanceForm({ ...baseValidFields, description: null });
    assert.strictEqual(res.isValid, false);
    assert.strictEqual(res.errorKey, 'complaint.validation.descriptionRequired');
  });

  await t.test('Fails with friendly message when description is undefined', () => {
    const res = validateGrievanceForm({ ...baseValidFields, description: undefined });
    assert.strictEqual(res.isValid, false);
    assert.strictEqual(res.errorKey, 'complaint.validation.descriptionRequired');
  });

  await t.test('Fails with friendly message when category is null or empty', () => {
    const res = validateGrievanceForm({ ...baseValidFields, category: null, categoryId: null });
    assert.strictEqual(res.isValid, false);
    assert.strictEqual(res.errorKey, 'complaint.validation.categoryRequired');
  });

  await t.test('Fails when category is "other" and customCategory is null/empty', () => {
    const resNull = validateGrievanceForm({
      ...baseValidFields,
      category: 'other',
      customCategory: null,
    });
    assert.strictEqual(resNull.isValid, false);
    assert.strictEqual(resNull.errorKey, 'complaint.validation.customCategoryRequired');

    const resEmpty = validateGrievanceForm({
      ...baseValidFields,
      category: 'other',
      customCategory: '   ',
    });
    assert.strictEqual(resEmpty.isValid, false);
    assert.strictEqual(resEmpty.errorKey, 'complaint.validation.customCategoryRequired');
  });

  await t.test('Fails with friendly message when district is null', () => {
    const res = validateGrievanceForm({ ...baseValidFields, district: null });
    assert.strictEqual(res.isValid, false);
    assert.strictEqual(res.errorKey, 'complaint.validation.districtRequired');
  });

  await t.test('Fails with friendly message when district is undefined', () => {
    const res = validateGrievanceForm({ ...baseValidFields, district: undefined });
    assert.strictEqual(res.isValid, false);
    assert.strictEqual(res.errorKey, 'complaint.validation.districtRequired');
  });

  await t.test('Fails with friendly message when village is null', () => {
    const res = validateGrievanceForm({ ...baseValidFields, village: null });
    assert.strictEqual(res.isValid, false);
    assert.strictEqual(res.errorKey, 'complaint.validation.villageRequired');
  });

  await t.test('Fails with friendly message when village is undefined', () => {
    const res = validateGrievanceForm({ ...baseValidFields, village: undefined });
    assert.strictEqual(res.isValid, false);
    assert.strictEqual(res.errorKey, 'complaint.validation.villageRequired');
  });

  await t.test('Fails in MANUAL location mode if landmark is null or empty', () => {
    const resNull = validateGrievanceForm({
      ...baseValidFields,
      locationSource: 'MANUAL',
      landmark: null,
    });
    assert.strictEqual(resNull.isValid, false);
    assert.strictEqual(resNull.errorKey, 'complaint.validation.landmarkRequired');

    const resEmpty = validateGrievanceForm({
      ...baseValidFields,
      locationSource: 'MANUAL',
      landmark: '   ',
    });
    assert.strictEqual(resEmpty.isValid, false);
    assert.strictEqual(resEmpty.errorKey, 'complaint.validation.landmarkRequired');
  });

  await t.test('Fails in GPS mode if GPS coordinates are null or missing lat/lng', () => {
    const resNull = validateGrievanceForm({
      ...baseValidFields,
      locationSource: 'GPS',
      coords: null,
    });
    assert.strictEqual(resNull.isValid, false);
    assert.strictEqual(resNull.errorKey, 'complaint.validation.gpsRequired');

    const resIncomplete = validateGrievanceForm({
      ...baseValidFields,
      locationSource: 'GPS',
      coords: { lat: 11.6643, lng: null },
    });
    assert.strictEqual(resIncomplete.isValid, false);
    assert.strictEqual(resIncomplete.errorKey, 'complaint.validation.gpsRequired');
  });
});

// ============================================================================
// 3. OPTIONAL FIELDS NULL-SAFETY
// ============================================================================
test('3. Optional fields handle null, undefined, and empty string without throwing', async (t) => {
  await t.test('Valid form with null optional fields passes cleanly', () => {
    const fieldsWithNullOptionals = {
      title: 'Water pipe leakage on 4th street',
      description: 'Severe water pipe rupture leaking treated drinking water.',
      category: CATEGORIES.WATER.id,
      problemType: null,
      customCategory: null,
      district: 'Salem',
      village: 'Salem North',
      landmark: null, // Optional in GPS mode
      locationSource: 'GPS',
      coords: { lat: 11.6643, lng: 78.146 },
      problemDuration: null,
    };

    const res = validateGrievanceForm(fieldsWithNullOptionals);
    assert.strictEqual(res.isValid, true);
    assert.strictEqual(res.errorKey, null);

    // Verify safeTrim normalization of optional fields
    assert.strictEqual(safeTrim(fieldsWithNullOptionals.problemType), '');
    assert.strictEqual(safeTrim(fieldsWithNullOptionals.problemDuration), '');
    assert.strictEqual(safeTrim(fieldsWithNullOptionals.landmark), '');
  });

  await t.test('Valid form with undefined optional fields passes cleanly', () => {
    const fieldsWithUndefinedOptionals = {
      title: 'Water pipe leakage on 4th street',
      description: 'Severe water pipe rupture leaking treated drinking water.',
      category: CATEGORIES.WATER.id,
      problemType: undefined,
      customCategory: undefined,
      district: 'Salem',
      village: 'Salem North',
      landmark: undefined,
      locationSource: 'GPS',
      coords: { lat: 11.6643, lng: 78.146 },
      problemDuration: undefined,
    };

    const res = validateGrievanceForm(fieldsWithUndefinedOptionals);
    assert.strictEqual(res.isValid, true);
    assert.strictEqual(res.errorKey, null);
  });
});

// ============================================================================
// 4. CONTROLLED SELECT COMPONENTS NON-NULL VALUE AUDIT
// ============================================================================
test('4. Source files audit: Controlled select components avoid null values and have unselected options', () => {
  const reportGrievancePath = path.join(rootDir, 'src', 'pages', 'citizen', 'ReportGrievancePage.jsx');
  const reviewCardPath = path.join(rootDir, 'src', 'components', 'citizen', 'CitizenComplaintReview.jsx');
  const voiceAssistantPath = path.join(
    rootDir,
    'src',
    'components',
    'citizen',
    'ConversationalVoiceAssistant.jsx'
  );

  const reportCode = fs.readFileSync(reportGrievancePath, 'utf8');
  const reviewCode = fs.readFileSync(reviewCardPath, 'utf8');
  const voiceCode = fs.readFileSync(voiceAssistantPath, 'utf8');

  // Verify ReportGrievancePage.jsx uses ConversationalVoiceAssistant as the sole intake interface
  assert.ok(
    reportCode.includes('<ConversationalVoiceAssistant'),
    'ReportGrievancePage.jsx must render ConversationalVoiceAssistant'
  );
  assert.ok(
    reportCode.includes('<CitizenComplaintReview'),
    'ReportGrievancePage.jsx must render CitizenComplaintReview'
  );
  assert.ok(
    !reportCode.includes('INTAKE_MODES'),
    'ReportGrievancePage.jsx must not include voice-versus-typing mode toggle'
  );
  assert.ok(
    !reportCode.includes('<form onSubmit={handleSubmit}>'),
    'ReportGrievancePage.jsx must not render the manual complaint form'
  );

  // Verify CitizenComplaintReview.jsx controlled selects and inputs use fallbacks
  assert.ok(
    reviewCode.includes('value={fields.category || \'\'}'),
    'CitizenComplaintReview.jsx category select must use value={fields.category || \'\'}'
  );
  assert.ok(
    reviewCode.includes('value={fields.problemType || \'\'}'),
    'CitizenComplaintReview.jsx problemType select must use value={fields.problemType || \'\'}'
  );
  assert.ok(
    reviewCode.includes('value={fields.district || \'\'}'),
    'CitizenComplaintReview.jsx district select must use value={fields.district || \'\'}'
  );
  assert.ok(
    reviewCode.includes('value={fields.village || \'\'}'),
    'CitizenComplaintReview.jsx village select must use value={fields.village || \'\'}'
  );

  // Verify ConversationalVoiceAssistant.jsx uses searchable district & village button lists
  assert.ok(
    voiceCode.includes('filteredDistricts.map') && voiceCode.includes("handleSelectOption('district', d)"),
    'ConversationalVoiceAssistant.jsx must render searchable district option buttons'
  );
  assert.ok(
    voiceCode.includes('filteredVillages') && voiceCode.includes("handleSelectOption('village', v)"),
    'ConversationalVoiceAssistant.jsx must render searchable village option buttons'
  );
});

// ============================================================================
// 5. REVIEW PAYLOAD SIMULATION (Reproducing Crash Scenario with directConfirmedPayload)
// ============================================================================
test('5. Simulation of handleSubmit with directConfirmedPayload containing null fields', () => {
  // This simulates the exact scenario that caused:
  // TypeError: Cannot read properties of null (reading 'trim') at handleSubmit
  const directConfirmedPayloadWithNulls = {
    citizenReviewedComplaint: {
      title: 'Road subsidence at market square',
      description: 'Major hole forming near produce stalls.',
      category: 'roads',
      problemType: null,
      district: null, // previously caused (confirmedFields?.district ?? district).trim() -> null.trim() CRASH
      village: null,
      landmark: null,
      problemDuration: null,
    },
    locationStatus: {
      mode: 'MANUAL',
      coords: null,
      issueLocationConfirmed: false,
    },
    evidenceFiles: [],
  };

  const confirmedFields = directConfirmedPayloadWithNulls.citizenReviewedComplaint;
  let title = 'Default Form Title';
  let description = 'Default Form Desc';
  let category = 'roads';
  let problemType = '';
  let district = null; // Unselected/cleared district in state
  let village = null;  // Unselected/cleared village in state
  let landmark = null;
  let problemDuration = null;

  // Simulate old crash line:
  // When confirmedFields.district is null (or undefined) and state district is null:
  // (confirmedFields?.district ?? district) evaluates to null!
  // Calling .trim() on it would throw TypeError: Cannot read properties of null (reading 'trim')
  const rawDistrictValue = confirmedFields?.district ?? district;
  assert.strictEqual(rawDistrictValue, null);
  assert.throws(
    () => rawDistrictValue.trim(),
    /Cannot read properties of null/
  );

  // Verify that safeTrim prevents any exception:
  const finalTitle = safeTrim(confirmedFields?.title ?? title);
  const finalDesc = safeTrim(confirmedFields?.description ?? description);
  const finalCat = safeTrim(confirmedFields?.category ?? category) || CATEGORIES.ROADS.id;
  const finalProblemType = safeTrim(confirmedFields?.problemType ?? problemType);
  const finalDistrict = safeTrim(confirmedFields?.district ?? district);
  const finalVillage = safeTrim(confirmedFields?.village ?? village);
  const finalLandmark = safeTrim(confirmedFields?.landmark ?? landmark);
  const finalDuration = safeTrim(
    confirmedFields?.problemDuration ??
      directConfirmedPayloadWithNulls?.problemDuration ??
      problemDuration
  );

  assert.strictEqual(finalTitle, 'Road subsidence at market square');
  assert.strictEqual(finalDesc, 'Major hole forming near produce stalls.');
  assert.strictEqual(finalCat, 'roads');
  assert.strictEqual(finalProblemType, '');
  assert.strictEqual(finalDistrict, ''); // Clean empty string, not "null"
  assert.strictEqual(finalVillage, '');
  assert.strictEqual(finalLandmark, '');
  assert.strictEqual(finalDuration, '');

  // Validation catches the missing district cleanly without throwing TypeError:
  let validationError = '';
  if (!finalDistrict) {
    validationError = 'Please select a municipal District.';
  }

  assert.strictEqual(validationError, 'Please select a municipal District.');
});
