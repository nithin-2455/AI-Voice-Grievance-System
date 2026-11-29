import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { Card } from '../../components/common/Card';
import { Button } from '../../components/common/Button';
import { StatusBadge, SeverityBadge } from '../../components/common/Badge';
import { LoadingSpinner } from '../../components/common/LoadingSpinner';
import { grievanceService } from '../../services/firebase/grievanceService.js';
import { useAuth } from '../../context/AuthContext';
import { COMPLAINT_STATUS } from '../../models/schema.js';
import {
  PlusCircle,
  FileText,
  CheckCircle2,
  Clock,
  Eye,
  Sparkles,
  Hourglass,
  XCircle,
  Building2,
  RotateCw,
  CalendarClock,
} from 'lucide-react';

const PENDING_STATUSES = [COMPLAINT_STATUS.SUBMITTED];
const IN_PROGRESS_STATUSES = [
  COMPLAINT_STATUS.SEEN,
  COMPLAINT_STATUS.VERIFIED,
  COMPLAINT_STATUS.IN_PROGRESS,
  COMPLAINT_STATUS.RESOLUTION_SUBMITTED,
  COMPLAINT_STATUS.COMMUNITY_ACTION_SUBMITTED,
  COMPLAINT_STATUS.VERIFICATION,
  COMPLAINT_STATUS.REWORK_REQUIRED,
  COMPLAINT_STATUS.REOPENED,
];
const RESOLVED_STATUSES = [COMPLAINT_STATUS.VERIFIED_RESOLVED, COMPLAINT_STATUS.CLOSED];
const REJECTED_STATUSES = [COMPLAINT_STATUS.REJECTED];

const formatDateTime = (isoString) => {
  if (!isoString) return 'Not available';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return 'Not available';
  return d.toLocaleString();
};

export const CitizenDashboard = () => {
  const { currentUser } = useAuth();
  const [grievances, setGrievances] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [statusFilter, setStatusFilter] = useState('ALL');

  const refreshGrievances = useCallback(async () => {
    if (!currentUser?.uid) return;
    setRefreshing(true);
    try {
      const list = await grievanceService.getCitizenGrievances(currentUser.uid);
      setGrievances(Array.isArray(list) ? list : []);
    } finally {
      setRefreshing(false);
    }
  }, [currentUser?.uid]);

  useEffect(() => {
    if (!currentUser?.uid) {
      setLoading(false);
      return;
    }

    const unsubscribe = grievanceService.subscribeToCitizenGrievances(currentUser.uid, (list) => {
      setGrievances(Array.isArray(list) ? list : []);
      setLoading(false);
    });

    return () => {
      if (typeof unsubscribe === 'function') {
        unsubscribe();
      }
    };
  }, [currentUser?.uid]);

  const totalCount = grievances.length;
  const pendingCount = grievances.filter((g) => PENDING_STATUSES.includes(g.status)).length;
  const inProgressCount = grievances.filter((g) => IN_PROGRESS_STATUSES.includes(g.status)).length;
  const resolvedCount = grievances.filter((g) => RESOLVED_STATUSES.includes(g.status)).length;
  const rejectedCount = grievances.filter((g) => REJECTED_STATUSES.includes(g.status)).length;

  const filteredGrievances = grievances.filter((g) => {
    if (statusFilter === 'PENDING') return PENDING_STATUSES.includes(g.status);
    if (statusFilter === 'IN_PROGRESS') return IN_PROGRESS_STATUSES.includes(g.status);
    if (statusFilter === 'RESOLVED') return RESOLVED_STATUSES.includes(g.status);
    if (statusFilter === 'REJECTED') return REJECTED_STATUSES.includes(g.status);
    return true;
  });

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[300px]">
        <LoadingSpinner />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Welcome Banner */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-emerald-50 via-teal-50 to-blue-50 border border-emerald-200/60 dark:from-blue-900/40 dark:via-purple-900/20 dark:to-slate-900/60 dark:border-white/[0.08] p-6 sm:p-8">
        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-700 dark:text-emerald-400 text-xs font-semibold uppercase tracking-wider mb-3">
              <Sparkles size={13} />
              Citizen Service Hub
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-slate-100 tracking-tight">
              Welcome, {currentUser?.displayName || 'Citizen'}
            </h1>
            <p className="text-slate-600 dark:text-slate-400 text-sm max-w-2xl mt-1.5 leading-relaxed">
              Submit voice grievances, inspect real-time AI analysis, track officer progress, and monitor response &amp; resolution SLA deadlines for your personal complaints.
            </p>
          </div>
          <div className="flex items-center gap-2 flex-shrink-0">
            <Button
              variant="secondary"
              size="sm"
              icon={RotateCw}
              loading={refreshing}
              onClick={refreshGrievances}
            >
              {refreshing ? 'Refreshing...' : 'Refresh Status'}
            </Button>
            <Link to="/citizen/report">
              <Button variant="primary" size="sm" icon={PlusCircle}>
                Report by Voice
              </Button>
            </Link>
          </div>
        </div>
      </div>

      {/* Real-Time Complaint Statistics Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
        <Card className="flex flex-col justify-between">
          <div>
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">Total Submitted</div>
            <div className="text-3xl font-extrabold text-slate-900 dark:text-slate-100 mt-1">{totalCount}</div>
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-3 pt-3 border-t border-slate-200 dark:border-white/[0.06] flex items-center gap-1.5">
            <FileText size={13} className="text-emerald-600 dark:text-teal-400" />
            All account reports
          </div>
        </Card>

        <Card className="flex flex-col justify-between">
          <div>
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">Pending</div>
            <div className="text-3xl font-extrabold text-amber-600 dark:text-amber-400 mt-1">{pendingCount}</div>
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-3 pt-3 border-t border-slate-200 dark:border-white/[0.06] flex items-center gap-1.5">
            <Hourglass size={13} className="text-amber-600 dark:text-amber-400" />
            Awaiting officer review
          </div>
        </Card>

        <Card className="flex flex-col justify-between">
          <div>
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">In Progress</div>
            <div className="text-3xl font-extrabold text-emerald-600 dark:text-emerald-400 mt-1">{inProgressCount}</div>
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-3 pt-3 border-t border-slate-200 dark:border-white/[0.06] flex items-center gap-1.5">
            <Clock size={13} className="text-emerald-600 dark:text-emerald-400" />
            Active department handling
          </div>
        </Card>

        <Card className="flex flex-col justify-between">
          <div>
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">Resolved</div>
            <div className="text-3xl font-extrabold text-teal-600 dark:text-emerald-400 mt-1">{resolvedCount}</div>
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-3 pt-3 border-t border-slate-200 dark:border-white/[0.06] flex items-center gap-1.5">
            <CheckCircle2 size={13} className="text-teal-600 dark:text-emerald-400" />
            Verified &amp; closed
          </div>
        </Card>

        <Card className="flex flex-col justify-between">
          <div>
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">Rejected</div>
            <div className="text-3xl font-extrabold text-rose-600 dark:text-rose-400 mt-1">{rejectedCount}</div>
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-3 pt-3 border-t border-slate-200 dark:border-white/[0.06] flex items-center gap-1.5">
            <XCircle size={13} className="text-rose-600 dark:text-rose-400" />
            Closed / declined
          </div>
        </Card>
      </div>

      {/* Action Hub */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card hoverable className="group">
          <div className="flex items-start gap-4 mb-4">
            <div className="p-3 bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 rounded-xl group-hover:bg-emerald-500/20 transition-colors">
              <PlusCircle size={24} />
            </div>
            <div>
              <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100">Report a New Grievance</h3>
              <span className="text-xs text-slate-500 dark:text-slate-400">Voice-first intake &amp; automatic department routing</span>
            </div>
          </div>
          <p className="text-sm text-slate-600 dark:text-slate-300 mb-5 leading-relaxed">
            Describe road damage, water supply disruption, sanitation overflow, or streetlight issues using the multilingual conversational voice assistant.
          </p>
          <Link to="/citizen/report">
            <Button variant="primary" size="sm" icon={PlusCircle}>
              Open Voice Grievance Intake
            </Button>
          </Link>
        </Card>

        <Card hoverable className="group">
          <div className="flex items-start gap-4 mb-4">
            <div className="p-3 bg-teal-500/10 border border-teal-500/20 text-teal-600 dark:text-teal-400 rounded-xl group-hover:bg-teal-500/20 transition-colors">
              <FileText size={24} />
            </div>
            <div>
              <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100">My Reported Issues</h3>
              <span className="text-xs text-slate-500 dark:text-slate-400">Detailed view &amp; resolution feedback</span>
            </div>
          </div>
          <p className="text-sm text-slate-600 dark:text-slate-300 mb-5 leading-relaxed">
            Inspect full lifecycle timelines, before/after photographic proof, AI analysis summaries, and submit citizen satisfaction ratings once resolved.
          </p>
          <Link to="/citizen/my-grievances">
            <Button variant="secondary" size="sm" icon={FileText}>
              View All Submissions ({totalCount})
            </Button>
          </Link>
        </Card>
      </div>

      {/* Personal Complaint History */}
      <Card>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4 pb-3 border-b border-slate-200 dark:border-white/[0.06]">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">Complaint History</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              All complaints submitted from your account ({currentUser?.email})
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {[
              { id: 'ALL', label: `All (${totalCount})` },
              { id: 'PENDING', label: `Pending (${pendingCount})` },
              { id: 'IN_PROGRESS', label: `In Progress (${inProgressCount})` },
              { id: 'RESOLVED', label: `Resolved (${resolvedCount})` },
              ...(rejectedCount > 0 ? [{ id: 'REJECTED', label: `Rejected (${rejectedCount})` }] : []),
            ].map((tab) => (
              <Button
                key={tab.id}
                variant={statusFilter === tab.id ? 'primary' : 'outline'}
                size="sm"
                onClick={() => setStatusFilter(tab.id)}
              >
                {tab.label}
              </Button>
            ))}
          </div>
        </div>

        {filteredGrievances.length === 0 ? (
          <div className="text-center py-10 px-4 text-slate-500 dark:text-slate-400">
            <p className="text-sm mb-4">
              {totalCount === 0
                ? 'You have not submitted any complaints yet. Start with the voice assistant to register your first grievance.'
                : 'No complaints match the selected status filter.'}
            </p>
            {totalCount === 0 && (
              <Link to="/citizen/report">
                <Button variant="primary" size="sm" icon={PlusCircle}>
                  Submit First Complaint
                </Button>
              </Link>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            {filteredGrievances.map((item) => {
              const complaintKey = item.id || item.grievanceId;
              const priorityLabel = item.priorityLevel || item.priority || 'STANDARD';
              const severityLabel = item.aiSeverity || item.severity || 'MEDIUM';

              return (
                <div
                  key={complaintKey}
                  className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 hover:bg-slate-100/80 hover:border-slate-300 dark:border-white/[0.06] dark:bg-slate-900/40 dark:hover:bg-slate-800/40 dark:hover:border-slate-700/80 transition-all flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  <div className="space-y-1.5 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-mono font-bold text-emerald-700 dark:text-emerald-400">
                        {item.grievanceId || item.id}
                      </span>
                      <StatusBadge status={item.status} />
                      <SeverityBadge severity={severityLabel} />
                      <span className="badge badge-neutral" style={{ fontSize: '0.7rem' }}>
                        Priority: {priorityLabel}
                      </span>
                    </div>

                    <h4 className="font-semibold text-sm text-slate-900 dark:text-slate-100">
                      {item.title}
                    </h4>

                    {item.description && (
                      <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2">
                        {item.description}
                      </p>
                    )}

                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400 pt-1">
                      <span className="inline-flex items-center gap-1">
                        <Building2 size={12} />
                        <strong>Dept:</strong> {item.departmentName || item.department || item.departmentId || 'Pending Routing'}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <CalendarClock size={12} />
                        <strong>Submitted:</strong> {formatDateTime(item.createdAt)}
                      </span>
                      {item.responseSlaDue && (
                        <span className="inline-flex items-center gap-1">
                          <Clock size={12} />
                          <strong>Response SLA:</strong> {formatDateTime(item.responseSlaDue)}
                        </span>
                      )}
                      {item.resolutionSlaDue && (
                        <span className="inline-flex items-center gap-1">
                          <Clock size={12} />
                          <strong>Resolution SLA:</strong> {formatDateTime(item.resolutionSlaDue)}
                        </span>
                      )}
                    </div>
                  </div>

                  <Link to={`/citizen/grievance/${complaintKey}`} className="flex-shrink-0 self-start lg:self-center">
                    <Button variant="outline" size="sm" icon={Eye}>
                      View Details
                    </Button>
                  </Link>
                </div>
              );
            })}
          </div>
        )}
      </Card>
    </div>
  );
};

export default CitizenDashboard;
