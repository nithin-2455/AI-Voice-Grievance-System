import React, { useState, useEffect, useRef } from 'react';
import { useLanguage } from '../../context/LanguageContext';
import { Button } from '../common/Button';
import {
  Mic,
  Square,
  RotateCcw,
  Trash2,
  CheckCircle2,
  AlertCircle,
  Volume2,
  Check,
  Globe,
  FileText,
  Sparkles,
  Edit3,
  Tag,
} from 'lucide-react';
import {
  MAX_RECORDING_SECONDS,
  VOICE_STATES,
  formatDuration,
} from './voiceConstants';
import { sarvamSpeechService } from '../../services/sarvamSpeechService';
import { naturalSpeechService } from '../../services/naturalSpeechService';
import { complaintFieldExtractionService } from '../../services/complaintFieldExtractionService';
import { getSupportedRecorderMimeType } from '../../utils/audioUtils';

export { MAX_RECORDING_SECONDS, VOICE_STATES, formatDuration };

/**
 * Features 4, 5 & 6: Multilingual Voice Complaint, Natural Speech & Intelligent Field Extraction
 * Local, privacy-preserving audio recorder with Sarvam AI STT, explainable code-mix understanding,
 * and intelligent draft extraction.
 * Preserves original spoken language and code-mixed speech without automatic translation.
 *
 * @param {Object} props
 * @param {Function} [props.onAudioRecorded] - Callback when audio is ready/selected
 * @param {Function} [props.onAudioDeleted] - Callback when audio is cleared
 * @param {Function} [props.onTranscriptReady] - Callback when speech-to-text transcript is generated
 * @param {Function} [props.onTranscriptSelected] - Callback when citizen confirms using the transcript
 * @param {Function} [props.onDraftReady] - Callback when structured complaint draft is extracted
 * @param {Function} [props.onUseDraft] - Callback when citizen applies the extracted draft
 * @param {boolean} [props.disabled] - Disabled state
 */
export const VoiceComplaintSection = ({
  onAudioRecorded,
  onAudioDeleted,
  onTranscriptReady,
  onTranscriptSelected,
  onDraftReady,
  onUseDraft,
  onStartReview,
  disabled = false,
}) => {
  const { currentLanguage, languages, t } = useLanguage();

  const [voiceState, setVoiceState] = useState(VOICE_STATES.IDLE);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [recordedDuration, setRecordedDuration] = useState(0);
  const [audioBlob, setAudioBlob] = useState(null);
  const [audioUrl, setAudioUrl] = useState(null);
  const [transcript, setTranscript] = useState('');
  const [rawTranscript, setRawTranscript] = useState('');
  const [isCodeMixed, setIsCodeMixed] = useState(false);
  const [detectedLanguages, setDetectedLanguages] = useState([currentLanguage]);
  const [isEditingTranscript, setIsEditingTranscript] = useState(false);
  const [extractionDraft, setExtractionDraft] = useState(null);
  const [isEditingDraft, setIsEditingDraft] = useState(false);
  const [draftEdits, setDraftEdits] = useState({});
  const [errorMessage, setErrorMessage] = useState('');
  const [statusAnnouncement, setStatusAnnouncement] = useState('');

  const mediaStreamRef = useRef(null);
  const mediaRecorderRef = useRef(null);
  const chunksRef = useRef([]);
  const timerRef = useRef(null);
  const audioUrlRef = useRef(null);

  // Keep audioUrlRef in sync for safe unmount revocation
  useEffect(() => {
    audioUrlRef.current = audioUrl;
  }, [audioUrl]);

  // Clean up media streams and object URLs on unmount
  useEffect(() => {
    return () => {
      if (timerRef.current) {
        clearInterval(timerRef.current);
      }
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      }
      if (audioUrlRef.current) {
        URL.revokeObjectURL(audioUrlRef.current);
      }
    };
  }, []);

  const currentLangObj = languages.find((l) => l.code === currentLanguage) || {
    nativeName: 'English',
  };

  /**
   * Cleans up microphone stream tracks
   */
  const stopMediaStream = () => {
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }
  };

  /**
   * Resets existing audio recording and revokes object URL
   */
  const clearAudioData = () => {
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }
    setAudioBlob(null);
    setAudioUrl(null);
    setRecordedDuration(0);
    setElapsedSeconds(0);
    setTranscript('');
    setRawTranscript('');
    setIsCodeMixed(false);
    setDetectedLanguages([currentLanguage]);
    setIsEditingTranscript(false);
    setExtractionDraft(null);
    setIsEditingDraft(false);
    setDraftEdits({});
  };

  /**
   * Starts microphone capture and audio recording
   */
  const handleStartRecording = async () => {
    if (disabled) return;
    setErrorMessage('');

    // Verify browser support
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia ||
      typeof window.MediaRecorder === 'undefined'
    ) {
      const err = t(
        'voice.browserNotSupported',
        'Audio recording is not supported in your browser.'
      );
      setErrorMessage(err);
      setVoiceState(VOICE_STATES.ERROR);
      return;
    }

    try {
      clearAudioData();
      chunksRef.current = [];

      // Explicit user-triggered microphone permission request
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;

      // Select supported audio MIME type
      const recorderMimeType = getSupportedRecorderMimeType();
      const recorder = recorderMimeType
        ? new window.MediaRecorder(stream, { mimeType: recorderMimeType })
        : new window.MediaRecorder(stream);

      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) {
          chunksRef.current.push(e.data);
        }
      };

      recorder.onstop = () => {
        stopMediaStream();

        if (chunksRef.current.length === 0) {
          const err = t(
            'voice.noAudioRecorded',
            'No audio was recorded. Please speak into your microphone and try again.'
          );
          setErrorMessage(err);
          setVoiceState(VOICE_STATES.ERROR);
          return;
        }

        const totalBytes = chunksRef.current.reduce((acc, chunk) => acc + (chunk.size || 0), 0);
        if (totalBytes === 0) {
          const err = t(
            'voice.noAudioRecorded',
            'No audio was recorded. Please speak into your microphone and try again.'
          );
          setErrorMessage(err);
          setVoiceState(VOICE_STATES.ERROR);
          return;
        }

        const blobType = recorder.mimeType || recorderMimeType || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: blobType });
        const url = URL.createObjectURL(blob);

        setAudioBlob(blob);
        setAudioUrl(url);
        setVoiceState(VOICE_STATES.AUDIO_READY);
        setStatusAnnouncement(t('voice.audioReady', 'Audio Ready'));

        if (onAudioRecorded) {
          onAudioRecorded({
            blob,
            url,
            duration: elapsedSeconds,
            language: currentLanguage,
          });
        }
      };

      recorder.start(250); // collect chunks every 250ms
      setVoiceState(VOICE_STATES.RECORDING);
      setElapsedSeconds(0);
      setStatusAnnouncement(t('voice.recordingStarted', 'Recording Started'));

      // Start elapsed timer
      timerRef.current = setInterval(() => {
        setElapsedSeconds((prev) => {
          const next = prev + 1;
          if (next >= MAX_RECORDING_SECONDS) {
            handleStopRecording();
            return MAX_RECORDING_SECONDS;
          }
          return next;
        });
      }, 1000);
    } catch (err) {
      stopMediaStream();
      let msg = '';
      if (
        err.name === 'NotAllowedError' ||
        err.name === 'PermissionDeniedError'
      ) {
        msg = t(
          'voice.micAccessDenied',
          'Microphone Access Denied. Please enable microphone permissions in your browser settings.'
        );
      } else if (
        err.name === 'NotFoundError' ||
        err.name === 'DevicesNotFoundError'
      ) {
        msg = t(
          'voice.micUnavailable',
          'Microphone Unavailable. Please check your audio input device.'
        );
      } else {
        msg =
          err.message ||
          t('voice.micUnavailable', 'Microphone Unavailable. Please check your audio input device.');
      }
      setErrorMessage(msg);
      setVoiceState(VOICE_STATES.ERROR);
    }
  };

  /**
   * Stops current active recording
   */
  const handleStopRecording = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    setRecordedDuration(elapsedSeconds);

    if (
      mediaRecorderRef.current &&
      mediaRecorderRef.current.state === 'recording'
    ) {
      try {
        if (typeof mediaRecorderRef.current.requestData === 'function') {
          mediaRecorderRef.current.requestData();
        }
      } catch (_) {}
      mediaRecorderRef.current.stop();
    } else {
      stopMediaStream();
      setVoiceState(VOICE_STATES.IDLE);
    }
  };

  /**
   * Aborts recording without saving
   */
  const handleCancelRecording = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (
      mediaRecorderRef.current &&
      mediaRecorderRef.current.state === 'recording'
    ) {
      mediaRecorderRef.current.ondataavailable = null;
      mediaRecorderRef.current.onstop = null;
      try {
        mediaRecorderRef.current.stop();
      } catch (_) {}
    }
    stopMediaStream();
    clearAudioData();
    setVoiceState(VOICE_STATES.IDLE);
    setStatusAnnouncement(t('voice.cancel', 'Recording cancelled'));
  };

  /**
   * Discards current recording and returns to IDLE for re-recording
   */
  const handleRecordAgain = () => {
    clearAudioData();
    setVoiceState(VOICE_STATES.IDLE);
    setErrorMessage('');
    if (onAudioDeleted) {
      onAudioDeleted();
    }
  };

  /**
   * Deletes the recording completely
   */
  const handleDeleteRecording = () => {
    clearAudioData();
    setVoiceState(VOICE_STATES.IDLE);
    setErrorMessage('');
    setStatusAnnouncement(t('voice.recordingDeleted', 'Recording deleted.'));
    if (onAudioDeleted) {
      onAudioDeleted();
    }
  };

  /**
   * Marks audio as selected for the current grievance session (Does NOT submit)
   */
  const handleUseThisRecording = () => {
    setVoiceState(VOICE_STATES.PROCESSING_PLACEHOLDER);
    setStatusAnnouncement(
      t('voice.audioAttached', 'Voice recording attached to this complaint session.')
    );
    if (onAudioRecorded) {
      onAudioRecorded({
        blob: audioBlob,
        url: audioUrl,
        duration: recordedDuration || elapsedSeconds,
        transcript,
        language: currentLanguage,
      });
    }
  };

  /**
   * Initiates Sarvam AI Speech-to-Text transcription
   */
  const handleTranscribeVoice = async () => {
    if (!audioBlob) return;
    setErrorMessage('');
    setVoiceState(VOICE_STATES.TRANSCRIBING);
    setStatusAnnouncement(
      t('voice.transcribing', 'Transcribing your voice...')
    );

    try {
      const res = await sarvamSpeechService.transcribeAudio(
        audioBlob,
        currentLanguage
      );

      if (res.success && res.transcript) {
        const analysis = naturalSpeechService.analyzeNaturalSpeech({
          transcript: res.transcript,
          language: currentLanguage,
        });

        const finalNormalized = analysis.normalizedTranscript || res.transcript;
        setRawTranscript(res.transcript);
        setTranscript(finalNormalized);
        setIsCodeMixed(analysis.isCodeMixed);
        setDetectedLanguages(analysis.detectedLanguages);

        // Feature 6: Intelligent complaint field extraction
        const draft = complaintFieldExtractionService.extractComplaintFields({
          transcript: res.transcript,
          normalizedTranscript: finalNormalized,
          language: currentLanguage,
        });
        setExtractionDraft(draft);

        setVoiceState(VOICE_STATES.TRANSCRIPT_READY);
        setStatusAnnouncement(
          t('voice.transcriptTitle', 'Your Transcript')
        );

        if (onDraftReady) {
          onDraftReady(draft);
        }

        if (onTranscriptReady) {
          onTranscriptReady({
            originalTranscript: res.transcript,
            normalizedTranscript: finalNormalized,
            transcript: finalNormalized,
            language: currentLanguage,
            isCodeMixed: analysis.isCodeMixed,
            detectedLanguages: analysis.detectedLanguages,
            extractionDraft: draft,
          });
        }
      } else {
        let msg = t(
          'voice.transcriptionFailed',
          'Transcription failed. Please try again.'
        );
        if (res.error === 'MISSING_API_KEY') {
          msg = t(
            'voice.missingApiKey',
            'Speech-to-text service is not configured. Please contact administrator.'
          );
        } else if (res.error === 'EMPTY_TRANSCRIPT') {
          msg = t(
            'voice.emptyTranscript',
            'No speech recognized. Please speak clearly into your microphone.'
          );
        }
        setErrorMessage(msg);
        setVoiceState(VOICE_STATES.ERROR);
      }
    } catch (err) {
      setErrorMessage(
        err.message ||
          t('voice.transcriptionFailed', 'Transcription failed. Please try again.')
      );
      setVoiceState(VOICE_STATES.ERROR);
    }
  };

  /**
   * Feature 6: Citizen applies the extracted complaint draft to the form.
   * Strictly does NOT submit the complaint!
   */
  const handleUseDraft = () => {
    setVoiceState(VOICE_STATES.PROCESSING_PLACEHOLDER);
    setStatusAnnouncement(
      t(
        'voice.draftCopiedNotice',
        'Draft copied to complaint form as editable values. Please review and submit.'
      )
    );

    const activeDraft = extractionDraft
      ? {
          ...extractionDraft,
          ...(draftEdits || {}),
          description: transcript || extractionDraft.description,
        }
      : complaintFieldExtractionService.extractComplaintFields({
          transcript,
          normalizedTranscript: transcript,
          language: currentLanguage,
        });

    if (onUseDraft) {
      onUseDraft(activeDraft);
    }

    if (onStartReview) {
      onStartReview(activeDraft);
    }

    const payload = {
      originalTranscript: rawTranscript || transcript,
      normalizedTranscript: transcript,
      transcript,
      language: currentLanguage,
      isCodeMixed,
      detectedLanguages,
      extractionDraft: activeDraft,
    };

    if (onTranscriptSelected) {
      onTranscriptSelected(payload);
    }

    if (onAudioRecorded) {
      onAudioRecorded({
        blob: audioBlob,
        url: audioUrl,
        duration: recordedDuration || elapsedSeconds,
        ...payload,
      });
    }
  };

  /**
   * Resets the entire voice recording and draft to IDLE so citizen can start over
   */
  const handleStartOver = () => {
    clearAudioData();
    setVoiceState(VOICE_STATES.IDLE);
    setErrorMessage('');
    setStatusAnnouncement(t('voice.cancel', 'Recording cancelled'));
    if (onAudioDeleted) {
      onAudioDeleted();
    }
  };

  /**
   * Citizen selects to use the transcript for the current session.
   * Strictly does NOT submit the complaint!
   */
  const handleUseTranscript = () => {
    setVoiceState(VOICE_STATES.PROCESSING_PLACEHOLDER);
    setStatusAnnouncement(
      t(
        'voice.transcriptUsed',
        'Transcript attached to session. Form fields remain unchanged.'
      )
    );

    const analysis = naturalSpeechService.analyzeNaturalSpeech({
      transcript,
      language: currentLanguage,
    });

    const activeDraft = extractionDraft || complaintFieldExtractionService.extractComplaintFields({
      transcript,
      normalizedTranscript: analysis.normalizedTranscript || transcript,
      language: currentLanguage,
    });

    const payload = {
      originalTranscript: rawTranscript || transcript,
      normalizedTranscript: analysis.normalizedTranscript || transcript,
      transcript,
      language: currentLanguage,
      isCodeMixed: analysis.isCodeMixed,
      detectedLanguages: analysis.detectedLanguages,
      extractionDraft: activeDraft,
    };

    if (onTranscriptSelected) {
      onTranscriptSelected(payload);
    }

    if (onAudioRecorded) {
      onAudioRecorded({
        blob: audioBlob,
        url: audioUrl,
        duration: recordedDuration || elapsedSeconds,
        ...payload,
      });
    }
  };

  return (
    <div
      className={`voice-section-card ${
        voiceState === VOICE_STATES.RECORDING
          ? 'is-recording'
          : voiceState === VOICE_STATES.AUDIO_READY ||
            voiceState === VOICE_STATES.TRANSCRIPT_READY ||
            voiceState === VOICE_STATES.PROCESSING_PLACEHOLDER
          ? 'is-ready'
          : ''
      }`}
      role="region"
      aria-label={t('voice.voiceComplaint', 'Voice Complaint')}
    >
      {/* Screen Reader Live Announcement */}
      <div className="sr-only" aria-live="polite">
        {statusAnnouncement}
      </div>

      {/* Header Row */}
      <div className="voice-header-row">
        <div className="voice-title-group">
          <Volume2 size={18} style={{ color: 'var(--primary-600, #059669)' }} />
          <strong style={{ fontSize: '0.9rem', color: 'var(--slate-800, #1e293b)' }}>
            {t('voice.voiceComplaint', 'Voice Complaint')}
          </strong>
          <span style={{ fontSize: '0.75rem', color: 'var(--slate-500, #64748b)' }}>
            ({t('voice.voiceInput', 'Voice Input')})
          </span>
        </div>

        {/* Selected Application Voice Language */}
        <div className="voice-badge-pill">
          <Globe size={13} style={{ color: 'var(--primary-600, #059669)' }} />
          <span>
            {t('voice.voiceLanguage', `Voice Language: ${currentLangObj.nativeName}`, {
              lang: currentLangObj.nativeName,
            })}
          </span>
        </div>
      </div>

      {/* =====================================================================
          STATE 1: IDLE
          ===================================================================== */}
      {voiceState === VOICE_STATES.IDLE && (
        <div>
          <p
            style={{
              fontSize: '0.8rem',
              color: 'var(--slate-600, #475569)',
              marginBottom: '0.85rem',
              lineHeight: '1.45',
            }}
          >
            {t(
              'voice.speakNaturally',
              'Speak naturally and describe the problem, location, and urgency.'
            )}
          </p>

          <div className="voice-controls-row">
            <Button
              type="button"
              variant="primary"
              size="sm"
              icon={Mic}
              onClick={handleStartRecording}
              disabled={disabled}
              aria-label={t('voice.startRecording', 'Start Recording')}
            >
              {t('voice.startRecording', 'Start Recording')}
            </Button>
          </div>
        </div>
      )}

      {/* =====================================================================
          STATE 2: RECORDING
          ===================================================================== */}
      {voiceState === VOICE_STATES.RECORDING && (
        <div>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: '0.65rem',
              flexWrap: 'wrap',
              gap: '0.5rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <span className="voice-record-dot" aria-hidden="true" />
              <strong style={{ fontSize: '0.85rem', color: '#be123c' }}>
                {t('voice.recording', 'Recording')}...
              </strong>
            </div>

            <div
              style={{
                fontFamily: 'monospace',
                fontSize: '0.9rem',
                fontWeight: 700,
                color: '#e11d48',
                background: '#fff1f2',
                padding: '0.2rem 0.6rem',
                borderRadius: '4px',
                border: '1px solid #fecdd3',
              }}
              aria-label={`${t('voice.recordingTime', 'Recording Time')}: ${formatDuration(
                elapsedSeconds
              )}`}
            >
              {formatDuration(elapsedSeconds)} / {formatDuration(MAX_RECORDING_SECONDS)}
            </div>
          </div>

          <p
            style={{
              fontSize: '0.75rem',
              color: 'var(--slate-500, #64748b)',
              marginBottom: '0.85rem',
            }}
          >
            {t(
              'voice.recordingNotice',
              'Recording in progress... Speak clearly into your microphone.'
            )}
          </p>

          <div className="voice-controls-row">
            <Button
              type="button"
              variant="danger"
              size="sm"
              icon={Square}
              onClick={handleStopRecording}
              aria-label={t('voice.stopRecording', 'Stop Recording')}
            >
              {t('voice.stopRecording', 'Stop Recording')}
            </Button>

            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={handleCancelRecording}
              aria-label={t('voice.cancel', 'Cancel')}
            >
              {t('voice.cancel', 'Cancel')}
            </Button>
          </div>
        </div>
      )}

      {/* =====================================================================
          STATE 3: AUDIO READY (Preview & Decide: Transcribe or Use Audio)
          ===================================================================== */}
      {voiceState === VOICE_STATES.AUDIO_READY && (
        <div>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: '0.5rem',
              flexWrap: 'wrap',
              gap: '0.5rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', color: '#15803d' }}>
              <CheckCircle2 size={16} />
              <strong style={{ fontSize: '0.85rem' }}>
                {t('voice.audioReady', 'Audio Ready')}
              </strong>
            </div>

            <span
              style={{
                fontSize: '0.75rem',
                fontWeight: 600,
                color: 'var(--slate-500, #64748b)',
                background: '#ffffff',
                padding: '0.15rem 0.5rem',
                borderRadius: '4px',
                border: '1px solid #e2e8f0',
              }}
            >
              {formatDuration(recordedDuration || elapsedSeconds)}
            </span>
          </div>

          {/* Audio Player for Citizen Preview */}
          {audioUrl && (
            <div className="voice-audio-player-wrapper">
              <audio
                controls
                src={audioUrl}
                className="voice-audio-element"
                aria-label={t('voice.listeningPreview', 'Preview Audio')}
              />
            </div>
          )}

          <p
            style={{
              fontSize: '0.75rem',
              color: 'var(--slate-500, #64748b)',
              marginBottom: '0.85rem',
            }}
          >
            {t(
              'voice.reviewBeforeSubmit',
              'Review Before Submit — You can transcribe this recording into text or attach it to your session.'
            )}
          </p>

          <div className="voice-controls-row">
            {/* Feature 4: Primary Transcribe Action */}
            <Button
              type="button"
              variant="primary"
              size="sm"
              icon={Sparkles}
              onClick={handleTranscribeVoice}
              disabled={disabled}
              aria-label={t('voice.transcribe', 'Transcribe Voice')}
            >
              {t('voice.transcribe', 'Transcribe Voice')}
            </Button>

            <Button
              type="button"
              variant="secondary"
              size="sm"
              icon={Check}
              onClick={handleUseThisRecording}
              aria-label={t('voice.useThisRecording', 'Use This Recording')}
            >
              {t('voice.useThisRecording', 'Use This Recording')}
            </Button>

            <Button
              type="button"
              variant="outline"
              size="sm"
              icon={RotateCcw}
              onClick={handleRecordAgain}
              aria-label={t('voice.recordAgain', 'Record Again')}
            >
              {t('voice.recordAgain', 'Record Again')}
            </Button>

            <Button
              type="button"
              variant="ghost"
              size="sm"
              icon={Trash2}
              onClick={handleDeleteRecording}
              aria-label={t('voice.deleteRecording', 'Delete Recording')}
              style={{ color: '#dc2626' }}
            >
              {t('voice.deleteRecording', 'Delete Recording')}
            </Button>
          </div>
        </div>
      )}

      {/* =====================================================================
          STATE 4: TRANSCRIBING (Sarvam AI STT Loading)
          ===================================================================== */}
      {voiceState === VOICE_STATES.TRANSCRIBING && (
        <div className="voice-transcribing-box">
          <div className="voice-spinner" aria-hidden="true" />
          <strong
            style={{
              fontSize: '0.9rem',
              color: 'var(--primary-700, #047857)',
              marginBottom: '0.25rem',
            }}
          >
            {t('voice.transcribing', 'Transcribing your voice...')}
          </strong>
          <span style={{ fontSize: '0.78rem', color: 'var(--slate-500, #64748b)' }}>
            {t('voice.transcribingNotice', 'Processing audio with Sarvam AI. Original spoken language preserved...')}
          </span>
        </div>
      )}

      {/* =====================================================================
          STATE 5: TRANSCRIPT READY (Review & Edit Spoken Text)
          ===================================================================== */}
      {voiceState === VOICE_STATES.TRANSCRIPT_READY && (
        <div>
          <div className="voice-transcript-card">
            <div className="voice-transcript-meta-row">
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', color: '#15803d' }}>
                <FileText size={16} />
                <strong style={{ fontSize: '0.85rem' }}>
                  {t('voice.transcriptTitle', 'Your Transcript')}
                </strong>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                <span
                  style={{
                    fontSize: '0.75rem',
                    fontWeight: 600,
                    color: 'var(--primary-700, #047857)',
                    background: '#f0fdf4',
                    padding: '0.15rem 0.5rem',
                    borderRadius: '4px',
                    border: '1px solid #bbf7d0',
                  }}
                >
                  {t('voice.transcriptPreserved', `Preserved in original language: ${currentLangObj.nativeName}`, {
                    lang: currentLangObj.nativeName,
                  })}
                </span>

                {isCodeMixed ? (
                  <span
                    style={{
                      fontSize: '0.725rem',
                      fontWeight: 600,
                      color: '#b45309',
                      background: '#fffbeb',
                      padding: '0.15rem 0.5rem',
                      borderRadius: '4px',
                      border: '1px solid #fde68a',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.3rem',
                    }}
                    aria-label={t('voice.codeMixedDetected', 'Mixed-language speech detected')}
                  >
                    <Globe size={11} />
                    {t('voice.codeMixedDetected', 'Mixed-language speech detected')}
                  </span>
                ) : (
                  <span
                    style={{
                      fontSize: '0.725rem',
                      fontWeight: 600,
                      color: '#0369a1',
                      background: '#f0f9ff',
                      padding: '0.15rem 0.5rem',
                      borderRadius: '4px',
                      border: '1px solid #bae6fd',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.3rem',
                    }}
                    aria-label={t('voice.naturalSpeechUnderstood', 'Natural speech understood')}
                  >
                    <CheckCircle2 size={11} />
                    {t('voice.naturalSpeechUnderstood', 'Natural speech understood')}
                  </span>
                )}
              </div>
            </div>

            {/* Audio Player preview while reviewing transcript */}
            {audioUrl && (
              <div className="voice-audio-player-wrapper" style={{ marginTop: '0', marginBottom: '0.75rem' }}>
                <audio
                  controls
                  src={audioUrl}
                  className="voice-audio-element"
                  aria-label={t('voice.listeningPreview', 'Preview Audio')}
                />
              </div>
            )}

            {/* Editable Transcript Text Area */}
            <textarea
              className={`voice-transcript-textarea ${!isEditingTranscript ? 'is-readonly' : ''}`}
              value={transcript}
              onChange={(e) => setTranscript(e.target.value)}
              placeholder={t('voice.emptyTranscript', 'No speech recognized.')}
              rows={3}
              readOnly={!isEditingTranscript}
              aria-label={t('voice.transcriptTitle', 'Your Transcript')}
            />

            <p
              style={{
                fontSize: '0.75rem',
                color: 'var(--slate-500, #64748b)',
                marginTop: '0.4rem',
                marginBottom: '0',
              }}
            >
              {t(
                'voice.transcriptHelp',
                'Review or edit the recognized text below before proceeding.'
              )}
            </p>
          </div>

          {/* Feature 6: Structured Complaint Draft Review Section */}
          {extractionDraft && (
            <div
              className="voice-draft-card"
              style={{
                marginTop: '0.85rem',
                padding: '1rem',
                background: '#f8fafc',
                borderRadius: '8px',
                border: '1px solid #cbd5e1',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginBottom: '0.75rem',
                  flexWrap: 'wrap',
                  gap: '0.5rem',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--primary-700, #047857)' }}>
                  <Sparkles size={16} />
                  <strong style={{ fontSize: '0.9rem' }}>
                    {t('voice.generatedDraftTitle', 'AI Generated Complaint Draft')}
                  </strong>
                </div>
                <span
                  style={{
                    fontSize: '0.72rem',
                    color: 'var(--slate-500)',
                    background: '#ffffff',
                    padding: '0.15rem 0.5rem',
                    borderRadius: '4px',
                    border: '1px solid #e2e8f0',
                  }}
                >
                  {t('voice.reviewBeforeSubmit', 'Review Before Submit')}
                </span>
              </div>

              {/* Grid of draft fields */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                  gap: '0.65rem',
                  marginBottom: '0.75rem',
                }}
              >
                {/* Title */}
                <div style={{ background: '#ffffff', padding: '0.6rem 0.75rem', borderRadius: '6px', border: '1px solid #e2e8f0' }}>
                  <div style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 600, textTransform: 'uppercase', marginBottom: '0.2rem' }}>
                    {t('complaint.titleLabel', 'Title')}
                  </div>
                  {isEditingDraft ? (
                    <input
                      type="text"
                      className="form-input"
                      style={{ fontSize: '0.85rem', width: '100%', padding: '0.3rem 0.5rem' }}
                      value={draftEdits.title !== undefined ? draftEdits.title : extractionDraft.title || ''}
                      onChange={(e) => setDraftEdits((prev) => ({ ...prev, title: e.target.value }))}
                      placeholder={t('complaint.titlePlaceholder', 'Issue Title')}
                    />
                  ) : (
                    <div style={{ fontSize: '0.85rem', fontWeight: 600, color: '#1e293b' }}>
                      {draftEdits.title || extractionDraft.title || `[${t('voice.notDetected', 'Not detected')}]`}
                    </div>
                  )}
                </div>

                {/* Category */}
                <div style={{ background: '#ffffff', padding: '0.6rem 0.75rem', borderRadius: '6px', border: '1px solid #e2e8f0' }}>
                  <div style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 600, textTransform: 'uppercase', marginBottom: '0.2rem' }}>
                    {t('complaint.categoryLabel', 'Category')}
                  </div>
                  <div style={{ fontSize: '0.85rem', fontWeight: 600, color: '#047857', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                    <Tag size={13} />
                    <span>{t(`categories.${draftEdits.category || extractionDraft.category}`, draftEdits.category || extractionDraft.category)}</span>
                  </div>
                </div>

                {/* Problem Type */}
                <div style={{ background: '#ffffff', padding: '0.6rem 0.75rem', borderRadius: '6px', border: '1px solid #e2e8f0' }}>
                  <div style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 600, textTransform: 'uppercase', marginBottom: '0.2rem' }}>
                    {t('voice.problemType', 'Problem Type')}
                  </div>
                  <div style={{ fontSize: '0.85rem', fontWeight: 600, color: '#0284c7' }}>
                    {extractionDraft.problemType || `[${t('voice.notDetected', 'Not detected')}]`}
                  </div>
                </div>

                {/* District */}
                <div style={{ background: '#ffffff', padding: '0.6rem 0.75rem', borderRadius: '6px', border: '1px solid #e2e8f0' }}>
                  <div style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 600, textTransform: 'uppercase', marginBottom: '0.2rem' }}>
                    {t('complaint.districtLabel', 'District')}
                  </div>
                  <div style={{ fontSize: '0.85rem', fontWeight: 500, color: extractionDraft.district ? '#1e293b' : '#94a3b8' }}>
                    {draftEdits.district || extractionDraft.district || `[${t('voice.notDetected', 'Not detected')}]`}
                  </div>
                </div>

                {/* Village */}
                <div style={{ background: '#ffffff', padding: '0.6rem 0.75rem', borderRadius: '6px', border: '1px solid #e2e8f0' }}>
                  <div style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 600, textTransform: 'uppercase', marginBottom: '0.2rem' }}>
                    {t('complaint.villageLabel', 'Village')}
                  </div>
                  <div style={{ fontSize: '0.85rem', fontWeight: 500, color: extractionDraft.village ? '#1e293b' : '#94a3b8' }}>
                    {draftEdits.village || extractionDraft.village || `[${t('voice.notDetected', 'Not detected')}]`}
                  </div>
                </div>

                {/* Landmark */}
                <div style={{ background: '#ffffff', padding: '0.6rem 0.75rem', borderRadius: '6px', border: '1px solid #e2e8f0' }}>
                  <div style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 600, textTransform: 'uppercase', marginBottom: '0.2rem' }}>
                    {t('complaint.landmarkLabel', 'Landmark')}
                  </div>
                  <div style={{ fontSize: '0.85rem', fontWeight: 500, color: extractionDraft.landmark ? '#1e293b' : '#94a3b8' }}>
                    {draftEdits.landmark || extractionDraft.landmark || `[${t('voice.notDetected', 'Not detected')}]`}
                  </div>
                </div>
              </div>

              {/* Description */}
              <div style={{ background: '#ffffff', padding: '0.6rem 0.75rem', borderRadius: '6px', border: '1px solid #e2e8f0' }}>
                <div style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 600, textTransform: 'uppercase', marginBottom: '0.2rem' }}>
                  {t('complaint.descriptionLabel', 'Description')}
                </div>
                <div style={{ fontSize: '0.85rem', color: '#334155', fontStyle: 'italic', wordBreak: 'break-word' }}>
                  "{extractionDraft.description || transcript}"
                </div>
              </div>
            </div>
          )}

          <div className="voice-controls-row">
            {/* Feature 6: Primary Use Draft Action */}
            <Button
              type="button"
              variant="primary"
              size="sm"
              icon={Sparkles}
              onClick={handleUseDraft}
              disabled={disabled || (!transcript.trim() && !extractionDraft)}
              aria-label={t('voice.useDraft', 'Use Draft')}
            >
              {t('voice.useDraft', 'Use Draft')}
            </Button>

            {/* Feature 7: Review Complaint Before Submission */}
            <Button
              type="button"
              variant="outline"
              size="sm"
              icon={Sparkles}
              onClick={() => {
                const activeDraft = extractionDraft
                  ? {
                      ...extractionDraft,
                      ...(draftEdits || {}),
                      description: transcript || extractionDraft.description,
                    }
                  : complaintFieldExtractionService.extractComplaintFields({
                      transcript,
                      normalizedTranscript: transcript,
                      language: currentLanguage,
                    });
                if (onStartReview) {
                  onStartReview(activeDraft);
                } else if (onUseDraft) {
                  onUseDraft(activeDraft);
                }
              }}
              disabled={disabled || (!transcript.trim() && !extractionDraft)}
              aria-label={t('review.reviewScreenTitle', 'Review Complaint Before Submission')}
              style={{ fontWeight: 600, borderColor: 'var(--primary-500)', color: 'var(--primary-700)' }}
            >
              {t('review.reviewScreenTitle', 'Review Complaint Before Submission')}
            </Button>

            {/* Feature 6: Edit Toggle */}
            <Button
              type="button"
              variant="secondary"
              size="sm"
              icon={Edit3}
              onClick={() => {
                setIsEditingDraft((prev) => !prev);
                setIsEditingTranscript((prev) => !prev);
              }}
              aria-label={
                isEditingDraft || isEditingTranscript
                  ? t('voice.saveDraft', 'Done Editing')
                  : t('voice.editDraft', 'Edit')
              }
            >
              {isEditingDraft || isEditingTranscript
                ? t('voice.saveDraft', 'Done Editing')
                : t('voice.editDraft', 'Edit')}
            </Button>

            {/* Feature 6: Start Over Action */}
            <Button
              type="button"
              variant="outline"
              size="sm"
              icon={RotateCcw}
              onClick={handleStartOver}
              aria-label={t('voice.startOver', 'Start Over')}
            >
              {t('voice.startOver', 'Start Over')}
            </Button>

            {/* Feature 4: Use Transcript (Does NOT submit) */}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              icon={Check}
              onClick={handleUseTranscript}
              disabled={disabled || !transcript.trim()}
              aria-label={t('voice.useTranscript', 'Use Transcript')}
            >
              {t('voice.useTranscript', 'Use Transcript')}
            </Button>

            <Button
              type="button"
              variant="ghost"
              size="sm"
              icon={Trash2}
              onClick={handleDeleteRecording}
              aria-label={t('voice.deleteRecording', 'Delete Recording')}
              style={{ color: '#dc2626' }}
            >
              {t('voice.deleteRecording', 'Delete Recording')}
            </Button>
          </div>
        </div>
      )}

      {/* =====================================================================
          STATE 6: PROCESSING PLACEHOLDER / ATTACHED TO SESSION
          ===================================================================== */}
      {voiceState === VOICE_STATES.PROCESSING_PLACEHOLDER && (
        <div>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: '0.5rem',
              flexWrap: 'wrap',
              gap: '0.5rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', color: '#15803d' }}>
              <CheckCircle2 size={16} />
              <strong style={{ fontSize: '0.85rem' }}>
                {transcript
                  ? t('voice.transcriptUsed', 'Transcript attached to session. Form fields remain unchanged.')
                  : t('voice.audioAttached', 'Voice recording attached to this complaint session.')}
              </strong>
            </div>

            <span
              style={{
                fontSize: '0.75rem',
                fontWeight: 600,
                color: 'var(--slate-500, #64748b)',
                background: '#ffffff',
                padding: '0.15rem 0.5rem',
                borderRadius: '4px',
                border: '1px solid #e2e8f0',
              }}
            >
              {formatDuration(recordedDuration || elapsedSeconds)}
            </span>
          </div>

          {/* Transcript Snippet Display */}
          {transcript && (
            <div
              style={{
                padding: '0.6rem 0.75rem',
                background: '#f8fafc',
                border: '1px solid #e2e8f0',
                borderRadius: '6px',
                fontSize: '0.825rem',
                color: 'var(--slate-800, #1e293b)',
                marginBottom: '0.65rem',
                fontStyle: 'italic',
              }}
            >
              "{transcript}"
            </div>
          )}

          {/* Audio Player for Session Review */}
          {audioUrl && (
            <div className="voice-audio-player-wrapper">
              <audio
                controls
                src={audioUrl}
                className="voice-audio-element"
                aria-label={t('voice.listeningPreview', 'Preview Audio')}
              />
            </div>
          )}

          <p
            style={{
              fontSize: '0.75rem',
              color: 'var(--slate-500, #64748b)',
              marginBottom: '0.75rem',
            }}
          >
            {t(
              'voice.speakNaturally',
              'You can review your recording above and proceed to fill or verify the complaint details below.'
            )}
          </p>

          <div className="voice-controls-row">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              icon={RotateCcw}
              onClick={handleRecordAgain}
              aria-label={t('voice.recordAgain', 'Record Again')}
            >
              {t('voice.recordAgain', 'Record Again')}
            </Button>

            <Button
              type="button"
              variant="outline"
              size="sm"
              icon={Trash2}
              onClick={handleDeleteRecording}
              aria-label={t('voice.deleteRecording', 'Delete Recording')}
              style={{ color: '#dc2626', borderColor: '#fca5a5' }}
            >
              {t('voice.deleteRecording', 'Delete Recording')}
            </Button>
          </div>
        </div>
      )}

      {/* =====================================================================
          STATE 7: ERROR
          ===================================================================== */}
      {voiceState === VOICE_STATES.ERROR && (
        <div>
          <div
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              gap: '0.5rem',
              color: '#b91c1c',
              background: '#fef2f2',
              border: '1px solid #fecaca',
              padding: '0.75rem',
              borderRadius: '6px',
              fontSize: '0.8rem',
              marginBottom: '0.75rem',
            }}
          >
            <AlertCircle size={16} style={{ flexShrink: 0, marginTop: '2px' }} />
            <span>{errorMessage}</span>
          </div>

          <div className="voice-controls-row">
            {audioBlob ? (
              <Button
                type="button"
                variant="primary"
                size="sm"
                icon={Sparkles}
                onClick={handleTranscribeVoice}
                disabled={disabled}
                aria-label={t('voice.tryAgain', 'Try Again')}
              >
                {t('voice.tryAgain', 'Try Again')}
              </Button>
            ) : (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                icon={RotateCcw}
                onClick={handleRecordAgain}
                aria-label={t('voice.tryAgain', 'Try Again')}
              >
                {t('voice.tryAgain', 'Try Again')}
              </Button>
            )}

            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                if (audioBlob) {
                  setVoiceState(VOICE_STATES.AUDIO_READY);
                } else {
                  setVoiceState(VOICE_STATES.IDLE);
                }
                setErrorMessage('');
              }}
              aria-label={t('voice.cancel', 'Cancel')}
            >
              {t('voice.cancel', 'Cancel')}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
};

export default VoiceComplaintSection;
