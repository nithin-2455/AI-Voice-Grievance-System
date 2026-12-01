/**
 * @file analyticsRoutes.js
 * @description Trusted server-side endpoints for administrative analytics and municipal insights.
 * Enforces strict role-based access control (Department Admin and Super Admin only).
 * Department Admins are locked strictly to their assigned municipal department.
 */

import { Router } from 'express';
import { db } from '../services/firebaseAdmin.js';
import { authenticateToken } from '../middleware/authMiddleware.js';
import { inMemoryComplaints, matchesDepartment } from './complaintRoutes.js';

const router = Router();

const CATEGORY_META = {
  roads: { id: 'roads', name: 'Roads & Infrastructure', code: 'DEPT_ROADS', color: '#f97316' },
  drainage: { id: 'drainage', name: 'Drainage & Sewerage', code: 'DEPT_DRAINAGE', color: '#06b6d4' },
  garbage: { id: 'garbage', name: 'Sanitation & Solid Waste', code: 'DEPT_SANITATION', color: '#10b981' },
  water: { id: 'water', name: 'Water Supply & Quality', code: 'DEPT_WATER', color: '#3b82f6' },
  streetlights: { id: 'streetlights', name: 'Electricity & Streetlights', code: 'DEPT_ELECTRICITY', color: '#eab308' },
  infrastructure: { id: 'infrastructure', name: 'Public Works & Infrastructure', code: 'DEPT_WORKS', color: '#8b5cf6' },
  other: { id: 'other', name: 'General Municipal Operations', code: 'DEPT_GENERAL', color: '#64748b' },
};

/**
 * GET /api/analytics
 * Retrieve administrative municipal analytics with strict RBAC enforcement.
 * Query parameters: department, dateRange, district, village, status, priority
 */
router.get('/', authenticateToken, async (req, res) => {
  try {
    const { role, department: userDept } = req.user;

    // RBAC: Restricted exclusively to Department Admins and Super Admins
    if (role !== 'super_admin' && role !== 'department_admin') {
      return res.status(403).json({
        success: false,
        error: 'Forbidden: Administrative analytics are restricted to authorized Municipal Administrators.',
      });
    }

    const departmentParam = req.query.department || req.query.departmentId || 'all';
    const {
      dateRange = 'all_time',
      district = 'all',
      village = 'all',
      status = 'all',
      priority = 'all',
    } = req.query;

    const department = departmentParam;

    // Scope lock: Department Admin can only view their assigned department
    const userDepartment = userDept || req.user.departmentId;
    let targetDept = department;
    if (role === 'department_admin') {
      if (department !== 'all' && department !== userDepartment) {
        return res.status(403).json({
          success: false,
          error: `Forbidden: Department Admin for (${userDepartment}) cannot view analytics for (${department}).`,
        });
      }
      targetDept = userDepartment;
    }

    // Fetch complaints from Firestore / fallback in-memory store
    let complaints = [];
    if (db) {
      try {
        let colRef = db.collection('complaints');
        let queryRef = colRef;

        if (targetDept !== 'all') {
          queryRef = queryRef.where('department', '==', targetDept);
        }

        const snapshot = await queryRef.get();
        snapshot.forEach((doc) => complaints.push(doc.data()));
      } catch (dbErr) {
        console.warn('[Analytics] Firestore query notice:', dbErr.message);
      }
    }

    if (complaints.length === 0 && inMemoryComplaints.size > 0) {
      const all = Array.from(inMemoryComplaints.values());
      if (targetDept !== 'all') {
        complaints = all.filter((c) => matchesDepartment(targetDept, c));
      } else {
        complaints = all;
      }
    }

    // Enforce demo vs production scope isolation
    const reqIsDemo = Boolean(req.user?.isDemo === true);
    complaints = complaints.filter((c) => Boolean(c?.isDemo === true) === reqIsDemo);

    // 1. Filter by Date Range
    const now = new Date();
    const filteredByDate = complaints.filter((c) => {
      if (!c.createdAt) return true;
      const created = new Date(c.createdAt);
      if (dateRange === 'today') {
        const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        return created >= startOfToday;
      }
      if (dateRange === 'last_7_days') {
        const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 3600 * 1000);
        return created >= sevenDaysAgo;
      }
      if (dateRange === 'last_30_days') {
        const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 3600 * 1000);
        return created >= thirtyDaysAgo;
      }
      return true;
    });

    // 2. Filter by District & Village
    const filteredByGeo = filteredByDate.filter((c) => {
      if (district !== 'all') {
        const cDist = c.district || c.location?.district;
        if (!cDist || cDist.toLowerCase() !== district.toLowerCase()) return false;
      }
      if (village !== 'all') {
        const cVill = c.village || c.location?.village;
        if (!cVill || cVill.toLowerCase() !== village.toLowerCase()) return false;
      }
      return true;
    });

    // 3. Filter by Status
    const filteredByStatus = filteredByGeo.filter((c) => {
      if (status === 'all') return true;
      return c.status === status;
    });

    // 4. Filter by Priority
    const finalComplaints = filteredByStatus.filter((c) => {
      if (priority === 'all') return true;
      const p = (c.priorityLevel || c.priority || c.severity || '').toUpperCase();
      return p === priority.toUpperCase();
    });

    // Compute Non-Overlapping Status Groups
    const totalComplaints = finalComplaints.length;
    const newlySubmitted = finalComplaints.filter((c) => c.status === 'SUBMITTED').length;
    const pending = finalComplaints.filter((c) =>
      ['SUBMITTED', 'SEEN', 'VERIFIED'].includes(c.status)
    ).length;
    const inProgress = finalComplaints.filter((c) => c.status === 'IN_PROGRESS').length;
    const underVerification = finalComplaints.filter((c) =>
      ['VERIFICATION', 'RESOLUTION_SUBMITTED', 'COMMUNITY_ACTION_SUBMITTED'].includes(c.status)
    ).length;
    const verifiedResolved = finalComplaints.filter((c) => c.status === 'VERIFIED_RESOLVED').length;
    const closed = finalComplaints.filter((c) => c.status === 'CLOSED').length;
    const totalResolved = verifiedResolved + closed;
    const resolutionRate = totalComplaints > 0 ? Number(((totalResolved / totalComplaints) * 100).toFixed(1)) : 0;

    // SLA Monitoring Calculations
    let overdueResponseCount = 0;
    let overdueResolutionCount = 0;
    let approachingDeadlineCount = 0;

    finalComplaints.forEach((c) => {
      const isResolved = ['VERIFIED_RESOLVED', 'CLOSED'].includes(c.status);

      // Response SLA check: only applies if not seen yet
      if (!c.seenAt && c.responseSlaDue) {
        if (new Date(c.responseSlaDue) < now) {
          overdueResponseCount++;
        }
      }

      // Resolution SLA check: clock continues until VERIFIED_RESOLVED or CLOSED
      if (!isResolved && c.resolutionSlaDue) {
        const dueTime = new Date(c.resolutionSlaDue).getTime();
        const createdTime = new Date(c.createdAt || now).getTime();
        const totalDuration = Math.max(1000, dueTime - createdTime);
        const elapsed = now.getTime() - createdTime;

        if (now.getTime() > dueTime) {
          overdueResolutionCount++;
        } else if ((elapsed / totalDuration) >= 0.75) {
          approachingDeadlineCount++;
        }
      }
    });

    const totalOverdueCount = overdueResponseCount + overdueResolutionCount;

    // Category Distribution
    const categoryCounts = {};
    Object.keys(CATEGORY_META).forEach((k) => {
      categoryCounts[k] = 0;
    });

    finalComplaints.forEach((c) => {
      const cat = c.category || c.categoryId || 'other';
      categoryCounts[cat] = (categoryCounts[cat] || 0) + 1;
    });

    const categoryDistribution = Object.entries(categoryCounts).map(([catId, count]) => {
      const meta = CATEGORY_META[catId] || CATEGORY_META.other;
      return {
        categoryId: catId,
        categoryName: meta.name,
        departmentCode: meta.code,
        count,
        percentage: totalComplaints > 0 ? Number(((count / totalComplaints) * 100).toFixed(1)) : 0,
        color: meta.color,
      };
    });

    // Severity / Priority Distribution
    const priorityCounts = { CRITICAL: 0, HIGH: 0, MEDIUM: 0, LOW: 0 };
    finalComplaints.forEach((c) => {
      const p = (c.priorityLevel || c.priority || c.severity || 'LOW').toUpperCase();
      if (priorityCounts[p] !== undefined) {
        priorityCounts[p]++;
      } else {
        priorityCounts.LOW++;
      }
    });

    const priorityDistribution = [
      { priority: 'Critical', key: 'CRITICAL', count: priorityCounts.CRITICAL, color: '#dc2626' },
      { priority: 'High', key: 'HIGH', count: priorityCounts.HIGH, color: '#ea580c' },
      { priority: 'Medium', key: 'MEDIUM', count: priorityCounts.MEDIUM, color: '#d97706' },
      { priority: 'Low', key: 'LOW', count: priorityCounts.LOW, color: '#2563eb' },
    ].map((item) => ({
      ...item,
      percentage: totalComplaints > 0 ? Number(((item.count / totalComplaints) * 100).toFixed(1)) : 0,
    }));

    // Department Breakdown (Filtered or Overall)
    const deptKeys = targetDept !== 'all' ? [targetDept] : Object.keys(CATEGORY_META);
    const departmentAnalytics = deptKeys.map((deptId) => {
      const meta = CATEGORY_META[deptId] || CATEGORY_META.other;
      const deptList = filteredByGeo.filter((c) => matchesDepartment(deptId, c));
      const deptTotal = deptList.length;
      const deptPending = deptList.filter((c) => ['SUBMITTED', 'SEEN', 'VERIFIED'].includes(c.status)).length;
      const deptInProgress = deptList.filter((c) => c.status === 'IN_PROGRESS').length;
      const deptUnderVerif = deptList.filter((c) =>
        ['VERIFICATION', 'RESOLUTION_SUBMITTED', 'COMMUNITY_ACTION_SUBMITTED'].includes(c.status)
      ).length;
      const deptVerified = deptList.filter((c) => c.status === 'VERIFIED_RESOLVED').length;
      const deptClosed = deptList.filter((c) => c.status === 'CLOSED').length;
      const deptResolved = deptVerified + deptClosed;
      const deptOverdue = deptList.filter((c) => {
        const isRes = ['VERIFIED_RESOLVED', 'CLOSED'].includes(c.status);
        return !isRes && c.resolutionSlaDue && new Date(c.resolutionSlaDue) < now;
      }).length;

      return {
        departmentId: deptId,
        departmentName: meta.name,
        departmentCode: meta.code,
        total: deptTotal,
        pending: deptPending,
        inProgress: deptInProgress,
        underVerification: deptUnderVerif,
        verifiedResolved: deptVerified,
        closed: deptClosed,
        resolved: deptResolved,
        overdueCount: deptOverdue,
        resolutionRate: deptTotal > 0 ? Number(((deptResolved / deptTotal) * 100).toFixed(1)) : 0,
      };
    });

    // Officer Workload Distribution
    const officerMap = new Map();
    finalComplaints.forEach((c) => {
      const officerId = c.assignedOfficerId || c.assignedTo || 'UNASSIGNED';
      const officerName = c.assignedOfficerName || (officerId === 'UNASSIGNED' ? 'Unassigned' : `Officer (${officerId})`);
      if (!officerMap.has(officerId)) {
        officerMap.set(officerId, {
          officerId,
          officerName,
          totalAssigned: 0,
          inProgress: 0,
          underVerification: 0,
          verifiedResolved: 0,
          overdue: 0,
        });
      }
      const entry = officerMap.get(officerId);
      entry.totalAssigned++;
      if (c.status === 'IN_PROGRESS') entry.inProgress++;
      if (['VERIFICATION', 'RESOLUTION_SUBMITTED', 'COMMUNITY_ACTION_SUBMITTED'].includes(c.status)) {
        entry.underVerification++;
      }
      if (['VERIFIED_RESOLVED', 'CLOSED'].includes(c.status)) entry.verifiedResolved++;
      if (!['VERIFIED_RESOLVED', 'CLOSED'].includes(c.status) && c.resolutionSlaDue && new Date(c.resolutionSlaDue) < now) {
        entry.overdue++;
      }
    });

    const officerWorkload = Array.from(officerMap.values()).sort((a, b) => b.totalAssigned - a.totalAssigned);

    const statusDistribution = [
      { status: 'Submitted', count: newlySubmitted, color: '#3b82f6' },
      { status: 'In Progress', count: inProgress, color: '#6366f1' },
      { status: 'Under Verification', count: underVerification, color: '#f59e0b' },
      { status: 'Verified Resolved', count: verifiedResolved, color: '#10b981' },
      { status: 'Closed', count: closed, color: '#059669' },
    ];

    const payload = {
      kpiSummary: {
        totalComplaints,
        newlySubmitted,
        pending,
        inProgress,
        underVerification,
        verifiedResolved,
        closed,
        totalResolved,
        overallResolutionRate: resolutionRate,
        overdueResponseCount,
        overdueResolutionCount,
        totalOverdueCount,
        approachingDeadlineCount,
      },
      departmentAnalytics,
      categoryDistribution,
      priorityDistribution,
      statusDistribution,
      officerWorkload,
      filtersApplied: {
        department: targetDept,
        dateRange,
        district,
        village,
        status,
        priority,
      },
      userScope: {
        role,
        department: userDept,
      },
      generatedAt: now.toISOString(),
    };

    return res.status(200).json({
      success: true,
      data: payload,
      ...payload,
    });
  } catch (error) {
    console.error('[Analytics] Error calculating analytics:', error);
    return res.status(500).json({
      success: false,
      error: 'Failed to calculate administrative analytics',
      details: process.env.NODE_ENV === 'development' ? error.message : undefined,
    });
  }
});

export default router;
