/**
 * @file ConversationalVoiceAssistant.jsx
 * @description Redesigned Conversational Voice Assistant for NagarMitra AI.
 *
 * ROOT CAUSES FIXED (from audit):
 * 1. Auto-speak on mount: old code called speakQuestion() inside useEffect([currentStep])
 *    which fired immediately on mount. Fixed by IDLE welcome screen â€” no audio until
 *    the citizen clicks "Start Voice Complaint".
 * 2. Double / echo speech: old speakQuestion() was a useCallback with currentStep in deps,
 *    causing re-creation and double invocation from both useEffect and language-change handler.
 *    Fixed by: (a) a single ttsPlayingRef guard; (b) a stable questionIdRef that prevents
 *    replaying the same question twice; (c) cancelling any active SpeechSynthesis before
 *    starting a new TTS call.
 * 3. Consecutive recording failure: old startListening() was an async function not guarded
 *    against concurrent invocations, and its onstop handler captured stale mimeType via
 *    closure. Fixed by: a per-session sessionIdRef compared in onstop; explicit recorder
 *    cleanup before creating a new one.
 * 4. Question label mismatch: old code used t('assistant.questionProblem','Current Question')
 *    as the status label regardless of step. Fixed by getStepLabel() that maps step â†’ label.
 * 5. Category restriction: extractComplaintFields already produces 'other' id when no
 *    match, which routes to DEPT_GENERAL. No change needed to the schema.
 * 6. Retry reset: old handleRetryAnswer called startListening() which could run while TTS
 *    was still speaking. Fixed by state machine: Retry is only allowed from CONFIRMING_ANSWER
 *    or ERROR states.
 */

import React, { useState, useRef, useCallback, useEffect } from 'react';
import { useLanguage } from '../../context/LanguageContext.jsx';
import { Button } from '../common/Button.jsx';
import { Card } from '../common/Card.jsx';
import { ProblemLocationCard } from './ProblemLocationCard.jsx';
import { sarvamSpeechService } from '../../services/sarvamSpeechService.js';
import { sarvamTtsService } from '../../services/sarvamTtsService.js';
import { naturalSpeechService, cleanProfessionalDescription } from '../../services/naturalSpeechService.js';
import {
  complaintFieldExtractionService,
  CATEGORY_DEFINITIONS,
  getProblemTypesForCategory,
} from '../../services/complaintFieldExtractionService.js';
import { getSupportedRecorderMimeType } from '../../utils/audioUtils.js';
import {
  getDistricts,
  getVillagesForDistrict,
  detectDistrictAndVillageFromGPS,
  LOCATION_SOURCES,
  DISTRICT_MASTER_DATA,
  isValidDistrictVillage,
} from '../../models/locationMaster.js';
import { CATEGORIES } from '../../models/schema.js';
import {
  ASSISTANT_STATES,
  QUESTION_STEPS,
  QUESTION_ORDER,
  formatDuration,
  createFreshComplaintDraft,
  validateComplaintDraft,
  getNextQuestionStep,
  classifyCategoryAnswer,
  QUESTION_STEP_DEFINITIONS,
  VAD_CONFIG,
} from './voiceConstants.js';
import {
  voiceCorrectionService,
  CORRECTION_INTENTS,
  getPreviousQuestionStep,
} from '../../services/voiceCorrectionService.js';
import {
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  RotateCcw,
  Camera,
  Upload,
  Trash2,
  MapPin,
  CheckCircle2,
  AlertCircle,
  Sparkles,
  ArrowRight,
  Edit3,
  X,
  Compass,
  Check,
  RefreshCw,
  Play,
  Globe,
  ChevronRight,
  Search,
  ArrowLeft,
  Lock,
  Shield,
} from 'lucide-react';


// ---------------------------------------------------------------------------
// Gated diagnostic logging for development mode (Requirement I)
// ---------------------------------------------------------------------------
const isDev = Boolean(
  (typeof import.meta !== 'undefined' && import.meta.env?.DEV) ||
  (typeof process !== 'undefined' && process.env?.NODE_ENV !== 'production')
);

function diagLog(tag, details = {}) {
  if (isDev) {
    try {
      const sanitized = {};
      for (const [key, val] of Object.entries(details || {})) {
        if (key === 'transcript' || key === 'finalTranscript' || key === 'fallback' || key === 'text' || key === 'cleanedText') {
          sanitized[key + 'Length'] = typeof val === 'string' ? val.length : 0;
        } else if (key === 'currentDraft' || key === 'updatedDraft') {
          sanitized[key + 'Fields'] = {
            hasDescription: Boolean(val?.description),
            category: val?.category || null,
            district: val?.district || null,
            village: val?.village || null,
          };
        } else if (key === 'apiKey' || key === 'token' || key === 'auth' || key === 'credentials') {
          sanitized[key] = '[REDACTED]';
        } else {
          sanitized[key] = val;
        }
      }
      console.log(`[CVA Diagnostic] [${tag}]`, sanitized);
    } catch (_) {}
  }
}

// ---------------------------------------------------------------------------
// TTS playback guard — module-level so it survives renders
// ---------------------------------------------------------------------------
let _ttsSequence = 0; // incremented on every speak() call; checked in onended to detect stale plays

export const ConversationalVoiceAssistant = ({
  onComplete,
  onCancel,
  initialDraft = {},
  initialLocation = {},
  initialFiles = [],
  disabled = false,
}) => {
  const { currentLanguage, languages, setLanguage, t } = useLanguage();

  // ----- Explicit state machine -----
  const [phase, setPhase] = useState(ASSISTANT_STATES.IDLE);

  // ----- Session generation guard (invalidates all stale async operations) -----
  const sessionGenerationRef = useRef(1);

  // ----- Conversation -----
  const [questionStep, setQuestionStep] = useState(QUESTION_STEPS.PROBLEM);
  const questionStepRef = useRef(QUESTION_STEPS.PROBLEM);
  const [completedSteps, setCompletedSteps] = useState({});
  const completedStepsRef = useRef({});
  const [draft, setDraft] = useState(() => createFreshComplaintDraft(initialDraft));
  const [transcriptHistory, setTranscriptHistory] = useState([]);
  const [currentTranscript, setCurrentTranscript] = useState('');
  const [interimTranscript, setInterimTranscript] = useState('');
  const [isSpeakingNow, setIsSpeakingNow] = useState(false);
  const [isAutoAdvancing, setIsAutoAdvancing] = useState(false);
  const [isEditingTranscript, setIsEditingTranscript] = useState(false);
  const [editBuffer, setEditBuffer] = useState('');
  const [fieldAudios, setFieldAudios] = useState({});

  // ----- GPS & Standardized Location -----
  const [locationMode, setLocationMode] = useState(initialLocation.mode || LOCATION_SOURCES.GPS);
  const [coords, setCoords] = useState(initialLocation.coords || null);
  const [standardizedLocation, setStandardizedLocation] = useState(
    initialLocation.standardizedLocation || null
  );
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsError, setGpsError] = useState('');
  const [issueLocationConfirmed, setIssueLocationConfirmed] = useState(
    Boolean(initialLocation.issueLocationConfirmed)
  );

  // ----- Photos -----
  const [photos, setPhotos] = useState(initialFiles || []);
  const [photoError, setPhotoError] = useState('');
  const [isAttachingPhoto, setIsAttachingPhoto] = useState(false);
  const [isVoiceCommandListening, setIsVoiceCommandListening] = useState(false);
  const voiceCommandLiveSessionRef = useRef(null);
  const voiceCommandStreamRef = useRef(null);

  // ----- Error -----
  const [errorMessage, setErrorMessage] = useState('');
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  // ----- Searchable Selectors & Location Hierarchy (Phase 2) -----
  const [districtFilter, setDistrictFilter] = useState('');
  const [villageFilter, setVillageFilter] = useState('');
  const [ambiguousVillages, setAmbiguousVillages] = useState([]);
  const [mismatchWarning, setMismatchWarning] = useState(null);
  const [gpsClarification, setGpsClarification] = useState(null);
  const locationAsyncSeqRef = useRef(0);

  // ----- Location Voice Search State -----
  const [isLocVoiceSearching, setIsLocVoiceSearching] = useState(false);
  const [locSearchTarget, setLocSearchTarget] = useState(null); // 'district' | 'village'
  const [locVoiceProcessing, setLocVoiceProcessing] = useState(false);
  const locSearchSessionRef = useRef(0);
  const locSearchRecorderRef = useRef(null);
  const locSearchStreamRef = useRef(null);
  const locSearchLiveSessionRef = useRef(null);

  // ----- Phase 3: Voice-Based Corrections -----
  const [activeCorrectionField, setActiveCorrectionField] = useState(null);
  const [isResetConfirmOpen, setIsResetConfirmOpen] = useState(false);

  // ----- Refs -----
  const draftRef = useRef(draft);
  const finalizedSegmentsRef = useRef('');
  const interimSegmentRef = useRef('');
  const fullSessionTranscriptRef = useRef('');
  const isProcessingAnswerRef = useRef(false);

  const mediaStreamRef = useRef(null);
  const mediaRecorderRef = useRef(null);
  const audioChunksRef = useRef([]);
  const recordingTimerRef = useRef(null);
  const recordingSessionRef = useRef(0); // incremented per recording session; guards onstop handler
  const ttsSequenceRef = useRef(0);      // guards against stale TTS onended callbacks
  const photoInputRef = useRef(null);
  const cameraInputRef = useRef(null);
  const silenceDetectorRef = useRef(null);
  const liveSpeechSessionRef = useRef(null);
  const autoAdvanceTimerRef = useRef(null);
  const handleAcceptAnswerRef = useRef(null);
  const finishConversationRef = useRef(null);

  const districts = getDistricts();
  const availableVillages = draft.district ? getVillagesForDistrict(draft.district) : [];

  const getCategoryDisplayName = useCallback((catId) => {
    const cat = Object.values(CATEGORIES).find((c) => c.id === catId);
    return cat ? cat.name : catId || '';
  }, []);

  // ---------------------------------------------------------------------------
  // Cleanup: stop everything when the component unmounts
  // ---------------------------------------------------------------------------
  useEffect(() => {
    return () => {
      sarvamTtsService.stop();
      _ttsSequence++;
      ttsSequenceRef.current = _ttsSequence;
      if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
      if (autoAdvanceTimerRef.current) clearTimeout(autoAdvanceTimerRef.current);
      if (silenceDetectorRef.current) {
        try { silenceDetectorRef.current.stop(); } catch (_) {}
        silenceDetectorRef.current = null;
      }
      if (liveSpeechSessionRef.current) {
        try { liveSpeechSessionRef.current.stop(); } catch (_) {}
        liveSpeechSessionRef.current = null;
      }
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try { mediaRecorderRef.current.stop(); } catch (_) {}
      }
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((t) => t.stop());
        mediaStreamRef.current = null;
      }
      if (locSearchStreamRef.current) {
        try { locSearchStreamRef.current.getTracks().forEach((t) => t.stop()); } catch (_) {}
        locSearchStreamRef.current = null;
      }
      if (locSearchRecorderRef.current && locSearchRecorderRef.current.state !== 'inactive') {
        try { locSearchRecorderRef.current.stop(); } catch (_) {}
        locSearchRecorderRef.current = null;
      }
      if (locSearchLiveSessionRef.current) {
        try { locSearchLiveSessionRef.current.stop(); } catch (_) {}
        locSearchLiveSessionRef.current = null;
      }
      if (voiceCommandLiveSessionRef.current) {
        try { voiceCommandLiveSessionRef.current.stop(); } catch (_) {}
        voiceCommandLiveSessionRef.current = null;
      }
      if (voiceCommandStreamRef.current) {
        try { voiceCommandStreamRef.current.getTracks().forEach((t) => t.stop()); } catch (_) {}
        voiceCommandStreamRef.current = null;
      }
    };
  }, []);

  // ---------------------------------------------------------------------------
  // Question text map
  // ---------------------------------------------------------------------------
  const getQuestionText = useCallback(
    (step) => {
      switch (step) {
        case QUESTION_STEPS.PROBLEM:
          return t('assistant.questionProblem', 'What problem are you facing?');
        case QUESTION_STEPS.CATEGORY:
          return draftRef.current?.category && draftRef.current.category !== 'other'
            ? t('assistant.questionCategoryConfirm', `We detected this may be a ${getCategoryDisplayName(draftRef.current.category)} issue. Please confirm or choose below.`, { category: getCategoryDisplayName(draftRef.current.category) })
            : t('assistant.questionCategory', 'What type of issue is this, such as roads, water, drainage, streetlights, or garbage?');
        case QUESTION_STEPS.PROBLEM_TYPE:
          return t('assistant.questionProblemType', 'What type of problem is it?');
        case QUESTION_STEPS.DURATION:
          return t('assistant.questionDuration', 'How long has this problem been happening?');
        case QUESTION_STEPS.DISTRICT:
          return t('assistant.questionDistrict', 'Which district is the problem in?');
        case QUESTION_STEPS.VILLAGE:
          return t('assistant.questionVillage', 'Which village or locality is the problem in?');
        case QUESTION_STEPS.DETAIL:
          return t('assistant.questionDetail', 'Can you describe the problem in more detail?');
        case QUESTION_STEPS.LANDMARK:
          return t('assistant.questionLandmark', 'Is there a nearby landmark or street name?');
        case QUESTION_STEPS.VISIBILITY:
          return t('assistant.questionVisibility', 'Who should be able to see this complaint?');
        default:
          return '';
      }
    },
    [t, getCategoryDisplayName]
  );

  /**
   * Returns a short human-readable label for the current question step.
   * This is always synchronised with questionStep so the heading never
   * disagrees with the actual question being asked.
   */
  const getStepLabel = useCallback(
    (step) => {
      switch (step) {
        case QUESTION_STEPS.PROBLEM:      return t('assistant.labelProblem', 'Problem Description');
        case QUESTION_STEPS.CATEGORY:     return t('assistant.labelCategory', 'Category');
        case QUESTION_STEPS.PROBLEM_TYPE: return t('assistant.labelProblemType', 'Problem Type');
        case QUESTION_STEPS.DURATION:     return t('assistant.labelDuration', 'Problem Duration');
        case QUESTION_STEPS.DISTRICT:     return t('assistant.labelDistrict', 'District');
        case QUESTION_STEPS.VILLAGE:      return t('assistant.labelVillage', 'Village / Locality');
        case QUESTION_STEPS.DETAIL:       return t('assistant.labelDetail', 'More Details');
        case QUESTION_STEPS.LANDMARK:     return t('assistant.labelLandmark', 'Landmark');
        case QUESTION_STEPS.VISIBILITY:   return t('assistant.labelVisibility', 'Complaint Visibility');
        default:                          return t('assistant.labelQuestion', 'Question');
      }
    },
    [t]
  );

  // ---------------------------------------------------------------------------
  // TTS Playback — centralised, single-instance, with sequence guard and watchdog
  // ---------------------------------------------------------------------------
  const speakText = useCallback(async (text) => {
    if (!text || !text.trim()) return false;

    // Increment sequence; cancel any in-flight TTS
    _ttsSequence++;
    const mySeq = _ttsSequence;
    ttsSequenceRef.current = mySeq;
    sarvamTtsService.stop();

    diagLog('TTS_STARTED', { seq: mySeq, length: text.length });

    try {
      const ttsPromise = sarvamTtsService.speak(text, currentLanguage);
      const watchdogPromise = new Promise((resolve) =>
        setTimeout(() => resolve({ success: true, watchdog: true }), 7000)
      );
      await Promise.race([ttsPromise, watchdogPromise]);
    } catch (err) {
      diagLog('DIAGNOSTIC_ERROR', { source: 'TTS', message: err.message });
      console.warn('[CVA TTS] Error:', err.message);
    }

    diagLog('TTS_COMPLETED', { seq: mySeq, stillCurrent: mySeq === ttsSequenceRef.current });
    // Only advance if this speak() call is still the current one
    return mySeq === ttsSequenceRef.current;
  }, [currentLanguage]);

  // ---------------------------------------------------------------------------
  // Speak a new question (transition from PROCESSING_ANSWER → SPEAKING_QUESTION)
  // ---------------------------------------------------------------------------
  const askQuestion = useCallback(async (step) => {
    const mySessionGen = sessionGenerationRef.current;
    diagLog('CURRENT_QUESTION_STEP', { step, sessionGen: mySessionGen });

    questionStepRef.current = step;
    setQuestionStep(step);
    setPhase(ASSISTANT_STATES.SPEAKING_QUESTION);
    setCurrentTranscript('');
    setInterimTranscript('');
    setIsEditingTranscript(false);
    setErrorMessage('');
    setDistrictFilter('');
    setVillageFilter('');

    const text = getQuestionText(step);
    diagLog('QUESTION_DISPLAYED', { step });

    const stillCurrent = await speakText(text);
    diagLog('QUESTION_DISPLAY_COMPLETED', { step, stillCurrent, currentSessionGen: sessionGenerationRef.current });

    if (stillCurrent && sessionGenerationRef.current === mySessionGen) {
      setPhase(ASSISTANT_STATES.READY_TO_LISTEN);
    }
  }, [getQuestionText, speakText]);

  // ---------------------------------------------------------------------------
  // Start the conversation (called when citizen clicks "Start Voice Complaint")
  // ---------------------------------------------------------------------------
  const handleStartConversation = useCallback(async () => {
    if (phase !== ASSISTANT_STATES.IDLE) return;

    diagLog('CONVERSATION_START', { language: currentLanguage });

    // Invalidate stale async operations from prior complaints
    sessionGenerationRef.current++;
    recordingSessionRef.current++;
    sarvamTtsService.stop();
    _ttsSequence++;
    ttsSequenceRef.current = _ttsSequence;

    // Reset all complaint-specific state for a fresh complaint
    const freshDraft = createFreshComplaintDraft();
    draftRef.current = freshDraft;
    setDraft(freshDraft);
    completedStepsRef.current = {};
    setCompletedSteps({});
    setTranscriptHistory([]);
    setCurrentTranscript('');
    setInterimTranscript('');
    finalizedSegmentsRef.current = '';
    interimSegmentRef.current = '';
    fullSessionTranscriptRef.current = '';
    isProcessingAnswerRef.current = false;
    setFieldAudios({});
    setPhotos([]);
    setCoords(null);
    setIssueLocationConfirmed(false);
    setErrorMessage('');
    setIsAutoAdvancing(false);
    if (autoAdvanceTimerRef.current) {
      clearTimeout(autoAdvanceTimerRef.current);
      autoAdvanceTimerRef.current = null;
    }

    askQuestion(QUESTION_STEPS.PROBLEM);
  }, [phase, currentLanguage, askQuestion]);

  // ---------------------------------------------------------------------------
  // Microphone recording controls & lifecycle (VAD & Live Preview)
  // ---------------------------------------------------------------------------
  const stopRecording = useCallback(() => {
    if (recordingTimerRef.current) {
      clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = null;
    }
    if (silenceDetectorRef.current) {
      try { silenceDetectorRef.current.stop(); } catch (_) {}
      silenceDetectorRef.current = null;
    }
    // Instantly snapshot accumulated transcript so pause/end never loses speech
    if (liveSpeechSessionRef.current) {
      try {
        const accum = liveSpeechSessionRef.current.getAccumulatedTranscript();
        if (accum && accum.trim()) {
          fullSessionTranscriptRef.current = accum.trim();
        }
      } catch (_) {}
    }
    setIsSpeakingNow(false);
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
      try {
        if (typeof mediaRecorderRef.current.requestData === 'function') {
          mediaRecorderRef.current.requestData();
        }
      } catch (_) {}
      try {
        mediaRecorderRef.current.stop();
      } catch (_) {}
    }
  }, []);

  const determineNextQuestion = useCallback(
    (currentDraft, justDoneStep) => {
      setActiveCorrectionField(null);
      if (justDoneStep) {
        completedStepsRef.current[justDoneStep] = true;
        setCompletedSteps((prev) => ({ ...prev, [justDoneStep]: true }));
      }

      const nextStep = getNextQuestionStep(currentDraft, justDoneStep, completedStepsRef.current);
      diagLog('NEXT_STEP_SELECTED', {
        nextStep,
        justDoneStep,
        completed: Object.keys(completedStepsRef.current).filter((k) => completedStepsRef.current[k]),
      });

      if (nextStep) {
        askQuestion(nextStep);
      } else {
        // Enforce required-field schema before proceeding to location
        const validation = validateComplaintDraft(currentDraft);
        if (!validation.isValid) {
          const stepMap = {
            description: QUESTION_STEPS.PROBLEM,
            category: QUESTION_STEPS.CATEGORY,
            district: QUESTION_STEPS.DISTRICT,
            village: QUESTION_STEPS.VILLAGE,
          };
          const orderedRequired = ['description', 'category', 'district', 'village'];
          const firstMissing = orderedRequired.find((f) => validation.missingFields.includes(f)) || validation.missingFields[0];
          diagLog('MISSING_MANDATORY_FIELD', { firstMissing });
          const missingStep = stepMap[firstMissing] || QUESTION_STEPS.PROBLEM;
          if (!completedStepsRef.current[missingStep]) {
            askQuestion(missingStep);
            return;
          }
        }
        // Conversational Intake: Location Confirmation (GPS or manual selection)
        if (!issueLocationConfirmed && !completedStepsRef.current['gps_collected']) {
          diagLog('PROCEED_TO_LOCATION_CONFIRMATION');
          setPhase(ASSISTANT_STATES.COLLECTING_GPS);
          speakText(t('assistant.questionGps', 'May we use your current location to help identify the problem area?'));
          return;
        }

        // Conversational Intake: Optional Photo Attachment
        if (!completedStepsRef.current['photo_collected']) {
          diagLog('PROCEED_TO_PHOTO_ATTACHMENT');
          setPhase(ASSISTANT_STATES.COLLECTING_PHOTO);
          speakText(t('assistant.questionPhoto', 'Would you like to attach a photograph of the reported civic problem?'));
          return;
        }

        diagLog('ALL_QUESTIONS_SATISFIED_PROCEED_TO_REVIEW');
        if (finishConversationRef.current) {
          finishConversationRef.current(currentDraft);
        }
      }
    },
    [askQuestion, issueLocationConfirmed, speakText, t]
  );

  const startRecording = useCallback(async () => {
    if (phase !== ASSISTANT_STATES.READY_TO_LISTEN && phase !== ASSISTANT_STATES.ERROR) return;

    diagLog('RECORDING_STARTED', { step: questionStepRef.current || questionStep });

    // Stop any residual TTS first
    sarvamTtsService.stop();
    _ttsSequence++;
    ttsSequenceRef.current = _ttsSequence;

    setPhase(ASSISTANT_STATES.REQUESTING_MIC);
    setErrorMessage('');
    setInterimTranscript('');
    setIsSpeakingNow(false);
    setIsAutoAdvancing(false);
    if (autoAdvanceTimerRef.current) {
      clearTimeout(autoAdvanceTimerRef.current);
      autoAdvanceTimerRef.current = null;
    }

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia
    ) {
      setErrorMessage(t('voice.browserNotSupported', 'Audio recording is not supported in this browser.'));
      setPhase(ASSISTANT_STATES.ERROR);
      return;
    }

    // Clean up any previous active recorder and stream before requesting mic
    if (mediaRecorderRef.current) {
      try {
        mediaRecorderRef.current.ondataavailable = null;
        mediaRecorderRef.current.onstop = null;
        mediaRecorderRef.current.onerror = null;
        if (mediaRecorderRef.current.state !== 'inactive') {
          mediaRecorderRef.current.stop();
        }
      } catch (_) {}
      mediaRecorderRef.current = null;
    }
    if (mediaStreamRef.current) {
      try {
        mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      } catch (_) {}
      mediaStreamRef.current = null;
    }

    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (err) {
      const isDenied = err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError';
      const isUnavailable = err.name === 'NotFoundError' || err.name === 'DevicesNotFoundError';
      setErrorMessage(
        isDenied
          ? t('voice.permissionDenied', 'Microphone access was denied. Please allow microphone permission and try again.')
          : isUnavailable
          ? t('voice.micUnavailable', 'No microphone found. Please connect a microphone and try again.')
          : err.message || t('review.voiceFailed', 'Could not access microphone.')
      );
      setPhase(ASSISTANT_STATES.ERROR);
      return;
    }

    // Increment session ID — guards this session from late callbacks of previous sessions
    recordingSessionRef.current++;
    const mySession = recordingSessionRef.current;
    mediaStreamRef.current = stream;

    // Local chunks buffer scoped strictly to this recording session
    const sessionChunks = [];

    const recorderMimeType = getSupportedRecorderMimeType();
    let recorder;
    try {
      recorder = recorderMimeType
        ? new window.MediaRecorder(stream, { mimeType: recorderMimeType })
        : new window.MediaRecorder(stream);
    } catch (createErr) {
      console.warn('[CVA] Failed to create MediaRecorder with mimeType, trying default:', createErr);
      try {
        recorder = new window.MediaRecorder(stream);
      } catch (err2) {
        setErrorMessage(t('review.voiceFailed', 'Could not initialize audio recorder.'));
        setPhase(ASSISTANT_STATES.ERROR);
        return;
      }
    }

    mediaRecorderRef.current = recorder;

    // Setup real-time live browser speech preview with 3-tier accumulator
    finalizedSegmentsRef.current = '';
    interimSegmentRef.current = '';
    fullSessionTranscriptRef.current = '';
    isProcessingAnswerRef.current = false;

    liveSpeechSessionRef.current = naturalSpeechService.createLiveBrowserSpeechSession({
      language: currentLanguage,
      onSpeechActivity: () => {
        if (recordingSessionRef.current === mySession && silenceDetectorRef.current) {
          silenceDetectorRef.current.notifySpeechActivity();
        }
      },
      onTranscriptUpdate: ({ finalizedText, interimText, completeTranscript }) => {
        if (recordingSessionRef.current === mySession) {
          finalizedSegmentsRef.current = finalizedText;
          interimSegmentRef.current = interimText;
          fullSessionTranscriptRef.current = completeTranscript;
          // Set interim transcript to complete accumulated text for live preview UI
          setInterimTranscript(completeTranscript);
          if (silenceDetectorRef.current) {
            silenceDetectorRef.current.notifySpeechActivity();
          }
        }
      },
      onInterimResult: (txt, fullText) => {
        if (recordingSessionRef.current === mySession) {
          fullSessionTranscriptRef.current = fullText || txt;
          setInterimTranscript(fullText || txt);
          if (silenceDetectorRef.current) {
            silenceDetectorRef.current.notifySpeechActivity();
          }
        }
      },
      onFinalResult: (newChunk, fullText, allFinalized) => {
        if (recordingSessionRef.current === mySession) {
          finalizedSegmentsRef.current = allFinalized;
          fullSessionTranscriptRef.current = fullText || allFinalized;
          setInterimTranscript(fullText || allFinalized);
          if (silenceDetectorRef.current) {
            silenceDetectorRef.current.notifySpeechActivity();
          }
        }
      },
    });

    // Setup cross-browser Voice Activity / Silence Detector (VAD)
    silenceDetectorRef.current = naturalSpeechService.createSilenceDetector(stream, {
      silenceThresholdMs: VAD_CONFIG.silenceThresholdMs,
      minSpeechDurationMs: VAD_CONFIG.minSpeechDurationMs,
      volumeThreshold: VAD_CONFIG.volumeThreshold,
      onSpeechStart: () => {
        if (recordingSessionRef.current === mySession) {
          setIsSpeakingNow(true);
        }
      },
      onSilenceDetected: () => {
        if (recordingSessionRef.current === mySession) {
          stopRecording();
        }
      },
    });

    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) {
        sessionChunks.push(e.data);
      }
    };

    recorder.onerror = (e) => {
      console.warn('[CVA MediaRecorder] Error:', e.error || e);
      if (recordingSessionRef.current === mySession) {
        setErrorMessage(t('review.voiceFailed', 'Audio recording encountered an error.'));
        setPhase(ASSISTANT_STATES.ERROR);
      }
    };

    recorder.onstop = async () => {
      // Guard: if a newer session started or cancelled, discard this result
      if (recordingSessionRef.current !== mySession) return;

      const activeStep = questionStepRef.current || questionStep;
      diagLog('RECORDING_STOPPED', { mySession, step: activeStep });

      // Clean up detector
      if (silenceDetectorRef.current) {
        try { silenceDetectorRef.current.stop(); } catch (_) {}
        silenceDetectorRef.current = null;
      }

      // Snapshot the accumulated live session transcript before stopping session
      let liveSessionTranscript = '';
      if (liveSpeechSessionRef.current) {
        liveSessionTranscript =
          (liveSpeechSessionRef.current.getAccumulatedTranscript() || fullSessionTranscriptRef.current || '').trim();
        try { liveSpeechSessionRef.current.stop(); } catch (_) {}
        liveSpeechSessionRef.current = null;
      } else {
        liveSessionTranscript = (fullSessionTranscriptRef.current || '').trim();
      }

      setIsSpeakingNow(false);

      // Release mic immediately
      if (mediaStreamRef.current) {
        try {
          mediaStreamRef.current.getTracks().forEach((t) => t.stop());
        } catch (_) {}
        mediaStreamRef.current = null;
      }

      const totalBytes = sessionChunks.reduce((acc, c) => acc + (c.size || 0), 0);
      if (sessionChunks.length === 0 || totalBytes === 0) {
        if (!liveSessionTranscript) {
          diagLog('DIAGNOSTIC_TIMEOUT', { reason: 'EMPTY_AUDIO_CHUNKS' });
          setErrorMessage(t('review.noSpeechDetected', 'No speech detected. Please tap the microphone to try again or type your answer.'));
          setPhase(ASSISTANT_STATES.READY_TO_LISTEN);
          return;
        }
      }

      const blobType = recorder.mimeType || recorderMimeType || 'audio/webm';
      const blob = new Blob(sessionChunks, { type: blobType });

      if (blob.size < 200 && !liveSessionTranscript) {
        diagLog('DIAGNOSTIC_TIMEOUT', { reason: 'AUDIO_TOO_SHORT' });
        setErrorMessage(t('review.noSpeechDetected', 'Recording too short. Please speak into the microphone and try again.'));
        setPhase(ASSISTANT_STATES.READY_TO_LISTEN);
        return;
      }

      const url = URL.createObjectURL(blob);
      setPhase(ASSISTANT_STATES.TRANSCRIBING);

      try {
        let finalTranscript = '';
        let transcribeSuccess = false;

        // Fast STT with 2500ms timeout; immediately falls back to liveSessionTranscript
        const res = await sarvamSpeechService.transcribeAudio(blob, currentLanguage, { timeoutMs: 2500 });

        if (recordingSessionRef.current !== mySession) return; // cancelled during transcription

        if (res.success && res.transcript && res.transcript.trim()) {
          finalTranscript = res.transcript.trim();
          transcribeSuccess = true;
          diagLog('STT_RESPONSE_SUCCESS', { length: finalTranscript.length });
        } else if (liveSessionTranscript) {
          // Instant fallback to accumulated browser speech transcript
          finalTranscript = liveSessionTranscript;
          transcribeSuccess = true;
          diagLog('STT_FALLBACK_TO_BROWSER_TRANSCRIPT', { length: finalTranscript.length });
        }

        if (transcribeSuccess && finalTranscript) {
          setCurrentTranscript(finalTranscript);
          setInterimTranscript('');
          diagLog('TRANSCRIPT_RECEIVED', { length: finalTranscript.length, step: activeStep });

          // Store audio for replay
          setFieldAudios((prev) => ({
            ...prev,
            [activeStep]: { blob, url, duration: 0 },
          }));

          // Automatically process and advance to the next question
          handleAcceptAnswer(finalTranscript, null, activeStep);
        } else if (liveSessionTranscript) {
          // Guaranteed fallback: accept accumulated speech
          setCurrentTranscript(liveSessionTranscript);
          setInterimTranscript('');
          diagLog('TRANSCRIPT_RECEIVED', { length: liveSessionTranscript.length, step: activeStep, via: 'accumulator' });
          handleAcceptAnswer(liveSessionTranscript, null, activeStep);
        } else {
          let msg = res.message;
          if (!msg || res.error === 'API_ERROR' || res.error === 'SERVER_ERROR' || res.error === 'NETWORK_ERROR') {
            msg = t('review.noSpeechDetected', 'No speech was detected. Please tap the microphone to try again or type your answer.');
          } else if (res.error === 'EMPTY_AUDIO' || res.error === 'EMPTY_TRANSCRIPT') {
            msg = t('review.noSpeechDetected', 'No speech was recognized. Please speak clearly and try again.');
          }

          diagLog('TRANSCRIPTION_EMPTY_OR_FAILED', { error: res?.error });
          setCurrentTranscript('');
          setInterimTranscript('');
          setIsAutoAdvancing(false);
          setErrorMessage(msg);
          // Return to READY_TO_LISTEN with retry button active instead of blocking
          setPhase(ASSISTANT_STATES.READY_TO_LISTEN);
        }
      } catch (err) {
        if (recordingSessionRef.current !== mySession) return;
        diagLog('TRANSCRIPTION_EXCEPTION', { error: err.name || 'Error' });
        if (liveSessionTranscript) {
          setCurrentTranscript(liveSessionTranscript);
          setInterimTranscript('');
          diagLog('TRANSCRIPT_RECEIVED', { length: liveSessionTranscript.length, step: activeStep, via: 'exception_fallback' });
          handleAcceptAnswer(liveSessionTranscript, null, activeStep);
        } else {
          setCurrentTranscript('');
          setInterimTranscript('');
          setIsAutoAdvancing(false);
          setErrorMessage(t('review.noSpeechDetected', 'No speech was detected. Please tap the microphone to try again or type your answer.'));
          setPhase(ASSISTANT_STATES.READY_TO_LISTEN);
        }
      }
    };

    recorder.start(200); // timeslice 200ms
    setElapsedSeconds(0);
    setPhase(ASSISTANT_STATES.RECORDING);

    if (recordingTimerRef.current) {
      clearInterval(recordingTimerRef.current);
    }
    recordingTimerRef.current = setInterval(() => {
      setElapsedSeconds((prev) => {
        if (prev >= 60) {
          stopRecording();
          return 60;
        }
        return prev + 1;
      });
    }, 1000);
  }, [phase, questionStep, currentLanguage, t, stopRecording, transcriptHistory]);

  // ---------------------------------------------------------------------------
  // Phase 3: Voice-Based Corrections, Back Navigation & Restart
  // ---------------------------------------------------------------------------
  const handleRepeatQuestion = useCallback(async () => {
    setErrorMessage('');
    if (phase === ASSISTANT_STATES.COLLECTING_GPS) {
      await speakText(t('assistant.questionGps', 'May we use your current location to help identify the problem area?'));
      return;
    }
    if (phase === ASSISTANT_STATES.COLLECTING_PHOTO) {
      await speakText(t('assistant.questionPhoto', 'Would you like to attach a photograph of the reported civic problem?'));
      return;
    }
    setPhase(ASSISTANT_STATES.SPEAKING_QUESTION);
    const activeStep = questionStepRef.current || questionStep;
    const text = getQuestionText(activeStep);
    const stillCurrent = await speakText(text);
    if (stillCurrent) setPhase(ASSISTANT_STATES.READY_TO_LISTEN);
  }, [phase, questionStep, getQuestionText, speakText, t]);

  const handleGoBack = useCallback(() => {
    sarvamTtsService.stop();
    _ttsSequence++;
    ttsSequenceRef.current = _ttsSequence;
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
      stopRecording();
    }
    if (phase === ASSISTANT_STATES.COLLECTING_PHOTO) {
      setPhase(ASSISTANT_STATES.COLLECTING_GPS);
      speakText(t('assistant.questionGps', 'May we use your current location to help identify the problem area?'));
      return;
    }
    if (phase === ASSISTANT_STATES.COLLECTING_GPS) {
      const lastStep = QUESTION_ORDER[QUESTION_ORDER.length - 1] || QUESTION_STEPS.VISIBILITY;
      askQuestion(lastStep);
      return;
    }
    const currentStep = questionStepRef.current || questionStep;
    const prevStep = getPreviousQuestionStep(currentStep);
    if (prevStep) {
      setErrorMessage('');
      setAmbiguousVillages([]);
      setMismatchWarning(null);
      setGpsClarification(null);
      askQuestion(prevStep);
    }
  }, [phase, questionStep, stopRecording, askQuestion, speakText, t]);

  const handleRequestRestart = useCallback(() => {
    sarvamTtsService.stop();
    _ttsSequence++;
    ttsSequenceRef.current = _ttsSequence;
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
      stopRecording();
    }
    setIsResetConfirmOpen(true);
    speakText(t('voice.confirmResetMessage', 'Are you sure you want to start over? All your entered details will be cleared.'));
  }, [stopRecording, speakText, t]);

  const handleConfirmRestart = useCallback(() => {
    setIsResetConfirmOpen(false);
    sarvamTtsService.stop();
    _ttsSequence++;
    ttsSequenceRef.current = _ttsSequence;
    locationAsyncSeqRef.current++;

    const freshDraft = createFreshComplaintDraft();
    draftRef.current = freshDraft;
    setDraft(freshDraft);

    completedStepsRef.current = {};
    setCompletedSteps({});
    setTranscriptHistory([]);
    setCurrentTranscript('');
    setInterimTranscript('');
    setActiveCorrectionField(null);
    setAmbiguousVillages([]);
    setMismatchWarning(null);
    setGpsClarification(null);
    setPhotos([]);
    setErrorMessage('');

    askQuestion(QUESTION_STEPS.PROBLEM);
  }, [askQuestion]);

  const handleCancelRestart = useCallback(() => {
    setIsResetConfirmOpen(false);
    setPhase(ASSISTANT_STATES.READY_TO_LISTEN);
  }, []);

  // ---------------------------------------------------------------------------
  // Answer acceptance & field synchronization (supports contextual merge & corrections)
  // ---------------------------------------------------------------------------
  const handleAcceptAnswer = useCallback((overrideTranscript = null, contextualFields = null, stepOverride = null) => {
    if (autoAdvanceTimerRef.current) {
      clearTimeout(autoAdvanceTimerRef.current);
      autoAdvanceTimerRef.current = null;
    }
    setIsAutoAdvancing(false);

    const activeStep = stepOverride || questionStepRef.current || questionStep;
    const cleanOverride = typeof overrideTranscript === 'string' ? overrideTranscript.trim() : null;
    const transcript = cleanOverride !== null
      ? cleanOverride
      : (isEditingTranscript ? editBuffer.trim() : currentTranscript.trim());
    if (!transcript) return;

    if (isProcessingAnswerRef.current) return;
    isProcessingAnswerRef.current = true;

    try {
      setPhase(ASSISTANT_STATES.PROCESSING_ANSWER);
      setIsEditingTranscript(false);

      // --- PHASE 3: CORRECTION INTENT INTERCEPTION ---
      const isButtonSelection = contextualFields && Object.keys(contextualFields).length > 0;
      if (!isButtonSelection) {
        const correction = voiceCorrectionService.detectVoiceCorrection(transcript, currentLanguage, {
          currentDraft: draftRef.current,
          activeStep,
        });

        if (correction.isCorrection) {
          diagLog('VOICE_CORRECTION_DETECTED', { correction, transcript });

          if (correction.intent === CORRECTION_INTENTS.START_AGAIN) {
            handleRequestRestart();
            return;
          }

          if (correction.intent === CORRECTION_INTENTS.GO_BACK) {
            handleGoBack();
            return;
          }

          if (correction.intent === CORRECTION_INTENTS.REPEAT_QUESTION) {
            handleRepeatQuestion();
            return;
          }

          if (correction.intent === CORRECTION_INTENTS.AMBIGUOUS_CORRECTION) {
            const msg = t(
              'voice.clarifyCorrectionTarget',
              'Which detail would you like to change? You can say District, Village, Category, Problem Type, Duration, or Landmark.'
            );
            setErrorMessage(msg);
            speakText(msg);
            setPhase(ASSISTANT_STATES.READY_TO_LISTEN);
            return;
          }

          if (correction.intent === CORRECTION_INTENTS.VALUE_CORRECTION) {
            if (correction.targetField === 'problemDuration' && correction.directValue) {
              draftRef.current.problemDuration = correction.directValue;
              draftRef.current.originalTranscript = `${draftRef.current.originalTranscript} ${transcript}`.trim();
              setDraft({ ...draftRef.current });
              completedStepsRef.current[QUESTION_STEPS.DURATION] = true;
              setCompletedSteps((prev) => ({ ...prev, [QUESTION_STEPS.DURATION]: true }));
              setActiveCorrectionField(null);
              determineNextQuestion(draftRef.current, activeStep);
              return;
            }

            if (correction.targetField === 'description' && correction.valueCorrectionType === 'append' && correction.appendSnippet) {
              draftRef.current.description = `${draftRef.current.description} ${correction.appendSnippet}`.trim();
              draftRef.current.originalTranscript = `${draftRef.current.originalTranscript} ${transcript}`.trim();
              setDraft({ ...draftRef.current });
              setActiveCorrectionField(null);
              determineNextQuestion(draftRef.current, activeStep);
              return;
            }

            if (correction.targetField === 'district' && correction.directValue) {
              handleSelectOption('district', correction.directValue);
              return;
            }

            if (correction.targetField === 'village' && correction.directValue) {
              handleSelectOption('village', correction.directValue);
              return;
            }
          }

          if (correction.targetStep) {
            setActiveCorrectionField(correction.targetField);
            askQuestion(correction.targetStep);
            return;
          }
        }
      }

      // 1. Verbatim recognized transcript preserved and deduplicated by activeStep
      setTranscriptHistory((prev) => {
        const filtered = prev.filter((item) => item.step !== activeStep);
        return [...filtered, { step: activeStep, text: transcript }];
      });

      // 2. Clean professional description: remove repeated stutter words, fillers, and code-mixed noise
      const cleanFn = typeof naturalSpeechService?.cleanProfessionalDescription === 'function'
        ? naturalSpeechService.cleanProfessionalDescription
        : (typeof cleanProfessionalDescription === 'function' ? cleanProfessionalDescription : (txt) => txt);
      const cleanedText = cleanFn(transcript, currentLanguage);

      // 3. Extract structured fields with contextual language understanding
      const extracted = complaintFieldExtractionService.extractComplaintFields(transcript, currentLanguage);
      const extra = contextualFields || {};

      diagLog('EXTRACTED_FIELDS', { transcript, cleanedText, extracted, extra, activeStep });

      // 4. Resolve category without blind guessing or infinite loops
      let resolvedCategory = draftRef.current.category;
      if (activeStep === QUESTION_STEPS.CATEGORY) {
        if (extra.category && extra.category !== 'other_pending') {
          resolvedCategory = extra.category;
        } else {
          const classified = classifyCategoryAnswer(transcript, currentLanguage, draftRef.current);
          if (classified.category) {
            resolvedCategory = classified.category;
          } else if (extra.category && extra.category !== 'other') {
            resolvedCategory = extra.category;
          } else if (extracted.category && extracted.category !== 'other') {
            resolvedCategory = extracted.category;
          } else if (!resolvedCategory) {
            resolvedCategory = 'other';
          }
        }
      } else if (extra.category) {
        resolvedCategory = extra.category;
      } else if (!resolvedCategory) {
        // AI category classification from initial problem description
        const classified = classifyCategoryAnswer(transcript, currentLanguage, draftRef.current);
        if (classified.category && classified.confidence >= 0.50 && classified.category !== 'other') {
          resolvedCategory = classified.category;
        } else if (extra.category && extra.category !== 'other') {
          resolvedCategory = extra.category;
        } else if (extracted.category && extracted.category !== 'other') {
          resolvedCategory = extracted.category;
        } else if (classified.category) {
          resolvedCategory = classified.category;
        }
      }

      // 5. Resolve problem type from schema or answer
      let resolvedProblemType = draftRef.current.problemType;
      if (activeStep === QUESTION_STEPS.PROBLEM_TYPE) {
        resolvedProblemType =
          extra.problemType ||
          complaintFieldExtractionService.matchProblemTypeForCategory(resolvedCategory, cleanedText || transcript) ||
          transcript.trim();
      } else if (extra.problemType !== undefined) {
        resolvedProblemType = extra.problemType;
      } else if (activeStep === QUESTION_STEPS.CATEGORY && resolvedCategory) {
        const catDef = Object.values(CATEGORY_DEFINITIONS).find((c) => c.id === resolvedCategory);
        const validTypes = catDef && Array.isArray(catDef.problemTypes) ? catDef.problemTypes.map((pt) => pt.type) : [];
        if (resolvedProblemType && validTypes.length > 0 && !validTypes.includes(resolvedProblemType)) {
          const reMatched = complaintFieldExtractionService.matchProblemTypeForCategory(resolvedCategory, draftRef.current.description || transcript);
          resolvedProblemType = reMatched || '';
        }
      } else if (!resolvedProblemType) {
        resolvedProblemType =
          extra.problemType ||
          extracted.problemType ||
          complaintFieldExtractionService.matchProblemTypeForCategory(resolvedCategory, cleanedText || transcript) ||
          '';
      }

      // 6. Resolve district using authoritative location master and registered aliases
      let resolvedDistrict = draftRef.current.district;
      let districtChanged = false;
      if (activeStep === QUESTION_STEPS.DISTRICT) {
        if (extra.district) {
          resolvedDistrict = extra.district;
        } else {
          const distExtract = complaintFieldExtractionService.extractDistrict(transcript);
          if (distExtract && distExtract.district) {
            resolvedDistrict = distExtract.district;
          } else {
            const matched = districts.find(
              (d) => d.toLowerCase() === transcript.trim().toLowerCase()
            );
            if (matched) {
              resolvedDistrict = matched;
            } else {
              // Never invent a district or silently accept an uncertain match
              setCurrentTranscript(transcript);
              setErrorMessage(
                t('assistant.districtNotRecognized', 'We could not recognize that district. Please speak or select a registered district.')
              );
              setPhase(ASSISTANT_STATES.READY_TO_LISTEN);
              return;
            }
          }
        }

        // When a citizen changes the district, clear the previously selected village and its dependent confirmation state
        if (draftRef.current.district && draftRef.current.district.toLowerCase() !== resolvedDistrict.toLowerCase()) {
          districtChanged = true;
          draftRef.current.village = '';
          completedStepsRef.current[QUESTION_STEPS.VILLAGE] = false;
          setCompletedSteps((prev) => ({ ...prev, [QUESTION_STEPS.VILLAGE]: false }));
          setAmbiguousVillages([]);
          setMismatchWarning(null);
          setVillageFilter('');
          locationAsyncSeqRef.current++;
        }
      } else if (extra.district) {
        resolvedDistrict = extra.district;
      } else if (!resolvedDistrict && extracted.district) {
        resolvedDistrict = extracted.district;
      }

      // 7. Resolve village strictly dependent on the confirmed district
      let resolvedVillage = districtChanged ? '' : draftRef.current.village;
      if (activeStep === QUESTION_STEPS.VILLAGE) {
        const activeDist = resolvedDistrict || draftRef.current.district || draft.district;
        if (!activeDist) {
          setErrorMessage(t('assistant.selectDistrictFirst', 'Please select a district first.'));
          setPhase(ASSISTANT_STATES.READY_TO_LISTEN);
          return;
        }

        if (extra.village) {
          if (!isValidDistrictVillage(activeDist, extra.village)) {
            setErrorMessage(t('assistant.villageNotValidForDistrict', `"${extra.village}" is not in ${activeDist}. Please choose a valid village.`));
            setPhase(ASSISTANT_STATES.READY_TO_LISTEN);
            return;
          }
          resolvedVillage = extra.village;
          setAmbiguousVillages([]);
          setMismatchWarning(null);
        } else {
          // Multilingual speech recognition for village scoped strictly to activeDist
          const villageExtract = complaintFieldExtractionService.extractVillage(transcript, activeDist);

          if (villageExtract.isAmbiguous && Array.isArray(villageExtract.candidateVillages) && villageExtract.candidateVillages.length > 0) {
            setAmbiguousVillages(villageExtract.candidateVillages);
            setErrorMessage(t('assistant.multipleVillagesMatch', 'Multiple matching villages found. Please select your village:'));
            setPhase(ASSISTANT_STATES.READY_TO_LISTEN);
            return;
          }

          if (villageExtract.isMismatch && villageExtract.otherDistrict) {
            setMismatchWarning({
              spokenVillage: transcript.trim(),
              otherDistrict: villageExtract.otherDistrict,
              currentDistrict: activeDist,
            });
            setPhase(ASSISTANT_STATES.READY_TO_LISTEN);
            return;
          }

          if (villageExtract.village && isValidDistrictVillage(activeDist, villageExtract.village)) {
            resolvedVillage = villageExtract.village;
            setAmbiguousVillages([]);
            setMismatchWarning(null);
          } else {
            const validVillages = getVillagesForDistrict(activeDist);
            const exactMatch = validVillages.find(
              (v) => v.toLowerCase() === transcript.trim().toLowerCase()
            );
            if (exactMatch) {
              resolvedVillage = exactMatch;
              setAmbiguousVillages([]);
              setMismatchWarning(null);
            } else {
              // Never silently assign nearest or popular village
              setCurrentTranscript(transcript);
              setErrorMessage(
                t('assistant.villageNotRecognized', 'Could not recognize village in {district}. Please choose from the list or search below.', {
                  district: activeDist,
                })
              );
              setPhase(ASSISTANT_STATES.READY_TO_LISTEN);
              return;
            }
          }
        }
      } else if (extra.village) {
        resolvedVillage = extra.village;
      } else if (!resolvedVillage && extracted.village) {
        const activeDist = resolvedDistrict || draftRef.current.district;
        if (activeDist && isValidDistrictVillage(activeDist, extracted.village)) {
          resolvedVillage = extracted.village;
        }
      }

      // Guard: Ensure final village is verified against resolvedDistrict
      if (resolvedDistrict && resolvedVillage && !isValidDistrictVillage(resolvedDistrict, resolvedVillage)) {
        resolvedVillage = '';
      }

      // 8. Resolve duration & landmark
      let resolvedDuration = draftRef.current.problemDuration;
      if (activeStep === QUESTION_STEPS.DURATION) {
        resolvedDuration = extra.problemDuration || extracted.problemDuration || transcript.trim();
      } else if (extra.problemDuration) {
        resolvedDuration = extra.problemDuration;
      } else if (!resolvedDuration && extracted.problemDuration) {
        resolvedDuration = extra.problemDuration || extracted.problemDuration;
      }

      let resolvedLandmark = draftRef.current.landmark;
      if (activeStep === QUESTION_STEPS.LANDMARK) {
        resolvedLandmark = extra.landmark || extracted.landmark || transcript.trim();
      } else if (extra.landmark) {
        resolvedLandmark = extra.landmark;
      } else if (!resolvedLandmark && extracted.landmark) {
        resolvedLandmark = extra.landmark || extracted.landmark;
      }

      // 9. Resolve complaint visibility
      let resolvedVisibility = draftRef.current.visibility || 'PUBLIC';
      if (activeStep === QUESTION_STEPS.VISIBILITY) {
        resolvedVisibility = extra.visibility || transcript.trim().toUpperCase();
        if (!['PUBLIC', 'PRIVATE', 'SENSITIVE'].includes(resolvedVisibility)) {
          resolvedVisibility = 'PUBLIC';
        }
      } else if (extra.visibility) {
        resolvedVisibility = extra.visibility;
      }

      const currentBase = draftRef.current;
      const updatedDraft = {
        ...currentBase,
        title:
          currentBase.title ||
          extra.title ||
          extracted.title ||
          (activeStep === QUESTION_STEPS.PROBLEM ? cleanedText.slice(0, 80) : ''),
        description: currentBase.description
          ? (activeStep === QUESTION_STEPS.PROBLEM ? cleanedText : `${currentBase.description} ${cleanedText}`.trim())
          : cleanedText,
        originalTranscript: currentBase.originalTranscript
          ? `${currentBase.originalTranscript} ${transcript}`.trim()
          : transcript,
        category: resolvedCategory,
        problemType: resolvedProblemType,
        district: resolvedDistrict,
        village: resolvedVillage,
        landmark: resolvedLandmark,
        problemDuration: resolvedDuration,
        visibility: resolvedVisibility,
      };

      // Keep synchronous ref and React state strictly in sync
      draftRef.current = updatedDraft;
      setDraft(updatedDraft);

      // Mark current step completed in ref and state
      completedStepsRef.current[activeStep] = true;
      setCompletedSteps((prev) => ({ ...prev, [activeStep]: true }));

      diagLog('DRAFT_UPDATED', {
        justDoneStep: activeStep,
        category: resolvedCategory,
        district: resolvedDistrict,
        village: resolvedVillage,
      });
      diagLog('ANSWER_PROCESSING_COMPLETED', {
        justDoneStep: activeStep,
        hasCategory: Boolean(resolvedCategory),
      });

      // Decide and transition to next question immediately
      determineNextQuestion(updatedDraft, activeStep);
    } catch (err) {
      console.error('[CVA] Error processing answer:', err);
      diagLog('ANSWER_PROCESSING_ERROR', { error: err.message || 'Error', activeStep });
      // Retain the captured transcript so the citizen does not lose their answer
      setCurrentTranscript(transcript);
      setErrorMessage(t('assistant.answerProcessingError', 'There was an issue processing your answer. Please tap Retry or type your answer.'));
      setPhase(ASSISTANT_STATES.READY_TO_LISTEN);
    } finally {
      isProcessingAnswerRef.current = false;
    }
  }, [isEditingTranscript, editBuffer, currentTranscript, questionStep, currentLanguage, determineNextQuestion, districts, t]);

  handleAcceptAnswerRef.current = handleAcceptAnswer;

  // ---------------------------------------------------------------------------
  // Selectable option button handler (Phase 1 Conversational Question Engine)
  // ---------------------------------------------------------------------------
  const handleSelectOption = useCallback(
    (field, value) => {
      if (value == null) return;
      const strVal = String(value).trim();
      if (!strVal) return;

      diagLog('OPTION_BUTTON_SELECTED', { field, value: strVal });

      // Stop speech playback immediately
      sarvamTtsService.stop();
      _ttsSequence++;
      ttsSequenceRef.current = _ttsSequence;

      // Stop microphone if currently recording
      if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
        stopRecording();
      }

      setIsEditingTranscript(false);
      setEditBuffer('');
      setErrorMessage('');

      const activeStep = questionStepRef.current || questionStep;
      let targetStep = activeStep;
      const extraFields = { [field]: strVal };

      if (field === 'district') {
        targetStep = QUESTION_STEPS.DISTRICT;
        locationAsyncSeqRef.current++;
        setAmbiguousVillages([]);
        setMismatchWarning(null);
        setVillageFilter('');
      } else if (field === 'village') {
        targetStep = QUESTION_STEPS.VILLAGE;
        setAmbiguousVillages([]);
        setMismatchWarning(null);
      }

      if (field === 'category') {
        const catDef = Object.values(CATEGORY_DEFINITIONS).find((c) => c.id === strVal);
        const validTypes = catDef && Array.isArray(catDef.problemTypes) ? catDef.problemTypes.map((pt) => pt.type) : [];
        if (draftRef.current.problemType && !validTypes.includes(draftRef.current.problemType)) {
          extraFields.problemType = '';
        }
      }

      handleAcceptAnswer(strVal, extraFields, targetStep);
    },
    [handleAcceptAnswer, stopRecording, questionStep]
  );

  // ---------------------------------------------------------------------------
  // Change district / village helpers for manual correction
  // ---------------------------------------------------------------------------
  const handleChangeDistrict = useCallback(() => {
    setAmbiguousVillages([]);
    setMismatchWarning(null);
    setVillageFilter('');
    askQuestion(QUESTION_STEPS.DISTRICT);
  }, [askQuestion]);

  const handleChangeVillage = useCallback(() => {
    setAmbiguousVillages([]);
    setMismatchWarning(null);
    setVillageFilter('');
    askQuestion(QUESTION_STEPS.VILLAGE);
  }, [askQuestion]);

  // ---------------------------------------------------------------------------
  // Retry current answer (does NOT reset the conversation)
  // ---------------------------------------------------------------------------
  const handleRetryRecording = useCallback(() => {
    if (autoAdvanceTimerRef.current) {
      clearTimeout(autoAdvanceTimerRef.current);
      autoAdvanceTimerRef.current = null;
    }
    setIsAutoAdvancing(false);
    setCurrentTranscript('');
    setInterimTranscript('');
    setIsEditingTranscript(false);
    setEditBuffer('');
    setErrorMessage('');
    setPhase(ASSISTANT_STATES.READY_TO_LISTEN);
  }, []);

  // ---------------------------------------------------------------------------
  // Language switch — stops current TTS then re-speaks current question
  // ---------------------------------------------------------------------------
  const handleLanguageChange = useCallback(
    async (langCode) => {
      setLanguage(langCode);
      // Let the language change propagate, then re-ask the current question
      // We cannot use currentLanguage here as it hasn't updated yet;
      // speakText will pick up the new language on next render cycle.
    },
    [setLanguage]
  );

  // Re-speak when language changes and we are in a speaking/listening state
  const prevLangRef = useRef(currentLanguage);
  useEffect(() => {
    if (prevLangRef.current === currentLanguage) return;
    prevLangRef.current = currentLanguage;
    if (
      phase === ASSISTANT_STATES.SPEAKING_QUESTION ||
      phase === ASSISTANT_STATES.READY_TO_LISTEN
    ) {
      // Re-ask in the new language
      askQuestion(questionStep);
    }
  }, [currentLanguage]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------------------------------------------------------------------------
  // Dedicated Voice Search for District and Village
  // ---------------------------------------------------------------------------
  const handleStartLocationVoiceSearch = useCallback(async (target) => {
    sarvamTtsService.stop();
    _ttsSequence++;
    ttsSequenceRef.current = _ttsSequence;

    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
      stopRecording();
    }
    if (locSearchRecorderRef.current && locSearchRecorderRef.current.state === 'recording') {
      try { locSearchRecorderRef.current.stop(); } catch (_) {}
    }
    if (locSearchStreamRef.current) {
      try { locSearchStreamRef.current.getTracks().forEach((t) => t.stop()); } catch (_) {}
      locSearchStreamRef.current = null;
    }
    if (locSearchLiveSessionRef.current) {
      try { locSearchLiveSessionRef.current.stop(); } catch (_) {}
      locSearchLiveSessionRef.current = null;
    }

    if (typeof navigator === 'undefined' || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setErrorMessage(t('voice.browserNotSupported', 'Audio recording is not supported in this browser.'));
      return;
    }

    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (err) {
      const isDenied = err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError';
      setErrorMessage(
        isDenied
          ? t('voice.permissionDenied', 'Microphone access was denied. Please allow microphone permission and try again.')
          : err.message || t('review.voiceFailed', 'Could not access microphone.')
      );
      return;
    }

    locSearchSessionRef.current++;
    const mySession = locSearchSessionRef.current;
    locSearchStreamRef.current = stream;

    const sessionChunks = [];
    const mimeType = getSupportedRecorderMimeType();
    let recorder;
    try {
      recorder = mimeType ? new window.MediaRecorder(stream, { mimeType }) : new window.MediaRecorder(stream);
    } catch (createErr) {
      try {
        recorder = new window.MediaRecorder(stream);
      } catch (err2) {
        setErrorMessage(t('review.voiceFailed', 'Could not initialize audio recorder.'));
        return;
      }
    }

    locSearchRecorderRef.current = recorder;
    setIsLocVoiceSearching(true);
    setLocSearchTarget(target);
    setLocVoiceProcessing(false);
    setErrorMessage('');

    let accumulatedLiveText = '';
    locSearchLiveSessionRef.current = naturalSpeechService.createLiveBrowserSpeechSession({
      language: currentLanguage,
      onTranscriptUpdate: ({ completeTranscript }) => {
        if (locSearchSessionRef.current === mySession && completeTranscript) {
          accumulatedLiveText = completeTranscript;
        }
      },
      onInterimResult: (txt, fullText) => {
        if (locSearchSessionRef.current === mySession && (fullText || txt)) {
          accumulatedLiveText = fullText || txt;
        }
      },
    });

    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) {
        sessionChunks.push(e.data);
      }
    };

    recorder.onstop = async () => {
      if (locSearchSessionRef.current !== mySession) return;
      setLocVoiceProcessing(true);

      if (locSearchStreamRef.current) {
        locSearchStreamRef.current.getTracks().forEach((t) => t.stop());
        locSearchStreamRef.current = null;
      }
      if (locSearchLiveSessionRef.current) {
        try {
          const accum = locSearchLiveSessionRef.current.getAccumulatedTranscript();
          if (accum && accum.trim()) accumulatedLiveText = accum.trim();
          locSearchLiveSessionRef.current.stop();
        } catch (_) {}
        locSearchLiveSessionRef.current = null;
      }

      let spokenText = accumulatedLiveText.trim();
      const actualMime = recorder.mimeType || mimeType || 'audio/webm';
      const audioBlob = sessionChunks.length > 0 ? new Blob(sessionChunks, { type: actualMime }) : null;

      if (audioBlob && audioBlob.size > 100) {
        try {
          const res = await sarvamSpeechService.recordAndTranscribe(actualMime, audioBlob, currentLanguage);
          if (res && res.transcript && res.transcript.trim()) {
            spokenText = res.transcript.trim();
          }
        } catch (transcribeErr) {
          console.warn('[CVA Location Voice Search] Sarvam transcribe error, fallback to live transcript:', transcribeErr.message);
        }
      }

      setIsLocVoiceSearching(false);
      setLocVoiceProcessing(false);

      if (!spokenText) {
        setErrorMessage(t('voice.noSpeechDetected', 'No speech was detected. Please try speaking again.'));
        return;
      }

      if (target === 'district') {
        const extracted = complaintFieldExtractionService.extractDistrict(spokenText);
        const resolved = extracted?.district || spokenText;
        setDistrictFilter(resolved);
        const matches = districts.filter((d) => d.toLowerCase().includes(resolved.toLowerCase().trim()));
        if (matches.length === 0) {
          setErrorMessage(
            t('assistant.voiceSearchNoMatch', `No matching district found for "${spokenText}". Please select from the list.`, { query: spokenText })
          );
        }
      } else if (target === 'village') {
        const activeDist = draftRef.current?.district || draft.district;
        if (!activeDist) {
          setErrorMessage(t('assistant.selectDistrictFirst', 'Please select a district first.'));
          return;
        }
        const extracted = complaintFieldExtractionService.extractVillage(spokenText, activeDist);
        const resolved = extracted?.village || spokenText;
        setVillageFilter(resolved);
        const validVillages = getVillagesForDistrict(activeDist);
        const matches = validVillages.filter((v) => v.toLowerCase().includes(resolved.toLowerCase().trim()));
        if (matches.length === 0) {
          setErrorMessage(
            t('assistant.voiceSearchNoMatch', `No matching village found in ${activeDist} for "${spokenText}". Please select from the list.`, { district: activeDist, query: spokenText })
          );
        }
      }
    };

    recorder.start(250);
  }, [currentLanguage, districts, draft.district, stopRecording, t]);

  const handleStopLocationVoiceSearch = useCallback(() => {
    if (locSearchRecorderRef.current && locSearchRecorderRef.current.state === 'recording') {
      try {
        if (typeof locSearchRecorderRef.current.requestData === 'function') {
          locSearchRecorderRef.current.requestData();
        }
        locSearchRecorderRef.current.stop();
      } catch (_) {}
    }
  }, []);

  // ---------------------------------------------------------------------------
  // GPS handlers
  // ---------------------------------------------------------------------------
  const handleUseCurrentLocation = useCallback(() => {
    setGpsLoading(true);
    setGpsError('');

    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      const errUnsupported = t('complaint.gpsNotSupported', 'Geolocation is not supported by your browser.');
      setGpsError(errUnsupported);
      setErrorMessage(errUnsupported);
      setGpsLoading(false);
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude, accuracy } = pos.coords;
        const newCoords = {
          lat: Number(latitude.toFixed(6)),
          lng: Number(longitude.toFixed(6)),
          accuracy,
        };
        setCoords(newCoords);
        setLocationMode(LOCATION_SOURCES.GPS);
        setGpsLoading(false);

        const detected = detectDistrictAndVillageFromGPS(latitude, longitude);
        if (detected && detected.matched) {
          const currentDistrict = draftRef.current?.district || draft.district;
          const currentVillage = draftRef.current?.village || draft.village;

          if (currentDistrict || currentVillage) {
            const districtDiffers =
              currentDistrict && detected.district && currentDistrict.toLowerCase() !== detected.district.toLowerCase();
            const villageDiffers =
              currentVillage && detected.village && currentVillage.toLowerCase() !== detected.village.toLowerCase();

            if (districtDiffers || villageDiffers) {
              setGpsClarification({
                detectedDistrict: detected.district,
                detectedVillage: detected.village,
                currentDistrict,
                currentVillage,
                coords: newCoords,
              });
              return;
            }
          }

          setDraft((prev) => ({
            ...prev,
            district: prev.district || detected.district,
            village: prev.village || detected.village,
          }));
          if (draftRef.current) {
            draftRef.current.district = draftRef.current.district || detected.district;
            draftRef.current.village = draftRef.current.village || detected.village;
          }
        }
      },
      (err) => {
        setGpsLoading(false);
        const errMsg =
          err.code === 1
            ? t('voice.permissionDenied', 'Location access denied. Please choose location manually.')
            : err.message || t('complaint.gpsNoticeOffline', 'Location unavailable. Please choose manually.');
        setGpsError(errMsg);
        setErrorMessage(errMsg);
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  }, [draft.district, draft.village, t]);

  const handleCaptureGps = handleUseCurrentLocation;

  const handleKeepSelectedLocation = useCallback(() => {
    setGpsClarification(null);
  }, []);

  const handleUseGpsLocation = useCallback(() => {
    if (!gpsClarification) return;
    const { detectedDistrict, detectedVillage } = gpsClarification;
    locationAsyncSeqRef.current++;
    setDraft((prev) => ({
      ...prev,
      district: detectedDistrict,
      village: detectedVillage,
    }));
    if (draftRef.current) {
      draftRef.current.district = detectedDistrict;
      draftRef.current.village = detectedVillage;
    }
    completedStepsRef.current[QUESTION_STEPS.DISTRICT] = true;
    completedStepsRef.current[QUESTION_STEPS.VILLAGE] = true;
    setCompletedSteps((prev) => ({
      ...prev,
      [QUESTION_STEPS.DISTRICT]: true,
      [QUESTION_STEPS.VILLAGE]: true,
    }));
    setAmbiguousVillages([]);
    setMismatchWarning(null);
    setGpsClarification(null);
  }, [gpsClarification]);

  const handleConfirmLocation = useCallback(() => {
    setIssueLocationConfirmed(true);
    completedStepsRef.current['gps_collected'] = true;
    if (!completedStepsRef.current['photo_collected']) {
      setPhase(ASSISTANT_STATES.COLLECTING_PHOTO);
      speakText(t('assistant.questionPhoto', 'Would you like to attach a photograph of the reported civic problem?'));
    } else {
      diagLog('ALL_QUESTIONS_SATISFIED_PROCEED_TO_REVIEW');
      if (finishConversationRef.current) {
        finishConversationRef.current(draftRef.current || draft);
      }
    }
  }, [draft, speakText, t]);

  const handleSkipGps = useCallback(() => {
    setLocationMode(LOCATION_SOURCES.MANUAL);
  }, []);

  const handleSkipLocationConfirm = useCallback(() => {
    setLocationMode(LOCATION_SOURCES.MANUAL);
    setIssueLocationConfirmed(true);
    completedStepsRef.current['gps_collected'] = true;
    if (!completedStepsRef.current['photo_collected']) {
      setPhase(ASSISTANT_STATES.COLLECTING_PHOTO);
      speakText(t('assistant.questionPhoto', 'Would you like to attach a photograph of the reported civic problem?'));
    } else {
      diagLog('ALL_QUESTIONS_SATISFIED_PROCEED_TO_REVIEW');
      if (finishConversationRef.current) {
        finishConversationRef.current(draftRef.current || draft);
      }
    }
  }, [draft, speakText, t]);

  const handleSkipToLocation = useCallback(() => {
    const currentDraft = draftRef.current || draft;
    const validation = validateComplaintDraft(currentDraft);
    if (!validation.isValid) {
      const orderedRequired = ['description', 'category', 'district', 'village'];
      const missingFields = orderedRequired.filter((f) => validation.missingFields.includes(f));
      const missingLabels = missingFields.map((f) => {
        switch (f) {
          case 'category': return t('common.category', 'Category');
          case 'description': return t('common.description', 'Problem description');
          case 'district': return t('common.district', 'District');
          case 'village': return t('common.village', 'Village');
          default: return f;
        }
      }).join(', ');
      setErrorMessage(
        t('assistant.cannotSkipMissingFields', `Cannot skip to location. Please answer the required question first: ${missingLabels}.`)
      );
      const stepMap = {
        description: QUESTION_STEPS.PROBLEM,
        category: QUESTION_STEPS.CATEGORY,
        district: QUESTION_STEPS.DISTRICT,
        village: QUESTION_STEPS.VILLAGE,
      };
      const firstMissing = missingFields[0] || validation.missingFields[0];
      const targetStep = stepMap[firstMissing] || QUESTION_STEPS.PROBLEM;
      if (questionStepRef.current !== targetStep) {
        askQuestion(targetStep);
      }
      return;
    }
    setPhase(ASSISTANT_STATES.COLLECTING_GPS);
    speakText(t('assistant.questionGps', 'May we use your current location to help identify the problem area?'));
  }, [draft, t, askQuestion, speakText]);

  // ---------------------------------------------------------------------------
  // Photo handlers
  // ---------------------------------------------------------------------------
  const handlePhotoSelect = useCallback((e) => {
    setPhotoError('');
    const selected = Array.from(e.target.files || []);
    if (selected.length === 0) return;
    setIsAttachingPhoto(true);
    try {
      for (const f of selected) {
        if (f.size > 10 * 1024 * 1024) { setPhotoError(t('photo.tooLarge', 'Image must be under 10 MB.')); return; }
        if (!f.type.startsWith('image/')) { setPhotoError(t('photo.invalidType', 'Only image files are allowed.')); return; }
      }
      setPhotos((prev) => [...prev, ...selected]);
    } finally {
      setIsAttachingPhoto(false);
    }
  }, [t]);

  const handleRemovePhoto = useCallback((idx) => {
    setPhotos((prev) => prev.filter((_, i) => i !== idx));
  }, []);

  const handleSkipPhoto = useCallback(() => {
    completedStepsRef.current['photo_collected'] = true;
    diagLog('ALL_QUESTIONS_SATISFIED_PROCEED_TO_REVIEW');
    if (finishConversationRef.current) {
      finishConversationRef.current(draftRef.current || draft);
    }
  }, [draft]);

  const handleProceedFromPhoto = useCallback(() => {
    if (isAttachingPhoto) return;
    completedStepsRef.current['photo_collected'] = true;
    diagLog('ALL_QUESTIONS_SATISFIED_PROCEED_TO_REVIEW');
    if (finishConversationRef.current) {
      finishConversationRef.current(draftRef.current || draft);
    }
  }, [draft, isAttachingPhoto]);

  // ---------------------------------------------------------------------------
  // Voice Command Listeners for Location and Photo steps
  // ---------------------------------------------------------------------------
  const handleListenVoiceCommand = useCallback(async (onCommand) => {
    if (isVoiceCommandListening) {
      if (voiceCommandLiveSessionRef.current) {
        try { voiceCommandLiveSessionRef.current.stop(); } catch (_) {}
        voiceCommandLiveSessionRef.current = null;
      }
      if (voiceCommandStreamRef.current) {
        try { voiceCommandStreamRef.current.getTracks().forEach((t) => t.stop()); } catch (_) {}
        voiceCommandStreamRef.current = null;
      }
      setIsVoiceCommandListening(false);
      return;
    }

    try {
      setIsVoiceCommandListening(true);
      setErrorMessage('');
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      voiceCommandStreamRef.current = stream;

      let recognized = '';
      const liveSession = naturalSpeechService.createLiveBrowserSpeechSession({
        language: currentLanguage,
        onTranscriptUpdate: ({ completeTranscript }) => {
          if (completeTranscript) recognized = completeTranscript;
        },
        onInterimResult: (txt, fullText) => {
          if (fullText || txt) recognized = fullText || txt;
        },
      });
      voiceCommandLiveSessionRef.current = liveSession;

      setTimeout(async () => {
        try {
          let finalTxt = '';
          if (liveSession) {
            finalTxt = (liveSession.getAccumulatedTranscript() || recognized || '').trim();
            try { liveSession.stop(); } catch (_) {}
            voiceCommandLiveSessionRef.current = null;
          }
          if (finalTxt && onCommand) {
            onCommand(finalTxt);
          }
        } catch (_) {}
        if (voiceCommandStreamRef.current) {
          try { voiceCommandStreamRef.current.getTracks().forEach((t) => t.stop()); } catch (_) {}
          voiceCommandStreamRef.current = null;
        }
        setIsVoiceCommandListening(false);
      }, 3500);
    } catch (err) {
      setIsVoiceCommandListening(false);
      setErrorMessage(t('voice.micUnavailable', 'Could not access microphone for voice command.'));
    }
  }, [isVoiceCommandListening, currentLanguage, t]);

  const handleGpsVoiceCommand = useCallback((transcript) => {
    if (!transcript) return;
    const lower = transcript.toLowerCase();
    if (/(yes|current|gps|here|use|location|ஆம்|சரி|இருப்பிடம்|ಹೌದು|ಸ್ಥಳ|हाँ|लोकेशन)/i.test(lower)) {
      handleUseCurrentLocation();
    } else if (/(manual|choose|select|type|இல்லை|கைமுறை|ಇಲ್ಲ|नहीं)/i.test(lower)) {
      setLocationMode(LOCATION_SOURCES.MANUAL);
    } else if (/(confirm|continue|done|proceed|next|தொடரவும்|ಮುಂದುವರಿಯಿರಿ|आगे|पुष्टि)/i.test(lower)) {
      setIssueLocationConfirmed(true);
      handleConfirmLocation();
    }
  }, [handleUseCurrentLocation, handleConfirmLocation]);

  const handlePhotoVoiceCommand = useCallback((transcript) => {
    if (!transcript) return;
    const lower = transcript.toLowerCase();
    if (/(skip|no|later|without|leave|தவிர்|வேண்டாம்|ಬೇಡ|ಬಿಟ್ಟುಬಿಡಿ|छोड़ें|नहीं)/i.test(lower)) {
      handleSkipPhoto();
    } else if (/(photo|camera|upload|take|picture|image|புகைப்படம்|ಕ್ಯಾಮೆರಾ|ಫೋಟೋ|फोटो|तस्वीर)/i.test(lower)) {
      photoInputRef.current?.click();
    } else if (/(proceed|review|continue|done|confirm|next|தொடரவும்|ಮುಂದುವರಿಯಿರಿ|आगे)/i.test(lower)) {
      handleProceedFromPhoto();
    }
  }, [handleSkipPhoto, handleProceedFromPhoto]);

  // ---------------------------------------------------------------------------
  // Cancel conversation — release all resources
  // ---------------------------------------------------------------------------
  const handleCancel = useCallback(() => {
    sarvamTtsService.stop();
    _ttsSequence++;
    ttsSequenceRef.current = _ttsSequence;
    sessionGenerationRef.current++;
    recordingSessionRef.current++;

    if (recordingTimerRef.current) {
      clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = null;
    }
    if (autoAdvanceTimerRef.current) {
      clearTimeout(autoAdvanceTimerRef.current);
      autoAdvanceTimerRef.current = null;
    }
    if (silenceDetectorRef.current) {
      try { silenceDetectorRef.current.stop(); } catch (_) {}
      silenceDetectorRef.current = null;
    }
    if (liveSpeechSessionRef.current) {
      try { liveSpeechSessionRef.current.stop(); } catch (_) {}
      liveSpeechSessionRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try { mediaRecorderRef.current.stop(); } catch (_) {}
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }

    setDraft(createFreshComplaintDraft());
    setTranscriptHistory([]);
    setCurrentTranscript('');
    setInterimTranscript('');
    setFieldAudios({});
    setPhotos([]);
    setCoords(null);
    setIssueLocationConfirmed(false);
    setPhase(ASSISTANT_STATES.CANCELLED);
    if (onCancel) onCancel();
  }, [onCancel]);

  // ---------------------------------------------------------------------------
  // Finish conversation — pass data to parent
  // ---------------------------------------------------------------------------
  const finishConversation = useCallback(
    (finalDraft = draft) => {
      sarvamTtsService.stop();
      if (autoAdvanceTimerRef.current) {
        clearTimeout(autoAdvanceTimerRef.current);
        autoAdvanceTimerRef.current = null;
      }
      const fullTranscript = transcriptHistory.map((h) => h.text).join(' ').trim();
      if (onComplete) {
        onComplete({
          draft: finalDraft,
          visibility: finalDraft.visibility || 'PUBLIC',
          voiceTranscript: fullTranscript,
          originalTranscript: finalDraft.originalTranscript || fullTranscript,
          voiceLanguage: currentLanguage,
          locationStatus: {
            mode: locationMode,
            hasGps: Boolean(coords?.lat != null && coords?.lng != null),
            coords,
            issueLocationConfirmed,
            standardizedLocation,
          },
          evidenceFiles: photos,
          fieldAudios,
        });
      }
    },
    [draft, transcriptHistory, currentLanguage, locationMode, coords, issueLocationConfirmed, standardizedLocation, photos, fieldAudios, onComplete]
  );
  finishConversationRef.current = finishConversation;

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------
  const isRecording = phase === ASSISTANT_STATES.RECORDING;
  const isSpeaking = phase === ASSISTANT_STATES.SPEAKING_QUESTION;

  // ---------------------------------------------------------------------------
  // RENDER
  // ---------------------------------------------------------------------------

  // ===== IDLE — Welcome / Language Selection Screen =====
  if (phase === ASSISTANT_STATES.IDLE) {
    return (
      <Card
        style={{
          border: '1.5px solid #10b981',
          background: '#FFFFFF',
          boxShadow: '0 4px 20px rgba(16, 185, 129, 0.08)',
          borderRadius: '1rem',
          padding: '2rem',
          maxWidth: '540px',
          margin: '0 auto',
          textAlign: 'center',
          color: '#0F172A',
        }}
      >
        {/* Logo / avatar */}
        <div
          style={{
            width: '68px',
            height: '68px',
            borderRadius: '50%',
            background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            margin: '0 auto 1.25rem',
            boxShadow: '0 4px 16px rgba(16, 185, 129, 0.25)',
          }}
        >
          <Sparkles size={32} color="#fff" />
        </div>

        <h2 style={{ margin: '0 0 0.5rem', fontSize: '1.45rem', color: '#065F46', fontWeight: 800 }}>
          {t('assistant.welcomeTitle', 'NagarMitra Voice Assistant')}
        </h2>
        <p style={{ color: '#475569', fontSize: '0.92rem', marginBottom: '1.75rem', lineHeight: 1.6 }}>
          {t(
            'assistant.welcomeSubtitle',
            'I will ask you a few questions about the problem and help you file your complaint. Select your language, then tap Start.'
          )}
        </p>

        {/* Language selection */}
        <div style={{ marginBottom: '1.75rem' }}>
          <p style={{ fontSize: '0.8rem', fontWeight: 700, color: '#047857', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '0.75rem' }}>
            <Globe size={13} style={{ marginRight: '0.3rem', verticalAlign: 'middle' }} />
            {t('assistant.selectLanguage', 'Select Your Language')}
          </p>
          <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'center', flexWrap: 'wrap' }}>
            {languages.map((l) => (
              <button
                key={l.code}
                type="button"
                onClick={() => setLanguage(l.code)}
                style={{
                  padding: '0.55rem 1.1rem',
                  borderRadius: '9999px',
                  fontSize: '0.88rem',
                  fontWeight: currentLanguage === l.code ? 700 : 500,
                  border: currentLanguage === l.code ? '1.5px solid #059669' : '1px solid #CBD5E1',
                  background: currentLanguage === l.code ? '#ECFDF5' : '#FFFFFF',
                  color: currentLanguage === l.code ? '#065F46' : '#475569',
                  cursor: 'pointer',
                  transition: 'all 0.18s ease',
                  boxShadow: currentLanguage === l.code ? '0 2px 8px rgba(16, 185, 129, 0.2)' : 'none',
                }}
              >
                {l.nativeName} ({l.name})
              </button>
            ))}
          </div>
        </div>

        {/* Start button */}
        <button
          type="button"
          onClick={handleStartConversation}
          disabled={disabled}
          style={{
            width: '100%',
            padding: '0.85rem 1.5rem',
            borderRadius: '0.75rem',
            fontSize: '1rem',
            fontWeight: 700,
            border: 'none',
            background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
            color: '#fff',
            cursor: disabled ? 'not-allowed' : 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '0.5rem',
            boxShadow: '0 4px 16px rgba(16, 185, 129, 0.35)',
            transition: 'opacity 0.2s',
            opacity: disabled ? 0.6 : 1,
            marginBottom: '0.75rem',
          }}
        >
          <Mic size={20} />
          {t('assistant.startVoiceComplaint', 'Start Voice Complaint')}
          <ChevronRight size={18} />
        </button>

        {onCancel && (
          <button
            type="button"
            onClick={handleCancel}
            style={{
              background: 'none',
              border: 'none',
              color: '#64748B',
              fontSize: '0.85rem',
              cursor: 'pointer',
              textDecoration: 'underline',
            }}
          >
            {t('common.cancel', 'Cancel')}
          </button>
        )}
      </Card>
    );
  }

  // ===== COLLECTING_GPS =====
  if (phase === ASSISTANT_STATES.COLLECTING_GPS) {
    return (
      <div style={{ maxWidth: 680, margin: '0 auto' }}>
        <ProblemLocationCard
          locationData={
            standardizedLocation ||
            (coords?.lat != null && coords?.lng != null
              ? {
                  address: draft.landmark || '',
                  latitude: coords.lat,
                  longitude: coords.lng,
                  district: draft.district || '',
                  village: draft.village || '',
                  state: '',
                  country: '',
                  locationSource: locationMode || 'GPS',
                  isLocationConfirmed: issueLocationConfirmed,
                  accuracy: coords.accuracy ?? null,
                }
              : null)
          }
          onLocationChange={(loc) => {
            setStandardizedLocation(loc);
            setCoords({
              lat: loc.latitude,
              lng: loc.longitude,
              ...(loc.accuracy != null ? { accuracy: loc.accuracy } : {}),
            });
            setLocationMode(loc.locationSource === 'GPS' ? LOCATION_SOURCES.GPS : LOCATION_SOURCES.MANUAL);
            setIssueLocationConfirmed(Boolean(loc.isLocationConfirmed));
            setDraft((prev) => ({
              ...prev,
              district: loc.district || prev.district,
              village: loc.village || prev.village,
              landmark: loc.address || prev.landmark,
            }));
            if (draftRef.current) {
              if (loc.district) draftRef.current.district = loc.district;
              if (loc.village) draftRef.current.village = loc.village;
              if (loc.address) draftRef.current.landmark = loc.address;
            }
          }}
          showNavigation={true}
          onBack={() => askQuestion(QUESTION_ORDER[QUESTION_ORDER.length - 1] || QUESTION_STEPS.VISIBILITY)}
          onContinue={handleConfirmLocation}
          disabled={disabled}
        />
      </div>
    );
  }

  // ===== COLLECTING_PHOTO =====
  if (phase === ASSISTANT_STATES.COLLECTING_PHOTO) {
    return (
      <Card
        style={{
          border: '2px solid #34d399',
          background: 'linear-gradient(180deg,rgba(236,253,245,0.8) 0%,#fff 100%)',
          borderRadius: '1rem',
          padding: '1.5rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', marginBottom: '1.25rem' }}>
          <div style={{ width: 40, height: 40, borderRadius: '50%', background: 'linear-gradient(135deg,#10b981 0%,#059669 100%)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Camera size={20} color="#fff" />
          </div>
          <div>
            <h3 style={{ margin: 0, fontSize: '1.1rem', color: '#065f46', fontWeight: 700 }}>
              {t('assistant.photoStepTitle', 'Photo Evidence (Optional)')}
            </h3>
            <p style={{ margin: 0, fontSize: '0.8rem', color: '#047857' }}>
              {t('assistant.photoStepSubtitle', 'Attach a photo of the issue to help officers assess it faster.')}
            </p>
          </div>
        </div>

        <input type="file" ref={photoInputRef} accept="image/*" style={{ display: 'none' }} onChange={handlePhotoSelect} multiple />
        <input type="file" ref={cameraInputRef} accept="image/*" capture="environment" style={{ display: 'none' }} onChange={handlePhotoSelect} />

        {photos.length > 0 && (
          <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', marginBottom: '1rem' }}>
            {photos.map((p, idx) => (
              <div key={idx} style={{ position: 'relative', width: 80, height: 80, borderRadius: '0.5rem', overflow: 'hidden', border: '1px solid #cbd5e1' }}>
                <img src={URL.createObjectURL(p)} alt="Evidence" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                <button
                  type="button"
                  onClick={() => handleRemovePhoto(idx)}
                  style={{ position: 'absolute', top: 2, right: 2, background: 'rgba(239,68,68,0.9)', color: '#fff', border: 'none', borderRadius: '50%', width: 20, height: 20, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                >
                  <Trash2 size={12} />
                </button>
              </div>
            ))}
          </div>
        )}

        {photoError && (
          <div style={{ color: '#b91c1c', fontSize: '0.85rem', marginBottom: '0.75rem' }}>{photoError}</div>
        )}

        {isAttachingPhoto && (
          <div style={{ color: '#047857', fontSize: '0.85rem', marginBottom: '0.75rem', fontWeight: 600 }}>
            {t('common.loading', 'Attaching photo…')}
          </div>
        )}

        <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', marginBottom: '1.25rem' }}>
          <Button variant="outline" size="sm" onClick={() => cameraInputRef.current?.click()} style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
            <Camera size={15} /> {t('assistant.takePhoto', 'Take Photo')}
          </Button>
          <Button variant="outline" size="sm" onClick={() => photoInputRef.current?.click()} style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
            <Upload size={15} /> {t('assistant.uploadPhoto', 'Upload Photo')}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => handleListenVoiceCommand(handlePhotoVoiceCommand)}
            style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}
          >
            <Mic size={15} color={isVoiceCommandListening ? '#ef4444' : 'currentColor'} />
            {isVoiceCommandListening ? t('common.listening', 'Listening…') : t('voice.speakChoice', 'Speak Choice')}
          </Button>
        </div>

        <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'space-between', alignItems: 'center' }}>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setPhase(ASSISTANT_STATES.COLLECTING_GPS);
              speakText(t('assistant.questionGps', 'May we use your current location to help identify the problem area?'));
            }}
            style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', color: '#64748b' }}
          >
            <ArrowLeft size={14} /> {t('common.back', 'Back to Location')}
          </Button>
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <Button variant="outline" onClick={handleSkipPhoto} style={{ color: '#6b7280' }}>
              {t('assistant.skipPhoto', 'Skip Photo')}
            </Button>
            <Button
              variant="primary"
              onClick={handleProceedFromPhoto}
              disabled={isAttachingPhoto}
              style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}
            >
              {isAttachingPhoto ? t('common.loading', 'Attaching…') : t('assistant.proceedToReview', 'Proceed to Review')} <ArrowRight size={16} />
            </Button>
          </div>
        </div>
      </Card>
    );
  }

  const optionButtonStyle = (isSelected) => ({
    padding: '0.6rem 1rem',
    borderRadius: '0.625rem',
    background: isSelected ? '#ECFDF5' : '#FFFFFF',
    border: isSelected ? '1.5px solid #059669' : '1px solid #E2E8F0',
    color: isSelected ? '#065F46' : '#334155',
    fontSize: '0.85rem',
    fontWeight: isSelected ? 600 : 500,
    cursor: 'pointer',
    display: 'inline-flex',
    alignItems: 'center',
    gap: '0.45rem',
    transition: 'all 0.15s ease',
    boxShadow: isSelected ? '0 2px 8px rgba(16, 185, 129, 0.2)' : '0 1px 2px rgba(0, 0, 0, 0.04)',
  });

  const isVoiceOnlyQuestion =
    questionStep === QUESTION_STEPS.PROBLEM ||
    questionStep === QUESTION_STEPS.DURATION ||
    questionStep === QUESTION_STEPS.LANDMARK;

  const renderDynamicOptions = () => {
    switch (questionStep) {
      case QUESTION_STEPS.PROBLEM:
      case QUESTION_STEPS.CATEGORY:
        return null;

      case QUESTION_STEPS.PROBLEM_TYPE: {
        const activeCat = draftRef.current?.category || draft.category;
        const problemTypes = getProblemTypesForCategory(activeCat);
        const selectedProblemType = draftRef.current?.problemType || draft.problemType;
        return (
          <div style={{ marginTop: '1rem', borderTop: '1px solid #E2E8F0', paddingTop: '1rem' }}>
            <div style={{ fontSize: '0.82rem', fontWeight: 600, color: '#475569', marginBottom: '0.65rem' }}>
              {t('assistant.selectProblemType', 'Select a problem type from the options below:')}
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.55rem' }}>
              {problemTypes.map((pt) => {
                const isSelected = selectedProblemType === pt;
                return (
                  <button
                    type="button"
                    key={pt}
                    onClick={() => {
                      setDraft((prev) => ({ ...prev, problemType: pt }));
                      if (draftRef.current) draftRef.current.problemType = pt;
                    }}
                    style={optionButtonStyle(isSelected)}
                  >
                    {isSelected ? (
                      <CheckCircle2 size={15} style={{ color: '#059669', flexShrink: 0 }} />
                    ) : (
                      <Sparkles size={14} style={{ color: '#94A3B8', flexShrink: 0 }} />
                    )}
                    <span>{pt}</span>
                  </button>
                );
              })}
            </div>
            <div style={{ marginTop: '1.25rem', display: 'flex', justifyContent: 'flex-end' }}>
              <Button
                variant="primary"
                size="md"
                disabled={!selectedProblemType}
                onClick={() => {
                  if (selectedProblemType) {
                    handleSelectOption('problemType', selectedProblemType);
                  }
                }}
                style={{
                  background: selectedProblemType
                    ? 'linear-gradient(135deg, #10b981 0%, #059669 100%)'
                    : '#94A3B8',
                  color: '#FFFFFF',
                  fontWeight: 600,
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.4rem',
                }}
              >
                <span>{t('common.continue', 'Continue')}</span>
                <ArrowRight size={15} />
              </Button>
            </div>
          </div>
        );
      }

      case QUESTION_STEPS.DURATION:
        return null;

      case QUESTION_STEPS.DISTRICT: {
        const filteredDistricts = districts.filter((d) =>
          d.toLowerCase().includes(districtFilter.toLowerCase().trim())
        );
        const selectedDist = draftRef.current?.district || draft.district;
        return (
          <div style={{ marginTop: '1rem', borderTop: '1px solid #E2E8F0', paddingTop: '1rem' }}>
            {/* Search input with inline microphone button for voice search */}
            <div style={{ position: 'relative', marginBottom: '0.75rem' }}>
              <Search size={16} style={{ position: 'absolute', left: '0.85rem', top: '50%', transform: 'translateY(-50%)', color: '#64748B' }} />
              <input
                type="text"
                value={districtFilter}
                onChange={(e) => setDistrictFilter(e.target.value)}
                placeholder={t('assistant.searchDistrictVoice', 'Type or tap mic to speak district...')}
                style={{
                  width: '100%',
                  padding: '0.65rem 2.85rem 0.65rem 2.35rem',
                  borderRadius: '0.5rem',
                  border: '1.5px solid #CBD5E1',
                  background: '#FFFFFF',
                  color: '#0F172A',
                  fontSize: '0.9rem',
                  boxSizing: 'border-box',
                  outline: 'none',
                }}
              />
              <button
                type="button"
                onClick={() => {
                  if (isLocVoiceSearching && locSearchTarget === 'district') {
                    handleStopLocationVoiceSearch();
                  } else {
                    handleStartLocationVoiceSearch('district');
                  }
                }}
                title={t('voice.searchByVoice', 'Search district by voice')}
                aria-label="Voice search district"
                style={{
                  position: 'absolute',
                  right: '0.4rem',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  width: 32,
                  height: 32,
                  borderRadius: '50%',
                  border: isLocVoiceSearching && locSearchTarget === 'district' ? '1.5px solid #EF4444' : '1px solid #10B981',
                  background: isLocVoiceSearching && locSearchTarget === 'district' ? '#FEE2E2' : '#ECFDF5',
                  color: isLocVoiceSearching && locSearchTarget === 'district' ? '#EF4444' : '#059669',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                }}
              >
                {isLocVoiceSearching && locSearchTarget === 'district' ? (
                  <MicOff size={15} />
                ) : (
                  <Mic size={15} />
                )}
              </button>
            </div>

            {/* Listening / processing indicator for district voice search */}
            {isLocVoiceSearching && locSearchTarget === 'district' && (
              <div
                style={{
                  marginBottom: '0.75rem',
                  padding: '0.6rem 0.85rem',
                  background: '#ECFDF5',
                  border: '1px solid #A7F3D0',
                  borderRadius: '0.5rem',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  color: '#065F46',
                  fontSize: '0.82rem',
                  fontWeight: 600,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <span
                    style={{
                      display: 'inline-block',
                      width: 8,
                      height: 8,
                      borderRadius: '50%',
                      background: '#10B981',
                      animation: 'pulse 1s infinite',
                    }}
                  />
                  <span>{t('assistant.voiceSearching', 'Listening for district name… speak now.')}</span>
                </div>
                <button
                  type="button"
                  onClick={handleStopLocationVoiceSearch}
                  style={{
                    background: '#DC2626',
                    border: 'none',
                    borderRadius: '0.35rem',
                    color: '#FFFFFF',
                    padding: '0.2rem 0.55rem',
                    fontSize: '0.75rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  {t('common.done', 'Done')}
                </button>
              </div>
            )}
            {locVoiceProcessing && locSearchTarget === 'district' && (
              <div
                style={{
                  marginBottom: '0.75rem',
                  padding: '0.5rem 0.75rem',
                  background: '#F8FAFC',
                  border: '1px solid #E2E8F0',
                  borderRadius: '0.5rem',
                  color: '#059669',
                  fontSize: '0.82rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.4rem',
                }}
              >
                <RefreshCw size={13} style={{ animation: 'spin 1s linear infinite' }} />
                <span>{t('assistant.voiceSearchProcessing', 'Searching district by voice…')}</span>
              </div>
            )}

            {/* Registered districts list */}
            {filteredDistricts.length === 0 ? (
              <div style={{ padding: '0.75rem', textAlign: 'center', color: '#64748B', fontSize: '0.82rem' }}>
                {t('assistant.noDistrictsFound', `No districts found matching "${districtFilter}"`, { query: districtFilter })}
              </div>
            ) : (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem', maxHeight: '180px', overflowY: 'auto' }}>
                {filteredDistricts.map((d) => {
                  const isSelected = selectedDist?.toLowerCase() === d.toLowerCase();
                  return (
                    <button
                      type="button"
                      key={d}
                      onClick={() => handleSelectOption('district', d)}
                      style={optionButtonStyle(isSelected)}
                    >
                      <MapPin size={13} style={{ color: isSelected ? '#059669' : '#10B981' }} />
                      <span>{d}</span>
                      {isSelected && <Check size={12} style={{ color: '#059669', marginLeft: '0.2rem' }} />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        );
      }

      case QUESTION_STEPS.VILLAGE: {
        const activeDistrict = draftRef.current?.district || draft.district;
        if (!activeDistrict) {
          return (
            <div style={{ marginTop: '1rem', borderTop: '1px solid #E2E8F0', paddingTop: '1rem', textAlign: 'center' }}>
              <p style={{ margin: '0 0 0.5rem 0', color: '#D97706', fontSize: '0.85rem', fontWeight: 600 }}>
                {t('assistant.selectDistrictFirst', 'Please select a district first.')}
              </p>
              <button
                type="button"
                onClick={handleChangeDistrict}
                style={{
                  ...optionButtonStyle(false),
                  background: '#ECFDF5',
                  borderColor: '#10B981',
                  color: '#065F46',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.35rem',
                }}
              >
                <MapPin size={13} />
                <span>{t('assistant.changeDistrict', 'Select District')}</span>
              </button>
            </div>
          );
        }

        const validVillages = getVillagesForDistrict(activeDistrict);
        const filteredVillages = validVillages.filter((v) =>
          v.toLowerCase().includes(villageFilter.toLowerCase().trim())
        );
        const selectedVillage = draftRef.current?.village || draft.village;

        return (
          <div style={{ marginTop: '1rem', borderTop: '1px solid #E2E8F0', paddingTop: '1rem' }}>
            {/* Context header */}
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: '0.75rem',
                padding: '0.45rem 0.75rem',
                background: '#F0FDF4',
                borderRadius: '0.5rem',
                border: '1px solid #BBF7D0',
                fontSize: '0.82rem',
              }}
            >
              <span style={{ color: '#166534', fontWeight: 600 }}>
                {t('assistant.showingVillagesForDistrict', `Villages for: ${activeDistrict}`, { district: activeDistrict })}
              </span>
              <button
                type="button"
                onClick={handleChangeDistrict}
                style={{
                  background: 'none',
                  border: 'none',
                  color: '#059669',
                  cursor: 'pointer',
                  fontWeight: 600,
                  fontSize: '0.78rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.25rem',
                }}
              >
                <Edit3 size={12} />
                {t('assistant.changeDistrict', 'Change District')}
              </button>
            </div>

            {/* Mismatch warning banner */}
            {mismatchWarning && (
              <div
                style={{
                  marginBottom: '0.75rem',
                  padding: '0.75rem',
                  background: '#FFFBEB',
                  border: '1px solid #FDE68A',
                  borderRadius: '0.5rem',
                  fontSize: '0.82rem',
                  color: '#92400E',
                }}
              >
                <p style={{ margin: '0 0 0.5rem 0', fontWeight: 600 }}>
                  {t(
                    'assistant.villageMismatchDistrict',
                    `"${mismatchWarning.spokenVillage}" is located in ${mismatchWarning.otherDistrict}, not ${mismatchWarning.currentDistrict}.`,
                    {
                      village: mismatchWarning.spokenVillage,
                      otherDistrict: mismatchWarning.otherDistrict,
                      currentDistrict: mismatchWarning.currentDistrict,
                    }
                  )}
                </p>
                <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    onClick={() => {
                      const otherDist = mismatchWarning.otherDistrict;
                      const targetVillage = mismatchWarning.spokenVillage;
                      setMismatchWarning(null);
                      locationAsyncSeqRef.current++;
                      handleSelectOption('district', otherDist);
                      setTimeout(() => {
                        handleSelectOption('village', targetVillage);
                      }, 50);
                    }}
                    style={{
                      ...optionButtonStyle(true),
                      background: '#D97706',
                      borderColor: '#F59E0B',
                      color: '#FFFFFF',
                    }}
                  >
                    {t('assistant.switchToOtherDistrict', `Switch to ${mismatchWarning.otherDistrict}`, {
                      district: mismatchWarning.otherDistrict,
                    })}
                  </button>
                  <button
                    type="button"
                    onClick={() => setMismatchWarning(null)}
                    style={optionButtonStyle(false)}
                  >
                    {t('assistant.stayInCurrentDistrict', `Stay in ${mismatchWarning.currentDistrict}`, {
                      district: mismatchWarning.currentDistrict,
                    })}
                  </button>
                </div>
              </div>
            )}

            {/* Ambiguous candidates banner */}
            {ambiguousVillages && ambiguousVillages.length > 0 && (
              <div
                style={{
                  marginBottom: '0.75rem',
                  padding: '0.65rem 0.75rem',
                  background: '#F0FDF4',
                  border: '1px solid #86EFAC',
                  borderRadius: '0.5rem',
                }}
              >
                <div style={{ fontSize: '0.8rem', fontWeight: 600, color: '#166534', marginBottom: '0.45rem' }}>
                  {t('assistant.multipleVillagesMatch', 'Multiple matching villages found. Please select your village:')}
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
                  {ambiguousVillages.map((cand) => (
                    <button
                      type="button"
                      key={cand}
                      onClick={() => {
                        setAmbiguousVillages([]);
                        handleSelectOption('village', cand);
                      }}
                      style={optionButtonStyle(false)}
                    >
                      <MapPin size={12} style={{ color: '#059669' }} />
                      <span>{cand}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Search input with inline microphone button for voice search */}
            <div style={{ position: 'relative', marginBottom: '0.75rem' }}>
              <Search size={16} style={{ position: 'absolute', left: '0.85rem', top: '50%', transform: 'translateY(-50%)', color: '#64748B' }} />
              <input
                type="text"
                value={villageFilter}
                onChange={(e) => setVillageFilter(e.target.value)}
                placeholder={t('assistant.searchVillageVoice', 'Type or tap mic to speak village / area...')}
                style={{
                  width: '100%',
                  padding: '0.65rem 2.85rem 0.65rem 2.35rem',
                  borderRadius: '0.5rem',
                  border: '1.5px solid #CBD5E1',
                  background: '#FFFFFF',
                  color: '#0F172A',
                  fontSize: '0.9rem',
                  boxSizing: 'border-box',
                  outline: 'none',
                }}
              />
              <button
                type="button"
                onClick={() => {
                  if (isLocVoiceSearching && locSearchTarget === 'village') {
                    handleStopLocationVoiceSearch();
                  } else {
                    handleStartLocationVoiceSearch('village');
                  }
                }}
                title={t('voice.searchByVoice', 'Search village by voice')}
                aria-label="Voice search village"
                style={{
                  position: 'absolute',
                  right: '0.4rem',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  width: 32,
                  height: 32,
                  borderRadius: '50%',
                  border: isLocVoiceSearching && locSearchTarget === 'village' ? '1.5px solid #EF4444' : '1px solid #10B981',
                  background: isLocVoiceSearching && locSearchTarget === 'village' ? '#FEE2E2' : '#ECFDF5',
                  color: isLocVoiceSearching && locSearchTarget === 'village' ? '#EF4444' : '#059669',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                }}
              >
                {isLocVoiceSearching && locSearchTarget === 'village' ? (
                  <MicOff size={15} />
                ) : (
                  <Mic size={15} />
                )}
              </button>
            </div>

            {/* Listening / processing indicator for village voice search */}
            {isLocVoiceSearching && locSearchTarget === 'village' && (
              <div
                style={{
                  marginBottom: '0.75rem',
                  padding: '0.6rem 0.85rem',
                  background: '#ECFDF5',
                  border: '1px solid #A7F3D0',
                  borderRadius: '0.5rem',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  color: '#065F46',
                  fontSize: '0.82rem',
                  fontWeight: 600,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <span
                    style={{
                      display: 'inline-block',
                      width: 8,
                      height: 8,
                      borderRadius: '50%',
                      background: '#10B981',
                      animation: 'pulse 1s infinite',
                    }}
                  />
                  <span>{t('assistant.voiceSearching', 'Listening for village name… speak now.')}</span>
                </div>
                <button
                  type="button"
                  onClick={handleStopLocationVoiceSearch}
                  style={{
                    background: '#DC2626',
                    border: 'none',
                    borderRadius: '0.35rem',
                    color: '#FFFFFF',
                    padding: '0.2rem 0.55rem',
                    fontSize: '0.75rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  {t('common.done', 'Done')}
                </button>
              </div>
            )}
            {locVoiceProcessing && locSearchTarget === 'village' && (
              <div
                style={{
                  marginBottom: '0.75rem',
                  padding: '0.5rem 0.75rem',
                  background: '#F8FAFC',
                  border: '1px solid #E2E8F0',
                  borderRadius: '0.5rem',
                  color: '#059669',
                  fontSize: '0.82rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.4rem',
                }}
              >
                <RefreshCw size={13} style={{ animation: 'spin 1s linear infinite' }} />
                <span>{t('assistant.voiceSearchProcessing', 'Searching village by voice…')}</span>
              </div>
            )}

            {/* Filtered villages list */}
            {filteredVillages.length === 0 ? (
              <div style={{ padding: '0.75rem', textAlign: 'center', color: '#64748B', fontSize: '0.82rem' }}>
                {t(
                  'assistant.noVillagesFound',
                  `No villages found in ${activeDistrict} matching "${villageFilter}"`,
                  { district: activeDistrict, query: villageFilter }
                )}
              </div>
            ) : (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem', maxHeight: '180px', overflowY: 'auto' }}>
                {filteredVillages.slice(0, 50).map((v) => {
                  const isSelected = selectedVillage?.toLowerCase() === v.toLowerCase();
                  return (
                    <button
                      type="button"
                      key={v}
                      onClick={() => handleSelectOption('village', v)}
                      style={optionButtonStyle(isSelected)}
                    >
                      <MapPin size={12} style={{ color: isSelected ? '#059669' : '#10B981' }} />
                      <span>{v}</span>
                      {isSelected && <Check size={12} style={{ color: '#059669', marginLeft: '0.2rem' }} />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        );
      }

      case QUESTION_STEPS.LANDMARK: {
        return (
          <div style={{ marginTop: '0.85rem', display: 'flex', justifyContent: 'flex-start' }}>
            <button
              type="button"
              onClick={() => handleSelectOption('landmark', 'No specific landmark')}
              style={{
                padding: '0.5rem 0.9rem',
                borderRadius: '0.5rem',
                background: '#F8FAFC',
                border: '1px solid #CBD5E1',
                color: '#64748B',
                fontSize: '0.82rem',
                fontWeight: 500,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.35rem',
                transition: 'all 0.15s ease',
              }}
              onMouseEnter={(e) => { e.currentTarget.style.background = '#F1F5F9'; }}
              onMouseLeave={(e) => { e.currentTarget.style.background = '#F8FAFC'; }}
            >
              <span>{t('assistant.skipLandmark', 'Skip Landmark (Optional)')}</span>
              <ArrowRight size={13} />
            </button>
          </div>
        );
      }

      case QUESTION_STEPS.VISIBILITY: {
        const selectedVis = draftRef.current?.visibility || draft.visibility || 'PUBLIC';
        const visibilityOptions = [
          {
            value: 'PUBLIC',
            label: t('visibility.public', 'Public'),
            desc: t('visibility.publicDesc', 'Visible to citizens in public feed and community updates'),
            icon: Globe,
          },
          {
            value: 'PRIVATE',
            label: t('visibility.private', 'Private'),
            desc: t('visibility.privateDesc', 'Visible only to you and assigned municipal resolution officers'),
            icon: Lock,
          },
          {
            value: 'SENSITIVE',
            label: t('visibility.sensitive', 'Sensitive / Confidential'),
            desc: t('visibility.sensitiveDesc', 'High confidentiality grievance handling with restricted officer access'),
            icon: Shield,
          },
        ];

        return (
          <div style={{ marginTop: '1rem', borderTop: '1px solid #E2E8F0', paddingTop: '1rem' }}>
            <div style={{ fontSize: '0.82rem', fontWeight: 600, color: '#475569', marginBottom: '0.75rem' }}>
              {t('assistant.selectVisibility', 'Select who can view this grievance:')}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.75rem' }}>
              {visibilityOptions.map((opt) => {
                const isSelected = selectedVis === opt.value;
                const IconComponent = opt.icon;
                return (
                  <button
                    type="button"
                    key={opt.value}
                    onClick={() => {
                      setDraft((prev) => ({ ...prev, visibility: opt.value }));
                      if (draftRef.current) draftRef.current.visibility = opt.value;
                    }}
                    style={{
                      padding: '1rem',
                      borderRadius: '0.75rem',
                      background: isSelected ? '#ECFDF5' : '#FFFFFF',
                      border: isSelected ? '2px solid #059669' : '1px solid #E2E8F0',
                      cursor: 'pointer',
                      textAlign: 'left',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.45rem',
                      boxShadow: isSelected ? '0 4px 12px rgba(16, 185, 129, 0.18)' : '0 1px 3px rgba(0, 0, 0, 0.05)',
                      transition: 'all 0.15s ease',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                        <div
                          style={{
                            width: 32,
                            height: 32,
                            borderRadius: '0.5rem',
                            background: isSelected ? '#10B981' : '#F1F5F9',
                            color: isSelected ? '#FFFFFF' : '#64748B',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                          }}
                        >
                          <IconComponent size={16} />
                        </div>
                        <span style={{ fontSize: '0.95rem', fontWeight: 700, color: isSelected ? '#065F46' : '#1E293B' }}>
                          {opt.label}
                        </span>
                      </div>
                      {isSelected && <CheckCircle2 size={18} style={{ color: '#059669' }} />}
                    </div>
                    <p style={{ margin: 0, fontSize: '0.78rem', color: isSelected ? '#047857' : '#64748B', lineHeight: 1.4 }}>
                      {opt.desc}
                    </p>
                  </button>
                );
              })}
            </div>
            <div style={{ marginTop: '1.25rem', display: 'flex', justifyContent: 'flex-end' }}>
              <Button
                variant="primary"
                size="md"
                onClick={() => handleSelectOption('visibility', selectedVis)}
                style={{
                  background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
                  color: '#FFFFFF',
                  fontWeight: 600,
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.4rem',
                  padding: '0.65rem 1.4rem',
                }}
              >
                <span>{t('assistant.proceedToReview', 'Continue to Review')}</span>
                <ArrowRight size={16} />
              </Button>
            </div>
          </div>
        );
      }

      default:
        return null;
    }
  };

  // ===== MAIN CONVERSATION SCREEN =====
  return (
    <Card
      style={{
        border: '1.5px solid #10b981',
        background: '#FFFFFF',
        boxShadow: '0 4px 20px rgba(16, 185, 129, 0.08)',
        borderRadius: '1rem',
        padding: '1.5rem',
        marginBottom: '2rem',
        position: 'relative',
        color: '#0F172A',
      }}
    >
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', borderBottom: '1px solid #E2E8F0', paddingBottom: '1rem', marginBottom: '1.25rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
          <div style={{ width: 42, height: 42, borderRadius: '50%', background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 4px 14px rgba(16, 185, 129, 0.25)' }}>
            <Sparkles size={22} color="#fff" />
          </div>
          <div>
            <h3 style={{ margin: 0, fontSize: '1.1rem', color: '#065F46', fontWeight: 700 }}>
              {t('assistant.conversationalVoiceAssistant', 'Voice Complaint Assistant')}
            </h3>
            <p style={{ margin: 0, fontSize: '0.78rem', color: '#047857' }}>
              {t('assistant.guidedVoiceIntake', 'Speak or select your answers in your language')}
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center', flexWrap: 'wrap' }}>
          {languages.map((l) => (
            <button
              key={l.code}
              type="button"
              onClick={() => handleLanguageChange(l.code)}
              style={{
                padding: '0.35rem 0.75rem',
                borderRadius: '9999px',
                fontSize: '0.75rem',
                fontWeight: currentLanguage === l.code ? 700 : 500,
                border: currentLanguage === l.code ? '1.5px solid #047857' : '1px solid #CBD5E1',
                background: currentLanguage === l.code ? '#059669' : '#F8FAFC',
                color: currentLanguage === l.code ? '#FFFFFF' : '#475569',
                cursor: 'pointer',
                transition: 'all 0.18s ease',
              }}
            >
              {l.nativeName}
            </button>
          ))}
          {onCancel && (
            <button
              type="button"
              onClick={handleCancel}
              style={{
                padding: '0.35rem 0.75rem',
                borderRadius: '9999px',
                fontSize: '0.75rem',
                fontWeight: 600,
                border: '1px solid #FECACA',
                background: '#FEF2F2',
                color: '#DC2626',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '0.2rem',
              }}
            >
              <X size={12} />
              <span>{t('assistant.cancelConversation', 'Cancel')}</span>
            </button>
          )}
        </div>
      </div>

      {/* Main Content Area */}
      <div style={{ padding: '0.5rem 0 1rem' }}>
        {/* Question banner */}
        <div
          style={{
            maxWidth: '680px',
            margin: '0 auto 1.25rem',
            padding: '1.25rem',
            background: '#F8FAFC',
            borderRadius: '0.85rem',
            border: '1px solid #E2E8F0',
            boxShadow: '0 2px 8px rgba(0, 0, 0, 0.04)',
            textAlign: 'left',
          }}
        >
          {/* Step label & progress indicator */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: '0.65rem',
              flexWrap: 'wrap',
              gap: '0.5rem',
            }}
          >
            <span
              style={{
                fontSize: '0.75rem',
                textTransform: 'uppercase',
                letterSpacing: '0.05em',
                fontWeight: 700,
                color: isSpeaking ? '#2563EB' : isRecording ? '#DC2626' : phase === ASSISTANT_STATES.TRANSCRIBING ? '#D97706' : '#059669',
              }}
            >
              {isSpeaking
                ? t('assistant.speakingQuestion', 'Assistant is speaking…')
                : isRecording
                ? `${t('assistant.recordingAnswer', 'Recording')} — ${formatDuration(elapsedSeconds)}`
                : phase === ASSISTANT_STATES.TRANSCRIBING
                ? t('assistant.transcribingAnswer', 'Transcribing your answer…')
                : getStepLabel(questionStep)}
            </span>
            {QUESTION_ORDER.indexOf(questionStep) !== -1 && (
              <span
                style={{
                  fontSize: '0.75rem',
                  fontWeight: 600,
                  color: '#065F46',
                  background: '#ECFDF5',
                  border: '1px solid #A7F3D0',
                  padding: '0.2rem 0.65rem',
                  borderRadius: '9999px',
                }}
              >
                {t('assistant.questionProgress', `Question ${QUESTION_ORDER.indexOf(questionStep) + 1} of ${QUESTION_ORDER.length}`, {
                  current: QUESTION_ORDER.indexOf(questionStep) + 1,
                  total: QUESTION_ORDER.length,
                })}
              </span>
            )}
          </div>

          {activeCorrectionField && (
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.35rem',
                padding: '0.25rem 0.65rem',
                borderRadius: '9999px',
                background: '#FEF3C7',
                border: '1px solid #FDE68A',
                color: '#92400E',
                fontSize: '0.75rem',
                fontWeight: 700,
                marginBottom: '0.65rem',
                textTransform: 'capitalize',
              }}
            >
              <Edit3 size={11} />
              <span>
                {t('voice.correctingField', `Correcting: ${activeCorrectionField}`, { field: activeCorrectionField })}
              </span>
            </div>
          )}

          <h2 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 700, color: '#0F172A', lineHeight: 1.45 }}>
            {getQuestionText(questionStep)}
          </h2>

          {/* Dynamic options (problem types, district search, village search, landmark skip, visibility cards) */}
          {renderDynamicOptions()}

          {/* Conversational Navigation & Correction shortcuts */}
          <div
            style={{
              display: 'flex',
              gap: '0.5rem',
              alignItems: 'center',
              marginTop: '1rem',
              paddingTop: '0.75rem',
              borderTop: '1px solid #E2E8F0',
              flexWrap: 'wrap',
            }}
          >
            {getPreviousQuestionStep(questionStep) && (
              <button
                type="button"
                onClick={handleGoBack}
                style={{
                  background: '#FFFFFF',
                  border: '1px solid #CBD5E1',
                  borderRadius: '0.375rem',
                  color: '#475569',
                  padding: '0.3rem 0.65rem',
                  fontSize: '0.75rem',
                  fontWeight: 500,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.3rem',
                }}
              >
                <ArrowLeft size={12} />
                <span>{t('voice.goBack', 'Go Back')}</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleRepeatQuestion}
              style={{
                background: '#FFFFFF',
                border: '1px solid #CBD5E1',
                borderRadius: '0.375rem',
                color: '#475569',
                padding: '0.3rem 0.65rem',
                fontSize: '0.75rem',
                fontWeight: 500,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.3rem',
              }}
            >
              <Play size={12} />
              <span>{t('voice.repeatQuestion', 'Repeat Question')}</span>
            </button>
            <button
              type="button"
              onClick={handleRequestRestart}
              style={{
                background: '#FEF2F2',
                border: '1px solid #FECACA',
                borderRadius: '0.375rem',
                color: '#DC2626',
                padding: '0.3rem 0.65rem',
                fontSize: '0.75rem',
                fontWeight: 600,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.3rem',
                marginLeft: 'auto',
              }}
            >
              <RotateCcw size={12} />
              <span>{t('voice.startAgain', 'Start Again')}</span>
            </button>
          </div>
        </div>

        {/* GPS Clarification banner */}
        {gpsClarification && (
          <div
            style={{
              maxWidth: '600px',
              margin: '0 auto 1rem',
              padding: '0.85rem 1rem',
              background: '#F0FDF4',
              border: '1.5px solid #10B981',
              borderRadius: '0.65rem',
              fontSize: '0.85rem',
              color: '#065F46',
              textAlign: 'left',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontWeight: 700, marginBottom: '0.4rem' }}>
              <Compass size={16} />
              <span>{t('assistant.gpsLocationDiffers', 'GPS location differs from your selected location')}</span>
            </div>
            <p style={{ margin: '0 0 0.65rem 0', fontSize: '0.82rem', color: '#166534', lineHeight: 1.45 }}>
              GPS detected: <strong>{gpsClarification.detectedVillage}, {gpsClarification.detectedDistrict}</strong><br />
              Currently selected: <strong>{gpsClarification.currentVillage || 'None'}, {gpsClarification.currentDistrict || 'None'}</strong>
            </p>
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              <Button size="xs" variant="primary" onClick={handleUseGpsLocation}>
                {t('assistant.useGpsLocationOption', 'Use GPS Location')}
              </Button>
              <Button size="xs" variant="outline" onClick={handleKeepSelectedLocation}>
                {t('assistant.keepSelectedLocation', 'Keep Selected Location')}
              </Button>
            </div>
          </div>
        )}

        {/* Error banner */}
        {errorMessage && (
          <div
            style={{
              maxWidth: '600px',
              margin: '0 auto 1rem',
              padding: '0.75rem 1rem',
              background: '#FEF2F2',
              color: '#B91C1C',
              border: '1px solid #FECACA',
              borderRadius: '0.5rem',
              fontSize: '0.85rem',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.5rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <AlertCircle size={15} style={{ flexShrink: 0 }} />
              <span>{errorMessage}</span>
            </div>
            <button
              type="button"
              onClick={() => setErrorMessage('')}
              style={{ background: 'none', border: 'none', color: '#B91C1C', cursor: 'pointer', padding: 0 }}
            >
              <X size={14} />
            </button>
          </div>
        )}

        {/* Voice recording controls — rendered ONLY for voice-only questions */}
        {isVoiceOnlyQuestion && (
          <div style={{ maxWidth: '600px', margin: '0 auto', textAlign: 'center' }}>
            {/* SPEAKING_QUESTION: Skip to answer */}
            {isSpeaking && (
              <div style={{ display: 'flex', justifyContent: 'center', gap: '0.75rem', marginBottom: '1rem' }}>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    sarvamTtsService.stop();
                    _ttsSequence++;
                    ttsSequenceRef.current = _ttsSequence;
                    setPhase(ASSISTANT_STATES.READY_TO_LISTEN);
                  }}
                  style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}
                >
                  <VolumeX size={14} /> {t('assistant.skipSpeaking', 'Skip Speaking')}
                </Button>
              </div>
            )}

            {/* READY_TO_LISTEN: One prominent clear microphone button */}
            {phase === ASSISTANT_STATES.READY_TO_LISTEN && (
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.65rem', marginBottom: '1rem' }}>
                <button
                  type="button"
                  onClick={startRecording}
                  aria-label={t('assistant.pressMicToSpeak', 'Press microphone to start recording')}
                  style={{
                    width: 72,
                    height: 72,
                    borderRadius: '50%',
                    background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
                    color: '#FFFFFF',
                    border: 'none',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    boxShadow: '0 4px 16px rgba(16, 185, 129, 0.35)',
                    transition: 'transform 0.15s, opacity 0.15s',
                  }}
                  onMouseEnter={(e) => { e.currentTarget.style.transform = 'scale(1.05)'; }}
                  onMouseLeave={(e) => { e.currentTarget.style.transform = 'scale(1)'; }}
                >
                  <Mic size={32} />
                </button>
                <span style={{ fontSize: '0.85rem', color: '#475569', fontWeight: 500 }}>
                  {t('assistant.tapToSpeak', 'Tap the microphone to speak your answer')}
                </span>
                <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.25rem' }}>
                  <Button variant="outline" size="xs" onClick={handleRepeatQuestion} style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                    <Play size={12} /> {t('assistant.repeatQuestion', 'Replay Question')}
                  </Button>
                </div>
              </div>
            )}

            {/* REQUESTING_MIC: waiting */}
            {phase === ASSISTANT_STATES.REQUESTING_MIC && (
              <div style={{ textAlign: 'center', marginBottom: '1rem', color: '#059669', fontSize: '0.9rem', fontWeight: 500 }}>
                <RefreshCw size={18} style={{ animation: 'spin 1s linear infinite', marginRight: '0.4rem', verticalAlign: 'middle' }} />
                {t('voice.requestingMicrophone', 'Requesting microphone permission…')}
              </div>
            )}

            {/* RECORDING: active recording */}
            {isRecording && (
              <div style={{ marginBottom: '1.25rem' }}>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '0.6rem',
                    marginBottom: '0.75rem',
                    color: isSpeakingNow ? '#059669' : '#64748B',
                    fontSize: '0.85rem',
                    fontWeight: 600,
                  }}
                >
                  <span
                    style={{
                      display: 'inline-block',
                      width: '10px',
                      height: '10px',
                      borderRadius: '50%',
                      background: isSpeakingNow ? '#10B981' : '#EF4444',
                      boxShadow: isSpeakingNow ? '0 0 10px #10B981' : 'none',
                      animation: 'pulse 1s infinite',
                    }}
                  />
                  {isSpeakingNow
                    ? t('assistant.speakingDetected', 'Voice detected — listening…')
                    : t('assistant.listeningSilence', 'Listening… (pause or tap Done to finish)')}
                </div>

                {interimTranscript && (
                  <div
                    style={{
                      padding: '0.85rem 1rem',
                      background: '#F0FDF4',
                      border: '1px dashed #86EFAC',
                      borderRadius: '0.65rem',
                      marginBottom: '1rem',
                      color: '#166534',
                      fontSize: '0.92rem',
                      fontStyle: 'italic',
                      textAlign: 'left',
                    }}
                  >
                    <span style={{ fontSize: '0.72rem', fontWeight: 700, color: '#059669', display: 'block', marginBottom: '0.25rem', textTransform: 'uppercase' }}>
                      {t('assistant.livePreview', 'Live Preview')}:
                    </span>
                    "{interimTranscript}"
                  </div>
                )}

                <div style={{ display: 'flex', justifyContent: 'center', gap: '0.75rem' }}>
                  <Button
                    variant="danger"
                    size="lg"
                    onClick={stopRecording}
                    style={{ fontWeight: 700, padding: '0.65rem 1.75rem', display: 'flex', alignItems: 'center', gap: '0.4rem', background: '#DC2626' }}
                  >
                    <MicOff size={18} />
                    {t('assistant.doneSpeaking', 'Done Speaking')} ({formatDuration(elapsedSeconds)})
                  </Button>
                </div>
              </div>
            )}

            {/* TRANSCRIBING: spinner */}
            {phase === ASSISTANT_STATES.TRANSCRIBING && (
              <div style={{ textAlign: 'center', marginBottom: '1rem', color: '#059669', fontSize: '0.9rem', fontWeight: 600 }}>
                <RefreshCw size={18} style={{ animation: 'spin 1.2s linear infinite', marginRight: '0.4rem', verticalAlign: 'middle' }} />
                {t('assistant.transcribingAnswer', 'Transcribing your answer…')}
              </div>
            )}

            {/* CONFIRMING_ANSWER: preview transcript with Retry and Accept & Continue */}
            {phase === ASSISTANT_STATES.CONFIRMING_ANSWER && (
              <div
                style={{
                  margin: '0 auto 1.25rem',
                  padding: '1.25rem',
                  background: '#F8FAFC',
                  border: '1.5px solid #10B981',
                  borderRadius: '0.75rem',
                  textAlign: 'left',
                  boxShadow: '0 4px 12px rgba(16, 185, 129, 0.1)',
                }}
              >
                {isAutoAdvancing && (
                  <div
                    style={{
                      marginBottom: '0.85rem',
                      padding: '0.5rem 0.75rem',
                      background: '#ECFDF5',
                      border: '1px solid #A7F3D0',
                      borderRadius: '0.5rem',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      color: '#065F46',
                      fontSize: '0.82rem',
                      fontWeight: 600,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                      <Check size={14} />
                      <span>{t('assistant.autoAdvancing', 'Answer confirmed automatically. Moving forward…')}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        if (autoAdvanceTimerRef.current) {
                          clearTimeout(autoAdvanceTimerRef.current);
                          autoAdvanceTimerRef.current = null;
                        }
                        setIsAutoAdvancing(false);
                      }}
                      style={{
                        background: 'none',
                        border: 'none',
                        color: '#64748B',
                        cursor: 'pointer',
                        fontSize: '0.75rem',
                        textDecoration: 'underline',
                      }}
                    >
                      {t('common.pause', 'Pause')}
                    </button>
                  </div>
                )}

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.65rem' }}>
                  <span style={{ fontSize: '0.78rem', fontWeight: 700, color: '#065F46', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                    {t('voice.recognizedTranscript', 'Recognized Answer')}:
                  </span>
                  <button
                    type="button"
                    onClick={handleRetryRecording}
                    style={{ fontSize: '0.75rem', color: '#DC2626', background: 'none', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.2rem', fontWeight: 600 }}
                  >
                    <RotateCcw size={12} /> {t('assistant.retryAnswer', 'Retry')}
                  </button>
                </div>

                <p style={{ margin: 0, fontSize: '0.98rem', color: '#0F172A', fontStyle: 'italic', lineHeight: 1.5, background: '#FFFFFF', padding: '0.75rem', borderRadius: '0.5rem', border: '1px solid #E2E8F0' }}>
                  "{currentTranscript || t('review.noSpeechDetected', 'No speech recognized.')}"
                </p>

                <div style={{ display: 'flex', gap: '0.5rem', marginTop: '1rem', justifyContent: 'flex-end' }}>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleRetryRecording}
                    style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', color: '#DC2626', borderColor: '#FECACA' }}
                  >
                    <RotateCcw size={14} /> {t('assistant.retryAnswer', 'Retry Recording')}
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => handleAcceptAnswer()}
                    disabled={!currentTranscript}
                    style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)', color: '#FFFFFF', fontWeight: 600 }}
                  >
                    <Check size={15} /> {t('assistant.acceptAnswer', 'Accept & Continue')}
                  </Button>
                </div>
              </div>
            )}

            {/* ERROR phase: recoverable */}
            {phase === ASSISTANT_STATES.ERROR && (
              <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'center', marginBottom: '1rem' }}>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={handleRetryRecording}
                  style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', background: '#059669', color: '#FFFFFF' }}
                >
                  <RotateCcw size={14} /> {t('assistant.retryAnswer', 'Retry Recording')}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleRepeatQuestion}
                  style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}
                >
                  <Play size={14} /> {t('assistant.repeatQuestion', 'Replay Question')}
                </Button>
              </div>
            )}
          </div>
        )}

        {/* Progress chips for accepted answers */}
        {transcriptHistory.length > 0 && (
          <div style={{ maxWidth: '680px', margin: '0.75rem auto 0', textAlign: 'left' }}>
            <p style={{ fontSize: '0.75rem', fontWeight: 600, color: '#64748B', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '0.35rem' }}>
              {t('assistant.answersCollected', 'Answers collected')}
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
              {transcriptHistory.map((h, i) => (
                <span
                  key={i}
                  style={{
                    fontSize: '0.75rem',
                    padding: '0.2rem 0.65rem',
                    borderRadius: '9999px',
                    background: '#ECFDF5',
                    color: '#065F46',
                    border: '1px solid #A7F3D0',
                    fontWeight: 600,
                  }}
                >
                  <Check size={10} style={{ marginRight: '0.25rem', verticalAlign: 'middle', color: '#059669' }} />
                  {getStepLabel(h.step)}
                </span>
              ))}
            </div>
          </div>
        )}

        {/* Confirmed Location banner with quick edit actions */}
        {(draft.district || draft.village) && (
          <div
            style={{
              maxWidth: '680px',
              margin: '0.85rem auto 0',
              padding: '0.65rem 0.85rem',
              background: '#F0FDF4',
              border: '1px solid #BBF7D0',
              borderRadius: '0.5rem',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '0.5rem',
              fontSize: '0.82rem',
              textAlign: 'left',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', color: '#166534' }}>
              <MapPin size={15} style={{ color: '#059669', flexShrink: 0 }} />
              <span>
                <strong>{t('assistant.selectedLocation', 'Selected Location')}:</strong>{' '}
                {draft.village ? `${draft.village}, ` : ''}{draft.district || '—'}
              </span>
            </div>
            <div style={{ display: 'flex', gap: '0.35rem' }}>
              {draft.village && (
                <button
                  type="button"
                  onClick={handleChangeVillage}
                  style={{
                    background: '#FFFFFF',
                    border: '1px solid #A7F3D0',
                    borderRadius: '0.35rem',
                    color: '#065F46',
                    cursor: 'pointer',
                    padding: '0.25rem 0.55rem',
                    fontSize: '0.72rem',
                    fontWeight: 600,
                  }}
                >
                  {t('assistant.changeVillage', 'Change Village')}
                </button>
              )}
              {draft.district && (
                <button
                  type="button"
                  onClick={handleChangeDistrict}
                  style={{
                    background: '#FFFFFF',
                    border: '1px solid #CBD5E1',
                    borderRadius: '0.35rem',
                    color: '#475569',
                    cursor: 'pointer',
                    padding: '0.25rem 0.55rem',
                    fontSize: '0.72rem',
                    fontWeight: 600,
                  }}
                >
                  {t('assistant.changeDistrict', 'Change District')}
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Bottom bar with draft summary */}
      <div style={{ borderTop: '1px solid #E2E8F0', paddingTop: '0.75rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.78rem', color: '#64748B' }}>
        <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap' }}>
          <span><strong>{t('common.category', 'Category')}:</strong> {draft.category ? (CATEGORIES[draft.category.toUpperCase()]?.name || draft.category) : '—'}</span>
          <span><strong>{t('common.problemType', 'Type')}:</strong> {draft.problemType || '—'}</span>
          <span><strong>{t('common.district', 'District')}:</strong> {draft.district || '—'}</span>
          <span><strong>{t('common.village', 'Village')}:</strong> {draft.village || '—'}</span>
          <span><strong>{t('visibility.label', 'Visibility')}:</strong> {draft.visibility || 'PUBLIC'}</span>
        </div>
      </div>

      {/* Phase 3: Safe Reset Confirmation Modal */}
      {isResetConfirmOpen && (
        <div
          role="dialog"
          aria-modal="true"
          style={{
            position: 'absolute',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.45)',
            backdropFilter: 'blur(3px)',
            borderRadius: '1rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 50,
            padding: '1.5rem',
          }}
        >
          <div
            style={{
              maxWidth: '420px',
              width: '100%',
              background: '#FFFFFF',
              border: '1px solid #E2E8F0',
              borderRadius: '0.75rem',
              padding: '1.5rem',
              boxShadow: '0 20px 40px rgba(0, 0, 0, 0.15)',
              textAlign: 'center',
            }}
          >
            <div
              style={{
                width: 48,
                height: 48,
                borderRadius: '50%',
                background: '#FEE2E2',
                color: '#DC2626',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                margin: '0 auto 1rem',
              }}
            >
              <RotateCcw size={24} />
            </div>
            <h4 style={{ margin: '0 0 0.5rem', fontSize: '1.1rem', fontWeight: 700, color: '#0F172A' }}>
              {t('voice.confirmResetTitle', 'Restart Complaint?')}
            </h4>
            <p style={{ margin: '0 0 1.25rem', fontSize: '0.85rem', color: '#64748B', lineHeight: 1.5 }}>
              {t('voice.confirmResetMessage', 'Are you sure you want to start over? All your entered details will be cleared.')}
            </p>
            <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'center' }}>
              <Button
                variant="outline"
                size="sm"
                onClick={handleCancelRestart}
                style={{ borderColor: '#CBD5E1', color: '#475569' }}
              >
                {t('voice.confirmResetCancel', 'No, Keep Working')}
              </Button>
              <Button
                variant="danger"
                size="sm"
                onClick={handleConfirmRestart}
                style={{ background: '#DC2626', borderColor: '#EF4444', color: '#FFFFFF' }}
              >
                {t('voice.confirmResetYes', 'Yes, Start Over')}
              </Button>
            </div>
          </div>
        </div>
      )}
    </Card>
  );
};

export default ConversationalVoiceAssistant;

