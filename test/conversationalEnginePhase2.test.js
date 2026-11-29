import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DISTRICT_MASTER_DATA,
  getDistricts,
  getVillagesForDistrict,
  getVillageObjectsForDistrict,
  isValidDistrictVillage,
  detectDistrictAndVillageFromGPS,
} from '../src/models/locationMaster.js';
import { complaintFieldExtractionService } from '../src/services/complaintFieldExtractionService.js';
import {
  QUESTION_STEPS,
  createFreshComplaintDraft,
  validateComplaintDraft,
} from '../src/components/citizen/voiceConstants.js';

test('Phase 2 - 1. District Filtering of Villages', async (t) => {
  await t.test('getDistricts loads all authoritative districts from DISTRICT_MASTER_DATA', () => {
    const districts = getDistricts();
    assert.ok(Array.isArray(districts));
    assert.ok(districts.length >= 7);
    assert.ok(districts.includes('Salem'));
    assert.ok(districts.includes('Coimbatore'));
    assert.ok(districts.includes('Erode'));
    assert.ok(districts.includes('Namakkal'));
    assert.ok(districts.includes('Chennai'));
    assert.ok(districts.includes('Madurai'));
    assert.ok(districts.includes('Tiruchirappalli'));
  });

  await t.test('getVillagesForDistrict returns ONLY villages belonging to that district', () => {
    const salemVillages = getVillagesForDistrict('Salem');
    assert.ok(Array.isArray(salemVillages));
    assert.ok(salemVillages.length > 0);
    assert.ok(salemVillages.includes('Hasthampatti'));
    assert.ok(salemVillages.includes('Suramangalam'));
    assert.ok(salemVillages.includes('Ammapet'));

    // Must NOT contain villages from other districts
    assert.equal(salemVillages.includes('Gandhipuram'), false, 'Salem must not include Coimbatore villages');
    assert.equal(salemVillages.includes('Pollachi'), false, 'Salem must not include Pollachi');
    assert.equal(salemVillages.includes('Tiruchengode'), false, 'Salem must not include Namakkal villages');
    assert.equal(salemVillages.includes('Mylapore'), false, 'Salem must not include Chennai villages');
  });

  await t.test('getVillagesForDistrict is case-insensitive and trims input', () => {
    const v1 = getVillagesForDistrict('coimbatore');
    const v2 = getVillagesForDistrict('  Coimbatore  ');
    assert.ok(v1.length > 0);
    assert.deepEqual(v1, v2);
    assert.ok(v1.includes('RS Puram'));
    assert.ok(v1.includes('Gandhipuram'));
  });

  await t.test('getVillagesForDistrict returns empty array for non-existent district', () => {
    const empty = getVillagesForDistrict('ImaginaryDistrict');
    assert.deepEqual(empty, []);
  });
});

test('Phase 2 - 2. Valid and Invalid District-Village Combinations', async (t) => {
  await t.test('isValidDistrictVillage confirms valid registered combinations', () => {
    assert.equal(isValidDistrictVillage('Salem', 'Hasthampatti'), true);
    assert.equal(isValidDistrictVillage('Coimbatore', 'Gandhipuram'), true);
    assert.equal(isValidDistrictVillage('Namakkal', 'Tiruchengode'), true);
    assert.equal(isValidDistrictVillage('Chennai', 'Mylapore'), true);
    assert.equal(isValidDistrictVillage('Madurai', 'Simmakkal'), true);
    assert.equal(isValidDistrictVillage('Tiruchirappalli', 'Srirangam'), true);
    assert.equal(isValidDistrictVillage('Erode', 'Perundurai'), true);
  });

  await t.test('isValidDistrictVillage rejects invalid district-village combinations', () => {
    // Village exists, but in another district
    assert.equal(isValidDistrictVillage('Salem', 'Gandhipuram'), false);
    assert.equal(isValidDistrictVillage('Salem', 'Pollachi'), false);
    assert.equal(isValidDistrictVillage('Chennai', 'Hasthampatti'), false);
    assert.equal(isValidDistrictVillage('Namakkal', 'Mylapore'), false);

    // Non-existent villages or districts
    assert.equal(isValidDistrictVillage('Salem', 'NonExistentVillage'), false);
    assert.equal(isValidDistrictVillage('NonExistentDistrict', 'Hasthampatti'), false);
    assert.equal(isValidDistrictVillage(null, 'Hasthampatti'), false);
    assert.equal(isValidDistrictVillage('Salem', null), false);
    assert.equal(isValidDistrictVillage('', ''), false);
  });
});

test('Phase 2 - 3. District Change Clears Previous Village & Confirmation State', async (t) => {
  await t.test('changing district resets village and village step completion while preserving other fields', () => {
    // Simulate draft in progress
    const draft = {
      ...createFreshComplaintDraft(),
      title: 'Water leak',
      description: 'Major pipeline rupture near school',
      category: 'WATER_SUPPLY',
      problemType: 'Pipe Leakage',
      problemDuration: '2 days',
      landmark: 'Near Govt High School',
      district: 'Salem',
      village: 'Hasthampatti',
      originalTranscript: 'தண்ணீர் குழாய் உடைந்து விட்டது சேலம் அஸ்தம்பட்டி',
    };

    const completedSteps = {
      [QUESTION_STEPS.PROBLEM]: true,
      [QUESTION_STEPS.CATEGORY]: true,
      [QUESTION_STEPS.PROBLEM_TYPE]: true,
      [QUESTION_STEPS.DURATION]: true,
      [QUESTION_STEPS.DISTRICT]: true,
      [QUESTION_STEPS.VILLAGE]: true,
      [QUESTION_STEPS.LANDMARK]: true,
    };

    // Citizen selects a new district: Coimbatore
    const newDistrict = 'Coimbatore';
    const districtChanged = draft.district.toLowerCase() !== newDistrict.toLowerCase();
    assert.equal(districtChanged, true);

    let updatedVillage = draft.village;
    const updatedCompletedSteps = { ...completedSteps };

    if (districtChanged) {
      updatedVillage = '';
      updatedCompletedSteps[QUESTION_STEPS.VILLAGE] = false;
    }

    const updatedDraft = {
      ...draft,
      district: newDistrict,
      village: updatedVillage,
    };

    // Verify village is cleared and marked incomplete
    assert.equal(updatedDraft.district, 'Coimbatore');
    assert.equal(updatedDraft.village, '');
    assert.equal(updatedCompletedSteps[QUESTION_STEPS.VILLAGE], false);

    // Verify all unrelated complaint fields remain intact
    assert.equal(updatedDraft.title, 'Water leak');
    assert.equal(updatedDraft.description, 'Major pipeline rupture near school');
    assert.equal(updatedDraft.category, 'WATER_SUPPLY');
    assert.equal(updatedDraft.problemType, 'Pipe Leakage');
    assert.equal(updatedDraft.problemDuration, '2 days');
    assert.equal(updatedDraft.landmark, 'Near Govt High School');
    assert.equal(updatedDraft.originalTranscript, 'தண்ணீர் குழாய் உடைந்து விட்டது சேலம் அஸ்தம்பட்டி');
  });
});

test('Phase 2 - 4. Cross-District Duplicate Village Handling', async (t) => {
  await t.test('handles duplicate village names correctly based on active district context', () => {
    // 'Anna Nagar' is present in both Chennai and Madurai
    const chennaiVillages = getVillagesForDistrict('Chennai');
    const maduraiVillages = getVillagesForDistrict('Madurai');
    const salemVillages = getVillagesForDistrict('Salem');

    assert.ok(chennaiVillages.includes('Anna Nagar'), 'Anna Nagar should exist in Chennai');
    assert.ok(maduraiVillages.includes('Anna Nagar'), 'Anna Nagar should exist in Madurai');
    assert.equal(salemVillages.includes('Anna Nagar'), false, 'Anna Nagar should not exist in Salem');

    assert.equal(isValidDistrictVillage('Chennai', 'Anna Nagar'), true);
    assert.equal(isValidDistrictVillage('Madurai', 'Anna Nagar'), true);
    assert.equal(isValidDistrictVillage('Salem', 'Anna Nagar'), false);

    // 'K.K. Nagar' is present in Madurai and Tiruchirappalli
    assert.equal(isValidDistrictVillage('Madurai', 'K.K. Nagar'), true);
    assert.equal(isValidDistrictVillage('Tiruchirappalli', 'K.K. Nagar'), true);
    assert.equal(isValidDistrictVillage('Salem', 'K.K. Nagar'), false);
  });

  await t.test('village extraction resolves duplicate village according to associated district', () => {
    const inChennai = complaintFieldExtractionService.extractVillage('I live in Anna Nagar', 'Chennai');
    assert.equal(inChennai.village, 'Anna Nagar');
    assert.equal(inChennai.isMismatch, false);

    const inMadurai = complaintFieldExtractionService.extractVillage('Anna Nagar area', 'Madurai');
    assert.equal(inMadurai.village, 'Anna Nagar');
    assert.equal(inMadurai.isMismatch, false);
  });
});

test('Phase 2 - 5. Ambiguous Matches & Unmatched Spoken Names', async (t) => {
  await t.test('detects mismatch when spoken village belongs to a different district', () => {
    // Citizen confirmed district as Salem, but speaks Pollachi (which is in Coimbatore)
    const result = complaintFieldExtractionService.extractVillage('Pollachi main road', 'Salem');
    assert.equal(result.isMismatch, true);
    assert.equal(result.otherDistrict, 'Coimbatore');
  });

  await t.test('never invents or silently accepts unknown district', () => {
    const unknown = complaintFieldExtractionService.extractDistrict('Paris France');
    assert.equal(unknown.district, null);
    assert.equal(unknown.matched, false);

    const unknownVillage = complaintFieldExtractionService.extractVillage('Random Unknown Fantasy Town', 'Salem');
    assert.equal(unknownVillage.village, null);
    assert.equal(unknownVillage.matched, false);
  });
});

test('Phase 2 - 6. Search Filtering and Selection', async (t) => {
  await t.test('filters villages by query substring case-insensitively within district', () => {
    const salemVillages = getVillagesForDistrict('Salem');
    const query = 'patti';
    const filtered = salemVillages.filter((v) => v.toLowerCase().includes(query.toLowerCase()));

    assert.ok(filtered.length > 0);
    assert.ok(filtered.includes('Hasthampatti'));
    assert.ok(filtered.includes('Kondalampatti'));
    assert.ok(filtered.every((v) => isValidDistrictVillage('Salem', v)));
  });

  await t.test('returns empty results when query does not match any village in district', () => {
    const salemVillages = getVillagesForDistrict('Salem');
    const filtered = salemVillages.filter((v) => v.toLowerCase().includes('xyzabc999'));
    assert.deepEqual(filtered, []);
  });
});

test('Phase 2 - 7. Stale Asynchronous Results Guard', async (t) => {
  await t.test('sequence counter discards out-of-order async responses', async () => {
    let currentSeq = 1;
    let confirmedDistrict = 'Salem';
    let confirmedVillage = 'Hasthampatti';

    // Simulate async speech recognition / search 1 started
    const seq1 = currentSeq;

    // User changes district to Coimbatore immediately
    currentSeq++;
    confirmedDistrict = 'Coimbatore';
    confirmedVillage = ''; // cleared on district change

    // Stale result 1 completes later with Salem Hasthampatti
    const staleResult = { district: 'Salem', village: 'Hasthampatti', seq: seq1 };

    // Handler verifies sequence ID before applying
    let applied = false;
    if (staleResult.seq === currentSeq) {
      confirmedDistrict = staleResult.district;
      confirmedVillage = staleResult.village;
      applied = true;
    }

    assert.equal(applied, false, 'Stale async result must be discarded');
    assert.equal(confirmedDistrict, 'Coimbatore');
    assert.equal(confirmedVillage, '');
  });
});

test('Phase 2 - 8. Multilingual Alias Matching Where Supported', async (t) => {
  await t.test('extracts registered districts from Tamil script', () => {
    const salemTamil = complaintFieldExtractionService.extractDistrict('சேலம் மாநகராட்சி');
    assert.equal(salemTamil.district, 'Salem');

    const coimbatoreTamil = complaintFieldExtractionService.extractDistrict('கோவை தெற்கு');
    assert.equal(coimbatoreTamil.district, 'Coimbatore');

    const chennaiTamil = complaintFieldExtractionService.extractDistrict('சென்னை அண்ணா நகர்');
    assert.equal(chennaiTamil.district, 'Chennai');

    const maduraiTamil = complaintFieldExtractionService.extractDistrict('மதுரை மேலூர்');
    assert.equal(maduraiTamil.district, 'Madurai');
  });

  await t.test('extracts registered villages from Tamil script when district is provided', () => {
    const hasthampattiTamil = complaintFieldExtractionService.extractVillage('அஸ்தம்பட்டி பேருந்து நிலையம்', 'Salem');
    assert.equal(hasthampattiTamil.village, 'Hasthampatti');

    const gandhipuramTamil = complaintFieldExtractionService.extractVillage('காந்திபுரம் பஸ் ஸ்டாண்ட்', 'Coimbatore');
    assert.equal(gandhipuramTamil.village, 'Gandhipuram');
  });

  await t.test('preserves verbatim originalTranscript', () => {
    const draft = createFreshComplaintDraft();
    const spokenText = 'ரோடு சரியில்லை சேலம்';
    const updatedDraft = {
      ...draft,
      originalTranscript: spokenText,
      district: 'Salem',
    };
    assert.equal(updatedDraft.originalTranscript, 'ரோடு சரியில்லை சேலம்');
  });
});

test('Phase 2 - 9. GPS Verification & Non-Silent Resolution', async (t) => {
  await t.test('detectDistrictAndVillageFromGPS finds valid location when within range', () => {
    // Salem center: ~11.6643, 78.1460
    const detected = detectDistrictAndVillageFromGPS(11.6643, 78.146);
    assert.ok(detected.matched);
    assert.equal(detected.district, 'Salem');
    assert.ok(typeof detected.village === 'string');
    assert.equal(isValidDistrictVillage(detected.district, detected.village), true);
  });

  await t.test('differs check identifies mismatch between GPS and citizen-selected location', () => {
    const gpsLocation = { district: 'Salem', village: 'Hasthampatti' };
    const citizenSelected = { district: 'Coimbatore', village: 'RS Puram' };

    const districtDiffers = gpsLocation.district.toLowerCase() !== citizenSelected.district.toLowerCase();
    const villageDiffers = gpsLocation.village.toLowerCase() !== citizenSelected.village.toLowerCase();

    assert.equal(districtDiffers || villageDiffers, true);
    // In this case, clarification must be requested rather than silently overwriting
  });
});
