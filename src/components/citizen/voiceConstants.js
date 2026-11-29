/**
 * @file voiceConstants.js
 * @description Constants and helpers for the NagarMitra AI Voice Complaint system.
 */

export const MAX_RECORDING_SECONDS = 120;

export const VOICE_STATES = {
  IDLE: 'IDLE',
  RECORDING: 'RECORDING',
  AUDIO_READY: 'AUDIO_READY',
  TRANSCRIBING: 'TRANSCRIBING',
  TRANSCRIPT_READY: 'TRANSCRIPT_READY',
  PROCESSING_PLACEHOLDER: 'PROCESSING_PLACEHOLDER',
  ERROR: 'ERROR',
};

/**
 * Explicit state machine states for the Conversational Voice Assistant.
 * These states are mutually exclusive — only one may be active at a time.
 *
 * IDLE              → Shows welcome screen; no audio; user selects language then clicks Start.
 * SPEAKING_QUESTION → TTS playing the current question; mic disabled.
 * READY_TO_LISTEN   → TTS finished; waiting for citizen to press the Mic button.
 * REQUESTING_MIC    → getUserMedia() in progress.
 * RECORDING         → MediaRecorder actively capturing; stop button visible.
 * TRANSCRIBING      → Audio submitted to Sarvam STT; spinner shown.
 * CONFIRMING_ANSWER → Transcript returned; citizen can Accept / Edit / Retry.
 * PROCESSING_ANSWER → Accepted answer merging into draft; next question selected.
 * COLLECTING_GPS    → GPS permission / confirmation step.
 * COLLECTING_PHOTO  → Optional photo attachment step.
 * REVIEWING         → Complete review before final submission.
 * ERROR             → Error shown; citizen can retry current step.
 * CANCELLED         → Conversation cancelled; all resources released.
 */
export const ASSISTANT_STATES = {
  IDLE: 'IDLE',
  SPEAKING_QUESTION: 'SPEAKING_QUESTION',
  READY_TO_LISTEN: 'READY_TO_LISTEN',
  REQUESTING_MIC: 'REQUESTING_MIC',
  RECORDING: 'RECORDING',
  TRANSCRIBING: 'TRANSCRIBING',
  CONFIRMING_ANSWER: 'CONFIRMING_ANSWER',
  PROCESSING_ANSWER: 'PROCESSING_ANSWER',
  COLLECTING_GPS: 'COLLECTING_GPS',
  COLLECTING_PHOTO: 'COLLECTING_PHOTO',
  REVIEWING: 'REVIEWING',
  ERROR: 'ERROR',
  CANCELLED: 'CANCELLED',
};

export const INTAKE_MODES = {
  TYPE: 'TYPE',
  VOICE_ASSISTANT: 'VOICE_ASSISTANT',
};

export const QUESTION_STEPS = {
  PROBLEM: 'problem',
  CATEGORY: 'category',
  PROBLEM_TYPE: 'problem_type',
  DURATION: 'duration',
  DISTRICT: 'district',
  VILLAGE: 'village',
  LANDMARK: 'landmark',
  VISIBILITY: 'visibility',
  DETAIL: 'detail',
};

export const QUESTION_ORDER = [
  QUESTION_STEPS.PROBLEM,
  QUESTION_STEPS.PROBLEM_TYPE,
  QUESTION_STEPS.DURATION,
  QUESTION_STEPS.DISTRICT,
  QUESTION_STEPS.VILLAGE,
  QUESTION_STEPS.LANDMARK,
  QUESTION_STEPS.VISIBILITY,
];

/**
 * Centralized schema validation rules for mandatory and optional complaint fields.
 */
export const MANDATORY_COMPLAINT_FIELDS = ['category', 'description', 'district', 'village'];
export const OPTIONAL_COMPLAINT_FIELDS = ['landmark', 'problemDuration', 'title', 'visibility'];

/**
 * Configurable thresholds for Voice Activity Detection (VAD) and natural pause management.
 */
export const VAD_CONFIG = {
  silenceThresholdMs: 2500, // natural conversational pause window (2.5s)
  activeSpeechGraceMs: 1400, // additional grace if speech recognition recently saw interim text
  minSpeechDurationMs: 500, // minimum speech required before silence detection activates
  volumeThreshold: 0.02, // RMS audio energy threshold
  maxRecordingSeconds: 120, // hard ceiling
};

/**
 * Creates an isolated, clean complaint draft with empty strings for all fields.
 * Guarantees that a new complaint never inadvertently reuses prior complaint fields.
 *
 * @param {Object} [overrides={}]
 * @returns {Object} Fresh draft object
 */
export function createFreshComplaintDraft(overrides = {}) {
  return {
    title: '',
    description: '',
    category: '', // Explicitly empty — never prefilled with 'roads'
    problemType: '',
    district: '',
    village: '',
    landmark: '',
    problemDuration: '',
    visibility: 'PUBLIC',
    ...overrides,
  };
}

/**
 * Validates complete complaint fields against mandatory requirements.
 * Ensures no required field can be silently bypassed before final citizen review.
 *
 * @param {Object} draft - Complaint draft to validate
 * @returns {{ isValid: boolean, missingFields: string[] }}
 */
export function validateComplaintDraft(draft = {}) {
  const missingFields = [];

  if (!draft.category || !String(draft.category).trim() || draft.category === 'other_pending') {
    missingFields.push('category');
  }
  if (!draft.description || String(draft.description).trim().length < 10) {
    missingFields.push('description');
  }
  if (!draft.district || !String(draft.district).trim()) {
    missingFields.push('district');
  }
  if (!draft.village || !String(draft.village).trim()) {
    missingFields.push('village');
  }

  return {
    isValid: missingFields.length === 0,
    missingFields,
  };
}

/**
 * Question step definition and metadata contract (Step 1)
 */
export const QUESTION_STEP_DEFINITIONS = {
  [QUESTION_STEPS.PROBLEM]: {
    id: QUESTION_STEPS.PROBLEM,
    field: 'description',
    isMandatory: true,
    isComplete: (draft) => Boolean(draft.description && draft.description.trim().length >= 5),
  },
  [QUESTION_STEPS.CATEGORY]: {
    id: QUESTION_STEPS.CATEGORY,
    field: 'category',
    isMandatory: true,
    isComplete: (draft) => Boolean(draft.category && String(draft.category).trim() && draft.category !== 'other_pending'),
  },
  [QUESTION_STEPS.PROBLEM_TYPE]: {
    id: QUESTION_STEPS.PROBLEM_TYPE,
    field: 'problemType',
    isMandatory: false,
    isComplete: (draft) => Boolean(draft.problemType && String(draft.problemType).trim()),
  },
  [QUESTION_STEPS.DURATION]: {
    id: QUESTION_STEPS.DURATION,
    field: 'problemDuration',
    isMandatory: false,
    isComplete: (draft) => Boolean(draft.problemDuration && String(draft.problemDuration).trim()),
  },
  [QUESTION_STEPS.DISTRICT]: {
    id: QUESTION_STEPS.DISTRICT,
    field: 'district',
    isMandatory: true,
    isComplete: (draft) => Boolean(draft.district && String(draft.district).trim()),
  },
  [QUESTION_STEPS.VILLAGE]: {
    id: QUESTION_STEPS.VILLAGE,
    field: 'village',
    isMandatory: true,
    isComplete: (draft) => Boolean(draft.village && String(draft.village).trim()),
  },
  [QUESTION_STEPS.DETAIL]: {
    id: QUESTION_STEPS.DETAIL,
    field: 'description',
    isMandatory: false,
    isComplete: (draft) => Boolean(draft.description && draft.description.trim().length >= 20),
  },
  [QUESTION_STEPS.LANDMARK]: {
    id: QUESTION_STEPS.LANDMARK,
    field: 'landmark',
    isMandatory: false,
    isComplete: (draft) => Boolean(draft.landmark && String(draft.landmark).trim()),
  },
  [QUESTION_STEPS.VISIBILITY]: {
    id: QUESTION_STEPS.VISIBILITY,
    field: 'visibility',
    isMandatory: true,
    isComplete: (draft) => Boolean(draft.visibility && String(draft.visibility).trim()),
  },
};

/**
 * Deterministic category classification for voice answers (Step 3).
 * Maps citizen answers to supported category IDs:
 * - 'roads'
 * - 'water'
 * - 'drainage'
 * - 'garbage'
 * - 'streetlights'
 * - 'other'
 *
 * @param {string} transcript - Citizen answer transcript
 * @param {string} [language='en'] - Citizen language
 * @param {Object} [currentDraft={}] - Accumulated draft for contextual inference
 * @returns {{ category: string|null, confidence: number, isAmbiguous: boolean }}
 */
export function classifyCategoryAnswer(transcript = '', language = 'en', currentDraft = {}) {
  if (!transcript || typeof transcript !== 'string' || !transcript.trim()) {
    return { category: null, confidence: 0, isAmbiguous: true };
  }
  const text = transcript.toLowerCase().trim();

  // 1. Direct patterns for each category schema
  const categoryRules = [
    {
      id: 'roads',
      patterns: [
        /\b(road\s*damage|damaged\s*road|pothole|potholes|road|roads|tar\s*road|street\s*broken|broken\s*road|bad\s*road|highway|footpath|pavement|traffic)\b/i,
        /(சாலை|ரோடு|பள்ளம்|குழி|சாலை\s*சேதம்|ரோடு\s*சேதம்)/u,
        /(ರಸ್ತೆ|ಗುಂಡಿ|ಹಾಳಾದ\s*ರಸ್ತೆ|ರಸ್ತೆ\s*ದುರಸ್ತಿ|ರಸ್ತೆ\s*ಸಮಸ್ಯೆ)/u,
        /(सड़क|गड्ढा|रास्ता|टूटी\s*सड़क|सड़क\s*खराब|गड्ढे|सड़क\s*मरम्मत)/u,
      ],
    },
    {
      id: 'water',
      patterns: [
        /\b(water\s*leakage|leaking\s*pipe|water\s*leak|leakage|water|drinking\s*water|pipeline|pipe|burst|tap|contamination|water\s*supply|no\s*water|dirty\s*water|overflowing\s*pipe)\b/i,
        /(தண்ணீர்|குடிநீர்|குழாய்|கசிவு|தண்ணி|நீர்|தண்ணீர்\s*கசிவு|தண்ணி\s*பிரச்சனை)/u,
        /(ನೀರು|ಕುಡಿಯುವ\s*ನೀರು|ಪೈಪ್|ಸೋರಿಕೆ|ನೀರಿನ\s*ಸೋರಿಕೆ|ನೀರು\s*ಬರ್ತಿಲ್ಲ)/u,
        /(पानी|जल|नल|पाइप|रिसाव|सप्लाई|लीकेज|पानी\s*का\s*रिसाव|पानी\s*की\s*समस्या)/u,
      ],
    },
    {
      id: 'drainage',
      patterns: [
        /\b(blocked\s*drain|drain\s*blocked|clogged\s*drain|drain|drainage|sewage|sewer|gutter|manhole|clogged|overflowing\s*drain|drain\s*overflow|stagnant\s*water|waste\s*water)\b/i,
        /(கழிவுநீர்|சாக்கடை|வடிகால்|அடைப்பு|சாக்கடை\s*அடைப்பு|வடிகால்\s*அடைப்பு)/u,
        /(ಚರಂಡಿ|ಒಳಚರಂಡಿ|ಕೊಳೆನೀರು|ಕಟ್ಟಿಕೊಂಡಿದೆ|ಚರಂಡಿ\s*ತುಂಬಿ)/u,
        /(नाली|सीवर|सीवेज|गंदा\s*पानी|नाली\s*जाम|जाम|नाली\s*उफान)/u,
      ],
    },
    {
      id: 'garbage',
      patterns: [
        /\b(garbage\s*not\s*collected|garbage|waste|trash|bin|rubbish|dump|cleaning|sanitation|litter|dustbin|waste\s*disposal|not\s*collected)\b/i,
        /(குப்பை|கழிவு|தூய்மை|குப்பை\s*அள்ளவில்லை|குப்பை\s*தொட்டி)/u,
        /(ಕಸ|ತ್ಯಾಜ್ಯ|ಕಸ\s*ವಿಲೇವಾರಿ|ಕಸ\s*ತುಂಬಿದೆ|ಸ್ವಚ್ಛತೆ)/u,
        /(कचरा|कूड़ा|सफाई|कूड़ेदान|कचरा\s*नहीं\s*उठाया|कूड़ा\s*कचरा)/u,
      ],
    },
    {
      id: 'streetlights',
      patterns: [
        /\b(street\s*light\s*not\s*working|street\s*light|streetlight|streetlights|lamp|light|lights|electric\s*pole|pole|dark|bulb|lamp\s*post|street\s*lamp)\b/i,
        /(தெருவிளக்கு|விளக்கு|மின்கம்பம்|லைட்|எரியவில்லை|விளக்கு\s*எரியல)/u,
        /(ಬೀದಿ\s*ದೀಪ|ದೀಪ|ಕಂಬ|ಲೈಟ್|ಉರಿಯುತ್ತಿಲ್ಲ|ಬೀದಿ\s*ಲೈಟ್)/u,
        /(स्ट्रीट\s*लाइट|बत्ती|खंभा|बिजली|काम\s*नहीं\s*कर\s*रही|लाइट\s*बंद)/u,
      ],
    },
    {
      id: 'other',
      patterns: [
        /\b(other|general|something\s*else|none\s*of\s*these|different\s*issue|different\s*problem|general\s*civic)\b/i,
        /(மற்றவை|வேறு\s*பிரச்சனை|பொது)/u,
        /(ಇತರ|ಬೇರೆ\s*ಸಮಸ್ಯೆ|ಸಾಮಾನ್ಯ)/u,
        /(अन्य|दूसरा|सामान्य\s*समस्या)/u,
      ],
    },
  ];

  for (const rule of categoryRules) {
    for (const pattern of rule.patterns) {
      if (pattern.test(text)) {
        return { category: rule.id, confidence: 0.95, isAmbiguous: false };
      }
    }
  }

  // 2. Context-aware fallback: combine prior description with this answer
  if (currentDraft && currentDraft.description) {
    const combined = `${currentDraft.description} ${text}`.toLowerCase();
    for (const rule of categoryRules) {
      for (const pattern of rule.patterns) {
        if (pattern.test(combined)) {
          return { category: rule.id, confidence: 0.75, isAmbiguous: false };
        }
      }
    }
  }

  // 3. Fallback for non-empty citizen response: map to 'other' so intake is not trapped in loop
  if (text.length >= 3) {
    return { category: 'other', confidence: 0.50, isAmbiguous: false };
  }

  return { category: null, confidence: 0, isAmbiguous: true };
}

/**
 * Single centralized source of truth for conversational question ordering and skip conditions.
 *
 * Question sequence:
 * 1. PROBLEM: Initial problem description
 * 2. CATEGORY: If category is unknown or ambiguous
 * 3. DISTRICT: If district is unknown
 * 4. VILLAGE: If village is unknown
 * 5. DETAIL: If description is too brief (< 20 characters) and not yet completed
 * 6. DURATION: Problem duration (optional, asked if not yet provided)
 * 7. LANDMARK: Landmark or street clarification (optional, asked if not yet provided)
 * 8. COMPLETE: All conversational intake complete; proceed to GPS
 *
 * @param {Object} currentDraft - Current accumulated complaint draft
 * @param {string} [justDoneStep=null] - The step that was just completed
 * @param {Object} [completedSteps={}] - Map of step IDs that have already been completed
 * @returns {string|null} Next question step ID, or null if all questions completed
 */
export function getNextQuestionStep(currentDraft = {}, justDoneStep = null, completedSteps = {}) {
  const isDone = (step) => Boolean(completedSteps && completedSteps[step]) || (justDoneStep === step);

  // 1. Initial problem description must always be asked first
  const hasDescription = Boolean(currentDraft.description && currentDraft.description.trim().length >= 5);
  if (!hasDescription && !isDone(QUESTION_STEPS.PROBLEM)) {
    return QUESTION_STEPS.PROBLEM;
  }

  // 2. Category clarification: only if category is not set and clarification is genuinely necessary
  const hasCategory = Boolean(
    currentDraft.category &&
    String(currentDraft.category).trim() &&
    currentDraft.category !== 'other_pending'
  );
  if (!hasCategory && !isDone(QUESTION_STEPS.CATEGORY)) {
    return QUESTION_STEPS.CATEGORY;
  }

  // 2. Problem type question (Question 2 in flow)
  const hasProblemType = Boolean(currentDraft.problemType && String(currentDraft.problemType).trim());
  if (!hasProblemType && !isDone(QUESTION_STEPS.PROBLEM_TYPE)) {
    return QUESTION_STEPS.PROBLEM_TYPE;
  }

  // 3. Problem duration (Question 3 in flow)
  const hasDuration = Boolean(currentDraft.problemDuration && String(currentDraft.problemDuration).trim());
  if (!hasDuration && !isDone(QUESTION_STEPS.DURATION)) {
    return QUESTION_STEPS.DURATION;
  }

  // 4. District question (Question 4 in flow)
  const hasDistrict = Boolean(currentDraft.district && String(currentDraft.district).trim());
  if (!hasDistrict && !isDone(QUESTION_STEPS.DISTRICT)) {
    return QUESTION_STEPS.DISTRICT;
  }

  // 5. Village question (Question 5 in flow)
  const hasVillage = Boolean(currentDraft.village && String(currentDraft.village).trim());
  if (!hasVillage && !isDone(QUESTION_STEPS.VILLAGE)) {
    return QUESTION_STEPS.VILLAGE;
  }

  // 6. Landmark (Question 6 in flow)
  const hasLandmark = Boolean(currentDraft.landmark && String(currentDraft.landmark).trim());
  if (!hasLandmark && !isDone(QUESTION_STEPS.LANDMARK)) {
    return QUESTION_STEPS.LANDMARK;
  }

  // 7. Complaint visibility (Question 7 in flow)
  if (!isDone(QUESTION_STEPS.VISIBILITY)) {
    return QUESTION_STEPS.VISIBILITY;
  }

  // All 7 question steps satisfied
  return null;
}

/**
 * Formats seconds into MM:SS string
 * @param {number} totalSeconds
 * @returns {string}
 */
export function formatDuration(totalSeconds) {
  const safeSeconds = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const mins = Math.floor(safeSeconds / 60);
  const secs = safeSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}


