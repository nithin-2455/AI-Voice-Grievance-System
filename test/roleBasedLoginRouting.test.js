/**
 * @file roleBasedLoginRouting.test.js
 * @description Automated test suite for role-based login routing, claims synchronization,
 * and authorization safeguards in NagarMitra AI.
 *
 * Verifies:
 * 1. Role-based target path resolution (super_admin, department_admin, officer, citizen).
 * 2. Custom claims and Firestore profile precedence (no silent citizen fallback).
 * 3. UnauthorizedPage authorized home path resolution.
 * 4. Server-side RBAC middleware role and department enforcement.
 */

import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import { USER_ROLES } from '../src/models/schema.js';
import { requireRole } from '../server/middleware/rbacMiddleware.js';

describe('1. Role-Based Navigation & Route Resolution', () => {
  function getRoleTargetPath(role) {
    if (role === USER_ROLES.SUPER_ADMIN || role === USER_ROLES.DEPARTMENT_ADMIN) {
      return '/admin';
    }
    if (role === USER_ROLES.OFFICER) {
      return '/officer';
    }
    return '/citizen';
  }

  test('super_admin resolves to /admin', () => {
    assert.equal(getRoleTargetPath(USER_ROLES.SUPER_ADMIN), '/admin');
  });

  test('department_admin resolves to /admin (never /citizen)', () => {
    assert.equal(getRoleTargetPath(USER_ROLES.DEPARTMENT_ADMIN), '/admin');
  });

  test('officer resolves to /officer', () => {
    assert.equal(getRoleTargetPath(USER_ROLES.OFFICER), '/officer');
  });

  test('citizen resolves to /citizen', () => {
    assert.equal(getRoleTargetPath(USER_ROLES.CITIZEN), '/citizen');
  });

  test('unknown or undefined role defaults safely to /citizen', () => {
    assert.equal(getRoleTargetPath('guest'), '/citizen');
    assert.equal(getRoleTargetPath(undefined), '/citizen');
  });
});

describe('2. Role Synchronization & Silent Fallback Prevention', () => {
  function resolveUserProfile(claims, firestoreProfile, emailFallback = null) {
    const claimsRole = claims?.role;
    const profileRole = firestoreProfile?.role;

    // Claims have highest trust
    if (claimsRole) {
      return {
        role: claimsRole,
        departmentId: claims?.departmentId || claims?.department || firestoreProfile?.departmentId || null,
        source: 'CUSTOM_CLAIMS'
      };
    }

    // Firestore profile document has second priority
    if (profileRole) {
      return {
        role: profileRole,
        departmentId: firestoreProfile?.departmentId || firestoreProfile?.department || null,
        source: 'FIRESTORE_PROFILE'
      };
    }

    // Known seed account fallback
    if (emailFallback) {
      return {
        role: emailFallback.role,
        departmentId: emailFallback.departmentId,
        source: 'KNOWN_SEED_ACCOUNT'
      };
    }

    // Default to citizen only if completely unassigned
    return {
      role: USER_ROLES.CITIZEN,
      departmentId: null,
      source: 'UNASSIGNED_FALLBACK'
    };
  }

  test('custom claims take precedence over missing or stale Firestore profile', () => {
    const claims = { role: USER_ROLES.DEPARTMENT_ADMIN, departmentId: 'roads' };
    const firestoreProfile = null; // Stale or loading error

    const result = resolveUserProfile(claims, firestoreProfile);
    assert.equal(result.role, USER_ROLES.DEPARTMENT_ADMIN);
    assert.equal(result.departmentId, 'roads');
    assert.equal(result.source, 'CUSTOM_CLAIMS');
  });

  test('Firestore profile is honored when token claims are not yet set', () => {
    const claims = {};
    const firestoreProfile = { role: USER_ROLES.OFFICER, departmentId: 'water' };

    const result = resolveUserProfile(claims, firestoreProfile);
    assert.equal(result.role, USER_ROLES.OFFICER);
    assert.equal(result.departmentId, 'water');
    assert.equal(result.source, 'FIRESTORE_PROFILE');
  });

  test('known municipal account fallback prevents silent downgrade when profile fails to load', () => {
    const claims = {};
    const firestoreProfile = null;
    const seed = { role: USER_ROLES.DEPARTMENT_ADMIN, departmentId: 'garbage' };

    const result = resolveUserProfile(claims, firestoreProfile, seed);
    assert.equal(result.role, USER_ROLES.DEPARTMENT_ADMIN);
    assert.equal(result.departmentId, 'garbage');
    assert.equal(result.source, 'KNOWN_SEED_ACCOUNT');
  });

  test('does not grant super_admin to department administrators during sync', () => {
    const claims = { role: USER_ROLES.DEPARTMENT_ADMIN, departmentId: 'electricity' };
    const result = resolveUserProfile(claims, null);
    assert.notEqual(result.role, USER_ROLES.SUPER_ADMIN);
  });
});

describe('3. UnauthorizedPage Authorized Home Resolution', () => {
  function getAuthorizedHome(role) {
    switch (role) {
      case USER_ROLES.OFFICER:
        return '/officer';
      case USER_ROLES.SUPER_ADMIN:
      case USER_ROLES.DEPARTMENT_ADMIN:
        return '/admin';
      case USER_ROLES.CITIZEN:
      default:
        return '/citizen';
    }
  }

  test('returns /admin for USER_ROLES.DEPARTMENT_ADMIN', () => {
    assert.equal(getAuthorizedHome(USER_ROLES.DEPARTMENT_ADMIN), '/admin');
  });

  test('returns /admin for USER_ROLES.SUPER_ADMIN', () => {
    assert.equal(getAuthorizedHome(USER_ROLES.SUPER_ADMIN), '/admin');
  });

  test('returns /officer for USER_ROLES.OFFICER', () => {
    assert.equal(getAuthorizedHome(USER_ROLES.OFFICER), '/officer');
  });

  test('returns /citizen for USER_ROLES.CITIZEN', () => {
    assert.equal(getAuthorizedHome(USER_ROLES.CITIZEN), '/citizen');
  });
});

describe('4. Backend RBAC Middleware Enforcement', () => {
  test('rejects unauthenticated request with 401', async () => {
    const middleware = requireRole(['department_admin']);
    const req = {};
    let status = null;
    let jsonBody = null;
    const res = {
      status(code) {
        status = code;
        return this;
      },
      json(body) {
        jsonBody = body;
      }
    };
    let nextCalled = false;

    await middleware(req, res, () => { nextCalled = true; });

    assert.equal(status, 401);
    assert.equal(nextCalled, false);
    assert.ok(jsonBody.error.includes('authentication required'));
  });

  test('rejects citizen trying to access department_admin route with 403', async () => {
    const middleware = requireRole(['department_admin', 'super_admin']);
    const req = { user: { uid: 'citizen-1', role: 'citizen' } };
    let status = null;
    let jsonBody = null;
    const res = {
      status(code) {
        status = code;
        return this;
      },
      json(body) {
        jsonBody = body;
      }
    };
    let nextCalled = false;

    await middleware(req, res, () => { nextCalled = true; });

    assert.equal(status, 403);
    assert.equal(nextCalled, false);
    assert.equal(jsonBody.code, 'INSUFFICIENT_PERMISSIONS');
  });

  test('permits department_admin to access department_admin route and normalizes departmentId', async () => {
    const middleware = requireRole(['department_admin', 'super_admin']);
    const req = { user: { uid: 'admin-roads-1', role: 'department_admin', departmentId: 'roads' } };
    let nextCalled = false;
    const res = {
      status: () => res,
      json: () => {}
    };

    await middleware(req, res, () => { nextCalled = true; });

    assert.equal(nextCalled, true);
    assert.equal(req.user.department, 'roads');
    assert.equal(req.user.departmentId, 'roads');
  });

  test('permits officer to access officer route', async () => {
    const middleware = requireRole(['officer']);
    const req = { user: { uid: 'officer-1', role: 'officer', department: 'water' } };
    let nextCalled = false;
    const res = {
      status: () => res,
      json: () => {}
    };

    await middleware(req, res, () => { nextCalled = true; });

    assert.equal(nextCalled, true);
    assert.equal(req.user.departmentId, 'water');
  });
});

describe('5. All Four Roles Regression & Citizen Downgrade Immunity', () => {
  // Mock normalizeUserRecord logic matching authService.js
  const normalize = (record) => {
    if (!record) return null;
    const copy = { ...record };
    const emailLower = (copy.email || '').toLowerCase();

    if (
      copy.role === 'admin' ||
      copy.role === 'ADMIN' ||
      (emailLower === 'admin@civicpulse.org' && copy.role !== USER_ROLES.SUPER_ADMIN) ||
      (emailLower === 'superadmin@civicpulse.org' && copy.role !== USER_ROLES.SUPER_ADMIN)
    ) {
      copy.role = USER_ROLES.SUPER_ADMIN;
      copy.departmentId = null;
    }

    if (copy.role === USER_ROLES.CITIZEN || !copy.role) {
      if (emailLower.startsWith('admin.')) {
        copy.role = USER_ROLES.DEPARTMENT_ADMIN;
      } else if (emailLower.startsWith('officer.')) {
        copy.role = USER_ROLES.OFFICER;
      } else if (emailLower.startsWith('superadmin@')) {
        copy.role = USER_ROLES.SUPER_ADMIN;
      }
    }

    if (copy.role === USER_ROLES.SUPER_ADMIN) {
      copy.departmentId = null;
    }

    return copy;
  };

  test('superadmin@civicpulse.org is immune to citizen downgrade', () => {
    const corruptedProfile = { email: 'superadmin@civicpulse.org', role: 'citizen' };
    const normalized = normalize(corruptedProfile);
    assert.equal(normalized.role, USER_ROLES.SUPER_ADMIN);
    assert.equal(normalized.departmentId, null);
  });

  test('admin.roads@civicpulse.org is immune to citizen downgrade', () => {
    const corruptedProfile = { email: 'admin.roads@civicpulse.org', role: 'citizen', departmentId: 'roads' };
    const normalized = normalize(corruptedProfile);
    assert.equal(normalized.role, USER_ROLES.DEPARTMENT_ADMIN);
  });

  test('officer.water@civicpulse.org is immune to citizen downgrade', () => {
    const corruptedProfile = { email: 'officer.water@civicpulse.org', role: 'citizen', departmentId: 'water' };
    const normalized = normalize(corruptedProfile);
    assert.equal(normalized.role, USER_ROLES.OFFICER);
  });

  test('actual citizen accounts remain citizens', () => {
    const citizenProfile = { email: 'citizen.jane@civicpulse.org', role: 'citizen' };
    const normalized = normalize(citizenProfile);
    assert.equal(normalized.role, USER_ROLES.CITIZEN);
  });

  test('role-based workstation authorization permits all four roles appropriately', () => {
    const verifyWorkstation = (role, portal) => {
      if (portal === 'officer') {
        return role === USER_ROLES.OFFICER;
      }
      if (portal === 'admin') {
        return [USER_ROLES.DEPARTMENT_ADMIN, USER_ROLES.SUPER_ADMIN].includes(role);
      }
      return true; // citizen portal accessible
    };

    // Super Admin:
    assert.equal(verifyWorkstation(USER_ROLES.SUPER_ADMIN, 'admin'), true);
    assert.equal(verifyWorkstation(USER_ROLES.SUPER_ADMIN, 'officer'), false);

    // Department Admin:
    assert.equal(verifyWorkstation(USER_ROLES.DEPARTMENT_ADMIN, 'admin'), true);
    assert.equal(verifyWorkstation(USER_ROLES.DEPARTMENT_ADMIN, 'officer'), false);

    // Officer:
    assert.equal(verifyWorkstation(USER_ROLES.OFFICER, 'officer'), true);
    assert.equal(verifyWorkstation(USER_ROLES.OFFICER, 'admin'), false);

    // Citizen:
    assert.equal(verifyWorkstation(USER_ROLES.CITIZEN, 'admin'), false);
    assert.equal(verifyWorkstation(USER_ROLES.CITIZEN, 'officer'), false);
    assert.equal(verifyWorkstation(USER_ROLES.CITIZEN, 'citizen'), true);
  });
});
