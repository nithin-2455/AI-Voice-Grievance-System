/**
 * @file test/complaintTrends.test.js
 * @description Unit and integration test suite for Complaint Trends time-series analytics in NagarMitra AI.
 *
 * Verifies:
 * 1. Safe parsing of complaint timestamps (ISO, millisecond, Firestore timestamp, invalid).
 * 2. Date range preset resolution & previous equivalent period calculation.
 * 3. Mode-aware complaint filtering (Master Issues vs All Citizen Reports).
 * 4. Department and status filtering with date constraints.
 * 5. Summary metrics computation (Total, Resolved, Pending, Resolution Rate).
 * 6. Comparative deltas and period-over-period percentage changes.
 * 7. Continuous time series bucketing (Daily, Weekly, Monthly) with zero-gap preservation.
 * 8. Edge cases: empty datasets, missing dates, inverted custom date ranges.
 * 9. Component integrity and AdminAnalyticsPage integration.
 */

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  TREND_DATE_RANGES,
  TREND_GRANULARITY,
  parseComplaintDate,
  formatDateKey,
  formatHumanDate,
  resolveDateRange,
  isResolvedStatus,
  isPendingStatus,
  filterComplaintsForTrends,
  calculateSummaryMetrics,
  calculatePeriodComparison,
  generateContinuousTimeBuckets,
  aggregateComplaintsToTimeSeries,
} from '../src/services/analytics/trendAnalyticsService.js';
import { COMPLAINT_STATUS } from '../src/models/schema.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

describe('Complaint Trends Time-Series Analytics Test Suite', () => {

  describe('1. Timestamp Extraction & Parsing', () => {
    test('parses ISO date string correctly', () => {
      const c = { createdAt: '2026-10-25T14:30:00.000Z' };
      const d = parseComplaintDate(c);
      assert.ok(d instanceof Date);
      assert.equal(d.toISOString(), '2026-10-25T14:30:00.000Z');
    });

    test('parses created_at and timestamp fallback fields', () => {
      const c1 = { created_at: '2026-10-26T08:00:00.000Z' };
      assert.equal(parseComplaintDate(c1)?.toISOString(), '2026-10-26T08:00:00.000Z');

      const c2 = { timestamp: '2026-10-27T10:00:00.000Z' };
      assert.equal(parseComplaintDate(c2)?.toISOString(), '2026-10-27T10:00:00.000Z');
    });

    test('parses Firestore Timestamp object with toDate() function', () => {
      const targetDate = new Date('2026-10-28T12:00:00.000Z');
      const c = {
        createdAt: {
          toDate: () => targetDate,
        },
      };
      const d = parseComplaintDate(c);
      assert.ok(d instanceof Date);
      assert.equal(d.getTime(), targetDate.getTime());
    });

    test('parses Firestore Timestamp object with seconds numeric property', () => {
      const seconds = 1793184000; // ~2026-10-29
      const c = {
        createdAt: { seconds },
      };
      const d = parseComplaintDate(c);
      assert.ok(d instanceof Date);
      assert.equal(d.getTime(), seconds * 1000);
    });

    test('safely returns null for missing, null, undefined, or invalid date strings', () => {
      assert.equal(parseComplaintDate(null), null);
      assert.equal(parseComplaintDate({}), null);
      assert.equal(parseComplaintDate({ createdAt: null }), null);
      assert.equal(parseComplaintDate({ createdAt: undefined }), null);
      assert.equal(parseComplaintDate({ createdAt: 'not-a-valid-date' }), null);
      assert.equal(parseComplaintDate({ createdAt: '' }), null);
    });
  });

  describe('2. Date Range Resolution & Previous Equivalent Period', () => {
    // Anchor reference time: 2026-11-01T12:00:00.000Z
    const refNow = new Date('2026-11-01T12:00:00.000Z');

    test('resolves last_7_days preset with exact 7-day previous equivalent period', () => {
      const res = resolveDateRange(TREND_DATE_RANGES.LAST_7_DAYS, null, null, refNow);
      assert.equal(res.label, 'Last 7 Days');

      // End date should be end of 2026-11-01
      assert.equal(res.endDate.getDate(), 1);
      assert.equal(res.endDate.getMonth(), 10); // November (0-indexed)

      // Start date should be 6 days prior (2026-10-26)
      assert.equal(res.startDate.getDate(), 26);
      assert.equal(res.startDate.getMonth(), 9); // October

      // Previous period should be exactly 7 days before
      assert.ok(res.previousPeriod != null);
      assert.equal(res.previousPeriod.label, 'Previous 7 Days');
      assert.equal(res.previousPeriod.endDate.getDate(), 25);
      assert.equal(res.previousPeriod.startDate.getDate(), 19);
    });

    test('resolves last_30_days preset with exact 30-day previous equivalent period', () => {
      const res = resolveDateRange(TREND_DATE_RANGES.LAST_30_DAYS, null, null, refNow);
      assert.equal(res.label, 'Last 30 Days');
      assert.ok(res.previousPeriod != null);
      assert.equal(res.previousPeriod.label, 'Previous 30 Days');

      const currentDuration = res.endDate.getTime() - res.startDate.getTime();
      const prevDuration = res.previousPeriod.endDate.getTime() - res.previousPeriod.startDate.getTime();
      // Durations should match within milliseconds
      assert.ok(Math.abs(currentDuration - prevDuration) < 2000);
    });

    test('resolves all_time preset without previous period (previousPeriod is null)', () => {
      const res = resolveDateRange(TREND_DATE_RANGES.ALL_TIME, null, null, refNow);
      assert.equal(res.label, 'All Time');
      assert.equal(res.previousPeriod, null);
    });

    test('resolves custom date range and automatically swaps inverted start/end dates', () => {
      // Intentionally invert: start is later than end
      const res = resolveDateRange(TREND_DATE_RANGES.CUSTOM, '2026-10-20', '2026-10-10', refNow);
      assert.equal(res.startDate.getDate(), 10);
      assert.equal(res.endDate.getDate(), 20);
      assert.ok(res.previousPeriod != null);
      assert.ok(res.previousPeriod.endDate < res.startDate);
    });

    test('falls back gracefully to last 30 days if custom dates are invalid', () => {
      const res = resolveDateRange(TREND_DATE_RANGES.CUSTOM, 'invalid-date', null, refNow);
      assert.ok(res.label.includes('Last 30 Days'));
      assert.ok(res.startDate != null);
      assert.ok(res.endDate != null);
    });
  });

  describe('3. Mode-Aware & Attribute Complaint Filtering', () => {
    const mockComplaints = [
      // Master issue 1 (Roads)
      { id: 'M-1', isMasterIssue: true, isDuplicate: false, departmentId: 'roads', status: 'IN_PROGRESS', createdAt: '2026-10-25T10:00:00Z' },
      // Duplicate 1 of M-1
      { id: 'D-1-1', isMasterIssue: false, isDuplicate: true, masterComplaintId: 'M-1', departmentId: 'roads', status: 'IN_PROGRESS', createdAt: '2026-10-26T10:00:00Z' },
      // Duplicate 2 of M-1
      { id: 'D-1-2', isMasterIssue: false, isDuplicate: true, masterComplaintId: 'M-1', departmentId: 'roads', status: 'IN_PROGRESS', createdAt: '2026-10-27T10:00:00Z' },
      // Standalone issue 2 (Sanitation, Verified Resolved)
      { id: 'M-2', isMasterIssue: false, isDuplicate: false, departmentId: 'sanitation', status: COMPLAINT_STATUS.VERIFIED_RESOLVED, createdAt: '2026-10-28T10:00:00Z' },
      // Standalone issue 3 (Water, Closed)
      { id: 'M-3', isMasterIssue: false, isDuplicate: false, departmentId: 'water', status: COMPLAINT_STATUS.CLOSED, createdAt: '2026-10-29T10:00:00Z' },
      // Standalone issue 4 without timestamp
      { id: 'M-4', isMasterIssue: false, isDuplicate: false, departmentId: 'roads', status: 'SUBMITTED', createdAt: null },
    ];

    test('Master Issues Mode filters out duplicate reports and counts unique issues', () => {
      const { filteredComplaints } = filterComplaintsForTrends(mockComplaints, {
        mode: 'MASTER_ISSUES',
        departmentId: 'all',
        status: 'all',
      });
      // Should exclude D-1-1 and D-1-2 (remaining: M-1, M-2, M-3, M-4 = 4)
      assert.equal(filteredComplaints.length, 4);
      assert.ok(!filteredComplaints.some((c) => c.isDuplicate && !c.isMasterIssue));
    });

    test('All Citizen Reports Mode counts every submission including duplicates', () => {
      const { filteredComplaints } = filterComplaintsForTrends(mockComplaints, {
        mode: 'ALL_CITIZEN_REPORTS',
        departmentId: 'all',
        status: 'all',
      });
      assert.equal(filteredComplaints.length, 6);
    });

    test('filters by department accurately', () => {
      const { filteredComplaints } = filterComplaintsForTrends(mockComplaints, {
        mode: 'ALL_CITIZEN_REPORTS',
        departmentId: 'roads',
        status: 'all',
      });
      // M-1, D-1-1, D-1-2, M-4 = 4
      assert.equal(filteredComplaints.length, 4);
      assert.ok(filteredComplaints.every((c) => c.departmentId === 'roads'));
    });

    test('filters by status: RESOLVED group vs PENDING group', () => {
      // Resolved only
      const { filteredComplaints: resolved } = filterComplaintsForTrends(mockComplaints, {
        mode: 'MASTER_ISSUES',
        departmentId: 'all',
        status: 'RESOLVED',
      });
      // M-2 (VERIFIED_RESOLVED) and M-3 (CLOSED) = 2
      assert.equal(resolved.length, 2);
      assert.ok(resolved.every((c) => isResolvedStatus(c.status)));

      // Pending only
      const { filteredComplaints: pending } = filterComplaintsForTrends(mockComplaints, {
        mode: 'MASTER_ISSUES',
        departmentId: 'all',
        status: 'PENDING',
      });
      // M-1 (IN_PROGRESS) and M-4 (SUBMITTED) = 2
      assert.equal(pending.length, 2);
      assert.ok(pending.every((c) => isPendingStatus(c.status)));
    });

    test('excludes records outside date range and tracks excludedMissingDateCount', () => {
      const startDate = new Date('2026-10-27T00:00:00Z');
      const endDate = new Date('2026-10-31T23:59:59Z');

      const { filteredComplaints, excludedMissingDateCount } = filterComplaintsForTrends(mockComplaints, {
        mode: 'MASTER_ISSUES',
        departmentId: 'all',
        status: 'all',
        startDate,
        endDate,
      });

      // M-2 (Oct 28) and M-3 (Oct 29) are inside. M-1 (Oct 25) is prior. M-4 has no date.
      assert.equal(filteredComplaints.length, 2);
      assert.deepEqual(filteredComplaints.map((c) => c.id).sort(), ['M-2', 'M-3']);
      // M-4 has null date and should increment excludedMissingDateCount
      assert.equal(excludedMissingDateCount, 1);
    });
  });

  describe('4. Summary Metrics & Period-over-Period Calculations', () => {
    test('computes accurate summary metrics for a complaint set', () => {
      const set = [
        { id: '1', status: COMPLAINT_STATUS.VERIFIED_RESOLVED },
        { id: '2', status: COMPLAINT_STATUS.CLOSED },
        { id: '3', status: COMPLAINT_STATUS.IN_PROGRESS },
        { id: '4', status: COMPLAINT_STATUS.SUBMITTED },
      ];
      const metrics = calculateSummaryMetrics(set);
      assert.equal(metrics.total, 4);
      assert.equal(metrics.resolved, 2);
      assert.equal(metrics.pending, 2);
      assert.equal(metrics.resolutionRate, 50.0);
    });

    test('handles empty dataset gracefully with all-zero metrics', () => {
      const metrics = calculateSummaryMetrics([]);
      assert.equal(metrics.total, 0);
      assert.equal(metrics.resolved, 0);
      assert.equal(metrics.pending, 0);
      assert.equal(metrics.resolutionRate, 0);
    });

    test('computes period-over-period comparisons (deltas & percentage change)', () => {
      const current = { total: 15, resolved: 12, pending: 3, resolutionRate: 80.0 };
      const previous = { total: 10, resolved: 6, pending: 4, resolutionRate: 60.0 };

      const comp = calculatePeriodComparison(current, previous);
      assert.equal(comp.hasPreviousData, true);

      // Total: +5 (+50.0%)
      assert.equal(comp.total.diff, 5);
      assert.equal(comp.total.percentageChange, 50.0);
      assert.equal(comp.total.trend, 'up');

      // Resolved: +6 (+100.0%)
      assert.equal(comp.resolved.diff, 6);
      assert.equal(comp.resolved.percentageChange, 100.0);
      assert.equal(comp.resolved.trend, 'up');

      // Pending: -1 (-25.0%)
      assert.equal(comp.pending.diff, -1);
      assert.equal(comp.pending.percentageChange, -25.0);
      assert.equal(comp.pending.trend, 'down');

      // Resolution Rate: +20.0% pts
      assert.equal(comp.resolutionRate.diffPts, 20.0);
      assert.equal(comp.resolutionRate.trend, 'up');
    });

    test('handles missing previous metrics gracefully (All-Time mode)', () => {
      const current = { total: 20, resolved: 15, pending: 5, resolutionRate: 75.0 };
      const comp = calculatePeriodComparison(current, null);
      assert.equal(comp.hasPreviousData, false);
      assert.equal(comp.total.diff, 0);
      assert.equal(comp.resolutionRate.diffPts, 0);
    });
  });

  describe('5. Continuous Time-Series Bucketing (Daily, Weekly, Monthly)', () => {
    // 7 days in October: 25, 26, 27, 28, 29, 30, 31
    const startDate = new Date(2026, 9, 25, 0, 0, 0, 0);
    const endDate = new Date(2026, 9, 31, 23, 59, 59, 999);

    test('generates continuous daily buckets with zero gaps', () => {
      const buckets = generateContinuousTimeBuckets(startDate, endDate, TREND_GRANULARITY.DAILY);
      assert.equal(buckets.length, 7);
      assert.equal(buckets[0].key, '2026-10-25');
      assert.equal(buckets[6].key, '2026-10-31');
      assert.ok(buckets.every((b) => b.total === 0 && b.resolved === 0));
    });

    test('aggregates complaints into daily buckets correctly, preserving empty days', () => {
      const testComplaints = [
        { id: 'C1', createdAt: new Date(2026, 9, 25, 10, 0, 0), status: 'IN_PROGRESS' },
        { id: 'C2', createdAt: new Date(2026, 9, 25, 14, 0, 0), status: COMPLAINT_STATUS.VERIFIED_RESOLVED },
        { id: 'C3', createdAt: new Date(2026, 9, 28, 9, 0, 0), status: COMPLAINT_STATUS.CLOSED },
      ];

      const series = aggregateComplaintsToTimeSeries(testComplaints, {
        startDate,
        endDate,
        granularity: TREND_GRANULARITY.DAILY,
      });

      assert.equal(series.length, 7);

      // Oct 25 should have 2 complaints (1 resolved, 1 pending) -> 50% rate
      const oct25 = series.find((b) => b.key === '2026-10-25');
      assert.equal(oct25.total, 2);
      assert.equal(oct25.resolved, 1);
      assert.equal(oct25.pending, 1);
      assert.equal(oct25.resolutionRate, 50.0);

      // Oct 26 and 27 should be 0
      const oct26 = series.find((b) => b.key === '2026-10-26');
      assert.equal(oct26.total, 0);

      // Oct 28 should have 1 complaint (1 resolved) -> 100% rate
      const oct28 = series.find((b) => b.key === '2026-10-28');
      assert.equal(oct28.total, 1);
      assert.equal(oct28.resolved, 1);
      assert.equal(oct28.resolutionRate, 100.0);
    });

    test('generates monthly buckets over wide date range', () => {
      const startYear = new Date(2026, 0, 1, 0, 0, 0, 0);
      const endYear = new Date(2026, 5, 30, 23, 59, 59, 999);

      const buckets = generateContinuousTimeBuckets(startYear, endYear, TREND_GRANULARITY.MONTHLY);
      assert.equal(buckets.length, 6);
      assert.equal(buckets[0].key, '2026-01');
      assert.equal(buckets[5].key, '2026-06');
    });
  });

  describe('6. UI Component Integrity & AdminAnalyticsPage Integration', () => {
    test('ComplaintTrendsSection.jsx exists and contains all required UI components', () => {
      const file = path.join(rootDir, 'src', 'components', 'analytics', 'ComplaintTrendsSection.jsx');
      assert.ok(fs.existsSync(file), 'ComplaintTrendsSection.jsx must exist');
      const content = fs.readFileSync(file, 'utf8');

      // 1. Title & Header
      assert.ok(content.includes('Complaint Trends & Performance Over Time'), 'Must render section title');
      assert.ok(content.includes('Master Issues Mode'), 'Must support Master Issues Mode toggle');
      assert.ok(content.includes('All Citizen Reports Mode'), 'Must support All Citizen Reports Mode toggle');

      // 2. Granularity Selector (Daily, Weekly, Monthly)
      assert.ok(content.includes('Granularity:'), 'Must render granularity selector');
      assert.ok(content.includes('Daily') && content.includes('Weekly') && content.includes('Monthly'));

      // 3. Filters
      assert.ok(content.includes('Time Window'), 'Must provide time window filter');
      assert.ok(content.includes('Department'), 'Must provide department filter');
      assert.ok(content.includes('Complaint Status'), 'Must provide status filter');
      assert.ok(content.includes('Reset Filters'), 'Must provide reset filters action');

      // 4. Summary Cards & PoP Comparisons
      assert.ok(content.includes('Total Complaints'), 'Must render Total Complaints summary card');
      assert.ok(content.includes('Resolved Complaints'), 'Must render Resolved Complaints summary card');
      assert.ok(content.includes('Pending Complaints'), 'Must render Pending Complaints summary card');
      assert.ok(content.includes('Resolution Rate'), 'Must render Resolution Rate summary card');
      assert.ok(content.includes('renderTrendBadge'), 'Must render period-over-period trend badge');

      // 5. Line Chart SVG & Axes
      assert.ok(content.includes('<svg'), 'Must render SVG chart');
      assert.ok(content.includes('COMPLAINT VOLUME'), 'Must label Y-Axis COMPLAINT VOLUME');
      assert.ok(content.includes('TIMELINE'), 'Must label X-Axis TIMELINE');
      assert.ok(content.includes('totalLinePath'), 'Must render primary intake line path');
      assert.ok(content.includes('resolvedLinePath'), 'Must render resolved velocity line path');
      assert.ok(content.includes('Total Volume'), 'Must provide Total Volume legend toggle');
      assert.ok(content.includes('Resolved Volume'), 'Must provide Resolved Volume legend toggle');

      // 6. Periodic Breakdown Ledger
      assert.ok(content.includes('Periodic Performance Ledger'), 'Must render periodic data table');
    });

    test('AdminAnalyticsPage.jsx integrates ComplaintTrendsSection cleanly as a dedicated tab', () => {
      const pageFile = path.join(rootDir, 'src', 'pages', 'admin', 'AdminAnalyticsPage.jsx');
      assert.ok(fs.existsSync(pageFile), 'AdminAnalyticsPage.jsx must exist');
      const content = fs.readFileSync(pageFile, 'utf8');

      // Verify import
      assert.ok(content.includes("import { ComplaintTrendsSection } from '../../components/analytics/ComplaintTrendsSection.jsx'"));

      // Verify tab button
      assert.ok(content.includes("setActiveAnalyticsTab('complaint_trends')"), 'Must have tab button for complaint_trends');
      assert.ok(content.includes('Complaint Trends'), 'Must label tab Complaint Trends');

      // Verify tab content rendering
      assert.ok(content.includes("activeAnalyticsTab === 'complaint_trends'"));
      assert.ok(content.includes('<ComplaintTrendsSection'));
      assert.ok(content.includes('complaints={rawComplaints}'));

      // Verify existing tabs remain completely intact
      assert.ok(content.includes("activeAnalyticsTab === 'sla_resolution'"));
      assert.ok(content.includes("activeAnalyticsTab === 'officer_performance'"));
      assert.ok(content.includes("activeAnalyticsTab === 'geographic_heatmap'"));
      assert.ok(content.includes('<ComplaintGeographicHeatMap'));
    });

    test('Existing Geographic Heat Map and officer pages are not regressed', () => {
      const heatMapFile = path.join(rootDir, 'src', 'components', 'analytics', 'ComplaintGeographicHeatMap.jsx');
      assert.ok(fs.existsSync(heatMapFile), 'ComplaintGeographicHeatMap.jsx must remain intact');

      const officerAction = path.join(rootDir, 'src', 'pages', 'officer', 'OfficerActionPage.jsx');
      assert.ok(fs.existsSync(officerAction), 'OfficerActionPage.jsx must remain intact');
    });
  });
});
