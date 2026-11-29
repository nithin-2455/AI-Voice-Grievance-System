/**
 * @file hotspotDetectionService.js
 * @description Frontend client service for CivicPulse AI Component 3 (Geospatial DBSCAN Location Hotspot Detection).
 * Communicates with the Express AI Coordinator (/api/ai/hotspots).
 * Includes graceful client-side fallback if the Python ML server is unreachable.
 */

import { getApiUrl } from '../../config/apiConfig.js';

const getAiApiBaseUrl = () => getApiUrl('/api/ai');

/**
 * Calculates exact Haversine distance in meters between two lat/lng pairs
 */
export function calculateHaversineDistance(lat1, lng1, lat2, lng2) {
  if (lat1 == null || lng1 == null || lat2 == null || lng2 == null) return null;
  const lat1Num = Number(lat1);
  const lng1Num = Number(lng1);
  const lat2Num = Number(lat2);
  const lng2Num = Number(lng2);

  if (isNaN(lat1Num) || isNaN(lng1Num) || isNaN(lat2Num) || isNaN(lng2Num)) return null;

  const R = 6371000.0; // Earth radius in meters
  const rad = Math.PI / 180.0;
  const dLat = (lat2Num - lat1Num) * rad;
  const dLng = (lng2Num - lng1Num) * rad;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1Num * rad) * Math.cos(lat2Num * rad) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

/**
 * Normalizes a single hotspot object ensuring contract consistency
 */
export function normalizeHotspotItem(h, idx = 0) {
  const cLat = Number(h.centroid?.latitude ?? h.centroid?.lat ?? h.centroid_lat ?? 0.0);
  const cLng = Number(h.centroid?.longitude ?? h.centroid?.lng ?? h.centroid_lng ?? 0.0);
  const radius = Number(h.cluster_radius_meters ?? h.radius_meters ?? 0.0);
  const score = Number(h.priority_score ?? h.hotspot_score ?? 0.0);
  const totalReports = Number(h.total_report_count ?? h.total_reports ?? h.master_issue_count ?? 1);
  const masterCount = Number(h.master_issue_count ?? 1);
  const uniqueCitizens = h.unique_citizen_count != null ? Number(h.unique_citizen_count) : (h.unique_citizens != null ? Number(h.unique_citizens) : null);

  const clusteredIds = Array.isArray(h.clustered_grievance_ids) && h.clustered_grievance_ids.length > 0
    ? h.clustered_grievance_ids
    : (Array.isArray(h.complaint_ids) && h.complaint_ids.length > 0 ? h.complaint_ids : (Array.isArray(h.sample_complaint_ids) ? h.sample_complaint_ids : []));

  const priorityComponents = h.priority_components || {
    density: 50.0,
    severity: 50.0,
    sla: 50.0,
    sla_risk: 50.0,
    citizens: 50.0,
  };
  const dComp = Number(Number(priorityComponents.density || 0).toFixed(1));
  const sComp = Number(Number(priorityComponents.severity || 0).toFixed(1));
  const slaComp = Number(Number(priorityComponents.sla_risk ?? priorityComponents.sla ?? 0).toFixed(1));
  const cComp = Number(Number(priorityComponents.citizens || 0).toFixed(1));

  // Compute strictly from components to guarantee mathematical agreement
  const computedScore = Number((0.35 * dComp + 0.25 * sComp + 0.20 * slaComp + 0.20 * cComp).toFixed(1));
  const rawScore = h.priority_score ?? h.hotspot_score;
  const finalScore = rawScore != null ? Number(Number(rawScore).toFixed(1)) : computedScore;

  const finalId = h.id || h.hotspot_id || h.cluster_id || `HOTSPOT-${String(idx + 1).padStart(3, '0')}`;

  return {
    ...h,
    id: finalId,
    hotspot_id: h.hotspot_id || h.cluster_id || finalId,
    cluster_id: h.cluster_id || h.hotspot_id || finalId,
    rank: h.rank || idx + 1,
    hotspot_rank: h.hotspot_rank || (finalScore >= 70 ? 'CRITICAL_HOTSPOT' : finalScore >= 50 ? 'HIGH_CONCENTRATION' : finalScore >= 30 ? 'MODERATE_CLUSTER' : 'LOW_DENSITY'),
    centroid: {
      latitude: Number(cLat.toFixed(6)),
      longitude: Number(cLng.toFixed(6)),
      lat: Number(cLat.toFixed(6)),
      lng: Number(cLng.toFixed(6)),
    },
    centroid_lat: Number(cLat.toFixed(6)),
    centroid_lng: Number(cLng.toFixed(6)),
    cluster_radius_meters: Number(radius.toFixed(1)),
    radius_meters: Number(radius.toFixed(1)),
    master_issue_count: masterCount,
    total_report_count: totalReports,
    total_reports: totalReports,
    duplicate_count: Number(h.duplicate_count ?? Math.max(0, totalReports - masterCount)),
    unique_citizen_count: uniqueCitizens,
    unique_citizens: uniqueCitizens,
    priority_score: finalScore,
    hotspot_score: finalScore,
    priority_components: {
      density: dComp,
      severity: sComp,
      sla: slaComp,
      sla_risk: slaComp,
      citizens: cComp,
    },
    clustered_grievance_ids: clusteredIds,
    sample_complaint_ids: clusteredIds.slice(0, 5),
    complaint_ids: clusteredIds,
    explanation: h.explanation || `Hotspot contains ${masterCount} master issues across ${totalReports} citizen reports within a ${radius}m radius.`,
  };
}

export const hotspotDetectionService = {
  /**
   * Fetch geographic hotspots for complaints
   * @param {Object} params - { complaints, mode, department, timeWindow, epsMeters, minSamples }
   * @returns {Promise<Object>} Hotspot detection result or fallback
   */
  async detectHotspots({
    complaints = [],
    mode = 'OVERALL',
    department = null,
    timeWindow = 'ALL_TIME',
    epsMeters = 350.0,
    minSamples = 3,
  } = {}) {
    if (!complaints || complaints.length === 0) {
      return {
        isAvailable: true,
        isFallback: false,
        engine: 'PYTHON_DBSCAN',
        total_clusters: 0,
        total_valid_complaints: 0,
        hotspots: [],
        noise_count: 0,
        noise_percentage: 0.0,
        total_citizen_reports_in_clusters: 0,
        generated_at: new Date().toISOString(),
      };
    }

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 10000);

      const response = await fetch(`${getAiApiBaseUrl()}/hotspots`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          complaints,
          mode,
          department,
          timeWindow,
          epsMeters,
          minSamples,
        }),
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      if (!response.ok) {
        throw new Error(`ML API returned status ${response.status}`);
      }

      const data = await response.json();
      const normalizedHotspots = (data.hotspots || []).map((h, idx) => normalizeHotspotItem(h, idx));

      return {
        isAvailable: true,
        isFallback: false,
        engine: data.engine || 'PYTHON_DBSCAN',
        model: data.model || 'DBSCAN + Spherical Haversine Metric',
        model_version: data.model_version || '3.2.0',
        mode: data.mode || mode,
        department: data.department || department,
        time_window: data.time_window || timeWindow,
        eps_meters: Number(data.eps_meters || epsMeters),
        configured_eps_meters: Number(data.configured_eps_meters || epsMeters),
        min_samples: Number(data.min_samples || minSamples),
        configured_min_samples: Number(data.configured_min_samples || minSamples),
        total_valid_complaints: Number(data.total_valid_complaints || 0),
        total_clusters: normalizedHotspots.length,
        noise_count: Number(data.noise_count || 0),
        noise_percentage: Number(data.noise_percentage || 0.0),
        total_citizen_reports_in_clusters: data.total_citizen_reports_in_clusters || normalizedHotspots.reduce((acc, h) => acc + h.total_report_count, 0),
        hotspots: normalizedHotspots,
        quality_metrics: data.quality_metrics || null,
        generated_at: data.generated_at || new Date().toISOString(),
      };
    } catch (err) {
      console.warn('AI Hotspot API offline/timeout. Executing JS client fallback engine.', err.message);

      // --- Client-side JS Fallback Clustering Engine ---
      const nowMs = Date.now();
      const windowMsMap = {
        '24h': 24 * 3600 * 1000,
        '7d': 7 * 86400 * 1000,
        '30d': 30 * 86400 * 1000,
      };
      const maxAgeMs = windowMsMap[timeWindow] || null;

      // 1. Coordinate range, department, deduplication, and temporal filtering
      const valid = complaints.filter((c) => {
        let lat = c.lat != null ? c.lat : c.latitude;
        let lng = c.lng != null ? c.lng : c.longitude;

        if ((lat == null || lng == null) && c.location && typeof c.location === 'object') {
          if (lat == null) lat = c.location.lat != null ? c.location.lat : c.location.latitude;
          if (lng == null) lng = c.location.lng != null ? c.location.lng : c.location.longitude;
        }

        if (lat == null || lng == null) return false;

        const latF = parseFloat(lat);
        const lngF = parseFloat(lng);
        if (isNaN(latF) || isNaN(lngF)) return false;
        if (latF < -90 || latF > 90 || lngF < -180 || lngF > 180) return false;

        // Department filter
        if (mode === 'DEPARTMENT' && department && department !== 'all') {
          const dept = c.departmentId || c.categoryId;
          if (dept !== department) return false;
        }

        // Deduplication filter: cluster master issues and non-duplicate standalone issues
        const isMaster = c.isMasterIssue !== false;
        const isDup = Boolean(c.isDuplicate);
        if (isDup && !isMaster) return false;

        // Temporal filter
        if (maxAgeMs != null) {
          const createdVal = c.createdAt || c.submittedAt || c.created_at;
          if (createdVal) {
            const tsMs = typeof createdVal === 'number' ? createdVal : new Date(createdVal).getTime();
            if (!isNaN(tsMs) && (nowMs - tsMs) > maxAgeMs) {
              return false;
            }
          }
        }

        c._latF = latF;
        c._lngF = lngF;
        return true;
      });

      if (valid.length < minSamples) {
        return {
          isAvailable: false,
          isFallback: true,
          engine: 'JS_FALLBACK',
          model: 'JavaScript Radius Clustering (Fallback)',
          model_version: '1.2.0',
          mode,
          department,
          time_window: timeWindow,
          eps_meters: epsMeters,
          configured_eps_meters: epsMeters,
          min_samples: minSamples,
          configured_min_samples: minSamples,
          total_valid_complaints: valid.length,
          total_clusters: 0,
          noise_count: valid.length,
          noise_percentage: valid.length > 0 ? 100.0 : 0.0,
          total_citizen_reports_in_clusters: 0,
          hotspots: [],
          quality_metrics: null,
          fallback_reason: err.message || 'Python AI API unreachable',
          message: 'Python ML service is currently offline. Results calculated using JavaScript fallback engine.',
          generated_at: new Date().toISOString(),
        };
      }

      // 2. Spatial Grouping using Spherical Haversine Distance
      const visited = new Set();
      const hotspots = [];
      let clusterSeq = 1;
      let clusteredCount = 0;

      for (let i = 0; i < valid.length; i++) {
        if (visited.has(i)) continue;
        const itemA = valid[i];

        const group = [itemA];
        const groupIndices = [i];

        for (let j = i + 1; j < valid.length; j++) {
          if (visited.has(j)) continue;
          const itemB = valid[j];

          const dist = calculateHaversineDistance(itemA._latF, itemA._lngF, itemB._latF, itemB._lngF);
          if (dist != null && dist <= epsMeters) {
            group.push(itemB);
            groupIndices.push(j);
          }
        }

        if (group.length >= minSamples) {
          groupIndices.forEach((idx) => visited.add(idx));
          clusteredCount += group.length;

          // Centroid
          const meanLat = group.reduce((sum, g) => sum + g._latF, 0) / group.length;
          const meanLng = group.reduce((sum, g) => sum + g._lngF, 0) / group.length;

          // Radius
          let maxDist = 0.0;
          group.forEach((g) => {
            const d = calculateHaversineDistance(meanLat, meanLng, g._latF, g._lngF);
            if (d && d > maxDist) maxDist = d;
          });
          maxDist = Number(maxDist.toFixed(1));

          // Metrics
          const masterCount = group.length;
          const totalReports = group.reduce((acc, g) => acc + (Number(g.reportCount) || 1), 0);
          const totalDuplicates = group.reduce((acc, g) => acc + (Number(g.duplicateCount) || 0), 0);

          // Unique Citizens
          const citizenSet = new Set();
          group.forEach((g) => {
            const cid = g.citizenId || g.userId || g.citizen_id;
            if (cid) citizenSet.add(String(cid));
            const contributors = g.contributingCitizenIds || g.citizenIds || [];
            if (Array.isArray(contributors)) {
              contributors.forEach((c) => c && citizenSet.add(String(c)));
            }
          });
          const hasCitizenData = citizenSet.size > 0;
          const uniqueCitizens = hasCitizenData ? citizenSet.size : null;

          // Severity & SLA Breakdown
          const severityCounts = { critical: 0, high: 0, medium: 0, low: 0 };
          const slaRiskCounts = { breached: 0, urgent: 0, warning: 0, normal: 0 };
          const severityScores = [];
          let openCount = 0;
          let resolvedCount = 0;
          const allMemberIds = [];

          group.forEach((g) => {
            const sev = (g.severity || 'MEDIUM').toUpperCase();
            if (sev === 'CRITICAL') severityCounts.critical++;
            else if (sev === 'HIGH') severityCounts.high++;
            else if (sev === 'LOW') severityCounts.low++;
            else severityCounts.medium++;

            const sevMap = { LOW: 25.0, MEDIUM: 50.0, HIGH: 75.0, CRITICAL: 100.0 };
            severityScores.push(Number(g.priorityScore || sevMap[sev] || 50.0));

            const slaPred = g.aiSlaPrediction || {};
            const riskLvl = (slaPred.riskLevel || '').toUpperCase();
            const isBreached = Boolean(slaPred.predictedBreach === 1 || g.slaBreached);

            if (isBreached) slaRiskCounts.breached++;
            else if (riskLvl === 'HIGH') slaRiskCounts.urgent++;
            else if (riskLvl === 'MEDIUM') slaRiskCounts.warning++;
            else slaRiskCounts.normal++;

            if (['VERIFIED_RESOLVED', 'CLOSED'].includes(g.status)) resolvedCount++;
            else openCount++;

            const gId = g.id || g.grievanceId;
            if (gId) allMemberIds.push(String(gId));
          });

          const avgSeverity = severityScores.length > 0
            ? severityScores.reduce((a, b) => a + b, 0) / severityScores.length
            : 50.0;
          const unresolvedRatio = masterCount > 0 ? openCount / masterCount : 0.0;

          // 4-Factor Prioritization Score:
          // Density (0.35): Compactness (0-50) + Volume (0-50)
          const compactness = (1.0 - Math.min(1.0, maxDist / Math.max(epsMeters, 1.0))) * 50.0;
          const volumeScore = Math.min(50.0, (masterCount / 10.0) * 50.0);
          const sDensity = Math.min(100.0, Math.max(0.0, compactness + volumeScore));

          // Severity (0.25): Average mapped severity
          const sSeverity = Math.min(100.0, Math.max(0.0, avgSeverity));

          // SLA Risk (0.20): Open issues ratio + Breached/High-risk proportion
          const slaRiskProp = (slaRiskCounts.breached * 1.0 + slaRiskCounts.urgent * 0.75 + slaRiskCounts.warning * 0.4) / masterCount;
          const sSla = Math.min(100.0, Math.max(0.0, (unresolvedRatio * 60.0) + (Math.min(1.0, slaRiskProp) * 40.0)));

          // Citizens (0.20): Distinct citizens count & duplicate volume
          const citizenMetric = hasCitizenData ? uniqueCitizens : masterCount;
          const duplicateBonus = Math.max(0, totalReports - masterCount);
          const sCitizens = Math.min(100.0, Math.max(0.0, (citizenMetric / 10.0) * 80.0 + (Math.min(5, duplicateBonus) / 5.0) * 20.0));

          // Normalize component values to 1 decimal place first to guarantee exact mathematical agreement
          const densityComp = Number(sDensity.toFixed(1));
          const severityComp = Number(sSeverity.toFixed(1));
          const slaRiskComp = Number(sSla.toFixed(1));
          const citizensComp = Number(sCitizens.toFixed(1));

          // Priority score is strictly computed from component values:
          // priority_score = 0.35 * density + 0.25 * severity + 0.20 * sla_risk + 0.20 * citizens
          const priorityScore = Math.min(
            100.0,
            Math.max(
              0.0,
              Number((0.35 * densityComp + 0.25 * severityComp + 0.20 * slaRiskComp + 0.20 * citizensComp).toFixed(1))
            )
          );

          const rankLabel = priorityScore >= 70.0
            ? 'CRITICAL_HOTSPOT'
            : priorityScore >= 50.0
            ? 'HIGH_CONCENTRATION'
            : priorityScore >= 30.0
            ? 'MODERATE_CLUSTER'
            : 'LOW_DENSITY';

          const clusterId = `HOTSPOT-${String(clusterSeq++).padStart(3, '0')}`;
          const explanation = `Hotspot contains ${masterCount} master issues within a ${maxDist}m geographic radius ` +
            `(configured radius: ${parseInt(epsMeters, 10)}m, min samples: ${minSamples}). ` +
            `Priority score ${priorityScore}/100 synthesized from ${densityComp.toFixed(1)}% complaint concentration, ` +
            `${severityComp.toFixed(1)}% problem seriousness, ${slaRiskComp.toFixed(1)}% complaint delay risk, and ${citizensComp.toFixed(1)}% people affected.`;

          hotspots.push({
            id: clusterId,
            hotspot_id: clusterId,
            cluster_id: clusterId,
            rank: 0,
            hotspot_rank: rankLabel,
            dominant_department: group[0].departmentName || group[0].departmentId || 'General Municipal',
            dominant_category: group[0].categoryId || 'other',
            department: group[0].departmentName || group[0].departmentId || 'General Municipal',
            category: group[0].categoryId || 'other',
            centroid: {
              latitude: Number(meanLat.toFixed(6)),
              longitude: Number(meanLng.toFixed(6)),
              lat: Number(meanLat.toFixed(6)),
              lng: Number(meanLng.toFixed(6)),
            },
            centroid_lat: Number(meanLat.toFixed(6)),
            centroid_lng: Number(meanLng.toFixed(6)),
            cluster_radius_meters: maxDist,
            radius_meters: maxDist,
            configured_eps_meters: epsMeters,
            eps_meters: epsMeters,
            master_issue_count: masterCount,
            total_report_count: totalReports,
            total_reports: totalReports,
            duplicate_count: totalDuplicates,
            unique_citizen_count: uniqueCitizens,
            unique_citizens: uniqueCitizens,
            open_count: openCount,
            resolved_count: resolvedCount,
            unresolved_ratio: Number(unresolvedRatio.toFixed(4)),
            priority_score: priorityScore,
            hotspot_score: priorityScore,
            average_priority_score: Number(avgSeverity.toFixed(1)),
            priority_components: {
              density: densityComp,
              severity: severityComp,
              sla: slaRiskComp,
              sla_risk: slaRiskComp,
              citizens: citizensComp,
            },
            severity_summary: severityCounts,
            sla_risk_summary: slaRiskCounts,
            clustered_grievance_ids: allMemberIds,
            master_issue_ids: allMemberIds,
            sample_complaint_ids: allMemberIds.slice(0, 5),
            complaint_ids: allMemberIds,
            explanation,
          });
        }
      }

      // Sort by priority_score descending
      hotspots.sort((a, b) => b.priority_score - a.priority_score);
      hotspots.forEach((h, i) => {
        h.rank = i + 1;
      });

      const noiseCount = Math.max(0, valid.length - clusteredCount);
      const noisePercentage = valid.length > 0
        ? Number(((noiseCount / valid.length) * 100).toFixed(1))
        : 0.0;

      return {
        isAvailable: false,
        isFallback: true,
        engine: 'JS_FALLBACK',
        model: 'JavaScript Haversine Radius Clustering (Fallback)',
        model_version: '1.2.0',
        mode,
        department,
        time_window: timeWindow,
        eps_meters: epsMeters,
        configured_eps_meters: epsMeters,
        min_samples: minSamples,
        configured_min_samples: minSamples,
        total_valid_complaints: valid.length,
        total_clusters: hotspots.length,
        noise_count: noiseCount,
        noise_percentage: noisePercentage,
        total_citizen_reports_in_clusters: hotspots.reduce((acc, h) => acc + h.total_report_count, 0),
        hotspots,
        quality_metrics: null,
        fallback_reason: err.message || 'Python AI API unreachable',
        message: 'Python ML service is currently offline or unreachable. Results calculated using JavaScript client fallback engine.',
        generated_at: new Date().toISOString(),
      };
    }
  },
};
