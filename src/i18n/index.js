/**
 * @file index.js
 * @description Centralized Internationalization (i18n) Engine for NagarMitra AI.
 * Scalable localization structure supporting English, Tamil, Kannada, and Hindi.
 */

import en from './translations/en.js';
import ta from './translations/ta.js';
import kn from './translations/kn.js';
import hi from './translations/hi.js';

export const SUPPORTED_LANGUAGES = [
  { code: 'en', label: 'English', nativeName: 'English' },
  { code: 'ta', label: 'Tamil', nativeName: 'தமிழ்' },
  { code: 'kn', label: 'Kannada', nativeName: 'ಕನ್ನಡ' },
  { code: 'hi', label: 'Hindi', nativeName: 'हिन्दी' },
];

export const SUPPORTED_LANGUAGE_CODES = SUPPORTED_LANGUAGES.map((l) => l.code);
export const DEFAULT_LANGUAGE = 'en';
export const LANGUAGE_STORAGE_KEY = 'nagarmitra_language';

export const translations = {
  en,
  ta,
  kn,
  hi,
};

/**
 * Resolves a key within an object via direct key or nested dot path.
 * Supports case-insensitive direct fallback.
 *
 * @param {Object} obj
 * @param {string} path
 * @returns {string|undefined}
 */
function resolvePath(obj, path) {
  if (!obj || typeof obj !== 'object') return undefined;

  // 1. Exact direct key match
  if (Object.prototype.hasOwnProperty.call(obj, path)) {
    return obj[path];
  }

  // 2. Case-insensitive direct key match (e.g., 'Home' -> 'home')
  const lowerKey = path.toLowerCase();
  if (Object.prototype.hasOwnProperty.call(obj, lowerKey)) {
    return obj[lowerKey];
  }

  // 3. Dot-path nested traversal (e.g., 'common.save')
  if (path.includes('.')) {
    const parts = path.split('.');
    let current = obj;
    for (const part of parts) {
      if (current && typeof current === 'object' && part in current) {
        current = current[part];
      } else {
        return undefined;
      }
    }
    if (typeof current === 'string' || typeof current === 'number') {
      return current;
    }
  }

  return undefined;
}

/**
 * Translates a key for a given language with English fallback and safe string recovery.
 *
 * @param {string} language - Target language code ('en', 'ta', 'kn', 'hi')
 * @param {string} key - Translation key (e.g., 'common.save', 'navigation.home', 'save')
 * @param {Object} [params] - Optional interpolation parameters (e.g., { count: 5 })
 * @param {string} [fallback] - Custom fallback text if key is completely missing
 * @returns {string} Translated and interpolated string, or key if missing
 */
export function getTranslation(language, key, params = {}, fallback = null) {
  if (!key || typeof key !== 'string') return '';

  // Allow flexible argument ordering: (key, fallback, params) or (key, params, fallback)
  let actualParams = params;
  let actualFallback = fallback;
  if (typeof params === 'string') {
    actualFallback = params;
    actualParams = (fallback && typeof fallback === 'object') ? fallback : {};
  } else if (params && typeof params === 'object') {
    actualParams = params;
    actualFallback = typeof fallback === 'string' ? fallback : null;
  }

  const activeLang = SUPPORTED_LANGUAGE_CODES.includes(language) ? language : DEFAULT_LANGUAGE;
  const langDict = translations[activeLang] || translations[DEFAULT_LANGUAGE];
  const defaultDict = translations[DEFAULT_LANGUAGE];

  // Try active language
  let result = resolvePath(langDict, key);

  // Fallback to English dictionary if not found in active language
  if (result === undefined || result === null) {
    result = resolvePath(defaultDict, key);
  }

  // If still not found, check custom fallback or return the key safely
  if (result === undefined || result === null) {
    result = actualFallback !== null && actualFallback !== undefined ? actualFallback : key;
  }

  // Ensure result is string
  let output = String(result);

  // Interpolate dynamic tokens {param}
  if (actualParams && typeof actualParams === 'object') {
    output = output.replace(/\{(\w+)\}/g, (match, token) => {
      return token in actualParams ? String(actualParams[token]) : match;
    });
  }

  return output;
}

export default {
  SUPPORTED_LANGUAGES,
  SUPPORTED_LANGUAGE_CODES,
  DEFAULT_LANGUAGE,
  LANGUAGE_STORAGE_KEY,
  translations,
  getTranslation,
};
