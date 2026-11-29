/**
 * @file citizenWorkflowAndSecurity.test.js
 * @description End-to-end verification for:
 *  - Backend Express app import resolution (no ../../src/models/schema.js dependency in server/)
 *  - Citizen registration, login, password reset validation, logout, and portal isolation
 *  - Complaint submission, voice transcript & AI analysis persistence (no fabricated scores)
 *  - Citizen privacy/RBAC boundaries on both grievanceService & Express API endpoints
 *  - Officer status & resolution updates flowing back to citizen tracking
 *  - CitizenDashboard & GrievanceDetailPage completeness
 */

import test, { describe, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Ensure browser storage shim exists before importing client services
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

import { app } from '../server/index.js';
import { USER_ROLES as SERVER_USER_ROLES, VALID_DEPARTMENTS } from '../server/config/constants.js';
import { USER_ROLES, COMPLAINT_STATUS, COMPLAINT_VISIBILITY } from '../src/models/schema.js';
import { authService } from '../src/services/firebase/authService.js';
import { grievanceService } from '../src/services/firebase/grievanceService.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

function readProjectFile(relPath) {
  return fs.readFileSync(path.join(ROOT_DIR, relPath), 'utf8');
}

describe('1. Backend Docker Schema Isolation & HTTP Citizen RBAC', () => {
  let serverInstance;
  let baseUrl;

  before(async () => {
    serverInstance = http.createServer(app);
    await new Promise((resolve) => serverInstance.listen(0, resolve));
    const port = serverInstance.address().port;
    baseUrl = `http://127.0.0.1:${port}`;
  });

  after(async () => {
    if (serverInstance) {
      serverInstance.closeAllConnections?.();
      await new Promise((resolve) => serverInstance.close(resolve));
    }
  });

  test('server/ files have zero imports referencing ../../src/ and adminUserRoutes uses server/config/constants.js', () => {
    const adminUserRouteSrc = readProjectFile('server/routes/adminUserRoutes.js');
    assert.equal(adminUserRouteSrc.includes('../../src/'), false);
    assert.match(adminUserRouteSrc, /\.\.\/config\/constants\.js/);
    assert.equal(SERVER_USER_ROLES.CITIZEN, USER_ROLES.CITIZEN);
    assert.equal(VALID_DEPARTMENTS.includes('water'), true);
    assert.equal(VALID_DEPARTMENTS.includes('roads'), true);
    assert.equal(VALID_DEPARTMENTS.includes('garbage'), true);
  });

  test('Express API isolates citizen private complaints and redacts PII on public complaints across users', async () => {
    // Citizen 1 creates a PRIVATE complaint with voice transcript & AI metadata
    const createPrivateRes = await fetch(`${baseUrl}/api/complaints`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer test-token-citizen-citA',
        'x-test-bypass-rate-limit': 'true',
      },
      body: JSON.stringify({
        title: 'Private Sewage Leak Behind Home',
        description: 'Sewage pipe leaking behind private residential compound near Ward 4.',
        category: 'drainage',
        department: 'drainage',
        departmentId: 'drainage',
        district: 'Salem',
        village: 'Salem North',
        visibility: 'PRIVATE',
        citizenPhone: '9998887776',
        voiceTranscript: 'Enga veetu pinnadi sewage leak aguthu',
        voiceLanguage: 'ta-IN',
      }),
    });
    assert.equal(createPrivateRes.status, 201);
    const createdPrivate = await createPrivateRes.json();
    const privId = createdPrivate.complaintId;
    assert.equal(createdPrivate.complaint.voiceTranscript, 'Enga veetu pinnadi sewage leak aguthu');

    // Citizen 1 creates a PUBLIC complaint
    const createPubRes = await fetch(`${baseUrl}/api/complaints`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer test-token-citizen-citA',
        'x-test-bypass-rate-limit': 'true',
      },
      body: JSON.stringify({
        title: 'Broken Streetlight on Main Avenue',
        description: 'Streetlight pole near bus stop is completely dark at night.',
        category: 'streetlights',
        department: 'streetlights',
        departmentId: 'streetlights',
        district: 'Salem',
        village: 'Attur',
        visibility: 'PUBLIC',
        latitude: 11.664321,
        longitude: 78.146012,
        citizenPhone: '9876500001',
      }),
    });
    assert.equal(createPubRes.status, 201);
    const createdPub = await createPubRes.json();
    const pubId = createdPub.complaintId;

    // Citizen 2 tries GET /api/complaints -> sees ZERO of Citizen 1's complaints
    const listCitBRes = await fetch(`${baseUrl}/api/complaints`, {
      headers: {
        Authorization: 'Bearer test-token-citizen-citB',
        'x-test-bypass-rate-limit': 'true',
      },
    });
    assert.equal(listCitBRes.status, 200);
    const listCitB = await listCitBRes.json();
    assert.equal(listCitB.complaints.some((c) => c.citizenId === 'citA'), false);

    // Citizen 2 tries GET /api/complaints/:privId -> 403 Forbidden
    const privAccessRes = await fetch(`${baseUrl}/api/complaints/${privId}`, {
      headers: {
        Authorization: 'Bearer test-token-citizen-citB',
        'x-test-bypass-rate-limit': 'true',
      },
    });
    assert.equal(privAccessRes.status, 403);

    // Citizen 2 inspects PUBLIC complaint -> allowed, but PII stripped & coordinates generalized
    const pubAccessRes = await fetch(`${baseUrl}/api/complaints/${pubId}`, {
      headers: {
        Authorization: 'Bearer test-token-citizen-citB',
        'x-test-bypass-rate-limit': 'true',
      },
    });
    assert.equal(pubAccessRes.status, 200);
    const pubBody = await pubAccessRes.json();
    assert.equal(pubBody.complaint.citizenEmail, undefined);
    assert.equal(pubBody.complaint.citizenPhone, undefined);
    assert.equal(pubBody.complaint.location.lat, 11.66);

    // Department admin without department claim cannot access GET /api/complaints (no super_admin leak)
    const missingDeptAdminRes = await fetch(`${baseUrl}/api/complaints`, {
      headers: {
        Authorization: 'Bearer test-token-department_admin-admNoDept',
        'x-test-bypass-rate-limit': 'true',
      },
    });
    assert.equal(missingDeptAdminRes.status, 403);
  });
});

describe('2. Citizen Registration, Login, Password Reset & Role Isolation', () => {
  beforeEach(() => {
    memoryStorage.clear();
  });

  test('Citizen can register, log out, log in, request password reset, and is blocked from officer/admin portals', async () => {
    const email = `citizen.flow.${Date.now()}@example.com`;
    const registered = await authService.register(email, 'CitizenFlow!99', 'Kavya Ramesh');
    assert.equal(registered.role, USER_ROLES.CITIZEN);
    assert.equal(registered.displayName, 'Kavya Ramesh');
    assert.equal('password' in registered, false);

    await authService.logout();
    assert.equal(authService.getInitialSession(), null);

    // Wrong password rejected
    await assert.rejects(
      () => authService.login(email, 'WrongPass123', 'citizen'),
      /Invalid/i
    );

    // Valid login succeeds
    const loggedIn = await authService.login(email, 'CitizenFlow!99', 'citizen');
    assert.equal(loggedIn.uid, registered.uid);
    assert.equal(loggedIn.role, USER_ROLES.CITIZEN);

    // Citizen blocked from officer and admin portals
    await assert.rejects(
      () => authService.login(email, 'CitizenFlow!99', 'officer'),
      /Access Denied/i
    );
    await assert.rejects(
      () => authService.login(email, 'CitizenFlow!99', 'admin'),
      /Access Denied/i
    );

    // Password reset validates email and handles prototype mode cleanly
    await assert.rejects(() => authService.resetPassword('invalid-email'), /valid email/i);
    const resetRes = await authService.resetPassword(email);
    assert.equal(resetRes.prototypeMode, true);
    assert.match(resetRes.message, /Firebase Authentication/i);
  });
});

describe('3. End-to-End Voice/AI Submission, Officer Updates & Citizen Tracking', () => {
  beforeEach(() => {
    memoryStorage.clear();
  });

  test('Full lifecycle: Citizen submits voice grievance -> AI analysis preserved -> Officer resolves -> Citizen sees final status', async () => {
    const citizenA = await authService.register(
      `citizen.track.${Date.now()}@example.com`,
      'TrackPass!12',
      'Arjun Verma'
    );
    const citizenB = await authService.register(
      `citizen.other.${Date.now()}@example.com`,
      'OtherPass!12',
      'Meera Das'
    );

    const created = await grievanceService.createGrievance(citizenA, {
      title: 'Burst Water Pipeline Near School Gate',
      description: 'Major clean water leak flooding street near Government High School.',
      categoryId: 'water',
      district: 'Salem',
      village: 'Hasthampatti',
      landmark: 'Opposite Government High School Gate',
      locationSource: 'MANUAL',
      autoSeverity: true,
      visibility: COMPLAINT_VISIBILITY.PRIVATE,
      voiceTranscript: 'School gate pakkathula water pipe burst aagi water waste aaguthu',
      voiceLanguage: 'ta-IN',
      voiceIsCodeMixed: true,
    });

    assert.equal(created.citizenId, citizenA.uid);
    assert.equal(created.departmentId, 'water');
    assert.equal(created.status, COMPLAINT_STATUS.SUBMITTED);
    assert.equal(created.voiceTranscript, 'School gate pakkathula water pipe burst aagi water waste aaguthu');
    assert.equal(created.voiceLanguage, 'ta-IN');
    assert.equal(created.voiceIsCodeMixed, true);
    assert.ok(created.responseSlaDue);
    assert.ok(created.resolutionSlaDue);

    // Verify Citizen A sees it in personal history, Citizen B sees nothing and cannot inspect it
    const aList = await grievanceService.getCitizenGrievances(citizenA.uid);
    assert.equal(aList.length, 1);
    assert.equal(aList[0].id, created.id);

    const bList = await grievanceService.getCitizenGrievances(citizenB.uid);
    assert.equal(bList.length, 0);

    await assert.rejects(
      () => grievanceService.getGrievanceById(created.id, citizenB),
      /Access Denied/i
    );

    // Water officer logs in, marks seen, and submits resolution evidence
    const waterOfficer = await authService.login('officer.water@civicpulse.org', 'Officer@123', 'officer');
    await grievanceService.markGrievanceAsSeen(created.id, waterOfficer);
    await grievanceService.submitResolutionEvidence(created.id, waterOfficer, {
      remarks: 'Replaced burst 4-inch main valve and restored pressure.',
      afterMediaUrls: ['evidence/water-repair-after.jpg'],
    });

    // Water department admin verifies & closes complaint
    const waterAdmin = await authService.login('admin.water@civicpulse.org', 'Admin@123', 'admin');
    await grievanceService.verifyResolution(created.id, waterAdmin, {
      approved: true,
      verificationNote: 'After-repair pressure test verified.',
    });
    await grievanceService.closeGrievance(created.id, waterAdmin, {
      closureRemarks: 'Water supply restored and verified closed.',
    });

    // Citizen A reads latest complaint status and resolution details
    const updatedForCitizen = await grievanceService.getGrievanceById(created.id, citizenA);
    assert.equal(updatedForCitizen.status, COMPLAINT_STATUS.CLOSED);
    assert.equal(updatedForCitizen.resolutionProof.remarks, 'Replaced burst 4-inch main valve and restored pressure.');
    assert.equal(updatedForCitizen.verificationNote, 'After-repair pressure test verified.');
    assert.equal(updatedForCitizen.closureRemarks, 'Water supply restored and verified closed.');
  });
});

describe('4. Citizen Dashboard, Detail View & Auth Modal Completeness', () => {
  test('CitizenDashboard and GrievanceDetailPage expose required statistics, history, AI analysis, and resolution sections', () => {
    const dashboardSrc = readProjectFile('src/pages/citizen/CitizenDashboard.jsx');
    const detailSrc = readProjectFile('src/pages/citizen/GrievanceDetailPage.jsx');
    const authModalSrc = readProjectFile('src/components/auth/AuthModal.jsx');

    assert.match(dashboardSrc, /Total Submitted/);
    assert.match(dashboardSrc, /Pending/);
    assert.match(dashboardSrc, /In Progress/);
    assert.match(dashboardSrc, /Resolved/);
    assert.match(dashboardSrc, /Rejected/);
    assert.match(dashboardSrc, /Complaint History/);
    assert.match(dashboardSrc, /Response SLA:/);
    assert.match(dashboardSrc, /Resolution SLA:/);

    assert.match(detailSrc, /Voice Transcription &amp; AI Analysis Results/);
    assert.match(detailSrc, /Officer Updates &amp; Resolution Evidence/);
    assert.match(detailSrc, /Predicted Category/);
    assert.match(detailSrc, /Predicted Severity/);
    assert.match(detailSrc, /SLA Breach Risk/);
    // Ensure no fabricated 0.85 confidence fallback remains
    assert.equal(detailSrc.includes('|| 0.85'), false);

    assert.match(authModalSrc, /Forgot password\?/);
    assert.match(authModalSrc, /Send Password Reset Link/);
  });
});

