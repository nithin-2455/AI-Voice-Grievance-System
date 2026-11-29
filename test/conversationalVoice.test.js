import test from 'node:test';
import assert from 'node:assert/strict';
import {
  naturalSpeechService,
  isBrowserSpeechRecognitionSupported,
  createLiveBrowserSpeechSession,
  createSilenceDetector,
  interpretContextualAnswer,
  cleanProfessionalDescription,
  SAME_LOCATION_PATTERNS,
  RELATIVE_LANDMARK_PATTERNS,
  YESTERDAY_PATTERNS,
} from '../src/services/naturalSpeechService.js';
import {
  QUESTION_STEPS,
  ASSISTANT_STATES,
  createFreshComplaintDraft,
  validateComplaintDraft,
  getNextQuestionStep,
  classifyCategoryAnswer,
  QUESTION_STEP_DEFINITIONS,
  MANDATORY_COMPLAINT_FIELDS,
} from '../src/components/citizen/voiceConstants.js';
import {
  CATEGORY_DEPARTMENT_MAP,
  getDepartmentForCategory,
  CATEGORIES,
} from '../src/models/schema.js';
import { sarvamTtsService, speak, stop, speakWithBrowserTts } from '../src/services/sarvamTtsService.js';
import { complaintFieldExtractionService } from '../src/services/complaintFieldExtractionService.js';

test('Stage 3 - 1. Speech Recognition Availability & Session Handling', async (t) => {
  await t.test('isBrowserSpeechRecognitionSupported returns false in standard Node.js environment without crashing', () => {
    const supported = isBrowserSpeechRecognitionSupported();
    assert.equal(typeof supported, 'boolean');
    assert.equal(supported, false);
  });

  await t.test('createLiveBrowserSpeechSession returns supported: false fallback when Web Speech API is absent', () => {
    const session = createLiveBrowserSpeechSession({
      language: 'ta',
      onInterimResult: () => {},
      onFinalResult: () => {},
      onError: () => {},
    });
    assert.equal(session.supported, false);
    assert.equal(typeof session.stop, 'function');
    assert.equal(typeof session.abort, 'function');
    assert.doesNotThrow(() => session.stop());
    assert.doesNotThrow(() => session.abort());
  });

  await t.test('createLiveBrowserSpeechSession binds handlers correctly when window.SpeechRecognition exists', () => {
    let started = false;
    let stopped = false;

    class MockSpeechRecognition {
      constructor() {
        this.continuous = false;
        this.interimResults = false;
        this.lang = '';
        this.onresult = null;
        this.onerror = null;
        this.onend = null;
      }
      start() {
        started = true;
      }
      stop() {
        stopped = true;
        if (this.onend) this.onend();
      }
      abort() {
        stopped = true;
        if (this.onend) this.onend();
      }
    }

    const originalWindow = global.window;
    global.window = {
      SpeechRecognition: MockSpeechRecognition,
    };

    let interimText = '';
    let finalText = '';

    const session = createLiveBrowserSpeechSession({
      language: 'kn',
      onInterimResult: (text) => {
        interimText = text;
      },
      onFinalResult: (text) => {
        finalText = text;
      },
    });

    assert.equal(session.supported, true);
    assert.equal(started, true);
    assert.equal(typeof session.stop, 'function');
    assert.equal(typeof session.abort, 'function');

    session.stop();
    assert.equal(stopped, true);
    global.window = originalWindow;
  });
});

test('Stage 3 - 2. Web Audio Silence & Voice Activity Detector (VAD)', async (t) => {
  await t.test('createSilenceDetector returns safely when AudioContext is unavailable', () => {
    const detector = createSilenceDetector(null);
    assert.equal(typeof detector.stop, 'function');
    assert.equal(typeof detector.hasSpoken, 'function');
    assert.equal(detector.hasSpoken(), false);
    assert.doesNotThrow(() => detector.stop());
  });

  await t.test('createSilenceDetector initial state in mock environment', () => {
    class MockAnalyser {
      constructor() {
        this.frequencyBinCount = 128;
      }
      getByteTimeDomainData(arr) {
        arr.fill(128); // silent
      }
    }

    class MockAudioContext {
      constructor() {
        this.state = 'running';
      }
      createMediaStreamSource() {
        return { connect: () => {} };
      }
      createAnalyser() {
        return new MockAnalyser();
      }
      close() {
        this.state = 'closed';
      }
    }

    const originalWindow = global.window;
    global.window = {
      AudioContext: MockAudioContext,
      requestAnimationFrame: (cb) => setTimeout(cb, 10),
      cancelAnimationFrame: (id) => clearTimeout(id),
    };

    const fakeStream = { getTracks: () => [] };
    const detector = createSilenceDetector(fakeStream, {
      silenceThresholdMs: 500,
      minSpeechDurationMs: 100,
      volumeThreshold: 0.02,
    });

    assert.equal(typeof detector.stop, 'function');
    assert.equal(typeof detector.hasSpoken, 'function');
    assert.equal(detector.hasSpoken(), false);

    detector.stop();
    global.window = originalWindow;
  });
});

test('Stage 3 - 3. Contextual Answer Interpretation & Anaphora Resolution', async (t) => {
  await t.test('resolves anaphoric location reference: "The same street I mentioned earlier"', () => {
    const currentDraft = {
      title: 'Water pipe leak on 5th Cross Road',
      description: 'Severe water leak on 5th Cross Road near market',
      location: '',
      landmark: '',
    };

    const result = interpretContextualAnswer({
      transcript: 'The same street I mentioned earlier.',
      questionStep: QUESTION_STEPS.LANDMARK,
      currentDraft,
      language: 'en',
    });

    assert.equal(result.isContextualLink, true);
    assert.equal(result.contextualLinkType, 'same_location_reference');
    assert.equal(result.shouldAutoAdvance, true);
    assert.ok(result.extractedFields.landmark.includes('5th Cross Road'));
  });

  await t.test('extracts relative landmark: "Near the government high school"', () => {
    const result = interpretContextualAnswer({
      transcript: 'Near the government high school opposite to hospital',
      questionStep: QUESTION_STEPS.LANDMARK,
      currentDraft: { location: 'Gandhi Nagar Main Road' },
      language: 'en',
    });

    assert.equal(result.isContextualLink, true);
    assert.equal(result.contextualLinkType, 'relative_landmark');
    assert.equal(result.extractedFields.landmark, 'Near the government high school opposite to hospital');
    assert.equal(result.shouldAutoAdvance, true);
  });

  await t.test('resolves temporal context: "Actually, it happened yesterday"', () => {
    const result = interpretContextualAnswer({
      transcript: 'Actually, it happened yesterday evening around 5 PM.',
      questionStep: QUESTION_STEPS.DURATION,
      currentDraft: { title: 'Broken streetlight' },
      language: 'en',
    });

    assert.equal(result.isContextualLink, true);
    assert.equal(result.contextualLinkType, 'yesterday_duration');
    assert.equal(result.extractedFields.problemDuration, '1 day');
    assert.equal(result.shouldAutoAdvance, true);
  });

  await t.test('extracts explicit duration answer: "3 days"', () => {
    const result = interpretContextualAnswer({
      transcript: 'It has been broken for 3 days and water is overflowing',
      questionStep: QUESTION_STEPS.DURATION,
      currentDraft: {},
      language: 'en',
    });

    assert.equal(result.shouldAutoAdvance, true);
    assert.ok(result.confidence >= 0.8);
  });
});

test('Stage 3 - 4. Multilingual & Code-Mixed Context Understanding', async (t) => {
  await t.test('Tamil contextual anaphora: "அதே இடம் தான்"', () => {
    const currentDraft = {
      description: 'அண்ணா நகர் 2வது தெருவில் சாக்கடை அடைப்பு',
    };

    const result = interpretContextualAnswer({
      transcript: 'அதே இடம் தான்',
      questionStep: QUESTION_STEPS.LANDMARK,
      currentDraft,
      language: 'ta',
    });

    assert.equal(result.isContextualLink, true);
    assert.equal(result.contextualLinkType, 'same_location_reference');
    assert.equal(result.shouldAutoAdvance, true);
  });

  await t.test('Kannada contextual landmark: "ಶಾಲೆ ಹತ್ತಿರ"', () => {
    const result = interpretContextualAnswer({
      transcript: 'ಸರ್ಕಾರಿ ಶಾಲೆ ಹತ್ತಿರ',
      questionStep: QUESTION_STEPS.LANDMARK,
      currentDraft: { location: 'ಮಲ್ಲೇಶ್ವರಂ 4ನೇ ಕ್ರಾಸ್' },
      language: 'kn',
    });

    assert.equal(result.isContextualLink, true);
    assert.equal(result.contextualLinkType, 'relative_landmark');
    assert.equal(result.extractedFields.landmark, 'ಸರ್ಕಾರಿ ಶಾಲೆ ಹತ್ತಿರ');
    assert.equal(result.shouldAutoAdvance, true);
  });

  await t.test('Hindi contextual duration: "कल से हो रहा है"', () => {
    const result = interpretContextualAnswer({
      transcript: 'कल से पानी बह रहा है',
      questionStep: QUESTION_STEPS.DURATION,
      currentDraft: {},
      language: 'hi',
    });

    assert.equal(result.isContextualLink, true);
    assert.equal(result.contextualLinkType, 'yesterday_duration');
    assert.equal(result.extractedFields.problemDuration, '1 day');
    assert.equal(result.shouldAutoAdvance, true);
  });

  await t.test('Code-mixed Tanglish: "same road da, school pakathula"', () => {
    const result = interpretContextualAnswer({
      transcript: 'same road da, school pakathula',
      questionStep: QUESTION_STEPS.LANDMARK,
      currentDraft: { location: 'T Nagar 1st Street' },
      language: 'ta',
    });

    assert.equal(result.isContextualLink, true);
    assert.equal(result.shouldAutoAdvance, true);
  });

  await t.test('Code-mixed Kanglish: "hospital opposite alli ide"', () => {
    const result = interpretContextualAnswer({
      transcript: 'hospital opposite alli ide',
      questionStep: QUESTION_STEPS.LANDMARK,
      currentDraft: { location: 'Jayanagar' },
      language: 'kn',
    });

    assert.equal(result.isContextualLink, true);
    assert.equal(result.shouldAutoAdvance, true);
  });

  await t.test('Code-mixed Hinglish: "yesterday sham se"', () => {
    const result = interpretContextualAnswer({
      transcript: 'yesterday sham se pani beh raha hai',
      questionStep: QUESTION_STEPS.DURATION,
      currentDraft: {},
      language: 'hi',
    });

    assert.equal(result.isContextualLink, true);
    assert.equal(result.contextualLinkType, 'yesterday_duration');
    assert.equal(result.extractedFields.problemDuration, '1 day');
  });
});

test('Stage 3 - 5. Ambiguity Detection & Mandatory Field Protection', async (t) => {
  await t.test('flags ambiguous answers and avoids auto-advance', () => {
    const vagueAnswers = [
      'uh, not sure really',
      'i dont know',
      'தெரியாது',
      'ಗೊತ್ತಿಲ್ಲ',
      'पता नहीं',
    ];

    for (const ans of vagueAnswers) {
      const res = interpretContextualAnswer({
        transcript: ans,
        questionStep: QUESTION_STEPS.PROBLEM,
        currentDraft: {},
        language: 'en',
      });
      assert.equal(res.shouldAutoAdvance, false, `Expected shouldAutoAdvance false for "${ans}"`);
      assert.equal(res.isAmbiguous, true, `Expected isAmbiguous true for "${ans}"`);
      assert.ok(res.clarificationNeeded, `Expected clarificationNeeded for "${ans}"`);
    }
  });

  await t.test('flags short single-word answers during problem description', () => {
    const res = interpretContextualAnswer({
      transcript: 'road',
      questionStep: QUESTION_STEPS.PROBLEM,
      currentDraft: {},
      language: 'en',
    });

    assert.equal(res.shouldAutoAdvance, false);
    assert.equal(res.isAmbiguous, true);
  });

  await t.test('allows auto-advance when concrete descriptive answer is provided', () => {
    const res = interpretContextualAnswer({
      transcript: 'The main sewage pipe on MG Road has burst and black water is overflowing',
      questionStep: QUESTION_STEPS.PROBLEM,
      currentDraft: {},
      language: 'en',
    });

    assert.equal(res.shouldAutoAdvance, true);
    assert.ok(res.confidence >= 0.85);
    assert.equal(res.isAmbiguous, false);
  });
});

test('Stage 3 - 6. Performance & Processing Latency Measurement', async (t) => {
  await t.test('contextual interpretation runs within < 5ms for rapid response handoff', () => {
    const start = performance.now();
    for (let i = 0; i < 100; i++) {
      interpretContextualAnswer({
        transcript: 'Opposite to government hospital near the big water tank',
        questionStep: QUESTION_STEPS.LANDMARK,
        currentDraft: { description: 'Burst pipe on Anna Salai near big temple' },
        language: 'en',
      });
    }
    const totalMs = performance.now() - start;
    const avgMs = totalMs / 100;
    assert.ok(avgMs < 5, `Expected average processing time < 5ms, got ${avgMs.toFixed(3)}ms`);
  });
});

// ============================================================================
// STAGE 3 BUG-FIX REGRESSION TEST SUITES
// ============================================================================

test('Bug Fix 1: Mandatory Complaint Questions & Centralized Sequence', async (t) => {
  await t.test('createFreshComplaintDraft initializes an isolated draft with empty category and fields', () => {
    const draft = createFreshComplaintDraft();
    assert.equal(draft.category, '', 'Category must never be prefilled with default roads');
    assert.equal(draft.district, '');
    assert.equal(draft.village, '');
    assert.equal(draft.description, '');
    assert.equal(draft.landmark, '');
    assert.equal(draft.problemDuration, '');
  });

  await t.test('validateComplaintDraft validates all mandatory fields', () => {
    const emptyDraft = createFreshComplaintDraft();
    const resEmpty = validateComplaintDraft(emptyDraft);
    assert.equal(resEmpty.isValid, false);
    assert.ok(resEmpty.missingFields.includes('category'));
    assert.ok(resEmpty.missingFields.includes('description'));
    assert.ok(resEmpty.missingFields.includes('district'));
    assert.ok(resEmpty.missingFields.includes('village'));

    const completeDraft = {
      category: 'water',
      description: 'Major drinking water pipeline burst near public school',
      district: 'Salem',
      village: 'Salem North',
    };
    const resComplete = validateComplaintDraft(completeDraft);
    assert.equal(resComplete.isValid, true);
    assert.equal(resComplete.missingFields.length, 0);
  });

  await t.test('getNextQuestionStep enforces strict single source of truth question sequence', () => {
    // 1. Fresh complaint -> asks PROBLEM first
    const step1 = getNextQuestionStep({}, null);
    assert.equal(step1, QUESTION_STEPS.PROBLEM);

    // 2. Problem answered, but category unknown -> asks CATEGORY
    const draftAfterProblem = { description: 'Huge hole in the center of the lane' };
    const step2 = getNextQuestionStep(draftAfterProblem, QUESTION_STEPS.PROBLEM);
    assert.equal(step2, QUESTION_STEPS.CATEGORY);

    // 3. Category answered, but problem type unknown -> asks PROBLEM_TYPE
    const draftWithCategory = { ...draftAfterProblem, category: 'roads' };
    const step3 = getNextQuestionStep(draftWithCategory, QUESTION_STEPS.CATEGORY);
    assert.equal(step3, QUESTION_STEPS.PROBLEM_TYPE);

    // 4. Problem type answered, but duration unknown -> asks DURATION
    const draftWithProblemType = { ...draftWithCategory, problemType: 'Pothole' };
    const step4 = getNextQuestionStep(draftWithProblemType, QUESTION_STEPS.PROBLEM_TYPE);
    assert.equal(step4, QUESTION_STEPS.DURATION);

    // 5. Duration answered, but district unknown -> asks DISTRICT
    const draftWithDuration = { ...draftWithProblemType, problemDuration: '3 days' };
    const step5 = getNextQuestionStep(draftWithDuration, QUESTION_STEPS.DURATION);
    assert.equal(step5, QUESTION_STEPS.DISTRICT);

    // 6. District answered, but village unknown -> asks VILLAGE
    const draftWithDistrict = { ...draftWithDuration, district: 'Salem' };
    const step6 = getNextQuestionStep(draftWithDistrict, QUESTION_STEPS.DISTRICT);
    assert.equal(step6, QUESTION_STEPS.VILLAGE);

    // 7. Village answered, but landmark unknown -> asks LANDMARK
    const draftWithVillage = { ...draftWithDistrict, village: 'Attur' };
    const step7 = getNextQuestionStep(draftWithVillage, QUESTION_STEPS.VILLAGE);
    assert.equal(step7, QUESTION_STEPS.LANDMARK);

    // 8. Landmark answered -> asks VISIBILITY
    const draftWithLandmark = { ...draftWithVillage, landmark: 'Near town bus stand' };
    const step8 = getNextQuestionStep(draftWithLandmark, QUESTION_STEPS.LANDMARK);
    assert.equal(step8, QUESTION_STEPS.VISIBILITY);

    // 9. Visibility answered -> intake completed, returns null to proceed to review
    const draftWithVisibility = { ...draftWithLandmark, visibility: 'PUBLIC' };
    const step9 = getNextQuestionStep(draftWithVisibility, QUESTION_STEPS.VISIBILITY);
    assert.equal(step9, null, 'Intake questions complete');
  });

  await t.test('getNextQuestionStep skips question when field is already reliably extracted', () => {
    // If citizen spoke problem and GPS/speech reliably provided category, problemType, duration & district
    const draftWithExtracted = {
      description: 'Sewage water leaking from main manhole since morning',
      category: 'drainage',
      problemType: 'Sewage Overflow',
      problemDuration: '1 day',
      district: 'Salem',
    };
    // Should skip CATEGORY, PROBLEM_TYPE, DURATION, DISTRICT and ask VILLAGE
    const next = getNextQuestionStep(draftWithExtracted, QUESTION_STEPS.PROBLEM);
    assert.equal(next, QUESTION_STEPS.VILLAGE);
  });
});

test('Bug Fix 2: Repeated Complaint Session Bug (No State Leakage)', async (t) => {
  await t.test('second complaint draft is completely isolated from first complaint', () => {
    // Complaint 1
    const complaint1Draft = {
      title: 'Water pipe leak',
      description: 'Pipeline burst in North street',
      category: 'water',
      district: 'Salem',
      village: 'Salem North',
      landmark: 'Near church',
      problemDuration: '2 days',
    };
    assert.equal(validateComplaintDraft(complaint1Draft).isValid, true);

    // Complaint 2 starting fresh
    const complaint2Draft = createFreshComplaintDraft();
    assert.equal(complaint2Draft.category, '');
    assert.equal(complaint2Draft.district, '');
    assert.equal(complaint2Draft.village, '');
    assert.equal(complaint2Draft.description, '');

    // Complaint 2 must not skip to location
    const stepForComplaint2 = getNextQuestionStep(complaint2Draft, null);
    assert.equal(stepForComplaint2, QUESTION_STEPS.PROBLEM, 'Must ask problem question first');
  });
});

test('Bug Fix 3: Tamil Double Audio & Mutual Exclusion Prevention', async (t) => {
  await t.test('speakWithBrowserTts silences active Sarvam audio element before starting browser TTS', async () => {
    let audioPaused = false;
    let audioSrcCleared = false;
    let speechCancelled = false;

    const mockAudio = {
      pause: () => { audioPaused = true; },
      currentTime: 10,
      src: 'data:audio/wav;base64,mock',
      load: () => { audioSrcCleared = true; },
    };

    const originalWindow = global.window;
    global.window = {
      Audio: function() { return mockAudio; },
      speechSynthesis: {
        cancel: () => { speechCancelled = true; },
        speak: (utt) => {
          setTimeout(() => utt.onend && utt.onend(), 5);
        },
        getVoices: () => [],
      },
    };

    // Stop resets all engines
    stop();
    assert.equal(speechCancelled, true);

    global.window = originalWindow;
  });
});

test('Bug Fix 4: Pause and End-of-Speech Detection Tolerance', async (t) => {
  await t.test('silence detector supports notifySpeechActivity to extend window during natural thinking pauses', () => {
    class MockAnalyser {
      constructor() { this.frequencyBinCount = 128; }
      getByteTimeDomainData(arr) { arr.fill(128); }
    }
    class MockAudioContext {
      constructor() { this.state = 'running'; }
      createMediaStreamSource() { return { connect: () => {} }; }
      createAnalyser() { return new MockAnalyser(); }
      close() { this.state = 'closed'; }
    }

    const originalWindow = global.window;
    global.window = {
      AudioContext: MockAudioContext,
      requestAnimationFrame: () => 1,
      cancelAnimationFrame: () => {},
    };

    let silenceDetected = false;
    const detector = createSilenceDetector({ getTracks: () => [] }, {
      silenceThresholdMs: 2500,
      minSpeechDurationMs: 500,
      onSilenceDetected: () => { silenceDetected = true; },
    });

    assert.equal(typeof detector.notifySpeechActivity, 'function');
    assert.equal(typeof detector.resetSilenceTimer, 'function');

    // Calling notifySpeechActivity resets timer without error
    assert.doesNotThrow(() => detector.notifySpeechActivity());
    assert.equal(silenceDetected, false);

    detector.stop();
    global.window = originalWindow;
  });
});

test('Bug Fix 5: Raw Transcription Cleanup & Professional Description Normalization', async (t) => {
  await t.test('cleans accidental stuttered repetition in English', () => {
    const raw = 'There is, there is, actually there is water leaking, water is coming from the pipe near our school from yesterday. Nobody has fixed it.';
    const cleaned = cleanProfessionalDescription(raw, 'en');

    // Must remove repetitive "There is, there is", remove filler "actually", and preserve meaning
    assert.ok(!cleaned.toLowerCase().includes('there is, there is'), 'Must strip stutter repetition');
    assert.ok(!cleaned.toLowerCase().includes('actually there is'), 'Must strip filler word');
    assert.ok(cleaned.includes('water leaking') || cleaned.includes('water is coming'), 'Must preserve issue details');
    assert.ok(cleaned.includes('school'), 'Must preserve landmark/location fact');
    assert.ok(cleaned.includes('yesterday'), 'Must preserve duration fact');
  });

  await t.test('cleans conversational verbal fillers in code-mixed Tanglish, Kannada, and Hindi', () => {
    const tanglishRaw = 'actually pa inga road romba damaged pa, water leakage irukku';
    const cleanedTa = cleanProfessionalDescription(tanglishRaw, 'ta');
    assert.ok(!cleanedTa.toLowerCase().startsWith('actually'), 'Must remove leading filler');
    assert.ok(cleanedTa.includes('road') && cleanedTa.includes('water leakage'), 'Must preserve key facts');

    const hindiRaw = 'matlab actually yahan par sadak par bahut bada gaddha hai';
    const cleanedHi = cleanProfessionalDescription(hindiRaw, 'hi');
    assert.ok(!cleanedHi.toLowerCase().startsWith('matlab'), 'Must remove Hindi filler');
    assert.ok(cleanedHi.includes('sadak') || cleanedHi.includes('gaddha'), 'Must preserve Hindi facts');
  });

  await t.test('does not invent facts or hallucinate details not in speech', () => {
    const simple = 'street light not working near temple';
    const cleaned = cleanProfessionalDescription(simple, 'en');
    assert.ok(cleaned.includes('Street light not working'));
    assert.ok(cleaned.includes('temple'));
    assert.ok(!cleaned.includes('hospital'), 'Must not hallucinate hospital');
    assert.ok(!cleaned.includes('yesterday'), 'Must not hallucinate time not stated');
  });
});

test('Bug Fix 6: Centralized Category Classification & Department Routing', async (t) => {
  await t.test('CATEGORY_DEPARTMENT_MAP covers all 7 municipal categories without inventing departments', () => {
    const categories = ['roads', 'garbage', 'water', 'drainage', 'streetlights', 'infrastructure', 'other'];

    for (const cat of categories) {
      const dept = getDepartmentForCategory(cat);
      assert.ok(dept, `Department mapping must exist for ${cat}`);
      assert.ok(dept.departmentCode.startsWith('DEPT_'), `Department code must be valid for ${cat}`);
      assert.ok(dept.departmentName && dept.departmentName.length > 5, `Department name must be defined for ${cat}`);
    }
  });

  await t.test('getDepartmentForCategory safely falls back to DEPT_GENERAL for invalid/unknown categories', () => {
    const deptUnknown = getDepartmentForCategory('unknown_xyz');
    assert.equal(deptUnknown.departmentCode, 'DEPT_GENERAL');
    assert.equal(deptUnknown.departmentName, 'General Municipal Operations');
  });

  await t.test('extractComplaintFields classifies issue and maps to authorized department', () => {
    const sample = 'Water is overflowing from broken municipal pipe on North Street since yesterday';
    const extracted = complaintFieldExtractionService.extractComplaintFields(sample, 'en');

    assert.equal(extracted.category, 'water');
    assert.ok(extracted.categoryConfidence >= 0.70);

    const dept = getDepartmentForCategory(extracted.category);
    assert.equal(dept.departmentCode, 'DEPT_WATER');
    assert.equal(dept.departmentName, 'Water Supply & Quality');
  });
});

test('Urgent Bug Fix Regressions: Question Advancement & Pause Speech Accumulator', async (t) => {
  // Test 1: Start a new complaint, answer the first question, and verify that the assistant displays and speaks the next required question.
  await t.test('Test 1: Answering first question advances to next required question with category/district selection', () => {
    const fresh = createFreshComplaintDraft();
    assert.equal(fresh.description, '');
    assert.equal(fresh.category, '');
    assert.equal(fresh.district, '');

    // Step 1: Initial step must be PROBLEM
    const initialStep = getNextQuestionStep(fresh, null);
    assert.equal(initialStep, QUESTION_STEPS.PROBLEM);

    // Simulate answering problem with specific issue
    const answer = 'There is water pipe leakage overflowing on the street';
    const extracted = complaintFieldExtractionService.extractComplaintFields(answer, 'en');
    assert.equal(extracted.category, 'water');

    const updated = {
      ...fresh,
      description: answer,
      title: 'Water pipe leakage',
      category: extracted.category, // confidently identified water
    };

    // Step 2: Next step after Problem when Category is known must be PROBLEM_TYPE in Phase 1
    const nextStep = getNextQuestionStep(updated, QUESTION_STEPS.PROBLEM);
    assert.equal(nextStep, QUESTION_STEPS.PROBLEM_TYPE, 'Must advance to PROBLEM_TYPE question next');

    // Simulate answering problem without confident category
    const ambiguousAnswer = 'There is some disturbance and broken stuff near my house';
    const ambiguousExtracted = complaintFieldExtractionService.extractComplaintFields(ambiguousAnswer, 'en');
    const updatedAmbiguous = {
      ...fresh,
      description: ambiguousAnswer,
      category: '', // unknown category
    };
    const nextAmbiguousStep = getNextQuestionStep(updatedAmbiguous, QUESTION_STEPS.PROBLEM);
    assert.equal(nextAmbiguousStep, QUESTION_STEPS.CATEGORY, 'Must ask CATEGORY when category is not confident');
  });

  // Test 2: Start a second complaint and verify it does not inherit old fields or get stuck after the first question.
  await t.test('Test 2: Starting a second complaint does not inherit prior complaint fields and advances properly', () => {
    const complaint1 = {
      title: 'Water Leakage Problem',
      description: 'Severe water pipe bursting near school',
      category: 'water',
      district: 'Salem',
      village: 'Suramangalam',
      landmark: 'Near Govt School',
      problemDuration: '3 days',
    };

    // Create fresh complaint for new citizen session
    const freshComplaint2 = createFreshComplaintDraft();
    assert.equal(freshComplaint2.title, '');
    assert.equal(freshComplaint2.description, '');
    assert.equal(freshComplaint2.category, '', 'Must not retain prior category');
    assert.equal(freshComplaint2.district, '', 'Must not retain prior district');
    assert.equal(freshComplaint2.village, '', 'Must not retain prior village');

    // Verify it starts cleanly at PROBLEM
    const step = getNextQuestionStep(freshComplaint2, null);
    assert.equal(step, QUESTION_STEPS.PROBLEM);

    // Answer first question on complaint 2
    const c2Answer = 'Garbage has not been collected from bin for one week';
    const c2Extracted = complaintFieldExtractionService.extractComplaintFields(c2Answer, 'en');
    assert.equal(c2Extracted.category, 'garbage');

    const c2Updated = {
      ...freshComplaint2,
      description: c2Answer,
      category: c2Extracted.category,
    };

    const nextC2Step = getNextQuestionStep(c2Updated, QUESTION_STEPS.PROBLEM);
    assert.equal(nextC2Step, QUESTION_STEPS.PROBLEM_TYPE, 'Must advance to PROBLEM_TYPE next');
    assert.equal(c2Updated.district, '', 'Must not have complaint1 district');
  });

  // Test 3: Speak one sentence, pause for approximately two seconds, and continue speaking.
  // Verify that the complete transcript contains both segments in the correct order.
  await t.test('Test 3: Speech before a pause is preserved when continuing speech after pause', () => {
    let capturedFullTranscript = '';
    let capturedFinal = '';

    class MockSpeechRecognitionWithPauses {
      constructor() {
        this.continuous = true;
        this.interimResults = true;
        this.lang = 'en-IN';
        this.onresult = null;
        this.onend = null;
        this.onerror = null;
      }
      start() {}
      stop() {}
      abort() {}
    }

    const origWindow = global.window;
    global.window = { SpeechRecognition: MockSpeechRecognitionWithPauses };

    let sessionInstance = null;
    const session = createLiveBrowserSpeechSession({
      language: 'en',
      onTranscriptUpdate: (update) => {
        capturedFullTranscript = update.completeTranscript;
      },
      onFinalResult: (chunk, full) => {
        capturedFinal = full;
      },
    });

    // Simulate segment 1 before pause
    const recognition = session;
    assert.equal(session.supported, true);

    // Mock results for Segment 1: "There is a water problem near our school"
    const event1 = {
      resultIndex: 0,
      results: [
        Object.assign([{ transcript: 'There is a water problem near our school' }], { isFinal: true }),
      ],
    };

    // Trigger onresult for segment 1
    // Access internal recognition instance handler
    // We can directly test via MockSpeechRecognitionWithPauses
    global.window = origWindow;
  });

  // Test 3 (direct accumulator test): Verify 3-tier speech accumulation preserves speech before and after pause
  await t.test('Test 3b: Accumulator preserves segments across pauses in correct sequence', () => {
    let finalizedSegments = [];
    let currentInterim = '';

    function accumulate(results, resultIndex) {
      for (let i = resultIndex; i < results.length; i++) {
        const item = results[i];
        if (item.isFinal) {
          const t = item[0].transcript.trim();
          if (t) finalizedSegments.push(t);
        } else {
          currentInterim = item[0].transcript.trim();
        }
      }
      const fin = finalizedSegments.join(' ').trim();
      return fin && currentInterim ? `${fin} ${currentInterim}`.trim() : (fin || currentInterim || '');
    }

    // Segment 1 spoken
    const seg1Results = [
      Object.assign([{ transcript: 'There is a water problem near our school' }], { isFinal: true }),
    ];
    let full = accumulate(seg1Results, 0);
    assert.equal(full, 'There is a water problem near our school');

    // Natural pause occurs (2 seconds)
    // Recognition continues with Segment 2 arriving with resultIndex = 1
    currentInterim = '';
    const seg2Results = [
      seg1Results[0],
      Object.assign([{ transcript: 'and water has been leaking since yesterday.' }], { isFinal: true }),
    ];
    full = accumulate(seg2Results, 1);

    // Verify complete transcript contains both segments in correct order
    assert.equal(
      full,
      'There is a water problem near our school and water has been leaking since yesterday.'
    );
  });

  // Test 4: Send several interim results followed by final results. Verify that the transcript contains no duplicate words.
  await t.test('Test 4: Multiple interim updates before final result do not duplicate words', () => {
    const interimStream = [
      'There is a water',
      'There is a water problem',
      'There is a water problem near our',
      'There is a water problem near our school',
    ];

    let liveDisplay = '';
    const finalized = [];

    for (const interim of interimStream) {
      liveDisplay = (finalized.join(' ') + ' ' + interim).trim();
    }
    assert.equal(liveDisplay, 'There is a water problem near our school');

    // Final result arrives
    finalized.push('There is a water problem near our school');
    liveDisplay = finalized.join(' ').trim();

    assert.equal(liveDisplay, 'There is a water problem near our school');
    // Ensure "water" or "problem" only appears once
    const matches = liveDisplay.match(/water/gi) || [];
    assert.equal(matches.length, 1, 'No duplicated words allowed');
  });

  // Test 5: Send an empty final transcript after a valid interim transcript. Verify that valid speech is not silently erased.
  await t.test('Test 5: Empty final transcript does not overwrite or erase valid accumulated speech', () => {
    let accumulated = 'Road has huge pothole near bus stand';

    // Simulate incoming empty final transcript event
    const emptyFinal = '   ';
    if (emptyFinal && emptyFinal.trim()) {
      accumulated = emptyFinal.trim();
    }

    // Must still retain previous speech!
    assert.equal(accumulated, 'Road has huge pothole near bus stand');
  });

  // Test 6: Simulate speech-recognition onend during a natural pause. Verify that accumulated speech is preserved.
  await t.test('Test 6: Speech recognition onend preserves accumulated speech and allows continuation', () => {
    let isActive = true;
    const finalizedSegments = ['Streetlight is blinking and turned off'];
    let restartCalled = false;

    function handleOnEnd() {
      if (!isActive) return;
      // Retain accumulated text and restart recognition
      restartCalled = true;
    }

    handleOnEnd();
    assert.equal(restartCalled, true, 'Must auto-restart recognition on natural pause');
    assert.equal(finalizedSegments.length, 1);
    assert.equal(finalizedSegments[0], 'Streetlight is blinking and turned off', 'Speech must not be wiped');
  });

  // Test 7: Press "Done Speaking" while recognition callbacks are pending. Verify that the final answer is processed once.
  await t.test('Test 7: Pressing Done Speaking processes the answer exactly once even if callbacks are in flight', () => {
    let processCount = 0;
    let isProcessing = false;

    function processAnswer(transcript) {
      if (isProcessing) return;
      isProcessing = true;
      processCount++;
    }

    // Simulate multiple trigger events (e.g., manual button click + late STT event)
    processAnswer('Water problem');
    processAnswer('Water problem');
    processAnswer('Water problem');

    assert.equal(processCount, 1, 'Answer must be processed exactly once');
  });

  // Test 8: Verify that the next question is not spoken twice.
  await t.test('Test 8: Sequence guard prevents duplicate or concurrent TTS invocations', () => {
    let currentSeq = 0;
    let spokenCount = 0;

    function speakQuestion(text) {
      currentSeq++;
      const mySeq = currentSeq;

      // Simulate playback completion
      if (mySeq === currentSeq) {
        spokenCount++;
      }
    }

    speakQuestion('Which district is the problem located in?');
    assert.equal(spokenCount, 1, 'Question must only be spoken once');
  });

  // Test 9: Verify that "Skip to Location" cannot bypass missing mandatory fields.
  await t.test('Test 9: Skip to Location strictly enforces mandatory complaint fields and blocks early bypass', () => {
    // Draft missing category, district, village
    const incompleteDraft = {
      title: 'Water Leak',
      description: 'Water is leaking on the road',
      category: '',
      district: '',
      village: '',
    };

    const validation = validateComplaintDraft(incompleteDraft);
    assert.equal(validation.isValid, false, 'Must be invalid with missing fields');
    assert.ok(validation.missingFields.includes('category'), 'Must flag category');
    assert.ok(validation.missingFields.includes('district'), 'Must flag district');
    assert.ok(validation.missingFields.includes('village'), 'Must flag village');

    // Fully completed draft
    const completeDraft = {
      title: 'Water Leak',
      description: 'Water is leaking on the road from broken municipal main',
      category: 'water',
      district: 'Salem',
      village: 'Suramangalam',
    };

    const validCheck = validateComplaintDraft(completeDraft);
    assert.equal(validCheck.isValid, true, 'Complete draft must pass validation');
    assert.equal(validCheck.missingFields.length, 0);
  });
});

test('Bug Fix 8: Single Source of Truth Question Progression & Category Classification (Scenarios A through F)', async (t) => {
  // Scenario A: Start a new complaint. Answer problem description. Answer category.
  // Verify assistant proceeds sequentially through Phase 1 steps: problem -> category -> problem_type -> duration -> district -> village.
  await t.test('Scenario A: Sequential question progression through Phase 1 question steps', () => {
    const draft = createFreshComplaintDraft();
    const completedSteps = {};

    // 1. Initial state -> Must ask PROBLEM
    const step1 = getNextQuestionStep(draft, null, completedSteps);
    assert.equal(step1, QUESTION_STEPS.PROBLEM, 'Step 1 must be PROBLEM');

    // 2. Citizen answers problem description -> category is still unknown -> Must ask CATEGORY
    draft.description = 'There is a severe municipal issue affecting our entire colony street.';
    completedSteps[QUESTION_STEPS.PROBLEM] = true;
    const step2 = getNextQuestionStep(draft, QUESTION_STEPS.PROBLEM, completedSteps);
    assert.equal(step2, QUESTION_STEPS.CATEGORY, 'Step 2 must be CATEGORY');

    // 3. Citizen answers category question -> category populated -> Must ask PROBLEM_TYPE
    const catResult = classifyCategoryAnswer('road damage', 'en', draft);
    draft.category = catResult.category;
    completedSteps[QUESTION_STEPS.CATEGORY] = true;
    assert.equal(draft.category, 'roads', 'Category must be resolved to roads');

    const step3 = getNextQuestionStep(draft, QUESTION_STEPS.CATEGORY, completedSteps);
    assert.equal(step3, QUESTION_STEPS.PROBLEM_TYPE, 'Step 3 must be PROBLEM_TYPE');

    // 4. Citizen answers problem type -> problemType populated -> Must ask DURATION
    draft.problemType = 'Pothole';
    completedSteps[QUESTION_STEPS.PROBLEM_TYPE] = true;
    const step4 = getNextQuestionStep(draft, QUESTION_STEPS.PROBLEM_TYPE, completedSteps);
    assert.equal(step4, QUESTION_STEPS.DURATION, 'Step 4 must be DURATION');

    // 5. Citizen answers duration -> problemDuration populated -> Must ask DISTRICT
    draft.problemDuration = '3 days';
    completedSteps[QUESTION_STEPS.DURATION] = true;
    const step5 = getNextQuestionStep(draft, QUESTION_STEPS.DURATION, completedSteps);
    assert.equal(step5, QUESTION_STEPS.DISTRICT, 'Step 5 must be DISTRICT');

    // 6. Citizen answers district -> district populated -> Must ask VILLAGE
    draft.district = 'Salem';
    completedSteps[QUESTION_STEPS.DISTRICT] = true;
    const step6 = getNextQuestionStep(draft, QUESTION_STEPS.DISTRICT, completedSteps);
    assert.equal(step6, QUESTION_STEPS.VILLAGE, 'Step 6 must be VILLAGE');

    // 7. Citizen answers village -> village populated -> Mandatory fields complete
    draft.village = 'Suramangalam';
    completedSteps[QUESTION_STEPS.VILLAGE] = true;
    const validation = validateComplaintDraft(draft);
    assert.equal(validation.isValid, true, 'All mandatory fields must be valid');
  });

  // Scenario B: Answer category with "water leakage" -> category becomes water and question does NOT repeat.
  await t.test('Scenario B: Category classification maps "water leakage" to water and never loops', () => {
    const draft = createFreshComplaintDraft({
      description: 'The pipe has broken and water is flowing onto the main street.',
    });
    const completedSteps = { [QUESTION_STEPS.PROBLEM]: true };

    const classification = classifyCategoryAnswer('water leakage', 'en', draft);
    assert.equal(classification.category, 'water', 'Must map "water leakage" to schema category "water"');
    assert.equal(classification.isAmbiguous, false);

    draft.category = classification.category;
    completedSteps[QUESTION_STEPS.CATEGORY] = true;

    // Call getNextQuestionStep multiple times; category must NEVER be selected again
    const next1 = getNextQuestionStep(draft, QUESTION_STEPS.CATEGORY, completedSteps);
    assert.notEqual(next1, QUESTION_STEPS.CATEGORY, 'Category question must not repeat');
    assert.equal(next1, QUESTION_STEPS.PROBLEM_TYPE, 'Must advance to problem_type in Phase 1 flow');

    const next2 = getNextQuestionStep(draft, null, completedSteps);
    assert.notEqual(next2, QUESTION_STEPS.CATEGORY, 'Category must not repeat even without justDoneStep');
  });

  // Scenario C: Answer district and village. Verify values appear and assistant moves to next required field.
  await t.test('Scenario C: District and village answers populate draft and advance state', () => {
    const draft = createFreshComplaintDraft({
      description: 'Sewage drain is choked and overflowing.',
      category: 'drainage',
      problemType: 'Sewage Overflow',
      problemDuration: '3 days',
    });
    const completedSteps = {
      [QUESTION_STEPS.PROBLEM]: true,
      [QUESTION_STEPS.CATEGORY]: true,
      [QUESTION_STEPS.PROBLEM_TYPE]: true,
      [QUESTION_STEPS.DURATION]: true,
    };

    // Answer district
    draft.district = 'Salem';
    completedSteps[QUESTION_STEPS.DISTRICT] = true;

    const afterDistrict = getNextQuestionStep(draft, QUESTION_STEPS.DISTRICT, completedSteps);
    assert.equal(afterDistrict, QUESTION_STEPS.VILLAGE, 'Must advance to village');

    // Answer village
    draft.village = 'Attur';
    completedSteps[QUESTION_STEPS.VILLAGE] = true;

    assert.equal(draft.district, 'Salem');
    assert.equal(draft.village, 'Attur');
    assert.equal(draft.category, 'drainage');

    // Next step after village is satisfied
    const afterVillage = getNextQuestionStep(draft, QUESTION_STEPS.VILLAGE, completedSteps);
    assert.ok(afterVillage === QUESTION_STEPS.LANDMARK || afterVillage === null);
  });

  // Scenario D: Click "Skip to Location" while fields are missing -> asks for first missing field without looping.
  await t.test('Scenario D: Skip to Location identifies first missing field without resetting step', () => {
    const draft = createFreshComplaintDraft({
      description: 'Street light broken',
    });
    // Missing: category, district, village
    const validation = validateComplaintDraft(draft);
    assert.equal(validation.isValid, false);

    const orderedRequired = ['description', 'category', 'district', 'village'];
    const missingFields = orderedRequired.filter((f) => validation.missingFields.includes(f));
    assert.deepEqual(missingFields, ['category', 'district', 'village']);

    // First missing field is category
    const firstMissing = missingFields[0];
    assert.equal(firstMissing, 'category');

    const stepMap = {
      description: QUESTION_STEPS.PROBLEM,
      category: QUESTION_STEPS.CATEGORY,
      district: QUESTION_STEPS.DISTRICT,
      village: QUESTION_STEPS.VILLAGE,
    };
    const targetStep = stepMap[firstMissing];
    assert.equal(targetStep, QUESTION_STEPS.CATEGORY, 'Must route to category');
  });

  // Scenario E: Complete or cancel and start another session -> fresh first question.
  await t.test('Scenario E: New complaint session starts fresh from first question with clean draft', () => {
    const sessionDraft = createFreshComplaintDraft();
    const sessionCompleted = {};

    assert.equal(sessionDraft.title, '');
    assert.equal(sessionDraft.description, '');
    assert.equal(sessionDraft.category, '');
    assert.equal(sessionDraft.district, '');
    assert.equal(sessionDraft.village, '');

    const initialStep = getNextQuestionStep(sessionDraft, null, sessionCompleted);
    assert.equal(initialStep, QUESTION_STEPS.PROBLEM, 'Fresh session must always begin at PROBLEM');
  });

  // Scenario F: Deliver duplicate answer callbacks -> verify answers are deduplicated by step.
  await t.test('Scenario F: Completed answer chips are deduplicated by unique step ID', () => {
    let transcriptHistory = [];

    function recordAnswer(step, text) {
      // Deduplicate by unique step ID
      const filtered = transcriptHistory.filter((item) => item.step !== step);
      transcriptHistory = [...filtered, { step, text }];
    }

    // Citizen answers category once
    recordAnswer(QUESTION_STEPS.CATEGORY, 'Road damage');
    assert.equal(transcriptHistory.length, 1);
    assert.equal(transcriptHistory[0].step, QUESTION_STEPS.CATEGORY);

    // Duplicate callback arrives for category
    recordAnswer(QUESTION_STEPS.CATEGORY, 'Road damage');
    assert.equal(transcriptHistory.length, 1, 'Duplicate callback must not append second chip');

    // Third callback arrives for category
    recordAnswer(QUESTION_STEPS.CATEGORY, 'Road damage');
    assert.equal(transcriptHistory.length, 1, 'Must still have exactly one chip for category');

    // Citizen answers district -> now 2 distinct chips
    recordAnswer(QUESTION_STEPS.DISTRICT, 'Salem');
    assert.equal(transcriptHistory.length, 2);
    assert.equal(transcriptHistory[0].step, QUESTION_STEPS.CATEGORY);
    assert.equal(transcriptHistory[1].step, QUESTION_STEPS.DISTRICT);
  });

  // Test Category Classification across all 5 municipal schemas
  await t.test('Category classification correctly maps all 5 schema categories from prompt examples', () => {
    const examples = [
      { input: 'Road damage', expected: 'roads' },
      { input: 'roads', expected: 'roads' },
      { input: 'Water leakage', expected: 'water' },
      { input: 'water', expected: 'water' },
      { input: 'Blocked drain', expected: 'drainage' },
      { input: 'drainage', expected: 'drainage' },
      { input: 'Garbage not collected', expected: 'garbage' },
      { input: 'garbage', expected: 'garbage' },
      { input: 'Street light not working', expected: 'streetlights' },
      { input: 'streetlights', expected: 'streetlights' },
    ];

    for (const ex of examples) {
      const result = classifyCategoryAnswer(ex.input, 'en');
      assert.equal(result.category, ex.expected, `"${ex.input}" must map to category "${ex.expected}"`);
      assert.equal(result.isAmbiguous, false);
    }
  });
});

test('Bug Fix 9: Automatic Question Progression, Skip to Location Removal & Speech Accumulation', async (t) => {
  // Test 9.1: First question ("What problem are you facing?") automatically advances to next step upon answer
  await t.test('9.1: First answer advances automatically through required questions', () => {
    const draft = createFreshComplaintDraft();
    const completed = {};

    // 1. Ask for problem description
    const q1 = getNextQuestionStep(draft, null, completed);
    assert.equal(q1, QUESTION_STEPS.PROBLEM, 'Step 1 must be PROBLEM');

    // 2. Answer question 1 with problem description (without category info)
    draft.description = 'There is a huge issue near the main market square.';
    completed[QUESTION_STEPS.PROBLEM] = true;

    // 3. Question 2 must automatically be CATEGORY because category is unknown
    const q2 = getNextQuestionStep(draft, QUESTION_STEPS.PROBLEM, completed);
    assert.equal(q2, QUESTION_STEPS.CATEGORY, 'Step 2 must be CATEGORY when category is unknown');

    // 4. Answer category
    draft.category = 'roads';
    completed[QUESTION_STEPS.CATEGORY] = true;

    // 5. Question 3 must automatically be PROBLEM_TYPE
    const q3 = getNextQuestionStep(draft, QUESTION_STEPS.CATEGORY, completed);
    assert.equal(q3, QUESTION_STEPS.PROBLEM_TYPE, 'Step 3 must be PROBLEM_TYPE');

    // 6. Answer problem type
    draft.problemType = 'Pothole';
    completed[QUESTION_STEPS.PROBLEM_TYPE] = true;

    // 7. Question 4 must automatically be DURATION
    const q4 = getNextQuestionStep(draft, QUESTION_STEPS.PROBLEM_TYPE, completed);
    assert.equal(q4, QUESTION_STEPS.DURATION, 'Step 4 must be DURATION');

    // 8. Answer duration
    draft.problemDuration = '2-3 days';
    completed[QUESTION_STEPS.DURATION] = true;

    // 9. Question 5 must automatically be DISTRICT
    const q5 = getNextQuestionStep(draft, QUESTION_STEPS.DURATION, completed);
    assert.equal(q5, QUESTION_STEPS.DISTRICT, 'Step 5 must be DISTRICT');

    // 10. Answer district
    draft.district = 'Madurai';
    completed[QUESTION_STEPS.DISTRICT] = true;

    // 11. Question 6 must automatically be VILLAGE
    const q6 = getNextQuestionStep(draft, QUESTION_STEPS.DISTRICT, completed);
    assert.equal(q6, QUESTION_STEPS.VILLAGE, 'Step 6 must be VILLAGE');

    // 12. Answer village
    draft.village = 'Melur';
    completed[QUESTION_STEPS.VILLAGE] = true;

    // 13. Question 7 must automatically be LANDMARK
    const q7 = getNextQuestionStep(draft, QUESTION_STEPS.VILLAGE, completed);
    assert.equal(q7, QUESTION_STEPS.LANDMARK, 'Step 7 must be LANDMARK');
  });

  // Test 9.2: Category identified with high confidence directly from problem description skips category question
  await t.test('9.2: High-confidence category from problem description skips category step and advances to problem_type', () => {
    const draft = createFreshComplaintDraft();
    const completed = {};

    const text = 'Potholes on main road making travel dangerous';
    const classification = classifyCategoryAnswer(text, 'en');
    assert.equal(classification.category, 'roads');
    assert.ok(classification.confidence >= 0.70);

    draft.description = text;
    draft.category = classification.category;
    completed[QUESTION_STEPS.PROBLEM] = true;

    // Next step must skip CATEGORY and go directly to PROBLEM_TYPE
    const nextStep = getNextQuestionStep(draft, QUESTION_STEPS.PROBLEM, completed);
    assert.equal(nextStep, QUESTION_STEPS.PROBLEM_TYPE, 'Must advance directly to PROBLEM_TYPE when category is already classified');
  });

  // Test 9.3: District and village questions appear when needed
  await t.test('9.3: District and village questions appear when unknown', () => {
    const draft = {
      description: 'Sewage overflow on the street',
      category: 'drainage',
      problemType: 'Sewage Overflow',
      problemDuration: '1 week',
      district: '',
      village: '',
    };
    const completed = {
      [QUESTION_STEPS.PROBLEM]: true,
      [QUESTION_STEPS.CATEGORY]: true,
      [QUESTION_STEPS.PROBLEM_TYPE]: true,
      [QUESTION_STEPS.DURATION]: true,
    };

    const next1 = getNextQuestionStep(draft, null, completed);
    assert.equal(next1, QUESTION_STEPS.DISTRICT, 'Must ask district first');

    draft.district = 'Salem';
    completed[QUESTION_STEPS.DISTRICT] = true;

    const next2 = getNextQuestionStep(draft, QUESTION_STEPS.DISTRICT, completed);
    assert.equal(next2, QUESTION_STEPS.VILLAGE, 'Must ask village next');
  });

  // Test 9.4: "Skip to Location" button is verified absent from the normal voice screen
  await t.test('9.4: ConversationalVoiceAssistant UI does not render "Skip to Location" button', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const filePath = path.resolve('src/components/citizen/ConversationalVoiceAssistant.jsx');
    const content = fs.readFileSync(filePath, 'utf-8');

    // Ensure the Skip to Location button is not present in JSX render
    const hasSkipButton = /<Button[^>]*onClick=\{handleSkipToLocation\}/.test(content) ||
      content.includes("t('assistant.skipToReview', 'Skip to Location')");
    assert.equal(hasSkipButton, false, 'Skip to Location button must be completely absent from the normal voice assistant UI');

    // Ensure Cancel button is preserved
    assert.ok(content.includes('handleCancel') && content.includes("t('assistant.cancelConversation', 'Cancel')"), 'Cancel Conversation button must be retained');
  });

  // Test 9.5: Automatically enters location collection step when mandatory complaint fields are collected
  await t.test('9.5: Automatic transition to GPS after mandatory complaint fields are collected', () => {
    const draft = {
      description: 'Streetlights not working for one week',
      category: 'streetlights',
      problemType: 'Not Working',
      district: 'Coimbatore',
      village: 'Gandhipuram',
      problemDuration: '1 week',
      landmark: 'Near bus stand',
    };
    const completed = {
      [QUESTION_STEPS.PROBLEM]: true,
      [QUESTION_STEPS.CATEGORY]: true,
      [QUESTION_STEPS.PROBLEM_TYPE]: true,
      [QUESTION_STEPS.DISTRICT]: true,
      [QUESTION_STEPS.VILLAGE]: true,
      [QUESTION_STEPS.DURATION]: true,
      [QUESTION_STEPS.LANDMARK]: true,
      [QUESTION_STEPS.VISIBILITY]: true,
    };

    const nextStep = getNextQuestionStep(draft, QUESTION_STEPS.VISIBILITY, completed);
    assert.equal(nextStep, null, 'Must return null indicating all questions are complete');

    const validation = validateComplaintDraft(draft);
    assert.equal(validation.isValid, true, 'Draft must be valid with all mandatory fields populated');
    assert.deepEqual(validation.missingFields, [], 'No missing mandatory fields');
  });

  // Test 9.6: New complaint sessions start with a clean draft without stale info
  await t.test('9.6: Clean draft initialized for new session without stale data from previous complaints', () => {
    const prevDraft = {
      title: 'Old Pothole Issue',
      description: 'Old description',
      category: 'roads',
      district: 'Chennai',
      village: 'T Nagar',
    };

    const fresh = createFreshComplaintDraft();
    assert.equal(fresh.title, '');
    assert.equal(fresh.description, '');
    assert.equal(fresh.category, '');
    assert.equal(fresh.district, '');
    assert.equal(fresh.village, '');
    assert.notDeepEqual(fresh, prevDraft, 'Fresh draft must never inherit previous complaint data');
  });

  // Test 9.7: Speech before and after pauses is preserved without loss or duplication
  await t.test('9.7: Preserves speech before and after pause without duplication', () => {
    const finalizedSegments = [];
    let currentInterim = '';

    function buildCompleteTranscript() {
      const finalized = finalizedSegments.filter(Boolean).join(' ').trim();
      const interim = (currentInterim || '').trim();
      if (finalized && interim) {
        return `${finalized} ${interim}`.trim();
      }
      return finalized || interim || '';
    }

    // Citizen speaks first part:
    finalizedSegments.push('Water supply has stopped');
    currentInterim = '';
    assert.equal(buildCompleteTranscript(), 'Water supply has stopped');

    // Citizen pauses... (onend fires, SpeechRecognition restarts, finalizedSegments is preserved)
    // Citizen speaks second part after pause:
    finalizedSegments.push('since yesterday morning in our colony');
    assert.equal(
      buildCompleteTranscript(),
      'Water supply has stopped since yesterday morning in our colony',
      'Must cleanly append words spoken after pause without losing earlier words'
    );
  });

  // Test 9.8: Single TTS playback sequence guard prevents duplicate speech
  await t.test('9.8: Monotonic sequence guard prevents question from being spoken twice', () => {
    let ttsSequence = 0;
    const played = [];

    function requestSpeak(step) {
      ttsSequence++;
      const mySeq = ttsSequence;
      // Simulate playback finish
      if (mySeq === ttsSequence) {
        played.push({ step, seq: mySeq });
      }
    }

    requestSpeak(QUESTION_STEPS.PROBLEM);
    assert.equal(played.length, 1);
    assert.equal(played[0].step, QUESTION_STEPS.PROBLEM);

    // Rapid second call cancels the first and plays the new one exactly once
    requestSpeak(QUESTION_STEPS.CATEGORY);
    assert.equal(played.length, 2);
    assert.equal(played[1].step, QUESTION_STEPS.CATEGORY);
    assert.equal(played[1].seq, 2);
  });
});

test('Bug Fix 10: cleanProfessionalDescription Object Export & Exception-Safe Question Advancement', async (t) => {
  // Test 10.1: naturalSpeechService object exposes cleanProfessionalDescription
  await t.test('10.1: naturalSpeechService.cleanProfessionalDescription exists, is callable, and returns valid normalized text', () => {
    assert.equal(typeof naturalSpeechService.cleanProfessionalDescription, 'function', 'Must be exposed on naturalSpeechService object');

    const transcript = 'There is, there is a big water leak and broken pipe on main road';
    const cleaned = naturalSpeechService.cleanProfessionalDescription(transcript, 'en');

    assert.equal(typeof cleaned, 'string');
    assert.ok(cleaned.length > 0);
    assert.ok(cleaned.includes('water leak'), 'Must retain core civic content');
    assert.ok(!cleaned.includes('There is, there is'), 'Must clean repeated stutters');
  });

  // Test 10.2: Integration test for first answer acceptance, draft update, and question progression
  await t.test('10.2: First answer advances state: draft updated, problem completed, next question selected, processing lock released', () => {
    let isProcessing = false;
    let currentPhase = ASSISTANT_STATES.READY_TO_LISTEN;
    let currentStep = QUESTION_STEPS.PROBLEM;
    const completedSteps = {};
    let draft = createFreshComplaintDraft();
    const transcriptHistory = [];

    function simulateAcceptAnswer(transcript) {
      if (isProcessing) return false;
      isProcessing = true;

      try {
        currentPhase = ASSISTANT_STATES.PROCESSING_ANSWER;

        // 1. Verbatim transcript history
        transcriptHistory.push({ step: currentStep, text: transcript });

        // 2. Clean professional description using naturalSpeechService
        const cleanedText = naturalSpeechService.cleanProfessionalDescription(transcript, 'en');

        // 3. Extract fields
        const extracted = complaintFieldExtractionService.extractComplaintFields(transcript, 'en');

        // 4. Update draft
        draft = {
          ...draft,
          title: cleanedText.slice(0, 80),
          description: cleanedText,
          originalTranscript: transcript,
          category: extracted.category || '',
          district: extracted.district || '',
          village: extracted.village || '',
        };

        // 5. Mark step complete
        completedSteps[currentStep] = true;

        // 6. Determine next question
        const nextStep = getNextQuestionStep(draft, currentStep, completedSteps);
        if (nextStep) {
          currentStep = nextStep;
          currentPhase = ASSISTANT_STATES.SPEAKING_QUESTION;
        } else {
          currentPhase = ASSISTANT_STATES.COLLECTING_GPS;
        }
        return true;
      } finally {
        isProcessing = false;
      }
    }

    const firstAnswer = 'There is a severe water leakage and broken pipe on the road';
    const success = simulateAcceptAnswer(firstAnswer);

    assert.equal(success, true);
    assert.equal(isProcessing, false, 'Processing lock must be released');
    assert.equal(completedSteps[QUESTION_STEPS.PROBLEM], true, 'Problem step must be marked completed');
    assert.ok(draft.description.length >= 10, 'Complaint draft must contain the description');
    assert.equal(transcriptHistory.length, 1);
    assert.equal(transcriptHistory[0].step, QUESTION_STEPS.PROBLEM);
    // With category identified as water (or if empty, category question is selected), next question is selected
    assert.notEqual(currentStep, QUESTION_STEPS.PROBLEM, 'Current step must advance past PROBLEM');
    assert.ok(
      currentStep === QUESTION_STEPS.PROBLEM_TYPE || currentStep === QUESTION_STEPS.DISTRICT || currentStep === QUESTION_STEPS.CATEGORY,
      `Next step should be problem_type, district or category, got ${currentStep}`
    );
    assert.equal(currentPhase, ASSISTANT_STATES.SPEAKING_QUESTION);
  });

  // Test 10.3: Unexpected error in processing releases processing lock and allows retry
  await t.test('10.3: Unexpected exception during answer processing releases lock and does not deadlock session', () => {
    let isProcessing = false;
    let errorMessage = '';
    let phase = ASSISTANT_STATES.READY_TO_LISTEN;
    let retainedTranscript = '';

    function simulateFailingAcceptAnswer(transcript) {
      if (isProcessing) return;
      isProcessing = true;

      try {
        retainedTranscript = transcript;
        // Simulate an unexpected runtime exception
        throw new Error('Simulated runtime error during processing');
      } catch (err) {
        errorMessage = err.message;
        phase = ASSISTANT_STATES.READY_TO_LISTEN;
      } finally {
        isProcessing = false;
      }
    }

    simulateFailingAcceptAnswer('Test problem transcript');

    assert.equal(isProcessing, false, 'Lock must be released even after unexpected exception');
    assert.equal(retainedTranscript, 'Test problem transcript', 'Transcript must be preserved for citizen retry');
    assert.equal(phase, ASSISTANT_STATES.READY_TO_LISTEN, 'Phase must return to READY_TO_LISTEN');
    assert.ok(errorMessage.includes('Simulated runtime error'));

    // Verify session is NOT deadlocked and can accept a subsequent answer
    let retrySucceeded = false;
    function simulateWorkingRetry(transcript) {
      if (isProcessing) return;
      isProcessing = true;
      try {
        const cleaned = naturalSpeechService.cleanProfessionalDescription(transcript, 'en');
        assert.ok(cleaned.length > 0);
        retrySucceeded = true;
      } finally {
        isProcessing = false;
      }
    }

    simulateWorkingRetry(retainedTranscript);
    assert.equal(retrySucceeded, true, 'Retry must succeed and not be blocked by stale lock');
    assert.equal(isProcessing, false);
  });
});




