/**
 * @file evaluatorDeptAuthAndFirestore.test.js
 * @description Verifies normal department-selected Officer/Department Admin/Super Admin login,
 * Citizen registration/submission with missing voiceExtractionDraft.confidence,
 * and removal of separate Demo Mode architecture.
 */

import test, { describe, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const memoryLocal = new Map();
const mockStorage = {
  getItem: (k) => (memoryLocal.has(k) ? memoryLocal.get(k) : null),
  setItem: (k, v) => memoryLocal.set(k, String(v)),
  removeItem: (k) => memoryLocal.delete(k),
  clear: () => memoryLocal.clear(),
};

if (typeof globalThis.localStorage === 'undefined') {
  globalThis.localStorage = mockStorage;
}
if (typeof globalThis.window === 'undefined') {
  globalThis.window = { localStorage: globalThis.localStorage };
}

import { app } from '../server/index.js';
import { USER_ROLES } from '../src/models/schema.js';
import { authService } from '../src/services/firebase/authService.js';
import { grievanceService } from '../src/services/firebase/grievanceService.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

function readProjectFile(relPath) {
  return fs.readFileSync(path.join(ROOT_DIR, relPath), 'utf8');
}

describe('1. Normal Department-Selected Login & Role Verification', () => {
  beforeEach(() => {
    memoryLocal.clear();
  });

  test('Officer login succeeds for matching department and rejects mismatched department', async () => {
    const roadsOfficer = await authService.login(
      'officer.roads@civicpulse.org',
      'Officer@123',
      'officer',
      'roads'
    );
    assert.equal(roadsOfficer.role, USER_ROLES.OFFICER);
    assert.equal(roadsOfficer.departmentId, 'roads');

    await assert.rejects(
      () => authService.login('officer.roads@civicpulse.org', 'Officer@123', 'officer', 'water'),
      /not the selected \(water\) department/i
    );

    await assert.rejects(
      () => authService.login('citizen@civicpulse.org', 'Citizen@123', 'officer', 'roads'),
      /not authorized to access the Officer Workstation/i
    );
  });

  test('Department Admin login succeeds for matching department and rejects mismatched department or role', async () => {
    const waterAdmin = await authService.login(
      'admin.water@civicpulse.org',
      'Admin@123',
      'admin',
      'water'
    );
    assert.equal(waterAdmin.role, USER_ROLES.DEPARTMENT_ADMIN);
    assert.equal(waterAdmin.departmentId, 'water');

    await assert.rejects(
      () => authService.login('admin.water@civicpulse.org', 'Admin@123', 'admin', 'roads'),
      /not authorized as Department Admin for the selected \(roads\) department/i
    );

    await assert.rejects(
      () => authService.login('superadmin@civicpulse.org', 'Admin@123', 'admin', 'water'),
      /not authorized as Department Admin/i
    );
  });

  test('Super Admin login requires super_admin role and rejects non-super-admin accounts', async () => {
    const superAdmin = await authService.login(
      'superadmin@civicpulse.org',
      'Admin@123',
      'super_admin',
      null
    );
    assert.equal(superAdmin.role, USER_ROLES.SUPER_ADMIN);
    assert.equal(superAdmin.departmentId, null);

    await assert.rejects(
      () => authService.login('admin.roads@civicpulse.org', 'Admin@123', 'super_admin', null),
      /not authorized for Super Admin access/i
    );
  });
});

describe('2. Citizen Submission with Missing voiceExtractionDraft.confidence', () => {
  beforeEach(() => {
    memoryLocal.clear();
  });

  test('createGrievance omits undefined voiceExtractionDraft.confidence without fabricating a value', async () => {
    const citizen = await authService.register(
      `cit.${Date.now()}@example.com`,
      'CitizenPass!123',
      'Normal Citizen'
    );

    const created = await grievanceService.createGrievance(citizen, {
      title: 'Broken Water Pipe Near School',
      description: 'Water pipe is leaking heavily on the main road near the primary school gate.',
      categoryId: 'water',
      district: 'Salem',
      village: 'Suramangalam',
      landmark: 'Primary School Gate',
      locationSource: 'MANUAL',
      voiceExtractionDraft: {
        title: 'Broken Water Pipe Near School',
        description: 'Water pipe is leaking heavily.',
        category: 'water',
      },
    });

    assert.match(created.id, /^CP-\d{4}-[A-Z0-9]+$/);
    assert.equal(created.citizenId, citizen.uid);
    assert.equal('confidence' in (created.voiceExtractionDraft || {}), false);
  });

  test('generateGrievanceId produces globally unique IDs across cleared localStorage states and multiple complaints never overwrite', async () => {
    const generatedIds = new Set();
    for (let i = 0; i < 25; i++) {
      memoryLocal.clear();
      const id = grievanceService.generateGrievanceId();
      assert.match(id, /^CP-\d{4}-[A-F0-9]{12}$/);
      assert.equal(generatedIds.has(id), false, `Duplicate ID generated: ${id}`);
      generatedIds.add(id);
    }

    const citizen = await authService.register(
      `multi.${Date.now()}@example.com`,
      'CitizenPass!123',
      'Multi Complaint Citizen'
    );

    const first = await grievanceService.createGrievance(citizen, {
      title: 'First Streetlight Outage',
      description: 'Streetlight pole #12 is completely out near the bus stop.',
      categoryId: 'streetlights',
      district: 'Salem',
      village: 'Suramangalam',
      landmark: 'Bus Stop Pole 12',
      locationSource: 'MANUAL',
    });

    // Simulate a separate browser/device by clearing localStorage before second submission
    // while keeping the existing list in memory or creating another complaint
    const second = await grievanceService.createGrievance(citizen, {
      title: 'Second Drainage Overflow',
      description: 'Storm drain near market corner is overflowing onto the street.',
      categoryId: 'drainage',
      district: 'Salem',
      village: 'Hasthampatti',
      landmark: 'Market Corner',
      locationSource: 'MANUAL',
    });

    assert.notEqual(first.id, second.id);
    const citizenComplaints = await grievanceService.getCitizenGrievances(citizen.uid);
    assert.equal(citizenComplaints.some((c) => c.id === first.id), true);
    assert.equal(citizenComplaints.some((c) => c.id === second.id), true);
    assert.equal(citizenComplaints.every((c) => c.citizenId === citizen.uid), true);
  });
});

describe('3. Demo Architecture Removed & Clean UI Structure', () => {
  let serverInstance;
  let baseUrl;

  before(async () => {
    serverInstance = http.createServer(app);
    await new Promise((resolve) => serverInstance.listen(0, resolve));
    baseUrl = `http://127.0.0.1:${serverInstance.address().port}`;
  });

  after(async () => {
    if (serverInstance) {
      serverInstance.closeAllConnections?.();
      await new Promise((resolve) => serverInstance.close(resolve));
    }
  });

  test('GET /api/demo/roles and POST /api/demo/login return 404 and demo-only login files are removed', async () => {
    const res = await fetch(`${baseUrl}/api/demo/roles`);
    assert.equal(res.status, 404);
    const demoLoginRes = await fetch(`${baseUrl}/api/demo/login`, { method: 'POST' });
    assert.equal(demoLoginRes.status, 404);

    assert.equal(fs.existsSync(path.join(ROOT_DIR, 'server/routes/demoRoutes.js')), false);
    assert.equal(fs.existsSync(path.join(ROOT_DIR, 'server/routes/demoAuthRoutes.js')), false);
    assert.equal(fs.existsSync(path.join(ROOT_DIR, 'src/pages/public/DemoLoginPage.jsx')), false);
    assert.equal(fs.existsSync(path.join(ROOT_DIR, 'src/services/demo/demoSessionHelper.js')), false);
    assert.equal(fs.existsSync(path.join(ROOT_DIR, 'src/components/demo/DemoModeBanner.jsx')), false);
  });

  test('AuthModal provides paired Officer and Admin hackathon dropdowns without exposing real staff passwords', () => {
    const authSrc = readProjectFile('src/components/auth/AuthModal.jsx');

    assert.match(authSrc, /HACKATHON_OFFICER_ACCOUNTS/);
    assert.match(authSrc, /HACKATHON_ADMIN_ACCOUNTS/);
    assert.match(authSrc, /officer-hackathon-email-select/);
    assert.match(authSrc, /officer-hackathon-password-select/);
    assert.match(authSrc, /admin-hackathon-email-select/);
    assert.match(authSrc, /admin-hackathon-password-select/);
    assert.equal(authSrc.includes('Admin@123'), false);
    assert.equal(authSrc.includes('Officer@123'), false);
  });
});
