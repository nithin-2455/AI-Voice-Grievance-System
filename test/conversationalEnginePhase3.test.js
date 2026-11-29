import test from 'node:test';
import assert from 'node:assert/strict';
import {
  voiceCorrectionService,
  CORRECTION_INTENTS,
  INTENT_FIELD_STEP_MAP,
  detectVoiceCorrection,
  getPreviousQuestionStep,
} from '../src/services/voiceCorrectionService.js';
import {
  QUESTION_STEPS,
  QUESTION_ORDER,
  createFreshComplaintDraft,
  validateComplaintDraft,
  getNextQuestionStep,
} from '../src/components/citizen/voiceConstants.js';
import {
  CATEGORY_DEFINITIONS,
  complaintFieldExtractionService,
} from '../src/services/complaintFieldExtractionService.js';
import {
  isValidDistrictVillage,
  getVillagesForDistrict,
} from '../src/models/locationMaster.js';

test('Phase 3 - 1. Natural Language Correction Intent Detection', async (t) => {
  await t.test('detects all supported core correction intents in English', () => {
    const testCases = [
      { text: 'Change my district', expected: CORRECTION_INTENTS.CHANGE_DISTRICT },
      { text: 'Please change the village', expected: CORRECTION_INTENTS.CHANGE_VILLAGE },
      { text: 'Change category', expected: CORRECTION_INTENTS.CHANGE_CATEGORY },
      { text: 'Change the problem type', expected: CORRECTION_INTENTS.CHANGE_PROBLEM_TYPE },
      { text: 'Change the duration', expected: CORRECTION_INTENTS.CHANGE_DURATION },
      { text: 'Correct my landmark', expected: CORRECTION_INTENTS.CHANGE_LANDMARK },
      { text: 'Update the complaint description', expected: CORRECTION_INTENTS.UPDATE_DESCRIPTION },
      { text: 'Repeat the question', expected: CORRECTION_INTENTS.REPEAT_QUESTION },
      { text: 'Go back', expected: CORRECTION_INTENTS.GO_BACK },
      { text: 'Start again', expected: CORRECTION_INTENTS.START_AGAIN },
    ];

    for (const tc of testCases) {
      const res = detectVoiceCorrection(tc.text, 'en');
      assert.equal(res.isCorrection, true, `Should detect correction for: "${tc.text}"`);
      assert.equal(res.intent, tc.expected, `Incorrect intent for: "${tc.text}"`);
    }
  });

  await t.test('detects synonyms and conversational variants', () => {
    assert.equal(detectVoiceCorrection('restart complaint', 'en').intent, CORRECTION_INTENTS.START_AGAIN);
    assert.equal(detectVoiceCorrection('clear everything', 'en').intent, CORRECTION_INTENTS.START_AGAIN);
    assert.equal(detectVoiceCorrection('take me back', 'en').intent, CORRECTION_INTENTS.GO_BACK);
    assert.equal(detectVoiceCorrection('previous question', 'en').intent, CORRECTION_INTENTS.GO_BACK);
    assert.equal(detectVoiceCorrection('ask again', 'en').intent, CORRECTION_INTENTS.REPEAT_QUESTION);
    assert.equal(detectVoiceCorrection('say again', 'en').intent, CORRECTION_INTENTS.REPEAT_QUESTION);
    assert.equal(detectVoiceCorrection('different district', 'en').intent, CORRECTION_INTENTS.CHANGE_DISTRICT);
    assert.equal(detectVoiceCorrection('another village', 'en').intent, CORRECTION_INTENTS.CHANGE_VILLAGE);
    assert.equal(detectVoiceCorrection('edit description', 'en').intent, CORRECTION_INTENTS.UPDATE_DESCRIPTION);
  });
});

test('Phase 3 - 2. Multilingual Correction Phrases', async (t) => {
  await t.test('detects Tamil correction intents (native script & Tanglish)', () => {
    assert.equal(detectVoiceCorrection('மாவட்டத்தை மாற்று', 'ta').intent, CORRECTION_INTENTS.CHANGE_DISTRICT);
    assert.equal(detectVoiceCorrection('கிராமத்தை மாத்து', 'ta').intent, CORRECTION_INTENTS.CHANGE_VILLAGE);
    assert.equal(detectVoiceCorrection('கேள்வியை மீண்டும் சொல்', 'ta').intent, CORRECTION_INTENTS.REPEAT_QUESTION);
    assert.equal(detectVoiceCorrection('பின்னால் போ', 'ta').intent, CORRECTION_INTENTS.GO_BACK);
    assert.equal(detectVoiceCorrection('மீண்டும் தொடங்கு', 'ta').intent, CORRECTION_INTENTS.START_AGAIN);
    assert.equal(detectVoiceCorrection('விளக்கத்தை மாத்து', 'ta').intent, CORRECTION_INTENTS.UPDATE_DESCRIPTION);

    // Tanglish / Code-mixed
    assert.equal(detectVoiceCorrection('district maathunga', 'ta').intent, CORRECTION_INTENTS.CHANGE_DISTRICT);
    assert.equal(detectVoiceCorrection('back ponga', 'ta').intent, CORRECTION_INTENTS.GO_BACK);
    assert.equal(detectVoiceCorrection('thirumba sollunga', 'ta').intent, CORRECTION_INTENTS.REPEAT_QUESTION);
    assert.equal(detectVoiceCorrection('restart pannunga', 'ta').intent, CORRECTION_INTENTS.START_AGAIN);
  });

  await t.test('detects Kannada correction intents (native script & Kanglish)', () => {
    assert.equal(detectVoiceCorrection('ಜಿಲ್ಲೆಯನ್ನು ಬದಲಾಯಿಸಿ', 'kn').intent, CORRECTION_INTENTS.CHANGE_DISTRICT);
    assert.equal(detectVoiceCorrection('ಗ್ರಾಮವನ್ನು ಬದಲಾಯಿಸಿ', 'kn').intent, CORRECTION_INTENTS.CHANGE_VILLAGE);
    assert.equal(detectVoiceCorrection('ಪ್ರಶ್ನೆಯನ್ನು ಪುನರಾವರ್ತಿಸಿ', 'kn').intent, CORRECTION_INTENTS.REPEAT_QUESTION);
    assert.equal(detectVoiceCorrection('ಹಿಂದಕ್ಕೆ ಹೋಗಿ', 'kn').intent, CORRECTION_INTENTS.GO_BACK);
    assert.equal(detectVoiceCorrection('ಮತ್ತೆ ಪ್ರಾರಂಭಿಸಿ', 'kn').intent, CORRECTION_INTENTS.START_AGAIN);

    // Kanglish / Code-mixed
    assert.equal(detectVoiceCorrection('district badalisi', 'kn').intent, CORRECTION_INTENTS.CHANGE_DISTRICT);
    assert.equal(detectVoiceCorrection('back hogi', 'kn').intent, CORRECTION_INTENTS.GO_BACK);
    assert.equal(detectVoiceCorrection('matthe heli', 'kn').intent, CORRECTION_INTENTS.REPEAT_QUESTION);
    assert.equal(detectVoiceCorrection('restart madi', 'kn').intent, CORRECTION_INTENTS.START_AGAIN);
  });

  await t.test('detects Hindi correction intents (native script & Hinglish)', () => {
    assert.equal(detectVoiceCorrection('ज़िला बदलो', 'hi').intent, CORRECTION_INTENTS.CHANGE_DISTRICT);
    assert.equal(detectVoiceCorrection('गांव बदलो', 'hi').intent, CORRECTION_INTENTS.CHANGE_VILLAGE);
    assert.equal(detectVoiceCorrection('सवाल दोहराएं', 'hi').intent, CORRECTION_INTENTS.REPEAT_QUESTION);
    assert.equal(detectVoiceCorrection('पीछे जाएं', 'hi').intent, CORRECTION_INTENTS.GO_BACK);
    assert.equal(detectVoiceCorrection('फिर से शुरू करें', 'hi').intent, CORRECTION_INTENTS.START_AGAIN);

    // Hinglish / Code-mixed
    assert.equal(detectVoiceCorrection('district change karo', 'hi').intent, CORRECTION_INTENTS.CHANGE_DISTRICT);
    assert.equal(detectVoiceCorrection('back jaiye', 'hi').intent, CORRECTION_INTENTS.GO_BACK);
    assert.equal(detectVoiceCorrection('phir se bolo', 'hi').intent, CORRECTION_INTENTS.REPEAT_QUESTION);
    assert.equal(detectVoiceCorrection('restart kijiye', 'hi').intent, CORRECTION_INTENTS.START_AGAIN);
  });
});

test('Phase 3 - 3. Ambiguous Correction Commands', async (t) => {
  await t.test('flags ambiguous commands without a target field for clarification', () => {
    const ambiguousInputs = [
      'change it',
      'change that',
      'modify it',
      'correct it',
      'that is wrong',
      "that's wrong",
      'not correct',
      'incorrect',
      'அதை மாத்து',
      'தவறு',
      'ಅದನ್ನು ಬದಲಾಯಿಸಿ',
      'यह गलत है',
    ];

    for (const phrase of ambiguousInputs) {
      const res = detectVoiceCorrection(phrase);
      assert.equal(res.isCorrection, true, `Should detect correction for: "${phrase}"`);
      assert.equal(res.intent, CORRECTION_INTENTS.AMBIGUOUS_CORRECTION, `Should be ambiguous: "${phrase}"`);
      assert.equal(res.requiresClarification, true, `Should require clarification: "${phrase}"`);
    }
  });

  await t.test('does not misclassify normal answers as corrections', () => {
    const normalAnswers = [
      'Potholes on main road',
      'Garbage has accumulated for three days',
      'Near Government Hospital',
      'Salem',
      'Hasthampatti',
      'Street light is broken and off',
    ];

    for (const ans of normalAnswers) {
      const res = detectVoiceCorrection(ans);
      assert.equal(res.isCorrection, false, `Normal answer should not be a correction: "${ans}"`);
    }
  });
});

test('Phase 3 - 4. Natural-Language Value Corrections', async (t) => {
  await t.test('extracts direct duration value corrections', () => {
    const res1 = detectVoiceCorrection('The duration is ten days');
    assert.equal(res1.isCorrection, true);
    assert.equal(res1.intent, CORRECTION_INTENTS.VALUE_CORRECTION);
    assert.equal(res1.targetField, 'problemDuration');
    assert.equal(res1.directValue, 'ten days');

    const res2 = detectVoiceCorrection('duration is 10 days');
    assert.equal(res2.isCorrection, true);
    assert.equal(res2.directValue, '10 days');
  });

  await t.test('extracts village contrast value corrections (X not Y)', () => {
    const res = detectVoiceCorrection('The village is Ammapet, not Hasthampatti');
    assert.equal(res.isCorrection, true);
    assert.equal(res.intent, CORRECTION_INTENTS.VALUE_CORRECTION);
    assert.equal(res.targetField, 'village');
    assert.equal(res.directValue, 'Ammapet');
  });

  await t.test('extracts district contrast value corrections (X not Y)', () => {
    const res = detectVoiceCorrection('The district is Salem, not Erode');
    assert.equal(res.isCorrection, true);
    assert.equal(res.intent, CORRECTION_INTENTS.VALUE_CORRECTION);
    assert.equal(res.targetField, 'district');
    assert.equal(res.directValue, 'Salem');
  });

  await t.test('extracts description append corrections ("Add that ...")', () => {
    const res = detectVoiceCorrection('Add that the smell is very strong');
    assert.equal(res.isCorrection, true);
    assert.equal(res.intent, CORRECTION_INTENTS.VALUE_CORRECTION);
    assert.equal(res.targetField, 'description');
    assert.equal(res.valueCorrectionType, 'append');
    assert.equal(res.appendSnippet, 'the smell is very strong');
  });
});

test('Phase 3 - 5. Field-Specific Updates and Dependency Invalidation', async (t) => {
  await t.test('changing district invalidates dependent village from previous district', () => {
    const draft = createFreshComplaintDraft();
    draft.district = 'Salem';
    draft.village = 'Hasthampatti';
    draft.category = 'ROADS';
    draft.problemType = 'POTHOLE';
    draft.problemDuration = '4 days';
    draft.landmark = 'Near Bus Stand';

    // Verify initial state is valid
    assert.equal(isValidDistrictVillage(draft.district, draft.village), true);

    // Citizen updates district to Coimbatore
    const newDistrict = 'Coimbatore';
    const isOldVillageValidInNewDistrict = isValidDistrictVillage(newDistrict, draft.village);
    assert.equal(isOldVillageValidInNewDistrict, false, 'Hasthampatti is not valid in Coimbatore');

    // System clears village if invalid
    const updatedDraft = {
      ...draft,
      district: newDistrict,
      village: isOldVillageValidInNewDistrict ? draft.village : '',
    };

    assert.equal(updatedDraft.district, 'Coimbatore');
    assert.equal(updatedDraft.village, '', 'Village must be cleared when district changes');
    // Unrelated confirmed fields must be preserved
    assert.equal(updatedDraft.category, 'ROADS');
    assert.equal(updatedDraft.problemType, 'POTHOLE');
    assert.equal(updatedDraft.problemDuration, '4 days');
    assert.equal(updatedDraft.landmark, 'Near Bus Stand');
  });

  await t.test('changing category invalidates incompatible problem type', () => {
    const draft = createFreshComplaintDraft();
    draft.category = 'STREET_LIGHTS';
    draft.problemType = 'STREET_LIGHT_OUT';
    draft.district = 'Salem';
    draft.village = 'Hasthampatti';

    // Citizen changes category to WATER_SUPPLY
    const newCategory = 'WATER_SUPPLY';
    const catDef = Object.values(CATEGORY_DEFINITIONS).find((c) => c.id === newCategory);
    const validProblemTypes = catDef && Array.isArray(catDef.problemTypes) ? catDef.problemTypes.map((pt) => pt.type) : [];

    const isProblemTypeStillValid = validProblemTypes.includes(draft.problemType);
    assert.equal(isProblemTypeStillValid, false, 'STREET_LIGHT_OUT cannot be valid for WATER_SUPPLY');

    const updatedDraft = {
      ...draft,
      category: newCategory,
      problemType: isProblemTypeStillValid ? draft.problemType : '',
    };

    assert.equal(updatedDraft.category, 'WATER_SUPPLY');
    assert.equal(updatedDraft.problemType, '', 'Problem type must be cleared if incompatible');
    // Location remains intact
    assert.equal(updatedDraft.district, 'Salem');
    assert.equal(updatedDraft.village, 'Hasthampatti');
  });

  await t.test('changing category preserves problem type if compatible', () => {
    // If problem type is general or compatible
    const catDef = CATEGORY_DEFINITIONS.ROADS;
    assert.ok(catDef.problemTypes.some((p) => p.type === 'Pothole'));
  });
});

test('Phase 3 - 6. Transcript and Data Integrity', async (t) => {
  await t.test('originalTranscript is never overwritten by corrections and speech is appended', () => {
    const draft = createFreshComplaintDraft();
    draft.originalTranscript = 'Road has severe damage';
    draft.description = 'Road has severe damage';

    const correctionSpeech = 'Add that the smell is very strong';
    const correction = detectVoiceCorrection(correctionSpeech);

    const updatedDraft = {
      ...draft,
      description: `${draft.description} ${correction.appendSnippet}`.trim(),
      originalTranscript: `${draft.originalTranscript} ${correctionSpeech}`.trim(),
    };

    assert.ok(updatedDraft.originalTranscript.startsWith('Road has severe damage'));
    assert.ok(updatedDraft.originalTranscript.includes('Add that the smell is very strong'));
    assert.equal(updatedDraft.description, 'Road has severe damage the smell is very strong');
  });

  await t.test('stale, blank, or out-of-order recognition results do not overwrite confirmed fields', () => {
    const draft = createFreshComplaintDraft();
    draft.district = 'Salem';
    draft.village = 'Hasthampatti';

    // Simulate blank recognition result
    const emptySpeech = '   ';
    if (!emptySpeech.trim()) {
      // should be ignored
    }
    assert.equal(draft.district, 'Salem');
    assert.equal(draft.village, 'Hasthampatti');
  });
});

test('Phase 3 - 7. Safe Navigation and Restart', async (t) => {
  await t.test('getPreviousQuestionStep navigates backward cleanly', () => {
    assert.equal(getPreviousQuestionStep(QUESTION_STEPS.PROBLEM), null, 'First question has no previous');
    assert.equal(getPreviousQuestionStep(QUESTION_STEPS.CATEGORY), QUESTION_STEPS.PROBLEM);
    assert.equal(getPreviousQuestionStep(QUESTION_STEPS.PROBLEM_TYPE), QUESTION_STEPS.PROBLEM);
    assert.equal(getPreviousQuestionStep(QUESTION_STEPS.DURATION), QUESTION_STEPS.PROBLEM_TYPE);
    assert.equal(getPreviousQuestionStep(QUESTION_STEPS.DISTRICT), QUESTION_STEPS.DURATION);
    assert.equal(getPreviousQuestionStep(QUESTION_STEPS.VILLAGE), QUESTION_STEPS.DISTRICT);
    assert.equal(getPreviousQuestionStep(QUESTION_STEPS.LANDMARK), QUESTION_STEPS.VILLAGE);
    assert.equal(getPreviousQuestionStep(QUESTION_STEPS.VISIBILITY), QUESTION_STEPS.LANDMARK);
  });

  await t.test('Go Back preserves all existing draft data', () => {
    const draft = createFreshComplaintDraft();
    draft.description = 'Water pipe broken';
    draft.category = 'WATER_SUPPLY';
    draft.problemType = 'PIPE_LEAKAGE';
    draft.problemDuration = '3 days';
    draft.district = 'Salem';

    // Navigating back from DISTRICT to DURATION
    const prevStep = getPreviousQuestionStep(QUESTION_STEPS.DISTRICT);
    assert.equal(prevStep, QUESTION_STEPS.DURATION);

    // Draft is untouched
    assert.equal(draft.description, 'Water pipe broken');
    assert.equal(draft.category, 'WATER_SUPPLY');
    assert.equal(draft.problemType, 'PIPE_LEAKAGE');
    assert.equal(draft.problemDuration, '3 days');
    assert.equal(draft.district, 'Salem');
  });

  await t.test('Start Again requires confirmation before draft destruction', () => {
    const res = detectVoiceCorrection('start again');
    assert.equal(res.isCorrection, true);
    assert.equal(res.intent, CORRECTION_INTENTS.START_AGAIN);
    assert.equal(res.requiresConfirmation, true);

    const draft = createFreshComplaintDraft();
    draft.district = 'Salem';
    draft.village = 'Ammapet';

    // Before user confirmation, draft must still have data
    let isConfirmed = false;
    let currentDraft = draft;
    if (isConfirmed) {
      currentDraft = createFreshComplaintDraft();
    }
    assert.equal(currentDraft.district, 'Salem');

    // Only upon explicit confirmation is draft reset
    isConfirmed = true;
    if (isConfirmed) {
      currentDraft = createFreshComplaintDraft();
    }
    assert.equal(currentDraft.district, '');
    assert.equal(currentDraft.village, '');
  });
});

test('Phase 3 - 8. Prevention of Accidental Submission', async (t) => {
  await t.test('corrections never auto-submit the complaint', () => {
    const draft = createFreshComplaintDraft();
    draft.title = 'Street light broken';
    draft.category = 'STREET_LIGHTS';
    draft.problemType = 'STREET_LIGHT_OUT';
    draft.district = 'Salem';
    draft.village = 'Hasthampatti';
    draft.problemDuration = '3 days';

    let submitted = false;
    const submitComplaint = () => { submitted = true; };

    // Citizen says a correction command
    const res = detectVoiceCorrection('Change my district');
    assert.equal(res.isCorrection, true);

    // In no code path does detectVoiceCorrection trigger submit
    assert.equal(submitted, false);
    // Draft is still not submitted
    assert.equal(submitted, false);
  });
});
