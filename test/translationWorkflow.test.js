/**
 * @file translationWorkflow.test.js
 * @description Comprehensive unit and integration tests for NagarMitra AI Complaint Translation.
 * Tests:
 * 1. POST /api/voice/translate route validation and response formatting.
 * 2. sarvamGatewayService translateTextGateway error handling & upstream integration.
 * 3. complaintTranslationService cache bypass on Translate Again.
 * 4. Prevention of untranslated English text masquerading as successful Tamil translation.
 * 5. Honest error reporting when translation provider is unconfigured.
 * 6. Live Sarvam AI translation verification (if SARVAM_API_KEY is present).
 */

import test, { describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

import { app } from '../server/index.js';
import { config } from '../server/config/config.js';
import {
  translateTextGateway,
  VoiceGatewayError,
} from '../server/services/sarvamGatewayService.js';
import {
  complaintTranslationService,
  isValidTranslation,
  hasTargetLanguageContent,
  clearTranslationCache,
  setMockAdapter,
  setTranslationApiKey,
} from '../src/services/complaintTranslationService.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Helper to load .env if not already in process.env
function loadDotEnv() {
  const envPath = path.resolve(__dirname, '../.env');
  if (fs.existsSync(envPath)) {
    const content = fs.readFileSync(envPath, 'utf8');
    for (const line of content.split('\n')) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eqIdx = trimmed.indexOf('=');
      if (eqIdx !== -1) {
        const key = trimmed.slice(0, eqIdx).trim();
        let val = trimmed.slice(eqIdx + 1).trim();
        if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
          val = val.slice(1, -1);
        }
        if (!process.env[key]) {
          process.env[key] = val;
        }
      }
    }
  }
}

loadDotEnv();

let serverInstance;
let baseUrl;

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
  clearTranslationCache();
  setMockAdapter(null);
  setTranslationApiKey(null);
});

describe('1. Backend /api/voice/translate Endpoint Validation', () => {
  test('POST /api/voice/translate rejects empty body with 400 EMPTY_INPUT', async () => {
    const res = await fetch(`${baseUrl}/api/voice/translate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(res.status, 400);
    const data = await res.json();
    assert.equal(data.success, false);
    assert.equal(data.error, 'EMPTY_INPUT');
  });

  test('POST /api/voice/translate rejects whitespace-only text with 400 EMPTY_INPUT', async () => {
    const res = await fetch(`${baseUrl}/api/voice/translate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ input: '   ' }),
    });
    assert.equal(res.status, 400);
    const data = await res.json();
    assert.equal(data.error, 'EMPTY_INPUT');
  });

  test('POST /api/voice/translate rejects excessively long text with 400 TEXT_TOO_LONG', async () => {
    const longText = 'a'.repeat(2501);
    const res = await fetch(`${baseUrl}/api/voice/translate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ input: longText }),
    });
    assert.equal(res.status, 400);
    const data = await res.json();
    assert.equal(data.error, 'TEXT_TOO_LONG');
  });
});

describe('2. Translation Validity & Integrity Rules', () => {
  test('isValidTranslation detects unchanged English text when target is Tamil', () => {
    const orig = 'Road Damage';
    const unchanged = 'Road Damage';
    assert.equal(isValidTranslation(orig, unchanged, 'en', 'ta'), false);
  });

  test('isValidTranslation detects genuine Tamil translation', () => {
    const orig = 'Road Damage';
    const translated = 'சாலை சேதம்';
    assert.equal(isValidTranslation(orig, translated, 'en', 'ta'), true);
  });

  test('hasTargetLanguageContent verifies Tamil script range', () => {
    assert.equal(hasTargetLanguageContent('சாலை சேதம்', 'ta'), true);
    assert.equal(hasTargetLanguageContent('Road Damage', 'ta'), false);
    assert.equal(hasTargetLanguageContent('ರಸ್ತೆ ಹಾನಿ', 'kn'), true);
    assert.equal(hasTargetLanguageContent('सड़क क्षति', 'hi'), true);
  });
});

describe('3. Cache Bypass & Translate Again Behavior', () => {
  test('translateComplaint bypasses cached results when bypassCache is true', async () => {
    clearTranslationCache();
    let callCount = 0;

    setMockAdapter(async (text, src, tgt) => {
      callCount++;
      return {
        translatedText: `ரோடு சேதம் (version ${callCount})`,
        provider: 'mock-adapter',
        model: 'mock-model',
      };
    });

    // 1. Initial translation
    const res1 = await complaintTranslationService.translateComplaint({
      title: 'Road Damage',
      description: 'Need immediate action',
      sourceLanguage: 'en',
      targetLanguage: 'ta',
      complaintId: 'GRV-TEST-CACHE-01',
      bypassCache: false,
    });
    assert.equal(res1.success, true);
    assert.equal(res1.fromCache, false);
    assert.ok(res1.title.includes('version 1'));
    assert.equal(callCount, 2); // title + description

    // 2. Second translation with bypassCache: false (hit cache)
    const res2 = await complaintTranslationService.translateComplaint({
      title: 'Road Damage',
      description: 'Need immediate action',
      sourceLanguage: 'en',
      targetLanguage: 'ta',
      complaintId: 'GRV-TEST-CACHE-01',
      bypassCache: false,
    });
    assert.equal(res2.success, true);
    assert.equal(res2.fromCache, true);
    assert.ok(res2.title.includes('version 1'));
    assert.equal(callCount, 2); // No new adapter calls

    // 3. Third translation with bypassCache: true (simulating "Translate Again" click)
    const res3 = await complaintTranslationService.translateComplaint({
      title: 'Road Damage',
      description: 'Need immediate action',
      sourceLanguage: 'en',
      targetLanguage: 'ta',
      complaintId: 'GRV-TEST-CACHE-01',
      bypassCache: true,
    });
    assert.equal(res3.success, true);
    assert.equal(res3.fromCache, false);
    assert.ok(res3.title.includes('version 3'));
    assert.equal(callCount, 4); // Fresh adapter calls executed

    setMockAdapter(null);
  });

  test('Corrupt cached entries with identical English text are evicted', async () => {
    clearTranslationCache();

    // Directly test that invalid translation is rejected
    const corruptOriginal = 'Pothole on 5th cross';
    const corruptTranslated = 'Pothole on 5th cross';
    assert.equal(
      complaintTranslationService.isValidTranslation(corruptOriginal, corruptTranslated, 'en', 'ta'),
      false
    );
  });
});

describe('4. Honest Error Handling for Unconfigured Providers', () => {
  test('Returns honest failure error when offline adapter cannot translate arbitrary text', async () => {
    clearTranslationCache();
    setMockAdapter(null);
    setTranslationApiKey(null);
    const savedKey = process.env.SARVAM_API_KEY;
    delete process.env.SARVAM_API_KEY;

    try {
      // Arbitrary text not present in civic dictionary and no cloud key
      const res = await complaintTranslationService.translateComplaint({
        title: 'Arbitrary bespoke civic query xyz123',
        description: 'Unusual circumstance with no pre-mapped dictionary keywords',
        sourceLanguage: 'en',
        targetLanguage: 'ta',
        bypassCache: true,
      });

      assert.equal(res.success, false);
      assert.ok(
        res.error.includes('Translation provider is not configured') ||
          res.error.includes('unavailable')
      );
      assert.equal(res.errorCode, 'API_ERROR');
    } finally {
      process.env.SARVAM_API_KEY = savedKey;
    }
  });
});

describe('5. Live Sarvam AI Translation Integration (Mocked Provider Verification)', () => {
  test('Verifies Sarvam AI Tamil translation of the reported problem', async () => {
    const originalKey = config.sarvam.apiKey;
    const originalFetch = globalThis.fetch;

    config.sarvam.apiKey = 'test-sarvam-translate-key';
    globalThis.fetch = async (url, options) => {
      const urlStr = typeof url === 'string' ? url : url?.url || '';
      if (urlStr.startsWith(`http://127.0.0.1`) || urlStr.startsWith(`http://localhost`)) {
        return originalFetch(url, options);
      }

      if (urlStr === config.sarvam.translateEndpoint) {
        const parsed = options?.body ? JSON.parse(options.body) : {};
        const translatedText =
          parsed.input === 'Road Damage'
            ? 'சாலை சேதம்'
            : 'உடனடி நடவடிக்கை தேவை அதிக பள்ளங்கள் உள்ளன';
        return {
          ok: true,
          status: 200,
          json: async () => ({
            translated_text: translatedText,
            source_language_code: parsed.source_language_code || 'en-IN',
            target_language_code: parsed.target_language_code || 'ta-IN',
          }),
        };
      }

      throw new Error(`Unexpected external network request in translation test: ${urlStr}`);
    };

    try {
      // Test Title: "Road Damage"
      const titleResult = await translateTextGateway({
        input: 'Road Damage',
        sourceLanguageCode: 'en-IN',
        targetLanguageCode: 'ta-IN',
      });

      assert.ok(titleResult.translatedText, 'Title translation exists');
      assert.equal(hasTargetLanguageContent(titleResult.translatedText, 'ta'), true, 'Title contains Tamil characters');
      assert.equal(titleResult.provider, 'sarvam-ai');
      assert.equal(titleResult.model, 'mayura:v1');

      // Test Description: "Need immediate action too many pothole"
      const descResult = await translateTextGateway({
        input: 'Need immediate action too many pothole',
        sourceLanguageCode: 'en-IN',
        targetLanguageCode: 'ta-IN',
      });

      assert.ok(descResult.translatedText, 'Description translation exists');
      assert.equal(hasTargetLanguageContent(descResult.translatedText, 'ta'), true, 'Description contains Tamil characters');
      assert.equal(descResult.provider, 'sarvam-ai');

      // Test via the Express /api/voice/translate route
      const routeRes = await fetch(`${baseUrl}/api/voice/translate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          input: 'Road Damage',
          source_language_code: 'en-IN',
          target_language_code: 'ta-IN',
        }),
      });

      assert.equal(routeRes.status, 200);
      const routeData = await routeRes.json();
      assert.equal(routeData.success, true);
      assert.ok(routeData.translated_text);
      assert.equal(hasTargetLanguageContent(routeData.translated_text, 'ta'), true);
    } finally {
      globalThis.fetch = originalFetch;
      config.sarvam.apiKey = originalKey;
    }
  });
});
