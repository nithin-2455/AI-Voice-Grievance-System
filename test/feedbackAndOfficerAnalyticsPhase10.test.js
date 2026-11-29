/**
 * @file feedbackAndOfficerAnalyticsPhase10.test.js
 * @description Comprehensive Phase 10 Test Suite:
 * - Seven exact question definitions and validation rules
 * - Required answer validation and prohibition of free-text comment fields
 * - Citizen ownership and authentication gate
 * - Formal closure (CLOSED) requirement gate
 * - Deterministic single-submission duplicate prevention
 * - Feedback persistence, computed ratings, and confirmation notifications
 * - Read authorization and RBAC boundaries (officer retaliation prevention)
 * - Department-scoped vs Super Admin performance analytics
 * - Transparent handling of unassigned officer queues
 * - Metric aggregation accuracy (means, counts, distributions, trends)
 * - Empty analytics safety (no NaNs)
 * - Full complaint lifecycle & SLA regression
 */

import { describe, it, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { terminate } from 'firebase/firestore';
import { db } from '../src/services/firebase/firebaseConfig.js';

// Mock localStorage for Node.js test environment
const mockStorage = {};
global.localStorage = {
  getItem: (k) => mockStorage[k] || null,
  setItem: (k, v) => { mockStorage[k] = String(v); },
  removeItem: (k) => { delete mockStorage[k]; },
  clear: () => { for (const k in mockStorage) delete mockStorage[k]; },
};

import { authService } from '../src/services/firebase/authService.js';
import { grievanceService } from '../src/services/firebase/grievanceService.js';
import { notificationService } from '../src/services/governance/notificationService.js';
import { feedbackService } from '../src/services/governance/feedbackService.js';
import {
  USER_ROLES,
  COMPLAINT_STATUS,
  FEEDBACK_QUESTIONS,
  NOTIFICATION_TYPES,
} from '../src/models/schema.js';

describe('Phase 10: Citizen Feedback & Officer Performance Analytics', () => {
  let citizenUser;
  let otherCitizenUser;
  let roadsOfficer;
  let roadsAdmin;
  let waterAdmin;
  let superAdmin;

  after(async () => {
    if (db) {
      try {
        await terminate(db);
      } catch (_) {}
    }
  });

  async function getOrCreateCitizen(email, name) {
    try {
      return await authService.register(email, 'Pass@123456', name);
    } catch {
      return await authService.login(email, 'Pass@123456', 'citizen');
    }
  }

  const validResponses = {
    q1_service_rating: 5,
    q2_timeframe: 'Yes',
    q3_professionalism: 5,
    q4_updates_communication: 4,
    q5_resolution_satisfaction: 5,
    q6_resolved_as_explained: 'Yes',
    q7_overall_experience: 5,
  };

  beforeEach(async () => {
    delete mockStorage['civicpulse_notifications_db'];
    delete mockStorage['civicpulse_grievances_db'];
    delete mockStorage['civicpulse_feedback_db'];
    delete mockStorage['civicpulse_extensions_db'];

    citizenUser = await getOrCreateCitizen('citizen.feedback@example.com', 'Ravi Kumar');
    otherCitizenUser = await getOrCreateCitizen('other.citizen@example.com', 'Priya Sundaram');
    roadsOfficer = await authService.login('officer.roads@civicpulse.org', 'Officer@123', 'officer');
    roadsAdmin = await authService.login('admin.roads@civicpulse.org', 'Admin@123', 'admin');
    waterAdmin = await authService.login('admin.water@civicpulse.org', 'Admin@123', 'admin');
    superAdmin = await authService.login('admin@civicpulse.org', 'Admin@123', 'admin');
  });

  // Helper to advance complaint from intake to CLOSED
  async function createClosedComplaint(citizen, officer, admin, categoryId = 'roads') {
    const intake = await grievanceService.createGrievance(citizen, {
      title: 'Pothole on Main Road',
      description: 'Dangerous pothole near the bus stand requiring urgent repair.',
      categoryId,
      district: 'Salem',
      village: 'Hasthampatti',
      locationSource: 'MANUAL',
      landmark: 'Near Central Bus Stand',
    });

    const cid = intake.id;

    // Officer sees and acknowledges (Response SLA clock halts)
    await grievanceService.markGrievanceAsSeen(cid, officer);

    // Officer submits resolution evidence
    await grievanceService.submitResolutionEvidence(cid, officer, {
      remarks: 'Pothole asphalted and leveled with road surface.',
      afterMediaUrls: ['https://storage.googleapis.com/test-bucket/after_repair.jpg'],
    });

    // Admin verifies resolution (transitions to VERIFIED_RESOLVED)
    await grievanceService.verifyResolution(cid, admin, {
      approved: true,
      verificationNote: 'Field inspection confirmed pothole successfully repaired.',
    });

    // Admin performs final closure
    const closed = await grievanceService.closeGrievance(cid, admin, {
      closureRemarks: 'Work confirmed complete. File closed.',
    });

    return closed;
  }

  describe('1. Seven Exact Feedback Questions & Response Definitions', () => {
    it('defines exactly the seven required feedback questions with correct metadata', () => {
      assert.strictEqual(FEEDBACK_QUESTIONS.length, 7);

      const q1 = FEEDBACK_QUESTIONS.find((q) => q.number === 1);
      assert.strictEqual(q1.question, "How would you rate the officer's overall service?");
      assert.strictEqual(q1.type, 'stars');
      assert.strictEqual(q1.min, 1);
      assert.strictEqual(q1.max, 5);

      const q2 = FEEDBACK_QUESTIONS.find((q) => q.number === 2);
      assert.strictEqual(q2.question, "Was your complaint attended to within the expected timeframe?");
      assert.strictEqual(q2.type, 'single_choice');
      assert.deepStrictEqual(q2.options, ['Yes', 'No', 'Not sure']);

      const q3 = FEEDBACK_QUESTIONS.find((q) => q.number === 3);
      assert.strictEqual(q3.question, "How would you rate the officer's politeness and professionalism?");
      assert.strictEqual(q3.type, 'stars');

      const q4 = FEEDBACK_QUESTIONS.find((q) => q.number === 4);
      assert.strictEqual(
        q4.question,
        "Were you kept informed about the progress of your complaint, whenever updates were necessary?"
      );
      assert.strictEqual(q4.type, 'stars_or_na');
      assert.strictEqual(q4.naOption, 'Not applicable');

      const q5 = FEEDBACK_QUESTIONS.find((q) => q.number === 5);
      assert.strictEqual(q5.question, "How satisfied are you with the resolution of your complaint?");
      assert.strictEqual(q5.type, 'stars');

      const q6 = FEEDBACK_QUESTIONS.find((q) => q.number === 6);
      assert.strictEqual(q6.question, "Was your complaint resolved as explained to you?");
      assert.strictEqual(q6.type, 'single_choice');
      assert.deepStrictEqual(q6.options, ['Yes', 'Partially', 'No']);

      const q7 = FEEDBACK_QUESTIONS.find((q) => q.number === 7);
      assert.strictEqual(
        q7.question,
        "How would you rate your overall experience with the complaint resolution process?"
      );
      assert.strictEqual(q7.type, 'stars');
    });

    it('validates a complete, compliant set of seven answers', () => {
      assert.strictEqual(feedbackService.validateFeedbackResponses(validResponses), true);
    });

    it('accepts "Not applicable" for Question 4', () => {
      const naResponses = { ...validResponses, q4_updates_communication: 'Not applicable' };
      assert.strictEqual(feedbackService.validateFeedbackResponses(naResponses), true);
    });

    it('rejects submissions with missing or invalid star values', () => {
      assert.throws(
        () => feedbackService.validateFeedbackResponses({ ...validResponses, q1_service_rating: 0 }),
        /Question 1 is required/
      );
      assert.throws(
        () => feedbackService.validateFeedbackResponses({ ...validResponses, q3_professionalism: 6 }),
        /Question 3 is required/
      );
      assert.throws(
        () => feedbackService.validateFeedbackResponses({ ...validResponses, q5_resolution_satisfaction: 2.5 }),
        /Question 5 is required/
      );
      assert.throws(
        () => feedbackService.validateFeedbackResponses({ ...validResponses, q7_overall_experience: 'great' }),
        /Question 7 is required/
      );
    });

    it('rejects invalid single-choice responses for Q2 and Q6', () => {
      assert.throws(
        () => feedbackService.validateFeedbackResponses({ ...validResponses, q2_timeframe: 'Maybe' }),
        /Question 2 is required/
      );
      assert.throws(
        () => feedbackService.validateFeedbackResponses({ ...validResponses, q6_resolved_as_explained: 'Unclear' }),
        /Question 6 is required/
      );
    });

    it('strictly rejects any optional text feedback or comment fields', () => {
      assert.throws(
        () =>
          feedbackService.validateFeedbackResponses({
            ...validResponses,
            comment: 'Officer was very slow.',
          }),
        /Free-text field 'comment' is not permitted/
      );
      assert.throws(
        () =>
          feedbackService.validateFeedbackResponses({
            ...validResponses,
            feedbackText: 'Great service.',
          }),
        /Free-text field 'feedbackText' is not permitted/
      );
    });
  });

  describe('2. Citizen Ownership & Closed Complaint Gate', () => {
    it('allows only the verified complaint owner to submit feedback', async () => {
      const closed = await createClosedComplaint(citizenUser, roadsOfficer, roadsAdmin);

      await assert.rejects(
        async () => feedbackService.submitFeedback(closed.id, otherCitizenUser, validResponses),
        /Access Denied: Only the verified owner/
      );
    });

    it('rejects feedback submission if the complaint is not formally CLOSED', async () => {
      // Create intake in SUBMITTED status
      const intake = await grievanceService.createGrievance(citizenUser, {
        title: 'Water pipe leak',
        description: 'Water leaking in front of hospital.',
        categoryId: 'water',
        district: 'Salem',
        village: 'Hasthampatti',
        landmark: 'Near Hospital Gate',
      });

      await assert.rejects(
        async () => feedbackService.submitFeedback(intake.id, citizenUser, validResponses),
        /Feedback can only be submitted after formal administrative closure/
      );
    });

    it('rejects feedback submission even if complaint is VERIFIED_RESOLVED but not yet CLOSED', async () => {
      const intake = await grievanceService.createGrievance(citizenUser, {
        title: 'Road shoulder eroded',
        description: 'Road shoulder eroded after heavy rains.',
        categoryId: 'roads',
        district: 'Salem',
        village: 'Hasthampatti',
        landmark: 'Opposite Community Hall',
      });

      await grievanceService.markGrievanceAsSeen(intake.id, roadsOfficer);
      await grievanceService.submitResolutionEvidence(intake.id, roadsOfficer, {
        remarks: 'Road shoulder reinforced and tarred.',
        afterMediaUrls: ['https://storage.googleapis.com/test-bucket/after_repair.jpg'],
      });
      await grievanceService.verifyResolution(intake.id, roadsAdmin, {
        approved: true,
        verificationNote: 'Inspection confirmed road shoulder stabilized.',
      });

      // Verify it is currently VERIFIED_RESOLVED
      const record = await grievanceService.getGrievanceById(intake.id);
      assert.strictEqual(record.status, COMPLAINT_STATUS.VERIFIED_RESOLVED);

      await assert.rejects(
        async () => feedbackService.submitFeedback(intake.id, citizenUser, validResponses),
        /Cannot submit feedback: Complaint status is VERIFIED_RESOLVED/
      );
    });
  });

  describe('3. Single Submission & Duplicate Prevention Strategy', () => {
    it('submits feedback successfully and prevents duplicate submissions', async () => {
      const closed = await createClosedComplaint(citizenUser, roadsOfficer, roadsAdmin);

      const submission = await feedbackService.submitFeedback(closed.id, citizenUser, validResponses);
      assert.strictEqual(submission.success, true);
      assert.strictEqual(submission.feedbackId, `FEEDBACK_${closed.id}`);
      assert.strictEqual(submission.feedback.responses.q1_service_rating, 5);
      assert.strictEqual(submission.feedback.computedScores.averageStarRating, 4.8);

      // Verify grievance was updated with hasFeedback
      const updatedGrievance = await grievanceService.getGrievanceById(closed.id);
      assert.strictEqual(updatedGrievance.hasFeedback, true);
      assert.strictEqual(updatedGrievance.feedbackId, `FEEDBACK_${closed.id}`);

      // Attempting to submit a second time MUST throw duplicate error
      await assert.rejects(
        async () => feedbackService.submitFeedback(closed.id, citizenUser, validResponses),
        /Feedback has already been submitted for this complaint/
      );
    });

    it('delegates through grievanceService.submitFeedback cleanly', async () => {
      const closed = await createClosedComplaint(citizenUser, roadsOfficer, roadsAdmin);

      const res = await grievanceService.submitFeedback(closed.id, citizenUser, validResponses);
      assert.strictEqual(res.success, true);
      assert.strictEqual(res.feedback.complaintId, closed.id);
    });
  });

  describe('4. Confirmation Notifications & Idempotency', () => {
    it('dispatches closure notification with feedback invitation upon formal closure', async () => {
      const closed = await createClosedComplaint(citizenUser, roadsOfficer, roadsAdmin);

      const notifications = await notificationService.getNotifications(citizenUser);
      const inviteNotif = notifications.find((n) => n.type === NOTIFICATION_TYPES.FEEDBACK_INVITATION);
      assert.ok(inviteNotif, 'Citizen should receive feedback invitation notification');
      assert.strictEqual(inviteNotif.notificationId, `NOTIF_${closed.id}_FEEDBACK_INVITE`);
      assert.strictEqual(inviteNotif.recipientUid, citizenUser.uid);

      // Verify duplicate closure call does not create duplicate invite
      await notificationService.notifyComplaintClosed(closed, roadsAdmin);
      const notifsAfter = await notificationService.getNotifications(citizenUser);
      const inviteCount = notifsAfter.filter((n) => n.notificationId === `NOTIF_${closed.id}_FEEDBACK_INVITE`).length;
      assert.strictEqual(inviteCount, 1);
    });

    it('dispatches feedback confirmation notification after feedback submission', async () => {
      const closed = await createClosedComplaint(citizenUser, roadsOfficer, roadsAdmin);
      await feedbackService.submitFeedback(closed.id, citizenUser, validResponses);

      const notifs = await notificationService.getNotifications(citizenUser);
      const confirmNotif = notifs.find((n) => n.type === NOTIFICATION_TYPES.FEEDBACK_SUBMITTED);
      assert.ok(confirmNotif, 'Citizen should receive feedback submission confirmation');
      assert.strictEqual(confirmNotif.notificationId, `NOTIF_${closed.id}_FEEDBACK_SUBMITTED`);
    });
  });

  describe('5. Authorization & Read Security Boundaries', () => {
    it('allows submitting citizen to retrieve their submitted feedback', async () => {
      const closed = await createClosedComplaint(citizenUser, roadsOfficer, roadsAdmin);
      await feedbackService.submitFeedback(closed.id, citizenUser, validResponses);

      const retrieved = await feedbackService.getFeedbackByComplaintId(closed.id, citizenUser);
      assert.ok(retrieved);
      assert.strictEqual(retrieved.complaintId, closed.id);
      assert.strictEqual(retrieved.citizenId, citizenUser.uid);
    });

    it('allows Super Admin and assigned Department Admin to view feedback', async () => {
      const closed = await createClosedComplaint(citizenUser, roadsOfficer, roadsAdmin);
      await feedbackService.submitFeedback(closed.id, citizenUser, validResponses);

      const superRead = await feedbackService.getFeedbackByComplaintId(closed.id, superAdmin);
      assert.ok(superRead);

      const deptRead = await feedbackService.getFeedbackByComplaintId(closed.id, roadsAdmin);
      assert.ok(deptRead);
    });

    it('denies officers from reading feedback to prevent retaliation', async () => {
      const closed = await createClosedComplaint(citizenUser, roadsOfficer, roadsAdmin);
      await feedbackService.submitFeedback(closed.id, citizenUser, validResponses);

      await assert.rejects(
        async () => feedbackService.getFeedbackByComplaintId(closed.id, roadsOfficer),
        /Access Denied/
      );
    });

    it('denies unrelated citizens and other department admins from viewing feedback', async () => {
      const closed = await createClosedComplaint(citizenUser, roadsOfficer, roadsAdmin);
      await feedbackService.submitFeedback(closed.id, citizenUser, validResponses);

      await assert.rejects(
        async () => feedbackService.getFeedbackByComplaintId(closed.id, otherCitizenUser),
        /Access Denied/
      );

      await assert.rejects(
        async () => feedbackService.getFeedbackByComplaintId(closed.id, waterAdmin),
        /Access Denied/
      );
    });
  });

  describe('6. Officer Performance Analytics & RBAC Scoping', () => {
    it('denies non-administrative roles from accessing performance analytics', async () => {
      await assert.rejects(
        async () => feedbackService.getOfficerPerformanceAnalytics(citizenUser),
        /Access Denied: Officer performance analytics are restricted/
      );

      await assert.rejects(
        async () => feedbackService.getOfficerPerformanceAnalytics(roadsOfficer),
        /Access Denied: Officer performance analytics are restricted/
      );
    });

    it('restricts Department Admin to their assigned department scope', async () => {
      // Roads admin cannot request water analytics
      await assert.rejects(
        async () => feedbackService.getOfficerPerformanceAnalytics(roadsAdmin, { departmentId: 'water' }),
        /Access Denied: Department Admin for \(ROADS\) cannot view/
      );
    });

    it('returns structured empty metrics when no feedback exists', async () => {
      const emptyAnalytics = await feedbackService.getOfficerPerformanceAnalytics(superAdmin);
      assert.strictEqual(emptyAnalytics.totalResponses, 0);
      assert.strictEqual(emptyAnalytics.averageServiceRating, 0);
      assert.strictEqual(emptyAnalytics.averageProfessionalism, 0);
      assert.strictEqual(emptyAnalytics.averageResolutionSatisfaction, 0);
      assert.strictEqual(emptyAnalytics.averageOverallExperience, 0);
      assert.strictEqual(emptyAnalytics.averageStarRating, 0);
      assert.deepStrictEqual(emptyAnalytics.officerBreakdown, []);
      assert.deepStrictEqual(emptyAnalytics.departmentBreakdown, []);
    });

    it('accurately aggregates ratings across multiple complaints and officers', async () => {
      // Complaint 1: Roads with officer Murugan
      const c1 = await createClosedComplaint(citizenUser, roadsOfficer, roadsAdmin, 'roads');
      await feedbackService.submitFeedback(c1.id, citizenUser, {
        q1_service_rating: 5,
        q2_timeframe: 'Yes',
        q3_professionalism: 5,
        q4_updates_communication: 5,
        q5_resolution_satisfaction: 5,
        q6_resolved_as_explained: 'Yes',
        q7_overall_experience: 5,
      });

      // Complaint 2: Water with unassigned / general queue
      const c2Intake = await grievanceService.createGrievance(otherCitizenUser, {
        title: 'Water contamination',
        description: 'Muddy water coming from tap.',
        categoryId: 'water',
        district: 'Salem',
        village: 'Attur',
        landmark: 'Post Office Street',
      });
      // Citizen/Community action submits resolution evidence and waterAdmin verifies
      await grievanceService.submitResolutionEvidence(c2Intake.id, otherCitizenUser, {
        remarks: 'Emergency pipeline repair completed.',
        afterMediaUrls: ['https://storage.googleapis.com/test-bucket/after_water.jpg'],
      });
      await grievanceService.verifyResolution(c2Intake.id, waterAdmin, {
        approved: true,
        verificationNote: 'Water purity tested and certified.',
      });
      const c2Closed = await grievanceService.closeGrievance(c2Intake.id, waterAdmin, { closureRemarks: 'Mains flushed.' });

      await feedbackService.submitFeedback(c2Closed.id, otherCitizenUser, {
        q1_service_rating: 3,
        q2_timeframe: 'No',
        q3_professionalism: 3,
        q4_updates_communication: 'Not applicable',
        q5_resolution_satisfaction: 3,
        q6_resolved_as_explained: 'Partially',
        q7_overall_experience: 3,
      });

      // Super Admin Analytics (All departments)
      const superAnalytics = await feedbackService.getOfficerPerformanceAnalytics(superAdmin);
      assert.strictEqual(superAnalytics.totalResponses, 2);
      assert.strictEqual(superAnalytics.averageServiceRating, 4.0); // (5 + 3) / 2
      assert.strictEqual(superAnalytics.averageProfessionalism, 4.0);
      assert.strictEqual(superAnalytics.averageResolutionSatisfaction, 4.0);
      assert.strictEqual(superAnalytics.averageOverallExperience, 4.0);

      // Check Timeframe breakdown
      assert.strictEqual(superAnalytics.timeframeBreakdown.Yes, 1);
      assert.strictEqual(superAnalytics.timeframeBreakdown.No, 1);

      // Check Question 6 breakdown
      assert.strictEqual(superAnalytics.resolvedAsExplainedBreakdown.Yes, 1);
      assert.strictEqual(superAnalytics.resolvedAsExplainedBreakdown.Partially, 1);

      // Check officer breakdown contains Murugan and Unassigned
      assert.strictEqual(superAnalytics.officerBreakdown.length, 2);
      const murugan = superAnalytics.officerBreakdown.find((o) => o.officerId === roadsOfficer.uid);
      assert.ok(murugan);
      assert.strictEqual(murugan.responseCount, 1);
      assert.strictEqual(murugan.averageServiceRating, 5);

      const unassigned = superAnalytics.officerBreakdown.find((o) => o.officerId === null);
      assert.ok(unassigned, 'Unassigned officer queue should be handled transparently');
      assert.strictEqual(unassigned.responseCount, 1);
      assert.strictEqual(unassigned.averageServiceRating, 3);

      // Department Admin Analytics: Roads Admin only sees Roads complaint (1 response)
      const roadsAnalytics = await feedbackService.getOfficerPerformanceAnalytics(roadsAdmin);
      assert.strictEqual(roadsAnalytics.totalResponses, 1);
      assert.strictEqual(roadsAnalytics.averageServiceRating, 5);
      assert.strictEqual(roadsAnalytics.officerBreakdown.length, 1);

      // Department Admin Analytics: Water Admin only sees Water complaint (1 response)
      const waterAnalytics = await feedbackService.getOfficerPerformanceAnalytics(waterAdmin);
      assert.strictEqual(waterAnalytics.totalResponses, 1);
      assert.strictEqual(waterAnalytics.averageServiceRating, 3);
    });

    it('filters analytics accurately by district', async () => {
      const c1 = await createClosedComplaint(citizenUser, roadsOfficer, roadsAdmin, 'roads');
      await feedbackService.submitFeedback(c1.id, citizenUser, validResponses);

      // Salem District filter
      const salemAnalytics = await feedbackService.getOfficerPerformanceAnalytics(superAdmin, {
        district: 'Salem',
      });
      assert.strictEqual(salemAnalytics.totalResponses, 1);

      // Namakkal District filter (no responses)
      const namakkalAnalytics = await feedbackService.getOfficerPerformanceAnalytics(superAdmin, {
        district: 'Namakkal',
      });
      assert.strictEqual(namakkalAnalytics.totalResponses, 0);
    });
  });
});
