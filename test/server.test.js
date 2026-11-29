/**
 * @file server.test.js
 * @description Comprehensive unit and integration test suite for NagarMitra AI Express Backend.
 * Tests server health, authentication middleware, role authorization (RBAC),
 * request validation, Python service failure handling, and complaint/audit persistence.
 */

import test, { describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { app } from '../server/index.js';
import { config } from '../server/config/config.js';
import { mlClient, MLServiceError } from '../server/services/mlClient.js';
import { verifyToken } from '../server/services/firebaseAdmin.js';

let serverInstance;
let baseUrl;

before(async () => {
  // Start server on an ephemeral free port
  serverInstance = http.createServer(app);
  await new Promise(resolve => serverInstance.listen(0, resolve));
  const port = serverInstance.address().port;
  baseUrl = `http://127.0.0.1:${port}`;
});

after(async () => {
  if (serverInstance) {
    serverInstance.closeAllConnections?.();
    await new Promise(resolve => serverInstance.close(resolve));
  }
});

// ============================================================================
// 1. Server Health Endpoint Tests
// ============================================================================
describe('1. Server Health Endpoint', () => {
  test('GET /api/health returns 200 with service metadata and subsystem status', async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    assert.equal(res.status, 200);

    const body = await res.json();
    assert.equal(body.service, 'NagarMitra AI Express Backend');
    assert.ok(typeof body.uptimeSeconds === 'number');
    assert.ok(body.timestamp);
    assert.ok(body.subsystems);
    assert.ok(body.subsystems.firebaseAdmin);
    assert.ok(body.subsystems.pythonML);
  });
});

// ============================================================================
// 2. Authentication Middleware Tests
// ============================================================================
describe('2. Authentication Middleware', () => {
  test('verifyToken unpacks mock dev/test tokens in non-production mode', async () => {
    const citizen = await verifyToken('test-token-citizen-usr101');
    assert.equal(citizen.uid, 'usr101');
    assert.equal(citizen.role, 'citizen');

    const officer = await verifyToken('test-token-officer-off202-roads');
    assert.equal(officer.uid, 'off202');
    assert.equal(officer.role, 'officer');
    assert.equal(officer.department, 'roads');

    const admin = await verifyToken('test-token-super_admin-adm303');
    assert.equal(admin.role, 'super_admin');
  });

  test('POST /api/complaints rejects requests without Authorization header with 401', async () => {
    const res = await fetch(`${baseUrl}/api/complaints`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Broken road', description: 'Deep potholes on 5th main' })
    });
    assert.equal(res.status, 401);
    const body = await res.json();
    assert.equal(body.success, false);
    assert.match(body.error, /Unauthorized/i);
  });

  test('POST /api/complaints rejects malformed Authorization header with 401', async () => {
    const res = await fetch(`${baseUrl}/api/complaints`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Basic invalid-creds'
      },
      body: JSON.stringify({ title: 'Broken road', description: 'Deep potholes on 5th main' })
    });
    assert.equal(res.status, 401);
  });
});

// ============================================================================
// 3. Role Authorization (RBAC) Tests
// ============================================================================
describe('3. Role Authorization (RBAC)', () => {
  test('Citizen cannot transition grievance status (returns 403 Forbidden)', async () => {
    const res = await fetch(`${baseUrl}/api/complaints/GRV-TEST-001/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer test-token-citizen-c100'
      },
      body: JSON.stringify({ status: 'RESOLVED', remarks: 'Trying to self-resolve' })
    });
    assert.equal(res.status, 403);
    const body = await res.json();
    assert.equal(body.success, false);
    assert.match(body.error, /Forbidden/i);
    assert.equal(body.code, 'INSUFFICIENT_PERMISSIONS');
  });

  test('Frontend cannot spoof role by supplying "role: super_admin" in body', async () => {
    const res = await fetch(`${baseUrl}/api/complaints/GRV-TEST-001/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer test-token-citizen-c100'
      },
      body: JSON.stringify({
        status: 'RESOLVED',
        role: 'super_admin', // Spoofed role attempt
        user: { role: 'super_admin' }
      })
    });
    assert.equal(res.status, 403);
  });

  test('GET /api/audit-logs is forbidden for citizen and officer, permitted for super_admin', async () => {
    // 1. Citizen rejected
    const citizenRes = await fetch(`${baseUrl}/api/audit-logs`, {
      headers: { 'Authorization': 'Bearer test-token-citizen-c100' }
    });
    assert.equal(citizenRes.status, 403);

    // 2. Officer rejected
    const officerRes = await fetch(`${baseUrl}/api/audit-logs`, {
      headers: { 'Authorization': 'Bearer test-token-officer-off100-roads' }
    });
    assert.equal(officerRes.status, 403);

    // 3. Super Admin permitted
    const adminRes = await fetch(`${baseUrl}/api/audit-logs`, {
      headers: { 'Authorization': 'Bearer test-token-super_admin-adm100' }
    });
    assert.equal(adminRes.status, 200);
    const adminBody = await adminRes.json();
    assert.equal(adminBody.success, true);
    assert.ok(Array.isArray(adminBody.auditLogs));
  });
});

// ============================================================================
// 4. Request Validation Tests
// ============================================================================
describe('4. Request Validation', () => {
  test('POST /api/complaints rejects empty title or short description with 400', async () => {
    const res = await fetch(`${baseUrl}/api/complaints`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer test-token-citizen-c100'
      },
      body: JSON.stringify({ title: 'a', description: 'abc' })
    });
    assert.equal(res.status, 400);
    const body = await res.json();
    assert.equal(body.success, false);
    assert.ok(body.details.length >= 2);
  });

  test('PATCH /api/complaints/:id/status rejects invalid status with 400', async () => {
    const res = await fetch(`${baseUrl}/api/complaints/GRV-TEST-001/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer test-token-super_admin-adm100'
      },
      body: JSON.stringify({ status: 'FABRICATED_STATUS' })
    });
    assert.equal(res.status, 400);
    const body = await res.json();
    assert.equal(body.success, false);
    assert.match(body.error, /Invalid status/i);
  });

  test('POST /api/ai/predict rejects missing description with 400', async () => {
    const res = await fetch(`${baseUrl}/api/ai/predict`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({})
    });
    assert.equal(res.status, 400);
    const body = await res.json();
    assert.equal(body.success, false);
  });

  test('POST /api/ai/duplicate-check rejects missing newComplaint with 400', async () => {
    const res = await fetch(`${baseUrl}/api/ai/duplicate-check`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ candidateMasters: [] })
    });
    assert.equal(res.status, 400);
  });

  test('POST /api/ai/evaluate-pair rejects missing complaint objects with 400', async () => {
    const res = await fetch(`${baseUrl}/api/ai/evaluate-pair`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ complaint1: null })
    });
    assert.equal(res.status, 400);
  });

  test('POST /api/ai/hotspots rejects missing complaints array with 400', async () => {
    const res = await fetch(`${baseUrl}/api/ai/hotspots`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'OVERALL' })
    });
    assert.equal(res.status, 400);
  });

  test('POST /api/ai/severity rejects empty payload with 400', async () => {
    const res = await fetch(`${baseUrl}/api/ai/severity`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({})
    });
    assert.equal(res.status, 400);
  });

  test('POST /api/ai/sla rejects empty payload with 400', async () => {
    const res = await fetch(`${baseUrl}/api/ai/sla`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({})
    });
    assert.equal(res.status, 400);
  });

  test('POST /api/ai/anomaly rejects empty payload with 400', async () => {
    const res = await fetch(`${baseUrl}/api/ai/anomaly`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({})
    });
    assert.equal(res.status, 400);
  });

  test('POST /api/ai/analyze-anomalies rejects missing windows array with 400', async () => {
    const res = await fetch(`${baseUrl}/api/ai/analyze-anomalies`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({})
    });
    assert.equal(res.status, 400);
  });
});

// ============================================================================
// 5. Python Service Failures & AI Coordinator Tests
// ============================================================================
describe('5. Python Service Failures & AI Coordinator', () => {
  test('AI coordinator never reports success when Python ML is unreachable or fails', async () => {
    const endpoints = [
      { path: '/api/ai/predict', body: { description: 'Streetlight pole broken near junction' } },
      { path: '/api/ai/duplicate-check', body: { newComplaint: { title: 'Broken pipe' }, candidateMasters: [] } },
      { path: '/api/ai/evaluate-pair', body: { complaint1: { title: 'Pothole' }, complaint2: { title: 'Pothole' } } },
      { path: '/api/ai/hotspots', body: { complaints: [{ latitude: 12.9, longitude: 77.6 }] } },
      { path: '/api/ai/severity', body: { description: 'Open manhole' } },
      { path: '/api/ai/sla', body: { description: 'Garbage dump' } },
      { path: '/api/ai/anomaly', body: { raw_report_count: 50 } },
      { path: '/api/ai/analyze-anomalies', body: { windows: [{ date: '2026-10-17' }] } }
    ];

    for (const ep of endpoints) {
      const res = await fetch(`${baseUrl}${ep.path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(ep.body)
      });

      const body = await res.json();
      if (res.status === 200) {
        assert.equal(body.success, true);
      } else {
        // If Python ML is offline or returned error, status MUST be 503, 502, or 504
        assert.ok([502, 503, 504].includes(res.status), `Expected 502/503/504 for ${ep.path}, got ${res.status}`);
        assert.equal(body.success, false);
        assert.ok(body.error);
      }
    }
  });

  test('mlClient correctly wraps and throws MLServiceError with HTTP status', async () => {
    await assert.rejects(
      async () => {
        await mlClient.predictCategory({ description: '' });
      },
      (err) => {
        assert.ok(err instanceof MLServiceError);
        assert.equal(err.statusCode, 400);
        return true;
      }
    );
  });
});

// ============================================================================
// 6. Firestore Access / Grievance Operations & Workflow Hardening Tests
// ============================================================================
describe('6. Grievance Lifecycle & Firestore Access', () => {
  let createdComplaintId = null;

  test('Authenticated citizen can create a grievance (POST /api/complaints)', async () => {
    const res = await fetch(`${baseUrl}/api/complaints`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer test-token-citizen-c555'
      },
      body: JSON.stringify({
        title: 'Severe Water Leakage on 4th Cross',
        description: 'Main pipeline burst causing continuous clean water flooding.',
        category: 'water_supply',
        department: 'Water Supply',
        latitude: 12.9716,
        longitude: 77.5946
      })
    });

    assert.equal(res.status, 201);
    const body = await res.json();
    assert.equal(body.success, true);
    assert.ok(body.complaintId);
    assert.equal(body.complaint.citizenId, 'c555');
    assert.equal(body.complaint.status, 'SUBMITTED');
    createdComplaintId = body.complaintId;
  });

  test('Citizen can query own grievances (GET /api/complaints)', async () => {
    const res = await fetch(`${baseUrl}/api/complaints`, {
      headers: { 'Authorization': 'Bearer test-token-citizen-c555' }
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.success, true);
    assert.ok(body.complaints.some(c => c.id === createdComplaintId));
  });

  test('Citizen cannot view another citizen private complaint (GET /api/complaints/:id returns 403)', async () => {
    const res = await fetch(`${baseUrl}/api/complaints/${createdComplaintId}`, {
      headers: { 'Authorization': 'Bearer test-token-citizen-other-citizen-999' }
    });
    assert.equal(res.status, 403);
    const body = await res.json();
    assert.equal(body.success, false);
    assert.match(body.error, /Forbidden/i);
  });

  test('Wrong department officer cannot modify complaint (returns 403 Forbidden)', async () => {
    const res = await fetch(`${baseUrl}/api/complaints/${createdComplaintId}/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer test-token-officer-offRoads-Roads'
      },
      body: JSON.stringify({
        status: 'IN_PROGRESS',
        remarks: 'Roads officer attempting to touch Water complaint.'
      })
    });

    assert.equal(res.status, 403);
  });

  test('Authorized officer can update complaint status to IN_PROGRESS', async () => {
    const res = await fetch(`${baseUrl}/api/complaints/${createdComplaintId}/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer test-token-officer-off999-Water Supply'
      },
      body: JSON.stringify({
        status: 'IN_PROGRESS',
        remarks: 'Repair squad dispatched to site.'
      })
    });

    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.success, true);
    assert.equal(body.complaint.status, 'IN_PROGRESS');
    assert.ok(body.complaint.history.some(h => h.toStatus === 'IN_PROGRESS'));
  });

  test('Workflow guard: Field officer cannot jump directly to CLOSED (returns 403)', async () => {
    const res = await fetch(`${baseUrl}/api/complaints/${createdComplaintId}/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer test-token-officer-off999-Water Supply'
      },
      body: JSON.stringify({
        status: 'CLOSED',
        remarks: 'Officer attempting to unilaterally close without admin verification.'
      })
    });

    assert.equal(res.status, 403);
  });

  test('Workflow guard: Admin cannot close a complaint before it is VERIFIED_RESOLVED (returns 400)', async () => {
    const res = await fetch(`${baseUrl}/api/complaints/${createdComplaintId}/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer test-token-department_admin-admWater-Water Supply'
      },
      body: JSON.stringify({
        status: 'CLOSED',
        remarks: 'Attempting to close while still IN_PROGRESS'
      })
    });

    assert.equal(res.status, 400);
    const body = await res.json();
    assert.match(body.error, /VERIFIED_RESOLVED/i);
  });

  test('Workflow progression: Officer submits resolution evidence (transitions to RESOLUTION_SUBMITTED)', async () => {
    const res = await fetch(`${baseUrl}/api/complaints/${createdComplaintId}/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer test-token-officer-off999-Water Supply'
      },
      body: JSON.stringify({
        status: 'RESOLUTION_SUBMITTED',
        remarks: 'Pipe replaced and water pressure stabilized. Photo attached.'
      })
    });

    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.complaint.status, 'RESOLUTION_SUBMITTED');
  });

  test('Workflow progression: Department Admin verifies resolution (transitions to VERIFIED_RESOLVED)', async () => {
    const res = await fetch(`${baseUrl}/api/complaints/${createdComplaintId}/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer test-token-department_admin-admWater-Water Supply'
      },
      body: JSON.stringify({
        status: 'VERIFIED_RESOLVED',
        remarks: 'Resolution evidence inspected and confirmed satisfactory.'
      })
    });

    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.complaint.status, 'VERIFIED_RESOLVED');
  });

  test('Workflow progression: Department Admin closes verified grievance (transitions to CLOSED)', async () => {
    const res = await fetch(`${baseUrl}/api/complaints/${createdComplaintId}/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer test-token-department_admin-admWater-Water Supply'
      },
      body: JSON.stringify({
        status: 'CLOSED',
        remarks: 'Citizen notified. Grievance officially closed in municipal records.'
      })
    });

    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.complaint.status, 'CLOSED');
  });

  test('Workflow guard: Once CLOSED, cannot arbitrarily modify status (returns 400)', async () => {
    const res = await fetch(`${baseUrl}/api/complaints/${createdComplaintId}/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer test-token-department_admin-admWater-Water Supply'
      },
      body: JSON.stringify({
        status: 'IN_PROGRESS',
        remarks: 'Attempting to put closed complaint back in progress.'
      })
    });

    assert.equal(res.status, 400);
    const body = await res.json();
    assert.match(body.error, /CLOSED complaint/i);
  });

  test('Audit log is recorded for complaint creation and status change', async () => {
    const res = await fetch(`${baseUrl}/api/audit-logs`, {
      headers: { 'Authorization': 'Bearer test-token-super_admin-adm100' }
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.ok(body.auditLogs.length >= 2);
    const actions = body.auditLogs.map(l => l.action);
    assert.ok(actions.includes('COMPLAINT_CREATED'));
    assert.ok(actions.includes('STATUS_CHANGED'));
  });
});

// ============================================================================
// 7. Production Security, Readiness Probes & Rate Limiting Tests
// ============================================================================
describe('7. Production Readiness & Security Tests', () => {
  test('GET /api/health/live returns 200 with alive status', async () => {
    const res = await fetch(`${baseUrl}/api/health/live`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.status, 'alive');
    assert.ok(typeof body.uptimeSeconds === 'number');
  });

  test('GET /api/health/ready returns readiness probe structure', async () => {
    const res = await fetch(`${baseUrl}/api/health/ready`);
    assert.ok([200, 503].includes(res.status));
    const body = await res.json();
    assert.ok('ready' in body);
    assert.ok(body.status);
    assert.ok(body.subsystems);
    assert.equal(body.subsystems.nodeServer, 'ready');
  });

  test('Standard API requests include RFC RateLimit headers', async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    assert.equal(res.status, 200);
    assert.ok(res.headers.get('ratelimit-limit'));
    assert.ok(res.headers.get('ratelimit-remaining'));
  });

  test('verifyToken strictly rejects mock/test tokens in production mode', async () => {
    const originalEnv = process.env.NODE_ENV;
    try {
      process.env.NODE_ENV = 'production';
      await assert.rejects(
        () => verifyToken('mock-token-citizen-123'),
        (err) => {
          assert.match(err.message, /mock tokens are strictly prohibited in production/i);
          return true;
        }
      );
      await assert.rejects(
        () => verifyToken('test-token-officer-456'),
        (err) => {
          assert.match(err.message, /mock tokens are strictly prohibited in production/i);
          return true;
        }
      );
    } finally {
      process.env.NODE_ENV = originalEnv;
    }
  });
});

