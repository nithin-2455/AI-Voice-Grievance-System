/**
 * @file grievanceService.js
 * @description Production Grievance Management & Governance Service.
 * Implements deterministic department routing, dynamic dual-clock SLA calculation,
 * multi-factor priority scoring, hierarchical escalation, extension governance,
 * verification gates, community transparency, privacy-preserving feed, and real-time Firestore synchronization.
 */

import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  query,
  where,
  orderBy,
  limit,
  serverTimestamp,
} from 'firebase/firestore';
import { db, auth, isFirebaseConfigured } from './firebaseConfig.js';
import { storageService } from './storageService.js';
import { slaEngine } from '../governance/slaEngine.js';
import { priorityEngine } from '../governance/priorityEngine.js';
import { escalationEngine } from '../governance/escalationEngine.js';
import { firestoreService } from './firestoreService.js';
import { auditLogService } from './auditLogService.js';
import { notificationService } from '../governance/notificationService.js';
import {
  CATEGORIES,
  SEVERITY_LEVELS,
  URGENCY_LEVELS,
  PRIORITY_LEVELS,
  COMPLAINT_STATUS,
  COMPLAINT_VISIBILITY,
  EVIDENCE_VISIBILITY,
  ESCALATION_LEVELS,
  EXTENSION_LIMITS,
  USER_ROLES,
  AUDIT_ACTIONS,
  NOTIFICATION_TYPES,
  NOTIFICATION_SEVERITY,
} from '../../models/schema.js';
import {
  LOCATION_SOURCES,
  isValidDistrictVillage,
  detectDistrictAndVillageFromGPS,
  mapLegacyWardToLocation,
  formatLocation,
} from '../../models/locationMaster.js';
import { duplicateDetectionService } from '../ai/duplicateDetectionService.js';
import { severityPredictionService } from '../ai/severityPredictionService.js';
import { urgencyPredictionService } from '../ai/urgencyPredictionService.js';
import { slaPredictionService } from '../ai/slaPredictionService.js';

// Local storage keys for offline persistent store
const LOCAL_GRIEVANCES_KEY = 'civicpulse_grievances_db';
const LOCAL_ID_COUNTER_KEY = 'civicpulse_id_counter';
const LOCAL_EXTENSIONS_KEY = 'civicpulse_extensions_db';
const LOCAL_VOTES_KEY = 'civicpulse_user_votes_db';

/**
 * Helper to generalize location for public privacy
 */
const getGeneralizedLocation = (landmark, ward, district, village) => {
  if (village && district) {
    return landmark && landmark.trim()
      ? `${landmark.trim()}, ${village.trim()}, ${district.trim()}`
      : `${village.trim()}, ${district.trim()}`;
  }
  if (landmark && landmark.trim()) {
    return `${landmark.trim()}, ${(ward || district || '').trim()}`;
  }
  return (ward || district || 'Municipal Area').trim();
};

let inMemoryLocalGrievances = null;

function stripUndefinedFields(value) {
  if (Array.isArray(value)) {
    return value.filter((item) => item !== undefined).map(stripUndefinedFields);
  }
  if (value && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
    const clean = {};
    for (const [k, v] of Object.entries(value)) {
      if (v !== undefined) clean[k] = stripUndefinedFields(v);
    }
    return clean;
  }
  return value;
}

function isDemoSession(user = null) {
  if (user && user.isDemo === true) return true;
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem('civicpulse_auth_session');
      if (raw) {
        const parsed = JSON.parse(raw);
        return Boolean(parsed?.isDemo === true);
      }
    }
  } catch {}
  return false;
}

function matchesDemoRecord(docData, isDemo) {
  return Boolean(isDemo) === Boolean(docData?.isDemo === true);
}

const getLocalGrievances = () => {
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(LOCAL_GRIEVANCES_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        inMemoryLocalGrievances = parsed;
        return parsed;
      }
    }
    if (inMemoryLocalGrievances) return inMemoryLocalGrievances;

    const now = Date.now();
    const initial = [
        {
          id: 'CP-2026-0001',
          grievanceId: 'CP-2026-0001',
          citizenId: 'cp-citizen-usr-01',
          citizenName: 'Aarav Sharma',
          citizenEmail: 'citizen@civicpulse.org',
          title: 'Major Water Main Burst on 5th Cross Road',
          description: 'Continuous high-pressure water pipe leakage flooding road and causing water supply cutoff in Block B.',
          categoryId: 'water',
          customCategory: '',
          departmentId: 'water',
          departmentName: 'Water Supply & Quality',
          departmentCode: 'DEPT_WATER',
          visibility: COMPLAINT_VISIBILITY.PUBLIC,
          isSensitive: false,
          status: COMPLAINT_STATUS.IN_PROGRESS,
          severity: SEVERITY_LEVELS.HIGH,
          aiSeverity: SEVERITY_LEVELS.HIGH,
          aiSeverityConfidence: 0.89,
          severityReason: 'High-severity pipeline leakage disrupting primary water line and flooding transit thoroughfare.',
          urgency: URGENCY_LEVELS.URGENT,
          aiUrgency: URGENCY_LEVELS.URGENT,
          urgencyExplanation: 'Urgent: Serious water main rupture flooding road and causing local supply cutoff.',
          urgencyFactors: ['continuous pipeline leakage', 'flooding road', 'local supply disruption'],
          priorityScore: 78.5,
          priorityLevel: 'HIGH',
          district: 'Salem',
          village: 'Suramangalam',
          locationSource: LOCATION_SOURCES.GPS,
          ward: 'Ward 4 - North Zone',
          landmark: 'Near Central Park West Gate',
          location: {
            district: 'Salem',
            village: 'Suramangalam',
            locationSource: LOCATION_SOURCES.GPS,
            address: '5th Cross Road, Suramangalam, Salem',
            landmark: 'Near Central Park West Gate',
            ward: 'Ward 4 - North Zone',
            generalizedLocation: 'Near Central Park West Gate, Suramangalam, Salem',
            lat: 11.6811,
            lng: 78.1189,
          },
          mediaUrls: [],
          supportCount: 14,
          followUpCount: 2,
          responseSlaHours: 2,
          resolutionSlaHours: 9,
          verificationSlaHours: 24,
          responseSlaDue: new Date(now - 3600000 * 2).toISOString(),
          resolutionSlaDue: new Date(now + 3600000 * 12).toISOString(),
          verificationSlaDue: null,
          seenAt: new Date(now - 3600000 * 4).toISOString(),
          verificationSubmittedAt: null,
          verifiedResolvedAt: null,
          assignedOfficerId: 'cp-officer-usr-01',
          extensionCount: 0,
          extensionHistory: [],
          escalationLevel: ESCALATION_LEVELS.NOT_ESCALATED,
          escalationReason: '',
          createdAt: new Date(now - 3600000 * 5).toISOString(),
          updatedAt: new Date(now - 3600000 * 1).toISOString(),
        },
        {
          id: 'CP-2026-0002',
          grievanceId: 'CP-2026-0002',
          citizenId: 'cp-citizen-usr-01',
          citizenName: 'Aarav Sharma',
          citizenEmail: 'citizen@civicpulse.org',
          title: 'Deep Sinkhole Forming Near Bus Terminal Junction',
          description: 'Major road subsidence on primary transit lane creating acute hazard for morning commuter buses.',
          categoryId: 'roads',
          customCategory: '',
          departmentId: 'roads',
          departmentName: 'Roads & Infrastructure',
          departmentCode: 'DEPT_ROADS',
          visibility: COMPLAINT_VISIBILITY.PUBLIC,
          isSensitive: false,
          status: COMPLAINT_STATUS.SUBMITTED,
          severity: SEVERITY_LEVELS.CRITICAL,
          aiSeverity: SEVERITY_LEVELS.CRITICAL,
          aiSeverityConfidence: 0.94,
          severityReason: 'Critical roadway subsidence and sinkhole creating imminent hazard for commuter buses.',
          urgency: URGENCY_LEVELS.URGENT,
          aiUrgency: URGENCY_LEVELS.URGENT,
          urgencyExplanation: 'Urgent: Acute roadway subsidence and sinkhole creating imminent hazard for commuter buses.',
          priorityScore: 92.0,
          priorityLevel: 'CRITICAL',
          district: 'Salem',
          village: 'Hasthampatti',
          locationSource: LOCATION_SOURCES.GPS,
          ward: 'Ward 8 - Central Zone',
          landmark: 'Opposite City Bus Stand Platform 3',
          location: {
            district: 'Salem',
            village: 'Hasthampatti',
            locationSource: LOCATION_SOURCES.GPS,
            address: 'Bus Stand Junction, Hasthampatti, Salem',
            landmark: 'Opposite Platform 3',
            ward: 'Ward 8 - Central Zone',
            generalizedLocation: 'Opposite Platform 3, Hasthampatti, Salem',
            lat: 11.6738,
            lng: 78.1565,
          },
          mediaUrls: [],
          supportCount: 34,
          followUpCount: 4,
          responseSlaHours: 3,
          resolutionSlaHours: 18,
          verificationSlaHours: 24,
          responseSlaDue: new Date(now + 3600000 * 2).toISOString(),
          resolutionSlaDue: new Date(now + 3600000 * 16).toISOString(),
          verificationSlaDue: null,
          seenAt: null,
          verificationSubmittedAt: null,
          verifiedResolvedAt: null,
          assignedOfficerId: null,
          extensionCount: 0,
          extensionHistory: [],
          escalationLevel: ESCALATION_LEVELS.DEPARTMENT_ESCALATED,
          escalationReason: 'Community follow-up threshold reached (4 citizen "Still Not Resolved" signals).',
          createdAt: new Date(now - 3600000 * 1).toISOString(),
          updatedAt: new Date(now - 3600000 * 1).toISOString(),
        },
        {
          id: 'CP-2026-0003',
          grievanceId: 'CP-2026-0003',
          citizenId: 'cp-citizen-usr-01',
          citizenName: 'Aarav Sharma',
          citizenEmail: 'citizen@civicpulse.org',
          title: 'Overflowing Municipal Garbage Bin Near Market Square',
          description: 'Uncollected municipal waste overflowing onto the pedestrian path near the vegetable market for 3 days.',
          categoryId: 'garbage',
          customCategory: '',
          departmentId: 'garbage',
          departmentName: 'Solid Waste & Sanitation',
          departmentCode: 'DEPT_SANITATION',
          visibility: COMPLAINT_VISIBILITY.PUBLIC,
          isSensitive: false,
          status: COMPLAINT_STATUS.SUBMITTED,
          severity: SEVERITY_LEVELS.MEDIUM,
          aiSeverity: SEVERITY_LEVELS.MEDIUM,
          aiSeverityConfidence: 0.87,
          severityReason: 'Sustained uncollected municipal waste causing sanitation and odor nuisance in high-footfall market area.',
          urgency: URGENCY_LEVELS.TIMELY_ATTENTION,
          aiUrgency: URGENCY_LEVELS.TIMELY_ATTENTION,
          urgencyExplanation: 'Timely Attention: Overflowing garbage bin persisting for 3 days near public market.',
          priorityScore: 64.0,
          priorityLevel: 'MEDIUM',
          district: 'Salem',
          village: 'Attur',
          locationSource: LOCATION_SOURCES.MANUAL,
          ward: 'Ward 2 - Market Zone',
          landmark: 'Near Daily Vegetable Market Gate',
          location: {
            district: 'Salem',
            village: 'Attur',
            locationSource: LOCATION_SOURCES.MANUAL,
            address: 'Daily Market Road, Attur, Salem',
            landmark: 'Near Daily Vegetable Market Gate',
            ward: 'Ward 2 - Market Zone',
            generalizedLocation: 'Near Daily Vegetable Market Gate, Attur, Salem',
            lat: null,
            lng: null,
          },
          mediaUrls: [],
          supportCount: 9,
          followUpCount: 1,
          responseSlaHours: 4,
          resolutionSlaHours: 24,
          verificationSlaHours: 24,
          responseSlaDue: new Date(now + 3600000 * 3).toISOString(),
          resolutionSlaDue: new Date(now + 3600000 * 22).toISOString(),
          verificationSlaDue: null,
          seenAt: null,
          verificationSubmittedAt: null,
          verifiedResolvedAt: null,
          assignedOfficerId: null,
          extensionCount: 0,
          extensionHistory: [],
          escalationLevel: ESCALATION_LEVELS.NOT_ESCALATED,
          escalationReason: '',
          createdAt: new Date(now - 3600000 * 2).toISOString(),
          updatedAt: new Date(now - 3600000 * 2).toISOString(),
        },
      ];
      inMemoryLocalGrievances = initial;
      if (typeof localStorage !== 'undefined') {
        try {
          localStorage.setItem(LOCAL_GRIEVANCES_KEY, JSON.stringify(initial));
        } catch {}
      }
      return initial;
  } catch {
    return inMemoryLocalGrievances || [];
  }
};

const saveLocalGrievances = (list) => {
  inMemoryLocalGrievances = list;
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(LOCAL_GRIEVANCES_KEY, JSON.stringify(list));
    } catch {}
  }
};

const getLocalExtensions = () => {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(LOCAL_EXTENSIONS_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
};

const saveLocalExtensions = (list) => {
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(LOCAL_EXTENSIONS_KEY, JSON.stringify(list));
  }
};

const getLocalVotes = () => {
  try {
    if (typeof localStorage === 'undefined') return { supports: {}, followups: {} };
    const raw = localStorage.getItem(LOCAL_VOTES_KEY);
    return raw ? JSON.parse(raw) : { supports: {}, followups: {} };
  } catch {
    return { supports: {}, followups: {} };
  }
};

const saveLocalVotes = (votes) => {
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(LOCAL_VOTES_KEY, JSON.stringify(votes));
  }
};

export const grievanceService = {
  /**
   * Deterministic category-to-department routing
   */
  getDepartmentForCategory(categoryId) {
    const key = (categoryId || 'other').toUpperCase();
    const config = CATEGORIES[key] || CATEGORIES.OTHER;
    return {
      departmentId: config.id,
      departmentName: config.departmentName,
      departmentCode: config.departmentCode,
      baseResponseHours: config.defaultResponseHours,
      baseResolutionHours: config.defaultResolutionHours,
    };
  },

  /**
   * Calculate dynamic Response and Resolution SLA
   */
  calculateSLA(categoryId, severity = SEVERITY_LEVELS.MEDIUM) {
    return slaEngine.calculateInitialSLA(categoryId, severity);
  },

  /**
   * Calculate multi-factor priority score
   */
  calculatePriorityScore(severity, categoryId, supportCount = 0, followUpCount = 0, createdAt = new Date(), escalationLevel = ESCALATION_LEVELS.NOT_ESCALATED, isResolutionBreached = false, urgency = URGENCY_LEVELS.ROUTINE) {
    const result = priorityEngine.calculatePriority({
      severity,
      urgency,
      categoryId,
      supportCount,
      followUpCount,
      createdAt,
      escalationLevel,
      isResolutionBreached,
    });
    return result.priorityScore;
  },

  /**
   * Generate a globally unique Grievance ID (CP-YYYY-XXXXXXXXXXXX) using
   * cryptographically secure randomness so IDs never collide across browsers,
   * users, devices, or cleared localStorage states.
   */
  generateGrievanceId() {
    const currentYear = new Date().getFullYear();
    const cryptoApi = typeof globalThis !== 'undefined' ? globalThis.crypto : null;

    if (cryptoApi && typeof cryptoApi.randomUUID === 'function') {
      const suffix = cryptoApi.randomUUID().replace(/-/g, '').slice(0, 12).toUpperCase();
      return `CP-${currentYear}-${suffix}`;
    }

    if (cryptoApi && typeof cryptoApi.getRandomValues === 'function') {
      const bytes = new Uint8Array(6);
      cryptoApi.getRandomValues(bytes);
      const suffix = Array.from(bytes, (b) => b.toString(16).padStart(2, '0'))
        .join('')
        .toUpperCase();
      return `CP-${currentYear}-${suffix}`;
    }

    if (db) {
      const autoId = doc(collection(db, 'complaints')).id;
      return `CP-${currentYear}-${autoId.slice(0, 12).toUpperCase()}`;
    }

    const timePart = Date.now().toString(36).toUpperCase();
    const randPart = Math.random().toString(36).slice(2, 8).toUpperCase();
    return `CP-${currentYear}-${timePart}${randPart}`;
  },

  /**
   * Validate submission payload
   */
  validateSubmission(data) {
    if (!data.title || !data.title.trim()) {
      throw new Error('Grievance title is required.');
    }
    if (!data.description || !data.description.trim()) {
      throw new Error('Detailed description is required.');
    }
    const categoryId = data.categoryId || data.category;
    if (!categoryId) {
      throw new Error('Grievance category is required.');
    }
    if (categoryId === 'other' && (!data.customCategory || !data.customCategory.trim())) {
      throw new Error('Please specify the custom category description.');
    }

    // Location validation (District + Village + GPS / Manual Fallback)
    const hasDistrict = Boolean(data.district && data.district.trim());
    const hasVillage = Boolean(data.village && data.village.trim());
    const hasWard = Boolean(data.ward && data.ward.trim());
    const hasGPS = Boolean(
      (data.lat != null && data.lng != null) ||
      (data.location && data.location.latitude != null && data.location.longitude != null)
    );

    if (hasDistrict || hasVillage) {
      if (!hasDistrict) {
        throw new Error('District selection is required.');
      }
      if (!hasVillage) {
        throw new Error('Village selection is required.');
      }
      if (!isValidDistrictVillage(data.district, data.village)) {
        throw new Error(`Invalid district-village combination: "${data.village}" does not belong to district "${data.district}".`);
      }
      const source = data.locationSource || (hasGPS ? LOCATION_SOURCES.GPS : LOCATION_SOURCES.MANUAL);
      if (source === LOCATION_SOURCES.MANUAL && (!data.landmark || !data.landmark.trim())) {
        throw new Error('Landmark or street address reference is required when using manual location entry.');
      }
    } else if (hasWard) {
      // Legacy ward validation (backward compatible with existing test fixtures)
    } else if (hasGPS) {
      // Direct GPS coords provided
    } else {
      throw new Error('A usable location (District & Village or GPS) is required.');
    }
  },

  /**
   * Check existing issues for duplicate assistance before submission
   */
  async checkExistingIssues({ categoryId, ward, district, village, searchKeyword }) {
    const publicIssues = await this.getPublicGrievances(categoryId || 'all', ward || 'all', 'recent', 20, district || 'all', village || 'all');
    if (!searchKeyword || !searchKeyword.trim()) {
      return publicIssues.slice(0, 5);
    }
    const term = searchKeyword.trim().toLowerCase();
    return publicIssues
      .filter(
        (issue) =>
          issue.title.toLowerCase().includes(term) ||
          issue.description.toLowerCase().includes(term) ||
          (issue.district && issue.district.toLowerCase().includes(term)) ||
          (issue.village && issue.village.toLowerCase().includes(term)) ||
          (issue.ward && issue.ward.toLowerCase().includes(term))
      )
      .slice(0, 5);
  },

  /**
   * Submit a new citizen grievance
   */
  async createGrievance(citizenUser, formData, evidenceFiles = []) {
    // Support flexible argument order (citizenUser, formData) or (formData, citizenUser)
    if (citizenUser && !citizenUser.uid && formData && formData.uid) {
      const temp = citizenUser;
      citizenUser = formData;
      formData = temp;
    }

    if (!citizenUser || !citizenUser.uid) {
      throw new Error('You must be authenticated to submit a grievance.');
    }

    formData = formData || {};
    formData.categoryId = formData.categoryId || formData.category;
    this.validateSubmission(formData);

    const generatedId = this.generateGrievanceId();

    // Location resolution: District -> Village -> GPS Location Hierarchy
    let district = formData.district ? formData.district.trim() : null;
    let village = formData.village ? formData.village.trim() : null;
    let rawLat = formData.lat != null ? formData.lat : (formData.latitude != null ? formData.latitude : (formData.location?.latitude != null ? formData.location.latitude : null));
    let rawLng = formData.lng != null ? formData.lng : (formData.longitude != null ? formData.longitude : (formData.location?.longitude != null ? formData.location.longitude : null));
    let locationSource = formData.locationSource || (rawLat != null && rawLng != null ? LOCATION_SOURCES.GPS : LOCATION_SOURCES.MANUAL);
    let lat = rawLat != null && Number.isFinite(Number(rawLat)) ? Number(rawLat) : null;
    let lng = rawLng != null && Number.isFinite(Number(rawLng)) ? Number(rawLng) : null;

    if (!district || !village) {
      if (lat != null && lng != null) {
        const detected = detectDistrictAndVillageFromGPS(lat, lng);
        if (detected) {
          district = district || detected.district;
          village = village || detected.village;
          locationSource = LOCATION_SOURCES.GPS;
        }
      } else if (formData.ward) {
        const mapped = mapLegacyWardToLocation(formData.ward);
        district = district || mapped.district;
        village = village || mapped.village;
      } else {
        district = 'Salem';
        village = 'Suramangalam';
      }
    }

    // 3-Tier Visibility Resolution
    let visibility = COMPLAINT_VISIBILITY.PUBLIC;
    if (formData.visibility) {
      visibility = formData.visibility;
    } else if (formData.isSensitive) {
      visibility = COMPLAINT_VISIBILITY.SENSITIVE;
    }
    const isSensitive = visibility === COMPLAINT_VISIBILITY.SENSITIVE || Boolean(formData.isSensitive);

    // Initial mediaUrls from form data (if any); new evidenceFiles will be uploaded
    // AFTER the complaint document is secured in Firestore to guarantee verified ownership.
    let mediaUrls = Array.isArray(formData.mediaUrls) ? [...formData.mediaUrls] : [];

    const generalizedLoc = getGeneralizedLocation(formData.landmark, formData.ward, district, village);

    // Initial department routing
    const initialRoute = this.getDepartmentForCategory(formData.categoryId);

    // AI Component 2 Candidate Retrieval (Scalable public candidate pool compliant with Firestore security rules)
    // Citizens are strictly restricted to reading public, non-sensitive complaints or their own.
    // Querying department grievances breaches security rules because they include confidential/restricted complaints.
    const publicCandidates = await this.getPublicGrievances({
      categoryId: formData.categoryId,
      limitCount: 50,
      district,
      village,
    });
    const candidateMasters = publicCandidates.filter(
      (g) => (g.departmentId === initialRoute.departmentId || g.categoryId === formData.categoryId) &&
             (g.isMasterIssue || !g.isDuplicate) &&
             g.status !== COMPLAINT_STATUS.CLOSED
    );

    const prepNewComplaint = {
      id: generatedId,
      title: formData.title.trim(),
      description: formData.description.trim(),
      categoryId: formData.categoryId,
      departmentId: initialRoute.departmentId,
      district,
      village,
      lat,
      lng,
      mediaUrls,
    };

    const duplicateCheckRes = await duplicateDetectionService.findDuplicateMasterMatch({
      newComplaint: prepNewComplaint,
      candidateMasters,
    });

    const isDup = Boolean(
      duplicateCheckRes.hasMatch &&
        duplicateCheckRes.match &&
        (duplicateCheckRes.match.isDuplicate !== false || duplicateCheckRes.match.decision === 'HIGH_CONFIDENCE_DUPLICATE')
    );
    const match = isDup ? duplicateCheckRes.match : null;

    const masterId = match ? match.matchedMasterId : null;
    const groupId = match ? match.duplicateGroupId : `GRP-${generatedId}`;

    // AI Component 4 Severity Prediction with multimodal evidence signals
    let aiSeverityRes = null;
    try {
      aiSeverityRes = await severityPredictionService.predictSeverity({
        title: formData.title.trim(),
        description: formData.description.trim(),
        category_id: formData.categoryId,
        department_code: initialRoute.departmentCode,
        district,
        village,
        evidenceCount: (evidenceFiles && evidenceFiles.length) || (mediaUrls && mediaUrls.length) || 0,
        mediaUrls,
        problem_duration: formData.problemDuration || formData.problem_duration || '',
      });
    } catch (err) {
      console.warn('AI Severity prediction failed during creation:', err);
    }

    // AI-Predicted Urgency Engine (Separate from Severity)
    let aiUrgencyRes = null;
    try {
      aiUrgencyRes = await urgencyPredictionService.predictUrgency({
        title: formData.title.trim(),
        description: formData.description.trim(),
        category_id: formData.categoryId,
        department_code: initialRoute.departmentCode,
        district,
        village,
        evidenceCount: (evidenceFiles && evidenceFiles.length) || (mediaUrls && mediaUrls.length) || 0,
        mediaUrls,
        problem_duration: formData.problemDuration || formData.problem_duration || '',
        support_count: 0,
        master_issue_count: isDup ? (match.reportCount || 1) : 1,
      });
    } catch (err) {
      console.warn('AI Urgency prediction failed during creation:', err);
    }

    // Determine final severity:
    // If programmatic test provided severity and not autoSeverity, honor it for test backwards compatibility.
    // Otherwise use AI-determined severity.
    const finalSeverity = (formData.severity && !formData.autoSeverity)
      ? formData.severity
      : (aiSeverityRes?.predicted_severity || SEVERITY_LEVELS.MEDIUM);

    const finalUrgency = formData.urgency || aiUrgencyRes?.urgency || URGENCY_LEVELS.ROUTINE;

    const sla = slaEngine.calculateInitialSLA(formData.categoryId, finalSeverity);

    // AI Component 5 SLA Breach Prediction
    let aiSlaRes = null;
    try {
      aiSlaRes = await slaPredictionService.predictSLABreach({
        title: formData.title.trim(),
        description: formData.description.trim(),
        category_id: formData.categoryId,
        department_id: sla.departmentId,
        predicted_severity: finalSeverity,
        severity_probabilities: aiSeverityRes ? aiSeverityRes.class_probabilities : {},
        master_issue_count_at_submission: isDup ? (match.reportCount || 1) : 1,
        support_count_at_submission: 0,
        hotspot_score_at_submission: 0.0,
        density_score_at_submission: 0.0,
        is_hotspot_area: 0,
        response_sla_hours: sla.responseSlaHours,
        latitude: lat || 11.6643,
        longitude: lng || 78.1460,
      });
    } catch (err) {
      console.warn('AI SLA breach prediction failed during creation:', err);
    }

    const priorityResult = priorityEngine.calculatePriority({
      severity: finalSeverity,
      urgency: finalUrgency,
      categoryId: formData.categoryId,
      createdAt: new Date(),
      resolutionSlaDue: sla.resolutionSlaDue,
      resolutionSlaHours: sla.resolutionSlaHours,
      slaBreachProbability: aiSlaRes?.breach_probability,
    });

    const isFirebaseAuthUser = Boolean(auth && auth.currentUser);
    const authoritativeCitizenId = isFirebaseAuthUser ? auth.currentUser.uid : citizenUser.uid;

    const newGrievance = {
      id: generatedId,
      grievanceId: generatedId,
      isDemo: isDemoSession(citizenUser),
      citizenId: authoritativeCitizenId,
      citizenName: citizenUser.displayName || (isFirebaseAuthUser ? auth.currentUser.displayName : null) || 'Citizen',
      citizenEmail: citizenUser.email || (isFirebaseAuthUser ? auth.currentUser.email : null) || '',
      title: formData.title.trim(),
      description: formData.description.trim(),
      categoryId: formData.categoryId,
      customCategory: formData.customCategory ? formData.customCategory.trim() : '',
      departmentId: sla.departmentId,
      departmentName: sla.departmentName,
      departmentCode: sla.departmentCode,
      district,
      village,
      locationSource,
      ward: formData.ward || `${village} (${district})`,
      landmark: formData.landmark ? formData.landmark.trim() : '',
      visibility,
      isSensitive: visibility === COMPLAINT_VISIBILITY.SENSITIVE || Boolean(formData.isSensitive),
      location: {
        district,
        village,
        state: formData.state || '',
        country: formData.country || '',
        locationSource,
        address: formData.address || (formData.landmark ? `${formData.landmark.trim()}, ${village}, ${district}` : `${village}, ${district}`),
        landmark: formData.landmark ? formData.landmark.trim() : '',
        ward: formData.ward || `${village} (${district})`,
        generalizedLocation: generalizedLoc,
        lat,
        lng,
        latitude: lat,
        longitude: lng,
      },
      address: formData.address || (formData.landmark ? `${formData.landmark.trim()}, ${village}, ${district}` : `${village}, ${district}`),
      state: formData.state || '',
      country: formData.country || '',
      latitude: lat,
      longitude: lng,
      isLocationConfirmed: Boolean(formData.issueLocationConfirmed ?? formData.isLocationConfirmed),
      severity: finalSeverity,
      aiSeverity: aiSeverityRes?.predicted_severity || finalSeverity,
      aiSeverityConfidence: typeof aiSeverityRes?.confidence === 'number' ? aiSeverityRes.confidence : null,
      severityReason: aiSeverityRes?.severityReason || (aiSeverityRes?.explanation ? aiSeverityRes.explanation : null),
      problemDuration: formData.problemDuration || formData.problem_duration || null,
      voiceTranscript: formData.voiceTranscript || null,
      voiceNormalizedTranscript: formData.voiceNormalizedTranscript || null,
      voiceLanguage: formData.voiceLanguage || null,
      voiceIsCodeMixed: Boolean(formData.voiceIsCodeMixed),
      voiceDetectedLanguages: Array.isArray(formData.voiceDetectedLanguages) ? formData.voiceDetectedLanguages : [],
      voiceExtractionDraft: formData.voiceExtractionDraft || null,
      citizenReviewedComplaint: formData.citizenReviewedComplaint || null,
      reviewMetadata: formData.reviewMetadata || null,
      status: COMPLAINT_STATUS.SUBMITTED,
      priorityScore: priorityResult.priorityScore,
      priorityLevel: priorityResult.priorityLevel,
      priorityFactors: priorityResult.factors,
      mediaUrls,
      evidenceStatus: evidenceFiles && evidenceFiles.length > 0 ? 'PENDING_UPLOAD' : 'COMPLETE',
      evidenceUploadError: null,
      supportCount: 0,
      followUpCount: 0,
      responseSlaHours: sla.responseSlaHours,
      resolutionSlaHours: sla.resolutionSlaHours,
      verificationSlaHours: sla.verificationSlaHours,
      responseSlaDue: sla.responseSlaDue,
      resolutionSlaDue: sla.resolutionSlaDue,
      verificationSlaDue: null,
      seenAt: null,
      verificationSubmittedAt: null,
      verifiedResolvedAt: null,
      assignedOfficerId: null,
      extensionCount: 0,
      extensionHistory: [],
      escalationLevel: ESCALATION_LEVELS.NOT_ESCALATED,
      escalationReason: '',
      // AI Component 2 Duplicate Consolidation Metadata
      isMasterIssue: !isDup,
      masterComplaintId: isDup ? masterId : null,
      duplicateGroupId: groupId,
      isDuplicate: isDup,
      isPossibleDuplicate: !isDup && Boolean(duplicateCheckRes.hasPossibleMatch || duplicateCheckRes.match?.isPossibleDuplicate),
      suggestedMasterId: (!isDup && (duplicateCheckRes.hasPossibleMatch || duplicateCheckRes.match?.isPossibleDuplicate)) ? (duplicateCheckRes.match?.matchedMasterId || masterId) : null,
      reviewStatus: (!isDup && (duplicateCheckRes.hasPossibleMatch || duplicateCheckRes.match?.isPossibleDuplicate)) ? 'PENDING_REVIEW' : null,
      reportCount: 1,
      duplicateCount: 0,
      uniqueCitizenCount: 1,
      linkedReportIds: [generatedId],
      duplicateMatchConfidence: match ? match.confidence : (duplicateCheckRes.match?.confidence || null),
      duplicateMatchSignals: match ? match.signals : (duplicateCheckRes.match?.signals || null),

      // AI Component 4 Severity Prediction Metadata
      aiSeverityPrediction: aiSeverityRes
        ? {
            predictedSeverity: aiSeverityRes.predicted_severity,
            confidence: aiSeverityRes.confidence,
            recommendedAction: aiSeverityRes.recommended_action,
            classProbabilities: aiSeverityRes.class_probabilities,
            isFallback: Boolean(aiSeverityRes.isFallback),
            predictedAt: new Date().toISOString(),
          }
        : null,
      isSeverityOverridden: aiSeverityRes
        ? formData.severity !== aiSeverityRes.predicted_severity
        : false,

      // AI-Predicted Urgency Engine Metadata (Decoupled from Severity)
      urgency: aiUrgencyRes?.urgency || URGENCY_LEVELS.ROUTINE,
      aiUrgency: aiUrgencyRes?.urgency || URGENCY_LEVELS.ROUTINE,
      urgencyExplanation: aiUrgencyRes?.urgencyExplanation || '',
      aiUrgencyPrediction: aiUrgencyRes
        ? {
            urgency: aiUrgencyRes.urgency,
            explanation: aiUrgencyRes.urgencyExplanation,
            isFallback: Boolean(aiUrgencyRes.isFallback),
            evidenceMetadata: aiUrgencyRes.evidenceMetadata,
            predictedAt: new Date().toISOString(),
          }
        : null,

      // AI Component 5 SLA Breach Prediction Metadata
      aiSlaPrediction: aiSlaRes
        ? {
            breachProbability: aiSlaRes.breach_probability,
            predictedBreach: aiSlaRes.predicted_breach,
            riskLevel: aiSlaRes.risk_level,
            thresholdLowMedium: aiSlaRes.threshold_low_medium,
            thresholdMediumHigh: aiSlaRes.threshold_medium_high,
            topFactors: aiSlaRes.top_factors,
            explanation: aiSlaRes.explanation || null,
            modelVersion: aiSlaRes.model_version,
            isFallback: Boolean(aiSlaRes.isFallback),
            predictedAt: new Date().toISOString(),
          }
        : null,

      aiClassification: formData.aiClassification
        ? {
            category: formData.aiClassification.category || null,
            department: formData.aiClassification.department || null,
            confidence: typeof formData.aiClassification.confidence === 'number' ? formData.aiClassification.confidence : null,
            isLowConfidence: Boolean(formData.aiClassification.isLowConfidence),
            isFallback: Boolean(formData.aiClassification.isFallback),
            modelVersion: formData.aiClassification.modelVersion || null,
            predictedAt: new Date().toISOString(),
          }
        : null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    if (isFirebaseConfigured() && db) {
      if (isFirebaseAuthUser) {
        try {
          const firestorePayload = stripUndefinedFields({
            ...newGrievance,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          await setDoc(doc(db, 'complaints', generatedId), firestorePayload);
        } catch (err) {
          console.error('[GrievanceService] Failed to persist complaint to Firestore:', err);
          throw new Error(`Failed to save complaint to database: ${err.message}`);
        }
      } else {
        // Local dev session without Firebase Auth: skip Firestore setDoc to avoid permission errors
        console.log('[GrievanceService] Local development session - persisting complaint to local store.');
      }
    }

    // =========================================================================
    // SECURE EVIDENCE UPLOAD (AFTER FIRESTORE DOCUMENT CREATION)
    // Ownership is cryptographically established in Firestore (citizenId == citizenUser.uid).
    // Storage rules allow upload only for verified complaint owner.
    // =========================================================================
    if (evidenceFiles && evidenceFiles.length > 0) {
      try {
        const uploaded = await storageService.uploadEvidenceFiles(
          evidenceFiles,
          `complaints/${generatedId}`,
          {
            visibility,
            isSensitive,
          }
        );
        newGrievance.mediaUrls = [...newGrievance.mediaUrls, ...uploaded];
        newGrievance.evidenceStatus = 'ATTACHED';

        if (isFirebaseConfigured() && db && isFirebaseAuthUser) {
          await updateDoc(doc(db, 'complaints', generatedId), {
            mediaUrls: newGrievance.mediaUrls,
            evidenceStatus: 'ATTACHED',
            updatedAt: serverTimestamp(),
          });
        }
      } catch (uploadErr) {
        console.error(`Evidence upload failed for complaint #${generatedId}:`, uploadErr);
        newGrievance.evidenceStatus = 'UPLOAD_FAILED';
        newGrievance.evidenceUploadError = uploadErr.message || 'Evidence upload failed';

        if (isFirebaseConfigured() && db && isFirebaseAuthUser) {
          try {
            await updateDoc(doc(db, 'complaints', generatedId), {
              evidenceStatus: 'UPLOAD_FAILED',
              evidenceUploadError: uploadErr.message || 'Evidence upload failed',
              updatedAt: serverTimestamp(),
            });
          } catch (e) {
            console.warn('Failed to update evidence upload failure in Firestore:', e);
          }
        }
      }
    }

    const localList = getLocalGrievances();

    // If duplicate match, increment Master Issue counters and unique citizen count
    if (isDup && masterId) {
      const masterIdx = localList.findIndex((g) => g.id === masterId || g.grievanceId === masterId);
      if (masterIdx !== -1) {
        const masterObj = localList[masterIdx];
        const newReportCount = (masterObj.reportCount || 1) + 1;
        const newDuplicateCount = (masterObj.duplicateCount || 0) + 1;
        
        // Find existing linked reports to compute unique citizens across all preserved reports
        const existingLinked = localList.filter((g) => g.masterComplaintId === masterId || g.id === masterId);
        const citizenIdSet = new Set(existingLinked.map((g) => g.citizenId).filter(Boolean));
        citizenIdSet.add(authoritativeCitizenId);
        const newUniqueCitizenCount = citizenIdSet.size;

        const newLinkedReportIds = Array.isArray(masterObj.linkedReportIds)
          ? [...new Set([...masterObj.linkedReportIds, masterObj.id, generatedId])]
          : [masterObj.id, generatedId];

        // Boost Master priority score based on multiple citizen reports
        const newPriorityScore = Math.min(100.0, (masterObj.priorityScore || 50) + 5.0);

        localList[masterIdx] = {
          ...masterObj,
          reportCount: newReportCount,
          duplicateCount: newDuplicateCount,
          uniqueCitizenCount: newUniqueCitizenCount,
          linkedReportIds: newLinkedReportIds,
          priorityScore: newPriorityScore,
          updatedAt: new Date().toISOString(),
        };

        if (isFirebaseConfigured() && db && isFirebaseAuthUser) {
          try {
            await updateDoc(doc(db, 'complaints', masterId), {
              reportCount: newReportCount,
              duplicateCount: newDuplicateCount,
              uniqueCitizenCount: newUniqueCitizenCount,
              linkedReportIds: newLinkedReportIds,
              priorityScore: newPriorityScore,
              updatedAt: serverTimestamp(),
            });
          } catch (err) {
            console.error('Firestore master update error:', err);
          }
        }
      }
    }

    localList.unshift(newGrievance);
    saveLocalGrievances(localList);

    await auditLogService.logAction({
      grievanceId: generatedId,
      complaintNumber: generatedId,
      actorUid: authoritativeCitizenId,
      actorName: citizenUser.displayName || 'Citizen Submitter',
      actorRole: citizenUser.role || USER_ROLES.CITIZEN,
      departmentId: sla.departmentId,
      action: AUDIT_ACTIONS.GRIEVANCE_CREATED,
      previousStatus: 'NONE',
      newStatus: COMPLAINT_STATUS.SUBMITTED,
      details: `Grievance intake logged (${visibility}). Assigned to ${sla.departmentName}. Response SLA: ${sla.responseSlaHours}h, Resolution SLA: ${sla.resolutionSlaHours}h.`,
      metadata: {
        title: (formData.title || '').trim(),
        categoryId: formData.categoryId,
        severity: formData.severity || SEVERITY_LEVELS.MEDIUM,
        visibility,
      },
    });

    if (isDup && masterId) {
      await auditLogService.logAction({
        grievanceId: generatedId,
        complaintNumber: generatedId,
        actorUid: authoritativeCitizenId,
        actorName: citizenUser.displayName || 'AI Multimodal Deduplication Engine',
        actorRole: USER_ROLES.CITIZEN,
        departmentId: sla.departmentId,
        action: AUDIT_ACTIONS.GRIEVANCE_DUPLICATE_LINKED,
        previousStatus: COMPLAINT_STATUS.SUBMITTED,
        newStatus: COMPLAINT_STATUS.SUBMITTED,
        details: `Multimodal AI detected real-world duplicate issue. Linked complaint #${generatedId} to Master Issue #${masterId} (Group ${groupId}) with ${(match.confidence * 100).toFixed(1)}% confidence.`,
        metadata: {
          masterComplaintId: masterId,
          duplicateGroupId: groupId,
          confidence: match.confidence,
          signals: match.signals,
        },
      });
    }

    try {
      await notificationService.notifyComplaintSubmitted(newGrievance, citizenUser);
    } catch (err) {
      console.warn('Error triggering citizen submission notification:', err);
    }

    try {
      await notificationService.evaluateGrievanceNotifications(newGrievance);
    } catch (err) {
      console.error('Error triggering initial assignment notification:', err);
    }

    return newGrievance;
  },

  /**
   * Fetch all citizen reports linked to a Master Issue
   */
  async getDuplicatesForMaster(masterComplaintId) {
    if (!masterComplaintId) return [];

    if (isFirebaseConfigured() && db) {
      try {
        const colRef = collection(db, 'complaints');
        const q = query(colRef, where('masterComplaintId', '==', masterComplaintId), orderBy('createdAt', 'desc'));
        const snap = await getDocs(q);
        return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      } catch (err) {
        console.error('Firestore getDuplicatesForMaster error:', err);
      }
    }

    const localList = getLocalGrievances();
    return localList.filter((g) => g.masterComplaintId === masterComplaintId);
  },

  /**
   * Fetch all preserved original citizen reports linked to a Master Issue
   * If includePrimary is true, returns the Master Issue itself as Report #1 followed by all linked citizen reports.
   */
  async getCitizenReportsForMaster(masterComplaintId, includePrimary = false) {
    if (!masterComplaintId) return [];
    const children = await this.getDuplicatesForMaster(masterComplaintId);
    if (!includePrimary) {
      return children;
    }
    const master = await this.getGrievanceById(masterComplaintId);
    return master ? [master, ...children] : children;
  },

  /**
   * Officer/Admin Action: Confirm consolidation of a medium-confidence Possible Duplicate into a Master Issue
   */
  async confirmDuplicateMerge(reportId, targetMasterId, officerProfile) {
    const localList = getLocalGrievances();
    const reportIdx = localList.findIndex((g) => g.id === reportId || g.grievanceId === reportId);
    if (reportIdx === -1) {
      throw new Error(`Report #${reportId} not found.`);
    }
    const masterIdx = localList.findIndex((g) => g.id === targetMasterId || g.grievanceId === targetMasterId);
    if (masterIdx === -1) {
      throw new Error(`Target Master Issue #${targetMasterId} not found.`);
    }

    const report = localList[reportIdx];
    const master = localList[masterIdx];

    report.isDuplicate = true;
    report.isMasterIssue = false;
    report.masterComplaintId = master.id || targetMasterId;
    report.duplicateGroupId = master.duplicateGroupId || `GRP-${targetMasterId}`;
    report.isPossibleDuplicate = false;
    report.reviewStatus = 'CONFIRMED';
    report.status = master.status;
    report.updatedAt = new Date().toISOString();

    const existingLinked = localList.filter((g) => g.masterComplaintId === targetMasterId || g.id === targetMasterId);
    const citizenSet = new Set(existingLinked.map((g) => g.citizenId).filter(Boolean));
    citizenSet.add(report.citizenId);

    const newReportCount = (master.reportCount || 1) + 1;
    const newDuplicateCount = (master.duplicateCount || 0) + 1;
    const newUniqueCitizenCount = citizenSet.size;
    const newLinkedReportIds = Array.isArray(master.linkedReportIds)
      ? [...new Set([...master.linkedReportIds, master.id, report.id])]
      : [master.id, report.id];
    const newPriorityScore = Math.min(100.0, (master.priorityScore || 50) + 5.0);

    master.reportCount = newReportCount;
    master.duplicateCount = newDuplicateCount;
    master.uniqueCitizenCount = newUniqueCitizenCount;
    master.linkedReportIds = newLinkedReportIds;
    master.priorityScore = newPriorityScore;
    master.updatedAt = new Date().toISOString();

    localList[reportIdx] = report;
    localList[masterIdx] = master;
    saveLocalGrievances(localList);

    if (isFirebaseConfigured() && db) {
      try {
        await updateDoc(doc(db, 'complaints', report.id), {
          isDuplicate: true,
          isMasterIssue: false,
          masterComplaintId: targetMasterId,
          duplicateGroupId: master.duplicateGroupId || `GRP-${targetMasterId}`,
          isPossibleDuplicate: false,
          reviewStatus: 'CONFIRMED',
          status: master.status,
          updatedAt: serverTimestamp(),
        });
        await updateDoc(doc(db, 'complaints', targetMasterId), {
          reportCount: newReportCount,
          duplicateCount: newDuplicateCount,
          uniqueCitizenCount: newUniqueCitizenCount,
          linkedReportIds: newLinkedReportIds,
          priorityScore: newPriorityScore,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        console.error('Firestore confirmDuplicateMerge error:', err);
      }
    }

    await auditLogService.logAction({
      grievanceId: report.id,
      complaintNumber: report.id,
      actorUid: officerProfile?.uid || 'OFFICER',
      actorName: officerProfile?.displayName || 'Officer Reviewer',
      actorRole: officerProfile?.role || USER_ROLES.OFFICER,
      departmentId: master.departmentId,
      action: AUDIT_ACTIONS.MASTER_ISSUE_CONSOLIDATED,
      previousStatus: report.status,
      newStatus: master.status,
      details: `Officer confirmed possible duplicate #${report.id} and consolidated into Master Issue #${targetMasterId}.`,
      metadata: {
        mergedReportId: report.id,
        targetMasterId,
        newReportCount,
        newUniqueCitizenCount,
      },
    });

    return { success: true, master, report };
  },

  /**
   * Officer/Admin Action: Dismiss duplicate review and retain as independent Master Issue
   */
  async dismissDuplicateReview(reportId, officerProfile) {
    const localList = getLocalGrievances();
    const reportIdx = localList.findIndex((g) => g.id === reportId || g.grievanceId === reportId);
    if (reportIdx === -1) {
      throw new Error(`Report #${reportId} not found.`);
    }

    const report = localList[reportIdx];
    report.isPossibleDuplicate = false;
    report.reviewStatus = 'DISMISSED';
    report.updatedAt = new Date().toISOString();

    localList[reportIdx] = report;
    saveLocalGrievances(localList);

    if (isFirebaseConfigured() && db) {
      try {
        await updateDoc(doc(db, 'complaints', report.id), {
          isPossibleDuplicate: false,
          reviewStatus: 'DISMISSED',
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        console.error('Firestore dismissDuplicateReview error:', err);
      }
    }

    await auditLogService.logAction({
      grievanceId: report.id,
      complaintNumber: report.id,
      actorUid: officerProfile?.uid || 'OFFICER',
      actorName: officerProfile?.displayName || 'Officer Reviewer',
      actorRole: officerProfile?.role || USER_ROLES.OFFICER,
      departmentId: report.departmentId,
      action: AUDIT_ACTIONS.STATUS_CHANGED,
      previousStatus: report.status,
      newStatus: report.status,
      details: `Officer dismissed duplicate review for #${report.id}. Retained as independent Master Issue.`,
      metadata: {
        reportId: report.id,
        reviewStatus: 'DISMISSED',
      },
    });

    return { success: true, report };
  },

  /**
   * Fetch single grievance by ID with live governance evaluation and privacy filters
   */
  async getGrievanceById(id, requestingUser = null) {
    const trimmedId = (id || '').trim().toUpperCase();
    let record = null;

    if (isFirebaseConfigured() && db) {
      try {
        const snap = await getDoc(doc(db, 'complaints', trimmedId));
        if (snap.exists()) {
          record = { id: snap.id, ...snap.data() };
        }
      } catch (err) {
        console.error('Firestore getDoc error:', err);
      }
    }

    if (!record) {
      const localList = getLocalGrievances();
      record = localList.find(
        (g) => (g.grievanceId && g.grievanceId.toUpperCase() === trimmedId) || (g.id && g.id.toUpperCase() === trimmedId)
      );
    }

    if (!record) return null;

    if (!matchesDemoRecord(record, isDemoSession(requestingUser))) {
      return null;
    }

    // Evaluate live governance clocks and escalations
    const escalationEval = escalationEngine.evaluateEscalation(record);
    const resolutionEval = slaEngine.evaluateResolutionSLA(record);
    const priorityResult = priorityEngine.calculatePriority({
      severity: record.severity,
      urgency: record.urgency || record.aiUrgency || URGENCY_LEVELS.ROUTINE,
      categoryId: record.categoryId,
      supportCount: record.supportCount,
      followUpCount: record.followUpCount,
      createdAt: record.createdAt,
      escalationLevel: escalationEval.level,
      isResolutionBreached: resolutionEval.isBreached,
      resolutionSlaDue: record.resolutionSlaDue,
      resolutionSlaHours: record.resolutionSlaHours,
      slaBreachProbability: record.aiSlaPrediction?.breachProbability,
    });

    record.escalationLevel = escalationEval.level;
    record.escalationReason = escalationEval.reason;
    record.priorityScore = priorityResult.priorityScore;
    record.priorityLevel = priorityResult.priorityLevel;
    record.priorityFactors = priorityResult.factors;
    record.priorityLevel = priorityResult.priorityLevel;

    // Check privacy boundaries if requestingUser is provided
    if (requestingUser) {
      const isOwner = requestingUser.uid === record.citizenId;
      const isSuperAdmin = requestingUser.role === USER_ROLES.SUPER_ADMIN;
      const isDeptAdmin =
        requestingUser.role === USER_ROLES.DEPARTMENT_ADMIN && requestingUser.departmentId === record.departmentId;
      const isDeptOfficer =
        requestingUser.role === USER_ROLES.OFFICER && requestingUser.departmentId === record.departmentId;

      const isAuthorizedOfficial = isSuperAdmin || isDeptAdmin || isDeptOfficer;

      // If sensitive or private and not authorized, reject access
      if ((record.visibility === COMPLAINT_VISIBILITY.SENSITIVE || record.isSensitive) && !isOwner && !isAuthorizedOfficial) {
        throw new Error('Access Denied: You are not authorized to view this confidential grievance.');
      }
      if (record.visibility === COMPLAINT_VISIBILITY.PRIVATE && !isOwner && !isAuthorizedOfficial) {
        throw new Error('Access Denied: This private grievance is restricted to the submitter and department authorities.');
      }

      // Redact submitter PII when another citizen inspects a PUBLIC complaint
      if (!isOwner && !isAuthorizedOfficial) {
        const {
          citizenEmail: _email,
          citizenPhone: _phone,
          phone: _rawPhone,
          citizenAddress: _addr,
          ...publicSafeRecord
        } = record;
        return {
          ...publicSafeRecord,
          citizenName: record.citizenName ? `${record.citizenName.charAt(0)}***` : 'Verified Citizen',
        };
      }
    }

    return record;
  },

  /**
   * Fetch grievances submitted by a specific citizen UID
   */
  async getCitizenGrievances(citizenUid) {
    if (!citizenUid) return [];

    const isDemo = isDemoSession();
    let remoteList = [];
    const isFirebaseAuthUser = Boolean(auth && auth.currentUser);

    if (isFirebaseConfigured() && db && isFirebaseAuthUser) {
      try {
        const colRef = collection(db, 'complaints');
        const q = isDemo
          ? query(colRef, where('citizenId', '==', citizenUid), where('isDemo', '==', true))
          : query(colRef, where('citizenId', '==', citizenUid));
        const snap = await getDocs(q);
        remoteList = snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((g) => matchesDemoRecord(g, isDemo));
        remoteList.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
      } catch (err) {
        console.error('Firestore getCitizenGrievances error:', err);
      }
    }

    const localList = getLocalGrievances().filter((g) => g.citizenId === citizenUid && matchesDemoRecord(g, isDemo));
    if (remoteList.length === 0) return localList;
    const mergedMap = new Map();
    localList.forEach((item) => mergedMap.set(item.id || item.grievanceId, item));
    remoteList.forEach((item) => mergedMap.set(item.id || item.grievanceId, item));
    const merged = Array.from(mergedMap.values()).filter((g) => matchesDemoRecord(g, isDemo));
    merged.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
    return merged;
  },

  /**
   * Fetch grievances assigned to a specific department
   */
  async getDepartmentGrievances(departmentId) {
    if (!departmentId) return [];

    const isDemo = isDemoSession();
    let remoteList = [];
    if (isFirebaseConfigured() && db) {
      try {
        const colRef = collection(db, 'complaints');
        const q = isDemo
          ? (departmentId === 'all'
              ? query(colRef, where('isDemo', '==', true))
              : query(colRef, where('departmentId', '==', departmentId), where('isDemo', '==', true)))
          : (departmentId === 'all'
              ? query(colRef, orderBy('createdAt', 'desc'))
              : query(colRef, where('departmentId', '==', departmentId)));
        const snap = await getDocs(q);
        remoteList = snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((g) => matchesDemoRecord(g, isDemo));
        remoteList.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
      } catch (err) {
        console.error('Firestore getDepartmentGrievances error:', err);
      }
    }

    const localList = getLocalGrievances().filter(
      (g) => (departmentId === 'all' || g.departmentId === departmentId) && matchesDemoRecord(g, isDemo)
    );
    if (remoteList.length === 0) return localList;
    const mergedMap = new Map();
    localList.forEach((item) => mergedMap.set(item.id || item.grievanceId, item));
    remoteList.forEach((item) => mergedMap.set(item.id || item.grievanceId, item));
    const result = Array.from(mergedMap.values()).filter((g) => matchesDemoRecord(g, isDemo));
    result.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
    return result;
  },

  /**
   * Fetch public community feed grievances with strict privacy masking
   */
  async getPublicGrievances(category = 'all', ward = 'all', sortBy = 'recent', limitCount = 50, district = 'all', village = 'all') {
    let cat = category;
    let wrd = ward;
    let srt = sortBy;
    let lmt = limitCount;
    let dist = district;
    let vill = village;

    if (typeof category === 'object' && category !== null) {
      cat = category.category || category.categoryId || 'all';
      wrd = category.ward || 'all';
      srt = category.sortBy || 'recent';
      lmt = category.limitCount || 50;
      dist = category.district || 'all';
      vill = category.village || 'all';
    }

    const isDemo = isDemoSession();
    let list = [];
    if (isFirebaseConfigured() && db) {
      try {
        const colRef = collection(db, 'complaints');
        const q = isDemo
          ? query(
              colRef,
              where('isDemo', '==', true),
              where('visibility', '==', COMPLAINT_VISIBILITY.PUBLIC),
              where('isSensitive', '==', false),
              limit(lmt)
            )
          : query(
              colRef,
              where('visibility', '==', COMPLAINT_VISIBILITY.PUBLIC),
              where('isSensitive', '==', false),
              orderBy('createdAt', 'desc'),
              limit(lmt)
            );
        const snap = await getDocs(q);
        const remoteList = snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((g) => matchesDemoRecord(g, isDemo));
        const localList = getLocalGrievances().filter((g) => matchesDemoRecord(g, isDemo));
        const mergedMap = new Map();
        localList.forEach((item) => mergedMap.set(item.id || item.grievanceId, item));
        remoteList.forEach((item) => mergedMap.set(item.id || item.grievanceId, item));
        list = Array.from(mergedMap.values()).filter((g) => matchesDemoRecord(g, isDemo));
      } catch (err) {
        console.error('Firestore getPublicGrievances error:', err);
        list = getLocalGrievances().filter((g) => matchesDemoRecord(g, isDemo));
      }
    } else {
      list = getLocalGrievances().filter((g) => matchesDemoRecord(g, isDemo));
    }

    // Filter for public visibility
    const filtered = list.filter((g) => {
      if (g.visibility === COMPLAINT_VISIBILITY.PRIVATE || g.visibility === COMPLAINT_VISIBILITY.SENSITIVE || g.isSensitive) {
        return false;
      }
      const matchCat = cat === 'all' || g.categoryId === cat;
      const matchWard = wrd === 'all' || (g.ward && g.ward.toLowerCase().includes(wrd.toLowerCase()));
      const gDist = g.district || g.location?.district;
      const matchDist = dist === 'all' || (gDist && gDist.toLowerCase() === dist.toLowerCase());
      const gVill = g.village || g.location?.village;
      const matchVill = vill === 'all' || (gVill && gVill.toLowerCase() === vill.toLowerCase());
      return matchCat && matchWard && matchDist && matchVill;
    });

    // Privacy Masking: Redact personal submitter information from public feed objects
    const sanitized = filtered.map((g) => {
      const { citizenEmail: _, citizenPhone: __, phone: ___, citizenAddress: ____, ...safe } = g;
      const itemDist = safe.district || safe.location?.district || '';
      const itemVill = safe.village || safe.location?.village || '';
      const genLoc = safe.location?.generalizedLocation || (itemVill && itemDist ? `${itemVill}, ${itemDist}` : safe.ward || 'Municipal Area');

      // Blur exact coordinates for public privacy (approximate to ~1km district neighborhood)
      const generalizedCoords = safe.location?.lat != null && safe.location?.lng != null ? {
        lat: Number(Number(safe.location.lat).toFixed(2)),
        lng: Number(Number(safe.location.lng).toFixed(2)),
      } : null;

      return {
        ...safe,
        district: itemDist,
        village: itemVill,
        locationSource: safe.locationSource || safe.location?.locationSource || LOCATION_SOURCES.GPS,
        reportedBy: 'Reported by a CivicPulse citizen',
        generalizedLocation: genLoc,
        publicCoordinates: generalizedCoords,
        aiSeverity: safe.aiSeverity || safe.severity || 'MEDIUM',
        aiSeverityConfidence: safe.aiSeverityConfidence || 0.85,
        severityReason: safe.severityReason || '',
      };
    });

    // Sorting
    if (srt === 'supported') {
      sanitized.sort((a, b) => (b.supportCount || 0) - (a.supportCount || 0));
    } else if (srt === 'followed_up') {
      sanitized.sort((a, b) => (b.followUpCount || 0) - (a.followUpCount || 0));
    } else if (srt === 'critical') {
      sanitized.sort((a, b) => (b.priorityScore || 0) - (a.priorityScore || 0));
    }

    sanitized.items = sanitized;
    return sanitized;
  },

  /**
   * Officer Action: Mark Grievance as Seen
   */
  async markGrievanceAsSeen(grievanceId, officerProfile) {
    const grievance = await this.getGrievanceById(grievanceId);
    if (!grievance) {
      throw new Error(`Grievance #${grievanceId} not found.`);
    }

    if (officerProfile && officerProfile.role === USER_ROLES.OFFICER && grievance.departmentId !== officerProfile.departmentId) {
      throw new Error(
        `Access Denied: Officer for (${officerProfile.departmentId.toUpperCase()}) cannot acknowledge grievances belonging to (${grievance.departmentName}).`
      );
    }

    const timestamp = new Date().toISOString();

    if (isFirebaseConfigured() && db) {
      try {
        const docRef = doc(db, 'complaints', grievanceId);
        await updateDoc(docRef, {
          status: COMPLAINT_STATUS.SEEN,
          seenAt: serverTimestamp(),
          assignedOfficerId: officerProfile?.uid || null,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        console.error('Firestore markGrievanceAsSeen error:', err);
      }
    }

    const localList = getLocalGrievances();
    const isMaster = Boolean(grievance.isMasterIssue || (grievance.linkedReportIds && grievance.linkedReportIds.length > 1));
    const updated = localList.map((g) => {
      if (g.id === grievanceId || g.grievanceId === grievanceId || (isMaster && g.masterComplaintId === grievanceId)) {
        return {
          ...g,
          status: COMPLAINT_STATUS.SEEN,
          seenAt: timestamp,
          assignedOfficerId: officerProfile?.uid || null,
          updatedAt: timestamp,
        };
      }
      return g;
    });
    saveLocalGrievances(updated);

    await auditLogService.logAction({
      grievanceId,
      complaintNumber: grievance.id || grievance.grievanceId || grievanceId,
      actorUid: officerProfile?.uid || 'OFFICER',
      actorName: officerProfile?.displayName || 'Field Officer',
      actorRole: officerProfile?.role || USER_ROLES.OFFICER,
      departmentId: grievance.departmentId,
      action: AUDIT_ACTIONS.GRIEVANCE_ACKNOWLEDGED,
      previousStatus: COMPLAINT_STATUS.SUBMITTED,
      newStatus: COMPLAINT_STATUS.SEEN,
      details: `Officer (${officerProfile?.displayName || officerProfile?.uid}) acknowledged grievance. Response SLA clock halted. Officer assigned.`,
      metadata: {
        officerUid: officerProfile?.uid,
        departmentId: officerProfile?.departmentId,
      },
    });

    try {
      await notificationService.notifyOfficerAcknowledged(grievance, officerProfile);
    } catch (err) {
      console.warn('Error dispatching citizen officer-acknowledged notification:', err);
    }

    try {
      await notificationService.evaluateGrievanceNotifications({
        ...grievance,
        status: COMPLAINT_STATUS.SEEN,
        seenAt: timestamp,
      });
    } catch (err) {
      console.error('Error evaluating notifications on grievance acknowledgment:', err);
    }

    return { id: grievanceId, status: COMPLAINT_STATUS.SEEN, seenAt: timestamp };
  },

  /**
   * Officer Action: Request SLA Deadline Extension
   */
  async requestSLAExtension(grievanceId, officerProfile, requestedHoursOrPayload, reasonArg) {
    const grievance = await this.getGrievanceById(grievanceId, officerProfile);
    if (!grievance) {
      throw new Error(`Grievance #${grievanceId} not found.`);
    }

    let hours;
    let reason;
    if (typeof requestedHoursOrPayload === 'object' && requestedHoursOrPayload !== null) {
      hours = Number(requestedHoursOrPayload.requestedHours || requestedHoursOrPayload.hours);
      reason = (requestedHoursOrPayload.reason || requestedHoursOrPayload.justification || '').trim();
    } else {
      hours = Number(requestedHoursOrPayload);
      reason = String(reasonArg || '').trim();
    }

    const currentCount = grievance.extensionCount || 0;
    if (currentCount >= EXTENSION_LIMITS.MAX_EXTENSIONS_PER_COMPLAINT) {
      throw new Error(
        `Extension limit reached (${EXTENSION_LIMITS.MAX_EXTENSIONS_PER_COMPLAINT} extensions maximum). Further extensions are prohibited to prevent indefinite delays.`
      );
    }

    if (!hours || hours <= 0 || isNaN(hours)) {
      throw new Error('Please specify a valid extension duration in hours.');
    }
    if (!reason || !reason.trim()) {
      throw new Error('Mandatory justification reason is required for SLA extension requests.');
    }

    const currentDeadline = new Date(grievance.resolutionSlaDue).getTime();
    const proposedDeadline = new Date(currentDeadline + hours * 3600 * 1000).toISOString();

    const extensionId = `EXT-${Date.now()}`;
    const isDemo = Boolean(grievance.isDemo === true || isDemoSession(officerProfile));
    const extensionRequest = {
      id: extensionId,
      grievanceId,
      departmentId: grievance.departmentId,
      isDemo,
      requestedByOfficerId: officerProfile?.uid || 'officer',
      requestedByOfficerName: officerProfile?.displayName || 'Field Officer',
      requestedHours: hours,
      reason: reason.trim(),
      previousDeadline: grievance.resolutionSlaDue,
      proposedDeadline,
      status: 'PENDING',
      isSecondExtension: currentCount === 1,
      requiresSuperAdmin: currentCount === 1 || hours > EXTENSION_LIMITS.FIRST_EXTENSION_MAX_HOURS,
      reviewedByAdminId: null,
      reviewedByAdminName: '',
      adminRemarks: '',
      createdAt: new Date().toISOString(),
      reviewedAt: null,
    };

    if (isFirebaseConfigured() && db) {
      await setDoc(doc(db, 'sla_extensions', extensionId), {
        ...extensionRequest,
        createdAt: serverTimestamp(),
      });
    }

    const extensions = getLocalExtensions();
    extensions.unshift(extensionRequest);
    saveLocalExtensions(extensions);

    await auditLogService.logAction({
      grievanceId,
      complaintNumber: grievance.id || grievance.grievanceId || grievanceId,
      actorUid: officerProfile?.uid || 'OFFICER',
      actorName: officerProfile?.displayName || 'Field Officer',
      actorRole: officerProfile?.role || USER_ROLES.OFFICER,
      departmentId: grievance.departmentId,
      action: AUDIT_ACTIONS.SLA_EXTENSION_REQUESTED,
      previousStatus: grievance.status,
      newStatus: grievance.status,
      details: `Extension of +${hours}h requested by ${officerProfile?.displayName || 'Officer'}. Reason: "${reason.trim()}". Proposed deadline: ${proposedDeadline}`,
      metadata: {
        extensionId,
        requestedHours: hours,
        reason: reason.trim(),
        previousDeadline: grievance.resolutionSlaDue,
        proposedDeadline,
      },
    });

    return extensionRequest;
  },

  /**
   * Admin Action: Review and Approve/Reject SLA Extension Request
   */
  async reviewSLAExtension(extensionId, adminProfile, { decision, adminRemarks = '' }) {
    const isDemo = isDemoSession(adminProfile);
    const extensions = getLocalExtensions();
    let extension = extensions.find((e) => e.id === extensionId);

    if (!extension && isFirebaseConfigured() && db) {
      try {
        const extSnap = await getDoc(doc(db, 'sla_extensions', extensionId));
        if (extSnap.exists()) {
          extension = { id: extSnap.id, ...extSnap.data() };
        }
      } catch (err) {
        console.warn('Firestore reviewSLAExtension lookup warning:', err);
      }
    }

    if (!extension || !matchesDemoRecord(extension, isDemo)) {
      throw new Error(`Extension request #${extensionId} not found.`);
    }

    if (adminProfile?.role === USER_ROLES.DEPARTMENT_ADMIN) {
      if (extension.departmentId !== adminProfile.departmentId) {
        throw new Error(
          `Access Denied: Department Admin for (${adminProfile.departmentId.toUpperCase()}) cannot approve extensions for (${extension.departmentId.toUpperCase()}).`
        );
      }
      if (extension.requiresSuperAdmin) {
        throw new Error(
          'This extension request exceeds 24h or is a second extension and strictly requires Super Admin approval.'
        );
      }
    }

    const timestamp = new Date().toISOString();
    extension.status = decision;
    extension.reviewedByAdminId = adminProfile?.uid || 'admin';
    extension.reviewedByAdminName = adminProfile?.displayName || 'Admin Supervisor';
    extension.adminRemarks = adminRemarks;
    extension.reviewedAt = timestamp;

    if (isFirebaseConfigured() && db) {
      try {
        await updateDoc(doc(db, 'sla_extensions', extensionId), {
          status: decision,
          reviewedByAdminId: extension.reviewedByAdminId,
          reviewedByAdminName: extension.reviewedByAdminName,
          adminRemarks,
          reviewedAt: timestamp,
        });
      } catch (err) {
        console.warn('Firestore reviewSLAExtension update warning:', err);
      }
    }

    const localIdx = extensions.findIndex((e) => e.id === extensionId);
    if (localIdx >= 0) {
      extensions[localIdx] = extension;
    } else {
      extensions.unshift(extension);
    }
    saveLocalExtensions(extensions);

    if (decision === 'APPROVED') {
      if (isFirebaseConfigured() && db) {
        try {
          const compRef = doc(db, 'complaints', extension.grievanceId);
          const compSnap = await getDoc(compRef);
          if (compSnap.exists()) {
            const compData = compSnap.data();
            const extensionHistory = Array.isArray(compData.extensionHistory) ? [...compData.extensionHistory] : [];
            extensionHistory.push({
              extensionId,
              approvedHours: extension.requestedHours,
              reason: extension.reason,
              previousDeadline: compData.resolutionSlaDue,
              newDeadline: extension.proposedDeadline,
              approvedBy: extension.reviewedByAdminName,
              approvedAt: timestamp,
            });
            await updateDoc(compRef, {
              resolutionSlaDue: extension.proposedDeadline,
              extensionCount: (compData.extensionCount || 0) + 1,
              extensionHistory,
              updatedAt: serverTimestamp(),
            });
          }
        } catch (err) {
          console.warn('Firestore complaint SLA extension update warning:', err);
        }
      }

      const localList = getLocalGrievances();
      const updated = localList.map((g) => {
        if (g.id === extension.grievanceId || g.grievanceId === extension.grievanceId) {
          const extensionHistory = g.extensionHistory || [];
          extensionHistory.push({
            extensionId,
            approvedHours: extension.requestedHours,
            reason: extension.reason,
            previousDeadline: g.resolutionSlaDue,
            newDeadline: extension.proposedDeadline,
            approvedBy: extension.reviewedByAdminName,
            approvedAt: timestamp,
          });

          return {
            ...g,
            resolutionSlaDue: extension.proposedDeadline,
            extensionCount: (g.extensionCount || 0) + 1,
            extensionHistory,
            updatedAt: timestamp,
          };
        }
        return g;
      });
      saveLocalGrievances(updated);
    }

    await auditLogService.logAction({
      grievanceId: extension.grievanceId,
      complaintNumber: extension.grievanceId,
      actorUid: adminProfile?.uid || 'ADMIN',
      actorName: adminProfile?.displayName || 'Department Administrator',
      actorRole: adminProfile?.role || USER_ROLES.DEPARTMENT_ADMIN,
      departmentId: extension.departmentId,
      action: decision === 'APPROVED' ? AUDIT_ACTIONS.SLA_EXTENSION_APPROVED : AUDIT_ACTIONS.SLA_EXTENSION_REJECTED,
      previousStatus: 'PENDING_REVIEW',
      newStatus: decision,
      details: `Extension request for +${extension.requestedHours}h was ${decision} by ${adminProfile?.displayName || 'Admin'}. ${adminRemarks ? `Remarks: "${adminRemarks}"` : ''}`,
      metadata: {
        extensionId: extension.id,
        decision,
        adminRemarks,
        requestedHours: extension.requestedHours,
      },
    });

    try {
      const gForExt = await this.getGrievanceById(extension.grievanceId, adminProfile);
      await notificationService.notifySLAExtension(gForExt, extension, adminProfile, decision);
    } catch (notifErr) {
      console.warn('Failed to dispatch SLA extension notification:', notifErr);
    }

    return extension;
  },

  /**
   * Fetch SLA Extension requests filtered by Admin's authorization
   */
  async getSLAExtensions(adminProfile) {
    const isDemo = isDemoSession(adminProfile);
    let list = [];
    if (isFirebaseConfigured() && db) {
      try {
        const colRef = collection(db, 'sla_extensions');
        const q = isDemo ? query(colRef, where('isDemo', '==', true)) : query(colRef);
        const snap = await getDocs(q);
        list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      } catch (err) {
        console.warn('Firestore getSLAExtensions error:', err);
        list = getLocalExtensions();
      }
    } else {
      list = getLocalExtensions();
    }

    const scoped = list
      .filter((e) => matchesDemoRecord(e, isDemo))
      .sort((a, b) => new Date(b.createdAt?.toDate ? b.createdAt.toDate() : b.createdAt || 0) - new Date(a.createdAt?.toDate ? a.createdAt.toDate() : a.createdAt || 0));

    if (!adminProfile || adminProfile.role === USER_ROLES.SUPER_ADMIN) {
      return scoped;
    }
    return scoped.filter((e) => e.departmentId === adminProfile.departmentId);
  },

  /**
   * Officer Action: Submit Resolution Evidence
   * Transitions status to VERIFICATION and activates Verification SLA clock.
   * Crucial rule: Resolution SLA remains active until confirmed by Admin!
   */
  async submitResolutionEvidence(grievanceId, officerProfile, { remarks, afterMediaUrls = [] }) {
    if (!officerProfile || !officerProfile.uid) {
      throw new Error('You must be authenticated as a department officer to submit resolution evidence.');
    }
    if (!remarks || !remarks.trim()) {
      throw new Error('Mandatory completion/engineering remarks are required.');
    }
    if (!afterMediaUrls || afterMediaUrls.length === 0) {
      throw new Error('After-rectification photographic proof is required.');
    }

    const grievance = await this.getGrievanceById(grievanceId);
    if (!grievance) {
      throw new Error(`Grievance #${grievanceId} not found.`);
    }

    if (officerProfile.role === USER_ROLES.OFFICER && grievance.departmentId !== officerProfile.departmentId) {
      throw new Error(
        `Access Denied: Officer for (${officerProfile.departmentId.toUpperCase()}) cannot submit resolution for (${grievance.departmentName}).`
      );
    }

    const allowedStatuses = [
      COMPLAINT_STATUS.SUBMITTED,
      COMPLAINT_STATUS.SEEN,
      COMPLAINT_STATUS.IN_PROGRESS,
    ];
    if (!allowedStatuses.includes(grievance.status)) {
      throw new Error(`Cannot submit resolution proof for grievance with status: ${grievance.status}`);
    }

    const timestamp = new Date().toISOString();
    const verificationSlaDue = new Date(Date.now() + 24 * 3600 * 1000).toISOString();

    // Maintain evidence versioning history (Resolution Attempts)
    const existingAttempts = Array.isArray(grievance.resolutionAttempts) ? [...grievance.resolutionAttempts] : [];
    if (existingAttempts.length === 0 && grievance.resolutionProof) {
      existingAttempts.push({
        attemptNumber: 1,
        ...grievance.resolutionProof,
        adminDecision: grievance.rejectionReason ? 'REWORK_REQUIRED' : (grievance.verifiedResolvedAt ? 'VERIFIED' : null),
        decisionReason: grievance.rejectionReason || '',
      });
    }

    const isGrievanceRestricted =
      grievance.visibility === COMPLAINT_VISIBILITY.PRIVATE ||
      grievance.visibility === COMPLAINT_VISIBILITY.SENSITIVE ||
      Boolean(grievance.isSensitive);

    const calculatedEvidenceVisibility = isGrievanceRestricted
      ? EVIDENCE_VISIBILITY.PRIVATE_EVIDENCE
      : EVIDENCE_VISIBILITY.PUBLIC_EVIDENCE;

    const attemptNumber = existingAttempts.length + 1;
    const newAttempt = {
      attemptNumber,
      submittedByType: 'OFFICER',
      submittedById: officerProfile.uid,
      submittedByName: officerProfile.displayName || 'Field Officer',
      remarks: remarks.trim(),
      afterMediaUrls,
      evidenceVisibility: calculatedEvidenceVisibility,
      submittedAt: timestamp,
      adminDecision: null,
      decisionReason: null,
      decisionAt: null,
      decidedById: null,
      decidedByName: null,
    };
    existingAttempts.push(newAttempt);

    const resolutionProof = {
      submittedByType: 'OFFICER',
      submittedById: officerProfile.uid,
      submittedByName: officerProfile.displayName || 'Field Officer',
      remarks: remarks.trim(),
      afterMediaUrls,
      evidenceVisibility: calculatedEvidenceVisibility,
      submittedAt: timestamp,
      attemptNumber,
    };

    const effectiveOfficerId = grievance.assignedOfficerId || (officerProfile.role === USER_ROLES.OFFICER ? officerProfile.uid : null);

    if (isFirebaseConfigured() && db) {
      try {
        const docRef = doc(db, 'complaints', grievanceId);
        await updateDoc(docRef, {
          status: COMPLAINT_STATUS.VERIFICATION,
          verificationSubmittedAt: serverTimestamp(),
          verificationSlaDue,
          resolutionProof,
          resolutionAttempts: existingAttempts,
          assignedOfficerId: effectiveOfficerId,
          reworkRequired: false,
          rejectionReason: '',
          reworkReason: '',
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        console.error('Firestore submitResolutionEvidence error:', err);
      }
    }

    const localList = getLocalGrievances();
    let targetGrievance = null;
    const isMaster = Boolean(grievance.isMasterIssue || (grievance.linkedReportIds && grievance.linkedReportIds.length > 1));

    const updated = localList.map((g) => {
      if (g.id === grievanceId || g.grievanceId === grievanceId) {
        targetGrievance = {
          ...g,
          status: COMPLAINT_STATUS.VERIFICATION,
          verificationSubmittedAt: timestamp,
          verificationSlaDue,
          resolutionProof,
          resolutionAttempts: existingAttempts,
          assignedOfficerId: effectiveOfficerId,
          reworkRequired: false,
          rejectionReason: '',
          reworkReason: '',
          updatedAt: timestamp,
        };
        return targetGrievance;
      }
      if (isMaster && g.masterComplaintId === grievanceId) {
        return {
          ...g,
          status: COMPLAINT_STATUS.VERIFICATION,
          verificationSubmittedAt: timestamp,
          verificationSlaDue,
          resolutionProof,
          assignedOfficerId: officerProfile.uid,
          updatedAt: timestamp,
        };
      }
      return g;
    });
    saveLocalGrievances(updated);

    // Notify Submitting Citizen & Department Admin regarding resolution submission / resubmission
    try {
      await notificationService.notifyResolutionEvidenceSubmitted(grievance, officerProfile, attemptNumber);
    } catch (notifErr) {
      console.warn('Failed to dispatch resolution submission notification:', notifErr);
    }

    await auditLogService.logAction({
      grievanceId,
      complaintNumber: grievance.id || grievance.grievanceId || grievanceId,
      actorUid: officerProfile.uid,
      actorName: officerProfile.displayName || 'Field Officer',
      actorRole: officerProfile.role || USER_ROLES.OFFICER,
      departmentId: grievance.departmentId,
      action: attemptNumber > 1 ? AUDIT_ACTIONS.RESOLUTION_RESUBMITTED : AUDIT_ACTIONS.RESOLUTION_SUBMITTED,
      previousStatus: grievance.status,
      newStatus: COMPLAINT_STATUS.VERIFICATION,
      details: attemptNumber > 1
        ? `Officer resolution proof resubmitted for Admin verification (Attempt #${attemptNumber}). Remarks: "${remarks.trim()}". Verification SLA active (24h). Resolution SLA continues counting down.`
        : `Officer resolution proof submitted for Admin verification. Remarks: "${remarks.trim()}". Verification SLA active (24h). Resolution SLA continues counting down.`,
      metadata: {
        submittedByType: 'OFFICER',
        remarks: remarks.trim(),
        afterMediaUrlsCount: afterMediaUrls.length,
        attemptNumber,
        district: grievance.district,
        village: grievance.village,
      },
    });

    return targetGrievance;
  },

  /**
   * Community Action: Citizen Submits Community Remediation Proof
   * Transitions status to COMMUNITY_ACTION_SUBMITTED / VERIFICATION.
   * Crucial rule: Resolution SLA remains active until verified by Department Admin!
   */
  async submitCommunityAction(grievanceId, citizenUser, { narrative, afterMediaUrls = [] }) {
    if (!citizenUser || !citizenUser.uid) {
      throw new Error('You must be authenticated to submit community action proof.');
    }
    if (!narrative || !narrative.trim()) {
      throw new Error('Please describe the community remediation work completed.');
    }

    const grievance = await this.getGrievanceById(grievanceId);
    const timestamp = new Date().toISOString();
    const verificationSlaDue = new Date(Date.now() + 24 * 3600 * 1000).toISOString();

    const resolutionProof = {
      submittedByType: 'COMMUNITY',
      submittedById: citizenUser.uid,
      submittedByName: citizenUser.displayName || 'NagarMitra AI Citizen',
      remarks: narrative.trim(),
      afterMediaUrls,
      evidenceVisibility: EVIDENCE_VISIBILITY.PUBLIC_EVIDENCE,
      submittedAt: timestamp,
    };

    if (isFirebaseConfigured() && db) {
      try {
        const docRef = doc(db, 'complaints', grievanceId);
        await updateDoc(docRef, {
          status: COMPLAINT_STATUS.COMMUNITY_ACTION_SUBMITTED,
          verificationSubmittedAt: serverTimestamp(),
          verificationSlaDue,
          resolutionProof,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        console.error('Firestore submitCommunityAction error:', err);
      }
    }

    const localList = getLocalGrievances();
    let targetGrievance = null;

    const updated = localList.map((g) => {
      if (g.id === grievanceId || g.grievanceId === grievanceId) {
        targetGrievance = {
          ...g,
          status: COMPLAINT_STATUS.COMMUNITY_ACTION_SUBMITTED,
          verificationSubmittedAt: timestamp,
          verificationSlaDue,
          resolutionProof,
          updatedAt: timestamp,
        };
        return targetGrievance;
      }
      return g;
    });
    saveLocalGrievances(updated);

    await auditLogService.logAction({
      grievanceId,
      complaintNumber: grievance?.id || grievance?.grievanceId || grievanceId,
      actorUid: citizenUser.uid,
      actorName: citizenUser.displayName || 'Community Volunteer',
      actorRole: citizenUser.role || USER_ROLES.CITIZEN,
      departmentId: grievance?.departmentId || null,
      action: AUDIT_ACTIONS.RESOLUTION_SUBMITTED,
      previousStatus: grievance?.status || COMPLAINT_STATUS.IN_PROGRESS,
      newStatus: COMPLAINT_STATUS.COMMUNITY_ACTION_SUBMITTED,
      details: `Citizen submitted community remediation proof. Verification SLA active (24h). Resolution SLA continues counting down.`,
      metadata: {
        submittedByType: 'COMMUNITY',
        narrative: narrative.trim(),
        afterMediaUrlsCount: afterMediaUrls.length,
      },
    });

    return targetGrievance;
  },

  /**
   * Admin Action: Verify Resolution Evidence (Officer Evidence or Community Action)
   * Anti-Self-Approval: Officer cannot verify own evidence; Submitting citizen cannot verify own community action.
   */
  async verifyResolution(grievanceId, adminProfile, { approved, rejectionReason = '', reworkReason = '', verificationNote = '' }) {
    if (!adminProfile || ![USER_ROLES.DEPARTMENT_ADMIN, USER_ROLES.SUPER_ADMIN].includes(adminProfile.role)) {
      throw new Error('Access Denied: Only authorized Department Admins or Super Admin can verify resolution evidence.');
    }

    const grievance = await this.getGrievanceById(grievanceId);
    if (!grievance) {
      throw new Error(`Grievance #${grievanceId} not found.`);
    }

    const verificationAllowedStatuses = [
      COMPLAINT_STATUS.VERIFICATION,
      COMPLAINT_STATUS.RESOLUTION_SUBMITTED,
      COMPLAINT_STATUS.COMMUNITY_ACTION_SUBMITTED,
    ];
    if (!verificationAllowedStatuses.includes(grievance.status)) {
      throw new Error(
        `Cannot verify grievance with status: ${grievance.status}. It is not in the verification queue.`
      );
    }

    // Department boundary check
    if (adminProfile.role === USER_ROLES.DEPARTMENT_ADMIN) {
      if (grievance.departmentId !== adminProfile.departmentId) {
        throw new Error(
          `Access Denied: Department Admin for (${adminProfile.departmentId.toUpperCase()}) cannot verify grievances belonging to (${grievance.departmentName}).`
        );
      }
    }

    // Anti-Self-Approval checks:
    const submittedById = grievance.resolutionProof?.submittedById;
    if (submittedById && submittedById === adminProfile.uid) {
      throw new Error('Access Denied: You cannot verify or approve your own submitted resolution evidence.');
    }

    const effectiveReason = (reworkReason || rejectionReason).trim();
    if (!approved && !effectiveReason) {
      throw new Error('Mandatory rejection reason is required when rejecting resolution proof.');
    }

    const timestamp = new Date().toISOString();
    const newStatus = approved ? COMPLAINT_STATUS.VERIFIED_RESOLVED : COMPLAINT_STATUS.IN_PROGRESS;

    // Update attempt history with Admin verification decision
    const existingAttempts = Array.isArray(grievance.resolutionAttempts) ? [...grievance.resolutionAttempts] : [];
    if (existingAttempts.length > 0) {
      const latestAttempt = existingAttempts[existingAttempts.length - 1];
      latestAttempt.adminDecision = approved ? 'VERIFIED' : 'REWORK_REQUIRED';
      latestAttempt.decisionReason = approved ? (verificationNote || '') : effectiveReason;
      latestAttempt.decisionAt = timestamp;
      latestAttempt.decidedById = adminProfile.uid;
      latestAttempt.decidedByName = adminProfile.displayName || 'Admin Supervisor';
      latestAttempt.verificationNote = verificationNote || '';
    }

    if (isFirebaseConfigured() && db) {
      try {
        const docRef = doc(db, 'complaints', grievanceId);
        await updateDoc(docRef, {
          status: newStatus,
          verifiedResolvedAt: approved ? serverTimestamp() : null,
          verifiedById: approved ? adminProfile.uid : null,
          verifiedByName: approved ? (adminProfile.displayName || 'Admin Supervisor') : '',
          verificationNote: approved ? (verificationNote || 'Resolution verified and approved.') : '',
          verificationSubmittedAt: null,
          verificationSlaDue: null,
          reworkRequired: !approved,
          reworkReason: approved ? '' : effectiveReason,
          reworkCount: approved ? (grievance.reworkCount || 0) : ((grievance.reworkCount || 0) + 1),
          rejectionReason: approved ? '' : effectiveReason,
          rejectedBy: approved ? '' : (adminProfile.displayName || 'Admin Supervisor'),
          rejectedAt: approved ? null : timestamp,
          resolutionAttempts: existingAttempts,
          escalationLevel: approved ? ESCALATION_LEVELS.RESOLVED : grievance.escalationLevel,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        console.error('Firestore verifyResolution error:', err);
      }
    }

    const localList = getLocalGrievances();
    const isMaster = Boolean(grievance.isMasterIssue || (grievance.linkedReportIds && grievance.linkedReportIds.length > 1));

    const updated = localList.map((g) => {
      if (g.id === grievanceId || g.grievanceId === grievanceId) {
        return {
          ...g,
          status: newStatus,
          verifiedResolvedAt: approved ? timestamp : null,
          verifiedById: approved ? adminProfile.uid : null,
          verifiedByName: approved ? (adminProfile.displayName || 'Admin Supervisor') : '',
          verificationNote: approved ? (verificationNote || 'Resolution verified and approved.') : '',
          verificationSubmittedAt: null,
          verificationSlaDue: null,
          reworkRequired: !approved,
          reworkReason: approved ? '' : effectiveReason,
          reworkCount: approved ? (g.reworkCount || 0) : ((g.reworkCount || 0) + 1),
          rejectionReason: approved ? '' : effectiveReason,
          rejectedBy: approved ? '' : (adminProfile.displayName || 'Admin Supervisor'),
          rejectedAt: approved ? null : timestamp,
          resolutionAttempts: existingAttempts,
          escalationLevel: approved ? ESCALATION_LEVELS.RESOLVED : g.escalationLevel,
          updatedAt: timestamp,
        };
      }
      if (isMaster && g.masterComplaintId === grievanceId) {
        return {
          ...g,
          status: newStatus,
          verifiedResolvedAt: approved ? timestamp : null,
          verifiedById: approved ? adminProfile.uid : null,
          verifiedByName: approved ? (adminProfile.displayName || 'Admin Supervisor') : '',
          verificationNote: approved ? (verificationNote || 'Resolution verified and approved.') : '',
          verificationSubmittedAt: null,
          verificationSlaDue: null,
          reworkRequired: !approved,
          reworkReason: approved ? '' : effectiveReason,
          rejectionReason: approved ? '' : effectiveReason,
          escalationLevel: approved ? ESCALATION_LEVELS.RESOLVED : g.escalationLevel,
          updatedAt: timestamp,
        };
      }
      return g;
    });
    saveLocalGrievances(updated);

    // Send notifications to citizen and assigned officer regarding verification outcome
    try {
      await notificationService.notifyVerificationOutcome(grievance, adminProfile, {
        approved,
        reason: effectiveReason,
        verificationNote,
        attemptNumber: grievance.resolutionAttempts?.length || 1,
      });
    } catch (notifErr) {
      console.warn('Failed to dispatch verification/rework notification:', notifErr);
    }

    await auditLogService.logAction({
      grievanceId,
      complaintNumber: grievance.id || grievance.grievanceId || grievanceId,
      actorUid: adminProfile.uid,
      actorName: adminProfile.displayName || 'Admin Supervisor',
      actorRole: adminProfile.role,
      departmentId: grievance.departmentId,
      action: approved ? AUDIT_ACTIONS.RESOLUTION_VERIFIED : AUDIT_ACTIONS.RESOLUTION_REJECTED,
      previousStatus: grievance.status,
      newStatus,
      details: approved
        ? `Resolution evidence verified and approved by ${adminProfile.displayName || 'Admin'}. Resolution SLA halted.${verificationNote ? ` Note: "${verificationNote}"` : ''}`
        : `Evidence rework requested by ${adminProfile.displayName || 'Admin'}. Reason: "${effectiveReason}". Reverted to IN_PROGRESS.`,
      metadata: {
        approved,
        actionType: approved ? 'RESOLUTION_VERIFICATION_APPROVED' : 'RESOLUTION_REWORK_REQUESTED',
        rejectionReason: approved ? null : effectiveReason,
        reworkReason: approved ? null : effectiveReason,
        verificationNote: approved ? (verificationNote || null) : null,
        verifiedResolvedAt: approved ? timestamp : null,
        attemptCount: existingAttempts.length,
        district: grievance.district,
        village: grievance.village,
      },
    });

    return {
      id: grievanceId,
      status: newStatus,
      verifiedResolvedAt: approved ? timestamp : null,
      reworkRequired: !approved,
      reworkReason: approved ? '' : effectiveReason,
      rejectionReason: approved ? '' : effectiveReason,
    };
  },

  /**
   * Admin Action: Final Administrative Closure of Grievance
   * Transitions status: VERIFIED_RESOLVED -> CLOSED.
   * Terminal state: no further resolution submissions, no further verification.
   * Resolution SLA remains halted (verifiedResolvedAt).
   */
  async closeGrievance(grievanceId, adminProfile, { closureRemarks = '' } = {}) {
    if (!adminProfile || ![USER_ROLES.DEPARTMENT_ADMIN, USER_ROLES.SUPER_ADMIN].includes(adminProfile.role)) {
      throw new Error('Access Denied: Only authorized Department Admins or Super Admin can close a grievance.');
    }

    const grievance = await this.getGrievanceById(grievanceId);
    if (!grievance) {
      throw new Error(`Grievance #${grievanceId} not found.`);
    }

    // State machine check: Must be VERIFIED_RESOLVED
    if (grievance.status !== COMPLAINT_STATUS.VERIFIED_RESOLVED) {
      if (grievance.status === COMPLAINT_STATUS.CLOSED) {
        throw new Error('Grievance is already CLOSED.');
      }
      throw new Error(
        `Cannot close grievance with status: ${grievance.status}. Grievance must first be verified and resolved (VERIFIED_RESOLVED) before final administrative closure.`
      );
    }

    // Department boundary check
    if (adminProfile.role === USER_ROLES.DEPARTMENT_ADMIN) {
      if (grievance.departmentId !== adminProfile.departmentId) {
        throw new Error(
          `Access Denied: Department Admin for (${adminProfile.departmentId.toUpperCase()}) cannot close grievances belonging to (${grievance.departmentName}).`
        );
      }
    }

    const timestamp = new Date().toISOString();

    if (isFirebaseConfigured() && db) {
      try {
        const docRef = doc(db, 'complaints', grievanceId);
        await updateDoc(docRef, {
          status: COMPLAINT_STATUS.CLOSED,
          isArchived: true,
          archivedAt: serverTimestamp(),
          closedAt: serverTimestamp(),
          closedById: adminProfile.uid,
          closedByName: adminProfile.displayName || 'Admin Supervisor',
          closureRemarks: closureRemarks.trim(),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        console.error('Firestore closeGrievance error:', err);
      }
    }

    const localList = getLocalGrievances();
    let targetGrievance = null;
    const isMaster = Boolean(grievance.isMasterIssue || (grievance.linkedReportIds && grievance.linkedReportIds.length > 1));

    const updated = localList.map((g) => {
      if (g.id === grievanceId || g.grievanceId === grievanceId) {
        targetGrievance = {
          ...g,
          status: COMPLAINT_STATUS.CLOSED,
          isArchived: true,
          archivedAt: timestamp,
          closedAt: timestamp,
          closedById: adminProfile.uid,
          closedByName: adminProfile.displayName || 'Admin Supervisor',
          closureRemarks: closureRemarks.trim(),
          updatedAt: timestamp,
        };
        return targetGrievance;
      }
      if (isMaster && g.masterComplaintId === grievanceId) {
        return {
          ...g,
          status: COMPLAINT_STATUS.CLOSED,
          isArchived: true,
          archivedAt: timestamp,
          closedAt: timestamp,
          closedById: adminProfile.uid,
          closedByName: adminProfile.displayName || 'Admin Supervisor',
          closureRemarks: closureRemarks.trim(),
          updatedAt: timestamp,
        };
      }
      return g;
    });
    saveLocalGrievances(updated);

    try {
      await notificationService.notifyComplaintClosed(targetGrievance || grievance, adminProfile, { closureRemarks });
    } catch (notifErr) {
      console.warn('Failed to dispatch complaint closed notification:', notifErr);
    }

    await auditLogService.logAction({
      grievanceId,
      complaintNumber: grievance.id || grievance.grievanceId || grievanceId,
      actorUid: adminProfile.uid,
      actorName: adminProfile.displayName || 'Admin Supervisor',
      actorRole: adminProfile.role,
      departmentId: grievance.departmentId,
      action: AUDIT_ACTIONS.GRIEVANCE_CLOSED,
      previousStatus: COMPLAINT_STATUS.VERIFIED_RESOLVED,
      newStatus: COMPLAINT_STATUS.CLOSED,
      details: `Grievance officially closed and archived by ${adminProfile.displayName || 'Admin'}. ${closureRemarks ? `Remarks: "${closureRemarks.trim()}"` : ''}`,
      metadata: {
        closedById: adminProfile.uid,
        closureRemarks: closureRemarks.trim(),
        closedAt: timestamp,
        isArchived: true,
        district: grievance.district,
        village: grievance.village,
      },
    });

    return targetGrievance;
  },

  /**
   * Admin Action: Archive Grievance
   * Marks a VERIFIED_RESOLVED or CLOSED grievance as archived without physically deleting any data.
   */
  async archiveGrievance(grievanceId, adminProfile, { archiveReason = '' } = {}) {
    if (!adminProfile || ![USER_ROLES.DEPARTMENT_ADMIN, USER_ROLES.SUPER_ADMIN].includes(adminProfile.role)) {
      throw new Error('Access Denied: Only authorized Department Admins or Super Admin can archive a grievance.');
    }

    const grievance = await this.getGrievanceById(grievanceId);
    if (!grievance) {
      throw new Error(`Grievance #${grievanceId} not found.`);
    }

    // Must be in VERIFIED_RESOLVED or CLOSED status to be archived
    if (![COMPLAINT_STATUS.VERIFIED_RESOLVED, COMPLAINT_STATUS.CLOSED].includes(grievance.status)) {
      throw new Error(
        `Cannot archive grievance with status: ${grievance.status}. Only verified or closed grievances can be archived.`
      );
    }

    // Department boundary check
    if (adminProfile.role === USER_ROLES.DEPARTMENT_ADMIN) {
      if (grievance.departmentId !== adminProfile.departmentId) {
        throw new Error(
          `Access Denied: Department Admin for (${adminProfile.departmentId.toUpperCase()}) cannot archive grievances belonging to (${grievance.departmentName}).`
        );
      }
    }

    const timestamp = new Date().toISOString();
    const isAlreadyClosed = grievance.status === COMPLAINT_STATUS.CLOSED;

    if (isFirebaseConfigured() && db) {
      try {
        const docRef = doc(db, 'complaints', grievanceId);
        await updateDoc(docRef, {
          status: COMPLAINT_STATUS.CLOSED,
          isArchived: true,
          archivedAt: serverTimestamp(),
          archivedById: adminProfile.uid,
          archivedByName: adminProfile.displayName || 'Admin Supervisor',
          archiveReason: archiveReason.trim(),
          closedAt: isAlreadyClosed ? grievance.closedAt : serverTimestamp(),
          closedById: isAlreadyClosed ? grievance.closedById : adminProfile.uid,
          closedByName: isAlreadyClosed ? grievance.closedByName : (adminProfile.displayName || 'Admin Supervisor'),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        console.error('Firestore archiveGrievance error:', err);
      }
    }

    const localList = getLocalGrievances();
    let targetGrievance = null;
    const updated = localList.map((g) => {
      if (g.id === grievanceId || g.grievanceId === grievanceId) {
        targetGrievance = {
          ...g,
          status: COMPLAINT_STATUS.CLOSED,
          isArchived: true,
          archivedAt: timestamp,
          archivedById: adminProfile.uid,
          archivedByName: adminProfile.displayName || 'Admin Supervisor',
          archiveReason: archiveReason.trim(),
          closedAt: g.closedAt || timestamp,
          closedById: g.closedById || adminProfile.uid,
          closedByName: g.closedByName || (adminProfile.displayName || 'Admin Supervisor'),
          updatedAt: timestamp,
        };
        return targetGrievance;
      }
      return g;
    });
    saveLocalGrievances(updated);

    await auditLogService.logAction({
      grievanceId,
      complaintNumber: grievance.id || grievance.grievanceId || grievanceId,
      actorUid: adminProfile.uid,
      actorName: adminProfile.displayName || 'Admin Supervisor',
      actorRole: adminProfile.role,
      departmentId: grievance.departmentId,
      action: AUDIT_ACTIONS.GRIEVANCE_CLOSED,
      previousStatus: grievance.status,
      newStatus: COMPLAINT_STATUS.CLOSED,
      details: `Grievance officially archived by ${adminProfile.displayName || 'Admin'}. ${archiveReason ? `Archive Reason: "${archiveReason.trim()}"` : ''}`,
      metadata: {
        archivedById: adminProfile.uid,
        archiveReason: archiveReason.trim(),
        archivedAt: timestamp,
        isArchived: true,
      },
    });

    return targetGrievance;
  },

  /**
   * Citizen Action: Submit 1-Citizen-1-Vote "Still Not Resolved" Follow-up
   * Prevents spam / duplicate clicks using deterministic tracking.
   */
  async submitFollowUp(grievanceId, citizenUser, { comment = '' } = {}) {
    if (!citizenUser || !citizenUser.uid) {
      throw new Error('You must be logged in as a verified citizen to submit a follow-up.');
    }

    const voteStore = getLocalVotes();
    const voteKey = `${grievanceId}_${citizenUser.uid}`;

    if (voteStore.followups[voteKey]) {
      throw new Error('You have already registered your unique "Still Not Resolved" follow-up for this grievance.');
    }

    voteStore.followups[voteKey] = {
      citizenId: citizenUser.uid,
      citizenName: citizenUser.displayName || 'Citizen',
      comment: comment.trim(),
      timestamp: new Date().toISOString(),
    };
    saveLocalVotes(voteStore);

    const localList = getLocalGrievances();
    let targetGrievance = null;

    const updated = localList.map((g) => {
      if (g.id === grievanceId || g.grievanceId === grievanceId) {
        const nextCount = (g.followUpCount || 0) + 1;
        let newEscalation = g.escalationLevel;
        let newReason = g.escalationReason;

        if (nextCount >= EXTENSION_LIMITS.FOLLOWUP_ESCALATION_THRESHOLD && g.escalationLevel === ESCALATION_LEVELS.NOT_ESCALATED) {
          newEscalation = ESCALATION_LEVELS.DEPARTMENT_ESCALATED;
          newReason = `Community follow-up threshold reached (${nextCount} citizen signals).`;
        }

        const priorityResult = priorityEngine.calculatePriority({
          severity: g.severity,
          urgency: g.urgency || g.aiUrgency || URGENCY_LEVELS.ROUTINE,
          categoryId: g.categoryId,
          supportCount: g.supportCount,
          followUpCount: nextCount,
          createdAt: g.createdAt,
          resolutionSlaDue: g.resolutionSlaDue,
          resolutionSlaHours: g.resolutionSlaHours,
          slaBreachProbability: g.aiSlaPrediction?.breachProbability,
          escalationLevel: newEscalation,
        });

        targetGrievance = {
          ...g,
          followUpCount: nextCount,
          priorityScore: priorityResult.priorityScore,
          priorityLevel: priorityResult.priorityLevel,
          priorityFactors: priorityResult.factors,
          escalationLevel: newEscalation,
          escalationReason: newReason,
          updatedAt: new Date().toISOString(),
        };
        return targetGrievance;
      }
      return g;
    });
    saveLocalGrievances(updated);

    await auditLogService.logAction({
      grievanceId,
      complaintNumber: targetGrievance?.id || targetGrievance?.grievanceId || grievanceId,
      actorUid: citizenUser.uid,
      actorName: citizenUser.displayName || 'Citizen',
      actorRole: citizenUser.role || USER_ROLES.CITIZEN,
      departmentId: targetGrievance?.departmentId || null,
      action: AUDIT_ACTIONS.SLA_ACTION,
      previousStatus: targetGrievance?.status || 'ACTIVE',
      newStatus: targetGrievance?.escalationLevel || 'ACTIVE',
      details: `Citizen registered "Still Not Resolved" signal. Total follow-ups: ${targetGrievance?.followUpCount}. Priority elevated to ${targetGrievance?.priorityScore}.`,
      metadata: {
        followUpCount: targetGrievance?.followUpCount,
        priorityScore: targetGrievance?.priorityScore,
        escalationLevel: targetGrievance?.escalationLevel,
      },
    });

    return targetGrievance;
  },

  /**
   * Citizen Action: 1-Citizen-1-Vote Support / Upvote
   */
  async toggleSupport(grievanceId, citizenUser) {
    if (!citizenUser || !citizenUser.uid) {
      throw new Error('You must be logged in to support an issue.');
    }

    const voteStore = getLocalVotes();
    const voteKey = `${grievanceId}_${citizenUser.uid}`;
    const alreadySupported = Boolean(voteStore.supports[voteKey]);

    if (alreadySupported) {
      delete voteStore.supports[voteKey];
    } else {
      voteStore.supports[voteKey] = {
        citizenId: citizenUser.uid,
        timestamp: new Date().toISOString(),
      };
    }
    saveLocalVotes(voteStore);

    const localList = getLocalGrievances();
    let targetGrievance = null;

    const updated = localList.map((g) => {
      if (g.id === grievanceId || g.grievanceId === grievanceId) {
        const nextCount = alreadySupported ? Math.max(0, (g.supportCount || 0) - 1) : (g.supportCount || 0) + 1;
        const priorityResult = priorityEngine.calculatePriority({
          severity: g.severity,
          urgency: g.urgency || g.aiUrgency || URGENCY_LEVELS.ROUTINE,
          categoryId: g.categoryId,
          supportCount: nextCount,
          followUpCount: g.followUpCount,
          createdAt: g.createdAt,
          resolutionSlaDue: g.resolutionSlaDue,
          resolutionSlaHours: g.resolutionSlaHours,
          slaBreachProbability: g.aiSlaPrediction?.breachProbability,
          escalationLevel: g.escalationLevel,
        });

        targetGrievance = {
          ...g,
          supportCount: nextCount,
          priorityScore: priorityResult.priorityScore,
          priorityLevel: priorityResult.priorityLevel,
          priorityFactors: priorityResult.factors,
          updatedAt: new Date().toISOString(),
        };
        return targetGrievance;
      }
      return g;
    });
    saveLocalGrievances(updated);

    return { grievance: targetGrievance, hasSupported: !alreadySupported };
  },

  /**
   * Citizen Action: Record Support (prevents duplicate support)
   */
  async supportGrievance(grievanceId, citizenUser) {
    if (!citizenUser || !citizenUser.uid) {
      throw new Error('You must be logged in to support an issue.');
    }
    const voteStore = getLocalVotes();
    const voteKey = `${grievanceId}_${citizenUser.uid}`;
    if (voteStore.supports && voteStore.supports[voteKey]) {
      throw new Error('You have already supported this grievance.');
    }
    const res = await this.toggleSupport(grievanceId, citizenUser);
    return {
      supported: true,
      hasSupported: true,
      supportCount: res.grievance?.supportCount ?? 0,
      grievance: res.grievance,
      message: 'Your support has been recorded.',
    };
  },

  /**
   * Citizen Action: Remove Support / Not Relevant
   */
  async removeSupport(grievanceId, citizenUser) {
    if (!citizenUser || !citizenUser.uid) {
      throw new Error('You must be logged in to remove support.');
    }
    const voteStore = getLocalVotes();
    const voteKey = `${grievanceId}_${citizenUser.uid}`;
    if (!voteStore.supports || !voteStore.supports[voteKey]) {
      throw new Error('You have not supported this grievance.');
    }
    const res = await this.toggleSupport(grievanceId, citizenUser);
    return {
      supported: false,
      hasSupported: false,
      supportCount: res.grievance?.supportCount ?? 0,
      grievance: res.grievance,
      message: 'Your support has been removed.',
    };
  },

  /**
   * Fetch Verification Queue with District, Village, Status, Priority, SLA Risk filters & sorting
   * @param {Object} adminProfile
   * @param {string|Object} optionsOrStatusFilter - 'pending' | 'ready_for_closure' | 'closed' | 'rework' | 'all' or options object
   */
  async getVerificationQueue(adminProfile, optionsOrStatusFilter = 'pending') {
    let options = {};
    if (typeof optionsOrStatusFilter === 'string') {
      options = { statusFilter: optionsOrStatusFilter };
    } else if (typeof optionsOrStatusFilter === 'object' && optionsOrStatusFilter !== null) {
      options = { ...optionsOrStatusFilter };
    }

    const {
      statusFilter = 'pending',
      district = 'all',
      village = 'all',
      priority = 'all',
      slaRisk = 'all',
      departmentId = 'all',
      search = '',
      sortBy = 'urgency',
    } = options;

    const isDemo = isDemoSession(adminProfile);
    let list = [];
    if (isFirebaseConfigured() && db) {
      try {
        const colRef = collection(db, 'complaints');
        const q = isDemo
          ? query(colRef, where('isDemo', '==', true))
          : query(colRef, orderBy('createdAt', 'desc'));
        const snap = await getDocs(q);
        list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      } catch (err) {
        console.error('Firestore getVerificationQueue error:', err);
        list = getLocalGrievances();
      }
    } else {
      list = getLocalGrievances();
    }

    list = list.filter((g) => matchesDemoRecord(g, isDemo));

    // Role-based Department Isolation: Department Admin sees only their department across all districts/villages
    let queue =
      adminProfile?.role === USER_ROLES.DEPARTMENT_ADMIN
        ? list.filter((g) => g.departmentId === adminProfile.departmentId)
        : list;

    // Super Admin Department filter
    if (adminProfile?.role === USER_ROLES.SUPER_ADMIN && departmentId && departmentId !== 'all') {
      queue = queue.filter((g) => g.departmentId === departmentId);
    }

    // Filter by Status Tab
    if (statusFilter === 'ready_for_closure' || statusFilter === 'verified') {
      queue = queue.filter((g) => g.status === COMPLAINT_STATUS.VERIFIED_RESOLVED);
    } else if (statusFilter === 'rework') {
      queue = queue.filter(
        (g) => g.reworkRequired || (g.status === COMPLAINT_STATUS.IN_PROGRESS && Boolean(g.rejectionReason))
      );
    } else if (statusFilter === 'closed' || statusFilter === 'archived') {
      queue = queue.filter((g) => g.status === COMPLAINT_STATUS.CLOSED || g.isArchived);
    } else if (statusFilter === 'all') {
      queue = queue.filter((g) =>
        [
          COMPLAINT_STATUS.RESOLUTION_SUBMITTED,
          COMPLAINT_STATUS.COMMUNITY_ACTION_SUBMITTED,
          COMPLAINT_STATUS.VERIFICATION,
          COMPLAINT_STATUS.VERIFIED_RESOLVED,
          COMPLAINT_STATUS.CLOSED,
        ].includes(g.status) ||
        g.isArchived ||
        g.reworkRequired ||
        (g.status === COMPLAINT_STATUS.IN_PROGRESS && Boolean(g.rejectionReason))
      );
    } else {
      // Default: 'pending' verification items
      queue = queue.filter((g) =>
        [
          COMPLAINT_STATUS.RESOLUTION_SUBMITTED,
          COMPLAINT_STATUS.COMMUNITY_ACTION_SUBMITTED,
          COMPLAINT_STATUS.VERIFICATION,
        ].includes(g.status)
      );
    }

    // Filter by District
    if (district && district !== 'all') {
      queue = queue.filter((g) => {
        const itemDistrict = g.district || g.location?.district;
        return itemDistrict && itemDistrict.toLowerCase() === district.toLowerCase();
      });
    }

    // Filter by Village
    if (village && village !== 'all') {
      queue = queue.filter((g) => {
        const itemVillage = g.village || g.location?.village;
        return itemVillage && itemVillage.toLowerCase() === village.toLowerCase();
      });
    }

    // Filter by Priority
    if (priority && priority !== 'all') {
      queue = queue.filter((g) => {
        const level = g.priorityLevel || (g.priorityScore >= 80 ? 'CRITICAL' : g.priorityScore >= 60 ? 'HIGH' : g.priorityScore >= 40 ? 'MEDIUM' : 'LOW');
        return level.toLowerCase() === priority.toLowerCase();
      });
    }

    // Filter by SLA Risk (AI breach probability)
    if (slaRisk && slaRisk !== 'all') {
      queue = queue.filter((g) => {
        const riskLevel = g.aiSlaPrediction?.riskLevel || (typeof g.aiSlaPrediction?.breachProbability === 'number'
          ? (g.aiSlaPrediction.breachProbability >= 0.65 ? 'HIGH' : g.aiSlaPrediction.breachProbability >= 0.35 ? 'MEDIUM' : 'LOW')
          : 'NONE');
        return riskLevel.toLowerCase() === slaRisk.toLowerCase();
      });
    }

    // Filter by Search Query
    if (search && search.trim() !== '') {
      const qLower = search.trim().toLowerCase();
      queue = queue.filter((g) => {
        const idMatch = (g.id || '').toLowerCase().includes(qLower) || (g.grievanceId || '').toLowerCase().includes(qLower);
        const titleMatch = (g.title || '').toLowerCase().includes(qLower);
        const descMatch = (g.description || '').toLowerCase().includes(qLower);
        const landmarkMatch = (g.landmark || g.location?.landmark || '').toLowerCase().includes(qLower);
        const villageMatch = (g.village || g.location?.village || '').toLowerCase().includes(qLower);
        const districtMatch = (g.district || g.location?.district || '').toLowerCase().includes(qLower);
        const submitterMatch = (g.resolutionProof?.submittedByName || '').toLowerCase().includes(qLower);
        return idMatch || titleMatch || descMatch || landmarkMatch || villageMatch || districtMatch || submitterMatch;
      });
    }

    // Sort Queue
    return queue.sort((a, b) => {
      if (sortBy === 'sla_risk') {
        const probA = typeof a.aiSlaPrediction?.breachProbability === 'number' ? a.aiSlaPrediction.breachProbability : -1;
        const probB = typeof b.aiSlaPrediction?.breachProbability === 'number' ? b.aiSlaPrediction.breachProbability : -1;
        if (probB !== probA) return probB - probA;
      } else if (sortBy === 'priority') {
        const scoreA = a.priorityScore || 0;
        const scoreB = b.priorityScore || 0;
        if (scoreB !== scoreA) return scoreB - scoreA;
      } else if (sortBy === 'deadline') {
        const dueA = a.resolutionSlaDue ? new Date(a.resolutionSlaDue).getTime() : Infinity;
        const dueB = b.resolutionSlaDue ? new Date(b.resolutionSlaDue).getTime() : Infinity;
        if (dueA !== dueB) return dueA - dueB;
      } else if (sortBy === 'newest') {
        const timeA = new Date(a.verificationSubmittedAt || a.createdAt).getTime();
        const timeB = new Date(b.verificationSubmittedAt || b.createdAt).getTime();
        return timeB - timeA;
      } else if (sortBy === 'oldest') {
        const timeA = new Date(a.verificationSubmittedAt || a.createdAt).getTime();
        const timeB = new Date(b.verificationSubmittedAt || b.createdAt).getTime();
        return timeA - timeB;
      } else {
        // Default 'urgency': Verification Overdue first, then Priority Score, then oldest pending
        const verifA = slaEngine.evaluateVerificationSLA(a);
        const verifB = slaEngine.evaluateVerificationSLA(b);
        if (verifA.isOverdue && !verifB.isOverdue) return -1;
        if (!verifA.isOverdue && verifB.isOverdue) return 1;

        const scoreA = a.priorityScore || 0;
        const scoreB = b.priorityScore || 0;
        if (scoreB !== scoreA) return scoreB - scoreA;

        return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
      }
      return 0;
    });
  },

  /**
   * Calculate dynamic summary statistics for Resolution Verification Dashboard
   */
  async getVerificationStats(adminProfile, { district = 'all', village = 'all', departmentId = 'all' } = {}) {
    const isDemo = isDemoSession(adminProfile);
    let list = [];
    if (isFirebaseConfigured() && db) {
      try {
        const colRef = collection(db, 'complaints');
        const q = isDemo ? query(colRef, where('isDemo', '==', true)) : colRef;
        const snap = await getDocs(q);
        list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      } catch (err) {
        list = getLocalGrievances();
      }
    } else {
      list = getLocalGrievances();
    }

    list = list.filter((g) => matchesDemoRecord(g, isDemo));

    let deptList =
      adminProfile?.role === USER_ROLES.DEPARTMENT_ADMIN
        ? list.filter((g) => g.departmentId === adminProfile.departmentId)
        : list;

    if (adminProfile?.role === USER_ROLES.SUPER_ADMIN && departmentId && departmentId !== 'all') {
      deptList = deptList.filter((g) => g.departmentId === departmentId);
    }

    if (district && district !== 'all') {
      deptList = deptList.filter((g) => (g.district || g.location?.district)?.toLowerCase() === district.toLowerCase());
    }
    if (village && village !== 'all') {
      deptList = deptList.filter((g) => (g.village || g.location?.village)?.toLowerCase() === village.toLowerCase());
    }

    const pending = deptList.filter((g) =>
      [
        COMPLAINT_STATUS.RESOLUTION_SUBMITTED,
        COMPLAINT_STATUS.COMMUNITY_ACTION_SUBMITTED,
        COMPLAINT_STATUS.VERIFICATION,
      ].includes(g.status)
    );

    const highPriority = pending.filter(
      (g) => (g.priorityScore || 0) >= 70 || ['HIGH', 'CRITICAL'].includes(g.priorityLevel)
    );

    const highSlaRisk = pending.filter((g) => {
      const isHigh = g.aiSlaPrediction?.riskLevel === 'HIGH' || (typeof g.aiSlaPrediction?.breachProbability === 'number' && g.aiSlaPrediction.breachProbability >= 0.65);
      return isHigh;
    });

    const rework = deptList.filter(
      (g) => g.reworkRequired || (g.status === COMPLAINT_STATUS.IN_PROGRESS && Boolean(g.rejectionReason))
    );

    const verified = deptList.filter((g) => g.status === COMPLAINT_STATUS.VERIFIED_RESOLVED);

    const closed = deptList.filter((g) => g.status === COMPLAINT_STATUS.CLOSED || g.isArchived);

    return {
      pendingCount: pending.length,
      highPriorityCount: highPriority.length,
      highSlaRiskCount: highSlaRisk.length,
      reworkCount: rework.length,
      verifiedCount: verified.length,
      closedCount: closed.length,
      totalDepartmentComplaints: deptList.length,
    };
  },

  /**
   * Real-time listeners
   */
  subscribeToCitizenGrievances(citizenUid, callback) {
    if (!citizenUid) {
      callback([]);
      return () => {};
    }

    let active = true;
    let inFlight = false;

    const emitLocalFallback = () => {
      const isDemo = isDemoSession();
      const localList = getLocalGrievances().filter(
        (g) => g.citizenId === citizenUid && matchesDemoRecord(g, isDemo)
      );
      localList.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
      if (active) callback(localList);
    };

    const sync = async () => {
      if (!active || inFlight) return;
      inFlight = true;
      try {
        const list = await this.getCitizenGrievances(citizenUid);
        if (active) callback(list);
      } catch (err) {
        console.error('subscribeToCitizenGrievances sync error:', err);
        emitLocalFallback();
      } finally {
        inFlight = false;
      }
    };

    emitLocalFallback();
    sync();
    const interval = setInterval(sync, 5000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  },

  subscribeToDepartmentGrievances(departmentId, callback) {
    if (!departmentId) {
      callback([]);
      return () => {};
    }

    let active = true;
    let inFlight = false;

    const emitLocalFallback = () => {
      const isDemo = isDemoSession();
      const localList = getLocalGrievances().filter(
        (g) => (departmentId === 'all' || g.departmentId === departmentId) && matchesDemoRecord(g, isDemo)
      );
      localList.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
      if (active) callback(localList);
    };

    const sync = async () => {
      if (!active || inFlight) return;
      inFlight = true;
      try {
        const list = await this.getDepartmentGrievances(departmentId);
        if (active) callback(list);
      } catch (err) {
        console.error('subscribeToDepartmentGrievances sync error:', err);
        emitLocalFallback();
      } finally {
        inFlight = false;
      }
    };

    emitLocalFallback();
    sync();
    const interval = setInterval(sync, 5000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  },

  /**
   * Real-time listener for Actionable Master Issues assigned to an officer's department queue.
   * Only returns actionable Master Issues (!g.isDuplicate) to ensure officers are never flooded
   * with individual duplicate tasks.
   */
  subscribeToActionableDepartmentGrievances(departmentId, callback) {
    if (!departmentId) {
      callback([]);
      return () => {};
    }

    let active = true;
    let inFlight = false;

    const emitLocalFallback = () => {
      const isDemo = isDemoSession();
      const deptList = getLocalGrievances().filter(
        (g) =>
          (departmentId === 'all' || g.departmentId === departmentId) &&
          matchesDemoRecord(g, isDemo) &&
          !g.isDuplicate
      );
      deptList.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
      if (active) callback(deptList);
    };

    const sync = async () => {
      if (!active || inFlight) return;
      inFlight = true;
      try {
        const list = await this.getDepartmentGrievances(departmentId);
        if (active) callback(list.filter((g) => !g.isDuplicate));
      } catch (err) {
        console.error('subscribeToActionableDepartmentGrievances sync error:', err);
        emitLocalFallback();
      } finally {
        inFlight = false;
      }
    };

    emitLocalFallback();
    sync();
    const interval = setInterval(sync, 5000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  },

  /**
   * Feature 8: Saves an AI-assisted translation under translationMetadata
   * without mutating any original citizen fields (title, description, landmark, etc.).
   */
  async saveTranslation(grievanceId, targetLanguage, translationData, user) {
    if (!grievanceId || !targetLanguage || !translationData) {
      throw new Error('Invalid arguments for saveTranslation.');
    }

    const localList = getLocalGrievances();
    const index = localList.findIndex((g) => g.id === grievanceId || g.grievanceId === grievanceId);

    if (index === -1) {
      throw new Error(`Grievance #${grievanceId} not found.`);
    }

    const existing = localList[index];

    // Maintain separate translationMetadata structure
    const currentMeta = existing.translationMetadata || { translations: {} };
    const currentTranslations = { ...(currentMeta.translations || {}) };

    currentTranslations[targetLanguage] = {
      title: translationData.title || existing.title,
      description: translationData.description || existing.description,
      landmark: translationData.landmark !== undefined ? translationData.landmark : existing.landmark,
      sourceLanguage: translationData.sourceLanguage || existing.originalLanguage || 'unknown',
      targetLanguage,
      status: translationData.status || 'completed',
      provider: translationData.provider || 'ai-engine',
      model: translationData.model || 'default',
      translatedAt: translationData.translatedAt || new Date().toISOString(),
    };

    const updated = {
      ...existing,
      translationMetadata: {
        ...currentMeta,
        translations: currentTranslations,
        lastTranslatedAt: new Date().toISOString(),
      },
      updatedAt: new Date().toISOString(),
    };

    localList[index] = updated;
    saveLocalGrievances(localList);

    if (isFirebaseConfigured() && db) {
      try {
        const ref = doc(db, 'complaints', grievanceId);
        await updateDoc(ref, {
          translationMetadata: updated.translationMetadata,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        console.warn('Failed to persist translationMetadata to Firestore:', err);
      }
    }

    return updated;
  },

  /**
   * Retry uploading evidence attachments for a previously submitted complaint
   */
  async retryEvidenceUpload(grievanceId, citizenUser, files) {
    if (!citizenUser || !citizenUser.uid) {
      throw new Error('Authentication required to upload evidence.');
    }
    const grievance = await this.getGrievanceById(grievanceId);
    if (!grievance) {
      throw new Error(`Grievance #${grievanceId} not found.`);
    }
    if (grievance.citizenId !== citizenUser.uid && citizenUser.role !== USER_ROLES.SUPER_ADMIN) {
      throw new Error('Forbidden: You can only upload evidence to your own complaints.');
    }
    if (!files || files.length === 0) {
      throw new Error('No evidence files provided.');
    }

    const uploaded = await storageService.uploadEvidenceFiles(
      files,
      `complaints/${grievanceId}`,
      {
        visibility: grievance.visibility,
        isSensitive: grievance.isSensitive,
      }
    );

    const updatedMediaUrls = [...(grievance.mediaUrls || []), ...uploaded];
    const updates = {
      mediaUrls: updatedMediaUrls,
      evidenceStatus: 'ATTACHED',
      evidenceUploadError: null,
      updatedAt: new Date().toISOString(),
    };

    if (isFirebaseConfigured() && db) {
      await updateDoc(doc(db, 'complaints', grievanceId), {
        ...updates,
        updatedAt: serverTimestamp(),
      });
    }

    const localList = getLocalGrievances();
    const idx = localList.findIndex((g) => g.id === grievanceId || g.grievanceId === grievanceId);
    if (idx !== -1) {
      localList[idx] = { ...localList[idx], ...updates };
      saveLocalGrievances(localList);
    }

    return { ...grievance, ...updates };
  },

  /**
   * Update complaint visibility with secure evidence path sanitization.
   * When transitioning to PRIVATE or SENSITIVE, converts any stored
   * persistent download-token URLs to relative Storage paths to prevent bearer token leakage.
   */
  async updateGrievanceVisibility(grievanceId, userProfile, newVisibility) {
    if (!userProfile || !userProfile.uid) {
      throw new Error('Authentication required to modify grievance visibility.');
    }
    const grievance = await this.getGrievanceById(grievanceId);
    if (!grievance) {
      throw new Error(`Grievance #${grievanceId} not found.`);
    }

    const isOwner = userProfile.uid === grievance.citizenId;
    const isSuperAdmin = userProfile.role === USER_ROLES.SUPER_ADMIN;
    const isDeptAdmin =
      userProfile.role === USER_ROLES.DEPARTMENT_ADMIN && userProfile.departmentId === grievance.departmentId;

    if (!isOwner && !isSuperAdmin && !isDeptAdmin) {
      throw new Error('Access Denied: You do not have permission to modify this grievance visibility.');
    }

    const isSensitive = newVisibility === COMPLAINT_VISIBILITY.SENSITIVE;
    const isRestricted = newVisibility === COMPLAINT_VISIBILITY.PRIVATE || isSensitive;

    let sanitizedMediaUrls = Array.isArray(grievance.mediaUrls) ? [...grievance.mediaUrls] : [];
    if (isRestricted) {
      sanitizedMediaUrls = sanitizedMediaUrls.map((url) => storageService.extractStoragePath(url));
    }

    let sanitizedResolutionProof = grievance.resolutionProof ? { ...grievance.resolutionProof } : null;
    if (sanitizedResolutionProof && Array.isArray(sanitizedResolutionProof.afterMediaUrls) && isRestricted) {
      sanitizedResolutionProof.afterMediaUrls = sanitizedResolutionProof.afterMediaUrls.map((url) =>
        storageService.extractStoragePath(url)
      );
      sanitizedResolutionProof.evidenceVisibility = EVIDENCE_VISIBILITY.PRIVATE_EVIDENCE;
    }

    const updates = {
      visibility: newVisibility,
      isSensitive,
      mediaUrls: sanitizedMediaUrls,
      updatedAt: new Date().toISOString(),
    };
    if (sanitizedResolutionProof) {
      updates.resolutionProof = sanitizedResolutionProof;
    }

    if (isFirebaseConfigured() && db) {
      await updateDoc(doc(db, 'complaints', grievanceId), {
        ...updates,
        updatedAt: serverTimestamp(),
      });
    }

    const localList = getLocalGrievances();
    const idx = localList.findIndex((g) => g.id === grievanceId || g.grievanceId === grievanceId);
    if (idx !== -1) {
      localList[idx] = { ...localList[idx], ...updates };
      saveLocalGrievances(localList);
    }

    await auditLogService.logAction({
      actorUid: userProfile.uid,
      actorName: userProfile.displayName || 'Authorized User',
      actorRole: userProfile.role || USER_ROLES.CITIZEN,
      action: 'VISIBILITY_UPDATED',
      grievanceId,
      complaintNumber: grievanceId,
      departmentId: grievance.departmentId,
      previousStatus: grievance.status,
      newStatus: grievance.status,
      details: `Visibility transitioned to ${newVisibility} (isSensitive: ${isSensitive}). Evidence URLs sanitized.`,
    });

    return { ...grievance, ...updates };
  },

  /**
   * Admin Action: Reassign Grievance to another Officer
   */
  async reassignGrievance(grievanceId, newOfficerProfile, adminProfile) {
    if (!adminProfile || ![USER_ROLES.DEPARTMENT_ADMIN, USER_ROLES.SUPER_ADMIN].includes(adminProfile.role)) {
      throw new Error('Access Denied: Only Department Admins or Super Admin can reassign grievances.');
    }
    const grievance = await this.getGrievanceById(grievanceId);
    if (!grievance) {
      throw new Error(`Grievance #${grievanceId} not found.`);
    }
    if (adminProfile.role === USER_ROLES.DEPARTMENT_ADMIN && grievance.departmentId !== adminProfile.departmentId) {
      throw new Error('Access Denied: Cannot reassign complaints outside your department.');
    }

    const prevOfficerUid = grievance.assignedOfficerId;
    const timestamp = new Date().toISOString();

    if (isFirebaseConfigured() && db) {
      try {
        await updateDoc(doc(db, 'complaints', grievanceId), {
          assignedOfficerId: newOfficerProfile?.uid || null,
          assignedOfficerName: newOfficerProfile?.displayName || 'Assigned Officer',
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        console.error('Firestore reassignGrievance error:', err);
      }
    }

    const localList = getLocalGrievances();
    const updated = localList.map((g) => {
      if (g.id === grievanceId || g.grievanceId === grievanceId) {
        return {
          ...g,
          assignedOfficerId: newOfficerProfile?.uid || null,
          assignedOfficerName: newOfficerProfile?.displayName || 'Assigned Officer',
          updatedAt: timestamp,
        };
      }
      return g;
    });
    saveLocalGrievances(updated);

    try {
      await notificationService.notifyComplaintReassigned(grievance, prevOfficerUid, newOfficerProfile, adminProfile);
    } catch (notifErr) {
      console.warn('Failed to dispatch reassignment notification:', notifErr);
    }

    await auditLogService.logAction({
      grievanceId,
      complaintNumber: grievance.id || grievance.grievanceId || grievanceId,
      actorUid: adminProfile.uid,
      actorName: adminProfile.displayName || 'Admin Supervisor',
      actorRole: adminProfile.role,
      departmentId: grievance.departmentId,
      action: AUDIT_ACTIONS.OFFICER_ASSIGNED,
      previousStatus: grievance.status,
      newStatus: grievance.status,
      details: `Complaint reassigned to ${newOfficerProfile?.displayName || newOfficerProfile?.uid} by ${adminProfile.displayName || 'Admin'}.`,
    });

    return { ...grievance, assignedOfficerId: newOfficerProfile?.uid };
  },

  /**
   * Citizen Action: Submit official feedback on a formally CLOSED complaint.
   */
  async submitFeedback(complaintId, citizenProfile, responses) {
    const { feedbackService } = await import('../governance/feedbackService.js');
    return feedbackService.submitFeedback(complaintId, citizenProfile, responses);
  },

  /**
   * Retrieves official citizen feedback for a complaint with role authorization.
   */
  async getFeedback(complaintId, userProfile) {
    const { feedbackService } = await import('../governance/feedbackService.js');
    return feedbackService.getFeedbackByComplaintId(complaintId, userProfile);
  },

  /**
   * Adjust operational urgency with mandatory audit logging and reason.
   * Preserves original AI suggestion in aiUrgency.
   */
  async updateOperationalUrgency(grievanceId, newUrgency, reason, officerUser) {
    return this.overridePriorityInputs(grievanceId, { urgency: newUrgency, reason }, officerUser);
  },

  /**
   * Operational Priority Override: Allows authorized officers or admins to adjust
   * operational severity or urgency inputs with mandatory audit logging and reason.
   *
   * Crucially:
   * - Does NOT overwrite original AI predictions (aiSeverity, aiUrgency, aiSeverityPrediction, aiUrgencyPrediction)
   * - Recomputes multi-factor priority score with priorityEngine
   * - Appends an entry to grievance.overrideHistory
   * - Emits an AUDIT_ACTIONS.PRIORITY_OVERRIDDEN audit log
   */
  async overridePriorityInputs(grievanceId, { severity = null, urgency = null, reason = '' } = {}, officerUser) {
    if (!grievanceId || !officerUser) {
      throw new Error('Grievance ID and authorized user are required.');
    }
    const localList = getLocalGrievances();
    let updatedRecord = null;
    const timestamp = new Date().toISOString();

    const updated = localList.map((g) => {
      if (g.id === grievanceId || g.grievanceId === grievanceId) {
        const newSeverity = severity ? String(severity).toUpperCase() : g.severity;
        const newUrgency = urgency || g.urgency || g.aiUrgency || URGENCY_LEVELS.ROUTINE;

        const priorityResult = priorityEngine.calculatePriority({
          severity: newSeverity,
          urgency: newUrgency,
          categoryId: g.categoryId,
          supportCount: g.supportCount,
          followUpCount: g.followUpCount,
          createdAt: g.createdAt,
          resolutionSlaDue: g.resolutionSlaDue,
          resolutionSlaHours: g.resolutionSlaHours,
          slaBreachProbability: g.aiSlaPrediction?.breachProbability,
          escalationLevel: g.escalationLevel,
          isResolutionBreached: g.status === COMPLAINT_STATUS.ESCALATED,
        });

        updatedRecord = {
          ...g,
          severity: newSeverity,
          urgency: newUrgency,
          isSeverityOverridden: Boolean(g.aiSeverity && newSeverity !== g.aiSeverity),
          isUrgencyOverridden: Boolean(g.aiUrgency && newUrgency !== g.aiUrgency),
          priorityScore: priorityResult.priorityScore,
          priorityLevel: priorityResult.priorityLevel,
          priorityFactors: priorityResult.factors,
          overrideHistory: [
            ...(g.overrideHistory || []),
            {
              overriddenBy: officerUser.displayName || officerUser.email || officerUser.uid,
              overriddenByRole: officerUser.role,
              overriddenAt: timestamp,
              previousSeverity: g.severity,
              newSeverity,
              previousUrgency: g.urgency || g.aiUrgency || 'Routine',
              newUrgency,
              previousPriorityScore: g.priorityScore,
              newPriorityScore: priorityResult.priorityScore,
              reason: (reason || '').trim(),
            },
          ],
          updatedAt: timestamp,
        };
        return updatedRecord;
      }
      return g;
    });

    if (!updatedRecord) {
      throw new Error(`Grievance not found: ${grievanceId}`);
    }

    saveLocalGrievances(updated);

    await auditLogService.logAction({
      grievanceId,
      complaintNumber: updatedRecord.id || updatedRecord.grievanceId,
      actorUid: officerUser.uid || 'OFFICER',
      actorName: officerUser.displayName || 'Authorized Officer',
      actorRole: officerUser.role || USER_ROLES.OFFICER,
      departmentId: updatedRecord.departmentId,
      action: AUDIT_ACTIONS.PRIORITY_OVERRIDDEN,
      details: `Operational priority inputs adjusted: Severity=${updatedRecord.severity}, Urgency=${updatedRecord.urgency}. Recalculated Priority=${updatedRecord.priorityScore} (${updatedRecord.priorityLevel}). Reason: ${(reason || '').trim() || 'Operational adjustment'}`,
      metadata: {
        newSeverity: updatedRecord.severity,
        newUrgency: updatedRecord.urgency,
        newPriorityScore: updatedRecord.priorityScore,
        newPriorityLevel: updatedRecord.priorityLevel,
        reason: (reason || '').trim(),
      },
    });

    return updatedRecord;
  },
};
