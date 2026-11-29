import React, { useState, useEffect } from 'react';
import { Card } from '../../components/common/Card';
import { Button } from '../../components/common/Button';
import { StatusBadge, SeverityBadge } from '../../components/common/Badge';
import { LoadingSpinner } from '../../components/common/LoadingSpinner';
import { grievanceService } from '../../services/firebase/grievanceService.js';
import { COMPLAINT_STATUS, COMPLAINT_VISIBILITY } from '../../models/schema.js';
import { useAuth } from '../../context/AuthContext';
import { CitizenFeedbackForm } from '../../components/citizen/CitizenFeedbackForm';
import { Search, CheckCircle2, CircleDot, Clock, MapPin, Building2, AlertCircle, Shield } from 'lucide-react';

export const TrackGrievancePage = () => {
  const { currentUser } = useAuth();
  const [queryId, setQueryId] = useState('CP-2026-0002');
  const [grievance, setGrievance] = useState(null);
  const [loading, setLoading] = useState(false);
  const [searchError, setSearchError] = useState('');

  const fetchGrievance = async (idToSearch) => {
    const trimmed = (idToSearch || '').trim().toUpperCase();
    if (!trimmed) {
      setSearchError('Please enter a Grievance Reference ID.');
      return;
    }

    setLoading(true);
    setSearchError('');

    try {
      const record = await grievanceService.getGrievanceById(trimmed);
      if (!record) {
        setSearchError(`No grievance found with Reference ID: ${trimmed}`);
        setGrievance(null);
      } else if (
        record.visibility === COMPLAINT_VISIBILITY.PRIVATE ||
        record.visibility === COMPLAINT_VISIBILITY.SENSITIVE ||
        record.isSensitive
      ) {
        setSearchError(`Grievance #${trimmed} is marked confidential/private and can only be tracked from the authenticated citizen portal.`);
        setGrievance(null);
      } else {
        setGrievance(record);
      }
    } catch (err) {
      setSearchError('Failed to search grievance timeline. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    // Initial fetch for default ID
    fetchGrievance('CP-2026-0002');
  }, []);

  const handleSearch = (e) => {
    e.preventDefault();
    fetchGrievance(queryId);
  };

  // Build dynamic 8-stage lifecycle
  const statusRank = {
    [COMPLAINT_STATUS.SUBMITTED]: 1,
    [COMPLAINT_STATUS.SEEN]: 2,
    [COMPLAINT_STATUS.VERIFIED]: 3,
    [COMPLAINT_STATUS.IN_PROGRESS]: 4,
    [COMPLAINT_STATUS.RESOLUTION_SUBMITTED]: 5,
    [COMPLAINT_STATUS.COMMUNITY_ACTION_SUBMITTED]: 5,
    [COMPLAINT_STATUS.VERIFICATION]: 6,
    [COMPLAINT_STATUS.VERIFIED_RESOLVED]: 7,
    [COMPLAINT_STATUS.CLOSED]: 8,
  };

  const currentRank = grievance ? statusRank[grievance.status] || 1 : 1;

  const stages = grievance
    ? [
        {
          label: 'Submitted',
          done: currentRank >= 1,
          time: `Intake recorded on ${new Date(grievance.createdAt).toLocaleString()}`,
        },
        {
          label: 'Seen by Officer',
          done: currentRank >= 2 || Boolean(grievance.seenAt),
          time: grievance.seenAt
            ? `Acknowledged at ${new Date(grievance.seenAt).toLocaleString()}`
            : 'Response SLA actively running',
        },
        {
          label: 'Verified',
          done: currentRank >= 3,
          time: currentRank >= 3 ? 'Legitimacy confirmed by department' : 'Pending verification',
        },
        {
          label: 'In Progress',
          done: currentRank >= 4,
          time: currentRank >= 4 ? 'Field operations active' : 'Pending work crew dispatch',
        },
        {
          label: 'Resolution Submitted',
          done: currentRank >= 5,
          time: currentRank >= 5 ? 'Rectification evidence submitted' : 'Pending field proof',
        },
        {
          label: 'Under Verification',
          done: currentRank >= 6,
          time: currentRank >= 6 ? 'Supervisor resolution audit' : 'Resolution SLA active',
        },
        {
          label: 'Verified Resolved',
          done: currentRank >= 7,
          time: currentRank >= 7 ? 'Dual-evidence verified by supervisor' : 'Pending resolution sign-off',
        },
        {
          label: 'Closed',
          done: currentRank >= 8,
          time: currentRank >= 8 ? 'Officially closed in municipal registry' : 'Pending final closure',
        },
      ]
    : [];

  return (
    <div className="max-w-4xl mx-auto px-4 py-8 space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-slate-100 tracking-tight">Track Grievance Lifecycle</h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
          Public transparency tracker • Monitor the complete 8-stage redressal lifecycle with real-time timestamps.
        </p>
      </div>

      {/* Reference Search Card */}
      <Card>
        <form onSubmit={handleSearch} className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" size={18} />
            <input
              type="text"
              value={queryId}
              onChange={(e) => setQueryId(e.target.value)}
              placeholder="e.g. CP-2026-0002"
              className="w-full pl-10 pr-4 py-2.5 bg-white border border-slate-200 text-slate-900 placeholder-slate-400 dark:bg-[#111C30] dark:border-[#202F46] dark:text-[#F1F5F9] dark:placeholder-slate-500 rounded-lg font-mono text-sm focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
            />
          </div>
          <Button type="submit" variant="primary" disabled={loading} icon={Search}>
            {loading ? 'Searching...' : 'Track Issue'}
          </Button>
        </form>

        {searchError && (
          <div className="mt-4 p-3 rounded-lg bg-rose-500/10 border border-rose-500/20 text-rose-600 dark:text-rose-400 text-xs flex items-center gap-2">
            <AlertCircle size={15} className="flex-shrink-0" />
            <span>{searchError}</span>
          </div>
        )}
      </Card>

      {loading && (
        <div className="flex items-center justify-center py-12">
          <LoadingSpinner message="Retrieving grievance timeline..." />
        </div>
      )}

      {/* Grievance Record & Timeline */}
      {grievance && !loading && (
        <div className="space-y-6">
          <Card>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-white/[0.06]">
              <div className="space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-sm font-mono font-bold text-blue-600 dark:text-blue-400">{grievance.grievanceId || grievance.id}</span>
                  <StatusBadge status={grievance.status} />
                  {grievance.priority && <SeverityBadge severity={grievance.priority} />}
                  {grievance.severity && !grievance.priority && <SeverityBadge severity={grievance.severity} />}
                </div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-[#F1F5F9]">{grievance.title}</h2>
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 text-left sm:text-right">
                <div>Intake Date: {new Date(grievance.createdAt).toLocaleDateString()}</div>
                <div className="text-blue-600 dark:text-blue-400 font-medium">Department: {grievance.departmentName || grievance.department}</div>
              </div>
            </div>

            <p className="text-sm text-slate-700 dark:text-slate-300 my-4 leading-relaxed">{grievance.description}</p>

            <div className="flex flex-wrap gap-4 text-xs text-slate-500 dark:text-slate-400 pt-3 border-t border-slate-200 dark:border-white/[0.06]">
              <span className="flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
                <MapPin size={14} className="text-slate-400" />
                {grievance.village ? `${grievance.village}, ${grievance.district}` : grievance.ward || 'Municipal Ward'}
              </span>
              <span className="flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
                <Building2 size={14} className="text-slate-400" />
                {grievance.departmentName || grievance.department || 'General Municipal'}
              </span>
              {grievance.resolutionSlaHours && (
                <span className="flex items-center gap-1.5 text-blue-600 dark:text-blue-400 font-medium">
                  <Clock size={14} />
                  Target SLA: {grievance.resolutionSlaHours}h
                </span>
              )}
            </div>
          </Card>

          {/* 8-Stage Visual Timeline */}
          <Card>
            <h3 className="text-base font-bold text-slate-900 dark:text-[#F1F5F9] mb-6">8-Stage Municipal Lifecycle Progression</h3>

            <div className="relative pl-6 sm:pl-8 space-y-8 before:absolute before:left-2.5 sm:before:left-3.5 before:top-2 before:bottom-2 before:w-0.5 before:bg-slate-200 dark:before:bg-slate-800">
              {stages.map((stage, idx) => {
                const isCurrent = stage.done && (!stages[idx + 1] || !stages[idx + 1].done);
                return (
                  <div key={stage.label} className="relative flex items-start gap-4">
                    <div
                      className={`absolute -left-6 sm:-left-8 w-5 sm:w-7 h-5 sm:h-7 rounded-full flex items-center justify-center border-2 transition-all ${
                        stage.done
                          ? 'bg-emerald-500/20 border-emerald-500 text-emerald-500 dark:text-emerald-400'
                          : 'bg-slate-100 border-slate-300 text-slate-400 dark:bg-[#111C30] dark:border-slate-700 dark:text-slate-500'
                      } ${isCurrent ? 'ring-4 ring-emerald-500/20' : ''}`}
                    >
                      {stage.done ? <CheckCircle2 size={14} /> : <CircleDot size={12} />}
                    </div>

                    <div className="flex-1">
                      <div className="flex items-center gap-2">
                        <span className={`text-sm font-semibold ${stage.done ? 'text-slate-900 dark:text-slate-100' : 'text-slate-500 dark:text-slate-400'}`}>
                          {stage.label}
                        </span>
                        {isCurrent && (
                          <span className="px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200 dark:bg-blue-500/15 dark:border-blue-500/25 dark:text-blue-400 text-[10px] font-bold uppercase tracking-wider">
                            Active
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">{stage.time}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </Card>

          {/* Citizen Feedback Component */}
          {grievance.status === COMPLAINT_STATUS.CLOSED && (
            <CitizenFeedbackForm
              grievance={grievance}
              currentUser={currentUser}
              onFeedbackSubmitted={(savedFeedback) => {
                setGrievance((prev) => ({
                  ...prev,
                  hasFeedback: true,
                  feedbackId: savedFeedback.id,
                }));
              }}
            />
          )}
        </div>
      )}
    </div>
  );
};

export default TrackGrievancePage;
