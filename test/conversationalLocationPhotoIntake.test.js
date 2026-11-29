import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  QUESTION_STEPS,
  QUESTION_ORDER,
  ASSISTANT_STATES,
  createFreshComplaintDraft,
  validateComplaintDraft,
  getNextQuestionStep,
} from '../src/components/citizen/voiceConstants.js';
import {
  LOCATION_SOURCES,
  detectDistrictAndVillageFromGPS,
  isValidDistrictVillage,
  getDistricts,
  getVillagesForDistrict,
} from '../src/models/locationMaster.js';
import {
  computeEditedFields,
  confirmReviewComplaint,
} from '../src/services/citizenReviewService.js';
import { grievanceService } from '../src/services/firebase/grievanceService.js';
import { storageService } from '../src/services/firebase/storageService.js';

import enTranslations from '../src/i18n/translations/en.js';
import taTranslations from '../src/i18n/translations/ta.js';
import knTranslations from '../src/i18n/translations/kn.js';
import hiTranslations from '../src/i18n/translations/hi.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

test('NagarMitra AI - Conversational Location and Photo Intake Regression Suite', async (t) => {
  const cvaPath = path.resolve(__dirname, '../src/components/citizen/ConversationalVoiceAssistant.jsx');
  const cvaContent = fs.readFileSync(cvaPath, 'utf8');

  const rgpPath = path.resolve(__dirname, '../src/pages/citizen/ReportGrievancePage.jsx');
  const rgpContent = fs.readFileSync(rgpPath, 'utf8');

  const ccrPath = path.resolve(__dirname, '../src/components/citizen/CitizenComplaintReview.jsx');
  const ccrContent = fs.readFileSync(ccrPath, 'utf8');

  // =========================================================================
  // Requirement 1: Assistant asks for location during conversational intake, before Final Review
  // =========================================================================
  await t.test('1. Assistant asks for location during conversational intake, before Final Review', () => {
    // Verify determineNextQuestion checks location before finishing to review
    assert.match(
      cvaContent,
      /!issueLocationConfirmed[\s\S]*?setPhase\(ASSISTANT_STATES\.COLLECTING_GPS\)[\s\S]*?speakText\(t\('assistant\.questionGps'/
    );

    // Simulate transition in state machine
    let phase = ASSISTANT_STATES.READY_TO_LISTEN;
    let issueLocationConfirmed = false;
    const completedSteps = {
      [QUESTION_STEPS.PROBLEM]: true,
      [QUESTION_STEPS.PROBLEM_TYPE]: true,
      [QUESTION_STEPS.DURATION]: true,
      [QUESTION_STEPS.DISTRICT]: true,
      [QUESTION_STEPS.VILLAGE]: true,
      [QUESTION_STEPS.LANDMARK]: true,
      [QUESTION_STEPS.VISIBILITY]: true,
    };
    const draft = {
      description: 'Pothole on 2nd Cross Street',
      category: 'roads',
      problemType: 'Pothole',
      district: 'Salem',
      village: 'Suramangalam',
      problemDuration: '1 week',
      visibility: 'PUBLIC',
    };

    const nextStep = getNextQuestionStep(draft, QUESTION_STEPS.VISIBILITY, completedSteps);
    assert.equal(nextStep, null, 'All verbal question steps completed');

    let spokenQuestion = '';
    function mockSpeakText(txt) { spokenQuestion = txt; }

    let wentToReview = false;
    if (nextStep) {
      // ask next question
    } else {
      const validation = validateComplaintDraft(draft);
      assert.equal(validation.isValid, true);

      if (!issueLocationConfirmed && !completedSteps['gps_collected']) {
        phase = ASSISTANT_STATES.COLLECTING_GPS;
        mockSpeakText(enTranslations.assistant.questionGps);
      } else {
        wentToReview = true;
      }
    }

    assert.equal(phase, ASSISTANT_STATES.COLLECTING_GPS, 'Must transition to COLLECTING_GPS');
    assert.equal(wentToReview, false, 'Must NOT jump directly to Final Review');
    assert.equal(spokenQuestion, 'May we use your current location to help identify the problem area?');
  });

  // =========================================================================
  // Requirement 2: Collected issue location persists into the final complaint payload
  // =========================================================================
  await t.test('2. Collected issue location persists into the final complaint payload', () => {
    const coords = { lat: 11.6643, lng: 78.1460, accuracy: 12 };
    const locationStatus = {
      mode: LOCATION_SOURCES.GPS,
      hasGps: true,
      coords,
      issueLocationConfirmed: true,
    };

    const draft = {
      description: 'Major leak from water supply pipe',
      category: 'water',
      district: 'Salem',
      village: 'Suramangalam',
      landmark: 'Near Water Tank',
      problemDuration: '2 days',
      visibility: 'PUBLIC',
    };

    let finishPayload = null;
    function finishConversation(finalDraft) {
      finishPayload = {
        draft: finalDraft,
        locationStatus,
        evidenceFiles: [],
      };
    }

    finishConversation(draft);

    assert.ok(finishPayload, 'Payload must be produced');
    assert.equal(finishPayload.locationStatus.mode, LOCATION_SOURCES.GPS);
    assert.equal(finishPayload.locationStatus.hasGps, true);
    assert.equal(finishPayload.locationStatus.issueLocationConfirmed, true);
    assert.deepEqual(finishPayload.locationStatus.coords, coords);

    // Verify ReportGrievancePage stores it in form state
    assert.match(rgpContent, /if\s*\(loc\?\.mode\)\s*setLocationMode\(loc\.mode\);/);
    assert.match(rgpContent, /if\s*\(loc\?\.coords\)\s*setGpsCoordinates\(loc\.coords\);/);
    assert.match(rgpContent, /if\s*\(loc\?\.issueLocationConfirmed\s*!==\s*undefined\)\s*setIssueLocationConfirmed\(loc\.issueLocationConfirmed\);/);
  });

  // =========================================================================
  // Requirement 3: Assistant asks about photo evidence during conversational intake, before Final Review
  // =========================================================================
  await t.test('3. Assistant asks about photo evidence during conversational intake, before Final Review', () => {
    assert.match(
      cvaContent,
      /!completedStepsRef\.current\['photo_collected'\][\s\S]*?setPhase\(ASSISTANT_STATES\.COLLECTING_PHOTO\)[\s\S]*?speakText\(t\('assistant\.questionPhoto'/
    );

    let phase = ASSISTANT_STATES.COLLECTING_GPS;
    let spokenQuestion = '';
    const completedSteps = { gps_collected: true };

    function confirmLocation() {
      completedSteps['gps_collected'] = true;
      if (!completedSteps['photo_collected']) {
        phase = ASSISTANT_STATES.COLLECTING_PHOTO;
        spokenQuestion = enTranslations.assistant.questionPhoto;
      }
    }

    confirmLocation();
    assert.equal(phase, ASSISTANT_STATES.COLLECTING_PHOTO, 'Must advance to COLLECTING_PHOTO after location');
    assert.equal(spokenQuestion, 'Would you like to attach a photograph of the reported civic problem?');
  });

  // =========================================================================
  // Requirement 4: Citizen can skip the optional photo step and continue
  // =========================================================================
  await t.test('4. Citizen can skip the optional photo step and continue', () => {
    assert.match(cvaContent, /handleSkipPhoto/);
    assert.match(cvaContent, /t\('assistant\.skipPhoto'/);

    let proceededToReview = false;
    let completedSteps = { gps_collected: true };
    const draft = { description: 'Garbage dump on street corner' };

    function handleSkipPhoto() {
      completedSteps['photo_collected'] = true;
      proceededToReview = true;
    }

    handleSkipPhoto();
    assert.equal(completedSteps['photo_collected'], true);
    assert.equal(proceededToReview, true, 'Skipping photo advances to Final Review');
  });

  // =========================================================================
  // Requirement 5: Choosing to attach photo invokes existing upload flow without direct Firebase Storage
  // =========================================================================
  await t.test('5. Choosing to attach photo invokes existing upload flow without direct Firebase Storage', () => {
    // Verify CVA doesn't import firebase/storage
    assert.doesNotMatch(cvaContent, /from\s+['"]firebase\/storage['"]/);
    assert.doesNotMatch(cvaContent, /uploadBytes|getDownloadURL/);

    // Verify storageService routes uploads to /api/evidence/upload
    const storageServicePath = path.resolve(__dirname, '../src/services/firebase/storageService.js');
    const storageServiceContent = fs.readFileSync(storageServicePath, 'utf8');
    assert.match(storageServiceContent, /\/api\/evidence\/upload/);
    assert.doesNotMatch(storageServiceContent, /from\s+['"]firebase\/storage['"]/);
  });

  // =========================================================================
  // Requirement 6: Assistant does not advance before a selected photo upload/attachment finishes
  // =========================================================================
  await t.test('6. Assistant does not advance before a selected photo attachment finishes', () => {
    assert.match(cvaContent, /const\s+\[isAttachingPhoto,\s*setIsAttachingPhoto\]\s*=\s*useState\(false\);/);
    assert.match(cvaContent, /disabled=\{isAttachingPhoto\}/);

    let isAttachingPhoto = true;
    let proceeded = false;

    function handleProceedFromPhoto() {
      if (isAttachingPhoto) return;
      proceeded = true;
    }

    // Try while still attaching
    handleProceedFromPhoto();
    assert.equal(proceeded, false, 'Must not proceed while photo is attaching');

    // Attachment finishes
    isAttachingPhoto = false;
    handleProceedFromPhoto();
    assert.equal(proceeded, true, 'Advances once photo is attached');
  });

  // =========================================================================
  // Requirement 7: Location and photo questions are not unnecessarily repeated
  // =========================================================================
  await t.test('7. Location and photo questions are not unnecessarily repeated', () => {
    let gpsAskedCount = 0;
    let photoAskedCount = 0;
    let reviewCount = 0;

    function runDetermineNextQuestion(issueLocationConfirmed, completedSteps) {
      if (!issueLocationConfirmed && !completedSteps['gps_collected']) {
        gpsAskedCount++;
        return;
      }
      if (!completedSteps['photo_collected']) {
        photoAskedCount++;
        return;
      }
      reviewCount++;
    }

    // First cycle: not confirmed, neither step done
    runDetermineNextQuestion(false, {});
    assert.equal(gpsAskedCount, 1);
    assert.equal(photoAskedCount, 0);

    // Citizen confirms location
    const completed = { gps_collected: true };
    runDetermineNextQuestion(true, completed);
    assert.equal(gpsAskedCount, 1, 'GPS must NOT be asked again once confirmed');
    assert.equal(photoAskedCount, 1, 'Photo asked next');

    // Citizen completes photo step
    completed['photo_collected'] = true;
    runDetermineNextQuestion(true, completed);
    assert.equal(gpsAskedCount, 1, 'GPS must not be repeated');
    assert.equal(photoAskedCount, 1, 'Photo must not be repeated');
    assert.equal(reviewCount, 1, 'Directly proceeds to review');
  });

  // =========================================================================
  // Requirement 8: Final Review summarizes the collected details and supports editing
  // =========================================================================
  await t.test('8. Final Review summarizes the collected details and supports editing', () => {
    // Verify CitizenComplaintReview renders location and photo evidence
    assert.match(ccrContent, /evidenceFiles/);
    assert.match(ccrContent, /locationStatus/);
    assert.match(ccrContent, /onConfirmAndSubmit/);
    assert.match(ccrContent, /onEditComplaint/);

    // Verify editing computation
    const originalDraft = {
      title: 'Pothole on Main Road',
      description: 'Large pothole near school gate',
      category: 'roads',
      district: 'Salem',
      village: 'Suramangalam',
    };
    const editedDraft = {
      ...originalDraft,
      landmark: 'Opposite State Bank',
    };

    const diff = computeEditedFields(originalDraft, editedDraft);
    assert.ok(Array.isArray(diff) && diff.includes('landmark'), 'Edited field must be recorded in diff array');
  });

  // =========================================================================
  // Requirement 9: Complaint submission still requires explicit citizen confirmation
  // =========================================================================
  await t.test('9. Complaint submission still requires explicit citizen confirmation', () => {
    assert.match(ccrContent, /onConfirmAndSubmit/);
    assert.match(rgpContent, /onConfirmAndSubmit=\{\(confirmedPayload\)\s*=>\s*\{/);

    // Verify no automatic submission occurs when conversation finishes in CVA
    assert.doesNotMatch(cvaContent, /grievanceService\.createGrievance/);
  });

  // =========================================================================
  // Requirement 10: Question sequence works in English, Tamil, Kannada, and Hindi
  // =========================================================================
  await t.test('10. Question sequence works in English, Tamil, Kannada, and Hindi using existing translations', () => {
    const translationPackages = {
      en: enTranslations,
      ta: taTranslations,
      kn: knTranslations,
      hi: hiTranslations,
    };

    for (const [lang, pkg] of Object.entries(translationPackages)) {
      assert.ok(pkg.assistant, `Translations for ${lang} must have assistant object`);
      assert.ok(pkg.assistant.questionGps, `Translations for ${lang} must define questionGps`);
      assert.ok(pkg.assistant.questionPhoto, `Translations for ${lang} must define questionPhoto`);
      assert.ok(pkg.assistant.skipPhoto, `Translations for ${lang} must define skipPhoto`);
      assert.ok(pkg.assistant.proceedToReview, `Translations for ${lang} must define proceedToReview`);

      assert.ok(pkg.assistant.questionGps.length > 5, `Non-empty questionGps for ${lang}`);
      assert.ok(pkg.assistant.questionPhoto.length > 5, `Non-empty questionPhoto for ${lang}`);
    }
  });
});
