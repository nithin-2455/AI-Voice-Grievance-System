/**
 * @file duplicateDetectionService.js
 * @description Client service for CivicPulse AI Component 2 (Multimodal Duplicate Detection & Issue Consolidation).
 * Communicates with the Express AI Coordinator (/api/ai/duplicate-check).
 * Includes an advanced client-side fallback engine if the Python ML server is unreachable,
 * guaranteeing seamless deduplication across both online and offline operation.
 */

import { getApiUrl } from '../../config/apiConfig.js';

const getAiApiBaseUrl = () => getApiUrl('/api/ai');

const CIVIC_SYNONYMS = [
  [/\b(potholes?|craters?|sinkholes?|road\s*damage|damaged\s*roads?|broken\s*roads?|bad\s*roads?|asphalt\s*damage|broken\s*pavement|road\s*patch|pavement\s*cracks?)\b/gi, 'civic_road_damage'],
  [/\b(garbage|trash|waste|rubbish|dump|litter|solid\s*waste|uncollected\s*waste|dustbin\s*overflow)\b/gi, 'civic_garbage_waste'],
  [/\b(sewers?|sewage|drainage|gutters?|drains?|drain\s*water|clogged\s*drain|stinking\s*drain|waste\s*water)\b/gi, 'civic_drainage_overflow'],
  [/\b(pipe\s*burst|pipeline\s*burst|water\s*leak|water\s*leakage|drinking\s*water|water\s*pipe|water\s*supply\s*cutoff|main\s*burst)\b/gi, 'civic_water_leak'],
  [/\b(streetlights?|street\s*lights?|street\s*lamps?|lamps?|light\s*pole|dark\s*street|unlit\s*street|dark\s*road|dark\s*area)\b/gi, 'civic_street_light'],
  [/\b(bus\s*stops?|bus\s*stands?|bus\s*terminals?|bus\s*shelters?)\b/gi, 'civic_bus_stop'],
  [/\b(school|college|campus|university)\b/gi, 'civic_education_gate'],
  [/\b(junction|cross\s*roads?|intersection|main\s*road|signal)\b/gi, 'civic_traffic_junction'],
];

function normalizeCivicText(text) {
  if (!text) return '';
  let cleaned = String(text).toLowerCase().replace(/[^\w\s]/g, ' ').trim();
  for (const [pattern, canonical] of CIVIC_SYNONYMS) {
    cleaned = cleaned.replace(pattern, canonical);
  }
  return cleaned.replace(/\s+/g, ' ').trim();
}

/**
 * Robust coordinate extractor supporting both top-level and nested location properties
 */
function extractCoordinates(comp) {
  if (!comp || typeof comp !== 'object') return { lat: null, lng: null };

  let lat = comp.lat != null ? comp.lat : comp.latitude;
  let lng = comp.lng != null ? comp.lng : comp.longitude;

  if (comp.location && typeof comp.location === 'object') {
    if (lat == null) lat = comp.location.lat != null ? comp.location.lat : comp.location.latitude;
    if (lng == null) lng = comp.location.lng != null ? comp.location.lng : comp.location.longitude;
  }

  const latNum = Number(lat);
  const lngNum = Number(lng);
  if (!isNaN(latNum) && !isNaN(lngNum) && latNum >= -90 && latNum <= 90 && lngNum >= -180 && lngNum <= 180) {
    return { lat: latNum, lng: lngNum };
  }
  return { lat: null, lng: null };
}

/**
 * Extract district, village, and landmark strings
 */
function extractLocationMeta(comp) {
  if (!comp || typeof comp !== 'object') return { district: '', village: '', landmark: '' };

  let district = comp.district || '';
  let village = comp.village || '';
  let landmark = comp.landmark || '';

  if (comp.location && typeof comp.location === 'object') {
    district = district || comp.location.district || '';
    village = village || comp.location.village || '';
    landmark = landmark || comp.location.landmark || comp.location.address || comp.location.ward || '';
  }

  return {
    district: String(district).trim().toLowerCase(),
    village: String(village).trim().toLowerCase(),
    landmark: String(landmark).trim().toLowerCase(),
  };
}

/**
 * Calculates Haversine distance in meters between two lat/lng pairs
 */
export function calculateHaversineDistance(lat1, lng1, lat2, lng2) {
  if (lat1 == null || lng1 == null || lat2 == null || lng2 == null) return null;
  const R = 6371000.0;
  const rad = Math.PI / 180.0;
  const dLat = (lat2 - lat1) * rad;
  const dLng = (lng2 - lng1) * rad;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

/**
 * String character sequence ratio (Levenshtein-style approximation via longest common subsequence)
 */
function sequenceSimilarity(s1, s2) {
  if (!s1 || !s2) return 0.0;
  if (s1 === s2) return 1.0;
  const len1 = s1.length;
  const len2 = s2.length;
  if (len1 === 0 || len2 === 0) return 0.0;

  let prev = new Array(len2 + 1).fill(0);
  let curr = new Array(len2 + 1).fill(0);

  for (let i = 1; i <= len1; i++) {
    for (let j = 1; j <= len2; j++) {
      if (s1[i - 1] === s2[j - 1]) {
        curr[j] = prev[j - 1] + 1;
      } else {
        curr[j] = Math.max(prev[j], curr[j - 1]);
      }
    }
    prev = [...curr];
  }
  const lcs = curr[len2];
  return (2.0 * lcs) / (len1 + len2);
}

/**
 * Multimodal text similarity (token Jaccard + character 3-gram + sequence ratio + civic synonym matching)
 */
export function calculateTextSimilarity(text1, text2) {
  if (!text1 || !text2) return 0.0;
  const clean1 = String(text1).toLowerCase().replace(/[^\w\s]/g, ' ').trim();
  const clean2 = String(text2).toLowerCase().replace(/[^\w\s]/g, ' ').trim();
  if (!clean1 || !clean2) return 0.0;
  if (clean1 === clean2) return 1.0;

  const rawSeq = sequenceSimilarity(clean1, clean2);

  // Token Jaccard
  const set1 = new Set(clean1.split(/\s+/).filter((w) => w.length >= 2));
  const set2 = new Set(clean2.split(/\s+/).filter((w) => w.length >= 2));
  let intersect = 0;
  set1.forEach((w) => {
    if (set2.has(w)) intersect++;
  });
  const union = new Set([...set1, ...set2]).size;
  const jaccard = union > 0 ? intersect / union : 0.0;

  // Character 3-gram overlap
  const charNgrams = (s, n = 3) => {
    const ngrams = new Set();
    if (s.length < n) {
      ngrams.add(s);
      return ngrams;
    }
    for (let i = 0; i <= s.length - n; i++) {
      ngrams.add(s.slice(i, i + n));
    }
    return ngrams;
  };
  const ng1 = charNgrams(clean1);
  const ng2 = charNgrams(clean2);
  let ngIntersect = 0;
  ng1.forEach((g) => {
    if (ng2.has(g)) ngIntersect++;
  });
  const ngUnion = new Set([...ng1, ...ng2]).size;
  const charSim = ngUnion > 0 ? ngIntersect / ngUnion : 0.0;

  const rawScore = 0.50 * rawSeq + 0.30 * charSim + 0.20 * jaccard;

  // Civic synonym check for paraphrased complaints
  const norm1 = normalizeCivicText(clean1);
  const norm2 = normalizeCivicText(clean2);
  if (norm1 !== clean1 || norm2 !== clean2) {
    const normSeq = sequenceSimilarity(norm1, norm2);
    const nSet1 = new Set(norm1.split(/\s+/).filter((w) => w.length >= 2));
    const nSet2 = new Set(norm2.split(/\s+/).filter((w) => w.length >= 2));
    let nIntersect = 0;
    nSet1.forEach((w) => {
      if (nSet2.has(w)) nIntersect++;
    });
    const nUnion = new Set([...nSet1, ...nSet2]).size;
    const nJaccard = nUnion > 0 ? nIntersect / nUnion : 0.0;
    const normScore = 0.50 * normSeq + 0.30 * charSim + 0.20 * nJaccard;
    return Math.max(rawScore, normScore);
  }

  return rawScore;
}

/**
 * Image similarity computation (Exact match, URL comparison, or hash match)
 */
export function calculateImageSimilarity(img1, img2) {
  if (!img1 || !img2) return null;
  const s1 = String(img1).trim();
  const s2 = String(img2).trim();
  if (s1 === s2) return 1.0;

  // Compare file stems if URLs
  const cleanStem = (url) => {
    try {
      const path = url.split('?')[0];
      const parts = path.split('/');
      return parts[parts.length - 1].toLowerCase();
    } catch {
      return url.toLowerCase();
    }
  };

  const stem1 = cleanStem(s1);
  const stem2 = cleanStem(s2);
  if (stem1 && stem1 === stem2) return 1.0;

  return null;
}

export const duplicateDetectionService = {
  /**
   * Find candidate master match for a new complaint
   * @param {Object} params - { newComplaint, candidateMasters }
   * @returns {Promise<Object>} Match result or fallback evaluation
   */
  async findDuplicateMasterMatch({ newComplaint, candidateMasters = [] }) {
    if (!newComplaint || !candidateMasters || candidateMasters.length === 0) {
      return {
        isAvailable: true,
        hasMatch: false,
        match: null,
      };
    }

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 3500);

      const response = await fetch(`${getAiApiBaseUrl()}/duplicate-check`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          newComplaint,
          candidateMasters,
        }),
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      if (!response.ok) {
        throw new Error(`ML API returned status ${response.status}`);
      }

      const data = await response.json();
      let match = data.match || null;
      if (match && match.signals && !match.signals.reason) {
        match.signals.reason = match.isDuplicate
          ? `High multimodal confidence (${((match.confidence || 0) * 100).toFixed(1)}%). Matched text, location (${match.signals.distanceMeters != null ? match.signals.distanceMeters + 'm' : 'same zone'}), and department context.`
          : `Medium confidence match (${((match.confidence || 0) * 100).toFixed(1)}%). Flagged for officer review.`;
      }
      return {
        isAvailable: true,
        hasMatch: Boolean(data.hasMatch),
        match,
        isFallback: false,
      };
    } catch (err) {
      // Graceful offline fallback using full multimodal engine
      let bestMatch = null;
      let maxScore = -1.0;

      const newCoords = extractCoordinates(newComplaint);
      const newMeta = extractLocationMeta(newComplaint);
      const newCat = String(newComplaint.categoryId || newComplaint.departmentId || '').trim().toLowerCase();
      const newText = `${newComplaint.title || ''} ${newComplaint.description || ''}`.trim();
      const newMedia = Array.isArray(newComplaint.mediaUrls) ? newComplaint.mediaUrls[0] : newComplaint.mediaUrls;
      const newSev = String(newComplaint.severity || newComplaint.aiSeverity || 'MEDIUM').toUpperCase();

      for (const master of candidateMasters) {
        // 1. Department / Category Safeguard
        const masterCat = String(master.categoryId || master.departmentId || '').trim().toLowerCase();
        if (newCat && masterCat && newCat !== masterCat) continue;

        // 2. Location Distance
        const masterCoords = extractCoordinates(master);
        const dist = calculateHaversineDistance(newCoords.lat, newCoords.lng, masterCoords.lat, masterCoords.lng);

        let locSim = 0.5;
        if (dist != null) {
          if (dist <= 100) locSim = 1.0;
          else if (dist >= 1000) locSim = 0.0;
          else locSim = Math.exp(-(dist - 100) / 300);
        }

        // 3. Administrative Hierarchy (District & Village)
        const masterMeta = extractLocationMeta(master);
        const districtMatch = (newMeta.district && masterMeta.district) ? (newMeta.district === masterMeta.district) : null;
        const villageMatch = (newMeta.village && masterMeta.village) ? (newMeta.village === masterMeta.village) : null;

        // 4. Landmark Similarity
        let landmarkSim = 0.5;
        if (newMeta.landmark && masterMeta.landmark) {
          landmarkSim = calculateTextSimilarity(newMeta.landmark, masterMeta.landmark);
        }

        // 5. Text Similarity
        const masterText = `${master.title || ''} ${master.description || ''}`.trim();
        const textSim = calculateTextSimilarity(newText, masterText);

        // 6. Image Similarity
        const masterMedia = Array.isArray(master.mediaUrls) ? master.mediaUrls[0] : master.mediaUrls;
        const imgSim = calculateImageSimilarity(newMedia, masterMedia);

        // 7. Severity Similarity
        const masterSev = String(master.severity || master.aiSeverity || 'MEDIUM').toUpperCase();
        const sevOrder = { LOW: 1, MEDIUM: 2, HIGH: 3, CRITICAL: 4 };
        const sevDiff = Math.abs((sevOrder[newSev] || 2) - (sevOrder[masterSev] || 2));
        const sevSim = sevDiff === 0 ? 1.0 : (sevDiff === 1 ? 0.75 : 0.40);

        // 8. Multimodal Fusion Calculation
        let fusedScore = 0.0;
        if (imgSim !== null) {
          fusedScore = 0.30 * textSim + 0.45 * locSim + 0.25 * imgSim;
        } else {
          fusedScore = 0.45 * textSim + 0.55 * locSim;
        }

        // Contextual refinements
        if (villageMatch === true) {
          fusedScore = Math.min(1.0, fusedScore + 0.03);
        } else if (villageMatch === false && dist != null && dist > 300) {
          fusedScore = Math.max(0.0, fusedScore - 0.12);
        }

        if (dist != null && dist <= 25.0 && textSim >= 0.35) {
          fusedScore = Math.min(1.0, fusedScore + 0.04);
        }

        if (landmarkSim >= 0.75) {
          fusedScore = Math.min(1.0, fusedScore + 0.02);
        }

        // SAFEGUARDS:
        // Safeguard 1: Distance > 1km
        if (locSim === 0.0 && newCoords.lat != null && masterCoords.lat != null) {
          fusedScore = Math.min(fusedScore, 0.35);
        }

        // Safeguard 2: District mismatch
        if (districtMatch === false && (dist == null || dist > 500)) {
          fusedScore = Math.min(fusedScore, 0.30);
        }

        // Safeguard 3: Close GPS alone without semantic/image match
        if (locSim >= 0.9 && textSim < 0.22 && (imgSim === null || imgSim < 0.30)) {
          fusedScore = Math.min(fusedScore, 0.42);
        }

        fusedScore = Number(Math.max(0.0, Math.min(1.0, fusedScore)).toFixed(4));

        let decision = 'LOW_CONFIDENCE';
        let isDup = false;
        let isPossible = false;

        if (fusedScore >= 0.75) {
          decision = 'HIGH_CONFIDENCE_DUPLICATE';
          isDup = true;
        } else if (fusedScore >= 0.50) {
          decision = 'MEDIUM_CONFIDENCE_REVIEW';
          isPossible = true;
        }

        if ((isDup || isPossible) && fusedScore > maxScore) {
          maxScore = fusedScore;
          const canonicalId = master.masterComplaintId || master.id;
          bestMatch = {
            matchedMasterId: canonicalId,
            duplicateGroupId: master.duplicateGroupId || `GRP-${canonicalId}`,
            confidence: fusedScore,
            decision,
            isDuplicate: isDup,
            isPossibleDuplicate: isPossible,
            signals: {
              fusedScore,
              textSimilarity: Number(textSim.toFixed(4)),
              locationSimilarity: Number(locSim.toFixed(4)),
              imageSimilarity: imgSim !== null ? Number(imgSim.toFixed(4)) : 0.0,
              distanceMeters: dist != null ? Math.round(dist) : null,
              villageMatch: Boolean(villageMatch === true),
              districtMatch: Boolean(districtMatch === true || (!newMeta.district && !masterMeta.district)),
              landmarkSimilarity: Number(landmarkSim.toFixed(4)),
              severitySimilarity: Number(sevSim.toFixed(4)),
              reason: isDup
                ? `High multimodal confidence (${(fusedScore * 100).toFixed(1)}%). Matched text, nearby GPS (${dist != null ? Math.round(dist) + 'm' : 'same zone'}), and department context.`
                : `Medium confidence match (${(fusedScore * 100).toFixed(1)}%). Flagged for officer review.`,
            },
          };
        }
      }

      return {
        isAvailable: false,
        hasMatch: bestMatch !== null && bestMatch.isDuplicate,
        hasPossibleMatch: bestMatch !== null && bestMatch.isPossibleDuplicate,
        match: bestMatch,
        isFallback: true,
        message: 'Executed offline JS fallback multimodal deduplication.',
      };
    }
  },

  /**
   * Helper utility to compare image hashes or filenames
   */
  compareImageHashes(img1, img2) {
    return calculateImageSimilarity(img1, img2);
  },

  /**
   * Helper utility to compute image similarity
   */
  computeImageSimilarity(img1, img2) {
    return calculateImageSimilarity(img1, img2);
  },

  /**
   * Helper utility to compute text similarity
   */
  computeTextSimilarity(text1, text2) {
    return computeTextSimilarity(text1, text2);
  },

  /**
   * Helper utility to calculate Haversine distance in meters
   */
  calculateDistanceMeters(lat1, lon1, lat2, lon2) {
    return calculateHaversineDistance(lat1, lon1, lat2, lon2);
  },
};
