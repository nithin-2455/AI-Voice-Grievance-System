/**
 * @file anomalyDetectionService.js
 * @description Frontend client service for CivicPulse AI Component 6 (AI Anomaly & Pattern Detection).
 * Communicates with the Express AI Coordinator (/api/ai/anomaly and /api/ai/analyze-anomalies).
 * Includes graceful client-side fallback engine if the ML server is unreachable.
 */

import { getApiUrl } from '../../config/apiConfig.js';

const getAiApiBaseUrl = () => getApiUrl('/api/ai');

export const anomalyDetectionService = {
  /**
   * Predict anomaly score and level for a single operational window observation
   * @param {Object} windowData
   * @returns {Promise<Object>} Anomaly prediction result
   */
  async predictAnomaly(windowData = {}) {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 3500);

      const response = await fetch(`${getAiApiBaseUrl()}/anomaly`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(windowData),
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      if (!response.ok) {
        throw new Error(`ML API returned status ${response.status}`);
      }

      const data = await response.json();
      return {
        isAvailable: true,
        isFallback: false,
        ...data,
      };
    } catch (err) {
      console.warn('AI Anomaly API offline/timeout. Executing JS client fallback engine.', err.message);

      const rawVol = Number(windowData.raw_report_count || 10);
      const dupRatio = Number(windowData.duplicate_ratio || 0.0);
      const hotspot = Number(windowData.hotspot_score || 0.0);
      const critRatio = Number(windowData.critical_ratio || 0.0);

      let score = 0.35;
      if (rawVol >= 30) score += 0.30;
      if (dupRatio >= 0.80) score += 0.20;
      if (hotspot >= 80.0) score += 0.15;
      if (critRatio >= 0.60) score += 0.15;

      const finalScore = Math.min(0.98, Math.max(0.10, score));
      const level = finalScore < 0.50 ? 'LOW' : finalScore < 0.75 ? 'MEDIUM' : 'HIGH';

      return {
        isAvailable: true,
        isFallback: true,
        is_anomaly: finalScore >= 0.50,
        anomaly_score: Number(finalScore.toFixed(4)),
        anomaly_level: level,
        anomaly_type: rawVol >= 30 ? 'VOLUME_SPIKE' : dupRatio >= 0.80 ? 'DUPLICATE_CONCENTRATION' : 'NORMAL_PATTERN',
        contributing_indicators: [
          rawVol >= 30 ? `Raw report volume is elevated (${rawVol} complaints)` : 'Normal volume',
        ],
        threshold_low_medium: 0.50,
        threshold_medium_high: 0.75,
        model_version: '6.0.0-js-fallback',
        timestamp: windowData.date || new Date().toISOString(),
      };
    }
  },

  /**
   * Analyze batch of historical operational windows for Admin Dashboard
   * @param {Array<Object>} windows
   * @returns {Promise<Object>} Batch analysis results
   */
  async analyzeAnomaliesBatch(windows = []) {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 10000);

      const response = await fetch(`${getAiApiBaseUrl()}/analyze-anomalies`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ windows }),
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      if (!response.ok) {
        throw new Error(`ML API returned status ${response.status}`);
      }

      const data = await response.json();
      return {
        isAvailable: true,
        isFallback: false,
        ...data,
      };
    } catch (err) {
      console.warn('AI Batch Anomaly API offline/timeout. Executing JS client fallback batch analysis.', err.message);

      const fallbackResults = await Promise.all(windows.map((w) => this.predictAnomaly(w)));
      const formatted = fallbackResults.map((r, i) => ({
        ...windows[i],
        ...r,
        window_id: windows[i].window_id || `WIN-${i + 1}`,
        date: windows[i].date || new Date().toISOString(),
        department_code: windows[i].department_code || 'DEPT_GENERAL',
        district: windows[i].district || 'Salem',
        village: windows[i].village || 'Salem Central',
        raw_report_count: windows[i].raw_report_count || 0,
        master_issue_count: windows[i].master_issue_count || 0,
        duplicate_ratio: windows[i].duplicate_ratio || 0.0,
        hotspot_score: windows[i].hotspot_score || 0.0,
      }));

      formatted.sort((a, b) => b.anomaly_score - a.anomaly_score);
      const anomCount = formatted.filter((f) => f.is_anomaly).length;

      return {
        isAvailable: true,
        isFallback: true,
        results: formatted,
        total_analyzed: formatted.length,
        anomalies_detected: anomCount,
        model_version: '6.0.0-js-fallback',
      };
    }
  },

  /**
   * Dynamically aggregates real complaint records into operational analysis windows
   * for reliable, non-fabricated anomaly detection.
   * @param {Array<Object>} grievances - List of real complaints
   * @returns {Array<Object>} Aggregated operational windows
   */
  aggregateGrievancesToWindows(grievances = []) {
    if (!Array.isArray(grievances) || grievances.length === 0) {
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
      const dept = (g.departmentId || g.category || 'other').toLowerCase();
      const createdDate = g.createdAt ? new Date(g.createdAt).toISOString().split('T')[0] : new Date().toISOString().split('T')[0];
      const dist = g.district || g.location?.district || 'Salem';
      const key = `${dept}|${createdDate}|${dist}`;

      if (!groups.has(key)) {
        groups.set(key, {
          departmentId: dept,
          department_code: deptCodeMap[dept] || 'DEPT_GENERAL',
          date: createdDate,
          district: dist,
          villageCounts: {},
          complaints: [],
        });
      }

      const group = groups.get(key);
      group.complaints.push(g);
      const vill = g.village || g.location?.village || 'Central Ward';
      group.villageCounts[vill] = (group.villageCounts[vill] || 0) + 1;
    });

    const windows = [];
    let idx = 1;

    groups.forEach((group) => {
      const total = group.complaints.length;
      if (total === 0) return;

      const masterCount = group.complaints.filter((c) => c.isMasterIssue || !c.isDuplicate).length;
      const dupRatio = Number(((total - masterCount) / total).toFixed(3));
      const criticalCount = group.complaints.filter((c) => {
        const p = (c.priorityLevel || c.priority || c.severity || '').toUpperCase();
        return p === 'CRITICAL' || p === 'EMERGENCY';
      }).length;
      const criticalRatio = Number((criticalCount / total).toFixed(3));

      const now = new Date();
      const highSlaRiskCount = group.complaints.filter((c) => {
        const isResolved = ['VERIFIED_RESOLVED', 'CLOSED'].includes(c.status);
        if (isResolved) return false;
        return c.resolutionSlaDue && new Date(c.resolutionSlaDue) < now;
      }).length;
      const highSlaRiskRatio = Number((highSlaRiskCount / total).toFixed(3));

      // Primary village
      let topVillage = 'Central Ward';
      let maxVillCount = 0;
      Object.entries(group.villageCounts).forEach(([v, cnt]) => {
        if (cnt > maxVillCount) {
          maxVillCount = cnt;
          topVillage = v;
        }
      });

      // Average priority score
      const totalScore = group.complaints.reduce((acc, c) => acc + (c.priorityScore || 50), 0);
      const avgScore = Number((totalScore / total).toFixed(1));

      windows.push({
        window_id: `WIN-${group.date.replace(/-/g, '')}-${group.departmentId.toUpperCase().slice(0, 4)}-${String(idx++).padStart(3, '0')}`,
        date: group.date,
        department_code: group.department_code,
        departmentId: group.departmentId,
        district: group.district,
        village: topVillage,
        raw_report_count: total,
        master_issue_count: masterCount,
        duplicate_ratio: dupRatio,
        reports_per_master_issue: Number((total / Math.max(1, masterCount)).toFixed(1)),
        hotspot_score: avgScore,
        local_density: Number((Math.min(1.0, total / 20)).toFixed(3)),
        cluster_size: total,
        critical_count: criticalCount,
        high_count: group.complaints.filter((c) => ((c.priorityLevel || c.severity || '').toUpperCase()) === 'HIGH').length,
        critical_ratio: criticalRatio,
        high_sla_risk_count: highSlaRiskCount,
        high_sla_risk_ratio: highSlaRiskRatio,
        rate_of_change: Number((total > 10 ? total / 5 : 1.0).toFixed(2)),
        status: 'UNREVIEWED',
      });
    });

    return windows;
  },
};

export default anomalyDetectionService;
