/**
 * @file analyticsService.js
 * @description Production Analytics & Administrative Intelligence Service.
 * Aggregates real grievance data from Firestore / local directory, evaluating
 * live SLA performance, priority distributions, and department resolution rates.
 */

import { grievanceService } from '../firebase/grievanceService.js';
import { slaEngine } from '../governance/slaEngine.js';
import {
  USER_ROLES,
  COMPLAINT_STATUS,
  SEVERITY_LEVELS,
  ESCALATION_LEVELS,
  CATEGORIES,
} from '../../models/schema.js';
import {
  getDistricts,
  getVillagesForDistrict,
  mapLegacyWardToLocation,
} from '../../models/locationMaster.js';

export const analyticsService = {
  /**
   * Generates comprehensive administrative analytics for an authenticated admin
   * @param {Object} adminProfile - Current user profile
   * @param {Object} filters - { departmentId, status, priority, dateRange, district, village }
   */
  async getAnalytics(adminProfile, filters = {}) {
    if (
      !adminProfile ||
      ![USER_ROLES.DEPARTMENT_ADMIN, USER_ROLES.SUPER_ADMIN].includes(adminProfile.role)
    ) {
      throw new Error('Access Denied: Administrative intelligence is restricted to authorized Admins.');
    }

    const {
      departmentId = 'all',
      status = 'all',
      priority = 'all',
      dateRange = 'all_time', // 'all_time' | 'today' | 'last_7_days' | 'last_30_days'
      district = 'all',
      village = 'all',
    } = filters;

    // Security Rule: Department Admin is strictly locked to their assigned department
    let targetDept = departmentId;
    if (adminProfile.role === USER_ROLES.DEPARTMENT_ADMIN) {
      if (departmentId !== 'all' && departmentId !== adminProfile.departmentId) {
        throw new Error(
          `Access Denied: Department Admin for (${adminProfile.departmentId.toUpperCase()}) cannot view analytics for another department.`
        );
      }
      targetDept = adminProfile.departmentId;
    }

    // 1. Fetch raw grievances based on authorized department scope
    const rawGrievances = await grievanceService.getDepartmentGrievances(targetDept);

    return this.computeAnalyticsFromList(rawGrievances, adminProfile, filters);
  },

  /**
   * Computes administrative analytics from an in-memory list of grievances
   * @param {Array} rawGrievances - List of grievance objects
   * @param {Object} adminProfile - Current user profile
   * @param {Object} filters - { departmentId, status, priority, dateRange, district, village }
   */
  computeAnalyticsFromList(rawGrievances = [], adminProfile = {}, filters = {}) {
    const {
      departmentId = 'all',
      status = 'all',
      priority = 'all',
      dateRange = 'all_time',
      district = 'all',
      village = 'all',
    } = filters;

    const userDept = adminProfile.departmentId || adminProfile.department;
    let targetDept = departmentId;
    if (adminProfile.role === USER_ROLES.DEPARTMENT_ADMIN || adminProfile.role === 'department_admin') {
      targetDept = userDept;
    }

    let scopedGrievances = Array.isArray(rawGrievances) ? rawGrievances : [];
    if (targetDept && targetDept !== 'all') {
      scopedGrievances = scopedGrievances.filter((g) => {
        const gDept = g.departmentId || g.department || (g.category === 'electricity' ? 'streetlights' : g.category);
        return gDept === targetDept;
      });
    }

    // 2. Apply Date Range Filter
    const now = new Date();
    const filteredByDate = scopedGrievances.filter((g) => {
      if (!g || !g.createdAt) return true;
      const createdDate = new Date(g.createdAt);
      if (dateRange === 'today') {
        const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        return createdDate >= startOfToday;
      }
      if (dateRange === 'last_7_days') {
        const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
        return createdDate >= sevenDaysAgo;
      }
      if (dateRange === 'last_30_days') {
        const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
        return createdDate >= thirtyDaysAgo;
      }
      return true; // 'all_time'
    });

    // 3. Apply District & Village Filters (with legacy ward backward-compatibility)
    const filteredByGeo = filteredByDate.filter((g) => {
      if (district !== 'all') {
        const gDist = g.district || (g.ward ? mapLegacyWardToLocation(g.ward).district : '');
        if (!gDist || gDist.toLowerCase() !== district.toLowerCase()) return false;
      }
      if (village !== 'all') {
        const gVill = g.village || (g.ward ? mapLegacyWardToLocation(g.ward).village : '');
        if (!gVill || gVill.toLowerCase() !== village.toLowerCase()) return false;
      }
      return true;
    });

    // 4. Apply Status Filter
    const filteredByStatus = filteredByGeo.filter((g) => {
      if (status === 'all') return true;
      if (status === 'escalated') {
        return (
          g.escalationLevel &&
          g.escalationLevel !== ESCALATION_LEVELS.NOT_ESCALATED &&
          g.escalationLevel !== ESCALATION_LEVELS.RESOLVED
        );
      }
      return g.status === status;
    });

    // 5. Apply Priority Filter
    const finalGrievances = filteredByStatus.filter((g) => {
      if (priority === 'all') return true;
      const level = (g.priorityLevel || g.severity || '').toUpperCase();
      return level === priority.toUpperCase();
    });

    // --- A. KPI Summary ---
    const totalComplaints = finalGrievances.length;
    const pending = finalGrievances.filter((g) =>
      [COMPLAINT_STATUS.SUBMITTED, COMPLAINT_STATUS.SEEN, COMPLAINT_STATUS.VERIFIED].includes(g.status)
    ).length;

    const inProgress = finalGrievances.filter((g) => g.status === COMPLAINT_STATUS.IN_PROGRESS).length;

    const underVerification = finalGrievances.filter((g) =>
      [
        COMPLAINT_STATUS.VERIFICATION,
        COMPLAINT_STATUS.RESOLUTION_SUBMITTED,
        COMPLAINT_STATUS.COMMUNITY_ACTION_SUBMITTED,
      ].includes(g.status)
    ).length;

    const verifiedResolved = finalGrievances.filter(
      (g) => g.status === COMPLAINT_STATUS.VERIFIED_RESOLVED
    ).length;

    const closed = finalGrievances.filter((g) => g.status === COMPLAINT_STATUS.CLOSED).length;

    const escalated = finalGrievances.filter(
      (g) =>
        g.escalationLevel &&
        g.escalationLevel !== ESCALATION_LEVELS.NOT_ESCALATED &&
        g.escalationLevel !== ESCALATION_LEVELS.RESOLVED
    ).length;

    const totalResolved = verifiedResolved + closed;
    const overallResolutionRate =
      totalComplaints > 0 ? Number(((totalResolved / totalComplaints) * 100).toFixed(1)) : 0;

    // --- B. Department-wise Analytics Matrix ---
    // For Dept Admin, show only their department; For Super Admin, show all or filtered
    const deptCategories =
      adminProfile.role === USER_ROLES.DEPARTMENT_ADMIN
        ? Object.values(CATEGORIES).filter((c) => c.id === adminProfile.departmentId)
        : targetDept !== 'all'
        ? Object.values(CATEGORIES).filter((c) => c.id === targetDept)
        : Object.values(CATEGORIES);

    const departmentAnalytics = deptCategories.map((cat) => {
      const deptList = filteredByGeo.filter((g) => g.departmentId === cat.id);
      const deptTotal = deptList.length;
      const deptInProgress = deptList.filter((g) => g.status === COMPLAINT_STATUS.IN_PROGRESS).length;
      const deptUnderVerif = deptList.filter((g) =>
        [
          COMPLAINT_STATUS.VERIFICATION,
          COMPLAINT_STATUS.RESOLUTION_SUBMITTED,
          COMPLAINT_STATUS.COMMUNITY_ACTION_SUBMITTED,
        ].includes(g.status)
      ).length;
      const deptVerified = deptList.filter((g) => g.status === COMPLAINT_STATUS.VERIFIED_RESOLVED).length;
      const deptClosed = deptList.filter((g) => g.status === COMPLAINT_STATUS.CLOSED).length;
      const deptResolved = deptVerified + deptClosed;
      const deptPending = deptTotal - deptResolved;
      const deptEscalated = deptList.filter(
        (g) =>
          g.escalationLevel &&
          g.escalationLevel !== ESCALATION_LEVELS.NOT_ESCALATED &&
          g.escalationLevel !== ESCALATION_LEVELS.RESOLVED
      ).length;

      const rate = deptTotal > 0 ? Number(((deptResolved / deptTotal) * 100).toFixed(1)) : 0;

      return {
        departmentId: cat.id,
        departmentName: cat.departmentName,
        departmentCode: cat.departmentCode,
        total: deptTotal,
        inProgress: deptInProgress,
        underVerification: deptUnderVerif,
        verifiedResolved: deptVerified,
        closed: deptClosed,
        escalated: deptEscalated,
        resolved: deptResolved,
        pending: deptPending,
        resolutionRate: rate,
      };
    });

    // --- C. Priority Analytics Distribution ---
    const priorityCounts = {
      CRITICAL: 0,
      HIGH: 0,
      MEDIUM: 0,
      LOW: 0,
    };

    finalGrievances.forEach((g) => {
      const p = (g.priorityLevel || g.severity || 'LOW').toUpperCase();
      if (priorityCounts[p] !== undefined) {
        priorityCounts[p]++;
      } else if (p === 'CRITICAL_SAFETY' || p === 'EMERGENCY') {
        priorityCounts.CRITICAL++;
      } else {
        priorityCounts.LOW++;
      }
    });

    const priorityDistribution = [
      {
        priority: 'Critical',
        key: 'CRITICAL',
        count: priorityCounts.CRITICAL,
        percentage:
          totalComplaints > 0
            ? Number(((priorityCounts.CRITICAL / totalComplaints) * 100).toFixed(1))
            : 0,
        color: '#dc2626',
      },
      {
        priority: 'High',
        key: 'HIGH',
        count: priorityCounts.HIGH,
        percentage:
          totalComplaints > 0
            ? Number(((priorityCounts.HIGH / totalComplaints) * 100).toFixed(1))
            : 0,
        color: '#ea580c',
      },
      {
        priority: 'Medium',
        key: 'MEDIUM',
        count: priorityCounts.MEDIUM,
        percentage:
          totalComplaints > 0
            ? Number(((priorityCounts.MEDIUM / totalComplaints) * 100).toFixed(1))
            : 0,
        color: '#d97706',
      },
      {
        priority: 'Low',
        key: 'LOW',
        count: priorityCounts.LOW,
        percentage:
          totalComplaints > 0
            ? Number(((priorityCounts.LOW / totalComplaints) * 100).toFixed(1))
            : 0,
        color: '#2563eb',
      },
    ];

    // --- D. SLA Analytics Evaluation ---
    let responseMet = 0;
    let responseBreached = 0;
    let responseActive = 0;

    let resolutionMet = 0;
    let resolutionBreached = 0;
    let resolutionActive = 0;

    finalGrievances.forEach((g) => {
      const respEval = slaEngine.evaluateResponseSLA(g, now);
      if (respEval) {
        if (respEval.isStopped) {
          if (respEval.isMet) responseMet++;
          else responseBreached++;
        } else {
          if (respEval.isBreached) responseBreached++;
          else responseActive++;
        }
      }

      const resEval = slaEngine.evaluateResolutionSLA(g, now);
      if (resEval) {
        if (resEval.isStopped) {
          if (resEval.isMet) resolutionMet++;
          else resolutionBreached++;
        } else {
          if (resEval.isBreached) resolutionBreached++;
          else resolutionActive++;
        }
      }
    });

    const totalResponseEvaluated = responseMet + responseBreached;
    const responseComplianceRate =
      totalResponseEvaluated > 0
        ? Number(((responseMet / totalResponseEvaluated) * 100).toFixed(1))
        : 100;

    const totalResolutionEvaluated = resolutionMet + resolutionBreached;
    const resolutionComplianceRate =
      totalResolutionEvaluated > 0
        ? Number(((resolutionMet / totalResolutionEvaluated) * 100).toFixed(1))
        : 100;

    // --- E. Status Distribution for Charts ---
    const newlySubmitted = finalGrievances.filter((g) => g.status === COMPLAINT_STATUS.SUBMITTED).length;
    const statusDistribution = [
      { status: 'Submitted', count: newlySubmitted, color: '#64748b' },
      { status: 'Seen / Acknowledged', count: finalGrievances.filter((g) => g.status === COMPLAINT_STATUS.SEEN).length, color: '#0284c7' },
      { status: 'In Progress', count: inProgress, color: '#2563eb' },
      { status: 'Under Verification', count: underVerification, color: '#f59e0b' },
      { status: 'Verified Resolved', count: verifiedResolved, color: '#10b981' },
      { status: 'Closed', count: closed, color: '#059669' },
    ].filter((s) => s.count > 0 || totalComplaints === 0);

    // --- F. Category Distribution ---
    const categoryCounts = {};
    Object.values(CATEGORIES).forEach((cat) => {
      categoryCounts[cat.id] = 0;
    });
    finalGrievances.forEach((g) => {
      const catId = g.categoryId || g.category || (g.departmentId === 'electricity' ? 'streetlights' : g.departmentId) || 'other';
      categoryCounts[catId] = (categoryCounts[catId] || 0) + 1;
    });
    const categoryDistribution = Object.values(CATEGORIES).map((cat) => ({
      category: cat.id,
      categoryId: cat.id,
      label: cat.departmentName,
      categoryName: cat.departmentName,
      departmentCode: cat.departmentCode,
      count: categoryCounts[cat.id] || 0,
      percentage: totalComplaints > 0 ? Number((((categoryCounts[cat.id] || 0) / totalComplaints) * 100).toFixed(1)) : 0,
    })).filter((cat) => totalComplaints > 0 ? cat.count > 0 : false);

    // --- G. Workload Distribution across Assigned Officers ---
    const officerMap = new Map();
    finalGrievances.forEach((g) => {
      const offId = g.assignedOfficerId || g.assignedTo || 'UNASSIGNED';
      const offName = g.assignedOfficerName || (offId === 'UNASSIGNED' ? 'Unassigned Queue' : `Officer (${offId})`);
      if (!officerMap.has(offId)) {
        officerMap.set(offId, {
          officerId: offId,
          officerName: offId === 'UNASSIGNED' ? 'Unassigned Queue' : offName,
          totalAssigned: 0,
          total: 0,
          inProgress: 0,
          active: 0,
          underVerification: 0,
          verifiedResolved: 0,
          overdue: 0,
        });
      }
      const entry = officerMap.get(offId);
      entry.totalAssigned++;
      entry.total++;
      if (g.status === COMPLAINT_STATUS.IN_PROGRESS) {
        entry.inProgress++;
        entry.active++;
      }
      if ([COMPLAINT_STATUS.VERIFICATION, COMPLAINT_STATUS.RESOLUTION_SUBMITTED, COMPLAINT_STATUS.COMMUNITY_ACTION_SUBMITTED].includes(g.status)) {
        entry.underVerification++;
      }
      if ([COMPLAINT_STATUS.VERIFIED_RESOLVED, COMPLAINT_STATUS.CLOSED].includes(g.status)) entry.verifiedResolved++;
      const resEval = slaEngine.evaluateResolutionSLA(g, now);
      if (resEval && resEval.isBreached && ![COMPLAINT_STATUS.VERIFIED_RESOLVED, COMPLAINT_STATUS.CLOSED].includes(g.status)) {
        entry.overdue++;
      }
    });
    const officerWorkload = Array.from(officerMap.values()).sort((a, b) => b.totalAssigned - a.totalAssigned);

    // Active Overdue Count (immediate action required on live open complaints)
    const activeOverdueResponse = finalGrievances.filter((g) => {
      if (g.status !== COMPLAINT_STATUS.SUBMITTED) return false;
      const due = new Date(g.responseSlaDue || g.responseDueAt || 0).getTime();
      return due > 0 && now.getTime() > due;
    }).length;

    const activeOverdueResolution = finalGrievances.filter((g) => {
      if ([COMPLAINT_STATUS.VERIFIED_RESOLVED, COMPLAINT_STATUS.CLOSED].includes(g.status)) return false;
      const due = new Date(g.resolutionSlaDue || g.resolutionDueAt || 0).getTime();
      return due > 0 && now.getTime() > due;
    }).length;

    return {
      kpiSummary: {
        totalComplaints,
        newlySubmitted,
        pending,
        inProgress,
        underVerification,
        verifiedResolved,
        closed,
        escalated,
        totalResolved,
        overallResolutionRate,
        overdueResponse: activeOverdueResponse,
        overdueResolution: activeOverdueResolution,
        totalOverdue: activeOverdueResponse + activeOverdueResolution,
      },
      departmentAnalytics,
      categoryDistribution,
      priorityDistribution,
      statusDistribution,
      officerWorkload,
      slaAnalytics: {
        response: {
          met: responseMet,
          breached: responseBreached,
          active: responseActive,
          complianceRate: responseComplianceRate,
        },
        resolution: {
          met: resolutionMet,
          breached: resolutionBreached,
          active: resolutionActive,
          complianceRate: resolutionComplianceRate,
        },
        totalOverdue: responseBreached + resolutionBreached,
      },
      filtersApplied: {
        departmentId: targetDept,
        status,
        priority,
        dateRange,
        district,
        village,
      },
      userScope: {
        role: adminProfile.role,
        departmentId: adminProfile.departmentId,
      },
      generatedAt: now.toISOString(),
    };
  },

  /**
   * Aggregates real grievance data at the district level for administrative intelligence
   * @param {Object} adminProfile - Authenticated admin profile
   * @param {Object} filters - Optional filters { departmentId, dateRange }
   */
  async getDistrictSummary(adminProfile, filters = {}) {
    if (
      !adminProfile ||
      ![USER_ROLES.DEPARTMENT_ADMIN, USER_ROLES.SUPER_ADMIN].includes(adminProfile.role)
    ) {
      throw new Error('Access Denied: District administrative intelligence is restricted to authorized Admins.');
    }

    const {
      departmentId = 'all',
      dateRange = 'all_time',
    } = filters;

    let targetDept = departmentId;
    if (adminProfile.role === USER_ROLES.DEPARTMENT_ADMIN) {
      targetDept = adminProfile.departmentId;
    }

    const rawGrievances = await grievanceService.getDepartmentGrievances(targetDept);
    const now = new Date();

    // Filter by date
    const dateFiltered = rawGrievances.filter((g) => {
      if (!g.createdAt) return true;
      const createdDate = new Date(g.createdAt);
      if (dateRange === 'today') {
        return createdDate >= new Date(now.getFullYear(), now.getMonth(), now.getDate());
      }
      if (dateRange === 'last_7_days') {
        return createdDate >= new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
      }
      if (dateRange === 'last_30_days') {
        return createdDate >= new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
      }
      return true;
    });

    // Known master districts + any extra districts found in raw grievances
    const masterDistricts = getDistricts();
    const dataDistricts = new Set(masterDistricts);
    dateFiltered.forEach((g) => {
      const dist = g.district || (g.ward ? mapLegacyWardToLocation(g.ward).district : null);
      if (dist) dataDistricts.add(dist);
    });

    const districtList = Array.from(dataDistricts);

    const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const fourteenDaysAgo = new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000);

    const districts = districtList.map((districtName) => {
      const distGrievances = dateFiltered.filter((g) => {
        const d = g.district || (g.ward ? mapLegacyWardToLocation(g.ward).district : '');
        return d && d.toLowerCase() === districtName.toLowerCase();
      });

      const total = distGrievances.length;
      const verifiedResolved = distGrievances.filter((g) => g.status === COMPLAINT_STATUS.VERIFIED_RESOLVED).length;
      const closed = distGrievances.filter((g) => g.status === COMPLAINT_STATUS.CLOSED).length;
      const resolved = verifiedResolved + closed;
      const inProgress = distGrievances.filter((g) => g.status === COMPLAINT_STATUS.IN_PROGRESS).length;
      const pending = total - resolved;
      const resolutionRate = total > 0 ? Number(((resolved / total) * 100).toFixed(1)) : 0;

      // SLA Breaches
      let slaBreaches = 0;
      distGrievances.forEach((g) => {
        const resp = slaEngine.evaluateResponseSLA(g, now);
        const reso = slaEngine.evaluateResolutionSLA(g, now);
        if ((resp && resp.isBreached) || (reso && reso.isBreached)) {
          slaBreaches++;
        }
      });

      // Average Resolution Time (in hours)
      const resolvedWithTimes = distGrievances.filter(
        (g) =>
          (g.status === COMPLAINT_STATUS.VERIFIED_RESOLVED || g.status === COMPLAINT_STATUS.CLOSED) &&
          g.resolvedAt &&
          g.createdAt
      );
      let avgResolutionHours = 0;
      if (resolvedWithTimes.length > 0) {
        const totalDuration = resolvedWithTimes.reduce((acc, curr) => {
          return acc + Math.max(0, new Date(curr.resolvedAt).getTime() - new Date(curr.createdAt).getTime());
        }, 0);
        avgResolutionHours = Number((totalDuration / (resolvedWithTimes.length * 3600000)).toFixed(1));
      }

      // Department & Category Distribution
      const departmentDistribution = {};
      const categoryDistribution = {};
      distGrievances.forEach((g) => {
        const dept = g.departmentId || 'roads';
        const cat = g.categoryId || dept;
        departmentDistribution[dept] = (departmentDistribution[dept] || 0) + 1;
        categoryDistribution[cat] = (categoryDistribution[cat] || 0) + 1;
      });

      // Trend: grievances in last 7 days vs previous 7 days
      const last7DaysCount = distGrievances.filter((g) => g.createdAt && new Date(g.createdAt) >= sevenDaysAgo).length;
      const prev7DaysCount = distGrievances.filter((g) => {
        if (!g.createdAt) return false;
        const d = new Date(g.createdAt);
        return d >= fourteenDaysAgo && d < sevenDaysAgo;
      }).length;

      let trend = 'STABLE';
      if (last7DaysCount > prev7DaysCount) trend = 'INCREASING';
      else if (last7DaysCount < prev7DaysCount) trend = 'DECREASING';

      // Active GPS grievances with coordinates
      const gpsGrievances = distGrievances.filter((g) => g.latitude && g.longitude);

      return {
        districtName,
        total,
        totalGrievances: total,
        resolved,
        pending,
        inProgress,
        resolutionRate,
        slaBreaches,
        avgResolutionHours,
        departmentDistribution,
        categoryDistribution,
        last7DaysCount,
        prev7DaysCount,
        trend,
        gpsCoordinatesCount: gpsGrievances.length,
      };
    });

    // Dynamic Factual Highlights (strictly neutral facts, no subjective best/worst)
    let highestVolumeDistrict = null;
    let highestResolvedDistrict = null;
    let highestPendingDistrict = null;
    let mostSlaBreachesDistrict = null;
    let highestRateDistrict = null;

    districts.forEach((d) => {
      if (d.total > 0) {
        if (!highestVolumeDistrict || d.total > highestVolumeDistrict.total) highestVolumeDistrict = d;
        if (!highestResolvedDistrict || d.resolved > highestResolvedDistrict.resolved) highestResolvedDistrict = d;
        if (!highestPendingDistrict || d.pending > highestPendingDistrict.pending) highestPendingDistrict = d;
        if (!mostSlaBreachesDistrict || d.slaBreaches > mostSlaBreachesDistrict.slaBreaches) mostSlaBreachesDistrict = d;
        if (!highestRateDistrict || d.resolutionRate > highestRateDistrict.resolutionRate) highestRateDistrict = d;
      }
    });

    const increasingTrendDistricts = districts
      .filter((d) => d.trend === 'INCREASING' && d.total > 0)
      .map((d) => d.districtName);

    const highlights = {
      highestVolumeDistrict: highestVolumeDistrict ? { districtName: highestVolumeDistrict.districtName, count: highestVolumeDistrict.total } : null,
      highestResolvedDistrict: highestResolvedDistrict ? { districtName: highestResolvedDistrict.districtName, count: highestResolvedDistrict.resolved } : null,
      highestPendingDistrict: highestPendingDistrict ? { districtName: highestPendingDistrict.districtName, count: highestPendingDistrict.pending } : null,
      mostSlaBreachesDistrict: mostSlaBreachesDistrict ? { districtName: mostSlaBreachesDistrict.districtName, count: mostSlaBreachesDistrict.slaBreaches } : null,
      highestRateDistrict: highestRateDistrict ? { districtName: highestRateDistrict.districtName, rate: highestRateDistrict.resolutionRate } : null,
      increasingTrendDistricts,
    };

    return {
      districts,
      highlights,
      factualHighlights: {
        highestVolumeDistrict: highestVolumeDistrict?.districtName || 'None',
        highestVolumeCount: highestVolumeDistrict?.total || 0,
        highestResolvedDistrict: highestResolvedDistrict?.districtName || 'None',
        highestResolvedCount: highestResolvedDistrict?.resolved || 0,
        highestPendingDistrict: highestPendingDistrict?.districtName || 'None',
        highestPendingCount: highestPendingDistrict?.pending || 0,
        mostSlaBreachesDistrict: mostSlaBreachesDistrict?.districtName || 'None',
        mostSlaBreachesCount: mostSlaBreachesDistrict?.slaBreaches || 0,
        highestRateDistrict: highestRateDistrict?.districtName || 'None',
        highestRatePercentage: highestRateDistrict?.resolutionRate || 0,
        increasingTrendDistricts,
      },
      totalGrievances: dateFiltered.length,
      generatedAt: now.toISOString(),
    };
  },

  /**
   * Drill-down: Summarizes real village data for a chosen district
   * @param {Object} adminProfile - Authenticated admin profile
   * @param {string} districtName - Selected district
   * @param {Object} filters - Optional filters { departmentId, dateRange }
   */
  async getVillageSummary(adminProfile, districtName, filters = {}) {
    if (
      !adminProfile ||
      ![USER_ROLES.DEPARTMENT_ADMIN, USER_ROLES.SUPER_ADMIN].includes(adminProfile.role)
    ) {
      throw new Error('Access Denied: Village administrative intelligence is restricted to authorized Admins.');
    }

    const {
      departmentId = 'all',
      dateRange = 'all_time',
    } = filters;

    let targetDept = departmentId;
    if (adminProfile.role === USER_ROLES.DEPARTMENT_ADMIN) {
      targetDept = adminProfile.departmentId;
    }

    const rawGrievances = await grievanceService.getDepartmentGrievances(targetDept);
    const now = new Date();

    // Filter grievances belonging to this district
    const districtGrievances = rawGrievances.filter((g) => {
      const d = g.district || (g.ward ? mapLegacyWardToLocation(g.ward).district : '');
      return d && d.toLowerCase() === (districtName || '').toLowerCase();
    });

    // Date filtering
    const dateFiltered = districtGrievances.filter((g) => {
      if (!g.createdAt) return true;
      const createdDate = new Date(g.createdAt);
      if (dateRange === 'today') {
        return createdDate >= new Date(now.getFullYear(), now.getMonth(), now.getDate());
      }
      if (dateRange === 'last_7_days') {
        return createdDate >= new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
      }
      if (dateRange === 'last_30_days') {
        return createdDate >= new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
      }
      return true;
    });

    // Known master villages for this district + any existing in data
    const masterVillages = getVillagesForDistrict(districtName);
    const dataVillages = new Set(masterVillages);
    dateFiltered.forEach((g) => {
      const v = g.village || (g.ward ? mapLegacyWardToLocation(g.ward).village : null);
      if (v) dataVillages.add(v);
    });

    const villageList = Array.from(dataVillages);

    const villages = villageList.map((villageName) => {
      const vGrievances = dateFiltered.filter((g) => {
        const v = g.village || (g.ward ? mapLegacyWardToLocation(g.ward).village : '');
        return v && v.toLowerCase() === villageName.toLowerCase();
      });

      const total = vGrievances.length;
      const verifiedResolved = vGrievances.filter((g) => g.status === COMPLAINT_STATUS.VERIFIED_RESOLVED).length;
      const closed = vGrievances.filter((g) => g.status === COMPLAINT_STATUS.CLOSED).length;
      const resolved = verifiedResolved + closed;
      const inProgress = vGrievances.filter((g) => g.status === COMPLAINT_STATUS.IN_PROGRESS).length;
      const pending = total - resolved;
      const resolutionRate = total > 0 ? Number(((resolved / total) * 100).toFixed(1)) : 0;

      let slaBreaches = 0;
      vGrievances.forEach((g) => {
        const resp = slaEngine.evaluateResponseSLA(g, now);
        const reso = slaEngine.evaluateResolutionSLA(g, now);
        if ((resp && resp.isBreached) || (reso && reso.isBreached)) {
          slaBreaches++;
        }
      });

      // Average Resolution Time (in hours)
      const resolvedWithTimes = vGrievances.filter(
        (g) =>
          (g.status === COMPLAINT_STATUS.VERIFIED_RESOLVED || g.status === COMPLAINT_STATUS.CLOSED) &&
          g.resolvedAt &&
          g.createdAt
      );
      let avgResolutionHours = 0;
      if (resolvedWithTimes.length > 0) {
        const totalDuration = resolvedWithTimes.reduce((acc, curr) => {
          return acc + Math.max(0, new Date(curr.resolvedAt).getTime() - new Date(curr.createdAt).getTime());
        }, 0);
        avgResolutionHours = Number((totalDuration / (resolvedWithTimes.length * 3600000)).toFixed(1));
      }

      const departmentDistribution = {};
      const categoryDistribution = {};
      vGrievances.forEach((g) => {
        const dept = g.departmentId || 'roads';
        const cat = g.categoryId || dept;
        departmentDistribution[dept] = (departmentDistribution[dept] || 0) + 1;
        categoryDistribution[cat] = (categoryDistribution[cat] || 0) + 1;
      });

      return {
        villageName,
        districtName,
        total,
        resolved,
        pending,
        inProgress,
        resolutionRate,
        slaBreaches,
        avgResolutionHours,
        departmentDistribution,
        categoryDistribution,
        grievances: vGrievances,
      };
    });

    const totalInDistrict = dateFiltered.length;
    const resolvedInDistrict = villages.reduce((acc, v) => acc + v.resolved, 0);
    const pendingInDistrict = totalInDistrict - resolvedInDistrict;
    const overallRate = totalInDistrict > 0 ? Number(((resolvedInDistrict / totalInDistrict) * 100).toFixed(1)) : 0;

    return {
      districtName,
      villages,
      totalComplaints: totalInDistrict,
      totalResolved: resolvedInDistrict,
      totalPending: pendingInDistrict,
      resolutionRate: overallRate,
      generatedAt: now.toISOString(),
    };
  },

  /**
   * Retrieves Officer Performance & Citizen Feedback Analytics
   */
  async getOfficerPerformanceAnalytics(adminProfile, filters = {}) {
    const { feedbackService } = await import('../governance/feedbackService.js');
    return feedbackService.getOfficerPerformanceAnalytics(adminProfile, filters);
  },
};
