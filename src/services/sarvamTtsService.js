/**
 * @file sarvamTtsService.js
 * @description Dedicated Text-to-Speech (TTS) service for NagarMitra AI Conversational Voice Assistant.
 * Uses Sarvam AI's documented bulbul:v3 multilingual TTS endpoint with high-fidelity speech synthesis
 * in Tamil, Kannada, and Hindi. Provides natural British English voice selection and robust
 * browser SpeechSynthesis fallback, in-memory audio caching, and zero-overlap playback control.
 */

import { getSarvamApiKey } from './sarvamSpeechService.js';
import { getApiUrl } from '../config/apiConfig.js';

export const DEFAULT_TTS_GATEWAY = '/api/voice/synthesize';
export const SARVAM_TTS_ENDPOINT = 'https://api.sarvam.ai/text-to-speech';
export const DEFAULT_TTS_MODEL = 'bulbul:v3';
export const DEFAULT_SPEAKER = 'priya';

/**
 * Natural voice mappings tailored to each supported language based on Sarvam AI bulbul:v3 documentation:
 * - 'pavithra': authentic Southern phoneme rendering for Tamil & Kannada
 * - 'meera': warm, clear natural pacing for Hindi and Indian English
 */
export const RECOMMENDED_SPEAKERS = {
  en: 'kavya',
  ta: 'kavitha',
  kn: 'roopa',
  hi: 'kavya',
};

export const TTS_LANGUAGE_MAP = {
  en: 'en-IN',
  ta: 'ta-IN',
  kn: 'kn-IN',
  hi: 'hi-IN',
};

// Global audio playback & state management
let currentAudioElement = null;
let currentUtterance = null;
let isCurrentlyPlaying = false;
let currentPlaybackId = 0;
let inFlightFetchController = null;
let lastSpokenUtterance = null;
let cachedBrowserVoices = [];

// ============================================================================
// 1. In-Memory Client-Side Audio Cache (Two-Tier Latency Optimization)
// ============================================================================
const clientAudioCache = new Map();
const MAX_CLIENT_CACHE = 50;

/**
 * Generates an isolated cache key based on text, language, speaker, and provider.
 * Prevents cross-language or cross-voice audio collisions.
 * @param {string} text
 * @param {string} language
 * @param {string} speaker
 * @param {string} [provider]
 * @returns {string}
 */
export function getClientCacheKey(text, language, speaker, provider = 'sarvam') {
  const clean = text.trim().toLowerCase().replace(/\s+/g, ' ');
  return `${provider}:${language}:${speaker}:${clean}`;
}

/**
 * Retrieves cached audio base64 for static assistant prompts.
 * Strictly ignores long dynamic user text to prevent memory bloating and privacy leakage.
 * @param {string} text
 * @param {string} language
 * @param {string} speaker
 * @param {string} [provider]
 * @returns {string|null}
 */
export function getCachedClientAudio(text, language, speaker, provider = 'sarvam') {
  if (!text || text.length > 300) return null;
  const key = getClientCacheKey(text, language, speaker, provider);
  return clientAudioCache.get(key) || null;
}

/**
 * Stores audio base64 in client memory cache.
 * @param {string} text
 * @param {string} language
 * @param {string} speaker
 * @param {string} audioBase64
 * @param {string} [provider]
 */
export function setCachedClientAudio(text, language, speaker, audioBase64, provider = 'sarvam') {
  if (!text || text.length > 300 || !audioBase64) return;
  if (clientAudioCache.size >= MAX_CLIENT_CACHE) {
    const oldestKey = clientAudioCache.keys().next().value;
    if (oldestKey) clientAudioCache.delete(oldestKey);
  }
  const key = getClientCacheKey(text, language, speaker, provider);
  clientAudioCache.set(key, audioBase64);
}

/**
 * Clears the client-side audio cache (useful for testing or memory reclamation).
 */
export function clearClientAudioCache() {
  clientAudioCache.clear();
}

// ============================================================================
// 2. Language & Speaker Voice Resolution
// ============================================================================

/**
 * Resolves Sarvam TTS language code from app language
 * @param {string} langCode
 * @returns {string}
 */
export function getTtsLanguageCode(langCode) {
  if (!langCode || typeof langCode !== 'string') return 'en-IN';
  const clean = langCode.trim().toLowerCase();
  if (TTS_LANGUAGE_MAP[clean]) {
    return TTS_LANGUAGE_MAP[clean];
  }
  if (clean.includes('-')) {
    const [prefix] = clean.split('-');
    if (TTS_LANGUAGE_MAP[prefix]) {
      return TTS_LANGUAGE_MAP[prefix];
    }
  }
  return 'en-IN';
}

/**
 * Resolves the recommended natural speaker voice for a given language.
 * @param {string} language
 * @param {string|null} [overrideSpeaker]
 * @returns {string}
 */
export function getRecommendedSpeaker(language, overrideSpeaker = null) {
  if (overrideSpeaker && typeof overrideSpeaker === 'string' && overrideSpeaker.trim()) {
    return overrideSpeaker.trim();
  }
  const clean = (language || 'en').trim().toLowerCase().split('-')[0];
  return RECOMMENDED_SPEAKERS[clean] || DEFAULT_SPEAKER;
}

/**
 * Resolves the TTS endpoint.
 * In browser environments, defaults to the secure Express Voice Gateway (/api/voice/synthesize).
 * In Node.js unit tests, defaults to direct Sarvam endpoint.
 * @param {string} [overrideEndpoint]
 * @returns {string}
 */
export function getTtsEndpoint(overrideEndpoint) {
  if (overrideEndpoint && typeof overrideEndpoint === 'string' && overrideEndpoint.trim()) {
    return overrideEndpoint.trim();
  }
  try {
    if (typeof import.meta !== 'undefined' && import.meta.env?.VITE_SARVAM_TTS_URL) {
      return import.meta.env.VITE_SARVAM_TTS_URL.trim();
    }
  } catch (_) {}
  try {
    if (typeof process !== 'undefined' && process.env?.VITE_SARVAM_TTS_URL) {
      return process.env.VITE_SARVAM_TTS_URL.trim();
    }
  } catch (_) {}

  // In browser environments, default to Express Voice Gateway
  if (typeof window !== 'undefined') {
    return getApiUrl(DEFAULT_TTS_GATEWAY);
  }

  // In Node.js environments (unit tests), default to direct Sarvam endpoint
  return SARVAM_TTS_ENDPOINT;
}

// ============================================================================
// 3. British English Browser Voice Discovery
// ============================================================================

// Listen for voices asynchronously loading in Chromium / WebKit
if (typeof window !== 'undefined' && window.speechSynthesis) {
  try {
    cachedBrowserVoices = window.speechSynthesis.getVoices() || [];
    window.speechSynthesis.onvoiceschanged = () => {
      cachedBrowserVoices = window.speechSynthesis.getVoices() || [];
    };
  } catch (_) {}
}

/**
 * Finds the highest-fidelity British English voice available in the client browser.
 * Prioritizes Microsoft Natural UK (Libby, Sonia, Oliver), Google UK English, Apple UK (Daniel, Serena).
 * @param {SpeechSynthesisVoice[]} [voiceList]
 * @returns {SpeechSynthesisVoice|null}
 */
export function getBestBritishVoice(voiceList = null) {
  let list = voiceList;
  if (!list && typeof window !== 'undefined' && window.speechSynthesis) {
    list = (cachedBrowserVoices.length ? cachedBrowserVoices : window.speechSynthesis.getVoices()) || [];
  }
  if (!list || list.length === 0) return null;

  // 1. High-fidelity Microsoft Natural UK voices
  const naturalUk = list.find(v =>
    (v.lang === 'en-GB' || v.lang === 'en_GB') &&
    /natural|online/i.test(v.name) &&
    /libby|sonia|oliver|ryan/i.test(v.name)
  );
  if (naturalUk) return naturalUk;

  // 2. Google UK English
  const googleUk = list.find(v =>
    (v.lang === 'en-GB' || v.lang === 'en_GB') &&
    /google\s+uk/i.test(v.name)
  );
  if (googleUk) return googleUk;

  // 3. Apple UK voices (Daniel, Serena, Oliver, Stephanie, Martha)
  const appleUk = list.find(v =>
    (v.lang === 'en-GB' || v.lang === 'en_GB') &&
    /daniel|serena|oliver|stephanie|martha/i.test(v.name)
  );
  if (appleUk) return appleUk;

  // 4. Any exact en-GB / en_GB tagged voice
  const anyUk = list.find(v =>
    v.lang === 'en-GB' || v.lang === 'en_GB' || /united kingdom|british/i.test(v.name)
  );
  if (anyUk) return anyUk;

  return null;
}

/**
 * Inspects runtime browser speech synthesis voices and identifies available British voices.
 * @param {Array<SpeechSynthesisVoice>|null} [voiceList] - Optional custom voice list for testing/runtime override
 * @returns {{ voices: Array, britishVoices: Array, preferredVoice: Object|null, britishVoice: Object|null, hasBritishVoice: boolean, hasBritish: boolean, totalVoices: number }}
 */
export function inspectBrowserVoices(voiceList = null) {
  let list = voiceList;
  if (!list && typeof window !== 'undefined' && window.speechSynthesis) {
    list = (cachedBrowserVoices.length ? cachedBrowserVoices : window.speechSynthesis.getVoices()) || [];
  }
  list = list || [];

  const britishVoice = getBestBritishVoice(list);
  const britishVoices = list.filter(v =>
    (v.lang === 'en-GB' || v.lang === 'en_GB' || /united kingdom|british/i.test(v.name))
  );

  return {
    voices: list,
    britishVoices,
    preferredVoice: britishVoice,
    britishVoice,
    hasBritishVoice: Boolean(britishVoice),
    hasBritish: Boolean(britishVoice),
    totalVoices: list.length,
  };
}

// ============================================================================
// 4. Speech Synthesis Core Function
// ============================================================================

/**
 * Synthesizes speech using Sarvam AI Text-to-Speech API or Express Voice Gateway.
 * Supports in-memory prompt audio caching to achieve < 5ms response times on repeated questions.
 * @param {string} text - Text to synthesize
 * @param {string} language - Language code ('en', 'ta', 'kn', 'hi')
 * @param {Object} [options]
 * @param {string} [options.speaker] - Speaker voice override
 * @param {string} [options.model] - Model name (default: 'bulbul:v3')
 * @param {string} [options.endpoint] - Custom endpoint override
 * @param {AbortSignal} [options.signal] - Optional abort signal
 * @returns {Promise<{ success: boolean, audioBase64?: string, error?: string, message?: string, fromCache?: boolean }>}
 */
export async function synthesizeSpeech(text, language = 'en', options = {}) {
  if (!text || typeof text !== 'string' || !text.trim()) {
    return { success: false, error: 'EMPTY_TEXT', message: 'No text provided for speech synthesis.' };
  }

  const apiKey = getSarvamApiKey(options.apiKey);
  const endpoint = getTtsEndpoint(options.endpoint);
  const usingGateway = endpoint === DEFAULT_TTS_GATEWAY || endpoint.startsWith('/api/voice');

  if ((!usingGateway && !apiKey) || options.apiKey === '') {
    return { success: false, error: 'MISSING_API_KEY', message: 'Sarvam API key is not configured. Please configure SARVAM_API_KEY.' };
  }

  const targetLang = getTtsLanguageCode(language);
  const speaker = getRecommendedSpeaker(language, options.speaker);
  const model = options.model || DEFAULT_TTS_MODEL;

  // Check client-side in-memory prompt cache for instant playback
  const cachedAudio = getCachedClientAudio(text, language, speaker, 'sarvam');
  if (cachedAudio) {
    return {
      success: true,
      audioBase64: cachedAudio,
      language: targetLang,
      speaker,
      fromCache: true,
    };
  }

  try {
    const fetchHeaders = {
      'Content-Type': 'application/json',
    };
    if (apiKey && !usingGateway) {
      fetchHeaders['api-subscription-key'] = apiKey;
    }

    const requestBody = usingGateway
      ? JSON.stringify({
          text: text.trim(),
          language: targetLang,
          target_language_code: targetLang,
          speaker,
          model,
        })
      : JSON.stringify({
          inputs: [text.trim()],
          target_language_code: targetLang,
          speaker,
          model,
        });

    const controller = new AbortController();
    const fetchTimer = setTimeout(() => controller.abort(), 2500);
    const combinedSignal = options.signal || controller.signal;

    let response;
    try {
      response = await fetch(endpoint, {
        method: 'POST',
        headers: fetchHeaders,
        body: requestBody,
        signal: combinedSignal,
      });
    } finally {
      clearTimeout(fetchTimer);
    }

    if (!response.ok) {
      let errDetails = `TTS API returned HTTP ${response.status}`;
      let errCode = 'TTS_API_ERROR';
      try {
        const errorJson = await response.json();
        if (errorJson?.error && typeof errorJson.error === 'object') {
          errDetails = errorJson.error.message || errDetails;
          errCode = errorJson.error.code || errCode;
        } else if (errorJson?.message) {
          errDetails = errorJson.message;
          errCode = errorJson.error || errCode;
        } else if (typeof errorJson?.error === 'string') {
          errDetails = errorJson.error;
          errCode = errorJson.error;
        }
      } catch (_) {}

      if (response.status === 503) {
        errCode = 'VOICE_GATEWAY_UNCONFIGURED';
        errDetails = 'Voice service is not configured on the server. Please configure SARVAM_API_KEY.';
      }

      console.warn(`[Sarvam TTS] HTTP ${response.status}: ${errDetails}`);
      return { success: false, status: response.status, error: errCode, message: errDetails };
    }

    const data = await response.json();
    const audioBase64 = data.audioBase64 || data.audios?.[0];
    if (!audioBase64) {
      return { success: false, error: 'NO_AUDIO_RETURNED', message: 'No audio returned in response.' };
    }

    // Cache static prompt audio in memory
    setCachedClientAudio(text, language, speaker, audioBase64, 'sarvam');

    return {
      success: true,
      audioBase64,
      language: targetLang,
      speaker,
      fromCache: false,
    };
  } catch (err) {
    if (err.name === 'AbortError') {
      return { success: false, error: 'ABORTED', message: 'Speech synthesis request was aborted.' };
    }
    console.warn('[Sarvam TTS] Request error:', err.message);
    return { success: false, error: 'NETWORK_ERROR', message: err.message };
  }
}

// ============================================================================
// 5. Browser SpeechSynthesis Fallback & British Voice Engine
// ============================================================================

/**
 * Speaks text using the browser SpeechSynthesis API.
 * Automatically selects a natural British English (en-GB) voice when available.
 * @param {string} text
 * @param {string} language
 * @param {number|null} [playbackId]
 * @param {Object} [options]
 * @returns {Promise<{ success: boolean, provider: 'browser'|'none', interrupted?: boolean, voiceName?: string, isBritish?: boolean, error?: string, message?: string }>}
 */
export function speakWithBrowserTts(text, language = 'en', playbackId = null, options = {}) {
  return new Promise((resolve) => {
    if (playbackId !== null && playbackId !== currentPlaybackId) {
      resolve({ success: false, provider: 'browser', interrupted: true });
      return;
    }

    if (typeof window === 'undefined' || !window.speechSynthesis) {
      resolve({ success: false, provider: 'none', message: 'SpeechSynthesis not supported' });
      return;
    }

    let isDone = false;
    let watchdogTimer = null;

    try {
      // 1. Strict mutual exclusion: completely silence and detach any active Sarvam Audio
      if (currentAudioElement) {
        try {
          currentAudioElement.onended = null;
          currentAudioElement.onerror = null;
          currentAudioElement.pause();
          currentAudioElement.currentTime = 0;
          currentAudioElement.src = '';
          if (typeof currentAudioElement.load === 'function') {
            currentAudioElement.load();
          }
        } catch (_) {}
        currentAudioElement = null;
      }

      // 2. Cancel any pending browser speech synthesis
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      const isEnglish = language.startsWith('en');

      let voiceUsed = null;
      let isBritish = false;

      if (isEnglish) {
        const britishVoice = getBestBritishVoice();
        if (britishVoice) {
          utterance.voice = britishVoice;
          utterance.lang = 'en-GB';
          voiceUsed = britishVoice.name;
          isBritish = true;
        } else {
          utterance.lang = 'en-GB';
          voiceUsed = 'system-default-en';
          isBritish = false;
        }
      } else {
        utterance.lang = getTtsLanguageCode(language);
        voiceUsed = 'system-default';
      }

      utterance.rate = options.rate || 0.95;
      utterance.pitch = options.pitch || 1.0;

      currentUtterance = utterance;
      isCurrentlyPlaying = true;

      const cleanup = () => {
        if (watchdogTimer) {
          clearTimeout(watchdogTimer);
          watchdogTimer = null;
        }
        if (currentUtterance === utterance) {
          currentUtterance = null;
          isCurrentlyPlaying = false;
        }
      };

      const finish = (result) => {
        if (isDone) return;
        isDone = true;
        cleanup();
        resolve(result);
      };

      utterance.onend = () => {
        if (playbackId === null || playbackId === currentPlaybackId) {
          finish({ success: true, provider: 'browser', voiceName: voiceUsed, isBritish });
        } else {
          finish({ success: false, provider: 'browser', interrupted: true });
        }
      };

      utterance.onerror = (e) => {
        if (e.error === 'interrupted' || e.error === 'canceled') {
          finish({ success: true, provider: 'browser', interrupted: true });
        } else {
          finish({ success: false, provider: 'browser', error: e.error, voiceName: voiceUsed, isBritish });
        }
      };

      // Watchdog: Chromium bug where onend never fires if tab is unfocused or speech synthesis stalls
      const timeoutMs = Math.max(5000, Math.min(15000, (text || '').length * 100));
      watchdogTimer = setTimeout(() => {
        finish({ success: true, provider: 'browser', voiceName: voiceUsed, isBritish, watchdog: true });
      }, timeoutMs);

      // If speech synthesis is paused, resume it
      try {
        if (window.speechSynthesis.paused) {
          window.speechSynthesis.resume();
        }
      } catch (_) {}

      window.speechSynthesis.speak(utterance);
    } catch (err) {
      if (watchdogTimer) clearTimeout(watchdogTimer);
      isCurrentlyPlaying = false;
      currentUtterance = null;
      resolve({ success: false, provider: 'browser', message: err.message });
    }
  });
}

// ============================================================================
// 6. Centralized Single-Audio Playback Controller
// ============================================================================

/**
 * Speaks question aloud using optimized voice strategy:
 * - For English: uses genuine British English (en-GB) voice with 0ms delay when available.
 * - For Tamil, Kannada, and Hindi: synthesizes via Sarvam AI's authentic Indic neural TTS.
 * - Utilizes in-memory caching to eliminate redundant synthesis calls.
 * - Enforces zero-overlap playback and clean resource disposal.
 *
 * @param {string} text - Text to speak
 * @param {string} language - Language code ('en', 'ta', 'kn', 'hi')
 * @param {Object} [options]
 * @param {boolean} [options.preferBritish] - Whether to use British browser voice for English (default: true)
 * @param {boolean} [options.forceSarvam] - Force Sarvam cloud TTS even for English (default: false)
 * @returns {Promise<{ success: boolean, provider: 'sarvam'|'browser'|'none', aborted?: boolean, voiceName?: string, isBritish?: boolean }>}
 */
export async function speak(text, language = 'en', options = {}) {
  // Stop active audio or in-flight requests immediately
  stop();

  if (!text || typeof text !== 'string' || !text.trim()) {
    return { success: false, provider: 'none', message: 'No text provided to speak.' };
  }

  // Record last spoken utterance for replay button functionality
  lastSpokenUtterance = { text, language, options };

  // Increment monotonic playback ID
  const myPlaybackId = ++currentPlaybackId;

  const isEnglish = language.startsWith('en');
  const preferBritish = options.preferBritish !== false;
  const forceSarvam = options.forceSarvam === true;

  // 1. Natural Voice Strategy for English in Browser:
  // If in browser and SpeechSynthesis is available, use browser SpeechSynthesis directly (0ms network delay, never hangs!)
  if (isEnglish && !forceSarvam && typeof window !== 'undefined' && window.speechSynthesis) {
    return speakWithBrowserTts(text, 'en', myPlaybackId, options);
  }

  // 2. Synthesize via Sarvam Gateway (Tamil, Kannada, Hindi, or English fallback)
  inFlightFetchController = new AbortController();
  const fetchSignal = inFlightFetchController.signal;

  const synthRes = await synthesizeSpeech(text, language, {
    ...options,
    signal: fetchSignal,
  });

  // Guard: if another speak() or stop() occurred while fetching, abort immediately
  if (myPlaybackId !== currentPlaybackId) {
    return { success: false, provider: 'none', aborted: true };
  }

  inFlightFetchController = null;

  if (synthRes.success && synthRes.audioBase64 && typeof window !== 'undefined' && typeof window.Audio !== 'undefined') {
    return new Promise((resolve) => {
      if (myPlaybackId !== currentPlaybackId) {
        resolve({ success: false, provider: 'sarvam', aborted: true });
        return;
      }

      try {
        // Enforce strict mutual exclusion: ensure browser SpeechSynthesis is stopped before Sarvam audio starts
        if (typeof window !== 'undefined' && window.speechSynthesis) {
          try {
            window.speechSynthesis.cancel();
          } catch (_) {}
        }

        const audioSrc = `data:audio/wav;base64,${synthRes.audioBase64}`;
        const audio = new window.Audio(audioSrc);
        currentAudioElement = audio;
        isCurrentlyPlaying = true;

        const cleanup = () => {
          if (currentAudioElement === audio) {
            try {
              audio.onended = null;
              audio.onerror = null;
            } catch (_) {}
            currentAudioElement = null;
            isCurrentlyPlaying = false;
          }
        };

        audio.onended = () => {
          cleanup();
          if (myPlaybackId === currentPlaybackId) {
            resolve({ success: true, provider: 'sarvam', fromCache: Boolean(synthRes.fromCache) });
          } else {
            resolve({ success: false, provider: 'sarvam', aborted: true });
          }
        };

        const handlePlaybackFailure = (reason, err) => {
          // Immediately stop and detach the audio element to prevent delayed double play
          try {
            audio.onended = null;
            audio.onerror = null;
            audio.pause();
            audio.currentTime = 0;
            audio.src = '';
            if (typeof audio.load === 'function') {
              audio.load();
            }
          } catch (_) {}
          cleanup();

          if (myPlaybackId === currentPlaybackId) {
            console.warn(`[Sarvam TTS] ${reason}, falling back to browser TTS:`, err);
            speakWithBrowserTts(text, language, myPlaybackId, options).then(resolve);
          } else {
            resolve({ success: false, provider: 'sarvam', aborted: true });
          }
        };

        audio.onerror = (e) => handlePlaybackFailure('Audio playback error', e);

        audio.play().catch((playErr) => handlePlaybackFailure('Audio play failed/blocked', playErr));
      } catch (err) {
        if (currentAudioElement) {
          currentAudioElement = null;
          isCurrentlyPlaying = false;
        }
        if (myPlaybackId === currentPlaybackId) {
          console.warn('[Sarvam TTS] Playback init failed, falling back:', err);
          speakWithBrowserTts(text, language, myPlaybackId, options).then(resolve);
        } else {
          resolve({ success: false, provider: 'sarvam', aborted: true });
        }
      }
    });
  }

  // 3. Fallback to browser SpeechSynthesis if Sarvam TTS is unconfigured or failed
  if (myPlaybackId === currentPlaybackId) {
    return speakWithBrowserTts(text, language, myPlaybackId, options);
  }

  return { success: false, provider: 'none', aborted: true };
}

/**
 * Replays the last spoken question or prompt.
 * Enables the citizen to re-listen without restarting the conversation.
 * @returns {Promise<{ success: boolean, provider: string }>}
 */
export function replayLastSpoken() {
  if (lastSpokenUtterance && lastSpokenUtterance.text) {
    return speak(lastSpokenUtterance.text, lastSpokenUtterance.language, lastSpokenUtterance.options);
  }
  return Promise.resolve({ success: false, provider: 'none', message: 'No previous utterance to replay.' });
}

/**
 * Pre-warms the prompt audio in the background before the citizen triggers the conversation.
 * Slashes time-to-first-speech when the assistant opens.
 * @param {string} text
 * @param {string} language
 * @returns {Promise<void>}
 */
export async function prewarmPromptAudio(text, language = 'en') {
  if (!text || !text.trim()) return;
  const speaker = getRecommendedSpeaker(language);
  if (getCachedClientAudio(text, language, speaker, 'sarvam')) return;
  try {
    await synthesizeSpeech(text, language, { speaker });
  } catch (_) {
    // Opportunistic background prewarming; ignore silent network failures
  }
}

/**
 * Stops any currently active speech playback immediately and aborts in-flight network requests.
 */
export function stop() {
  currentPlaybackId++;

  if (inFlightFetchController) {
    try {
      inFlightFetchController.abort();
    } catch (_) {}
    inFlightFetchController = null;
  }

  if (currentAudioElement) {
    try {
      currentAudioElement.onended = null;
      currentAudioElement.onerror = null;
      currentAudioElement.pause();
      currentAudioElement.currentTime = 0;
      currentAudioElement.src = '';
    } catch (_) {}
    currentAudioElement = null;
  }

  if (typeof window !== 'undefined' && window.speechSynthesis) {
    try {
      window.speechSynthesis.cancel();
    } catch (_) {}
  }

  currentUtterance = null;
  isCurrentlyPlaying = false;
}

/**
 * Pauses currently playing speech.
 */
export function pause() {
  if (currentAudioElement) {
    try {
      currentAudioElement.pause();
      isCurrentlyPlaying = false;
    } catch (_) {}
  } else if (typeof window !== 'undefined' && window.speechSynthesis) {
    try {
      window.speechSynthesis.pause();
      isCurrentlyPlaying = false;
    } catch (_) {}
  }
}

/**
 * Resumes paused speech.
 */
export function resume() {
  if (currentAudioElement) {
    try {
      currentAudioElement.play();
      isCurrentlyPlaying = true;
    } catch (_) {}
  } else if (typeof window !== 'undefined' && window.speechSynthesis) {
    try {
      window.speechSynthesis.resume();
      isCurrentlyPlaying = true;
    } catch (_) {}
  }
}

/**
 * Checks if speech is actively playing.
 * @returns {boolean}
 */
export function isPlaying() {
  return isCurrentlyPlaying;
}

export const sarvamTtsService = {
  speak,
  synthesizeSpeech,
  speakWithBrowserTts,
  stop,
  pause,
  resume,
  isPlaying,
  replayLastSpoken,
  prewarmPromptAudio,
  getBestBritishVoice,
  inspectBrowserVoices,
  getRecommendedSpeaker,
  getLanguageCode: getTtsLanguageCode,
  getCachedClientAudio,
  setCachedClientAudio,
  clearClientAudioCache,
  RECOMMENDED_SPEAKERS,
  LANGUAGE_MAP: TTS_LANGUAGE_MAP,
  ENDPOINT: SARVAM_TTS_ENDPOINT,
  DEFAULT_GATEWAY: DEFAULT_TTS_GATEWAY,
};

export default sarvamTtsService;
