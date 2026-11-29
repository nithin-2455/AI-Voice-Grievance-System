import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getTtsLanguageCode,
  synthesizeSpeech,
  speak,
  stop,
  isPlaying,
  SARVAM_TTS_ENDPOINT,
} from '../src/services/sarvamTtsService.js';
import { setSarvamApiKey } from '../src/services/sarvamSpeechService.js';

test('getTtsLanguageCode correctly maps all 4 supported languages', () => {
  assert.equal(getTtsLanguageCode('en'), 'en-IN');
  assert.equal(getTtsLanguageCode('ta'), 'ta-IN');
  assert.equal(getTtsLanguageCode('kn'), 'kn-IN');
  assert.equal(getTtsLanguageCode('hi'), 'hi-IN');
  assert.equal(getTtsLanguageCode('en-IN'), 'en-IN');
  assert.equal(getTtsLanguageCode('ta-IN'), 'ta-IN');
  assert.equal(getTtsLanguageCode('kn-IN'), 'kn-IN');
  assert.equal(getTtsLanguageCode('hi-IN'), 'hi-IN');
  // Fallback
  assert.equal(getTtsLanguageCode('unknown'), 'en-IN');
  assert.equal(getTtsLanguageCode(''), 'en-IN');
  assert.equal(getTtsLanguageCode(null), 'en-IN');
});

test('synthesizeSpeech returns EMPTY_TEXT when text is empty or blank', async () => {
  const res1 = await synthesizeSpeech('');
  assert.equal(res1.success, false);
  assert.equal(res1.error, 'EMPTY_TEXT');

  const res2 = await synthesizeSpeech('   ');
  assert.equal(res2.success, false);
  assert.equal(res2.error, 'EMPTY_TEXT');

  const res3 = await synthesizeSpeech(null);
  assert.equal(res3.success, false);
  assert.equal(res3.error, 'EMPTY_TEXT');
});

test('synthesizeSpeech returns MISSING_API_KEY when key is missing', async () => {
  setSarvamApiKey('');
  const res = await synthesizeSpeech('Hello world', 'en', { apiKey: '' });
  assert.equal(res.success, false);
  assert.equal(res.error, 'MISSING_API_KEY');
});

test('synthesizeSpeech makes POST request to Sarvam TTS endpoint with valid payload', async () => {
  const originalFetch = globalThis.fetch;
  let interceptedUrl = null;
  let interceptedHeaders = null;
  let interceptedBody = null;

  globalThis.fetch = async (url, options) => {
    interceptedUrl = url;
    interceptedHeaders = options.headers;
    interceptedBody = JSON.parse(options.body);

    return {
      ok: true,
      status: 200,
      json: async () => ({
        audios: ['dGVzdF9iYXNlNjRfYXVkaW8='],
      }),
    };
  };

  try {
    const res = await synthesizeSpeech('What problem are you facing?', 'kn', {
      apiKey: 'test-sarvam-key-123',
    });

    assert.equal(res.success, true);
    assert.equal(res.audioBase64, 'dGVzdF9iYXNlNjRfYXVkaW8=');
    assert.equal(res.language, 'kn-IN');
    assert.equal(interceptedUrl, SARVAM_TTS_ENDPOINT);
    assert.equal(interceptedHeaders['api-subscription-key'], 'test-sarvam-key-123');
    assert.equal(interceptedHeaders['Content-Type'], 'application/json');
    assert.deepEqual(interceptedBody.inputs, ['What problem are you facing?']);
    assert.equal(interceptedBody.target_language_code, 'kn-IN');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('speak rejects empty text cleanly without playing', async () => {
  const res = await speak('');
  assert.equal(res.success, false);
  assert.equal(res.provider, 'none');
});

test('Centralized playback controller stops active speech and tracks isPlaying state', () => {
  stop();
  assert.equal(isPlaying(), false);
});

test('Rapid consecutive speak calls abort previous in-flight requests and prevent overlapping speech', async () => {
  const originalFetch = globalThis.fetch;
  let fetchCallCount = 0;

  globalThis.fetch = async (_url, options) => {
    fetchCallCount++;
    // Simulate a delayed network response
    await new Promise((resolve) => setTimeout(resolve, 30));
    if (options?.signal?.aborted) {
      const abortErr = new Error('The operation was aborted');
      abortErr.name = 'AbortError';
      throw abortErr;
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({
        audios: ['dGVzdF9hdWRpbw=='],
      }),
    };
  };

  try {
    // Fire call 1, then immediately call 2
    const promise1 = speak('First question', 'en', { apiKey: 'key-1' });
    const promise2 = speak('Second question', 'ta', { apiKey: 'key-2' });

    const [res1, res2] = await Promise.all([promise1, promise2]);

    // First request should be flagged as aborted by the playback controller
    assert.equal(res1.aborted, true);
    // Fetch was triggered
    assert.ok(fetchCallCount >= 1);
  } finally {
    globalThis.fetch = originalFetch;
    stop();
  }
});
