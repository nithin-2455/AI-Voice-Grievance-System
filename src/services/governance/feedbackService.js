/**
 * @file feedbackService.js
 * @description Citizen Feedback & Officer Performance Analytics Governance Service.
 * Implements strict 7-question validation, closed-complaint verification gate,
 * deterministic atomic single-submission duplicate prevention, immutability,
 * and RBAC-scoped administrator performance analytics.
 */

import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  query,
  where,
  orderBy,
  serverTimestamp,
} from 'firebase/firestore';
import { db, isFirebaseConfigured } from '../firebase/firebaseConfig.js';
import { grievanceService } from '../firebase/grievanceService.js';
import { auditLogService } from '../firebase/auditLogService.js';
import { notificationService } from './notificationService.js';
import {
  COMPLAINT_STATUS,
  USER_ROLES,
  AUDIT_ACTIONS,
  FEEDBACK_QUESTIONS,
  CATEGORIES,
} from '../../models/schema.js';

// Local storage key for offline persistent store
const LOCAL_FEEDBACK_KEY = 'civicpulse_feedback_db';
const LOCAL_GRIEVANCES_KEY = 'civicpulse_grievances_db';

function isDemoSession(user) {
  if (user && typeof user.isDemo === 'boolean') return user.isDemo;
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem('civicpulse_auth_session');
      if (raw) {
        const parsed = JSON.parse(raw);
        return parsed?.isDemo === true;
      }
    }
  } catch (e) {}
  return false;
}

function matchesDemoRecord(docData, isDemo) {
  return Boolean(isDemo) === Boolean(docData?.isDemo === true);
}

function getLocalFeedback() {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(LOCAL_FEEDBACK_KEY) : null;
    return raw ? JSON.parse(raw) : [];
  } catch (err) {
    return [];
  }
}

function saveLocalFeedback(list) {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(LOCAL_FEEDBACK_KEY, JSON.stringify(list));
    }
  } catch (err) {
    console.error('Error saving local feedback:', err);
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

export const feedbackService = {
  /**
   * Validates that all seven responses match the required question definitions,
   * types, and allowed ranges. Rejects unexpected text/comment fields.
   */
  validateFeedbackResponses(responses) {
    if (!responses || typeof responses !== 'object') {
      throw new Error('Feedback responses object is required.');
    }

    // Check for disallowed text/comment fields
    const disallowedKeys = ['comment', 'comments', 'feedbackText', 'text', 'remarks', 'notes'];
    for (const key of disallowedKeys) {
      if (responses[key] !== undefined && responses[key] !== null && String(responses[key]).trim() !== '') {
        throw new Error(`Invalid feedback submission: Free-text field '${key}' is not permitted.`);
      }
    }

    // Question 1: How would you rate the officer's overall service? (1-5 stars)
    const q1 = Number(responses.q1_service_rating);
    if (!Number.isInteger(q1) || q1 < 1 || q1 > 5) {
      throw new Error("Question 1 is required: Officer overall service rating must be an integer between 1 and 5.");
    }

    // Question 2: Was your complaint attended to within the expected timeframe? (Yes / No / Not sure)
    const allowedQ2 = ['Yes', 'No', 'Not sure'];
    if (!allowedQ2.includes(responses.q2_timeframe)) {
      throw new Error("Question 2 is required: Expected timeframe must be one of: 'Yes', 'No', or 'Not sure'.");
    }

    // Question 3: How would you rate the officer's politeness and professionalism? (1-5 stars)
    const q3 = Number(responses.q3_professionalism);
    if (!Number.isInteger(q3) || q3 < 1 || q3 > 5) {
      throw new Error("Question 3 is required: Officer professionalism rating must be an integer between 1 and 5.");
    }

    // Question 4: Were you kept informed about progress...? (1-5 stars or Not applicable)
    const q4Raw = responses.q4_updates_communication;
    const isQ4NA = q4Raw === 'Not applicable' || q4Raw === 'N/A';
    const q4Num = Number(q4Raw);
    if (!isQ4NA && (!Number.isInteger(q4Num) || q4Num < 1 || q4Num > 5)) {
      throw new Error("Question 4 is required: Updates communication rating must be 1-5 stars or 'Not applicable'.");
    }

    // Question 5: How satisfied are you with the resolution of your complaint? (1-5 stars)
    const q5 = Number(responses.q5_resolution_satisfaction);
    if (!Number.isInteger(q5) || q5 < 1 || q5 > 5) {
      throw new Error("Question 5 is required: Resolution satisfaction rating must be an integer between 1 and 5.");
    }

    // Question 6: Was your complaint resolved as explained to you? (Yes / Partially / No)
    const allowedQ6 = ['Yes', 'Partially', 'No'];
    if (!allowedQ6.includes(responses.q6_resolved_as_explained)) {
      throw new Error("Question 6 is required: Resolution explanation must be one of: 'Yes', 'Partially', or 'No'.");
    }

    // Question 7: How would you rate your overall experience with the complaint resolution process? (1-5 stars)
    const q7 = Number(responses.q7_overall_experience);
    if (!Number.isInteger(q7) || q7 < 1 || q7 > 5) {
      throw new Error("Question 7 is required: Overall experience rating must be an integer between 1 and 5.");
    }

    return true;
  },

  /**
   * Submits citizen feedback for a formally CLOSED complaint.
   * Enforces:
   * 1. Citizen authentication & ownership
   * 2. Complaint is strictly in CLOSED status
   * 3. Deterministic ID atomic check (FEEDBACK_{complaintId}) to prevent duplicates
   * 4. Validation of all seven answers
   * 5. Dispatch of confirmation notification and audit log
   */
  async submitFeedback(complaintId, citizenProfile, responses) {
    if (!citizenProfile || !citizenProfile.uid) {
      throw new Error('Access Denied: Authentication required to submit citizen feedback.');
    }

    if (!complaintId) {
      throw new Error('Complaint ID is required.');
    }

    // 1. Fetch complaint
    const complaint = await grievanceService.getGrievanceById(complaintId, citizenProfile);
    if (!complaint) {
      throw new Error(`Complaint #${complaintId} not found.`);
    }

    const cid = complaint.id || complaint.grievanceId || complaintId;

    // 2. Ownership Verification
    if (complaint.citizenId !== citizenProfile.uid) {
      throw new Error('Access Denied: Only the verified owner of this complaint can submit feedback.');
    }

    // 3. Status Verification Gate: Must be formally CLOSED
    if (complaint.status !== COMPLAINT_STATUS.CLOSED) {
      throw new Error(
        `Cannot submit feedback: Complaint status is ${complaint.status}. Feedback can only be submitted after formal administrative closure (CLOSED).`
      );
    }

    // 4. Duplicate Check (Atomic / Deterministic Strategy)
    const feedbackId = `FEEDBACK_${cid}`;
    const localList = getLocalFeedback();
    const existingLocal = localList.find((f) => f.feedbackId === feedbackId || f.complaintId === cid);

    if (existingLocal || complaint.hasFeedback) {
      throw new Error('Feedback has already been submitted for this complaint. Only one submission is permitted.');
    }

    if (isFirebaseConfigured() && db) {
      try {
        const feedbackRef = doc(db, 'complaint_feedback', feedbackId);
        const existingSnap = await getDoc(feedbackRef);
        if (existingSnap.exists()) {
          throw new Error('Feedback has already been submitted for this complaint. Only one submission is permitted.');
        }
      } catch (err) {
        if (err.message && err.message.includes('Feedback has already been submitted')) {
          throw err;
        }
        console.warn('Firestore feedback duplicate pre-check warning:', err);
      }
    }

    // 5. Validate the seven responses
    this.validateFeedbackResponses(responses);

    // 6. Compute numerical ratings
    const num1 = Number(responses.q1_service_rating);
    const num3 = Number(responses.q3_professionalism);
    const num5 = Number(responses.q5_resolution_satisfaction);
    const num7 = Number(responses.q7_overall_experience);
    const isQ4NA = responses.q4_updates_communication === 'Not applicable' || responses.q4_updates_communication === 'N/A';
    const num4 = isQ4NA ? null : Number(responses.q4_updates_communication);

    const numericStars = [num1, num3, num5, num7, ...(num4 !== null ? [num4] : [])];
    const averageStarRating = Math.round((numericStars.reduce((acc, v) => acc + v, 0) / numericStars.length) * 10) / 10;

    // 7. Canonical relationships from actual complaint
    const assignedOfficerId = complaint.assignedOfficerId || null;
    const officerName = complaint.assignedOfficerName || complaint.assignedOfficer || (assignedOfficerId ? 'Assigned Officer' : 'Unassigned / Queue');
    const departmentId = complaint.departmentId || 'roads';
    const departmentName = complaint.departmentName || (CATEGORIES[departmentId.toUpperCase()]?.departmentName || 'General Operations');
    const district = complaint.district || complaint.location?.district || 'Salem';
    const village = complaint.village || complaint.location?.village || '';

    const timestamp = new Date().toISOString();

    const isDemo = Boolean(complaint.isDemo === true || isDemoSession(citizenProfile));
    const feedbackRecord = {
      id: feedbackId,
      feedbackId,
      isDemo,
      complaintId: cid,
      citizenId: citizenProfile.uid,
      citizenName: citizenProfile.displayName || 'Citizen',
      assignedOfficerId,
      officerName,
      departmentId,
      departmentName,
      district,
      village,
      responses: {
        q1_service_rating: num1,
        q2_timeframe: responses.q2_timeframe,
        q3_professionalism: num3,
        q4_updates_communication: isQ4NA ? 'Not applicable' : num4,
        q5_resolution_satisfaction: num5,
        q6_resolved_as_explained: responses.q6_resolved_as_explained,
        q7_overall_experience: num7,
      },
      computedScores: {
        averageStarRating,
      },
      createdAt: timestamp,
    };

    // 8. Persist to Firestore if configured
    if (isFirebaseConfigured() && db) {
      try {
        const feedbackRef = doc(db, 'complaint_feedback', feedbackId);
        await setDoc(feedbackRef, {
          ...feedbackRecord,
          createdAt: serverTimestamp(),
        });

        // Mark complaint as having feedback
        const complaintRef = doc(db, 'complaints', cid);
        await updateDoc(complaintRef, {
          hasFeedback: true,
          feedbackId,
          feedbackSubmittedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        console.error('Firestore feedback write error:', err);
      }
    }

    // 9. Persist to Local Storage
    localList.unshift(feedbackRecord);
    saveLocalFeedback(localList);

    // Update complaint locally
    const grievances = getLocalGrievances();
    const updatedGrievances = grievances.map((g) => {
      if (g.id === cid || g.grievanceId === cid) {
        return {
          ...g,
          hasFeedback: true,
          feedbackId,
          feedbackSubmittedAt: timestamp,
          updatedAt: timestamp,
        };
      }
      return g;
    });
    saveLocalGrievances(updatedGrievances);

    // 10. Confirmation Notification
    try {
      await notificationService.notifyFeedbackSubmitted(complaint, citizenProfile);
    } catch (notifErr) {
      console.warn('Failed to dispatch feedback confirmation notification:', notifErr);
    }

    // 11. Audit Log Entry
    try {
      await auditLogService.logAction({
        grievanceId: cid,
        complaintNumber: cid,
        actorUid: citizenProfile.uid,
        actorName: citizenProfile.displayName || 'Citizen',
        actorRole: USER_ROLES.CITIZEN,
        departmentId,
        action: AUDIT_ACTIONS.CITIZEN_FEEDBACK_SUBMITTED,
        previousStatus: COMPLAINT_STATUS.CLOSED,
        newStatus: COMPLAINT_STATUS.CLOSED,
        details: `Citizen submitted 7-question performance rating for Grievance #${cid}. Overall Score: ${averageStarRating}/5.`,
        metadata: {
          feedbackId,
          assignedOfficerId,
          averageStarRating,
          district,
          village,
        },
      });
    } catch (auditErr) {
      console.warn('Failed to write audit log for feedback submission:', auditErr);
    }

    return {
      success: true,
      feedbackId,
      feedback: feedbackRecord,
    };
  },

  /**
   * Retrieves feedback for a specific complaint with authorization checks.
   * Submitting citizen or authorized department/super admin can read.
   */
  async getFeedbackByComplaintId(complaintId, userProfile) {
    if (!complaintId) return null;
    const cid = complaintId;
    const feedbackId = `FEEDBACK_${cid}`;

    let feedback = null;
    if (isFirebaseConfigured() && db) {
      try {
        const feedbackRef = doc(db, 'complaint_feedback', feedbackId);
        const snap = await getDoc(feedbackRef);
        if (snap.exists()) {
          feedback = { id: snap.id, ...snap.data() };
        }
      } catch (err) {
        console.warn('Firestore getFeedback error:', err);
      }
    }

    if (!feedback) {
      const localList = getLocalFeedback();
      feedback = localList.find((f) => f.feedbackId === feedbackId || f.complaintId === cid) || null;
    }

    if (!feedback) return null;

    // Authorization Gate
    if (userProfile) {
      const isOwner = feedback.citizenId === userProfile.uid;
      const isSuper = userProfile.role === USER_ROLES.SUPER_ADMIN;
      const isDeptAdmin =
        userProfile.role === USER_ROLES.DEPARTMENT_ADMIN &&
        feedback.departmentId === userProfile.departmentId;

      if (!isOwner && !isSuper && !isDeptAdmin) {
        throw new Error('Access Denied: You do not have permission to view this feedback.');
      }
    }

    return feedback;
  },

  /**
   * Retrieves all feedback records scoped strictly by administrator RBAC.
   * Super Admin: all feedback
   * Department Admin: strictly their assigned department
   * Officers and Citizens: Access Denied
   */
  async getAllFeedback(userProfile, filters = {}) {
    if (
      !userProfile ||
      ![USER_ROLES.DEPARTMENT_ADMIN, USER_ROLES.SUPER_ADMIN].includes(userProfile.role)
    ) {
      throw new Error('Access Denied: Officer performance analytics are restricted to authorized administrators.');
    }

    const isDemo = isDemoSession(userProfile);
    let allFeedback = [];
    if (isFirebaseConfigured() && db) {
      try {
        const colRef = collection(db, 'complaint_feedback');
        const q = isDemo
          ? query(colRef, where('isDemo', '==', true))
          : query(colRef, orderBy('createdAt', 'desc'));
        const snap = await getDocs(q);
        allFeedback = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      } catch (err) {
        console.warn('Firestore getAllFeedback error:', err);
        allFeedback = getLocalFeedback();
      }
    } else {
      allFeedback = getLocalFeedback();
    }

    allFeedback = allFeedback
      .filter((f) => matchesDemoRecord(f, isDemo))
      .sort((a, b) => new Date(b.createdAt?.toDate ? b.createdAt.toDate() : b.createdAt || 0) - new Date(a.createdAt?.toDate ? a.createdAt.toDate() : a.createdAt || 0));

    // Apply Department Boundary
    let targetDept = filters.departmentId || 'all';
    if (userProfile.role === USER_ROLES.DEPARTMENT_ADMIN) {
      if (targetDept !== 'all' && targetDept !== userProfile.departmentId) {
        throw new Error(
          `Access Denied: Department Admin for (${userProfile.departmentId.toUpperCase()}) cannot view feedback for another department.`
        );
      }
      targetDept = userProfile.departmentId;
    }

    return allFeedback.filter((f) => {
      if (targetDept !== 'all' && f.departmentId !== targetDept) return false;
      if (filters.district && filters.district !== 'all' && f.district !== filters.district) return false;
      if (filters.officerId && filters.officerId !== 'all' && f.assignedOfficerId !== filters.officerId) return false;
      return true;
    });
  },

  /**
   * Computes comprehensive Officer Performance & Citizen Feedback Analytics
   * @param {Object} userProfile - Admin profile
   * @param {Object} filters - { departmentId, district, officerId, dateRange }
   */
  async getOfficerPerformanceAnalytics(userProfile, filters = {}) {
    if (
      !userProfile ||
      ![USER_ROLES.DEPARTMENT_ADMIN, USER_ROLES.SUPER_ADMIN].includes(userProfile.role)
    ) {
      throw new Error('Access Denied: Officer performance analytics are restricted to authorized administrators.');
    }

    const {
      departmentId = 'all',
      district = 'all',
      officerId = 'all',
      dateRange = 'all_time',
    } = filters;

    // Department boundary lock
    let targetDept = departmentId;
    if (userProfile.role === USER_ROLES.DEPARTMENT_ADMIN) {
      if (departmentId !== 'all' && departmentId !== userProfile.departmentId) {
        throw new Error(
          `Access Denied: Department Admin for (${userProfile.departmentId.toUpperCase()}) cannot view analytics for another department.`
        );
      }
      targetDept = userProfile.departmentId;
    }

    const rawFeedback = await this.getAllFeedback(userProfile, {
      departmentId: targetDept,
      district,
      officerId,
    });

    // Apply date range filter
    const now = new Date();
    const filteredFeedback = rawFeedback.filter((item) => {
      if (dateRange === 'all_time' || !dateRange) return true;
      const created = new Date(item.createdAt);
      if (isNaN(created.getTime())) return true;

      const diffMs = now - created;
      const diffHours = diffMs / (1000 * 60 * 60);

      if (dateRange === 'today') return diffHours <= 24;
      if (dateRange === 'last_7_days') return diffHours <= 24 * 7;
      if (dateRange === 'last_30_days') return diffHours <= 24 * 30;
      return true;
    });

    return this.computePerformanceMetrics(filteredFeedback, targetDept);
  },

  /**
   * Aggregates feedback metrics from an array of feedback documents.
   * Handles empty feedback lists gracefully without NaN.
   */
  computePerformanceMetrics(feedbackList = [], targetDept = 'all') {
    const totalResponses = feedbackList.length;

    if (totalResponses === 0) {
      return {
        totalResponses: 0,
        averageServiceRating: 0,
        averageProfessionalism: 0,
        averageResolutionSatisfaction: 0,
        averageOverallExperience: 0,
        averageStarRating: 0,
        timeframeBreakdown: { Yes: 0, No: 0, 'Not sure': 0 },
        resolvedAsExplainedBreakdown: { Yes: 0, Partially: 0, No: 0 },
        questionDistributions: {
          q1: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
          q3: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
          q4: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 'Not applicable': 0 },
          q5: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
          q7: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
        },
        officerBreakdown: [],
        departmentBreakdown: [],
        districtBreakdown: [],
        trendOverTime: [],
      };
    }

    let sumQ1 = 0;
    let sumQ3 = 0;
    let sumQ5 = 0;
    let sumQ7 = 0;
    let sumAvgStar = 0;

    const timeframeBreakdown = { Yes: 0, No: 0, 'Not sure': 0 };
    const resolvedAsExplainedBreakdown = { Yes: 0, Partially: 0, No: 0 };

    const q1Dist = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    const q3Dist = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    const q4Dist = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 'Not applicable': 0 };
    const q5Dist = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    const q7Dist = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };

    const officerMap = {};
    const departmentMap = {};
    const districtMap = {};
    const trendMap = {};

    for (const f of feedbackList) {
      const resp = f.responses || {};

      // Q1
      const q1 = Number(resp.q1_service_rating) || 0;
      sumQ1 += q1;
      if (q1 >= 1 && q1 <= 5) q1Dist[q1]++;

      // Q2
      if (timeframeBreakdown[resp.q2_timeframe] !== undefined) {
        timeframeBreakdown[resp.q2_timeframe]++;
      }

      // Q3
      const q3 = Number(resp.q3_professionalism) || 0;
      sumQ3 += q3;
      if (q3 >= 1 && q3 <= 5) q3Dist[q3]++;

      // Q4
      const q4 = resp.q4_updates_communication;
      if (q4 === 'Not applicable' || q4 === 'N/A') {
        q4Dist['Not applicable']++;
      } else {
        const q4Num = Number(q4);
        if (q4Num >= 1 && q4Num <= 5) q4Dist[q4Num]++;
      }

      // Q5
      const q5 = Number(resp.q5_resolution_satisfaction) || 0;
      sumQ5 += q5;
      if (q5 >= 1 && q5 <= 5) q5Dist[q5]++;

      // Q6
      if (resolvedAsExplainedBreakdown[resp.q6_resolved_as_explained] !== undefined) {
        resolvedAsExplainedBreakdown[resp.q6_resolved_as_explained]++;
      }

      // Q7
      const q7 = Number(resp.q7_overall_experience) || 0;
      sumQ7 += q7;
      if (q7 >= 1 && q7 <= 5) q7Dist[q7]++;

      // Computed star
      const star = f.computedScores?.averageStarRating || q7 || 0;
      sumAvgStar += star;

      // Grouping: Officer
      const offKey = f.assignedOfficerId || 'UNASSIGNED';
      if (!officerMap[offKey]) {
        officerMap[offKey] = {
          officerId: f.assignedOfficerId || null,
          officerName: f.officerName || (f.assignedOfficerId ? 'Assigned Officer' : 'Unassigned / Queue'),
          departmentId: f.departmentId,
          count: 0,
          sumQ1: 0,
          sumQ3: 0,
          sumQ5: 0,
          sumQ7: 0,
        };
      }
      officerMap[offKey].count++;
      officerMap[offKey].sumQ1 += q1;
      officerMap[offKey].sumQ3 += q3;
      officerMap[offKey].sumQ5 += q5;
      officerMap[offKey].sumQ7 += q7;

      // Grouping: Department
      const deptKey = f.departmentId || 'roads';
      if (!departmentMap[deptKey]) {
        departmentMap[deptKey] = {
          departmentId: deptKey,
          departmentName: f.departmentName || (CATEGORIES[deptKey.toUpperCase()]?.departmentName || deptKey),
          count: 0,
          sumAvgStar: 0,
          sumQ5: 0,
        };
      }
      departmentMap[deptKey].count++;
      departmentMap[deptKey].sumAvgStar += star;
      departmentMap[deptKey].sumQ5 += q5;

      // Grouping: District
      const distKey = f.district || 'Salem';
      if (!districtMap[distKey]) {
        districtMap[distKey] = {
          district: distKey,
          count: 0,
          sumAvgStar: 0,
        };
      }
      districtMap[distKey].count++;
      districtMap[distKey].sumAvgStar += star;

      // Trend over time (grouped by YYYY-MM-DD)
      const dateStr = f.createdAt ? f.createdAt.substring(0, 10) : 'Recent';
      if (!trendMap[dateStr]) {
        trendMap[dateStr] = { date: dateStr, count: 0, sumStar: 0 };
      }
      trendMap[dateStr].count++;
      trendMap[dateStr].sumStar += star;
    }

    const round1 = (val) => Math.round(val * 10) / 10;

    const officerBreakdown = Object.values(officerMap).map((o) => ({
      officerId: o.officerId,
      officerName: o.officerName,
      departmentId: o.departmentId,
      responseCount: o.count,
      averageServiceRating: round1(o.sumQ1 / o.count),
      averageProfessionalism: round1(o.sumQ3 / o.count),
      averageResolutionSatisfaction: round1(o.sumQ5 / o.count),
      averageOverallExperience: round1(o.sumQ7 / o.count),
    }));

    const departmentBreakdown = Object.values(departmentMap).map((d) => ({
      departmentId: d.departmentId,
      departmentName: d.departmentName,
      responseCount: d.count,
      averageStarRating: round1(d.sumAvgStar / d.count),
      averageResolutionSatisfaction: round1(d.sumQ5 / d.count),
    }));

    const districtBreakdown = Object.values(districtMap).map((d) => ({
      district: d.district,
      responseCount: d.count,
      averageStarRating: round1(d.sumAvgStar / d.count),
    }));

    const trendOverTime = Object.values(trendMap)
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((t) => ({
        date: t.date,
        responseCount: t.count,
        averageStarRating: round1(t.sumStar / t.count),
      }));

    return {
      totalResponses,
      averageServiceRating: round1(sumQ1 / totalResponses),
      averageProfessionalism: round1(sumQ3 / totalResponses),
      averageResolutionSatisfaction: round1(sumQ5 / totalResponses),
      averageOverallExperience: round1(sumQ7 / totalResponses),
      averageStarRating: round1(sumAvgStar / totalResponses),
      timeframeBreakdown,
      resolvedAsExplainedBreakdown,
      questionDistributions: {
        q1: q1Dist,
        q3: q3Dist,
        q4: q4Dist,
        q5: q5Dist,
        q7: q7Dist,
      },
      officerBreakdown,
      departmentBreakdown,
      districtBreakdown,
      trendOverTime,
    };
  },
};
