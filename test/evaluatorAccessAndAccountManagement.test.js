/**
 * @file evaluatorAccessAndAccountManagement.test.js
 * @description Tests for hackathon evaluator login UX, citizen self-registration lock,
 * Super Admin & Department Admin account management RBAC, sample multi-department data,
 * and backend admin user provisioning route guards.
 */

import test, { describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Minimal browser storage shim for service modules running in Node
const memoryStorage = new Map();
const mockStorage = {
  getItem: (k) => (memoryStorage.has(k) ? memoryStorage.get(k) : null),
  setItem: (k, v) => memoryStorage.set(k, String(v)),
  removeItem: (k) => memoryStorage.delete(k),
  clear: () => memoryStorage.clear(),
};
if (typeof globalThis.localStorage === 'undefined') {
  globalThis.localStorage = mockStorage;
}
if (typeof globalThis.window === 'undefined') {
  globalThis.window = { localStorage: globalThis.localStorage };
}

import { USER_ROLES } from '../src/models/schema.js';
import { authService } from '../src/services/firebase/authService.js';
import { systemAdminService } from '../src/services/firebase/systemAdminService.js';
import { grievanceService } from '../src/services/firebase/grievanceService.js';
import { masterDataService } from '../src/services/firebase/masterDataService.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

function readProjectFile(relPath) {
  return fs.readFileSync(path.join(ROOT_DIR, relPath), 'utf8');
}

describe('1. Homepage & AuthModal Evaluator Access UX', () => {
  test('Navbar and LandingPage expose Evaluator / Dept Login entry while preserving hero and Sign In/Register', () => {
    const navbarSrc = readProjectFile('src/components/common/Navbar.jsx');
    const landingSrc = readProjectFile('src/pages/public/LandingPage.jsx');

    assert.match(navbarSrc, /Evaluator \/ Dept Login/);
    assert.match(navbarSrc, /Sign In/);
    assert.match(navbarSrc, /Register/);

    assert.match(landingSrc, /\/assets\/nagarmitra-hero\.png/);
    assert.match(landingSrc, /id="demo-access-bar"/);
    assert.match(landingSrc, /Evaluator \/ Dept Login/);
    assert.match(landingSrc, /Civic Service Categories/);
    assert.match(landingSrc, /How NagarMitra AI Works/);

    // Ensure no privileged passwords are exposed on the public homepage or auth modal
    assert.equal(landingSrc.includes('Admin@123'), false);
    assert.equal(landingSrc.includes('Officer@123'), false);
  });

  test('AuthModal keeps citizen registration locked and links evaluators to role/department login', () => {
    const authModalSrc = readProjectFile('src/components/auth/AuthModal.jsx');
    assert.match(authModalSrc, /Department & Staff Authentication/);
    assert.match(authModalSrc, /\/evaluator/);
    assert.equal(authModalSrc.includes('README.md'), false);
    assert.equal(authModalSrc.includes('Admin@123'), false);
    assert.equal(authModalSrc.includes('Officer@123'), false);
    assert.match(authModalSrc, /await register\(trimmedEmail,\s*password,\s*trimmedName\)/);
  });

  test('Admin UserManagementPage and DepartmentsPage include account provisioning and department editing UI', () => {
    const usersPageSrc = readProjectFile('src/pages/admin/UserManagementPage.jsx');
    const deptsPageSrc = readProjectFile('src/pages/admin/DepartmentsPage.jsx');

    assert.match(usersPageSrc, /createManagedAccount/);
    assert.match(usersPageSrc, /updateAccountStatus/);
    assert.match(usersPageSrc, /Add Department Officer/);
    assert.match(usersPageSrc, /Provision Dept \/ Officer Account/);

    assert.match(deptsPageSrc, /Manage Staff Accounts/);
    assert.match(deptsPageSrc, /updateDepartment/);
  });
});

describe('2. Citizen Self-Registration Role Lock', () => {
  beforeEach(() => {
    memoryStorage.clear();
  });

  test('authService.register always creates citizen role', async () => {
    const uniqueEmail = `citizen.test.${Date.now()}@example.com`;
    const created = await authService.register(uniqueEmail, 'CitizenPass!123', 'Test Citizen', '9876543210');

    assert.equal(created.role, USER_ROLES.CITIZEN);
    assert.equal(created.departmentId, null);
    assert.equal(created.email, uniqueEmail);
    assert.equal('password' in created, false);
  });
});

describe('3. Super Admin & Department Admin Account Management RBAC', () => {
  const superAdmin = {
    uid: 'superadmin-001',
    email: 'superadmin@civicpulse.org',
    role: USER_ROLES.SUPER_ADMIN,
    departmentId: null,
  };

  const waterAdmin = {
    uid: 'admin-water-001',
    email: 'admin.water@civicpulse.org',
    role: USER_ROLES.DEPARTMENT_ADMIN,
    departmentId: 'water',
  };

  const waterOfficer = {
    uid: 'officer-water-001',
    email: 'officer.water@civicpulse.org',
    role: USER_ROLES.OFFICER,
    departmentId: 'water',
  };

  const citizenUser = {
    uid: 'citizen-001',
    email: 'citizen@example.com',
    role: USER_ROLES.CITIZEN,
    departmentId: null,
  };

  beforeEach(() => {
    memoryStorage.clear();
  });

  test('Super Admin can provision a Department Admin and Officer across departments without storing password in profile', async () => {
    const newAdmin = await systemAdminService.createManagedAccount(superAdmin, {
      email: 'admin.streetlights.new@civicpulse.org',
      password: 'TempStrongPassword1!',
      displayName: 'Power Grid Admin',
      role: USER_ROLES.DEPARTMENT_ADMIN,
      departmentId: 'streetlights',
    });

    assert.equal(newAdmin.role, USER_ROLES.DEPARTMENT_ADMIN);
    assert.equal(newAdmin.departmentId, 'streetlights');
    assert.equal(newAdmin.accountStatus, 'active');
    assert.equal('password' in newAdmin, false);

    const newOfficer = await systemAdminService.createManagedAccount(superAdmin, {
      email: 'officer.streetlights.new@civicpulse.org',
      password: 'TempStrongPassword2!',
      displayName: 'Power Field Officer',
      role: USER_ROLES.OFFICER,
      departmentId: 'streetlights',
    });

    assert.equal(newOfficer.role, USER_ROLES.OFFICER);
    assert.equal(newOfficer.departmentId, 'streetlights');
    assert.equal('password' in newOfficer, false);
  });

  test('Department Admin can provision and suspend/activate an Officer ONLY in their own department', async () => {
    const createdOfficer = await systemAdminService.createManagedAccount(waterAdmin, {
      email: 'officer.water.extra@civicpulse.org',
      password: 'WaterOfficerPass1!',
      displayName: 'Water Inspector Meera',
      role: USER_ROLES.OFFICER,
      departmentId: 'water',
    });

    assert.equal(createdOfficer.role, USER_ROLES.OFFICER);
    assert.equal(createdOfficer.departmentId, 'water');

    const suspended = await systemAdminService.updateAccountStatus(waterAdmin, createdOfficer, 'suspended');
    assert.equal(suspended.accountStatus, 'suspended');

    const reactivated = await systemAdminService.updateAccountStatus(waterAdmin, createdOfficer, 'active');
    assert.equal(reactivated.accountStatus, 'active');

    // Cross-department officer creation must be blocked
    await assert.rejects(
      () =>
        systemAdminService.createManagedAccount(waterAdmin, {
          email: 'officer.roads.illegal@civicpulse.org',
          password: 'RoadsPass1!',
          displayName: 'Unauthorized Cross-Dept Officer',
          role: USER_ROLES.OFFICER,
          departmentId: 'roads',
        }),
      /Access Denied|Unauthorized/i
    );

    // Department Admin cannot create another Department Admin or Super Admin
    await assert.rejects(
      () =>
        systemAdminService.createManagedAccount(waterAdmin, {
          email: 'admin.water.escalation@civicpulse.org',
          password: 'EscalationPass1!',
          displayName: 'Escalation Attempt',
          role: USER_ROLES.DEPARTMENT_ADMIN,
          departmentId: 'water',
        }),
      /Access Denied|Unauthorized/i
    );

    // Department Admin cannot suspend another department's officer
    await assert.rejects(
      () =>
        systemAdminService.updateAccountStatus(
          waterAdmin,
          { uid: 'officer-roads-001', role: USER_ROLES.OFFICER, departmentId: 'roads', accountStatus: 'active' },
          'suspended'
        ),
      /Access Denied|Unauthorized/i
    );
  });

  test('Officers and Citizens are blocked from provisioning or managing accounts', async () => {
    await assert.rejects(
      () =>
        systemAdminService.createManagedAccount(waterOfficer, {
          email: 'illegal.officer@civicpulse.org',
          password: 'Password1!',
          displayName: 'Illegal Officer',
          role: USER_ROLES.OFFICER,
          departmentId: 'water',
        }),
      /Access Denied|Unauthorized/i
    );

    await assert.rejects(
      () =>
        systemAdminService.updateAccountStatus(citizenUser, waterOfficer, 'suspended'),
      /Access Denied|Unauthorized/i
    );
  });
});

describe('4. Sample Departments, Grievances & Super Admin Department Updates', () => {
  beforeEach(() => {
    memoryStorage.clear();
  });

  test('Sample grievances cover Water Supply, Roads, and Sanitation departments', async () => {
    const grievances = await grievanceService.getDepartmentGrievances('all');
    const depts = new Set(grievances.map((g) => g.departmentId));

    assert.equal(depts.has('water'), true);
    assert.equal(depts.has('roads'), true);
    assert.equal(depts.has('garbage'), true);
  });

  test('Super Admin department updates persist locally in prototype mode while preserving all 7 departments', async () => {
    const superAdmin = { uid: 'superadmin-001', role: USER_ROLES.SUPER_ADMIN };
    const updated = await masterDataService.updateDepartment(
      superAdmin,
      'roads',
      { name: 'Roads & Highways Infrastructure', defaultResponseHours: 8, defaultResolutionHours: 36 }
    );

    assert.equal(updated.success, true);
    assert.equal(updated.name, 'Roads & Highways Infrastructure');

    const depts = await masterDataService.getDepartments({ forceRefresh: true });
    assert.equal(depts.length, 7);
    const roads = depts.find((d) => d.id === 'roads');
    assert.equal(roads.name, 'Roads & Highways Infrastructure');
    assert.equal(roads.defaultResponseHours, 8);
  });
});

describe('5. Backend /api/admin/users Route Configuration', () => {
  test('adminUserRoutes.js protects creation and status routes with RBAC and guards against unconfigured Firebase Admin', () => {
    const routeSrc = readProjectFile('server/routes/adminUserRoutes.js');
    const serverIndexSrc = readProjectFile('server/index.js');

    assert.match(routeSrc, /authenticateToken/);
    assert.match(routeSrc, /requireRole/);
    assert.match(routeSrc, /FIREBASE_ADMIN_UNCONFIGURED/);
    assert.match(routeSrc, /setCustomUserClaims/);
    assert.match(serverIndexSrc, /\/api\/admin\/users/);
  });
});
