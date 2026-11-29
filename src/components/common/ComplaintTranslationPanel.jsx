/**
 * @file ComplaintTranslationPanel.jsx
 * @description Feature 8: Multilingual Complaint Translation Panel for Officers and Admins.
 * Allows municipal officers and administrators to view AI-assisted translations of citizen
 * complaints in their preferred language (English, Tamil, Kannada, Hindi) while preserving
 * the citizen's original text as the authoritative record.
 */

import React, { useState, useEffect } from 'react';
import {
  Languages,
  ArrowRight,
  RotateCcw,
  Sparkles,
  AlertCircle,
  CheckCircle2,
  Columns,
  Eye,
  FileText,
  Clock,
  Cpu,
  HelpCircle,
} from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { useAuth } from '../../context/AuthContext';
import { Button } from './Button';
import {
  complaintTranslationService,
  SUPPORTED_TRANSLATION_LANGUAGES,
} from '../../services/complaintTranslationService';

export const VIEW_MODES = {
  BOTH: 'BOTH',
  ORIGINAL: 'ORIGINAL',
  TRANSLATION: 'TRANSLATION',
};

export const ComplaintTranslationPanel = ({
  grievance = {},
  defaultTargetLanguage = 'en',
  onTranslationComplete,
  className = '',
  style = {},
}) => {
  const { t } = useLanguage();
  const { currentUser, role } = useAuth();

  // Determine original/source text and language
  const originalTitle = grievance.title || '';
  const originalDescription = grievance.description || '';
  const originalLandmark = grievance.landmark || '';
  const recordedSourceLang =
    grievance.originalLanguage ||
    grievance.voiceLanguage ||
    complaintTranslationService.detectLanguage(`${originalTitle} ${originalDescription}`);

  const [sourceLanguage, setSourceLanguage] = useState(recordedSourceLang);
  const [targetLanguage, setTargetLanguage] = useState(
    defaultTargetLanguage !== recordedSourceLang ? defaultTargetLanguage : defaultTargetLanguage === 'en' ? 'ta' : 'en'
  );
  const [viewMode, setViewMode] = useState(VIEW_MODES.BOTH);

  const [status, setStatus] = useState('idle'); // 'idle' | 'translating' | 'completed' | 'failed' | 'same_language'
  const [translationResult, setTranslationResult] = useState(null);
  const [errorMessage, setErrorMessage] = useState('');

  // Sync detected source language if grievance updates
  useEffect(() => {
    const lang =
      grievance.originalLanguage ||
      grievance.voiceLanguage ||
      complaintTranslationService.detectLanguage(`${grievance.title || ''} ${grievance.description || ''}`);
    setSourceLanguage(lang);

    // If pre-existing translation exists in grievance.translationMetadata, validate it before loading
    const existingTrans = grievance.translationMetadata?.translations?.[targetLanguage];
    if (
      existingTrans &&
      existingTrans.status === 'completed' &&
      complaintTranslationService.isValidTranslation(
        originalTitle || originalDescription,
        existingTrans.title || existingTrans.description,
        lang,
        targetLanguage
      )
    ) {
      setTranslationResult(existingTrans);
      setStatus('completed');
    } else {
      setTranslationResult(null);
      setStatus('idle');
    }
  }, [grievance, targetLanguage]);

  // Check RBAC permission
  const isAuthorized = complaintTranslationService.canUserTranslateGrievance(currentUser, role);

  // If unauthorized, return null or safe citizen view (citizens view their original text directly)
  if (!isAuthorized) {
    return null;
  }

  const handleTranslate = async (forceRetranslate = false) => {
    setErrorMessage('');

    // Check same-language
    if (sourceLanguage === targetLanguage) {
      setStatus('same_language');
      setTranslationResult({
        title: originalTitle,
        description: originalDescription,
        landmark: originalLandmark,
        isSameLanguage: true,
        sourceLanguage,
        targetLanguage,
      });
      return;
    }

    setStatus('translating');

    try {
      const res = await complaintTranslationService.translateComplaint({
        title: originalTitle,
        description: originalDescription,
        landmark: originalLandmark,
        sourceLanguage,
        targetLanguage,
        complaintId: grievance.id || grievance.grievanceId,
        bypassCache: forceRetranslate,
      });

      if (res.success) {
        if (res.isSameLanguage) {
          setStatus('same_language');
        } else {
          setStatus('completed');
        }
        setTranslationResult(res);
        if (onTranslationComplete) {
          onTranslationComplete(res);
        }
      } else {
        setStatus('failed');
        setErrorMessage(res.error || t('translation.failedNotice', 'Translation unavailable. You can continue using the original complaint.'));
      }
    } catch (err) {
      setStatus('failed');
      setErrorMessage(err.message || t('translation.failedNotice', 'Translation unavailable. You can continue using the original complaint.'));
    }
  };

  const sourceLangName = SUPPORTED_TRANSLATION_LANGUAGES[sourceLanguage] || sourceLanguage;
  const targetLangName = SUPPORTED_TRANSLATION_LANGUAGES[targetLanguage] || targetLanguage;

  return (
    <div
      className={`complaint-translation-panel ${className}`}
      style={{
        marginTop: '1.25rem',
        marginBottom: '1.25rem',
        padding: '1.25rem',
        background: '#ffffff',
        border: '1.5px solid var(--primary-300, #93c5fd)',
        borderRadius: 'var(--radius-lg, 12px)',
        boxShadow: '0 2px 8px rgba(0, 0, 0, 0.05)',
        boxSizing: 'border-box',
        wordBreak: 'break-word',
        ...style,
      }}
      aria-labelledby="translation-panel-heading"
    >
      {/* Header & Controls Bar */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '1rem',
          paddingBottom: '1rem',
          borderBottom: '1px solid var(--slate-200, #e2e8f0)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
          <div
            style={{
              width: '36px',
              height: '36px',
              borderRadius: 'var(--radius-md, 8px)',
              background: 'var(--primary-50, #eff6ff)',
              color: 'var(--primary-700, #1d4ed8)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Languages size={20} />
          </div>
          <div>
            <h3
              id="translation-panel-heading"
              style={{
                fontSize: '1.05rem',
                fontWeight: 700,
                color: 'var(--slate-900, #0f172a)',
                margin: 0,
              }}
            >
              {t('translation.title', 'Complaint Translation')}
            </h3>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginTop: '0.2rem' }}>
              <span style={{ fontSize: '0.8rem', color: 'var(--slate-500, #64748b)' }}>
                {t('translation.originalLanguage', 'Original Language')}:
              </span>
              <span
                style={{
                  fontSize: '0.75rem',
                  fontWeight: 700,
                  padding: '0.15rem 0.5rem',
                  background: 'var(--slate-100, #f1f5f9)',
                  color: 'var(--slate-700, #334155)',
                  borderRadius: '4px',
                  border: '1px solid var(--slate-300, #cbd5e1)',
                }}
              >
                {sourceLangName}
              </span>
            </div>
          </div>
        </div>

        {/* Translation Language Selector & Action */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
            flexWrap: 'wrap',
          }}
        >
          <label
            htmlFor="target-lang-select"
            style={{
              fontSize: '0.825rem',
              fontWeight: 600,
              color: 'var(--slate-700, #334155)',
            }}
          >
            {t('translation.targetLanguage', 'Translation Language')}:
          </label>
          <select
            id="target-lang-select"
            className="form-select"
            value={targetLanguage}
            onChange={(e) => {
              setTargetLanguage(e.target.value);
              setStatus('idle');
              setTranslationResult(null);
            }}
            style={{
              padding: '0.4rem 0.75rem',
              fontSize: '0.85rem',
              borderRadius: '6px',
              border: '1px solid var(--slate-300, #cbd5e1)',
              background: '#ffffff',
              cursor: 'pointer',
            }}
          >
            {Object.entries(SUPPORTED_TRANSLATION_LANGUAGES).map(([code, name]) => (
              <option key={code} value={code}>
                {name}
              </option>
            ))}
          </select>

          <Button
            type="button"
            variant="primary"
            size="sm"
            icon={Languages}
            onClick={() => handleTranslate(status === 'completed')}
            loading={status === 'translating'}
            disabled={status === 'translating'}
            aria-label={
              status === 'completed'
                ? t('translation.retranslate', 'Translate Again')
                : t('translation.translate', 'Translate')
            }
          >
            {status === 'completed'
              ? t('translation.retranslate', 'Translate Again')
              : t('translation.translate', 'Translate')}
          </Button>
        </div>
      </div>

      {/* Same-Language Info Notice */}
      {status === 'same_language' && (
        <div
          style={{
            marginTop: '1rem',
            padding: '0.75rem 1rem',
            background: 'var(--info-bg, #eff6ff)',
            border: '1px solid var(--info-border, #bfdbfe)',
            borderRadius: 'var(--radius-md, 8px)',
            color: 'var(--info-text, #1e40af)',
            fontSize: '0.85rem',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
          }}
        >
          <HelpCircle size={16} />
          <span>
            {t(
              'translation.sameLanguageNotice',
              `Original language is already ${targetLangName}.`,
              { language: targetLangName }
            )}
          </span>
        </div>
      )}

      {/* Error / Failure Banner (Original remains visible) */}
      {status === 'failed' && (
        <div
          role="alert"
          style={{
            marginTop: '1rem',
            padding: '0.75rem 1rem',
            background: 'var(--warning-bg, #fffbeb)',
            border: '1px solid var(--warning-border, #fde68a)',
            borderRadius: 'var(--radius-md, 8px)',
            color: 'var(--warning-text, #92400e)',
            fontSize: '0.85rem',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
          }}
        >
          <AlertCircle size={16} style={{ flexShrink: 0 }} />
          <div>
            <strong>{t('translation.failed', 'Translation failed')}:</strong>{' '}
            {errorMessage || t('translation.failedNotice', 'Translation unavailable. You can continue using the original complaint.')}
          </div>
        </div>
      )}

      {/* View Switcher Controls (When translation is completed) */}
      {status === 'completed' && translationResult && (
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '0.5rem',
            marginTop: '1rem',
            marginBottom: '0.75rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            <span
              style={{
                fontSize: '0.72rem',
                fontWeight: 700,
                color: '#15803d',
                background: '#f0fdf4',
                border: '1px solid #bbf7d0',
                padding: '0.2rem 0.55rem',
                borderRadius: '999px',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.25rem',
              }}
            >
              <Sparkles size={11} />
              {t('translation.aiGeneratedBadge', 'AI Generated Translation')}
            </span>

            {translationResult.fromCache && (
              <span
                style={{
                  fontSize: '0.7rem',
                  fontWeight: 600,
                  color: 'var(--slate-600, #475569)',
                  background: 'var(--slate-100, #f1f5f9)',
                  padding: '0.15rem 0.45rem',
                  borderRadius: '4px',
                }}
              >
                {t('translation.cachedBadge', 'Cached')}
              </span>
            )}
          </div>

          {/* View Toggles */}
          <div
            role="tablist"
            aria-label="Complaint View Modes"
            style={{
              display: 'inline-flex',
              background: 'var(--slate-100, #f1f5f9)',
              padding: '2px',
              borderRadius: '6px',
              border: '1px solid var(--slate-200, #e2e8f0)',
            }}
          >
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === VIEW_MODES.BOTH}
              onClick={() => setViewMode(VIEW_MODES.BOTH)}
              style={{
                border: 'none',
                background: viewMode === VIEW_MODES.BOTH ? '#ffffff' : 'transparent',
                color: viewMode === VIEW_MODES.BOTH ? 'var(--primary-700, #1d4ed8)' : 'var(--slate-600, #475569)',
                padding: '0.25rem 0.6rem',
                fontSize: '0.75rem',
                fontWeight: 600,
                borderRadius: '4px',
                cursor: 'pointer',
                boxShadow: viewMode === VIEW_MODES.BOTH ? '0 1px 3px rgba(0,0,0,0.1)' : 'none',
              }}
            >
              {t('translation.viewBoth', 'Original + Translation')}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === VIEW_MODES.ORIGINAL}
              onClick={() => setViewMode(VIEW_MODES.ORIGINAL)}
              style={{
                border: 'none',
                background: viewMode === VIEW_MODES.ORIGINAL ? '#ffffff' : 'transparent',
                color: viewMode === VIEW_MODES.ORIGINAL ? 'var(--primary-700, #1d4ed8)' : 'var(--slate-600, #475569)',
                padding: '0.25rem 0.6rem',
                fontSize: '0.75rem',
                fontWeight: 600,
                borderRadius: '4px',
                cursor: 'pointer',
                boxShadow: viewMode === VIEW_MODES.ORIGINAL ? '0 1px 3px rgba(0,0,0,0.1)' : 'none',
              }}
            >
              {t('translation.viewOriginal', 'Original')}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === VIEW_MODES.TRANSLATION}
              onClick={() => setViewMode(VIEW_MODES.TRANSLATION)}
              style={{
                border: 'none',
                background: viewMode === VIEW_MODES.TRANSLATION ? '#ffffff' : 'transparent',
                color: viewMode === VIEW_MODES.TRANSLATION ? 'var(--primary-700, #1d4ed8)' : 'var(--slate-600, #475569)',
                padding: '0.25rem 0.6rem',
                fontSize: '0.75rem',
                fontWeight: 600,
                borderRadius: '4px',
                cursor: 'pointer',
                boxShadow: viewMode === VIEW_MODES.TRANSLATION ? '0 1px 3px rgba(0,0,0,0.1)' : 'none',
              }}
            >
              {t('translation.viewTranslation', 'Translation')}
            </button>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div
        style={{
          marginTop: '0.75rem',
          display: 'grid',
          gridTemplateColumns:
            status === 'completed' && viewMode === VIEW_MODES.BOTH
              ? 'repeat(auto-fit, minmax(280px, 1fr))'
              : '1fr',
          gap: '1rem',
        }}
      >
        {/* LEFT / FIRST: Original Citizen Complaint */}
        {(viewMode === VIEW_MODES.BOTH || viewMode === VIEW_MODES.ORIGINAL || status !== 'completed') && (
          <div
            style={{
              padding: '1rem',
              background: '#ffffff',
              border: '1px solid var(--slate-200, #e2e8f0)',
              borderRadius: 'var(--radius-md, 8px)',
              boxSizing: 'border-box',
              wordBreak: 'break-word',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: '0.5rem',
                paddingBottom: '0.35rem',
                borderBottom: '1px solid var(--slate-100, #f1f5f9)',
              }}
            >
              <div style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--slate-500, #64748b)', textTransform: 'uppercase' }}>
                {t('translation.originalComplaint', 'Original Complaint')}
              </div>
              <span
                style={{
                  fontSize: '0.7rem',
                  fontWeight: 600,
                  color: 'var(--slate-600, #475569)',
                  background: 'var(--slate-100, #f1f5f9)',
                  padding: '0.1rem 0.4rem',
                  borderRadius: '4px',
                }}
              >
                {sourceLangName}
              </span>
            </div>

            <div style={{ marginBottom: '0.65rem' }}>
              <div style={{ fontSize: '0.75rem', color: 'var(--slate-400, #94a3b8)', fontWeight: 600 }}>
                {t('complaint.title', 'Title')}:
              </div>
              <div style={{ fontSize: '0.9rem', fontWeight: 600, color: 'var(--slate-900, #0f172a)' }}>
                {originalTitle || '—'}
              </div>
            </div>

            <div style={{ marginBottom: '0.65rem' }}>
              <div style={{ fontSize: '0.75rem', color: 'var(--slate-400, #94a3b8)', fontWeight: 600 }}>
                {t('complaint.description', 'Description')}:
              </div>
              <p
                style={{
                  fontSize: '0.85rem',
                  color: 'var(--slate-800, #1e293b)',
                  lineHeight: 1.5,
                  margin: '0.2rem 0 0 0',
                  whiteSpace: 'pre-wrap',
                }}
              >
                {originalDescription || t('translation.noDescription', 'No description provided')}
              </p>
            </div>

            {originalLandmark && (
              <div>
                <div style={{ fontSize: '0.75rem', color: 'var(--slate-400, #94a3b8)', fontWeight: 600 }}>
                  {t('complaint.landmark', 'Landmark')}:
                </div>
                <div style={{ fontSize: '0.825rem', color: 'var(--slate-700, #334155)' }}>
                  {originalLandmark}
                </div>
              </div>
            )}
          </div>
        )}

        {/* RIGHT / SECOND: AI Translation */}
        {status === 'completed' && translationResult && (viewMode === VIEW_MODES.BOTH || viewMode === VIEW_MODES.TRANSLATION) && (
          <div
            aria-live="polite"
            style={{
              padding: '1rem',
              background: 'var(--primary-50, #eff6ff)',
              border: '1.5px solid var(--primary-300, #93c5fd)',
              borderRadius: 'var(--radius-md, 8px)',
              boxSizing: 'border-box',
              wordBreak: 'break-word',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: '0.5rem',
                paddingBottom: '0.35rem',
                borderBottom: '1px solid var(--primary-100, #dbeafe)',
              }}
            >
              <div style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--primary-800, #1e40af)', textTransform: 'uppercase' }}>
                {t('translation.aiTranslation', 'AI Translation')}
              </div>
              <span
                style={{
                  fontSize: '0.7rem',
                  fontWeight: 600,
                  color: 'var(--primary-700, #1d4ed8)',
                  background: '#ffffff',
                  border: '1px solid var(--primary-200, #bfdbfe)',
                  padding: '0.1rem 0.4rem',
                  borderRadius: '4px',
                }}
              >
                {targetLangName}
              </span>
            </div>

            <div style={{ marginBottom: '0.65rem' }}>
              <div style={{ fontSize: '0.75rem', color: 'var(--primary-700, #1d4ed8)', fontWeight: 600 }}>
                {t('complaint.title', 'Title')}:
              </div>
              <div style={{ fontSize: '0.9rem', fontWeight: 600, color: 'var(--slate-900, #0f172a)' }}>
                {translationResult.title || '—'}
              </div>
            </div>

            <div style={{ marginBottom: '0.65rem' }}>
              <div style={{ fontSize: '0.75rem', color: 'var(--primary-700, #1d4ed8)', fontWeight: 600 }}>
                {t('complaint.description', 'Description')}:
              </div>
              <p
                style={{
                  fontSize: '0.85rem',
                  color: 'var(--slate-800, #1e293b)',
                  lineHeight: 1.5,
                  margin: '0.2rem 0 0 0',
                  whiteSpace: 'pre-wrap',
                }}
              >
                {translationResult.description || t('translation.noDescription', 'No description provided')}
              </p>
            </div>

            {translationResult.landmark && (
              <div>
                <div style={{ fontSize: '0.75rem', color: 'var(--primary-700, #1d4ed8)', fontWeight: 600 }}>
                  {t('complaint.landmark', 'Landmark')}:
                </div>
                <div style={{ fontSize: '0.825rem', color: 'var(--slate-700, #334155)' }}>
                  {translationResult.landmark}
                </div>
              </div>
            )}

            {/* Translation Metadata Footer */}
            <div
              style={{
                marginTop: '0.85rem',
                paddingTop: '0.5rem',
                borderTop: '1px dashed var(--primary-200, #bfdbfe)',
                fontSize: '0.72rem',
                color: 'var(--slate-500, #64748b)',
                display: 'flex',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '0.25rem',
              }}
            >
              <span>
                <strong>Provider:</strong> {translationResult.provider || 'AI Engine'}
              </span>
              {translationResult.translatedAt && (
                <span>
                  {new Date(translationResult.translatedAt).toLocaleTimeString()}
                </span>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default ComplaintTranslationPanel;
