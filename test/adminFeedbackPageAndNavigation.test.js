/**
 * @file adminFeedbackPageAndNavigation.test.js
 * @description Automated verification test suite for Admin Officer Feedback Page:
 * 1. Verifies citizen feedback creation and storage in persistent store
 * 2. Verifies adminNav configuration contains Officer Feedback with proper route and labelKey
 * 3. Verifies i18n localization dictionaries (en, ta, hi, kn) include navigation.officerFeedback
 * 4. Verifies RBAC data isolation (Super Admin vs Department Admin vs Officer/Citizen)
 * 5. Verifies officer performance summaries are calculated strictly from actual stored data
 * 6. Verifies empty state safety without fabricated data
 */

import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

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
import { feedbackService } from '../src/services/governance/feedbackService.js';
import { USER_ROLES, COMPLAINT_STATUS } from '../src/models/schema.js';
import enTranslations from '../src/i18n/translations/en.js';
import taTranslations from '../src/i18n/translations/ta.js';
import hiTranslations from '../src/i18n/translations/hi.js';
import knTranslations from '../src/i18n/translations/kn.js';

describe('Admin Officer Feedback Page & Navigation Verification', () => {
  let citizenUser;
  let roadsOfficer;
  let drainageOfficer;
  let roadsAdmin;
  let drainageAdmin;
  let superAdmin;

  async function getOrCreateCitizen(email, name) {
    try {
      return await authService.register(email, 'Pass@123456', name);
    } catch {
      return await authService.login(email, 'Pass@123456', 'citizen');
    }
  }

  beforeEach(async () => {
    delete mockStorage['civicpulse_notifications_db'];
    delete mockStorage['civicpulse_grievances_db'];
    delete mockStorage['civicpulse_feedback_db'];
    delete mockStorage['civicpulse_extensions_db'];

    citizenUser = await getOrCreateCitizen('citizen.feedback.admin@example.com', 'Kavitha Ram');
    roadsOfficer = await authService.login('officer.roads@civicpulse.org', 'Officer@123', 'officer');
    drainageOfficer = await authService.login('officer.drainage@civicpulse.org', 'Officer@123', 'officer');
    roadsAdmin = await authService.login('admin.roads@civicpulse.org', 'Admin@123', 'admin');
    drainageAdmin = await authService.login('admin.drainage@civicpulse.org', 'Admin@123', 'admin');
    superAdmin = await authService.login('admin@civicpulse.org', 'Admin@123', 'admin');
  });

  async function createClosedComplaint(citizen, officer, admin, categoryId = 'roads') {
    const intake = await grievanceService.createGrievance(citizen, {
      title: 'Pothole on Cross Street',
      description: 'Dangerous pothole requiring urgent repair.',
      categoryId,
      district: 'Salem',
      village: 'Hasthampatti',
      locationSource: 'MANUAL',
      landmark: 'Near Bus Stop',
    });

    const cid = intake.id;
    await grievanceService.markGrievanceAsSeen(cid, officer);
    await grievanceService.submitResolutionEvidence(cid, officer, {
      remarks: 'Pothole asphalted and repaired.',
      afterMediaUrls: ['https://storage.googleapis.com/test-bucket/after_repair.jpg'],
    });
    await grievanceService.verifyResolution(cid, admin, {
      approved: true,
      verificationNote: 'Inspected and verified road surface.',
    });
    await grievanceService.closeGrievance(cid, admin, {
      closureRemarks: 'Formal administrative closure completed.',
    });

    return cid;
  }

  describe('1. Sidebar Navigation & Translation Keys', () => {
    it('verifies en.js, ta.js, hi.js, kn.js contain navigation.officerFeedback', () => {
      assert.strictEqual(enTranslations.navigation.officerFeedback, 'Officer Feedback');
      assert.ok(taTranslations.navigation.officerFeedback, 'Tamil translation exists');
      assert.ok(hiTranslations.navigation.officerFeedback, 'Hindi translation exists');
      assert.ok(knTranslations.navigation.officerFeedback, 'Kannada translation exists');
    });

    it('verifies AppRoutes exports or configures /admin/feedback in adminNav', async () => {
      const fs = await import('fs');
      const appRoutesCode = fs.readFileSync('src/routes/AppRoutes.jsx', 'utf-8');

      assert.ok(appRoutesCode.includes("to: '/admin/feedback'"), 'adminNav includes /admin/feedback');
      assert.ok(appRoutesCode.includes("label: 'Officer Feedback'"), 'adminNav has Officer Feedback label');
      assert.ok(appRoutesCode.includes("labelKey: 'navigation.officerFeedback'"), 'adminNav has correct labelKey');
      assert.ok(appRoutesCode.includes('<Route path="feedback" element={<AdminFeedbackPage />} />'), 'AppRoutes configures feedback route');
    });
  });

  describe('2. Citizen Feedback Submission & Persistent Storage Trace', () => {
    it('traces citizen feedback submission to persistent storage and complaints record', async () => {
      const cid = await createClosedComplaint(citizenUser, roadsOfficer, roadsAdmin, 'roads');

      const feedbackResponses = {
        q1_service_rating: 5,
        q2_timeframe: 'Yes',
        q3_professionalism: 5,
        q4_updates_communication: 4,
        q5_resolution_satisfaction: 5,
        q6_resolved_as_explained: 'Yes',
        q7_overall_experience: 5,
      };

      const result = await feedbackService.submitFeedback(cid, citizenUser, feedbackResponses);

      assert.ok(result.success, 'Submission should succeed');
      assert.strictEqual(result.feedback.complaintId, cid);
      assert.strictEqual(result.feedback.citizenName, 'Kavitha Ram');
      assert.strictEqual(result.feedback.assignedOfficerId, roadsOfficer.uid);
      assert.strictEqual(result.feedback.departmentId, 'roads');
      assert.strictEqual(result.feedback.computedScores.averageStarRating, 4.8);

      // Verify persistent storage in localStorage
      const rawStored = localStorage.getItem('civicpulse_feedback_db');
      assert.ok(rawStored, 'Feedback must be persisted in civicpulse_feedback_db');
      const parsed = JSON.parse(rawStored);
      assert.strictEqual(parsed.length, 1);
      assert.strictEqual(parsed[0].feedbackId, `FEEDBACK_${cid}`);
      assert.strictEqual(parsed[0].responses.q1_service_rating, 5);
      assert.strictEqual(parsed[0].responses.q2_timeframe, 'Yes');

      // Verify complaint record updated
      const complaint = await grievanceService.getGrievanceById(cid, citizenUser);
      assert.strictEqual(complaint.hasFeedback, true);
      assert.strictEqual(complaint.feedbackId, `FEEDBACK_${cid}`);
    });
  });

  describe('3. Admin RBAC Scoping & Security Enforcement', () => {
    it('allows Super Admin to view all submitted feedback across all departments', async () => {
      const cidRoads = await createClosedComplaint(citizenUser, roadsOfficer, roadsAdmin, 'roads');
      const cidDrainage = await createClosedComplaint(citizenUser, drainageOfficer, drainageAdmin, 'drainage');

      const responses = {
        q1_service_rating: 4,
        q2_timeframe: 'Yes',
        q3_professionalism: 4,
        q4_updates_communication: 'Not applicable',
        q5_resolution_satisfaction: 4,
        q6_resolved_as_explained: 'Yes',
        q7_overall_experience: 4,
      };

      await feedbackService.submitFeedback(cidRoads, citizenUser, responses);
      await feedbackService.submitFeedback(cidDrainage, citizenUser, responses);

      // Super Admin retrieves all feedback
      const superAdminFeedback = await feedbackService.getAllFeedback(superAdmin, { departmentId: 'all' });
      assert.strictEqual(superAdminFeedback.length, 2);

      // Super Admin filters by roads
      const roadsOnly = await feedbackService.getAllFeedback(superAdmin, { departmentId: 'roads' });
      assert.strictEqual(roadsOnly.length, 1);
      assert.strictEqual(roadsOnly[0].departmentId, 'roads');

      // Super Admin filters by drainage
      const drainageOnly = await feedbackService.getAllFeedback(superAdmin, { departmentId: 'drainage' });
      assert.strictEqual(drainageOnly.length, 1);
      assert.strictEqual(drainageOnly[0].departmentId, 'drainage');
    });

    it('strictly confines Department Admin to their assigned department', async () => {
      const cidRoads = await createClosedComplaint(citizenUser, roadsOfficer, roadsAdmin, 'roads');
      const cidDrainage = await createClosedComplaint(citizenUser, drainageOfficer, drainageAdmin, 'drainage');

      const responses = {
        q1_service_rating: 5,
        q2_timeframe: 'Yes',
        q3_professionalism: 5,
        q4_updates_communication: 5,
        q5_resolution_satisfaction: 5,
        q6_resolved_as_explained: 'Yes',
        q7_overall_experience: 5,
      };

      await feedbackService.submitFeedback(cidRoads, citizenUser, responses);
      await feedbackService.submitFeedback(cidDrainage, citizenUser, responses);

      // Roads Admin only sees roads feedback
      const roadsAdminFeedback = await feedbackService.getAllFeedback(roadsAdmin);
      assert.strictEqual(roadsAdminFeedback.length, 1);
      assert.strictEqual(roadsAdminFeedback[0].departmentId, 'roads');

      // Roads Admin cannot request drainage feedback (throws Access Denied)
      await assert.rejects(
        async () => {
          await feedbackService.getAllFeedback(roadsAdmin, { departmentId: 'drainage' });
        },
        /Access Denied/
      );
    });

    it('denies officers and citizens from reading administrator feedback views', async () => {
      await assert.rejects(
        async () => {
          await feedbackService.getAllFeedback(roadsOfficer);
        },
        /Access Denied/
      );

      await assert.rejects(
        async () => {
          await feedbackService.getAllFeedback(citizenUser);
        },
        /Access Denied/
      );
    });
  });

  describe('4. Actual Stored Data Summaries & No Fabricated Data', () => {
    it('returns empty breakdown when no feedback exists without generating fake data', async () => {
      const emptyAnalytics = await feedbackService.getOfficerPerformanceAnalytics(superAdmin, { departmentId: 'all' });
      assert.strictEqual(emptyAnalytics.totalResponses, 0);
      assert.strictEqual(emptyAnalytics.averageServiceRating, 0);
      assert.strictEqual(emptyAnalytics.averageStarRating, 0);
      assert.deepStrictEqual(emptyAnalytics.officerBreakdown, []);
    });

    it('accurately groups officer ratings supported by actual submitted data', async () => {
      const cidRoads = await createClosedComplaint(citizenUser, roadsOfficer, roadsAdmin, 'roads');

      const responses = {
        q1_service_rating: 5,
        q2_timeframe: 'Yes',
        q3_professionalism: 5,
        q4_updates_communication: 4,
        q5_resolution_satisfaction: 5,
        q6_resolved_as_explained: 'Yes',
        q7_overall_experience: 5,
      };

      await feedbackService.submitFeedback(cidRoads, citizenUser, responses);

      const analytics = await feedbackService.getOfficerPerformanceAnalytics(superAdmin, { departmentId: 'all' });
      assert.strictEqual(analytics.totalResponses, 1);
      assert.strictEqual(analytics.averageServiceRating, 5);
      assert.strictEqual(analytics.officerBreakdown.length, 1);

      const evaluatedOfficer = analytics.officerBreakdown[0];
      assert.strictEqual(evaluatedOfficer.officerId, roadsOfficer.uid);
      assert.strictEqual(evaluatedOfficer.responseCount, 1);
      assert.strictEqual(evaluatedOfficer.averageServiceRating, 5);
      assert.strictEqual(evaluatedOfficer.averageProfessionalism, 5);
      assert.strictEqual(evaluatedOfficer.averageResolutionSatisfaction, 5);
      assert.strictEqual(evaluatedOfficer.averageOverallExperience, 5);
    });
  });
});
