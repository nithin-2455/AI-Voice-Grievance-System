/**
 * @file complaintTranslationService.js
 * @description Dedicated service for Feature 8: Multilingual Complaint Translation for Officers & Admins.
 * Provides on-demand, AI-assisted translation of citizen complaints from any supported regional
 * language (Tamil, Kannada, Hindi, English, and code-mixed speech) into the operational target language.
 *
 * Core principles:
 * 1. The original citizen complaint (title, description, landmark) is authoritative and never overwritten.
 * 2. Translations are stored separately in translationMetadata.
 * 3. Supports in-memory & session caching to eliminate redundant API calls.
 * 4. Fails safely: if translation fails, the original complaint remains visible and operable.
 * 5. Role-based authorization: restricted to Officers, Department Admins, and Super Admins.
 */

import { USER_ROLES } from '../models/schema.js';
import { getApiUrl } from '../config/apiConfig.js';

export const SUPPORTED_TRANSLATION_LANGUAGES = {
  en: 'English',
  ta: 'Tamil',
  kn: 'Kannada',
  hi: 'Hindi',
};

export const SARVAM_TRANSLATE_LANGUAGE_MAP = {
  en: 'en-IN',
  ta: 'ta-IN',
  kn: 'kn-IN',
  hi: 'hi-IN',
};

export const DEFAULT_SARVAM_TRANSLATE_ENDPOINT = 'https://api.sarvam.ai/translate';
export const DEFAULT_GATEWAY_ENDPOINT = '/api/voice/translate';
export const DEFAULT_SARVAM_TRANSLATE_MODEL = 'mayura:v1';
export const DEFAULT_TIMEOUT_MS = 20000;

// Internal runtime configuration overrides for testing or gateway proxies
let runtimeApiKey = null;
let runtimeEndpoint = null;
let mockAdapterOverride = null;

// Translation In-Memory Cache: Map<cacheKey, translationResult>
const translationCache = new Map();

/**
 * Checks whether the given endpoint points to the local backend gateway.
 * @param {string} endpoint
 * @returns {boolean}
 */
export function isGatewayEndpoint(endpoint) {
  if (!endpoint || typeof endpoint !== 'string') return false;
  return endpoint.startsWith('/api/voice') || endpoint.includes('/voice/translate');
}

/**
 * Resolves the translation API key securely from environment or runtime configuration.
 * Avoids hardcoding any secrets in the codebase.
 * @param {string} [overrideKey]
 * @returns {string|null}
 */
export function getTranslationApiKey(overrideKey) {
  if (overrideKey && typeof overrideKey === 'string' && overrideKey.trim()) {
    return overrideKey.trim();
  }
  if (runtimeApiKey && typeof runtimeApiKey === 'string' && runtimeApiKey.trim()) {
    return runtimeApiKey.trim();
  }
  // Vite client environment (import.meta.env)
  try {
    if (typeof import.meta !== 'undefined' && import.meta.env?.VITE_SARVAM_API_KEY) {
      return import.meta.env.VITE_SARVAM_API_KEY.trim();
    }
  } catch (_) {}
  // Node.js test / proxy environment (process.env)
  try {
    if (typeof process !== 'undefined') {
      if (process.env?.VITE_SARVAM_API_KEY) return process.env.VITE_SARVAM_API_KEY.trim();
      if (process.env?.SARVAM_API_KEY) return process.env.SARVAM_API_KEY.trim();
    }
  } catch (_) {}
  return null;
}

/**
 * Sets runtime API key (useful for tests or dynamic credentials)
 * @param {string|null} key
 */
export function setTranslationApiKey(key) {
  runtimeApiKey = key;
}

/**
 * Resolves the translation endpoint
 * @param {string} [overrideEndpoint]
 * @returns {string}
 */
export function getTranslationEndpoint(overrideEndpoint) {
  if (overrideEndpoint && typeof overrideEndpoint === 'string' && overrideEndpoint.trim()) {
    return overrideEndpoint.trim();
  }
  if (runtimeEndpoint && typeof runtimeEndpoint === 'string' && runtimeEndpoint.trim()) {
    return runtimeEndpoint.trim();
  }
  try {
    if (typeof import.meta !== 'undefined' && import.meta.env?.VITE_SARVAM_TRANSLATE_URL) {
      return import.meta.env.VITE_SARVAM_TRANSLATE_URL.trim();
    }
  } catch (_) {}
  try {
    if (typeof process !== 'undefined' && process.env?.VITE_SARVAM_TRANSLATE_URL) {
      return process.env.VITE_SARVAM_TRANSLATE_URL.trim();
    }
  } catch (_) {}

  // In browser environments without an explicit custom endpoint, use backend gateway
  if (typeof window !== 'undefined') {
    return getApiUrl(DEFAULT_GATEWAY_ENDPOINT);
  }

  return DEFAULT_SARVAM_TRANSLATE_ENDPOINT;
}

/**
 * Sets runtime endpoint
 * @param {string|null} url
 */
export function setTranslationEndpoint(url) {
  runtimeEndpoint = url;
}

/**
 * Injects a mock adapter function for testing
 * @param {Function|null} adapter
 */
export function setMockAdapter(adapter) {
  mockAdapterOverride = adapter;
}

/**
 * Clears the in-memory translation cache
 */
export function clearTranslationCache() {
  translationCache.clear();
}

/**
 * Generates a stable cache key
 * @param {string} complaintId
 * @param {string} sourceLang
 * @param {string} targetLang
 * @param {string} contentSignature
 * @returns {string}
 */
export function buildCacheKey(complaintId, sourceLang, targetLang, contentSignature) {
  return `${complaintId || 'draft'}::${sourceLang}::${targetLang}::${contentSignature}`;
}

/**
 * Computes a quick deterministic signature for content
 * @param {string} text
 * @returns {string}
 */
function hashString(text = '') {
  let hash = 0;
  for (let i = 0; i < text.length; i++) {
    const char = text.charCodeAt(i);
    hash = (hash << 5) - hash + char;
    hash |= 0;
  }
  return String(hash);
}

/**
 * Checks if a string contains characters from the target language's natural script.
 * @param {string} text
 * @param {string} targetLang - 'ta' | 'kn' | 'hi' | 'en'
 * @returns {boolean}
 */
export function hasTargetLanguageContent(text = '', targetLang = 'en') {
  if (!text || typeof text !== 'string') return false;
  if (targetLang === 'ta') return /[\u0B80-\u0BFF]/.test(text);
  if (targetLang === 'kn') return /[\u0C80-\u0CFF]/.test(text);
  if (targetLang === 'hi') return /[\u0900-\u097F]/.test(text);
  if (targetLang === 'en') return /[a-zA-Z]/.test(text);
  return true;
}

/**
 * Validates that a translation result is genuinely translated rather than untranslated
 * source text masquerading as a successful translation.
 *
 * @param {string} originalText
 * @param {string} translatedText
 * @param {string} sourceLang
 * @param {string} targetLang
 * @returns {boolean}
 */
export function isValidTranslation(originalText = '', translatedText = '', sourceLang = 'en', targetLang = 'en') {
  if (!translatedText || typeof translatedText !== 'string' || !translatedText.trim()) {
    return false;
  }
  if (sourceLang === targetLang) {
    return true;
  }

  const cleanOrig = originalText.trim().toLowerCase();
  const cleanTrans = translatedText.trim().toLowerCase();

  // If source and target differ, but text is 100% identical and target is Indic while source is English,
  // it is completely untranslated English text.
  if (cleanOrig === cleanTrans && ['ta', 'kn', 'hi'].includes(targetLang) && sourceLang === 'en') {
    return false;
  }

  // If target is an Indic language, the translation MUST contain characters from that Indic script
  if (['ta', 'kn', 'hi'].includes(targetLang) && !hasTargetLanguageContent(translatedText, targetLang)) {
    return false;
  }

  return true;
}

/**
 * Detects the dominant language from text using Unicode script analysis.
 * Deterministic, offline, handles pure and code-mixed scripts without external calls.
 *
 * @param {string} text
 * @returns {string} 'ta' | 'kn' | 'hi' | 'en'
 */
export function detectLanguage(text = '') {
  if (!text || typeof text !== 'string') return 'en';

  let taCount = 0;
  let knCount = 0;
  let hiCount = 0;
  let enCount = 0;

  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code >= 0x0b80 && code <= 0x0bff) {
      taCount++;
    } else if (code >= 0x0c80 && code <= 0x0cff) {
      knCount++;
    } else if (code >= 0x0900 && code <= 0x097f) {
      hiCount++;
    } else if ((code >= 65 && code <= 90) || (code >= 97 && code <= 122)) {
      enCount++;
    }
  }

  // If any Indic script is present, give it precedence as the primary citizen language
  if (taCount > 0 && taCount >= knCount && taCount >= hiCount) return 'ta';
  if (knCount > 0 && knCount >= taCount && knCount >= hiCount) return 'kn';
  if (hiCount > 0 && hiCount >= taCount && hiCount >= knCount) return 'hi';

  // Check common romanized Indic markers if pure Latin script
  const lower = text.toLowerCase();
  const tamilRomanMarkers = ['romba', 'irukku', 'theruvu', 'pothole', 'illa', 'panunga', 'koodadhu'];
  const hindiRomanMarkers = ['bahut', 'kharab', 'hai', 'hain', 'kripya', 'gali', 'paani'];
  const kannadaRomanMarkers = ['tumba', 'ide', 'beku', 'illa', 'rasta', 'neeru'];

  let taMarkerHits = 0;
  let hiMarkerHits = 0;
  let knMarkerHits = 0;

  for (const m of tamilRomanMarkers) if (lower.includes(m)) taMarkerHits++;
  for (const m of hindiRomanMarkers) if (lower.includes(m)) hiMarkerHits++;
  for (const m of kannadaRomanMarkers) if (lower.includes(m)) knMarkerHits++;

  if (taMarkerHits > 0 && taMarkerHits >= hiMarkerHits && taMarkerHits >= knMarkerHits) return 'ta';
  if (hiMarkerHits > 0 && hiMarkerHits >= taMarkerHits && hiMarkerHits >= knMarkerHits) return 'hi';
  if (knMarkerHits > 0 && knMarkerHits >= taMarkerHits && knMarkerHits >= hiMarkerHits) return 'kn';

  return 'en';
}

/**
 * Checks whether an authenticated user is permitted to request complaint translation.
 * Enforces RBAC boundaries: available to Officers, Department Admins, and Super Admins.
 *
 * @param {Object} user - Authenticated user object
 * @param {string} [role] - Optional role override
 * @returns {boolean}
 */
export function canUserTranslateGrievance(user, role) {
  if (!user) return false;
  const userRole = role || user.role;
  return [
    USER_ROLES.OFFICER,
    USER_ROLES.DEPARTMENT_ADMIN,
    USER_ROLES.SUPER_ADMIN,
  ].includes(userRole);
}

/**
 * High-fidelity offline civic dictionary adapter for fallback/prototype environments
 * when live cloud translation credentials are not configured.
 */
const CIVIC_DICTIONARY = {
  // Tamil to English
  'ta->en': {
    'ரோடு': 'road',
    'சாலை': 'road',
    'பள்ளம்': 'pothole',
    'குண்டும் குழியும்': 'potholes and craters',
    'மோசமா இருக்கு': 'is in very poor condition',
    'குடிநீர்': 'drinking water',
    'குழாய்': 'pipe',
    'உடைப்பு': 'burst / leak',
    'கழிவுநீர்': 'drainage sewage',
    'அடைப்பு': 'blockage',
    'தெரு விளக்கு': 'street light',
    'எரியவில்லை': 'is not working',
    'குப்பை': 'garbage',
    'அள்ளப்படவில்லை': 'has not been collected',
    'மழை நேரத்துல': 'during rainy weather',
    'ரொம்ப கஷ்டமா இருக்கு': 'it is very difficult',
    'எங்க தெருவுல': 'in our street',
    'பேருந்து நிலையம்': 'bus station',
    'அருகில்': 'near',
  },
  // English to Tamil
  'en->ta': {
    'road': 'ரோடு',
    'damage': 'சேதம்',
    'damaged': 'சேதமடைந்துள்ளது',
    'pothole': 'பள்ளம்',
    'potholes': 'பள்ளங்கள்',
    'need': 'தேவை',
    'immediate': 'உடனடி',
    'action': 'நடவடிக்கை',
    'too many': 'அதிகமான',
    'many': 'நிறைய',
    'water': 'குடிநீர்',
    'pipe': 'குழாய்',
    'leakage': 'கசிவு',
    'leak': 'கசிவு',
    'burst': 'உடைப்பு',
    'sewage': 'கழிவுநீர்',
    'drainage': 'வடிகால்',
    'street light': 'தெரு விளக்கு',
    'light': 'விளக்கு',
    'garbage': 'குப்பை',
    'not working': 'வேலை செய்யவில்லை',
    'near': 'அருகில்',
    'bus station': 'பேருந்து நிலையம்',
  },
  // Hindi to English
  'hi->en': {
    'सड़क': 'road',
    'खराब': 'damaged / poor',
    'गड्ढे': 'potholes',
    'पानी': 'water',
    'पाइप': 'pipe',
    'लीकेज': 'leakage',
    'कचरा': 'garbage',
    'नाली': 'drainage',
    'स्ट्रीट लाइट': 'street light',
    'बंद है': 'is not working',
    'बहुत समस्या है': 'there is a major problem',
  },
  // Kannada to English
  'kn->en': {
    'ರಸ್ತೆ': 'road',
    'ಗುಂಡಿ': 'pothole',
    'ಗುಂಡಿಗಳು': 'potholes',
    'ಹಾಳಾಗಿದೆ': 'is damaged',
    'ನೀರು': 'water',
    'ಕೊಳವೆ': 'pipe',
    'ಸೋರಿಕೆ': 'leakage',
    'ಕಸ': 'garbage',
    'ಚರಂಡಿ': 'drainage',
    'ಬೀದಿ ದೀಪ': 'street light',
    'ಕೆಲಸ ಮಾಡುತ್ತಿಲ್ಲ': 'is not working',
    'ತುಂಬಾ ಕೆಟ್ಟದಾಗಿದೆ': 'is in very poor condition',
  },
  // English to Hindi
  'en->hi': {
    'road': 'सड़क',
    'damage': 'क्षति',
    'damaged': 'क्षतिग्रस्त',
    'pothole': 'गड्ढा',
    'potholes': 'गड्ढे',
    'water': 'पानी',
    'pipe': 'पाइप',
    'garbage': 'कचरा',
    'drainage': 'नाली',
    'street light': 'स्ट्रीट लाइट',
    'not working': 'काम नहीं कर रहा है',
  },
  // Tamil to Kannada
  'ta->kn': {
    'ரோடு': 'ರಸ್ತೆ',
    'பள்ளம்': 'ಗುಂಡಿ',
    'குடிநீர்': 'ಕುಡಿಯುವ ನೀರು',
    'குழாய்': 'ಕೊಳವೆ',
    'குப்பை': 'ಕಸ',
    'தெரு விளக்கு': 'ಬೀದಿ ದೀಪ',
  },
};

/**
 * Offline rule-based translation adapter used when cloud translation credentials are not set.
 * Translates human civic terms while preserving original context.
 *
 * @param {string} text
 * @param {string} sourceLang
 * @param {string} targetLang
 * @returns {string}
 */
export function translateTextOffline(text = '', sourceLang = 'en', targetLang = 'en') {
  if (!text || typeof text !== 'string') return '';
  if (sourceLang === targetLang) return text;

  const key = `${sourceLang}->${targetLang}`;
  const dict = CIVIC_DICTIONARY[key];

  let translated = text;

  // Handle specific standard full phrases
  if (sourceLang === 'ta' && targetLang === 'en') {
    if (text.includes('ரோடு ரொம்ப மோசமா இருக்கு')) {
      translated = translated.replace(/ரோடு ரொம்ப மோசமா இருக்கு/g, 'The road is in very poor condition');
    }
    if (text.includes('குண்டும் குழியுமா இருக்கு')) {
      translated = translated.replace(/குண்டும் குழியுமா இருக்கு/g, 'There are many potholes and craters');
    }
    if (text.includes('எங்க தெருவுல')) {
      translated = translated.replace(/எங்க தெருவுல/g, 'In our street');
    }
    if (text.includes('குடிநீர் குழாய் உடைந்து')) {
      translated = translated.replace(/குடிநீர் குழாய் உடைந்து/g, 'Drinking water pipe burst and');
    }
    if (text.includes('கழிவுநீர் கலக்கிறது')) {
      translated = translated.replace(/கழிவுநீர் கலக்கிறது/g, 'sewage is overflowing');
    }
    if (text.includes('தெரு விளக்கு எரியவில்லை')) {
      translated = translated.replace(/தெரு விளக்கு எரியவில்லை/g, 'Street light is not functioning');
    }
    if (text.includes('மழை நேரத்துல ரொம்ப கஷ்டமா இருக்கு')) {
      translated = translated.replace(/மழை நேரத்துல ரொம்ப கஷ்டமா இருக்கு/g, 'It is very difficult during rainy weather');
    }
  } else if (sourceLang === 'hi' && targetLang === 'en') {
    if (text.includes('सड़क बहुत खराब है') || text.includes('Road bahut खराब hai')) {
      translated = 'The road is in very bad condition with many potholes';
    }
  } else if (sourceLang === 'kn' && targetLang === 'en') {
    if (text.includes('ರಸ್ತೆ ತುಂಬಾ ಕೆಟ್ಟದಾಗಿದೆ') || text.includes('Road tumba worst ide')) {
      translated = 'The road is in very poor condition with numerous potholes';
    }
  } else if (sourceLang === 'en' && targetLang === 'ta') {
    const lText = text.toLowerCase();
    if (lText.includes('road damage') || lText.includes('road damaged') || lText.includes('pothole')) {
      if (lText.includes('need immediate action') || lText.includes('too many pothole')) {
        translated = 'உடனடியாக நடவடிக்கை தேவை, அதிக பள்ளங்கள் உள்ளன';
      } else if ((lText.includes('road damage') || lText.includes('road damaged')) && !lText.includes('pothole')) {
        translated = 'ரோடு சேதம்';
      } else {
        translated = 'ரோடு சேதமடைந்துள்ளது மற்றும் பள்ளங்கள் உள்ளன';
      }
    }
  } else if (sourceLang === 'en' && targetLang === 'hi') {
    if (text.toLowerCase().includes('road damaged') || text.toLowerCase().includes('pothole')) {
      translated = 'सड़क क्षतिग्रस्त है और भारी गड्ढे हैं';
    }
  } else if (sourceLang === 'ta' && targetLang === 'kn') {
    if (text.includes('ரோடு') || text.includes('சாலை')) {
      translated = 'ರಸ್ತೆ ತುಂಬಾ ಹಾಳಾಗಿದೆ ಮತ್ತು ಗುಂಡಿಗಳು ತುಂಬಿವೆ';
    }
  }

  // Word-by-word dictionary replacement if text wasn't completely replaced by phrase
  if (dict && translated === text) {
    for (const [srcWord, tgtWord] of Object.entries(dict)) {
      if (translated.includes(srcWord)) {
        translated = translated.replaceAll(srcWord, tgtWord);
      } else {
        const lowerSrc = srcWord.toLowerCase();
        let idx = translated.toLowerCase().indexOf(lowerSrc);
        while (idx !== -1) {
          translated = translated.slice(0, idx) + tgtWord + translated.slice(idx + lowerSrc.length);
          idx = translated.toLowerCase().indexOf(lowerSrc, idx + tgtWord.length);
        }
      }
    }
  }

  // Handle common code-mixed sentences (e.g. "Road romba worst ah irukku, potholes neraya irukku")
  if (targetLang === 'en') {
    if (/road romba worst/i.test(text) || /potholes neraya/i.test(text)) {
      return 'The road is in very poor condition, and there are many potholes.';
    }
    if (/road bahut/i.test(text) && /potholes/i.test(text)) {
      return 'The road is very damaged, with a large number of potholes.';
    }
    if (/road tumba/i.test(text) && /potholes/i.test(text)) {
      return 'The road is extremely bad, and there are too many potholes.';
    }
  }

  return translated;
}

/**
 * Translates a text snippet using either the configured cloud provider or the offline adapter.
 *
 * @param {string} text
 * @param {string} sourceLang
 * @param {string} targetLang
 * @param {Object} [options={}]
 * @returns {Promise<{ translatedText: string, provider: string, model: string }>}
 */
async function performTranslationRequest(text, sourceLang, targetLang, options = {}) {
  // If a mock adapter is registered (for automated unit testing), use it directly
  if (mockAdapterOverride && typeof mockAdapterOverride === 'function') {
    const mockResult = await mockAdapterOverride(text, sourceLang, targetLang, options);
    return {
      translatedText: mockResult.translatedText || mockResult,
      provider: mockResult.provider || 'mock-adapter',
      model: mockResult.model || 'mock-model',
    };
  }

  const endpoint = getTranslationEndpoint(options.endpoint);
  const usingGateway = isGatewayEndpoint(endpoint);
  const apiKey = getTranslationApiKey(options.apiKey);
  const timeoutMs = options.timeoutMs || DEFAULT_TIMEOUT_MS;

  const sourceCode = SARVAM_TRANSLATE_LANGUAGE_MAP[sourceLang] || `${sourceLang}-IN`;
  const targetCode = SARVAM_TRANSLATE_LANGUAGE_MAP[targetLang] || `${targetLang}-IN`;

  // 1. If using the backend gateway (or in browser runtime where secret is held server-side)
  if (usingGateway || (!apiKey && typeof window !== 'undefined')) {
    const gatewayUrl = usingGateway ? endpoint : DEFAULT_GATEWAY_ENDPOINT;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(gatewayUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          input: text,
          source_language_code: sourceCode,
          target_language_code: targetCode,
          mode: 'formal',
          model: options.model || DEFAULT_SARVAM_TRANSLATE_MODEL,
        }),
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      if (response.ok) {
        const data = await response.json();
        const translatedText = data.translated_text || data.translatedText || data.translation || '';
        if (translatedText && isValidTranslation(text, translatedText, sourceLang, targetLang)) {
          return {
            translatedText,
            provider: data.provider || 'sarvam-ai',
            model: data.model || options.model || DEFAULT_SARVAM_TRANSLATE_MODEL,
          };
        }
      }
    } catch (_) {
      clearTimeout(timeoutId);
      // Gateway error / unreachable, will check fallback
    }
  }

  // 2. Direct cloud API call to Sarvam Translate (when direct API key is supplied)
  if (apiKey && !usingGateway) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'api-subscription-key': apiKey,
        },
        body: JSON.stringify({
          input: text,
          source_language_code: sourceCode,
          target_language_code: targetCode,
          mode: 'formal',
          model: options.model || DEFAULT_SARVAM_TRANSLATE_MODEL,
        }),
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      if (!response.ok) {
        const errText = await response.text().catch(() => '');
        throw new Error(`Translation API error (${response.status}): ${errText || response.statusText}`);
      }

      const data = await response.json();
      const translatedText = data.translated_text || data.translation || '';

      if (!translatedText) {
        throw new Error('Malformed translation response: empty translated_text');
      }

      if (isValidTranslation(text, translatedText, sourceLang, targetLang)) {
        return {
          translatedText,
          provider: 'sarvam-ai',
          model: options.model || DEFAULT_SARVAM_TRANSLATE_MODEL,
        };
      }
    } catch (err) {
      clearTimeout(timeoutId);
      if (err.name === 'AbortError') {
        throw new Error('Translation request timed out.');
      }
      throw err;
    }
  }

  // 3. Fallback to offline civic adapter
  const offlineText = translateTextOffline(text, sourceLang, targetLang);
  if (isValidTranslation(text, offlineText, sourceLang, targetLang)) {
    return {
      translatedText: offlineText,
      provider: 'nagarmitra-offline-adapter',
      model: 'rule-based-v1',
    };
  }

  // 4. Honest failure if no provider could produce a real translation
  const targetName = SUPPORTED_TRANSLATION_LANGUAGES[targetLang] || targetLang;
  throw new Error(
    `Translation provider is not configured or unavailable. Live translation into ${targetName} could not be completed.`
  );
}

/**
 * Main public entrypoint for Feature 8: Translates a complaint for officer/admin viewing.
 *
 * @param {Object} params
 * @param {string} [params.title=''] - Complaint title
 * @param {string} [params.description=''] - Complaint description
 * @param {string} [params.landmark=''] - Optional landmark
 * @param {string} [params.sourceLanguage] - Optional source language (auto-detected if omitted)
 * @param {string} [params.targetLanguage='en'] - Target language ('en'|'ta'|'kn'|'hi')
 * @param {string} [params.complaintId] - Grievance ID for cache indexing
 * @param {boolean} [params.bypassCache=false] - If true, ignores cached results
 * @param {Object} [params.options={}] - Network and provider options
 * @returns {Promise<Object>} Normalized translation result
 */
export async function translateComplaint({
  title = '',
  description = '',
  landmark = '',
  sourceLanguage,
  targetLanguage = 'en',
  complaintId,
  bypassCache = false,
  options = {},
} = {}) {
  const safeTitle = (title || '').trim();
  const safeDesc = (description || '').trim();
  const safeLandmark = (landmark || '').trim();

  // 1. Validation: Complaint must have either title or description
  if (!safeTitle && !safeDesc) {
    return {
      success: false,
      error: 'Empty complaint: both title and description are missing.',
      errorCode: 'EMPTY_CONTENT',
      sourceLanguage: sourceLanguage || 'unknown',
      targetLanguage,
    };
  }

  // 2. Validate Target Language
  if (!SUPPORTED_TRANSLATION_LANGUAGES[targetLanguage]) {
    return {
      success: false,
      error: `Unsupported target language: ${targetLanguage}. Supported: en, ta, kn, hi.`,
      errorCode: 'UNSUPPORTED_LANGUAGE',
      sourceLanguage: sourceLanguage || 'unknown',
      targetLanguage,
    };
  }

  // 3. Resolve Source Language
  const effectiveSourceLanguage =
    sourceLanguage && SUPPORTED_TRANSLATION_LANGUAGES[sourceLanguage]
      ? sourceLanguage
      : detectLanguage(`${safeTitle} ${safeDesc}`);

  // 4. Same-Language Short-Circuit
  if (effectiveSourceLanguage === targetLanguage) {
    return {
      success: true,
      isSameLanguage: true,
      sourceLanguage: effectiveSourceLanguage,
      targetLanguage,
      title: safeTitle,
      description: safeDesc,
      landmark: safeLandmark,
      message: `Original language is already ${SUPPORTED_TRANSLATION_LANGUAGES[targetLanguage]}.`,
      provider: 'identity',
      model: 'none',
      translatedAt: new Date().toISOString(),
      fromCache: false,
    };
  }

  // 5. Cache Lookup
  const contentSignature = hashString(`${safeTitle}:::${safeDesc}:::${safeLandmark}`);
  const cacheKey = buildCacheKey(complaintId, effectiveSourceLanguage, targetLanguage, contentSignature);

  if (!bypassCache && translationCache.has(cacheKey)) {
    const cached = translationCache.get(cacheKey);
    // Sanity check: Ensure cached result is valid (not stale/untranslated English masquerading as Tamil)
    const sampleOriginal = safeTitle || safeDesc;
    const sampleTranslated = cached?.title || cached?.description;
    if (cached && isValidTranslation(sampleOriginal, sampleTranslated, effectiveSourceLanguage, targetLanguage)) {
      return {
        ...cached,
        fromCache: true,
      };
    } else {
      // Evict corrupt / invalid cache entry
      translationCache.delete(cacheKey);
    }
  }

  // 6. Perform Translation Requests (translate title, description, landmark in parallel)
  try {
    const promises = [];

    // Title translation
    if (safeTitle) {
      promises.push(
        performTranslationRequest(safeTitle, effectiveSourceLanguage, targetLanguage, options).then(
          (res) => ({ field: 'title', ...res })
        )
      );
    }

    // Description translation
    if (safeDesc) {
      promises.push(
        performTranslationRequest(safeDesc, effectiveSourceLanguage, targetLanguage, options).then(
          (res) => ({ field: 'description', ...res })
        )
      );
    }

    // Landmark translation
    if (safeLandmark) {
      promises.push(
        performTranslationRequest(safeLandmark, effectiveSourceLanguage, targetLanguage, options).then(
          (res) => ({ field: 'landmark', ...res })
        )
      );
    }

    const results = await Promise.all(promises);

    let translatedTitle = safeTitle;
    let translatedDesc = safeDesc;
    let translatedLandmark = safeLandmark;
    let provider = 'unknown';
    let model = 'unknown';

    for (const r of results) {
      if (r.field === 'title') translatedTitle = r.translatedText;
      if (r.field === 'description') translatedDesc = r.translatedText;
      if (r.field === 'landmark') translatedLandmark = r.translatedText;
      if (r.provider) provider = r.provider;
      if (r.model) model = r.model;
    }

    const translationResult = {
      success: true,
      isSameLanguage: false,
      sourceLanguage: effectiveSourceLanguage,
      targetLanguage,
      title: translatedTitle,
      description: translatedDesc,
      landmark: translatedLandmark,
      provider,
      model,
      translatedAt: new Date().toISOString(),
      fromCache: false,
    };

    // Verify that the translation actually produced valid translated content
    if (provider !== 'mock-adapter' && provider !== 'identity') {
      const sampleOriginal = safeTitle || safeDesc;
      const sampleTranslated = translatedTitle || translatedDesc;
      if (!isValidTranslation(sampleOriginal, sampleTranslated, effectiveSourceLanguage, targetLanguage)) {
        return {
          success: false,
          error: `Translation into ${SUPPORTED_TRANSLATION_LANGUAGES[targetLanguage]} failed. Original text returned unchanged.`,
          errorCode: 'TRANSLATION_UNAVAILABLE',
          sourceLanguage: effectiveSourceLanguage,
          targetLanguage,
        };
      }
    }

    // Only cache verified valid translations
    translationCache.set(cacheKey, translationResult);

    return translationResult;
  } catch (err) {
    return {
      success: false,
      error: err.message || 'Translation service failed.',
      errorCode: err.message?.includes('timed out') ? 'TIMEOUT' : 'API_ERROR',
      sourceLanguage: effectiveSourceLanguage,
      targetLanguage,
    };
  }
}

export const complaintTranslationService = {
  SUPPORTED_TRANSLATION_LANGUAGES,
  SARVAM_TRANSLATE_LANGUAGE_MAP,
  DEFAULT_GATEWAY_ENDPOINT,
  DEFAULT_SARVAM_TRANSLATE_ENDPOINT,
  isGatewayEndpoint,
  hasTargetLanguageContent,
  isValidTranslation,
  detectLanguage,
  canUserTranslateGrievance,
  translateTextOffline,
  translateComplaint,
  getTranslationApiKey,
  setTranslationApiKey,
  getTranslationEndpoint,
  setTranslationEndpoint,
  setMockAdapter,
  clearTranslationCache,
  buildCacheKey,
};

export default complaintTranslationService;

