import React, { useState, useEffect, useMemo } from 'react';
import { Card } from '../../components/common/Card';
import { Button } from '../../components/common/Button';
import { Badge } from '../../components/common/Badge';
import { LoadingSpinner } from '../../components/common/LoadingSpinner';
import { useAuth } from '../../context/AuthContext';
import { grievanceService } from '../../services/firebase/grievanceService';
import { hotspotDetectionService } from '../../services/ai/hotspotDetectionService';
import { CATEGORIES } from '../../models/schema';
import { getDistricts, getVillagesForDistrict } from '../../models/locationMaster';
import {
  MapPin,
  Flame,
  RotateCw,
  Shield,
  Layers,
  Activity,
  AlertTriangle,
  Radio,
  CheckCircle2,
  Sliders,
  ChevronRight,
  Database,
  ExternalLink,
  Users,
  Compass,
  Info,
  ChevronDown,
  ChevronUp,
  Search,
  Copy,
  Lock,
  X,
} from 'lucide-react';

export const AdminHotspotsPage = () => {
  const { currentUser, isDepartmentAdmin } = useAuth();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const [grievances, setGrievances] = useState([]);
  const [hotspotResult, setHotspotResult] = useState(null);
  const [selectedHotspot, setSelectedHotspot] = useState(null);
  const [isDetailsOpen, setIsDetailsOpen] = useState(true);

  const handleHotspotAction = (hotspot, e) => {
    if (e && typeof e.stopPropagation === 'function') {
      e.stopPropagation();
    }
    setSelectedHotspot(hotspot);
    setIsDetailsOpen(true);
  };

  const isPanelOpen = Boolean(selectedHotspot && isDetailsOpen);

  // Filter & DBSCAN Hyperparameter States
  const [mode, setMode] = useState('OVERALL'); // 'OVERALL' | 'DEPARTMENT'
  const [selectedDept, setSelectedDept] = useState('all');
  const [selectedDistrict, setSelectedDistrict] = useState('all');
  const [selectedVillage, setSelectedVillage] = useState('all');
  const [timeWindow, setTimeWindow] = useState('ALL_TIME'); // '24h' | '7d' | '30d' | 'ALL_TIME'
  const [epsMeters, setEpsMeters] = useState(350);
  const [minSamples, setMinSamples] = useState(3);

  const districts = getDistricts();
  const availableVillages = selectedDistrict !== 'all' ? getVillagesForDistrict(selectedDistrict) : [];

  const handleDistrictChange = (d) => {
    setSelectedDistrict(d);
    setSelectedVillage('all');
  };

  // UI state helpers
  const [expandedIds, setExpandedIds] = useState(false);
  const [idSearchQuery, setIdSearchQuery] = useState('');
  const [copiedId, setCopiedId] = useState(null);

  // RBAC scope determination: Department Admins are strictly scoped to their own department
  const effectiveDept = isDepartmentAdmin ? currentUser?.departmentId || 'all' : selectedDept;

  const fetchHotspots = async (isManualRefresh = false) => {
    if (isManualRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);

    try {
      // 1. Fetch raw/master grievances based on authorized scope
      const data = await grievanceService.getDepartmentGrievances(effectiveDept);
      setGrievances(data);

      // 2. Execute DBSCAN Hotspot Detection via AI Client Service
      const result = await hotspotDetectionService.detectHotspots({
        complaints: data,
        mode,
        department: effectiveDept,
        timeWindow,
        epsMeters: parseFloat(epsMeters),
        minSamples: parseInt(minSamples, 10),
      });

      setHotspotResult(result);
      if (result.hotspots && result.hotspots.length > 0) {
        // Keep currently selected hotspot if it still exists in results, else select first
        setSelectedHotspot((prev) => {
          if (!prev) return result.hotspots[0];
          const found = result.hotspots.find(
            (h) => (h.hotspot_id || h.cluster_id) === (prev.hotspot_id || prev.cluster_id)
          );
          return found || result.hotspots[0];
        });
      } else {
        setSelectedHotspot(null);
      }
    } catch (err) {
      console.error('Error in Hotspot Detection:', err);
      setError(err.message || 'Failed to detect location hotspots.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    if (currentUser) {
      fetchHotspots();
    }
  }, [currentUser, mode, effectiveDept, timeWindow, epsMeters, minSamples]);

  const resetFilters = () => {
    setMode('OVERALL');
    if (!isDepartmentAdmin) setSelectedDept('all');
    setTimeWindow('ALL_TIME');
    setEpsMeters(350);
    setMinSamples(3);
  };

  const getPriorityBadgeVariant = (score) => {
    if (score >= 70) return 'danger';
    if (score >= 50) return 'warning';
    if (score >= 30) return 'primary';
    return 'neutral';
  };

  const getPriorityLabel = (score) => {
    if (score >= 70) return 'CRITICAL HOTSPOT';
    if (score >= 50) return 'HIGH CONCENTRATION';
    if (score >= 30) return 'MODERATE CLUSTER';
    return 'LOW DENSITY';
  };

  const handleCopyId = (id) => {
    navigator.clipboard?.writeText(id);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  // Filtered hotspots matching District & Village metadata
  const displayedHotspots = useMemo(() => {
    if (!hotspotResult?.hotspots) return [];
    return hotspotResult.hotspots.filter((h) => {
      if (selectedDistrict === 'all' && selectedVillage === 'all') return true;
      const clusterIds = h.clustered_grievance_ids || h.complaint_ids || [];
      const matchingGrievances = grievances.filter((g) => clusterIds.includes(g.id || g.grievanceId));
      if (selectedDistrict !== 'all') {
        const hasDistMatch = matchingGrievances.some(
          (g) => (g.district || '').toLowerCase() === selectedDistrict.toLowerCase()
        );
        if (!hasDistMatch) return false;
      }
      if (selectedVillage !== 'all') {
        const hasVillMatch = matchingGrievances.some(
          (g) => (g.village || '').toLowerCase() === selectedVillage.toLowerCase()
        );
        if (!hasVillMatch) return false;
      }
      return true;
    });
  }, [hotspotResult, grievances, selectedDistrict, selectedVillage]);

  // Summary Metrics Aggregations
  const totalMasterIssuesInClusters = useMemo(() => {
    return displayedHotspots.reduce((acc, h) => acc + (h.master_issue_count || 0), 0) || 0;
  }, [displayedHotspots]);

  const totalReportsInClusters = useMemo(() => {
    return displayedHotspots.reduce((acc, h) => acc + (h.total_report_count || h.total_reports || 0), 0) || 0;
  }, [displayedHotspots]);

  const totalUniqueCitizensInClusters = useMemo(() => {
    if (!displayedHotspots || displayedHotspots.length === 0) return null;
    let hasValidCitizens = false;
    let sum = 0;
    displayedHotspots.forEach((h) => {
      const val = h.unique_citizen_count ?? h.unique_citizens;
      if (val != null) {
        hasValidCitizens = true;
        sum += val;
      }
    });
    return hasValidCitizens ? sum : null;
  }, [displayedHotspots]);

  // Filtered clustered IDs for selected hotspot
  const filteredClusteredIds = useMemo(() => {
    if (!selectedHotspot?.clustered_grievance_ids) return [];
    if (!idSearchQuery.trim()) return selectedHotspot.clustered_grievance_ids;
    const q = idSearchQuery.trim().toLowerCase();
    return selectedHotspot.clustered_grievance_ids.filter((id) =>
      id.toLowerCase().includes(q)
    );
  }, [selectedHotspot, idSearchQuery]);

  // Find department label for display
  const currentDeptLabel = useMemo(() => {
    if (isDepartmentAdmin) {
      const cat = Object.values(CATEGORIES).find((c) => c.id === currentUser?.departmentId);
      return cat ? `${cat.name} (${cat.departmentCode || cat.departmentName})` : currentUser?.departmentId || 'Department';
    }
    if (selectedDept === 'all') return 'All Departments';
    const cat = Object.values(CATEGORIES).find((c) => c.id === selectedDept);
    return cat ? `${cat.name} (${cat.departmentCode || cat.departmentName})` : selectedDept;
  }, [isDepartmentAdmin, selectedDept, currentUser]);

  return (
    <div style={{ paddingBottom: '2.5rem' }}>
      {/* Page Header */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          marginBottom: '1.5rem',
          flexWrap: 'wrap',
          gap: '1rem',
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginBottom: '0.25rem' }}>
            <div
              style={{
                width: '38px',
                height: '38px',
                borderRadius: '10px',
                backgroundColor: 'rgba(239, 68, 68, 0.12)',
                color: '#ef4444',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Flame size={24} />
            </div>
            <div>
              <h1 style={{ fontSize: '1.75rem', margin: 0, fontWeight: 800, color: 'var(--slate-900)' }}>
                AI Location Hotspot Detection
              </h1>
            </div>
            <span className="badge badge-primary" style={{ fontSize: '0.75rem' }}>
              <Shield size={12} style={{ marginRight: '4px' }} />
              DBSCAN Geospatial Clustering
            </span>
          </div>
          <p style={{ color: 'var(--slate-500)', fontSize: '0.9rem', margin: 0 }}>
            NagarMitra AI Component 3 • Spherical Haversine Density-Based Clustering & Multi-Factor Prioritization
          </p>
        </div>

        {/* Engine Status & Refresh */}
        <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center', flexWrap: 'wrap' }}>
          {hotspotResult && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
                padding: '0.45rem 0.9rem',
                borderRadius: '20px',
                fontSize: '0.825rem',
                fontWeight: 600,
                backgroundColor: hotspotResult.isFallback ? 'rgba(245, 158, 11, 0.12)' : 'rgba(16, 185, 129, 0.12)',
                color: hotspotResult.isFallback ? '#d97706' : '#059669',
                border: `1px solid ${hotspotResult.isFallback ? 'rgba(245, 158, 11, 0.35)' : 'rgba(16, 185, 129, 0.35)'}`,
              }}
            >
              <Radio size={14} className={hotspotResult.isFallback ? '' : 'animate-pulse'} />
              <span>
                {hotspotResult.isFallback ? 'JavaScript Fallback Engine' : 'Python DBSCAN Connected'}
              </span>
            </div>
          )}

          {hotspotResult?.isFallback && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => fetchHotspots(true)}
              disabled={refreshing || loading}
              style={{ borderColor: '#d97706', color: '#b45309' }}
            >
              <RotateCw size={14} className={refreshing ? 'animate-spin' : ''} style={{ marginRight: '6px' }} />
              Retry Python Service
            </Button>
          )}

          <Button
            variant="outline"
            size="sm"
            onClick={() => fetchHotspots(true)}
            disabled={refreshing || loading}
          >
            <RotateCw size={14} className={refreshing ? 'animate-spin' : ''} style={{ marginRight: '6px' }} />
            Refresh Analysis
          </Button>
        </div>
      </div>

      {/* Fallback Mode Notification Banner */}
      {hotspotResult?.isFallback && (
        <Card
          style={{
            marginBottom: '1.5rem',
            backgroundColor: '#fffbeb',
            borderColor: '#fde68a',
            borderLeft: '4px solid #f59e0b',
            padding: '1rem 1.25rem',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
              <AlertTriangle size={20} style={{ color: '#d97706', flexShrink: 0 }} />
              <div>
                <strong style={{ color: '#92400e', fontSize: '0.9rem' }}>Fallback Mode Active:</strong>{' '}
                <span style={{ color: '#78350f', fontSize: '0.85rem' }}>
                  The AI/ML microservice is currently unreachable. Results are being
                  computed using the client-side JavaScript Haversine clustering engine with identical mathematical formulations.
                </span>
              </div>
            </div>
            <Button
              size="sm"
              variant="outline"
              onClick={() => fetchHotspots(true)}
              disabled={refreshing || loading}
              style={{ borderColor: '#d97706', color: '#92400e', backgroundColor: '#fff' }}
            >
              <RotateCw size={13} className={refreshing ? 'animate-spin' : ''} style={{ marginRight: '5px' }} />
              Retry Connection
            </Button>
          </div>
        </Card>
      )}

      {/* Filter & Hyperparameter Control Panel */}
      <Card style={{ marginBottom: '1.5rem', padding: '1.25rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.5rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Sliders size={18} style={{ color: 'var(--primary-600)' }} />
            <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 700, color: 'var(--slate-800)' }}>
              Hotspot Detection Parameters & Scope
            </h3>
          </div>
          <Button variant="ghost" size="sm" onClick={resetFilters} style={{ fontSize: '0.8rem', color: 'var(--slate-600)' }}>
            Reset Filters
          </Button>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
            gap: '1rem',
          }}
        >
          {/* Clustering Mode */}
          <div>
            <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.35rem', color: 'var(--slate-700)' }}>
              Clustering Mode
            </label>
            <select
              value={mode}
              onChange={(e) => setMode(e.target.value)}
              className="form-control"
              style={{ width: '100%', fontSize: '0.85rem' }}
            >
              <option value="OVERALL">Overall Cross-Category</option>
              <option value="DEPARTMENT">Per-Department Isolated</option>
            </select>
          </div>

          {/* Department Filter */}
          <div>
            <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.35rem', color: 'var(--slate-700)' }}>
              Department Scope
            </label>
            {isDepartmentAdmin ? (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                  padding: '0.45rem 0.75rem',
                  backgroundColor: 'var(--slate-100)',
                  border: '1px solid var(--slate-300)',
                  borderRadius: '6px',
                  fontSize: '0.85rem',
                  color: 'var(--slate-700)',
                  fontWeight: 600,
                }}
              >
                <Lock size={14} style={{ color: 'var(--slate-500)' }} />
                <span>{currentDeptLabel}</span>
              </div>
            ) : (
              <select
                value={selectedDept}
                onChange={(e) => setSelectedDept(e.target.value)}
                className="form-control"
                style={{ width: '100%', fontSize: '0.85rem' }}
              >
                <option value="all">All Departments</option>
                {Object.entries(CATEGORIES).map(([key, cat]) => (
                  <option key={key} value={cat.id}>
                    {cat.name} ({cat.departmentCode || cat.departmentName})
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* District Filter */}
          <div>
            <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.35rem', color: 'var(--slate-700)' }}>
              District Filter
            </label>
            <select
              value={selectedDistrict}
              onChange={(e) => handleDistrictChange(e.target.value)}
              className="form-control"
              style={{ width: '100%', fontSize: '0.85rem' }}
            >
              <option value="all">All Districts</option>
              {districts.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>

          {/* Village Filter */}
          <div>
            <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.35rem', color: 'var(--slate-700)' }}>
              Village Filter
            </label>
            <select
              value={selectedVillage}
              onChange={(e) => setSelectedVillage(e.target.value)}
              className="form-control"
              style={{ width: '100%', fontSize: '0.85rem' }}
              disabled={selectedDistrict === 'all'}
            >
              <option value="all">
                {selectedDistrict === 'all' ? 'All Villages' : 'All Villages in District'}
              </option>
              {availableVillages.map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>
          </div>

          {/* Time Window */}
          <div>
            <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.35rem', color: 'var(--slate-700)' }}>
              Time Window Filter
            </label>
            <select
              value={timeWindow}
              onChange={(e) => setTimeWindow(e.target.value)}
              className="form-control"
              style={{ width: '100%', fontSize: '0.85rem' }}
            >
              <option value="24h">Last 24 Hours</option>
              <option value="7d">Last 7 Days</option>
              <option value="30d">Last 30 Days</option>
              <option value="ALL_TIME">All Time</option>
            </select>
          </div>

          {/* DBSCAN Eps Distance Radius */}
          <div>
            <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.35rem', color: 'var(--slate-700)' }}>
              Cluster Radius (Eps: {epsMeters}m)
            </label>
            <select
              value={epsMeters}
              onChange={(e) => setEpsMeters(Number(e.target.value))}
              className="form-control"
              style={{ width: '100%', fontSize: '0.85rem' }}
            >
              <option value={100}>100 meters (Very tight)</option>
              <option value={250}>250 meters (Neighborhood)</option>
              <option value={350}>350 meters (Optimal Municipal)</option>
              <option value={500}>500 meters (Ward scale)</option>
              <option value={1000}>1000 meters (Zone scale)</option>
            </select>
          </div>

          {/* DBSCAN Min Samples Density */}
          <div>
            <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.35rem', color: 'var(--slate-700)' }}>
              Min Density (Min Samples: {minSamples})
            </label>
            <select
              value={minSamples}
              onChange={(e) => setMinSamples(Number(e.target.value))}
              className="form-control"
              style={{ width: '100%', fontSize: '0.85rem' }}
            >
              <option value={2}>2 reports (Low threshold)</option>
              <option value={3}>3 reports (Default cluster)</option>
              <option value={5}>5 reports (Dense cluster)</option>
              <option value={10}>10 reports (Severe concentration)</option>
            </select>
          </div>
        </div>
      </Card>

      {/* Loading & Error States */}
      {loading ? (
        <Card style={{ padding: '3.5rem', textAlign: 'center' }}>
          <LoadingSpinner size="lg" />
          <h3 style={{ marginTop: '1.25rem', marginBottom: '0.25rem', fontSize: '1.1rem', color: 'var(--slate-800)' }}>
            Analyzing Municipal Complaint Locations
          </h3>
          <p style={{ margin: 0, color: 'var(--slate-500)', fontSize: '0.875rem' }}>
            Executing spherical Haversine DBSCAN clustering over {grievances.length} grievance coordinates...
          </p>
        </Card>
      ) : error ? (
        <Card style={{ padding: '2.5rem', backgroundColor: '#fef2f2', borderColor: '#fca5a5' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem', color: '#b91c1c' }}>
            <AlertTriangle size={28} />
            <div>
              <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 700 }}>Unable to Calculate Hotspots</h3>
              <p style={{ margin: '0.25rem 0 0.75rem 0', fontSize: '0.9rem', color: '#991b1b' }}>{error}</p>
              <Button size="sm" variant="danger" onClick={() => fetchHotspots(true)}>
                <RotateCw size={14} style={{ marginRight: '6px' }} />
                Retry Analysis
              </Button>
            </div>
          </div>
        </Card>
      ) : (
        <>
          {/* Summary Metric Cards (6 Cards) */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
              gap: '1.25rem',
              marginBottom: '1.5rem',
            }}
          >
            {/* Card 1: Active Hotspots */}
            <Card padding="1.25rem">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: '0.85rem', color: 'var(--slate-500)', fontWeight: 600 }}>
                  Active Hotspots
                </span>
                <MapPin size={20} style={{ color: 'var(--primary-600)' }} />
              </div>
              <div style={{ fontSize: '2rem', fontWeight: 800, marginTop: '0.5rem', color: 'var(--slate-800)' }}>
                {hotspotResult?.total_clusters || 0}
              </div>
              <div style={{ fontSize: '0.75rem', color: 'var(--slate-500)', marginTop: '0.25rem' }}>
                Discovered cluster zones
              </div>
            </Card>

            {/* Card 2: Critical Hotspots */}
            <Card padding="1.25rem">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: '0.85rem', color: 'var(--slate-500)', fontWeight: 600 }}>
                  Critical Hotspots
                </span>
                <Flame size={20} style={{ color: '#ef4444' }} />
              </div>
              <div style={{ fontSize: '2rem', fontWeight: 800, marginTop: '0.5rem', color: '#ef4444' }}>
                {hotspotResult?.hotspots?.filter((h) => (h.priority_score || h.hotspot_score) >= 70).length || 0}
              </div>
              <div style={{ fontSize: '0.75rem', color: 'var(--slate-500)', marginTop: '0.25rem' }}>
                Priority score S ≥ 70
              </div>
            </Card>

            {/* Card 3: Master Issues */}
            <Card padding="1.25rem">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: '0.85rem', color: 'var(--slate-500)', fontWeight: 600 }}>
                  Master Issues
                </span>
                <Layers size={20} style={{ color: '#8b5cf6' }} />
              </div>
              <div style={{ fontSize: '2rem', fontWeight: 800, marginTop: '0.5rem', color: '#8b5cf6' }}>
                {totalMasterIssuesInClusters}
              </div>
              <div style={{ fontSize: '0.75rem', color: 'var(--slate-500)', marginTop: '0.25rem' }}>
                In detected clusters
              </div>
            </Card>

            {/* Card 4: Citizen Reports */}
            <Card padding="1.25rem">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: '0.85rem', color: 'var(--slate-500)', fontWeight: 600 }}>
                  Citizen Reports
                </span>
                <Database size={20} style={{ color: '#0284c7' }} />
              </div>
              <div style={{ fontSize: '2rem', fontWeight: 800, marginTop: '0.5rem', color: '#0284c7' }}>
                {totalReportsInClusters}
              </div>
              <div style={{ fontSize: '0.75rem', color: 'var(--slate-500)', marginTop: '0.25rem' }}>
                {totalReportsInClusters > 0
                  ? `Across ${totalReportsInClusters} citizen reports`
                  : 'Raw report count unavailable'}
              </div>
            </Card>

            {/* Card 5: Unique Citizens */}
            <Card padding="1.25rem">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: '0.85rem', color: 'var(--slate-500)', fontWeight: 600 }}>
                  Unique Citizens
                </span>
                <Users size={20} style={{ color: '#10b981' }} />
              </div>
              <div style={{ fontSize: '2rem', fontWeight: 800, marginTop: '0.5rem', color: '#10b981' }}>
                {totalUniqueCitizensInClusters != null ? totalUniqueCitizensInClusters : 'N/A'}
              </div>
              <div style={{ fontSize: '0.75rem', color: 'var(--slate-500)', marginTop: '0.25rem' }}>
                {totalUniqueCitizensInClusters != null
                  ? `${totalUniqueCitizensInClusters} contributing citizens`
                  : 'Not available'}
              </div>
            </Card>

            {/* Card 6: Isolated Noise Reports */}
            <Card padding="1.25rem">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: '0.85rem', color: 'var(--slate-500)', fontWeight: 600 }}>
                  Noise Reports
                </span>
                <Activity size={20} style={{ color: '#64748b' }} />
              </div>
              <div style={{ fontSize: '2rem', fontWeight: 800, marginTop: '0.5rem', color: '#64748b' }}>
                {hotspotResult?.noise_count || 0}
              </div>
              <div style={{ fontSize: '0.75rem', color: 'var(--slate-500)', marginTop: '0.25rem' }}>
                {hotspotResult?.noise_percentage != null
                  ? `${hotspotResult.noise_percentage}% of filtered records (${hotspotResult.noise_count} of ${hotspotResult.total_valid_complaints})`
                  : '0%'}
              </div>
            </Card>
          </div>

          {/* Main Hotspots Layout: Table & Detail View */}
          <div className={`hotspots-main-layout ${!isPanelOpen ? 'single-column' : ''}`}>
            {/* Hotspots Table */}
            <Card padding="0" style={{ minWidth: 0 }}>
              <div
                style={{
                  padding: '1.25rem',
                  borderBottom: '1px solid var(--slate-200)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                }}
              >
                <div>
                  <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 700, color: 'var(--slate-800)' }}>
                    Detected Geospatial Hotspots ({displayedHotspots.length})
                  </h3>
                  <p style={{ margin: '0.2rem 0 0 0', fontSize: '0.8rem', color: 'var(--slate-500)' }}>
                    Ranked by Priority Score S = 0.35·Density + 0.25·Severity + 0.20·SLA + 0.20·Citizens
                  </p>
                </div>
              </div>

              {!displayedHotspots || displayedHotspots.length === 0 ? (
                <div style={{ padding: '3.5rem', textAlign: 'center', color: 'var(--slate-500)' }}>
                  <MapPin size={40} style={{ marginBottom: '0.75rem', color: 'var(--slate-300)' }} />
                  <p style={{ margin: 0, fontWeight: 700, fontSize: '1rem', color: 'var(--slate-700)' }}>
                    No geographic hotspots detected for the selected filters.
                  </p>
                  <p style={{ fontSize: '0.85rem', marginTop: '0.4rem', color: 'var(--slate-500)', maxWidth: '480px', margin: '0.4rem auto 0 auto' }}>
                    Try increasing the cluster radius (e.g. 500m), reducing minimum reports to 2, or expanding the time window to "All Time".
                  </p>
                  <Button variant="outline" size="sm" onClick={resetFilters} style={{ marginTop: '1rem' }}>
                    Reset to Recommended Defaults
                  </Button>
                </div>
              ) : (
                <div className="table-responsive" style={{ overflowX: 'auto', WebkitOverflowScrolling: 'touch', width: '100%', margin: 0, border: 'none', borderRadius: 0, boxShadow: 'none' }}>
                  <table className="table" style={{ width: '100%', minWidth: '860px', borderCollapse: 'collapse' }}>
                    <thead>
                      <tr style={{ backgroundColor: 'var(--slate-50)', textAlign: 'left', fontSize: '0.8rem', color: 'var(--slate-600)' }}>
                        <th style={{ padding: '0.8rem 1rem', minWidth: '60px' }}>Rank</th>
                        <th style={{ padding: '0.8rem 1rem', minWidth: '160px' }}>Centroid / Location</th>
                        <th style={{ padding: '0.8rem 1rem', minWidth: '130px' }}>Category / Dept</th>
                        <th style={{ padding: '0.8rem 1rem', minWidth: '100px' }}>Master Issues</th>
                        <th style={{ padding: '0.8rem 1rem', minWidth: '80px' }}>Reports</th>
                        <th style={{ padding: '0.8rem 1rem', minWidth: '80px' }}>Citizens</th>
                        <th style={{ padding: '0.8rem 1rem', minWidth: '80px' }}>Radius</th>
                        <th style={{ padding: '0.8rem 1rem', minWidth: '110px' }}>Priority Score</th>
                        <th style={{ padding: '0.8rem 1rem', minWidth: '90px', textAlign: 'right' }}>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {displayedHotspots.map((hotspot, idx) => {
                        const hotspotId = hotspot.id || hotspot.hotspot_id || hotspot.cluster_id || `HOTSPOT-${idx + 1}`;
                        const isSelected =
                          (selectedHotspot?.id || selectedHotspot?.hotspot_id || selectedHotspot?.cluster_id) ===
                          (hotspot.id || hotspot.hotspot_id || hotspot.cluster_id);
                        const cLat = hotspot.centroid?.latitude ?? hotspot.centroid?.lat ?? hotspot.centroid_lat;
                        const cLng = hotspot.centroid?.longitude ?? hotspot.centroid?.lng ?? hotspot.centroid_lng;
                        const score = hotspot.priority_score ?? hotspot.hotspot_score ?? 0;
                        const radius = hotspot.cluster_radius_meters ?? hotspot.radius_meters ?? 0;
                        const uniqueC = hotspot.unique_citizen_count ?? hotspot.unique_citizens;

                        return (
                          <tr
                            key={hotspotId}
                            onClick={() => handleHotspotAction(hotspot)}
                            style={{
                              borderBottom: '1px solid var(--slate-100)',
                              backgroundColor: isSelected ? 'rgba(59, 130, 246, 0.06)' : 'transparent',
                              cursor: 'pointer',
                              fontSize: '0.875rem',
                              transition: 'background-color 0.15s ease',
                            }}
                          >
                            <td style={{ padding: '0.8rem 1rem', fontWeight: 800 }}>#{hotspot.rank || idx + 1}</td>
                            <td style={{ padding: '0.8rem 1rem' }}>
                              <div style={{ fontWeight: 600, color: 'var(--slate-800)' }}>
                                {hotspotId}
                              </div>
                              <div style={{ fontSize: '0.75rem', color: 'var(--slate-500)', fontFamily: 'monospace' }}>
                                {cLat != null && cLng != null ? `${cLat.toFixed(5)}, ${cLng.toFixed(5)}` : 'Coordinates pending'}
                              </div>
                            </td>
                            <td style={{ padding: '0.8rem 1rem' }}>
                              <Badge variant="neutral" size="sm">
                                {hotspot.dominant_department || hotspot.department || hotspot.category || 'Overall'}
                              </Badge>
                            </td>
                            <td style={{ padding: '0.8rem 1rem', fontWeight: 700, color: '#8b5cf6' }}>
                              {hotspot.master_issue_count}
                            </td>
                            <td style={{ padding: '0.8rem 1rem', color: 'var(--slate-700)', fontWeight: 600 }}>
                              {hotspot.total_report_count ?? hotspot.total_reports ?? hotspot.master_issue_count}
                            </td>
                            <td style={{ padding: '0.8rem 1rem', color: 'var(--slate-600)' }}>
                              {uniqueC != null ? uniqueC : 'N/A'}
                            </td>
                            <td style={{ padding: '0.8rem 1rem', color: 'var(--slate-600)' }}>
                              {radius}m
                            </td>
                            <td style={{ padding: '0.8rem 1rem' }}>
                              <Badge variant={getPriorityBadgeVariant(score)}>
                                {score.toFixed(1)} / 100
                              </Badge>
                            </td>
                            <td style={{ padding: '0.8rem 1rem', textAlign: 'right' }}>
                              <Button
                                variant={isSelected ? "primary" : "ghost"}
                                size="sm"
                                style={{
                                  padding: '0.25rem 0.5rem',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  cursor: 'pointer',
                                }}
                                onClick={(e) => handleHotspotAction(hotspot, e)}
                                aria-label={`View details for ${hotspotId}`}
                                title={`View details for ${hotspotId}`}
                              >
                                <ChevronRight size={16} />
                              </Button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>

            {/* Hotspot Detailed Drawer / Command Panel */}
            {isPanelOpen && selectedHotspot && (
              <Card padding="1.25rem" className="hotspot-details-scroll" style={{ minWidth: 0, position: 'sticky', top: '5.5rem' }}>
                {/* Header */}
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'flex-start',
                    marginBottom: '1rem',
                    paddingBottom: '0.75rem',
                    borderBottom: '1px solid var(--slate-200)',
                  }}
                >
                  <div>
                    <Badge variant={getPriorityBadgeVariant(selectedHotspot.priority_score ?? selectedHotspot.hotspot_score ?? 0)} className="mb-2">
                      {getPriorityLabel(selectedHotspot.priority_score ?? selectedHotspot.hotspot_score ?? 0)}
                    </Badge>
                    <h3 style={{ margin: '0.25rem 0 0 0', fontSize: '1.25rem', fontWeight: 800, color: 'var(--slate-900)' }}>
                      #{selectedHotspot.id || selectedHotspot.hotspot_id || selectedHotspot.cluster_id}
                    </h3>
                    <div style={{ fontSize: '0.8rem', color: 'var(--slate-500)', marginTop: '0.2rem' }}>
                      {selectedHotspot.dominant_department || selectedHotspot.department || 'Municipal Zone'}
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.75rem' }}>
                    <div style={{ textAlign: 'right' }}>
                      <div style={{ fontSize: '1.75rem', fontWeight: 800, color: 'var(--primary-600)' }}>
                        {(selectedHotspot.priority_score ?? selectedHotspot.hotspot_score ?? 0).toFixed(1)}
                      </div>
                      <div style={{ fontSize: '0.7rem', color: 'var(--slate-500)', fontWeight: 600 }}>Priority Score / 100</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setIsDetailsOpen(false)}
                      style={{
                        background: 'none',
                        border: 'none',
                        cursor: 'pointer',
                        padding: '0.25rem',
                        color: 'var(--slate-400)',
                        borderRadius: '4px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        transition: 'color 0.15s ease',
                      }}
                      onMouseEnter={(e) => (e.currentTarget.style.color = 'var(--slate-700)')}
                      onMouseLeave={(e) => (e.currentTarget.style.color = 'var(--slate-400)')}
                      aria-label="Close details panel"
                      title="Close details panel"
                    >
                      <X size={18} />
                    </button>
                  </div>
                </div>

                {/* Explainable AI Summary Box */}
                <div
                  style={{
                    padding: '0.85rem',
                    backgroundColor: 'rgba(59, 130, 246, 0.05)',
                    border: '1px solid rgba(59, 130, 246, 0.2)',
                    borderRadius: '8px',
                    marginBottom: '1.25rem',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', marginBottom: '0.35rem', color: 'var(--primary-700)' }}>
                    <Info size={15} />
                    <span style={{ fontSize: '0.8rem', fontWeight: 700 }}>Why was this detected?</span>
                  </div>
                  <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--slate-700)', lineHeight: 1.45 }}>
                    {selectedHotspot.explanation ||
                      `This hotspot contains ${selectedHotspot.master_issue_count} master issues within a ${selectedHotspot.cluster_radius_meters || selectedHotspot.radius_meters}m geographic radius. The configured DBSCAN radius is ${epsMeters}m and the minimum cluster size is ${minSamples}.`}
                  </p>
                </div>

                {/* Explainable AI Priority Score Breakdown (4 Components) */}
                <div style={{ marginBottom: '1.25rem' }}>
                  <h4 style={{ margin: '0 0 0.6rem 0', fontSize: '0.85rem', fontWeight: 700, color: 'var(--slate-700)' }}>
                    Priority Component Breakdown (S = 0.35·D + 0.25·Sev + 0.20·SLA + 0.20·Cit)
                  </h4>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                    {/* Complaint Concentration */}
                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.75rem', marginBottom: '0.2rem' }}>
                        <span style={{ color: 'var(--slate-600)' }}>Complaint Concentration (35% wt):</span>
                        <strong style={{ color: 'var(--slate-800)' }}>
                          {(selectedHotspot.priority_components?.density ?? 0).toFixed(1)} / 100
                        </strong>
                      </div>
                      <div style={{ width: '100%', height: '6px', backgroundColor: 'var(--slate-100)', borderRadius: '3px', overflow: 'hidden' }}>
                        <div
                          style={{
                            width: `${Math.min(100, selectedHotspot.priority_components?.density ?? 0)}%`,
                            height: '100%',
                            backgroundColor: '#3b82f6',
                            borderRadius: '3px',
                          }}
                        />
                      </div>
                    </div>

                    {/* Problem Seriousness */}
                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.75rem', marginBottom: '0.2rem' }}>
                        <span style={{ color: 'var(--slate-600)' }}>Problem Seriousness (25% wt):</span>
                        <strong style={{ color: 'var(--slate-800)' }}>
                          {(selectedHotspot.priority_components?.severity ?? 0).toFixed(1)} / 100
                        </strong>
                      </div>
                      <div style={{ width: '100%', height: '6px', backgroundColor: 'var(--slate-100)', borderRadius: '3px', overflow: 'hidden' }}>
                        <div
                          style={{
                            width: `${Math.min(100, selectedHotspot.priority_components?.severity ?? 0)}%`,
                            height: '100%',
                            backgroundColor: '#ef4444',
                            borderRadius: '3px',
                          }}
                        />
                      </div>
                    </div>

                    {/* Complaint Delay Risk */}
                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.75rem', marginBottom: '0.2rem' }}>
                        <span style={{ color: 'var(--slate-600)' }}>Complaint Delay Risk (20% wt):</span>
                        <strong style={{ color: 'var(--slate-800)' }}>
                          {(selectedHotspot.priority_components?.sla_risk ?? selectedHotspot.priority_components?.sla ?? 0).toFixed(1)} / 100
                        </strong>
                      </div>
                      <div style={{ width: '100%', height: '6px', backgroundColor: 'var(--slate-100)', borderRadius: '3px', overflow: 'hidden' }}>
                        <div
                          style={{
                            width: `${Math.min(100, selectedHotspot.priority_components?.sla_risk ?? selectedHotspot.priority_components?.sla ?? 0)}%`,
                            height: '100%',
                            backgroundColor: '#f59e0b',
                            borderRadius: '3px',
                          }}
                        />
                      </div>
                    </div>

                    {/* People Affected */}
                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.75rem', marginBottom: '0.2rem' }}>
                        <span style={{ color: 'var(--slate-600)' }}>People Affected (20% wt):</span>
                        <strong style={{ color: 'var(--slate-800)' }}>
                          {(selectedHotspot.priority_components?.citizens ?? 0).toFixed(1)} / 100
                        </strong>
                      </div>
                      <div style={{ width: '100%', height: '6px', backgroundColor: 'var(--slate-100)', borderRadius: '3px', overflow: 'hidden' }}>
                        <div
                          style={{
                            width: `${Math.min(100, selectedHotspot.priority_components?.citizens ?? 0)}%`,
                            height: '100%',
                            backgroundColor: '#10b981',
                            borderRadius: '3px',
                          }}
                        />
                      </div>
                    </div>
                  </div>
                </div>

                {/* Core Metrics 4-Box Grid */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.65rem', marginBottom: '1.25rem' }}>
                  <div style={{ padding: '0.75rem', backgroundColor: 'var(--slate-50)', borderRadius: '8px', border: '1px solid var(--slate-100)' }}>
                    <div style={{ fontSize: '0.75rem', color: 'var(--slate-500)', fontWeight: 600 }}>Master Issues</div>
                    <div style={{ fontSize: '1.25rem', fontWeight: 800, color: '#8b5cf6', marginTop: '0.15rem' }}>
                      {selectedHotspot.master_issue_count}
                    </div>
                  </div>

                  <div style={{ padding: '0.75rem', backgroundColor: 'var(--slate-50)', borderRadius: '8px', border: '1px solid var(--slate-100)' }}>
                    <div style={{ fontSize: '0.75rem', color: 'var(--slate-500)', fontWeight: 600 }}>Total Reports</div>
                    <div style={{ fontSize: '1.25rem', fontWeight: 800, color: 'var(--slate-800)', marginTop: '0.15rem' }}>
                      {selectedHotspot.total_report_count ?? selectedHotspot.total_reports ?? selectedHotspot.master_issue_count}
                    </div>
                  </div>

                  <div style={{ padding: '0.75rem', backgroundColor: 'var(--slate-50)', borderRadius: '8px', border: '1px solid var(--slate-100)' }}>
                    <div style={{ fontSize: '0.75rem', color: 'var(--slate-500)', fontWeight: 600 }}>Unique Citizens</div>
                    <div style={{ fontSize: '1.25rem', fontWeight: 800, color: 'var(--slate-800)', marginTop: '0.15rem' }}>
                      {(selectedHotspot.unique_citizen_count ?? selectedHotspot.unique_citizens) != null
                        ? (selectedHotspot.unique_citizen_count ?? selectedHotspot.unique_citizens)
                        : 'Not available'}
                    </div>
                  </div>

                  <div style={{ padding: '0.75rem', backgroundColor: 'var(--slate-50)', borderRadius: '8px', border: '1px solid var(--slate-100)' }}>
                    <div style={{ fontSize: '0.75rem', color: 'var(--slate-500)', fontWeight: 600 }}>Cluster Radius</div>
                    <div style={{ fontSize: '1.25rem', fontWeight: 800, color: 'var(--slate-800)', marginTop: '0.15rem' }}>
                      {selectedHotspot.cluster_radius_meters ?? selectedHotspot.radius_meters}m
                    </div>
                  </div>
                </div>

                {/* Geospatial Centroid & Map Link */}
                <div style={{ marginBottom: '1.25rem' }}>
                  <h4 style={{ margin: '0 0 0.45rem 0', fontSize: '0.85rem', fontWeight: 700, color: 'var(--slate-700)' }}>
                    Geospatial Centroid
                  </h4>
                  {(() => {
                    const cLat = selectedHotspot.centroid?.latitude ?? selectedHotspot.centroid?.lat ?? selectedHotspot.centroid_lat;
                    const cLng = selectedHotspot.centroid?.longitude ?? selectedHotspot.centroid?.lng ?? selectedHotspot.centroid_lng;
                    const isValidCoords = cLat != null && cLng != null && !isNaN(cLat) && !isNaN(cLng);

                    return (
                      <div
                        style={{
                          padding: '0.75rem 0.85rem',
                          borderRadius: '8px',
                          backgroundColor: 'var(--slate-900)',
                          color: '#38bdf8',
                          fontFamily: 'monospace',
                          fontSize: '0.85rem',
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: '0.5rem',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                          <Compass size={15} style={{ color: '#38bdf8' }} />
                          <span>
                            {isValidCoords ? `${cLat.toFixed(5)}, ${cLng.toFixed(5)}` : 'Coordinates Unavailable'}
                          </span>
                        </div>
                        {isValidCoords && (
                          <div style={{ display: 'flex', gap: '0.5rem' }}>
                            <a
                              href={`https://maps.google.com/?q=${cLat},${cLng}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              style={{
                                color: '#38bdf8',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '3px',
                                textDecoration: 'none',
                                fontSize: '0.75rem',
                                padding: '2px 6px',
                                borderRadius: '4px',
                                backgroundColor: 'rgba(56, 189, 248, 0.15)',
                              }}
                              title="Open in Google Maps"
                            >
                              <span>Google Maps</span>
                              <ExternalLink size={12} />
                            </a>
                            <a
                              href={`https://www.openstreetmap.org/?mlat=${cLat}&mlon=${cLng}#map=17/${cLat}/${cLng}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              style={{
                                color: '#94a3b8',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '3px',
                                textDecoration: 'none',
                                fontSize: '0.75rem',
                                padding: '2px 6px',
                                borderRadius: '4px',
                                backgroundColor: 'rgba(148, 163, 184, 0.15)',
                              }}
                              title="Open in OpenStreetMap"
                            >
                              <span>OSM</span>
                              <ExternalLink size={12} />
                            </a>
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </div>

                {/* Geospatial Cluster Radar / Visualization Canvas */}
                <div style={{ marginBottom: '1.25rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.45rem' }}>
                    <h4 style={{ margin: 0, fontSize: '0.85rem', fontWeight: 700, color: 'var(--slate-700)' }}>
                      Spatial Dispersion Radar
                    </h4>
                    <span style={{ fontSize: '0.75rem', color: 'var(--slate-500)' }}>
                      Spread: {selectedHotspot.cluster_radius_meters ?? selectedHotspot.radius_meters}m
                    </span>
                  </div>
                  <div
                    style={{
                      height: '140px',
                      backgroundColor: 'var(--slate-950)',
                      borderRadius: '8px',
                      position: 'relative',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      overflow: 'hidden',
                      border: '1px solid var(--slate-800)',
                    }}
                  >
                    {/* SVG Radar */}
                    <svg width="100%" height="100%" viewBox="-100 -60 200 120" style={{ overflow: 'visible' }}>
                      {/* Grid circles */}
                      <circle cx="0" cy="0" r="50" fill="none" stroke="#334155" strokeWidth="1" strokeDasharray="3 3" />
                      <circle cx="0" cy="0" r="30" fill="none" stroke="#1e293b" strokeWidth="1" />
                      {/* Crosshairs */}
                      <line x1="-80" y1="0" x2="80" y2="0" stroke="#1e293b" strokeWidth="1" />
                      <line x1="0" y1="-50" x2="0" y2="50" stroke="#1e293b" strokeWidth="1" />

                      {/* Cluster Radius Boundary */}
                      <circle
                        cx="0"
                        cy="0"
                        r="45"
                        fill="rgba(59, 130, 246, 0.1)"
                        stroke="#3b82f6"
                        strokeWidth="1.5"
                      />

                      {/* Centroid Pin */}
                      <circle cx="0" cy="0" r="4" fill="#38bdf8" />
                      <circle cx="0" cy="0" r="7" fill="none" stroke="#38bdf8" strokeWidth="1" opacity="0.6" />

                      {/* Clustered issue points plotted in circle */}
                      {(selectedHotspot.clustered_grievance_ids || []).slice(0, 10).map((id, pIdx) => {
                        const count = Math.min(10, selectedHotspot.clustered_grievance_ids.length);
                        const angle = (pIdx / count) * 2 * Math.PI;
                        const distFactor = 15 + ((pIdx * 17) % 25);
                        const px = Math.cos(angle) * distFactor;
                        const py = Math.sin(angle) * distFactor;
                        return (
                          <g key={id}>
                            <circle cx={px} cy={py} r="3" fill="#ef4444" />
                          </g>
                        );
                      })}
                    </svg>

                    <div
                      style={{
                        position: 'absolute',
                        bottom: '6px',
                        right: '8px',
                        fontSize: '0.65rem',
                        color: '#64748b',
                        fontFamily: 'monospace',
                      }}
                    >
                      Centroid: 0m • Boundary: {selectedHotspot.cluster_radius_meters ?? selectedHotspot.radius_meters}m
                    </div>
                  </div>
                </div>

                {/* Clustered Grievance IDs (Expandable & Searchable) */}
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.45rem' }}>
                    <h4 style={{ margin: 0, fontSize: '0.85rem', fontWeight: 700, color: 'var(--slate-700)' }}>
                      Clustered Grievance IDs ({selectedHotspot.clustered_grievance_ids?.length || 0})
                    </h4>
                    {selectedHotspot.clustered_grievance_ids?.length > 6 && (
                      <button
                        onClick={() => setExpandedIds(!expandedIds)}
                        style={{
                          background: 'none',
                          border: 'none',
                          color: 'var(--primary-600)',
                          fontSize: '0.75rem',
                          fontWeight: 600,
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '2px',
                          padding: 0,
                        }}
                      >
                        {expandedIds ? (
                          <>
                            Show Less <ChevronUp size={13} />
                          </>
                        ) : (
                          <>
                            View All ({selectedHotspot.clustered_grievance_ids.length}) <ChevronDown size={13} />
                          </>
                        )}
                      </button>
                    )}
                  </div>

                  {/* ID Search if expanded */}
                  {expandedIds && selectedHotspot.clustered_grievance_ids?.length > 8 && (
                    <div style={{ marginBottom: '0.5rem', position: 'relative' }}>
                      <input
                        type="text"
                        placeholder="Search IDs in cluster..."
                        value={idSearchQuery}
                        onChange={(e) => setIdSearchQuery(e.target.value)}
                        className="form-control"
                        style={{ width: '100%', fontSize: '0.75rem', padding: '0.3rem 0.5rem 0.3rem 1.6rem' }}
                      />
                      <Search size={12} style={{ position: 'absolute', left: '8px', top: '50%', transform: 'translateY(-50%)', color: 'var(--slate-400)' }} />
                    </div>
                  )}

                  <div
                    style={{
                      maxHeight: expandedIds ? '220px' : '120px',
                      overflowY: 'auto',
                      display: 'flex',
                      flexWrap: 'wrap',
                      gap: '0.4rem',
                      padding: '0.6rem',
                      backgroundColor: 'var(--slate-50)',
                      borderRadius: '8px',
                      border: '1px solid var(--slate-100)',
                    }}
                  >
                    {(expandedIds ? filteredClusteredIds : (selectedHotspot.clustered_grievance_ids || []).slice(0, 6)).map((id) => (
                      <span
                        key={id}
                        onClick={() => handleCopyId(id)}
                        style={{
                          fontSize: '0.75rem',
                          padding: '0.25rem 0.5rem',
                          backgroundColor: 'var(--white)',
                          border: copiedId === id ? '1px solid #10b981' : '1px solid var(--slate-200)',
                          color: copiedId === id ? '#059669' : 'var(--slate-800)',
                          borderRadius: '4px',
                          fontFamily: 'monospace',
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                          transition: 'all 0.15s ease',
                        }}
                        title="Click to copy ID"
                      >
                        {id}
                        {copiedId === id ? <CheckCircle2 size={11} /> : <Copy size={10} style={{ opacity: 0.5 }} />}
                      </span>
                    ))}
                    {!expandedIds && selectedHotspot.clustered_grievance_ids?.length > 6 && (
                      <span
                        onClick={() => setExpandedIds(true)}
                        style={{
                          fontSize: '0.75rem',
                          padding: '0.25rem 0.5rem',
                          backgroundColor: 'var(--primary-50)',
                          color: 'var(--primary-700)',
                          borderRadius: '4px',
                          cursor: 'pointer',
                          fontWeight: 600,
                        }}
                      >
                        +{selectedHotspot.clustered_grievance_ids.length - 6} more
                      </span>
                    )}
                  </div>
                </div>
              </Card>
            )}
          </div>
        </>
      )}
    </div>
  );
};

export default AdminHotspotsPage;
