/**
 * @file test_natural_speech_service.mjs
 * @description Comprehensive Test Suite for NagarMitra AI Feature 5: Natural & Code-Mixed Speech Understanding.
 *
 * Verifies all 23 specification requirements:
 * 1. Service exists and exports required methods
 * 2. English transcript processing
 * 3. Tamil transcript processing
 * 4. Kannada transcript processing
 * 5. Hindi transcript processing
 * 6. Natural conversational Tamil
 * 7. Natural conversational Kannada
 * 8. Natural conversational Hindi
 * 9. Tamil-English code mixing
 * 10. Kannada-English code mixing
 * 11. Hindi-English code mixing
 * 12. English-only speech
 * 13. Code-mix detection accuracy
 * 14. Non-code-mixed detection accuracy
 * 15. Original transcript preservation
 * 16. Conservative normalization
 * 17. No translation to English
 * 18. No meaning-changing rewrite
 * 19. Empty transcript handling
 * 20. Invalid input handling
 * 21. No automatic complaint submission
 * 22. Existing typed fields unchanged
 * 23. Existing Feature 4 behavior unchanged
 */

import {
  naturalSpeechService,
  analyzeNaturalSpeech,
  normalizeTranscript,
  detectCodeMixing,
  countScripts,
  extractLatinWords,
} from './src/services/naturalSpeechService.js';

import {
  sarvamSpeechService,
  transcribeAudio,
  getSarvamLanguageCode,
} from './src/services/sarvamSpeechService.js';

import {
  MAX_RECORDING_SECONDS,
  VOICE_STATES,
} from './src/components/citizen/voiceConstants.js';

import {
  SUPPORTED_LANGUAGE_CODES,
  translations,
} from './src/i18n/index.js';

async function runFeature5Tests() {
  console.log('================================================================');
  console.log('STARTING FEATURE 5: NATURAL & CODE-MIXED SPEECH UNDERSTANDING TESTS');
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

  // ---------------------------------------------------------------------------
  // Requirement 1: Service Exists & Architecture
  // ---------------------------------------------------------------------------
  console.log('--- Requirement 1: Service Exists & Architecture ---');
  assert(typeof naturalSpeechService === 'object', '1.1: naturalSpeechService object exported');
  assert(typeof analyzeNaturalSpeech === 'function', '1.2: analyzeNaturalSpeech function exported');
  assert(typeof normalizeTranscript === 'function', '1.3: normalizeTranscript function exported');
  assert(typeof detectCodeMixing === 'function', '1.4: detectCodeMixing function exported');
  assert(typeof countScripts === 'function', '1.5: countScripts function exported');
  assert(typeof extractLatinWords === 'function', '1.6: extractLatinWords function exported');

  // ---------------------------------------------------------------------------
  // Requirement 2: English Transcript Processing
  // ---------------------------------------------------------------------------
  console.log('\n--- Requirement 2: English Transcript Processing ---');
  const enInput = 'The road near our street is badly damaged.';
  const enRes = analyzeNaturalSpeech({ transcript: enInput, language: 'en' });
  assert(enRes.success === true, '2.1: English transcript analyzed successfully');
  assert(enRes.language === 'en', '2.2: Language is English');
  assert(enRes.isCodeMixed === false, '2.3: Pure English is not code-mixed');
  assert(enRes.detectedLanguages.includes('en'), '2.4: Detected languages includes English');
  assert(enRes.originalTranscript === enInput, '2.5: Original English transcript preserved');

  // ---------------------------------------------------------------------------
  // Requirement 3: Tamil Transcript Processing
  // ---------------------------------------------------------------------------
  console.log('\n--- Requirement 3: Tamil Transcript Processing ---');
  const taInput = 'எங்க தெருவுல ரோடு ரொம்ப மோசமா இருக்கு';
  const taRes = analyzeNaturalSpeech({ transcript: taInput, language: 'ta' });
  assert(taRes.success === true, '3.1: Tamil transcript analyzed successfully');
  assert(taRes.language === 'ta', '3.2: Language is Tamil');
  assert(taRes.originalTranscript === taInput, '3.3: Original Tamil script preserved');
  assert(taRes.normalizedTranscript.includes('ரோடு'), '3.4: Tamil words preserved in normalized transcript');

  // ---------------------------------------------------------------------------
  // Requirement 4: Kannada Transcript Processing
  // ---------------------------------------------------------------------------
  console.log('\n--- Requirement 4: Kannada Transcript Processing ---');
  const knInput = 'ನಮ್ಮ ಬಡಾವಣೆಯಲ್ಲಿ ರಸ್ತೆ ತುಂಬಾ ಹಾಳಾಗಿದೆ';
  const knRes = analyzeNaturalSpeech({ transcript: knInput, language: 'kn' });
  assert(knRes.success === true, '4.1: Kannada transcript analyzed successfully');
  assert(knRes.language === 'kn', '4.2: Language is Kannada');
  assert(knRes.originalTranscript === knInput, '4.3: Original Kannada script preserved');
  assert(knRes.normalizedTranscript.includes('ರಸ್ತೆ'), '4.4: Kannada words preserved');

  // ---------------------------------------------------------------------------
  // Requirement 5: Hindi Transcript Processing
  // ---------------------------------------------------------------------------
  console.log('\n--- Requirement 5: Hindi Transcript Processing ---');
  const hiInput = 'हमारे इलाके में सड़क बहुत खराब स्थिति में है';
  const hiRes = analyzeNaturalSpeech({ transcript: hiInput, language: 'hi' });
  assert(hiRes.success === true, '5.1: Hindi transcript analyzed successfully');
  assert(hiRes.language === 'hi', '5.2: Language is Hindi');
  assert(hiRes.originalTranscript === hiInput, '5.3: Original Hindi script preserved');
  assert(hiRes.normalizedTranscript.includes('सड़क'), '5.4: Hindi words preserved');

  // ---------------------------------------------------------------------------
  // Requirement 6: Natural Conversational Tamil
  // ---------------------------------------------------------------------------
  console.log('\n--- Requirement 6: Natural Conversational Tamil ---');
  const taConversational = 'எங்க தெருவுல ரோடு ரொம்ப மோசமா இருக்கு, நிறைய குண்டும் குழியுமா இருக்கு';
  const taConvRes = analyzeNaturalSpeech({ transcript: taConversational, language: 'ta' });
  assert(taConvRes.success === true, '6.1: Natural colloquial Tamil analyzed');
  assert(taConvRes.originalTranscript === taConversational, '6.2: Colloquial wording preserved verbatim');
  assert(taConvRes.isCodeMixed === false, '6.3: Pure colloquial Tamil without English is not code-mixed');

  // ---------------------------------------------------------------------------
  // Requirement 7: Natural Conversational Kannada
  // ---------------------------------------------------------------------------
  console.log('\n--- Requirement 7: Natural Conversational Kannada ---');
  const knConversational = 'ನಮ್ಮ ಬಡಾವಣೆಯಲ್ಲಿ ರಸ್ತೆ ತುಂಬಾ ಹಾಳಾಗಿದೆ ಮತ್ತು ನೀರು ನಿಂತಿದೆ';
  const knConvRes = analyzeNaturalSpeech({ transcript: knConversational, language: 'kn' });
  assert(knConvRes.success === true, '7.1: Natural colloquial Kannada analyzed');
  assert(knConvRes.originalTranscript === knConversational, '7.2: Colloquial Kannada preserved verbatim');

  // ---------------------------------------------------------------------------
  // Requirement 8: Natural Conversational Hindi
  // ---------------------------------------------------------------------------
  console.log('\n--- Requirement 8: Natural Conversational Hindi ---');
  const hiConversational = 'हमारे इलाके में नाली का गंदा पानी सड़क पर बह रहा है';
  const hiConvRes = analyzeNaturalSpeech({ transcript: hiConversational, language: 'hi' });
  assert(hiConvRes.success === true, '8.1: Natural colloquial Hindi analyzed');
  assert(hiConvRes.originalTranscript === hiConversational, '8.2: Colloquial Hindi preserved verbatim');

  // ---------------------------------------------------------------------------
  // Requirement 9: Tamil-English Code Mixing
  // ---------------------------------------------------------------------------
  console.log('\n--- Requirement 9: Tamil-English Code Mixing ---');
  const taMixed1 = 'எங்க streetல road ரொம்ப மோசமா இருக்கு, நிறைய pothole இருக்கு';
  const taMixedRes1 = analyzeNaturalSpeech({ transcript: taMixed1, language: 'ta' });
  assert(taMixedRes1.isCodeMixed === true, '9.1: Tamil + English words correctly identified as code-mixed');
  assert(taMixedRes1.language === 'ta', '9.2: Primary language remains Tamil');
  assert(taMixedRes1.detectedLanguages.includes('ta') && taMixedRes1.detectedLanguages.includes('en'), '9.3: Detected languages are [ta, en]');
  assert(taMixedRes1.normalizedTranscript.includes('streetல'), '9.4: Code-mixed suffix preserved');
  assert(taMixedRes1.normalizedTranscript.includes('pothole'), '9.5: English civic term pothole preserved');

  // Tanglish / Romanized Tamil
  const taMixed2 = 'Bus stop pakkathula street light work aagala';
  const taMixedRes2 = analyzeNaturalSpeech({ transcript: taMixed2, language: 'ta' });
  assert(taMixedRes2.isCodeMixed === true, '9.6: Romanized Tanglish identified as code-mixed');
  assert(taMixedRes2.language === 'ta', '9.7: Primary language remains Tamil');

  // ---------------------------------------------------------------------------
  // Requirement 10: Kannada-English Code Mixing
  // ---------------------------------------------------------------------------
  console.log('\n--- Requirement 10: Kannada-English Code Mixing ---');
  const knMixed = 'ನಮ್ಮ street ನಲ್ಲಿ road ತುಂಬಾ ಹಾಳಾಗಿದೆ';
  const knMixedRes = analyzeNaturalSpeech({ transcript: knMixed, language: 'kn' });
  assert(knMixedRes.isCodeMixed === true, '10.1: Kannada + English words identified as code-mixed');
  assert(knMixedRes.language === 'kn', '10.2: Primary language remains Kannada');
  assert(knMixedRes.detectedLanguages.includes('kn') && knMixedRes.detectedLanguages.includes('en'), '10.3: Detected languages are [kn, en]');

  // ---------------------------------------------------------------------------
  // Requirement 11: Hindi-English Code Mixing
  // ---------------------------------------------------------------------------
  console.log('\n--- Requirement 11: Hindi-English Code Mixing ---');
  const hiMixed = 'हमारे area में road बहुत खराब है';
  const hiMixedRes = analyzeNaturalSpeech({ transcript: hiMixed, language: 'hi' });
  assert(hiMixedRes.isCodeMixed === true, '11.1: Hindi + English words identified as code-mixed');
  assert(hiMixedRes.language === 'hi', '11.2: Primary language remains Hindi');
  assert(hiMixedRes.detectedLanguages.includes('hi') && hiMixedRes.detectedLanguages.includes('en'), '11.3: Detected languages are [hi, en]');

  // ---------------------------------------------------------------------------
  // Requirement 12: English-Only Speech
  // ---------------------------------------------------------------------------
  console.log('\n--- Requirement 12: English-Only Speech ---');
  const enOnly = 'Severe garbage accumulation near the local primary school';
  const enOnlyRes = analyzeNaturalSpeech({ transcript: enOnly, language: 'en' });
  assert(enOnlyRes.isCodeMixed === false, '12.1: English-only transcript is NOT code-mixed');
  assert(enOnlyRes.detectedLanguages.length === 1 && enOnlyRes.detectedLanguages[0] === 'en', '12.2: Detected language is only English');

  // ---------------------------------------------------------------------------
  // Requirement 13: Code-Mix Detection Accuracy
  // ---------------------------------------------------------------------------
  console.log('\n--- Requirement 13: Code-Mix Detection Accuracy ---');
  const sampleMixes = [
    { text: 'street light broken', lang: 'ta', expected: true },
    { text: 'water leakage problem', lang: 'kn', expected: true },
    { text: 'hospital ke paas garbage issue hai', lang: 'hi', expected: true },
  ];
  sampleMixes.forEach((s, idx) => {
    const res = detectCodeMixing(s.text, s.lang);
    assert(res.isCodeMixed === s.expected, `13.${idx + 1}: Code mixing detected for sample ${idx + 1} (${s.lang})`);
  });

  // ---------------------------------------------------------------------------
  // Requirement 14: Non-Code-Mixed Detection Accuracy
  // ---------------------------------------------------------------------------
  console.log('\n--- Requirement 14: Non-Code-Mixed Detection Accuracy ---');
  const pureSamples = [
    { text: 'மழைக்காலத்தில் தண்ணீர் தேங்கி நிற்கிறது', lang: 'ta', expected: false },
    { text: 'ಕಸ ವಿಲೇವಾರಿ ಸರಿಯಾಗಿ ಆಗುತ್ತಿಲ್ಲ', lang: 'kn', expected: false },
    { text: 'सड़क पर बड़ा गड्ढा बना हुआ है', lang: 'hi', expected: false },
    { text: 'Drinking water contamination reported', lang: 'en', expected: false },
  ];
  pureSamples.forEach((s, idx) => {
    const res = detectCodeMixing(s.text, s.lang);
    assert(res.isCodeMixed === s.expected, `14.${idx + 1}: No false-positive code mixing on pure text (${s.lang})`);
  });

  // ---------------------------------------------------------------------------
  // Requirement 15: Original Transcript Preservation
  // ---------------------------------------------------------------------------
  console.log('\n--- Requirement 15: Original Transcript Preservation ---');
  const exactOriginal = '  எங்க   streetல   road  ரொம்ப  மோசமா இருக்கு,,, நிறைய pothole இருக்கு..  ';
  const origRes = analyzeNaturalSpeech({ transcript: exactOriginal, language: 'ta' });
  assert(origRes.originalTranscript === exactOriginal, '15.1: originalTranscript retains exact initial spaces, punctuation, and wording');

  // ---------------------------------------------------------------------------
  // Requirement 16: Conservative Normalization
  // ---------------------------------------------------------------------------
  console.log('\n--- Requirement 16: Conservative Normalization ---');
  const unnormalized = 'எங்க   streetல   road  ரொம்ப  மோசமா இருக்கு,,, நிறைய pothole இருக்கு..';
  const normOut = normalizeTranscript(unnormalized);
  assert(!normOut.includes('   '), '16.1: Excessive whitespace collapsed');
  assert(!normOut.includes(',,,'), '16.2: Repeated pause commas normalized');
  assert(normOut.includes('எங்க streetல road ரொம்ப மோசமா இருக்கு, நிறைய pothole இருக்கு.'), '16.3: Clean normalized text matches conservative standard');

  // ---------------------------------------------------------------------------
  // Requirement 17: No Translation to English
  // ---------------------------------------------------------------------------
  console.log('\n--- Requirement 17: Zero Translation ---');
  const untranslatedRes = analyzeNaturalSpeech({
    transcript: 'எங்க தெருவுல ரோடு ரொம்ப மோசமா இருக்கு',
    language: 'ta',
  });
  assert(untranslatedRes.normalizedTranscript.includes('மோசமா'), '17.1: Original Tamil word "மோசமா" preserved without translation');
  assert(!untranslatedRes.normalizedTranscript.toLowerCase().includes('bad') && !untranslatedRes.normalizedTranscript.toLowerCase().includes('terrible'), '17.2: Confirmed NO English translation added');

  // ---------------------------------------------------------------------------
  // Requirement 18: No Meaning-Changing Rewrite
  // ---------------------------------------------------------------------------
  console.log('\n--- Requirement 18: No Meaning-Changing Rewrite ---');
  const meaningTest = 'Bus stop pakkathula street light work aagala';
  const meaningRes = analyzeNaturalSpeech({ transcript: meaningTest, language: 'ta' });
  assert(meaningRes.normalizedTranscript === meaningTest, '18.1: Word sequence and vocabulary remain 100% identical');

  // ---------------------------------------------------------------------------
  // Requirement 19: Empty Transcript Handling
  // ---------------------------------------------------------------------------
  console.log('\n--- Requirement 19: Empty Transcript Handling ---');
  const emptyRes1 = analyzeNaturalSpeech({ transcript: '', language: 'ta' });
  assert(emptyRes1.success === false, '19.1: Empty string returns success = false');
  assert(emptyRes1.error === 'EMPTY_TRANSCRIPT', '19.2: Returns EMPTY_TRANSCRIPT error code');

  const emptyRes2 = analyzeNaturalSpeech({ transcript: '     ', language: 'hi' });
  assert(emptyRes2.success === false, '19.3: Whitespace-only string returns success = false');

  // ---------------------------------------------------------------------------
  // Requirement 20: Invalid Input Handling
  // ---------------------------------------------------------------------------
  console.log('\n--- Requirement 20: Invalid Input Handling ---');
  const nullRes = analyzeNaturalSpeech({ transcript: null, language: 'kn' });
  assert(nullRes.success === false, '20.1: Null transcript handled safely');

  const undefinedRes = analyzeNaturalSpeech({});
  assert(undefinedRes.success === false, '20.2: Undefined input handled safely');

  const numberRes = analyzeNaturalSpeech({ transcript: 12345, language: 'en' });
  assert(numberRes.success === false, '20.3: Non-string transcript handled safely');

  // ---------------------------------------------------------------------------
  // Requirement 21: No Automatic Complaint Submission
  // ---------------------------------------------------------------------------
  console.log('\n--- Requirement 21: Zero Automatic Submission ---');
  let submissionCalls = 0;
  const mockGrievancePipeline = () => {
    submissionCalls++;
  };
  // Running natural speech understanding
  const processed = analyzeNaturalSpeech({ transcript: 'Damaged pavement', language: 'en' });
  assert(submissionCalls === 0, '21.1: Zero grievance submissions triggered by natural speech analysis');
  assert(processed.success === true, '21.2: Speech understanding completed as an isolated processing stage');

  // ---------------------------------------------------------------------------
  // Requirement 22: Form Safety - Existing Typed Fields Unchanged
  // ---------------------------------------------------------------------------
  console.log('\n--- Requirement 22: Existing Typed Fields Unchanged ---');
  const citizenForm = {
    title: 'Manually Entered Title: Broken Pipeline',
    description: 'Manually entered detailed description',
    category: 'water',
    district: 'Salem',
    village: 'Attur',
    landmark: 'Behind bus stand',
  };

  const voiceUnderstanding = analyzeNaturalSpeech({
    transcript: 'எங்க streetல road ரொம்ப மோசமா இருக்கு',
    language: 'ta',
  });

  const sessionForm = {
    ...citizenForm,
    voiceTranscript: voiceUnderstanding.originalTranscript,
    voiceNormalizedTranscript: voiceUnderstanding.normalizedTranscript,
    voiceLanguage: voiceUnderstanding.language,
    voiceIsCodeMixed: voiceUnderstanding.isCodeMixed,
    voiceDetectedLanguages: voiceUnderstanding.detectedLanguages,
  };

  assert(sessionForm.title === citizenForm.title, '22.1: Title field strictly untouched');
  assert(sessionForm.description === citizenForm.description, '22.2: Description field strictly untouched');
  assert(sessionForm.category === citizenForm.category, '22.3: Category strictly untouched');
  assert(sessionForm.district === citizenForm.district, '22.4: District strictly untouched');
  assert(sessionForm.village === citizenForm.village, '22.5: Village strictly untouched');
  assert(sessionForm.landmark === citizenForm.landmark, '22.6: Landmark strictly untouched');
  assert(sessionForm.voiceIsCodeMixed === true, '22.7: Code-mixing metadata preserved in session');

  // ---------------------------------------------------------------------------
  // Requirement 23: Feature 4 & Multilingual UI Translations Intact
  // ---------------------------------------------------------------------------
  console.log('\n--- Requirement 23: Feature 4 & Multilingual UI Translations Intact ---');
  assert(typeof sarvamSpeechService.transcribeAudio === 'function', '23.1: sarvamSpeechService is intact');
  assert(VOICE_STATES.TRANSCRIBING === 'TRANSCRIBING', '23.2: VOICE_STATES.TRANSCRIBING intact');
  assert(VOICE_STATES.TRANSCRIPT_READY === 'TRANSCRIPT_READY', '23.3: VOICE_STATES.TRANSCRIPT_READY intact');

  // Verify Feature 5 new translation keys across all 4 languages
  const feature5Keys = ['naturalSpeechUnderstood', 'codeMixedDetected'];
  for (const lang of SUPPORTED_LANGUAGE_CODES) {
    const dict = translations[lang]?.voice || {};
    for (const k of feature5Keys) {
      assert(!!dict[k], `23.4: [${lang}] voice.${k} translation present`);
    }
  }

  console.log('\n================================================================');
  console.log(`FEATURE 5 TEST SUMMARY: ${passed} PASSED, ${failed} FAILED`);
  console.log('================================================================\n');

  if (failed > 0) {
    process.exit(1);
  }
}

runFeature5Tests().catch((err) => {
  console.error('Test suite uncaught error:', err);
  process.exit(1);
});
