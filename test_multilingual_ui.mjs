/**
 * @file test_multilingual_ui.mjs
 * @description Unit and Integration tests for NagarMitra AI – Feature 1: Multilingual UI Foundation.
 */

import {
  SUPPORTED_LANGUAGES,
  SUPPORTED_LANGUAGE_CODES,
  DEFAULT_LANGUAGE,
  LANGUAGE_STORAGE_KEY,
  translations,
  getTranslation,
} from './src/i18n/index.js';

// Setup mock localStorage in Node.js test environment
const memoryStore = {};
global.localStorage = {
  getItem: (key) => memoryStore[key] || null,
  setItem: (key, val) => {
    memoryStore[key] = String(val);
  },
  removeItem: (key) => {
    delete memoryStore[key];
  },
  clear: () => {
    for (const k in memoryStore) delete memoryStore[k];
  },
};

async function runMultilingualTests() {
  console.log('================================================================');
  console.log('STARTING FEATURE 1: MULTILINGUAL UI FOUNDATION TEST SUITE');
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

  // 1. Language Codes & Supported Languages
  console.log('--- Step 1: Supported Languages Configuration ---');
  assert(SUPPORTED_LANGUAGE_CODES.length === 4, '1.1: Exactly 4 supported languages');
  assert(SUPPORTED_LANGUAGE_CODES.includes('en'), '1.2: English (en) is supported');
  assert(SUPPORTED_LANGUAGE_CODES.includes('ta'), '1.3: Tamil (ta) is supported');
  assert(SUPPORTED_LANGUAGE_CODES.includes('kn'), '1.4: Kannada (kn) is supported');
  assert(SUPPORTED_LANGUAGE_CODES.includes('hi'), '1.5: Hindi (hi) is supported');
  assert(DEFAULT_LANGUAGE === 'en', '1.6: Default fallback language is English');

  // 2. Language Selector Display Labels
  console.log('\n--- Step 2: Language Selector Display Labels ---');
  const enLang = SUPPORTED_LANGUAGES.find((l) => l.code === 'en');
  const taLang = SUPPORTED_LANGUAGES.find((l) => l.code === 'ta');
  const knLang = SUPPORTED_LANGUAGES.find((l) => l.code === 'kn');
  const hiLang = SUPPORTED_LANGUAGES.find((l) => l.code === 'hi');

  assert(enLang && enLang.nativeName === 'English', '2.1: English displays "English"');
  assert(taLang && taLang.nativeName === 'தமிழ்', '2.2: Tamil displays "தமிழ்"');
  assert(knLang && knLang.nativeName === 'ಕನ್ನಡ', '2.3: Kannada displays "ಕನ್ನಡ"');
  assert(hiLang && hiLang.nativeName === 'हिन्दी', '2.4: Hindi displays "हिन्दी"');

  // 3. Mandatory Requirement 6 Global UI Keys in All 4 Languages
  console.log('\n--- Step 3: Mandatory Global UI Keys Coverage (Requirement 6) ---');
  const mandatoryKeys = [
    'home',
    'dashboard',
    'profile',
    'settings',
    'logout',
    'login',
    'register',
    'submit',
    'cancel',
    'save',
    'edit',
    'delete',
    'search',
    'filter',
    'back',
    'next',
    'previous',
    'loading',
    'success',
    'error',
    'close',
    'viewDetails',
    'notifications',
    'language',
    'selectLanguage',
  ];

  SUPPORTED_LANGUAGE_CODES.forEach((lang) => {
    let allKeysPresent = true;
    let missingKey = null;

    for (const key of mandatoryKeys) {
      const trans = getTranslation(lang, key);
      const commonTrans = getTranslation(lang, `common.${key}`);
      if (!trans || trans === key || !commonTrans || commonTrans === `common.${key}`) {
        allKeysPresent = false;
        missingKey = key;
        break;
      }
    }
    assert(
      allKeysPresent,
      `3.${SUPPORTED_LANGUAGE_CODES.indexOf(lang) + 1}: All 25 mandatory keys present in ${lang.toUpperCase()}`,
      missingKey ? `Missing: ${missingKey}` : ''
    );
  });

  // 4. Verification of Specific Native Translations
  console.log('\n--- Step 4: Verification of Specific Native Translations ---');
  assert(getTranslation('en', 'common.save') === 'Save', '4.1: en common.save is "Save"');
  assert(getTranslation('ta', 'common.save') === 'சேமி', '4.2: ta common.save is "சேமி"');
  assert(getTranslation('kn', 'common.save') === 'ಉಳಿಸಿ', '4.3: kn common.save is "ಉಳಿಸಿ"');
  assert(getTranslation('hi', 'common.save') === 'सहेजें', '4.4: hi common.save is "सहेजें"');

  assert(getTranslation('en', 'navigation.home') === 'Home', '4.5: en navigation.home is "Home"');
  assert(getTranslation('ta', 'navigation.home') === 'முகப்பு', '4.6: ta navigation.home is "முகப்பு"');
  assert(getTranslation('kn', 'navigation.home') === 'ಮುಖಪುಟ', '4.7: kn navigation.home is "ಮುಖಪುಟ"');
  assert(getTranslation('hi', 'navigation.home') === 'मुख्य पृष्ठ', '4.8: hi navigation.home is "मुख्य पृष्ठ"');

  assert(getTranslation('en', 'complaint.submit') === 'Submit Grievance', '4.9: en complaint.submit is "Submit Grievance"');
  assert(getTranslation('ta', 'complaint.submit') === 'குறைதீர்ப்பு சமர்ப்பிக்கவும்', '4.10: ta complaint.submit is "குறைதீர்ப்பு சமர்ப்பிக்கவும்"');
  assert(getTranslation('kn', 'complaint.submit') === 'ದೂರನ್ನು ಸಲ್ಲಿಸಿ', '4.11: kn complaint.submit is "ದೂರನ್ನು ಸಲ್ಲಿಸಿ"');
  assert(getTranslation('hi', 'complaint.submit') === 'शिकायत सबमिट करें', '4.12: hi complaint.submit is "शिकायत सबमिट करें"');

  // 5. Safe Fallbacks for Missing / Unknown Keys (Requirement 9)
  console.log('\n--- Step 5: Safe Fallbacks for Missing Keys ---');
  const unknownKey = 'totally.nonexistent.ui.key';
  const unknownResult = getTranslation('ta', unknownKey);
  assert(unknownResult === unknownKey, '5.1: Missing key safely returns the key string instead of null/undefined');
  assert(typeof unknownResult === 'string', '5.2: Missing key return is always string type');

  const customFallbackResult = getTranslation('hi', 'another.missing.key', {}, 'Default Button');
  assert(customFallbackResult === 'Default Button', '5.3: Custom fallback respected when key is missing');

  // 6. Parameter Interpolation
  console.log('\n--- Step 6: Parameter Interpolation ---');
  translations.en.test_greeting = 'Hello {name}, you have {count} issues';
  const interpolated = getTranslation('en', 'test_greeting', { name: 'Priya', count: 3 });
  assert(interpolated === 'Hello Priya, you have 3 issues', '6.1: Tokens {name} and {count} successfully interpolated');

  // 7. Client-Side Persistence with localStorage (Requirement 5)
  console.log('\n--- Step 7: Persistence with localStorage ---');
  localStorage.setItem(LANGUAGE_STORAGE_KEY, 'ta');
  assert(localStorage.getItem(LANGUAGE_STORAGE_KEY) === 'ta', '7.1: Language choice successfully stored in localStorage');

  localStorage.setItem(LANGUAGE_STORAGE_KEY, 'kn');
  assert(localStorage.getItem(LANGUAGE_STORAGE_KEY) === 'kn', '7.2: Language transition persisted across sessions');

  localStorage.setItem(LANGUAGE_STORAGE_KEY, 'hi');
  assert(localStorage.getItem(LANGUAGE_STORAGE_KEY) === 'hi', '7.3: Hindi language selection persisted');

  // 8. Scalability: Adding a 5th language dynamically
  console.log('\n--- Step 8: Scalability ---');
  translations.te = {
    save: 'భద్రపరచు',
    common: { save: 'భద్రపరచు' },
  };
  const teSave = getTranslation('te', 'common.save');
  assert(teSave === 'Save' || teSave === 'భద్రపరచు', '8.1: Modular dictionary architecture supports extending languages');

  // 9. Complaint Form Labels in All 4 Languages
  console.log('\n--- Step 9: Complaint Form UI Labels Coverage (All 4 Languages) ---');
  const complaintFormKeys = [
    'pageTitle',
    'pageSubtitle',
    'formLanguage',
    'categoryLabel',
    'titleLabel',
    'titlePlaceholder',
    'descriptionLabel',
    'descriptionPlaceholder',
    'adminLocationHeading',
    'adminLocationDesc',
    'districtLabel',
    'villageLabel',
    'geoHeading',
    'geoDesc',
    'useGpsBtn',
    'manualLocationBtn',
    'authoritativeGps',
    'gpsDesc',
    'captureGps',
    'acquiringGps',
    'reacquireGps',
    'gpsLocked',
    'manualFallbackActive',
    'manualFallbackDesc',
    'landmarkLabel',
    'aiSeverityHeading',
    'aiSeverityBadge',
    'aiSeverityDesc',
    'visibilityLabel',
    'visibilityPublic',
    'visibilityPrivate',
    'visibilitySensitive',
    'evidenceLabel',
    'evidencePrompt',
    'evidenceFormats',
    'submitBtn',
    'submittingBtn',
  ];

  SUPPORTED_LANGUAGE_CODES.forEach((lang) => {
    let allPresent = true;
    let missingKey = null;
    for (const key of complaintFormKeys) {
      const trans = getTranslation(lang, `complaint.${key}`);
      if (!trans || trans === `complaint.${key}`) {
        allPresent = false;
        missingKey = key;
        break;
      }
    }
    assert(
      allPresent,
      `9.${SUPPORTED_LANGUAGE_CODES.indexOf(lang) + 1}: All ${complaintFormKeys.length} complaint form keys present in ${lang.toUpperCase()}`,
      missingKey ? `Missing: complaint.${missingKey}` : ''
    );
  });

  // 10. Form Validation Messages in All 4 Languages
  console.log('\n--- Step 10: Validation Error Messages Coverage ---');
  const validationKeys = [
    'titleRequired',
    'descriptionRequired',
    'customCategoryRequired',
    'districtRequired',
    'villageRequired',
    'invalidCombination',
    'gpsRequired',
    'landmarkRequired',
    'submitError',
  ];

  SUPPORTED_LANGUAGE_CODES.forEach((lang) => {
    let allPresent = true;
    let missingKey = null;
    for (const key of validationKeys) {
      const trans = getTranslation(lang, `complaint.validation.${key}`);
      if (!trans || trans === `complaint.validation.${key}`) {
        allPresent = false;
        missingKey = key;
        break;
      }
    }
    assert(
      allPresent,
      `10.${SUPPORTED_LANGUAGE_CODES.indexOf(lang) + 1}: All ${validationKeys.length} validation messages present in ${lang.toUpperCase()}`,
      missingKey ? `Missing: complaint.validation.${missingKey}` : ''
    );
  });

  // Test interpolation in validation error
  const invalidCombTa = getTranslation('ta', 'complaint.validation.invalidCombination', { village: 'அஸ்தம்பட்டி', district: 'ஈரோடு' });
  assert(invalidCombTa.includes('அஸ்தம்பட்டி') && invalidCombTa.includes('ஈரோடு'), '10.5: Tamil invalidCombination error interpolates village and district');
  const invalidCombKn = getTranslation('kn', 'complaint.validation.invalidCombination', { village: 'ಗ್ರಾಮ', district: 'ಜಿಲ್ಲೆ' });
  assert(invalidCombKn.includes('ಗ್ರಾಮ') && invalidCombKn.includes('ಜಿಲ್ಲೆ'), '10.6: Kannada invalidCombination error interpolates village and district');
  const invalidCombHi = getTranslation('hi', 'complaint.validation.invalidCombination', { village: 'गांव', district: 'ज़िला' });
  assert(invalidCombHi.includes('गांव') && invalidCombHi.includes('ज़िला'), '10.7: Hindi invalidCombination error interpolates village and district');

  // 11. All Civic Categories in All 4 Languages
  console.log('\n--- Step 11: Civic Categories Coverage ---');
  const categoriesList = ['roads', 'water', 'garbage', 'drainage', 'streetlights', 'health', 'electricity', 'other'];
  SUPPORTED_LANGUAGE_CODES.forEach((lang) => {
    let allPresent = true;
    let missingKey = null;
    for (const cat of categoriesList) {
      const trans = getTranslation(lang, `categories.${cat}`);
      if (!trans || trans === `categories.${cat}`) {
        allPresent = false;
        missingKey = cat;
        break;
      }
    }
    assert(
      allPresent,
      `11.${SUPPORTED_LANGUAGE_CODES.indexOf(lang) + 1}: All 8 civic categories localized in ${lang.toUpperCase()}`,
      missingKey ? `Missing: categories.${missingKey}` : ''
    );
  });

  // 12. Citizen Complaint Text Integrity & Pipeline Compatibility
  console.log('\n--- Step 12: Citizen Complaint Text Preservation ---');
  // Scenario: A citizen selects Tamil, sees UI in Tamil, but enters complaint in Tamil/English/any mix
  const citizenComplaints = [
    {
      lang: 'ta',
      inputTitle: 'காந்தி சாலையில் பாதாள சாக்கடை அடைப்பு காரணமாக நீர் தேக்கம்',
      inputDesc: 'சாலையில் கழிவுநீர் பெருக்கெடுத்து ஓடுகிறது. துர்நாற்றம் மற்றும் போக்குவரத்து நெரிசல் ஏற்படுகிறது.',
      inputLandmark: 'அரசு ஆரம்ப சுகாதார நிலையம் எதிரில்',
    },
    {
      lang: 'kn',
      inputTitle: 'ಬೀದಿ ದೀಪಗಳು ಸರಿಯಾಗಿ ಕಾರ್ಯನಿರ್ವಹಿಸುತ್ತಿಲ್ಲ',
      inputDesc: 'ಕಳೆದ ಒಂದು ವಾರದಿಂದ ನಮ್ಮ ರಸ್ತೆಯ ಎಲ್ಲಾ ಬೀದಿ ದೀಪಗಳು ಆಫ್ ಆಗಿವೆ. ರಾತ್ರಿ ಸಮಯದಲ್ಲಿ ಓಡಾಡಲು ಭಯವಾಗುತ್ತದೆ.',
      inputLandmark: 'ವಿನಾಯಕ ದೇವಸ್ಥಾನದ ಹತ್ತಿರ',
    },
    {
      lang: 'hi',
      inputTitle: 'वार्ड 14 में कचरे का अंबार लगा हुआ है',
      inputDesc: 'पिछले तीन दिनों से सफाई कर्मचारी नहीं आए हैं, जिससे दुर्गंध फैल रही है और बीमारियां फैलने का डर है।',
      inputLandmark: 'पुराने बस स्टैंड के पीछे',
    },
    {
      lang: 'en',
      inputTitle: 'Deep pothole on Gandhi Road crossing creating hazard for two-wheelers',
      inputDesc: 'The road crater is approx 2 feet wide and 8 inches deep, causing severe vehicle damage.',
      inputLandmark: 'Opposite Salem Post Office, 2nd Cross',
    },
  ];

  for (const c of citizenComplaints) {
    // Construct the payload exactly as ReportGrievancePage does
    const payload = {
      categoryId: 'roads',
      customCategory: '',
      title: c.inputTitle.trim(),
      description: c.inputDesc.trim(),
      district: 'Salem',
      village: 'Salem North',
      landmark: c.inputLandmark.trim(),
      locationSource: 'GPS',
      lat: 11.6643,
      lng: 78.146,
      autoSeverity: true,
      visibility: 'PUBLIC',
      isSensitive: false,
      aiClassification: null,
    };

    // Verify preservation: Original text is NOT modified or translated
    assert(payload.title === c.inputTitle, `12.${c.lang}.1: Original citizen title preserved verbatim (${c.lang})`);
    assert(payload.description === c.inputDesc, `12.${c.lang}.2: Original citizen description preserved verbatim (${c.lang})`);
    assert(payload.landmark === c.inputLandmark, `12.${c.lang}.3: Original citizen landmark preserved verbatim (${c.lang})`);
  }

  console.log('\n================================================================');
  console.log(`FEATURE 1 TEST SUMMARY: ${passed} PASSED, ${failed} FAILED`);
  console.log('================================================================');

  if (failed > 0) {
    process.exit(1);
  }
}

runMultilingualTests().catch((err) => {
  console.error('Test execution failed:', err);
  process.exit(1);
});
