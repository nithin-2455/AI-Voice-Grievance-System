/**
 * @file sarvamSpeechService.js
 * @description Dedicated service for Feature 4: Multilingual Speech-to-Text using Sarvam AI.
 * Handles audio transcription in English, Tamil, Kannada, and Hindi.
 * Preserves original spoken language and code-mixed speech without automatic translation.
 * Enforces audio inspection, magic-bytes container verification, and MIME normalization.
 */

import {
  normalizeAudioForUpload,
  isSupportedSarvamMimeType,
} from '../utils/audioUtils.js';
import { getApiUrl } from '../config/apiConfig.js';

export const SARVAM_LANGUAGE_MAP = {
  en: 'en-IN',
  ta: 'ta-IN',
  kn: 'kn-IN',
  hi: 'hi-IN',
};

export const DEFAULT_SARVAM_ENDPOINT = 'https://api.sarvam.ai/speech-to-text';
export const DEFAULT_GATEWAY_ENDPOINT = '/api/voice/transcribe';
export const DEFAULT_SARVAM_MODEL = 'saaras:v4';
export const LEGACY_SARVAM_MODEL = 'saarika:v2.5';
export const DEFAULT_TIMEOUT_MS = 30000;

// Internal runtime configuration overrides (e.g., for testing or proxy configuration)
let runtimeApiKey = null;
let runtimeEndpoint = null;

/**
 * Checks whether the given endpoint points to the local backend gateway.
 * @param {string} endpoint
 * @returns {boolean}
 */
export function isGatewayEndpoint(endpoint) {
  if (!endpoint || typeof endpoint !== 'string') return true;
  return endpoint.startsWith('/api/voice') || endpoint.includes('/voice/transcribe');
}

/**
 * Resolves the Sarvam API key securely from environment or runtime configuration.
 * Avoids hardcoding any secrets in the codebase.
 * @param {string} [overrideKey]
 * @returns {string|null}
 */
export function getSarvamApiKey(overrideKey) {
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
  } catch (_) {
    // ignore in environments without import.meta
  }
  // Node.js test environment (process.env.VITE_SARVAM_API_KEY for mock tests)
  try {
    if (typeof process !== 'undefined' && process.env?.VITE_SARVAM_API_KEY) {
      return process.env.VITE_SARVAM_API_KEY.trim();
    }
  } catch (_) {
    // ignore in browser environments without process
  }
  return null;
}

/**
 * Sets runtime API key (useful for tests or dynamic credentials)
 * @param {string|null} key
 */
export function setSarvamApiKey(key) {
  runtimeApiKey = key;
}

/**
 * Resolves the speech transcription endpoint.
 * In browser environments, defaults to the secure Express Voice Gateway (/api/voice/transcribe).
 * In Node.js unit tests, defaults to direct Sarvam endpoint.
 * @param {string} [overrideEndpoint]
 * @param {string|null} [apiKey]
 * @returns {string}
 */
export function getSarvamEndpoint(overrideEndpoint, apiKey = null) {
  if (overrideEndpoint && typeof overrideEndpoint === 'string' && overrideEndpoint.trim()) {
    return overrideEndpoint.trim();
  }
  if (runtimeEndpoint && typeof runtimeEndpoint === 'string' && runtimeEndpoint.trim()) {
    return runtimeEndpoint.trim();
  }
  try {
    if (typeof import.meta !== 'undefined' && import.meta.env?.VITE_SARVAM_API_URL) {
      return import.meta.env.VITE_SARVAM_API_URL.trim();
    }
  } catch (_) {}
  try {
    if (typeof process !== 'undefined' && process.env?.VITE_SARVAM_API_URL) {
      return process.env.VITE_SARVAM_API_URL.trim();
    }
  } catch (_) {}

  // In browser environments, always route through the secure Express Voice Gateway
  if (typeof window !== 'undefined') {
    return getApiUrl(DEFAULT_GATEWAY_ENDPOINT);
  }

  // In Node.js environments (unit tests), use direct Sarvam endpoint
  return DEFAULT_SARVAM_ENDPOINT;
}

/**
 * Sets runtime endpoint (useful for tests or mock proxy)
 * @param {string|null} url
 */
export function setSarvamEndpoint(url) {
  runtimeEndpoint = url;
}

/**
 * Maps application language code to Sarvam AI language code
 * @param {string} langCode - 'en' | 'ta' | 'kn' | 'hi'
 * @returns {string} - 'en-IN' | 'ta-IN' | 'kn-IN' | 'hi-IN' | 'unknown'
 */
export function getSarvamLanguageCode(langCode) {
  if (!langCode || typeof langCode !== 'string') return 'unknown';
  const clean = langCode.trim().toLowerCase();
  if (SARVAM_LANGUAGE_MAP[clean]) {
    return SARVAM_LANGUAGE_MAP[clean];
  }
  if (clean.endsWith('-in')) {
    const [prefix] = clean.split('-');
    if (SARVAM_LANGUAGE_MAP[prefix]) {
      return SARVAM_LANGUAGE_MAP[prefix];
    }
    return clean;
  }
  return 'unknown';
}

/**
 * Transcribes audio using Sarvam AI Speech-to-Text API.
 * Preserves the transcript in the original spoken language.
 *
 * @param {Blob|File} audioBlob - Audio recording blob or file
 * @param {string} selectedLanguage - Language code ('en', 'ta', 'kn', 'hi')
 * @param {Object} [options] - Additional options
 * @param {string} [options.apiKey] - Explicit API key override
 * @param {string} [options.endpoint] - Explicit endpoint override
 * @param {string} [options.model] - Model name (defaults to 'saaras:v4')
 * @param {string} [options.mode] - Mode parameter (defaults to 'transcribe')
 * @param {number} [options.timeoutMs] - Request timeout in ms (default 30000)
 * @returns {Promise<{
 *   transcript: string,
 *   language: string,
 *   success: boolean,
 *   error?: string,
 *   message?: string,
 *   status?: number,
 *   rawResponse?: Object,
 *   devDetails?: string
 * }>}
 */
export async function transcribeAudio(audioBlob, selectedLanguage = 'en', options = {}) {
  // 1. Validate audio input presence
  if (!audioBlob) {
    return {
      transcript: '',
      language: selectedLanguage,
      success: false,
      error: 'MISSING_AUDIO',
      message: 'No audio recording provided for transcription.',
    };
  }

  // Check audio size
  if (typeof audioBlob.size === 'number' && audioBlob.size === 0) {
    return {
      transcript: '',
      language: selectedLanguage,
      success: false,
      error: 'EMPTY_AUDIO',
      message: 'Audio recording is empty. Please speak into the microphone and try again.',
    };
  }

  // 2. Resolve endpoint and validate API key if direct Sarvam access is requested
  const apiKey = getSarvamApiKey(options.apiKey);
  const endpoint = getSarvamEndpoint(options.endpoint, apiKey);
  const usingGateway = isGatewayEndpoint(endpoint);

  if ((!usingGateway && !apiKey) || options.apiKey === '') {
    return {
      transcript: '',
      language: selectedLanguage,
      success: false,
      error: 'MISSING_API_KEY',
      message: 'Sarvam API key is not configured. Please configure SARVAM_API_KEY.',
    };
  }

  // 3. Inspect actual audio bytes and normalize container / MIME type
  let normalized;
  try {
    normalized = await normalizeAudioForUpload(audioBlob);
  } catch (normErr) {
    console.warn(`[Sarvam STT] [Stage: audio_normalization] Error: ${normErr.message}`);
    return {
      transcript: '',
      language: selectedLanguage,
      success: false,
      error: normErr.message?.startsWith('EMPTY_AUDIO') ? 'EMPTY_AUDIO' : 'UNSUPPORTED_AUDIO_FORMAT',
      message: normErr.message?.startsWith('EMPTY_AUDIO')
        ? 'Audio recording is empty. Please speak into the microphone.'
        : 'The audio format is not supported. Please record using a supported format or try again.',
    };
  }

  const { file: uploadFile, mimeType, filename, size } = normalized;

  if (!size || size === 0) {
    return {
      transcript: '',
      language: selectedLanguage,
      success: false,
      error: 'EMPTY_AUDIO',
      message: 'Audio recording contains no audio data. Please try again.',
    };
  }

  // 4. Prepare Language Mapping and Model Parameters
  const sarvamLang = getSarvamLanguageCode(selectedLanguage);
  const model = options.model || DEFAULT_SARVAM_MODEL;
  const mode = options.mode || 'transcribe';
  const timeoutMs = options.timeoutMs || (typeof window !== 'undefined' ? 3500 : DEFAULT_TIMEOUT_MS);

  // 5. Construct Multipart Form Data
  // Standard FormData allows the browser to automatically create the multipart boundary.
  const formData = new FormData();
  formData.append('file', uploadFile, filename);
  formData.append('model', model);
  formData.append('language_code', sarvamLang);
  if (model.startsWith('saaras:')) {
    formData.append('mode', mode);
  }

  // 6. Execute Request with Timeout
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  const requestHeaders = {};
  if (apiKey && !usingGateway) {
    requestHeaders['api-subscription-key'] = apiKey;
  }

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: requestHeaders,
      body: formData,
      signal: controller.signal,
    });

    clearTimeout(timer);

    if (!response.ok) {
      let errCode = 'API_ERROR';
      let errDetails = `API returned HTTP ${response.status}`;
      try {
        const errorJson = await response.json();
        if (errorJson.error && typeof errorJson.error === 'object') {
          errDetails = errorJson.error.message || errDetails;
          errCode = errorJson.error.code || errCode;
        } else if (errorJson.message) {
          errDetails = errorJson.message;
          errCode = errorJson.error || errCode;
        } else if (typeof errorJson.error === 'string') {
          errDetails = errorJson.error;
          errCode = errorJson.error;
        }
      } catch (_) {
        try {
          const errorText = await response.text();
          if (errorText) errDetails = errorText;
        } catch (_) {}
      }

      // Map HTTP status codes to citizen-friendly messages and standardized codes
      let citizenMessage = 'Speech recognition service could not process your request.';

      if (response.status === 400) {
        if (/invalid file type/i.test(errDetails)) {
          errCode = 'INVALID_AUDIO_FORMAT';
          citizenMessage = 'The audio format was rejected by the speech service. Please retry recording.';
        } else if (/failed to read the file/i.test(errDetails)) {
          errCode = 'UNREADABLE_AUDIO';
          citizenMessage = 'Could not read audio recording. Please speak clearly and try again.';
        } else {
          errCode = 'BAD_REQUEST';
          citizenMessage = 'Invalid speech recognition request. Please retry.';
        }
      } else if (response.status === 401 || response.status === 403) {
        errCode = 'AUTHENTICATION_FAILED';
        citizenMessage = 'Speech recognition authentication failed. Please verify API configuration.';
      } else if (response.status === 422) {
        errCode = 'UNPROCESSABLE_ENTITY';
        citizenMessage = 'Audio request parameters could not be processed. Please retry.';
      } else if (response.status === 429) {
        errCode = 'RATE_LIMIT_EXCEEDED';
        citizenMessage = 'Speech service rate limit reached. Please wait a moment and try again.';
      } else if (response.status === 503) {
        errCode = 'VOICE_GATEWAY_UNCONFIGURED';
        citizenMessage = 'Voice service is not configured on the server. Please configure SARVAM_API_KEY.';
      } else if (response.status >= 500) {
        errCode = 'API_ERROR';
        citizenMessage = 'Speech recognition service encountered an internal error. Please try again later.';
      }

      // Safe development logging: NEVER log API key or secret headers
      console.warn(
        `[Sarvam STT] [Stage: response] HTTP ${response.status} (${errCode}): ${errDetails} | MIME: ${mimeType} | Size: ${size}B`
      );

      return {
        transcript: '',
        language: selectedLanguage,
        success: false,
        status: response.status,
        error: errCode,
        message: citizenMessage,
        devDetails: errDetails,
      };
    }

    let data;
    try {
      data = await response.json();
    } catch (_) {
      return {
        transcript: '',
        language: selectedLanguage,
        success: false,
        status: 200,
        error: 'INVALID_RESPONSE',
        message: 'Could not parse response from Sarvam AI Speech-to-Text service.',
      };
    }

    if (data && data.success === false) {
      return {
        transcript: '',
        language: selectedLanguage,
        success: false,
        status: response.status,
        error: data.error || 'GATEWAY_ERROR',
        message: data.message || 'Speech recognition service could not process your request.',
        rawResponse: data,
      };
    }

    const transcript = (data && typeof data.transcript === 'string') ? data.transcript.trim() : '';

    if (!transcript) {
      return {
        transcript: '',
        language: selectedLanguage,
        success: false,
        status: 200,
        error: 'EMPTY_TRANSCRIPT',
        message: 'No speech recognized in the audio recording. Please speak clearly and retry.',
        rawResponse: data,
      };
    }

    // Preserve transcript in the original spoken language without translation
    return {
      transcript,
      language: selectedLanguage,
      success: true,
      status: 200,
      rawResponse: data,
    };
  } catch (err) {
    clearTimeout(timer);
    if (err.name === 'AbortError') {
      console.warn(`[Sarvam STT] [Stage: request] Request timed out after ${timeoutMs / 1000}s | MIME: ${mimeType} | Size: ${size}B`);
      return {
        transcript: '',
        language: selectedLanguage,
        success: false,
        error: 'TIMEOUT',
        message: `Transcription request timed out after ${timeoutMs / 1000} seconds. Please record a shorter message or retry.`,
      };
    }

    console.warn(`[Sarvam STT] [Stage: request] Network error: ${err.message} | MIME: ${mimeType} | Size: ${size}B`);
    return {
      transcript: '',
      language: selectedLanguage,
      success: false,
      error: 'NETWORK_ERROR',
      message: 'Network connection failed while contacting speech service. Please check your internet connection.',
      devDetails: err.message,
    };
  }
}

export const sarvamSpeechService = {
  transcribeAudio,
  getApiKey: getSarvamApiKey,
  setApiKey: setSarvamApiKey,
  getEndpoint: getSarvamEndpoint,
  setEndpoint: setSarvamEndpoint,
  getLanguageCode: getSarvamLanguageCode,
  isGatewayEndpoint,
  LANGUAGE_MAP: SARVAM_LANGUAGE_MAP,
  DEFAULT_ENDPOINT: DEFAULT_SARVAM_ENDPOINT,
  DEFAULT_GATEWAY_ENDPOINT,
  DEFAULT_MODEL: DEFAULT_SARVAM_MODEL,
  LEGACY_MODEL: LEGACY_SARVAM_MODEL,
};

export default sarvamSpeechService;
