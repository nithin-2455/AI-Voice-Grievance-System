import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Card } from '../../components/common/Card';
import { StatusBadge, SeverityBadge } from '../../components/common/Badge';
import { Button } from '../../components/common/Button';
import { LoadingSpinner } from '../../components/common/LoadingSpinner';
import { grievanceService } from '../../services/firebase/grievanceService.js';
import { useAuth } from '../../context/AuthContext';
import { Clock, Eye, PlusCircle, Building2, MapPin, AlertCircle, Sparkles } from 'lucide-react';

export const MyGrievancesPage = () => {
  const { currentUser } = useAuth();
  const [grievances, setGrievances] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!currentUser?.uid) {
      setLoading(false);
      return;
    }

    // Subscribe to live Firestore updates for this citizen
    const unsubscribe = grievanceService.subscribeToCitizenGrievances(currentUser.uid, (list) => {
      setGrievances(list);
      setLoading(false);
    });

    return () => {
      if (typeof unsubscribe === 'function') {
        unsubscribe();
      }
    };
  }, [currentUser?.uid]);

  const calculateSlaRemaining = (dueIsoString) => {
    if (!dueIsoString) return 'Active';
    const dueTime = new Date(dueIsoString).getTime();
    const diffHours = (dueTime - Date.now()) / (1000 * 3600);

    if (diffHours <= 0) {
      return 'SLA Overdue (Escalated)';
    }
    if (diffHours < 24) {
      return `${Math.round(diffHours)}h remaining`;
    }
    const days = Math.floor(diffHours / 24);
    const remHours = Math.round(diffHours % 24);
    return `${days}d ${remHours}h remaining`;
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-slate-200 dark:border-white/[0.06]">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100 tracking-tight">My Reported Grievances</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Live status tracking, officer response timestamps, and verified resolution milestones.
          </p>
        </div>
        <Link to="/citizen/report">
          <Button variant="primary" size="sm" icon={PlusCircle}>
            Report New Issue
          </Button>
        </Link>
      </div>

      {loading ? (
        <div className="flex items-center justify-center min-h-[300px]">
          <LoadingSpinner message="Loading your submitted grievances..." />
        </div>
      ) : grievances.length === 0 ? (
        <Card className="text-center py-16 px-6">
          <div className="w-14 h-14 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto mb-4">
            <PlusCircle size={28} />
          </div>
          <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100 mb-1">No Grievances Submitted Yet</h3>
          <p className="text-sm text-slate-600 dark:text-slate-400 mb-6 max-w-md mx-auto leading-relaxed">
            You have not reported any civic issues under this account. Submit a new report to track municipal redressal.
          </p>
          <Link to="/citizen/report">
            <Button variant="primary" icon={PlusCircle}>
              Report Your First Grievance
            </Button>
          </Link>
        </Card>
      ) : (
        <div className="space-y-4">
          {grievances.map((item) => (
            <Card key={item.id || item.grievanceId} hoverable className="transition-all">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="flex-1 space-y-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <StatusBadge status={item.status} />
                    {item.priority && <SeverityBadge severity={item.priority} />}
                    {item.severity && !item.priority && <SeverityBadge severity={item.severity} />}
                    <span className="text-xs font-mono font-bold text-emerald-700 dark:text-emerald-400">
                      {item.grievanceId || item.id}
                    </span>
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      • {new Date(item.createdAt).toLocaleDateString()}
                    </span>
                  </div>

                  <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    {item.title}
                  </h3>

                  <p className="text-sm text-slate-600 dark:text-slate-300 line-clamp-2 leading-relaxed">
                    {item.description}
                  </p>

                  <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-4 flex-wrap pt-1">
                    {item.departmentName && (
                      <span className="flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
                        <Building2 size={13} className="text-slate-400" /> {item.departmentName}
                      </span>
                    )}
                    {item.ward && (
                      <span className="flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
                        <MapPin size={13} className="text-slate-400" /> {item.ward}
                      </span>
                    )}
                    {item.resolutionSlaDue && (
                      <span className="flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400 font-medium">
                        <Clock size={13} /> SLA: <strong>{calculateSlaRemaining(item.resolutionSlaDue)}</strong>
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 self-start lg:self-center flex-shrink-0">
                  <Link to={`/citizen/grievance/${item.id || item.grievanceId}`}>
                    <Button variant="outline" size="sm" icon={Eye}>
                      View Details
                    </Button>
                  </Link>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
};

export default MyGrievancesPage;
