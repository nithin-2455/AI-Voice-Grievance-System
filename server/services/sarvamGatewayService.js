/**
 * @file sarvamGatewayService.js
 * @description Secure server-side gateway service for Sarvam AI Speech-to-Text and Text-to-Speech APIs.
 * Enforces strict authentication encapsulation so secret API keys are never exposed to browser clients.
 * Handles audio format inspection, parameter normalization, timeouts, and sanitized error mapping.
 */

import { config } from '../config/config.js';

export const SUPPORTED_LANGUAGES = {
  en: 'en-IN',
  ta: 'ta-IN',
  kn: 'kn-IN',
  hi: 'hi-IN',
  'en-in': 'en-IN',
  'ta-in': 'ta-IN',
  'kn-in': 'kn-IN',
  'hi-in': 'hi-IN',
};

export const DEFAULT_STT_MODEL = 'saaras:v4';
export const DEFAULT_TTS_MODEL = 'bulbul:v3';
export const DEFAULT_TRANSLATE_MODEL = 'mayura:v1';
export const DEFAULT_SPEAKER = 'priya';
export const MAX_AUDIO_SIZE_BYTES = 10 * 1024 * 1024; // 10MB limit
export const MAX_TEXT_LENGTH = 2000; // 2,000 characters limit

/**
 * Language-specific recommended speakers optimized for natural phonetics.
 * Based on Sarvam AI bulbul:v3 documented voice characteristics:
 * - 'pavithra': authentic Southern phoneme rendering for Tamil & Kannada
 * - 'meera': warm, natural pacing for Hindi & Indian English
 */
export const RECOMMENDED_SPEAKERS = {
  'ta-IN': 'kavitha',
  'kn-IN': 'roopa',
  'hi-IN': 'kavya',
  'en-IN': 'kavya',
};

/**
 * Resolves the most natural speaker voice for a given language code.
 * @param {string} languageCode
 * @param {string|null} [overrideSpeaker]
 * @returns {string}
 */
export function getRecommendedSpeaker(languageCode, overrideSpeaker = null) {
  if (overrideSpeaker && typeof overrideSpeaker === 'string' && overrideSpeaker.trim()) {
    return overrideSpeaker.trim();
  }
  return RECOMMENDED_SPEAKERS[languageCode] || DEFAULT_SPEAKER;
}

// In-memory server-side LRU prompt cache: Map<cacheKey, { audioBase64: string, timestamp: number }>
const MAX_SERVER_CACHE_ENTRIES = 100;
const CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const serverTtsPromptCache = new Map();

/**
 * Constructs a strict cache key covering all speech generation dimensions.
 * @param {string} text
 * @param {string} languageCode
 * @param {string} speaker
 * @param {string} model
 * @returns {string}
 */
export function getTtsCacheKey(text, languageCode, speaker, model) {
  const normalized = text.trim().toLowerCase().replace(/\s+/g, ' ');
  return `${languageCode}:${speaker}:${model}:${normalized}`;
}

/**
 * Retrieves cached audio base64 for static assistant prompts.
 * Strictly avoids caching long dynamic user texts to preserve privacy and memory.
 * @param {string} text
 * @param {string} languageCode
 * @param {string} speaker
 * @param {string} model
 * @returns {string|null}
 */
export function getCachedTtsAudio(text, languageCode, speaker, model) {
  if (!text || text.length > 300) return null;
  const key = getTtsCacheKey(text, languageCode, speaker, model);
  const entry = serverTtsPromptCache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.timestamp > CACHE_TTL_MS) {
    serverTtsPromptCache.delete(key);
    return null;
  }
  return entry.audioBase64;
}

/**
 * Caches synthesized audio base64 for static assistant prompts.
 * @param {string} text
 * @param {string} languageCode
 * @param {string} speaker
 * @param {string} model
 * @param {string} audioBase64
 */
export function setCachedTtsAudio(text, languageCode, speaker, model, audioBase64) {
  if (!text || text.length > 300 || !audioBase64) return;
  if (serverTtsPromptCache.size >= MAX_SERVER_CACHE_ENTRIES) {
    const oldestKey = serverTtsPromptCache.keys().next().value;
    if (oldestKey) serverTtsPromptCache.delete(oldestKey);
  }
  const key = getTtsCacheKey(text, languageCode, speaker, model);
  serverTtsPromptCache.set(key, { audioBase64, timestamp: Date.now() });
}

/**
 * Clears the server prompt audio cache (useful for testing and memory resets).
 */
export function clearTtsCache() {
  serverTtsPromptCache.clear();
}

/**
 * Normalizes user-specified language code to official Sarvam language code.
 * @param {string} lang
 * @returns {string|null}
 */
export function normalizeLanguageCode(lang) {
  if (!lang || typeof lang !== 'string') return null;
  const clean = lang.trim().toLowerCase();
  return SUPPORTED_LANGUAGES[clean] || null;
}

/**
 * Inspects binary magic numbers to verify genuine audio container format.
 * Prevents non-audio payloads or spoofed MIME types from reaching upstream APIs.
 * @param {Uint8Array|Buffer} buffer
 * @returns {{ format: string, mimeType: string, extension: string }|null}
 */
export function inspectAudioHeader(buffer) {
  if (!buffer || buffer.length < 4) return null;

  // 1. WebM container (EBML Header 0x1A 0x45 0xDF 0xA3)
  if (buffer[0] === 0x1a && buffer[1] === 0x45 && buffer[2] === 0xdf && buffer[3] === 0xa3) {
    return { format: 'webm', mimeType: 'audio/webm', extension: '.webm' };
  }

  // 2. RIFF WAVE (WAV) container: "RIFF" (0x52 0x49 0x46 0x46) and "WAVE" at offset 8
  if (
    buffer.length >= 12 &&
    buffer[0] === 0x52 && buffer[1] === 0x49 && buffer[2] === 0x46 && buffer[3] === 0x46 &&
    buffer[8] === 0x57 && buffer[9] === 0x41 && buffer[10] === 0x56 && buffer[11] === 0x45
  ) {
    return { format: 'wav', mimeType: 'audio/wav', extension: '.wav' };
  }

  // 3. Ogg container: "OggS" (0x4F 0x67 0x67 0x53)
  if (buffer[0] === 0x4f && buffer[1] === 0x67 && buffer[2] === 0x67 && buffer[3] === 0x53) {
    return { format: 'ogg', mimeType: 'audio/ogg', extension: '.ogg' };
  }

  // 4. MP3 container with ID3v2 tag ("ID3")
  if (buffer[0] === 0x49 && buffer[1] === 0x44 && buffer[2] === 0x33) {
    return { format: 'mp3', mimeType: 'audio/mpeg', extension: '.mp3' };
  }

  // 5. MP3 raw sync word (0xFF followed by 0xFB, 0xF3, or 0xF2)
  if (buffer[0] === 0xff && (buffer[1] === 0xfb || buffer[1] === 0xf3 || buffer[1] === 0xf2)) {
    return { format: 'mp3', mimeType: 'audio/mpeg', extension: '.mp3' };
  }

  // 6. MP4 / M4A container ("ftyp" at offset 4)
  if (
    buffer.length >= 8 &&
    buffer[4] === 0x66 && buffer[5] === 0x74 && buffer[6] === 0x79 && buffer[7] === 0x70
  ) {
    return { format: 'mp4', mimeType: 'audio/mp4', extension: '.m4a' };
  }

  return null;
}

/**
 * Normalizes Content-Type header by stripping parameters like ';codecs=opus'
 * which Sarvam AI STT strictly rejects with 400.
 * @param {string} rawMime
 * @returns {string}
 */
export function normalizeMimeType(rawMime) {
  if (!rawMime || typeof rawMime !== 'string') return 'audio/webm';
  const clean = rawMime.split(';')[0].trim().toLowerCase();
  if (clean === 'video/webm' || clean === 'audio/webm') return 'audio/webm';
  if (clean === 'audio/wave' || clean === 'audio/x-wav' || clean === 'audio/wav') return 'audio/wav';
  if (clean === 'audio/mp3') return 'audio/mpeg';
  return clean;
}

/**
 * Custom error class for Sarvam gateway failures with HTTP status codes.
 */
export class VoiceGatewayError extends Error {
  constructor(message, statusCode = 500, errorCode = 'VOICE_GATEWAY_ERROR', details = null) {
    super(message);
    this.name = 'VoiceGatewayError';
    this.statusCode = statusCode;
    this.errorCode = errorCode;
    this.details = details;
  }
}

/**
 * Transcribes audio via Sarvam STT using server credentials.
 * @param {Object} params
 * @param {Buffer|Uint8Array} params.audioBuffer
 * @param {string} [params.mimeType]
 * @param {string} [params.filename]
 * @param {string} params.languageCode - e.g. 'en-IN'
 * @param {string} [params.model]
 * @param {string} [params.mode]
 * @returns {Promise<{ transcript: string, language_code: string, request_id?: string }>}
 */
export async function transcribeAudioGateway({
  audioBuffer,
  mimeType = 'audio/webm',
  filename = 'recording.webm',
  languageCode = 'en-IN',
  model = DEFAULT_STT_MODEL,
  mode = 'transcribe',
}) {
  const apiKey = config.sarvam.apiKey;
  if (!apiKey || typeof apiKey !== 'string' || !apiKey.trim()) {
    throw new VoiceGatewayError(
      'Voice recognition service is not configured on the server. Please configure SARVAM_API_KEY.',
      503,
      'VOICE_GATEWAY_UNCONFIGURED'
    );
  }

  if (!audioBuffer || audioBuffer.length === 0) {
    throw new VoiceGatewayError(
      'Audio recording is empty. Please speak into the microphone and try again.',
      400,
      'EMPTY_AUDIO'
    );
  }

  if (audioBuffer.length > MAX_AUDIO_SIZE_BYTES) {
    throw new VoiceGatewayError(
      `Audio recording exceeds the ${MAX_AUDIO_SIZE_BYTES / (1024 * 1024)}MB size limit.`,
      413,
      'PAYLOAD_TOO_LARGE'
    );
  }

  // Inspect container headers
  const detected = inspectAudioHeader(audioBuffer);
  const normalizedMime = detected ? detected.mimeType : normalizeMimeType(mimeType);
  const targetFilename = filename.includes('.')
    ? filename
    : `recording${detected ? detected.extension : '.webm'}`;

  // Build standard Web FormData for the upstream call
  const formData = new FormData();
  const fileBlob = new Blob([audioBuffer], { type: normalizedMime });
  formData.append('file', fileBlob, targetFilename);
  formData.append('model', model);
  formData.append('language_code', languageCode);
  if (model.startsWith('saaras:')) {
    formData.append('mode', mode);
  }

  const endpoint = config.sarvam.sttEndpoint;
  const timeoutMs = config.sarvam.timeoutMs;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'api-subscription-key': apiKey.trim(),
      },
      body: formData,
      signal: controller.signal,
    });

    clearTimeout(timer);

    if (!response.ok) {
      let upstreamMsg = `Upstream HTTP ${response.status}`;
      try {
        const errorJson = await response.json();
        if (errorJson?.error && typeof errorJson.error === 'object') {
          upstreamMsg = errorJson.error.message || upstreamMsg;
        } else if (errorJson?.message) {
          upstreamMsg = errorJson.message;
        } else if (typeof errorJson?.error === 'string') {
          upstreamMsg = errorJson.error;
        }
      } catch (_) {
        try {
          const text = await response.text();
          if (text) upstreamMsg = text;
        } catch (_) {}
      }

      if (response.status === 401 || response.status === 403) {
        throw new VoiceGatewayError(
          'Speech recognition provider authentication failed.',
          502,
          'UPSTREAM_AUTH_FAILED'
        );
      }

      if (response.status === 429) {
        throw new VoiceGatewayError(
          'Speech service rate limit reached. Please wait a moment and try again.',
          429,
          'RATE_LIMIT_EXCEEDED'
        );
      }

      if (response.status === 400) {
        throw new VoiceGatewayError(
          'Speech recognition request was rejected by provider.',
          400,
          'INVALID_AUDIO_FORMAT',
          upstreamMsg
        );
      }

      throw new VoiceGatewayError(
        'Speech recognition service encountered an upstream error.',
        502,
        'UPSTREAM_SERVICE_ERROR',
        upstreamMsg
      );
    }

    const data = await response.json();
    const rawTranscript = typeof data.transcript === 'string' ? data.transcript.trim() : '';

    return {
      transcript: rawTranscript,
      language_code: data.language_code || languageCode,
      request_id: data.request_id || null,
    };
  } catch (err) {
    clearTimeout(timer);
    if (err instanceof VoiceGatewayError) {
      throw err;
    }
    if (err.name === 'AbortError') {
      throw new VoiceGatewayError(
        'Speech recognition service timed out. Please try again.',
        504,
        'GATEWAY_TIMEOUT'
      );
    }
    throw new VoiceGatewayError(
      'Failed to connect to speech recognition service.',
      502,
      'UPSTREAM_NETWORK_ERROR',
      err.message
    );
  }
}

/**
 * Synthesizes text to speech via Sarvam TTS using server credentials.
 * @param {Object} params
 * @param {string} params.text
 * @param {string} params.languageCode - e.g. 'en-IN'
 * @param {string} [params.speaker]
 * @param {string} [params.model]
 * @returns {Promise<{ audioBase64: string, language: string, speaker: string, format: string }>}
 */
export async function synthesizeSpeechGateway({
  text,
  languageCode = 'en-IN',
  speaker = DEFAULT_SPEAKER,
  model = DEFAULT_TTS_MODEL,
}) {
  const apiKey = config.sarvam.apiKey;
  if (!apiKey || typeof apiKey !== 'string' || !apiKey.trim()) {
    throw new VoiceGatewayError(
      'Voice synthesis service is not configured on the server. Please configure SARVAM_API_KEY.',
      503,
      'VOICE_GATEWAY_UNCONFIGURED'
    );
  }

  if (!text || typeof text !== 'string' || !text.trim()) {
    throw new VoiceGatewayError(
      'No text provided for speech synthesis.',
      400,
      'EMPTY_TEXT'
    );
  }

  const cleanText = text.trim();
  if (cleanText.length > MAX_TEXT_LENGTH) {
    throw new VoiceGatewayError(
      `Text length exceeds the maximum limit of ${MAX_TEXT_LENGTH} characters.`,
      400,
      'TEXT_TOO_LONG'
    );
  }

  // Resolve natural speaker voice per language (e.g. 'pavithra' for Tamil/Kannada, 'meera' for Hindi/English)
  const targetSpeaker = getRecommendedSpeaker(languageCode, speaker);

  // Check server-side prompt cache for static phrases (0ms upstream roundtrip)
  const cachedAudio = getCachedTtsAudio(cleanText, languageCode, targetSpeaker, model);
  if (cachedAudio) {
    return {
      audioBase64: cachedAudio,
      language: languageCode,
      speaker: targetSpeaker,
      format: 'wav',
      fromCache: true,
    };
  }

  const endpoint = config.sarvam.ttsEndpoint;
  const timeoutMs = config.sarvam.timeoutMs;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'api-subscription-key': apiKey.trim(),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        inputs: [cleanText],
        target_language_code: languageCode,
        speaker: targetSpeaker,
        model,
      }),
      signal: controller.signal,
    });

    clearTimeout(timer);

    if (!response.ok) {
      let upstreamMsg = `Upstream HTTP ${response.status}`;
      try {
        const errorJson = await response.json();
        if (errorJson?.error && typeof errorJson.error === 'object') {
          upstreamMsg = errorJson.error.message || upstreamMsg;
        } else if (errorJson?.message) {
          upstreamMsg = errorJson.message;
        }
      } catch (_) {}

      if (response.status === 401 || response.status === 403) {
        throw new VoiceGatewayError(
          'Speech synthesis provider authentication failed.',
          502,
          'UPSTREAM_AUTH_FAILED'
        );
      }

      if (response.status === 429) {
        throw new VoiceGatewayError(
          'Speech service rate limit reached. Please wait a moment and try again.',
          429,
          'RATE_LIMIT_EXCEEDED'
        );
      }

      throw new VoiceGatewayError(
        'Speech synthesis service encountered an upstream error.',
        502,
        'UPSTREAM_SERVICE_ERROR',
        upstreamMsg
      );
    }

    const data = await response.json();
    if (!data.audios || !data.audios[0]) {
      throw new VoiceGatewayError(
        'No audio returned by speech synthesis provider.',
        502,
        'NO_AUDIO_RETURNED'
      );
    }

    const audioBase64 = data.audios[0];
    // Cache static assistant prompts to optimize first response latency for future requests
    setCachedTtsAudio(cleanText, languageCode, targetSpeaker, model, audioBase64);

    return {
      audioBase64,
      language: languageCode,
      speaker: targetSpeaker,
      format: 'wav',
      fromCache: false,
    };
  } catch (err) {
    clearTimeout(timer);
    if (err instanceof VoiceGatewayError) {
      throw err;
    }
    if (err.name === 'AbortError') {
      throw new VoiceGatewayError(
        'Speech synthesis service timed out.',
        504,
        'GATEWAY_TIMEOUT'
      );
    }
    throw new VoiceGatewayError(
      'Failed to connect to speech synthesis service.',
      502,
      'UPSTREAM_NETWORK_ERROR',
      err.message
    );
  }
}

/**
 * Translates text via Sarvam Translate API using server credentials.
 *
 * @param {Object} options
 * @param {string} options.input - Text to translate
 * @param {string} [options.sourceLanguageCode='en-IN'] - Source language (e.g. 'en-IN' or 'en')
 * @param {string} [options.targetLanguageCode='ta-IN'] - Target language (e.g. 'ta-IN' or 'ta')
 * @param {string} [options.mode='formal'] - Translation mode ('formal' or 'code-mixed')
 * @param {string} [options.model] - Model name ('mayura:v1')
 * @returns {Promise<{ translatedText: string, sourceLanguage: string, targetLanguage: string, provider: string, model: string }>}
 */
export async function translateTextGateway({
  input,
  sourceLanguageCode = 'en-IN',
  targetLanguageCode = 'ta-IN',
  mode = 'formal',
  model = DEFAULT_TRANSLATE_MODEL,
}) {
  const apiKey = config.sarvam.apiKey;
  if (!apiKey) {
    throw new VoiceGatewayError(
      'Translation service is not configured on the server. Please configure SARVAM_API_KEY.',
      503,
      'TRANSLATE_GATEWAY_UNCONFIGURED'
    );
  }

  if (!input || typeof input !== 'string' || !input.trim()) {
    throw new VoiceGatewayError('No input text provided for translation.', 400, 'EMPTY_INPUT');
  }

  const cleanInput = input.trim();
  const normSource = normalizeLanguageCode(sourceLanguageCode) || 'en-IN';
  const normTarget = normalizeLanguageCode(targetLanguageCode) || 'ta-IN';

  const endpoint = config.sarvam.translateEndpoint || 'https://api.sarvam.ai/translate';
  const timeoutMs = config.sarvam.timeoutMs || 30000;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'api-subscription-key': apiKey,
      },
      body: JSON.stringify({
        input: cleanInput,
        source_language_code: normSource,
        target_language_code: normTarget,
        mode: mode || 'formal',
        model: model || DEFAULT_TRANSLATE_MODEL,
      }),
      signal: controller.signal,
    });

    clearTimeout(timer);

    if (!response.ok) {
      let upstreamMsg = response.statusText;
      try {
        const errJson = await response.json();
        if (errJson && (errJson.message || errJson.error)) {
          upstreamMsg = errJson.message || errJson.error;
        }
      } catch (_) {}

      if (response.status === 401 || response.status === 403) {
        throw new VoiceGatewayError(
          'Translation provider authentication failed.',
          502,
          'UPSTREAM_AUTH_FAILED'
        );
      }

      if (response.status === 429) {
        throw new VoiceGatewayError(
          'Translation service rate limit reached. Please wait a moment and try again.',
          429,
          'RATE_LIMIT_EXCEEDED'
        );
      }

      throw new VoiceGatewayError(
        'Translation service encountered an upstream error.',
        502,
        'UPSTREAM_SERVICE_ERROR',
        upstreamMsg
      );
    }

    const data = await response.json();
    const translatedText = data.translated_text || data.translation || '';

    if (!translatedText) {
      throw new VoiceGatewayError(
        'Empty translation returned by provider.',
        502,
        'EMPTY_TRANSLATION_RETURNED'
      );
    }

    return {
      translatedText,
      sourceLanguage: normSource,
      targetLanguage: normTarget,
      provider: 'sarvam-ai',
      model: model || DEFAULT_TRANSLATE_MODEL,
    };
  } catch (err) {
    clearTimeout(timer);
    if (err instanceof VoiceGatewayError) {
      throw err;
    }
    if (err.name === 'AbortError') {
      throw new VoiceGatewayError('Translation service timed out.', 504, 'GATEWAY_TIMEOUT');
    }
    throw new VoiceGatewayError(
      'Failed to connect to translation service.',
      502,
      'UPSTREAM_NETWORK_ERROR',
      err.message
    );
  }
}

export default {
  normalizeLanguageCode,
  inspectAudioHeader,
  normalizeMimeType,
  VoiceGatewayError,
  transcribeAudioGateway,
  synthesizeSpeechGateway,
  translateTextGateway,
  SUPPORTED_LANGUAGES,
  RECOMMENDED_SPEAKERS,
  getRecommendedSpeaker,
  getCachedTtsAudio,
  setCachedTtsAudio,
  clearTtsCache,
};
