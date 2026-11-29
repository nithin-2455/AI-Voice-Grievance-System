/**
 * @file masterDataService.js
 * @description Centralized Database-Driven Master Data & Configuration Service for NagarMitra AI.
 *
 * Manages:
 * 1. District and Village administrative hierarchy from Cloud Firestore with local cache & fallback.
 * 2. Department master records and assignment boundaries.
 * 3. Complaint category metadata mapped 1-to-1 with ML model classifiers.
 * 4. Dynamic SLA governance configurations and thresholds with Super Admin authorization.
 * 5. Idempotent seeding and migration routines preserving historical complaint records.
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
} from 'firebase/firestore';
import { db, isFirebaseConfigured } from './firebaseConfig.js';
import {
  CATEGORIES,
  SEVERITY_LEVELS,
  SEVERITY_MULTIPLIERS,
  DEFAULT_VERIFICATION_SLA_HOURS,
  USER_ROLES,
} from '../../models/schema.js';
import { DISTRICT_MASTER_DATA } from '../../models/locationMaster.js';

// In-Memory Caches for High-Performance Rendering & Fallback
let cachedDistricts = null;
const cachedVillagesByDistrict = new Map();
let cachedDepartments = null;
let cachedCategories = null;
let cachedSlaConfig = null;

const LOCAL_DEPARTMENT_OVERRIDES_KEY = 'civicpulse_department_overrides';
const localDepartmentOverridesMem = {};

function getLocalDepartmentOverrides() {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(LOCAL_DEPARTMENT_OVERRIDES_KEY);
      if (raw) {
        return { ...localDepartmentOverridesMem, ...JSON.parse(raw) };
      }
    }
  } catch {
    // Ignore storage read error
  }
  return { ...localDepartmentOverridesMem };
}

function saveLocalDepartmentOverride(departmentId, data) {
  localDepartmentOverridesMem[departmentId] = {
    ...(localDepartmentOverridesMem[departmentId] || {}),
    ...data,
  };
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const current = getLocalDepartmentOverrides();
      window.localStorage.setItem(LOCAL_DEPARTMENT_OVERRIDES_KEY, JSON.stringify(current));
    }
  } catch {
    // Ignore storage write error
  }
}

/**
 * Standardize text string to a deterministic alphanumeric slug
 */
export function slugify(text) {
  if (!text) return '';
  return String(text)
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, '')
    .replace(/[\s_-]+/g, '_')
    .replace(/^-+|-+$/g, '');
}

export const masterDataService = {
  // =========================================================================
  // 1. DISTRICT MASTER DATA
  // =========================================================================

  /**
   * Retrieves all administrative districts.
   * Checks local memory cache -> Cloud Firestore -> local verified fallback.
   * @param {Object} options - { forceRefresh: boolean }
   * @returns {Promise<Array<Object>>} List of district objects
   */
  async getDistricts({ forceRefresh = false } = {}) {
    if (cachedDistricts && !forceRefresh) {
      return cachedDistricts;
    }

    let districts = [];

    // Attempt to load from Cloud Firestore if configured
    if (isFirebaseConfigured() && db) {
      try {
        const snap = await getDocs(collection(db, 'districts'));
        if (!snap.empty) {
          districts = snap.docs.map((d) => ({
            id: d.id,
            ...d.data(),
          })).filter((d) => d.status !== 'INACTIVE');
        }
      } catch (err) {
        console.warn('[MasterDataService] Firestore getDistricts notice (using verified fallback):', err.message);
      }
    }

    // Fallback: Populate from verified DISTRICT_MASTER_DATA (Tamil Nadu 7 districts)
    if (districts.length === 0) {
      districts = Object.values(DISTRICT_MASTER_DATA).map((dist) => ({
        id: dist.id,
        name: dist.name,
        state: dist.state || 'Tamil Nadu',
        centerLat: dist.centerLat,
        centerLng: dist.centerLng,
        status: 'ACTIVE',
        villageCount: dist.villages ? dist.villages.length : 0,
      }));
    }

    cachedDistricts = districts;
    return districts;
  },

  /**
   * Returns list of district name strings for simple dropdown inputs
   * @returns {Promise<Array<string>>}
   */
  async getDistrictNames({ forceRefresh = false } = {}) {
    const districts = await this.getDistricts({ forceRefresh });
    return districts.map((d) => d.name);
  },

  // =========================================================================
  // 2. VILLAGE MASTER DATA
  // =========================================================================

  /**
   * Retrieves all villages for a specified district name or ID.
   * @param {string} districtNameOrId
   * @param {Object} options - { forceRefresh: boolean }
   * @returns {Promise<Array<Object>>} List of village objects
   */
  async getVillagesForDistrict(districtNameOrId, { forceRefresh = false } = {}) {
    if (!districtNameOrId || typeof districtNameOrId !== 'string') return [];

    const normKey = districtNameOrId.trim().toLowerCase();
    if (cachedVillagesByDistrict.has(normKey) && !forceRefresh) {
      return cachedVillagesByDistrict.get(normKey);
    }

    let villages = [];

    // Attempt Firestore retrieval
    if (isFirebaseConfigured() && db) {
      try {
        const q = query(
          collection(db, 'villages'),
          where('districtKey', '==', normKey)
        );
        const snap = await getDocs(q);
        if (!snap.empty) {
          villages = snap.docs.map((d) => ({
            id: d.id,
            ...d.data(),
          })).filter((v) => v.status !== 'INACTIVE');
        }
      } catch (err) {
        console.warn('[MasterDataService] Firestore getVillages notice (using verified fallback):', err.message);
      }
    }

    // Fallback: Match against verified local DISTRICT_MASTER_DATA
    if (villages.length === 0) {
      const matchKey = Object.keys(DISTRICT_MASTER_DATA).find(
        (k) => k.toLowerCase() === normKey || DISTRICT_MASTER_DATA[k].id.toLowerCase() === normKey
      );

      if (matchKey && DISTRICT_MASTER_DATA[matchKey]?.villages) {
        villages = DISTRICT_MASTER_DATA[matchKey].villages.map((v) => ({
          id: `${DISTRICT_MASTER_DATA[matchKey].id}_${slugify(v.name)}`,
          name: v.name,
          districtId: DISTRICT_MASTER_DATA[matchKey].id,
          districtName: DISTRICT_MASTER_DATA[matchKey].name,
          districtKey: normKey,
          lat: v.lat,
          lng: v.lng,
          zone: v.zone || 'Administrative Division',
          status: 'ACTIVE',
        }));
      }
    }

    cachedVillagesByDistrict.set(normKey, villages);
    return villages;
  },

  /**
   * Returns array of village name strings for a district
   * @param {string} districtNameOrId
   * @returns {Promise<Array<string>>}
   */
  async getVillageNamesForDistrict(districtNameOrId) {
    const villages = await this.getVillagesForDistrict(districtNameOrId);
    return villages.map((v) => v.name);
  },

  /**
   * Verifies if a given district and village pair is valid
   * @param {string} district
   * @param {string} village
   * @returns {Promise<boolean>}
   */
  async isValidDistrictVillage(district, village) {
    if (!district || !village) return false;
    const villages = await this.getVillagesForDistrict(district);
    return villages.some(
      (v) => v.name.toLowerCase().trim() === village.toLowerCase().trim()
    );
  },

  /**
   * GPS Nearest Administrative Village & District Finder
   * Uses Haversine distance formula with loaded master data.
   * @param {number} lat
   * @param {number} lng
   * @returns {Promise<Object|null>}
   */
  async detectLocationFromGPS(lat, lng) {
    if (lat == null || lng == null) return null;
    const latNum = Number(lat);
    const lngNum = Number(lng);
    if (isNaN(latNum) || isNaN(lngNum)) return null;

    const districts = await this.getDistricts();
    let minDistance = Infinity;
    let detectedDistrict = null;
    let detectedVillage = null;

    const R = 6371000.0;
    const rad = Math.PI / 180.0;

    for (const dist of districts) {
      const villages = await this.getVillagesForDistrict(dist.name);
      for (const v of villages) {
        if (v.lat == null || v.lng == null) continue;
        const dLat = (v.lat - latNum) * rad;
        const dLng = (v.lng - lngNum) * rad;
        const a =
          Math.sin(dLat / 2) * Math.sin(dLat / 2) +
          Math.cos(latNum * rad) * Math.cos(v.lat * rad) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
        const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
        const distMeters = R * c;

        if (distMeters < minDistance) {
          minDistance = distMeters;
          detectedDistrict = dist.name;
          detectedVillage = v.name;
        }
      }
    }

    // Within 50km threshold
    if (detectedDistrict && minDistance <= 50000) {
      return {
        district: detectedDistrict,
        village: detectedVillage,
        distanceMeters: Math.round(minDistance),
        matched: true,
      };
    }

    return {
      district: null,
      village: null,
      distanceMeters: Math.round(minDistance),
      matched: false,
    };
  },

  // =========================================================================
  // 3. DEPARTMENT MASTER DATA
  // =========================================================================

  /**
   * Retrieves all active municipal departments.
   * @param {Object} options - { forceRefresh: boolean }
   * @returns {Promise<Array<Object>>}
   */
  async getDepartments({ forceRefresh = false } = {}) {
    if (cachedDepartments && !forceRefresh) {
      return cachedDepartments;
    }

    let departments = [];

    if (isFirebaseConfigured() && db) {
      try {
        const snap = await getDocs(collection(db, 'departments'));
        if (!snap.empty) {
          departments = snap.docs.map((d) => ({
            id: d.id,
            departmentId: d.id,
            ...d.data(),
          })).filter((dept) => dept.status !== 'INACTIVE');
        }
      } catch (err) {
        console.warn('[MasterDataService] Firestore getDepartments notice:', err.message);
      }
    }

    // Fallback: Populate from canonical CATEGORIES in schema.js
    if (departments.length === 0) {
      const localOverrides = getLocalDepartmentOverrides();
      departments = Object.values(CATEGORIES).map((cat) => ({
        id: cat.id,
        departmentId: cat.id,
        name: cat.departmentName,
        code: cat.departmentCode,
        status: 'ACTIVE',
        defaultResponseHours: cat.defaultResponseHours,
        defaultResolutionHours: cat.defaultResolutionHours,
        baseRiskScore: cat.baseRiskScore,
        ...(localOverrides[cat.id] || {}),
      }));
    }

    cachedDepartments = departments;
    return departments;
  },

  /**
   * Updates department configuration.
   * Restricted strictly to Super Administrators.
   * @param {Object} adminProfile - Authenticated user profile
   * @param {string} departmentId - Department identifier
   * @param {Object} updates - Fields to update
   */
  async updateDepartment(adminProfile, departmentId, updates = {}) {
    if (!adminProfile || adminProfile.role !== USER_ROLES.SUPER_ADMIN) {
      throw new Error('Access Denied: Only Super Administrators can modify department master data.');
    }
    if (!departmentId) {
      throw new Error('Validation Error: Department ID is required.');
    }

    const payload = {
      ...updates,
      updatedAt: new Date().toISOString(),
      updatedBy: adminProfile.uid || adminProfile.email,
    };

    if (isFirebaseConfigured() && db) {
      const ref = doc(db, 'departments', departmentId);
      await setDoc(ref, payload, { merge: true });
    } else {
      saveLocalDepartmentOverride(departmentId, payload);
    }

    // Invalidate department cache
    cachedDepartments = null;
    return { success: true, departmentId, ...payload };
  },

  // =========================================================================
  // 4. COMPLAINT CATEGORY MASTER DATA
  // =========================================================================

  /**
   * Retrieves all complaint categories.
   * Compatible with ML classification model outputs.
   * @returns {Promise<Array<Object>>}
   */
  async getCategories({ forceRefresh = false } = {}) {
    if (cachedCategories && !forceRefresh) {
      return cachedCategories;
    }

    let categories = [];

    if (isFirebaseConfigured() && db) {
      try {
        const snap = await getDocs(collection(db, 'categories'));
        if (!snap.empty) {
          categories = snap.docs.map((d) => ({
            id: d.id,
            ...d.data(),
          })).filter((cat) => cat.status !== 'INACTIVE');
        }
      } catch (err) {
        console.warn('[MasterDataService] Firestore getCategories notice:', err.message);
      }
    }

    // Fallback: Populate from canonical CATEGORIES in schema.js
    if (categories.length === 0) {
      categories = Object.values(CATEGORIES).map((cat) => ({
        id: cat.id,
        name: cat.name,
        departmentCode: cat.departmentCode,
        departmentName: cat.departmentName,
        departmentId: cat.id === 'streetlights' ? 'electricity' : cat.id,
        defaultResponseHours: cat.defaultResponseHours,
        defaultResolutionHours: cat.defaultResolutionHours,
        baseRiskScore: cat.baseRiskScore,
        status: 'ACTIVE',
      }));
    }

    cachedCategories = categories;
    return categories;
  },

  /**
   * Updates complaint category configuration.
   * Restricted strictly to Super Administrators.
   */
  async updateCategory(adminProfile, categoryId, updates = {}) {
    if (!adminProfile || adminProfile.role !== USER_ROLES.SUPER_ADMIN) {
      throw new Error('Access Denied: Only Super Administrators can modify category master data.');
    }
    if (!categoryId) {
      throw new Error('Validation Error: Category ID is required.');
    }

    const payload = {
      ...updates,
      updatedAt: new Date().toISOString(),
      updatedBy: adminProfile.uid || adminProfile.email,
    };

    if (isFirebaseConfigured() && db) {
      const ref = doc(db, 'categories', categoryId);
      await setDoc(ref, payload, { merge: true });
    }

    cachedCategories = null;
    return { success: true, categoryId, ...payload };
  },

  // =========================================================================
  // 5. DYNAMIC SLA CONFIGURATION
  // =========================================================================

  /**
   * Retrieves active SLA rules matrix for all categories.
   * Checks Firestore `/system_config/sla_rules` -> local schema defaults.
   */
  async getSLAConfigurations({ forceRefresh = false } = {}) {
    if (cachedSlaConfig && !forceRefresh) {
      return cachedSlaConfig;
    }

    let slaRules = null;

    if (isFirebaseConfigured() && db) {
      try {
        const ref = doc(db, 'system_config', 'sla_rules');
        const snap = await getDoc(ref);
        if (snap.exists()) {
          slaRules = snap.data();
        }
      } catch (err) {
        console.warn('[MasterDataService] Firestore getSLAConfig notice:', err.message);
      }
    }

    // Fallback: Build default SLA rule matrix from canonical CATEGORIES
    if (!slaRules || !slaRules.categories) {
      const defaultCatRules = {};
      Object.values(CATEGORIES).forEach((cat) => {
        defaultCatRules[cat.id] = {
          categoryId: cat.id,
          categoryName: cat.name,
          departmentCode: cat.departmentCode,
          responseHours: cat.defaultResponseHours,
          resolutionHours: cat.defaultResolutionHours,
          verificationHours: DEFAULT_VERIFICATION_SLA_HOURS,
          baseRiskScore: cat.baseRiskScore,
        };
      });

      slaRules = {
        categories: defaultCatRules,
        severityMultipliers: SEVERITY_MULTIPLIERS,
        defaultVerificationHours: DEFAULT_VERIFICATION_SLA_HOURS,
        version: '1.0.0',
        lastUpdated: new Date().toISOString(),
      };
    }

    cachedSlaConfig = slaRules;
    return slaRules;
  },

  /**
   * Updates SLA configuration for a specific category.
   * Validates duration boundaries and enforces Super Admin authorization.
   * @param {Object} adminProfile - Authenticated user profile
   * @param {string} categoryId - Target category
   * @param {Object} config - { responseHours, resolutionHours, verificationHours }
   */
  async updateCategorySLA(adminProfile, categoryId, { responseHours, resolutionHours, verificationHours } = {}) {
    if (!adminProfile || adminProfile.role !== USER_ROLES.SUPER_ADMIN) {
      throw new Error('Access Denied: Only Super Administrators can modify SLA governance settings.');
    }

    const currentConfig = await this.getSLAConfigurations();
    const existing = currentConfig.categories[categoryId] || {};

    // Validate boundaries
    const newResponse = responseHours != null ? Number(responseHours) : existing.responseHours;
    const newResolution = resolutionHours != null ? Number(resolutionHours) : existing.resolutionHours;
    const newVerification = verificationHours != null ? Number(verificationHours) : existing.verificationHours;

    if (isNaN(newResponse) || newResponse < 1) {
      throw new Error('Validation Error: Response SLA duration must be at least 1 hour.');
    }
    if (isNaN(newResolution) || newResolution < 2) {
      throw new Error('Validation Error: Resolution SLA duration must be at least 2 hours.');
    }
    if (isNaN(newVerification) || newVerification < 1) {
      throw new Error('Validation Error: Verification SLA duration must be at least 1 hour.');
    }

    const updatedCategory = {
      ...existing,
      categoryId,
      responseHours: newResponse,
      resolutionHours: newResolution,
      verificationHours: newVerification,
      updatedAt: new Date().toISOString(),
      updatedBy: adminProfile.uid || adminProfile.email,
    };

    currentConfig.categories[categoryId] = updatedCategory;
    currentConfig.lastUpdated = new Date().toISOString();

    if (isFirebaseConfigured() && db) {
      const ref = doc(db, 'system_config', 'sla_rules');
      await setDoc(ref, currentConfig, { merge: true });
    }

    cachedSlaConfig = currentConfig;
    return { success: true, categoryId, updatedCategory };
  },

  /**
   * Calculates SLA durations and due dates for new grievance intake.
   * Preserves lifecycle rule: Resolution SLA continues until marked VERIFIED_RESOLVED.
   * @param {string} categoryId
   * @param {string} severity
   * @param {Date} intakeTime
   */
  async calculateSLA(categoryId, severity = SEVERITY_LEVELS.MEDIUM, intakeTime = new Date()) {
    const slaConfig = await this.getSLAConfigurations();
    const normCategory = (categoryId || 'other').toLowerCase();
    const catConfig = slaConfig.categories[normCategory] || slaConfig.categories.other;

    const multiplier = slaConfig.severityMultipliers[severity] || 1.0;
    const responseSlaHours = Math.max(1, Math.round(catConfig.responseHours * multiplier));
    const resolutionSlaHours = Math.max(2, Math.round(catConfig.resolutionHours * multiplier));
    const verificationSlaHours = catConfig.verificationHours || DEFAULT_VERIFICATION_SLA_HOURS;

    const intakeMillis = intakeTime.getTime();
    const responseSlaDue = new Date(intakeMillis + responseSlaHours * 3600 * 1000).toISOString();
    const resolutionSlaDue = new Date(intakeMillis + resolutionSlaHours * 3600 * 1000).toISOString();

    return {
      departmentCode: catConfig.departmentCode,
      responseSlaHours,
      resolutionSlaHours,
      verificationSlaHours,
      responseSlaDue,
      resolutionSlaDue,
      verificationSlaDue: null,
    };
  },

  // =========================================================================
  // 6. IDEMPOTENT MIGRATION / SEED UTILITY
  // =========================================================================

  /**
   * Idempotently seeds verified master data into Cloud Firestore.
   * Uses deterministic document IDs to prevent duplicates.
   * Never overwrites existing grievances or historical timestamps.
   * @returns {Promise<Object>} Summary of seeded collections
   */
  async seedMasterData() {
    if (!isFirebaseConfigured() || !db) {
      return {
        success: true,
        mode: 'LOCAL_FALLBACK_ACTIVE',
        message: 'Firebase is running in local prototype mode; master data served from verified memory stores.',
        districtsCount: Object.keys(DISTRICT_MASTER_DATA).length,
        villagesCount: Object.values(DISTRICT_MASTER_DATA).reduce((acc, d) => acc + d.villages.length, 0),
        departmentsCount: Object.keys(CATEGORIES).length,
        categoriesCount: Object.keys(CATEGORIES).length,
      };
    }

    let districtsSeeded = 0;
    let villagesSeeded = 0;
    let departmentsSeeded = 0;
    let categoriesSeeded = 0;

    // 1. Seed Districts
    for (const [distName, dist] of Object.entries(DISTRICT_MASTER_DATA)) {
      const distId = dist.id;
      const distRef = doc(db, 'districts', distId);
      await setDoc(
        distRef,
        {
          id: distId,
          name: dist.name,
          state: dist.state || 'Tamil Nadu',
          centerLat: dist.centerLat,
          centerLng: dist.centerLng,
          status: 'ACTIVE',
          villageCount: dist.villages ? dist.villages.length : 0,
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      );
      districtsSeeded++;

      // 2. Seed Villages under the District with deterministic composite IDs
      for (const v of dist.villages) {
        const villageId = `${distId}_${slugify(v.name)}`;
        const villageRef = doc(db, 'villages', villageId);
        await setDoc(
          villageRef,
          {
            id: villageId,
            name: v.name,
            districtId: distId,
            districtName: dist.name,
            districtKey: dist.name.toLowerCase().trim(),
            lat: v.lat,
            lng: v.lng,
            zone: v.zone || 'Administrative Division',
            status: 'ACTIVE',
            updatedAt: new Date().toISOString(),
          },
          { merge: true }
        );
        villagesSeeded++;
      }
    }

    // 3. Seed Departments
    for (const cat of Object.values(CATEGORIES)) {
      const deptRef = doc(db, 'departments', cat.id);
      await setDoc(
        deptRef,
        {
          id: cat.id,
          name: cat.departmentName,
          code: cat.departmentCode,
          status: 'ACTIVE',
          defaultResponseHours: cat.defaultResponseHours,
          defaultResolutionHours: cat.defaultResolutionHours,
          baseRiskScore: cat.baseRiskScore,
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      );
      departmentsSeeded++;
    }

    // 4. Seed Categories
    for (const cat of Object.values(CATEGORIES)) {
      const catRef = doc(db, 'categories', cat.id);
      await setDoc(
        catRef,
        {
          id: cat.id,
          name: cat.name,
          departmentCode: cat.departmentCode,
          departmentName: cat.departmentName,
          departmentId: cat.id === 'streetlights' ? 'electricity' : cat.id,
          defaultResponseHours: cat.defaultResponseHours,
          defaultResolutionHours: cat.defaultResolutionHours,
          baseRiskScore: cat.baseRiskScore,
          status: 'ACTIVE',
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      );
      categoriesSeeded++;
    }

    // 5. Seed Default SLA Rules
    const slaRef = doc(db, 'system_config', 'sla_rules');
    const defaultCatRules = {};
    Object.values(CATEGORIES).forEach((cat) => {
      defaultCatRules[cat.id] = {
        categoryId: cat.id,
        categoryName: cat.name,
        departmentCode: cat.departmentCode,
        responseHours: cat.defaultResponseHours,
        resolutionHours: cat.defaultResolutionHours,
        verificationHours: DEFAULT_VERIFICATION_SLA_HOURS,
        baseRiskScore: cat.baseRiskScore,
      };
    });

    await setDoc(
      slaRef,
      {
        categories: defaultCatRules,
        severityMultipliers: SEVERITY_MULTIPLIERS,
        defaultVerificationHours: DEFAULT_VERIFICATION_SLA_HOURS,
        version: '1.0.0',
        lastUpdated: new Date().toISOString(),
      },
      { merge: true }
    );

    // Clear caches
    cachedDistricts = null;
    cachedVillagesByDistrict.clear();
    cachedDepartments = null;
    cachedCategories = null;
    cachedSlaConfig = null;

    return {
      success: true,
      districtsSeeded,
      villagesSeeded,
      departmentsSeeded,
      categoriesSeeded,
      slaConfigured: true,
      timestamp: new Date().toISOString(),
    };
  },

  /**
   * Invalidate all in-memory caches
   */
  clearCache() {
    cachedDistricts = null;
    cachedVillagesByDistrict.clear();
    cachedDepartments = null;
    cachedCategories = null;
    cachedSlaConfig = null;
  },
};
