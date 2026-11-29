import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  QUESTION_STEPS,
  QUESTION_ORDER,
  createFreshComplaintDraft,
  validateComplaintDraft,
  getNextQuestionStep,
  QUESTION_STEP_DEFINITIONS,
} from '../src/components/citizen/voiceConstants.js';
import {
  complaintFieldExtractionService,
  getProblemTypesForCategory,
} from '../src/services/complaintFieldExtractionService.js';
import {
  getDistricts,
  getVillagesForDistrict,
  isValidDistrictVillage,
} from '../src/models/locationMaster.js';
import {
  computeEditedFields,
  confirmReviewComplaint,
} from '../src/services/citizenReviewService.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

test('NagarMitra AI - Final Seven-Question Flow & Green-and-White UI Suite', async (t) => {
  const cvaPath = path.resolve(__dirname, '../src/components/citizen/ConversationalVoiceAssistant.jsx');
  const cvaContent = fs.readFileSync(cvaPath, 'utf8');

  // =========================================================================
  // 1. EXACT 7-QUESTION SEQUENCE
  // =========================================================================
  await t.test('1. QUESTION_ORDER strictly contains the exact 7 questions in required order', () => {
    assert.equal(QUESTION_ORDER.length, 7, 'Must have exactly 7 question steps');
    assert.deepEqual(
      QUESTION_ORDER,
      [
        QUESTION_STEPS.PROBLEM,
        QUESTION_STEPS.PROBLEM_TYPE,
        QUESTION_STEPS.DURATION,
        QUESTION_STEPS.DISTRICT,
        QUESTION_STEPS.VILLAGE,
        QUESTION_STEPS.LANDMARK,
        QUESTION_STEPS.VISIBILITY,
      ],
      'The 7 questions must be in the exact order: problem, problem_type, duration, district, village, landmark, visibility'
    );
  });

  await t.test('2. QUESTION_STEP_DEFINITIONS defines labels and schema keys for all 7 steps', () => {
    for (const step of QUESTION_ORDER) {
      assert.ok(QUESTION_STEP_DEFINITIONS[step], `Step "${step}" must be defined in QUESTION_STEP_DEFINITIONS`);
      assert.ok(QUESTION_STEP_DEFINITIONS[step].id, `Step "${step}" must have an id property`);
      assert.ok(QUESTION_STEP_DEFINITIONS[step].field, `Step "${step}" must map to a draft field`);
    }
    assert.equal(QUESTION_STEP_DEFINITIONS[QUESTION_STEPS.VISIBILITY].field, 'visibility');
  });

  await t.test('3. Fresh complaint draft initializes with clean fields including default visibility PUBLIC', () => {
    const fresh = createFreshComplaintDraft();
    assert.equal(fresh.description, '');
    assert.equal(fresh.category, '');
    assert.equal(fresh.problemType, '');
    assert.equal(fresh.problemDuration, '');
    assert.equal(fresh.district, '');
    assert.equal(fresh.village, '');
    assert.equal(fresh.landmark, '');
    assert.equal(fresh.visibility, 'PUBLIC', 'Default visibility should be PUBLIC');
  });

  // =========================================================================
  // 2. QUESTION 1: PROBLEM DESCRIPTION (VOICE ONLY & CATEGORY INFERENCE)
  // =========================================================================
  await t.test('4. Question 1 (Problem Description) automatically infers category from natural speech', () => {
    const speech = 'Drinking water supply pipe is broken and leaking heavily';
    const extracted = complaintFieldExtractionService.extractComplaintFields(speech);
    assert.equal(extracted.category, 'water', 'Water pipe leakage should infer water category');
  });

  await t.test('5. Question 1 renders no preset chips, no example starters, and no typing input box', () => {
    assert.match(
      cvaContent,
      /case\s+QUESTION_STEPS\.PROBLEM:\s*(?:case\s+QUESTION_STEPS\.CATEGORY:\s*)?return\s+null;/,
      'Problem description dynamic options must return null (no preset chips)'
    );
  });

  // =========================================================================
  // 3. QUESTION 2: PROBLEM TYPE (SELECTABLE OPTIONS ONLY)
  // =========================================================================
  await t.test('6. Question 2 (Problem Type) dynamically loads problem types for the inferred category', () => {
    const waterTypes = getProblemTypesForCategory('water');
    assert.ok(Array.isArray(waterTypes) && waterTypes.length > 0, 'Must load problem types for water category');
    assert.ok(waterTypes.some((pt) => pt.toLowerCase().includes('leak')), 'Should contain leakage problem types');

    const roadTypes = getProblemTypesForCategory('roads');
    assert.ok(Array.isArray(roadTypes) && roadTypes.length > 0, 'Must load problem types for roads category');
  });

  await t.test('7. Question 2 renders selectable options with selection highlight and Continue button', () => {
    assert.match(cvaContent, /case\s+QUESTION_STEPS\.PROBLEM_TYPE:/);
    assert.match(cvaContent, /getProblemTypesForCategory\(activeCat\)/);
    assert.match(cvaContent, /handleSelectOption\('problemType'/);
  });

  // =========================================================================
  // 4. QUESTION 3: PROBLEM DURATION (VOICE ONLY)
  // =========================================================================
  await t.test('8. Question 3 (Duration) extracts duration naturally from speech without preset chips', () => {
    const dur1 = complaintFieldExtractionService.extractProblemDuration('This issue is going on for 3 days');
    assert.ok(dur1 && dur1.includes('3'), 'Should extract 3 days duration');

    const dur2 = complaintFieldExtractionService.extractProblemDuration('It has been happening since one week');
    assert.ok(dur2 && dur2.includes('7'), 'Should extract 7 days for one week duration');

    assert.match(
      cvaContent,
      /case\s+QUESTION_STEPS\.DURATION:\s*return\s+null;/,
      'Problem duration dynamic options must return null (pure voice, no preset chips)'
    );
  });

  // =========================================================================
  // 5. QUESTION 4 & 5: DISTRICT & VILLAGE SEARCH WITH INLINE VOICE SEARCH
  // =========================================================================
  await t.test('9. Location master provides registered districts and villages', () => {
    const districts = getDistricts();
    assert.ok(Array.isArray(districts) && districts.length > 0, 'Must return registered districts');
    assert.ok(districts.includes('Chennai') || districts.includes('Salem') || districts.includes('Kanchipuram'));

    const chennaiVillages = getVillagesForDistrict('Chennai');
    assert.ok(Array.isArray(chennaiVillages) && chennaiVillages.length > 0);
  });

  await t.test('10. Question 4 renders search input with inline microphone button for voice search', () => {
    assert.match(cvaContent, /case\s+QUESTION_STEPS\.DISTRICT:/);
    assert.match(cvaContent, /handleStartLocationVoiceSearch\('district'\)/);
    assert.match(cvaContent, /searchDistrictVoice/);
  });

  await t.test('11. Question 5 renders search input with inline microphone button and district-dependent villages', () => {
    assert.match(cvaContent, /case\s+QUESTION_STEPS\.VILLAGE:/);
    assert.match(cvaContent, /handleStartLocationVoiceSearch\('village'\)/);
    assert.match(cvaContent, /getVillagesForDistrict\(activeDistrict\)/);
  });

  await t.test('12. Changing a previously confirmed district clears the dependent village', () => {
    const draft = {
      district: 'Chennai',
      village: 'Mylapore',
    };
    assert.equal(isValidDistrictVillage('Chennai', 'Mylapore'), true);

    const newDistrict = 'Salem';
    assert.equal(isValidDistrictVillage(newDistrict, 'Mylapore'), false, 'Mylapore is not in Salem');

    assert.match(
      cvaContent,
      /draftRef\.current\.village\s*=\s*'';/,
      'Changing district must clear draftRef village'
    );
  });

  // =========================================================================
  // 6. QUESTION 6: LANDMARK (VOICE ONLY & OPTIONAL SKIP)
  // =========================================================================
  await t.test('13. Question 6 (Landmark) does NOT render GPS button and offers optional Skip Landmark button', () => {
    const dynamicOptionsMatch = cvaContent.match(/const\s+renderDynamicOptions\s*=\s*\(\)\s*=>\s*\{([\s\S]*?)\n\s*\}\s*;/);
    assert.ok(dynamicOptionsMatch, 'renderDynamicOptions should be found');
    const dynamicOptionsBody = dynamicOptionsMatch[1];
    const landmarkCase = dynamicOptionsBody.match(/case\s+QUESTION_STEPS\.LANDMARK:[\s\S]*?(?=case\s+QUESTION_STEPS\.VISIBILITY:|default:)/);
    assert.ok(landmarkCase, 'Landmark step in renderDynamicOptions must be found');
    assert.doesNotMatch(landmarkCase[0], /handleCaptureGps/, 'Landmark question must not contain handleCaptureGps');
    assert.match(landmarkCase[0], /skipLandmark/, 'Landmark step must contain skipLandmark button');
  });

  // =========================================================================
  // 7. QUESTION 7: COMPLAINT VISIBILITY (SELECTABLE OPTIONS ONLY)
  // =========================================================================
  await t.test('14. Question 7 (Visibility) renders 3 schema options (PUBLIC, PRIVATE, SENSITIVE) with Continue button', () => {
    assert.match(cvaContent, /case\s+QUESTION_STEPS\.VISIBILITY:/);
    assert.match(cvaContent, /value:\s*'PUBLIC'/);
    assert.match(cvaContent, /value:\s*'PRIVATE'/);
    assert.match(cvaContent, /value:\s*'SENSITIVE'/);
    assert.match(cvaContent, /handleSelectOption\('visibility', selectedVis\)/);
  });

  await t.test('15. Complaint visibility is preserved in draft, review service, and submission payload', () => {
    const originalDraft = {
      title: 'Broken street lights',
      description: 'Broken street lights on road',
      category: 'electricity',
      problemType: 'Street light broken',
      problemDuration: '2 days',
      district: 'Chennai',
      village: 'Anna Nagar',
      landmark: 'Near Roundtana',
      visibility: 'PRIVATE',
    };

    // Review service test
    const reviewResult = confirmReviewComplaint({
      aiDraft: originalDraft,
      citizenEdits: {
        ...originalDraft,
        visibility: 'SENSITIVE',
      },
    });
    assert.equal(reviewResult.success, true);
    assert.equal(reviewResult.citizenReviewedComplaint.visibility, 'SENSITIVE', 'Review payload must include updated visibility');

    // Edited fields tracking test
    const edited = computeEditedFields(originalDraft, {
      ...originalDraft,
      visibility: 'PRIVATE',
    });
    assert.equal(edited.includes('visibility'), false);

    const edited2 = computeEditedFields(originalDraft, {
      ...originalDraft,
      visibility: 'PUBLIC',
    });
    assert.equal(edited2.includes('visibility'), true);
  });

  // =========================================================================
  // 8. PROGRESSION & HUMAN REVIEW TRANSITION
  // =========================================================================
  await t.test('16. Question progression advances through all 7 questions sequentially', () => {
    let draft = createFreshComplaintDraft();
    const completed = {};

    let step = getNextQuestionStep(draft, null, completed);
    assert.equal(step, QUESTION_STEPS.PROBLEM, 'Step 1 must be PROBLEM');
    completed[step] = true;
    draft.description = 'Overflowing sewage drain';
    draft.category = 'sanitation';

    step = getNextQuestionStep(draft, step, completed);
    assert.equal(step, QUESTION_STEPS.PROBLEM_TYPE, 'Step 2 must be PROBLEM_TYPE');
    completed[step] = true;
    draft.problemType = 'Drain blockage';

    step = getNextQuestionStep(draft, step, completed);
    assert.equal(step, QUESTION_STEPS.DURATION, 'Step 3 must be DURATION');
    completed[step] = true;
    draft.problemDuration = '3 days';

    step = getNextQuestionStep(draft, step, completed);
    assert.equal(step, QUESTION_STEPS.DISTRICT, 'Step 4 must be DISTRICT');
    completed[step] = true;
    draft.district = 'Chennai';

    step = getNextQuestionStep(draft, step, completed);
    assert.equal(step, QUESTION_STEPS.VILLAGE, 'Step 5 must be VILLAGE');
    completed[step] = true;
    draft.village = 'Adyar';

    step = getNextQuestionStep(draft, step, completed);
    assert.equal(step, QUESTION_STEPS.LANDMARK, 'Step 6 must be LANDMARK');
    completed[step] = true;
    draft.landmark = 'Near bus terminus';

    step = getNextQuestionStep(draft, step, completed);
    assert.equal(step, QUESTION_STEPS.VISIBILITY, 'Step 7 must be VISIBILITY');
    completed[step] = true;
    draft.visibility = 'PUBLIC';

    step = getNextQuestionStep(draft, step, completed);
    assert.equal(step, null, 'After 7 questions, nextStep must be null to trigger review');
  });

  await t.test('17. ConversationalVoiceAssistant proceeds to review when all 7 questions are answered', () => {
    assert.match(
      cvaContent,
      /ALL_QUESTIONS_SATISFIED_PROCEED_TO_REVIEW[\s\S]*?finishConversationRef\.current\(currentDraft\)/,
      'determineNextQuestion must invoke finishConversation to navigate to complaint review'
    );
  });

  // =========================================================================
  // 9. GREEN-AND-WHITE UI THEME & MODALITY ENFORCEMENT
  // =========================================================================
  await t.test('18. ConversationalVoiceAssistant uses the professional green-and-white theme', () => {
    assert.match(cvaContent, /background:\s*'#FFFFFF'/);
    assert.match(cvaContent, /border:\s*'1\.5px solid #10b981'/);
    assert.match(cvaContent, /color:\s*'#065F46'/);
  });

  await t.test('19. ConversationalVoiceAssistant does not render the old 80px purple orb', () => {
    assert.doesNotMatch(cvaContent, /width:\s*80,\s*height:\s*80[\s\S]*?#8B5CF6/, 'Must not have 80px purple orb');
    assert.doesNotMatch(cvaContent, /#172033/, 'Must not have dark #172033 card background');
  });

  await t.test('20. Modality separation: voice-only questions render mic controls; selection questions do not', () => {
    assert.match(cvaContent, /const\s+isVoiceOnlyQuestion\s*=/);
    assert.match(cvaContent, /\{isVoiceOnlyQuestion\s*&&\s*\(/);
  });

  await t.test('21. Conversational navigation provides Go Back, Repeat Question, and Start Again with safe reset', () => {
    assert.match(cvaContent, /handleGoBack/);
    assert.match(cvaContent, /handleRepeatQuestion/);
    assert.match(cvaContent, /handleRequestRestart/);
    assert.match(cvaContent, /isResetConfirmOpen/);
  });
});
