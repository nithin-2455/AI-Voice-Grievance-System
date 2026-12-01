
/**
 * @file anomalyDetectionService.js
 * @description Frontend client service for CivicPulse AI Component 6 (AI Anomaly & Pattern Detection).
 * Communicates with the Express AI Coordinator (/api/ai/anomaly and /api/ai/analyze-anomalies).
 * Includes graceful client-side fallback engine if the ML server is unreachable.
 */

import { getApiUrl } from '../../config/apiConfig.js';

const getAiApiBaseUrl = () => getApiUrl('/api/ai');

/**
 * Safely converts different date formats into a JavaScript Date.
 * Supports:
 * - JavaScript Date objects
 * - ISO date strings
 * - Firestore Timestamp objects
 * - Serialized Firestore Timestamp objects
 * - Unix timestamps in milliseconds
 *
 * Returns null when the supplied date is invalid.
 */
const parseValidDate = (value) => {
  if (value === null || value === undefined || value === '' || typeof value === 'boolean') {
    return null;
  }

  try {
    let date;

    if (value instanceof Date) {
      date = value;
    } else if (
      typeof value === 'object' &&
      typeof value.toDate === 'function'
    ) {
      // Firestore Timestamp object
      date = value.toDate();
    } else if (
      typeof value === 'object' &&
      (value.seconds != null || value._seconds != null)
    ) {
      // Serialized Firestore Timestamp
      const seconds = value.seconds ?? value._seconds;
      const nanoseconds =
        value.nanoseconds ?? value._nanoseconds ?? 0;

      date = new Date(
        Number(seconds) * 1000 +
        Number(nanoseconds) / 1000000
      );
    } else {
      date = new Date(value);
    }

    if (
      !(date instanceof Date) ||
      Number.isNaN(date.getTime())
    ) {
      return null;
    }

    return date;
  } catch (error) {
    console.warn(
      '[Anomaly Detection] Unable to parse date:',
      error.message
    );

    return null;
  }
};

export const anomalyDetectionService = {

  /**
   * Predict anomaly score and level for a single operational window observation.
   * @param {Object} windowData
   * @returns {Promise<Object>} Anomaly prediction result
   */
  async predictAnomaly(windowData = {}) {
    let timeoutId;

    try {
      const controller = new AbortController();

      timeoutId = setTimeout(
        () => controller.abort(),
        3500
      );

      const response = await fetch(
        `${getAiApiBaseUrl()}/anomaly`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(windowData),
          signal: controller.signal,
        }
      );

      if (!response.ok) {
        throw new Error(
          `ML API returned status ${response.status}`
        );
      }

      const data = await response.json();

      return {
        isAvailable: true,
        isFallback: false,
        ...data,
      };

    } catch (err) {
      console.warn(
        'AI Anomaly API offline/timeout. Executing JS client fallback engine.',
        err.message
      );

      const rawVol = Number(
        windowData.raw_report_count || 10
      );

      const dupRatio = Number(
        windowData.duplicate_ratio || 0.0
      );

      const hotspot = Number(
        windowData.hotspot_score || 0.0
      );

      const critRatio = Number(
        windowData.critical_ratio || 0.0
      );

      let score = 0.35;

      if (rawVol >= 30) score += 0.30;
      if (dupRatio >= 0.80) score += 0.20;
      if (hotspot >= 80.0) score += 0.15;
      if (critRatio >= 0.60) score += 0.15;

      const finalScore = Math.min(
        0.98,
        Math.max(0.10, score)
      );

      const level =
        finalScore < 0.50
          ? 'LOW'
          : finalScore < 0.75
            ? 'MEDIUM'
            : 'HIGH';

      return {
        isAvailable: true,
        isFallback: true,
        is_anomaly: finalScore >= 0.50,
        anomaly_score: Number(finalScore.toFixed(4)),
        anomaly_level: level,

        anomaly_type:
          rawVol >= 30
            ? 'VOLUME_SPIKE'
            : dupRatio >= 0.80
              ? 'DUPLICATE_CONCENTRATION'
              : 'NORMAL_PATTERN',

        contributing_indicators: [
          rawVol >= 30
            ? `Raw report volume is elevated (${rawVol} complaints)`
            : 'Normal volume',
        ],

        threshold_low_medium: 0.50,
        threshold_medium_high: 0.75,
        model_version: '6.0.0-js-fallback',
        timestamp:
          windowData.date || new Date().toISOString(),
      };

    } finally {
      if (timeoutId) {
        clearTimeout(timeoutId);
      }
    }
  },

  /**
   * Analyze batch of historical operational windows for Admin Dashboard.
   * @param {Array<Object>} windows
   * @returns {Promise<Object>} Batch analysis results
   */
  async analyzeAnomaliesBatch(windows = []) {
    let timeoutId;

    try {
      const controller = new AbortController();

      timeoutId = setTimeout(
        () => controller.abort(),
        10000
      );

      const response = await fetch(
        `${getAiApiBaseUrl()}/analyze-anomalies`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ windows }),
          signal: controller.signal,
        }
      );

      if (!response.ok) {
        throw new Error(
          `ML API returned status ${response.status}`
        );
      }

      const data = await response.json();

      return {
        isAvailable: true,
        isFallback: false,
        ...data,
      };

    } catch (err) {
      console.warn(
        'AI Batch Anomaly API offline/timeout. Executing JS client fallback batch analysis.',
        err.message
      );

      const fallbackResults = await Promise.all(
        windows.map((w) => this.predictAnomaly(w))
      );

      const formatted = fallbackResults.map((r, i) => ({
        ...windows[i],
        ...r,
        window_id:
          windows[i].window_id || `WIN-${i + 1}`,
        date:
          windows[i].date || new Date().toISOString(),
        department_code:
          windows[i].department_code || 'DEPT_GENERAL',
        district:
          windows[i].district || 'Salem',
        village:
          windows[i].village || 'Salem Central',
        raw_report_count:
          windows[i].raw_report_count || 0,
        master_issue_count:
          windows[i].master_issue_count || 0,
        duplicate_ratio:
          windows[i].duplicate_ratio || 0.0,
        hotspot_score:
          windows[i].hotspot_score || 0.0,
      }));

      formatted.sort(
        (a, b) => b.anomaly_score - a.anomaly_score
      );

      const anomCount = formatted.filter(
        (f) => f.is_anomaly
      ).length;

      return {
        isAvailable: true,
        isFallback: true,
        results: formatted,
        total_analyzed: formatted.length,
        anomalies_detected: anomCount,
        model_version: '6.0.0-js-fallback',
      };

    } finally {
      if (timeoutId) {
        clearTimeout(timeoutId);
      }
    }
  },

  /**
   * Dynamically aggregates real complaint records into operational analysis windows.
   * Supports Firestore Timestamp and standard JavaScript date formats.
   *
   * @param {Array<Object>} grievances - List of real complaints
   * @returns {Array<Object>} Aggregated operational windows
   */
  aggregateGrievancesToWindows(grievances = []) {

    if (
      !Array.isArray(grievances) ||
      grievances.length === 0
    ) {
      return [];
    }

    const deptCodeMap = {
      roads: 'DEPT_ROADS',
      drainage: 'DEPT_DRAINAGE',
      garbage: 'DEPT_SANITATION',
      water: 'DEPT_WATER',
      streetlights: 'DEPT_ELECTRICITY',
      infrastructure: 'DEPT_WORKS',
      other: 'DEPT_GENERAL',
    };

    // Group by (departmentId, dateStr, district)
    const groups = new Map();

    grievances.forEach((g) => {

      if (!g || typeof g !== 'object') {
        console.warn(
          '[Anomaly Detection] Skipping invalid grievance record.'
        );
        return;
      }

      const dept = String(
        g.departmentId || g.category || 'other'
      ).toLowerCase();

      // Safely parse grievance creation date without inventing dates for missing/invalid records.
      const parsedDate = parseValidDate(g.createdAt);

      // Skip records with missing or invalid dates.
      if (!parsedDate) {
        console.warn(
          '[Anomaly Detection] Skipping grievance with missing or invalid createdAt:',
          g.id || g.complaintId || 'Unknown ID'
        );
        return;
      }

      // Safe ISO date conversion.
      const createdDate = parsedDate
        .toISOString()
        .split('T')[0];

      const dist =
        g.district ||
        g.location?.district ||
        'Salem';

      const key = `${dept}|${createdDate}|${dist}`;

      if (!groups.has(key)) {
        groups.set(key, {
          departmentId: dept,
          department_code:
            deptCodeMap[dept] || 'DEPT_GENERAL',
          date: createdDate,
          district: dist,
          villageCounts: {},
          complaints: [],
        });
      }

      const group = groups.get(key);

      group.complaints.push(g);

      const vill =
        g.village ||
        g.location?.village ||
        'Central Ward';

      group.villageCounts[vill] =
        (group.villageCounts[vill] || 0) + 1;

    });

    const windows = [];
    let idx = 1;

    groups.forEach((group) => {

      const total = group.complaints.length;

      if (total === 0) return;

      // Calculate master issue count.
      const masterCount = group.complaints.filter(
        (c) => c.isMasterIssue || !c.isDuplicate
      ).length;

      const dupRatio = Number(
        ((total - masterCount) / total).toFixed(3)
      );

      // Calculate critical complaint count.
      const criticalCount = group.complaints.filter((c) => {
        const p = String(
          c.priorityLevel ||
          c.priority ||
          c.severity ||
          ''
        ).toUpperCase();

        return (
          p === 'CRITICAL' ||
          p === 'EMERGENCY'
        );
      }).length;

      const criticalRatio = Number(
        (criticalCount / total).toFixed(3)
      );

      // Calculate overdue SLA risk.
      const now = new Date();

      const highSlaRiskCount = group.complaints.filter((c) => {

        const isResolved = [
          'VERIFIED_RESOLVED',
          'CLOSED',
        ].includes(c.status);

        if (isResolved) return false;

        if (!c.resolutionSlaDue) return false;

        const dueDate = parseValidDate(
          c.resolutionSlaDue
        );

        return dueDate !== null && dueDate < now;

      }).length;

      const highSlaRiskRatio = Number(
        (highSlaRiskCount / total).toFixed(3)
      );

      // Identify primary village.
      let topVillage = 'Central Ward';
      let maxVillCount = 0;

      Object.entries(group.villageCounts).forEach(
        ([v, cnt]) => {

          if (cnt > maxVillCount) {
            maxVillCount = cnt;
            topVillage = v;
          }

        }
      );

      // Calculate average priority score.
      const totalScore = group.complaints.reduce(
        (acc, c) => {
          const score = Number(c.priorityScore);

          return acc + (
            Number.isFinite(score)
              ? score
              : 50
          );
        },
        0
      );

      const avgScore = Number(
        (totalScore / total).toFixed(1)
      );

      // Generate operational window.
      windows.push({

        window_id:
          `WIN-${group.date.replace(/-/g, '')}-${group.departmentId.toUpperCase().slice(0, 4)}-${String(idx++).padStart(3, '0')}`,

        date: group.date,

        department_code: group.department_code,

        departmentId: group.departmentId,

        district: group.district,

        village: topVillage,

        raw_report_count: total,

        master_issue_count: masterCount,

        duplicate_ratio: dupRatio,

        reports_per_master_issue: Number(
          (total / Math.max(1, masterCount)).toFixed(1)
        ),

        hotspot_score: avgScore,

        local_density: Number(
          (Math.min(1.0, total / 20)).toFixed(3)
        ),

        cluster_size: total,

        critical_count: criticalCount,

        high_count: group.complaints.filter((c) => {
          const priority = String(
            c.priorityLevel || c.severity || ''
          ).toUpperCase();

          return priority === 'HIGH';
        }).length,

        critical_ratio: criticalRatio,

        high_sla_risk_count: highSlaRiskCount,

        high_sla_risk_ratio: highSlaRiskRatio,

        rate_of_change: Number(
          (total > 10 ? total / 5 : 1.0).toFixed(2)
        ),

        status: 'UNREVIEWED',

      });

    });

    return windows;
  },
};

export default anomalyDetectionService;
