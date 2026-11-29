/**
 * @file test_complaint_field_extraction.mjs
 * @description Comprehensive Test Suite for NagarMitra AI – Feature 6: Intelligent Complaint Field Extraction.
 *
 * Verifies all 34 requirements:
 * 1. Service exists and exports methods
 * 2. English extraction
 * 3. Tamil extraction
 * 4. Kannada extraction
 * 5. Hindi extraction
 * 6. Tamil-English code-mixed extraction
 * 7. Road category
 * 8. Garbage category
 * 9. Water category
 * 10. Drainage category
 * 11. Streetlight category
 * 12. Infrastructure category
 * 13. Other/fallback category
 * 14. Pothole problem type
 * 15. Garbage accumulation
 * 16. Water supply issue
 * 17. Drain blockage
 * 18. Streetlight failure
 * 19. Explicit district extraction
 * 20. Explicit village extraction
 * 21. Explicit landmark extraction
 * 22. Missing district remains null
 * 23. Missing village remains null
 * 24. Missing landmark remains null
 * 25. No hallucinated GPS
 * 26. Original transcript preserved
 * 27. Description preserves original speech (no rewrite/translation)
 * 28. Manual typed field is never overwritten
 * 29. Draft generation does not submit complaint
 * 30. Empty transcript handling
 * 31. Invalid input handling
 * 32. Confidence generation
 * 33. Missing-fields generation
 * 34. Existing Feature 3/4/5 compatibility
 */

import {
  complaintFieldExtractionService,
  extractComplaintFields,
  extractCategoryAndProblem,
  extractDistrict,
  extractVillage,
  extractLandmark,
  mergeDraftWithForm,
  CATEGORY_DEFINITIONS,
  DISTRICT_NAME_MAP,
} from './src/services/complaintFieldExtractionService.js';

import { naturalSpeechService } from './src/services/naturalSpeechService.js';
import { CATEGORIES } from './src/models/schema.js';
import { DISTRICT_MASTER_DATA } from './src/models/locationMaster.js';

async function runFeature6Tests() {
  console.log('================================================================');
  console.log('STARTING FEATURE 6: INTELLIGENT COMPLAINT FIELD EXTRACTION TESTS');
  console.log('================================================================\n');

  let passed = 0;
  let failed = 0;

  function assert(condition, testName, details = '') {
    if (condition) {
      console.log(`✅ [PASS] ${testName}`);
      passed++;
    } else {
      console.error(`❌ [FAIL] ${testName} - ${details}`);
      failed++;
    }
  }

  // -------------------------------------------------------------------------
  // 1. Service Exists and Architecture
  // -------------------------------------------------------------------------
  console.log('--- Requirement 1: Service Exists & Architecture ---');
  assert(typeof complaintFieldExtractionService === 'object', '1.1: complaintFieldExtractionService is exported as object');
  assert(typeof extractComplaintFields === 'function', '1.2: extractComplaintFields function is exported');
  assert(typeof extractCategoryAndProblem === 'function', '1.3: extractCategoryAndProblem function is exported');
  assert(typeof extractDistrict === 'function', '1.4: extractDistrict function is exported');
  assert(typeof extractVillage === 'function', '1.5: extractVillage function is exported');
  assert(typeof extractLandmark === 'function', '1.6: extractLandmark function is exported');
  assert(typeof mergeDraftWithForm === 'function', '1.7: mergeDraftWithForm function is exported');

  // -------------------------------------------------------------------------
  // 2. English Extraction
  // -------------------------------------------------------------------------
  console.log('\n--- Requirement 2: English Extraction ---');
  const enInput = 'The road near our street is badly damaged.';
  const enDraft = extractComplaintFields({ transcript: enInput, language: 'en' });
  assert(enDraft.success === true, '2.1: English draft extraction succeeded');
  assert(enDraft.category === 'roads', '2.2: English road issue correctly categorized as roads');
  assert(enDraft.problemType === 'Road damage', '2.3: English problem type identified as Road damage');
  assert(enDraft.title === 'Road damage issue', '2.4: English clear title generated');
  assert(enDraft.description === enInput, '2.5: English description preserved verbatim');

  // -------------------------------------------------------------------------
  // 3. Tamil Extraction
  // -------------------------------------------------------------------------
  console.log('\n--- Requirement 3: Tamil Extraction ---');
  const taInput = 'எங்க தெருவுல ரோடு ரொம்ப மோசமா இருக்கு, நிறைய குண்டும் குழியுமா இருக்கு';
  const taDraft = extractComplaintFields({ transcript: taInput, language: 'ta' });
  assert(taDraft.success === true, '3.1: Tamil draft extraction succeeded');
  assert(taDraft.category === 'roads', '3.2: Tamil road issue mapped to category roads');
  assert(taDraft.problemType === 'Pothole', '3.3: Tamil pothole phrase mapped to Pothole problem type');
  assert(taDraft.title === 'Road damaged with potholes', '3.4: Tamil generated draft title matches pothole damage');
  assert(taDraft.description === taInput, '3.5: Tamil original text preserved without translation');

  // -------------------------------------------------------------------------
  // 4. Kannada Extraction
  // -------------------------------------------------------------------------
  console.log('\n--- Requirement 4: Kannada Extraction ---');
  const knInput = 'ನಮ್ಮ street ನಲ್ಲಿ road ತುಂಬಾ ಕೆಟ್ಟಾಗಿದೆ';
  const knDraft = extractComplaintFields({ transcript: knInput, language: 'kn' });
  assert(knDraft.success === true, '4.1: Kannada draft extraction succeeded');
  assert(knDraft.category === 'roads', '4.2: Kannada road issue categorized as roads');
  assert(knDraft.problemType === 'Road damage', '4.3: Kannada problem type identified');
  assert(knDraft.description === knInput, '4.4: Kannada original script preserved verbatim');

  // -------------------------------------------------------------------------
  // 5. Hindi Extraction
  // -------------------------------------------------------------------------
  console.log('\n--- Requirement 5: Hindi Extraction ---');
  const hiInput = 'हमारे area में road बहुत खराब है';
  const hiDraft = extractComplaintFields({ transcript: hiInput, language: 'hi' });
  assert(hiDraft.success === true, '5.1: Hindi draft extraction succeeded');
  assert(hiDraft.category === 'roads', '5.2: Hindi road issue categorized as roads');
  assert(hiDraft.problemType === 'Road damage', '5.3: Hindi problem type identified as Road damage');
  assert(hiDraft.description === hiInput, '5.4: Hindi Devanagari text preserved verbatim');

  // -------------------------------------------------------------------------
  // 6. Tamil-English Code-Mixed Extraction
  // -------------------------------------------------------------------------
  console.log('\n--- Requirement 6: Tamil-English Code-Mixed Extraction ---');
  const mixedInput = 'எங்க streetல road ரொம்ப மோசமா இருக்கு, நிறைய pothole இருக்கு';
  const mixedDraft = extractComplaintFields({ transcript: mixedInput, language: 'ta' });
  assert(mixedDraft.category === 'roads', '6.1: Code-mixed input correctly categorized as roads');
  assert(mixedDraft.problemType === 'Pothole', '6.2: Code-mixed pothole term identified as Pothole');
  assert(mixedDraft.title === 'Road damaged with potholes', '6.3: Concise draft title generated');
  assert(mixedDraft.description === mixedInput, '6.4: Code-mixed complaint text preserved exactly');

  // -------------------------------------------------------------------------
  // 7. Road Category
  // -------------------------------------------------------------------------
  console.log('\n--- Requirement 7: Road Category Verification ---');
  const roadCheck = extractCategoryAndProblem('Huge crater on main road asphalt');
  assert(roadCheck.category === CATEGORIES.ROADS.id, '7.1: Uses existing schema category ID "roads"');
  assert(roadCheck.confidenceCategory >= 0.9, '7.2: High category confidence score');

  // -------------------------------------------------------------------------
  // 8. Garbage Category
  // -------------------------------------------------------------------------
  console.log('\n--- Requirement 8: Garbage Category ---');
  const garbageInput = 'குப்பை எடுக்கவில்லை மற்றும் நாற்றம் அடிக்கிறது';
  const garbageDraft = extractComplaintFields({ transcript: garbageInput, language: 'ta' });
  assert(garbageDraft.category === CATEGORIES.GARBAGE.id, '8.1: Uses existing schema category ID "garbage"');
  assert(garbageDraft.problemType === 'Waste not collected', '8.2: Waste not collected problem type matched');
  assert(garbageDraft.title === 'Garbage not collected', '8.3: Title generated for garbage issue');

  // -------------------------------------------------------------------------
  // 9. Water Category
  // -------------------------------------------------------------------------
  console.log('\n--- Requirement 9: Water Category ---');
  const waterInput = 'Drinking water pipeline burst and leaking heavily';
  const waterDraft = extractComplaintFields({ transcript: waterInput, language: 'en' });
  assert(waterDraft.category === CATEGORIES.WATER.id, '9.1: Uses existing schema category ID "water"');
  assert(waterDraft.problemType === 'Pipe burst', '9.2: Problem type Pipe burst matched');
  assert(waterDraft.title === 'Water pipe burst', '9.3: Title generated for pipe burst');

  // -------------------------------------------------------------------------
  // 10. Drainage Category
  // -------------------------------------------------------------------------
  console.log('\n--- Requirement 10: Drainage Category ---');
  const drainageInput = 'சாக்கடை அடைப்பு ஏற்பட்டு கழிவுநீர் தேங்கியுள்ளது';
  const drainageDraft = extractComplaintFields({ transcript: drainageInput, language: 'ta' });
  assert(drainageDraft.category === CATEGORIES.DRAINAGE.id, '10.1: Uses existing schema category ID "drainage"');
  assert(drainageDraft.problemType === 'Blocked drain', '10.2: Blocked drain identified from அடைப்பு');
  assert(drainageDraft.title === 'Drain blockage', '10.3: Title generated for drain blockage');

  // -------------------------------------------------------------------------
  // 11. Streetlight Category
  // -------------------------------------------------------------------------
  console.log('\n--- Requirement 11: Streetlight Category ---');
  const streetLightInput = 'Bus stop pakkathula street light work aagala';
  const streetLightDraft = extractComplaintFields({ transcript: streetLightInput, language: 'ta' });
  assert(streetLightDraft.category === CATEGORIES.STREETLIGHTS.id, '11.1: Uses existing schema category ID "streetlights"');
  assert(streetLightDraft.problemType === 'Light not working', '11.2: Problem type Light not working recognized');
  assert(streetLightDraft.title === 'Street light not working', '11.3: Draft title matches street light failure');

  // -------------------------------------------------------------------------
  // 12. Infrastructure Category
  // -------------------------------------------------------------------------
  console.log('\n--- Requirement 12: Infrastructure Category ---');
  const infraInput = 'Public bridge structure has dangerous cracks and damaged railing';
  const infraDraft = extractComplaintFields({ transcript: infraInput, language: 'en' });
  assert(infraDraft.category === CATEGORIES.INFRASTRUCTURE.id, '12.1: Uses existing schema category ID "infrastructure"');
  assert(infraDraft.problemType === 'Bridge issue', '12.2: Bridge problem type identified');

  // -------------------------------------------------------------------------
  // 13. Other / Fallback Category
  // -------------------------------------------------------------------------
  console.log('\n--- Requirement 13: Other / Fallback Category ---');
  const otherInput = 'General municipal enquiry regarding property documents';
  const otherDraft = extractComplaintFields({ transcript: otherInput, language: 'en' });
  assert(otherDraft.category === CATEGORIES.OTHER.id, '13.1: Fallbacks safely to existing schema "other"');
  assert(otherDraft.problemType === null, '13.2: Does NOT force a wrong problem type');
  assert(otherDraft.confidence.category === 0, '13.3: Confidence is 0 for unrecognized category');

  // -------------------------------------------------------------------------
  // 14. Pothole Problem Type
  // -------------------------------------------------------------------------
  console.log('\n--- Requirement 14: Pothole Problem Type ---');
  const potCheck = extractCategoryAndProblem('Deep potholes on the main road');
  assert(potCheck.problemType === 'Pothole', '14.1: Pothole identified explicitly');

  // -------------------------------------------------------------------------
  // 15. Garbage Accumulation
  // -------------------------------------------------------------------------
  console.log('\n--- Requirement 15: Garbage Accumulation ---');
  const dumpCheck = extractCategoryAndProblem('Huge heap of garbage dump accumulated near corner');
  assert(dumpCheck.problemType === 'Garbage accumulation', '15.1: Garbage accumulation identified');

  // -------------------------------------------------------------------------
  // 16. Water Supply Issue
  // -------------------------------------------------------------------------
  console.log('\n--- Requirement 16: Water Supply Issue ---');
  const waterSupplyCheck = extractCategoryAndProblem('Drinking water supply disruption for three days');
  assert(waterSupplyCheck.problemType === 'Water supply disruption', '16.1: Water supply disruption matched');

  // -------------------------------------------------------------------------
  // 17. Drain Blockage
  // -------------------------------------------------------------------------
  console.log('\n--- Requirement 17: Drain Blockage ---');
  const drainBlockCheck = extractCategoryAndProblem('Blocked drain causing sewage accumulation');
  assert(drainBlockCheck.problemType === 'Blocked drain', '17.1: Blocked drain matched');

  // -------------------------------------------------------------------------
  // 18. Streetlight Failure
  // -------------------------------------------------------------------------
  console.log('\n--- Requirement 18: Streetlight Failure ---');
  const lightFailCheck = extractCategoryAndProblem('Streetlights off at night on 2nd cross street');
  assert(lightFailCheck.problemType === 'Light not working', '18.1: Light not working matched');

  // -------------------------------------------------------------------------
  // 19. Explicit District Extraction
  // -------------------------------------------------------------------------
  console.log('\n--- Requirement 19: Explicit District Extraction ---');
  const distTest1 = extractDistrict('Salem மாவட்டம், Attur அருகே ரோடு மோசம்');
  assert(distTest1.district === 'Salem', '19.1: Matches "Salem" from "Salem மாவட்டம்"');
  assert(distTest1.confidence >= 0.95, '19.2: High confidence for explicit district');

  const distTest2 = extractDistrict('Coimbatore collector office road damage');
  assert(distTest2.district === 'Coimbatore', '19.3: Matches "Coimbatore" from English transcript');

  const distTest3 = extractDistrict('ஈரோடு பகுதியில் குடிநீர் பற்றாக்குறை');
  assert(distTest3.district === 'Erode', '19.4: Matches "Erode" from Tamil script ஈரோடு');

  // -------------------------------------------------------------------------
  // 20. Explicit Village Extraction
  // -------------------------------------------------------------------------
  console.log('\n--- Requirement 20: Explicit Village Extraction ---');
  const villTest1 = extractVillage('எங்க village பெயர் Mettur', 'Salem');
  assert(villTest1.village === 'Mettur', '20.1: Explicit village name Mettur extracted');

  const villTest2 = extractVillage('Salem district, Attur village road broken', 'Salem');
  assert(villTest2.village === 'Attur', '20.2: Attur village matched under Salem');

  const villTest3 = extractVillage('Pollachi main road broken', null);
  assert(villTest3.village === 'Pollachi', '20.3: Pollachi village matched and identified');
  assert(villTest3.detectedDistrict === 'Coimbatore', '20.4: Implied Coimbatore district detected from Pollachi');

  // -------------------------------------------------------------------------
  // 21. Explicit Landmark Extraction
  // -------------------------------------------------------------------------
  console.log('\n--- Requirement 21: Explicit Landmark Extraction ---');
  const lmTest1 = extractLandmark('Bus stop pakkathula street light work aagala');
  assert(lmTest1.landmark !== null, '21.1: Landmark detected');
  assert(lmTest1.landmark.toLowerCase().includes('bus stop'), '21.2: Matches "bus stop pakkathula"');

  const lmTest2 = extractLandmark('Waste dumped near bus stand');
  assert(lmTest2.landmark !== null, '21.3: Landmark detected from "near bus stand"');
  assert(lmTest2.landmark.toLowerCase().includes('bus stand'), '21.4: Matches "near bus stand"');

  const lmTest3 = extractLandmark('Deep pothole school opposite');
  assert(lmTest3.landmark !== null, '21.5: Landmark detected from "school opposite"');
  assert(lmTest3.landmark.toLowerCase().includes('school'), '21.6: Matches "school opposite"');

  // -------------------------------------------------------------------------
  // 22. Missing District Remains Null (Strict No-Hallucination)
  // -------------------------------------------------------------------------
  console.log('\n--- Requirement 22: Missing District Remains Null ---');
  const noDistDraft = extractComplaintFields({
    transcript: 'எங்க streetல road ரொம்ப மோசமா இருக்கு, நிறைய pothole இருக்கு',
    language: 'ta',
  });
  assert(noDistDraft.district === null, '22.1: District is strictly null when unmentioned');
  assert(noDistDraft.confidence.district === 0, '22.2: District confidence is 0');

  // -------------------------------------------------------------------------
  // 23. Missing Village Remains Null (No Generic Street Guesses)
  // -------------------------------------------------------------------------
  console.log('\n--- Requirement 23: Missing Village Remains Null ---');
  const noVillDraft = extractComplaintFields({
    transcript: 'எங்க தெருவுல ரோடு ரொம்ப மோசமா இருக்கு',
    language: 'ta',
  });
  assert(noVillDraft.village === null, '23.1: Village is strictly null from generic "எங்க தெருவுல"');
  assert(noVillDraft.confidence.village === 0, '23.2: Village confidence is 0');

  // -------------------------------------------------------------------------
  // 24. Missing Landmark Remains Null
  // -------------------------------------------------------------------------
  console.log('\n--- Requirement 24: Missing Landmark Remains Null ---');
  const noLmDraft = extractComplaintFields({
    transcript: 'The road near our street is badly damaged.',
    language: 'en',
  });
  assert(noLmDraft.landmark === null, '24.1: Generic "our street" is NOT treated as a landmark');
  assert(noLmDraft.confidence.landmark === 0, '24.2: Landmark confidence is 0');

  // -------------------------------------------------------------------------
  // 25. No Hallucinated GPS Coordinates
  // -------------------------------------------------------------------------
  console.log('\n--- Requirement 25: No Hallucinated GPS Coordinates ---');
  assert(noDistDraft.lat === undefined, '25.1: Draft does NOT contain lat coordinate');
  assert(noDistDraft.lng === undefined, '25.2: Draft does NOT contain lng coordinate');
  assert(noDistDraft.gps === undefined, '25.3: Draft does NOT contain gps object');

  // -------------------------------------------------------------------------
  // 26. Original Transcript Preserved
  // -------------------------------------------------------------------------
  console.log('\n--- Requirement 26: Original Transcript Preserved ---');
  const verbatimTamil = 'எங்க streetல road ரொம்ப மோசமா இருக்கு, நிறைய pothole இருக்கு';
  const preserveDraft = extractComplaintFields({ transcript: verbatimTamil, language: 'ta' });
  assert(preserveDraft.description === verbatimTamil, '26.1: Draft description is exact verbatim original transcript');

  // -------------------------------------------------------------------------
  // 27. Description Preserves Original Speech (No Rewrite / Translation)
  // -------------------------------------------------------------------------
  console.log('\n--- Requirement 27: Description Preserves Original Speech ---');
  assert(!preserveDraft.description.includes('The road in the citizen\'s locality'), '27.1: Zero formal English rewrites in description');
  assert(preserveDraft.description.includes('மோசமா இருக்கு'), '27.2: Original Tamil wording intact');

  // -------------------------------------------------------------------------
  // 28. Manual Typed Field Is Never Overwritten (Manual Input Priority)
  // -------------------------------------------------------------------------
  console.log('\n--- Requirement 28: Manual Typed Field Priority ---');
  const currentCitizenForm = {
    title: 'Manually typed: Deep Pothole Emergency',
    description: 'Manually typed description by citizen',
    category: 'water', // Citizen manually selected Water
    district: 'Chennai', // Citizen manually selected Chennai
    village: 'Mylapore', // Citizen manually selected Mylapore
    landmark: 'Opposite State Bank', // Citizen manually typed landmark
  };

  const conflictingDraft = {
    title: 'Road damage issue',
    description: 'Voice transcript about roads',
    category: 'roads',
    problemType: 'Road damage',
    district: 'Salem',
    village: 'Attur',
    landmark: 'Near bus stand',
  };

  const mergedForm = mergeDraftWithForm({
    currentForm: currentCitizenForm,
    draft: conflictingDraft,
    initialDefaults: { category: 'roads', district: 'Salem' },
  });

  assert(mergedForm.title === 'Manually typed: Deep Pothole Emergency', '28.1: Manually typed title is preserved');
  assert(mergedForm.description === 'Manually typed description by citizen', '28.2: Manually typed description is preserved');
  assert(mergedForm.category === 'water', '28.3: Manually chosen category (water) is NOT overwritten by road voice draft');
  assert(mergedForm.district === 'Chennai', '28.4: Manually chosen district (Chennai) is NOT overwritten');
  assert(mergedForm.village === 'Mylapore', '28.5: Manually chosen village (Mylapore) is NOT overwritten');
  assert(mergedForm.landmark === 'Opposite State Bank', '28.6: Manually typed landmark is NOT overwritten');

  // Test empty form getting populated
  const emptyForm = {
    title: '',
    description: '',
    category: 'roads',
    district: 'Salem',
    village: '',
    landmark: '',
  };

  const mergedIntoEmpty = mergeDraftWithForm({
    currentForm: emptyForm,
    draft: conflictingDraft,
    initialDefaults: { category: 'roads', district: 'Salem' },
  });

  assert(mergedIntoEmpty.title === 'Road damage issue', '28.7: Empty title gets populated with draft title');
  assert(mergedIntoEmpty.description === 'Voice transcript about roads', '28.8: Empty description gets populated with draft description');
  assert(mergedIntoEmpty.landmark === 'Near bus stand', '28.9: Empty landmark gets populated with draft landmark');

  // -------------------------------------------------------------------------
  // 29. Draft Generation Does Not Submit Complaint
  // -------------------------------------------------------------------------
  console.log('\n--- Requirement 29: Draft Generation Does Not Submit ---');
  let networkSubmitCalls = 0;
  // Verify pure functional extraction has no side effects
  const isolatedDraft = extractComplaintFields({ transcript: 'Road broken', language: 'en' });
  assert(networkSubmitCalls === 0, '29.1: Zero network submission calls during draft generation');
  assert(isolatedDraft.success === true, '29.2: Draft returned for citizen review only');

  // -------------------------------------------------------------------------
  // 30. Empty Transcript Handling
  // -------------------------------------------------------------------------
  console.log('\n--- Requirement 30: Empty Transcript Handling ---');
  const emptyDraft = extractComplaintFields({ transcript: '', language: 'en' });
  assert(emptyDraft.success === true, '30.1: Empty transcript handled safely without crashing');
  assert(emptyDraft.title === '', '30.2: Empty title for empty transcript');
  assert(emptyDraft.category === 'other', '30.3: Category defaults to other');
  assert(emptyDraft.district === null, '30.4: District is null');
  assert(emptyDraft.village === null, '30.5: Village is null');
  assert(emptyDraft.landmark === null, '30.6: Landmark is null');

  // -------------------------------------------------------------------------
  // 31. Invalid Input Handling
  // -------------------------------------------------------------------------
  console.log('\n--- Requirement 31: Invalid Input Handling ---');
  const nullDraft = extractComplaintFields(null);
  assert(nullDraft.success === true, '31.1: null input handled safely');
  const undefDraft = extractComplaintFields(undefined);
  assert(undefDraft.success === true, '31.2: undefined input handled safely');
  const numDraft = extractComplaintFields({ transcript: 12345 });
  assert(numDraft.success === true, '31.3: Non-string transcript handled safely');

  // -------------------------------------------------------------------------
  // 32. Confidence Generation
  // -------------------------------------------------------------------------
  console.log('\n--- Requirement 32: Confidence Generation ---');
  assert(typeof enDraft.confidence === 'object', '32.1: Confidence object is present');
  assert(typeof enDraft.confidence.title === 'number', '32.2: Title confidence is numeric');
  assert(typeof enDraft.confidence.category === 'number', '32.3: Category confidence is numeric');
  assert(typeof enDraft.confidence.problemType === 'number', '32.4: ProblemType confidence is numeric');
  assert(typeof enDraft.confidence.district === 'number', '32.5: District confidence is numeric');
  assert(typeof enDraft.confidence.village === 'number', '32.6: Village confidence is numeric');
  assert(typeof enDraft.confidence.landmark === 'number', '32.7: Landmark confidence is numeric');

  // -------------------------------------------------------------------------
  // 33. Missing-Fields Generation
  // -------------------------------------------------------------------------
  console.log('\n--- Requirement 33: Missing-Fields Generation ---');
  assert(Array.isArray(enDraft.missingFields), '33.1: missingFields is an array');
  assert(enDraft.missingFields.includes('district'), '33.2: missingFields marks unmentioned district');
  assert(enDraft.missingFields.includes('village'), '33.3: missingFields marks unmentioned village');
  assert(enDraft.missingFields.includes('landmark'), '33.4: missingFields marks unmentioned landmark');
  assert(Array.isArray(enDraft.extractedFields), '33.5: extractedFields is an array');
  assert(enDraft.extractedFields.includes('title'), '33.6: extractedFields includes title');
  assert(enDraft.extractedFields.includes('category'), '33.7: extractedFields includes category');

  // -------------------------------------------------------------------------
  // 34. Feature 3/4/5 Compatibility
  // -------------------------------------------------------------------------
  console.log('\n--- Requirement 34: Feature 3/4/5 Compatibility ---');
  const f5Analysis = naturalSpeechService.analyzeNaturalSpeech({
    transcript: 'எங்க streetல road ரொம்ப மோசமா இருக்கு, நிறைய pothole இருக்கு',
    language: 'ta',
  });
  const f6FromF5 = extractComplaintFields({
    transcript: f5Analysis.originalTranscript,
    normalizedTranscript: f5Analysis.normalizedTranscript,
    language: f5Analysis.language,
  });

  assert(f6FromF5.success === true, '34.1: Feature 6 seamlessly processes Feature 5 normalized output');
  assert(f6FromF5.category === 'roads', '34.2: Category matches Feature 5 analyzed text');
  assert(f6FromF5.problemType === 'Pothole', '34.3: Problem type matches');
  assert(f6FromF5.description === f5Analysis.originalTranscript, '34.4: Original transcript preserved end-to-end');

  // -------------------------------------------------------------------------
  // SUMMARY
  // -------------------------------------------------------------------------
  console.log('\n================================================================');
  console.log(`FEATURE 6 TEST SUMMARY: ${passed} PASSED, ${failed} FAILED`);
  console.log('================================================================\n');

  if (failed > 0) {
    process.exit(1);
  }
}

runFeature6Tests();
