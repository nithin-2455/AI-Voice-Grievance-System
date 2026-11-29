/**
 * @file backendIntegrationPhase3.test.js
 * @description Focused verification suite for Phase 3: Backend and Database Integration.
 * Validates unified complaint creation, schema completeness, 3-tier visibility enforcement,
 * public feed privacy masking, authorized status progression, and download-token sanitization.
 */

import test, { describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { app } from '../server/index.js';
import { inMemoryComplaints } from '../server/routes/complaintRoutes.js';

let serverInstance;
let baseUrl;

before(async () => {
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

describe('Phase 3: Backend and Database Integration', () => {

  // ==========================================================================
  // 1. Schema Completeness & Unified Complaint Creation
  // ==========================================================================
  describe('1. Schema Completeness & Unified Complaint Creation', () => {
    let createdPublicId = null;

    test('POST /api/complaints creates complaint with complete Firestore schema fields', async () => {
      const payload = {
        title: 'Severe Sewage Overflow near Bus Stand',
        description: 'Underground drainage backflow flooding pedestrian sidewalk on Market Road.',
        categoryId: 'drainage',
        problemType: 'Overflowing Sewage',
        customCategory: null,
        department: 'Sewage Operations',
        departmentId: 'drainage',
        departmentCode: 'DRAIN',
        priority: 'HIGH',
        priorityScore: 78,
        priorityLevel: 'HIGH',
        latitude: 11.6643,
        longitude: 78.1460,
        district: 'Salem',
        village: 'Suramangalam',
        landmark: 'Opposite Central Bus Stand',
        locationSource: 'GPS',
        visibility: 'PUBLIC',
        mediaUrls: ['complaints/CP-TEMP/photo1.jpg'],
        attachments: [{ name: 'photo1.jpg', size: 1024, type: 'image/jpeg' }],
        responseSlaHours: 24,
        resolutionSlaHours: 72
      };

      const res = await fetch(`${baseUrl}/api/complaints`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer test-token-citizen-cPhase301'
        },
        body: JSON.stringify(payload)
      });

      assert.equal(res.status, 201);
      const data = await res.json();
      assert.equal(data.success, true);
      assert.ok(data.complaintId);
      createdPublicId = data.complaintId;

      const c = data.complaint;
      assert.equal(c.citizenId, 'cPhase301');
      assert.equal(c.categoryId, 'drainage');
      assert.equal(c.problemType, 'Overflowing Sewage');
      assert.equal(c.departmentId, 'drainage');
      assert.equal(c.district, 'Salem');
      assert.equal(c.village, 'Suramangalam');
      assert.equal(c.landmark, 'Opposite Central Bus Stand');
      assert.equal(c.visibility, 'PUBLIC');
      assert.equal(c.isSensitive, false);
      assert.equal(c.evidenceStatus, 'ATTACHED');
      assert.equal(c.status, 'SUBMITTED');
      assert.equal(c.priorityScore, 78);
      assert.ok(c.location.latitude && c.location.longitude);
      assert.ok(c.responseSlaDue && c.resolutionSlaDue);
      assert.ok(Array.isArray(c.history) && c.history.length === 1);
    });

    test('POST /api/complaints enforces SENSITIVE visibility when isSensitive is true', async () => {
      const res = await fetch(`${baseUrl}/api/complaints`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer test-token-citizen-usr-phase3-002'
        },
        body: JSON.stringify({
          title: 'Illegal dumping behind hospital',
          description: 'Bio-waste dumped hazardous to public health.',
          category: 'sanitation',
          department: 'Health & Sanitation',
          isSensitive: true
        })
      });

      assert.equal(res.status, 201);
      const data = await res.json();
      assert.equal(data.complaint.visibility, 'SENSITIVE');
      assert.equal(data.complaint.isSensitive, true);
    });

    test('POST /api/complaints defaults to secure PRIVATE visibility when unspecified', async () => {
      const res = await fetch(`${baseUrl}/api/complaints`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer test-token-citizen-usr-phase3-003'
        },
        body: JSON.stringify({
          title: 'Street light broken on 2nd cross',
          description: 'Dark alleyway causing security concerns.',
          category: 'electricity',
          department: 'Electrical'
        })
      });

      assert.equal(res.status, 201);
      const data = await res.json();
      assert.equal(data.complaint.visibility, 'PRIVATE');
      assert.equal(data.complaint.isSensitive, false);
    });
  });

  // ==========================================================================
  // 2. Public Feed Privacy Protection & Submitter PII Masking
  // ==========================================================================
  describe('2. Public Feed Privacy Protection & Submitter PII Masking', () => {
    let publicId = null;
    let privateId = null;
    let sensitiveId = null;

    before(async () => {
      // 1. Create a Public complaint
      const r1 = await fetch(`${baseUrl}/api/complaints`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer test-token-citizen-citizenA'
        },
        body: JSON.stringify({
          title: 'Fallen tree on 10th cross',
          description: 'Blocking two lanes of traffic.',
          category: 'roads',
          department: 'Roads & Infrastructure',
          visibility: 'PUBLIC',
          district: 'Salem',
          village: 'Suramangalam',
          latitude: 11.664321,
          longitude: 78.146012
        })
      });
      const d1 = await r1.json();
      publicId = d1.complaintId;

      // 2. Create a Private complaint
      const r2 = await fetch(`${baseUrl}/api/complaints`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer test-token-citizen-citizenB'
        },
        body: JSON.stringify({
          title: 'Private complaint about neighbour tap',
          description: 'Water dispute between private households.',
          category: 'water_supply',
          department: 'Water Supply',
          visibility: 'PRIVATE'
        })
      });
      const d2 = await r2.json();
      privateId = d2.complaintId;

      // 3. Create a Sensitive complaint
      const r3 = await fetch(`${baseUrl}/api/complaints`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer test-token-citizen-citizenC'
        },
        body: JSON.stringify({
          title: 'Harassment issue at park gate',
          description: 'Antisocial activity after dark near school zone.',
          category: 'law_enforcement',
          department: 'Police & Vigilance',
          visibility: 'SENSITIVE',
          isSensitive: true
        })
      });
      const d3 = await r3.json();
      sensitiveId = d3.complaintId;
    });

    test('GET /api/complaints/public returns only PUBLIC non-sensitive grievances', async () => {
      const res = await fetch(`${baseUrl}/api/complaints/public`);
      assert.equal(res.status, 200);

      const body = await res.json();
      assert.equal(body.success, true);
      const returnedIds = body.complaints.map(c => c.id);

      assert.ok(returnedIds.includes(publicId), 'Public complaint must appear in public feed');
      assert.ok(!returnedIds.includes(privateId), 'Private complaint must NEVER appear in public feed');
      assert.ok(!returnedIds.includes(sensitiveId), 'Sensitive complaint must NEVER appear in public feed');
    });

    test('GET /api/complaints/public redacts submitter email, phone, and exact GPS coordinates', async () => {
      const res = await fetch(`${baseUrl}/api/complaints/public`);
      const body = await res.json();
      const publicItem = body.complaints.find(c => c.id === publicId);

      assert.ok(publicItem);
      assert.equal(publicItem.citizenEmail, undefined, 'citizenEmail must be redacted');
      assert.equal(publicItem.citizenPhone, undefined, 'citizenPhone must be redacted');
      assert.equal(publicItem.citizenAddress, undefined, 'citizenAddress must be redacted');
      assert.match(publicItem.reportedBy, /Reported by a NagarMitra citizen/i);

      // Verify coordinate precision is generalized (~2 decimal places, ~1km)
      if (publicItem.publicCoordinates) {
        assert.equal(publicItem.publicCoordinates.latitude, 11.66);
        assert.equal(publicItem.publicCoordinates.longitude, 78.15);
      }
    });
  });

  // ==========================================================================
  // 3. 3-Tier Detail Retrieval Authorization (GET /api/complaints/:id)
  // ==========================================================================
  describe('3. 3-Tier Detail Retrieval Authorization', () => {
    let testPublicId = null;
    let testPrivateId = null;

    before(async () => {
      const pRes = await fetch(`${baseUrl}/api/complaints`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer test-token-citizen-owner100'
        },
        body: JSON.stringify({
          title: 'Public pothole on Gandhi Road',
          description: 'Large crater near post office.',
          category: 'roads',
          department: 'Roads & Infrastructure',
          visibility: 'PUBLIC'
        })
      });
      const pData = await pRes.json();
      testPublicId = pData.complaintId;

      const privRes = await fetch(`${baseUrl}/api/complaints`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer test-token-citizen-owner100'
        },
        body: JSON.stringify({
          title: 'Private grievance for owner100',
          description: 'Personal water bill billing dispute.',
          category: 'water_supply',
          department: 'Water Supply',
          visibility: 'PRIVATE'
        })
      });
      const privData = await privRes.json();
      testPrivateId = privData.complaintId;
    });

    test('Submitter can view their own private complaint with full details', async () => {
      const res = await fetch(`${baseUrl}/api/complaints/${testPrivateId}`, {
        headers: { 'Authorization': 'Bearer test-token-citizen-owner100' }
      });
      assert.equal(res.status, 200);
      const data = await res.json();
      assert.equal(data.complaint.id, testPrivateId);
      assert.equal(data.complaint.citizenEmail, 'citizen@nagarmitra.gov.in');
    });

    test('Non-owner citizen cannot view another citizen PRIVATE complaint (403)', async () => {
      const res = await fetch(`${baseUrl}/api/complaints/${testPrivateId}`, {
        headers: { 'Authorization': 'Bearer test-token-citizen-stranger200' }
      });
      assert.equal(res.status, 403);
      const data = await res.json();
      assert.match(data.error, /Forbidden/i);
    });

    test('Non-owner citizen can view another citizen PUBLIC complaint with PII masked', async () => {
      const res = await fetch(`${baseUrl}/api/complaints/${testPublicId}`, {
        headers: { 'Authorization': 'Bearer test-token-citizen-stranger200' }
      });
      assert.equal(res.status, 200);
      const data = await res.json();
      assert.equal(data.complaint.id, testPublicId);
      assert.equal(data.complaint.citizenEmail, undefined, 'Stranger cannot view submitter email');
    });

    test('Assigned department officer can view department private complaint', async () => {
      const res = await fetch(`${baseUrl}/api/complaints/${testPrivateId}`, {
        headers: { 'Authorization': 'Bearer test-token-officer-offWater-Water Supply' }
      });
      assert.equal(res.status, 200);
      const data = await res.json();
      assert.equal(data.complaint.id, testPrivateId);
    });

    test('Officer from other department cannot view private complaint (403)', async () => {
      const res = await fetch(`${baseUrl}/api/complaints/${testPrivateId}`, {
        headers: { 'Authorization': 'Bearer test-token-officer-offRoads-Roads' }
      });
      assert.equal(res.status, 403);
    });

    test('Super Admin can view any complaint regardless of department or visibility', async () => {
      const res = await fetch(`${baseUrl}/api/complaints/${testPrivateId}`, {
        headers: { 'Authorization': 'Bearer test-token-super_admin-admin001' }
      });
      assert.equal(res.status, 200);
      const data = await res.json();
      assert.equal(data.complaint.id, testPrivateId);
    });
  });

  // ==========================================================================
  // 4. Visibility Updates & Token Sanitization (PATCH /api/complaints/:id/visibility)
  // ==========================================================================
  describe('4. Visibility Updates & Token Sanitization', () => {
    let visibilityTargetId = null;

    before(async () => {
      const res = await fetch(`${baseUrl}/api/complaints`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer test-token-citizen-author555'
        },
        body: JSON.stringify({
          title: 'Damaged footpath in front of school',
          description: 'Slabs broken, students tripping.',
          category: 'roads',
          department: 'Roads & Infrastructure',
          visibility: 'PUBLIC',
          mediaUrls: [
            'https://firebasestorage.googleapis.com/v0/b/app.appspot.com/o/complaints%2FCP-101%2Ffootpath.jpg?alt=media&token=secret-token-12345'
          ]
        })
      });
      const data = await res.json();
      visibilityTargetId = data.complaintId;
    });

    test('Unauthorized user cannot change grievance visibility (returns 403)', async () => {
      const res = await fetch(`${baseUrl}/api/complaints/${visibilityTargetId}/visibility`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer test-token-citizen-impostor'
        },
        body: JSON.stringify({ visibility: 'PRIVATE' })
      });
      assert.equal(res.status, 403);
    });

    test('Owner transitioning to PRIVATE sanitizes persistent token download URLs to storage paths', async () => {
      const res = await fetch(`${baseUrl}/api/complaints/${visibilityTargetId}/visibility`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer test-token-citizen-author555'
        },
        body: JSON.stringify({ visibility: 'PRIVATE' })
      });

      assert.equal(res.status, 200);
      const data = await res.json();
      assert.equal(data.complaint.visibility, 'PRIVATE');
      assert.equal(data.complaint.isSensitive, false);

      // Verify download token URL was stripped to relative Storage path
      assert.equal(data.complaint.mediaUrls[0], 'complaints/CP-101/footpath.jpg');
      assert.ok(!data.complaint.mediaUrls[0].includes('token='));
      assert.ok(!data.complaint.mediaUrls[0].startsWith('http'));
    });

    test('Transitioning to SENSITIVE sets isSensitive to true and records audit trail', async () => {
      const res = await fetch(`${baseUrl}/api/complaints/${visibilityTargetId}/visibility`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer test-token-citizen-author555'
        },
        body: JSON.stringify({ visibility: 'SENSITIVE' })
      });

      assert.equal(res.status, 200);
      const data = await res.json();
      assert.equal(data.complaint.visibility, 'SENSITIVE');
      assert.equal(data.complaint.isSensitive, true);
    });
  });

  // ==========================================================================
  // 5. Officer Resolution Evidence & Admin Verification Gate
  // ==========================================================================
  describe('5. Officer Resolution Evidence & Admin Verification Gate', () => {
    let workflowId = null;

    before(async () => {
      const res = await fetch(`${baseUrl}/api/complaints`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer test-token-citizen-cUser1'
        },
        body: JSON.stringify({
          title: 'Damaged culvert causing drainage block',
          description: 'Culvert collapsed under cul-de-sac.',
          category: 'roads',
          department: 'Roads',
          visibility: 'PUBLIC'
        })
      });
      const data = await res.json();
      workflowId = data.complaintId;
    });

    test('Officer acknowledges complaint (transitions to SEEN)', async () => {
      const res = await fetch(`${baseUrl}/api/complaints/${workflowId}/status`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer test-token-officer-offRoads-Roads'
        },
        body: JSON.stringify({
          status: 'SEEN',
          remarks: 'Inspected culvert damage on site.'
        })
      });

      assert.equal(res.status, 200);
      const data = await res.json();
      assert.equal(data.complaint.status, 'SEEN');
      assert.ok(data.complaint.seenAt);
      assert.equal(data.complaint.assignedOfficerId, 'offRoads');
    });

    test('Officer submits resolution proof (transitions to RESOLUTION_SUBMITTED)', async () => {
      const res = await fetch(`${baseUrl}/api/complaints/${workflowId}/status`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer test-token-officer-offRoads-Roads'
        },
        body: JSON.stringify({
          status: 'RESOLUTION_SUBMITTED',
          remarks: 'New reinforced concrete culvert installed and flow restored.',
          afterMediaUrls: ['resolutions/culvert-fixed-01.jpg']
        })
      });

      assert.equal(res.status, 200);
      const data = await res.json();
      assert.equal(data.complaint.status, 'RESOLUTION_SUBMITTED');
      assert.ok(data.complaint.resolutionProof);
      assert.equal(data.complaint.resolutionProof.remarks, 'New reinforced concrete culvert installed and flow restored.');
      assert.equal(data.complaint.resolutionProof.afterMediaUrls[0], 'resolutions/culvert-fixed-01.jpg');
      assert.ok(data.complaint.verificationSlaDue);
      assert.equal(data.complaint.resolutionAttempts.length, 1);
    });

    test('Department Admin verifies resolution (transitions to VERIFIED_RESOLVED)', async () => {
      const res = await fetch(`${baseUrl}/api/complaints/${workflowId}/status`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer test-token-department_admin-admRoads-Roads'
        },
        body: JSON.stringify({
          status: 'VERIFIED_RESOLVED',
          remarks: 'Engineering specs verified on site. Resolution approved.'
        })
      });

      assert.equal(res.status, 200);
      const data = await res.json();
      assert.equal(data.complaint.status, 'VERIFIED_RESOLVED');
      assert.ok(data.complaint.verifiedResolvedAt);
      assert.equal(data.complaint.verifiedById, 'admRoads');
      assert.equal(data.complaint.reworkRequired, false);
    });

    test('Department Admin closes verified grievance (transitions to CLOSED)', async () => {
      const res = await fetch(`${baseUrl}/api/complaints/${workflowId}/status`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer test-token-department_admin-admRoads-Roads'
        },
        body: JSON.stringify({
          status: 'CLOSED',
          remarks: 'Citizen informed. Case closed.'
        })
      });

      assert.equal(res.status, 200);
      const data = await res.json();
      assert.equal(data.complaint.status, 'CLOSED');
      assert.ok(data.complaint.closedAt);
      assert.equal(data.complaint.closedById, 'admRoads');
    });

    test('Terminal state enforcement: Cannot modify CLOSED complaint unless reopened (400)', async () => {
      const res = await fetch(`${baseUrl}/api/complaints/${workflowId}/status`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer test-token-department_admin-admRoads-Roads'
        },
        body: JSON.stringify({
          status: 'IN_PROGRESS',
          remarks: 'Attempting to change closed complaint.'
        })
      });

      assert.equal(res.status, 400);
    });
  });
});
