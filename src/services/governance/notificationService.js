/**
 * @file notificationService.js
 * @description Production Notification, Response Reminder & Controlled Escalation Service.
 * Implements deterministic notification delivery, RBAC filtering, hourly response reminders,
 * multi-stage post-SLA warning alerts (Warning 1 & Warning 2), controlled department escalation,
 * and persistent storage.
 */

import {
  doc,
  setDoc,
  updateDoc,
  getDocs,
  collection,
  query,
  where,
  limit,
  orderBy,
  serverTimestamp,
} from 'firebase/firestore';
import { db, auth, isFirebaseConfigured } from '../firebase/firebaseConfig.js';
import { slaEngine } from './slaEngine.js';
import { auditLogService } from '../firebase/auditLogService.js';
import {
  USER_ROLES,
  COMPLAINT_STATUS,
  ESCALATION_LEVELS,
  NOTIFICATION_TYPES,
  NOTIFICATION_SEVERITY,
  AUDIT_ACTIONS,
} from '../../models/schema.js';
import { communicationGateway } from './communicationGateway.js';

const LOCAL_NOTIFICATIONS_KEY = 'civicpulse_notifications_db';
const LOCAL_GRIEVANCES_KEY = 'civicpulse_grievances_db';

function getLocalNotifications() {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(LOCAL_NOTIFICATIONS_KEY) : null;
    return raw ? JSON.parse(raw) : [];
  } catch (err) {
    console.error('Error loading local notifications:', err);
    return [];
  }
}

function saveLocalNotifications(list) {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(LOCAL_NOTIFICATIONS_KEY, JSON.stringify(list));
    }
  } catch (err) {
    console.error('Error saving local notifications:', err);
  }
}

function getLocalGrievances() {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(LOCAL_GRIEVANCES_KEY) : null;
    return raw ? JSON.parse(raw) : [];
  } catch (err) {
    return [];
  }
}

function saveLocalGrievances(list) {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(LOCAL_GRIEVANCES_KEY, JSON.stringify(list));
    }
  } catch (err) {
    console.error('Error saving local grievances:', err);
  }
}

export const notificationService = {
  /**
   * Retrieves notifications filtered strictly by RBAC rules and Department Isolation
   */
  async getNotifications(userProfile) {
    if (!userProfile) return [];

    const isDemo = Boolean(userProfile?.isDemo === true);
    let allNotifs = [];
    const isFirebaseAuthUser = Boolean(auth && auth.currentUser);

    if (isFirebaseConfigured() && db && isFirebaseAuthUser) {
      try {
        const colRef = collection(db, 'notifications');
        const userRole = userProfile.role;
        const userDept = userProfile.departmentId;
        const userUid = userProfile.uid;
        let remoteNotifs = [];

        if (userRole === USER_ROLES.SUPER_ADMIN) {
          const q = isDemo
            ? query(colRef, where('isDemo', '==', true), limit(100))
            : query(colRef, limit(100));
          const snap = await getDocs(q);
          remoteNotifs = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        } else if (userRole === USER_ROLES.DEPARTMENT_ADMIN || userRole === USER_ROLES.OFFICER) {
          const queries = [];
          if (userUid) {
            queries.push(
              isDemo
                ? query(colRef, where('recipientUid', '==', userUid), where('isDemo', '==', true))
                : query(colRef, where('recipientUid', '==', userUid))
            );
          }
          if (userDept) {
            queries.push(
              isDemo
                ? query(colRef, where('departmentId', '==', userDept), where('isDemo', '==', true))
                : query(colRef, where('departmentId', '==', userDept))
            );
          }
          const snaps = await Promise.all(queries.map((q) => getDocs(q)));
          const notifMap = new Map();
          snaps.forEach((snap) => {
            snap.docs.forEach((d) => {
              notifMap.set(d.id, { id: d.id, ...d.data() });
            });
          });
          remoteNotifs = Array.from(notifMap.values());
        } else {
          // Citizen: Strictly personal notifications
          if (userUid) {
            const q = isDemo
              ? query(colRef, where('recipientUid', '==', userUid), where('isDemo', '==', true))
              : query(colRef, where('recipientUid', '==', userUid));
            const snap = await getDocs(q);
            remoteNotifs = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
          }
        }

        const localList = getLocalNotifications().filter((n) => Boolean(n?.isDemo === true) === isDemo);
        const mergedMap = new Map();
        localList.forEach((n) => mergedMap.set(n.notificationId || n.id, n));
        remoteNotifs.filter((n) => Boolean(n?.isDemo === true) === isDemo).forEach((n) => mergedMap.set(n.notificationId || n.id, n));
        allNotifs = Array.from(mergedMap.values());
      } catch (err) {
        console.error('Firestore getNotifications error:', err);
        throw err;
      }
    } else {
      // Local development or unauthenticated session: use local data mechanism
      allNotifs = getLocalNotifications();
    }

    // Apply Security Layer RBAC Filtering
    const userRole = userProfile.role;
    const userDept = userProfile.departmentId;
    const userUid = userProfile.uid;

    const filtered = allNotifs.filter((n) => {
      // 1. Super Admin sees all notifications
      if (userRole === USER_ROLES.SUPER_ADMIN) {
        return true;
      }

      // 2. Department Admin sees notifications for their department or targeted to admins
      if (userRole === USER_ROLES.DEPARTMENT_ADMIN) {
        if (n.recipientUid && n.recipientUid === userUid) return true;
        if (n.departmentId && n.departmentId === userDept) {
          return ['DEPARTMENT_ADMIN', 'ADMIN', 'ALL'].includes(n.recipientRole);
        }
        return false;
      }

      // 3. Officer sees notifications for their department / targeted to officers
      if (userRole === USER_ROLES.OFFICER) {
        if (n.recipientUid && n.recipientUid === userUid) return true;
        if (n.departmentId && n.departmentId === userDept) {
          return ['OFFICER', 'ALL_OFFICERS', 'ALL'].includes(n.recipientRole);
        }
        return false;
      }

      // 4. Citizen sees notifications for their UID
      if (userRole === USER_ROLES.CITIZEN) {
        return n.recipientUid === userUid || (n.recipientRole === 'CITIZEN' && n.recipientUid === userUid);
      }

      return false;
    });

    // Sort newest first
    filtered.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    return filtered;
  },

  /**
   * Create a single notification with idempotency check
   */
  async createNotification(data) {
    const id = data.notificationId || data.id || `NOTIF_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const notifList = getLocalNotifications();

    // Idempotency check: Return existing if notificationId already exists
    const existing = notifList.find((n) => n.notificationId === id || n.id === id);
    if (existing) {
      return existing;
    }

    const timestamp = data.createdAt || new Date().toISOString();
    let isDemo = Boolean(data?.isDemo === true);
    try {
      if (!isDemo && typeof localStorage !== 'undefined') {
        const raw = localStorage.getItem('civicpulse_auth_session');
        if (raw) isDemo = Boolean(JSON.parse(raw)?.isDemo === true);
      }
    } catch {}

    const newNotif = {
      id,
      notificationId: id,
      isDemo,
      grievanceId: data.grievanceId || '',
      complaintNumber: data.complaintNumber || data.grievanceId || '',
      recipientUid: data.recipientUid || null,
      recipientRole: data.recipientRole || 'OFFICER',
      departmentId: data.departmentId || 'roads',
      type: data.type || NOTIFICATION_TYPES.ASSIGNED,
      severity: data.severity || NOTIFICATION_SEVERITY.NORMAL,
      title: data.title || 'System Notification',
      message: data.message || '',
      destination: data.destination || (data.grievanceId ? `/track?id=${data.grievanceId}` : ''),
      createdAt: timestamp,
      readAt: null,
      isRead: false,
      relatedSlaDeadline: data.relatedSlaDeadline || null,
      escalationStage: typeof data.escalationStage === 'number' ? data.escalationStage : 0,
      metadata: data.metadata || {},
    };

    const isFirebaseAuthUser = Boolean(auth && auth.currentUser);
    if (isFirebaseConfigured() && db && isFirebaseAuthUser) {
      try {
        await setDoc(doc(db, 'notifications', id), {
          ...newNotif,
          createdAt: serverTimestamp(),
        });
      } catch (err) {
        console.error('Firestore setDoc notification error:', err);
      }
    }

    notifList.unshift(newNotif);
    saveLocalNotifications(notifList);

    return newNotif;
  },

  /**
   * Mark a notification as read with authorization boundary validation
   */
  async markAsRead(notificationId, userProfile) {
    if (!notificationId) return null;
    const timestamp = new Date().toISOString();
    const notifList = getLocalNotifications();

    // Verify ownership/authorization
    if (userProfile && userProfile.role !== USER_ROLES.SUPER_ADMIN) {
      const target = notifList.find((n) => n.id === notificationId || n.notificationId === notificationId);
      if (target) {
        if (target.recipientUid && target.recipientUid !== userProfile.uid) {
          throw new Error("Access Denied: You cannot mark another user's private notification as read.");
        }
        if (!target.recipientUid && target.departmentId && userProfile.departmentId && target.departmentId !== userProfile.departmentId) {
          throw new Error("Access Denied: You cannot mark another department's notification as read.");
        }
      }
    }

    let updatedItem = null;
    const updatedList = notifList.map((n) => {
      if (n.id === notificationId || n.notificationId === notificationId) {
        updatedItem = {
          ...n,
          isRead: true,
          readAt: timestamp,
        };
        return updatedItem;
      }
      return n;
    });

    saveLocalNotifications(updatedList);

    const isFirebaseAuthUser = Boolean(auth && auth.currentUser);
    if (isFirebaseConfigured() && db && isFirebaseAuthUser) {
      try {
        await updateDoc(doc(db, 'notifications', notificationId), {
          isRead: true,
          readAt: serverTimestamp(),
        });
      } catch (err) {
        console.error('Firestore markAsRead error:', err);
      }
    }

    return updatedItem;
  },

  /**
   * Mark all visible notifications for user as read
   */
  async markAllAsRead(userProfile) {
    if (!userProfile) return 0;
    const visibleNotifs = await this.getNotifications(userProfile);
    const visibleIds = new Set(visibleNotifs.map((n) => n.notificationId || n.id));

    const timestamp = new Date().toISOString();
    const notifList = getLocalNotifications();

    let count = 0;
    const updatedList = notifList.map((n) => {
      const id = n.notificationId || n.id;
      if (visibleIds.has(id) && !n.isRead) {
        count++;
        return { ...n, isRead: true, readAt: timestamp };
      }
      return n;
    });

    if (count > 0) {
      saveLocalNotifications(updatedList);
    }

    return count;
  },

  /**
   * Core Engine: Evaluates a grievance record against SLA, reminders, and controlled escalation stages.
   */
  async evaluateGrievanceNotifications(grievance, currentTime = new Date()) {
    if (!grievance) return null;

    // Terminal statuses do not generate response reminders/escalations
    if ([COMPLAINT_STATUS.VERIFIED_RESOLVED, COMPLAINT_STATUS.CLOSED, COMPLAINT_STATUS.REJECTED].includes(grievance.status)) {
      return null;
    }

    const complaintId = grievance.id || grievance.grievanceId;
    const deptId = grievance.departmentId;
    const responseEval = slaEngine.evaluateResponseSLA(grievance, currentTime);

    const createdTimeMillis = new Date(grievance.createdAt || Date.now()).getTime();
    const nowMillis = currentTime.getTime();

    // 1. Initial Officer Assignment Notification
    const assignedNotifId = `NOTIF_${complaintId}_ASSIGNED`;
    await this.createNotification({
      notificationId: assignedNotifId,
      grievanceId: complaintId,
      complaintNumber: complaintId,
      recipientRole: 'OFFICER',
      departmentId: deptId,
      type: NOTIFICATION_TYPES.ASSIGNED,
      severity: NOTIFICATION_SEVERITY.NORMAL,
      title: 'New complaint assigned',
      message: `Complaint ${complaintId} has been assigned to your department. Please review and acknowledge it.`,
      relatedSlaDeadline: grievance.responseSlaDue,
      escalationStage: 0,
    });

    // If officer has already acknowledged (SEEN or beyond), no further reminders/warnings are issued!
    if (grievance.seenAt || grievance.status !== COMPLAINT_STATUS.SUBMITTED) {
      return null;
    }

    // 2. Hourly Reminder System (while SUBMITTED & response SLA not breached)
    if (!responseEval.isBreached) {
      const hoursElapsed = Math.floor((nowMillis - createdTimeMillis) / (3600 * 1000));
      if (hoursElapsed >= 1) {
        const reminderNotifId = `NOTIF_${complaintId}_REMINDER_${hoursElapsed}`;
        const isUrgent = responseEval.thresholdStatus === 'WARNING' || responseEval.thresholdStatus === 'URGENT';
        await this.createNotification({
          notificationId: reminderNotifId,
          grievanceId: complaintId,
          complaintNumber: complaintId,
          recipientRole: 'OFFICER',
          departmentId: deptId,
          type: NOTIFICATION_TYPES.REMINDER,
          severity: isUrgent ? NOTIFICATION_SEVERITY.WARNING : NOTIFICATION_SEVERITY.NORMAL,
          title: 'Response reminder',
          message: `You have an unacknowledged complaint ${complaintId}. Please review and acknowledge it.`,
          relatedSlaDeadline: grievance.responseSlaDue,
          escalationStage: 0,
        });

        await auditLogService.logAction({
          grievanceId: complaintId,
          complaintNumber: complaintId,
          actorUid: 'SYSTEM_SCHEDULER',
          actorName: 'NagarMitra AI Governance Engine',
          actorRole: 'SYSTEM',
          departmentId: deptId,
          action: AUDIT_ACTIONS.RESPONSE_REMINDER_GENERATED,
          previousStatus: COMPLAINT_STATUS.SUBMITTED,
          newStatus: COMPLAINT_STATUS.SUBMITTED,
          details: `Hourly response reminder #${hoursElapsed} issued to ${deptId.toUpperCase()} officers for unacknowledged complaint ${complaintId}.`,
        });
      }
      return null;
    }

    // 3. Response SLA Breached — Warning 1 (CRITICAL - Red)
    const warning1Id = `NOTIF_${complaintId}_WARNING_1`;
    const allNotifs = getLocalNotifications();
    const warning1Exists = allNotifs.some((n) => n.notificationId === warning1Id || n.id === warning1Id);

    if (!warning1Exists) {
      await this.createNotification({
        notificationId: warning1Id,
        grievanceId: complaintId,
        complaintNumber: complaintId,
        recipientRole: 'OFFICER',
        departmentId: deptId,
        type: NOTIFICATION_TYPES.WARNING_1,
        severity: NOTIFICATION_SEVERITY.CRITICAL,
        title: 'Response SLA breached — Warning 1',
        message: `Complaint ${complaintId} has exceeded the response SLA. Please acknowledge and take action immediately.`,
        relatedSlaDeadline: grievance.responseSlaDue,
        escalationStage: 1,
      });

      await auditLogService.logAction({
        grievanceId: complaintId,
        complaintNumber: complaintId,
        actorUid: 'SYSTEM_GOVERNANCE',
        actorName: 'NagarMitra AI Governance Engine',
        actorRole: 'SYSTEM',
        departmentId: deptId,
        action: AUDIT_ACTIONS.WARNING_1_GENERATED,
        previousStatus: COMPLAINT_STATUS.SUBMITTED,
        newStatus: COMPLAINT_STATUS.SUBMITTED,
        details: `Response SLA breached for ${complaintId}. Issued Warning 1 (CRITICAL) to officer. Escalation Stage: 1.`,
      });

      return null;
    }

    // 4. Second Warning — Warning 2 (CRITICAL - Red)
    const warning2Id = `NOTIF_${complaintId}_WARNING_2`;
    const warning2Exists = allNotifs.some((n) => n.notificationId === warning2Id || n.id === warning2Id);

    if (!warning2Exists) {
      await this.createNotification({
        notificationId: warning2Id,
        grievanceId: complaintId,
        complaintNumber: complaintId,
        recipientRole: 'OFFICER',
        departmentId: deptId,
        type: NOTIFICATION_TYPES.WARNING_2,
        severity: NOTIFICATION_SEVERITY.CRITICAL,
        title: 'Final response warning — Warning 2',
        message: `Complaint ${complaintId} remains unacknowledged after the response SLA breach. Immediate action is required.`,
        relatedSlaDeadline: grievance.responseSlaDue,
        escalationStage: 2,
      });

      await auditLogService.logAction({
        grievanceId: complaintId,
        complaintNumber: complaintId,
        actorUid: 'SYSTEM_GOVERNANCE',
        actorName: 'NagarMitra AI Governance Engine',
        actorRole: 'SYSTEM',
        departmentId: deptId,
        action: AUDIT_ACTIONS.WARNING_2_GENERATED,
        previousStatus: COMPLAINT_STATUS.SUBMITTED,
        newStatus: COMPLAINT_STATUS.SUBMITTED,
        details: `Complaint ${complaintId} remains unacknowledged post-SLA breach. Issued Warning 2 (CRITICAL) to officer. Escalation Stage: 2.`,
      });

      return null;
    }

    // 5. Controlled Escalation (ESCALATED - Purple)
    // Occurs ONLY after Warning 1 AND Warning 2 have been issued and grievance remains unacknowledged!
    const escalatedNotifId = `NOTIF_${complaintId}_ESCALATED`;
    const escalatedNotifExists = allNotifs.some((n) => n.notificationId === escalatedNotifId || n.id === escalatedNotifId);

    if (!escalatedNotifExists) {
      // Escalate grievance in local storage
      const localGrievances = getLocalGrievances();
      const updatedGrievances = localGrievances.map((g) => {
        if (g.id === complaintId || g.grievanceId === complaintId) {
          return {
            ...g,
            escalationLevel: ESCALATION_LEVELS.DEPARTMENT_ESCALATED,
            escalationReason: `Complaint ${complaintId} was escalated because the assigned officer did not acknowledge it after the response SLA and two warning alerts.`,
            updatedAt: currentTime.toISOString(),
          };
        }
        return g;
      });
      saveLocalGrievances(updatedGrievances);

      // Create ESCALATED notification for Department Admin
      await this.createNotification({
        notificationId: escalatedNotifId,
        grievanceId: complaintId,
        complaintNumber: complaintId,
        recipientRole: 'DEPARTMENT_ADMIN',
        departmentId: deptId,
        type: NOTIFICATION_TYPES.ESCALATED,
        severity: NOTIFICATION_SEVERITY.ESCALATED,
        title: 'Complaint Escalated',
        message: `Complaint ${complaintId} was escalated because the assigned officer did not acknowledge it after the response SLA and two warning alerts.`,
        relatedSlaDeadline: grievance.responseSlaDue,
        escalationStage: 3,
      });

      await auditLogService.logAction({
        grievanceId: complaintId,
        complaintNumber: complaintId,
        actorUid: 'SYSTEM_GOVERNANCE',
        actorName: 'NagarMitra AI Governance Engine',
        actorRole: 'SYSTEM',
        departmentId: deptId,
        action: AUDIT_ACTIONS.COMPLAINT_ESCALATED,
        previousStatus: COMPLAINT_STATUS.SUBMITTED,
        newStatus: COMPLAINT_STATUS.SUBMITTED,
        details: `Controlled escalation triggered for ${complaintId}. Escalated to Department Admin (${deptId.toUpperCase()}) following 2 unacknowledged post-SLA warnings.`,
        metadata: {
          escalationLevel: ESCALATION_LEVELS.DEPARTMENT_ESCALATED,
          escalationStage: 3,
        },
      });
    }

    return null;
  },

  /**
   * Process all grievances in system to evaluate and refresh notifications
   */
  async processAllGrievances(userProfile, grievances = null) {
    const list = grievances || getLocalGrievances();
    for (const g of list) {
      await this.evaluateGrievanceNotifications(g);
    }
    return this.getNotifications(userProfile);
  },

  // --- Legacy Backwards Compatibility Methods ---
  async dispatchEscalationAlert({ grievanceId, targetRole, departmentId, escalationLevel, message }) {
    const id = `NOTIF_${grievanceId}_LEGACY_ESCALATED`;
    return this.createNotification({
      notificationId: id,
      grievanceId,
      complaintNumber: grievanceId,
      recipientRole: targetRole,
      departmentId,
      type: NOTIFICATION_TYPES.ESCALATED,
      severity: NOTIFICATION_SEVERITY.ESCALATED,
      title: 'Complaint Escalated',
      message: message || `Grievance #${grievanceId} escalated to ${targetRole}`,
    });
  },

  async dispatchSLAWarning({ grievanceId, recipientRole, message }) {
    const id = `NOTIF_${grievanceId}_SLA_WARN`;
    return this.createNotification({
      notificationId: id,
      grievanceId,
      complaintNumber: grievanceId,
      recipientRole: recipientRole || 'OFFICER',
      type: NOTIFICATION_TYPES.SLA_WARNING,
      severity: NOTIFICATION_SEVERITY.WARNING,
      title: 'SLA Warning Alert',
      message: message || `SLA Warning for complaint #${grievanceId}`,
    });
  },

  // =========================================================================
  // PHASE 8: COMPLAINT LIFECYCLE EVENT NOTIFICATION DISPATCHERS
  // =========================================================================

  /**
   * 1. Citizen Event: Complaint successfully submitted
   */
  async notifyComplaintSubmitted(complaint, citizenProfile) {
    if (!complaint) return null;
    const cid = complaint.id || complaint.grievanceId;
    const citizenUid = complaint.citizenId || citizenProfile?.uid;
    if (!citizenUid) return null;

    const notifId = `NOTIF_${cid}_SUBMITTED_CITIZEN`;
    const deptName = complaint.departmentName || complaint.department || complaint.departmentId || 'Department';

    return this.createNotification({
      notificationId: notifId,
      grievanceId: cid,
      complaintNumber: cid,
      recipientUid: citizenUid,
      recipientRole: 'CITIZEN',
      departmentId: complaint.departmentId,
      type: NOTIFICATION_TYPES.SUBMITTED,
      severity: NOTIFICATION_SEVERITY.NORMAL,
      title: 'Complaint Submitted Successfully',
      message: `Your grievance #${cid} ("${complaint.title || 'Municipal Issue'}") has been registered and routed to ${deptName}.`,
      destination: `/track?id=${cid}`,
      metadata: { action: 'SUBMISSION_CONFIRMED' },
    });
  },

  /**
   * 2. Citizen Event: Officer acknowledges the complaint
   */
  async notifyOfficerAcknowledged(complaint, officerProfile) {
    if (!complaint) return null;
    const cid = complaint.id || complaint.grievanceId;
    const citizenUid = complaint.citizenId;
    if (!citizenUid) return null;

    const notifId = `NOTIF_${cid}_ACKNOWLEDGED_CITIZEN`;
    const officerName = officerProfile?.displayName || 'Assigned Field Officer';

    return this.createNotification({
      notificationId: notifId,
      grievanceId: cid,
      complaintNumber: cid,
      recipientUid: citizenUid,
      recipientRole: 'CITIZEN',
      departmentId: complaint.departmentId,
      type: NOTIFICATION_TYPES.ACKNOWLEDGED,
      severity: NOTIFICATION_SEVERITY.NORMAL,
      title: 'Complaint Acknowledged',
      message: `${officerName} has acknowledged grievance #${cid} and commenced field inspection.`,
      destination: `/track?id=${cid}`,
      metadata: { action: 'OFFICER_ACKNOWLEDGED', officerUid: officerProfile?.uid },
    });
  },

  /**
   * 3. Citizen & Admin Event: Resolution evidence submitted for verification
   */
  async notifyResolutionEvidenceSubmitted(complaint, officerProfile, attemptNumber = 1) {
    if (!complaint) return null;
    const cid = complaint.id || complaint.grievanceId;
    const officerName = officerProfile?.displayName || 'Field Officer';

    // A. Notify Submitting Citizen
    if (complaint.citizenId) {
      const citizenNotifId = `NOTIF_${cid}_EVIDENCE_SUBMITTED_CITIZEN_${attemptNumber}`;
      await this.createNotification({
        notificationId: citizenNotifId,
        grievanceId: cid,
        complaintNumber: cid,
        recipientUid: complaint.citizenId,
        recipientRole: 'CITIZEN',
        departmentId: complaint.departmentId,
        type: NOTIFICATION_TYPES.EVIDENCE_SUBMITTED,
        severity: NOTIFICATION_SEVERITY.NORMAL,
        title: attemptNumber > 1 ? 'Resolution Evidence Resubmitted' : 'Resolution Evidence Submitted',
        message: `Field work on #${cid} is complete. ${officerName} submitted resolution evidence for administrative verification.`,
        destination: `/track?id=${cid}`,
        metadata: { attemptNumber },
      });
    }

    // B. Notify Department Admin & Super Admin Queue
    const adminNotifId = `NOTIF_${cid}_AWAITING_VERIFICATION_ADMIN_${attemptNumber}`;
    return this.createNotification({
      notificationId: adminNotifId,
      grievanceId: cid,
      complaintNumber: cid,
      recipientRole: 'DEPARTMENT_ADMIN',
      departmentId: complaint.departmentId,
      type: NOTIFICATION_TYPES.AWAITING_VERIFICATION,
      severity: NOTIFICATION_SEVERITY.NORMAL,
      title: attemptNumber > 1 ? 'Resolution Resubmitted for Verification' : 'New Resolution Awaiting Verification',
      message: `${officerName} submitted field resolution proof for grievance #${cid} (Attempt #${attemptNumber}). Review and verify evidence.`,
      destination: `/admin`,
      metadata: { attemptNumber, officerUid: officerProfile?.uid },
    });
  },

  /**
   * 4. Citizen & Officer Event: Resolution verification outcome (Approved or Rework Requested)
   */
  async notifyVerificationOutcome(complaint, adminProfile, { approved, reason = '', verificationNote = '', attemptNumber = 1 }) {
    if (!complaint) return null;
    const cid = complaint.id || complaint.grievanceId;
    const adminName = adminProfile?.displayName || 'Municipal Administration';
    const officerUid = complaint.assignedOfficerId || complaint.resolutionProof?.submittedById;

    if (approved) {
      // A. Notify Citizen: VERIFIED_RESOLVED
      if (complaint.citizenId) {
        await this.createNotification({
          notificationId: `NOTIF_${cid}_VERIFIED_RESOLVED_CITIZEN`,
          grievanceId: cid,
          complaintNumber: cid,
          recipientUid: complaint.citizenId,
          recipientRole: 'CITIZEN',
          departmentId: complaint.departmentId,
          type: NOTIFICATION_TYPES.VERIFIED_RESOLVED,
          severity: NOTIFICATION_SEVERITY.NORMAL,
          title: 'Complaint Verified & Resolved',
          message: `${adminName} inspected and verified resolution of grievance #${cid}. Statutory resolution SLA satisfied.`,
          destination: `/track?id=${cid}`,
          metadata: { verifiedResolvedAt: new Date().toISOString() },
        });
      }

      // B. Notify Assigned Officer: VERIFIED_RESOLVED
      if (officerUid) {
        await this.createNotification({
          notificationId: `NOTIF_${cid}_VERIFIED_RESOLVED_OFFICER`,
          grievanceId: cid,
          complaintNumber: cid,
          recipientUid: officerUid,
          recipientRole: 'OFFICER',
          departmentId: complaint.departmentId,
          type: NOTIFICATION_TYPES.VERIFIED_RESOLVED,
          severity: NOTIFICATION_SEVERITY.NORMAL,
          title: 'Resolution Evidence Verified',
          message: `${adminName} verified and approved your resolution proof for #${cid}. Resolution timer officially stopped.${verificationNote ? ` Note: "${verificationNote}"` : ''}`,
          destination: `/officer/grievance/${cid}`,
          metadata: { verifiedResolvedAt: new Date().toISOString() },
        });
      }
    } else {
      // REWORK REQUESTED
      const effectiveReason = reason || 'Evidence insufficient or incomplete';

      // A. Notify Citizen: Rework Requested
      if (complaint.citizenId) {
        await this.createNotification({
          notificationId: `NOTIF_${cid}_REWORK_CITIZEN_${attemptNumber}`,
          grievanceId: cid,
          complaintNumber: cid,
          recipientUid: complaint.citizenId,
          recipientRole: 'CITIZEN',
          departmentId: complaint.departmentId,
          type: NOTIFICATION_TYPES.REWORK_REQUESTED,
          severity: NOTIFICATION_SEVERITY.WARNING,
          title: 'Rework Requested on Resolution',
          message: `Administrative inspection requested field rework for #${cid}. Reason: "${effectiveReason}". Status returned to In Progress.`,
          destination: `/track?id=${cid}`,
          metadata: { reason: effectiveReason, attemptNumber },
        });
      }

      // B. Notify Officer: Rework Requested
      if (officerUid) {
        await this.createNotification({
          notificationId: `NOTIF_${cid}_REWORK_OFFICER_${attemptNumber}`,
          grievanceId: cid,
          complaintNumber: cid,
          recipientUid: officerUid,
          recipientRole: 'OFFICER',
          departmentId: complaint.departmentId,
          type: NOTIFICATION_TYPES.REWORK_REQUESTED,
          severity: NOTIFICATION_SEVERITY.WARNING,
          title: 'Rework Requested: Resolution Evidence Incomplete',
          message: `${adminName} requested rework for #${cid}. Reason: "${effectiveReason}". Please execute field corrections and resubmit.`,
          destination: `/officer/grievance/${cid}`,
          metadata: { reason: effectiveReason, attemptNumber },
        });
      }
    }
  },

  /**
   * 5. Citizen & Officer Event: Complaint formally closed and archived
   */
  async notifyComplaintClosed(complaint, adminProfile, { closureRemarks = '' } = {}) {
    if (!complaint) return null;
    const cid = complaint.id || complaint.grievanceId;
    const adminName = adminProfile?.displayName || 'Municipal Administration';

    // A. Notify Citizen of Closure
    if (complaint.citizenId) {
      await this.createNotification({
        notificationId: `NOTIF_${cid}_CLOSED_CITIZEN`,
        grievanceId: cid,
        complaintNumber: cid,
        recipientUid: complaint.citizenId,
        recipientRole: 'CITIZEN',
        departmentId: complaint.departmentId,
        type: NOTIFICATION_TYPES.CLOSED,
        severity: NOTIFICATION_SEVERITY.NORMAL,
        title: 'Complaint Formally Closed',
        message: `Grievance #${cid} has been officially closed and archived by ${adminName}.${closureRemarks ? ` Remarks: "${closureRemarks}"` : ''}`,
        destination: `/citizen/grievance/${cid}`,
        metadata: { closedAt: new Date().toISOString() },
      });

      // A2. Feedback Invitation for Citizen (Idempotent Notification)
      await this.createNotification({
        notificationId: `NOTIF_${cid}_FEEDBACK_INVITE`,
        grievanceId: cid,
        complaintNumber: cid,
        recipientUid: complaint.citizenId,
        recipientRole: 'CITIZEN',
        departmentId: complaint.departmentId,
        type: NOTIFICATION_TYPES.FEEDBACK_INVITATION,
        severity: NOTIFICATION_SEVERITY.NORMAL,
        title: 'Feedback Available: Rate Your Experience',
        message: `Your complaint #${cid} has been closed. Please share your rating on the officer's service and overall resolution.`,
        destination: `/citizen/grievance/${cid}`,
        metadata: { closedAt: new Date().toISOString(), feedbackAvailable: true },
      });
    }

    // B. Notify Assigned Officer
    if (complaint.assignedOfficerId) {
      await this.createNotification({
        notificationId: `NOTIF_${cid}_CLOSED_OFFICER`,
        grievanceId: cid,
        complaintNumber: cid,
        recipientUid: complaint.assignedOfficerId,
        recipientRole: 'OFFICER',
        departmentId: complaint.departmentId,
        type: NOTIFICATION_TYPES.CLOSED,
        severity: NOTIFICATION_SEVERITY.NORMAL,
        title: 'Complaint Formally Closed',
        message: `Grievance #${cid} was officially closed and archived by ${adminName}.`,
        destination: `/officer/grievance/${cid}`,
        metadata: { closedAt: new Date().toISOString() },
      });
    }
  },

  /**
   * Dispatches citizen confirmation after successful feedback submission.
   * Deterministic ID prevents duplicate notifications on retries.
   */
  async notifyFeedbackSubmitted(complaint, citizenProfile) {
    if (!complaint || !complaint.citizenId) return null;
    const cid = complaint.id || complaint.grievanceId;
    return this.createNotification({
      notificationId: `NOTIF_${cid}_FEEDBACK_SUBMITTED`,
      grievanceId: cid,
      complaintNumber: cid,
      recipientUid: complaint.citizenId,
      recipientRole: 'CITIZEN',
      departmentId: complaint.departmentId,
      type: NOTIFICATION_TYPES.FEEDBACK_SUBMITTED,
      severity: NOTIFICATION_SEVERITY.NORMAL,
      title: 'Feedback Recorded Successfully',
      message: `Thank you! Your feedback for Grievance #${cid} has been securely submitted and logged.`,
      destination: `/citizen/grievance/${cid}`,
      metadata: { submittedAt: new Date().toISOString() },
    });
  },

  /**
   * 6. Citizen & Officer Event: SLA extension decision / delay updates
   */
  async notifySLAExtension(complaint, extension, adminProfile, decision) {
    if (!complaint || !extension) return null;
    const cid = complaint.id || complaint.grievanceId;
    const adminName = adminProfile?.displayName || 'Department Administrator';

    if (decision === 'APPROVED') {
      // A. Citizen SLA Delay notification
      if (complaint.citizenId) {
        await this.createNotification({
          notificationId: `NOTIF_${cid}_SLA_DELAY_${extension.id}`,
          grievanceId: cid,
          complaintNumber: cid,
          recipientUid: complaint.citizenId,
          recipientRole: 'CITIZEN',
          departmentId: complaint.departmentId,
          type: NOTIFICATION_TYPES.SLA_DELAY,
          severity: NOTIFICATION_SEVERITY.WARNING,
          title: 'Resolution Timeline Updated',
          message: `Due to operational requirements ("${extension.reason}"), resolution deadline for #${cid} was extended by ${extension.requestedHours} hours.`,
          destination: `/track?id=${cid}`,
          metadata: { extensionId: extension.id, hours: extension.requestedHours },
        });
      }

      // B. Officer approval notification
      if (extension.requestedByOfficerId) {
        await this.createNotification({
          notificationId: `NOTIF_${cid}_SLA_EXT_APPROVED_${extension.id}`,
          grievanceId: cid,
          complaintNumber: cid,
          recipientUid: extension.requestedByOfficerId,
          recipientRole: 'OFFICER',
          departmentId: complaint.departmentId,
          type: NOTIFICATION_TYPES.STATUS_UPDATE,
          severity: NOTIFICATION_SEVERITY.NORMAL,
          title: 'SLA Extension Request Approved',
          message: `Your SLA extension request for +${extension.requestedHours}h on complaint #${cid} was APPROVED by ${adminName}.`,
          destination: `/officer/grievance/${cid}`,
          metadata: { extensionId: extension.id, decision: 'APPROVED' },
        });
      }
    } else {
      // Rejection: Officer notification
      if (extension.requestedByOfficerId) {
        await this.createNotification({
          notificationId: `NOTIF_${cid}_SLA_EXT_REJECTED_${extension.id}`,
          grievanceId: cid,
          complaintNumber: cid,
          recipientUid: extension.requestedByOfficerId,
          recipientRole: 'OFFICER',
          departmentId: complaint.departmentId,
          type: NOTIFICATION_TYPES.STATUS_UPDATE,
          severity: NOTIFICATION_SEVERITY.WARNING,
          title: 'SLA Extension Request Rejected',
          message: `Your SLA extension request on complaint #${cid} was REJECTED by ${adminName}.`,
          destination: `/officer/grievance/${cid}`,
          metadata: { extensionId: extension.id, decision: 'REJECTED' },
        });
      }
    }
  },

  /**
   * 7. Citizen & Officer Event: Complaint reassigned
   */
  async notifyComplaintReassigned(complaint, prevOfficerUid, newOfficerProfile, adminProfile) {
    if (!complaint) return null;
    const cid = complaint.id || complaint.grievanceId;
    const newOfficerName = newOfficerProfile?.displayName || 'Field Officer';
    const newOfficerUid = newOfficerProfile?.uid;

    // A. Notify Citizen
    if (complaint.citizenId) {
      await this.createNotification({
        notificationId: `NOTIF_${cid}_REASSIGNED_CITIZEN_${newOfficerUid || Date.now()}`,
        grievanceId: cid,
        complaintNumber: cid,
        recipientUid: complaint.citizenId,
        recipientRole: 'CITIZEN',
        departmentId: complaint.departmentId,
        type: NOTIFICATION_TYPES.REASSIGNED,
        severity: NOTIFICATION_SEVERITY.NORMAL,
        title: 'Officer Reassigned',
        message: `Grievance #${cid} has been reassigned to officer ${newOfficerName} for expedited handling.`,
        destination: `/track?id=${cid}`,
        metadata: { newOfficerUid },
      });
    }

    // B. Notify Previous Officer
    if (prevOfficerUid && prevOfficerUid !== newOfficerUid) {
      await this.createNotification({
        notificationId: `NOTIF_${cid}_REASSIGNED_FROM_${prevOfficerUid}`,
        grievanceId: cid,
        complaintNumber: cid,
        recipientUid: prevOfficerUid,
        recipientRole: 'OFFICER',
        departmentId: complaint.departmentId,
        type: NOTIFICATION_TYPES.REASSIGNED,
        severity: NOTIFICATION_SEVERITY.NORMAL,
        title: 'Complaint Reassigned Away',
        message: `Complaint #${cid} was reassigned to another officer by administration.`,
        destination: `/officer`,
        metadata: { reassignedTo: newOfficerUid },
      });
    }

    // C. Notify New Officer
    if (newOfficerUid) {
      await this.createNotification({
        notificationId: `NOTIF_${cid}_ASSIGNED_TO_${newOfficerUid}`,
        grievanceId: cid,
        complaintNumber: cid,
        recipientUid: newOfficerUid,
        recipientRole: 'OFFICER',
        departmentId: complaint.departmentId,
        type: NOTIFICATION_TYPES.ASSIGNED,
        severity: NOTIFICATION_SEVERITY.NORMAL,
        title: 'New Complaint Assigned to You',
        message: `Complaint #${cid} has been assigned to you by ${adminProfile?.displayName || 'Administration'}. Please review and take action.`,
        destination: `/officer/grievance/${cid}`,
        metadata: { assignedBy: adminProfile?.uid },
      });
    }
  },

  /**
   * 8. Officer Event: SLA approaching deadline
   */
  async notifySLAApproaching(complaint, slaType = 'Resolution', hoursRemaining = 2) {
    if (!complaint) return null;
    const cid = complaint.id || complaint.grievanceId;
    const officerUid = complaint.assignedOfficerId;

    const notifId = `NOTIF_${cid}_SLA_APPROACHING_${Math.round(hoursRemaining)}H`;
    return this.createNotification({
      notificationId: notifId,
      grievanceId: cid,
      complaintNumber: cid,
      recipientUid: officerUid || null,
      recipientRole: 'OFFICER',
      departmentId: complaint.departmentId,
      type: NOTIFICATION_TYPES.SLA_WARNING,
      severity: NOTIFICATION_SEVERITY.WARNING,
      title: `${slaType} SLA Approaching Deadline`,
      message: `Complaint #${cid} has ~${hoursRemaining} hours remaining before the ${slaType} SLA deadline. Please expedite action.`,
      destination: `/officer/grievance/${cid}`,
      relatedSlaDeadline: slaType === 'Response' ? complaint.responseSlaDue : complaint.resolutionSlaDue,
      metadata: { slaType, hoursRemaining },
    });
  },

  /**
   * 9. Operational status of external communication channels
   */
  getCommunicationChannelStatus() {
    return communicationGateway.getChannelStatus();
  },
};
