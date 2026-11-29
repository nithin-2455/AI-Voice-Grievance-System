/**
 * @file notificationsPhase8.test.js
 * @description Comprehensive Phase 8 Test Suite:
 * - Citizen complaint lifecycle notifications (Submission, Acknowledgment, Evidence Submission, Rework, Verification, Closure, SLA Delay)
 * - Officer notifications (Assignment, Reassignment, Warnings 1 & 2, Escalation, Approaching SLA, Rework, Verification)
 * - Admin/Supervisor notifications (Awaiting verification, Escalation, Cross-department visibility)
 * - Strict RBAC & Department Isolation
 * - Idempotency & Duplicate Prevention
 * - Read/Unread State, Destination Routing, and Authorization Checks
 * - Communication Gateway Telemetry & External Channel Graceful Handling
 */

import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

// Set up mock localStorage for Node.js test environment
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
import { communicationGateway, DELIVERY_STATUS } from '../src/services/governance/communicationGateway.js';
import {
  USER_ROLES,
  COMPLAINT_STATUS,
  COMPLAINT_VISIBILITY,
  SEVERITY_LEVELS,
  NOTIFICATION_TYPES,
  NOTIFICATION_SEVERITY,
  ESCALATION_LEVELS,
} from '../src/models/schema.js';

describe('Phase 8: Notifications and Communication Integration', () => {
  let citizenUser;
  let otherCitizenUser;
  let roadsOfficer;
  let waterOfficer;
  let roadsAdmin;
  let waterAdmin;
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

    citizenUser = await getOrCreateCitizen('citizen8@example.com', 'Citizen Eight');
    otherCitizenUser = await getOrCreateCitizen('other8@example.com', 'Other Citizen');
    roadsOfficer = await authService.login('officer.roads@civicpulse.org', 'Officer@123', 'officer');
    waterOfficer = await authService.login('officer.water@civicpulse.org', 'Officer@123', 'officer');
    roadsAdmin = await authService.login('admin.roads@civicpulse.org', 'Admin@123', 'admin');
    waterAdmin = await authService.login('admin.water@civicpulse.org', 'Admin@123', 'admin');
    superAdmin = await authService.login('admin@civicpulse.org', 'Admin@123', 'admin');
  });

  describe('1. Citizen Complaint Lifecycle Notifications', () => {
    it('generates a submission notification for citizen upon filing a complaint', async () => {
      const grievance = await grievanceService.createGrievance(citizenUser, {
        title: 'Broken asphalt on 4th Cross',
        description: 'Large potholes damaging vehicles on the main road.',
        categoryId: 'roads',
        ward: 'Ward 2',
        district: 'Salem',
        village: 'Attur',
        landmark: 'Near Main Bus Stand',
        severity: SEVERITY_LEVELS.MEDIUM,
        visibility: COMPLAINT_VISIBILITY.PUBLIC,
      });

      const citizenNotifs = await notificationService.getNotifications(citizenUser);
      const submitNotif = citizenNotifs.find(
        (n) => n.grievanceId === grievance.id && n.type === NOTIFICATION_TYPES.SUBMITTED
      );

      assert.ok(submitNotif, 'Citizen should receive a submission notification');
      assert.equal(submitNotif.recipientUid, citizenUser.uid);
      assert.equal(submitNotif.recipientRole, 'CITIZEN');
      assert.equal(submitNotif.severity, NOTIFICATION_SEVERITY.NORMAL);
      assert.ok(submitNotif.destination.includes(grievance.id), 'Destination should route to tracking page');
      assert.equal(submitNotif.isRead, false);
    });

    it('generates an acknowledgment notification for citizen when officer acknowledges grievance', async () => {
      const grievance = await grievanceService.createGrievance(citizenUser, {
        title: 'Road pothole on Market street',
        description: 'Road damage causing safety concerns for vehicles.',
        categoryId: 'roads',
        ward: 'Ward 1',
        severity: SEVERITY_LEVELS.LOW,
      });

      // Officer acknowledges grievance
      await grievanceService.markGrievanceAsSeen(grievance.id, roadsOfficer);

      const citizenNotifs = await notificationService.getNotifications(citizenUser);
      const ackNotif = citizenNotifs.find(
        (n) => n.grievanceId === grievance.id && n.type === NOTIFICATION_TYPES.ACKNOWLEDGED
      );

      assert.ok(ackNotif, 'Citizen should receive an officer acknowledged notification');
      assert.equal(ackNotif.recipientUid, citizenUser.uid);
      assert.ok(ackNotif.message.includes(roadsOfficer.displayName || 'Assigned Field Officer'));
    });

    it('notifies citizen when resolution evidence is submitted for administrative verification', async () => {
      const grievance = await grievanceService.createGrievance(citizenUser, {
        title: 'Broken road shoulder',
        description: 'Deep road shoulder drop-off.',
        categoryId: 'roads',
        ward: 'Ward 3',
        severity: SEVERITY_LEVELS.MEDIUM,
      });

      // Acknowledge first
      await grievanceService.markGrievanceAsSeen(grievance.id, roadsOfficer);

      // Submit resolution evidence
      await grievanceService.submitResolutionEvidence(grievance.id, roadsOfficer, {
        remarks: 'Cleared drainage blockage and restored normal flow.',
        afterMediaUrls: ['https://storage.googleapis.com/test-bucket/after1.jpg'],
      });

      const citizenNotifs = await notificationService.getNotifications(citizenUser);
      const proofNotif = citizenNotifs.find(
        (n) => n.grievanceId === grievance.id && n.type === NOTIFICATION_TYPES.EVIDENCE_SUBMITTED
      );

      assert.ok(proofNotif, 'Citizen should receive an evidence submitted notification');
      assert.equal(proofNotif.recipientUid, citizenUser.uid);
      assert.ok(proofNotif.message.includes('administrative verification'));
    });

    it('notifies citizen and officer when resolution is verified and approved (VERIFIED_RESOLVED)', async () => {
      const grievance = await grievanceService.createGrievance(citizenUser, {
        title: 'Pothole patch needed',
        description: 'Road crater near hospital entrance.',
        categoryId: 'roads',
        ward: 'Ward 1',
        severity: SEVERITY_LEVELS.HIGH,
      });

      await grievanceService.markGrievanceAsSeen(grievance.id, roadsOfficer);
      await grievanceService.submitResolutionEvidence(grievance.id, roadsOfficer, {
        remarks: 'Pothole fully asphalted and leveled.',
        afterMediaUrls: ['https://storage.googleapis.com/test-bucket/after2.jpg'],
      });

      // Admin verifies and approves resolution
      await grievanceService.verifyResolution(grievance.id, roadsAdmin, {
        approved: true,
        verificationNote: 'Inspected on-site. Work quality meets standard.',
      });

      // Citizen receives VERIFIED_RESOLVED
      const citizenNotifs = await notificationService.getNotifications(citizenUser);
      const verifiedNotif = citizenNotifs.find(
        (n) => n.grievanceId === grievance.id && n.type === NOTIFICATION_TYPES.VERIFIED_RESOLVED
      );
      assert.ok(verifiedNotif, 'Citizen should receive VERIFIED_RESOLVED notification');
      assert.equal(verifiedNotif.recipientUid, citizenUser.uid);

      // Officer receives verification outcome
      const officerNotifs = await notificationService.getNotifications(roadsOfficer);
      const officerVerifiedNotif = officerNotifs.find(
        (n) => n.grievanceId === grievance.id && n.type === NOTIFICATION_TYPES.VERIFIED_RESOLVED
      );
      assert.ok(officerVerifiedNotif, 'Officer should receive resolution verified notification');
    });

    it('notifies citizen and officer when rework is requested by admin', async () => {
      const grievance = await grievanceService.createGrievance(citizenUser, {
        title: 'Water pipe leak repair',
        description: 'Continuous leaking from junction valve.',
        categoryId: 'water',
        ward: 'Ward 4',
        severity: SEVERITY_LEVELS.HIGH,
      });

      await grievanceService.markGrievanceAsSeen(grievance.id, waterOfficer);
      await grievanceService.submitResolutionEvidence(grievance.id, waterOfficer, {
        remarks: 'Temporarily wrapped valve.',
        afterMediaUrls: ['https://storage.googleapis.com/test-bucket/after3.jpg'],
      });

      // Admin rejects / requests rework
      await grievanceService.verifyResolution(grievance.id, waterAdmin, {
        approved: false,
        rejectionReason: 'Permanent valve replacement required.',
      });

      // Citizen receives Rework notification
      const citizenNotifs = await notificationService.getNotifications(citizenUser);
      const reworkNotif = citizenNotifs.find(
        (n) => n.grievanceId === grievance.id && n.type === NOTIFICATION_TYPES.REWORK_REQUESTED
      );
      assert.ok(reworkNotif, 'Citizen should receive rework requested notification');
      assert.equal(reworkNotif.severity, NOTIFICATION_SEVERITY.WARNING);

      // Officer receives Rework notification with reason
      const officerNotifs = await notificationService.getNotifications(waterOfficer);
      const officerReworkNotif = officerNotifs.find(
        (n) => n.grievanceId === grievance.id && n.type === NOTIFICATION_TYPES.REWORK_REQUESTED
      );
      assert.ok(officerReworkNotif, 'Officer should receive rework requested notification');
      assert.ok(officerReworkNotif.message.includes('Permanent valve replacement required'));
    });

    it('notifies citizen and officer when complaint is formally CLOSED', async () => {
      const grievance = await grievanceService.createGrievance(citizenUser, {
        title: 'Road pavement deterioration',
        description: 'Cracking along pavement.',
        categoryId: 'roads',
        ward: 'Ward 1',
        severity: SEVERITY_LEVELS.LOW,
      });

      await grievanceService.markGrievanceAsSeen(grievance.id, roadsOfficer);
      await grievanceService.submitResolutionEvidence(grievance.id, roadsOfficer, {
        remarks: 'Pavement resurfaced and sealed.',
        afterMediaUrls: ['https://storage.googleapis.com/test-bucket/after4.jpg'],
      });
      await grievanceService.verifyResolution(grievance.id, roadsAdmin, { approved: true });

      // Admin formally closes grievance
      await grievanceService.closeGrievance(grievance.id, roadsAdmin, {
        closureRemarks: 'Civic audit completed. Closed satisfactorily.',
      });

      const citizenNotifs = await notificationService.getNotifications(citizenUser);
      const closedNotif = citizenNotifs.find(
        (n) => n.grievanceId === grievance.id && n.type === NOTIFICATION_TYPES.CLOSED
      );
      assert.ok(closedNotif, 'Citizen should receive CLOSED notification');
      assert.ok(closedNotif.message.includes('officially closed and archived'));
    });

    it('notifies citizen of SLA delay when an SLA extension is approved', async () => {
      const grievance = await grievanceService.createGrievance(citizenUser, {
        title: 'Road repaving on Main Street',
        description: 'Road resurfacing required.',
        categoryId: 'roads',
        ward: 'Ward 1',
        severity: SEVERITY_LEVELS.MEDIUM,
      });

      // Officer requests extension
      const ext = await grievanceService.requestSLAExtension(grievance.id, roadsOfficer, 12, 'Heavy monsoon rains delayed asphalt drying');
      // Admin approves extension
      await grievanceService.reviewSLAExtension(ext.id, roadsAdmin, {
        decision: 'APPROVED',
        adminRemarks: 'Monsoon weather delay verified.',
      });

      const citizenNotifs = await notificationService.getNotifications(citizenUser);
      const slaDelayNotif = citizenNotifs.find(
        (n) => n.grievanceId === grievance.id && n.type === NOTIFICATION_TYPES.SLA_DELAY
      );
      assert.ok(slaDelayNotif, 'Citizen should receive SLA delay notification');
      assert.ok(slaDelayNotif.message.includes('12 hours'));
    });
  });

  describe('2. Officer Event Notifications & Reassignment', () => {
    it('notifies officer when a new complaint is assigned to their department', async () => {
      const grievance = await grievanceService.createGrievance(citizenUser, {
        title: 'Broken curb on Sector 5',
        description: 'Curb broken by vehicle impact.',
        categoryId: 'roads',
        ward: 'Ward 2',
        severity: SEVERITY_LEVELS.LOW,
      });

      const officerNotifs = await notificationService.getNotifications(roadsOfficer);
      const assignNotif = officerNotifs.find(
        (n) => n.grievanceId === grievance.id && n.type === NOTIFICATION_TYPES.ASSIGNED
      );

      assert.ok(assignNotif, 'Officer should receive initial assignment notification');
      assert.equal(assignNotif.departmentId, 'roads');
      assert.ok(assignNotif.destination.includes(grievance.id), 'Destination should route to officer grievance view');
    });

    it('handles officer reassignment notifying citizen, previous officer, and new officer', async () => {
      const grievance = await grievanceService.createGrievance(citizenUser, {
        title: 'Road divider damage',
        description: 'Damaged median divider blocks lane.',
        categoryId: 'roads',
        ward: 'Ward 1',
      });

      // Initially acknowledged by roadsOfficer
      await grievanceService.markGrievanceAsSeen(grievance.id, roadsOfficer);

      const newOfficer = { uid: 'officer-specialist-01', displayName: 'Specialist Inspector', departmentId: 'roads', role: USER_ROLES.OFFICER };

      // Admin reassigns grievance to newOfficer
      await grievanceService.reassignGrievance(grievance.id, newOfficer, roadsAdmin);

      // Citizen receives reassignment notification
      const citizenNotifs = await notificationService.getNotifications(citizenUser);
      const citizenReassign = citizenNotifs.find(
        (n) => n.grievanceId === grievance.id && n.type === NOTIFICATION_TYPES.REASSIGNED
      );
      assert.ok(citizenReassign, 'Citizen should receive reassignment notice');
      assert.ok(citizenReassign.message.includes('Specialist Inspector'));

      // Previous officer receives reassigned-away notice
      const prevOfficerNotifs = await notificationService.getNotifications(roadsOfficer);
      const prevOfficerReassign = prevOfficerNotifs.find(
        (n) => n.grievanceId === grievance.id && n.type === NOTIFICATION_TYPES.REASSIGNED
      );
      assert.ok(prevOfficerReassign, 'Previous officer should receive notification that complaint was reassigned away');

      // New officer receives assignment notice
      const newOfficerNotifs = await notificationService.getNotifications(newOfficer);
      const newOfficerAssign = newOfficerNotifs.find(
        (n) => n.grievanceId === grievance.id && n.type === NOTIFICATION_TYPES.ASSIGNED
      );
      assert.ok(newOfficerAssign, 'New officer should receive notification of assignment');
    });

    it('dispatches SLA approaching notification for officer', async () => {
      const grievance = await grievanceService.createGrievance(citizenUser, {
        title: 'Road fissure expanding',
        description: 'Road fissure along curb.',
        categoryId: 'roads',
        ward: 'Ward 2',
      });
      await grievanceService.markGrievanceAsSeen(grievance.id, roadsOfficer);

      const notif = await notificationService.notifySLAApproaching(grievance, 'Resolution', 3);
      assert.ok(notif, 'SLA approaching notification created');
      assert.equal(notif.type, NOTIFICATION_TYPES.SLA_WARNING);
      assert.equal(notif.severity, NOTIFICATION_SEVERITY.WARNING);
      assert.ok(notif.message.includes('~3 hours remaining'));
    });
  });

  describe('3. Admin & Supervisor Notifications', () => {
    it('notifies Department Admin queue when complaints are awaiting verification', async () => {
      const grievance = await grievanceService.createGrievance(citizenUser, {
        title: 'Pothole patch inspection needed',
        description: 'Road asphalted.',
        categoryId: 'roads',
        ward: 'Ward 1',
      });

      await grievanceService.markGrievanceAsSeen(grievance.id, roadsOfficer);
      await grievanceService.submitResolutionEvidence(grievance.id, roadsOfficer, {
        remarks: 'Pothole filled with bitumen.',
        afterMediaUrls: ['https://storage.googleapis.com/test/photo.jpg'],
      });

      const adminNotifs = await notificationService.getNotifications(roadsAdmin);
      const awaitNotif = adminNotifs.find(
        (n) => n.grievanceId === grievance.id && n.type === NOTIFICATION_TYPES.AWAITING_VERIFICATION
      );

      assert.ok(awaitNotif, 'Department Admin should receive AWAITING_VERIFICATION notification');
      assert.equal(awaitNotif.recipientRole, 'DEPARTMENT_ADMIN');
      assert.equal(awaitNotif.destination, '/admin');
    });

    it('notifies Department Admin when controlled escalation occurs', async () => {
      const grievance = await grievanceService.createGrievance(citizenUser, {
        title: 'Unattended road hazard',
        description: 'Open trench on public sidewalk.',
        categoryId: 'roads',
        ward: 'Ward 1',
      });

      // Breach response SLA with time advance
      const futureTime = new Date(Date.now() + 24 * 3600 * 1000);

      // Warning 1
      await notificationService.evaluateGrievanceNotifications(grievance, futureTime);
      // Warning 2
      await notificationService.evaluateGrievanceNotifications(grievance, futureTime);
      // Escalation
      await notificationService.evaluateGrievanceNotifications(grievance, futureTime);

      const adminNotifs = await notificationService.getNotifications(roadsAdmin);
      const escNotif = adminNotifs.find(
        (n) => n.grievanceId === grievance.id && n.type === NOTIFICATION_TYPES.ESCALATED
      );

      assert.ok(escNotif, 'Department Admin receives ESCALATED notification after 2 unacknowledged warnings');
      assert.equal(escNotif.severity, NOTIFICATION_SEVERITY.ESCALATED);
      assert.equal(escNotif.escalationStage, 3);
    });

    it('allows Super Admin to view notifications across all departments', async () => {
      await grievanceService.createGrievance(citizenUser, {
        title: 'Road issue Salem',
        description: 'Pothole on Salem bypass.',
        categoryId: 'roads',
        ward: 'Ward 1',
      });
      await grievanceService.createGrievance(citizenUser, {
        title: 'Water pipe leak Erode',
        description: 'Pipeline burst in Erode town.',
        categoryId: 'water',
        ward: 'Ward 2',
      });

      const superNotifs = await notificationService.getNotifications(superAdmin);
      assert.ok(superNotifs.length >= 2, 'Super Admin sees notifications globally across departments');
      assert.ok(superNotifs.some((n) => n.departmentId === 'roads'));
      assert.ok(superNotifs.some((n) => n.departmentId === 'water'));
    });
  });

  describe('4. Strict RBAC & Recipient Isolation', () => {
    it('isolates citizen notifications strictly to the submitting citizen', async () => {
      const grievance = await grievanceService.createGrievance(citizenUser, {
        title: 'Citizen Eight Private Issue',
        description: 'Confidential complaint.',
        categoryId: 'roads',
        ward: 'Ward 1',
      });

      const citizen8Notifs = await notificationService.getNotifications(citizenUser);
      assert.ok(citizen8Notifs.some((n) => n.grievanceId === grievance.id));

      // Other citizen should NOT see this notification
      const otherCitizenNotifs = await notificationService.getNotifications(otherCitizenUser);
      assert.equal(
        otherCitizenNotifs.some((n) => n.grievanceId === grievance.id),
        false,
        'Other citizen must NOT be able to view another citizen private notification'
      );
    });

    it('enforces department isolation between officers of different departments', async () => {
      const grievance = await grievanceService.createGrievance(citizenUser, {
        title: 'Road damage Salem',
        description: 'Pothole on road.',
        categoryId: 'roads',
        ward: 'Ward 1',
      });

      const roadsNotifs = await notificationService.getNotifications(roadsOfficer);
      assert.ok(roadsNotifs.some((n) => n.grievanceId === grievance.id));

      const waterNotifs = await notificationService.getNotifications(waterOfficer);
      assert.equal(
        waterNotifs.some((n) => n.grievanceId === grievance.id),
        false,
        'Water officer must NOT receive or view roads department notifications'
      );
    });

    it('enforces department isolation between Department Admins', async () => {
      const grievance = await grievanceService.createGrievance(citizenUser, {
        title: 'Water valve issue',
        description: 'Water leak.',
        categoryId: 'water',
        ward: 'Ward 1',
      });

      await grievanceService.markGrievanceAsSeen(grievance.id, waterOfficer);
      await grievanceService.submitResolutionEvidence(grievance.id, waterOfficer, {
        remarks: 'Fixed valve.',
        afterMediaUrls: ['https://storage.googleapis.com/test/photo.jpg'],
      });

      const waterAdminNotifs = await notificationService.getNotifications(waterAdmin);
      assert.ok(waterAdminNotifs.some((n) => n.grievanceId === grievance.id));

      const roadsAdminNotifs = await notificationService.getNotifications(roadsAdmin);
      assert.equal(
        roadsAdminNotifs.some((n) => n.grievanceId === grievance.id),
        false,
        'Roads Admin must NOT see Water Admin verification notifications'
      );
    });
  });

  describe('5. Idempotency & Duplicate Prevention', () => {
    it('prevents duplicate notifications when operations are retried', async () => {
      const grievance = await grievanceService.createGrievance(citizenUser, {
        title: 'Repeated test issue',
        description: 'Testing duplicate prevention.',
        categoryId: 'roads',
        ward: 'Ward 1',
      });

      // Initial submission created 1 submission notification
      const notifs1 = await notificationService.getNotifications(citizenUser);
      const count1 = notifs1.filter(
        (n) => n.grievanceId === grievance.id && n.type === NOTIFICATION_TYPES.SUBMITTED
      ).length;
      assert.equal(count1, 1);

      // Re-dispatching identical submission event
      await notificationService.notifyComplaintSubmitted(grievance, citizenUser);
      await notificationService.notifyComplaintSubmitted(grievance, citizenUser);

      const notifs2 = await notificationService.getNotifications(citizenUser);
      const count2 = notifs2.filter(
        (n) => n.grievanceId === grievance.id && n.type === NOTIFICATION_TYPES.SUBMITTED
      ).length;
      assert.equal(count2, 1, 'Duplicate notifications must not be created upon retry');
    });
  });

  describe('6. Read / Unread State & Authorization Enforcement', () => {
    it('marks a notification as read and updates readAt timestamp', async () => {
      const grievance = await grievanceService.createGrievance(citizenUser, {
        title: 'Read test issue',
        description: 'Testing read state transition.',
        categoryId: 'roads',
        ward: 'Ward 1',
      });

      const notifs = await notificationService.getNotifications(citizenUser);
      const targetNotif = notifs[0];
      assert.equal(targetNotif.isRead, false);
      assert.equal(targetNotif.readAt, null);

      const updated = await notificationService.markAsRead(targetNotif.notificationId, citizenUser);
      assert.equal(updated.isRead, true);
      assert.ok(updated.readAt);

      const notifsAfter = await notificationService.getNotifications(citizenUser);
      assert.equal(notifsAfter.find((n) => n.id === targetNotif.id).isRead, true);
    });

    it('rejects unauthorized user trying to mark another user private notification as read', async () => {
      const grievance = await grievanceService.createGrievance(citizenUser, {
        title: 'Private citizen issue',
        description: 'Only for Citizen Eight.',
        categoryId: 'roads',
        ward: 'Ward 1',
      });

      const citizenNotifs = await notificationService.getNotifications(citizenUser);
      const targetNotif = citizenNotifs.find((n) => n.recipientUid === citizenUser.uid);

      await assert.rejects(
        async () => {
          await notificationService.markAsRead(targetNotif.notificationId, otherCitizenUser);
        },
        /Access Denied/i,
        'Non-owner citizen cannot mark another citizen notification as read'
      );
    });

    it('marks all visible notifications as read for current user', async () => {
      await grievanceService.createGrievance(citizenUser, {
        title: 'Issue 1',
        description: 'First complaint.',
        categoryId: 'roads',
        ward: 'Ward 1',
      });
      await grievanceService.createGrievance(citizenUser, {
        title: 'Issue 2',
        description: 'Second complaint.',
        categoryId: 'roads',
        ward: 'Ward 1',
      });

      const count = await notificationService.markAllAsRead(citizenUser);
      assert.ok(count >= 2, 'Should mark all visible notifications for user');

      const notifsAfter = await notificationService.getNotifications(citizenUser);
      assert.ok(notifsAfter.every((n) => n.isRead === true), 'All citizen notifications should now be marked read');
    });
  });

  describe('7. Communication Gateway (External Channels)', () => {
    it('reports accurate operational status without leaking secrets', () => {
      const status = communicationGateway.getChannelStatus();

      assert.equal(status.inApp.configured, true);
      assert.equal(status.inApp.status, DELIVERY_STATUS.DELIVERED);

      assert.equal(typeof status.email.configured, 'boolean');
      assert.equal(typeof status.sms.configured, 'boolean');
      assert.equal(typeof status.push.configured, 'boolean');
      assert.equal(typeof status.voice.configured, 'boolean');

      // Unconfigured channels must accurately report UNCONFIGURED
      assert.equal(status.email.status, DELIVERY_STATUS.UNCONFIGURED);
      assert.equal(status.sms.status, DELIVERY_STATUS.UNCONFIGURED);
      assert.equal(status.push.status, DELIVERY_STATUS.UNCONFIGURED);
      assert.equal(status.voice.status, DELIVERY_STATUS.UNCONFIGURED);
    });

    it('safely handles unconfigured external alert dispatch without throwing errors', async () => {
      const result = await communicationGateway.dispatchExternalAlert({
        channel: 'SMS',
        recipient: '+919876543210',
        message: 'Your complaint has been acknowledged.',
      });

      assert.equal(result.delivered, false);
      assert.equal(result.deliveryStatus, DELIVERY_STATUS.UNCONFIGURED);
      assert.ok(result.reason.includes('not configured'));
    });
  });
});
