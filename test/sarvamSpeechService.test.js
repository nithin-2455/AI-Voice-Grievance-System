import test from 'node:test';
import assert from 'node:assert/strict';
import {
  transcribeAudio,
  getSarvamLanguageCode,
  setSarvamApiKey,
  setSarvamEndpoint,
} from '../src/services/sarvamSpeechService.js';

test('getSarvamLanguageCode correctly maps all 4 supported languages', () => {
  assert.equal(getSarvamLanguageCode('en'), 'en-IN');
  assert.equal(getSarvamLanguageCode('ta'), 'ta-IN');
  assert.equal(getSarvamLanguageCode('kn'), 'kn-IN');
  assert.equal(getSarvamLanguageCode('hi'), 'hi-IN');
  assert.equal(getSarvamLanguageCode('en-IN'), 'en-IN');
  assert.equal(getSarvamLanguageCode('unknown'), 'unknown');
  assert.equal(getSarvamLanguageCode(''), 'unknown');
});

test('transcribeAudio returns MISSING_AUDIO when audioBlob is null', async () => {
  const res = await transcribeAudio(null, 'en');
  assert.equal(res.success, false);
  assert.equal(res.error, 'MISSING_AUDIO');
});

test('transcribeAudio returns EMPTY_AUDIO when blob has 0 bytes', async () => {
  const emptyBlob = new Blob([], { type: 'audio/webm' });
  const res = await transcribeAudio(emptyBlob, 'en');
  assert.equal(res.success, false);
  assert.equal(res.error, 'EMPTY_AUDIO');
});

test('transcribeAudio returns MISSING_API_KEY when key is not configured', async () => {
  setSarvamApiKey('');
  const dummyWebm = new Blob([new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0x77, 0x65, 0x62, 0x6d])], {
    type: 'audio/webm;codecs=opus',
  });
  const res = await transcribeAudio(dummyWebm, 'en', { apiKey: '' });
  assert.equal(res.success, false);
  assert.equal(res.error, 'MISSING_API_KEY');
});

test('transcribeAudio normalizes audio/webm;codecs=opus to audio/webm in FormData', async () => {
  const originalFetch = globalThis.fetch;
  let interceptedFormData = null;
  let interceptedHeaders = null;

  globalThis.fetch = async (url, options) => {
    interceptedHeaders = options.headers;
    interceptedFormData = options.body;

    return {
      ok: true,
      status: 200,
      json: async () => ({
        request_id: 'test_123',
        transcript: 'Pothole on Salem main road',
        language_code: 'en-IN',
      }),
    };
  };

  try {
    const webmBytes = new Uint8Array([
      0x1a, 0x45, 0xdf, 0xa3, 0x01, 0x00, 0x00, 0x00, 0x1f, 0x42, 0x86, 0x81, 0x01,
      0x42, 0xf7, 0x81, 0x01, 0x42, 0xf2, 0x81, 0x04, 0x42, 0xf3, 0x81, 0x08, 0x42,
      0x82, 0x84, 0x77, 0x65, 0x62, 0x6d,
    ]);

    const browserBlob = new Blob([webmBytes], { type: 'audio/webm;codecs=opus' });
    assert.equal(browserBlob.type, 'audio/webm;codecs=opus');

    const res = await transcribeAudio(browserBlob, 'en', {
      apiKey: 'test-secret-key-12345',
      endpoint: 'https://api.sarvam.ai/speech-to-text',
    });

    assert.equal(res.success, true);
    assert.equal(res.transcript, 'Pothole on Salem main road');

    // Verify FormData construction
    assert.ok(interceptedFormData);
    const uploadedFile = interceptedFormData.get('file');
    assert.ok(uploadedFile);
    // Crucial: The uploaded file type must be strictly 'audio/webm' without ';codecs=opus'
    assert.equal(uploadedFile.type, 'audio/webm');
    assert.equal(uploadedFile.name, 'recording.webm');
    assert.equal(interceptedFormData.get('model'), 'saaras:v4');
    assert.equal(interceptedFormData.get('language_code'), 'en-IN');
    assert.equal(interceptedHeaders['api-subscription-key'], 'test-secret-key-12345');
    // Ensure multipart Content-Type header was NOT manually hardcoded
    assert.equal(interceptedHeaders['Content-Type'], undefined);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('transcribeAudio maps HTTP 400 invalid file type to citizen-friendly error', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => ({
    ok: false,
    status: 400,
    json: async () => ({
      error: {
        message: 'Invalid file type: audio/webm;codecs=opus. Only [...] are allowed.',
        code: 'invalid_request_error',
      },
    }),
  });

  try {
    const webmBytes = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0x77, 0x65, 0x62, 0x6d]);
    const blob = new Blob([webmBytes], { type: 'audio/webm' });
    const res = await transcribeAudio(blob, 'ta', { apiKey: 'mock-key' });

    assert.equal(res.success, false);
    assert.equal(res.status, 400);
    assert.equal(res.error, 'INVALID_AUDIO_FORMAT');
    assert.match(res.message, /audio format was rejected/i);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('transcribeAudio maps HTTP 403 to AUTHENTICATION_FAILED', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => ({
    ok: false,
    status: 403,
    json: async () => ({
      error: {
        message: 'API key is invalid or expired',
        code: 'invalid_api_key_error',
      },
    }),
  });

  try {
    const webmBytes = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0x77, 0x65, 0x62, 0x6d]);
    const blob = new Blob([webmBytes], { type: 'audio/webm' });
    const res = await transcribeAudio(blob, 'hi', { apiKey: 'invalid-key' });

    assert.equal(res.success, false);
    assert.equal(res.status, 403);
    assert.equal(res.error, 'AUTHENTICATION_FAILED');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('transcribeAudio maps HTTP 429 to RATE_LIMIT_EXCEEDED', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => ({
    ok: false,
    status: 429,
    json: async () => ({
      error: {
        message: 'Rate limit exceeded',
        code: 'rate_limit_exceeded_error',
      },
    }),
  });

  try {
    const webmBytes = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0x77, 0x65, 0x62, 0x6d]);
    const blob = new Blob([webmBytes], { type: 'audio/webm' });
    const res = await transcribeAudio(blob, 'kn', { apiKey: 'mock-key' });

    assert.equal(res.success, false);
    assert.equal(res.status, 429);
    assert.equal(res.error, 'RATE_LIMIT_EXCEEDED');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('transcribeAudio handles 200 with empty transcript as EMPTY_TRANSCRIPT', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => ({
    ok: true,
    status: 200,
    json: async () => ({
      request_id: 'test_empty',
      transcript: '   ',
      language_code: 'en-IN',
    }),
  });

  try {
    const webmBytes = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0x77, 0x65, 0x62, 0x6d]);
    const blob = new Blob([webmBytes], { type: 'audio/webm' });
    const res = await transcribeAudio(blob, 'en', { apiKey: 'mock-key' });

    assert.equal(res.success, false);
    assert.equal(res.error, 'EMPTY_TRANSCRIPT');
    assert.match(res.message, /no speech recognized/i);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
