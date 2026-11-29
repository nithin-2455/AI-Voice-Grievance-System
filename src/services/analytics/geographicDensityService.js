/**
 * @file geographicDensityService.js
 * @description Coordinate-based Geographic Density & Spatial Aggregation Service for NagarMitra AI.
 * Handles:
 * - Safe GPS coordinate extraction, validation, and out-of-bounds exclusion
 * - 4-tier density classification (Green: 1-2, Yellow: 3-5, Orange: 6-10, Red: >10)
 * - 5-tier choropleth volume classification (Zero: 0, Low: 1-2, Moderate: 3-5, High: 6-10, Very High: >10)
 * - Master Issues Mode vs All Citizen Reports Mode filtering
 * - Geographic extent bounding box computation with padding envelope
 * - Village and area aggregations, rankings, department and status breakdowns
 * - Administrative village/ward integration with official location master data
 * - Haversine distance and spatial proximity density calculations
 */

import { COMPLAINT_STATUS } from '../../models/schema.js';
import { DISTRICT_MASTER_DATA } from '../../models/locationMaster.js';

/**
 * 4-Tier Density Classification & Color Gradient:
 * - Green: low complaint density (1–2 complaints)
 * - Yellow: moderate density (3–5 complaints)
 * - Orange: high density (6–10 complaints)
 * - Red: very high density (>10 complaints)
 */
export const DENSITY_TIERS = {
  LOW: {
    key: 'LOW',
    label: 'Low Density',
    range: '1–2 complaints',
    min: 1,
    max: 2,
    color: '#10b981', // Emerald green
    fill: '#34d399',
    haloColor: 'rgba(16, 185, 129, 0.25)',
    canvasGlow: 'rgba(16, 185, 129, 0.35)',
    border: '#059669',
    badgeVariant: 'success',
  },
  MODERATE: {
    key: 'MODERATE',
    label: 'Moderate Density',
    range: '3–5 complaints',
    min: 3,
    max: 5,
    color: '#eab308', // Amber yellow
    fill: '#fde047',
    haloColor: 'rgba(234, 179, 8, 0.28)',
    canvasGlow: 'rgba(234, 179, 8, 0.45)',
    border: '#ca8a04',
    badgeVariant: 'warning',
  },
  HIGH: {
    key: 'HIGH',
    label: 'High Density',
    range: '6–10 complaints',
    min: 6,
    max: 10,
    color: '#f97316', // Orange
    fill: '#fb923c',
    haloColor: 'rgba(249, 115, 22, 0.35)',
    canvasGlow: 'rgba(249, 115, 22, 0.55)',
    border: '#ea580c',
    badgeVariant: 'warning',
  },
  VERY_HIGH: {
    key: 'VERY_HIGH',
    label: 'Very High Density',
    range: '>10 complaints',
    min: 11,
    max: Infinity,
    color: '#ef4444', // Red
    fill: '#f87171',
    haloColor: 'rgba(239, 68, 68, 0.42)',
    canvasGlow: 'rgba(239, 68, 68, 0.70)',
    border: '#dc2626',
    badgeVariant: 'danger',
  },
};

/**
 * 5-Tier Sequential Choropleth Volume Classification for Administrative Areas:
 * - Gray: 0 complaints (zero recorded volume)
 * - Green: 1-2 complaints (low volume)
 * - Yellow: 3-5 complaints (moderate volume)
 * - Orange: 6-10 complaints (high volume)
 * - Red: >10 complaints (critical volume)
 */
export const CHOROPLETH_TIERS = {
  ZERO: {
    key: 'ZERO',
    label: 'Zero Complaints',
    range: '0 complaints',
    min: 0,
    max: 0,
    color: '#64748b', // Slate gray
    fill: '#94a3b8',
    haloColor: 'rgba(148, 163, 184, 0.15)',
    border: '#475569',
    radius: 11,
    badgeVariant: 'neutral',
  },
  LOW: {
    key: 'LOW',
    label: 'Low Volume',
    range: '1–2 complaints',
    min: 1,
    max: 2,
    color: '#10b981', // Emerald green
    fill: '#34d399',
    haloColor: 'rgba(16, 185, 129, 0.25)',
    border: '#059669',
    radius: 16,
    badgeVariant: 'success',
  },
  MODERATE: {
    key: 'MODERATE',
    label: 'Moderate Volume',
    range: '3–5 complaints',
    min: 3,
    max: 5,
    color: '#eab308', // Amber yellow
    fill: '#fde047',
    haloColor: 'rgba(234, 179, 8, 0.28)',
    border: '#ca8a04',
    radius: 20,
    badgeVariant: 'warning',
  },
  HIGH: {
    key: 'HIGH',
    label: 'High Volume',
    range: '6–10 complaints',
    min: 6,
    max: 10,
    color: '#f97316', // Orange
    fill: '#fb923c',
    haloColor: 'rgba(249, 115, 22, 0.35)',
    border: '#ea580c',
    radius: 25,
    badgeVariant: 'warning',
  },
  VERY_HIGH: {
    key: 'VERY_HIGH',
    label: 'Very High Volume',
    range: '>10 complaints',
    min: 11,
    max: Infinity,
    color: '#ef4444', // Red
    fill: '#f87171',
    haloColor: 'rgba(239, 68, 68, 0.45)',
    border: '#dc2626',
    radius: 30,
    badgeVariant: 'danger',
  },
};

/**
 * Returns density tier based on complaint count
 */
export function getDensityTier(count) {
  const num = Number(count) || 0;
  if (num > 10) return DENSITY_TIERS.VERY_HIGH;
  if (num >= 6) return DENSITY_TIERS.HIGH;
  if (num >= 3) return DENSITY_TIERS.MODERATE;
  return DENSITY_TIERS.LOW;
}

/**
 * Returns sequential choropleth tier based on complaint count
 */
export function getChoroplethTier(count) {
  const num = Number(count) || 0;
  if (num > 10) return CHOROPLETH_TIERS.VERY_HIGH;
  if (num >= 6) return CHOROPLETH_TIERS.HIGH;
  if (num >= 3) return CHOROPLETH_TIERS.MODERATE;
  if (num >= 1) return CHOROPLETH_TIERS.LOW;
  return CHOROPLETH_TIERS.ZERO;
}

/**
 * Validates and extracts lat/lng coordinates from any complaint object
 * Excludes missing, invalid, or out-of-range coordinates safely
 */
export function extractComplaintCoordinates(complaint) {
  if (!complaint) return null;

  const rawLat =
    complaint.lat ??
    complaint.latitude ??
    complaint.location?.lat ??
    complaint.location?.latitude;

  const rawLng =
    complaint.lng ??
    complaint.longitude ??
    complaint.location?.lng ??
    complaint.location?.longitude;

  if (rawLat == null || rawLng == null) return null;

  const lat = Number(rawLat);
  const lng = Number(rawLng);

  if (isNaN(lat) || isNaN(lng)) return null;

  // Earth coordinate bounds
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;

  // Reject exact 0,0 (Null Island uninitialized coordinate)
  if (Math.abs(lat) < 0.00001 && Math.abs(lng) < 0.00001) return null;

  return { lat, lng };
}

/**
 * Checks whether coordinates object is valid
 */
export function isValidCoordinate(coords) {
  return (
    coords != null &&
    typeof coords.lat === 'number' &&
    typeof coords.lng === 'number' &&
    !isNaN(coords.lat) &&
    !isNaN(coords.lng) &&
    coords.lat >= -90 &&
    coords.lat <= 90 &&
    coords.lng >= -180 &&
    coords.lng <= 180 &&
    !(Math.abs(coords.lat) < 0.00001 && Math.abs(coords.lng) < 0.00001)
  );
}

/**
 * Calculates Haversine distance in meters between two lat/lng pairs
 */
export function calculateDistanceMeters(lat1, lng1, lat2, lng2) {
  if (lat1 == null || lng1 == null || lat2 == null || lng2 == null) return null;
  const numLat1 = Number(lat1);
  const numLng1 = Number(lng1);
  const numLat2 = Number(lat2);
  const numLng2 = Number(lng2);

  if (isNaN(numLat1) || isNaN(numLng1) || isNaN(numLat2) || isNaN(numLng2)) return null;

  const R = 6371000; // Earth radius in meters
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(numLat2 - numLat1);
  const dLng = toRad(numLng2 - numLng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(numLat1)) * Math.cos(toRad(numLat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

/**
 * Extracts village or area name defensively from a complaint
 */
export function getComplaintVillage(complaint) {
  if (!complaint) return 'Unspecified Area';
  return (
    complaint.village ||
    complaint.location?.village ||
    complaint.ward ||
    complaint.location?.ward ||
    complaint.area ||
    complaint.location?.landmark ||
    'Unspecified Area'
  ).trim();
}

/**
 * Extracts district defensively from a complaint
 */
export function getComplaintDistrict(complaint) {
  if (!complaint) return 'Salem';
  return (
    complaint.district ||
    complaint.location?.district ||
    'Salem'
  ).trim();
}

/**
 * Filters complaints according to view mode:
 * - 'MASTER_ISSUES': count each master issue once (!c.isDuplicate || c.isMasterIssue)
 * - 'ALL_CITIZEN_REPORTS': count every citizen submission, including duplicates
 */
export function filterComplaintsByMode(complaints = [], mode = 'MASTER_ISSUES') {
  if (!Array.isArray(complaints)) return [];
  if (mode === 'MASTER_ISSUES') {
    return complaints.filter((c) => Boolean(c.isMasterIssue || !c.isDuplicate));
  }
  return [...complaints];
}

/**
 * Computes the geographic bounding box of a list of plotted points
 */
export function calculateGeographicExtent(points = []) {
  if (!points || points.length === 0) {
    // Default fallback extent centered on Salem jurisdiction (11.6643 N, 78.1460 E)
    return {
      minLat: 11.45,
      maxLat: 11.85,
      minLng: 77.80,
      maxLng: 78.60,
      centerLat: 11.6643,
      centerLng: 78.1460,
      hasData: false,
    };
  }

  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLng = Infinity;
  let maxLng = -Infinity;

  points.forEach((p) => {
    const lat = p.lat ?? p.latitude;
    const lng = p.lng ?? p.longitude;
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
    if (lng < minLng) minLng = lng;
    if (lng > maxLng) maxLng = lng;
  });

  // If points collapse to single coordinate or zero delta, add a 0.04 deg envelope
  if (maxLat - minLat < 0.005) {
    minLat -= 0.02;
    maxLat += 0.02;
  }
  if (maxLng - minLng < 0.005) {
    minLng -= 0.02;
    maxLng += 0.02;
  }

  // Add 12% padding so coordinates don't press against canvas boundaries
  const padLat = (maxLat - minLat) * 0.12;
  const padLng = (maxLng - minLng) * 0.12;

  const paddedMinLat = minLat - padLat;
  const paddedMaxLat = maxLat + padLat;
  const paddedMinLng = minLng - padLng;
  const paddedMaxLng = maxLng + padLng;

  return {
    minLat: paddedMinLat,
    maxLat: paddedMaxLat,
    minLng: paddedMinLng,
    maxLng: paddedMaxLng,
    centerLat: (paddedMinLat + paddedMaxLat) / 2,
    centerLng: (paddedMinLng + paddedMaxLng) / 2,
    hasData: true,
  };
}

/**
 * Groups and aggregates complaints by village or area
 */
export function aggregateComplaintsByVillage(complaints = []) {
  const villageMap = new Map();

  complaints.forEach((c) => {
    const village = getComplaintVillage(c);
    const district = getComplaintDistrict(c);
    const coords = extractComplaintCoordinates(c);

    if (!villageMap.has(village)) {
      villageMap.set(village, {
        name: village,
        district,
        complaints: [],
        validCoordinatesCount: 0,
        categoryCounts: {},
        statusCounts: {},
        sumLat: 0,
        sumLng: 0,
      });
    }

    const entry = villageMap.get(village);
    entry.complaints.push(c);

    if (coords) {
      entry.validCoordinatesCount += 1;
      entry.sumLat += coords.lat;
      entry.sumLng += coords.lng;
    }

    const cat = c.departmentId || c.categoryId || 'other';
    entry.categoryCounts[cat] = (entry.categoryCounts[cat] || 0) + 1;

    const st = c.status || COMPLAINT_STATUS.SUBMITTED;
    entry.statusCounts[st] = (entry.statusCounts[st] || 0) + 1;
  });

  return Array.from(villageMap.values()).map((v) => {
    const total = v.complaints.length;
    let topCategory = 'None';
    let maxCatCount = 0;
    Object.entries(v.categoryCounts).forEach(([catId, count]) => {
      if (count > maxCatCount) {
        maxCatCount = count;
        topCategory = catId;
      }
    });

    return {
      name: v.name,
      district: v.district,
      totalComplaints: total,
      validCoordinatesCount: v.validCoordinatesCount,
      densityTier: getDensityTier(total),
      choroplethTier: getChoroplethTier(total),
      categoryCounts: v.categoryCounts,
      statusCounts: v.statusCounts,
      topCategory,
      topCategoryCount: maxCatCount,
      complaints: v.complaints,
      centroid:
        v.validCoordinatesCount > 0
          ? {
              lat: v.sumLat / v.validCoordinatesCount,
              lng: v.sumLng / v.validCoordinatesCount,
            }
          : null,
    };
  }).sort((a, b) => b.totalComplaints - a.totalComplaints);
}

/**
 * Aggregates all recognized administrative villages in a district using DISTRICT_MASTER_DATA,
 * joining them with actual complaints without inventing boundary polygons or centroids.
 *
 * Villages with 0 complaints are retained with a ZERO volume tier.
 * Unmapped/Unspecified areas are retained and marked with isUnmapped: true.
 */
export function aggregateDistrictVillagesWithMaster(districtName = 'Salem', complaints = []) {
  const normalizedDistrict = (districtName && districtName !== 'all') ? districtName : 'Salem';
  const masterEntry = DISTRICT_MASTER_DATA[normalizedDistrict] || DISTRICT_MASTER_DATA['Salem'];
  const masterVillages = masterEntry ? masterEntry.villages : [];

  // 1. Group complaints by village
  const complaintsByVillage = aggregateComplaintsByVillage(complaints);
  const matchedVillageNames = new Set();

  const results = [];

  // 2. Map all recognized master administrative villages
  masterVillages.forEach((mv) => {
    const matchingAgg = complaintsByVillage.find(
      (c) => c.name.toLowerCase().trim() === mv.name.toLowerCase().trim()
    );

    if (matchingAgg) {
      matchedVillageNames.add(matchingAgg.name);
      results.push({
        name: mv.name,
        zone: mv.zone || 'Administrative Division',
        district: normalizedDistrict,
        lat: mv.lat,
        lng: mv.lng,
        hasGeometry: true,
        isUnmapped: false,
        totalComplaints: matchingAgg.totalComplaints,
        validCoordinatesCount: matchingAgg.validCoordinatesCount,
        densityTier: matchingAgg.densityTier,
        choroplethTier: matchingAgg.choroplethTier,
        categoryCounts: matchingAgg.categoryCounts,
        statusCounts: matchingAgg.statusCounts,
        topCategory: matchingAgg.topCategory,
        topCategoryCount: matchingAgg.topCategoryCount,
        complaints: matchingAgg.complaints,
        centroid: { lat: mv.lat, lng: mv.lng },
      });
    } else {
      // Village has 0 complaints in current filter/mode
      results.push({
        name: mv.name,
        zone: mv.zone || 'Administrative Division',
        district: normalizedDistrict,
        lat: mv.lat,
        lng: mv.lng,
        hasGeometry: true,
        isUnmapped: false,
        totalComplaints: 0,
        validCoordinatesCount: 0,
        densityTier: DENSITY_TIERS.LOW,
        choroplethTier: CHOROPLETH_TIERS.ZERO,
        categoryCounts: {},
        statusCounts: {},
        topCategory: 'None',
        topCategoryCount: 0,
        complaints: [],
        centroid: { lat: mv.lat, lng: mv.lng },
      });
    }
  });

  // 3. Include any unmapped villages or areas from complaints that are not in masterVillages (e.g., "Unspecified Area")
  complaintsByVillage.forEach((cv) => {
    if (!matchedVillageNames.has(cv.name)) {
      results.push({
        name: cv.name,
        zone: 'Unassigned Administrative Zone',
        district: cv.district || normalizedDistrict,
        lat: cv.centroid ? cv.centroid.lat : null,
        lng: cv.centroid ? cv.centroid.lng : null,
        hasGeometry: Boolean(cv.centroid),
        isUnmapped: !Boolean(cv.centroid),
        totalComplaints: cv.totalComplaints,
        validCoordinatesCount: cv.validCoordinatesCount,
        densityTier: cv.densityTier,
        choroplethTier: cv.choroplethTier,
        categoryCounts: cv.categoryCounts,
        statusCounts: cv.statusCounts,
        topCategory: cv.topCategory,
        topCategoryCount: cv.topCategoryCount,
        complaints: cv.complaints,
        centroid: cv.centroid,
      });
    }
  });

  // Sort descending by total complaints, secondary alphabetical
  return results.sort((a, b) => {
    if (b.totalComplaints !== a.totalComplaints) {
      return b.totalComplaints - a.totalComplaints;
    }
    return a.name.localeCompare(b.name);
  });
}
