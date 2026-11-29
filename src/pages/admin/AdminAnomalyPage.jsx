import React, { useState, useEffect } from 'react';
import { Card } from '../../components/common/Card';
import { Button } from '../../components/common/Button';
import { LoadingSpinner } from '../../components/common/LoadingSpinner';
import { anomalyDetectionService } from '../../services/ai/anomalyDetectionService.js';
import { grievanceService } from '../../services/firebase/grievanceService.js';
import { useAuth } from '../../context/AuthContext';
import { getDistricts, getVillagesForDistrict } from '../../models/locationMaster.js';
import {
  ShieldAlert,
  AlertTriangle,
  TrendingUp,
  BarChart2,
  Filter,
  CheckCircle2,
  Info,
  Sparkles,
  Clock,
  Building2,
  Search,
  Eye,
  RefreshCw,
  FileSearch,
  Layers,
  X,
  MapPin,
} from 'lucide-react';

export const AdminAnomalyPage = () => {
  const { currentUser } = useAuth();

  const [loading, setLoading] = useState(true);
  const [anomalies, setAnomalies] = useState([]);
  const [summary, setSummary] = useState({
    totalAnalyzed: 0,
    anomaliesDetected: 0,
    highRiskCount: 0,
    reviewedCount: 0,
    anomalyRate: '0.0%',
  });

  // Filter States
  const [filterDepartment, setFilterDepartment] = useState('ALL');
  const [filterDistrict, setFilterDistrict] = useState('ALL');
  const [filterVillage, setFilterVillage] = useState('ALL');
  const [filterLevel, setFilterLevel] = useState('ALL');
  const [filterType, setFilterType] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  const districts = getDistricts();
  const availableVillages = filterDistrict !== 'ALL' ? getVillagesForDistrict(filterDistrict) : [];

  const handleDistrictChange = (d) => {
    setFilterDistrict(d);
    setFilterVillage('ALL');
  };

  // Selected Anomaly Detail Modal State
  const [selectedAnomaly, setSelectedAnomaly] = useState(null);
  const [reviewNote, setReviewNote] = useState('');
  const [reviewStatus, setReviewStatus] = useState('REVIEWED');
  const [toast, setToast] = useState(null);

  // Load operational anomaly windows for analysis
  const fetchAnomalies = async () => {
    setLoading(true);
    try {
      const deptScope = currentUser?.role === 'department_admin' ? currentUser?.departmentId : 'all';
      const realComplaints = await grievanceService.getDepartmentGrievances(deptScope);
      const windows = anomalyDetectionService.aggregateGrievancesToWindows(realComplaints);

      if (windows.length === 0) {
        setAnomalies([]);
        setSummary({
          totalAnalyzed: 0,
          anomaliesDetected: 0,
          highRiskCount: 0,
          reviewedCount: 0,
          anomalyRate: '0.0%',
        });
        return;
      }

      const res = await anomalyDetectionService.analyzeAnomaliesBatch(windows);
      if (res && res.results) {
        setAnomalies(res.results);

        const highCount = res.results.filter((r) => r.anomaly_level === 'HIGH').length;
        setSummary({
          totalAnalyzed: res.total_analyzed,
          anomaliesDetected: res.anomalies_detected,
          highRiskCount: highCount,
          reviewedCount: res.results.filter((r) => r.status && r.status !== 'UNREVIEWED').length,
          anomalyRate: res.total_analyzed > 0 ? `${((res.anomalies_detected / res.total_analyzed) * 100).toFixed(1)}%` : '0.0%',
        });
      }
    } catch (err) {
      console.error('Failed to load anomaly detection data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAnomalies();
  }, [currentUser]);

  const handleReviewSubmit = (e) => {
    e.preventDefault();
    if (!selectedAnomaly) return;

    setAnomalies((prev) =>
      prev.map((item) =>
        item.window_id === selectedAnomaly.window_id
          ? {
              ...item,
              reviewStatus: reviewStatus,
              reviewedBy: currentUser?.displayName || 'Super Admin',
              reviewedAt: new Date().toISOString(),
              reviewNote: reviewNote.trim(),
            }
          : item
      )
    );

    setToast({
      type: 'success',
      message: `Operational anomaly ${selectedAnomaly.window_id} marked as ${reviewStatus.replace('_', ' ')}.`,
    });
    setSelectedAnomaly(null);
    setReviewNote('');
  };

  // Department RBAC Filter
  const userDept = currentUser?.departmentId ? `DEPT_${currentUser.departmentId.toUpperCase()}` : null;
  const isSuperAdmin = currentUser?.role === 'super_admin';

  const filteredAnomalies = anomalies.filter((item) => {
    if (!isSuperAdmin && userDept && item.department_code !== userDept) {
      return false;
    }
    if (filterDepartment !== 'ALL' && item.department_code !== filterDepartment) {
      return false;
    }
    if (filterDistrict !== 'ALL' && item.district !== filterDistrict) {
      return false;
    }
    if (filterVillage !== 'ALL' && item.village !== filterVillage) {
      return false;
    }
    if (filterLevel !== 'ALL' && item.anomaly_level !== filterLevel) {
      return false;
    }
    if (filterType !== 'ALL' && item.anomaly_type !== filterType) {
      return false;
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matchId = item.window_id.toLowerCase().includes(q);
      const matchDept = item.department_code.toLowerCase().includes(q);
      const matchType = item.anomaly_type ? item.anomaly_type.toLowerCase().includes(q) : false;
      const matchDistrict = item.district ? item.district.toLowerCase().includes(q) : false;
      const matchVillage = item.village ? item.village.toLowerCase().includes(q) : false;
      if (!matchId && !matchDept && !matchType && !matchDistrict && !matchVillage) return false;
    }
    return true;
  });

  if (loading) {
    return <LoadingSpinner message="Analyzing operational grievance anomaly patterns..." />;
  }

  return (
    <div style={{ maxWidth: '1200px', margin: '0 auto' }}>
      {/* Page Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h1 style={{ fontSize: '1.75rem', fontWeight: 800, color: 'var(--slate-900)', display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            <ShieldAlert size={28} style={{ color: 'var(--primary-600)' }} /> AI Anomaly & Pattern Detection
          </h1>
          <p style={{ color: 'var(--slate-600)', fontSize: '0.9rem', marginTop: '0.25rem' }}>
            Unsupervised Isolation Forest monitoring of operational complaint spikes, spatial clusters, and volume deviations.
          </p>
        </div>

        <Button variant="outline" onClick={fetchAnomalies} style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
          <RefreshCw size={16} /> Re-analyze Operational Windows
        </Button>
      </div>

      {/* Toast Notification */}
      {toast && (
        <div
          style={{
            padding: '0.875rem 1.25rem',
            background: 'var(--success-bg)',
            border: '1px solid var(--success-border)',
            borderRadius: 'var(--radius-md)',
            color: 'var(--success-text)',
            fontSize: '0.875rem',
            marginBottom: '1.25rem',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <span>{toast.message}</span>
          <button onClick={() => setToast(null)} style={{ background: 'transparent', border: 'none', cursor: 'pointer', fontWeight: 700, color: 'inherit' }}>
            ✕
          </button>
        </div>
      )}

      {/* Metric Cards Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1.25rem', marginBottom: '1.75rem' }}>
        <Card style={{ padding: '1.25rem' }}>
          <div style={{ fontSize: '0.8rem', color: 'var(--slate-500)', fontWeight: 600, textTransform: 'uppercase' }}>Operational Windows</div>
          <div style={{ fontSize: '1.85rem', fontWeight: 800, color: 'var(--slate-900)', margin: '0.35rem 0' }}>{summary.totalAnalyzed}</div>
          <div style={{ fontSize: '0.785rem', color: 'var(--slate-600)' }}>Aggregated operational time slots</div>
        </Card>

        <Card style={{ padding: '1.25rem' }}>
          <div style={{ fontSize: '0.8rem', color: 'var(--slate-500)', fontWeight: 600, textTransform: 'uppercase' }}>Anomalous Patterns</div>
          <div style={{ fontSize: '1.85rem', fontWeight: 800, color: 'var(--warning-text)', margin: '0.35rem 0' }}>{summary.anomaliesDetected}</div>
          <div style={{ fontSize: '0.785rem', color: 'var(--slate-600)' }}>Overall Anomaly Rate: {summary.anomalyRate}</div>
        </Card>

        <Card style={{ padding: '1.25rem' }}>
          <div style={{ fontSize: '0.8rem', color: 'var(--slate-500)', fontWeight: 600, textTransform: 'uppercase' }}>High Deviation Alerts</div>
          <div style={{ fontSize: '1.85rem', fontWeight: 800, color: 'var(--danger-solid)', margin: '0.35rem 0' }}>{summary.highRiskCount}</div>
          <div style={{ fontSize: '0.785rem', color: 'var(--slate-600)' }}>Require priority admin review</div>
        </Card>

        <Card style={{ padding: '1.25rem' }}>
          <div style={{ fontSize: '0.8rem', color: 'var(--slate-500)', fontWeight: 600, textTransform: 'uppercase' }}>Admin Reviews</div>
          <div style={{ fontSize: '1.85rem', fontWeight: 800, color: 'var(--success-text)', margin: '0.35rem 0' }}>{summary.reviewedCount}</div>
          <div style={{ fontSize: '0.785rem', color: 'var(--slate-600)' }}>Human verified & annotated</div>
        </Card>
      </div>

      {/* Filter Controls Bar */}
      <Card style={{ marginBottom: '1.5rem', padding: '1.25rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
          <div style={{ flex: 1, minWidth: '220px', position: 'relative' }}>
            <Search size={16} style={{ position: 'absolute', left: '0.75rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--slate-400)' }} />
            <input
              type="text"
              className="form-control"
              placeholder="Search window ID, department, or pattern..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              style={{ paddingLeft: '2.25rem', width: '100%' }}
            />
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <span style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--slate-700)' }}>Dept:</span>
            <select className="form-select" value={filterDepartment} onChange={(e) => setFilterDepartment(e.target.value)}>
              <option value="ALL">All Departments</option>
              <option value="DEPT_ROADS">Roads</option>
              <option value="DEPT_DRAINAGE">Drainage</option>
              <option value="DEPT_SANITATION">Sanitation</option>
              <option value="DEPT_WATER">Water</option>
              <option value="DEPT_ELECTRICITY">Electricity</option>
              <option value="DEPT_WORKS">Works</option>
              <option value="DEPT_GENERAL">General</option>
            </select>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <span style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--slate-700)' }}>District:</span>
            <select className="form-select" value={filterDistrict} onChange={(e) => handleDistrictChange(e.target.value)}>
              <option value="ALL">All Districts</option>
              {districts.map((d) => {
                const name = typeof d === 'string' ? d : d.name;
                return <option key={name} value={name}>{name}</option>;
              })}
            </select>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <span style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--slate-700)' }}>Village:</span>
            <select
              className="form-select"
              value={filterVillage}
              onChange={(e) => setFilterVillage(e.target.value)}
              disabled={filterDistrict === 'ALL'}
            >
              <option value="ALL">{filterDistrict === 'ALL' ? 'All Villages' : `All in ${filterDistrict}`}</option>
              {availableVillages.map((v) => (
                <option key={v} value={v}>{v}</option>
              ))}
            </select>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <span style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--slate-700)' }}>Anomaly Level:</span>
            <select className="form-select" value={filterLevel} onChange={(e) => setFilterLevel(e.target.value)}>
              <option value="ALL">All Levels</option>
              <option value="HIGH">HIGH (Score &ge; 0.75)</option>
              <option value="MEDIUM">MEDIUM (0.50 &ndash; 0.74)</option>
              <option value="LOW">LOW (&lt; 0.50)</option>
            </select>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <span style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--slate-700)' }}>Pattern:</span>
            <select className="form-select" value={filterType} onChange={(e) => setFilterType(e.target.value)}>
              <option value="ALL">All Patterns</option>
              <option value="VOLUME_SPIKE">Volume Spike</option>
              <option value="DUPLICATE_CONCENTRATION">Duplicate Concentration</option>
              <option value="GEOGRAPHIC_SPIKE">Geographic Concentration</option>
              <option value="SEVERITY_SPIKE">Severity Spike</option>
              <option value="SLA_RISK_SPIKE">SLA Risk Concentration</option>
              <option value="MULTIVARIATE_ANOMALY">Multivariate Anomaly</option>
            </select>
          </div>
        </div>
      </Card>

      {/* Operational Anomalies Table */}
      <Card style={{ padding: 0, overflow: 'hidden' }}>
        <div style={{ padding: '1.25rem 1.5rem', borderBottom: '1px solid var(--slate-200)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h3 style={{ fontSize: '1.1rem', fontWeight: 700, margin: 0 }}>Analyzed Operational Windows ({filteredAnomalies.length})</h3>
          <span style={{ fontSize: '0.785rem', color: 'var(--slate-500)' }}>Unsupervised Isolation Forest Analysis</span>
        </div>

        <div className="table-responsive" style={{ overflowX: 'auto', WebkitOverflowScrolling: 'touch', width: '100%', margin: 0, border: 'none', borderRadius: 0, boxShadow: 'none' }}>
          <table style={{ width: '100%', minWidth: '980px', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.875rem' }}>
            <thead>
              <tr style={{ background: 'var(--slate-50)', borderBottom: '1px solid var(--slate-200)', color: 'var(--slate-600)', textTransform: 'uppercase', fontSize: '0.75rem' }}>
                <th style={{ padding: '0.875rem 1.25rem', minWidth: '120px' }}>Window ID</th>
                <th style={{ padding: '0.875rem 1rem', minWidth: '130px' }}>Location</th>
                <th style={{ padding: '0.875rem 1rem', minWidth: '110px' }}>Date / Slot</th>
                <th style={{ padding: '0.875rem 1rem', minWidth: '110px' }}>Department</th>
                <th style={{ padding: '0.875rem 1rem', minWidth: '120px' }}>Volume</th>
                <th style={{ padding: '0.875rem 1rem', minWidth: '95px' }}>Dup Ratio</th>
                <th style={{ padding: '0.875rem 1rem', minWidth: '90px' }}>Score</th>
                <th style={{ padding: '0.875rem 1rem', minWidth: '95px' }}>Level</th>
                <th style={{ padding: '0.875rem 1rem', minWidth: '150px' }}>Pattern Type</th>
                <th style={{ padding: '0.875rem 1.25rem', minWidth: '100px', textAlign: 'right' }}>Action</th>
              </tr>
            </thead>
            <tbody>
              {filteredAnomalies.length === 0 ? (
                <tr>
                  <td colSpan="10" style={{ padding: '2rem', textAlign: 'center', color: 'var(--slate-500)' }}>
                    No operational anomaly records matched the active filter criteria.
                  </td>
                </tr>
              ) : (
                filteredAnomalies.map((item) => (
                  <tr key={item.window_id} style={{ borderBottom: '1px solid var(--slate-150)', background: item.anomaly_level === 'HIGH' ? 'rgba(239,68,68,0.03)' : 'transparent' }}>
                    <td style={{ padding: '0.875rem 1.25rem', fontWeight: 700, color: 'var(--primary-700)' }}>{item.window_id}</td>
                    <td style={{ padding: '0.875rem 1rem' }}>
                      <div className="cell-stacked">
                        <span className="cell-primary">{item.district || 'Salem'}</span>
                        <span className="cell-secondary">{item.village || 'Attur'}</span>
                      </div>
                    </td>
                    <td style={{ padding: '0.875rem 1rem' }}>
                      <div className="cell-stacked">
                        <span className="cell-primary">{item.date}</span>
                        <span className="cell-secondary">{item.time_slot ? item.time_slot.replace(/_/g, ' ') : 'N/A'}</span>
                      </div>
                    </td>
                    <td style={{ padding: '0.875rem 1rem', fontWeight: 600 }}>{item.department_code.replace('DEPT_', '')}</td>
                    <td style={{ padding: '0.875rem 1rem', minWidth: '120px' }}>
                      <div className="cell-stacked">
                        <span className="cell-primary">{item.raw_report_count} reports</span>
                        <span className="cell-secondary">{item.master_issue_count} master</span>
                      </div>
                    </td>
                    <td style={{ padding: '0.875rem 1rem' }}>{(item.duplicate_ratio * 100).toFixed(0)}%</td>
                    <td style={{ padding: '0.875rem 1rem', fontWeight: 700 }}>{item.anomaly_score.toFixed(4)}</td>
                    <td style={{ padding: '0.875rem 1rem' }}>
                      <span
                        style={{
                          display: 'inline-block',
                          padding: '0.2rem 0.55rem',
                          borderRadius: 'var(--radius-sm)',
                          fontSize: '0.75rem',
                          fontWeight: 700,
                          background: item.anomaly_level === 'HIGH' ? 'var(--danger-bg)' : item.anomaly_level === 'MEDIUM' ? 'var(--warning-bg)' : 'var(--slate-100)',
                          color: item.anomaly_level === 'HIGH' ? 'var(--danger-text)' : item.anomaly_level === 'MEDIUM' ? 'var(--warning-text)' : 'var(--slate-700)',
                          border: `1px solid ${item.anomaly_level === 'HIGH' ? 'var(--danger-border)' : item.anomaly_level === 'MEDIUM' ? 'var(--warning-border)' : 'var(--slate-200)'}`,
                        }}
                      >
                        {item.anomaly_level}
                      </span>
                    </td>
                    <td style={{ padding: '0.875rem 1rem', fontSize: '0.8rem', color: 'var(--slate-700)' }}>{item.anomaly_type.replace(/_/g, ' ')}</td>
                    <td style={{ padding: '0.875rem 1.25rem', textAlign: 'right' }}>
                      <Button variant="outline" size="sm" onClick={() => setSelectedAnomaly(item)}>
                        <Eye size={14} style={{ marginRight: '4px' }} /> Review
                      </Button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Review Modal */}
      {selectedAnomaly && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: '1.5rem' }}>
          <div style={{ background: 'var(--surface-card, #ffffff)', color: 'var(--color-text, #0F172A)', border: '1px solid var(--border-color, #CBD5E1)', borderRadius: 'var(--radius-lg)', maxWidth: '640px', width: '100%', padding: '1.75rem', boxShadow: 'var(--shadow-xl)', maxHeight: '90vh', overflowY: 'auto' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '1rem' }}>
              <div>
                <h2 style={{ fontSize: '1.35rem', fontWeight: 800, margin: 0, color: 'var(--color-text, #0F172A)' }}>Operational Anomaly Review • {selectedAnomaly.window_id}</h2>
                <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary, #64748B)' }}>
                  {selectedAnomaly.date} &bull; {selectedAnomaly.department_code.replace('DEPT_', '')} &bull; {selectedAnomaly.district || 'Salem'} ({selectedAnomaly.village || 'Attur'})
                </span>
              </div>
              <button onClick={() => setSelectedAnomaly(null)} style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: 'var(--text-muted, #94A3B8)' }}>
                <X size={20} />
              </button>
            </div>

            {/* Early Warning Notice */}
            <div style={{ padding: '0.75rem 1rem', background: 'var(--color-active-bg, #eff6ff)', border: '1px solid var(--color-badge-border, #bfdbfe)', borderRadius: 'var(--radius-md)', marginBottom: '1rem', display: 'flex', alignItems: 'flex-start', gap: '0.6rem', fontSize: '0.825rem', color: 'var(--color-primary, #1e40af)', lineHeight: 1.45 }}>
              <Info size={18} style={{ flexShrink: 0, marginTop: '2px' }} />
              <div>
                <strong>Administrative Early-Warning Signal:</strong> An anomaly is an automated statistical indicator to guide administrative investigation. It does <em>not</em> represent proof of fraud or wrongdoing.
              </div>
            </div>

            <div style={{ padding: '1rem', background: 'var(--color-surface-soft, var(--slate-50))', border: '1px solid var(--border-color, #CBD5E1)', borderRadius: 'var(--radius-md)', marginBottom: '1.25rem', color: 'var(--color-text, #0F172A)' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem', fontSize: '0.85rem', marginBottom: '0.75rem' }}>
                <div><strong>District:</strong> {selectedAnomaly.district || 'Salem'}</div>
                <div><strong>Village:</strong> {selectedAnomaly.village || 'Attur'}</div>
                <div><strong>Department:</strong> {selectedAnomaly.department_code.replace('DEPT_', '')}</div>
                <div><strong>Status:</strong> {selectedAnomaly.anomaly_level === 'HIGH' ? 'High Deviation' : selectedAnomaly.anomaly_level === 'MEDIUM' ? 'Moderate Deviation' : 'Normal / Low Deviation'}</div>
                <div><strong>Reports:</strong> {selectedAnomaly.raw_report_count}</div>
                <div><strong>Master Issues:</strong> {selectedAnomaly.master_issue_count}</div>
                <div><strong>Duplicate Ratio:</strong> {(selectedAnomaly.duplicate_ratio * 100).toFixed(0)}%</div>
                <div><strong>Anomaly Score:</strong> {selectedAnomaly.anomaly_score}</div>
                <div><strong>Pattern Type:</strong> {selectedAnomaly.anomaly_type}</div>
                <div><strong>Anomaly Level:</strong> {selectedAnomaly.anomaly_level}</div>
              </div>

              <strong style={{ fontSize: '0.85rem', color: 'var(--color-text, var(--slate-800))', display: 'block', marginBottom: '0.4rem' }}>
                Contributing Indicators (vs Historical Baseline):
              </strong>
              <ul style={{ margin: 0, paddingLeft: '1.25rem', fontSize: '0.825rem', color: 'var(--text-secondary, var(--slate-700))', lineHeight: '1.45' }}>
                {selectedAnomaly.contributing_indicators?.map((ind, i) => (
                  <li key={i}>{ind}</li>
                ))}
              </ul>
            </div>

            <form onSubmit={handleReviewSubmit}>
              <div className="form-group" style={{ marginBottom: '1rem' }}>
                <label className="form-label">Admin Determination *</label>
                <select className="form-select" value={reviewStatus} onChange={(e) => setReviewStatus(e.target.value)}>
                  <option value="REVIEWED">REVIEWED (Acknowledged)</option>
                  <option value="EXPLAINED">EXPLAINED (Natural Event e.g. Weather / Monsoon)</option>
                  <option value="LEGITIMATE_EVENT">LEGITIMATE_EVENT (Confirmed Emergency / Campaign)</option>
                  <option value="NEEDS_INVESTIGATION">NEEDS_INVESTIGATION (Flagged for Field Audit)</option>
                </select>
              </div>

              <div className="form-group" style={{ marginBottom: '1.5rem' }}>
                <label className="form-label">Administrative Review Notes</label>
                <textarea
                  className="form-control"
                  rows="3"
                  placeholder="Record operational rationale, inspection results, or explanatory notes..."
                  value={reviewNote}
                  onChange={(e) => setReviewNote(e.target.value)}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
                <Button type="button" variant="outline" onClick={() => setSelectedAnomaly(null)}>
                  Cancel
                </Button>
                <Button type="submit" variant="primary">
                  Save Admin Determination
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminAnomalyPage;
