/**
 * @file systemAdminService.js
 * @description Production System Administration & Data Governance Service.
 * Implements administrative data aggregation, department metrics, sanitized user management,
 * system configuration inspection, and strict integrity/schema validation guards.
 */

import { collection, getDocs } from 'firebase/firestore';
import { auth, db, isFirebaseConfigured } from './firebaseConfig.js';
import { getApiUrl } from '../../config/apiConfig.js';
import { grievanceService } from './grievanceService.js';
import { masterDataService } from './masterDataService.js';
import { auditLogService } from './auditLogService.js';
import { INITIAL_PROVISIONED_ACCOUNTS } from './authService.js';
import {
  CATEGORIES,
  USER_ROLES,
  COMPLAINT_STATUS,
  SEVERITY_LEVELS,
  ESCALATION_LEVELS,
  SLA_WARNING_THRESHOLDS,
  EXTENSION_LIMITS,
  AUDIT_ACTIONS,
} from '../../models/schema.js';

const LOCAL_USERS_KEY = 'civicpulse_users_directory';
const memoryUsersDirectory = {};

function getUsersStorage() {
  if (typeof localStorage !== 'undefined') return localStorage;
  if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
  return null;
}

/**
 * Retrieve raw user directory from local storage or provisioned seed
 */
function getRawLocalUsers() {
  try {
    const storage = getUsersStorage();
    const raw = storage ? storage.getItem(LOCAL_USERS_KEY) : null;
    if (raw) {
      const parsed = JSON.parse(raw);
      for (const [key, acc] of Object.entries(INITIAL_PROVISIONED_ACCOUNTS)) {
        if (!parsed[key]) {
          parsed[key] = acc;
        }
      }
      return parsed;
    }
    return { ...INITIAL_PROVISIONED_ACCOUNTS, ...memoryUsersDirectory };
  } catch {
    return { ...INITIAL_PROVISIONED_ACCOUNTS, ...memoryUsersDirectory };
  }
}

function saveRawLocalUsers(usersMap) {
  Object.assign(memoryUsersDirectory, usersMap);
  try {
    const storage = getUsersStorage();
    if (storage) {
      storage.setItem(LOCAL_USERS_KEY, JSON.stringify(usersMap));
    }
  } catch {
    // Ignore storage write error
  }
}

export const systemAdminService = {
  /**
   * Fetch municipal departments with real aggregate metrics
   * @param {Object} adminProfile - Authenticated administrator profile
   * @returns {Promise<Array>} List of department objects with live stats
   */
  async getDepartments(adminProfile) {
    if (
      !adminProfile ||
      ![USER_ROLES.DEPARTMENT_ADMIN, USER_ROLES.SUPER_ADMIN].includes(adminProfile.role)
    ) {
      throw new Error('Access Denied: Department management is restricted to authorized administrators.');
    }

    // 1. Fetch grievances to calculate real department stats
    const isDeptAdmin = adminProfile.role === USER_ROLES.DEPARTMENT_ADMIN;
    const targetDept = isDeptAdmin ? adminProfile.departmentId : 'all';

    const grievances = await grievanceService.getDepartmentGrievances(targetDept);
    const users = await this.getUsers(adminProfile);

    // 2. Determine department list scope from dynamic master data
    const allDepartments = await masterDataService.getDepartments();
    const visibleDepartments = isDeptAdmin
      ? allDepartments.filter((dept) => dept.id === adminProfile.departmentId)
      : allDepartments;

    return visibleDepartments.map((dept) => {
      const deptGrievances = grievances.filter((g) => g.departmentId === dept.id);
      const totalGrievances = deptGrievances.length;

      const resolvedCount = deptGrievances.filter((g) =>
        [COMPLAINT_STATUS.VERIFIED_RESOLVED, COMPLAINT_STATUS.CLOSED].includes(g.status)
      ).length;

      const resolutionRate =
        totalGrievances > 0 ? Number(((resolvedCount / totalGrievances) * 100).toFixed(1)) : 0;

      // Count officers and admins assigned to this department
      const deptOfficers = users.filter(
        (u) => u.role === USER_ROLES.OFFICER && u.departmentId === dept.id
      ).length;

      const deptAdmins = users.filter(
        (u) => u.role === USER_ROLES.DEPARTMENT_ADMIN && u.departmentId === dept.id
      ).length;

      return {
        id: dept.id,
        departmentId: dept.id,
        name: dept.name,
        code: dept.code,
        status: dept.status || 'ACTIVE',
        grievanceCount: totalGrievances,
        resolvedCount,
        resolutionRate,
        officerCount: deptOfficers,
        adminCount: deptAdmins,
        defaultResponseHours: dept.defaultResponseHours,
        defaultResolutionHours: dept.defaultResolutionHours,
        baseRiskScore: dept.baseRiskScore,
      };
    });
  },

  /**
   * Fetch sanitized user directory with strict department isolation.
   * CRITICAL: Never exposes passwords or sensitive credentials.
   * @param {Object} adminProfile - Authenticated administrator profile
   * @param {Object} filters - { role, departmentId, searchTerm }
   * @returns {Promise<Array>} List of sanitized user records
   */
  async getUsers(adminProfile, filters = {}) {
    if (
      !adminProfile ||
      ![USER_ROLES.DEPARTMENT_ADMIN, USER_ROLES.SUPER_ADMIN].includes(adminProfile.role)
    ) {
      throw new Error('Access Denied: User directory access is restricted to authorized administrators.');
    }

    const { role = 'all', departmentId = 'all', searchTerm = '' } = filters;
    const isDeptAdmin = adminProfile.role === USER_ROLES.DEPARTMENT_ADMIN;

    // Security Rule: Department Admin is strictly isolated to their own department
    if (isDeptAdmin && departmentId !== 'all' && departmentId !== adminProfile.departmentId) {
      throw new Error(
        `Access Denied: Department Admin for (${adminProfile.departmentId.toUpperCase()}) cannot view users of another department.`
      );
    }

    // Demo accounts cannot query or view production user profiles
    if (adminProfile.isDemo === true) {
      return [];
    }

    let allUsers = [];

    if (isFirebaseConfigured() && db) {
      try {
        const snap = await getDocs(collection(db, 'users'));
        allUsers = snap.docs.map((d) => {
          const data = d.data();
          const { password: _, ...clean } = data;
          return { uid: d.id, ...clean };
        });
      } catch (err) {
        console.error('Firestore getUsers error, falling back to local:', err);
      }
    }

    if (allUsers.length === 0) {
      const rawLocal = getRawLocalUsers();
      allUsers = Object.values(rawLocal).map((user) => {
        const { password: _, ...clean } = user;
        return clean;
      });
    }

    // Apply Department Isolation
    if (isDeptAdmin) {
      allUsers = allUsers.filter((u) => u.departmentId === adminProfile.departmentId);
    } else if (departmentId !== 'all') {
      allUsers = allUsers.filter((u) => u.departmentId === departmentId);
    }

    // Apply Role Filter
    if (role !== 'all') {
      allUsers = allUsers.filter((u) => u.role === role);
    }

    // Apply Search Term Filter
    if (searchTerm.trim()) {
      const term = searchTerm.trim().toLowerCase();
      allUsers = allUsers.filter(
        (u) =>
          (u.displayName && u.displayName.toLowerCase().includes(term)) ||
          (u.email && u.email.toLowerCase().includes(term)) ||
          (u.role && u.role.toLowerCase().includes(term)) ||
          (u.departmentId && u.departmentId.toLowerCase().includes(term))
      );
    }

    return allUsers;
  },

  /**
   * Create a Department Admin (Super Admin only) or Department Officer (Super Admin or same-dept Admin).
   * In live Firebase mode, delegates to backend Admin SDK (/api/admin/users) so passwords are never stored in Firestore.
   * In prototype/offline mode, updates the local user directory without exposing passwords in returned records.
   */
  async createManagedAccount(adminProfile, { email, password, displayName, role, departmentId }) {
    if (
      !adminProfile ||
      ![USER_ROLES.DEPARTMENT_ADMIN, USER_ROLES.SUPER_ADMIN].includes(adminProfile.role)
    ) {
      throw new Error('Access Denied: Only authorized administrators can provision department accounts.');
    }

    const cleanEmail = (email || '').trim().toLowerCase();
    const cleanName = (displayName || '').trim();
    const cleanRole = (role || '').trim();
    const cleanDept = (departmentId || '').trim().toLowerCase();

    if (!cleanEmail || !cleanEmail.includes('@')) {
      throw new Error('Validation Error: A valid unique email address is required.');
    }
    if (!cleanName) {
      throw new Error('Validation Error: Full name is required.');
    }
    if (!password || password.length < 6) {
      throw new Error('Validation Error: Password must be at least 6 characters long.');
    }

    if (adminProfile.role === USER_ROLES.DEPARTMENT_ADMIN) {
      if (cleanRole !== USER_ROLES.OFFICER) {
        throw new Error(
          'Access Denied: Department Administrators can only create Officer accounts for their own department.'
        );
      }
      if (!adminProfile.departmentId || cleanDept !== adminProfile.departmentId) {
        throw new Error(
          `Access Denied: Department Admin for (${(adminProfile.departmentId || '').toUpperCase()}) cannot create accounts for another department.`
        );
      }
    } else if (adminProfile.role === USER_ROLES.SUPER_ADMIN) {
      if (![USER_ROLES.DEPARTMENT_ADMIN, USER_ROLES.OFFICER].includes(cleanRole)) {
        throw new Error(
          'Validation Error: Super Admin can provision Department Admin or Department Officer accounts.'
        );
      }
    }

    this.validateDepartment(cleanDept);

    if (isFirebaseConfigured() && auth?.currentUser && typeof fetch !== 'undefined') {
      const idToken = await auth.currentUser.getIdToken();
      const res = await fetch(getApiUrl('/api/admin/users'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          email: cleanEmail,
          password,
          displayName: cleanName,
          role: cleanRole,
          departmentId: cleanDept,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data.error || data.message || `Account provisioning failed (${res.status}).`);
      }

      auditLogService.logAction({
        action: AUDIT_ACTIONS.CONFIG_UPDATED || 'USER_PROVISIONED',
        actorUid: adminProfile.uid,
        actorName: adminProfile.displayName,
        actorRole: adminProfile.role,
        departmentId: cleanDept,
        details: `Provisioned ${cleanRole} account (${cleanEmail}) for department ${cleanDept}.`,
        metadata: { targetEmail: cleanEmail, targetRole: cleanRole, departmentId: cleanDept },
      }).catch(console.error);

      return data.user;
    }

    // Local prototype / offline fallback directory
    const rawLocal = { ...getRawLocalUsers() };
    const existing = Object.values(rawLocal).find(
      (u) => (u.email || '').toLowerCase() === cleanEmail
    );
    if (existing) {
      throw new Error('An account with this email address already exists.');
    }

    const uid = `usr-${cleanRole}-${cleanDept}-${Date.now()}`;
    const createdAt = new Date().toISOString();
    const record = {
      uid,
      email: cleanEmail,
      password,
      displayName: cleanName,
      role: cleanRole,
      departmentId: cleanDept,
      accountStatus: 'active',
      createdAt,
      createdBy: adminProfile.uid || adminProfile.email,
    };

    rawLocal[cleanEmail] = record;
    saveRawLocalUsers(rawLocal);

    auditLogService.logAction({
      action: AUDIT_ACTIONS.CONFIG_UPDATED || 'USER_PROVISIONED',
      actorUid: adminProfile.uid,
      actorName: adminProfile.displayName,
      actorRole: adminProfile.role,
      departmentId: cleanDept,
      details: `Provisioned ${cleanRole} account (${cleanEmail}) for department ${cleanDept}.`,
      metadata: { targetEmail: cleanEmail, targetRole: cleanRole, departmentId: cleanDept },
    }).catch(console.error);

    const { password: _, ...safeProfile } = record;
    return safeProfile;
  },

  /**
   * Approve / activate or suspend a managed department account.
   * Department Admins can only manage Officer accounts in their own department.
   */
  async updateAccountStatus(adminProfile, targetUser, nextStatus) {
    if (
      !adminProfile ||
      ![USER_ROLES.DEPARTMENT_ADMIN, USER_ROLES.SUPER_ADMIN].includes(adminProfile.role)
    ) {
      throw new Error('Access Denied: Only authorized administrators can update account status.');
    }
    if (!targetUser || !targetUser.uid) {
      throw new Error('Validation Error: Target user is required.');
    }
    if (!['active', 'suspended'].includes(nextStatus)) {
      throw new Error("Validation Error: Account status must be 'active' or 'suspended'.");
    }
    if (targetUser.uid === adminProfile.uid) {
      throw new Error('Validation Error: You cannot change your own account status.');
    }

    if (adminProfile.role === USER_ROLES.DEPARTMENT_ADMIN) {
      if (
        targetUser.role !== USER_ROLES.OFFICER ||
        targetUser.departmentId !== adminProfile.departmentId
      ) {
        throw new Error(
          'Access Denied: Department Administrators can only manage Officer accounts in their own department.'
        );
      }
    } else if (targetUser.role === USER_ROLES.SUPER_ADMIN) {
      throw new Error('Access Denied: Super Admin account status cannot be modified here.');
    }

    if (isFirebaseConfigured() && auth?.currentUser && typeof fetch !== 'undefined') {
      const idToken = await auth.currentUser.getIdToken();
      const res = await fetch(getApiUrl(`/api/admin/users/${encodeURIComponent(targetUser.uid)}/status`), {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ accountStatus: nextStatus }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data.error || data.message || `Status update failed (${res.status}).`);
      }
      return data;
    }

    const rawLocal = { ...getRawLocalUsers() };
    const targetKey = Object.keys(rawLocal).find(
      (k) => rawLocal[k].uid === targetUser.uid || (rawLocal[k].email || '').toLowerCase() === (targetUser.email || '').toLowerCase()
    );
    if (!targetKey) {
      throw new Error('Target user not found in directory.');
    }

    rawLocal[targetKey] = {
      ...rawLocal[targetKey],
      accountStatus: nextStatus,
      updatedAt: new Date().toISOString(),
    };
    saveRawLocalUsers(rawLocal);

    auditLogService.logAction({
      action: AUDIT_ACTIONS.CONFIG_UPDATED || 'USER_STATUS_UPDATED',
      actorUid: adminProfile.uid,
      actorName: adminProfile.displayName,
      actorRole: adminProfile.role,
      departmentId: targetUser.departmentId || null,
      details: `Updated account status for ${targetUser.email} to ${nextStatus}.`,
      metadata: { targetUid: targetUser.uid, accountStatus: nextStatus },
    }).catch(console.error);

    return { success: true, uid: targetUser.uid, accountStatus: nextStatus };
  },

  /**
   * Fetch platform-wide system configuration (Super Admin ONLY)
   * @param {Object} adminProfile - Authenticated administrator profile
   * @returns {Object} System configuration matrix
   */
  async getSystemConfiguration(adminProfile) {
    if (!adminProfile || adminProfile.role !== USER_ROLES.SUPER_ADMIN) {
      throw new Error('Access Denied: System configuration inspection is restricted to Super Administrators.');
    }

    const dynamicDepartments = await masterDataService.getDepartments();
    const dynamicCategories = await masterDataService.getCategories();
    const dynamicSlaRules = await masterDataService.getSLAConfigurations();

    return {
      municipalDepartments: dynamicDepartments,
      complaintCategories: dynamicCategories,
      slaRules: dynamicSlaRules,
      priorityLevels: Object.values(SEVERITY_LEVELS),
      grievanceStatuses: Object.values(COMPLAINT_STATUS),
      escalationLevels: Object.values(ESCALATION_LEVELS),
      slaWarningThresholds: SLA_WARNING_THRESHOLDS,
      governanceLimits: EXTENSION_LIMITS,
      version: 'NagarMitra AI v2.0.0 (Enterprise Governance)',
      environment: isFirebaseConfigured() ? 'Firebase Cloud Firestore' : 'Local Persistence Engine',
      generatedAt: new Date().toISOString(),
    };
  },

  /**
   * Updates department configuration (Super Admin ONLY)
   */
  async updateDepartment(adminProfile, departmentId, updates) {
    return masterDataService.updateDepartment(adminProfile, departmentId, updates);
  },

  /**
   * Updates complaint category configuration (Super Admin ONLY)
   */
  async updateCategory(adminProfile, categoryId, updates) {
    return masterDataService.updateCategory(adminProfile, categoryId, updates);
  },

  /**
   * Updates category SLA configuration (Super Admin ONLY)
   */
  async updateCategorySLA(adminProfile, categoryId, config) {
    return masterDataService.updateCategorySLA(adminProfile, categoryId, config);
  },

  // ==========================================
  // DATA GOVERNANCE & INTEGRITY VALIDATORS
  // ==========================================

  /**
   * Validates if a departmentId is recognized in the platform taxonomy
   * @param {string} departmentId
   * @returns {boolean}
   */
  validateDepartment(departmentId) {
    if (!departmentId || typeof departmentId !== 'string') {
      throw new Error('Data Governance Error: Department ID must be a non-empty string.');
    }
    const validIds = Object.values(CATEGORIES).map((c) => c.id);
    if (!validIds.includes(departmentId)) {
      throw new Error(
        `Data Governance Error: Invalid department ID "${departmentId}". Valid IDs: ${validIds.join(', ')}`
      );
    }
    return true;
  },

  /**
   * Validates user role and department consistency rules
   * Rules:
   * - OFFICER must have a valid departmentId.
   * - DEPARTMENT_ADMIN must have a valid departmentId.
   * - CITIZEN must have departmentId === null or undefined.
   * - SUPER_ADMIN must have departmentId === null or undefined.
   * @param {Object} userData - { role, departmentId }
   */
  validateUserRoleConsistency(userData) {
    if (!userData || !userData.role) {
      throw new Error('Data Governance Error: User role is required.');
    }

    const { role, departmentId } = userData;
    const validRoles = Object.values(USER_ROLES);

    if (!validRoles.includes(role)) {
      throw new Error(`Data Governance Error: Invalid role "${role}". Valid roles: ${validRoles.join(', ')}`);
    }

    if (role === USER_ROLES.OFFICER) {
      if (!departmentId) {
        throw new Error('Data Governance Error: Department Officers must be assigned to a valid departmentId.');
      }
      this.validateDepartment(departmentId);
    } else if (role === USER_ROLES.DEPARTMENT_ADMIN) {
      if (!departmentId) {
        throw new Error('Data Governance Error: Department Admins must be assigned to a valid departmentId.');
      }
      this.validateDepartment(departmentId);
    } else if (role === USER_ROLES.CITIZEN || role === USER_ROLES.SUPER_ADMIN) {
      if (departmentId !== null && departmentId !== undefined && departmentId !== '') {
        throw new Error(
          `Data Governance Error: Role "${role}" must not be tied to a specific departmentId.`
        );
      }
    }

    return true;
  },

  /**
   * Validates grievance schema integrity
   * @param {Object} grievanceData - { categoryId, departmentId, status, severity }
   */
  validateGrievanceData(grievanceData) {
    if (!grievanceData) {
      throw new Error('Data Governance Error: Grievance record payload is missing.');
    }

    // 1. Department / Category check
    const dept = grievanceData.departmentId || grievanceData.categoryId;
    this.validateDepartment(dept);

    // 2. Status check
    if (grievanceData.status) {
      const validStatuses = Object.values(COMPLAINT_STATUS);
      if (!validStatuses.includes(grievanceData.status)) {
        throw new Error(
          `Data Governance Error: Invalid grievance status "${grievanceData.status}". Valid statuses: ${validStatuses.join(', ')}`
        );
      }
    }

    // 3. Severity check
    if (grievanceData.severity) {
      const validSeverities = Object.values(SEVERITY_LEVELS);
      if (!validSeverities.includes(grievanceData.severity)) {
        throw new Error(
          `Data Governance Error: Invalid priority/severity "${grievanceData.severity}". Valid levels: ${validSeverities.join(', ')}`
        );
      }
    }

    return true;
  },

  /**
   * Run full data integrity check on existing store
   * @param {Object} adminProfile
   */
  async auditDataIntegrity(adminProfile) {
    if (!adminProfile || adminProfile.role !== USER_ROLES.SUPER_ADMIN) {
      throw new Error('Access Denied: Data integrity auditing is restricted to Super Administrators.');
    }

    const users = await this.getUsers(adminProfile);
    const grievances = await grievanceService.getDepartmentGrievances('all');

    const issues = [];

    // Audit users
    users.forEach((u) => {
      try {
        this.validateUserRoleConsistency(u);
      } catch (err) {
        issues.push({ type: 'USER_INCONSISTENCY', id: u.uid || u.email, message: err.message });
      }
    });

    // Audit grievances
    grievances.forEach((g) => {
      try {
        this.validateGrievanceData(g);
      } catch (err) {
        issues.push({ type: 'GRIEVANCE_INCONSISTENCY', id: g.id || g.grievanceId, message: err.message });
      }
    });

    return {
      healthy: issues.length === 0,
      totalUsersAudited: users.length,
      totalGrievancesAudited: grievances.length,
      issuesFound: issues.length,
      issues,
      auditedAt: new Date().toISOString(),
    };
  },
};
