/**
 * @file locationAndGeocode.test.js
 * @description Tests for unified Problem Location system:
 *  - Backend /api/geocode/search and /api/geocode/reverse validation & normalization
 *  - Frontend locationService coordinate validation & standardized location object
 *  - Grievance submission & department routing with geocoded coordinates
 *  - ProblemLocationCard & ConversationalVoiceAssistant integration
 */

import test, { describe, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const memoryLocal = new Map();
const mockStorage = {
  getItem: (k) => (memoryLocal.has(k) ? memoryLocal.get(k) : null),
  setItem: (k, v) => memoryLocal.set(k, String(v)),
  removeItem: (k) => memoryLocal.delete(k),
  clear: () => memoryLocal.clear(),
};

if (typeof globalThis.localStorage === 'undefined') {
  globalThis.localStorage = mockStorage;
}
if (typeof globalThis.window === 'undefined') {
  globalThis.window = { localStorage: globalThis.localStorage };
}

import { app } from '../server/index.js';
import { normalizeNominatimResult, isValidLatitude, isValidLongitude } from '../server/routes/geocodeRoutes.js';
import { locationService } from '../src/services/locationService.js';
import { authService } from '../src/services/firebase/authService.js';
import { grievanceService } from '../src/services/firebase/grievanceService.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

function readProjectFile(relPath) {
  return fs.readFileSync(path.join(ROOT_DIR, relPath), 'utf8');
}

describe('1. Backend Geocoding Proxy & Coordinate Validation', () => {
  let serverInstance;
  let baseUrl;

  before(async () => {
    serverInstance = http.createServer(app);
    await new Promise((resolve) => serverInstance.listen(0, resolve));
    baseUrl = `http://127.0.0.1:${serverInstance.address().port}`;
  });

  after(async () => {
    if (serverInstance) {
      serverInstance.closeAllConnections?.();
      await new Promise((resolve) => serverInstance.close(resolve));
    }
  });

  test('GET /api/geocode/search rejects short/empty queries with 400', async () => {
    const res = await fetch(`${baseUrl}/api/geocode/search?q=ab`);
    assert.equal(res.status, 400);
    const body = await res.json();
    assert.equal(body.error, 'ADDRESS_TOO_SHORT');
  });

  test('GET /api/geocode/reverse rejects out-of-range coordinates with 400', async () => {
    const badLat = await fetch(`${baseUrl}/api/geocode/reverse?lat=95&lng=78.1`);
    assert.equal(badLat.status, 400);

    const badLng = await fetch(`${baseUrl}/api/geocode/reverse?lat=11.6&lng=-200`);
    assert.equal(badLng.status, 400);

    const nanCoords = await fetch(`${baseUrl}/api/geocode/reverse?lat=abc&lng=78.1`);
    assert.equal(nanCoords.status, 400);
  });

  test('normalizeNominatimResult extracts standardized location and validates bounds', () => {
    assert.equal(isValidLatitude(11.6681), true);
    assert.equal(isValidLatitude(91), false);
    assert.equal(isValidLongitude(78.1314), true);
    assert.equal(isValidLongitude(-181), false);

    const normalized = normalizeNominatimResult(
      {
        display_name: 'Government Hospital, Yercaud, Salem district, Tamil Nadu, India',
        lat: '11.775312',
        lon: '78.209341',
        address: {
          town: 'Yercaud',
          state_district: 'Salem District',
          state: 'Tamil Nadu',
          country: 'India',
        },
      },
      'geocoded'
    );

    assert.equal(normalized.latitude, 11.775312);
    assert.equal(normalized.longitude, 78.209341);
    assert.equal(normalized.district, 'Salem');
    assert.equal(normalized.village, 'Yercaud');
    assert.equal(normalized.state, 'Tamil Nadu');
    assert.equal(normalized.country, 'India');
    assert.equal(normalized.locationSource, 'geocoded');

    // Out-of-bounds item rejected
    assert.equal(normalizeNominatimResult({ lat: '99.0', lon: '78.0' }), null);
  });

  test('Geocoding proxy sends Accept-Language: en + accept-language=en for English and ta for Tamil without altering coordinates', async () => {
    const capturedCalls = [];
    const origFetch = globalThis.fetch;
    globalThis.fetch = async (url, init) => {
      const urlStr = String(url);
      if (urlStr.startsWith('https://nominatim.openstreetmap.org')) {
        capturedCalls.push({ url: urlStr, acceptLanguage: init?.headers?.['Accept-Language'] });
        const isTa = urlStr.includes('accept-language=ta');
        const payload = urlStr.includes('/search')
          ? [
              {
                display_name: isTa ? 'சேலம், தமிழ்நாடு, இந்தியா' : 'Salem, Tamil Nadu, India',
                lat: '11.664325',
                lon: '78.146014',
                address: {
                  state_district: isTa ? 'சேலம் மாவட்டம்' : 'Salem District',
                  town: isTa ? 'சேலம்' : 'Salem',
                  state: isTa ? 'தமிழ்நாடு' : 'Tamil Nadu',
                  country: isTa ? 'இந்தியா' : 'India',
                },
              },
            ]
          : {
              display_name: isTa ? 'சேலம், தமிழ்நாடு, இந்தியா' : 'Salem, Tamil Nadu, India',
              lat: '11.664325',
              lon: '78.146014',
              address: {
                state_district: isTa ? 'சேலம் மாவட்டம்' : 'Salem District',
                town: isTa ? 'சேலம்' : 'Salem',
                state: isTa ? 'தமிழ்நாடு' : 'Tamil Nadu',
                country: isTa ? 'இந்தியா' : 'India',
              },
            };
        return new Response(JSON.stringify(payload), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return origFetch(url, init);
    };

    try {
      const enRev = await origFetch(`${baseUrl}/api/geocode/reverse?lat=11.664325&lng=78.146014&lang=en`);
      const enRevData = await enRev.json();
      assert.equal(enRev.status, 200);
      assert.equal(enRevData.location.district, 'Salem');
      assert.equal(enRevData.location.state, 'Tamil Nadu');
      assert.equal(enRevData.location.latitude, 11.664325);
      assert.equal(enRevData.location.longitude, 78.146014);

      const taRev = await origFetch(`${baseUrl}/api/geocode/reverse?lat=11.664325&lng=78.146014&lang=ta`);
      const taRevData = await taRev.json();
      assert.equal(taRev.status, 200);
      assert.equal(taRevData.location.district, 'சேலம் மாவட்டம்');
      assert.equal(taRevData.location.latitude, 11.664325);
      assert.equal(taRevData.location.longitude, 78.146014);

      const enSearch = await origFetch(`${baseUrl}/api/geocode/search?q=Salem+Bus+Stand&lang=en`);
      const enSearchData = await enSearch.json();
      assert.equal(enSearch.status, 200);
      assert.equal(enSearchData.results[0].district, 'Salem');

      assert.equal(capturedCalls[0].acceptLanguage, 'en');
      assert.match(capturedCalls[0].url, /accept-language=en/);
      assert.match(capturedCalls[1].acceptLanguage, /^ta/);
      assert.match(capturedCalls[1].url, /accept-language=ta/);
      assert.equal(capturedCalls[2].acceptLanguage, 'en');
    } finally {
      globalThis.fetch = origFetch;
    }
  });
});

describe('2. Shared locationService & Grievance Persistence', () => {
  beforeEach(() => {
    memoryLocal.clear();
  });

  test('buildStandardizedLocation validates coordinates and never fabricates missing coordinates', () => {
    assert.throws(() =>
      locationService.buildStandardizedLocation({
        address: 'Some Place',
        latitude: null,
        longitude: null,
      })
    );

    const std = locationService.buildStandardizedLocation({
      address: 'Near Government Hospital, Yercaud, Salem, Tamil Nadu, India',
      latitude: 11.7753,
      longitude: 78.2093,
      district: 'Salem',
      village: 'Yercaud',
      state: 'Tamil Nadu',
      country: 'India',
      locationSource: 'geocoded',
      isLocationConfirmed: true,
    });

    assert.equal(std.latitude, 11.7753);
    assert.equal(std.longitude, 78.2093);
    assert.equal(std.district, 'Salem');
    assert.equal(std.village, 'Yercaud');
    assert.equal(std.isLocationConfirmed, true);
  });

  test('createGrievance stores standardized coordinates and routes to correct municipal department', async () => {
    const citizen = await authService.register(
      `loc.${Date.now()}@example.com`,
      'CitizenPass!123',
      'Location Test Citizen'
    );

    const created = await grievanceService.createGrievance(citizen, {
      title: 'Collapsed Culvert Near Hospital',
      description: 'Road culvert collapsed outside Government Hospital gate in Yercaud.',
      categoryId: 'roads',
      district: 'Salem',
      village: 'Yercaud',
      address: 'Near Government Hospital, Yercaud, Salem, Tamil Nadu, India',
      landmark: 'Near Government Hospital, Yercaud, Salem, Tamil Nadu, India',
      state: 'Tamil Nadu',
      country: 'India',
      locationSource: 'geocoded',
      lat: 11.7753,
      lng: 78.2093,
      issueLocationConfirmed: true,
    });

    assert.equal(created.departmentId, 'roads');
    assert.equal(created.district, 'Salem');
    assert.equal(created.village, 'Yercaud');
    assert.equal(created.latitude, 11.7753);
    assert.equal(created.longitude, 78.2093);
    assert.equal(created.location.lat, 11.7753);
    assert.equal(created.location.lng, 78.2093);
    assert.equal(created.locationSource, 'geocoded');
    assert.equal(created.isLocationConfirmed, true);
  });
});

describe('3. ProblemLocationCard & ConversationalVoiceAssistant UI Structure', () => {
  test('ProblemLocationCard provides GPS, large address input, unified mic/Speak Choice, Leaflet map, and confirmation', () => {
    const cardSrc = readProjectFile('src/components/citizen/ProblemLocationCard.jsx');
    const assistantSrc = readProjectFile('src/components/citizen/ConversationalVoiceAssistant.jsx');

    assert.match(cardSrc, /Use Current Location/);
    assert.match(cardSrc, /Speak Choice/);
    assert.match(cardSrc, /Near Government Hospital, Yercaud, Salem, Tamil Nadu/);
    assert.match(cardSrc, /draggable: true/);
    assert.match(cardSrc, /Confirm Issue Location/);
    assert.match(cardSrc, /sarvamSpeechService\.transcribeAudio/);

    // ConversationalVoiceAssistant delegates COLLECTING_GPS to ProblemLocationCard
    assert.match(assistantSrc, /<ProblemLocationCard/);
  });
});
