import React, { useState, useEffect, useMemo } from 'react';
import { Card } from '../../components/common/Card';
import { Button } from '../../components/common/Button';
import { StatusBadge, SeverityBadge } from '../../components/common/Badge';
import { LoadingSpinner } from '../../components/common/LoadingSpinner';
import { SecureEvidenceImage } from '../../components/common/SecureEvidenceImage';
import { grievanceService } from '../../services/firebase/grievanceService.js';
import { slaEngine } from '../../services/governance/slaEngine.js';
import { getDistricts, getVillagesForDistrict, formatLocation } from '../../models/locationMaster.js';
import { useAuth } from '../../context/AuthContext';
import { CATEGORIES, COMPLAINT_STATUS, REWORK_REASONS } from '../../models/schema.js';
import {
  CheckCircle2,
  RotateCcw,
  Clock,
  Building2,
  MapPin,
  AlertTriangle,
  Search,
  Maximize2,
  X,
  ShieldAlert,
  Archive,
  FolderCheck,
  Lock,
  CheckSquare,
  Eye,
  RefreshCw,
  FileCheck2,
} from 'lucide-react';
import { ComplaintTranslationPanel } from '../../components/common/ComplaintTranslationPanel';

export const VerificationQueuePage = () => {
  const { currentUser, isSuperAdmin } = useAuth();

  // Primary State
  const [queue, setQueue] = useState([]);
  const [stats, setStats] = useState({
    pendingCount: 0,
    highPriorityCount: 0,
    highSlaRiskCount: 0,
    reworkCount: 0,
    verifiedCount: 0,
    closedCount: 0,
    totalDepartmentComplaints: 0,
  });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [toast, setToast] = useState(null);

  // Filters State
  const [activeTab, setActiveTab] = useState('pending'); // 'pending' | 'high_risk' | 'rework' | 'ready_for_closure' | 'closed' | 'all'
  const [selectedDistrict, setSelectedDistrict] = useState('all');
  const [selectedVillage, setSelectedVillage] = useState('all');
  const [selectedPriority, setSelectedPriority] = useState('all');
  const [selectedSlaRisk, setSelectedSlaRisk] = useState('all');
  const [selectedDept, setSelectedDept] = useState('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [sortBy, setSortBy] = useState('urgency'); // 'urgency' | 'sla_risk' | 'priority' | 'deadline' | 'newest' | 'oldest'

  // Pagination State
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);

  // Detail Modal & Action States
  const [selectedItem, setSelectedItem] = useState(null);
  const [selectedAttemptIndex, setSelectedAttemptIndex] = useState(null);
  const [verifyModal, setVerifyModal] = useState(null);
  const [verificationNote, setVerificationNote] = useState('');
  const [reworkModal, setReworkModal] = useState(null);
  const [reworkCategory, setReworkCategory] = useState(REWORK_REASONS[0]);
  const [reworkDetails, setReworkDetails] = useState('');
  const [closeModal, setCloseModal] = useState(null);
  const [closureRemarks, setClosureRemarks] = useState('');
  const [actionProcessing, setActionProcessing] = useState(false);
  const [activeImageModal, setActiveImageModal] = useState(null);

  // Dynamic District / Village Options from centralized locationMaster
  const districtList = useMemo(() => getDistricts(), []);
  const villageList = useMemo(() => {
    if (selectedDistrict === 'all') return [];
    return getVillagesForDistrict(selectedDistrict);
  }, [selectedDistrict]);

  // Handle District Change -> Reset dependent Village
  const handleDistrictChange = (e) => {
    setSelectedDistrict(e.target.value);
    setSelectedVillage('all');
    setCurrentPage(1);
  };

  // Load Queue & Statistics
  const loadData = async (isManualRefresh = false) => {
    if (isManualRefresh) setRefreshing(true);
    else setLoading(true);

    try {
      // 1. Fetch live queue items
      const queueFilterParam = activeTab === 'high_risk' ? 'pending' : activeTab;
      const list = await grievanceService.getVerificationQueue(currentUser, {
        statusFilter: queueFilterParam,
        district: selectedDistrict,
        village: selectedVillage,
        priority: selectedPriority,
        slaRisk: activeTab === 'high_risk' ? 'high' : selectedSlaRisk,
        departmentId: selectedDept,
        search: searchTerm,
        sortBy,
      });

      setQueue(list);

      // 2. Fetch live department verification statistics
      const statsResult = await grievanceService.getVerificationStats(currentUser, {
        district: selectedDistrict,
        village: selectedVillage,
        departmentId: selectedDept,
      });
      setStats(statsResult);
    } catch (err) {
      console.error('Error loading verification queue:', err);
      setToast({
        type: 'danger',
        message: err.message || 'Failed to load verification queue.',
      });
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadData();
    setCurrentPage(1);
  }, [
    currentUser,
    activeTab,
    selectedDistrict,
    selectedVillage,
    selectedPriority,
    selectedSlaRisk,
    selectedDept,
    sortBy,
  ]);

  // Handle Search Input Debounce / Trigger
  useEffect(() => {
    const handler = setTimeout(() => {
      loadData();
      setCurrentPage(1);
    }, 250);
    return () => clearTimeout(handler);
  }, [searchTerm]);

  // Action: Verify Resolution
  const handleVerifyConfirm = async (e) => {
    e.preventDefault();
    if (!verifyModal || actionProcessing) return;

    setActionProcessing(true);
    try {
      const grievanceId = verifyModal.id || verifyModal.grievanceId;
      await grievanceService.verifyResolution(grievanceId, currentUser, {
        approved: true,
        verificationNote: verificationNote.trim(),
      });

      setToast({
        type: 'success',
        message: `Resolution for Grievance #${grievanceId} officially VERIFIED. Resolution SLA clock halted. The grievance is ready for final administrative closure.`,
      });

      setVerifyModal(null);
      setVerificationNote('');
      if (selectedItem?.id === grievanceId || selectedItem?.grievanceId === grievanceId) {
        setSelectedItem(null);
      }
      await loadData();
    } catch (err) {
      setToast({
        type: 'danger',
        message: err.message || 'Failed to verify resolution.',
      });
    } finally {
      setActionProcessing(false);
    }
  };

  // Action: Request Rework
  const handleReworkConfirm = async (e) => {
    e.preventDefault();
    if (!reworkModal || actionProcessing) return;

    const fullReason = reworkDetails.trim()
      ? `${reworkCategory}: ${reworkDetails.trim()}`
      : reworkCategory;

    setActionProcessing(true);
    try {
      const grievanceId = reworkModal.id || reworkModal.grievanceId;
      await grievanceService.verifyResolution(grievanceId, currentUser, {
        approved: false,
        reworkReason: fullReason,
        rejectionReason: fullReason,
      });

      setToast({
        type: 'warning',
        message: `Resolution rework requested for Grievance #${grievanceId}. The assigned officer has been notified to execute remediation without resetting the original SLA.`,
      });

      setReworkModal(null);
      setReworkDetails('');
      setReworkCategory(REWORK_REASONS[0]);
      if (selectedItem?.id === grievanceId || selectedItem?.grievanceId === grievanceId) {
        setSelectedItem(null);
      }
      await loadData();
    } catch (err) {
      setToast({
        type: 'danger',
        message: err.message || 'Failed to request rework.',
      });
    } finally {
      setActionProcessing(false);
    }
  };

  // Action: Final Closure & Archive
  const handleCloseConfirm = async (e) => {
    e.preventDefault();
    if (!closeModal || actionProcessing) return;

    setActionProcessing(true);
    try {
      const grievanceId = closeModal.id || closeModal.grievanceId;
      await grievanceService.closeGrievance(grievanceId, currentUser, {
        closureRemarks: closureRemarks.trim(),
      });

      setToast({
        type: 'success',
        message: `Grievance #${grievanceId} officially CLOSED & ARCHIVED. Citizen tracking timeline has been finalized.`,
      });

      setCloseModal(null);
      setClosureRemarks('');
      if (selectedItem?.id === grievanceId || selectedItem?.grievanceId === grievanceId) {
        setSelectedItem(null);
      }
      await loadData();
    } catch (err) {
      setToast({
        type: 'danger',
        message: err.message || 'Failed to close grievance.',
      });
    } finally {
      setActionProcessing(false);
    }
  };

  // Open Detail View with safe isolation
  const handleOpenDetail = (item) => {
    setSelectedItem(item);
    // Default to the latest resolution attempt if history exists
    if (item.resolutionAttempts && item.resolutionAttempts.length > 0) {
      setSelectedAttemptIndex(item.resolutionAttempts.length - 1);
    } else {
      setSelectedAttemptIndex(null);
    }
  };

  // Pagination calculation
  const totalPages = Math.ceil(queue.length / pageSize) || 1;
  const paginatedQueue = queue.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  return (
    <div style={{ maxWidth: '1440px', margin: '0 auto', paddingBottom: '2.5rem' }}>
      {/* Top Header & Breadcrumb */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.25rem' }}>
            <span style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--primary-700)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              Quality Assurance & Field Oversight
            </span>
          </div>
          <h1 style={{ fontSize: '1.85rem', fontWeight: 800, color: 'var(--slate-900)', margin: 0 }}>
            Centralized Resolution Verification Command
          </h1>
          <p style={{ color: 'var(--slate-500)', fontSize: '0.9rem', marginTop: '0.35rem', marginBottom: 0 }}>
            One Department Admin oversees all field resolutions across all districts and villages. Perform dual-proof forensic inspection, request corrective rework, or authorize terminal closure.
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <Button
            variant="secondary"
            size="sm"
            icon={RefreshCw}
            loading={refreshing}
            onClick={() => loadData(true)}
          >
            Refresh Queue
          </Button>
        </div>
      </div>

      {/* Dynamic Summary Cards (Section 4) */}
      <div className="verification-kpi-grid">
        {/* Card 1: Pending Verification */}
        <div
          onClick={() => setActiveTab('pending')}
          style={{
            minWidth: 0,
            boxSizing: 'border-box',
            background: activeTab === 'pending' ? 'var(--color-active-bg, var(--primary-50))' : 'var(--surface-card, #ffffff)',
            border: `1.5px solid ${activeTab === 'pending' ? 'var(--color-primary, #3B82F6)' : 'var(--border-color, #CBD5E1)'}`,
            borderRadius: 'var(--radius-lg)',
            padding: '1rem 1.15rem',
            cursor: 'pointer',
            transition: 'all 0.2s ease',
            boxShadow: 'var(--shadow-sm)',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: 'var(--text-secondary, var(--slate-500))', fontSize: '0.8rem', fontWeight: 600, textTransform: 'uppercase' }}>
            <span>Pending Review</span>
            <CheckSquare size={16} style={{ color: 'var(--color-primary, #3B82F6)' }} />
          </div>
          <div style={{ fontSize: '1.85rem', fontWeight: 800, color: 'var(--color-text, var(--slate-900))', marginTop: '0.4rem' }}>
            {stats.pendingCount}
          </div>
          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted, var(--slate-500))', marginTop: '0.2rem' }}>
            Awaiting Admin Verification
          </div>
        </div>

        {/* Card 2: High Priority */}
        <div
          onClick={() => { setActiveTab('pending'); setSelectedPriority('high'); }}
          style={{
            minWidth: 0,
            boxSizing: 'border-box',
            background: 'var(--surface-card, #ffffff)',
            border: '1.5px solid var(--border-color, #CBD5E1)',
            borderRadius: 'var(--radius-lg)',
            padding: '1rem 1.15rem',
            cursor: 'pointer',
            transition: 'all 0.2s ease',
            boxShadow: 'var(--shadow-sm)',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: 'var(--text-secondary, var(--slate-500))', fontSize: '0.8rem', fontWeight: 600, textTransform: 'uppercase' }}>
            <span>High Priority</span>
            <AlertTriangle size={16} style={{ color: 'var(--warning-solid)' }} />
          </div>
          <div style={{ fontSize: '1.85rem', fontWeight: 800, color: 'var(--color-text, var(--slate-900))', marginTop: '0.4rem' }}>
            {stats.highPriorityCount}
          </div>
          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted, var(--slate-500))', marginTop: '0.2rem' }}>
            Score ≥ 70 or Critical Level
          </div>
        </div>

        {/* Card 3: High SLA Risk */}
        <div
          onClick={() => { setActiveTab('high_risk'); }}
          style={{
            minWidth: 0,
            boxSizing: 'border-box',
            background: activeTab === 'high_risk' ? 'var(--danger-bg)' : 'var(--surface-card, #ffffff)',
            border: `1.5px solid ${activeTab === 'high_risk' ? 'var(--danger-solid)' : 'var(--border-color, #CBD5E1)'}`,
            borderRadius: 'var(--radius-lg)',
            padding: '1rem 1.15rem',
            cursor: 'pointer',
            transition: 'all 0.2s ease',
            boxShadow: 'var(--shadow-sm)',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: 'var(--danger-solid)', fontSize: '0.8rem', fontWeight: 700, textTransform: 'uppercase' }}>
            <span>High SLA Risk</span>
            <Clock size={16} style={{ color: 'var(--danger-solid)' }} />
          </div>
          <div style={{ fontSize: '1.85rem', fontWeight: 800, color: 'var(--danger-solid)', marginTop: '0.4rem' }}>
            {stats.highSlaRiskCount}
          </div>
          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted, var(--slate-500))', marginTop: '0.2rem' }}>
            AI Predicted Breach Prob ≥ 65%
          </div>
        </div>

        {/* Card 4: Rework Required */}
        <div
          onClick={() => setActiveTab('rework')}
          style={{
            minWidth: 0,
            boxSizing: 'border-box',
            background: activeTab === 'rework' ? 'var(--warning-bg)' : 'var(--surface-card, #ffffff)',
            border: `1.5px solid ${activeTab === 'rework' ? 'var(--warning-solid)' : 'var(--border-color, #CBD5E1)'}`,
            borderRadius: 'var(--radius-lg)',
            padding: '1rem 1.15rem',
            cursor: 'pointer',
            transition: 'all 0.2s ease',
            boxShadow: 'var(--shadow-sm)',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: 'var(--warning-text)', fontSize: '0.8rem', fontWeight: 700, textTransform: 'uppercase' }}>
            <span>Rework Required</span>
            <RotateCcw size={16} style={{ color: 'var(--warning-solid)' }} />
          </div>
          <div style={{ fontSize: '1.85rem', fontWeight: 800, color: 'var(--warning-text)', marginTop: '0.4rem' }}>
            {stats.reworkCount}
          </div>
          <div style={{ fontSize: '0.75rem', color: 'var(--slate-500)', marginTop: '0.2rem' }}>
            Field Remediation Underway
          </div>
        </div>

        {/* Card 5: Verified (Ready for Closure) */}
        <div
          onClick={() => setActiveTab('ready_for_closure')}
          style={{
            minWidth: 0,
            boxSizing: 'border-box',
            background: activeTab === 'ready_for_closure' ? 'var(--success-bg)' : '#ffffff',
            border: `1.5px solid ${activeTab === 'ready_for_closure' ? 'var(--success-solid)' : 'var(--slate-200)'}`,
            borderRadius: 'var(--radius-lg)',
            padding: '1rem 1.15rem',
            cursor: 'pointer',
            transition: 'all 0.2s ease',
            boxShadow: 'var(--shadow-sm)',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: 'var(--success-text)', fontSize: '0.8rem', fontWeight: 700, textTransform: 'uppercase' }}>
            <span>Verified Ready</span>
            <FileCheck2 size={16} style={{ color: 'var(--success-solid)' }} />
          </div>
          <div style={{ fontSize: '1.85rem', fontWeight: 800, color: 'var(--success-text)', marginTop: '0.4rem' }}>
            {stats.verifiedCount}
          </div>
          <div style={{ fontSize: '0.75rem', color: 'var(--slate-500)', marginTop: '0.2rem' }}>
            Awaiting Admin Closure
          </div>
        </div>

        {/* Card 6: Closed & Archived */}
        <div
          onClick={() => setActiveTab('closed')}
          style={{
            minWidth: 0,
            boxSizing: 'border-box',
            background: activeTab === 'closed' ? 'var(--slate-100)' : '#ffffff',
            border: `1.5px solid ${activeTab === 'closed' ? 'var(--slate-700)' : 'var(--slate-200)'}`,
            borderRadius: 'var(--radius-lg)',
            padding: '1rem 1.15rem',
            cursor: 'pointer',
            transition: 'all 0.2s ease',
            boxShadow: 'var(--shadow-sm)',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: 'var(--slate-600)', fontSize: '0.8rem', fontWeight: 600, textTransform: 'uppercase' }}>
            <span>Closed</span>
            <Lock size={16} style={{ color: 'var(--slate-600)' }} />
          </div>
          <div style={{ fontSize: '1.85rem', fontWeight: 800, color: 'var(--slate-800)', marginTop: '0.4rem' }}>
            {stats.closedCount}
          </div>
          <div style={{ fontSize: '0.75rem', color: 'var(--slate-500)', marginTop: '0.2rem' }}>
            Terminally Resolved & Archived
          </div>
        </div>
      </div>

      {/* Unified Filter Controls Card (Section 5) */}
      <Card style={{ marginBottom: '1.25rem', padding: '1.25rem' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'center', justifyContent: 'space-between' }}>
          {/* Search Input */}
          <div style={{ position: 'relative', flex: '1 1 260px' }}>
            <Search size={16} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--slate-400)' }} />
            <input
              type="text"
              placeholder="Search by ID, title, description, landmark..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="form-input"
              style={{ paddingLeft: '32px', width: '100%' }}
            />
          </div>

          {/* Cascading District Filter */}
          <div style={{ flex: '1 1 150px' }}>
            <select
              value={selectedDistrict}
              onChange={handleDistrictChange}
              className="form-select"
              style={{ width: '100%' }}
            >
              <option value="all">All Districts</option>
              {districtList.map((d) => (
                <option key={d.id} value={d.name}>{d.name}</option>
              ))}
            </select>
          </div>

          {/* Dependent Village Filter */}
          <div style={{ flex: '1 1 150px' }}>
            <select
              value={selectedVillage}
              onChange={(e) => { setSelectedVillage(e.target.value); setCurrentPage(1); }}
              disabled={selectedDistrict === 'all'}
              className="form-select"
              style={{ width: '100%', opacity: selectedDistrict === 'all' ? 0.6 : 1 }}
            >
              <option value="all">{selectedDistrict === 'all' ? 'All Villages' : `All Villages in ${selectedDistrict}`}</option>
              {villageList.map((v) => (
                <option key={v.name} value={v.name}>{v.name}</option>
              ))}
            </select>
          </div>

          {/* Priority Filter */}
          <div style={{ flex: '1 1 130px' }}>
            <select
              value={selectedPriority}
              onChange={(e) => { setSelectedPriority(e.target.value); setCurrentPage(1); }}
              className="form-select"
              style={{ width: '100%' }}
            >
              <option value="all">All Priorities</option>
              <option value="critical">Critical</option>
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
            </select>
          </div>

          {/* SLA Risk Filter */}
          <div style={{ flex: '1 1 140px' }}>
            <select
              value={selectedSlaRisk}
              onChange={(e) => { setSelectedSlaRisk(e.target.value); setCurrentPage(1); }}
              className="form-select"
              style={{ width: '100%' }}
            >
              <option value="all">All SLA Risks</option>
              <option value="high">High Risk (≥65%)</option>
              <option value="medium">Medium Risk (35-64%)</option>
              <option value="low">Low Risk (&lt;35%)</option>
            </select>
          </div>

          {/* Super Admin Department Filter */}
          {isSuperAdmin && (
            <div style={{ flex: '1 1 160px' }}>
              <select
                value={selectedDept}
                onChange={(e) => { setSelectedDept(e.target.value); setCurrentPage(1); }}
                className="form-select"
                style={{ width: '100%' }}
              >
                <option value="all">All Departments</option>
                {Object.values(CATEGORIES).map((cat) => (
                  <option key={cat.id} value={cat.id}>{cat.departmentName}</option>
                ))}
              </select>
            </div>
          )}

          {/* Sorting Dropdown (Section 7) */}
          <div style={{ flex: '1 1 170px' }}>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              className="form-select"
              style={{ width: '100%' }}
            >
              <option value="urgency">Operational Urgency</option>
              <option value="sla_risk">Highest SLA Risk</option>
              <option value="priority">Highest Priority</option>
              <option value="deadline">Nearest SLA Deadline</option>
              <option value="newest">Newest Submitted</option>
              <option value="oldest">Oldest Submitted</option>
            </select>
          </div>
        </div>

        {/* Active Filter Badges */}
        {(selectedDistrict !== 'all' || selectedVillage !== 'all' || selectedPriority !== 'all' || selectedSlaRisk !== 'all' || searchTerm) && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginTop: '0.75rem', flexWrap: 'wrap' }}>
            <span style={{ fontSize: '0.75rem', color: 'var(--slate-500)', fontWeight: 600 }}>Active Filters:</span>
            {selectedDistrict !== 'all' && (
              <span className="badge badge-neutral" style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                District: {selectedDistrict}
                <X size={12} style={{ cursor: 'pointer' }} onClick={() => { setSelectedDistrict('all'); setSelectedVillage('all'); }} />
              </span>
            )}
            {selectedVillage !== 'all' && (
              <span className="badge badge-neutral" style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                Village: {selectedVillage}
                <X size={12} style={{ cursor: 'pointer' }} onClick={() => setSelectedVillage('all')} />
              </span>
            )}
            {selectedPriority !== 'all' && (
              <span className="badge badge-neutral" style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                Priority: {selectedPriority.toUpperCase()}
                <X size={12} style={{ cursor: 'pointer' }} onClick={() => setSelectedPriority('all')} />
              </span>
            )}
            {selectedSlaRisk !== 'all' && (
              <span className="badge badge-neutral" style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                SLA Risk: {selectedSlaRisk.toUpperCase()}
                <X size={12} style={{ cursor: 'pointer' }} onClick={() => setSelectedSlaRisk('all')} />
              </span>
            )}
            {searchTerm && (
              <span className="badge badge-neutral" style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                Query: "{searchTerm}"
                <X size={12} style={{ cursor: 'pointer' }} onClick={() => setSearchTerm('')} />
              </span>
            )}
            <button
              onClick={() => {
                setSelectedDistrict('all');
                setSelectedVillage('all');
                setSelectedPriority('all');
                setSelectedSlaRisk('all');
                setSearchTerm('');
              }}
              style={{ background: 'none', border: 'none', color: 'var(--primary-700)', fontSize: '0.75rem', fontWeight: 600, cursor: 'pointer', padding: 0 }}
            >
              Reset All
            </button>
          </div>
        )}
      </Card>

      {/* Navigation Tabs Bar */}
      <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '1.25rem', borderBottom: '1px solid var(--slate-200)', paddingBottom: '0.5rem', overflowX: 'auto', flexWrap: 'wrap' }}>
        <button
          type="button"
          onClick={() => setActiveTab('pending')}
          style={{
            padding: '0.5rem 1rem',
            borderRadius: 'var(--radius-md)',
            border: 'none',
            background: activeTab === 'pending' ? 'var(--primary-600)' : 'transparent',
            color: activeTab === 'pending' ? '#fff' : 'var(--slate-700)',
            fontWeight: 600,
            fontSize: '0.85rem',
            cursor: 'pointer',
            whiteSpace: 'nowrap',
          }}
        >
          Pending Verification ({stats.pendingCount})
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('rework')}
          style={{
            padding: '0.5rem 1rem',
            borderRadius: 'var(--radius-md)',
            border: 'none',
            background: activeTab === 'rework' ? 'var(--warning-solid)' : 'transparent',
            color: activeTab === 'rework' ? '#fff' : 'var(--slate-700)',
            fontWeight: 600,
            fontSize: '0.85rem',
            cursor: 'pointer',
            whiteSpace: 'nowrap',
          }}
        >
          Rework Required ({stats.reworkCount})
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('ready_for_closure')}
          style={{
            padding: '0.5rem 1rem',
            borderRadius: 'var(--radius-md)',
            border: 'none',
            background: activeTab === 'ready_for_closure' ? 'var(--success-solid)' : 'transparent',
            color: activeTab === 'ready_for_closure' ? '#fff' : 'var(--slate-700)',
            fontWeight: 600,
            fontSize: '0.85rem',
            cursor: 'pointer',
            whiteSpace: 'nowrap',
          }}
        >
          Verified • Ready for Closure ({stats.verifiedCount})
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('closed')}
          style={{
            padding: '0.5rem 1rem',
            borderRadius: 'var(--radius-md)',
            border: 'none',
            background: activeTab === 'closed' ? 'var(--slate-700)' : 'transparent',
            color: activeTab === 'closed' ? '#fff' : 'var(--slate-700)',
            fontWeight: 600,
            fontSize: '0.85rem',
            cursor: 'pointer',
            whiteSpace: 'nowrap',
          }}
        >
          Closed & Archived ({stats.closedCount})
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('all')}
          style={{
            padding: '0.5rem 1rem',
            borderRadius: 'var(--radius-md)',
            border: 'none',
            background: activeTab === 'all' ? 'var(--slate-800)' : 'transparent',
            color: activeTab === 'all' ? '#fff' : 'var(--slate-700)',
            fontWeight: 600,
            fontSize: '0.85rem',
            cursor: 'pointer',
            whiteSpace: 'nowrap',
          }}
        >
          All Cases
        </button>
      </div>

      {/* Toast Feedback Notification */}
      {toast && (
        <div
          style={{
            padding: '0.875rem 1.25rem',
            background: toast.type === 'success' ? 'var(--success-bg)' : toast.type === 'warning' ? 'var(--warning-bg)' : 'var(--danger-bg)',
            border: `1px solid ${toast.type === 'success' ? 'var(--success-border)' : toast.type === 'warning' ? 'var(--warning-border)' : 'var(--danger-border)'}`,
            borderRadius: 'var(--radius-md)',
            color: toast.type === 'success' ? 'var(--success-text)' : toast.type === 'warning' ? 'var(--warning-text)' : 'var(--danger-text)',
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

      {/* Main Verification Queue (Section 6) */}
      {loading ? (
        <LoadingSpinner message="Loading centralized verification queue..." />
      ) : queue.length === 0 ? (
        <Card style={{ textAlign: 'center', padding: '3.5rem 1.5rem' }}>
          <FolderCheck size={44} style={{ color: 'var(--slate-400)', margin: '0 auto 0.75rem auto' }} />
          <h3 style={{ fontSize: '1.15rem', color: 'var(--slate-800)', marginBottom: '0.35rem' }}>
            {selectedDistrict !== 'all' || selectedVillage !== 'all'
              ? 'No verification cases match the selected District/Village filters.'
              : activeTab === 'pending'
              ? 'No resolution submissions are currently waiting for verification.'
              : activeTab === 'rework'
              ? 'No complaints currently flagged for rework.'
              : activeTab === 'ready_for_closure'
              ? 'No verified grievances currently awaiting closure.'
              : 'No verification queue records found.'}
          </h3>
          <p style={{ color: 'var(--slate-500)', fontSize: '0.85rem', maxWidth: '480px', margin: '0 auto' }}>
            {selectedDistrict !== 'all' || selectedVillage !== 'all'
              ? 'Try selecting "All Districts" or adjusting your search criteria.'
              : 'Field teams and community members submit resolution proofs as physical remediations complete.'}
          </p>
        </Card>
      ) : (
        <Card style={{ padding: 0, overflow: 'hidden' }}>
          <div className="table-responsive" style={{ overflowX: 'auto', WebkitOverflowScrolling: 'touch', width: '100%', margin: 0, border: 'none', borderRadius: 0, boxShadow: 'none' }}>
            <table style={{ width: '100%', minWidth: '980px', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.85rem' }}>
              <thead>
                <tr style={{ background: 'var(--slate-50)', borderBottom: '1px solid var(--slate-200)', color: 'var(--slate-600)', fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                  <th style={{ padding: '0.75rem 1rem', minWidth: '120px' }}>Complaint ID</th>
                  <th style={{ padding: '0.75rem 1rem', minWidth: '140px' }}>District & Village</th>
                  <th style={{ padding: '0.75rem 1rem', minWidth: '220px' }}>Issue & Category</th>
                  <th style={{ padding: '0.75rem 1rem', minWidth: '110px' }}>Priority</th>
                  <th style={{ padding: '0.75rem 1rem', minWidth: '120px' }}>AI SLA Risk</th>
                  <th style={{ padding: '0.75rem 1rem', minWidth: '140px' }}>SLA Clock Status</th>
                  <th style={{ padding: '0.75rem 1rem', minWidth: '140px' }}>Verification State</th>
                  <th style={{ padding: '0.75rem 1rem', minWidth: '110px', textAlign: 'right' }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {paginatedQueue.map((item) => {
                  const resolutionEval = slaEngine.evaluateResolutionSLA(item);
                  const verificationEval = slaEngine.evaluateVerificationSLA(item);
                  const isVerifiedResolved = item.status === COMPLAINT_STATUS.VERIFIED_RESOLVED;
                  const isClosed = item.status === COMPLAINT_STATUS.CLOSED;
                  const isRework = item.reworkRequired || (item.status === COMPLAINT_STATUS.IN_PROGRESS && Boolean(item.rejectionReason));

                  // AI SLA breach probability
                  const hasSlaPred = typeof item.aiSlaPrediction?.breachProbability === 'number';
                  const breachProb = hasSlaPred ? item.aiSlaPrediction.breachProbability : null;
                  const breachPercent = hasSlaPred ? Math.round(breachProb * 100) : null;
                  const breachRiskLevel = item.aiSlaPrediction?.riskLevel || (hasSlaPred ? (breachProb >= 0.65 ? 'HIGH' : breachProb >= 0.35 ? 'MEDIUM' : 'LOW') : null);

                  const districtLabel = item.district || item.location?.district || 'Salem';
                  const villageLabel = item.village || item.location?.village || item.ward || 'Municipal Area';

                  return (
                    <tr
                      key={item.id || item.grievanceId}
                      style={{
                        borderBottom: '1px solid var(--slate-100)',
                        cursor: 'pointer',
                        transition: 'background 0.15s ease',
                      }}
                      onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--slate-50)')}
                      onMouseLeave={(e) => (e.currentTarget.style.background = '#ffffff')}
                      onClick={() => handleOpenDetail(item)}
                    >
                      {/* Complaint ID */}
                      <td style={{ padding: '0.85rem 1rem', whiteSpace: 'nowrap' }}>
                        <span style={{ fontWeight: 800, color: 'var(--primary-700)', fontFamily: 'var(--font-mono)' }}>
                          {item.grievanceId || item.id}
                        </span>
                      </td>

                      {/* District & Village */}
                      <td style={{ padding: '0.85rem 1rem', whiteSpace: 'nowrap' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontWeight: 600, color: 'var(--slate-800)' }}>
                          <MapPin size={13} style={{ color: 'var(--primary-600)', flexShrink: 0 }} />
                          <span>{districtLabel}</span>
                        </div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--slate-500)', paddingLeft: '1.2rem' }}>
                          {villageLabel}
                        </div>
                      </td>

                      {/* Issue & Category */}
                      <td style={{ padding: '0.85rem 1rem', maxWidth: '320px' }}>
                        <div style={{ fontWeight: 700, color: 'var(--slate-900)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {item.title}
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.75rem', color: 'var(--slate-500)', marginTop: '0.2rem' }}>
                          <Building2 size={12} />
                          <span>{item.departmentName}</span>
                          <span>•</span>
                          <span>{item.categoryName || item.categoryId}</span>
                        </div>
                      </td>

                      {/* Priority */}
                      <td style={{ padding: '0.85rem 1rem', whiteSpace: 'nowrap' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                          <span
                            className={
                              item.priorityScore >= 75
                                ? 'badge badge-danger'
                                : item.priorityScore >= 50
                                ? 'badge badge-warning'
                                : 'badge badge-neutral'
                            }
                            style={{ fontWeight: 700 }}
                          >
                            {item.priorityScore} / 100
                          </span>
                        </div>
                        <div style={{ fontSize: '0.7rem', color: 'var(--slate-500)', marginTop: '0.2rem' }}>
                          Level: {item.priorityLevel || 'STANDARD'}
                        </div>
                      </td>

                      {/* AI SLA Risk (Section 8) */}
                      <td style={{ padding: '0.85rem 1rem', whiteSpace: 'nowrap' }}>
                        {breachRiskLevel ? (
                          <>
                            <span
                              className={
                                breachRiskLevel === 'HIGH'
                                  ? 'badge badge-danger'
                                  : breachRiskLevel === 'MEDIUM'
                                  ? 'badge badge-warning'
                                  : 'badge badge-success'
                              }
                              style={{ fontWeight: 700 }}
                            >
                              {breachRiskLevel} — {breachPercent}%
                            </span>
                            <div style={{ fontSize: '0.7rem', color: 'var(--slate-500)', marginTop: '0.2rem' }}>
                              Breach Probability
                            </div>
                          </>
                        ) : (
                          <span className="badge badge-neutral" style={{ fontWeight: 500, color: 'var(--slate-500)' }}>
                            Pending AI Eval
                          </span>
                        )}
                      </td>

                      {/* SLA Clock Status */}
                      <td style={{ padding: '0.85rem 1rem', whiteSpace: 'nowrap' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', color: resolutionEval.isBreached ? 'var(--danger-solid)' : 'var(--slate-700)', fontWeight: 600 }}>
                          <Clock size={13} />
                          <span>{resolutionEval.formattedCountdown}</span>
                        </div>
                        {verificationEval.isOverdue && !isVerifiedResolved && !isClosed && (
                          <div style={{ fontSize: '0.7rem', color: 'var(--danger-solid)', fontWeight: 700, marginTop: '0.15rem' }}>
                            Verification SLA Overdue ({verificationEval.overdueHours}h)
                          </div>
                        )}
                      </td>

                      {/* Verification State */}
                      <td style={{ padding: '0.85rem 1rem', whiteSpace: 'nowrap' }}>
                        {isRework ? (
                          <span className="badge badge-warning">Rework Required</span>
                        ) : (
                          <StatusBadge status={item.status} />
                        )}
                        <div style={{ fontSize: '0.7rem', color: 'var(--slate-500)', marginTop: '0.2rem' }}>
                          {item.resolutionProof?.submittedByType === 'COMMUNITY' ? 'Community Action' : 'Officer Proof'}
                        </div>
                      </td>

                      {/* Action Button */}
                      <td style={{ padding: '0.85rem 1rem', textAlign: 'right', whiteSpace: 'nowrap' }}>
                        <Button
                          size="sm"
                          variant="secondary"
                          icon={Eye}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleOpenDetail(item);
                          }}
                        >
                          Inspect & Verify
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Pagination Controls (Section 23) */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0.85rem 1.25rem', borderTop: '1px solid var(--slate-200)', background: 'var(--slate-50)', flexWrap: 'wrap', gap: '0.75rem' }}>
            <div style={{ fontSize: '0.8rem', color: 'var(--slate-600)' }}>
              Showing <strong>{queue.length === 0 ? 0 : (currentPage - 1) * pageSize + 1}</strong> to <strong>{Math.min(currentPage * pageSize, queue.length)}</strong> of <strong>{queue.length}</strong> complaints
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <select
                value={pageSize}
                onChange={(e) => { setPageSize(Number(e.target.value)); setCurrentPage(1); }}
                className="form-select"
                style={{ width: 'auto', fontSize: '0.8rem', padding: '0.25rem 0.5rem' }}
              >
                <option value={10}>10 per page</option>
                <option value={15}>15 per page</option>
                <option value={25}>25 per page</option>
                <option value={50}>50 per page</option>
              </select>

              <Button
                size="sm"
                variant="secondary"
                disabled={currentPage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              >
                Previous
              </Button>
              <span style={{ fontSize: '0.8rem', color: 'var(--slate-700)', padding: '0 0.25rem' }}>
                Page {currentPage} of {totalPages}
              </span>
              <Button
                size="sm"
                variant="secondary"
                disabled={currentPage >= totalPages}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              >
                Next
              </Button>
            </div>
          </div>
        </Card>
      )}

      {/* Comprehensive Resolution Detail Modal (Sections 9, 10, 13) */}
      {selectedItem && (
        <div
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: 'rgba(0,0,0,0.65)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
            padding: '1.25rem',
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) setSelectedItem(null);
          }}
        >
          <div
            style={{
              background: 'var(--surface-card, #ffffff)',
              color: 'var(--color-text, #0F172A)',
              border: '1px solid var(--border-color, #CBD5E1)',
              borderRadius: 'var(--radius-xl)',
              maxWidth: '960px',
              width: '100%',
              maxHeight: '92vh',
              overflowY: 'auto',
              boxShadow: 'var(--shadow-2xl)',
              position: 'relative',
              display: 'flex',
              flexDirection: 'column',
            }}
          >
            {/* Modal Header */}
            <div style={{ padding: '1.5rem', borderBottom: '1px solid var(--border-color, var(--slate-200))', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', background: 'var(--color-surface-soft, var(--slate-50))', position: 'sticky', top: 0, zIndex: 10 }}>
              <div>
                <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', marginBottom: '0.35rem', flexWrap: 'wrap' }}>
                  <span style={{ fontWeight: 800, color: 'var(--primary-700)', fontFamily: 'var(--font-mono)', fontSize: '0.9rem' }}>
                    {selectedItem.grievanceId || selectedItem.id}
                  </span>
                  <StatusBadge status={selectedItem.status} reworkRequired={selectedItem.reworkRequired} />
                  <SeverityBadge severity={selectedItem.severity} />
                  <span className="badge badge-neutral">Priority: {selectedItem.priorityScore}/100</span>
                  <span className="badge badge-primary">
                    <MapPin size={11} style={{ marginRight: '3px' }} />
                    {selectedItem.district || selectedItem.location?.district} • {selectedItem.village || selectedItem.location?.village}
                  </span>
                </div>
                <h2 style={{ fontSize: '1.35rem', margin: 0, color: 'var(--color-text, var(--slate-900))' }}>
                  {selectedItem.title}
                </h2>
              </div>

              <button
                onClick={() => setSelectedItem(null)}
                style={{ background: 'transparent', border: 'none', cursor: 'pointer', padding: '0.25rem', color: 'var(--slate-400)' }}
              >
                <X size={22} />
              </button>
            </div>

            {/* Modal Body */}
            <div style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
              {/* Section A & B: Complaint Info + AI Governance Cards */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1rem' }}>
                {/* Complaint Info */}
                <div style={{ background: 'var(--slate-50)', padding: '1rem', borderRadius: 'var(--radius-md)', border: '1px solid var(--slate-200)' }}>
                  <div style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--slate-500)', textTransform: 'uppercase', marginBottom: '0.5rem' }}>
                    Complaint Specification
                  </div>
                  <p style={{ fontSize: '0.875rem', color: 'var(--slate-800)', lineHeight: '1.5', margin: '0 0 0.75rem 0' }}>
                    {selectedItem.description}
                  </p>
                  <div style={{ fontSize: '0.8rem', color: 'var(--slate-600)', display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                    <div><strong>Department:</strong> {selectedItem.departmentName}</div>
                    <div><strong>Location:</strong> {formatLocation(selectedItem)}</div>
                    <div><strong>Location Source:</strong> <span className="badge badge-neutral" style={{ padding: '1px 6px' }}>{selectedItem.locationSource || selectedItem.location?.locationSource || 'GPS'}</span></div>
                    {selectedItem.landmark && <div><strong>Landmark:</strong> {selectedItem.landmark}</div>}
                    <div><strong>Submitted At:</strong> {new Date(selectedItem.createdAt).toLocaleString()}</div>
                  </div>
                </div>

                {/* AI SLA & Severity Governance */}
                <div style={{ background: 'var(--slate-50)', padding: '1rem', borderRadius: 'var(--radius-md)', border: '1px solid var(--slate-200)' }}>
                  <div style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--slate-500)', textTransform: 'uppercase', marginBottom: '0.5rem' }}>
                    AI Intelligence & Risk Analysis
                  </div>
                  <div style={{ fontSize: '0.8rem', color: 'var(--slate-700)', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span>AI Predicted Severity:</span>
                      <strong>
                        {selectedItem.aiSeverity || selectedItem.severity}
                        {typeof selectedItem.aiSeverityConfidence === 'number'
                          ? ` (${Math.round(selectedItem.aiSeverityConfidence * 100)}% conf.)`
                          : ''}
                      </strong>
                    </div>
                    {selectedItem.severityReason && (
                      <div style={{ fontSize: '0.75rem', background: '#ffffff', padding: '0.4rem 0.6rem', borderRadius: 'var(--radius-sm)', border: '1px solid var(--slate-200)', color: 'var(--slate-600)' }}>
                        <strong>Reason:</strong> "{selectedItem.severityReason}"
                      </div>
                    )}
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span>AI SLA Breach Probability:</span>
                      {typeof selectedItem.aiSlaPrediction?.breachProbability === 'number' ? (
                        <span className={selectedItem.aiSlaPrediction?.riskLevel === 'HIGH' ? 'badge badge-danger' : selectedItem.aiSlaPrediction?.riskLevel === 'MEDIUM' ? 'badge badge-warning' : 'badge badge-success'}>
                          {Math.round(selectedItem.aiSlaPrediction.breachProbability * 100)}% Risk ({selectedItem.aiSlaPrediction?.riskLevel || 'EVALUATED'})
                        </span>
                      ) : (
                        <span className="badge badge-neutral">Not Evaluated</span>
                      )}
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span>Resolution SLA Countdown:</span>
                      <strong>{slaEngine.evaluateResolutionSLA(selectedItem).formattedCountdown}</strong>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span>Verification SLA Window:</span>
                      <strong>{slaEngine.evaluateVerificationSLA(selectedItem).formattedCountdown}</strong>
                    </div>
                  </div>
                </div>
              </div>

              {/* Feature 8: Multilingual Complaint Translation Panel for Department Admin */}
              <ComplaintTranslationPanel grievance={selectedItem} />

              {/* Section C: Resolution Overview & Attempts History (Section 13) */}
              <div style={{ background: 'var(--surface-card, #ffffff)', border: '1px solid var(--border-color, var(--slate-200))', borderRadius: 'var(--radius-md)', padding: '1rem', color: 'var(--color-text, var(--slate-800))' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem', flexWrap: 'wrap', gap: '0.5rem' }}>
                  <div style={{ fontSize: '0.85rem', fontWeight: 700, color: 'var(--color-text, var(--slate-800))' }}>
                    Resolution Submissions & Attempt History
                  </div>

                  {/* Attempt History Switcher Tabs */}
                  {selectedItem.resolutionAttempts && selectedItem.resolutionAttempts.length > 1 && (
                    <div style={{ display: 'flex', gap: '0.35rem' }}>
                      {selectedItem.resolutionAttempts.map((att, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => setSelectedAttemptIndex(idx)}
                          style={{
                            padding: '0.25rem 0.6rem',
                            fontSize: '0.75rem',
                            fontWeight: 600,
                            borderRadius: 'var(--radius-sm)',
                            border: `1px solid ${selectedAttemptIndex === idx ? 'var(--primary-600)' : 'var(--slate-300)'}`,
                            background: selectedAttemptIndex === idx ? 'var(--primary-600)' : 'var(--slate-50)',
                            color: selectedAttemptIndex === idx ? '#ffffff' : 'var(--slate-700)',
                            cursor: 'pointer',
                          }}
                        >
                          Attempt #{att.attemptNumber || idx + 1} {att.adminDecision === 'REWORK_REQUIRED' ? '(Reworked)' : att.adminDecision === 'VERIFIED' ? '(Verified)' : ''}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Display Current Selected Attempt Information */}
                {(() => {
                  const currentAttempt =
                    selectedItem.resolutionAttempts && selectedAttemptIndex !== null && selectedItem.resolutionAttempts[selectedAttemptIndex]
                      ? selectedItem.resolutionAttempts[selectedAttemptIndex]
                      : selectedItem.resolutionProof || {};

                  return (
                    <div>
                      <div style={{ fontSize: '0.85rem', color: 'var(--slate-800)', marginBottom: '0.4rem' }}>
                        <strong>Completion Remarks ({currentAttempt.submittedByName || 'Field Submitter'}):</strong> "{currentAttempt.remarks || 'No remarks provided.'}"
                      </div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--slate-500)', display: 'flex', gap: '1rem', flexWrap: 'wrap' }}>
                        <span>Submitted At: {currentAttempt.submittedAt ? new Date(currentAttempt.submittedAt).toLocaleString() : 'N/A'}</span>
                        <span>Submitter Type: {currentAttempt.submittedByType || 'OFFICER'}</span>
                        {currentAttempt.adminDecision && (
                          <span style={{ fontWeight: 700, color: currentAttempt.adminDecision === 'VERIFIED' ? 'var(--success-solid)' : 'var(--warning-text)' }}>
                            Admin Decision: {currentAttempt.adminDecision}
                          </span>
                        )}
                        {currentAttempt.decisionReason && (
                          <span style={{ color: 'var(--warning-text)' }}>
                            Reason: "{currentAttempt.decisionReason}"
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })()}
              </div>

              {/* Section D: Dual-Proof Forensic Side-by-Side Inspection (Section 10 & 21) */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '1rem' }}>
                {/* BEFORE EVIDENCE (Citizen Intake) - Filtered to selectedItem strictly */}
                <div style={{ background: 'var(--slate-50)', padding: '1rem', borderRadius: 'var(--radius-md)', border: '1px solid var(--slate-200)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                    <span style={{ fontWeight: 800, fontSize: '0.8rem', color: 'var(--slate-800)', textTransform: 'uppercase' }}>
                      BEFORE PROOF (Citizen Intake)
                    </span>
                    <span style={{ fontSize: '0.75rem', color: 'var(--slate-500)' }}>
                      #{selectedItem.grievanceId || selectedItem.id}
                    </span>
                  </div>

                  {selectedItem.mediaUrls && selectedItem.mediaUrls.length > 0 ? (
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(110px, 1fr))', gap: '0.5rem' }}>
                      {selectedItem.mediaUrls.map((url, i) => (
                        <div
                          key={i}
                          onClick={() => setActiveImageModal({ url, title: `Before Evidence #${i + 1} • Grievance #${selectedItem.grievanceId || selectedItem.id}` })}
                          style={{
                            height: '130px',
                            borderRadius: 'var(--radius-sm)',
                            overflow: 'hidden',
                            border: '1px solid var(--slate-200)',
                            background: '#000',
                            cursor: 'pointer',
                            position: 'relative',
                          }}
                        >
                          <SecureEvidenceImage src={url} alt={`Before Proof #${i + 1}`} style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
                          <div style={{ position: 'absolute', bottom: '4px', right: '4px', background: 'rgba(0,0,0,0.65)', padding: '3px', borderRadius: '3px', color: '#fff' }}>
                            <Maximize2 size={13} />
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--slate-400)', fontSize: '0.85rem', background: '#fff', borderRadius: 'var(--radius-sm)' }}>
                      No photographic intake proof attached by citizen.
                    </div>
                  )}
                </div>

                {/* AFTER EVIDENCE (Field Resolution Proof) - Filtered to selectedItem strictly */}
                <div style={{ background: 'var(--slate-50)', padding: '1rem', borderRadius: 'var(--radius-md)', border: '1px solid var(--slate-200)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                    <span style={{ fontWeight: 800, fontSize: '0.8rem', color: 'var(--slate-800)', textTransform: 'uppercase' }}>
                      AFTER PROOF (Resolution Remediation)
                    </span>
                    <span style={{ fontSize: '0.75rem', color: 'var(--slate-500)' }}>
                      #{selectedItem.grievanceId || selectedItem.id}
                    </span>
                  </div>

                  {(() => {
                    // Extract after media strictly for the active attempt or resolution proof
                    const currentProof =
                      selectedItem.resolutionAttempts && selectedAttemptIndex !== null && selectedItem.resolutionAttempts[selectedAttemptIndex]
                        ? selectedItem.resolutionAttempts[selectedAttemptIndex]
                        : selectedItem.resolutionProof;
                    const afterUrls = currentProof?.afterMediaUrls || [];

                    return afterUrls.length > 0 ? (
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(110px, 1fr))', gap: '0.5rem' }}>
                        {afterUrls.map((url, i) => (
                          <div
                            key={i}
                            onClick={() => setActiveImageModal({ url, title: `After Remediation Proof #${i + 1} • Grievance #${selectedItem.grievanceId || selectedItem.id}` })}
                            style={{
                              height: '130px',
                              borderRadius: 'var(--radius-sm)',
                              overflow: 'hidden',
                              border: '1px solid var(--slate-200)',
                              background: '#000',
                              cursor: 'pointer',
                              position: 'relative',
                            }}
                          >
                            <SecureEvidenceImage src={url} alt={`After Proof #${i + 1}`} style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
                            <div style={{ position: 'absolute', bottom: '4px', right: '4px', background: 'rgba(0,0,0,0.65)', padding: '3px', borderRadius: '3px', color: '#fff' }}>
                              <Maximize2 size={13} />
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--slate-400)', fontSize: '0.85rem', background: '#fff', borderRadius: 'var(--radius-sm)' }}>
                        Resolution evidence not provided.
                      </div>
                    );
                  })()}
                </div>
              </div>
            </div>

            {/* Modal Footer & Verification Actions */}
            <div style={{ padding: '1.25rem 1.5rem', borderTop: '1px solid var(--slate-200)', background: 'var(--slate-50)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
              <Button variant="secondary" onClick={() => setSelectedItem(null)}>
                Close Window
              </Button>

              <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center' }}>
                {/* Anti-Self-Approval guard */}
                {selectedItem.resolutionProof?.submittedById === currentUser?.uid ? (
                  <div style={{ padding: '0.5rem 0.75rem', background: 'var(--warning-bg)', border: '1px solid var(--warning-border)', borderRadius: 'var(--radius-md)', fontSize: '0.8rem', color: 'var(--warning-text)', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                    <ShieldAlert size={15} />
                    Self-verification prohibited: You submitted this evidence.
                  </div>
                ) : selectedItem.status === COMPLAINT_STATUS.VERIFIED_RESOLVED ? (
                  <Button
                    variant="primary"
                    icon={Archive}
                    onClick={() => setCloseModal(selectedItem)}
                  >
                    Close Grievance & Archive
                  </Button>
                ) : selectedItem.status === COMPLAINT_STATUS.CLOSED ? (
                  <span className="badge badge-neutral" style={{ padding: '0.5rem 0.85rem' }}>
                    <Lock size={13} style={{ marginRight: '4px' }} /> Officially Closed
                  </span>
                ) : (
                  <>
                    <Button
                      variant="danger"
                      icon={RotateCcw}
                      onClick={() => setReworkModal(selectedItem)}
                    >
                      Request Rework
                    </Button>

                    <Button
                      variant="primary"
                      icon={CheckCircle2}
                      onClick={() => setVerifyModal(selectedItem)}
                    >
                      Verify Resolution
                    </Button>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Verify Resolution Confirmation Modal (Section 11) */}
      {verifyModal && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1100, padding: '1.25rem' }}>
          <div style={{ background: 'var(--surface-card, #ffffff)', color: 'var(--color-text, #0F172A)', border: '1px solid var(--border-color, #CBD5E1)', borderRadius: 'var(--radius-lg)', maxWidth: '520px', width: '100%', padding: '1.75rem', boxShadow: 'var(--shadow-2xl)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.5rem' }}>
              <CheckCircle2 size={24} style={{ color: 'var(--success-solid)' }} />
              <h2 style={{ fontSize: '1.35rem', margin: 0, color: 'var(--color-text, var(--slate-900))' }}>
                Verify Resolution Quality
              </h2>
            </div>
            <p style={{ fontSize: '0.875rem', color: 'var(--text-secondary, var(--slate-600))', marginBottom: '1.25rem', lineHeight: '1.5' }}>
              Confirm that the submitted proof for grievance <strong>#{verifyModal.grievanceId || verifyModal.id}</strong> ({verifyModal.district} • {verifyModal.village}) is satisfactory.
              The Resolution SLA clock will officially stop and the status will transition to <strong>Verified Resolved</strong>.
            </p>

            <form onSubmit={handleVerifyConfirm}>
              <div className="form-group" style={{ marginBottom: '1.25rem' }}>
                <label className="form-label">Optional Verification Note / Quality Assessment</label>
                <textarea
                  rows={2}
                  placeholder="e.g. Photographic remediation inspected. Asphalt compacting verified. Resolution satisfactory..."
                  value={verificationNote}
                  onChange={(e) => setVerificationNote(e.target.value)}
                  className="form-textarea"
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
                <Button variant="secondary" onClick={() => { setVerifyModal(null); setVerificationNote(''); }}>
                  Cancel
                </Button>
                <Button type="submit" variant="primary" icon={CheckCircle2} loading={actionProcessing}>
                  Confirm & Mark Verified
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Request Rework Modal (Section 12 & 3) */}
      {reworkModal && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1100, padding: '1.25rem' }}>
          <div style={{ background: 'var(--surface-card, #ffffff)', color: 'var(--color-text, #0F172A)', border: '1px solid var(--border-color, #CBD5E1)', borderRadius: 'var(--radius-lg)', maxWidth: '540px', width: '100%', padding: '1.75rem', boxShadow: 'var(--shadow-2xl)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.5rem' }}>
              <RotateCcw size={22} style={{ color: 'var(--warning-solid)' }} />
              <h2 style={{ fontSize: '1.35rem', margin: 0, color: 'var(--color-text, var(--slate-900))' }}>
                Request Resolution Rework
              </h2>
            </div>
            <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary, var(--slate-600))', marginBottom: '1.25rem', lineHeight: '1.5' }}>
              You are requesting field rework for grievance <strong>#{reworkModal.grievanceId || reworkModal.id}</strong>.
              The citizen complaint is <em>not</em> rejected; the resolution evidence requires remediation. The case will return to <strong>In Progress</strong> without resetting the original SLA deadline.
            </p>

            <form onSubmit={handleReworkConfirm}>
              <div className="form-group" style={{ marginBottom: '1rem' }}>
                <label className="form-label">Primary Rework Category *</label>
                <select
                  value={reworkCategory}
                  onChange={(e) => setReworkCategory(e.target.value)}
                  className="form-select"
                  required
                >
                  {REWORK_REASONS.map((reason) => (
                    <option key={reason} value={reason}>{reason}</option>
                  ))}
                </select>
              </div>

              <div className="form-group" style={{ marginBottom: '1.25rem' }}>
                <label className="form-label">Mandatory Operational Remediation Instructions *</label>
                <textarea
                  rows={3}
                  required
                  placeholder="Detail the specific deficiencies (e.g. curb debris remains uncleared, after photo does not show the repaired manhole, incorrect angle)..."
                  value={reworkDetails}
                  onChange={(e) => setReworkDetails(e.target.value)}
                  className="form-textarea"
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
                <Button variant="secondary" onClick={() => { setReworkModal(null); setReworkDetails(''); }}>
                  Cancel
                </Button>
                <Button type="submit" variant="danger" icon={RotateCcw} loading={actionProcessing}>
                  Send Rework Request
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Final Administrative Closure Modal */}
      {closeModal && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1100, padding: '1.25rem' }}>
          <div style={{ background: 'var(--surface-card, #ffffff)', color: 'var(--color-text, #0F172A)', border: '1px solid var(--border-color, #CBD5E1)', borderRadius: 'var(--radius-lg)', maxWidth: '520px', width: '100%', padding: '1.75rem', boxShadow: 'var(--shadow-2xl)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.5rem' }}>
              <Archive size={22} style={{ color: 'var(--primary-700)' }} />
              <h2 style={{ fontSize: '1.35rem', margin: 0, color: 'var(--color-text, var(--slate-900))' }}>
                Confirm Final Administrative Closure
              </h2>
            </div>
            <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary, var(--slate-600))', marginBottom: '1.25rem', lineHeight: '1.5' }}>
              You are about to officially close and archive grievance <strong>#{closeModal.grievanceId || closeModal.id}</strong>.
              This action is permanent and terminal. The citizen tracking timeline will receive the final verified green seal.
            </p>

            <form onSubmit={handleCloseConfirm}>
              <div className="form-group" style={{ marginBottom: '1.25rem' }}>
                <label className="form-label">Optional Administrative Closure Remarks</label>
                <textarea
                  rows={2}
                  placeholder="e.g. Verified on site, asphalt cured, citizen confirmed resolution..."
                  value={closureRemarks}
                  onChange={(e) => setClosureRemarks(e.target.value)}
                  className="form-textarea"
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
                <Button variant="secondary" onClick={() => { setCloseModal(null); setClosureRemarks(''); }}>
                  Cancel
                </Button>
                <Button type="submit" variant="primary" icon={Lock} loading={actionProcessing}>
                  Confirm Official Closure
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Fullscreen Image Lightbox Modal */}
      {activeImageModal && (
        <div
          onClick={() => setActiveImageModal(null)}
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: 'rgba(0,0,0,0.85)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 2000,
            padding: '2rem',
          }}
        >
          <div style={{ position: 'relative', maxWidth: '90vw', maxHeight: '90vh' }}>
            <button
              onClick={() => setActiveImageModal(null)}
              style={{
                position: 'absolute',
                top: '-2.5rem',
                right: 0,
                background: 'transparent',
                border: 'none',
                color: '#fff',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '0.25rem',
                fontSize: '0.9rem',
              }}
            >
              <X size={20} /> Close
            </button>
            <img
              src={activeImageModal.url}
              alt={activeImageModal.title || 'Evidence Inspection'}
              style={{ maxWidth: '100%', maxHeight: '85vh', borderRadius: 'var(--radius-md)', objectFit: 'contain' }}
            />
            <div style={{ color: '#fff', textAlign: 'center', marginTop: '0.5rem', fontSize: '0.85rem' }}>
              {activeImageModal.title}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
