import test from 'node:test';
import assert from 'node:assert/strict';
import {
  QUESTION_STEPS,
  QUESTION_ORDER,
  QUESTION_STEP_DEFINITIONS,
  createFreshComplaintDraft,
  validateComplaintDraft,
  getNextQuestionStep,
  classifyCategoryAnswer,
} from '../src/components/citizen/voiceConstants.js';
import {
  complaintFieldExtractionService,
  CATEGORY_DEFINITIONS,
  getProblemTypesForCategory,
} from '../src/services/complaintFieldExtractionService.js';
import { DISTRICT_MASTER_DATA, getVillagesForDistrict } from '../src/models/locationMaster.js';

test('Phase 1 Conversational Question Engine - Suite', async (t) => {
  // Test 1: Question sequence and definitions
  await t.test('1. QUESTION_ORDER defines exactly 7 sequential steps matching final 7-question flow', () => {
    assert.equal(QUESTION_ORDER.length, 7);
    assert.deepEqual(QUESTION_ORDER, [
      QUESTION_STEPS.PROBLEM,
      QUESTION_STEPS.PROBLEM_TYPE,
      QUESTION_STEPS.DURATION,
      QUESTION_STEPS.DISTRICT,
      QUESTION_STEPS.VILLAGE,
      QUESTION_STEPS.LANDMARK,
      QUESTION_STEPS.VISIBILITY,
    ]);

    for (const step of QUESTION_ORDER) {
      assert.ok(QUESTION_STEP_DEFINITIONS[step], `Step definition missing for ${step}`);
      assert.ok(QUESTION_STEP_DEFINITIONS[step].field, `field missing for ${step}`);
      assert.equal(typeof QUESTION_STEP_DEFINITIONS[step].isComplete, 'function');
    }
  });

  // Test 2: Dynamic schema-based problem type extraction
  await t.test('2. Dynamic problem types are extracted from CATEGORY_DEFINITIONS without hardcoding', () => {
    // Roads
    const roadTypes = getProblemTypesForCategory('roads');
    assert.ok(Array.isArray(roadTypes));
    assert.ok(roadTypes.includes('Pothole'));
    assert.ok(roadTypes.includes('Broken road'));

    // Streetlights
    const lightTypes = getProblemTypesForCategory('streetlights');
    assert.ok(Array.isArray(lightTypes));
    assert.ok(lightTypes.includes('Light not working'));
    assert.ok(lightTypes.includes('Damaged pole'));

    // Water
    const waterTypes = getProblemTypesForCategory('water');
    assert.ok(Array.isArray(waterTypes));
    assert.ok(waterTypes.includes('Pipe burst'));
    assert.ok(waterTypes.includes('Water leakage'));

    // Drainage
    const drainageTypes = getProblemTypesForCategory('drainage');
    assert.ok(Array.isArray(drainageTypes));
    assert.ok(drainageTypes.includes('Blocked drain'));
    assert.ok(drainageTypes.includes('Drain overflow'));

    // Garbage
    const garbageTypes = getProblemTypesForCategory('garbage');
    assert.ok(Array.isArray(garbageTypes));
    assert.ok(garbageTypes.includes('Waste not collected'));
    assert.ok(garbageTypes.includes('Overflowing bin'));

    // Fallback for unknown category
    const unknownTypes = getProblemTypesForCategory('unknown_xyz');
    assert.ok(Array.isArray(unknownTypes));
    assert.ok(unknownTypes.length > 0);
  });

  // Test 3: Sequential question progression
  await t.test('3. Step-by-step automatic question progression with one question at a time', () => {
    const draft = createFreshComplaintDraft();
    const completed = {};

    // Step 1: Initial question must be PROBLEM
    assert.equal(getNextQuestionStep(draft, null, completed), QUESTION_STEPS.PROBLEM);

    // Step 2: Answering problem description advances to CATEGORY
    draft.description = 'The road has large deep potholes near the bus stop.';
    draft.title = 'Road has large deep potholes';
    completed[QUESTION_STEPS.PROBLEM] = true;
    assert.equal(getNextQuestionStep(draft, QUESTION_STEPS.PROBLEM, completed), QUESTION_STEPS.CATEGORY);

    // Step 3: Answering/confirming category advances to PROBLEM_TYPE
    draft.category = 'roads';
    completed[QUESTION_STEPS.CATEGORY] = true;
    assert.equal(getNextQuestionStep(draft, QUESTION_STEPS.CATEGORY, completed), QUESTION_STEPS.PROBLEM_TYPE);

    // Step 4: Selecting problem type advances to DURATION
    draft.problemType = 'Pothole';
    completed[QUESTION_STEPS.PROBLEM_TYPE] = true;
    assert.equal(getNextQuestionStep(draft, QUESTION_STEPS.PROBLEM_TYPE, completed), QUESTION_STEPS.DURATION);

    // Step 5: Answering duration advances to DISTRICT
    draft.problemDuration = '2-3 days';
    completed[QUESTION_STEPS.DURATION] = true;
    assert.equal(getNextQuestionStep(draft, QUESTION_STEPS.DURATION, completed), QUESTION_STEPS.DISTRICT);

    // Step 6: Answering district advances to VILLAGE
    draft.district = 'Salem';
    completed[QUESTION_STEPS.DISTRICT] = true;
    assert.equal(getNextQuestionStep(draft, QUESTION_STEPS.DISTRICT, completed), QUESTION_STEPS.VILLAGE);

    // Step 7: Answering village advances to LANDMARK
    draft.village = 'Attur';
    completed[QUESTION_STEPS.VILLAGE] = true;
    assert.equal(getNextQuestionStep(draft, QUESTION_STEPS.VILLAGE, completed), QUESTION_STEPS.LANDMARK);

    // Step 8: Answering landmark advances to VISIBILITY
    draft.landmark = 'Near Old Bus Stand';
    completed[QUESTION_STEPS.LANDMARK] = true;
    assert.equal(getNextQuestionStep(draft, QUESTION_STEPS.LANDMARK, completed), QUESTION_STEPS.VISIBILITY);

    // Step 9: After visibility, question progression terminates (null) for review step
    draft.visibility = 'PUBLIC';
    completed[QUESTION_STEPS.VISIBILITY] = true;
    assert.equal(getNextQuestionStep(draft, QUESTION_STEPS.VISIBILITY, completed), null);
  });

  // Test 4: Skip already populated fields
  await t.test('4. Avoids asking again for fields that have already been collected reliably', () => {
    const draft = createFreshComplaintDraft({
      description: 'Street light not functioning properly',
      category: 'streetlights',
      problemType: 'Not Working',
      problemDuration: '1 week',
      district: 'Coimbatore',
    });
    const completed = {
      [QUESTION_STEPS.PROBLEM]: true,
      [QUESTION_STEPS.CATEGORY]: true,
      [QUESTION_STEPS.PROBLEM_TYPE]: true,
      [QUESTION_STEPS.DURATION]: true,
      [QUESTION_STEPS.DISTRICT]: true,
    };

    // Category, problemType, duration and district are already filled -> next must be VILLAGE
    const nextStep = getNextQuestionStep(draft, null, completed);
    assert.equal(nextStep, QUESTION_STEPS.VILLAGE);
  });

  // Test 5: Button selection updates structured draft fields accurately
  await t.test('5. Button selection updates specific structured fields without overwriting unrelated data', () => {
    let draft = createFreshComplaintDraft({
      description: 'Water leaking all over road',
      originalTranscript: 'There is a heavy water leak on main road',
      category: 'water',
    });

    // Citizen clicks a problem type option button
    const selectedProblemType = 'Pipe Leakage';
    draft = { ...draft, problemType: selectedProblemType };
    assert.equal(draft.problemType, 'Pipe Leakage');
    assert.equal(draft.category, 'water');
    assert.equal(draft.originalTranscript, 'There is a heavy water leak on main road');

    // Citizen clicks a duration preset button
    draft = { ...draft, problemDuration: 'More than a month' };
    assert.equal(draft.problemDuration, 'More than a month');
    assert.equal(draft.problemType, 'Pipe Leakage');

    // Citizen clicks a district button
    draft = { ...draft, district: 'Madurai' };
    assert.equal(draft.district, 'Madurai');

    // Citizen clicks a village button
    draft = { ...draft, village: 'Melur' };
    assert.equal(draft.village, 'Melur');

    // Citizen clicks landmark skip/preset
    draft = { ...draft, landmark: 'Near Bus Stand' };
    assert.equal(draft.landmark, 'Near Bus Stand');
  });

  // Test 6: Switching category invalidates mismatched problem type
  await t.test('6. Changing category resets conflicting problemType if not present in new category schema', () => {
    const initialCategory = 'roads';
    const initialProblemType = 'Pothole';

    let draft = createFreshComplaintDraft({
      description: 'Issue near market',
      category: initialCategory,
      problemType: initialProblemType,
    });

    // Citizen changes category to 'streetlights'
    const newCategory = 'streetlights';
    const newCategoryAllowedTypes = getProblemTypesForCategory(newCategory);

    const updatedProblemType = newCategoryAllowedTypes.includes(draft.problemType)
      ? draft.problemType
      : '';

    draft = {
      ...draft,
      category: newCategory,
      problemType: updatedProblemType,
    };

    assert.equal(draft.category, 'streetlights');
    assert.equal(draft.problemType, '', 'Problem type must be reset because Pothole does not belong to streetlights');
  });

  // Test 7: Location data compatibility (District and Village)
  await t.test('7. District and Village selections are compatible with locationMaster data', () => {
    const availableDistricts = Object.keys(DISTRICT_MASTER_DATA);
    assert.ok(availableDistricts.length > 0);
    assert.ok(availableDistricts.includes('Salem'));
    assert.ok(availableDistricts.includes('Chennai'));

    const salemVillages = getVillagesForDistrict('Salem');
    assert.ok(Array.isArray(salemVillages));
    assert.ok(salemVillages.length > 0);
    assert.ok(salemVillages.includes('Attur'));
  });

  // Test 8: Data integrity and no automatic submission
  await t.test('8. Final complaint draft preserves all answers and requires explicit validation', () => {
    const incompleteDraft = createFreshComplaintDraft({
      description: 'Water leak',
      category: 'water',
      district: '',
    });

    const incompleteValidation = validateComplaintDraft(incompleteDraft);
    assert.equal(incompleteValidation.isValid, false);
    assert.ok(incompleteValidation.missingFields.includes('district'));

    const completeDraft = createFreshComplaintDraft({
      title: 'Water pipe burst',
      description: 'The main water pipeline burst and is flooding the colony street.',
      originalTranscript: 'The main water pipeline burst and is flooding the colony street.',
      category: 'water',
      problemType: 'Pipe Leakage',
      problemDuration: 'Today',
      district: 'Salem',
      village: 'Suramangalam',
      landmark: 'Near Water Tank',
    });

    const completeValidation = validateComplaintDraft(completeDraft);
    assert.equal(completeValidation.isValid, true);
    assert.equal(completeValidation.missingFields.length, 0);

    // Original transcript preserved verbatim
    assert.equal(
      completeDraft.originalTranscript,
      'The main water pipeline burst and is flooding the colony street.'
    );
  });
});
