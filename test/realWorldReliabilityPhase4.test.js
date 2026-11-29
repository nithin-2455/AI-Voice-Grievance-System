/**
 * @file realWorldReliabilityPhase4.test.js
 * @description Focused verification suite for Phase 4: Real-World Integration & Reliability.
 * Tests:
 * 1. Officer SLA Extension Parameter Flexibility (positional vs object)
 * 2. SLA Extension Validation & Limits
 * 3. Citizen Evidence Retry & Ownership Authorization
 * 4. SLA Clock Continuation through Rework, Community Action, and Verification
 * 5. Admin Verification, Rejection, and Verified Resolution Closure
 */

import test, { describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { grievanceService } from '../src/services/firebase/grievanceService.js';
import { slaEngine } from '../src/services/governance/slaEngine.js';
import { COMPLAINT_STATUS, USER_ROLES, EXTENSION_LIMITS } from '../src/models/schema.js';

describe('Phase 4: Real-World Integration & Reliability', () => {

  const citizenUser = {
    uid: 'citizen_p4_001',
    displayName: 'Aarav Kumar',
    role: USER_ROLES.CITIZEN,
    email: 'aarav@example.com',
  };

  const otherCitizenUser = {
    uid: 'citizen_p4_999',
    displayName: 'Imposter Citizen',
    role: USER_ROLES.CITIZEN,
    email: 'imposter@example.com',
  };

  const officerUser = {
    uid: 'officer_p4_001',
    displayName: 'Eng. Rajesh Raman',
    role: USER_ROLES.OFFICER,
    departmentId: 'drainage',
  };

  const adminUser = {
    uid: 'admin_p4_001',
    displayName: 'S. K. Verma',
    role: USER_ROLES.DEPARTMENT_ADMIN,
    departmentId: 'drainage',
  };

  let testGrievanceId;

  beforeEach(async () => {
    // Create a base grievance
    const result = await grievanceService.createGrievance(citizenUser, {
      title: 'Water Main Break on North Avenue',
      description: 'Major underground pipeline burst flooding roadway near post office.',
      categoryId: 'drainage',
      district: 'Salem',
      village: 'Suramangalam',
      landmark: 'Near Old Post Office',
      locationSource: 'MANUAL',
      visibility: 'PUBLIC',
      isSensitive: false,
    });
    testGrievanceId = result.id;
  });

  // ==========================================================================
  // 1. Officer SLA Extension Request Signature Flexibility & Limits
  // ==========================================================================
  describe('1. Officer SLA Extension Request Handling', () => {

    test('accepts positional parameters (hours, reason) from officer UI', async () => {
      const res = await grievanceService.requestSLAExtension(
        testGrievanceId,
        officerUser,
        12,
        'Awaiting specialized replacement pipeline couplings from regional warehouse.'
      );

      assert.equal(res.grievanceId, testGrievanceId);
      assert.equal(res.status, 'PENDING');
      assert.equal(res.requestedHours, 12);
      assert.equal(res.reason, 'Awaiting specialized replacement pipeline couplings from regional warehouse.');
    });

    test('accepts object payload ({ requestedHours, reason }) from API/service callers', async () => {
      const res = await grievanceService.requestSLAExtension(
        testGrievanceId,
        officerUser,
        {
          requestedHours: 8,
          reason: 'Heavy monsoon rains preventing excavation work safely.',
        }
      );

      assert.equal(res.grievanceId, testGrievanceId);
      assert.equal(res.status, 'PENDING');
      assert.equal(res.requestedHours, 8);
      assert.equal(res.reason, 'Heavy monsoon rains preventing excavation work safely.');
    });

    test('rejects non-positive or invalid extension hours', async () => {
      await assert.rejects(
        async () => {
          await grievanceService.requestSLAExtension(testGrievanceId, officerUser, 0, 'Zero hours test');
        },
        /specify a valid extension duration/i
      );

      await assert.rejects(
        async () => {
          await grievanceService.requestSLAExtension(testGrievanceId, officerUser, -5, 'Negative hours test');
        },
        /specify a valid extension duration/i
      );

      await assert.rejects(
        async () => {
          await grievanceService.requestSLAExtension(testGrievanceId, officerUser, 'abc', 'NaN hours test');
        },
        /specify a valid extension duration/i
      );
    });

    test('rejects empty or whitespace-only extension reasons', async () => {
      await assert.rejects(
        async () => {
          await grievanceService.requestSLAExtension(testGrievanceId, officerUser, 12, '   ');
        },
        /Mandatory justification reason is required/i
      );
    });

    test('enforces MAX_EXTENSIONS_PER_COMPLAINT cap', async () => {
      // Set extension count to MAX
      const g = await grievanceService.getGrievanceById(testGrievanceId);
      g.extensionCount = EXTENSION_LIMITS.MAX_EXTENSIONS_PER_COMPLAINT;

      await assert.rejects(
        async () => {
          await grievanceService.requestSLAExtension(testGrievanceId, officerUser, 4, 'Extra extension');
        },
        /Extension limit reached/i
      );
    });
  });

  // ==========================================================================
  // 2. Citizen Evidence Retry & Authorization
  // ==========================================================================
  describe('2. Citizen Evidence Retry & Upload Security', () => {

    test('allows legitimate complaint owner to retry failed evidence upload', async () => {
      // Simulate failed initial upload
      const g = await grievanceService.getGrievanceById(testGrievanceId);
      g.evidenceStatus = 'UPLOAD_FAILED';
      g.evidenceUploadError = 'Network timeout';

      const mockFiles = [
        { name: 'photo_retry_1.jpg', size: 1024, type: 'image/jpeg' },
      ];

      const updated = await grievanceService.retryEvidenceUpload(testGrievanceId, citizenUser, mockFiles);

      assert.equal(updated.evidenceStatus, 'ATTACHED');
      assert.equal(updated.evidenceUploadError, null);
      assert.ok(Array.isArray(updated.mediaUrls));
      assert.ok(updated.mediaUrls.length > 0);
    });

    test('blocks unauthorized citizen from attaching evidence to another user grievance', async () => {
      const mockFiles = [{ name: 'hack.jpg', size: 500, type: 'image/jpeg' }];

      await assert.rejects(
        async () => {
          await grievanceService.retryEvidenceUpload(testGrievanceId, otherCitizenUser, mockFiles);
        },
        /Forbidden: You can only upload evidence to your own complaints/i
      );
    });

    test('rejects retry upload with empty file list', async () => {
      await assert.rejects(
        async () => {
          await grievanceService.retryEvidenceUpload(testGrievanceId, citizenUser, []);
        },
        /No evidence files provided/i
      );
    });
  });

  // ==========================================================================
  // 3. Complete Lifecycle & SLA Clock Continuation
  // ==========================================================================
  describe('3. Lifecycle Progression & SLA Clock Continuation', () => {

    test('resolution SLA clock runs through SUBMITTED, SEEN, and RESOLUTION_SUBMITTED', async () => {
      const g = await grievanceService.getGrievanceById(testGrievanceId);

      // 1. Initial State: SUBMITTED
      let sla = slaEngine.evaluateResolutionSLA(g);
      assert.equal(sla.isStopped, false);
      assert.equal(sla.isUnderVerification, false);

      // 2. Officer Marks as SEEN
      await grievanceService.markGrievanceAsSeen(testGrievanceId, officerUser);
      const seenG = await grievanceService.getGrievanceById(testGrievanceId);
      sla = slaEngine.evaluateResolutionSLA(seenG);
      assert.equal(sla.isStopped, false);

      // 3. Officer Submits Resolution Proof
      await grievanceService.submitResolutionEvidence(testGrievanceId, officerUser, {
        remarks: 'Replaced broken flange and reinforced cement bedding.',
        afterMediaUrls: ['resolutions/test/photo_after.jpg'],
      });
      const resG = await grievanceService.getGrievanceById(testGrievanceId);
      assert.ok([COMPLAINT_STATUS.VERIFICATION, COMPLAINT_STATUS.RESOLUTION_SUBMITTED].includes(resG.status));
      assert.equal(resG.verifiedResolvedAt, null);

      sla = slaEngine.evaluateResolutionSLA(resG);
      // SLA resolution clock MUST NOT STOP while under verification
      assert.equal(sla.isStopped, false, 'Clock must remain running during resolution review');
      assert.equal(sla.isUnderVerification, true);
    });

    test('Admin rework keeps complaint active, sets reworkRequired, and continues SLA clock', async () => {
      // Move grievance to verification
      await grievanceService.markGrievanceAsSeen(testGrievanceId, officerUser);
      await grievanceService.submitResolutionEvidence(testGrievanceId, officerUser, {
        remarks: 'Patched temporary leak.',
        afterMediaUrls: ['resolutions/test/after1.jpg'],
      });

      // Admin reviews and orders REWORK
      const reworkResult = await grievanceService.verifyResolution(testGrievanceId, adminUser, {
        approved: false,
        reworkReason: 'Excavation trench was not backfilled with gravel. Resurface properly.',
      });

      assert.equal(reworkResult.status, COMPLAINT_STATUS.IN_PROGRESS);
      assert.equal(reworkResult.reworkRequired, true);
      assert.equal(reworkResult.verifiedResolvedAt, null);

      const updatedReworkG = await grievanceService.getGrievanceById(testGrievanceId);
      assert.equal(updatedReworkG.reworkCount, 1);

      // Evaluate SLA: clock must continue
      const sla = slaEngine.evaluateResolutionSLA(updatedReworkG);
      assert.equal(sla.isStopped, false, 'Clock must continue when rework is demanded');
      assert.equal(sla.isUnderVerification, false);
    });

    test('Admin approval marks VERIFIED_RESOLVED and halts SLA clock', async () => {
      // Move grievance to verification
      await grievanceService.markGrievanceAsSeen(testGrievanceId, officerUser);
      await grievanceService.submitResolutionEvidence(testGrievanceId, officerUser, {
        remarks: 'Excavation completed, pipe replaced, road resurfaced.',
        afterMediaUrls: ['resolutions/test/final_road.jpg'],
      });

      // Admin approves
      const approvedResult = await grievanceService.verifyResolution(testGrievanceId, adminUser, {
        approved: true,
        verificationNote: 'Inspected on-site. Work matches municipal specifications.',
      });

      assert.equal(approvedResult.status, COMPLAINT_STATUS.VERIFIED_RESOLVED);
      assert.ok(approvedResult.verifiedResolvedAt, 'verifiedResolvedAt must be set');

      const updatedApprovedG = await grievanceService.getGrievanceById(testGrievanceId);
      assert.equal(updatedApprovedG.verifiedById, adminUser.uid);

      // Evaluate SLA: clock MUST BE STOPPED
      const sla = slaEngine.evaluateResolutionSLA(updatedApprovedG);
      assert.equal(sla.isStopped, true, 'Clock must stop when verified resolved');
      assert.equal(sla.thresholdStatus, 'MET');
    });

    test('Anti-self-approval rule prevents officer from approving their own work', async () => {
      // Move grievance to RESOLUTION_SUBMITTED with officerUser as submitter
      await grievanceService.markGrievanceAsSeen(testGrievanceId, officerUser);
      await grievanceService.submitResolutionEvidence(testGrievanceId, officerUser, {
        remarks: 'Finished fixing.',
        afterMediaUrls: ['resolutions/test/proof.jpg'],
      });

      // If an officer who happens to hold admin credentials tries to verify their own submission:
      const dualRoleOfficerAdmin = {
        uid: officerUser.uid,
        displayName: 'Officer Admin',
        role: USER_ROLES.DEPARTMENT_ADMIN,
        departmentId: 'drainage',
      };

      await assert.rejects(
        async () => {
          await grievanceService.verifyResolution(testGrievanceId, dualRoleOfficerAdmin, {
            approved: true,
          });
        },
        /cannot verify or approve your own submitted resolution evidence/i
      );
    });
  });
});
