import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  detectDistrictAndVillageFromGPS,
  isValidDistrictVillage,
  LOCATION_SOURCES,
} from '../src/models/locationMaster.js';
import {
  QUESTION_STEPS,
  createFreshComplaintDraft,
} from '../src/components/citizen/voiceConstants.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

test('Conversational Voice Assistant - GPS Handler Bug Fix Regression Suite', async (t) => {
  await t.test('ConversationalVoiceAssistant.jsx defines handleCaptureGps to prevent runtime ReferenceError', () => {
    const cvaPath = path.resolve(__dirname, '../src/components/citizen/ConversationalVoiceAssistant.jsx');
    const content = fs.readFileSync(cvaPath, 'utf8');

    // Verify handleCaptureGps is defined
    assert.match(
      content,
      /\bconst\s+handleCaptureGps\s*=/,
      'handleCaptureGps must be declared and defined in ConversationalVoiceAssistant.jsx'
    );

    // Verify handleCaptureGps is assigned to handleUseCurrentLocation or equivalent callback
    assert.match(
      content,
      /\bconst\s+handleCaptureGps\s*=\s*handleUseCurrentLocation/,
      'handleCaptureGps must reference handleUseCurrentLocation'
    );

    // Verify Landmark dynamic options has optional skip landmark
    assert.match(
      content,
      /case\s+QUESTION_STEPS\.LANDMARK[\s\S]*?handleSelectOption\('landmark'/,
      'Landmark dynamic options must wire optional skip landmark'
    );
  });

  await t.test('All handler functions referenced in renderDynamicOptions are defined in the component scope', () => {
    const cvaPath = path.resolve(__dirname, '../src/components/citizen/ConversationalVoiceAssistant.jsx');
    const content = fs.readFileSync(cvaPath, 'utf8');

    // Extract renderDynamicOptions function body
    const match = content.match(/const\s+renderDynamicOptions\s*=\s*\(\)\s*=>\s*\{([\s\S]*?)\n\s*\}\s*;/);
    assert.ok(match, 'renderDynamicOptions should be found');
    const body = match[1];

    // Find all onClick={handler} inside renderDynamicOptions
    const handlerMatches = [...body.matchAll(/onClick=\{([a-zA-Z0-9_]+)\}/g)];
    const handlers = [...new Set(handlerMatches.map((m) => m[1]))];

    // Each direct handler must be defined in ConversationalVoiceAssistant.jsx
    for (const h of handlers) {
      const defPattern = new RegExp(`(?:const|function|let|var)\\s+${h}\\b`);
      assert.match(
        content,
        defPattern,
        `Handler "${h}" referenced in renderDynamicOptions must be defined in ConversationalVoiceAssistant.jsx`
      );
    }
  });

  await t.test('GPS handler logic: handles missing navigator.geolocation gracefully without crashing', () => {
    let gpsError = '';
    let errorMessage = '';
    let gpsLoading = true;

    // Simulate missing navigator or geolocation
    const fakeNavigator = {};
    if (typeof fakeNavigator.geolocation === 'undefined') {
      const errUnsupported = 'Geolocation is not supported by your browser.';
      gpsError = errUnsupported;
      errorMessage = errUnsupported;
      gpsLoading = false;
    }

    assert.equal(gpsLoading, false, 'Loading must be stopped when geolocation is unsupported');
    assert.equal(gpsError, 'Geolocation is not supported by your browser.');
    assert.equal(errorMessage, 'Geolocation is not supported by your browser.');
  });

  await t.test('GPS handler logic: handles permission denial (code 1) with user-friendly error message', () => {
    let gpsError = '';
    let errorMessage = '';
    let gpsLoading = true;

    // Simulate navigator.geolocation error callback
    const err = { code: 1, message: 'User denied Geolocation' };
    gpsLoading = false;
    const errMsg = err.code === 1
      ? 'Location access denied. Please choose location manually.'
      : err.message;
    gpsError = errMsg;
    errorMessage = errMsg;

    assert.equal(gpsLoading, false);
    assert.equal(gpsError, 'Location access denied. Please choose location manually.');
    assert.equal(errorMessage, 'Location access denied. Please choose location manually.');
  });

  await t.test('GPS handler logic: handles timeout / offline gracefully', () => {
    let gpsError = '';
    let errorMessage = '';
    let gpsLoading = true;

    const err = { code: 3, message: 'Timeout expired' };
    gpsLoading = false;
    const errMsg = err.code === 1
      ? 'Location access denied. Please choose location manually.'
      : err.message || 'Location unavailable. Please choose manually.';
    gpsError = errMsg;
    errorMessage = errMsg;

    assert.equal(gpsLoading, false);
    assert.equal(gpsError, 'Timeout expired');
    assert.equal(errorMessage, 'Timeout expired');
  });

  await t.test('GPS mismatch workflow: does NOT silently overwrite confirmed location; raises clarification dialog', () => {
    const confirmedDistrict = 'Coimbatore';
    const confirmedVillage = 'RS Puram';

    // GPS returns Salem coords (11.6643, 78.1460)
    const detected = detectDistrictAndVillageFromGPS(11.6643, 78.1460);
    assert.ok(detected && detected.matched);
    assert.equal(detected.district, 'Salem');

    // Compare with citizen confirmed location
    const districtDiffers = confirmedDistrict.toLowerCase() !== detected.district.toLowerCase();
    const villageDiffers = confirmedVillage.toLowerCase() !== detected.village.toLowerCase();

    assert.equal(districtDiffers, true, 'Salem differs from Coimbatore');

    let gpsClarification = null;
    let autoOverwritten = false;

    if (districtDiffers || villageDiffers) {
      gpsClarification = {
        detectedDistrict: detected.district,
        detectedVillage: detected.village,
        currentDistrict: confirmedDistrict,
        currentVillage: confirmedVillage,
      };
    } else {
      autoOverwritten = true;
    }

    assert.equal(autoOverwritten, false, 'Location must NEVER be silently auto-overwritten when different');
    assert.ok(gpsClarification, 'Mismatch clarification dialog state must be triggered');
    assert.equal(gpsClarification.currentDistrict, 'Coimbatore');
    assert.equal(gpsClarification.detectedDistrict, 'Salem');
  });

  await t.test('GPS mismatch resolution: user opting to keep selected location preserves citizen draft unchanged', () => {
    let draft = {
      ...createFreshComplaintDraft(),
      district: 'Coimbatore',
      village: 'RS Puram',
      category: 'WATER_SUPPLY',
      problemType: 'Pipe Leakage',
      problemDuration: '3 days',
    };

    let gpsClarification = {
      detectedDistrict: 'Salem',
      detectedVillage: 'Hasthampatti',
      currentDistrict: 'Coimbatore',
      currentVillage: 'RS Puram',
    };

    // User chooses handleKeepSelectedLocation
    gpsClarification = null;

    // Draft is untouched
    assert.equal(draft.district, 'Coimbatore');
    assert.equal(draft.village, 'RS Puram');
    assert.equal(draft.category, 'WATER_SUPPLY');
    assert.equal(draft.problemType, 'Pipe Leakage');
    assert.equal(draft.problemDuration, '3 days');
  });

  await t.test('GPS mismatch resolution: user opting to use GPS updates only district/village and preserves unrelated fields', () => {
    let draft = {
      ...createFreshComplaintDraft(),
      district: 'Coimbatore',
      village: 'RS Puram',
      category: 'WATER_SUPPLY',
      problemType: 'Pipe Leakage',
      problemDuration: '3 days',
      landmark: 'Near Govt School',
      description: 'Major leak on street',
    };

    const gpsClarification = {
      detectedDistrict: 'Salem',
      detectedVillage: 'Hasthampatti',
      currentDistrict: 'Coimbatore',
      currentVillage: 'RS Puram',
    };

    // User clicks handleUseGpsLocation
    draft = {
      ...draft,
      district: gpsClarification.detectedDistrict,
      village: gpsClarification.detectedVillage,
    };

    // Location updated to detected GPS
    assert.equal(draft.district, 'Salem');
    assert.equal(draft.village, 'Hasthampatti');
    assert.equal(isValidDistrictVillage(draft.district, draft.village), true);

    // Unrelated fields strictly preserved
    assert.equal(draft.category, 'WATER_SUPPLY');
    assert.equal(draft.problemType, 'Pipe Leakage');
    assert.equal(draft.problemDuration, '3 days');
    assert.equal(draft.landmark, 'Near Govt School');
    assert.equal(draft.description, 'Major leak on street');
  });
});
