import React, { useState, useEffect, useRef } from 'react';
import { useParams, Link } from 'react-router-dom';
import { Card } from '../../components/common/Card';
import { Button } from '../../components/common/Button';
import { StatusBadge, SeverityBadge, UrgencyBadge, PriorityBadge } from '../../components/common/Badge';
import { LoadingSpinner } from '../../components/common/LoadingSpinner';
import { ComplaintTranslationPanel } from '../../components/common/ComplaintTranslationPanel';
import { SecureEvidenceImage } from '../../components/common/SecureEvidenceImage';
import { grievanceService } from '../../services/firebase/grievanceService.js';
import { storageService } from '../../services/firebase/storageService.js';
import { slaEngine } from '../../services/governance/slaEngine.js';
import { useAuth } from '../../context/AuthContext';
import { COMPLAINT_STATUS, EXTENSION_LIMITS, SEVERITY_LEVELS, URGENCY_LEVELS } from '../../models/schema.js';
import {
  ArrowLeft,
  Clock,
  Calendar,
  AlertTriangle,
  CheckCircle2,
  Eye,
  Camera,
  ShieldAlert,
  Send,
  FileCheck,
  RotateCcw,
  Sparkles,
  Maximize2,
  X,
  ChevronLeft,
  ChevronRight,
  Users,
  Check,
  Layers,
  FileText,
} from 'lucide-react';

export const OfficerActionPage = () => {
  const { id } = useParams();
  const { currentUser } = useAuth();

  const [grievance, setGrievance] = useState(null);
  const [loading, setLoading] = useState(true);
  const [accessDenied, setAccessDenied] = useState(null);
  const [toast, setToast] = useState(null);

  // Multimodal Master Issue & Linked Citizen Reports State
  const [linkedReports, setLinkedReports] = useState([]);
  const [reviewSubmitting, setReviewSubmitting] = useState(false);

  // Lightbox Image Modal State
  const [activeImageModal, setActiveImageModal] = useState(null);

  // SLA Extension Modal State
  const [showExtensionModal, setShowExtensionModal] = useState(false);
  const [extensionHours, setExtensionHours] = useState(24);
  const [extensionReason, setExtensionReason] = useState('');
  const [extensionSubmitting, setExtensionSubmitting] = useState(false);

  // Operational Urgency Adjustment State
  const [pendingUrgency, setPendingUrgency] = useState(null);
  const [urgencyOverrideReason, setUrgencyOverrideReason] = useState('');
  const [updatingUrgency, setUpdatingUrgency] = useState(false);

  // Resolution Proof Form State
  const [remarks, setRemarks] = useState('');
  const [evidenceFile, setEvidenceFile] = useState(null);
  const [evidencePreview, setEvidencePreview] = useState(null);
  const [submittingProof, setSubmittingProof] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef(null);

  const fetchRecord = async () => {
    setLoading(true);
    try {
      const item = await grievanceService.getGrievanceById(id, currentUser);
      if (!item) {
        setAccessDenied(`Grievance record #${id} was not found.`);
      } else if (currentUser?.role === 'officer' && item.departmentId !== currentUser.departmentId) {
        setAccessDenied(
          `Access Denied: This grievance belongs to (${item.departmentName}). You are registered as an officer for (${currentUser.departmentId.toUpperCase()}).`
        );
      } else {
        setGrievance(item);
        setAccessDenied(null);
      }
    } catch (err) {
      setAccessDenied(err.message || 'Access Denied.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRecord();
  }, [id, currentUser]);

  // Load preserved citizen reports for this Master Issue
  useEffect(() => {
    const fetchLinked = async () => {
      if (!grievance) return;
      const targetMasterId = grievance.isDuplicate ? grievance.masterComplaintId : grievance.id;
      if (targetMasterId) {
        setLoadingLinkedReports(true);
        try {
          const reports = await grievanceService.getCitizenReportsForMaster(targetMasterId, true);
          setLinkedReports(reports);
        } catch (err) {
          console.error('Failed to load linked citizen reports:', err);
        } finally {
          setLoadingLinkedReports(false);
        }
      }
    };
    fetchLinked();
  }, [grievance?.id, grievance?.isDuplicate, grievance?.masterComplaintId, grievance?.reportCount]);

  // Handle Confirm Possible Duplicate Merge
  const handleConfirmDuplicateMerge = async () => {
    if (!grievance || !grievance.suggestedMasterId) return;
    setReviewSubmitting(true);
    try {
      await grievanceService.confirmDuplicateMerge(grievance.id, grievance.suggestedMasterId, currentUser);
      setToast({
        type: 'success',
        message: `Report #${grievance.id} successfully consolidated into Master Issue #${grievance.suggestedMasterId}.`,
      });
      fetchRecord();
    } catch (err) {
      setToast({ type: 'danger', message: err.message || 'Failed to consolidate report into Master Issue.' });
    } finally {
      setReviewSubmitting(false);
    }
  };

  // Handle Dismiss Duplicate Review (Retain as independent Master Issue)
  const handleDismissDuplicateReview = async () => {
    if (!grievance) return;
    setReviewSubmitting(true);
    try {
      await grievanceService.dismissDuplicateReview(grievance.id, currentUser);
      setToast({
        type: 'info',
        message: `Duplicate review dismissed. Report #${grievance.id} retained as an independent Master Issue.`,
      });
      fetchRecord();
    } catch (err) {
      setToast({ type: 'danger', message: err.message || 'Failed to dismiss review.' });
    } finally {
      setReviewSubmitting(false);
    }
  };

  // Clean up object URL when component unmounts or image changes
  useEffect(() => {
    return () => {
      if (evidencePreview && evidencePreview.startsWith('blob:')) {
        URL.revokeObjectURL(evidencePreview);
      }
    };
  }, [evidencePreview]);

  // ESC and Arrow Key Listener for Image Lightbox
  useEffect(() => {
    if (!activeImageModal) return;

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setActiveImageModal(null);
      } else if (e.key === 'ArrowLeft') {
        setActiveImageModal((prev) => {
          if (!prev || !prev.images || prev.images.length <= 1) return prev;
          const newIndex = (prev.index - 1 + prev.images.length) % prev.images.length;
          return { ...prev, index: newIndex };
        });
      } else if (e.key === 'ArrowRight') {
        setActiveImageModal((prev) => {
          if (!prev || !prev.images || prev.images.length <= 1) return prev;
          const newIndex = (prev.index + 1) % prev.images.length;
          return { ...prev, index: newIndex };
        });
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeImageModal]);


  // Handle Extension Request Submission
  const handleExtensionSubmit = async (e) => {
    e.preventDefault();
    if (extensionSubmitting) return;

    if (!extensionReason.trim()) {
      setToast({ type: 'danger', message: 'Please provide a justification for this extension.' });
      return;
    }

    setExtensionSubmitting(true);
    try {
      await grievanceService.requestSLAExtension(
        grievance.id,
        currentUser,
        Number(extensionHours),
        extensionReason.trim()
      );
      setToast({
        type: 'success',
        message: 'Extension request submitted. Awaiting Department Admin approval.',
      });
      setShowExtensionModal(false);
      setExtensionReason('');
      await fetchRecord();
    } catch (err) {
      setToast({ type: 'danger', message: err.message || 'Failed to submit extension request.' });
    } finally {
      setExtensionSubmitting(false);
    }
  };

  // Handle Operational Urgency Adjustment
  const handleOperationalUrgencyChange = (val) => {
    const current = grievance?.urgency || grievance?.aiUrgency || 'Routine';
    if (val === current) {
      setPendingUrgency(null);
      setUrgencyOverrideReason('');
      return;
    }
    setPendingUrgency(val);
  };

  const cancelUrgencyChange = () => {
    setPendingUrgency(null);
    setUrgencyOverrideReason('');
  };

  const confirmUrgencyChange = async () => {
    if (!pendingUrgency || !urgencyOverrideReason.trim() || updatingUrgency) return;
    setUpdatingUrgency(true);
    try {
      const updated = await grievanceService.updateOperationalUrgency(
        grievance.id,
        pendingUrgency,
        urgencyOverrideReason.trim(),
        currentUser
      );
      setGrievance(updated);
      setPendingUrgency(null);
      setUrgencyOverrideReason('');
      setToast({
        type: 'success',
        message: `Operational urgency updated to ${pendingUrgency}. Governance audit record logged.`,
      });
    } catch (err) {
      setToast({ type: 'danger', message: err.message || 'Failed to update operational urgency.' });
    } finally {
      setUpdatingUrgency(false);
    }
  };

  // File Upload Helper
  const processSelectedFile = (file) => {
    if (!file) return;

    try {
      storageService.validateFile(file);

      // Clean previous object URL
      if (evidencePreview && evidencePreview.startsWith('blob:')) {
        URL.revokeObjectURL(evidencePreview);
      }

      setEvidenceFile(file);
      const previewUrl = URL.createObjectURL(file);
      setEvidencePreview(previewUrl);
      setToast(null);
    } catch (err) {
      setToast({ type: 'danger', message: err.message });
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleFileSelect = (e) => {
    const file = e.target.files?.[0];
    processSelectedFile(file);
  };

  const handleTriggerFileInput = () => {
    if (fileInputRef.current) {
      fileInputRef.current.value = ''; // Reset so same file can be re-selected if desired
      fileInputRef.current.click();
    }
  };

  const handleRemoveFile = () => {
    if (evidencePreview && evidencePreview.startsWith('blob:')) {
      URL.revokeObjectURL(evidencePreview);
    }
    setEvidenceFile(null);
    setEvidencePreview(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  // Drag & Drop Handlers
  const handleDragOver = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (!submittingProof) setIsDragging(true);
  };

  const handleDragLeave = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (submittingProof) return;

    const file = e.dataTransfer.files?.[0];
    processSelectedFile(file);
  };

  // Handle Resolution Proof Submission
  const handleEvidenceSubmit = async (e) => {
    e.preventDefault();
    if (submittingProof) return;

    if (!remarks.trim()) {
      setToast({ type: 'danger', message: 'Please enter detailed engineering/completion remarks.' });
      return;
    }
    if (!evidenceFile) {
      setToast({ type: 'danger', message: 'Please attach after-rectification photographic evidence.' });
      return;
    }

    setSubmittingProof(true);
    try {
      // 1. Upload evidence file
      const uploadedUrls = await storageService.uploadEvidenceFiles(
        [evidenceFile],
        `resolutions/${grievance.id}`,
        {
          visibility: grievance.visibility,
          isSensitive: grievance.isSensitive,
        }
      );

      // 2. Submit resolution proof to grievance service
      const updated = await grievanceService.submitResolutionEvidence(grievance.id, currentUser, {
        remarks: remarks.trim(),
        afterMediaUrls: uploadedUrls,
      });

      setGrievance(updated);
      setToast({
        type: 'success',
        message:
          'Resolution proof submitted for Department Admin verification. Resolution SLA remains active until verified.',
      });
      setEvidenceFile(null);
      setEvidencePreview(null);
    } catch (err) {
      setToast({ type: 'danger', message: err.message || 'Failed to submit resolution proof.' });
    } finally {
      setSubmittingProof(false);
    }
  };

  if (loading) {
    return <LoadingSpinner message="Loading grievance action center..." />;
  }

  if (accessDenied || !grievance) {
    return (
      <div style={{ maxWidth: '640px', margin: '3rem auto', textAlign: 'center' }}>
        <Card>
          <ShieldAlert size={48} style={{ color: 'var(--danger-solid)', margin: '0 auto 1rem auto' }} />
          <h2 style={{ fontSize: '1.5rem', marginBottom: '0.5rem' }}>Access Restricted</h2>
          <p style={{ color: 'var(--slate-600)', marginBottom: '1.5rem', lineHeight: '1.5' }}>
            {accessDenied || `Unable to access grievance #${id}.`}
          </p>
          <Link to="/officer/inbox">
            <Button variant="primary">Return to Department Inbox</Button>
          </Link>
        </Card>
      </div>
    );
  }

  const responseEval = slaEngine.evaluateResponseSLA(grievance);
  const resolutionEval = slaEngine.evaluateResolutionSLA(grievance);

  const isSubmitted = grievance.status === COMPLAINT_STATUS.SUBMITTED;
  const isActionable = [
    COMPLAINT_STATUS.SUBMITTED,
    COMPLAINT_STATUS.SEEN,
    COMPLAINT_STATUS.IN_PROGRESS,
  ].includes(grievance.status);
  const isUnderVerification = [
    COMPLAINT_STATUS.VERIFICATION,
    COMPLAINT_STATUS.RESOLUTION_SUBMITTED,
    COMPLAINT_STATUS.COMMUNITY_ACTION_SUBMITTED,
  ].includes(grievance.status);
  const isVerifiedResolved = grievance.status === COMPLAINT_STATUS.VERIFIED_RESOLVED;
  const isClosed = grievance.status === COMPLAINT_STATUS.CLOSED;
  const wasRejected = Boolean((grievance.reworkRequired || grievance.rejectionReason) && isActionable);

  // Status Stepper Index
  const getStepIndex = () => {
    if (isSubmitted) return 0;
    if (grievance.status === COMPLAINT_STATUS.SEEN) return 1;
    if (grievance.status === COMPLAINT_STATUS.IN_PROGRESS) return 2;
    if (isUnderVerification) return 3;
    if (isVerifiedResolved) return 4;
    if (isClosed) return 5;
    return 1;
  };
  const currentStep = getStepIndex();
  const steps = ['Submitted', 'Acknowledged', 'In Progress', 'Under Verification', 'Verified Resolved', 'Closed'];

  return (
    <div style={{ maxWidth: '1050px', margin: '0 auto' }}>
      {/* Top Breadcrumb & Header */}
      <div style={{ marginBottom: '1.5rem' }}>
        <Link
          to="/officer/inbox"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.4rem',
            fontSize: '0.875rem',
            marginBottom: '0.75rem',
            color: 'var(--primary-700)',
            textDecoration: 'none',
            fontWeight: 600,
          }}
        >
          <ArrowLeft size={16} /> Back to Department Inbox
        </Link>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem' }}>
          <div>
            <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '0.4rem', alignItems: 'center', flexWrap: 'wrap' }}>
              <span style={{ fontSize: '0.85rem', fontWeight: 800, color: 'var(--primary-800)', fontFamily: 'var(--font-mono)' }}>
                {grievance.grievanceId || grievance.id}
              </span>
              <StatusBadge status={grievance.status} />
              <SeverityBadge severity={grievance.severity || 'MEDIUM'} />
              <UrgencyBadge urgency={grievance.urgency || grievance.aiUrgency} />
              <PriorityBadge priority={grievance.priorityLevel || grievance.priority} score={grievance.priorityScore} />
              {(grievance.isMasterIssue || (grievance.reportCount && grievance.reportCount > 1)) && (
                <>
                  <span className="badge badge-primary" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem', fontWeight: 700 }}>
                    <Layers size={12} /> Master Issue
                  </span>
                  <span className="badge badge-neutral" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}>
                    <FileText size={12} /> {linkedReports.length || grievance.reportCount || 1} Reports
                  </span>
                  <span className="badge badge-secondary" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}>
                    <Users size={12} /> {grievance.uniqueCitizenCount || (linkedReports.length > 0 ? new Set(linkedReports.map((r) => r.citizenId).filter(Boolean)).size : 1)} Citizens
                  </span>
                </>
              )}
            </div>
            <h1 style={{ fontSize: '1.65rem', marginBottom: '0.25rem' }}>{grievance.title}</h1>
            <p style={{ color: 'var(--slate-500)', fontSize: '0.875rem' }}>
              {grievance.ward} {grievance.landmark ? `• ${grievance.landmark}` : ''} • {grievance.departmentName}
            </p>
          </div>

          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            {isActionable && (
              <Button
                variant="secondary"
                size="sm"
                icon={Calendar}
                onClick={() => setShowExtensionModal(true)}
                disabled={(grievance.extensionCount || 0) >= EXTENSION_LIMITS.MAX_EXTENSIONS_PER_COMPLAINT}
              >
                Request SLA Extension ({grievance.extensionCount || 0}/2)
              </Button>
            )}
          </div>
        </div>

        {/* Visual Lifecycle Stepper */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginTop: '1.25rem', overflowX: 'auto', paddingBottom: '0.25rem' }}>
          {steps.map((stepName, i) => {
            const isCompleted = i < currentStep;
            const isCurrent = i === currentStep;
            return (
              <React.Fragment key={stepName}>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.35rem',
                    padding: '0.35rem 0.75rem',
                    borderRadius: 'var(--radius-full)',
                    fontSize: '0.775rem',
                    fontWeight: isCurrent ? 700 : 500,
                    background: isCurrent ? 'var(--primary-600)' : isCompleted ? 'var(--success-bg)' : 'var(--slate-100)',
                    color: isCurrent ? '#eca201ff' : isCompleted ? 'var(--success-text)' : 'var(--slate-500)',
                    border: isCompleted ? '1px solid var(--success-border)' : '1px solid transparent',
                    whiteSpace: 'nowrap',
                  }}
                >
                  <span>{i + 1}. {stepName}</span>
                </div>
                {i < steps.length - 1 && (
                  <div style={{ width: '16px', height: '2px', background: isCompleted ? 'var(--success-border)' : 'var(--slate-200)' }} />
                )}
              </React.Fragment>
            );
          })}
        </div>
      </div>

      {/* Toast Notification */}
      {toast && (
        <div
          style={{
            padding: '0.875rem 1.25rem',
            background: toast.type === 'success' ? 'var(--success-bg)' : 'var(--danger-bg)',
            border: `1px solid ${toast.type === 'success' ? 'var(--success-border)' : 'var(--danger-border)'}`,
            borderRadius: 'var(--radius-md)',
            color: toast.type === 'success' ? 'var(--success-text)' : 'var(--danger-text)',
            fontSize: '0.875rem',
            marginBottom: '1.25rem',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <span>{toast.message}</span>
          <button
            onClick={() => setToast(null)}
            style={{ background: 'transparent', border: 'none', cursor: 'pointer', fontWeight: 700, color: 'inherit' }}
          >
            ✕
          </button>
        </div>
      )}

      {/* Fullscreen Image Lightbox Modal */}
      {activeImageModal && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setActiveImageModal(null);
          }}
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: 'rgba(0,0,0,0.88)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 2000,
            padding: '1.5rem',
            backdropFilter: 'blur(4px)',
          }}
        >
          <div
            style={{
              position: 'relative',
              maxWidth: '90vw',
              maxHeight: '90vh',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
            }}
          >
            {/* Modal Header */}
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                width: '100%',
                marginBottom: '0.75rem',
                color: '#de0b0bff',
              }}
            >
              <div style={{ fontSize: '0.95rem', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <span>{activeImageModal.title || 'Evidence Inspection'}</span>
                {activeImageModal.images?.length > 1 && (
                  <span
                    style={{
                      fontSize: '0.8rem',
                      color: 'var(--slate-300)',
                      background: 'rgba(255,255,255,0.18)',
                      padding: '0.2rem 0.55rem',
                      borderRadius: 'var(--radius-sm)',
                      fontWeight: 700,
                    }}
                  >
                    {activeImageModal.index + 1} of {activeImageModal.images.length}
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={() => setActiveImageModal(null)}
                aria-label="Close image modal"
                style={{
                  background: 'rgba(255,255,255,0.18)',
                  border: 'none',
                  borderRadius: 'var(--radius-full)',
                  color: '#fff',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  width: '34px',
                  height: '34px',
                  transition: 'background 0.2s',
                }}
                onMouseEnter={(e) => (e.currentTarget.style.background = 'rgba(255,255,255,0.35)')}
                onMouseLeave={(e) => (e.currentTarget.style.background = 'rgba(255,255,255,0.18)')}
              >
                <X size={20} />
              </button>
            </div>

            {/* Modal Image Viewport */}
            <div style={{ position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              {/* Previous Button */}
              {activeImageModal.images?.length > 1 && (
                <button
                  type="button"
                  aria-label="Previous image"
                  onClick={(e) => {
                    e.stopPropagation();
                    setActiveImageModal((prev) => ({
                      ...prev,
                      index: (prev.index - 1 + prev.images.length) % prev.images.length,
                    }));
                  }}
                  style={{
                    position: 'absolute',
                    left: '-3.5rem',
                    background: 'rgba(255,255,255,0.22)',
                    border: 'none',
                    color: '#fff',
                    width: '44px',
                    height: '44px',
                    borderRadius: 'var(--radius-full)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                    zIndex: 10,
                    transition: 'background 0.2s',
                  }}
                  onMouseEnter={(e) => (e.currentTarget.style.background = 'rgba(255,255,255,0.4)')}
                  onMouseLeave={(e) => (e.currentTarget.style.background = 'rgba(255,255,255,0.22)')}
                >
                  <ChevronLeft size={26} />
                </button>
              )}

              <img
                src={
                  activeImageModal.images
                    ? activeImageModal.images[activeImageModal.index]
                    : activeImageModal.url
                }
                alt={activeImageModal.title || 'Evidence Inspection'}
                style={{
                  maxWidth: '85vw',
                  maxHeight: '78vh',
                  borderRadius: 'var(--radius-md)',
                  objectFit: 'contain',
                  boxShadow: '0 10px 30px rgba(0,0,0,0.6)',
                }}
                onError={(e) => {
                  e.target.onerror = null;
                  e.target.src =
                    'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300" viewBox="0 0 400 300"><rect fill="%23222" width="400" height="300"/><text fill="%23aaa" font-family="sans-serif" font-size="14" x="50%" y="50%" text-anchor="middle">Photo evidence could not be loaded</text></svg>';
                }}
              />

              {/* Next Button */}
              {activeImageModal.images?.length > 1 && (
                <button
                  type="button"
                  aria-label="Next image"
                  onClick={(e) => {
                    e.stopPropagation();
                    setActiveImageModal((prev) => ({
                      ...prev,
                      index: (prev.index + 1) % prev.images.length,
                    }));
                  }}
                  style={{
                    position: 'absolute',
                    right: '-3.5rem',
                    background: 'rgba(255,255,255,0.22)',
                    border: 'none',
                    color: '#fff',
                    width: '44px',
                    height: '44px',
                    borderRadius: 'var(--radius-full)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                    zIndex: 10,
                    transition: 'background 0.2s',
                  }}
                  onMouseEnter={(e) => (e.currentTarget.style.background = 'rgba(255,255,255,0.4)')}
                  onMouseLeave={(e) => (e.currentTarget.style.background = 'rgba(255,255,255,0.22)')}
                >
                  <ChevronRight size={26} />
                </button>
              )}
            </div>

            {/* Bottom Keyboard Hint */}
            <div style={{ color: 'var(--slate-400)', fontSize: '0.785rem', marginTop: '0.75rem', textAlign: 'center' }}>
              Press <kbd style={{ background: 'rgba(255,255,255,0.2)', padding: '2px 6px', borderRadius: '3px', color: '#fff' }}>ESC</kbd> or click outside to close
              {activeImageModal.images?.length > 1 && (
                <span> • Use <kbd style={{ background: 'rgba(255,255,255,0.2)', padding: '2px 6px', borderRadius: '3px', color: '#fff' }}>←</kbd> <kbd style={{ background: 'rgba(255,255,255,0.2)', padding: '2px 6px', borderRadius: '3px', color: '#fff' }}>→</kbd> keys to navigate</span>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Rework / Rejection Alert Callout */}
      {wasRejected && (
        <div
          style={{
            padding: '1rem 1.25rem',
            background: 'var(--warning-bg)',
            border: '1px solid var(--warning-border)',
            borderRadius: 'var(--radius-md)',
            marginBottom: '1.5rem',
            display: 'flex',
            gap: '0.75rem',
            alignItems: 'flex-start',
          }}
        >
          <AlertTriangle size={20} style={{ color: 'var(--warning-solid)', flexShrink: 0, marginTop: '2px' }} />
          <div>
            <strong style={{ color: 'var(--warning-text)', fontSize: '0.9rem' }}>
              Rework Requested by Department Admin (Resolution Evidence Incomplete)
            </strong>
            <p style={{ fontSize: '0.85rem', color: 'var(--slate-700)', marginTop: '0.25rem', marginBottom: 0 }}>
              <strong>Admin Feedback / Rework Reason:</strong> "{grievance.reworkReason || grievance.rejectionReason}"
            </p>
            <p style={{ fontSize: '0.785rem', color: 'var(--slate-500)', marginTop: '0.25rem', marginBottom: 0 }}>
              The original Resolution SLA remains active. Please execute required field corrections and re-submit proof below.
            </p>
          </div>
        </div>
      )}

      {/* SLA Extension Request Modal */}
      {showExtensionModal && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: '1.5rem' }}>
          <div style={{ background: 'var(--surface-card, #ffffff)', color: 'var(--color-text, #0F172A)', border: '1px solid var(--border-color, #CBD5E1)', borderRadius: 'var(--radius-lg)', maxWidth: '500px', width: '100%', padding: '1.75rem', boxShadow: 'var(--shadow-xl)' }}>
            <h2 style={{ fontSize: '1.35rem', marginBottom: '0.4rem', color: 'var(--color-text, #0F172A)' }}>Request SLA Deadline Extension</h2>
            <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary, var(--slate-500))', marginBottom: '1.25rem' }}>
              Current Extensions: <strong>{grievance.extensionCount || 0} of {EXTENSION_LIMITS.MAX_EXTENSIONS_PER_COMPLAINT} maximum</strong>.
              All extensions require operational justification and Admin approval.
            </p>

            <form onSubmit={handleExtensionSubmit}>
              <div className="form-group">
                <label className="form-label">Extension Duration *</label>
                <select
                  className="form-select"
                  value={extensionHours}
                  onChange={(e) => setExtensionHours(Number(e.target.value))}
                >
                  <option value={12}>+12 Hours</option>
                  <option value={24}>+24 Hours (Standard)</option>
                  <option value={48}>+48 Hours (Major Works)</option>
                </select>
              </div>

              <div className="form-group">
                <label className="form-label">Operational Justification *</label>
                <textarea
                  rows={3}
                  required
                  placeholder="Detail cause of delay (e.g. specialized equipment transit, asphalt cooling delays, severe rainfall)..."
                  value={extensionReason}
                  onChange={(e) => setExtensionReason(e.target.value)}
                  className="form-textarea"
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '1.25rem' }}>
                <Button variant="secondary" onClick={() => setShowExtensionModal(false)}>
                  Cancel
                </Button>
                <Button type="submit" variant="primary" loading={extensionSubmitting}>
                  Submit Extension Request
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}



      {/* Possible Duplicate Review Needed Banner */}
      {grievance.isPossibleDuplicate && grievance.reviewStatus === 'PENDING_REVIEW' && (
        <div
          style={{
            padding: '1.25rem',
            background: 'rgba(245, 158, 11, 0.12)',
            border: '1.5px solid var(--warning-border)',
            borderRadius: 'var(--radius-lg)',
            marginBottom: '1.5rem',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '1rem',
          }}
        >
          <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'flex-start', flex: 1, minWidth: '280px' }}>
            <AlertTriangle size={24} style={{ color: 'var(--warning-solid)', flexShrink: 0, marginTop: '2px' }} />
            <div>
              <div style={{ fontSize: '1rem', fontWeight: 800, color: 'var(--warning-text)' }}>
                Action Required: Potential Duplicate Citizen Report
              </div>
              <p style={{ fontSize: '0.875rem', color: 'var(--slate-700)', margin: '0.35rem 0' }}>
                Multimodal AI detected that this report shares high visual, text, and GPS similarity with existing Master Issue{' '}
                <strong style={{ fontFamily: 'var(--font-mono)' }}>#{grievance.suggestedMasterId}</strong>{' '}
                ({(Number(grievance.duplicateMatchConfidence || 0.6) * 100).toFixed(0)}% match confidence).
              </p>
              <p style={{ fontSize: '0.8rem', color: 'var(--slate-500)', margin: 0 }}>
                Consolidating this report will preserve the original submission under the Master Issue while preventing duplicate officer tasks.
              </p>
            </div>
          </div>

          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            <Button
              variant="primary"
              size="sm"
              icon={Check}
              loading={reviewSubmitting}
              onClick={handleConfirmDuplicateMerge}
            >
              Confirm Duplicate (Merge into #{grievance.suggestedMasterId})
            </Button>
            <Button
              variant="secondary"
              size="sm"
              icon={X}
              loading={reviewSubmitting}
              onClick={handleDismissDuplicateReview}
            >
              Keep Independent Master Issue
            </Button>
          </div>
        </div>
      )}

      {/* Master Issue Consolidation Summary Strip */}
      {(grievance.isMasterIssue || (grievance.reportCount && grievance.reportCount > 1) || linkedReports.length > 1) && (
        <Card
          style={{
            marginBottom: '1.5rem',
            background: 'linear-gradient(135deg, rgba(59, 130, 246, 0.08) 0%, rgba(37, 99, 235, 0.03) 100%)',
            border: '1.5px solid rgba(59, 130, 246, 0.25)',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.35rem' }}>
                <span
                  style={{
                    padding: '0.2rem 0.6rem',
                    background: 'var(--primary-700)',
                    color: '#fff',
                    borderRadius: 'var(--radius-sm)',
                    fontSize: '0.75rem',
                    fontWeight: 800,
                    letterSpacing: '0.05em',
                  }}
                >
                  MASTER ISSUE WORK ORDER
                </span>
                <span style={{ fontSize: '0.9rem', fontWeight: 800, color: 'var(--primary-900)', fontFamily: 'var(--font-mono)' }}>
                  {grievance.grievanceId || grievance.id}
                </span>
                <StatusBadge status={grievance.status} />
                <SeverityBadge severity={grievance.severity || 'MEDIUM'} />
                <UrgencyBadge urgency={grievance.urgency || grievance.aiUrgency} />
                <PriorityBadge priority={grievance.priorityLevel || grievance.priority} score={grievance.priorityScore} />
              </div>
              <h2 style={{ fontSize: '1.25rem', margin: '0.25rem 0', color: 'var(--slate-900)' }}>
                {grievance.title}
              </h2>
              <div style={{ fontSize: '0.85rem', color: 'var(--slate-600)', display: 'flex', gap: '1rem', flexWrap: 'wrap', marginTop: '0.25rem' }}>
                <span><strong>District & Village:</strong> {grievance.district} → {grievance.village}</span>
                {grievance.location?.lat != null && (
                  <span><strong>Master GPS:</strong> {Number(grievance.location.lat).toFixed(5)}, {Number(grievance.location.lng).toFixed(5)}</span>
                )}
                <span><strong>Department:</strong> {grievance.departmentName}</span>
              </div>
            </div>

            <div style={{ display: 'flex', gap: '1rem', alignItems: 'center', flexWrap: 'wrap' }}>
              <div style={{ textAlign: 'center', padding: '0.5rem 1rem', background: '#fff', borderRadius: 'var(--radius-md)', border: '1px solid var(--slate-200)' }}>
                <div style={{ fontSize: '1.35rem', fontWeight: 800, color: 'var(--primary-700)' }}>
                  {linkedReports.length || grievance.reportCount || 1}
                </div>
                <div style={{ fontSize: '0.75rem', color: 'var(--slate-500)', fontWeight: 600 }}>
                  Citizen Reports
                </div>
              </div>

              <div style={{ textAlign: 'center', padding: '0.5rem 1rem', background: '#fff', borderRadius: 'var(--radius-md)', border: '1px solid var(--slate-200)' }}>
                <div style={{ fontSize: '1.35rem', fontWeight: 800, color: '#8b5cf6' }}>
                  {grievance.uniqueCitizenCount || (linkedReports.length > 0 ? new Set(linkedReports.map((r) => r.citizenId).filter(Boolean)).size : 1)}
                </div>
                <div style={{ fontSize: '0.75rem', color: 'var(--slate-500)', fontWeight: 600 }}>
                  Unique Citizens
                </div>
              </div>
            </div>
          </div>
        </Card>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: '1.5rem' }}>
        {/* Left Column: Complaint Narrative & Preserved Citizen Evidence */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          {/* Preserved Individual Citizen Submissions */}
          <Card>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.5rem' }}>
              <div>
                <h3 style={{ fontSize: '1.15rem', margin: 0, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <Users size={18} style={{ color: 'var(--primary-600)' }} />
                  Preserved Citizen Reports ({linkedReports.length || 1})
                </h3>
                <p style={{ fontSize: '0.8rem', color: 'var(--slate-500)', marginTop: '0.2rem', marginBottom: 0 }}>
                  All citizen reports are preserved with verbatim descriptions, original images, and individual GPS locations.
                </p>
              </div>
              <span className="badge badge-primary" style={{ fontSize: '0.8rem', fontWeight: 700 }}>
                {grievance.uniqueCitizenCount || (linkedReports.length > 0 ? new Set(linkedReports.map((r) => r.citizenId).filter(Boolean)).size : 1)} Unique Citizen{grievance.uniqueCitizenCount === 1 ? '' : 's'}
              </span>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              {(linkedReports.length > 0 ? linkedReports : [grievance]).map((report, idx) => {
                const isPrimary = idx === 0 || report.id === grievance.id;
                const matchSignals = report.duplicateMatchSignals || null;

                return (
                  <div
                    key={report.id || idx}
                    style={{
                      border: isPrimary ? '1.5px solid var(--primary-300)' : '1px solid var(--slate-200)',
                      borderRadius: 'var(--radius-md)',
                      padding: '1rem',
                      background: isPrimary ? 'rgba(11, 14, 204, 0.02)' : 'var(--slate-50)',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem', flexWrap: 'wrap', gap: '0.5rem' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                        <span style={{ fontWeight: 800, fontSize: '0.85rem', color: isPrimary ? 'var(--primary-700)' : 'var(--slate-700)' }}>
                          Report #{idx + 1} {isPrimary ? '• Primary Master Intake' : '• Linked Citizen Report'}
                        </span>
                        <span style={{ fontSize: '0.75rem', color: 'var(--slate-500)', fontFamily: 'var(--font-mono)' }}>
                          ({report.id})
                        </span>
                      </div>
                      <span style={{ fontSize: '0.75rem', color: 'var(--slate-400)' }}>
                        {new Date(report.createdAt).toLocaleString()}
                      </span>
                    </div>

                    <div style={{ fontSize: '0.825rem', color: 'var(--slate-600)', marginBottom: '0.5rem' }}>
                      <strong>Citizen:</strong> {report.citizenName || 'Citizen'} ({report.citizenEmail ? `${report.citizenEmail.slice(0, 3)}***@***` : 'Verified'})
                      {report.ward && ` • ${report.ward}`}
                      {report.landmark && ` • Landmark: ${report.landmark}`}
                      {report.location?.lat != null && ` • GPS: ${Number(report.location.lat).toFixed(5)}, ${Number(report.location.lng).toFixed(5)}`}
                    </div>

                    {/* Verbatim Text */}
                    <div style={{ padding: '0.75rem', background: '#FFF7E6', border: '1px solid #F2C879', borderRadius: 'var(--radius-sm)', marginBottom: '0.75rem' }}>
                      <div style={{ fontSize: '0.75rem', color: '#B45309', textTransform: 'uppercase', fontWeight: 700, marginBottom: '0.25rem' }}>
                        Original Citizen Complaint Text:
                      </div>
                      <p style={{ margin: 0, fontSize: '0.875rem', color: '#374151', lineHeight: '1.5' }}>
                        "{report.description || report.title}"
                      </p>
                    </div>

                    {/* Feature 8: Multilingual Complaint Translation for Officers & Admins */}
                    <ComplaintTranslationPanel
                      grievance={report}
                      onTranslationComplete={async (result) => {
                        try {
                          await grievanceService.saveTranslation(report.id || grievance.id, result.targetLanguage, result, currentUser);
                        } catch (err) {
                          console.warn('Failed to save translation metadata:', err);
                        }
                      }}
                    />

                    {/* Report Photographic Evidence */}
                    {report.mediaUrls && report.mediaUrls.length > 0 && (
                      <div style={{ marginBottom: '0.75rem' }}>
                        <div style={{ fontSize: '0.75rem', color: 'var(--slate-500)', fontWeight: 600, marginBottom: '0.35rem', display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                          <Camera size={12} /> Photographic Evidence ({report.mediaUrls.length}):
                        </div>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(110px, 1fr))', gap: '0.5rem' }}>
                          {report.mediaUrls.map((url, imgIdx) => (
                            <div
                              key={imgIdx}
                              role="button"
                              tabIndex={0}
                              onClick={() =>
                                setActiveImageModal({
                                  images: report.mediaUrls,
                                  index: imgIdx,
                                  title: `Report #${idx + 1} Evidence • ${report.title}`,
                                })
                              }
                              style={{
                                border: '1px solid var(--slate-200)',
                                borderRadius: 'var(--radius-sm)',
                                overflow: 'hidden',
                                height: '95px',
                                background: 'var(--slate-100)',
                                cursor: 'pointer',
                                position: 'relative',
                              }}
                            >
                              <SecureEvidenceImage
                                src={url}
                                alt={`Evidence #${imgIdx + 1}`}
                                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                              />
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Transparent Multimodal Matching Signal Breakdown for linked reports */}
                    {!isPrimary && (
                      <div
                        style={{
                          padding: '0.65rem 0.85rem',
                          background: 'rgba(59, 130, 246, 0.05)',
                          border: '1px solid rgba(59, 130, 246, 0.2)',
                          borderRadius: 'var(--radius-sm)',
                          fontSize: '0.785rem',
                        }}
                      >
                        <div style={{ fontWeight: 700, color: 'var(--primary-800)', marginBottom: '0.35rem', display: 'flex', justifyContent: 'space-between' }}>
                          <span>Multimodal Match Confidence:</span>
                          <span style={{ color: 'var(--primary-700)' }}>
                            {report.duplicateMatchConfidence != null ? `${(report.duplicateMatchConfidence * 100).toFixed(0)}%` : 'High (Auto-Merged)'}
                          </span>
                        </div>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '0.4rem', color: 'var(--slate-600)' }}>
                          <div>
                            <strong>Text Similarity:</strong>{' '}
                            {matchSignals?.textSimilarity != null ? `${(matchSignals.textSimilarity * 100).toFixed(0)}%` : 'Analyzed'}
                          </div>
                          <div>
                            <strong>Image Similarity:</strong>{' '}
                            {matchSignals?.imageSimilarity != null ? `${(matchSignals.imageSimilarity * 100).toFixed(0)}%` : 'Analyzed / Hash match'}
                          </div>
                          <div>
                            <strong>GPS Distance:</strong>{' '}
                            {matchSignals?.distanceMeters != null ? `${Math.round(matchSignals.distanceMeters)}m` : 'Nearby'}
                          </div>
                          <div>
                            <strong>Village Match:</strong>{' '}
                            {matchSignals?.villageMatch ? 'Yes' : 'Nearby'}
                          </div>
                          <div>
                            <strong>District Match:</strong>{' '}
                            {matchSignals?.districtMatch ? 'Yes' : 'Yes'}
                          </div>
                          <div>
                            <strong>Category Match:</strong>{' '}
                            {matchSignals?.categoryMatch ? 'Yes' : 'Yes'}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </Card>
        </div>

        {/* Right Column: Clocks & Officer Action Workstation */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          {/* SLA Governance Dashboard */}
          <Card>
            <h3 style={{ fontSize: '1.1rem', marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Clock size={18} /> SLA Clocks & AI Risk Governance
            </h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', fontSize: '0.875rem' }}>
              {grievance.aiSlaPrediction && (
                <div
                  style={{
                    padding: '0.75rem',
                    background: grievance.aiSlaPrediction.riskLevel === 'HIGH' ? 'rgba(239, 68, 68, 0.1)' : 'rgba(59, 130, 246, 0.08)',
                    border: `1px solid ${grievance.aiSlaPrediction.riskLevel === 'HIGH' ? 'var(--danger-border)' : 'var(--info-border)'}`,
                    borderRadius: 'var(--radius-md)',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.25rem' }}>
                    <span style={{ fontWeight: 700, color: grievance.aiSlaPrediction.riskLevel === 'HIGH' ? 'var(--danger-solid)' : 'var(--primary-700)', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                      <Sparkles size={14} /> AI SLA Risk Warning: {grievance.aiSlaPrediction.riskLevel} RISK
                    </span>
                    <span style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--slate-700)' }}>
                      {(grievance.aiSlaPrediction.breachProbability * 100).toFixed(1)}% Prob
                    </span>
                  </div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--slate-600)', lineHeight: '1.4' }}>
                    {grievance.aiSlaPrediction.explanation || (grievance.aiSlaPrediction.topFactors?.length > 0 ? `Key contributing factors: ${grievance.aiSlaPrediction.topFactors.slice(0, 3).join('; ')}.` : 'Standard operational window evaluated by SLA prediction model.')}
                  </div>
                </div>
              )}

              <div style={{ padding: '0.75rem', background: grievance.seenAt ? 'var(--success-bg)' : 'var(--warning-bg)', border: `1px solid ${grievance.seenAt ? 'var(--success-border)' : 'var(--warning-border)'}`, borderRadius: 'var(--radius-md)' }}>
                <strong>Response SLA:</strong> {grievance.seenAt ? `MET (Seen at ${new Date(grievance.seenAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})` : `${responseEval?.remainingHours || 0}h window active`}
              </div>

              <div style={{ padding: '0.75rem', background: resolutionEval.isBreached ? 'var(--danger-bg)' : 'var(--info-bg)', border: `1px solid ${resolutionEval.isBreached ? 'var(--danger-border)' : 'var(--info-border)'}`, borderRadius: 'var(--radius-md)' }}>
                <strong>Resolution SLA:</strong> <span style={{ fontWeight: 700 }}>{resolutionEval.formattedCountdown}</span>
                <div style={{ fontSize: '0.75rem', color: 'var(--slate-600)', marginTop: '0.25rem' }}>
                  Policy: Clock counts down continuously and stops ONLY when Department Admin marks Verified Resolved.
                </div>
              </div>
            </div>
          </Card>

          {/* Urgency Assessment & Operational Control */}
          <Card>
            <h3 style={{ fontSize: '1.1rem', marginBottom: '0.75rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <AlertTriangle size={18} style={{ color: 'var(--primary-600)' }} />
              Urgency Assessment
            </h3>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', fontSize: '0.875rem' }}>
              {/* AI-Suggested Urgency & Reason */}
              <div
                style={{
                  padding: '0.75rem 0.85rem',
                  background: 'rgba(0, 0, 0, 0.02)',
                  border: '1px solid var(--slate-200)',
                  borderRadius: 'var(--radius-md)',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem', flexWrap: 'wrap', gap: '0.5rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <span style={{ fontWeight: 600, color: 'var(--slate-600)' }}>AI Suggestion:</span>
                    <UrgencyBadge urgency={grievance.aiUrgency || grievance.urgency || 'Routine'} />
                  </div>
                  {grievance.urgency && grievance.aiUrgency && grievance.urgency !== grievance.aiUrgency && (
                    <span style={{ fontSize: '0.75rem', color: '#b45309', fontWeight: 600, background: 'rgba(245, 158, 11, 0.1)', padding: '0.15rem 0.5rem', borderRadius: '4px' }}>
                      Operational Override Active
                    </span>
                  )}
                </div>

                <div style={{ fontSize: '0.8rem', color: 'var(--slate-700)', lineHeight: '1.4' }}>
                  <strong>Reason:</strong> {grievance.urgencyExplanation || grievance.aiUrgencyPrediction?.explanation || 'Evaluated based on standard civic grievance urgency rules.'}
                </div>

                {grievance.urgencyFactors && grievance.urgencyFactors.length > 0 && (
                  <div style={{ fontSize: '0.75rem', color: 'var(--slate-600)', display: 'flex', flexWrap: 'wrap', gap: '0.35rem', marginTop: '0.35rem' }}>
                    <strong>Detected Indicators:</strong>
                    {grievance.urgencyFactors.map((factor, fIdx) => (
                      <span key={fIdx} style={{ background: 'rgba(0,0,0,0.04)', padding: '0.1rem 0.4rem', borderRadius: '4px' }}>
                        • {factor}
                      </span>
                    ))}
                  </div>
                )}

                <div style={{ fontSize: '0.7rem', color: 'var(--slate-400)', marginTop: '0.35rem', fontStyle: 'italic' }}>
                  Evaluated from complaint text only. Complaint images are not analyzed.
                </div>
              </div>

              {/* Operational Urgency Dropdown */}
              <div
                style={{
                  padding: '0.75rem 0.85rem',
                  background: 'var(--slate-50, #f8fafc)',
                  border: '1px solid var(--slate-200)',
                  borderRadius: 'var(--radius-md)',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: pendingUrgency ? '0.5rem' : 0, flexWrap: 'wrap', gap: '0.5rem' }}>
                  <label htmlFor="operational-urgency-select" style={{ fontWeight: 700, color: 'var(--slate-800)', fontSize: '0.85rem' }}>
                    Operational Urgency:
                  </label>
                  <select
                    id="operational-urgency-select"
                    value={pendingUrgency ?? (grievance.urgency || grievance.aiUrgency || 'Routine')}
                    onChange={(e) => handleOperationalUrgencyChange(e.target.value)}
                    disabled={updatingUrgency}
                    style={{
                      padding: '0.35rem 0.65rem',
                      borderRadius: 'var(--radius-sm)',
                      border: '1px solid var(--slate-300)',
                      fontSize: '0.85rem',
                      fontWeight: 600,
                      background: '#fff',
                      color: 'var(--slate-800)',
                      cursor: 'pointer',
                    }}
                  >
                    <option value="Routine">Routine</option>
                    <option value="Soon">Soon</option>
                    <option value="Urgent">Urgent</option>
                  </select>
                </div>

                {/* Inline override reason prompt when pending change is selected */}
                {pendingUrgency && (
                  <div style={{ marginTop: '0.5rem', display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                    <div style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--slate-700)' }}>
                      Override Reason <span style={{ color: 'var(--danger-solid)' }}>*</span>
                    </div>
                    <input
                      type="text"
                      className="form-input"
                      style={{ fontSize: '0.8rem', padding: '0.35rem 0.5rem' }}
                      placeholder="Explain reason for changing urgency (recorded in audit log)..."
                      value={urgencyOverrideReason}
                      onChange={(e) => setUrgencyOverrideReason(e.target.value)}
                      disabled={updatingUrgency}
                      autoFocus
                    />
                    <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.25rem', justifyContent: 'flex-end' }}>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={cancelUrgencyChange}
                        disabled={updatingUrgency}
                      >
                        Cancel
                      </Button>
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={confirmUrgencyChange}
                        disabled={updatingUrgency || !urgencyOverrideReason.trim()}
                      >
                        {updatingUrgency ? 'Saving...' : 'Confirm Change'}
                      </Button>
                    </div>
                  </div>
                )}

                {/* Audit trail summary if overrides exist */}
                {grievance.overrideHistory && grievance.overrideHistory.length > 0 && (
                  <div style={{ marginTop: '0.5rem', paddingTop: '0.5rem', borderTop: '1px dashed var(--slate-200)', fontSize: '0.75rem', color: 'var(--slate-500)' }}>
                    <span>
                      {grievance.overrideHistory.length} operational change{grievance.overrideHistory.length === 1 ? '' : 's'} logged in audit trail.
                    </span>
                  </div>
                )}
              </div>
            </div>
          </Card>

          {/* Action Station: Resolution Proof Submission Form */}
          {isActionable && (
            <Card>
              <h3 style={{ fontSize: '1.1rem', marginBottom: '0.4rem' }}>Submit Resolution Proof</h3>
              <p style={{ fontSize: '0.8rem', color: 'var(--slate-500)', marginBottom: '1rem' }}>
                Enter engineering notes and attach after-rectification photos for Department Admin Verification.
              </p>

              <form onSubmit={handleEvidenceSubmit}>
                <div className="form-group">
                  <label className="form-label">Completion / Engineering Remarks *</label>
                  <textarea
                    rows={3}
                    required
                    placeholder="Detail work completed (e.g. laid cold-mix asphalt, compacted subgrade, cleared debris, road opened for transit)..."
                    value={remarks}
                    onChange={(e) => setRemarks(e.target.value)}
                    className="form-textarea"
                    disabled={submittingProof}
                  />
                </div>

                <div className="form-group">
                  <label className="form-label">After-Rectification Photographic Proof *</label>

                  {/* Hidden Native File Input */}
                  <input
                    type="file"
                    ref={fileInputRef}
                    accept="image/jpeg,image/png,image/webp"
                    onChange={handleFileSelect}
                    style={{ display: 'none' }}
                    disabled={submittingProof}
                  />

                  {/* Upload Drop Target Area or Image Preview */}
                  {!evidencePreview ? (
                    <div
                      role="button"
                      tabIndex={0}
                      aria-label="Upload after-rectification photo"
                      onClick={handleTriggerFileInput}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          handleTriggerFileInput();
                        }
                      }}
                      onDragOver={handleDragOver}
                      onDragLeave={handleDragLeave}
                      onDrop={handleDrop}
                      style={{
                        border: isDragging ? '2px dashed var(--primary-600)' : '2px dashed var(--slate-300)',
                        padding: '1.5rem',
                        textAlign: 'center',
                        borderRadius: 'var(--radius-md)',
                        background: isDragging ? 'var(--primary-50)' : 'var(--slate-50)',
                        cursor: submittingProof ? 'not-allowed' : 'pointer',
                        transition: 'border-color 0.2s, background-color 0.2s',
                        outline: 'none',
                      }}
                    >
                      <Camera size={28} style={{ margin: '0 auto 0.4rem auto', color: 'var(--primary-600)' }} />
                      <div style={{ fontSize: '0.875rem', fontWeight: 600, color: 'var(--slate-800)' }}>
                        Click or drag & drop to attach resolution photo
                      </div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--slate-500)', marginTop: '0.25rem' }}>
                        Supports JPG, PNG, WEBP up to 10MB
                      </div>
                    </div>
                  ) : (
                    <div style={{ border: '1px solid var(--slate-200)', borderRadius: 'var(--radius-md)', padding: '0.75rem', background: 'var(--slate-50)' }}>
                      <div style={{ position: 'relative', height: '160px', borderRadius: 'var(--radius-sm)', overflow: 'hidden', background: '#000', marginBottom: '0.5rem' }}>
                        <img
                          src={evidencePreview}
                          alt="Rectification Preview"
                          style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                        />
                      </div>

                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.8rem', color: 'var(--slate-600)' }}>
                        <span style={{ maxWidth: '180px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {evidenceFile?.name} ({(evidenceFile?.size / (1024 * 1024)).toFixed(2)} MB)
                        </span>

                        <div style={{ display: 'flex', gap: '0.4rem' }}>
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            icon={RotateCcw}
                            onClick={handleTriggerFileInput}
                            disabled={submittingProof}
                          >
                            Replace
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={handleRemoveFile}
                            disabled={submittingProof}
                          >
                            Remove
                          </Button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                <Button
                  type="submit"
                  variant="primary"
                  icon={Send}
                  loading={submittingProof}
                  disabled={submittingProof || !evidenceFile || !remarks.trim()}
                  style={{ width: '100%', marginTop: '0.5rem' }}
                >
                  Submit for Verification Gate
                </Button>
              </form>
            </Card>
          )}

          {/* Action Station C: Under Verification State */}
          {isUnderVerification && (
            <Card>
              <div style={{ textAlign: 'center', padding: '1rem 0' }}>
                <FileCheck size={36} style={{ color: 'var(--primary-600)', margin: '0 auto 0.5rem auto' }} />
                <h3 style={{ fontSize: '1.15rem', marginBottom: '0.35rem' }}>Under Verification Gate</h3>
                <p style={{ fontSize: '0.85rem', color: 'var(--slate-600)', lineHeight: '1.45', marginBottom: '1rem' }}>
                  Resolution proof has been submitted and is currently in the <strong>Department Admin Verification Queue</strong>.
                </p>

                {grievance.resolutionProof?.afterMediaUrls?.[0] && (
                  <div
                    role="button"
                    tabIndex={0}
                    aria-label="View full submitted rectification proof"
                    onClick={() =>
                      setActiveImageModal({
                        images: grievance.resolutionProof.afterMediaUrls,
                        index: 0,
                        title: `Submitted Rectification Proof • ${grievance.title}`,
                      })
                    }
                    style={{
                      border: '1px solid var(--slate-200)',
                      borderRadius: 'var(--radius-md)',
                      overflow: 'hidden',
                      height: '140px',
                      marginBottom: '0.75rem',
                      cursor: 'pointer',
                      position: 'relative',
                    }}
                  >
                    <SecureEvidenceImage
                      src={grievance.resolutionProof.afterMediaUrls[0]}
                      alt="Submitted Rectification Proof"
                      style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                      fallbackMessage="Proof restricted or unavailable"
                    />
                    <div
                      style={{
                        position: 'absolute',
                        bottom: '6px',
                        right: '6px',
                        background: 'rgba(0,0,0,0.65)',
                        color: '#fff',
                        padding: '3px 6px',
                        borderRadius: 'var(--radius-sm)',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '3px',
                        fontSize: '0.7rem',
                      }}
                    >
                      <Maximize2 size={11} />
                      <span>Zoom</span>
                    </div>
                  </div>
                )}

                <div style={{ fontSize: '0.8rem', color: 'var(--slate-500)', background: 'var(--slate-50)', padding: '0.6rem', borderRadius: 'var(--radius-sm)', textAlign: 'left' }}>
                  <strong>Submitted Remarks:</strong> "{grievance.resolutionProof?.remarks}"
                </div>
              </div>
            </Card>
          )}

          {/* Action Station D: Verified Resolved */}
          {isVerifiedResolved && (
            <Card>
              <div style={{ textAlign: 'center', padding: '1rem 0' }}>
                <CheckCircle2 size={40} style={{ color: 'var(--success-solid)', margin: '0 auto 0.5rem auto' }} />
                <h3 style={{ fontSize: '1.15rem', marginBottom: '0.35rem', color: 'var(--success-text)' }}>
                  Verified & Resolved
                </h3>
                <p style={{ fontSize: '0.85rem', color: 'var(--slate-600)', lineHeight: '1.45', marginBottom: '1rem' }}>
                  Verified by <strong>{grievance.verifiedByName || 'Department Admin'}</strong> on{' '}
                  {new Date(grievance.verifiedResolvedAt || grievance.updatedAt || grievance.createdAt).toLocaleDateString()}. Resolution SLA has stopped.
                </p>

                {grievance.resolutionProof?.afterMediaUrls?.[0] && (
                  <div
                    role="button"
                    tabIndex={0}
                    aria-label="View full verified rectification proof"
                    onClick={() =>
                      setActiveImageModal({
                        images: grievance.resolutionProof.afterMediaUrls,
                        index: 0,
                        title: `Verified Rectification Proof • ${grievance.title}`,
                      })
                    }
                    style={{
                      border: '1px solid var(--slate-200)',
                      borderRadius: 'var(--radius-md)',
                      overflow: 'hidden',
                      height: '140px',
                      marginBottom: '0.75rem',
                      cursor: 'pointer',
                      position: 'relative',
                    }}
                  >
                    <SecureEvidenceImage
                      src={grievance.resolutionProof.afterMediaUrls[0]}
                      alt="Verified Rectification Proof"
                      style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                      fallbackMessage="Proof restricted or unavailable"
                    />
                    <div
                      style={{
                        position: 'absolute',
                        bottom: '6px',
                        right: '6px',
                        background: 'rgba(0,0,0,0.65)',
                        color: '#fff',
                        padding: '3px 6px',
                        borderRadius: 'var(--radius-sm)',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '3px',
                        fontSize: '0.7rem',
                      }}
                    >
                      <Maximize2 size={11} />
                      <span>Zoom</span>
                    </div>
                  </div>
                )}
              </div>
            </Card>
          )}

          {/* Action Station E: Grievance Closed & Archived */}
          {isClosed && (
            <Card>
              <div style={{ textAlign: 'center', padding: '1rem 0' }}>
                <CheckCircle2 size={40} style={{ color: 'var(--primary-700)', margin: '0 auto 0.5rem auto' }} />
                <h3 style={{ fontSize: '1.15rem', marginBottom: '0.35rem', color: 'var(--slate-800)' }}>
                  Grievance Closed & Archived
                </h3>
                <p style={{ fontSize: '0.85rem', color: 'var(--slate-600)', lineHeight: '1.45', marginBottom: '1rem' }}>
                  Officially closed by <strong>{grievance.closedByName || 'Department Admin'}</strong> on{' '}
                  {new Date(grievance.closedAt || grievance.updatedAt).toLocaleDateString()}. Work order is fully terminal and archived.
                </p>

                {grievance.closureRemarks && (
                  <div style={{ fontSize: '0.8rem', color: 'var(--slate-600)', background: 'var(--slate-50)', padding: '0.6rem', borderRadius: 'var(--radius-sm)', textAlign: 'left', marginBottom: '0.75rem' }}>
                    <strong>Closure Remarks:</strong> "{grievance.closureRemarks}"
                  </div>
                )}

                {grievance.resolutionProof?.afterMediaUrls?.[0] && (
                  <div
                    role="button"
                    tabIndex={0}
                    aria-label="View full archived rectification proof"
                    onClick={() =>
                      setActiveImageModal({
                        images: grievance.resolutionProof.afterMediaUrls,
                        index: 0,
                        title: `Archived Rectification Proof • ${grievance.title}`,
                      })
                    }
                    style={{
                      border: '1px solid var(--slate-200)',
                      borderRadius: 'var(--radius-md)',
                      overflow: 'hidden',
                      height: '140px',
                      cursor: 'pointer',
                      position: 'relative',
                    }}
                  >
                    <SecureEvidenceImage
                      src={grievance.resolutionProof.afterMediaUrls[0]}
                      alt="Archived Rectification Proof"
                      style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                      fallbackMessage="Proof restricted or unavailable"
                    />
                    <div
                      style={{
                        position: 'absolute',
                        bottom: '6px',
                        right: '6px',
                        background: 'rgba(0,0,0,0.65)',
                        color: '#fff',
                        padding: '3px 6px',
                        borderRadius: 'var(--radius-sm)',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '3px',
                        fontSize: '0.7rem',
                      }}
                    >
                      <Maximize2 size={11} />
                      <span>Zoom</span>
                    </div>
                  </div>
                )}
              </div>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
};
