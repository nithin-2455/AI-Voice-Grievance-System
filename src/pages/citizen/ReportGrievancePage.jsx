import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { Card } from '../../components/common/Card';
import { Button } from '../../components/common/Button';
import { SeverityBadge } from '../../components/common/Badge';
import { CATEGORIES, COMPLAINT_VISIBILITY } from '../../models/schema.js';
import {
  isValidDistrictVillage,
  LOCATION_SOURCES,
} from '../../models/locationMaster.js';
import { grievanceService } from '../../services/firebase/grievanceService.js';
import { aiClassificationService } from '../../services/ai/aiClassificationService.js';
import { useLanguage } from '../../context/LanguageContext';
import { LanguageSelector } from '../../components/common/LanguageSelector';
import { ConversationalVoiceAssistant } from '../../components/citizen/ConversationalVoiceAssistant';
import { CitizenComplaintReview } from '../../components/citizen/CitizenComplaintReview';
import {
  CheckCircle2,
  ArrowRight,
  FileText,
  AlertCircle,
  Home,
  Globe,
} from 'lucide-react';

import { safeTrim } from '../../utils/formUtils.js';
export { safeTrim };

export const ReportGrievancePage = () => {
  const { currentUser } = useAuth();
  const { t } = useLanguage();
  const navigate = useNavigate();

  const [category, setCategory] = useState('roads');
  const [problemType, setProblemType] = useState('');
  const [customCategory] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');

  // Location Hierarchy State
  const [district, setDistrict] = useState('Salem');
  const [village, setVillage] = useState('Salem North');
  const [locationMode, setLocationMode] = useState(LOCATION_SOURCES.GPS); // 'GPS' | 'MANUAL'
  const [gpsCoordinates, setGpsCoordinates] = useState(null);
  const [standardizedLocation, setStandardizedLocation] = useState(null);
  const [landmark, setLandmark] = useState('');

  const [visibility, setVisibility] = useState(COMPLAINT_VISIBILITY.PUBLIC);
  const [files, setFiles] = useState([]);
  const [voiceAudio, setVoiceAudio] = useState(null);
  const [voiceTranscript, setVoiceTranscript] = useState('');
  const [voiceNormalizedTranscript] = useState('');
  const [voiceLanguage, setVoiceLanguage] = useState('');
  const [voiceIsCodeMixed] = useState(false);
  const [voiceDetectedLanguages] = useState([]);
  const [voiceExtractionDraft, setVoiceExtractionDraft] = useState(null);
  const [problemDuration, setProblemDuration] = useState('');
  const [issueLocationConfirmed, setIssueLocationConfirmed] = useState(false);
  const [showReviewScreen, setShowReviewScreen] = useState(false);
  const [citizenReviewedComplaint, setCitizenReviewedComplaint] = useState(null);
  const [reviewMetadata, setReviewMetadata] = useState(null);
  const [isReviewConfirmed, setIsReviewConfirmed] = useState(false);

  // AI Classification Assistance State
  const [aiPrediction, setAiPrediction] = useState(null);

  const [submitting, setSubmitting] = useState(false);
  const [submittedGrievance, setSubmittedGrievance] = useState(null);
  const [formError, setFormError] = useState('');

  // AI Classification Effect (Debounced 500ms)
  useEffect(() => {
    const cleanTitle = safeTrim(title);
    const cleanDesc = safeTrim(description);
    const textToAnalyze = `${cleanTitle} ${cleanDesc}`.trim();
    if (textToAnalyze.length < 10) {
      setAiPrediction(null);
      return;
    }

    const triggerAI = async () => {
      try {
        const classRes = await aiClassificationService.predictCategory({ title: cleanTitle, description: cleanDesc });
        setAiPrediction(classRes);
      } catch (err) {
        console.warn('AI category prediction failed:', err);
      }
    };

    const timer = setTimeout(triggerAI, 500);
    return () => clearTimeout(timer);
  }, [title, description]);

  const handleSubmit = async (e, directConfirmedPayload = null) => {
    if (e && e.preventDefault) e.preventDefault();
    setFormError('');

    if (submitting) return;
    setSubmitting(true);

    try {
      // Use confirmed data if passed from review screen, else form state
      const confirmedFields = directConfirmedPayload?.citizenReviewedComplaint;
      const finalTitle = safeTrim(confirmedFields?.title ?? title);
      const finalDesc = safeTrim(confirmedFields?.description ?? description);
      const finalCat = safeTrim(confirmedFields?.category ?? category) || CATEGORIES.ROADS.id;
      const finalProblemType = safeTrim(confirmedFields?.problemType ?? problemType);
      const finalLocStatus = directConfirmedPayload?.locationStatus;
      const finalStdLoc = finalLocStatus?.standardizedLocation ?? standardizedLocation;
      const finalDistrict = safeTrim(confirmedFields?.district ?? finalStdLoc?.district ?? district);
      const finalVillage = safeTrim(confirmedFields?.village ?? finalStdLoc?.village ?? village);
      const finalLandmark = safeTrim(confirmedFields?.landmark ?? finalStdLoc?.address ?? landmark);
      const finalDuration = safeTrim(confirmedFields?.problemDuration ?? directConfirmedPayload?.problemDuration ?? problemDuration);
      const finalLocMode = finalLocStatus?.mode ?? locationMode;
      const finalCoords = finalLocStatus?.coords ?? (finalStdLoc ? { lat: finalStdLoc.latitude, lng: finalStdLoc.longitude } : gpsCoordinates);
      const finalFiles = directConfirmedPayload?.evidenceFiles ?? files;
      const finalConfirmedLoc = finalLocStatus?.issueLocationConfirmed ?? finalStdLoc?.isLocationConfirmed ?? issueLocationConfirmed;

      if (!finalTitle) {
        setFormError(t('complaint.validation.titleRequired', 'Please enter a descriptive issue title.'));
        return;
      }
      if (!finalDesc) {
        setFormError(t('complaint.validation.descriptionRequired', 'Please provide a detailed description of the grievance.'));
        return;
      }
      if (!finalCat) {
        setFormError(t('complaint.validation.categoryRequired', 'Please select a grievance category.'));
        return;
      }
      if (finalCat === 'other' && !safeTrim(customCategory)) {
        setFormError(t('complaint.validation.customCategoryRequired', 'Please specify the custom category for this issue.'));
        return;
      }
      if (!finalDistrict && !finalStdLoc?.address) {
        setFormError(t('complaint.validation.districtRequired', 'Please select a municipal District or resolve an address.'));
        return;
      }
      if (!finalVillage && !finalStdLoc?.address) {
        setFormError(t('complaint.validation.villageRequired', 'Please select a Village or resolve an address.'));
        return;
      }
      if (!finalStdLoc && !isValidDistrictVillage(finalDistrict, finalVillage)) {
        setFormError(
          t('complaint.validation.invalidCombination', `Invalid combination: "${finalVillage}" does not belong to District "${finalDistrict}".`, {
            village: finalVillage,
            district: finalDistrict,
          })
        );
        return;
      }

      // Location requirement verification
      if (finalLocMode === LOCATION_SOURCES.GPS || finalStdLoc) {
        if (!finalCoords || finalCoords.lat == null || finalCoords.lng == null) {
          setFormError(
            t(
              'complaint.validation.gpsRequired',
              'Valid coordinates are required. Please use GPS, type an address, or speak an address to resolve the location on the map.'
            )
          );
          return;
        }
      } else {
        // Manual fallback requirement: Landmark / address reference is mandatory
        if (!finalLandmark) {
          setFormError(
            t(
              'complaint.validation.landmarkRequired',
              'In manual location mode, a specific landmark or address reference is required for field officers.'
            )
          );
          return;
        }
      }
      const payload = {
        categoryId: finalCat,
        problemType: finalProblemType || null,
        customCategory: safeTrim(customCategory),
        title: finalTitle,
        description: finalDesc,
        district: finalDistrict,
        village: finalVillage,
        landmark: finalLandmark,
        address: finalStdLoc?.address || finalLandmark,
        state: finalStdLoc?.state || '',
        country: finalStdLoc?.country || '',
        problemDuration: finalDuration || null,
        locationSource: finalStdLoc?.locationSource || finalLocMode, // 'GPS' | 'geocoded' | 'MANUAL'
        lat: finalCoords?.lat ?? null,
        lng: finalCoords?.lng ?? null,
        issueLocationConfirmed: Boolean(finalConfirmedLoc),
        autoSeverity: true, // Severity is strictly determined by AI post-submission
        visibility,
        isSensitive: visibility === COMPLAINT_VISIBILITY.SENSITIVE,
        aiClassification: aiPrediction?.isAvailable ? aiPrediction : null,
        voiceTranscript: voiceTranscript || null,
        voiceNormalizedTranscript: voiceNormalizedTranscript || null,
        voiceLanguage: voiceLanguage || null,
        voiceIsCodeMixed: Boolean(voiceIsCodeMixed),
        voiceDetectedLanguages: voiceDetectedLanguages || [],
        voiceExtractionDraft: voiceExtractionDraft ? {
          title: safeTrim(voiceExtractionDraft.title),
          description: safeTrim(voiceExtractionDraft.description),
          category: safeTrim(voiceExtractionDraft.category),
          problemType: safeTrim(voiceExtractionDraft.problemType),
          district: safeTrim(voiceExtractionDraft.district),
          village: safeTrim(voiceExtractionDraft.village),
          landmark: safeTrim(voiceExtractionDraft.landmark),
          problemDuration: safeTrim(voiceExtractionDraft.problemDuration),
          ...(typeof voiceExtractionDraft.confidence === 'number' ? { confidence: voiceExtractionDraft.confidence } : {}),
          ...(voiceExtractionDraft.extractedFields !== undefined ? { extractedFields: voiceExtractionDraft.extractedFields } : {}),
          ...(voiceExtractionDraft.missingFields !== undefined ? { missingFields: voiceExtractionDraft.missingFields } : {}),
        } : null,
        citizenReviewedComplaint: (confirmedFields || citizenReviewedComplaint) ? {
          title: safeTrim(confirmedFields?.title ?? citizenReviewedComplaint?.title),
          description: safeTrim(confirmedFields?.description ?? citizenReviewedComplaint?.description),
          category: safeTrim(confirmedFields?.category ?? citizenReviewedComplaint?.category),
          problemType: safeTrim(confirmedFields?.problemType ?? citizenReviewedComplaint?.problemType),
          district: safeTrim(confirmedFields?.district ?? citizenReviewedComplaint?.district),
          village: safeTrim(confirmedFields?.village ?? citizenReviewedComplaint?.village),
          landmark: safeTrim(confirmedFields?.landmark ?? citizenReviewedComplaint?.landmark),
          problemDuration: safeTrim(confirmedFields?.problemDuration ?? citizenReviewedComplaint?.problemDuration),
        } : null,
        reviewMetadata: (directConfirmedPayload?.reviewMetadata || reviewMetadata) ? {
          reviewed: (directConfirmedPayload?.reviewMetadata || reviewMetadata).reviewed,
          confirmed: (directConfirmedPayload?.reviewMetadata || reviewMetadata).confirmed,
          editedFields: (directConfirmedPayload?.reviewMetadata || reviewMetadata).editedFields || [],
          confirmedAt: (directConfirmedPayload?.reviewMetadata || reviewMetadata).confirmedAt,
        } : null,
      };

      const result = await grievanceService.createGrievance(currentUser, payload, finalFiles);
      setSubmittedGrievance(result);
    } catch (err) {
      setFormError(err.message || t('complaint.validation.submitError', 'Failed to submit grievance. Please try again.'));
    } finally {
      setSubmitting(false);
    }
  };

  // =========================================================================
  // SUBMISSION SUCCESS VIEW (Displays AI Severity & Explainability)
  // =========================================================================
  if (submittedGrievance) {
    return (
      <div style={{ maxWidth: '650px', margin: '0 auto', textAlign: 'center' }}>
        <Card>
          <div
            style={{
              width: '4rem',
              height: '4rem',
              background: 'var(--success-bg)',
              color: 'var(--success-solid)',
              borderRadius: 'var(--radius-full)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              margin: '0 auto 1.25rem auto',
            }}
          >
            <CheckCircle2 size={36} />
          </div>

          <h1 style={{ fontSize: '1.75rem', marginBottom: '0.4rem', color: 'var(--slate-900)' }}>
            {t('complaint.success.title', 'Grievance Submitted Successfully')}
          </h1>
          <p style={{ color: 'var(--slate-600)', fontSize: '0.925rem', marginBottom: '1.5rem', lineHeight: '1.5' }}>
            {t('complaint.success.subtitle', 'Your complaint has been processed through AI classification and severity evaluation.')}
          </p>

          {submittedGrievance.evidenceStatus === 'UPLOAD_FAILED' && (
            <div
              style={{
                padding: '0.85rem 1rem',
                background: 'var(--amber-50, #fffbeb)',
                border: '1px solid var(--amber-300, #fcd34d)',
                borderRadius: 'var(--radius-md)',
                color: 'var(--amber-900, #78350f)',
                fontSize: '0.85rem',
                display: 'flex',
                alignItems: 'center',
                gap: '0.65rem',
                textAlign: 'left',
                marginBottom: '1.25rem',
              }}
            >
              <AlertCircle size={22} style={{ flexShrink: 0, color: 'var(--amber-600, #d97706)' }} />
              <div>
                <strong>Notice:</strong> Your grievance was created, but photo evidence failed to upload ({submittedGrievance.evidenceUploadError || 'network issue'}). You can safely attach files from the Grievance Details page without submitting a duplicate complaint.
              </div>
            </div>
          )}

          <div
            style={{
              background: 'var(--slate-50)',
              border: '1px solid var(--slate-200)',
              padding: '1.25rem',
              borderRadius: 'var(--radius-md)',
              marginBottom: '1.75rem',
              textAlign: 'left',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.75rem',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--slate-200)', paddingBottom: '0.5rem' }}>
              <span style={{ fontSize: '0.85rem', color: 'var(--slate-500)' }}>
                {t('complaint.success.referenceId', 'Grievance Reference ID')}
              </span>
              <strong style={{ fontFamily: 'var(--font-mono)', fontSize: '1.1rem', color: 'var(--primary-800)' }}>
                {submittedGrievance.grievanceId || submittedGrievance.id}
              </strong>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: '0.85rem', color: 'var(--slate-500)' }}>
                {t('complaint.success.assignedDepartment', 'Assigned Department')}
              </span>
              <strong style={{ fontSize: '0.9rem', color: 'var(--slate-800)' }}>
                {t(`categories.${submittedGrievance.categoryId}`, submittedGrievance.departmentName || submittedGrievance.categoryId)}
              </strong>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: '0.85rem', color: 'var(--slate-500)' }}>
                {t('complaint.success.administrativeLocation', 'Administrative Location')}
              </span>
              <strong style={{ fontSize: '0.9rem', color: 'var(--slate-800)' }}>
                {submittedGrievance.village}, {submittedGrievance.district}
              </strong>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: '0.85rem', color: 'var(--slate-500)' }}>
                {t('complaint.success.locationSource', 'Location Source')}
              </span>
              <span className="badge badge-neutral" style={{ fontWeight: 600 }}>
                {submittedGrievance.locationSource || 'GPS'}
              </span>
            </div>

            {/* AI-Determined Severity Box */}
            <div
              style={{
                marginTop: '0.25rem',
                padding: '0.85rem',
                background: 'var(--primary-50)',
                border: '1px solid var(--primary-200)',
                borderRadius: '6px',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem' }}>
                <span style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--primary-900)' }}>
                  {t('complaint.success.aiDeterminedSeverity', 'AI-Determined Severity')}
                </span>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <SeverityBadge severity={submittedGrievance.aiSeverity || submittedGrievance.severity} />
                  <span style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--primary-700)' }}>
                    {typeof submittedGrievance.aiSeverityConfidence === 'number' &&
                    submittedGrievance.aiSeverityPrediction?.isCalibratedConfidence !== false
                      ? `(${t('complaint.confidence', `Confidence: ${Math.round(submittedGrievance.aiSeverityConfidence * 100)}%`, { percent: Math.round(submittedGrievance.aiSeverityConfidence * 100) })})`
                      : '(Heuristic estimate — calibrated confidence unavailable)'}
                  </span>
                </div>
              </div>
              {submittedGrievance.severityReason && (
                <div style={{ fontSize: '0.785rem', color: 'var(--slate-700)', lineHeight: '1.4' }}>
                  <strong>{t('complaint.success.evaluation', 'Evaluation')}:</strong> {submittedGrievance.severityReason}
                </div>
              )}
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: '0.85rem', color: 'var(--slate-500)' }}>
                {t('complaint.success.priorityScore', 'Priority Score')}
              </span>
              <strong style={{ fontSize: '0.9rem', color: 'var(--primary-700)' }}>
                {submittedGrievance.priorityScore} / 100 ({submittedGrievance.priorityLevel || 'STANDARD'})
              </strong>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: '0.85rem', color: 'var(--slate-500)' }}>
                {t('complaint.success.resolutionSlaTarget', 'Resolution SLA Target')}
              </span>
              <strong style={{ fontSize: '0.9rem', color: 'var(--primary-700)' }}>
                {submittedGrievance.resolutionSlaHours} {t('complaint.success.hours', 'Hours')}
              </strong>
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
            <Link to={`/citizen/grievance/${submittedGrievance.id}`}>
              <Button variant="primary" icon={ArrowRight}>
                {t('complaint.success.viewGrievance', 'View Grievance')}
              </Button>
            </Link>
            <Link to="/citizen/my-grievances">
              <Button variant="secondary" icon={FileText}>
                {t('complaint.success.mySubmissions', 'My Submissions')}
              </Button>
            </Link>
            <Link to="/citizen">
              <Button variant="outline" icon={Home}>
                {t('complaint.success.returnToPortal', 'Return to Citizen Portal')}
              </Button>
            </Link>
          </div>
        </Card>
      </div>
    );
  }

  // =========================================================================
  // MAIN GRIEVANCE SUBMISSION FORM
  // =========================================================================
  return (
    <div style={{ maxWidth: '840px', margin: '0 auto', padding: '1rem 0' }}>
      <div style={{ marginBottom: '1.75rem' }}>
        <h1 style={{ fontSize: '1.75rem', marginBottom: '0.25rem', color: 'var(--slate-900)' }}>
          {t('complaint.pageTitle', 'Report a Public Grievance')}
        </h1>
        <p style={{ color: 'var(--slate-500)', fontSize: '0.9rem' }}>
          {t(
            'complaint.pageSubtitle',
            'Submit details, administrative location, and photo evidence. NagarMitra AI automatically evaluates category, severity, and routing SLA.'
          )}
        </p>
      </div>

      <Card>
        {/* Language Selection Header Bar */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            padding: '0.75rem 1rem',
            marginBottom: '1.25rem',
            background: 'var(--slate-50)',
            borderRadius: 'var(--radius-md)',
            border: '1px solid var(--slate-200)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--slate-700)', fontSize: '0.85rem', fontWeight: 600 }}>
            <Globe size={16} style={{ color: 'var(--primary-600)' }} />
            <span>{t('complaint.formLanguage', 'Form Language')}:</span>
          </div>
          <LanguageSelector />
        </div>

        {/* 1. Conversational Voice Assistant (Default & Sole Intake Interface) */}
        {!showReviewScreen && (
          <ConversationalVoiceAssistant
            initialDraft={{}}
            initialLocation={{
              mode: locationMode,
              coords: gpsCoordinates,
              issueLocationConfirmed,
            }}
            initialFiles={files}
            onComplete={({
              draft: assistantDraft,
              voiceTranscript: transcript,
              voiceLanguage: lang,
              locationStatus: loc,
              evidenceFiles: evFiles,
              fieldAudios: audios,
            }) => {
              setFormError('');
              if (assistantDraft.title) setTitle(assistantDraft.title);
              if (assistantDraft.description) setDescription(assistantDraft.description);
              if (assistantDraft.category) setCategory(assistantDraft.category);
              if (assistantDraft.problemType) setProblemType(assistantDraft.problemType);
              if (assistantDraft.district) setDistrict(assistantDraft.district);
              if (assistantDraft.village) setVillage(assistantDraft.village);
              if (assistantDraft.landmark) setLandmark(assistantDraft.landmark);
              if (assistantDraft.problemDuration) setProblemDuration(assistantDraft.problemDuration);
              if (assistantDraft.visibility) setVisibility(assistantDraft.visibility);

              setVoiceTranscript(transcript);
              setVoiceLanguage(lang);
              setVoiceAudio(audios);

              if (loc?.mode) setLocationMode(loc.mode);
              if (loc?.coords) setGpsCoordinates(loc.coords);
              if (loc?.standardizedLocation) setStandardizedLocation(loc.standardizedLocation);
              if (loc?.issueLocationConfirmed !== undefined) setIssueLocationConfirmed(loc.issueLocationConfirmed);
              if (evFiles) setFiles(evFiles);

              setVoiceExtractionDraft(assistantDraft);
              setShowReviewScreen(true);
            }}
            onCancel={() => {
              navigate('/citizen');
            }}
            disabled={submitting}
          />
        )}

        {/* 2. Final Review Screen (Shown after voice assistant or when citizen clicks Review) */}
        {showReviewScreen && (
          <CitizenComplaintReview
            aiDraft={voiceExtractionDraft || {
              title,
              description,
              category,
              problemType,
              district,
              village,
              landmark,
              problemDuration,
              visibility,
            }}
            voiceMetadata={{
              originalTranscript: voiceTranscript,
              normalizedTranscript: voiceNormalizedTranscript,
              language: voiceLanguage,
              isCodeMixed: voiceIsCodeMixed,
              detectedLanguages: voiceDetectedLanguages,
            }}
            locationStatus={{
              mode: locationMode,
              hasGps: Boolean(gpsCoordinates?.lat && gpsCoordinates?.lng),
              coords: gpsCoordinates,
              issueLocationConfirmed,
            }}
            evidenceFiles={files}
            problemDuration={problemDuration}
            voiceAudio={voiceAudio}
            isConfirmed={isReviewConfirmed}
            submitting={submitting}
            submittedGrievance={submittedGrievance}
            onConfirm={({ citizenReviewedComplaint: confirmedData, reviewMetadata: meta, locationStatus: loc, evidenceFiles: evFiles }) => {
              setCitizenReviewedComplaint(confirmedData);
              setReviewMetadata(meta);
              setIsReviewConfirmed(true);

              // Update form state with citizen-confirmed values
              if (confirmedData.title) setTitle(confirmedData.title);
              if (confirmedData.description) setDescription(confirmedData.description);
              if (confirmedData.category) setCategory(confirmedData.category);
              if (confirmedData.district) {
                setDistrict(confirmedData.district);
                if (confirmedData.village) {
                  setVillage(confirmedData.village);
                }
              }
              if (confirmedData.landmark) setLandmark(confirmedData.landmark);
              if (confirmedData.problemDuration) setProblemDuration(confirmedData.problemDuration);
              if (confirmedData.visibility) setVisibility(confirmedData.visibility);
              if (loc?.mode) setLocationMode(loc.mode);
              if (loc?.coords) setGpsCoordinates(loc.coords);
              if (loc?.standardizedLocation) setStandardizedLocation(loc.standardizedLocation);
              if (loc?.issueLocationConfirmed !== undefined) setIssueLocationConfirmed(loc.issueLocationConfirmed);
              if (evFiles) setFiles(evFiles);
            }}
            onConfirmAndSubmit={(confirmedPayload) => {
              handleSubmit(null, confirmedPayload);
            }}
            onEditComplaint={() => {
              setIsReviewConfirmed(false);
              setShowReviewScreen(false);
            }}
            onCancel={() => {
              setCitizenReviewedComplaint(null);
              setReviewMetadata(null);
              setIsReviewConfirmed(false);
              setShowReviewScreen(false);
            }}
            onBack={() => {
              setIsReviewConfirmed(false);
              setShowReviewScreen(false);
            }}
            onReopenEdit={() => {
              setIsReviewConfirmed(false);
              setShowReviewScreen(false);
            }}
            onUpdateLocation={({ mode, coords }) => {
              setLocationMode(mode);
              if (coords) setGpsCoordinates(coords);
            }}
            onUpdateEvidence={(newFiles) => {
              setFiles(newFiles);
            }}
            onUpdateProblemDuration={(duration) => {
              setProblemDuration(duration);
            }}
            disabled={submitting}
          />
        )}


        {formError && (
          <div
            style={{
              padding: '0.75rem 1rem',
              background: 'var(--danger-bg)',
              border: '1px solid var(--danger-border)',
              borderRadius: 'var(--radius-md)',
              color: 'var(--danger-text)',
              fontSize: '0.85rem',
              marginBottom: '1.25rem',
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
            }}
          >
            <AlertCircle size={16} />
            <span>{formError}</span>
          </div>
        )}

      </Card>
    </div>
  );
};
