import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';

const memoryLocal = new Map();
globalThis.localStorage = {
  getItem: (key) => (memoryLocal.has(key) ? memoryLocal.get(key) : null),
  setItem: (key, val) => memoryLocal.set(key, String(val)),
  removeItem: (key) => memoryLocal.delete(key),
  clear: () => memoryLocal.clear(),
};

const { app } = await import('../server/index.js');
const { systemAdminService } = await import('../src/services/firebase/systemAdminService.js');
const { grievanceService } = await import('../src/services/firebase/grievanceService.js');
const { inMemoryComplaints } = await import('../server/routes/complaintRoutes.js');

let server;
let baseUrl;

before(async () => {
  await new Promise((resolve) => {
    server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
});

after(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
});

async function apiJson(routePath, { method = 'GET', token = null, body = null } = {}) {
  const headers = { 'x-test-bypass-rate-limit': 'true' };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body) headers['Content-Type'] = 'application/json';

  const res = await fetch(`${baseUrl}${routePath}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

describe('1. Old Demo Auth API Removed & AuthModal Paired Dropdowns', () => {
  test('POST /api/demo/login returns 404 and DemoLoginPage is removed', async () => {
    const res = await apiJson('/api/demo/login', {
      method: 'POST',
      body: { role: 'citizen' },
    });
    assert.equal(res.status, 404);
    assert.equal(fs.existsSync(path.resolve(process.cwd(), 'server/routes/demoAuthRoutes.js')), false);
    assert.equal(fs.existsSync(path.resolve(process.cwd(), 'src/pages/public/DemoLoginPage.jsx')), false);
  });

  test('AuthModal has paired email and password dropdowns for 7 Officers and 8 Admins using hackathon.* accounts', () => {
    const authModal = fs.readFileSync(path.resolve(process.cwd(), 'src/components/auth/AuthModal.jsx'), 'utf8');
    assert.match(authModal, /hackathon\.officer\.roads@civicpulse\.org/);
    assert.match(authModal, /hackathon\.officer\.drainage@civicpulse\.org/);
    assert.match(authModal, /hackathon\.officer\.sanitation@civicpulse\.org/);
    assert.match(authModal, /hackathon\.officer\.water@civicpulse\.org/);
    assert.match(authModal, /hackathon\.officer\.electricity@civicpulse\.org/);
    assert.match(authModal, /hackathon\.officer\.works@civicpulse\.org/);
    assert.match(authModal, /hackathon\.officer\.general@civicpulse\.org/);

    assert.match(authModal, /hackathon\.superadmin@civicpulse\.org/);
    assert.match(authModal, /hackathon\.admin\.roads@civicpulse\.org/);
    assert.match(authModal, /hackathon\.admin\.general@civicpulse\.org/);

    assert.match(authModal, /officer-hackathon-email-select/);
    assert.match(authModal, /officer-hackathon-password-select/);
    assert.match(authModal, /admin-hackathon-email-select/);
    assert.match(authModal, /admin-hackathon-password-select/);
    assert.match(authModal, /citizen-hackathon-account-select/);
    assert.match(authModal, /Hackathon Citizen Quick Select/);
    assert.match(authModal, /hackathon\.citizen@civicpulse\.org/);
    assert.match(authModal, /HackCitizen@2026!/);

    // Never expose existing staff passwords
    assert.equal(authModal.includes('Officer@123'), false);
    assert.equal(authModal.includes('Admin@123'), false);
  });
});

describe('2. Preserved isDemo Data-Isolation & End-to-End Hackathon Workflow', () => {
  const citizenToken = 'test-token-demo|citizen|hack-cit-01|none';
  const roadsOfficerToken = 'test-token-demo|officer|hack-off-roads|roads';
  const waterOfficerToken = 'test-token-demo|officer|hack-off-water|water';
  const roadsAdminToken = 'test-token-demo|department_admin|hack-adm-roads|roads';
  const waterAdminToken = 'test-token-demo|department_admin|hack-adm-water|water';
  const superAdminToken = 'test-token-demo|super_admin|hack-sa-01|none';

  test('Demo Citizen -> Roads Officer -> Roads Admin -> Super Admin workflow works and blocks cross-dept access', async () => {
    const createRes = await apiJson('/api/complaints', {
      method: 'POST',
      token: citizenToken,
      body: {
        title: 'Hackathon Pothole Report',
        description: 'Large pothole blocking main lane near bus stand.',
        category: 'roads',
        department: 'Roads & Infrastructure',
        departmentId: 'roads',
        visibility: 'PUBLIC',
      },
    });
    assert.equal(createRes.status, 201);
    assert.equal(createRes.data.complaint.isDemo, true);
    const complaintId = createRes.data.complaintId;

    const pngBase64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
    const uploadRes = await apiJson('/api/evidence/upload', {
      method: 'POST',
      token: citizenToken,
      body: {
        complaintId,
        visibility: 'PUBLIC',
        files: [{ name: 'road.png', type: 'image/png', base64: pngBase64 }],
      },
    });
    assert.equal(uploadRes.status, 201);
    assert.equal(uploadRes.data.files[0].isDemo, true);

    const officerInbox = await apiJson('/api/complaints', { token: roadsOfficerToken });
    assert.equal(officerInbox.status, 200);
    assert.ok(officerInbox.data.complaints.some((c) => c.id === complaintId));

    const patchRes = await apiJson(`/api/complaints/${complaintId}/status`, {
      method: 'PATCH',
      token: roadsOfficerToken,
      body: { status: 'IN_PROGRESS', remarks: 'Dispatching repair crew' },
    });
    assert.equal(patchRes.status, 200);

    // Cross-department rejection
    assert.equal((await apiJson(`/api/complaints/${complaintId}`, { token: waterOfficerToken })).status, 403);
    assert.equal((await apiJson(`/api/complaints/${complaintId}`, { token: waterAdminToken })).status, 403);

    // Roads Dept Admin & Demo Super Admin can view
    assert.equal((await apiJson(`/api/complaints/${complaintId}`, { token: roadsAdminToken })).status, 200);
    const saList = await apiJson('/api/complaints', { token: superAdminToken });
    assert.equal(saList.status, 200);
    assert.ok(saList.data.complaints.some((c) => c.id === complaintId));

    // Demo Super Admin blocked from /api/admin/users
    const blockedProvision = await apiJson('/api/admin/users', {
      method: 'POST',
      token: superAdminToken,
      body: { email: 'x@test.com', password: 'Password123', displayName: 'X', role: 'officer', departmentId: 'roads' },
    });
    assert.equal(blockedProvision.status, 403);
  });

  test('Demo Super Admin cannot access production complaints, evidence, audit logs, or user profiles; Real Super Admin retains production access', async () => {
    const realCitizenToken = 'test-token-citizen-realprod01';
    const realSuperAdminToken = 'test-token-super_admin-realsa01';

    const prodCreate = await apiJson('/api/complaints', {
      method: 'POST',
      token: realCitizenToken,
      body: {
        title: 'Production Water Main Issue',
        description: 'Production citizen complaint that demo Super Admin must never access.',
        category: 'water',
        department: 'Water Supply & Quality',
        departmentId: 'water',
        visibility: 'PRIVATE',
      },
    });
    assert.equal(prodCreate.status, 201);
    assert.equal(prodCreate.data.complaint.isDemo, false);
    const prodComplaintId = prodCreate.data.complaintId;

    const pngBase64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
    const prodUpload = await apiJson('/api/evidence/upload', {
      method: 'POST',
      token: realCitizenToken,
      body: {
        complaintId: prodComplaintId,
        visibility: 'PRIVATE',
        files: [{ name: 'prod.png', type: 'image/png', base64: pngBase64 }],
      },
    });
    assert.equal(prodUpload.status, 201);
    const prodEvidenceUrl = prodUpload.data.urls[0];

    assert.equal((await apiJson('/api/complaints', { token: superAdminToken })).data.complaints.some((c) => c.id === prodComplaintId), false);
    assert.equal((await apiJson(`/api/complaints/${prodComplaintId}`, { token: superAdminToken })).status, 403);
    assert.equal((await fetch(`${baseUrl}${prodEvidenceUrl}`, { headers: { Authorization: `Bearer ${superAdminToken}` } })).status, 403);
    assert.equal((await apiJson('/api/audit-logs', { token: superAdminToken })).data.auditLogs.some((l) => l.entityId === prodComplaintId), false);
    assert.deepEqual(await systemAdminService.getUsers({ role: 'super_admin', isDemo: true }), []);

    assert.equal((await apiJson(`/api/complaints/${prodComplaintId}`, { token: realSuperAdminToken })).status, 200);
    assert.equal((await fetch(`${baseUrl}${prodEvidenceUrl}`, { headers: { Authorization: `Bearer ${realSuperAdminToken}` } })).status, 200);
    assert.ok((await apiJson('/api/audit-logs', { token: realSuperAdminToken })).data.auditLogs.some((l) => l.entityId === prodComplaintId));
  });
});

describe('3. Firestore & Storage Rules & Legacy Compatibility Preserved', () => {
  test('firestore.rules and storage.rules remain intact with isDemo protections', () => {
    const fsRules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
    assert.match(fsRules, /function isDemo\(\)/);
    assert.match(fsRules, /function matchesDemoScope\(data\)/);
    assert.match(fsRules, /function canReadDemoScope\(data\)/);
    assert.match(fsRules, /match \/users\/\{userId\}[\s\S]*!isDemo\(\)/);
    assert.match(fsRules, /match \/system_config\/\{configId\}[\s\S]*!isDemo\(\)/);
    assert.match(fsRules, /allow delete: if !isDemo\(\) && isSuperAdmin\(\);/);

    const stRules = fs.readFileSync(path.resolve(process.cwd(), 'storage.rules'), 'utf8');
    assert.match(stRules, /function isDemo\(\)/);
    assert.match(stRules, /function matchesDemoComplaint\(complaintId\)/);
  });

  test('Legacy records without isDemo remain accessible to normal users and blocked for demo users; isDemo cannot be manipulated', async () => {
    memoryLocal.clear();
    const realCitizenToken = 'test-token-citizen-legacycit01';
    const realSuperAdminToken = 'test-token-super_admin-legacysa01';

    const legacyId = `LEGACY-${Date.now()}`;
    inMemoryComplaints.set(legacyId, {
      id: legacyId,
      complaintId: legacyId,
      grievanceId: legacyId,
      title: 'Legacy Production Complaint Without isDemo',
      description: 'Pre-existing complaint document missing the isDemo field.',
      category: 'roads',
      categoryId: 'roads',
      department: 'roads',
      departmentId: 'roads',
      visibility: 'PUBLIC',
      isSensitive: false,
      status: 'SUBMITTED',
      citizenId: 'legacycit01',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    assert.equal((await apiJson(`/api/complaints/${legacyId}`, { token: realSuperAdminToken })).status, 200);
    assert.equal((await apiJson(`/api/complaints/${legacyId}`, { token: realCitizenToken })).status, 200);
    assert.equal((await apiJson(`/api/complaints/${legacyId}`, { token: 'test-token-demo|super_admin|hack-sa-01|none' })).status, 403);
    assert.equal((await apiJson(`/api/complaints/${legacyId}`, { token: 'test-token-demo|citizen|hack-cit-01|none' })).status, 403);

    // Frontend grievanceService: legacy seed records remain visible to normal users, hidden from demo users
    localStorage.setItem('civicpulse_auth_session', JSON.stringify({ uid: 'cp-citizen-usr-01', role: 'citizen', isDemo: false }));
    const normalDeptList = await grievanceService.getDepartmentGrievances('roads');
    assert.ok(normalDeptList.some((g) => g.id === 'CP-2026-0002'));

    localStorage.setItem('civicpulse_auth_session', JSON.stringify({ uid: 'hack-off-roads', role: 'officer', departmentId: 'roads', isDemo: true }));
    const demoDeptList = await grievanceService.getDepartmentGrievances('roads');
    assert.equal(demoDeptList.some((g) => g.id === 'CP-2026-0002'), false);
  });

  test('subscribeToDepartmentGrievances, subscribeToActionableDepartmentGrievances, and subscribeToCitizenGrievances isolate demo vs normal records and sync via get*Grievances', async () => {
    memoryLocal.clear();

    const normalRecord = {
      id: 'CP-2026-7DBBE1FE6133',
      grievanceId: 'CP-2026-7DBBE1FE6133',
      citizenId: 'real-cit-1',
      departmentId: 'roads',
      title: 'Normal Legacy Road Complaint',
      status: 'SUBMITTED',
      isDuplicate: false,
      createdAt: new Date().toISOString(),
    };
    const demoRecord = {
      id: 'CP-2026-DEMO9999AABB',
      grievanceId: 'CP-2026-DEMO9999AABB',
      citizenId: 'hack-cit-1',
      departmentId: 'roads',
      title: 'Hackathon Demo Road Complaint',
      status: 'SUBMITTED',
      isDemo: true,
      isDuplicate: false,
      createdAt: new Date().toISOString(),
    };
    localStorage.setItem('civicpulse_grievances_db', JSON.stringify([normalRecord, demoRecord]));

    // 1. Hackathon Officer session sees ONLY demoRecord, never normalRecord
    localStorage.setItem('civicpulse_auth_session', JSON.stringify({ uid: 'hack-off-roads', role: 'officer', departmentId: 'roads', isDemo: true }));
    let demoInbox = [];
    const unsubDemo = grievanceService.subscribeToDepartmentGrievances('roads', (list) => {
      demoInbox = list;
    });
    await new Promise((r) => setTimeout(r, 30));
    unsubDemo();
    assert.equal(demoInbox.some((g) => g.id === 'CP-2026-DEMO9999AABB'), true);
    assert.equal(demoInbox.some((g) => g.id === 'CP-2026-7DBBE1FE6133'), false);

    // Every item in Hackathon Officer inbox opens cleanly via getGrievanceById
    const fetchedDemo = await grievanceService.getGrievanceById(demoInbox[0].id, {
      uid: 'hack-off-roads',
      role: 'officer',
      departmentId: 'roads',
      isDemo: true,
    });
    assert.equal(fetchedDemo?.id, 'CP-2026-DEMO9999AABB');

    // 2. Normal Officer session sees ONLY normalRecord, never demoRecord
    localStorage.setItem('civicpulse_auth_session', JSON.stringify({ uid: 'real-off-roads', role: 'officer', departmentId: 'roads', isDemo: false }));
    let normalInbox = [];
    const unsubNormal = grievanceService.subscribeToDepartmentGrievances('roads', (list) => {
      normalInbox = list;
    });
    await new Promise((r) => setTimeout(r, 30));
    unsubNormal();
    assert.equal(normalInbox.some((g) => g.id === 'CP-2026-7DBBE1FE6133'), true);
    assert.equal(normalInbox.some((g) => g.id === 'CP-2026-DEMO9999AABB'), false);

    // 3. Actionable subscription also isolates demo vs normal
    let actionableList = [];
    const unsubActionable = grievanceService.subscribeToActionableDepartmentGrievances('roads', (list) => {
      actionableList = list;
    });
    await new Promise((r) => setTimeout(r, 30));
    unsubActionable();
    assert.equal(actionableList.some((g) => g.id === 'CP-2026-DEMO9999AABB'), false);

    // 4. Remote Firestore-only complaint (not in localStorage) is delivered via getDepartmentGrievances / getCitizenGrievances
    const origGetDept = grievanceService.getDepartmentGrievances;
    const origGetCit = grievanceService.getCitizenGrievances;
    const remoteOnlyDemo = {
      id: 'CP-2026-REMOTEONLY01',
      grievanceId: 'CP-2026-REMOTEONLY01',
      citizenId: 'hack-cit-remote',
      departmentId: 'roads',
      title: 'Firestore-Only Demo Complaint',
      status: 'SUBMITTED',
      isDemo: true,
      isDuplicate: false,
      createdAt: new Date().toISOString(),
    };
    grievanceService.getDepartmentGrievances = async () => [remoteOnlyDemo];
    grievanceService.getCitizenGrievances = async () => [remoteOnlyDemo];
    try {
      localStorage.setItem('civicpulse_auth_session', JSON.stringify({ uid: 'hack-off-roads', role: 'officer', departmentId: 'roads', isDemo: true }));
      let remoteInbox = [];
      const unsubRemoteDept = grievanceService.subscribeToDepartmentGrievances('roads', (list) => {
        remoteInbox = list;
      });
      await new Promise((r) => setTimeout(r, 30));
      unsubRemoteDept();
      assert.equal(remoteInbox.some((g) => g.id === 'CP-2026-REMOTEONLY01'), true);

      let remoteCitizenList = [];
      const unsubRemoteCit = grievanceService.subscribeToCitizenGrievances('hack-cit-remote', (list) => {
        remoteCitizenList = list;
      });
      await new Promise((r) => setTimeout(r, 30));
      unsubRemoteCit();
      assert.equal(remoteCitizenList.some((g) => g.id === 'CP-2026-REMOTEONLY01'), true);
    } finally {
      grievanceService.getDepartmentGrievances = origGetDept;
      grievanceService.getCitizenGrievances = origGetCit;
    }
  });
});
