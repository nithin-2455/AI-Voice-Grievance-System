/**
 * @file CitizenComplaintReview.jsx
 * @description Feature 7: Final Complaint Review, Editing and Confirmation Component for NagarMitra AI.
 * Implements the Human-in-the-Loop review stage ensuring the citizen inspects, edits
 * (by typing or voice), and explicitly confirms all complaint fields before final submission.
 *
 * Requirements:
 * 1. Final Review Screen: Title, Description, Category, District, Village/town/area,
 *    Landmark, GPS coordinates & status, Problem duration, Photo evidence, Original language.
 * 2. Editing Options: Edit by typing, Edit by voice (Sarvam STT in selected language),
 *    Save changes, Cancel editing per field without restarting conversation.
 * 3. GPS Editing: Use current location, Choose location manually, Retry GPS, Confirm issue location.
 *    Never assumes current location is problem location.
 * 4. Photo Editing: Take another photo, Upload different photo, Remove photo, Continue without photo.
 * 5. Replay Answers: Replay audio if available; retain recognized text and allow editing if not available.
 * 6. Change Language: Switch conversation/UI language without translating or overwriting original complaint.
 * 7. Validation: Validate all required fields, display problems clearly without inventing info.
 * 8. Final Confirmation: [Edit Complaint] and [Confirm and Submit Complaint] buttons,
 *    invoking existing grievance submission service, preventing duplicate submissions,
 *    and displaying success only after confirmed submission.
 * 9. Data Integrity: Preserves original transcript verbatim, recognized language, final fields, GPS, and photos.
 */

import React, { useState, useEffect, useRef } from 'react';
import {
  ClipboardCheck,
  Sparkles,
  AlertTriangle,
  HelpCircle,
  CheckCircle2,
  Edit3,
  MapPin,
  Camera,
  FileText,
  ChevronDown,
  ChevronUp,
  Globe,
  ArrowLeft,
  XCircle,
  Mic,
  Square,
  Volume2,
  Check,
  Navigation,
  Clock,
  Send,
  X,
  Upload,
  RotateCcw,
} from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { Button } from '../common/Button';
import { getDistricts, getVillagesForDistrict, isValidDistrictVillage, LOCATION_SOURCES } from '../../models/locationMaster.js';
import { CATEGORIES } from '../../models/schema.js';
import {
  computeEditedFields,
  formatConfidenceIndicator,
  confirmReviewComplaint,
} from '../../services/citizenReviewService.js';
import {
  CATEGORY_DEFINITIONS,
  matchProblemTypeForCategory,
  extractProblemDuration,
} from '../../services/complaintFieldExtractionService.js';
import { naturalSpeechService } from '../../services/naturalSpeechService.js';
import { sarvamSpeechService } from '../../services/sarvamSpeechService.js';
import { storageService } from '../../services/firebase/storageService.js';
import { getSupportedRecorderMimeType } from '../../utils/audioUtils.js';

export const CitizenComplaintReview = ({
  aiDraft = {},
  voiceMetadata = {},
  locationStatus = {},
  evidenceFiles = [],
  problemDuration = '',
  voiceAudio = null,
  isConfirmed = false,
  onConfirm,
  onConfirmAndSubmit,
  onEditComplaint,
  onCancel,
  onBack,
  onEditChange,
  onReopenEdit,
  onUpdateLocation,
  onUpdateEvidence,
  onUpdateProblemDuration,
  disabled = false,
  submitting = false,
  submittedGrievance = null,
}) => {
  const { currentLanguage, languages, setLanguage, t } = useLanguage();

  // Determine initial values with fallback extraction for problemType
  const initialCategory = aiDraft.category || CATEGORIES.ROADS.id;
  const initialDescription = aiDraft.description || voiceMetadata.originalTranscript || '';
  const initialProblemType =
    aiDraft.problemType || matchProblemTypeForCategory(initialCategory, initialDescription) || '';

  // Local form state for citizen review/edits
  const [fields, setFields] = useState({
    title: aiDraft.title || '',
    description: initialDescription,
    category: initialCategory,
    problemType: initialProblemType,
    district: aiDraft.district || '',
    village: aiDraft.village || '',
    landmark: aiDraft.landmark || '',
    problemDuration: problemDuration || aiDraft.problemDuration || '',
    visibility: aiDraft.visibility || 'PUBLIC',
  });

  // Track field actively being edited by typing: 'title' | 'description' | 'category' | etc. | null
  const [editingField, setEditingField] = useState(null);
  const [fieldDraftBuffer, setFieldDraftBuffer] = useState('');

  // Track field actively being recorded by voice
  const [voiceField, setVoiceField] = useState(null);
  const [voiceElapsedSeconds, setVoiceElapsedSeconds] = useState(0);
  const [voiceFieldLoading, setVoiceFieldLoading] = useState(false);
  const [voiceFieldError, setVoiceFieldError] = useState('');
  const [voiceFieldSuccess, setVoiceFieldSuccess] = useState('');

  // Per-field audio recordings for replay answers
  const [fieldAudios, setFieldAudios] = useState({});

  // GPS and Location State
  const [locMode, setLocMode] = useState(locationStatus.mode || LOCATION_SOURCES.GPS);
  const [coords, setCoords] = useState(locationStatus.coords || null);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsMessage, setGpsMessage] = useState('');
  const [issueLocationConfirmed, setIssueLocationConfirmed] = useState(
    Boolean(locationStatus.issueLocationConfirmed)
  );

  // Photo Evidence State
  const [photoList, setPhotoList] = useState(evidenceFiles || []);
  const [photoError, setPhotoError] = useState('');
  const [continueWithoutPhotos, setContinueWithoutPhotos] = useState(false);

  // Full-form state
  const [showOriginalTranscript, setShowOriginalTranscript] = useState(false);
  const [validationErrors, setValidationErrors] = useState({});
  const [editedFieldsList, setEditedFieldsList] = useState([]);
  const [submissionError, setSubmissionError] = useState('');

  const mediaStreamRef = useRef(null);
  const mediaRecorderRef = useRef(null);
  const voiceChunksRef = useRef([]);
  const voiceTimerRef = useRef(null);
  const fileInputRef = useRef(null);
  const cameraInputRef = useRef(null);
  const activeVoiceFieldRef = useRef(null);
  const voiceSessionIdRef = useRef(0);
  const liveSpeechSessionRef = useRef(null);

  // Available master districts and filtered villages
  const districts = getDistricts();
  const availableVillages = fields.district ? getVillagesForDistrict(fields.district) : [];

  // Problem type options for the currently selected category
  const categoryKey = Object.keys(CATEGORY_DEFINITIONS).find(
    (k) => CATEGORY_DEFINITIONS[k].id === fields.category
  );
  const currentCatDef = categoryKey ? CATEGORY_DEFINITIONS[categoryKey] : null;
  const suggestedProblemTypes = currentCatDef
    ? currentCatDef.problemTypes.map((pt) => pt.type)
    : [];

  // Update fields when aiDraft or voiceMetadata changes
  useEffect(() => {
    if (aiDraft && Object.keys(aiDraft).length > 0) {
      setFields((prev) => {
        const resolvedCategory = prev.category || aiDraft.category || CATEGORIES.ROADS.id;
        const descText = prev.description || aiDraft.description || voiceMetadata.originalTranscript || '';
        let resolvedProblemType = prev.problemType || aiDraft.problemType || '';
        if (!resolvedProblemType && descText) {
          resolvedProblemType = matchProblemTypeForCategory(resolvedCategory, descText) || '';
        }

        return {
          title: prev.title || aiDraft.title || '',
          description: descText,
          category: resolvedCategory,
          problemType: resolvedProblemType,
          district: prev.district || aiDraft.district || '',
          village: prev.village || aiDraft.village || '',
          landmark: prev.landmark || aiDraft.landmark || '',
          problemDuration: prev.problemDuration || problemDuration || aiDraft.problemDuration || '',
          visibility: prev.visibility || aiDraft.visibility || 'PUBLIC',
        };
      });
    }
  }, [aiDraft, voiceMetadata.originalTranscript, problemDuration]);

  // Keep location and evidence synced with parent props
  useEffect(() => {
    if (locationStatus.coords) {
      setCoords(locationStatus.coords);
    }
    if (locationStatus.mode) {
      setLocMode(locationStatus.mode);
    }
    if (locationStatus.issueLocationConfirmed !== undefined) {
      setIssueLocationConfirmed(Boolean(locationStatus.issueLocationConfirmed));
    }
  }, [locationStatus]);

  useEffect(() => {
    setPhotoList(evidenceFiles || []);
  }, [evidenceFiles]);

  // Track edited fields relative to aiDraft
  useEffect(() => {
    const edited = computeEditedFields(aiDraft, fields);
    setEditedFieldsList(edited);
    if (onEditChange) {
      onEditChange(fields, edited);
    }
  }, [fields, aiDraft, onEditChange]);

  // Clean up recording media stream and timer on unmount
  useEffect(() => {
    return () => {
      if (voiceTimerRef.current) clearInterval(voiceTimerRef.current);
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      }
      if (liveSpeechSessionRef.current) {
        try {
          liveSpeechSessionRef.current.abort();
        } catch (_) {}
      }
    };
  }, []);

  const handleFieldChange = (fieldName, value) => {
    setValidationErrors((prev) => {
      const next = { ...prev };
      delete next[fieldName];
      return next;
    });

    setFields((prev) => {
      const updated = { ...prev, [fieldName]: value };

      // If category changes, update available problem types and ensure consistency
      if (fieldName === 'category') {
        const catKey = Object.keys(CATEGORY_DEFINITIONS).find((k) => CATEGORY_DEFINITIONS[k].id === value);
        const catDef = catKey ? CATEGORY_DEFINITIONS[catKey] : null;
        const validTypes = catDef ? catDef.problemTypes.map((pt) => pt.type) : [];
        if (!validTypes.includes(prev.problemType)) {
          // Re-evaluate description against new category options or leave unset
          const reMatched = matchProblemTypeForCategory(value, prev.description || fields.description);
          updated.problemType = reMatched || '';
        }
      }

      // If district changes, reset village if not in district
      if (fieldName === 'district') {
        const nextVillages = value ? getVillagesForDistrict(value) : [];
        if (!nextVillages.includes(prev.village)) {
          updated.village = '';
        }
      }

      return updated;
    });
  };

  // ---------------------------------------------------------------------------
  // Field Editing: Typing Controls
  // ---------------------------------------------------------------------------
  const handleStartTypingEdit = (fieldName) => {
    if (disabled || submitting) return;
    setEditingField(fieldName);
    setFieldDraftBuffer(fields[fieldName] || '');
  };

  const handleSaveTypingEdit = (fieldName) => {
    handleFieldChange(fieldName, fieldDraftBuffer);
    setEditingField(null);
    setFieldDraftBuffer('');
  };

  const handleCancelTypingEdit = () => {
    setEditingField(null);
    setFieldDraftBuffer('');
  };

  // ---------------------------------------------------------------------------
  // Field Editing: Voice Controls (Live Browser Speech + Sarvam AI STT)
  // ---------------------------------------------------------------------------
  const handleStartVoiceEdit = async (fieldName) => {
    if (disabled || submitting || activeVoiceFieldRef.current || voiceField) return;

    setVoiceFieldError('');
    setVoiceFieldSuccess('');
    activeVoiceFieldRef.current = fieldName;
    setVoiceField(fieldName);
    setVoiceElapsedSeconds(0);
    voiceChunksRef.current = [];

    // Increment session ID to discard stale or delayed callbacks
    voiceSessionIdRef.current++;
    const currentSession = voiceSessionIdRef.current;

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia
    ) {
      setVoiceFieldError(
        t('voice.browserNotSupported', 'Audio recording is not supported in your browser. You can type your edit below.')
      );
      activeVoiceFieldRef.current = null;
      setVoiceField(null);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (voiceSessionIdRef.current !== currentSession) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      mediaStreamRef.current = stream;

      const recorderMimeType = getSupportedRecorderMimeType();
      let recorder;
      try {
        recorder = recorderMimeType
          ? new window.MediaRecorder(stream, { mimeType: recorderMimeType })
          : new window.MediaRecorder(stream);
      } catch (e) {
        recorder = new window.MediaRecorder(stream);
      }

      mediaRecorderRef.current = recorder;

      // Start live browser speech session in parallel if supported
      try {
        liveSpeechSessionRef.current = naturalSpeechService.createLiveBrowserSpeechSession({
          language: currentLanguage,
        });
      } catch (_) {
        liveSpeechSessionRef.current = null;
      }

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) {
          voiceChunksRef.current.push(e.data);
        }
      };

      recorder.onstop = async () => {
        if (voiceSessionIdRef.current !== currentSession) return;

        // Snapshot accumulated live browser speech transcript
        let liveTranscript = '';
        if (liveSpeechSessionRef.current) {
          try {
            liveTranscript = (liveSpeechSessionRef.current.getAccumulatedTranscript() || '').trim();
            liveSpeechSessionRef.current.stop();
          } catch (_) {}
          liveSpeechSessionRef.current = null;
        }

        if (mediaStreamRef.current) {
          mediaStreamRef.current.getTracks().forEach((track) => track.stop());
          mediaStreamRef.current = null;
        }

        const totalBytes = voiceChunksRef.current.reduce((acc, chunk) => acc + (chunk.size || 0), 0);
        const blobType = recorder.mimeType || recorderMimeType || 'audio/webm';
        const blob = new Blob(voiceChunksRef.current, { type: blobType });
        const url = URL.createObjectURL(blob);

        setVoiceFieldLoading(true);
        let finalTranscript = '';
        let transcribeSuccess = false;

        try {
          // Attempt Sarvam transcription with 3000ms timeout
          const res = await sarvamSpeechService.transcribeAudio(blob, currentLanguage, { timeoutMs: 3000 });

          if (voiceSessionIdRef.current !== currentSession) return;

          if (res.success && res.transcript && res.transcript.trim()) {
            finalTranscript = res.transcript.trim();
            transcribeSuccess = true;
          } else if (liveTranscript) {
            finalTranscript = liveTranscript;
            transcribeSuccess = true;
          } else {
            let msg = '';
            if (res.error === 'AUTHENTICATION_FAILED') {
              msg = t('review.voiceAuthFailed', 'Speech service authentication failed. You can type your edit below.');
            } else if (res.error === 'RATE_LIMIT_EXCEEDED') {
              msg = t('review.rateLimitExceeded', 'Speech recognition rate limit reached. Please try again shortly or edit by typing.');
            } else if (res.error === 'EMPTY_AUDIO' || res.error === 'EMPTY_TRANSCRIPT' || totalBytes === 0) {
              msg = t('review.noSpeechDetected', 'No speech was detected. Please try again or edit by typing.');
            } else if (res.error === 'UNSUPPORTED_AUDIO_FORMAT' || res.error === 'INVALID_AUDIO_FORMAT') {
              msg = t('review.voiceFailed', 'Audio format could not be processed. Please retry recording or edit by typing.');
            } else {
              msg = t('review.voiceFailed', 'Speech recognition encountered an issue. You can type your edit below.');
            }
            setVoiceFieldError(msg);
          }
        } catch (err) {
          if (liveTranscript) {
            finalTranscript = liveTranscript;
            transcribeSuccess = true;
          } else {
            setVoiceFieldError(t('review.voiceFailed', 'Speech recognition encountered an issue. You can type your edit below.'));
          }
        } finally {
          setVoiceFieldLoading(false);
          activeVoiceFieldRef.current = null;
          setVoiceField(null);
        }

        if (transcribeSuccess && finalTranscript) {
          const cleanText = naturalSpeechService.normalizeTranscript
            ? naturalSpeechService.normalizeTranscript(finalTranscript)
            : finalTranscript;

          // Assign strictly to target field without touching description
          if (fieldName === 'problemDuration') {
            const parsedDuration = extractProblemDuration(cleanText);
            const valueToAssign = parsedDuration || cleanText;
            handleFieldChange('problemDuration', valueToAssign);
            if (onUpdateProblemDuration) onUpdateProblemDuration(valueToAssign);
          } else if (fieldName === 'landmark') {
            handleFieldChange('landmark', cleanText);
          } else {
            handleFieldChange(fieldName, cleanText);
          }

          setFieldAudios((prev) => ({
            ...prev,
            [fieldName]: { blob, url, duration: voiceElapsedSeconds },
          }));
          setVoiceFieldSuccess(t('review.voiceSuccess', 'Voice recognized successfully'));
        }
      };

      recorder.start(200);
      voiceTimerRef.current = setInterval(() => {
        setVoiceElapsedSeconds((prev) => {
          if (prev >= 60) {
            handleStopVoiceEdit();
            return 60;
          }
          return prev + 1;
        });
      }, 1000);
    } catch (err) {
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((track) => track.stop());
        mediaStreamRef.current = null;
      }
      if (liveSpeechSessionRef.current) {
        try {
          liveSpeechSessionRef.current.abort();
        } catch (_) {}
        liveSpeechSessionRef.current = null;
      }
      activeVoiceFieldRef.current = null;
      setVoiceField(null);
      setVoiceFieldError(
        err.name === 'NotAllowedError'
          ? t(
              'voice.micAccessDenied',
              'Microphone permission was denied. Please allow microphone access or type your edit below.'
            )
          : t('voice.micUnavailable', 'Microphone is unavailable. You can type your edit below.')
      );
    }
  };

  const handleStopVoiceEdit = () => {
    if (voiceTimerRef.current) {
      clearInterval(voiceTimerRef.current);
      voiceTimerRef.current = null;
    }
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
  };

  const handleCancelVoiceEdit = () => {
    voiceSessionIdRef.current++;
    if (voiceTimerRef.current) {
      clearInterval(voiceTimerRef.current);
      voiceTimerRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
      mediaRecorderRef.current.ondataavailable = null;
      mediaRecorderRef.current.onstop = null;
      try {
        mediaRecorderRef.current.stop();
      } catch (_) {}
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }
    if (liveSpeechSessionRef.current) {
      try {
        liveSpeechSessionRef.current.abort();
      } catch (_) {}
      liveSpeechSessionRef.current = null;
    }
    activeVoiceFieldRef.current = null;
    setVoiceField(null);
    setVoiceFieldError('');
  };

  // ---------------------------------------------------------------------------
  // GPS & Location Editing
  // ---------------------------------------------------------------------------
  const handleFetchGPS = () => {
    if (!navigator.geolocation) {
      setGpsMessage(t('complaint.gpsNotSupported', 'Geolocation is not supported by your browser.'));
      return;
    }
    setGpsLoading(true);
    setGpsMessage('');

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        const newCoords = { lat, lng };
        setCoords(newCoords);
        setLocMode(LOCATION_SOURCES.GPS);
        setGpsMessage(`GPS Coordinates acquired: ${lat}, ${lng}`);
        setGpsLoading(false);
        if (onUpdateLocation) {
          onUpdateLocation({ mode: LOCATION_SOURCES.GPS, coords: newCoords });
        }
      },
      () => {
        setGpsMessage(t('complaint.gpsNoticeOffline', 'Location unavailable. Please enter location manually.'));
        setGpsLoading(false);
      },
      { timeout: 8000, enableHighAccuracy: true }
    );
  };

  const handleSetManualLocation = () => {
    setLocMode(LOCATION_SOURCES.MANUAL);
    if (onUpdateLocation) {
      onUpdateLocation({ mode: LOCATION_SOURCES.MANUAL, coords });
    }
  };

  const handleToggleIssueLocationConfirmed = () => {
    const nextVal = !issueLocationConfirmed;
    setIssueLocationConfirmed(nextVal);
    setValidationErrors((prev) => {
      const next = { ...prev };
      delete next.location;
      return next;
    });
    if (onUpdateLocation) {
      onUpdateLocation({
        mode: locMode,
        coords,
        issueLocationConfirmed: nextVal,
      });
    }
  };

  // ---------------------------------------------------------------------------
  // Photo Evidence Editing
  // ---------------------------------------------------------------------------
  const handleAddPhotos = (e) => {
    setPhotoError('');
    if (e.target.files && e.target.files.length > 0) {
      const files = Array.from(e.target.files);
      for (const f of files) {
        try {
          storageService.validateFile(f);
        } catch (err) {
          setPhotoError(err.message);
          return;
        }
      }
      const updated = [...photoList, ...files];
      setPhotoList(updated);
      setContinueWithoutPhotos(false);
      if (onUpdateEvidence) onUpdateEvidence(updated);
    }
  };

  const handleRemovePhoto = (index) => {
    const updated = photoList.filter((_, idx) => idx !== index);
    setPhotoList(updated);
    if (onUpdateEvidence) onUpdateEvidence(updated);
  };

  const handleContinueWithoutPhoto = () => {
    setPhotoList([]);
    setContinueWithoutPhotos(true);
    setPhotoError('');
    if (onUpdateEvidence) onUpdateEvidence([]);
  };

  // ---------------------------------------------------------------------------
  // Validation & Final Submission Handlers
  // ---------------------------------------------------------------------------
  const executeValidation = () => {
    const errors = {};
    const title = (fields.title || '').trim();
    const description = (fields.description || '').trim();
    const category = (fields.category || '').trim();
    const district = (fields.district || '').trim();
    const village = (fields.village || '').trim();
    const landmark = (fields.landmark || '').trim();

    if (!title) {
      errors.title = t('review.validationTitle', 'Please enter a complaint title.');
    }
    if (!description) {
      errors.description = t('review.validationDescription', 'Please enter a complaint description.');
    }
    if (!category) {
      errors.category = t('review.validationCategory', 'Please select a complaint category.');
    }
    if (!district) {
      errors.district = t('review.validationDistrict', 'Please select a district before continuing.');
    }
    if (!village) {
      errors.village = t('review.validationVillage', 'Please select a village before continuing.');
    } else if (district && !isValidDistrictVillage(district, village)) {
      errors.village = `Invalid combination: "${village}" does not belong to District "${district}".`;
    }

    if (locMode === LOCATION_SOURCES.MANUAL && !landmark) {
      errors.landmark = 'In manual location mode, a specific landmark or address reference is required.';
    }

    if (locMode === LOCATION_SOURCES.GPS && (!coords || coords.lat == null || coords.lng == null)) {
      errors.location = 'GPS coordinates are missing. Click "Use Current Location" or switch to manual entry.';
    }

    if (!issueLocationConfirmed) {
      errors.locationConfirmation = t(
        'review.locationConfirmationPrompt',
        'Please confirm that this is the problem location. Never assume current location is problem location.'
      );
    }

    return errors;
  };

  // Step 1: Confirm details button (Feature 7 review confirmation)
  const handleConfirmClick = () => {
    setValidationErrors({});
    const errors = executeValidation();
    if (Object.keys(errors).length > 0) {
      setValidationErrors(errors);
      return;
    }

    const result = confirmReviewComplaint({
      aiDraft,
      citizenEdits: fields,
      options: {
        isManualLocation: locMode === LOCATION_SOURCES.MANUAL,
      },
    });

    if (!result.success) {
      setValidationErrors(result.errors);
      return;
    }

    if (onConfirm) {
      onConfirm({
        citizenReviewedComplaint: result.citizenReviewedComplaint,
        reviewMetadata: result.reviewMetadata,
        aiDraft: result.aiDraft,
        locationStatus: {
          mode: locMode,
          coords,
          issueLocationConfirmed,
        },
        evidenceFiles: photoList,
      });
    }
  };

  // Step 2: Final Confirm & Submit Complaint Button (Requirement 8)
  const handleConfirmAndSubmitClick = (e) => {
    if (e && e.preventDefault) e.preventDefault();
    if (submitting) return;

    setSubmissionError('');
    setValidationErrors({});

    const errors = executeValidation();
    if (Object.keys(errors).length > 0) {
      setValidationErrors(errors);
      return;
    }

    const result = confirmReviewComplaint({
      aiDraft,
      citizenEdits: fields,
      options: {
        isManualLocation: locMode === LOCATION_SOURCES.MANUAL,
      },
    });

    if (!result.success) {
      setValidationErrors(result.errors);
      return;
    }

    if (onConfirmAndSubmit) {
      onConfirmAndSubmit({
        citizenReviewedComplaint: result.citizenReviewedComplaint,
        reviewMetadata: result.reviewMetadata,
        aiDraft: result.aiDraft,
        locationStatus: {
          mode: locMode,
          coords,
          issueLocationConfirmed,
        },
        evidenceFiles: photoList,
        problemDuration: fields.problemDuration,
      });
    } else if (onConfirm) {
      onConfirm({
        citizenReviewedComplaint: result.citizenReviewedComplaint,
        reviewMetadata: result.reviewMetadata,
        aiDraft: result.aiDraft,
      });
    }
  };

  const OPTIONAL_FIELDS = ['landmark', 'problemDuration', 'duration'];
  const MANDATORY_FIELDS = ['title', 'category', 'district', 'village'];

  // Render confidence badge helper
  const renderConfidenceBadge = (fieldName, hasValue) => {
    const isEdited = editedFieldsList.includes(fieldName);
    const score = aiDraft.confidence ? aiDraft.confidence[fieldName] : null;

    if (isEdited) {
      return (
        <span
          style={{
            fontSize: '0.7rem',
            fontWeight: 600,
            padding: '0.15rem 0.45rem',
            borderRadius: '4px',
            background: '#ecfdf5',
            color: '#065f46',
            border: '1px solid #a7f3d0',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.25rem',
          }}
          aria-label={t('review.editedByCitizen', 'Edited by citizen')}
        >
          <Edit3 size={11} />
          {t('review.editedByCitizen', 'Edited by citizen')}
        </span>
      );
    }

    // When field currently has a valid value, show AI suggested or please verify
    // Stale "Not detected" badge is completely removed
    if (hasValue) {
      const ind = formatConfidenceIndicator(score ?? 0.85, true);

      if (ind.status === 'PLEASE_VERIFY') {
        return (
          <span
            style={{
              fontSize: '0.7rem',
              fontWeight: 600,
              padding: '0.15rem 0.45rem',
              borderRadius: '4px',
              background: '#fffbeb',
              color: '#b45309',
              border: '1px solid #fde68a',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.25rem',
            }}
            aria-label={t('review.pleaseVerify', 'Please verify')}
          >
            <AlertTriangle size={11} />
            {t('review.pleaseVerify', 'Please verify')}
          </span>
        );
      }

      return (
        <span
          style={{
            fontSize: '0.7rem',
            fontWeight: 600,
            padding: '0.15rem 0.45rem',
            borderRadius: '4px',
            background: '#f0fdf4',
            color: '#15803d',
            border: '1px solid #bbf7d0',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.25rem',
          }}
          aria-label={t('review.aiSuggested', 'AI suggested')}
        >
          <Sparkles size={11} />
          {t('review.aiSuggested', 'AI suggested')}
        </span>
      );
    }

    // If field is missing a value:
    // Optional fields should NOT show failure badge merely because AI did not predict them
    if (OPTIONAL_FIELDS.includes(fieldName)) {
      return null;
    }

    // For mandatory fields genuinely missing a value, show clear instruction
    if (MANDATORY_FIELDS.includes(fieldName)) {
      return (
        <span
          style={{
            fontSize: '0.7rem',
            fontWeight: 600,
            padding: '0.15rem 0.45rem',
            borderRadius: '4px',
            background: '#fef2f2',
            color: '#b91c1c',
            border: '1px solid #fecaca',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.25rem',
          }}
          aria-label={t('review.requiredMissing', 'Required — Please select')}
        >
          <AlertTriangle size={11} />
          {fieldName === 'district' || fieldName === 'village' || fieldName === 'category'
            ? t('review.pleaseSelect', 'Please select')
            : t('review.required', 'Required')}
        </span>
      );
    }

    // For problemType when genuinely unset
    return (
      <span
        style={{
          fontSize: '0.7rem',
          fontWeight: 600,
          padding: '0.15rem 0.45rem',
          borderRadius: '4px',
          background: '#f8fafc',
          color: '#64748b',
          border: '1px solid #cbd5e1',
          display: 'inline-flex',
          alignItems: 'center',
          gap: '0.25rem',
        }}
        aria-label={t('review.notDetected', 'Not detected — Optional')}
      >
        <HelpCircle size={11} />
        {t('review.notDetected', 'Not detected — Optional')}
      </span>
    );
  };

  // Replay Audio Helper
  const audioToReplay = voiceAudio?.url || null;

  return (
    <div
      className="citizen-complaint-review-card"
      style={{
        marginTop: '1.25rem',
        marginBottom: '1.25rem',
        padding: '1.5rem',
        background: '#ffffff',
        color: '#0f172a',
        borderRadius: '12px',
        border: '1.5px solid #10b981',
        boxShadow: '0 4px 20px rgba(16, 185, 129, 0.08), 0 1px 3px rgba(0, 0, 0, 0.05)',
        boxSizing: 'border-box',
      }}
      aria-labelledby="citizen-review-heading"
      role="region"
    >
      {submittedGrievance && (
        <div
          style={{
            padding: '1rem',
            background: '#f0fdf4',
            border: '1px solid #86efac',
            borderRadius: '6px',
            marginBottom: '1rem',
            display: 'flex',
            alignItems: 'center',
            gap: '0.6rem',
            color: '#15803d',
          }}
        >
          <CheckCircle2 size={20} />
          <div>
            <strong>{t('review.submissionSuccess', 'Grievance Submitted Successfully!')}</strong>
            <div style={{ fontSize: '0.8rem', marginTop: '0.2rem', fontFamily: 'monospace' }}>
              Reference ID: {submittedGrievance.grievanceId || submittedGrievance.id}
            </div>
          </div>
        </div>
      )}

      {/* Header Row: Title, Subtitle & Language Changer */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          flexWrap: 'wrap',
          gap: '0.75rem',
          borderBottom: '1px solid #e2e8f0',
          paddingBottom: '0.85rem',
          marginBottom: '1rem',
          boxSizing: 'border-box',
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#0369a1' }}>
            <ClipboardCheck size={24} style={{ color: '#0284c7' }} />
            <h2
              id="citizen-review-heading"
              style={{ fontSize: '1.2rem', fontWeight: 700, margin: 0, color: '#0f172a' }}
            >
              {t('review.title', 'Review Your Complaint')}
            </h2>
          </div>
          <p style={{ margin: '0.25rem 0 0 0', fontSize: '0.85rem', color: '#64748b' }}>
            {t('review.subtitle', 'Please check the information before submitting your complaint.')}
          </p>
        </div>

        {/* Language Changer (Requirement 6) */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.35rem',
              padding: '0.25rem 0.5rem',
              background: '#f8fafc',
              border: '1px solid #cbd5e1',
              borderRadius: '6px',
              fontSize: '0.78rem',
            }}
          >
            <Globe size={14} style={{ color: '#0284c7' }} />
            <span style={{ fontWeight: 600, color: '#475569' }}>
              {t('review.changeLanguage', 'Language')}:
            </span>
            {languages.map((l) => (
              <button
                key={l.code}
                type="button"
                onClick={() => setLanguage(l.code)}
                style={{
                  background: currentLanguage === l.code ? '#0284c7' : 'transparent',
                  color: currentLanguage === l.code ? '#ffffff' : '#334155',
                  border: 'none',
                  borderRadius: '4px',
                  padding: '0.15rem 0.4rem',
                  fontSize: '0.75rem',
                  fontWeight: currentLanguage === l.code ? 700 : 500,
                  cursor: 'pointer',
                }}
                aria-label={`Switch language to ${l.nativeName}`}
              >
                {l.nativeName}
              </button>
            ))}
          </div>

          {editedFieldsList.length > 0 && (
            <span
              style={{
                fontSize: '0.75rem',
                fontWeight: 600,
                color: '#0369a1',
                background: '#e0f2fe',
                padding: '0.25rem 0.6rem',
                borderRadius: '999px',
                border: '1px solid #bae6fd',
              }}
            >
              {editedFieldsList.length} field(s) edited
            </span>
          )}
        </div>
      </div>

      {/* Language change notice */}
      <div
        style={{
          fontSize: '0.75rem',
          color: '#64748b',
          marginBottom: '1rem',
          display: 'flex',
          alignItems: 'center',
          gap: '0.4rem',
        }}
      >
        <Sparkles size={13} style={{ color: '#0284c7' }} />
        <span>
          {t(
            'review.languageNotice',
            'Changing interface language does not overwrite or translate original complaint text.'
          )}
        </span>
      </div>

      {/* Confirmation Banner if already confirmed */}
      {isConfirmed && (
        <div
          style={{
            background: '#ecfdf5',
            border: '1.5px solid #22c55e',
            borderRadius: '8px',
            padding: '0.85rem 1rem',
            marginBottom: '1rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '0.5rem',
          }}
          role="status"
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#065f46' }}>
            <CheckCircle2 size={20} style={{ color: '#16a34a' }} />
            <div>
              <strong style={{ fontSize: '0.9rem' }}>
                {t('review.confirmed', 'Complaint details confirmed.')}
              </strong>
              <div style={{ fontSize: '0.8rem', color: '#047857' }}>
                {t('review.confirmedNotice', 'You can still make changes before submitting.')}
              </div>
            </div>
          </div>
          {onReopenEdit && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              icon={Edit3}
              onClick={onReopenEdit}
              aria-label={t('review.backToEdit', 'Back to Edit')}
            >
              {t('review.backToEdit', 'Back to Edit')}
            </Button>
          )}
        </div>
      )}

      {/* Validation Alert Banner (Requirement 7) */}
      {Object.keys(validationErrors).length > 0 && (
        <div
          style={{
            background: '#fef2f2',
            border: '1px solid #fecaca',
            borderRadius: '8px',
            padding: '0.85rem 1rem',
            marginBottom: '1rem',
            color: '#991b1b',
            fontSize: '0.85rem',
          }}
          role="alert"
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontWeight: 700, marginBottom: '0.35rem' }}>
            <AlertTriangle size={18} />
            <span>Please complete all required fields before submission:</span>
          </div>
          <ul style={{ margin: '0.25rem 0 0 1.25rem', padding: 0 }}>
            {Object.entries(validationErrors).map(([key, msg]) => (
              <li key={key} style={{ marginTop: '0.2rem' }}>
                <strong>{key}:</strong> {msg}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Submission Error Banner */}
      {submissionError && (
        <div
          style={{
            background: '#fef2f2',
            border: '1px solid #fecaca',
            borderRadius: '8px',
            padding: '0.75rem 1rem',
            marginBottom: '1rem',
            color: '#991b1b',
            fontSize: '0.85rem',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
          }}
          role="alert"
        >
          <XCircle size={16} />
          <span>{submissionError}</span>
        </div>
      )}

      {/* Active Voice Recording Status Bar */}
      {voiceField && (
        <div
          style={{
            background: '#fff1f2',
            border: '1.5px solid #f43f5e',
            borderRadius: '8px',
            padding: '0.75rem 1rem',
            marginBottom: '1rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '0.5rem',
          }}
          role="status"
          aria-live="assertive"
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#be123c' }}>
            <span
              style={{
                width: '10px',
                height: '10px',
                background: '#e11d48',
                borderRadius: '50%',
                display: 'inline-block',
                animation: 'pulse 1.2s infinite',
              }}
            />
            <strong style={{ fontSize: '0.875rem' }}>
              {t('review.listeningVoice', 'Listening... Speak now for')} {voiceField}:
            </strong>
            <span style={{ fontFamily: 'monospace', fontWeight: 700 }}>
              {voiceElapsedSeconds}s
            </span>
          </div>
          <div style={{ display: 'flex', gap: '0.4rem' }}>
            <Button
              type="button"
              variant="danger"
              size="sm"
              icon={Square}
              onClick={handleStopVoiceEdit}
              aria-label={t('review.stopRecording', 'Stop Recording')}
            >
              {t('review.stopRecording', 'Stop Recording')}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={handleCancelVoiceEdit}
              aria-label={t('review.cancelEditing', 'Cancel')}
            >
              {t('review.cancelEditing', 'Cancel')}
            </Button>
          </div>
        </div>
      )}

      {/* Voice feedback messages */}
      {voiceFieldLoading && (
        <div style={{ fontSize: '0.8rem', color: '#0284c7', marginBottom: '0.75rem', fontWeight: 600 }}>
          Processing speech with Sarvam AI STT...
        </div>
      )}
      {voiceFieldError && (
        <div style={{ fontSize: '0.8rem', color: '#dc2626', marginBottom: '0.75rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
          <AlertTriangle size={14} />
          <span>{voiceFieldError}</span>
        </div>
      )}
      {voiceFieldSuccess && (
        <div style={{ fontSize: '0.8rem', color: '#16a34a', marginBottom: '0.75rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
          <CheckCircle2 size={14} />
          <span>{voiceFieldSuccess}</span>
        </div>
      )}

      {/* =========================================================================
          SECTION 1: TEXT FIELDS (Title, Description, Category, Duration)
          ========================================================================= */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        {/* Field 1: Title */}
        <div
          className={`form-group ${validationErrors.title ? 'has-error' : ''}`}
          style={{
            background: '#fafafa',
            border: validationErrors.title ? '1.5px solid #ef4444' : '1px solid #e2e8f0',
            borderRadius: '8px',
            padding: '0.75rem 0.85rem',
            margin: 0,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.4rem', flexWrap: 'wrap', gap: '0.4rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <label htmlFor="review-field-title" className="form-label" style={{ margin: 0, fontWeight: 700, fontSize: '0.875rem' }}>
                {t('complaint.titleLabel', 'Issue Title *')}
              </label>
              {renderConfidenceBadge('title', Boolean(fields.title))}
            </div>

            {/* Edit Controls */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
              {editingField === 'title' ? (
                <>
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    icon={Check}
                    onClick={() => handleSaveTypingEdit('title')}
                    aria-label={t('review.saveChanges', 'Save Changes')}
                  >
                    {t('review.saveChanges', 'Save')}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    icon={X}
                    onClick={handleCancelTypingEdit}
                    aria-label={t('review.cancelEditing', 'Cancel')}
                  >
                    {t('review.cancelEditing', 'Cancel')}
                  </Button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => handleStartTypingEdit('title')}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.25rem',
                      background: '#f1f5f9',
                      border: '1px solid #cbd5e1',
                      borderRadius: '4px',
                      padding: '0.2rem 0.45rem',
                      fontSize: '0.75rem',
                      color: '#334155',
                      cursor: 'pointer',
                    }}
                    aria-label={t('review.editByTyping', 'Edit by typing')}
                  >
                    <Edit3 size={12} />
                    <span>{t('review.editByTyping', 'Type')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleStartVoiceEdit('title')}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.25rem',
                      background: '#eff6ff',
                      border: '1px solid #bfdbfe',
                      borderRadius: '4px',
                      padding: '0.2rem 0.45rem',
                      fontSize: '0.75rem',
                      color: '#1d4ed8',
                      cursor: 'pointer',
                    }}
                    aria-label={t('review.editByVoice', 'Edit by voice')}
                  >
                    <Mic size={12} />
                    <span>{t('review.editByVoice', 'Voice')}</span>
                  </button>
                </>
              )}
            </div>
          </div>

          {editingField === 'title' ? (
            <input
              id="review-field-title"
              type="text"
              className={`form-input ${validationErrors.title ? 'is-invalid' : ''}`}
              value={fieldDraftBuffer}
              onChange={(e) => setFieldDraftBuffer(e.target.value)}
              placeholder={t('complaint.titlePlaceholder', 'Issue Title')}
              disabled={disabled}
              aria-required="true"
              autoFocus
            />
          ) : (
            <input
              id="review-field-title"
              type="text"
              className={`form-input ${validationErrors.title ? 'is-invalid' : ''}`}
              value={fields.title || ''}
              onChange={(e) => handleFieldChange('title', e.target.value)}
              placeholder={t('complaint.titlePlaceholder', 'Issue Title')}
              disabled={disabled}
              aria-required="true"
            />
          )}

          {fieldAudios.title && (
            <div style={{ marginTop: '0.4rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Volume2 size={13} style={{ color: '#0284c7' }} />
              <audio controls src={fieldAudios.title.url} style={{ height: '26px' }} />
            </div>
          )}
        </div>

        {/* Field 2: Description (Verbatim & Spoken Speech) */}
        <div
          className={`form-group ${validationErrors.description ? 'has-error' : ''}`}
          style={{
            background: '#fafafa',
            border: validationErrors.description ? '1.5px solid #ef4444' : '1px solid #e2e8f0',
            borderRadius: '8px',
            padding: '0.75rem 0.85rem',
            margin: 0,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.4rem', flexWrap: 'wrap', gap: '0.4rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <label htmlFor="review-field-description" className="form-label" style={{ margin: 0, fontWeight: 700, fontSize: '0.875rem' }}>
                {t('complaint.descriptionLabel', 'Detailed Description *')}
              </label>
              <span style={{ fontSize: '0.7rem', color: '#64748b' }}>
                (Spoken speech verbatim)
              </span>
            </div>

            {/* Edit Controls */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
              {editingField === 'description' ? (
                <>
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    icon={Check}
                    onClick={() => handleSaveTypingEdit('description')}
                    aria-label={t('review.saveChanges', 'Save Changes')}
                  >
                    {t('review.saveChanges', 'Save')}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    icon={X}
                    onClick={handleCancelTypingEdit}
                    aria-label={t('review.cancelEditing', 'Cancel')}
                  >
                    {t('review.cancelEditing', 'Cancel')}
                  </Button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => handleStartTypingEdit('description')}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.25rem',
                      background: '#f1f5f9',
                      border: '1px solid #cbd5e1',
                      borderRadius: '4px',
                      padding: '0.2rem 0.45rem',
                      fontSize: '0.75rem',
                      color: '#334155',
                      cursor: 'pointer',
                    }}
                    aria-label={t('review.editByTyping', 'Edit by typing')}
                  >
                    <Edit3 size={12} />
                    <span>{t('review.editByTyping', 'Type')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleStartVoiceEdit('description')}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.25rem',
                      background: '#eff6ff',
                      border: '1px solid #bfdbfe',
                      borderRadius: '4px',
                      padding: '0.2rem 0.45rem',
                      fontSize: '0.75rem',
                      color: '#1d4ed8',
                      cursor: 'pointer',
                    }}
                    aria-label={t('review.editByVoice', 'Edit by voice')}
                  >
                    <Mic size={12} />
                    <span>{t('review.editByVoice', 'Voice')}</span>
                  </button>
                </>
              )}
            </div>
          </div>

          {editingField === 'description' ? (
            <textarea
              id="review-field-description"
              rows={3}
              className={`form-textarea ${validationErrors.description ? 'is-invalid' : ''}`}
              value={fieldDraftBuffer}
              onChange={(e) => setFieldDraftBuffer(e.target.value)}
              disabled={disabled}
              aria-required="true"
              autoFocus
            />
          ) : (
            <textarea
              id="review-field-description"
              rows={3}
              className={`form-textarea ${validationErrors.description ? 'is-invalid' : ''}`}
              value={fields.description || ''}
              onChange={(e) => handleFieldChange('description', e.target.value)}
              disabled={disabled}
              aria-required="true"
            />
          )}

          {/* Replay Answers Section (Requirement 5) */}
          <div style={{ marginTop: '0.5rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
            {audioToReplay ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <span style={{ fontSize: '0.75rem', fontWeight: 600, color: '#047857', display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                  <Volume2 size={14} />
                  {t('review.audioAvailable', 'Audio Recording Available')}
                </span>
                <audio
                  controls
                  src={audioToReplay}
                  style={{ height: '28px' }}
                  aria-label={t('review.replayAudio', 'Play Audio Recording')}
                />
              </div>
            ) : (
              <span
                style={{
                  fontSize: '0.72rem',
                  color: '#64748b',
                  fontStyle: 'italic',
                  background: '#f1f5f9',
                  padding: '0.2rem 0.5rem',
                  borderRadius: '4px',
                }}
              >
                {t('review.audioNotStored', 'Audio recording not stored (recognized text retained)')}
              </span>
            )}
          </div>
        </div>

        {/* Row 2: Category, Problem Type & Problem Duration */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
            gap: '0.85rem',
          }}
        >
          {/* Category */}
          <div className="form-group" style={{ marginBottom: 0 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.3rem' }}>
              <label htmlFor="review-field-category" className="form-label" style={{ margin: 0, fontWeight: 600 }}>
                {t('complaint.categoryLabel', 'Category *')}
              </label>
              {renderConfidenceBadge('category', Boolean(fields.category && fields.category !== 'other'))}
            </div>
            <select
              id="review-field-category"
              className={`form-select ${validationErrors.category ? 'is-invalid' : ''}`}
              value={fields.category || ''}
              onChange={(e) => handleFieldChange('category', e.target.value)}
              disabled={disabled}
              aria-required="true"
            >
              {Object.values(CATEGORIES).map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {t(`categories.${cat.id}`, cat.name)}
                </option>
              ))}
            </select>
          </div>

          {/* Problem Type */}
          <div className="form-group" style={{ marginBottom: 0 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.3rem' }}>
              <label htmlFor="review-field-problem-type" className="form-label" style={{ margin: 0, fontWeight: 600 }}>
                {t('voice.problemType', 'Problem Type')}
              </label>
              {renderConfidenceBadge('problemType', Boolean(fields.problemType))}
            </div>
            {suggestedProblemTypes.length > 0 ? (
              <select
                id="review-field-problem-type"
                className="form-select"
                value={fields.problemType || ''}
                onChange={(e) => handleFieldChange('problemType', e.target.value)}
                disabled={disabled}
              >
                <option value="">{`[ ${t('review.notDetected', 'Not detected — Please select')} ]`}</option>
                {suggestedProblemTypes.map((pt) => (
                  <option key={pt} value={pt}>
                    {pt}
                  </option>
                ))}
              </select>
            ) : (
              <input
                id="review-field-problem-type"
                type="text"
                className="form-input"
                value={fields.problemType || ''}
                onChange={(e) => handleFieldChange('problemType', e.target.value)}
                placeholder={`[ ${t('review.notDetected', 'Not detected')} ]`}
                disabled={disabled}
              />
            )}
          </div>

          {/* Problem Duration (Requirement 1 & 2) */}
          <div className="form-group" style={{ marginBottom: 0 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.3rem' }}>
              <label htmlFor="review-field-duration" className="form-label" style={{ margin: 0, fontWeight: 600, display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                <Clock size={13} style={{ color: '#0284c7' }} />
                <span>{t('review.problemDuration', 'Problem Duration')}</span>
              </label>
              <button
                type="button"
                onClick={() => handleStartVoiceEdit('problemDuration')}
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: '#0284c7',
                  cursor: 'pointer',
                  padding: 0,
                  display: 'flex',
                  alignItems: 'center',
                }}
                title={t('review.editByVoice', 'Edit by voice')}
                aria-label={t('review.editByVoice', 'Edit by voice')}
              >
                <Mic size={13} />
              </button>
            </div>
            <input
              id="review-field-duration"
              type="text"
              className="form-input"
              value={fields.problemDuration || ''}
              onChange={(e) => {
                handleFieldChange('problemDuration', e.target.value);
                if (onUpdateProblemDuration) onUpdateProblemDuration(e.target.value);
              }}
              placeholder={t('review.problemDurationPlaceholder', 'e.g. 3 days, 1 week, 2 months')}
              disabled={disabled}
            />
          </div>
        </div>

        {/* Row 3: Administrative Location (District & Village) */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
            gap: '0.85rem',
          }}
        >
          {/* District */}
          <div className="form-group" style={{ marginBottom: 0 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.3rem' }}>
              <label htmlFor="review-field-district" className="form-label" style={{ margin: 0, fontWeight: 600 }}>
                {t('complaint.districtLabel', 'District *')}
              </label>
              {renderConfidenceBadge('district', Boolean(fields.district))}
            </div>
            <select
              id="review-field-district"
              className={`form-select ${validationErrors.district ? 'is-invalid' : ''}`}
              value={fields.district || ''}
              onChange={(e) => handleFieldChange('district', e.target.value)}
              disabled={disabled}
              aria-required="true"
            >
              <option value="">{`[ ${t('review.selectDistrict', 'Select District')} ]`}</option>
              {districts.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>

          {/* Village / Town / Area */}
          <div className="form-group" style={{ marginBottom: 0 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.3rem' }}>
              <label htmlFor="review-field-village" className="form-label" style={{ margin: 0, fontWeight: 600 }}>
                {t('complaint.villageLabel', 'Village / Town / Area *')}
              </label>
              {renderConfidenceBadge('village', Boolean(fields.village))}
            </div>
            <select
              id="review-field-village"
              className={`form-select ${validationErrors.village ? 'is-invalid' : ''}`}
              value={fields.village || ''}
              onChange={(e) => handleFieldChange('village', e.target.value)}
              disabled={disabled || !fields.district}
              aria-required="true"
            >
              <option value="">
                {fields.district
                  ? `[ ${t('review.selectVillage', 'Select Village')} ]`
                  : `[ ${t('review.selectDistrictFirst', 'Select District First')} ]`}
              </option>
              {availableVillages.map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Row 4: Landmark */}
        <div className="form-group" style={{ marginBottom: 0 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.3rem' }}>
            <label htmlFor="review-field-landmark" className="form-label" style={{ margin: 0, fontWeight: 600 }}>
              {t('complaint.landmarkLabel', 'Specific Landmark / Area')}
            </label>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              {renderConfidenceBadge('landmark', Boolean(fields.landmark))}
              <button
                type="button"
                onClick={() => handleStartVoiceEdit('landmark')}
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: '#0284c7',
                  cursor: 'pointer',
                  padding: 0,
                  display: 'flex',
                  alignItems: 'center',
                }}
                title={t('review.editByVoice', 'Edit by voice')}
                aria-label={t('review.editByVoice', 'Edit by voice')}
              >
                <Mic size={13} />
              </button>
            </div>
          </div>
          <input
            id="review-field-landmark"
            type="text"
            className={`form-input ${validationErrors.landmark ? 'is-invalid' : ''}`}
            value={fields.landmark || ''}
            onChange={(e) => handleFieldChange('landmark', e.target.value)}
            placeholder={`[ ${t('review.notProvided', 'Not provided')} ]`}
            disabled={disabled}
          />
        </div>

        {/* Row 5: Complaint Visibility Level (Requirement 8) */}
        <div className="form-group" style={{ marginBottom: 0 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.3rem' }}>
            <label htmlFor="review-field-visibility" className="form-label" style={{ margin: 0, fontWeight: 600 }}>
              {t('complaint.visibilityLabel', 'Complaint Visibility Level *')}
            </label>
            <span
              style={{
                fontSize: '0.75rem',
                fontWeight: 600,
                color: fields.visibility === 'PRIVATE' ? '#b45309' : fields.visibility === 'SENSITIVE' ? '#b91c1c' : '#15803d',
                background: fields.visibility === 'PRIVATE' ? '#fef3c7' : fields.visibility === 'SENSITIVE' ? '#fee2e2' : '#dcfce7',
                padding: '0.15rem 0.5rem',
                borderRadius: '9999px',
              }}
            >
              {fields.visibility || 'PUBLIC'}
            </span>
          </div>
          <select
            id="review-field-visibility"
            className="form-select"
            value={fields.visibility || 'PUBLIC'}
            onChange={(e) => handleFieldChange('visibility', e.target.value)}
            disabled={disabled}
            aria-required="true"
          >
            <option value="PUBLIC">{t('complaint.visibilityPublic', 'Public (Visible on community feed with approximate location)')}</option>
            <option value="PRIVATE">{t('complaint.visibilityPrivate', 'Private (Visible only to you and authorized department officials)')}</option>
            <option value="SENSITIVE">{t('complaint.visibilitySensitive', 'Sensitive (Confidential access for high-risk public concerns)')}</option>
          </select>
        </div>

        {/* =========================================================================
            SECTION 2: GPS EDITING & LOCATION STATUS (Requirement 3)
            ========================================================================= */}
        <div
          style={{
            background: '#f8fafc',
            border: validationErrors.location || validationErrors.locationConfirmation ? '1.5px solid #ef4444' : '1px solid #cbd5e1',
            borderRadius: '8px',
            padding: '1rem',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem', flexWrap: 'wrap', gap: '0.5rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <MapPin size={18} style={{ color: '#0284c7' }} />
              <strong style={{ fontSize: '0.9rem', color: '#1e293b' }}>
                GPS Coordinates & Issue Location Status
              </strong>
            </div>

            {/* GPS Editing Action Buttons */}
            <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={handleFetchGPS}
                disabled={gpsLoading || disabled}
                style={{
                  padding: '0.3rem 0.6rem',
                  fontSize: '0.75rem',
                  fontWeight: 600,
                  borderRadius: '4px',
                  border: '1px solid #0284c7',
                  background: locMode === LOCATION_SOURCES.GPS ? '#e0f2fe' : '#ffffff',
                  color: '#0369a1',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.25rem',
                }}
              >
                <Navigation size={12} />
                <span>{gpsLoading ? 'Acquiring...' : t('review.useCurrentLocation', 'Use Current Location')}</span>
              </button>

              <button
                type="button"
                onClick={handleSetManualLocation}
                disabled={disabled}
                style={{
                  padding: '0.3rem 0.6rem',
                  fontSize: '0.75rem',
                  fontWeight: 600,
                  borderRadius: '4px',
                  border: '1px solid #cbd5e1',
                  background: locMode === LOCATION_SOURCES.MANUAL ? '#f1f5f9' : '#ffffff',
                  color: '#475569',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.25rem',
                }}
              >
                <Edit3 size={12} />
                <span>{t('review.chooseLocationManually', 'Choose Location Manually')}</span>
              </button>

              {locMode === LOCATION_SOURCES.GPS && (
                <button
                  type="button"
                  onClick={handleFetchGPS}
                  disabled={gpsLoading || disabled}
                  style={{
                    padding: '0.3rem 0.6rem',
                    fontSize: '0.75rem',
                    fontWeight: 600,
                    borderRadius: '4px',
                    border: '1px solid #cbd5e1',
                    background: '#ffffff',
                    color: '#475569',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.25rem',
                  }}
                >
                  <RotateCcw size={12} />
                  <span>{t('review.retryGps', 'Retry GPS')}</span>
                </button>
              )}
            </div>
          </div>

          {/* Current GPS Coordinates info */}
          <div style={{ fontSize: '0.825rem', color: '#334155', marginBottom: '0.75rem' }}>
            {coords && coords.lat != null && coords.lng != null ? (
              <span style={{ color: '#15803d', fontWeight: 600 }}>
                ✓ {t('review.locationCaptured', 'Location captured')}: {coords.lat}, {coords.lng} (Mode: {locMode})
              </span>
            ) : (
              <span style={{ color: '#64748b' }}>
                {locMode === LOCATION_SOURCES.MANUAL
                  ? t('review.locationUnavailable', 'Location entered manually via District, Village & Landmark')
                  : 'GPS not acquired yet. Please click "Use Current Location" or "Choose Location Manually".'}
              </span>
            )}
            {gpsMessage && (
              <div style={{ fontSize: '0.75rem', color: '#0369a1', marginTop: '0.25rem' }}>
                {gpsMessage}
              </div>
            )}
          </div>

          {/* Issue Location Confirmation Toggle (Never assume current is problem location!) */}
          <div
            style={{
              padding: '0.75rem',
              background: issueLocationConfirmed ? '#f0fdf4' : '#fffbeb',
              border: issueLocationConfirmed ? '1px solid #bbf7d0' : '1px solid #fde68a',
              borderRadius: '6px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '0.5rem',
            }}
          >
            <div>
              <div style={{ fontSize: '0.825rem', fontWeight: 700, color: issueLocationConfirmed ? '#166534' : '#92400e' }}>
                {issueLocationConfirmed
                  ? `✓ ${t('review.issueLocationConfirmed', 'Issue Location Confirmed')}`
                  : `⚠️ ${t('review.issueLocationNotConfirmed', 'Location Not Confirmed')}`}
              </div>
              <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: '0.15rem' }}>
                {t(
                  'review.locationConfirmationPrompt',
                  'Is this where the civic issue is located? Never assume your current location is the problem location.'
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={handleToggleIssueLocationConfirmed}
              style={{
                padding: '0.35rem 0.75rem',
                borderRadius: '6px',
                fontSize: '0.78rem',
                fontWeight: 700,
                cursor: 'pointer',
                border: issueLocationConfirmed ? '1px solid #16a34a' : '1px solid #b45309',
                background: issueLocationConfirmed ? '#22c55e' : '#f59e0b',
                color: '#ffffff',
                display: 'flex',
                alignItems: 'center',
                gap: '0.35rem',
              }}
              aria-label={t('review.confirmIssueLocation', 'Confirm Issue Location')}
            >
              <Check size={14} />
              <span>
                {issueLocationConfirmed
                  ? t('review.issueLocationConfirmed', 'Location Confirmed')
                  : t('review.confirmIssueLocation', 'Confirm Issue Location')}
              </span>
            </button>
          </div>
        </div>

        {/* =========================================================================
            SECTION 3: PHOTO EVIDENCE EDITING (Requirement 4)
            ========================================================================= */}
        <div
          style={{
            background: '#f8fafc',
            border: '1px solid #cbd5e1',
            borderRadius: '8px',
            padding: '1rem',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem', flexWrap: 'wrap', gap: '0.5rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <Camera size={18} style={{ color: '#0284c7' }} />
              <strong style={{ fontSize: '0.9rem', color: '#1e293b' }}>
                Photo Evidence ({photoList.length})
              </strong>
            </div>

            {/* Photo Action Controls */}
            <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
              {/* Take Another Photo (Camera capture) */}
              <button
                type="button"
                onClick={() => cameraInputRef.current && cameraInputRef.current.click()}
                disabled={disabled}
                style={{
                  padding: '0.3rem 0.6rem',
                  fontSize: '0.75rem',
                  fontWeight: 600,
                  borderRadius: '4px',
                  border: '1px solid #0284c7',
                  background: '#ffffff',
                  color: '#0369a1',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.25rem',
                }}
              >
                <Camera size={12} />
                <span>{t('review.takePhoto', 'Take Another Photo')}</span>
              </button>

              {/* Upload a Different Photo */}
              <button
                type="button"
                onClick={() => fileInputRef.current && fileInputRef.current.click()}
                disabled={disabled}
                style={{
                  padding: '0.3rem 0.6rem',
                  fontSize: '0.75rem',
                  fontWeight: 600,
                  borderRadius: '4px',
                  border: '1px solid #cbd5e1',
                  background: '#ffffff',
                  color: '#475569',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.25rem',
                }}
              >
                <Upload size={12} />
                <span>{t('review.uploadPhoto', 'Upload Photo')}</span>
              </button>

              {/* Continue without photo */}
              {photoList.length > 0 ? (
                <button
                  type="button"
                  onClick={handleContinueWithoutPhoto}
                  disabled={disabled}
                  style={{
                    padding: '0.3rem 0.6rem',
                    fontSize: '0.75rem',
                    fontWeight: 600,
                    borderRadius: '4px',
                    border: '1px solid #fca5a5',
                    background: '#ffffff',
                    color: '#dc2626',
                    cursor: 'pointer',
                  }}
                >
                  {t('review.continueWithoutPhoto', 'Remove All Photos')}
                </button>
              ) : (
                <span style={{ fontSize: '0.75rem', color: '#64748b', alignSelf: 'center' }}>
                  {continueWithoutPhotos ? 'Continuing without photo' : t('review.noPhotos', 'No photo attached')}
                </span>
              )}

              {/* Hidden file inputs */}
              <input
                ref={cameraInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handleAddPhotos}
                style={{ display: 'none' }}
              />
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept="image/jpeg,image/png,image/webp"
                onChange={handleAddPhotos}
                style={{ display: 'none' }}
              />
            </div>
          </div>

          {photoError && (
            <div style={{ fontSize: '0.78rem', color: '#dc2626', marginBottom: '0.5rem' }}>
              {photoError}
            </div>
          )}

          {/* Photo Previews */}
          {photoList.length > 0 ? (
            <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
              {photoList.map((file, idx) => (
                <div
                  key={idx}
                  style={{
                    background: '#ffffff',
                    border: '1px solid #e2e8f0',
                    borderRadius: '6px',
                    padding: '0.4rem 0.6rem',
                    fontSize: '0.75rem',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.4rem',
                  }}
                >
                  <span>{file.name || `Photo ${idx + 1}`}</span>
                  <button
                    type="button"
                    onClick={() => handleRemovePhoto(idx)}
                    style={{
                      background: 'transparent',
                      border: 'none',
                      color: '#dc2626',
                      fontWeight: 700,
                      cursor: 'pointer',
                      padding: 0,
                    }}
                    aria-label={`Remove photo ${idx + 1}`}
                  >
                    ✕
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <div style={{ fontSize: '0.78rem', color: '#64748b', fontStyle: 'italic' }}>
              {t('review.noPhotos', 'No photo attached. Photos are optional.')}
            </div>
          )}
        </div>

        {/* =========================================================================
            SECTION 4: ORIGINAL TRANSCRIPT ACCORDION (Requirement 9)
            ========================================================================= */}
        <div
          style={{
            border: '1px solid #e2e8f0',
            borderRadius: '8px',
            background: '#ffffff',
            overflow: 'hidden',
          }}
        >
          <button
            type="button"
            onClick={() => setShowOriginalTranscript((prev) => !prev)}
            style={{
              width: '100%',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              padding: '0.65rem 0.85rem',
              background: '#f8fafc',
              border: 'none',
              cursor: 'pointer',
              fontSize: '0.825rem',
              fontWeight: 600,
              color: '#334155',
            }}
            aria-expanded={showOriginalTranscript}
            aria-controls="original-transcript-content"
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <FileText size={15} style={{ color: '#0284c7' }} />
              <span>
                {showOriginalTranscript
                  ? t('review.hideTranscript', 'Hide Original Transcript')
                  : t('review.viewTranscript', 'View Original Transcript')}
              </span>
            </div>
            {showOriginalTranscript ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </button>

          {showOriginalTranscript && (
            <div
              id="original-transcript-content"
              style={{
                padding: '0.85rem',
                borderTop: '1px solid #e2e8f0',
                background: '#ffffff',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.4rem',
                  marginBottom: '0.5rem',
                  flexWrap: 'wrap',
                }}
              >
                {voiceMetadata.language && (
                  <span
                    style={{
                      fontSize: '0.72rem',
                      fontWeight: 600,
                      background: '#f0fdf4',
                      color: '#15803d',
                      padding: '0.15rem 0.5rem',
                      borderRadius: '4px',
                      border: '1px solid #bbf7d0',
                    }}
                  >
                    {t('review.originalLanguageBadge', `Original language: ${voiceMetadata.language}`, {
                      lang: voiceMetadata.language,
                    })}
                  </span>
                )}

                {voiceMetadata.isCodeMixed && (
                  <span
                    style={{
                      fontSize: '0.72rem',
                      fontWeight: 600,
                      background: '#fffbeb',
                      color: '#b45309',
                      padding: '0.15rem 0.5rem',
                      borderRadius: '4px',
                      border: '1px solid #fde68a',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.25rem',
                    }}
                  >
                    <Globe size={11} />
                    {t('review.mixedLanguageNotice', 'Mixed-language speech detected')}
                  </span>
                )}
              </div>

              <div
                style={{
                  fontSize: '0.85rem',
                  color: '#1e293b',
                  lineHeight: 1.5,
                  padding: '0.5rem',
                  background: '#f8fafc',
                  borderRadius: '6px',
                  fontStyle: 'italic',
                }}
              >
                "{voiceMetadata.originalTranscript || fields.description}"
              </div>
            </div>
          )}
        </div>
      </div>

      {/* =========================================================================
          SECTION 5: FINAL CONFIRMATION ACTION BUTTONS (Requirement 8)
          [Edit Complaint] and [Confirm and Submit Complaint]
          ========================================================================= */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '0.75rem',
          marginTop: '1.5rem',
          paddingTop: '1rem',
          borderTop: '1px solid #e2e8f0',
          flexWrap: 'wrap',
          boxSizing: 'border-box',
        }}
      >
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          {onCancel && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              icon={XCircle}
              onClick={onCancel}
              disabled={disabled || submitting}
              aria-label={t('review.cancel', 'Cancel')}
            >
              {t('review.cancel', 'Cancel')}
            </Button>
          )}

          {onBack && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              icon={ArrowLeft}
              onClick={onBack}
              disabled={disabled || submitting}
              aria-label={t('review.back', 'Back')}
            >
              {t('review.back', 'Back')}
            </Button>
          )}

          {/* [Edit Complaint] (Requirement 8) */}
          <Button
            type="button"
            variant="secondary"
            size="md"
            icon={Edit3}
            onClick={() => {
              if (onEditComplaint) onEditComplaint();
              else if (onReopenEdit) onReopenEdit();
            }}
            disabled={disabled || submitting}
            aria-label={t('review.editComplaint', 'Edit Complaint')}
          >
            {t('review.editComplaint', 'Edit Complaint')}
          </Button>
        </div>

        <div style={{ display: 'flex', gap: '0.65rem', flexWrap: 'wrap' }}>
          {/* Feature 7 Confirm Details (non-submitting) */}
          <Button
            type="button"
            variant="outline"
            size="md"
            icon={CheckCircle2}
            onClick={handleConfirmClick}
            disabled={disabled || submitting}
            aria-label={t('review.confirmDetails', 'Confirm Details')}
          >
            {t('review.confirmDetails', 'Confirm Details')}
          </Button>

          {/* [Confirm and Submit Complaint] (Requirement 8) */}
          <Button
            type="button"
            variant="primary"
            size="md"
            icon={Send}
            onClick={handleConfirmAndSubmitClick}
            loading={submitting}
            disabled={disabled || submitting}
            aria-label={t('review.confirmAndSubmit', 'Confirm and Submit Complaint')}
            style={{ minWidth: '220px', fontWeight: 700 }}
          >
            {submitting
              ? t('review.submitting', 'Analyzing & Submitting Grievance...')
              : t('review.confirmAndSubmit', 'Confirm and Submit Complaint')}
          </Button>
        </div>
      </div>
    </div>
  );
};

export default CitizenComplaintReview;
