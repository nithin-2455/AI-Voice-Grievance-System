import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getTtsLanguageCode,
  getRecommendedSpeaker,
  RECOMMENDED_SPEAKERS,
  getCachedClientAudio,
  setCachedClientAudio,
  clearClientAudioCache,
  getBestBritishVoice,
  inspectBrowserVoices,
  speak,
  stop,
  isPlaying,
  replayLastSpoken,
  synthesizeSpeech,
} from '../src/services/sarvamTtsService.js';
import sarvamGatewayService from '../server/services/sarvamGatewayService.js';

test('1. Voice Selection & Speaker Mapping', async (t) => {
  await t.test('RECOMMENDED_SPEAKERS maps each supported language to verified native speakers', () => {
    assert.equal(RECOMMENDED_SPEAKERS.en, 'kavya');
    assert.equal(RECOMMENDED_SPEAKERS.ta, 'kavitha');
    assert.equal(RECOMMENDED_SPEAKERS.kn, 'roopa');
    assert.equal(RECOMMENDED_SPEAKERS.hi, 'kavya');
  });

  await t.test('getRecommendedSpeaker returns correct speaker for Tamil, Kannada, Hindi, and English', () => {
    assert.equal(getRecommendedSpeaker('ta'), 'kavitha');
    assert.equal(getRecommendedSpeaker('ta-IN'), 'kavitha');
    assert.equal(getRecommendedSpeaker('kn'), 'roopa');
    assert.equal(getRecommendedSpeaker('kn-IN'), 'roopa');
    assert.equal(getRecommendedSpeaker('hi'), 'kavya');
    assert.equal(getRecommendedSpeaker('hi-IN'), 'kavya');
    assert.equal(getRecommendedSpeaker('en'), 'kavya');
    assert.equal(getRecommendedSpeaker('en-IN'), 'kavya');
  });

  await t.test('getRecommendedSpeaker respects caller override speaker if provided', () => {
    assert.equal(getRecommendedSpeaker('ta', 'arvind'), 'arvind');
    assert.equal(getRecommendedSpeaker('kn', 'amartya'), 'amartya');
    assert.equal(getRecommendedSpeaker('hi', 'priya'), 'priya');
  });

  await t.test('server gateway service has identical speaker mappings', () => {
    assert.equal(sarvamGatewayService.RECOMMENDED_SPEAKERS['ta-IN'], 'kavitha');
    assert.equal(sarvamGatewayService.RECOMMENDED_SPEAKERS['kn-IN'], 'roopa');
    assert.equal(sarvamGatewayService.RECOMMENDED_SPEAKERS['hi-IN'], 'kavya');
    assert.equal(sarvamGatewayService.RECOMMENDED_SPEAKERS['en-IN'], 'kavya');

    assert.equal(sarvamGatewayService.getRecommendedSpeaker('ta-IN'), 'kavitha');
    assert.equal(sarvamGatewayService.getRecommendedSpeaker('kn-IN'), 'roopa');
    assert.equal(sarvamGatewayService.getRecommendedSpeaker('hi-IN'), 'kavya');
    assert.equal(sarvamGatewayService.getRecommendedSpeaker('en-IN'), 'kavya');
  });
});

test('2. British English Voice Detection & Runtime Fallback', async (t) => {
  await t.test('inspectBrowserVoices detects British English voices among browser voices', () => {
    const mockVoices = [
      { name: 'Microsoft David Desktop - English (United States)', lang: 'en-US' },
      { name: 'Microsoft Libby Online (Natural) - English (United Kingdom)', lang: 'en-GB' },
      { name: 'Google UK English Female', lang: 'en-GB' },
      { name: 'Microsoft Zira Desktop - English (United States)', lang: 'en-US' },
    ];

    const inspection = inspectBrowserVoices(mockVoices);
    assert.equal(inspection.hasBritishVoice, true);
    assert.equal(inspection.britishVoices.length, 2);
    assert.equal(inspection.preferredVoice.name, 'Microsoft Libby Online (Natural) - English (United Kingdom)');
  });

  await t.test('inspectBrowserVoices prioritizes Microsoft Natural UK over standard UK voices', () => {
    const mockVoices = [
      { name: 'Google UK English Male', lang: 'en-GB' },
      { name: 'Microsoft Sonia Online (Natural) - English (United Kingdom)', lang: 'en-GB' },
    ];

    const inspection = inspectBrowserVoices(mockVoices);
    assert.equal(inspection.preferredVoice.name, 'Microsoft Sonia Online (Natural) - English (United Kingdom)');
  });

  await t.test('inspectBrowserVoices handles environments with NO British voices honestly without false claims', () => {
    const mockVoices = [
      { name: 'Microsoft David Desktop - English (United States)', lang: 'en-US' },
      { name: 'Google US English', lang: 'en-US' },
    ];

    const inspection = inspectBrowserVoices(mockVoices);
    assert.equal(inspection.hasBritishVoice, false);
    assert.equal(inspection.britishVoices.length, 0);
    // When no en-GB voice is present, preferredVoice is null, preventing false claim of British English
    assert.equal(inspection.preferredVoice, null);
  });

  await t.test('inspectBrowserVoices handles empty or unavailable voice lists gracefully', () => {
    const inspection = inspectBrowserVoices([]);
    assert.equal(inspection.hasBritishVoice, false);
    assert.equal(inspection.preferredVoice, null);
    assert.equal(inspection.totalVoices, 0);
  });
});

test('3. Two-Tier Audio Caching (Client & Server LRU)', async (t) => {
  clearClientAudioCache();
  sarvamGatewayService.clearTtsCache();

  await t.test('Client audio cache stores and retrieves static prompt audio', () => {
    const text = 'What problem are you facing?';
    const lang = 'en-IN';
    const speaker = 'meera';
    const audioData = 'dGVzdC1hdWRpby1kYXRh';

    assert.equal(getCachedClientAudio(text, lang, speaker), null);

    setCachedClientAudio(text, lang, speaker, audioData);
    assert.equal(getCachedClientAudio(text, lang, speaker), audioData);
  });

  await t.test('Client audio cache separates keys by language and speaker to avoid audio mismatch', () => {
    const text = 'What problem are you facing?';
    setCachedClientAudio(text, 'ta-IN', 'kavitha', 'audio-ta-kavitha');
    setCachedClientAudio(text, 'kn-IN', 'roopa', 'audio-kn-roopa');
    setCachedClientAudio(text, 'hi-IN', 'kavya', 'audio-hi-kavya');

    assert.equal(getCachedClientAudio(text, 'ta-IN', 'kavitha'), 'audio-ta-kavitha');
    assert.equal(getCachedClientAudio(text, 'kn-IN', 'roopa'), 'audio-kn-roopa');
    assert.equal(getCachedClientAudio(text, 'hi-IN', 'kavya'), 'audio-hi-kavya');
    assert.equal(getCachedClientAudio(text, 'en-IN', 'meera'), 'dGVzdC1hdWRpby1kYXRh');
  });

  await t.test('Client audio cache rejects long dynamic citizen text (>300 chars) for privacy and memory safety', () => {
    const longText = 'A'.repeat(301);
    setCachedClientAudio(longText, 'en-IN', 'kavya', 'dynamic-complaint-audio');
    assert.equal(getCachedClientAudio(longText, 'en-IN', 'kavya'), null);
  });

  await t.test('Server LRU cache stores, retrieves, and isolates prompts by language and speaker', () => {
    const text = 'Which district is the problem located in?';
    const taAudio = 'server-ta-audio';
    const knAudio = 'server-kn-audio';

    assert.equal(sarvamGatewayService.getCachedTtsAudio(text, 'ta-IN', 'kavitha', 'bulbul:v3'), null);

    sarvamGatewayService.setCachedTtsAudio(text, 'ta-IN', 'kavitha', 'bulbul:v3', taAudio);
    sarvamGatewayService.setCachedTtsAudio(text, 'kn-IN', 'roopa', 'bulbul:v3', knAudio);

    assert.equal(sarvamGatewayService.getCachedTtsAudio(text, 'ta-IN', 'kavitha', 'bulbul:v3'), taAudio);
    assert.equal(sarvamGatewayService.getCachedTtsAudio(text, 'kn-IN', 'roopa', 'bulbul:v3'), knAudio);

    // Mismatched speaker returns null
    assert.equal(sarvamGatewayService.getCachedTtsAudio(text, 'ta-IN', 'kavya', 'bulbul:v3'), null);
  });

  await t.test('Server LRU cache ignores texts longer than 300 characters to protect citizen privacy', () => {
    const sensitiveComplaint = 'Citizen private statement: ' + 'X'.repeat(300);
    sarvamGatewayService.setCachedTtsAudio(sensitiveComplaint, 'en-IN', 'meera', 'bulbul:v3', 'should-not-cache');
    assert.equal(sarvamGatewayService.getCachedTtsAudio(sensitiveComplaint, 'en-IN', 'meera', 'bulbul:v3'), null);
  });
});

test('4. Audio Playback Controller & Resource Cleanup', async (t) => {
  await t.test('stop() safely halts playback and clears active state', () => {
    stop();
    assert.equal(isPlaying(), false);
  });

  await t.test('replayLastSpoken returns success: false when no speech has been played yet', async () => {
    stop();
    const res = await replayLastSpoken();
    assert.equal(res.success, false);
    assert.equal(res.provider, 'none');
  });

  await t.test('Rapid speak requests abort previous in-flight requests cleanly', async () => {
    const originalFetch = globalThis.fetch;
    let callCount = 0;

    globalThis.fetch = async (_url, options) => {
      callCount++;
      await new Promise((r) => setTimeout(r, 40));
      if (options?.signal?.aborted) {
        const err = new Error('Aborted');
        err.name = 'AbortError';
        throw err;
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({ audios: ['dGVzdF9hdWRpbw=='] }),
      };
    };

    try {
      const p1 = speak('First greeting', 'en', { apiKey: 'key-1' });
      const p2 = speak('Second greeting', 'ta', { apiKey: 'key-2' });

      const [r1, r2] = await Promise.all([p1, p2]);
      assert.equal(r1.aborted, true, 'First request was cleanly aborted');
      assert.ok(callCount >= 1);
    } finally {
      globalThis.fetch = originalFetch;
      stop();
    }
  });
});

test('5. Gateway Speech Synthesis Validation & Upstream Fault Handling', async (t) => {
  sarvamGatewayService.clearTtsCache();

  await t.test('Rejects empty text with 400 EMPTY_TEXT', async () => {
    await assert.rejects(
      async () => {
        await sarvamGatewayService.synthesizeSpeechGateway({
          text: '   ',
          languageCode: 'en-IN',
          apiKey: 'test-key',
        });
      },
      (err) => err.statusCode === 400 && err.errorCode === 'EMPTY_TEXT'
    );
  });

  await t.test('Rejects excessive text length (>2000 chars) with 400 TEXT_TOO_LONG', async () => {
    await assert.rejects(
      async () => {
        await sarvamGatewayService.synthesizeSpeechGateway({
          text: 'A'.repeat(2001),
          languageCode: 'en-IN',
        });
      },
      (err) => err.statusCode === 400 && err.errorCode === 'TEXT_TOO_LONG'
    );
  });

  await t.test('Fails safely with 503 VOICE_GATEWAY_UNCONFIGURED when API key is missing', async () => {
    const { config } = await import('../server/config/config.js');
    const originalKey = config.sarvam.apiKey;
    config.sarvam.apiKey = null;

    try {
      await assert.rejects(
        async () => {
          await sarvamGatewayService.synthesizeSpeechGateway({
            text: 'Fresh uncached prompt',
            languageCode: 'en-IN',
          });
        },
        (err) => err.statusCode === 503 && err.errorCode === 'VOICE_GATEWAY_UNCONFIGURED'
      );
    } finally {
      config.sarvam.apiKey = originalKey;
    }
  });

  await t.test('Masks upstream 401/403 errors as 502 UPSTREAM_AUTH_FAILED without leaking keys', async () => {
    const { config } = await import('../server/config/config.js');
    const originalKey = config.sarvam.apiKey;
    config.sarvam.apiKey = 'sk-secret-123';
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async () => ({
      ok: false,
      status: 401,
      json: async () => ({ error: { message: 'Unauthorized key sk-secret-123' } }),
    });

    try {
      await assert.rejects(
        async () => {
          await sarvamGatewayService.synthesizeSpeechGateway({
            text: 'Unique uncached error test text',
            languageCode: 'en-IN',
          });
        },
        (err) => {
          assert.equal(err.statusCode, 502);
          assert.equal(err.errorCode, 'UPSTREAM_AUTH_FAILED');
          assert.ok(!err.message.includes('sk-secret-123'), 'Secret key not leaked in message');
          return true;
        }
      );
    } finally {
      globalThis.fetch = originalFetch;
      config.sarvam.apiKey = originalKey;
    }
  });
});

test('6. Performance Measurement & Latency Benchmarks', async (t) => {
  const { config } = await import('../server/config/config.js');
  const originalKey = config.sarvam.apiKey;
  config.sarvam.apiKey = 'test-benchmark-key';
  const originalFetch = globalThis.fetch;
  const mockNetworkDelayMs = 80; // Simulated network roundtrip for upstream synthesis

  globalThis.fetch = async () => {
    await new Promise((r) => setTimeout(r, mockNetworkDelayMs));
    return {
      ok: true,
      status: 200,
      json: async () => ({
        audios: ['dGVzdC1iZW5jaG1hcmstYXVkaW8='],
      }),
    };
  };

  try {
    sarvamGatewayService.clearTtsCache();
    clearClientAudioCache();

    const greetingPrompt = 'What problem are you facing? Please describe it in your own words.';
    const lang = 'ta-IN';
    const speaker = 'kavitha';

    // 1. Measure Cold Call (Cache Miss - Network Roundtrip)
    const startCold = performance.now();
    const coldRes = await sarvamGatewayService.synthesizeSpeechGateway({
      text: greetingPrompt,
      languageCode: lang,
      speaker,
    });
    const coldDuration = performance.now() - startCold;

    assert.equal(coldRes.fromCache, false);
    assert.ok(coldDuration >= mockNetworkDelayMs, `Cold duration (${coldDuration.toFixed(1)}ms) should reflect network delay`);

    // 2. Measure Server Cache Hit (Warm Request)
    const startServerHit = performance.now();
    const warmServerRes = await sarvamGatewayService.synthesizeSpeechGateway({
      text: greetingPrompt,
      languageCode: lang,
      speaker,
    });
    const serverHitDuration = performance.now() - startServerHit;

    assert.equal(warmServerRes.fromCache, true);
    assert.ok(serverHitDuration < 15, `Server cache hit (${serverHitDuration.toFixed(1)}ms) must be under 15ms`);

    // 3. Measure Client Cache Hit (Instant In-Memory)
    setCachedClientAudio(greetingPrompt, lang, speaker, coldRes.audioBase64);
    const startClientHit = performance.now();
    const clientAudio = getCachedClientAudio(greetingPrompt, lang, speaker);
    const clientHitDuration = performance.now() - startClientHit;

    assert.ok(clientAudio !== null);
    assert.ok(clientHitDuration < 5, `Client cache hit (${clientHitDuration.toFixed(1)}ms) must be under 5ms`);

    // 4. Validate Latency Reduction Ratio
    const latencyReduction = ((coldDuration - serverHitDuration) / coldDuration) * 100;
    console.log(`\n[PERFORMANCE BENCHMARK RESULTS]`);
    console.log(`  - Cold TTS Request (simulated upstream network): ${coldDuration.toFixed(2)} ms`);
    console.log(`  - Server Cache Hit (Warm):                       ${serverHitDuration.toFixed(2)} ms`);
    console.log(`  - Client In-Memory Cache Hit:                   ${clientHitDuration.toFixed(2)} ms`);
    console.log(`  - Server Latency Reduction:                     ${latencyReduction.toFixed(1)}%`);

    assert.ok(latencyReduction > 80, `Latency reduction (${latencyReduction.toFixed(1)}%) should exceed 80%`);
  } finally {
    globalThis.fetch = originalFetch;
    config.sarvam.apiKey = originalKey;
    sarvamGatewayService.clearTtsCache();
    clearClientAudioCache();
  }
});
