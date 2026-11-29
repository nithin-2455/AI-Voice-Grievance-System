import React, { useState, useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { Card } from '../../components/common/Card';
import { Button } from '../../components/common/Button';
import { StatusBadge, SeverityBadge, UrgencyBadge, PriorityBadge } from '../../components/common/Badge';
import { LoadingSpinner } from '../../components/common/LoadingSpinner';
import { grievanceService } from '../../services/firebase/grievanceService.js';
import { priorityEngine } from '../../services/governance/priorityEngine.js';
import { useAuth } from '../../context/AuthContext';
import { COMPLAINT_STATUS, CATEGORIES } from '../../models/schema.js';
import { Clock, Eye, AlertTriangle, CheckCircle2, ArrowRight, Building2, Shield, HardHat, AlertCircle, Users, FileText, Layers } from 'lucide-react';

export const OfficerDashboard = () => {
  const { currentUser } = useAuth();
  const [grievances, setGrievances] = useState([]);
  const [loading, setLoading] = useState(true);

  const deptId = currentUser?.departmentId || 'roads';
  const departmentInfo = Object.values(CATEGORIES).find((c) => c.id === deptId) || {
    departmentName: 'Roads & Infrastructure',
  };

  useEffect(() => {
    const unsubscribe = grievanceService.subscribeToDepartmentGrievances(deptId, (list) => {
      setGrievances(list);
      setLoading(false);
    });

    return () => {
      if (typeof unsubscribe === 'function') {
        unsubscribe();
      }
    };
  }, [deptId]);

  // Filter for actionable master issues and independent complaints (exclude child duplicates)
  // Matches OfficerInboxPage actionableMasterIssues and avoids displaying repeated child entries
  const actionableGrievances = grievances.filter((g) => !g.isDuplicate);
  const pendingSeen = actionableGrievances.filter((g) => g.status === COMPLAINT_STATUS.SUBMITTED && !g.seenAt).length;
  const inProgress = actionableGrievances.filter((g) => [COMPLAINT_STATUS.SEEN, COMPLAINT_STATUS.VERIFIED, COMPLAINT_STATUS.IN_PROGRESS].includes(g.status)).length;
  const awaitingVerification = actionableGrievances.filter((g) => [COMPLAINT_STATUS.RESOLUTION_SUBMITTED, COMPLAINT_STATUS.COMMUNITY_ACTION_SUBMITTED, COMPLAINT_STATUS.VERIFICATION].includes(g.status)).length;

  const sortedActionable = useMemo(() => {
    return priorityEngine.sortGrievancesByPriority(actionableGrievances);
  }, [actionableGrievances]);

  const urgentQueue = sortedActionable.slice(0, 3);

  return (
    <div className="space-y-6">
      {/* Officer Banner */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-blue-50 via-amber-50/50 to-slate-100 border border-slate-200 dark:from-blue-900/40 dark:via-amber-900/20 dark:to-slate-900/60 dark:border-white/[0.08] p-6 sm:p-8">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/10 border border-amber-500/20 text-amber-700 dark:text-amber-400 text-xs font-semibold uppercase tracking-wider mb-3">
          <HardHat size={13} />
          {departmentInfo.departmentName} Workstation
        </div>
        <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-slate-100 tracking-tight">
          Officer Workstation
        </h1>
        <p className="text-slate-600 dark:text-slate-400 text-sm max-w-2xl mt-1.5 leading-relaxed">
          Assigned Officer: <strong className="text-slate-800 dark:text-slate-200">{currentUser?.displayName}</strong> ({currentUser?.email}) • Active SLA Countdowns & Work Order Queue
        </p>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-12">
          <LoadingSpinner message="Calculating department KPIs..." />
        </div>
      ) : (
        <>
          {/* Real KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Card className="flex flex-col justify-between">
              <div>
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">Pending "Seen"</div>
                <div className="text-3xl font-extrabold text-rose-600 dark:text-rose-400 mt-1">{pendingSeen}</div>
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-3 pt-3 border-t border-slate-200 dark:border-white/[0.06] flex items-center gap-1.5">
                <AlertCircle size={13} className="text-rose-500 dark:text-rose-400" />
                Response SLA actively ticking
              </div>
            </Card>

            <Card className="flex flex-col justify-between">
              <div>
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">In Progress / Active</div>
                <div className="text-3xl font-extrabold text-blue-600 dark:text-blue-400 mt-1">{inProgress}</div>
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-3 pt-3 border-t border-slate-200 dark:border-white/[0.06] flex items-center gap-1.5">
                <Clock size={13} className="text-blue-500 dark:text-blue-400" />
                Active field work orders
              </div>
            </Card>

            <Card className="flex flex-col justify-between">
              <div>
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">Awaiting Verification</div>
                <div className="text-3xl font-extrabold text-amber-600 dark:text-amber-400 mt-1">{awaitingVerification}</div>
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-3 pt-3 border-t border-slate-200 dark:border-white/[0.06] flex items-center gap-1.5">
                <CheckCircle2 size={13} className="text-amber-500 dark:text-amber-400" />
                Resolution SLA counting down
              </div>
            </Card>
          </div>

          {/* Department Priority Grievance Queue */}
          <Card>
            <div className="flex justify-between items-center mb-4 pb-3 border-b border-slate-200 dark:border-white/[0.06]">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">Recent Department Grievances</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">High priority tasks awaiting action in your department</p>
              </div>
              <Link to="/officer/inbox">
                <Button variant="secondary" size="sm">
                  View Full Inbox ({actionableGrievances.length})
                </Button>
              </Link>
            </div>

            {urgentQueue.length === 0 ? (
              <div className="text-center py-8 text-sm text-slate-500 dark:text-slate-400">
                No active issues in your queue.
              </div>
            ) : (
              <div className="space-y-3">
                {urgentQueue.map((item) => (
                  <div
                    key={item.id || item.grievanceId}
                    className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 hover:bg-slate-100/80 hover:border-slate-300 dark:border-white/[0.06] dark:bg-slate-900/40 dark:hover:bg-slate-800/40 dark:hover:border-slate-700/80 transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <StatusBadge status={item.status} />
                        <SeverityBadge severity={item.severity || 'MEDIUM'} />
                        <UrgencyBadge urgency={item.urgency || item.aiUrgency} />
                        <PriorityBadge priority={item.priorityLevel || item.priority} score={item.priorityScore} />
                        <span className="text-xs font-mono font-bold text-blue-600 dark:text-blue-400">
                          {item.grievanceId || item.id}
                        </span>
                        {(item.isMasterIssue || (item.reportCount && item.reportCount > 1)) && (
                          <>
                            <span className="px-2 py-0.5 rounded-full bg-blue-500/10 border border-blue-500/20 text-blue-600 dark:text-blue-400 text-[10px] font-bold inline-flex items-center gap-1">
                              <Layers size={10} /> Master Issue
                            </span>
                            <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-[10px] font-semibold inline-flex items-center gap-1">
                              <FileText size={10} /> {item.reportCount || 1} Reports
                            </span>
                            <span className="px-2 py-0.5 rounded bg-purple-500/10 text-purple-700 dark:text-purple-300 text-[10px] font-semibold inline-flex items-center gap-1">
                              <Users size={10} /> {item.uniqueCitizenCount || item.citizenCount || item.reportCount || 1} Citizens
                            </span>
                          </>
                        )}
                      </div>
                      <h4 className="font-semibold text-sm text-slate-800 dark:text-slate-200">
                        {item.title}
                      </h4>
                      <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-3">
                        <span>{item.ward || item.village || 'Ward'}</span>
                        <span>•</span>
                        <span>{new Date(item.createdAt).toLocaleDateString()}</span>
                      </div>
                    </div>

                    <Link to={`/officer/grievance/${item.id || item.grievanceId}`}>
                      <Button variant="outline" size="sm" icon={Eye}>
                        Review
                      </Button>
                    </Link>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </>
      )}
    </div>
  );
};

export default OfficerDashboard;
