import React, { useState, useEffect } from 'react';
import { Card } from '../../components/common/Card';
import { Button } from '../../components/common/Button';
import { StatusBadge, SeverityBadge } from '../../components/common/Badge';
import { LoadingSpinner } from '../../components/common/LoadingSpinner';
import { analyticsService } from '../../services/analytics/analyticsService.js';
import { grievanceService } from '../../services/firebase/grievanceService.js';
import { useAuth } from '../../context/AuthContext';
import { getDistricts, getVillagesForDistrict } from '../../models/locationMaster.js';
import { CATEGORIES } from '../../models/schema.js';
import {
  MapPin,
  Building2,
  Clock,
  ArrowLeft,
  ChevronRight,
  TrendingUp,
  TrendingDown,
  Minus,
  Search,
  Filter,
  BarChart3,
  CheckCircle2,
  AlertTriangle,
  RotateCw,
  Eye,
  Shield,
  Layers,
  Flame,
  ShieldAlert,
} from 'lucide-react';

export const AdminDistrictsPage = () => {
  const { currentUser, isDepartmentAdmin, isSuperAdmin } = useAuth();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);

  // Drill-down navigation levels:
  // 1. Level 1: 'OVERVIEW' (All Districts)
  // 2. Level 2: 'DISTRICT_DETAIL' (Selected District -> All Villages)
  // 3. Level 3: 'VILLAGE_DETAIL' (Selected Village Dashboard & Grievances)
  const [currentLevel, setCurrentLevel] = useState('OVERVIEW');
  const [selectedDistrictName, setSelectedDistrictName] = useState(null);
  const [selectedVillageName, setSelectedVillageName] = useState(null);

  // Data states
  const [districtSummaryData, setDistrictSummaryData] = useState(null);
  const [villageSummaryData, setVillageSummaryData] = useState(null);

  // Filters
  const [selectedDept, setSelectedDept] = useState('all');
  const [selectedDateRange, setSelectedDateRange] = useState('all_time');
  const [searchQuery, setSearchQuery] = useState('');

  // Fetch Level 1: District Summary
  const fetchDistrictSummary = async (isManual = false) => {
    if (isManual) setRefreshing(true);
    else setLoading(true);
    setError(null);

    try {
      const data = await analyticsService.getDistrictSummary(currentUser, {
        departmentId: selectedDept,
        dateRange: selectedDateRange,
      });
      setDistrictSummaryData(data);
    } catch (err) {
      console.error('Error fetching district summary:', err);
      setError(err.message || 'Failed to load district administrative data.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  // Fetch Level 2 & 3: Village Summary for selected district
  const fetchVillageSummary = async (districtName) => {
    setLoading(true);
    setError(null);

    try {
      const data = await analyticsService.getVillageSummary(currentUser, districtName, {
        departmentId: selectedDept,
        dateRange: selectedDateRange,
      });
      setVillageSummaryData(data);
    } catch (err) {
      console.error('Error fetching village summary:', err);
      setError(err.message || `Failed to load village data for District ${districtName}.`);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (currentUser) {
      fetchDistrictSummary();
    }
  }, [currentUser, selectedDept, selectedDateRange]);

  // Handlers for Drill-down navigation
  const handleSelectDistrict = (districtName) => {
    setSelectedDistrictName(districtName);
    setSelectedVillageName(null);
    setCurrentLevel('DISTRICT_DETAIL');
    fetchVillageSummary(districtName);
  };

  const handleSelectVillage = (villageName) => {
    setSelectedVillageName(villageName);
    setCurrentLevel('VILLAGE_DETAIL');
  };

  const handleBackToDistricts = () => {
    setSelectedDistrictName(null);
    setSelectedVillageName(null);
    setCurrentLevel('OVERVIEW');
    setVillageSummaryData(null);
  };

  const handleBackToVillages = () => {
    setSelectedVillageName(null);
    setCurrentLevel('DISTRICT_DETAIL');
  };

  // Filtered districts list for Search
  const filteredDistricts = (districtSummaryData?.districts || []).filter((d) => {
    if (!searchQuery.trim()) return true;
    return d.districtName.toLowerCase().includes(searchQuery.toLowerCase());
  });

  // Filtered villages list for Search
  const filteredVillages = (villageSummaryData?.villages || []).filter((v) => {
    if (!searchQuery.trim()) return true;
    return v.villageName.toLowerCase().includes(searchQuery.toLowerCase());
  });

  // Target village for Level 3
  const activeVillageData = (villageSummaryData?.villages || []).find(
    (v) => v.villageName === selectedVillageName
  );

  const factualHighlights = districtSummaryData?.factualHighlights;

  return (
    <div>
      {/* Page Header with Breadcrumb */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '1.75rem', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          {/* Breadcrumb Navigation */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.85rem', color: 'var(--slate-500)', marginBottom: '0.4rem' }}>
            <span
              style={{ cursor: currentLevel !== 'OVERVIEW' ? 'pointer' : 'default', color: currentLevel !== 'OVERVIEW' ? 'var(--primary-700)' : 'inherit', fontWeight: 600 }}
              onClick={currentLevel !== 'OVERVIEW' ? handleBackToDistricts : undefined}
            >
              Districts Intelligence
            </span>
            {selectedDistrictName && (
              <>
                <ChevronRight size={14} />
                <span
                  style={{ cursor: currentLevel === 'VILLAGE_DETAIL' ? 'pointer' : 'default', color: currentLevel === 'VILLAGE_DETAIL' ? 'var(--primary-700)' : 'inherit', fontWeight: 600 }}
                  onClick={currentLevel === 'VILLAGE_DETAIL' ? handleBackToVillages : undefined}
                >
                  {selectedDistrictName} District
                </span>
              </>
            )}
            {selectedVillageName && (
              <>
                <ChevronRight size={14} />
                <span style={{ fontWeight: 700, color: 'var(--slate-800)' }}>
                  {selectedVillageName}
                </span>
              </>
            )}
          </div>

          <h1 style={{ fontSize: '1.75rem', margin: 0, color: 'var(--slate-900)' }}>
            {currentLevel === 'OVERVIEW' && 'District Administrative Intelligence'}
            {currentLevel === 'DISTRICT_DETAIL' && `${selectedDistrictName} District Administrative Dashboard`}
            {currentLevel === 'VILLAGE_DETAIL' && `${selectedVillageName} Village Administrative Intelligence`}
          </h1>
          <p style={{ color: 'var(--slate-500)', fontSize: '0.9rem', margin: 0 }}>
            {currentLevel === 'OVERVIEW' && 'High-level municipal drill-down by District → Village → Grievances. Derived 100% from live verified records.'}
            {currentLevel === 'DISTRICT_DETAIL' && `Village-level breakdown and performance metrics across ${selectedDistrictName} District.`}
            {currentLevel === 'VILLAGE_DETAIL' && `Granular grievance monitoring, resolution rates, and SLA adherence for ${selectedVillageName}.`}
          </p>
        </div>

        {/* Global Controls */}
        <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center', flexWrap: 'wrap' }}>
          {currentLevel !== 'OVERVIEW' && (
            <Button
              variant="outline"
              size="sm"
              icon={ArrowLeft}
              onClick={currentLevel === 'VILLAGE_DETAIL' ? handleBackToVillages : handleBackToDistricts}
            >
              {currentLevel === 'VILLAGE_DETAIL' ? `Back to ${selectedDistrictName}` : 'Back to All Districts'}
            </Button>
          )}

          <Button
            variant="secondary"
            size="sm"
            icon={RotateCw}
            loading={refreshing}
            disabled={loading || refreshing}
            onClick={() => {
              if (currentLevel === 'OVERVIEW') fetchDistrictSummary(true);
              else fetchVillageSummary(selectedDistrictName);
            }}
          >
            Refresh Data
          </Button>
        </div>
      </div>

      {/* Filter Bar */}
      <Card style={{ marginBottom: '1.5rem', padding: '1rem 1.25rem' }}>
        <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'center' }}>
            <div style={{ position: 'relative' }}>
              <input
                type="text"
                placeholder={currentLevel === 'OVERVIEW' ? 'Search district...' : 'Search village...'}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="form-input"
                style={{ width: '220px', paddingLeft: '2rem' }}
              />
              <Search size={15} style={{ position: 'absolute', left: '0.65rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--slate-400)' }} />
            </div>

            {/* Department Filter (Only for Super Admin; Dept Admin is locked) */}
            {isSuperAdmin && (
              <select
                value={selectedDept}
                onChange={(e) => setSelectedDept(e.target.value)}
                className="form-select"
                style={{ width: 'auto' }}
              >
                <option value="all">All Municipal Departments</option>
                {Object.values(CATEGORIES).map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.departmentName}
                  </option>
                ))}
              </select>
            )}

            <select
              value={selectedDateRange}
              onChange={(e) => setSelectedDateRange(e.target.value)}
              className="form-select"
              style={{ width: 'auto' }}
            >
              <option value="all_time">All Time</option>
              <option value="today">Today</option>
              <option value="last_7_days">Last 7 Days</option>
              <option value="last_30_days">Last 30 Days</option>
            </select>
          </div>

          <div style={{ fontSize: '0.8rem', color: 'var(--slate-500)' }}>
            Location Hierarchy: <strong>DISTRICT → VILLAGE → GPS</strong>
          </div>
        </div>
      </Card>

      {error && (
        <div style={{ padding: '0.75rem 1rem', background: 'var(--danger-bg)', border: '1px solid var(--danger-border)', borderRadius: 'var(--radius-md)', color: 'var(--danger-text)', fontSize: '0.85rem', marginBottom: '1.25rem' }}>
          {error}
        </div>
      )}

      {loading ? (
        <LoadingSpinner message="Calculating dynamic district intelligence..." />
      ) : (
        <>
          {/* =========================================================================
              LEVEL 1: ALL DISTRICTS OVERVIEW
              ========================================================================= */}
          {currentLevel === 'OVERVIEW' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
              {/* Dynamic Neutral Factual Highlights (No subjective "best/worst") */}
              {factualHighlights && (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem' }}>
                  <Card style={{ borderLeft: '4px solid var(--primary-600)' }}>
                    <div style={{ fontSize: '0.75rem', color: 'var(--slate-500)', textTransform: 'uppercase', fontWeight: 600 }}>
                      Highest Complaint Volume
                    </div>
                    <div style={{ fontSize: '1.35rem', fontWeight: 700, color: 'var(--slate-900)', marginTop: '0.2rem' }}>
                      {factualHighlights.highestVolumeDistrict}
                    </div>
                    <div style={{ fontSize: '0.8rem', color: 'var(--slate-500)', marginTop: '0.15rem' }}>
                      {factualHighlights.highestVolumeCount} Total Grievances
                    </div>
                  </Card>

                  <Card style={{ borderLeft: '4px solid var(--success-solid)' }}>
                    <div style={{ fontSize: '0.75rem', color: 'var(--slate-500)', textTransform: 'uppercase', fontWeight: 600 }}>
                      Highest Resolution Count
                    </div>
                    <div style={{ fontSize: '1.35rem', fontWeight: 700, color: 'var(--slate-900)', marginTop: '0.2rem' }}>
                      {factualHighlights.highestResolvedDistrict}
                    </div>
                    <div style={{ fontSize: '0.8rem', color: 'var(--slate-500)', marginTop: '0.15rem' }}>
                      {factualHighlights.highestResolvedCount} Verified & Closed
                    </div>
                  </Card>

                  <Card style={{ borderLeft: '4px solid var(--warning-solid)' }}>
                    <div style={{ fontSize: '0.75rem', color: 'var(--slate-500)', textTransform: 'uppercase', fontWeight: 600 }}>
                      Highest Pending Count
                    </div>
                    <div style={{ fontSize: '1.35rem', fontWeight: 700, color: 'var(--slate-900)', marginTop: '0.2rem' }}>
                      {factualHighlights.highestPendingDistrict}
                    </div>
                    <div style={{ fontSize: '0.8rem', color: 'var(--slate-500)', marginTop: '0.15rem' }}>
                      {factualHighlights.highestPendingCount} Pending Action
                    </div>
                  </Card>

                  <Card style={{ borderLeft: '4px solid var(--danger-solid)' }}>
                    <div style={{ fontSize: '0.75rem', color: 'var(--slate-500)', textTransform: 'uppercase', fontWeight: 600 }}>
                      Most SLA Breaches
                    </div>
                    <div style={{ fontSize: '1.35rem', fontWeight: 700, color: 'var(--danger-text)', marginTop: '0.2rem' }}>
                      {factualHighlights.mostSlaBreachesDistrict}
                    </div>
                    <div style={{ fontSize: '0.8rem', color: 'var(--slate-500)', marginTop: '0.15rem' }}>
                      {factualHighlights.mostSlaBreachesCount} Breached Deadlines
                    </div>
                  </Card>
                </div>
              )}

              {/* Districts Performance Table */}
              <Card>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.5rem' }}>
                  <div style={{ fontWeight: 700, fontSize: '1.05rem', color: 'var(--slate-900)' }}>
                    Tamil Nadu Municipal Districts ({filteredDistricts.length})
                  </div>
                  <div style={{ fontSize: '0.8rem', color: 'var(--slate-500)' }}>
                    Click a district row to drill-down into its administrative villages
                  </div>
                </div>

                <div className="table-responsive" style={{ overflowX: 'auto', WebkitOverflowScrolling: 'touch', width: '100%', margin: 0, border: 'none', borderRadius: 0, boxShadow: 'none' }}>
                  <table style={{ width: '100%', minWidth: '950px', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.875rem' }}>
                    <thead>
                      <tr style={{ borderBottom: '2px solid var(--slate-200)', background: 'var(--slate-50)', color: 'var(--slate-600)' }}>
                        <th style={{ padding: '0.75rem 1rem', minWidth: '130px' }}>District</th>
                        <th style={{ padding: '0.75rem 1rem', minWidth: '120px' }}>Total Grievances</th>
                        <th style={{ padding: '0.75rem 1rem', minWidth: '90px' }}>Resolved</th>
                        <th style={{ padding: '0.75rem 1rem', minWidth: '90px' }}>Pending</th>
                        <th style={{ padding: '0.75rem 1rem', minWidth: '100px' }}>In Progress</th>
                        <th style={{ padding: '0.75rem 1rem', minWidth: '110px' }}>Resolution Rate</th>
                        <th style={{ padding: '0.75rem 1rem', minWidth: '110px' }}>SLA Breaches</th>
                        <th style={{ padding: '0.75rem 1rem', minWidth: '120px' }}>Complaint Trend</th>
                        <th style={{ padding: '0.75rem 1rem', minWidth: '90px', textAlign: 'right' }}>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredDistricts.map((d) => (
                        <tr
                          key={d.districtName}
                          onClick={() => handleSelectDistrict(d.districtName)}
                          style={{
                            borderBottom: '1px solid var(--slate-200)',
                            cursor: 'pointer',
                            transition: 'background-color 0.15s ease',
                          }}
                          onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = 'var(--slate-50)')}
                          onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
                        >
                          <td style={{ padding: '0.85rem 1rem', fontWeight: 600, color: 'var(--slate-900)' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                              <MapPin size={15} style={{ color: 'var(--primary-600)' }} />
                              {d.districtName}
                            </div>
                          </td>
                          <td style={{ padding: '0.85rem 1rem', fontWeight: 600 }}>{d.total}</td>
                          <td style={{ padding: '0.85rem 1rem', color: 'var(--success-text)', fontWeight: 600 }}>{d.resolved}</td>
                          <td style={{ padding: '0.85rem 1rem', color: d.pending > 0 ? 'var(--warning-text)' : 'var(--slate-500)' }}>{d.pending}</td>
                          <td style={{ padding: '0.85rem 1rem', color: 'var(--primary-700)' }}>{d.inProgress}</td>
                          <td style={{ padding: '0.85rem 1rem' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                              <span style={{ fontWeight: 600 }}>{d.resolutionRate}%</span>
                              <div style={{ width: '50px', height: '6px', background: 'var(--slate-200)', borderRadius: '3px', overflow: 'hidden' }}>
                                <div style={{ width: `${d.resolutionRate}%`, height: '100%', background: d.resolutionRate >= 70 ? 'var(--success-solid)' : d.resolutionRate >= 40 ? 'var(--warning-solid)' : 'var(--danger-solid)' }} />
                              </div>
                            </div>
                          </td>
                          <td style={{ padding: '0.85rem 1rem', color: d.slaBreaches > 0 ? 'var(--danger-text)' : 'var(--slate-500)', fontWeight: d.slaBreaches > 0 ? 700 : 400 }}>
                            {d.slaBreaches}
                          </td>
                          <td style={{ padding: '0.85rem 1rem' }}>
                            {d.trend === 'INCREASING' && (
                              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.2rem', color: 'var(--danger-text)', fontSize: '0.785rem', fontWeight: 600 }}>
                                <TrendingUp size={13} /> Increasing
                              </span>
                            )}
                            {d.trend === 'DECREASING' && (
                              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.2rem', color: 'var(--success-text)', fontSize: '0.785rem', fontWeight: 600 }}>
                                <TrendingDown size={13} /> Decreasing
                              </span>
                            )}
                            {d.trend === 'STABLE' && (
                              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.2rem', color: 'var(--slate-500)', fontSize: '0.785rem' }}>
                                <Minus size={13} /> Stable
                              </span>
                            )}
                          </td>
                          <td style={{ padding: '0.85rem 1rem', textAlign: 'right' }}>
                            <Button variant="outline" size="sm" icon={ChevronRight}>
                              View Villages
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            </div>
          )}

          {/* =========================================================================
              LEVEL 2: DISTRICT DETAIL → ALL VILLAGES IN DISTRICT
              ========================================================================= */}
          {currentLevel === 'DISTRICT_DETAIL' && villageSummaryData && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
              {/* District KPI Summary */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1rem' }}>
                <Card>
                  <div style={{ fontSize: '0.75rem', color: 'var(--slate-500)', textTransform: 'uppercase', fontWeight: 600 }}>Total Complaints</div>
                  <div style={{ fontSize: '1.5rem', fontWeight: 700, color: 'var(--slate-900)', marginTop: '0.2rem' }}>
                    {villageSummaryData.totalComplaints}
                  </div>
                  <div style={{ fontSize: '0.8rem', color: 'var(--slate-500)' }}>In {selectedDistrictName} District</div>
                </Card>

                <Card>
                  <div style={{ fontSize: '0.75rem', color: 'var(--slate-500)', textTransform: 'uppercase', fontWeight: 600 }}>Resolved Complaints</div>
                  <div style={{ fontSize: '1.5rem', fontWeight: 700, color: 'var(--success-text)', marginTop: '0.2rem' }}>
                    {villageSummaryData.totalResolved}
                  </div>
                  <div style={{ fontSize: '0.8rem', color: 'var(--slate-500)' }}>Verified & Archived</div>
                </Card>

                <Card>
                  <div style={{ fontSize: '0.75rem', color: 'var(--slate-500)', textTransform: 'uppercase', fontWeight: 600 }}>Pending Complaints</div>
                  <div style={{ fontSize: '1.5rem', fontWeight: 700, color: 'var(--warning-text)', marginTop: '0.2rem' }}>
                    {villageSummaryData.totalPending}
                  </div>
                  <div style={{ fontSize: '0.8rem', color: 'var(--slate-500)' }}>Requiring Department Action</div>
                </Card>

                <Card>
                  <div style={{ fontSize: '0.75rem', color: 'var(--slate-500)', textTransform: 'uppercase', fontWeight: 600 }}>Resolution Compliance</div>
                  <div style={{ fontSize: '1.5rem', fontWeight: 700, color: 'var(--primary-700)', marginTop: '0.2rem' }}>
                    {villageSummaryData.resolutionRate}%
                  </div>
                  <div style={{ fontSize: '0.8rem', color: 'var(--slate-500)' }}>District Resolution Rate</div>
                </Card>
              </div>

              {/* Villages Table for District */}
              <Card>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.5rem' }}>
                  <div style={{ fontWeight: 700, fontSize: '1.05rem', color: 'var(--slate-900)' }}>
                    Villages in {selectedDistrictName} District ({filteredVillages.length})
                  </div>
                  <div style={{ fontSize: '0.8rem', color: 'var(--slate-500)' }}>
                    Select a village to view granular grievances, hotspots, and anomaly alerts
                  </div>
                </div>

                <div className="table-responsive" style={{ overflowX: 'auto', WebkitOverflowScrolling: 'touch', width: '100%', margin: 0, border: 'none', borderRadius: 0, boxShadow: 'none' }}>
                  <table style={{ width: '100%', minWidth: '850px', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.875rem' }}>
                    <thead>
                      <tr style={{ borderBottom: '2px solid var(--slate-200)', background: 'var(--slate-50)', color: 'var(--slate-600)' }}>
                        <th style={{ padding: '0.75rem 1rem', minWidth: '150px' }}>Village / Local Area</th>
                        <th style={{ padding: '0.75rem 1rem', minWidth: '80px' }}>Total</th>
                        <th style={{ padding: '0.75rem 1rem', minWidth: '80px' }}>Resolved</th>
                        <th style={{ padding: '0.75rem 1rem', minWidth: '80px' }}>Pending</th>
                        <th style={{ padding: '0.75rem 1rem', minWidth: '95px' }}>In Progress</th>
                        <th style={{ padding: '0.75rem 1rem', minWidth: '110px' }}>Resolution Rate</th>
                        <th style={{ padding: '0.75rem 1rem', minWidth: '100px' }}>SLA Breaches</th>
                        <th style={{ padding: '0.75rem 1rem', minWidth: '90px', textAlign: 'right' }}>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredVillages.map((v) => (
                        <tr
                          key={v.villageName}
                          onClick={() => handleSelectVillage(v.villageName)}
                          style={{
                            borderBottom: '1px solid var(--slate-200)',
                            cursor: 'pointer',
                            transition: 'background-color 0.15s ease',
                          }}
                          onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = 'var(--slate-50)')}
                          onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
                        >
                          <td style={{ padding: '0.85rem 1rem', fontWeight: 600, color: 'var(--slate-900)' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                              <MapPin size={14} style={{ color: 'var(--primary-600)' }} />
                              {v.villageName}
                            </div>
                          </td>
                          <td style={{ padding: '0.85rem 1rem', fontWeight: 600 }}>{v.total}</td>
                          <td style={{ padding: '0.85rem 1rem', color: 'var(--success-text)', fontWeight: 600 }}>{v.resolved}</td>
                          <td style={{ padding: '0.85rem 1rem', color: v.pending > 0 ? 'var(--warning-text)' : 'var(--slate-500)' }}>{v.pending}</td>
                          <td style={{ padding: '0.85rem 1rem', color: 'var(--primary-700)' }}>{v.inProgress}</td>
                          <td style={{ padding: '0.85rem 1rem' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                              <span style={{ fontWeight: 600 }}>{v.resolutionRate}%</span>
                              <div style={{ width: '45px', height: '6px', background: 'var(--slate-200)', borderRadius: '3px', overflow: 'hidden' }}>
                                <div style={{ width: `${v.resolutionRate}%`, height: '100%', background: v.resolutionRate >= 70 ? 'var(--success-solid)' : v.resolutionRate >= 40 ? 'var(--warning-solid)' : 'var(--danger-solid)' }} />
                              </div>
                            </div>
                          </td>
                          <td style={{ padding: '0.85rem 1rem', color: v.slaBreaches > 0 ? 'var(--danger-text)' : 'var(--slate-500)', fontWeight: v.slaBreaches > 0 ? 700 : 400 }}>
                            {v.slaBreaches}
                          </td>
                          <td style={{ padding: '0.85rem 1rem', textAlign: 'right' }}>
                            <Button variant="outline" size="sm" icon={ChevronRight}>
                              Village Dashboard
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            </div>
          )}

          {/* =========================================================================
              LEVEL 3: VILLAGE DETAIL DASHBOARD & GRIEVANCES
              ========================================================================= */}
          {currentLevel === 'VILLAGE_DETAIL' && activeVillageData && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
              {/* Village Metrics Strip */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '1rem' }}>
                <Card>
                  <div style={{ fontSize: '0.75rem', color: 'var(--slate-500)', textTransform: 'uppercase', fontWeight: 600 }}>Total Grievances</div>
                  <div style={{ fontSize: '1.4rem', fontWeight: 700, color: 'var(--slate-900)', marginTop: '0.2rem' }}>
                    {activeVillageData.total}
                  </div>
                </Card>

                <Card>
                  <div style={{ fontSize: '0.75rem', color: 'var(--slate-500)', textTransform: 'uppercase', fontWeight: 600 }}>Resolved</div>
                  <div style={{ fontSize: '1.4rem', fontWeight: 700, color: 'var(--success-text)', marginTop: '0.2rem' }}>
                    {activeVillageData.resolved}
                  </div>
                </Card>

                <Card>
                  <div style={{ fontSize: '0.75rem', color: 'var(--slate-500)', textTransform: 'uppercase', fontWeight: 600 }}>Pending</div>
                  <div style={{ fontSize: '1.4rem', fontWeight: 700, color: 'var(--warning-text)', marginTop: '0.2rem' }}>
                    {activeVillageData.pending}
                  </div>
                </Card>

                <Card>
                  <Card style={{ margin: 0, padding: 0, border: 'none', background: 'transparent' }}>
                    <div style={{ fontSize: '0.75rem', color: 'var(--slate-500)', textTransform: 'uppercase', fontWeight: 600 }}>In Progress</div>
                    <div style={{ fontSize: '1.4rem', fontWeight: 700, color: 'var(--primary-700)', marginTop: '0.2rem' }}>
                      {activeVillageData.inProgress}
                    </div>
                  </Card>
                </Card>

                <Card>
                  <div style={{ fontSize: '0.75rem', color: 'var(--slate-500)', textTransform: 'uppercase', fontWeight: 600 }}>Resolution Rate</div>
                  <div style={{ fontSize: '1.4rem', fontWeight: 700, color: 'var(--slate-800)', marginTop: '0.2rem' }}>
                    {activeVillageData.resolutionRate}%
                  </div>
                </Card>

                <Card>
                  <div style={{ fontSize: '0.75rem', color: 'var(--slate-500)', textTransform: 'uppercase', fontWeight: 600 }}>SLA Breaches</div>
                  <div style={{ fontSize: '1.4rem', fontWeight: 700, color: activeVillageData.slaBreaches > 0 ? 'var(--danger-text)' : 'var(--slate-700)', marginTop: '0.2rem' }}>
                    {activeVillageData.slaBreaches}
                  </div>
                </Card>
              </div>

              {/* Department & Category Distribution in Village */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '1.25rem' }}>
                <Card>
                  <div style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--slate-800)', marginBottom: '0.75rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                    <Building2 size={16} style={{ color: 'var(--primary-600)' }} />
                    Department Distribution in {activeVillageData.villageName}
                  </div>
                  {Object.keys(activeVillageData.departmentDistribution).length === 0 ? (
                    <p style={{ color: 'var(--slate-500)', fontSize: '0.85rem' }}>No grievances reported for this village.</p>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                      {Object.entries(activeVillageData.departmentDistribution).map(([dept, count]) => (
                        <div key={dept} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.85rem' }}>
                          <span style={{ color: 'var(--slate-700)', textTransform: 'capitalize' }}>{dept}</span>
                          <span style={{ fontWeight: 700, color: 'var(--slate-900)' }}>{count}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </Card>

                <Card>
                  <div style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--slate-800)', marginBottom: '0.75rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                    <Layers size={16} style={{ color: 'var(--primary-600)' }} />
                    Category Distribution in {activeVillageData.villageName}
                  </div>
                  {Object.keys(activeVillageData.categoryDistribution).length === 0 ? (
                    <p style={{ color: 'var(--slate-500)', fontSize: '0.85rem' }}>No grievances reported for this village.</p>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                      {Object.entries(activeVillageData.categoryDistribution).map(([cat, count]) => (
                        <div key={cat} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.85rem' }}>
                          <span style={{ color: 'var(--slate-700)', textTransform: 'capitalize' }}>{cat}</span>
                          <span style={{ fontWeight: 700, color: 'var(--slate-900)' }}>{count}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </Card>
              </div>

              {/* Individual Grievances in this Village */}
              <Card>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.5rem' }}>
                  <div style={{ fontWeight: 700, fontSize: '1.05rem', color: 'var(--slate-900)' }}>
                    Grievance Records in {activeVillageData.villageName} ({activeVillageData.grievances.length})
                  </div>
                </div>

                {activeVillageData.grievances.length === 0 ? (
                  <p style={{ color: 'var(--slate-500)', textAlign: 'center', padding: '2rem 1rem' }}>
                    No grievance records found for this village in the selected period.
                  </p>
                ) : (
                  <div style={{ overflowX: 'auto' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.875rem' }}>
                      <thead>
                        <tr style={{ borderBottom: '2px solid var(--slate-200)', background: 'var(--slate-50)', color: 'var(--slate-600)' }}>
                          <th style={{ padding: '0.75rem 1rem' }}>ID</th>
                          <th style={{ padding: '0.75rem 1rem' }}>Title</th>
                          <th style={{ padding: '0.75rem 1rem' }}>Category</th>
                          <th style={{ padding: '0.75rem 1rem' }}>Status</th>
                          <th style={{ padding: '0.75rem 1rem' }}>AI Severity</th>
                          <th style={{ padding: '0.75rem 1rem' }}>Priority</th>
                          <th style={{ padding: '0.75rem 1rem' }}>Reported Date</th>
                        </tr>
                      </thead>
                      <tbody>
                        {activeVillageData.grievances.map((g) => (
                          <tr key={g.id || g.grievanceId} style={{ borderBottom: '1px solid var(--slate-200)' }}>
                            <td style={{ padding: '0.75rem 1rem', fontFamily: 'var(--font-mono)', fontWeight: 600, color: 'var(--primary-700)' }}>
                              {g.grievanceId || g.id}
                            </td>
                            <td style={{ padding: '0.75rem 1rem', fontWeight: 600, color: 'var(--slate-900)' }}>
                              {g.title}
                            </td>
                            <td style={{ padding: '0.75rem 1rem', textTransform: 'capitalize' }}>
                              {g.categoryId}
                            </td>
                            <td style={{ padding: '0.75rem 1rem' }}>
                              <StatusBadge status={g.status} />
                            </td>
                            <td style={{ padding: '0.75rem 1rem' }}>
                              <SeverityBadge severity={g.aiSeverity || g.severity} />
                            </td>
                            <td style={{ padding: '0.75rem 1rem', fontWeight: 600 }}>
                              {g.priorityScore || 50}
                            </td>
                            <td style={{ padding: '0.75rem 1rem', color: 'var(--slate-500)' }}>
                              {g.createdAt ? new Date(g.createdAt).toLocaleDateString() : 'Recent'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Card>
            </div>
          )}
        </>
      )}
    </div>
  );
};
