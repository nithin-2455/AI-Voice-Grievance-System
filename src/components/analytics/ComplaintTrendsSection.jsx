/**
 * @file ComplaintTrendsSection.jsx
 * @description Interactive Complaint Trends & Time-Series Analytics component for NagarMitra AI.
 *
 * Features:
 * 1. Responsive SVG dual-line chart showing complaint intake and resolution volume over time.
 * 2. Time granularity selector: Daily, Weekly, Monthly.
 * 3. Date range filter with standard presets (Last 7 Days, Last 30 Days, Last 90 Days, This Year, All Time)
 *    plus interactive Custom Range date pickers.
 * 4. Department and complaint-status filters with automatic Department Admin scoping.
 * 5. Mode toggle: Master Issues Mode (Unique) vs All Citizen Reports Mode (Total submissions).
 * 6. Summary cards for Total Complaints, Resolved Complaints, Pending Complaints, and Resolution Rate
 *    with period-over-period comparisons (delta and percentage change) against the previous equivalent period.
 * 7. Interactive points, hover tooltips, and chronological data table.
 */

import React, { useState, useMemo } from 'react';
import { Card } from '../common/Card';
import { Button } from '../common/Button';
import { CATEGORIES, COMPLAINT_STATUS } from '../../models/schema.js';
import {
  TrendingUp,
  TrendingDown,
  Minus,
  Calendar,
  Filter,
  Layers,
  Shield,
  Users,
  CheckCircle2,
  Clock,
  RotateCcw,
  BarChart2,
  Info,
  ChevronRight,
  Eye,
  FileSpreadsheet,
  AlertCircle,
} from 'lucide-react';

import {
  TREND_DATE_RANGES,
  TREND_GRANULARITY,
  parseComplaintDate,
  resolveDateRange,
  filterComplaintsForTrends,
  calculateSummaryMetrics,
  calculatePeriodComparison,
  aggregateComplaintsToTimeSeries,
  formatHumanDate,
} from '../../services/analytics/trendAnalyticsService.js';

export const ComplaintTrendsSection = ({
  complaints = [],
  currentUser = null,
  isDepartmentAdmin = false,
  isSuperAdmin = true,
  initialFilters = {},
  refreshKey = 0,
}) => {
  // 1. Mode Toggle: 'MASTER_ISSUES' (count each unique issue once) vs 'ALL_CITIZEN_REPORTS' (include duplicate citizen submissions)
  const [viewMode, setViewMode] = useState('MASTER_ISSUES');

  // 2. Time Granularity: 'daily' | 'weekly' | 'monthly'
  const [granularity, setGranularity] = useState(TREND_GRANULARITY.DAILY);

  // 3. Date Range Filter
  const [dateRangeKey, setDateRangeKey] = useState(initialFilters.dateRange || TREND_DATE_RANGES.LAST_30_DAYS);
  const [customStartDate, setCustomStartDate] = useState('');
  const [customEndDate, setCustomEndDate] = useState('');

  // 4. Department & Status Filters
  const [selectedDept, setSelectedDept] = useState(
    isDepartmentAdmin ? currentUser?.departmentId || 'all' : initialFilters.departmentId || 'all'
  );
  const [selectedStatus, setSelectedStatus] = useState(initialFilters.status || 'all');

  // 5. Chart display toggles
  const [showTotalLine, setShowTotalLine] = useState(true);
  const [showResolvedLine, setShowResolvedLine] = useState(true);
  const [hoveredIndex, setHoveredIndex] = useState(null);

  // Compute resolved Date Range for current and previous equivalent period
  const dateRangeConfig = useMemo(() => {
    return resolveDateRange(dateRangeKey, customStartDate, customEndDate);
  }, [dateRangeKey, customStartDate, customEndDate]);

  // Security enforcement: Department admin is locked to their assigned department
  const effectiveDept = isDepartmentAdmin ? currentUser?.departmentId || 'all' : selectedDept;

  // Filter complaints for Current Period
  const { filteredComplaints: currentComplaints, excludedMissingDateCount } = useMemo(() => {
    return filterComplaintsForTrends(complaints, {
      departmentId: effectiveDept,
      status: selectedStatus,
      mode: viewMode,
      startDate: dateRangeConfig.startDate,
      endDate: dateRangeConfig.endDate,
    });
  }, [complaints, effectiveDept, selectedStatus, viewMode, dateRangeConfig]);

  // Filter complaints for Previous Equivalent Period (for Period-over-Period comparison)
  const previousComplaints = useMemo(() => {
    if (!dateRangeConfig.previousPeriod) return null;
    const { filteredComplaints } = filterComplaintsForTrends(complaints, {
      departmentId: effectiveDept,
      status: selectedStatus,
      mode: viewMode,
      startDate: dateRangeConfig.previousPeriod.startDate,
      endDate: dateRangeConfig.previousPeriod.endDate,
    });
    return filteredComplaints;
  }, [complaints, effectiveDept, selectedStatus, viewMode, dateRangeConfig]);

  // Calculate Summary Metrics for Current Period
  const currentMetrics = useMemo(() => {
    return calculateSummaryMetrics(currentComplaints);
  }, [currentComplaints]);

  // Calculate Summary Metrics for Previous Period
  const previousMetrics = useMemo(() => {
    return previousComplaints ? calculateSummaryMetrics(previousComplaints) : null;
  }, [previousComplaints]);

  // Compute Comparative Deltas
  const comparison = useMemo(() => {
    return calculatePeriodComparison(currentMetrics, previousMetrics);
  }, [currentMetrics, previousMetrics]);

  // Aggregate current complaints into continuous time-series buckets
  const timeSeriesData = useMemo(() => {
    return aggregateComplaintsToTimeSeries(currentComplaints, {
      startDate: dateRangeConfig.startDate,
      endDate: dateRangeConfig.endDate,
      granularity,
    });
  }, [currentComplaints, dateRangeConfig, granularity]);

  // Reset Filters Handler
  const handleResetFilters = () => {
    setDateRangeKey(TREND_DATE_RANGES.LAST_30_DAYS);
    setGranularity(TREND_GRANULARITY.DAILY);
    if (!isDepartmentAdmin) setSelectedDept('all');
    setSelectedStatus('all');
    setCustomStartDate('');
    setCustomEndDate('');
  };

  // Helper to render trend badge
  const renderTrendBadge = (deltaObj, isRate = false, invertSentiment = false) => {
    if (!comparison.hasPreviousData) {
      return (
        <span style={{ fontSize: '0.725rem', color: 'var(--slate-400)', display: 'inline-flex', alignItems: 'center', gap: '0.2rem' }}>
          <Minus size={12} /> Baseline / All-Time
        </span>
      );
    }

    const diff = isRate ? deltaObj.diffPts : deltaObj.diff;
    const percent = deltaObj.percentageChange;
    const trend = deltaObj.trend;

    // By default, up is good for resolved/rate, but for complaints/pending up might mean higher volume
    let isPositive = diff > 0;
    if (invertSentiment) isPositive = diff < 0;

    const badgeColor = diff === 0 ? 'var(--slate-500)' : isPositive ? '#10b981' : '#ef4444';
    const badgeBg = diff === 0 ? 'var(--slate-100)' : isPositive ? '#ecfdf5' : '#fef2f2';

    return (
      <span
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '0.25rem',
          fontSize: '0.725rem',
          fontWeight: 700,
          color: badgeColor,
          background: badgeBg,
          padding: '0.15rem 0.45rem',
          borderRadius: '4px',
        }}
      >
        {trend === 'up' ? <TrendingUp size={12} /> : trend === 'down' ? <TrendingDown size={12} /> : <Minus size={12} />}
        {isRate
          ? `${diff > 0 ? '+' : ''}${diff}% pts`
          : `${diff > 0 ? '+' : ''}${diff} (${percent > 0 ? '+' : ''}${percent}%)`}
      </span>
    );
  };

  // Chart Layout Dimensions (Responsive SVG)
  const svgWidth = 720;
  const svgHeight = 280;
  const paddingLeft = 50;
  const paddingRight = 25;
  const paddingTop = 25;
  const paddingBottom = 45;
  const plotWidth = svgWidth - paddingLeft - paddingRight;
  const plotHeight = svgHeight - paddingTop - paddingBottom;

  // Max value calculation for Y-Axis
  const maxDataVal = Math.max(
    ...timeSeriesData.map((d) => Math.max(d.total || 0, d.resolved || 0)),
    0
  );
  // Ensure at least 4 ticks on Y axis
  const yAxisMax = Math.max(Math.ceil(maxDataVal * 1.15), 4);

  // Generate coordinates for chart points
  const chartPoints = useMemo(() => {
    if (timeSeriesData.length === 0) return [];
    const count = timeSeriesData.length;
    const stepX = count > 1 ? plotWidth / (count - 1) : plotWidth / 2;

    return timeSeriesData.map((d, index) => {
      const x = paddingLeft + (count === 1 ? plotWidth / 2 : index * stepX);
      const totalY = paddingTop + plotHeight - (d.total / yAxisMax) * plotHeight;
      const resolvedY = paddingTop + plotHeight - (d.resolved / yAxisMax) * plotHeight;
      return {
        ...d,
        x,
        totalY,
        resolvedY,
        index,
      };
    });
  }, [timeSeriesData, yAxisMax, plotWidth, plotHeight, paddingLeft, paddingTop]);

  // Construct SVG Path Strings
  const totalLinePath = useMemo(() => {
    if (chartPoints.length === 0) return '';
    return chartPoints.reduce((acc, pt, i) => `${acc} ${i === 0 ? 'M' : 'L'} ${pt.x} ${pt.totalY}`, '');
  }, [chartPoints]);

  const totalAreaPath = useMemo(() => {
    if (chartPoints.length === 0) return '';
    const firstX = chartPoints[0].x;
    const lastX = chartPoints[chartPoints.length - 1].x;
    const bottomY = paddingTop + plotHeight;
    return `${totalLinePath} L ${lastX} ${bottomY} L ${firstX} ${bottomY} Z`;
  }, [totalLinePath, chartPoints, paddingTop, plotHeight]);

  const resolvedLinePath = useMemo(() => {
    if (chartPoints.length === 0) return '';
    return chartPoints.reduce((acc, pt, i) => `${acc} ${i === 0 ? 'M' : 'L'} ${pt.x} ${pt.resolvedY}`, '');
  }, [chartPoints]);

  const resolvedAreaPath = useMemo(() => {
    if (chartPoints.length === 0) return '';
    const firstX = chartPoints[0].x;
    const lastX = chartPoints[chartPoints.length - 1].x;
    const bottomY = paddingTop + plotHeight;
    return `${resolvedLinePath} L ${lastX} ${bottomY} L ${firstX} ${bottomY} Z`;
  }, [resolvedLinePath, chartPoints, paddingTop, plotHeight]);

  // X-Axis tick interval selection to prevent text overlap
  const xAxisLabelInterval = useMemo(() => {
    const len = chartPoints.length;
    if (len <= 8) return 1;
    if (len <= 16) return 2;
    if (len <= 35) return 4;
    return Math.ceil(len / 8);
  }, [chartPoints.length]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      {/* 1. Section Header & Mode Selector */}
      <Card style={{ padding: '1.25rem 1.5rem', background: 'var(--slate-50, #f8fafc)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginBottom: '0.25rem' }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  width: '32px',
                  height: '32px',
                  borderRadius: '8px',
                  background: 'var(--primary-700, #1d4ed8)',
                  color: '#ffffff',
                }}
              >
                <TrendingUp size={18} />
              </div>
              <h2 style={{ fontSize: '1.25rem', fontWeight: 800, margin: 0, color: 'var(--navy-deep, #0f172a)' }}>
                Complaint Trends & Performance Over Time
              </h2>
            </div>
            <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--slate-600, #475569)' }}>
              Historical grievance intake volume, resolution velocity, and time-series performance analytics.
            </p>
          </div>

          {/* Mode Selector Toggle */}
          <div
            style={{
              display: 'inline-flex',
              padding: '0.25rem',
              borderRadius: '8px',
              background: 'var(--slate-200, #e2e8f0)',
              gap: '0.25rem',
            }}
          >
            <button
              type="button"
              onClick={() => setViewMode('MASTER_ISSUES')}
              style={{
                padding: '0.45rem 0.85rem',
                fontSize: '0.8rem',
                fontWeight: viewMode === 'MASTER_ISSUES' ? 700 : 500,
                color: viewMode === 'MASTER_ISSUES' ? 'var(--primary-700, #1d4ed8)' : 'var(--slate-600, #475569)',
                background: viewMode === 'MASTER_ISSUES' ? '#ffffff' : 'transparent',
                borderRadius: '6px',
                border: 'none',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '0.4rem',
                boxShadow: viewMode === 'MASTER_ISSUES' ? '0 1px 3px rgba(0,0,0,0.1)' : 'none',
                transition: 'all 0.15s ease',
              }}
              title="Counts each master issue once. Grouped citizen duplicates are not double-counted."
            >
              <Shield size={14} />
              Master Issues Mode
            </button>
            <button
              type="button"
              onClick={() => setViewMode('ALL_CITIZEN_REPORTS')}
              style={{
                padding: '0.45rem 0.85rem',
                fontSize: '0.8rem',
                fontWeight: viewMode === 'ALL_CITIZEN_REPORTS' ? 700 : 500,
                color: viewMode === 'ALL_CITIZEN_REPORTS' ? 'var(--primary-700, #1d4ed8)' : 'var(--slate-600, #475569)',
                background: viewMode === 'ALL_CITIZEN_REPORTS' ? '#ffffff' : 'transparent',
                borderRadius: '6px',
                border: 'none',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '0.4rem',
                boxShadow: viewMode === 'ALL_CITIZEN_REPORTS' ? '0 1px 3px rgba(0,0,0,0.1)' : 'none',
                transition: 'all 0.15s ease',
              }}
              title="Counts every individual citizen report submitted, including duplicate reports."
            >
              <Users size={14} />
              All Citizen Reports Mode
            </button>
          </div>
        </div>
      </Card>

      {/* 2. Interactive Filter Controls Bar */}
      <Card style={{ padding: '1rem 1.25rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.85rem', flexWrap: 'wrap', gap: '0.5rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Filter size={16} style={{ color: 'var(--primary-700)' }} />
            <span style={{ fontSize: '0.85rem', fontWeight: 700, color: 'var(--slate-800)' }}>
              Trend Analytics Filters & Granularity
            </span>
          </div>

          {/* Time Granularity Selector (Daily / Weekly / Monthly) */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
            <span style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--slate-500)', marginRight: '0.25rem' }}>
              Granularity:
            </span>
            {[
              { key: TREND_GRANULARITY.DAILY, label: 'Daily' },
              { key: TREND_GRANULARITY.WEEKLY, label: 'Weekly' },
              { key: TREND_GRANULARITY.MONTHLY, label: 'Monthly' },
            ].map((g) => (
              <button
                key={g.key}
                type="button"
                onClick={() => setGranularity(g.key)}
                style={{
                  padding: '0.25rem 0.65rem',
                  fontSize: '0.75rem',
                  fontWeight: granularity === g.key ? 700 : 500,
                  borderRadius: '4px',
                  border: '1px solid',
                  borderColor: granularity === g.key ? 'var(--primary-700, #1d4ed8)' : 'var(--slate-300, #cbd5e1)',
                  background: granularity === g.key ? 'var(--primary-50, #eff6ff)' : '#ffffff',
                  color: granularity === g.key ? 'var(--primary-700, #1d4ed8)' : 'var(--slate-600, #475569)',
                  cursor: 'pointer',
                  transition: 'all 0.15s ease',
                }}
              >
                {g.label}
              </button>
            ))}
          </div>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
            gap: '0.75rem',
            alignItems: 'center',
          }}
        >
          {/* Date Range Selector */}
          <div className="form-group" style={{ margin: 0 }}>
            <label className="form-label" style={{ fontSize: '0.725rem', marginBottom: '0.2rem' }}>
              Time Window
            </label>
            <select
              value={dateRangeKey}
              onChange={(e) => setDateRangeKey(e.target.value)}
              className="form-select"
              style={{ fontSize: '0.8rem', padding: '0.35rem 0.5rem' }}
            >
              <option value={TREND_DATE_RANGES.LAST_7_DAYS}>Last 7 Days</option>
              <option value={TREND_DATE_RANGES.LAST_30_DAYS}>Last 30 Days</option>
              <option value={TREND_DATE_RANGES.LAST_90_DAYS}>Last 90 Days</option>
              <option value={TREND_DATE_RANGES.THIS_YEAR}>This Year (YTD)</option>
              <option value={TREND_DATE_RANGES.ALL_TIME}>All Time</option>
              <option value={TREND_DATE_RANGES.CUSTOM}>Custom Range...</option>
            </select>
          </div>

          {/* Department Filter */}
          <div className="form-group" style={{ margin: 0 }}>
            <label className="form-label" style={{ fontSize: '0.725rem', marginBottom: '0.2rem' }}>
              Department
            </label>
            {isDepartmentAdmin ? (
              <input
                type="text"
                disabled
                value={
                  Object.values(CATEGORIES).find((c) => c.id === currentUser?.departmentId)?.departmentName ||
                  currentUser?.departmentId?.toUpperCase()
                }
                className="form-input"
                style={{ fontSize: '0.8rem', padding: '0.35rem 0.5rem', background: 'var(--slate-100)' }}
              />
            ) : (
              <select
                value={selectedDept}
                onChange={(e) => setSelectedDept(e.target.value)}
                className="form-select"
                style={{ fontSize: '0.8rem', padding: '0.35rem 0.5rem' }}
              >
                <option value="all">All Departments</option>
                {Object.values(CATEGORIES).map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.departmentName}
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* Complaint Status Filter */}
          <div className="form-group" style={{ margin: 0 }}>
            <label className="form-label" style={{ fontSize: '0.725rem', marginBottom: '0.2rem' }}>
              Complaint Status
            </label>
            <select
              value={selectedStatus}
              onChange={(e) => setSelectedStatus(e.target.value)}
              className="form-select"
              style={{ fontSize: '0.8rem', padding: '0.35rem 0.5rem' }}
            >
              <option value="all">All Statuses</option>
              <option value="RESOLVED">Resolved Only (Verified + Closed)</option>
              <option value="PENDING">Pending Only (Active / Unresolved)</option>
              <option value={COMPLAINT_STATUS.SUBMITTED}>Submitted</option>
              <option value={COMPLAINT_STATUS.IN_PROGRESS}>In Progress</option>
              <option value={COMPLAINT_STATUS.VERIFICATION}>Under Verification</option>
              <option value={COMPLAINT_STATUS.VERIFIED_RESOLVED}>Verified Resolved</option>
              <option value={COMPLAINT_STATUS.CLOSED}>Closed</option>
              <option value={COMPLAINT_STATUS.REOPENED}>Reopened</option>
            </select>
          </div>

          {/* Reset Filters Action */}
          <div style={{ display: 'flex', alignItems: 'flex-end', height: '100%' }}>
            <Button
              variant="secondary"
              size="sm"
              icon={RotateCcw}
              onClick={handleResetFilters}
              style={{ width: '100%', fontSize: '0.8rem', padding: '0.35rem 0.5rem' }}
            >
              Reset Filters
            </Button>
          </div>
        </div>

        {/* Custom Range Start & End Inputs (conditionally rendered) */}
        {dateRangeKey === TREND_DATE_RANGES.CUSTOM && (
          <div
            style={{
              marginTop: '0.85rem',
              paddingTop: '0.85rem',
              borderTop: '1px solid var(--slate-200)',
              display: 'flex',
              alignItems: 'center',
              gap: '1rem',
              flexWrap: 'wrap',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <label style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--slate-600)' }}>
                From:
              </label>
              <input
                type="date"
                value={customStartDate}
                onChange={(e) => setCustomStartDate(e.target.value)}
                className="form-input"
                style={{ fontSize: '0.8rem', padding: '0.25rem 0.5rem' }}
              />
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <label style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--slate-600)' }}>
                To:
              </label>
              <input
                type="date"
                value={customEndDate}
                onChange={(e) => setCustomEndDate(e.target.value)}
                className="form-input"
                style={{ fontSize: '0.8rem', padding: '0.25rem 0.5rem' }}
              />
            </div>
            <span style={{ fontSize: '0.75rem', color: 'var(--slate-500)' }}>
              Active range: <strong>{dateRangeConfig.label}</strong>
            </span>
          </div>
        )}
      </Card>

      {/* 3. Summary KPI Cards with Period-over-Period Comparisons */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
          gap: '1rem',
        }}
      >
        {/* Card 1: Total Complaints */}
        <Card style={{ padding: '1rem 1.25rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <span style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--slate-500)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              Total Complaints
            </span>
            <div style={{ padding: '4px', background: 'var(--primary-50)', borderRadius: '6px', color: 'var(--primary-700)' }}>
              <BarChart2 size={16} />
            </div>
          </div>
          <div style={{ fontSize: '1.85rem', fontWeight: 800, color: 'var(--slate-900)', margin: '0.35rem 0 0.25rem 0' }}>
            {currentMetrics.total}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: '0.25rem' }}>
            {renderTrendBadge(comparison.total)}
            {comparison.hasPreviousData && (
              <span style={{ fontSize: '0.7rem', color: 'var(--slate-400)' }}>
                Prev: {previousMetrics?.total || 0}
              </span>
            )}
          </div>
        </Card>

        {/* Card 2: Resolved Complaints */}
        <Card style={{ padding: '1rem 1.25rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <span style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--slate-500)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              Resolved Complaints
            </span>
            <div style={{ padding: '4px', background: '#ecfdf5', borderRadius: '6px', color: '#10b981' }}>
              <CheckCircle2 size={16} />
            </div>
          </div>
          <div style={{ fontSize: '1.85rem', fontWeight: 800, color: '#10b981', margin: '0.35rem 0 0.25rem 0' }}>
            {currentMetrics.resolved}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: '0.25rem' }}>
            {renderTrendBadge(comparison.resolved)}
            {comparison.hasPreviousData && (
              <span style={{ fontSize: '0.7rem', color: 'var(--slate-400)' }}>
                Prev: {previousMetrics?.resolved || 0}
              </span>
            )}
          </div>
        </Card>

        {/* Card 3: Pending Complaints */}
        <Card style={{ padding: '1rem 1.25rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <span style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--slate-500)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              Pending Complaints
            </span>
            <div style={{ padding: '4px', background: '#fffbeb', borderRadius: '6px', color: '#f59e0b' }}>
              <Clock size={16} />
            </div>
          </div>
          <div style={{ fontSize: '1.85rem', fontWeight: 800, color: '#f59e0b', margin: '0.35rem 0 0.25rem 0' }}>
            {currentMetrics.pending}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: '0.25rem' }}>
            {renderTrendBadge(comparison.pending, false, true)}
            {comparison.hasPreviousData && (
              <span style={{ fontSize: '0.7rem', color: 'var(--slate-400)' }}>
                Prev: {previousMetrics?.pending || 0}
              </span>
            )}
          </div>
        </Card>

        {/* Card 4: Resolution Rate */}
        <Card style={{ padding: '1rem 1.25rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <span style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--slate-500)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              Resolution Rate
            </span>
            <div style={{ padding: '4px', background: 'var(--primary-50)', borderRadius: '6px', color: 'var(--primary-700)' }}>
              <TrendingUp size={16} />
            </div>
          </div>
          <div style={{ fontSize: '1.85rem', fontWeight: 800, color: 'var(--slate-900)', margin: '0.35rem 0 0.25rem 0' }}>
            {currentMetrics.resolutionRate}%
          </div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: '0.25rem' }}>
            {renderTrendBadge(comparison.resolutionRate, true)}
            {comparison.hasPreviousData && (
              <span style={{ fontSize: '0.7rem', color: 'var(--slate-400)' }}>
                Prev: {previousMetrics?.resolutionRate || 0}%
              </span>
            )}
          </div>
        </Card>
      </div>

      {/* 4. Comparative Period Transparency Strip */}
      {comparison.hasPreviousData && dateRangeConfig.previousPeriod && (
        <div
          style={{
            padding: '0.5rem 0.85rem',
            background: 'var(--slate-100)',
            borderRadius: '6px',
            fontSize: '0.775rem',
            color: 'var(--slate-600)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '0.5rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
            <Calendar size={14} style={{ color: 'var(--primary-700)' }} />
            <span>
              Comparing <strong>{dateRangeConfig.label}</strong> against equivalent previous window:{' '}
              <em>
                {formatHumanDate(dateRangeConfig.previousPeriod.startDate)} –{' '}
                {formatHumanDate(dateRangeConfig.previousPeriod.endDate)}
              </em>
            </span>
          </div>
          {excludedMissingDateCount > 0 && (
            <span style={{ color: '#d97706', fontWeight: 600 }}>
              ⚠️ {excludedMissingDateCount} record{excludedMissingDateCount > 1 ? 's' : ''} excluded due to missing timestamp
            </span>
          )}
        </div>
      )}

      {/* 5. Main Responsive SVG Line Chart */}
      <Card style={{ padding: '1.25rem 1.5rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem', flexWrap: 'wrap', gap: '0.75rem' }}>
          <div>
            <h3 style={{ fontSize: '1.1rem', fontWeight: 800, margin: 0, color: 'var(--navy-deep, #0f172a)' }}>
              Complaint Intake vs Resolution Velocity
            </h3>
            <span style={{ fontSize: '0.8rem', color: 'var(--slate-500)' }}>
              Timeline Granularity: <strong>{granularity.toUpperCase()}</strong> ({timeSeriesData.length} data interval{timeSeriesData.length !== 1 ? 's' : ''})
            </span>
          </div>

          {/* Interactive Chart Line Toggles & Legend */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={() => setShowTotalLine(!showTotalLine)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.4rem',
                background: showTotalLine ? '#eff6ff' : 'transparent',
                border: '1px solid',
                borderColor: showTotalLine ? '#3b82f6' : 'var(--slate-300)',
                padding: '0.25rem 0.6rem',
                borderRadius: '6px',
                fontSize: '0.75rem',
                fontWeight: 600,
                color: showTotalLine ? '#1d4ed8' : 'var(--slate-500)',
                cursor: 'pointer',
              }}
              title="Toggle Total Complaints Line"
            >
              <span style={{ width: '10px', height: '10px', borderRadius: '50%', background: '#2563eb' }} />
              <span>Total Volume {showTotalLine ? '' : '(Hidden)'}</span>
            </button>

            <button
              type="button"
              onClick={() => setShowResolvedLine(!showResolvedLine)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.4rem',
                background: showResolvedLine ? '#ecfdf5' : 'transparent',
                border: '1px solid',
                borderColor: showResolvedLine ? '#10b981' : 'var(--slate-300)',
                padding: '0.25rem 0.6rem',
                borderRadius: '6px',
                fontSize: '0.75rem',
                fontWeight: 600,
                color: showResolvedLine ? '#047857' : 'var(--slate-500)',
                cursor: 'pointer',
              }}
              title="Toggle Resolved Complaints Line"
            >
              <span style={{ width: '10px', height: '10px', borderRadius: '50%', background: '#10b981' }} />
              <span>Resolved Volume {showResolvedLine ? '' : '(Hidden)'}</span>
            </button>
          </div>
        </div>

        {/* Chart Viewport or Empty State */}
        {timeSeriesData.length === 0 || (currentMetrics.total === 0 && complaints.length === 0) ? (
          <div style={{ padding: '3.5rem 1.5rem', textAlign: 'center', color: 'var(--slate-400)' }}>
            <Calendar size={40} style={{ margin: '0 auto 0.75rem auto', color: 'var(--slate-300)' }} />
            <h4 style={{ fontSize: '1.05rem', color: 'var(--slate-700)', margin: '0 0 0.35rem 0' }}>
              No grievance data available for this timeframe
            </h4>
            <p style={{ fontSize: '0.825rem', color: 'var(--slate-500)', margin: '0 auto 1rem auto', maxWidth: '400px' }}>
              No recorded complaints match the active filters and selected date window. Try expanding your date range or resetting filters.
            </p>
            <Button variant="secondary" size="sm" onClick={handleResetFilters}>
              Reset Filters
            </Button>
          </div>
        ) : (
          <div style={{ position: 'relative', width: '100%', overflowX: 'auto' }}>
            <svg
              viewBox={`0 0 ${svgWidth} ${svgHeight}`}
              style={{ width: '100%', height: 'auto', minWidth: '550px', overflow: 'visible' }}
            >
              <defs>
                {/* Total Line Gradient Fill */}
                <linearGradient id="nmTrendTotalGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#2563eb" stopOpacity="0.25" />
                  <stop offset="100%" stopColor="#2563eb" stopOpacity="0.0" />
                </linearGradient>

                {/* Resolved Line Gradient Fill */}
                <linearGradient id="nmTrendResolvedGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#10b981" stopOpacity="0.25" />
                  <stop offset="100%" stopColor="#10b981" stopOpacity="0.0" />
                </linearGradient>
              </defs>

              {/* Y-Axis Label */}
              <text
                x={-svgHeight / 2}
                y={14}
                transform="rotate(-90)"
                textAnchor="middle"
                fontSize="10"
                fontWeight="700"
                fill="var(--slate-500)"
                letterSpacing="0.05em"
              >
                COMPLAINT VOLUME
              </text>

              {/* Horizontal Gridlines and Y-Axis Ticks */}
              {[0, 0.25, 0.5, 0.75, 1].map((pct, i) => {
                const y = paddingTop + plotHeight * (1 - pct);
                const val = Math.round(yAxisMax * pct);
                return (
                  <g key={`grid-${i}`}>
                    <line
                      x1={paddingLeft}
                      y1={y}
                      x2={svgWidth - paddingRight}
                      y2={y}
                      stroke="var(--slate-200, #e2e8f0)"
                      strokeDasharray={pct === 0 ? 'none' : '3 3'}
                      strokeWidth={pct === 0 ? '1.5' : '1'}
                    />
                    <text
                      x={paddingLeft - 8}
                      y={y + 3.5}
                      textAnchor="end"
                      fontSize="10"
                      fill="var(--slate-500)"
                      fontWeight="600"
                      fontFamily="var(--font-mono, monospace)"
                    >
                      {val}
                    </text>
                  </g>
                );
              })}

              {/* Shaded Area Fills */}
              {showTotalLine && totalAreaPath && (
                <path d={totalAreaPath} fill="url(#nmTrendTotalGrad)" />
              )}
              {showResolvedLine && resolvedAreaPath && (
                <path d={resolvedAreaPath} fill="url(#nmTrendResolvedGrad)" />
              )}

              {/* Polylines */}
              {showTotalLine && totalLinePath && (
                <path
                  d={totalLinePath}
                  fill="none"
                  stroke="#2563eb"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}
              {showResolvedLine && resolvedLinePath && (
                <path
                  d={resolvedLinePath}
                  fill="none"
                  stroke="#10b981"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}

              {/* Vertical Guide Line on Hover */}
              {hoveredIndex !== null && chartPoints[hoveredIndex] && (
                <line
                  x1={chartPoints[hoveredIndex].x}
                  y1={paddingTop}
                  x2={chartPoints[hoveredIndex].x}
                  y2={paddingTop + plotHeight}
                  stroke="var(--slate-400)"
                  strokeDasharray="2 2"
                  strokeWidth="1.5"
                />
              )}

              {/* Interactive Data Point Markers */}
              {chartPoints.map((pt) => {
                const isHovered = hoveredIndex === pt.index;

                return (
                  <g key={`pt-${pt.key || pt.index}`}>
                    {/* Hover Hit Target (invisible wide circle for easier mouseover) */}
                    <circle
                      cx={pt.x}
                      cy={pt.totalY}
                      r="14"
                      fill="transparent"
                      style={{ cursor: 'pointer' }}
                      onMouseEnter={() => setHoveredIndex(pt.index)}
                      onMouseLeave={() => setHoveredIndex(null)}
                    />

                    {/* Total Circle */}
                    {showTotalLine && (
                      <circle
                        cx={pt.x}
                        cy={pt.totalY}
                        r={isHovered ? 6 : 4}
                        fill="#2563eb"
                        stroke="#ffffff"
                        strokeWidth={isHovered ? 2.5 : 1.5}
                        style={{ cursor: 'pointer', transition: 'r 0.15s ease' }}
                        onMouseEnter={() => setHoveredIndex(pt.index)}
                        onMouseLeave={() => setHoveredIndex(null)}
                      />
                    )}

                    {/* Resolved Circle */}
                    {showResolvedLine && (
                      <circle
                        cx={pt.x}
                        cy={pt.resolvedY}
                        r={isHovered ? 5.5 : 3.5}
                        fill="#10b981"
                        stroke="#ffffff"
                        strokeWidth={isHovered ? 2.5 : 1.5}
                        style={{ cursor: 'pointer', transition: 'r 0.15s ease' }}
                        onMouseEnter={() => setHoveredIndex(pt.index)}
                        onMouseLeave={() => setHoveredIndex(null)}
                      />
                    )}

                    {/* X-Axis Tick Label */}
                    {(pt.index % xAxisLabelInterval === 0 || pt.index === chartPoints.length - 1) && (
                      <g>
                        <line
                          x1={pt.x}
                          y1={paddingTop + plotHeight}
                          x2={pt.x}
                          y2={paddingTop + plotHeight + 4}
                          stroke="var(--slate-300)"
                          strokeWidth="1"
                        />
                        <text
                          x={pt.x}
                          y={paddingTop + plotHeight + 16}
                          textAnchor="middle"
                          fontSize="9.5"
                          fill="var(--slate-600)"
                          fontWeight={isHovered ? '700' : '500'}
                          fontFamily="var(--font-sans)"
                        >
                          {pt.label}
                        </text>
                      </g>
                    )}
                  </g>
                );
              })}

              {/* X-Axis Label */}
              <text
                x={paddingLeft + plotWidth / 2}
                y={svgHeight - 6}
                textAnchor="middle"
                fontSize="10"
                fontWeight="700"
                fill="var(--slate-500)"
                letterSpacing="0.05em"
              >
                TIMELINE ({granularity.toUpperCase()})
              </text>
            </svg>

            {/* Hover Tooltip Card (positioned dynamically) */}
            {hoveredIndex !== null && chartPoints[hoveredIndex] && (
              <div
                style={{
                  position: 'absolute',
                  top: '0.5rem',
                  left: `${Math.min(Math.max(chartPoints[hoveredIndex].x - 80, 20), svgWidth - 190)}px`,
                  background: 'rgba(15, 23, 42, 0.92)',
                  backdropFilter: 'blur(6px)',
                  color: '#ffffff',
                  padding: '0.5rem 0.75rem',
                  borderRadius: '6px',
                  fontSize: '0.75rem',
                  boxShadow: '0 4px 12px rgba(0,0,0,0.25)',
                  pointerEvents: 'none',
                  zIndex: 20,
                  minWidth: '160px',
                }}
              >
                <div style={{ fontWeight: 800, fontSize: '0.8rem', borderBottom: '1px solid rgba(255,255,255,0.2)', paddingBottom: '3px', marginBottom: '4px' }}>
                  {chartPoints[hoveredIndex].label}
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem', margin: '2px 0' }}>
                  <span style={{ color: '#93c5fd' }}>Total Intake:</span>
                  <strong>{chartPoints[hoveredIndex].total}</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem', margin: '2px 0' }}>
                  <span style={{ color: '#6ee7b7' }}>Resolved:</span>
                  <strong>{chartPoints[hoveredIndex].resolved}</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem', margin: '2px 0' }}>
                  <span style={{ color: '#fcd34d' }}>Pending:</span>
                  <strong>{chartPoints[hoveredIndex].pending}</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem', marginTop: '4px', paddingTop: '3px', borderTop: '1px solid rgba(255,255,255,0.15)' }}>
                  <span style={{ color: '#cbd5e1' }}>Resolution Rate:</span>
                  <strong>{chartPoints[hoveredIndex].resolutionRate}%</strong>
                </div>
              </div>
            )}
          </div>
        )}
      </Card>

      {/* 6. Detailed Periodic Breakdown Table */}
      {timeSeriesData.length > 0 && (
        <Card style={{ padding: '1.25rem 1.5rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.5rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <FileSpreadsheet size={18} style={{ color: 'var(--primary-700)' }} />
              <h3 style={{ fontSize: '1.1rem', fontWeight: 800, margin: 0, color: 'var(--navy-deep, #0f172a)' }}>
                Periodic Performance Ledger
              </h3>
            </div>
            <span style={{ fontSize: '0.8rem', color: 'var(--slate-500)' }}>
              Showing {timeSeriesData.length} timeline bucket{timeSeriesData.length !== 1 ? 's' : ''}
            </span>
          </div>

          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.825rem' }}>
              <thead>
                <tr style={{ borderBottom: '2px solid var(--slate-200)', textAlign: 'left', color: 'var(--slate-600)' }}>
                  <th style={{ padding: '0.65rem 0.5rem' }}>Period ({granularity})</th>
                  <th style={{ padding: '0.65rem 0.5rem', textAlign: 'center' }}>Total Complaints</th>
                  <th style={{ padding: '0.65rem 0.5rem', textAlign: 'center', color: '#047857' }}>Resolved</th>
                  <th style={{ padding: '0.65rem 0.5rem', textAlign: 'center', color: '#b45309' }}>Pending</th>
                  <th style={{ padding: '0.65rem 0.5rem', minWidth: '160px' }}>Resolution Rate</th>
                </tr>
              </thead>
              <tbody>
                {timeSeriesData.map((bucket, index) => {
                  const isHovered = hoveredIndex === index;
                  return (
                    <tr
                      key={bucket.key || index}
                      onMouseEnter={() => setHoveredIndex(index)}
                      onMouseLeave={() => setHoveredIndex(null)}
                      style={{
                        borderBottom: '1px solid var(--slate-100)',
                        background: isHovered ? 'var(--slate-50, #f8fafc)' : 'transparent',
                        transition: 'background 0.15s ease',
                      }}
                    >
                      <td style={{ padding: '0.65rem 0.5rem', fontWeight: 600, color: 'var(--slate-800)' }}>
                        {bucket.label}
                      </td>
                      <td style={{ padding: '0.65rem 0.5rem', textAlign: 'center', fontWeight: 700, color: 'var(--slate-900)' }}>
                        {bucket.total}
                      </td>
                      <td style={{ padding: '0.65rem 0.5rem', textAlign: 'center', fontWeight: 700, color: '#10b981' }}>
                        {bucket.resolved}
                      </td>
                      <td style={{ padding: '0.65rem 0.5rem', textAlign: 'center', fontWeight: 600, color: '#f59e0b' }}>
                        {bucket.pending}
                      </td>
                      <td style={{ padding: '0.65rem 0.5rem' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                          <div style={{ flex: 1, background: 'var(--slate-200)', height: '6px', borderRadius: '3px', overflow: 'hidden' }}>
                            <div
                              style={{
                                width: `${bucket.resolutionRate}%`,
                                height: '100%',
                                background: bucket.resolutionRate >= 70 ? '#10b981' : bucket.resolutionRate >= 40 ? '#f59e0b' : '#ef4444',
                                borderRadius: '3px',
                              }}
                            />
                          </div>
                          <span style={{ fontSize: '0.775rem', fontWeight: 700, minWidth: '40px', textAlign: 'right' }}>
                            {bucket.resolutionRate}%
                          </span>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
};

