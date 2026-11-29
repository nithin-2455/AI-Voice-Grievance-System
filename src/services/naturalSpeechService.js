/**
 * @file naturalSpeechService.js
 * @description Dedicated service for Feature 5: Natural & Code-Mixed Speech Understanding.
 *
 * Provides conservative normalization and lightweight heuristic code-mix detection
 * for citizen voice transcripts in English, Tamil, Kannada, and Hindi.
 *
 * NOTE: This is an application-level linguistic analysis layer, not a trained ML/NLP model.
 * It is deterministic, explainable, and privacy-preserving.
 */

// Unicode regex ranges for supported Indic scripts
export const SCRIPT_REGEXES = {
  ta: /[\u0B80-\u0BFF]/g, // Tamil script
  kn: /[\u0C80-\u0CFF]/g, // Kannada script
  hi: /[\u0900-\u097F]/g, // Devanagari script (Hindi)
  en: /[a-zA-Z]/g,         // Latin script (English)
};

// Common civic tokens frequently used in Indian code-mixed speech
export const CIVIC_ENGLISH_TOKENS = new Set([
  'road', 'street', 'pothole', 'potholes', 'light', 'lights', 'water', 'pipe',
  'pipeline', 'leakage', 'drainage', 'gutter', 'garbage', 'waste', 'trash',
  'bus', 'stop', 'stand', 'area', 'problem', 'issue', 'complaint', 'work',
  'current', 'power', 'pole', 'bridge', 'hospital', 'school', 'ward',
  'nagar', 'colony', 'corner', 'cross', 'main', 'lane', 'traffic', 'signal',
]);

// Common transliterated particles in code-mixed colloquial speech
export const TRANSLITERATED_PARTICLES = {
  ta: new Set([
    'enga', 'engal', 'theru', 'theruvula', 'roadla', 'streetla', 'pakkathula',
    'irukku', 'irukanga', 'aagala', 'mudiyala', 'romba', 'mosama', 'neraya',
    'pallam', 'varala', 'illa', 'thaan', 'kudunga', 'pannunga', 'keta',
  ]),
  kn: new Set([
    'namma', 'nam', 'illi', 'illide', 'alli', 'roadalli', 'streetalli',
    'thumba', 'tumba', 'halagide', 'beku', 'illa', 'aagilla', 'agilla',
    'gundi', 'gundigalu', 'samassye', 'kodi', 'madi', 'jana',
  ]),
  hi: new Set([
    'hamare', 'hamara', 'humare', 'area', 'mein', 'me', 'hai', 'hain',
    'bohot', 'bahut', 'kharab', 'paani', 'pani', 'kachra', 'gaddha',
    'gaddhe', 'karo', 'kijiye', 'nahi', 'aaraha', 'araha',
  ]),
};

/**
 * Conservatively normalizes transcript text without modifying meaning or vocabulary.
 * Normalizes excessive whitespace and repeated punctuation artifacts while strictly preserving
 * all Tamil, Kannada, Hindi, and English words.
 *
 * @param {string} text - Raw transcript
 * @returns {string} - Cleaned transcript
 */
export function normalizeTranscript(text) {
  if (typeof text !== 'string') return '';
  const trimmed = text.trim();
  if (!trimmed) return '';

  return trimmed
    // Normalize line breaks and tabs into spaces
    .replace(/[\r\n\t]+/g, ' ')
    // Normalize spaces before punctuation
    .replace(/\s+([,.:;?!])/g, '$1')
    // Normalize repeated punctuation produced by speech pauses
    .replace(/,{2,}/g, ',')
    .replace(/\.{2,}/g, '.')
    .replace(/\?{2,}/g, '?')
    .replace(/!{2,}/g, '!')
    // Ensure clean single space after comma/period if followed by a letter/word
    .replace(/,([^\s])/g, ', $1')
    .replace(/\.([^\s\d])/g, '. $1')
    // Normalize excessive multiple spaces
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/**
 * Counts characters for each supported script
 * @param {string} text
 * @returns {{ ta: number, kn: number, hi: number, en: number }}
 */
export function countScripts(text) {
  if (typeof text !== 'string') {
    return { ta: 0, kn: 0, hi: 0, en: 0 };
  }

  const taMatches = text.match(SCRIPT_REGEXES.ta);
  const knMatches = text.match(SCRIPT_REGEXES.kn);
  const hiMatches = text.match(SCRIPT_REGEXES.hi);
  const enMatches = text.match(SCRIPT_REGEXES.en);

  return {
    ta: taMatches ? taMatches.length : 0,
    kn: knMatches ? knMatches.length : 0,
    hi: hiMatches ? hiMatches.length : 0,
    en: enMatches ? enMatches.length : 0,
  };
}

/**
 * Extracts Latin word tokens from a text string
 * @param {string} text
 * @returns {string[]}
 */
export function extractLatinWords(text) {
  if (typeof text !== 'string') return [];
  const matches = text.match(/[a-zA-Z]+/g);
  return matches ? matches.map((w) => w.toLowerCase()) : [];
}

/**
 * Detects whether a transcript exhibits code-mixing.
 *
 * Rules:
 * 1. An Indic selected language (Tamil/Kannada/Hindi) with Latin-script words (e.g. "street", "road") -> Code-mixed
 * 2. An Indic selected language written in Latin script with transliterated tokens + English -> Code-mixed
 * 3. Pure Indic script without Latin words -> Not code-mixed
 * 4. Pure English script with English selected language -> Not code-mixed
 *
 * @param {string} text - Transcript text
 * @param {string} selectedLanguage - 'en' | 'ta' | 'kn' | 'hi'
 * @returns {{ isCodeMixed: boolean, detectedLanguages: string[] }}
 */
export function detectCodeMixing(text, selectedLanguage = 'en') {
  const normLang = (selectedLanguage || 'en').toLowerCase().trim();
  const validLang = ['en', 'ta', 'kn', 'hi'].includes(normLang) ? normLang : 'en';

  if (!text || typeof text !== 'string' || !text.trim()) {
    return {
      isCodeMixed: false,
      detectedLanguages: [validLang],
    };
  }

  const counts = countScripts(text);
  const latinWords = extractLatinWords(text);
  const detectedLanguages = new Set([validLang]);

  // Case A: Selected language is Tamil
  if (validLang === 'ta') {
    // Has Tamil script characters
    if (counts.ta > 0) {
      // If text also contains Latin English words
      if (counts.en >= 2 && latinWords.length >= 1) {
        detectedLanguages.add('en');
        return {
          isCodeMixed: true,
          detectedLanguages: Array.from(detectedLanguages),
        };
      }
      return {
        isCodeMixed: false,
        detectedLanguages: ['ta'],
      };
    }

    // Tanglish / Romanized Tamil: Latin script used while language is Tamil
    if (counts.en > 0) {
      const hasTamilParticles = latinWords.some((w) => TRANSLITERATED_PARTICLES.ta.has(w));
      const hasCivicEnglish = latinWords.some((w) => CIVIC_ENGLISH_TOKENS.has(w));
      if (hasTamilParticles || (hasCivicEnglish && latinWords.length > 2)) {
        detectedLanguages.add('en');
        return {
          isCodeMixed: true,
          detectedLanguages: ['ta', 'en'],
        };
      }
    }

    return {
      isCodeMixed: false,
      detectedLanguages: ['ta'],
    };
  }

  // Case B: Selected language is Kannada
  if (validLang === 'kn') {
    if (counts.kn > 0) {
      if (counts.en >= 2 && latinWords.length >= 1) {
        detectedLanguages.add('en');
        return {
          isCodeMixed: true,
          detectedLanguages: Array.from(detectedLanguages),
        };
      }
      return {
        isCodeMixed: false,
        detectedLanguages: ['kn'],
      };
    }

    if (counts.en > 0) {
      const hasKannadaParticles = latinWords.some((w) => TRANSLITERATED_PARTICLES.kn.has(w));
      const hasCivicEnglish = latinWords.some((w) => CIVIC_ENGLISH_TOKENS.has(w));
      if (hasKannadaParticles || (hasCivicEnglish && latinWords.length > 2)) {
        detectedLanguages.add('en');
        return {
          isCodeMixed: true,
          detectedLanguages: ['kn', 'en'],
        };
      }
    }

    return {
      isCodeMixed: false,
      detectedLanguages: ['kn'],
    };
  }

  // Case C: Selected language is Hindi
  if (validLang === 'hi') {
    if (counts.hi > 0) {
      if (counts.en >= 2 && latinWords.length >= 1) {
        detectedLanguages.add('en');
        return {
          isCodeMixed: true,
          detectedLanguages: Array.from(detectedLanguages),
        };
      }
      return {
        isCodeMixed: false,
        detectedLanguages: ['hi'],
      };
    }

    if (counts.en > 0) {
      const hasHindiParticles = latinWords.some((w) => TRANSLITERATED_PARTICLES.hi.has(w));
      const hasCivicEnglish = latinWords.some((w) => CIVIC_ENGLISH_TOKENS.has(w));
      if (hasHindiParticles || (hasCivicEnglish && latinWords.length > 2)) {
        detectedLanguages.add('en');
        return {
          isCodeMixed: true,
          detectedLanguages: ['hi', 'en'],
        };
      }
    }

    return {
      isCodeMixed: false,
      detectedLanguages: ['hi'],
    };
  }

  // Case D: Selected language is English ('en')
  if (validLang === 'en') {
    // If English transcript contains Indic characters
    let hasIndic = false;
    if (counts.ta >= 2) {
      detectedLanguages.add('ta');
      hasIndic = true;
    }
    if (counts.kn >= 2) {
      detectedLanguages.add('kn');
      hasIndic = true;
    }
    if (counts.hi >= 2) {
      detectedLanguages.add('hi');
      hasIndic = true;
    }

    return {
      isCodeMixed: hasIndic,
      detectedLanguages: Array.from(detectedLanguages),
    };
  }

  return {
    isCodeMixed: false,
    detectedLanguages: [validLang],
  };
}

/**
 * Analyzes and normalizes natural speech transcripts.
 *
 * @param {Object} params
 * @param {string} params.transcript - Spoken speech transcript from STT
 * @param {string} [params.language] - Selected language ('en', 'ta', 'kn', 'hi')
 * @returns {{
 *   originalTranscript: string,
 *   normalizedTranscript: string,
 *   language: string,
 *   isCodeMixed: boolean,
 *   detectedLanguages: string[],
 *   success: boolean,
 *   details?: Object,
 *   error?: string,
 *   message?: string
 * }}
 */
export function analyzeNaturalSpeech({ transcript, language = 'en' } = {}) {
  const normLang = (language || 'en').toLowerCase().trim();
  const safeLang = ['en', 'ta', 'kn', 'hi'].includes(normLang) ? normLang : 'en';

  if (!transcript || typeof transcript !== 'string' || !transcript.trim()) {
    return {
      originalTranscript: '',
      normalizedTranscript: '',
      language: safeLang,
      isCodeMixed: false,
      detectedLanguages: [safeLang],
      success: false,
      error: 'EMPTY_TRANSCRIPT',
      message: 'Transcript is empty or whitespace.',
    };
  }

  const originalTranscript = transcript;
  const normalizedTranscript = normalizeTranscript(transcript);
  const codeMixResult = detectCodeMixing(normalizedTranscript, safeLang);
  const scriptCounts = countScripts(normalizedTranscript);

  return {
    originalTranscript,
    normalizedTranscript,
    language: safeLang,
    isCodeMixed: codeMixResult.isCodeMixed,
    detectedLanguages: codeMixResult.detectedLanguages,
    success: true,
    details: {
      scriptCounts,
      hasIndicScript: scriptCounts.ta > 0 || scriptCounts.kn > 0 || scriptCounts.hi > 0,
      hasLatinScript: scriptCounts.en > 0,
      isNaturalConversational: true,
    },
  };
}

// ============================================================================
// STAGE 3: CONTEXTUAL DIALOGUE INTERPRETATION & ANAPHORA RESOLUTION
// ============================================================================

export const SAME_LOCATION_PATTERNS = [
  /\b(?:the\s+)?same\s+(?:street|road|place|location|area|spot)\b/i,
  /\b(?:as\s+)?(?:i\s+)?mentioned\s+(?:earlier|before|previously)\b/i,
  /\b(?:same\s+as\s+above)\b/i,
  /(முன்பு\s*சொன்ன\s*அதே|அதே\s*(?:ரோடு|சாலை|தெரு|இடம்|பகுதி))/u,
  /(ಅದೇ\s*(?:ರಸ್ತೆ|ಬೀದಿ|ಜಾಗ|ಸ್ಥಳ)|ಹಿಂದೆ\s*ಹೇಳಿದ\s*ಅದೇ)/u,
  /(वही\s*(?:सड़क|रास्ता|जगह)|पहले\s*बताया\s*वही)/u,
];

export const RELATIVE_LANDMARK_PATTERNS = [
  /\b(?:near|nearby|next\s+to|opposite|behind|in\s+front\s+of|beside|close\s+to)\b/i,
  /(?:அருகில்|எதிரில்|பக்கத்தில்|பின்னால்|pakathula|edhirla)/iu,
  /(?:ಹತ್ತಿರ|ಎದುರು|ಹಿಂದೆ|ಪಕ್ಕದಲ್ಲಿ|hattira|opposite\s+alli)/iu,
  /(?:के\s*पास|के\s*सामने|के\s*पीछे|paas\s*mein|saamne)/iu,
];

export const YESTERDAY_PATTERNS = [
  /\b(?:yesterday|it\s+happened\s+yesterday|started\s+yesterday|since\s+yesterday)\b/i,
  /(நேற்று|நேத்து|நேற்று\s*நடந்தது|நேற்றிலிருந்து)/u,
  /(ನಿನ್ನೆ|ನಿನ್ನೆಯಿಂದ|ನಿನ್ನೆ\s*ಆಗಿದೆ)/u,
  /(कल\s*से|कल\s*हुआ|कल\s*से\s*शुरू)/u,
];

const FILLER_PATTERNS = /\b(?:um|uh|er|hmm|dont\s*know|not\s*sure|no\s*idea|cant\s*say)\b/i;
const INDIC_UNCERTAIN_PATTERNS = /(தெரியாது|நிச்சயமில்லை|தெரியல|ಗೊತ್ತಿಲ್ಲ|ಖಚಿತವಿಲ್ಲ|पता\s*नहीं|मालूम\s*नहीं|शायद)/u;

/**
 * Context-aware answer interpretation that interprets answers relative to:
 * - Current question step
 * - Previously collected complaint details
 * - Conversational context (e.g., "The same street I mentioned earlier")
 *
 * @param {Object} params
 * @param {string} params.transcript - Citizen's spoken or typed answer
 * @param {string} params.questionStep - Current question step ID ('problem', 'district', 'village', 'detail', 'duration', 'landmark')
 * @param {Object} [params.currentDraft={}] - Existing accumulated complaint draft
 * @param {string} [params.language='en'] - Active conversation language
 * @param {Array} [params.history=[]] - Previous Q&A turns
 * @returns {Object} Interpreted result with updated fields, confidence, and auto-advance recommendation
 */
export function interpretContextualAnswer({
  transcript = '',
  questionStep = 'problem',
  currentDraft = {},
  language = 'en',
  history = [],
}) {
  const clean = normalizeTranscript(transcript);

  const result = {
    originalTranscript: transcript,
    cleanTranscript: clean,
    questionStep,
    extractedFields: {},
    isContextualLink: false,
    contextualLinkType: null,
    isAmbiguous: false,
    confidence: 0.85,
    shouldAutoAdvance: false,
    clarificationNeeded: null,
  };

  if (!clean || clean.length === 0) {
    result.isAmbiguous = true;
    result.confidence = 0.0;
    result.shouldAutoAdvance = false;
    return result;
  }

  // 1. Ambiguity & filler word check
  const isFiller = FILLER_PATTERNS.test(clean) || INDIC_UNCERTAIN_PATTERNS.test(clean);
  const words = clean.split(/\s+/).filter(Boolean);

  if (isFiller) {
    result.isAmbiguous = true;
    result.confidence = 0.35;
    result.clarificationNeeded = 'Could you please specify the details or location clearly?';
    return result;
  }

  // 2. Anaphoric / Relative Location handling ("The same street I mentioned earlier")
  const isSameLocation = SAME_LOCATION_PATTERNS.some((p) => p.test(clean));
  if (isSameLocation) {
    result.isContextualLink = true;
    result.contextualLinkType = 'same_location_reference';

    // Look for street/location in previous draft or history
    let resolvedStreet = null;
    const streetRegex = /(?:on|in|near|at|சாலை|ரோடு|தெரு|ರಸ್ತೆ|सड़क)\s+([A-Za-z0-9\s]+(?:road|street|nagar|colony|lane|cross|main|ரோடு|சாலை|தெரு|ರಸ್ತೆ|ಸಡಕ್))/i;
    const match = (currentDraft.description || currentDraft.title || '').match(streetRegex);
    if (match && match[1]) {
      resolvedStreet = match[1].trim();
    }

    if (questionStep === 'landmark') {
      result.extractedFields.landmark = resolvedStreet || 'Same street as mentioned earlier';
    } else if (questionStep === 'village' && resolvedStreet) {
      result.extractedFields.village = resolvedStreet;
    }
    result.confidence = 0.95;
    result.shouldAutoAdvance = true;
    return result;
  }

  // 3. Temporal duration ("Actually, it happened yesterday")
  const isYesterday = YESTERDAY_PATTERNS.some((p) => p.test(clean));
  if (isYesterday) {
    result.extractedFields.problemDuration = '1 day';
    result.isContextualLink = true;
    result.contextualLinkType = 'yesterday_duration';
    result.confidence = 0.95;
    result.shouldAutoAdvance = true;
    return result;
  }

  // 4. Relative landmark ("Near the school", "Opposite temple")
  const isRelativeLandmark = RELATIVE_LANDMARK_PATTERNS.some((p) => p.test(clean));
  if (isRelativeLandmark && (questionStep === 'landmark' || questionStep === 'village')) {
    result.extractedFields.landmark = clean;
    result.isContextualLink = true;
    result.contextualLinkType = 'relative_landmark';
    result.confidence = 0.92;
    result.shouldAutoAdvance = true;
    return result;
  }

  // 5. Short answers checking
  if (words.length < 2 && (questionStep === 'problem' || questionStep === 'detail')) {
    result.isAmbiguous = true;
    result.confidence = 0.45;
    result.shouldAutoAdvance = false;
    return result;
  }

  // Confident straightforward answer
  result.confidence = words.length >= 3 ? 0.90 : 0.80;
  result.shouldAutoAdvance = !result.isAmbiguous && clean.length >= 3;

  return result;
}

// ============================================================================
// STAGE 3: REAL-TIME BROWSER SPEECH RECOGNITION & SILENCE DETECTION (VAD)
// ============================================================================

/**
 * Checks if browser Web Speech API SpeechRecognition is available.
 * @returns {boolean}
 */
export function isBrowserSpeechRecognitionSupported() {
  if (typeof window === 'undefined') return false;
  return Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
}

/**
 * Creates a real-time live browser SpeechRecognition session for live word preview.
 * Runs in parallel with high-fidelity audio capture for instant feedback.
 *
 * @param {Object} options
 * @param {string} [options.language='en']
 * @param {Function} [options.onInterimResult] - Receives partial live words
 * @param {Function} [options.onFinalResult] - Receives finalized sentence
 * @param {Function} [options.onError]
 * @param {Function} [options.onEnd]
 * @returns {{ supported: boolean, stop: Function, abort: Function }}
 */
export function createLiveBrowserSpeechSession(options = {}) {
  const {
    language = 'en',
    onInterimResult,
    onFinalResult,
    onTranscriptUpdate,
    onSpeechActivity,
    onError,
    onEnd,
  } = options;

  if (typeof window === 'undefined') {
    return {
      supported: false,
      stop: () => {},
      abort: () => {},
      getAccumulatedTranscript: () => '',
      getFinalizedSegments: () => [],
    };
  }

  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) {
    return {
      supported: false,
      stop: () => {},
      abort: () => {},
      getAccumulatedTranscript: () => '',
      getFinalizedSegments: () => [],
    };
  }

  let recognition = null;
  let isActive = true;

  // 1. FINALIZED TRANSCRIPT SEGMENTS: Stable array of recognized final segments
  const finalizedSegments = [];

  // 2. CURRENT INTERIM TRANSCRIPT: The temporary partial text for the active utterance
  let currentInterim = '';

  // 3. COMPLETE SESSION TRANSCRIPT: Finalized segments plus latest interim segment
  function buildCompleteTranscript() {
    const finalized = finalizedSegments.filter(Boolean).join(' ').trim();
    const interim = (currentInterim || '').trim();
    if (finalized && interim) {
      return `${finalized} ${interim}`.trim();
    }
    return finalized || interim || '';
  }

  function broadcastUpdate() {
    const finalizedText = finalizedSegments.filter(Boolean).join(' ').trim();
    const fullText = buildCompleteTranscript();

    if (onTranscriptUpdate) {
      onTranscriptUpdate({
        finalizedSegments: [...finalizedSegments],
        finalizedText,
        interimText: currentInterim,
        completeTranscript: fullText,
      });
    }
  }

  function initRecognitionInstance() {
    if (!isActive) return;

    try {
      recognition = new SpeechRecognition();
      recognition.continuous = true;
      recognition.interimResults = true;

      const langMap = {
        en: 'en-IN',
        ta: 'ta-IN',
        kn: 'kn-IN',
        hi: 'hi-IN',
      };
      recognition.lang = langMap[language] || 'en-IN';

      recognition.onresult = (event) => {
        if (!isActive) return;

        let hasNewFinal = false;
        let newFinalForEvent = '';
        let latestInterim = '';

        for (let i = event.resultIndex; i < event.results.length; i++) {
          const item = event.results[i];
          const text = item && item[0] ? item[0].transcript : '';
          if (item.isFinal) {
            const cleanFinal = text ? text.trim() : '';
            // Only append non-empty final segments
            if (cleanFinal) {
              finalizedSegments.push(cleanFinal);
              newFinalForEvent += (newFinalForEvent ? ' ' : '') + cleanFinal;
              hasNewFinal = true;
            }
          } else {
            latestInterim += text;
          }
        }

        // When a final segment arrives, update currentInterim with pending interim
        currentInterim = latestInterim.trim();

        if (onSpeechActivity) onSpeechActivity();

        const fullText = buildCompleteTranscript();
        const allFinalized = finalizedSegments.filter(Boolean).join(' ').trim();

        if (hasNewFinal) {
          if (onFinalResult) {
            onFinalResult(newFinalForEvent, fullText, allFinalized);
          }
        }

        if (currentInterim) {
          if (onInterimResult) {
            onInterimResult(currentInterim, fullText);
          }
        }

        broadcastUpdate();
      };

      recognition.onerror = (event) => {
        if (!isActive) return;
        if (event.error === 'no-speech' || event.error === 'aborted') {
          // Normal pause or quiet period; preserved accumulated words are safe
          return;
        }
        if (onError) onError(event);
      };

      recognition.onend = () => {
        if (!isActive) return;
        // Natural pause: Chromium Web Speech API fires onend after ~2s pause even in continuous mode.
        // Retain the session's accumulated text and allow safe continuation.
        try {
          if (isActive) {
            recognition.start();
          }
        } catch (_) {
          setTimeout(() => {
            if (isActive) {
              try { recognition.start(); } catch (_) {}
            }
          }, 150);
        }
        if (onEnd) onEnd();
      };

      recognition.start();
    } catch (err) {
      console.warn('[LiveBrowserSpeech] Could not start SpeechRecognition:', err);
    }
  }

  initRecognitionInstance();

  return {
    supported: true,
    stop: () => {
      isActive = false;
      try { recognition.stop(); } catch (_) {}
    },
    abort: () => {
      isActive = false;
      try { recognition.abort(); } catch (_) {}
    },
    getAccumulatedTranscript: () => buildCompleteTranscript(),
    getFinalizedSegments: () => [...finalizedSegments],
  };
}

/**
 * Creates a cross-browser Voice Activity / Silence Detector using Web Audio API.
 * Automatically signals when the citizen has finished speaking without forcing manual clicks.
 * Ignores natural short pauses between clauses while preventing premature cutoffs.
 *
 * @param {MediaStream} mediaStream
 * @param {Object} options
 * @param {number} [options.silenceThresholdMs=2500] - Duration of silence before triggering end of answer (default: 2.5s)
 * @param {number} [options.minSpeechDurationMs=500] - Minimum speech before silence can be triggered
 * @param {number} [options.volumeThreshold=0.02] - RMS audio energy threshold
 * @param {Function} [options.onSpeechStart]
 * @param {Function} [options.onSilenceDetected]
 * @returns {{ stop: Function, hasSpoken: Function, notifySpeechActivity: Function, resetSilenceTimer: Function }}
 */
export function createSilenceDetector(mediaStream, options = {}) {
  const {
    silenceThresholdMs = 2500, // natural conversational pause window (2.5s)
    minSpeechDurationMs = 500,
    volumeThreshold = 0.02,
    onSpeechStart,
    onSilenceDetected,
  } = options;

  if (typeof window === 'undefined' || (!window.AudioContext && !window.webkitAudioContext)) {
    return {
      stop: () => {},
      hasSpoken: () => false,
      notifySpeechActivity: () => {},
      resetSilenceTimer: () => {},
    };
  }

  let audioContext = null;
  let isRunning = true;
  let hasSpoken = false;
  let speechStartTime = 0;
  let lastSoundTime = Date.now();
  let silenceTriggered = false;
  let rafId = null;
  const safeRAF = (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function')
    ? window.requestAnimationFrame.bind(window)
    : (typeof requestAnimationFrame === 'function' ? requestAnimationFrame : (cb) => setTimeout(cb, 16));
  const safeCAF = (typeof window !== 'undefined' && typeof window.cancelAnimationFrame === 'function')
    ? window.cancelAnimationFrame.bind(window)
    : (typeof cancelAnimationFrame === 'function' ? cancelAnimationFrame : (id) => clearTimeout(id));

  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    audioContext = new AudioCtx();
    const source = audioContext.createMediaStreamSource(mediaStream);
    const analyser = audioContext.createAnalyser();
    analyser.fftSize = 256;
    source.connect(analyser);

    const dataArray = new Uint8Array(analyser.frequencyBinCount);

    const checkVolume = () => {
      if (!isRunning) return;

      analyser.getByteTimeDomainData(dataArray);
      let sum = 0;
      for (let i = 0; i < dataArray.length; i++) {
        const val = (dataArray[i] - 128) / 128;
        sum += val * val;
      }
      const rms = Math.sqrt(sum / dataArray.length);

      const now = Date.now();
      if (rms > volumeThreshold) {
        lastSoundTime = now;
        silenceTriggered = false;
        if (!hasSpoken) {
          if (!speechStartTime) speechStartTime = now;
          if (now - speechStartTime >= minSpeechDurationMs) {
            hasSpoken = true;
            if (onSpeechStart) onSpeechStart();
          }
        }
      } else {
        if (!hasSpoken) {
          speechStartTime = 0;
        } else if (!silenceTriggered && now - lastSoundTime >= silenceThresholdMs) {
          silenceTriggered = true;
          if (onSilenceDetected) onSilenceDetected();
        }
      }

      rafId = safeRAF(checkVolume);
    };

    rafId = safeRAF(checkVolume);
  } catch (err) {
    console.warn('[SilenceDetector] Failed to initialize Web Audio Analyser:', err);
  }

  const notifySpeechActivity = () => {
    lastSoundTime = Date.now();
    silenceTriggered = false;
  };

  return {
    stop: () => {
      isRunning = false;
      if (rafId) safeCAF(rafId);
      if (audioContext && audioContext.state !== 'closed') {
        try { audioContext.close(); } catch (_) {}
      }
    },
    hasSpoken: () => hasSpoken,
    notifySpeechActivity,
    resetSilenceTimer: notifySpeechActivity,
  };
}

/**
 * Converts conversational speech into a concise, professional, grammatically clear civic complaint description.
 *
 * Requirements:
 * 1. Removes accidental stuttered/repeated words and phrases (e.g. "There is, there is").
 * 2. Removes verbal filler words without discarding any facts (locations, landmarks, problem nouns, duration).
 * 3. Preserves the original language (does not replace native Tamil/Kannada/Hindi with English).
 * 4. Combines fragmented statements into clean, structured sentences.
 * 5. Strictly prevents hallucinations — never invents dates, locations, damage, injuries, or causes.
 *
 * @param {string} rawText - Verbatim citizen speech transcript
 * @param {string} [language='en'] - 'en' | 'ta' | 'kn' | 'hi'
 * @returns {string} Clean, professional description
 */
export function cleanProfessionalDescription(rawText, language = 'en') {
  if (!rawText || typeof rawText !== 'string') return '';
  const initial = rawText.trim();
  if (!initial) return '';

  let text = normalizeTranscript(initial);

  // 1. Remove conversational filler words (English, Indic scripts, and Romanized/transliterated particles)
  text = text
    .replace(/\b(?:um|uh|er|hmm|ah|erm)\b/gi, '')
    .replace(/\b(?:actually|basically|you know|i mean|like|literally|honestly|sort of|kind of)\b/gi, '')
    .replace(/\b(?:matlab|yaar|bhai|arre|arrey|accha|acha)\b/gi, '')
    .replace(/\b(?:pa|nga|ma|da)\b/gi, '')
    .replace(/(?:வந்து|அதாவது|என்னன்னா|பாத்தீங்கன்னா|சொல்லப்போனா|ஆக்சுவலி)/gu, '')
    .replace(/(?:ಅಂದ್ರೆ|ಏನಂದ್ರೆ|ಹಾಗೆ|ನೋಡಿ|ಆಕ್ಚುವಲಿ)/gu, '')
    .replace(/(?:मतलब|जैसे कि|असल में|वो क्या है ना|सुनिए|एक्चुअली)/gu, '');

  // 2. Iteratively remove adjacent duplicate words and multi-word phrases (stutters / false starts)
  let prevText = '';
  let iterations = 0;
  while (prevText !== text && iterations < 5) {
    prevText = text;
    iterations++;
    // Remove adjacent duplicate two-to-three word phrases (e.g. "there is, there is" -> "there is")
    text = text.replace(/\b([a-zA-Z\u0B80-\u0BFF\u0C80-\u0CFF\u0900-\u097F]+(?:\s+[a-zA-Z\u0B80-\u0BFF\u0C80-\u0CFF\u0900-\u097F]+){1,2})(?:[\s,]+)\1\b/gi, '$1');
    // Remove adjacent duplicate single words (e.g. "water, water" -> "water")
    text = text.replace(/\b([a-zA-Z\u0B80-\u0BFF\u0C80-\u0CFF\u0900-\u097F]+)(?:[\s,]+)\1\b/gi, '$1');
  }

  // 3. Clean phrase-level verbal artifacts
  // e.g. "there is water leaking" -> "Water is leaking"
  text = text.replace(/^(?:there is|here is)\s+(water\s+leaking)/i, '$1');

  // 4. Clean up dangling commas and spacing after filler removal
  text = text
    .replace(/\s*,\s*,+/g, ',')
    .replace(/^\s*[,.:;]\s*/, '')
    .replace(/\s*[,]\s*([.!?])/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .trim();

  // 5. Sentence capitalization (for Latin script characters)
  text = text.replace(/(^\s*[a-z]|[.!?]\s*[a-z])/g, (c) => c.toUpperCase());

  // 6. Ensure valid terminal punctuation
  if (text.length > 0 && !/[.!?।]$/.test(text)) {
    text += '.';
  }

  return text;
}

export const naturalSpeechService = {
  analyzeNaturalSpeech,
  normalizeTranscript,
  detectCodeMixing,
  countScripts,
  extractLatinWords,
  interpretContextualAnswer,
  isBrowserSpeechRecognitionSupported,
  createLiveBrowserSpeechSession,
  createSilenceDetector,
  cleanProfessionalDescription,
  SAME_LOCATION_PATTERNS,
  RELATIVE_LANDMARK_PATTERNS,
  YESTERDAY_PATTERNS,
  SCRIPT_REGEXES,
  CIVIC_ENGLISH_TOKENS,
  TRANSLITERATED_PARTICLES,
};

export default naturalSpeechService;

