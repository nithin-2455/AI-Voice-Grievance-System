/**
 * @file trendAnalyticsService.js
 * @description Time-series analytics and trend evaluation service for NagarMitra AI.
 *
 * Provides:
 * 1. Safe parsing of complaint timestamps across formats (ISO strings, Date, timestamps).
 * 2. Continuous time-series bucketing by Daily, Weekly, and Monthly granularity with zero-filling.
 * 3. Dynamic date range resolution and previous equivalent period calculation for PoP comparison.
 * 4. Mode-aware complaint filtering (Master Issues vs All Citizen Reports).
 * 5. Summary metrics computation (Total, Resolved, Pending, Resolution Rate) and period deltas.
 * 6. Department and complaint-status filtering.
 */

import { COMPLAINT_STATUS } from '../../models/schema.js';
import { filterComplaintsByMode } from './geographicDensityService.js';

export { filterComplaintsByMode };

/**
 * Standard date range preset definitions
 */
export const TREND_DATE_RANGES = {
  LAST_7_DAYS: 'last_7_days',
  LAST_30_DAYS: 'last_30_days',
  LAST_90_DAYS: 'last_90_days',
  THIS_YEAR: 'this_year',
  ALL_TIME: 'all_time',
  CUSTOM: 'custom',
};

/**
 * Standard granularity options
 */
export const TREND_GRANULARITY = {
  DAILY: 'daily',
  WEEKLY: 'weekly',
  MONTHLY: 'monthly',
};

/**
 * Checks if a complaint status is considered resolved in NagarMitra AI
 * Matches VERIFIED_RESOLVED and CLOSED (and RESOLVED aliases)
 */
export function isResolvedStatus(status) {
  if (!status) return false;
  const s = String(status).toUpperCase();
  return (
    s === COMPLAINT_STATUS.VERIFIED_RESOLVED ||
    s === COMPLAINT_STATUS.CLOSED ||
    s === 'RESOLVED' ||
    s === 'VERIFIED_RESOLVED'
  );
}

/**
 * Checks if a complaint status is considered pending (open/active)
 */
export function isPendingStatus(status) {
  if (!status) return true;
  return !isResolvedStatus(status);
}

/**
 * Safely extracts a JavaScript Date from a complaint record
 * Supports createdAt, created_at, timestamp, Firestore Timestamp, or Date objects.
 * Returns null if missing or invalid.
 */
export function parseComplaintDate(complaint) {
  if (!complaint) return null;

  const raw =
    complaint.createdAt ??
    complaint.created_at ??
    complaint.timestamp ??
    complaint.date;

  if (!raw) return null;

  // Handle Firestore Timestamp object ({ toDate: () => Date } or { seconds: number })
  if (typeof raw === 'object') {
    if (typeof raw.toDate === 'function') {
      const d = raw.toDate();
      return isNaN(d.getTime()) ? null : d;
    }
    if (typeof raw.seconds === 'number') {
      const d = new Date(raw.seconds * 1000);
      return isNaN(d.getTime()) ? null : d;
    }
    if (raw instanceof Date) {
      return isNaN(raw.getTime()) ? null : raw;
    }
  }

  const parsed = new Date(raw);
  if (isNaN(parsed.getTime())) return null;
  return parsed;
}

/**
 * Formats a Date object to YYYY-MM-DD
 */
export function formatDateKey(date) {
  if (!date || isNaN(date.getTime())) return '';
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Formats a human-readable label for a date
 */
export function formatHumanDate(date) {
  if (!date || isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

/**
 * Resolves a date range preset into concrete startDate, endDate, and previousPeriod
 * @param {string} dateRangeKey - Preset key or 'custom'
 * @param {Date|string} customStart - Optional custom start
 * @param {Date|string} customEnd - Optional custom end
 * @param {Date} [referenceNow=new Date()] - Deterministic anchor time
 */
export function resolveDateRange(
  dateRangeKey = TREND_DATE_RANGES.LAST_30_DAYS,
  customStart = null,
  customEnd = null,
  referenceNow = new Date()
) {
  const now = new Date(referenceNow);
  const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);

  let startDate;
  let endDate = endOfToday;
  let rangeLabel = 'Last 30 Days';
  let previousPeriod = null;

  switch (dateRangeKey) {
    case TREND_DATE_RANGES.LAST_7_DAYS: {
      startDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6, 0, 0, 0, 0);
      rangeLabel = 'Last 7 Days';
      const prevEnd = new Date(startDate.getTime() - 1);
      const prevStart = new Date(prevEnd.getFullYear(), prevEnd.getMonth(), prevEnd.getDate() - 6, 0, 0, 0, 0);
      previousPeriod = {
        startDate: prevStart,
        endDate: prevEnd,
        label: 'Previous 7 Days',
      };
      break;
    }

    case TREND_DATE_RANGES.LAST_90_DAYS: {
      startDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 89, 0, 0, 0, 0);
      rangeLabel = 'Last 90 Days';
      const prevEnd = new Date(startDate.getTime() - 1);
      const prevStart = new Date(prevEnd.getFullYear(), prevEnd.getMonth(), prevEnd.getDate() - 89, 0, 0, 0, 0);
      previousPeriod = {
        startDate: prevStart,
        endDate: prevEnd,
        label: 'Previous 90 Days',
      };
      break;
    }

    case TREND_DATE_RANGES.THIS_YEAR: {
      startDate = new Date(now.getFullYear(), 0, 1, 0, 0, 0, 0);
      rangeLabel = `${now.getFullYear()} Year-to-Date`;
      const elapsedDays = Math.ceil((endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24));
      const prevYearStart = new Date(now.getFullYear() - 1, 0, 1, 0, 0, 0, 0);
      const prevYearEnd = new Date(prevYearStart.getTime() + (elapsedDays * 24 * 60 * 60 * 1000) - 1);
      previousPeriod = {
        startDate: prevYearStart,
        endDate: prevYearEnd,
        label: `Same Period in ${now.getFullYear() - 1}`,
      };
      break;
    }

    case TREND_DATE_RANGES.ALL_TIME: {
      startDate = new Date(0); // Beginning of time
      rangeLabel = 'All Time';
      previousPeriod = null; // No prior period for all time
      break;
    }

    case TREND_DATE_RANGES.CUSTOM: {
      const pStart = customStart ? new Date(customStart) : null;
      const pEnd = customEnd ? new Date(customEnd) : null;

      if (pStart && !isNaN(pStart.getTime()) && pEnd && !isNaN(pEnd.getTime())) {
        let s = new Date(pStart.getFullYear(), pStart.getMonth(), pStart.getDate(), 0, 0, 0, 0);
        let e = new Date(pEnd.getFullYear(), pEnd.getMonth(), pEnd.getDate(), 23, 59, 59, 999);
        // Swap if reversed
        if (s > e) {
          const temp = s;
          s = e;
          e = temp;
        }
        startDate = s;
        endDate = e;
        rangeLabel = `${formatHumanDate(s)} – ${formatHumanDate(e)}`;

        const durationMs = endDate.getTime() - startDate.getTime();
        const prevEnd = new Date(startDate.getTime() - 1);
        const prevStart = new Date(prevEnd.getTime() - durationMs);
        previousPeriod = {
          startDate: prevStart,
          endDate: prevEnd,
          label: 'Previous Equivalent Period',
        };
      } else {
        // Fallback to last 30 days if custom dates are incomplete
        startDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 29, 0, 0, 0, 0);
        rangeLabel = 'Last 30 Days (Custom Fallback)';
        const prevEnd = new Date(startDate.getTime() - 1);
        const prevStart = new Date(prevEnd.getFullYear(), prevEnd.getMonth(), prevEnd.getDate() - 29, 0, 0, 0, 0);
        previousPeriod = {
          startDate: prevStart,
          endDate: prevEnd,
          label: 'Previous 30 Days',
        };
      }
      break;
    }

    case TREND_DATE_RANGES.LAST_30_DAYS:
    default: {
      startDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 29, 0, 0, 0, 0);
      rangeLabel = 'Last 30 Days';
      const prevEnd = new Date(startDate.getTime() - 1);
      const prevStart = new Date(prevEnd.getFullYear(), prevEnd.getMonth(), prevEnd.getDate() - 29, 0, 0, 0, 0);
      previousPeriod = {
        startDate: prevStart,
        endDate: prevEnd,
        label: 'Previous 30 Days',
      };
      break;
    }
  }

  return {
    startDate,
    endDate,
    label: rangeLabel,
    previousPeriod,
  };
}

/**
 * Filters a complaint array based on department, status, mode, and date range
 */
export function filterComplaintsForTrends(
  complaints = [],
  {
    departmentId = 'all',
    status = 'all',
    mode = 'MASTER_ISSUES',
    startDate = null,
    endDate = null,
  } = {}
) {
  if (!Array.isArray(complaints)) {
    return { filteredComplaints: [], excludedMissingDateCount: 0 };
  }

  // 1. Apply Mode Filter (Master Issues vs All Citizen Reports)
  const modeFiltered = filterComplaintsByMode(complaints, mode);

  let excludedMissingDateCount = 0;

  const filtered = modeFiltered.filter((c) => {
    // 2. Department Filter
    if (departmentId && departmentId !== 'all') {
      const gDept = c.departmentId || c.department || (c.category === 'electricity' ? 'streetlights' : c.category);
      if (gDept !== departmentId) return false;
    }

    // 3. Status Filter
    if (status && status !== 'all') {
      if (status === 'RESOLVED') {
        if (!isResolvedStatus(c.status)) return false;
      } else if (status === 'PENDING') {
        if (!isPendingStatus(c.status)) return false;
      } else {
        if (c.status !== status) return false;
      }
    }

    // 4. Date Range Filter
    if (startDate && endDate) {
      const cDate = parseComplaintDate(c);
      if (!cDate) {
        excludedMissingDateCount++;
        return false;
      }
      if (cDate < startDate || cDate > endDate) {
        return false;
      }
    }

    return true;
  });

  return {
    filteredComplaints: filtered,
    excludedMissingDateCount,
  };
}

/**
 * Calculates core summary metrics from a complaint list:
 * - Total Complaints
 * - Resolved Complaints (Verified Resolved + Closed)
 * - Pending Complaints (Total - Resolved)
 * - Resolution Rate (% of Total that are Resolved)
 */
export function calculateSummaryMetrics(complaints = []) {
  const list = Array.isArray(complaints) ? complaints : [];
  const total = list.length;
  const resolved = list.filter((c) => isResolvedStatus(c.status)).length;
  const pending = Math.max(0, total - resolved);
  const resolutionRate = total > 0 ? Number(((resolved / total) * 100).toFixed(1)) : 0;

  return {
    total,
    resolved,
    pending,
    resolutionRate,
  };
}

/**
 * Computes period-over-period comparison between current and previous period metrics
 */
export function calculatePeriodComparison(currentMetrics, previousMetrics) {
  if (!previousMetrics) {
    return {
      hasPreviousData: false,
      total: { diff: 0, percentageChange: 0, trend: 'flat' },
      resolved: { diff: 0, percentageChange: 0, trend: 'flat' },
      pending: { diff: 0, percentageChange: 0, trend: 'flat' },
      resolutionRate: { diffPts: 0, trend: 'flat' },
    };
  }

  const computeDelta = (curr, prev) => {
    const diff = curr - prev;
    let percentageChange = 0;
    if (prev > 0) {
      percentageChange = Number(((diff / prev) * 100).toFixed(1));
    } else if (curr > 0) {
      percentageChange = 100;
    }
    const trend = diff > 0 ? 'up' : diff < 0 ? 'down' : 'flat';
    return { diff, percentageChange, trend };
  };

  const totalDelta = computeDelta(currentMetrics.total, previousMetrics.total);
  const resolvedDelta = computeDelta(currentMetrics.resolved, previousMetrics.resolved);
  const pendingDelta = computeDelta(currentMetrics.pending, previousMetrics.pending);

  const rateDiffPts = Number((currentMetrics.resolutionRate - previousMetrics.resolutionRate).toFixed(1));
  const rateTrend = rateDiffPts > 0 ? 'up' : rateDiffPts < 0 ? 'down' : 'flat';

  return {
    hasPreviousData: true,
    total: totalDelta,
    resolved: resolvedDelta,
    pending: pendingDelta,
    resolutionRate: {
      diffPts: rateDiffPts,
      trend: rateTrend,
    },
  };
}

/**
 * Generates continuous time intervals between startDate and endDate
 * according to chosen granularity (daily, weekly, monthly).
 *
 * Ensures no gaps exist in the chart timeline even if some intervals have 0 complaints.
 */
export function generateContinuousTimeBuckets(
  startDate,
  endDate,
  granularity = TREND_GRANULARITY.DAILY
) {
  if (!startDate || !endDate || isNaN(startDate.getTime()) || isNaN(endDate.getTime())) {
    return [];
  }

  const buckets = [];
  const current = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate(), 0, 0, 0, 0);
  const endCalendar = new Date(endDate.getFullYear(), endDate.getMonth(), endDate.getDate(), 23, 59, 59, 999);

  switch (granularity) {
    case TREND_GRANULARITY.MONTHLY: {
      // Align to first day of month
      current.setDate(1);
      current.setHours(0, 0, 0, 0);
      const endMonth = new Date(endDate.getFullYear(), endDate.getMonth(), 1, 0, 0, 0, 0);

      while (current <= endMonth) {
        const y = current.getFullYear();
        const m = current.getMonth();
        const bStart = new Date(y, m, 1, 0, 0, 0, 0);
        const bEnd = new Date(y, m + 1, 0, 23, 59, 59, 999);

        const key = `${y}-${String(m + 1).padStart(2, '0')}`;
        const label = bStart.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });

        buckets.push({
          key,
          label,
          startDate: bStart,
          endDate: bEnd,
          total: 0,
          resolved: 0,
          pending: 0,
          resolutionRate: 0,
        });

        // Advance to next month
        current.setMonth(current.getMonth() + 1);
      }
      break;
    }

    case TREND_GRANULARITY.WEEKLY: {
      // Normalize to Monday of start week or day
      const day = current.getDay();
      const diffToMonday = current.getDate() - day + (day === 0 ? -6 : 1);
      current.setDate(diffToMonday);
      current.setHours(0, 0, 0, 0);

      while (current <= endCalendar) {
        const bStart = new Date(current);
        const bEnd = new Date(current.getTime() + (7 * 24 * 60 * 60 * 1000) - 1);

        const key = formatDateKey(bStart);
        const label = `${bStart.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`;

        buckets.push({
          key,
          label,
          startDate: bStart,
          endDate: bEnd,
          total: 0,
          resolved: 0,
          pending: 0,
          resolutionRate: 0,
        });

        // Advance 7 days
        current.setDate(current.getDate() + 7);
      }
      break;
    }

    case TREND_GRANULARITY.DAILY:
    default: {
      current.setHours(0, 0, 0, 0);

      // Guard against infinite loop if range is unreasonably wide for daily
      const maxDays = 400;
      let dayCount = 0;

      while (current <= endCalendar && dayCount < maxDays) {
        const bStart = new Date(current);
        const bEnd = new Date(current.getFullYear(), current.getMonth(), current.getDate(), 23, 59, 59, 999);

        const key = formatDateKey(bStart);
        const label = bStart.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

        buckets.push({
          key,
          label,
          startDate: bStart,
          endDate: bEnd,
          total: 0,
          resolved: 0,
          pending: 0,
          resolutionRate: 0,
        });

        current.setDate(current.getDate() + 1);
        dayCount++;
      }
      break;
    }
  }

  return buckets;
}

/**
 * Aggregates a list of complaints into time series buckets for chart visualization
 */
export function aggregateComplaintsToTimeSeries(
  complaints = [],
  {
    startDate,
    endDate,
    granularity = TREND_GRANULARITY.DAILY,
  }
) {
  // If dates are not provided, determine from complaint timestamps or default 30 days
  let effectiveStart = startDate;
  let effectiveEnd = endDate;

  if (!effectiveStart || !effectiveEnd || effectiveStart.getTime() === 0) {
    const validDates = complaints
      .map(parseComplaintDate)
      .filter((d) => d != null)
      .sort((a, b) => a - b);

    if (validDates.length > 0) {
      effectiveStart = new Date(validDates[0].getFullYear(), validDates[0].getMonth(), validDates[0].getDate(), 0, 0, 0, 0);
      effectiveEnd = new Date(
        validDates[validDates.length - 1].getFullYear(),
        validDates[validDates.length - 1].getMonth(),
        validDates[validDates.length - 1].getDate(),
        23,
        59,
        59,
        999
      );
    } else {
      const now = new Date();
      effectiveStart = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 29, 0, 0, 0, 0);
      effectiveEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
    }
  }

  const buckets = generateContinuousTimeBuckets(effectiveStart, effectiveEnd, granularity);
  if (buckets.length === 0) return [];

  // Group complaints into appropriate bucket
  complaints.forEach((c) => {
    const cDate = parseComplaintDate(c);
    if (!cDate) return;

    // Find bucket where b.startDate <= cDate <= b.endDate
    const matchingBucket = buckets.find(
      (b) => cDate >= b.startDate && cDate <= b.endDate
    );

    if (matchingBucket) {
      matchingBucket.total++;
      if (isResolvedStatus(c.status)) {
        matchingBucket.resolved++;
      } else {
        matchingBucket.pending++;
      }
    }
  });

  // Calculate resolution rates for each bucket
  buckets.forEach((b) => {
    b.resolutionRate = b.total > 0 ? Number(((b.resolved / b.total) * 100).toFixed(1)) : 0;
  });

  return buckets;
}
