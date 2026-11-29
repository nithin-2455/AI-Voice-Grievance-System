/**
 * @file voiceCorrectionService.js
 * @description Dedicated service for Phase 3: Multilingual Voice-Based Corrections.
 * Detects citizen correction intents, field-specific updates, natural-language value corrections,
 * and navigation commands (repeat, go back, start again) across English, Tamil, Kannada, Hindi,
 * and code-mixed speech.
 */

import { QUESTION_STEPS, QUESTION_ORDER } from '../components/citizen/voiceConstants.js';
import { getDistricts, isValidDistrictVillage } from '../models/locationMaster.js';
import { complaintFieldExtractionService } from './complaintFieldExtractionService.js';
import { CATEGORIES } from '../models/schema.js';

export const CORRECTION_INTENTS = {
  CHANGE_DISTRICT: 'CHANGE_DISTRICT',
  CHANGE_VILLAGE: 'CHANGE_VILLAGE',
  CHANGE_CATEGORY: 'CHANGE_CATEGORY',
  CHANGE_PROBLEM_TYPE: 'CHANGE_PROBLEM_TYPE',
  CHANGE_DURATION: 'CHANGE_DURATION',
  CHANGE_LANDMARK: 'CHANGE_LANDMARK',
  UPDATE_DESCRIPTION: 'UPDATE_DESCRIPTION',
  REPEAT_QUESTION: 'REPEAT_QUESTION',
  GO_BACK: 'GO_BACK',
  START_AGAIN: 'START_AGAIN',
  VALUE_CORRECTION: 'VALUE_CORRECTION',
  AMBIGUOUS_CORRECTION: 'AMBIGUOUS_CORRECTION',
};

// Map correction intent to the respective question step and draft field
export const INTENT_FIELD_STEP_MAP = {
  [CORRECTION_INTENTS.CHANGE_DISTRICT]: { step: QUESTION_STEPS.DISTRICT, field: 'district' },
  [CORRECTION_INTENTS.CHANGE_VILLAGE]: { step: QUESTION_STEPS.VILLAGE, field: 'village' },
  [CORRECTION_INTENTS.CHANGE_CATEGORY]: { step: QUESTION_STEPS.CATEGORY, field: 'category' },
  [CORRECTION_INTENTS.CHANGE_PROBLEM_TYPE]: { step: QUESTION_STEPS.PROBLEM_TYPE, field: 'problemType' },
  [CORRECTION_INTENTS.CHANGE_DURATION]: { step: QUESTION_STEPS.DURATION, field: 'problemDuration' },
  [CORRECTION_INTENTS.CHANGE_LANDMARK]: { step: QUESTION_STEPS.LANDMARK, field: 'landmark' },
  [CORRECTION_INTENTS.UPDATE_DESCRIPTION]: { step: QUESTION_STEPS.PROBLEM, field: 'description' },
};

// Multilingual Intent Detection Patterns
const INTENT_PATTERNS = {
  [CORRECTION_INTENTS.START_AGAIN]: [
    /\b(?:start\s+again|start\s+over|restart|reset\s+complaint|clear\s+everything|begin\s+again)\b/i,
    /(?:மீண்டும்\s*தொடங்கு|முதலில்\s*இருந்து|மறுபடியும்\s*தொடங்கு|ரீசெட்)/u,
    /\b(?:restart\s*pannunga|start\s*again\s*pannunga)\b/i,
    /(?:ಮತ್ತೆ\s*ಪ್ರಾರಂಭಿಸಿ|ಮೊದಲಿನಿಂದ\s*ಪ್ರಾರಂಭಿಸಿ|ರೀಸೆಟ್)/u,
    /\b(?:restart\s*madi|start\s*again\s*madi)\b/i,
    /(?:फिर\s*से\s*शुरू\s*करें|शुरू\s*से\s*शुरू|दोबारा\s*शुरू|रीसेट)/u,
    /\b(?:restart\s*kijiye|start\s*again\s*karo)\b/i,
  ],

  [CORRECTION_INTENTS.GO_BACK]: [
    /\b(?:go\s+back|take\s+me\s+back|previous\s+question|previous\s+step|previous)\b/i,
    /(?:பின்னால்\s*போ|பின்னே\s*செல்|முந்தைய\s*கேள்வி|முந்தைய\s*படி)/u,
    /\b(?:back\s*ponga|go\s*back\s*pannunga)\b/i,
    /(?:ಹಿಂದಕ್ಕೆ\s*ಹೋಗಿ|ಹಿಂದಿನ\s*ಪ್ರಶ್ನೆ|ಹಿಂದೆ)/u,
    /\b(?:back\s*hogi|go\s*back\s*madi)\b/i,
    /(?:पीछे\s*जाएं|पिछला\s*सवाल|पीछे\s*चलिए|वापस\s*जाएं)/u,
    /\b(?:back\s*jaiye|peeche\s*chalo)\b/i,
  ],

  [CORRECTION_INTENTS.REPEAT_QUESTION]: [
    /\b(?:repeat(?:\s+the\s+question)?|replay|re-speak|ask\s+again|what\s+did\s+you\s+ask|say\s+again)\b/i,
    /(?:கேள்வியை\s*மீண்டும்\s*சொல்|மறுபடியும்\s*சொல்லு|திரும்ப\s*கேளு|ரீபீட்)/u,
    /\b(?:repeat\s*pannunga|thirumba\s*sollunga)\b/i,
    /(?:ಪ್ರಶ್ನೆಯನ್ನು\s*ಪುನರಾವರ್ತಿಸಿ|ಮತ್ತೆ\s*ಹೇಳಿ|ಇನ್ನೊಮ್ಮೆ\s*ಹೇಳಿ|ರಿಪೀಟ್)/u,
    /\b(?:repeat\s*madi|matthe\s*heli)\b/i,
    /(?:सवाल\s*दोहराएं|फिर\s*से\s*पूछें|दोबारा\s*बोलें|दोहराइए|रिपीट)/u,
    /\b(?:repeat\s*kijiye|phir\s*se\s*bolo)\b/i,
  ],

  [CORRECTION_INTENTS.CHANGE_DISTRICT]: [
    /\b(?:change|update|correct|modify|edit)\s*(?:my\s*|the\s*|our\s*)?district\b/i,
    /\b(?:different|another)\s*district\b/i,
    /(?:மாவட்டத்தை|மாவட்டம்)\s*(?:மாற்று|மாத்து|மாத்தணும்|சேஞ்ச்)/u,
    /\b(?:district\s*(?:change|maathunga|maathum))\b/i,
    /(?:ಜಿಲ್ಲೆಯನ್ನು|ಜಿಲ್ಲೆ)\s*(?:ಬದಲಾಯಿಸಿ|ಬದಲಿ\s*ಮಾಡಿ|ಚೇಂಜ್)/u,
    /\b(?:district\s*(?:change|badalisi))\b/i,
    /(?:ज़िला|जिला)\s*(?:बदलो|बदलना|बदलिए|चेंज)/u,
    /\b(?:district\s*(?:badlo|badliye|change))\b/i,
  ],

  [CORRECTION_INTENTS.CHANGE_VILLAGE]: [
    /\b(?:change|update|correct|modify|edit)\s*(?:my\s*|the\s*|our\s*)?(?:village|area|locality|town)\b/i,
    /\b(?:different|another)\s*(?:village|area|locality)\b/i,
    /(?:கிராமத்தை|கிராமம்|ஊரை|ஊர்|பகுதியை|பகுதி)\s*(?:மாற்று|மாத்து|மாத்தணும்|சேஞ்ச்)/u,
    /\b(?:village\s*(?:change|maathunga))\b/i,
    /(?:ಗ್ರಾಮವನ್ನು|ಗ್ರಾಮ|ಊರು|ಊರನ್ನು|ಏರಿಯಾ)\s*(?:ಬದಲಾಯಿಸಿ|ಬದಲಿ\s*ಮಾಡಿ|ಚೇಂಜ್)/u,
    /\b(?:village\s*(?:change|badalisi))\b/i,
    /(?:गांव|गाँव|एरिया|इलाका)\s*(?:बदलो|बदलना|बदलिए|चेंज)/u,
    /\b(?:village\s*(?:badlo|badliye|change))\b/i,
  ],

  [CORRECTION_INTENTS.CHANGE_CATEGORY]: [
    /\b(?:change|update|correct|modify|edit)\s*(?:my\s*|the\s*|our\s*)?(?:category|department)\b/i,
    /\b(?:different|another)\s*category\b/i,
    /(?:வகையை|வகை|பிரிவை|பிரிவு)\s*(?:மாற்று|மாத்து|மாத்தணும்|சேஞ்ச்)/u,
    /\b(?:category\s*(?:change|maathunga))\b/i,
    /(?:ವರ್ಗವನ್ನು|ವರ್ಗ|ಇಲಾಖೆ)\s*(?:ಬದಲಾಯಿಸಿ|ಬದಲಿ\s*ಮಾಡಿ|ಚೇಂಜ್)/u,
    /\b(?:category\s*(?:change|badalisi))\b/i,
    /(?:श्रेणी|केटेगरी|विभाग)\s*(?:बदलो|बदलना|बदलिए|चेंज)/u,
    /\b(?:category\s*(?:badlo|badliye|change))\b/i,
  ],

  [CORRECTION_INTENTS.CHANGE_PROBLEM_TYPE]: [
    /\b(?:change|update|correct|modify|edit)\s*(?:my\s*|the\s*|our\s*)?(?:problem\s*type|issue\s*type|sub\s*category)\b/i,
    /\b(?:different|another)\s*(?:problem|issue)\s*type\b/i,
    /(?:பிரச்சனை\s*வகையை|பிரச்சினை\s*வகை)\s*(?:மாற்று|மாத்து|மாத்தணும்|சேஞ்ச்)/u,
    /\b(?:problem\s*type\s*change)\b/i,
    /(?:ಸಮಸ್ಯೆಯ\s*ವಿಧವನ್ನು|ಸಮಸ್ಯೆಯ\s*ಪ್ರಕಾರ)\s*(?:ಬದಲಾಯಿಸಿ|ಬದಲಿ\s*ಮಾಡಿ|ಚೇಂಜ್)/u,
    /\b(?:problem\s*type\s*change)\b/i,
    /(?:समस्या\s*का\s*प्रकार|प्रॉब्लम\s*टाइप)\s*(?:बदलो|बदलना|बदलिए|चेंज)/u,
    /\b(?:problem\s*type\s*(?:badlo|badliye|change))\b/i,
  ],

  [CORRECTION_INTENTS.CHANGE_DURATION]: [
    /\b(?:change|update|correct|modify|edit)\s*(?:my\s*|the\s*|our\s*)?(?:duration|time|days|how\s*long)\b/i,
    /\b(?:different|another)\s*duration\b/i,
    /(?:கால\s*அளவை|நாட்களை|நேரத்தை)\s*(?:மாற்று|மாத்து|மாத்தணும்|சேஞ்ச்)/u,
    /\b(?:duration\s*change)\b/i,
    /(?:ಅವಧಿಯನ್ನು|ದಿನಗಳನ್ನು|ಸಮಯವನ್ನು)\s*(?:ಬದಲಾಯಿಸಿ|ಬದಲಿ\s*ಮಾಡಿ|ಚೇಂಜ್)/u,
    /\b(?:duration\s*change)\b/i,
    /(?:अवधि|दिनों\s*की\s*संख्या|समय)\s*(?:बदलो|बदलना|बदलिए|चेंज)/u,
    /\b(?:duration\s*(?:badlo|badliye|change))\b/i,
  ],

  [CORRECTION_INTENTS.CHANGE_LANDMARK]: [
    /\b(?:change|update|correct|modify|edit)\s*(?:my\s*|the\s*|our\s*)?(?:landmark|reference|nearby\s*place)\b/i,
    /\b(?:different|another)\s*landmark\b/i,
    /(?:அடையாளத்தை|அடையாளம்|குறிப்பிடத்தை)\s*(?:மாற்று|மாத்து|மாத்தணும்|சேஞ்ச்)/u,
    /\b(?:landmark\s*change)\b/i,
    /(?:ಹೆಗ್ಗುರುತನ್ನು|ಹೆಗ್ಗುರುತು)\s*(?:ಬದಲಾಯಿಸಿ|ಬದಲಿ\s*ಮಾಡಿ|ಚೇಂಜ್)/u,
    /\b(?:landmark\s*change)\b/i,
    /(?:लैंडमार्क|पहचान\s*चिह्न|नजदीकी\s*स्थान)\s*(?:बदलो|बदलना|बदलिए|चेंज)/u,
    /\b(?:landmark\s*(?:badlo|badliye|change))\b/i,
  ],

  [CORRECTION_INTENTS.UPDATE_DESCRIPTION]: [
    /\b(?:change|update|correct|modify|edit|rephrase)\s*(?:my\s*|the\s*|our\s*)?(?:complaint\s*)?(?:description|problem\s*description|issue\s*details?)\b/i,
    /(?:விளக்கத்தை|விளக்கம்|பிரச்சனை\s*விவரத்தை)\s*(?:மாற்று|மாத்து|புதுப்பி|மாத்தணும்|சேஞ்ச்)/u,
    /\b(?:description\s*change)\b/i,
    /(?:ವಿವರಣೆಯನ್ನು|ವಿವರಣೆ)\s*(?:ಬದಲಾಯಿಸಿ|ನವೀಕರಿಸಿ|ಬದಲಿ\s*ಮಾಡಿ|ಚೇಂಜ್)/u,
    /\b(?:description\s*change)\b/i,
    /(?:विवरण|शिकायत\s*का\s*विवरण)\s*(?:बदलो|बदलना|बदलिए|अपडेट|चेंज)/u,
    /\b(?:description\s*(?:badlo|badliye|change))\b/i,
  ],
};

// Ambiguous correction keywords without a specified field (e.g., "Change it", "That is wrong")
const AMBIGUOUS_CORRECTION_PATTERNS = [
  /\b(?:change\s+it|change\s+that|modify\s+it|correct\s+it|make\s+a\s+change|that(?:'s|\s+is)?\s+wrong|not\s+correct|incorrect)\b/i,
  /(?:அதை\s*மாத்து|மாத்தணும்|தவறு|தப்பா\s*இருக்கு)/u,
  /(?:ಅದನ್ನು\s*ಬದಲಾಯಿಸಿ|ತಪ್ಪಾಗಿದೆ)/u,
  /(?:उसे\s*बदलो|यह\s*गलत\s*है|गलत\s*हो\s*गया)/u,
];

/**
 * Detects whether the citizen's speech expresses a correction command or natural-language value correction.
 *
 * @param {string} text - Raw or normalized citizen speech
 * @param {string} [language='en'] - 'en' | 'ta' | 'kn' | 'hi'
 * @param {Object} [context={}] - { currentDraft, activeStep }
 * @returns {Object} Analysis result
 */
export function detectVoiceCorrection(text, language = 'en', context = {}) {
  if (!text || typeof text !== 'string') {
    return { isCorrection: false };
  }

  const clean = text.trim();
  if (!clean) return { isCorrection: false };

  // 1. Check for Command Intents (Start Again, Go Back, Repeat, Change Field)
  for (const [intent, patterns] of Object.entries(INTENT_PATTERNS)) {
    for (const pat of patterns) {
      if (pat.test(clean)) {
        const mapping = INTENT_FIELD_STEP_MAP[intent];
        return {
          isCorrection: true,
          intent,
          targetStep: mapping ? mapping.step : null,
          targetField: mapping ? mapping.field : null,
          requiresConfirmation: intent === CORRECTION_INTENTS.START_AGAIN,
          confidence: 0.95,
        };
      }
    }
  }

  // 2. Natural-Language Value Correction: "The duration is ten days" / "duration is 10 days"
  const durationMatch = clean.match(
    /\b(?:the\s+)?duration\s+(?:is|was|=)?\s*([0-9]+\s*(?:days?|weeks?|months?|hours?)|[a-zA-Z\s]+days?|[a-zA-Z\s]+weeks?)\b/i
  );
  if (durationMatch && durationMatch[1]) {
    return {
      isCorrection: true,
      intent: CORRECTION_INTENTS.VALUE_CORRECTION,
      targetStep: QUESTION_STEPS.DURATION,
      targetField: 'problemDuration',
      directValue: durationMatch[1].trim(),
      valueCorrectionType: 'replace',
      confidence: 0.92,
    };
  }

  // 3. Natural-Language Value Correction: "The village is X, not Y" / "village is X"
  const villageNotMatch = clean.match(
    /\b(?:the\s+)?village\s+(?:is|peyar)?\s*([a-zA-Z\u0B80-\u0BFF\s]+?)\s*,\s*(?:not|illai|alla|nahi)\b/i
  );
  if (villageNotMatch && villageNotMatch[1]) {
    const cand = villageNotMatch[1].trim();
    return {
      isCorrection: true,
      intent: CORRECTION_INTENTS.VALUE_CORRECTION,
      targetStep: QUESTION_STEPS.VILLAGE,
      targetField: 'village',
      directValue: cand,
      valueCorrectionType: 'replace',
      confidence: 0.92,
    };
  }

  const villageDirectMatch = clean.match(
    /\b(?:the\s+)?village\s+(?:is|peyar)\s+([a-zA-Z\u0B80-\u0BFF\s]{3,30})\b/i
  );
  if (villageDirectMatch && villageDirectMatch[1]) {
    const cand = villageDirectMatch[1].trim();
    return {
      isCorrection: true,
      intent: CORRECTION_INTENTS.VALUE_CORRECTION,
      targetStep: QUESTION_STEPS.VILLAGE,
      targetField: 'village',
      directValue: cand,
      valueCorrectionType: 'replace',
      confidence: 0.90,
    };
  }

  // 4. Natural-Language Value Correction: "The district is X, not Y" / "district is X"
  const districtNotMatch = clean.match(
    /\b(?:the\s+)?district\s+(?:is)?\s*([a-zA-Z\u0B80-\u0BFF\s]+?)\s*,\s*(?:not|illai|alla|nahi)\b/i
  );
  if (districtNotMatch && districtNotMatch[1]) {
    const cand = districtNotMatch[1].trim();
    return {
      isCorrection: true,
      intent: CORRECTION_INTENTS.VALUE_CORRECTION,
      targetStep: QUESTION_STEPS.DISTRICT,
      targetField: 'district',
      directValue: cand,
      valueCorrectionType: 'replace',
      confidence: 0.92,
    };
  }

  // 5. Natural-Language Description Append: "Add that the smell is very strong" / "Also add ..."
  const appendMatch = clean.match(
    /\b(?:add\s+that|please\s+add\s+that|also\s+add|also\s+note\s+that|மேலும்\s*சேர்க்கவும்|கூட\s*சேர்க்கவும்|ಇನ್ನೊಂದು\s*ಸೇರಿಸಿ|यह\s*भी\s*जोड़ें)\s+(.+)$/iu
  );
  if (appendMatch && appendMatch[1] && appendMatch[1].trim().length > 3) {
    return {
      isCorrection: true,
      intent: CORRECTION_INTENTS.VALUE_CORRECTION,
      targetStep: QUESTION_STEPS.PROBLEM,
      targetField: 'description',
      appendSnippet: appendMatch[1].trim(),
      valueCorrectionType: 'append',
      confidence: 0.90,
    };
  }

  // 6. Ambiguous command check: "Change it" / "That is wrong"
  const isAmbiguous = AMBIGUOUS_CORRECTION_PATTERNS.some((p) => p.test(clean));
  if (isAmbiguous) {
    return {
      isCorrection: true,
      intent: CORRECTION_INTENTS.AMBIGUOUS_CORRECTION,
      confidence: 0.80,
      requiresClarification: true,
    };
  }

  return { isCorrection: false };
}

/**
 * Calculates previous question step in QUESTION_ORDER for Back navigation.
 *
 * @param {string} currentStep
 * @returns {string | null} Previous step ID or null if already at first question
 */
export function getPreviousQuestionStep(currentStep) {
  if (currentStep === QUESTION_STEPS.CATEGORY) return QUESTION_STEPS.PROBLEM;
  const idx = QUESTION_ORDER.indexOf(currentStep);
  if (idx <= 0) return null;
  return QUESTION_ORDER[idx - 1];
}

export const voiceCorrectionService = {
  CORRECTION_INTENTS,
  INTENT_FIELD_STEP_MAP,
  detectVoiceCorrection,
  getPreviousQuestionStep,
};

export default voiceCorrectionService;
