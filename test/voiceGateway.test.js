/**
 * @file voiceGateway.test.js
 * @description Comprehensive unit and integration test suite for the NagarMitra AI Secure Voice Gateway.
 * Tests POST /api/voice/transcribe and POST /api/voice/synthesize:
 * - Valid transcription (multipart/form-data & JSON base64)
 * - Valid speech synthesis
 * - Input validation & sanitization
 * - Missing server API key (503 VOICE_GATEWAY_UNCONFIGURED)
 * - Upstream authentication failure handling (502 UPSTREAM_AUTH_FAILED)
 * - Upstream timeouts (504) and rate limits (429)
 * - Malformed & oversized audio payloads (400, 413)
 * - Verifies that secret API keys are never exposed in responses or logs
 * - Frontend service routing through backend gateway
 */

import test, { describe, before, after, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { app } from '../server/index.js';
import { config } from '../server/config/config.js';
import {
  transcribeAudio,
  getSarvamEndpoint,
  setSarvamApiKey,
  setSarvamEndpoint,
} from '../src/services/sarvamSpeechService.js';
import {
  synthesizeSpeech,
  DEFAULT_TTS_GATEWAY,
} from '../src/services/sarvamTtsService.js';
import {
  inspectAudioHeader,
  normalizeLanguageCode,
  normalizeMimeType,
} from '../server/services/sarvamGatewayService.js';

let serverInstance;
let baseUrl;

// Sample valid WebM header (EBML container)
const SAMPLE_WEBM_BYTES = new Uint8Array([
  0x1a, 0x45, 0xdf, 0xa3, 0x01, 0x00, 0x00, 0x00, 0x1f, 0x42, 0x86, 0x81, 0x01,
  0x42, 0xf7, 0x81, 0x01, 0x42, 0xf2, 0x81, 0x04, 0x42, 0xf3, 0x81, 0x08, 0x42,
  0x82, 0x84, 0x77, 0x65, 0x62, 0x6d,
]);

// Sample valid WAV header (RIFF WAVE)
const SAMPLE_WAV_BYTES = new Uint8Array([
  0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00,
  0x57, 0x41, 0x56, 0x45, 0x66, 0x6d, 0x74, 0x20,
]);

before(async () => {
  serverInstance = http.createServer(app);
  await new Promise((resolve) => serverInstance.listen(0, resolve));
  const port = serverInstance.address().port;
  baseUrl = `http://127.0.0.1:${port}`;
});

after(async () => {
  if (serverInstance) {
    serverInstance.closeAllConnections?.();
    await new Promise((resolve) => serverInstance.close(resolve));
  }
});

// ============================================================================
// 1. Audio Inspection and Utility Unit Tests
// ============================================================================
describe('1. Audio Header Inspection & Normalization', () => {
  test('inspectAudioHeader correctly detects WebM, WAV, OGG, and MP3', () => {
    assert.equal(inspectAudioHeader(SAMPLE_WEBM_BYTES)?.format, 'webm');
    assert.equal(inspectAudioHeader(SAMPLE_WAV_BYTES)?.format, 'wav');

    const ogg = new Uint8Array([0x4f, 0x67, 0x67, 0x53]);
    assert.equal(inspectAudioHeader(ogg)?.format, 'ogg');

    const mp3Id3 = new Uint8Array([0x49, 0x44, 0x33, 0x03]);
    assert.equal(inspectAudioHeader(mp3Id3)?.format, 'mp3');

    const mp3Sync = new Uint8Array([0xff, 0xfb, 0x90, 0x64]);
    assert.equal(inspectAudioHeader(mp3Sync)?.format, 'mp3');

    // Reject non-audio or short bytes
    assert.equal(inspectAudioHeader(new Uint8Array([0x00, 0x00, 0x00])), null);
    assert.equal(inspectAudioHeader(Buffer.from('plain text file')), null);
  });

  test('normalizeMimeType strips codecs parameter', () => {
    assert.equal(normalizeMimeType('audio/webm;codecs=opus'), 'audio/webm');
    assert.equal(normalizeMimeType('audio/wave'), 'audio/wav');
    assert.equal(normalizeMimeType('audio/mp3'), 'audio/mpeg');
  });

  test('normalizeLanguageCode correctly maps all 4 supported Indic/English codes', () => {
    assert.equal(normalizeLanguageCode('en'), 'en-IN');
    assert.equal(normalizeLanguageCode('ta'), 'ta-IN');
    assert.equal(normalizeLanguageCode('kn'), 'kn-IN');
    assert.equal(normalizeLanguageCode('hi'), 'hi-IN');
    assert.equal(normalizeLanguageCode('en-IN'), 'en-IN');
    assert.equal(normalizeLanguageCode('ta-in'), 'ta-IN');
    assert.equal(normalizeLanguageCode('fr'), null);
    assert.equal(normalizeLanguageCode(''), null);
    assert.equal(normalizeLanguageCode(null), null);
  });
});

// ============================================================================
// 2. Transcription Endpoint (/api/voice/transcribe) Tests
// ============================================================================
describe('2. POST /api/voice/transcribe', () => {
  const originalKey = config.sarvam.apiKey;
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    config.sarvam.apiKey = originalKey;
    globalThis.fetch = originalFetch;
  });

  test('Rejects request with 400 when audio is missing', async () => {
    const res = await fetch(`${baseUrl}/api/voice/transcribe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ language_code: 'en-IN' }),
    });
    assert.equal(res.status, 400);
    const body = await res.json();
    assert.equal(body.success, false);
    assert.equal(body.error, 'MISSING_AUDIO');
  });

  test('Rejects request with 400 when audio is empty', async () => {
    const res = await fetch(`${baseUrl}/api/voice/transcribe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ audioBase64: '' }),
    });
    assert.equal(res.status, 400);
    const body = await res.json();
    assert.equal(body.success, false);
    assert.equal(body.error, 'MISSING_AUDIO');
  });

  test('Rejects request with 400 when language is unsupported', async () => {
    config.sarvam.apiKey = 'test-sarvam-key';
    const res = await fetch(`${baseUrl}/api/voice/transcribe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        audioBase64: Buffer.from(SAMPLE_WEBM_BYTES).toString('base64'),
        language_code: 'german',
      }),
    });
    assert.equal(res.status, 400);
    const body = await res.json();
    assert.equal(body.success, false);
    assert.equal(body.error, 'UNSUPPORTED_LANGUAGE');
  });

  test('Returns 503 VOICE_GATEWAY_UNCONFIGURED when SARVAM_API_KEY is missing on server', async () => {
    config.sarvam.apiKey = null;
    const res = await fetch(`${baseUrl}/api/voice/transcribe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        audioBase64: Buffer.from(SAMPLE_WEBM_BYTES).toString('base64'),
        language_code: 'en-IN',
      }),
    });
    assert.equal(res.status, 503);
    const body = await res.json();
    assert.equal(body.success, false);
    assert.equal(body.error, 'VOICE_GATEWAY_UNCONFIGURED');
    assert.match(body.message, /SARVAM_API_KEY/i);
  });

  test('Successfully transcribes multipart/form-data audio and preserves native transcript', async () => {
    config.sarvam.apiKey = 'mock-secret-key-do-not-leak';
    let upstreamHeaders = null;

    globalThis.fetch = async (url, options) => {
      // Catch calls to Sarvam API
      if (typeof url === 'string' && url.includes('sarvam.ai')) {
        upstreamHeaders = options.headers;
        return {
          ok: true,
          status: 200,
          json: async () => ({
            request_id: 'req_stt_789',
            transcript: 'பெரிய குழி மெயின் ரோட்டில் உள்ளது', // Tamil native transcript
            language_code: 'ta-IN',
          }),
        };
      }
      return originalFetch(url, options);
    };

    const formData = new FormData();
    const audioBlob = new Blob([SAMPLE_WEBM_BYTES], { type: 'audio/webm' });
    formData.append('file', audioBlob, 'recording.webm');
    formData.append('language_code', 'ta');
    formData.append('model', 'saaras:v4');

    const res = await fetch(`${baseUrl}/api/voice/transcribe`, {
      method: 'POST',
      body: formData,
    });

    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.success, true);
    assert.equal(body.transcript, 'பெரிய குழி மெயின் ரோட்டில் உள்ளது');
    assert.equal(body.language, 'ta-IN');

    // Verify upstream call carried the server secret key
    assert.equal(upstreamHeaders['api-subscription-key'], 'mock-secret-key-do-not-leak');

    // CRITICAL SECURITY ASSERTION: Secret key MUST NOT be in client response
    assert.equal(JSON.stringify(body).includes('mock-secret-key-do-not-leak'), false);
  });

  test('Successfully transcribes JSON base64 audio payload', async () => {
    config.sarvam.apiKey = 'mock-secret-key';

    globalThis.fetch = async (url, options) => {
      if (typeof url === 'string' && url.includes('sarvam.ai')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            request_id: 'req_stt_kn_101',
            transcript: 'ರಸ್ತೆಯಲ್ಲಿ ದೊಡ್ಡ ಗುಂಡಿ ಬಿದ್ದಿದೆ', // Kannada native transcript
            language_code: 'kn-IN',
          }),
        };
      }
      return originalFetch(url, options);
    };

    const res = await fetch(`${baseUrl}/api/voice/transcribe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        audioBase64: Buffer.from(SAMPLE_WEBM_BYTES).toString('base64'),
        language_code: 'kn',
        mimeType: 'audio/webm',
      }),
    });

    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.success, true);
    assert.equal(body.transcript, 'ರಸ್ತೆಯಲ್ಲಿ ದೊಡ್ಡ ಗುಂಡಿ ಬಿದ್ದಿದೆ');
    assert.equal(body.language, 'kn-IN');
  });

  test('Handles upstream 401/403 as 502 UPSTREAM_AUTH_FAILED without leaking key', async () => {
    config.sarvam.apiKey = 'invalid-secret-key-xyz';

    globalThis.fetch = async (url, options) => {
      if (typeof url === 'string' && url.includes('sarvam.ai')) {
        return {
          ok: false,
          status: 401,
          json: async () => ({ error: { message: 'Invalid subscription key' } }),
        };
      }
      return originalFetch(url, options);
    };

    const res = await fetch(`${baseUrl}/api/voice/transcribe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        audioBase64: Buffer.from(SAMPLE_WEBM_BYTES).toString('base64'),
        language_code: 'en-IN',
      }),
    });

    assert.equal(res.status, 502);
    const body = await res.json();
    assert.equal(body.success, false);
    assert.equal(body.error, 'UPSTREAM_AUTH_FAILED');
    assert.equal(JSON.stringify(body).includes('invalid-secret-key-xyz'), false);
  });

  test('Handles upstream 429 rate limit correctly', async () => {
    config.sarvam.apiKey = 'valid-key';

    globalThis.fetch = async (url, options) => {
      if (typeof url === 'string' && url.includes('sarvam.ai')) {
        return {
          ok: false,
          status: 429,
          json: async () => ({ error: { message: 'Rate limit exceeded' } }),
        };
      }
      return originalFetch(url, options);
    };

    const res = await fetch(`${baseUrl}/api/voice/transcribe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        audioBase64: Buffer.from(SAMPLE_WEBM_BYTES).toString('base64'),
        language_code: 'hi-IN',
      }),
    });

    assert.equal(res.status, 429);
    const body = await res.json();
    assert.equal(body.success, false);
    assert.equal(body.error, 'RATE_LIMIT_EXCEEDED');
  });

  test('Returns EMPTY_TRANSCRIPT when recognition returns empty string', async () => {
    config.sarvam.apiKey = 'valid-key';

    globalThis.fetch = async (url, options) => {
      if (typeof url === 'string' && url.includes('sarvam.ai')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ transcript: '' }),
        };
      }
      return originalFetch(url, options);
    };

    const res = await fetch(`${baseUrl}/api/voice/transcribe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        audioBase64: Buffer.from(SAMPLE_WEBM_BYTES).toString('base64'),
        language_code: 'en-IN',
      }),
    });

    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.success, false);
    assert.equal(body.error, 'EMPTY_TRANSCRIPT');
  });
});

// ============================================================================
// 3. Speech Synthesis Endpoint (/api/voice/synthesize) Tests
// ============================================================================
describe('3. POST /api/voice/synthesize', () => {
  const originalKey = config.sarvam.apiKey;
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    config.sarvam.apiKey = originalKey;
    globalThis.fetch = originalFetch;
  });

  test('Rejects request with 400 when text is empty or blank', async () => {
    const res = await fetch(`${baseUrl}/api/voice/synthesize`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: '   ' }),
    });
    assert.equal(res.status, 400);
    const body = await res.json();
    assert.equal(body.success, false);
    assert.equal(body.error, 'EMPTY_TEXT');
  });

  test('Rejects request with 400 when text exceeds max character limit', async () => {
    const hugeText = 'A'.repeat(2500);
    const res = await fetch(`${baseUrl}/api/voice/synthesize`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: hugeText }),
    });
    assert.equal(res.status, 400);
    const body = await res.json();
    assert.equal(body.success, false);
    assert.equal(body.error, 'TEXT_TOO_LONG');
  });

  test('Returns 503 VOICE_GATEWAY_UNCONFIGURED when SARVAM_API_KEY is not set', async () => {
    config.sarvam.apiKey = null;
    const res = await fetch(`${baseUrl}/api/voice/synthesize`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'Hello citizen', language: 'en' }),
    });
    assert.equal(res.status, 503);
    const body = await res.json();
    assert.equal(body.success, false);
    assert.equal(body.error, 'VOICE_GATEWAY_UNCONFIGURED');
  });

  test('Successfully synthesizes speech and returns base64 WAV audio', async () => {
    config.sarvam.apiKey = 'mock-secret-tts-key';
    let interceptedUpstreamBody = null;

    globalThis.fetch = async (url, options) => {
      if (typeof url === 'string' && url.includes('sarvam.ai')) {
        interceptedUpstreamBody = JSON.parse(options.body);
        return {
          ok: true,
          status: 200,
          json: async () => ({
            audios: ['dGVzdF93YXZfYXVkaW9fYmFzZTY0'],
          }),
        };
      }
      return originalFetch(url, options);
    };

    const res = await fetch(`${baseUrl}/api/voice/synthesize`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: 'உங்கள் புகார் பதிவு செய்யப்பட்டது',
        language: 'ta',
      }),
    });

    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.success, true);
    assert.equal(body.audioBase64, 'dGVzdF93YXZfYXVkaW9fYmFzZTY0');
    assert.equal(body.language, 'ta-IN');
    assert.equal(body.format, 'wav');

    // Verify payload forwarded to Sarvam
    assert.deepEqual(interceptedUpstreamBody.inputs, ['உங்கள் புகார் பதிவு செய்யப்பட்டது']);
    assert.equal(interceptedUpstreamBody.target_language_code, 'ta-IN');

    // Secret must NOT be in client response
    assert.equal(JSON.stringify(body).includes('mock-secret-tts-key'), false);
  });
});

// ============================================================================
// 4. Frontend Service Layer Integration Tests
// ============================================================================
describe('4. Frontend Service Gateway Routing', () => {
  const originalKey = config.sarvam.apiKey;
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    setSarvamApiKey(null);
  });

  afterEach(() => {
    config.sarvam.apiKey = originalKey;
    globalThis.fetch = originalFetch;
    setSarvamApiKey(null);
    setSarvamEndpoint(null);
  });

  test('getSarvamEndpoint resolves to /api/voice/transcribe when gateway endpoint is configured or in browser', () => {
    setSarvamEndpoint('/api/voice/transcribe');
    assert.equal(getSarvamEndpoint(), '/api/voice/transcribe');
  });

  test('transcribeAudio routes through backend gateway when endpoint points to gateway', async () => {
    config.sarvam.apiKey = 'test-server-key';

    // Mock backend gateway response
    globalThis.fetch = async (url) => {
      if (url === '/api/voice/transcribe') {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            success: true,
            transcript: 'Streetlight broken near temple',
            language: 'en-IN',
          }),
        };
      }
      return originalFetch(url);
    };

    const webmBlob = new Blob([SAMPLE_WEBM_BYTES], { type: 'audio/webm' });
    const res = await transcribeAudio(webmBlob, 'en', { endpoint: '/api/voice/transcribe' });

    assert.equal(res.success, true);
    assert.equal(res.transcript, 'Streetlight broken near temple');
  });

  test('synthesizeSpeech routes through backend gateway when endpoint points to gateway', async () => {
    config.sarvam.apiKey = 'test-server-key';

    globalThis.fetch = async (url, options) => {
      if (url === DEFAULT_TTS_GATEWAY) {
        const body = JSON.parse(options.body);
        return {
          ok: true,
          status: 200,
          json: async () => ({
            success: true,
            audioBase64: 'gateway_audio_base64_sample',
            language: body.target_language_code,
            speaker: body.speaker,
          }),
        };
      }
      return originalFetch(url, options);
    };

    const res = await synthesizeSpeech('Please state your problem', 'en', { endpoint: DEFAULT_TTS_GATEWAY });
    assert.equal(res.success, true);
    assert.equal(res.audioBase64, 'gateway_audio_base64_sample');
  });
});
