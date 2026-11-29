import React, { useState, useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { Card } from '../../components/common/Card';
import { Button } from '../../components/common/Button';
import { StatusBadge, SeverityBadge, UrgencyBadge, PriorityBadge } from '../../components/common/Badge';
import { LoadingSpinner } from '../../components/common/LoadingSpinner';
import { grievanceService } from '../../services/firebase/grievanceService.js';
import { priorityEngine } from '../../services/governance/priorityEngine.js';
import { useAuth } from '../../context/AuthContext';
import { CATEGORIES } from '../../models/schema.js';
import {
  Eye,
  Clock,
  CheckCircle2,
  ArrowRight,
  Building2,
  MapPin,
  Layers,
  Users,
  AlertTriangle,
  FileText,
  Check,
  X,
  Filter,
} from 'lucide-react';

export const OfficerInboxPage = () => {
  const { currentUser } = useAuth();
  const [grievances, setGrievances] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('master'); // 'master' | 'review' | 'all'
  const [toastMessage, setToastMessage] = useState(null);
  const [actionInProgress, setActionInProgress] = useState(null);

  const officerDepartmentId = currentUser?.departmentId || 'roads';
  const departmentInfo = Object.values(CATEGORIES).find((c) => c.id === officerDepartmentId) || {
    departmentName: 'Roads & Infrastructure',
  };

  useEffect(() => {
    // Subscribe to live department grievances
    const unsubscribe = grievanceService.subscribeToDepartmentGrievances(officerDepartmentId, (list) => {
      setGrievances(list);
      setLoading(false);
    });

    return () => {
      if (typeof unsubscribe === 'function') {
        unsubscribe();
      }
    };
  }, [officerDepartmentId]);

  // Segregate lists
  const actionableMasterIssues = useMemo(() => {
    return grievances.filter((g) => !g.isDuplicate);
  }, [grievances]);

  const possibleDuplicates = useMemo(() => {
    return grievances.filter((g) => g.isPossibleDuplicate && g.reviewStatus === 'PENDING_REVIEW');
  }, [grievances]);

  const totalConsolidatedReports = useMemo(() => {
    return grievances.reduce((acc, g) => {
      if (g.isDuplicate) return acc + 1;
      if (g.reportCount && g.reportCount > 1) return acc + (g.reportCount - 1);
      return acc;
    }, 0);
  }, [grievances]);

  const uniqueCitizensCount = useMemo(() => {
    const s = new Set();
    grievances.forEach((g) => {
      if (g.citizenId) s.add(g.citizenId);
    });
    return s.size;
  }, [grievances]);

  const handleConfirmMerge = async (reportId, targetMasterId) => {
    setActionInProgress(reportId);
    try {
      await grievanceService.confirmDuplicateMerge(reportId, targetMasterId, currentUser);
      setToastMessage({
        type: 'success',
        text: `Report #${reportId} consolidated into Master Issue #${targetMasterId}.`,
      });
    } catch (err) {
      setToastMessage({ type: 'danger', text: `Error consolidating: ${err.message}` });
    } finally {
      setActionInProgress(null);
    }
  };

  const handleDismissReview = async (reportId) => {
    setActionInProgress(reportId);
    try {
      await grievanceService.dismissDuplicateReview(reportId, currentUser);
      setToastMessage({
        type: 'info',
        text: `Duplicate review for #${reportId} dismissed. Kept as independent Master Issue.`,
      });
    } catch (err) {
      setToastMessage({ type: 'danger', text: `Error dismissing review: ${err.message}` });
    } finally {
      setActionInProgress(null);
    }
  };

  // Select which array to render based on tab and sort by multi-factor priority with deterministic tie-breaking
  const displayedList = useMemo(() => {
    const list =
      activeTab === 'master'
        ? actionableMasterIssues
        : activeTab === 'review'
        ? possibleDuplicates
        : grievances;
    return priorityEngine.sortGrievancesByPriority(list);
  }, [activeTab, actionableMasterIssues, possibleDuplicates, grievances]);

  return (
    <div>
      <div style={{ marginBottom: '1.5rem' }}>
        <h1 style={{ fontSize: '1.75rem', marginBottom: '0.25rem' }}>
          Officer Workstation • {departmentInfo.departmentName}
        </h1>
        <p style={{ color: 'var(--slate-500)', fontSize: '0.9rem' }}>
          Queue: <strong>{departmentInfo.departmentName}</strong> • Logged in as:{' '}
          <strong>{currentUser?.displayName}</strong> ({currentUser?.email})
        </p>
      </div>

      {/* Multimodal Consolidation KPI Metric Strip */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
          gap: '1rem',
          marginBottom: '1.5rem',
        }}
      >
        <Card style={{ padding: '1rem 1.25rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <div
              style={{
                width: '40px',
                height: '40px',
                borderRadius: 'var(--radius-md)',
                background: 'rgba(59, 130, 246, 0.1)',
                color: 'var(--primary-600)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Layers size={22} />
            </div>
            <div>
              <div style={{ fontSize: '0.8rem', color: 'var(--slate-500)', fontWeight: 600 }}>
                Actionable Master Issues
              </div>
              <div style={{ fontSize: '1.4rem', fontWeight: 800, color: 'var(--slate-900)' }}>
                {actionableMasterIssues.length}
              </div>
            </div>
          </div>
        </Card>

        <Card style={{ padding: '1rem 1.25rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <div
              style={{
                width: '40px',
                height: '40px',
                borderRadius: 'var(--radius-md)',
                background: 'rgba(16, 185, 129, 0.1)',
                color: 'var(--success-solid)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <FileText size={22} />
            </div>
            <div>
              <div style={{ fontSize: '0.8rem', color: 'var(--slate-500)', fontWeight: 600 }}>
                Preserved Reports Deduplicated
              </div>
              <div style={{ fontSize: '1.4rem', fontWeight: 800, color: 'var(--slate-900)' }}>
                {totalConsolidatedReports}
              </div>
            </div>
          </div>
        </Card>

        <Card style={{ padding: '1rem 1.25rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <div
              style={{
                width: '40px',
                height: '40px',
                borderRadius: 'var(--radius-md)',
                background: 'rgba(139, 92, 246, 0.1)',
                color: '#8b5cf6',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Users size={22} />
            </div>
            <div>
              <div style={{ fontSize: '0.8rem', color: 'var(--slate-500)', fontWeight: 600 }}>
                Unique Citizens Impacted
              </div>
              <div style={{ fontSize: '1.4rem', fontWeight: 800, color: 'var(--slate-900)' }}>
                {uniqueCitizensCount}
              </div>
            </div>
          </div>
        </Card>

        <Card style={{ padding: '1rem 1.25rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <div
              style={{
                width: '40px',
                height: '40px',
                borderRadius: 'var(--radius-md)',
                background:
                  possibleDuplicates.length > 0 ? 'rgba(245, 158, 11, 0.15)' : 'var(--slate-100)',
                color: possibleDuplicates.length > 0 ? 'var(--warning-solid)' : 'var(--slate-400)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <AlertTriangle size={22} />
            </div>
            <div>
              <div style={{ fontSize: '0.8rem', color: 'var(--slate-500)', fontWeight: 600 }}>
                Possible Duplicates for Review
              </div>
              <div style={{ fontSize: '1.4rem', fontWeight: 800, color: 'var(--slate-900)' }}>
                {possibleDuplicates.length}
              </div>
            </div>
          </div>
        </Card>
      </div>

      {toastMessage && (
        <div
          style={{
            padding: '0.75rem 1rem',
            background: toastMessage.type === 'danger' ? 'var(--danger-bg)' : 'var(--success-bg)',
            border: `1px solid ${
              toastMessage.type === 'danger' ? 'var(--danger-border)' : 'var(--success-border)'
            }`,
            borderRadius: 'var(--radius-md)',
            color: toastMessage.type === 'danger' ? 'var(--danger-text)' : 'var(--success-text)',
            fontSize: '0.875rem',
            marginBottom: '1.25rem',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <span>{toastMessage.text}</span>
          <button
            onClick={() => setToastMessage(null)}
            style={{ background: 'transparent', border: 'none', cursor: 'pointer', fontWeight: 700, color: 'inherit' }}
          >
            ✕
          </button>
        </div>
      )}

      {/* Tabs Navigation */}
      <div className="flex gap-2 border-b border-slate-200 dark:border-white/[0.08] mb-5 overflow-x-auto pb-1">
        <button
          type="button"
          onClick={() => setActiveTab('master')}
          className={`flex items-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-t-lg border-b-2 transition-colors ${
            activeTab === 'master'
              ? 'border-blue-600 text-blue-700 bg-blue-50 dark:border-blue-400 dark:text-blue-400 dark:bg-blue-500/10'
              : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-slate-200 dark:hover:bg-white/[0.03]'
          }`}
        >
          <Layers size={16} />
          Actionable Master Issues ({actionableMasterIssues.length})
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('review')}
          className={`flex items-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-t-lg border-b-2 transition-colors ${
            activeTab === 'review'
              ? 'border-amber-600 text-amber-700 bg-amber-50 dark:border-amber-400 dark:text-amber-400 dark:bg-amber-500/10'
              : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-slate-200 dark:hover:bg-white/[0.03]'
          }`}
        >
          <AlertTriangle size={16} />
          Possible Duplicates Review ({possibleDuplicates.length})
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('all')}
          className={`flex items-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-t-lg border-b-2 transition-colors ${
            activeTab === 'all'
              ? 'border-blue-600 text-blue-700 bg-blue-50 dark:border-blue-400 dark:text-blue-400 dark:bg-blue-500/10'
              : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-slate-200 dark:hover:bg-white/[0.03]'
          }`}
        >
          <FileText size={16} />
          All Preserved Citizen Reports ({grievances.length})
        </button>
      </div>

      {loading ? (
        <LoadingSpinner message="Loading department inbox..." />
      ) : displayedList.length === 0 ? (
        <Card style={{ textAlign: 'center', padding: '3.5rem 1.5rem' }}>
          <p style={{ color: 'var(--slate-500)' }}>
            {activeTab === 'master'
              ? 'No active Master Issues in your department queue.'
              : activeTab === 'review'
              ? 'No pending possible duplicates require manual review.'
              : 'No citizen reports found.'}
          </p>
        </Card>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          {displayedList.map((item) => {
            const hasMultipleReports = (item.reportCount || 1) > 1;

            return (
              <Card key={item.id || item.grievanceId} hoverable>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: '1rem',
                  }}
                >
                  <div style={{ flex: 1, minWidth: '280px' }}>
                    <div
                      style={{
                        display: 'flex',
                        gap: '0.5rem',
                        marginBottom: '0.4rem',
                        flexWrap: 'wrap',
                        alignItems: 'center',
                      }}
                    >
                      <StatusBadge status={item.status} />
                      <SeverityBadge severity={item.severity || 'MEDIUM'} />
                      <UrgencyBadge urgency={item.urgency || item.aiUrgency} />
                      <PriorityBadge priority={item.priorityLevel || item.priority} score={item.priorityScore} />
                      <span
                        style={{
                          fontSize: '0.8rem',
                          fontWeight: 700,
                          color: 'var(--primary-700)',
                          fontFamily: 'var(--font-mono)',
                        }}
                      >
                        {item.grievanceId || item.id}
                      </span>

                      {/* Multimodal Master Issue Badge */}
                      {(item.isMasterIssue || (item.reportCount && item.reportCount > 1)) && (
                        <span
                          className="badge badge-primary"
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.35rem',
                            fontWeight: 700,
                            background: hasMultipleReports ? 'var(--primary-700)' : undefined,
                            color: '#fff',
                          }}
                        >
                          <Layers size={12} />
                          Master Issue • {item.reportCount || 1} Citizen Report{item.reportCount > 1 ? 's' : ''} • {item.uniqueCitizenCount || item.citizenCount || item.reportCount || 1} Citizen{(item.uniqueCitizenCount || item.citizenCount || item.reportCount || 1) > 1 ? 's' : ''}
                        </span>
                      )}

                      {/* Preserved Duplicate Link Badge */}
                      {item.isDuplicate && (
                        <span
                          className="badge badge-neutral"
                          style={{
                            fontSize: '0.75rem',
                            background: 'var(--slate-100)',
                            color: 'var(--slate-700)',
                            border: '1px solid var(--slate-300)',
                          }}
                        >
                          Preserved Report • Merged under #{item.masterComplaintId}
                        </span>
                      )}

                      {/* Possible Duplicate Review Needed Badge */}
                      {item.isPossibleDuplicate && item.reviewStatus === 'PENDING_REVIEW' && (
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.25rem',
                            padding: '0.2rem 0.55rem',
                            borderRadius: 'var(--radius-sm)',
                            background: 'rgba(245, 158, 11, 0.15)',
                            color: 'var(--warning-text)',
                            fontSize: '0.75rem',
                            fontWeight: 700,
                          }}
                        >
                          <AlertTriangle size={12} />
                          Possible Duplicate of #{item.suggestedMasterId} ({(Number(item.duplicateMatchConfidence || 0.6) * 100).toFixed(0)}% match)
                        </span>
                      )}

                      <span style={{ fontSize: '0.75rem', color: 'var(--slate-400)' }}>
                        • {new Date(item.createdAt).toLocaleDateString()}
                      </span>
                    </div>

                    <h3 style={{ fontSize: '1.1rem', marginBottom: '0.35rem', color: 'var(--slate-900)' }}>
                      {item.title}
                    </h3>

                    <p style={{ fontSize: '0.85rem', color: 'var(--slate-600)', marginBottom: '0.5rem' }}>
                      {item.description}
                    </p>

                    {/* Consolidated Report Notice */}
                    {hasMultipleReports && !item.isDuplicate && (
                      <div
                        style={{
                          marginBottom: '0.65rem',
                          padding: '0.4rem 0.65rem',
                          background: 'rgba(59, 130, 246, 0.08)',
                          borderLeft: '3px solid var(--primary-600)',
                          borderRadius: 'var(--radius-sm)',
                          fontSize: '0.8rem',
                          color: 'var(--primary-800)',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.4rem',
                        }}
                      >
                        <Users size={14} />
                        <span>
                          <strong>{item.reportCount} citizens</strong> reported this physical civic issue. Preserved as 1 actionable work item.
                        </span>
                      </div>
                    )}

                    <div
                      style={{
                        fontSize: '0.8rem',
                        color: 'var(--slate-500)',
                        display: 'flex',
                        gap: '1.25rem',
                        flexWrap: 'wrap',
                      }}
                    >
                      <span style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                        <Building2 size={13} /> {item.departmentName}
                      </span>
                      <span style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                        <MapPin size={13} /> {item.ward || `${item.village}, ${item.district}`}
                      </span>
                      <span style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                        <Clock size={13} /> Response SLA:{' '}
                        <strong>
                          {item.seenAt
                            ? `MET (Seen at ${new Date(item.seenAt).toLocaleTimeString([], {
                                hour: '2-digit',
                                minute: '2-digit',
                              })})`
                            : `${item.responseSlaHours}h window`}
                        </strong>
                      </span>
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: '0.5rem', alignSelf: 'center', flexWrap: 'wrap' }}>
                    {/* Review Tab Quick Actions */}
                    {item.isPossibleDuplicate && item.reviewStatus === 'PENDING_REVIEW' && (
                      <>
                        <Button
                          variant="primary"
                          size="sm"
                          icon={Check}
                          loading={actionInProgress === (item.id || item.grievanceId)}
                          onClick={() =>
                            handleConfirmMerge(
                              item.id || item.grievanceId,
                              item.suggestedMasterId
                            )
                          }
                        >
                          Confirm Duplicate
                        </Button>
                        <Button
                          variant="secondary"
                          size="sm"
                          icon={X}
                          loading={actionInProgress === (item.id || item.grievanceId)}
                          onClick={() => handleDismissReview(item.id || item.grievanceId)}
                        >
                          Keep Independent
                        </Button>
                      </>
                    )}

                    <Link to={`/officer/grievance/${item.id || item.grievanceId}`}>
                      <Button variant="primary" size="sm" icon={ArrowRight}>
                        Open Action Center
                      </Button>
                    </Link>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
};
