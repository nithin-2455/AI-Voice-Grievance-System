/**
 * @file adminAnalyticsPhase6.test.js
 * @description Comprehensive automated test suite for Phase 6:
 * Admin Analytics, Municipal Insights & Dashboard Integration.
 *
 * Verifies:
 * 1. Server-Side Administrative Analytics API (/api/analytics) RBAC & Isolation
 *    - Rejection of unauthenticated requests (401)
 *    - Rejection of unauthorized roles (citizens, officers -> 403)
 *    - Department Admin scoped strictly to own department (403 on cross-dept query)
 *    - Super Admin full municipal and cross-department access (200)
 * 2. Municipal Overview & Non-Overlapping Status Groupings
 *    - Accurate calculation of newly submitted, in-progress, under-verification, verified resolved, closed
 *    - Dual-clock SLA overdue tracking (response & resolution)
 *    - No double-counting between status buckets
 *    - Graceful empty dataset & missing field handling
 * 3. Department Performance & Officer Workload Distribution
 *    - Department-level breakdown & resolution rates
 *    - Workload mapping per assigned officer (active, under verification, resolved, overdue)
 *    - Explicit UNASSIGNED queue preservation without dropping complaints
 * 4. Dual-Clock SLA Governance Invariance
 *    - Resolution SLA clock runs until VERIFIED_RESOLVED
 *    - Evidence submission (RESOLUTION_SUBMITTED) does not halt resolution SLA clock
 * 5. Dynamic Operational Window Aggregation for Batch Anomaly Detection
 *    - Derives real operational windows without hardcoded sample data
 *    - Gracefully handles empty or partial inputs
 */

import test, { describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { app } from '../server/index.js';
import { inMemoryComplaints } from '../server/routes/complaintRoutes.js';
import { analyticsService } from '../src/services/analytics/analyticsService.js';
import { anomalyDetectionService } from '../src/services/ai/anomalyDetectionService.js';
import { COMPLAINT_STATUS } from '../src/models/schema.js';

let serverInstance;
let baseUrl;

before(async () => {
  serverInstance = http.createServer(app);
  await new Promise((resolve) => serverInstance.listen(0, resolve));
  const port = serverInstance.address().port;
  baseUrl = `http://127.0.0.1:${port}`;
});

after(async () => {
  if (serverInstance) {
    serverInstance.closeAllConnections?.();
    await new Promise((resolve) => serverInstance.close(resolve));
  }
});

describe('Phase 6: Admin Analytics, Municipal Insights & Dashboard Integration', () => {

  // ==========================================================================
  // 1. Server-Side Analytics API RBAC & Department Access Controls
  // ==========================================================================
  describe('1. Server Analytics Route RBAC & Authorization Isolation (/api/analytics)', () => {
    test('rejects unauthenticated requests with 401', async () => {
      const res = await fetch(`${baseUrl}/api/analytics`);
      assert.equal(res.status, 401);
      const data = await res.json();
      assert.equal(data.success, false);
      assert.match(data.error, /Unauthorized/i);
    });

    test('rejects citizen role with 403 Forbidden', async () => {
      const res = await fetch(`${baseUrl}/api/analytics`, {
        headers: { Authorization: 'Bearer test-token-citizen-usr101' },
      });
      assert.equal(res.status, 403);
      const data = await res.json();
      assert.equal(data.success, false);
      assert.match(data.error, /restricted to authorized Municipal Administrators/i);
    });

    test('rejects field officer role with 403 Forbidden', async () => {
      const res = await fetch(`${baseUrl}/api/analytics`, {
        headers: { Authorization: 'Bearer test-token-officer-off202-roads' },
      });
      assert.equal(res.status, 403);
      const data = await res.json();
      assert.equal(data.success, false);
      assert.match(data.error, /restricted to authorized Municipal Administrators/i);
    });

    test('allows department admin access to their own authorized department', async () => {
      const res = await fetch(`${baseUrl}/api/analytics?departmentId=roads`, {
        headers: { Authorization: 'Bearer test-token-department_admin-dept404-roads' },
      });
      assert.equal(res.status, 200);
      const data = await res.json();
      assert.equal(data.success, true);
      const payload = data.data || data;
      assert.ok(payload.kpiSummary);
      assert.ok(Array.isArray(payload.departmentAnalytics));
      assert.ok(Array.isArray(payload.statusDistribution));
    });

    test('strictly forbids department admin from accessing a different department (403)', async () => {
      const res = await fetch(`${baseUrl}/api/analytics?departmentId=sanitation`, {
        headers: { Authorization: 'Bearer test-token-department_admin-dept404-roads' },
      });
      assert.equal(res.status, 403);
      const data = await res.json();
      assert.equal(data.success, false);
      assert.match(data.error, /cannot view analytics/i);
    });

    test('allows super admin municipal-wide access across all departments', async () => {
      const res = await fetch(`${baseUrl}/api/analytics?departmentId=all`, {
        headers: { Authorization: 'Bearer test-token-super_admin-adm303' },
      });
      assert.equal(res.status, 200);
      const data = await res.json();
      assert.equal(data.success, true);
      assert.ok(data.data.kpiSummary);
      assert.ok(Array.isArray(data.data.departmentAnalytics));
    });

    test('allows super admin targeted access to any individual department', async () => {
      const res = await fetch(`${baseUrl}/api/analytics?departmentId=electricity`, {
        headers: { Authorization: 'Bearer test-token-super_admin-adm303' },
      });
      assert.equal(res.status, 200);
      const data = await res.json();
      assert.equal(data.success, true);
    });

    test('filters non-empty complaints across departmentId=all and specific departments without ReferenceError', async () => {
      const nowIso = new Date().toISOString();
      const seedIds = ['ANALYTICS-REG-ROADS-1', 'ANALYTICS-REG-WATER-1'];
      inMemoryComplaints.set(seedIds[0], {
        id: seedIds[0],
        department: 'roads',
        departmentId: 'roads',
        district: 'Salem',
        status: 'SUBMITTED',
        priority: 'HIGH',
        isDemo: false,
        createdAt: nowIso,
      });
      inMemoryComplaints.set(seedIds[1], {
        id: seedIds[1],
        department: 'water',
        departmentId: 'water',
        district: 'Salem',
        status: 'IN_PROGRESS',
        priority: 'MEDIUM',
        isDemo: false,
        createdAt: nowIso,
      });

      try {
        // 1. Default GET /api/analytics (Super Admin)
        const defaultRes = await fetch(`${baseUrl}/api/analytics`, {
          headers: { Authorization: 'Bearer test-token-super_admin-adm303' },
        });
        assert.equal(defaultRes.status, 200);
        const defaultData = await defaultRes.json();
        assert.equal(defaultData.success, true);
        assert.ok(defaultData.data.kpiSummary.totalComplaints >= 2);

        // 2. Explicit departmentId=all (Super Admin)
        const allRes = await fetch(`${baseUrl}/api/analytics?departmentId=all`, {
          headers: { Authorization: 'Bearer test-token-super_admin-adm303' },
        });
        assert.equal(allRes.status, 200);
        const allData = await allRes.json();
        assert.equal(allData.success, true);
        assert.ok(allData.data.kpiSummary.totalComplaints >= 2);
        const roadsRowAll = allData.data.departmentAnalytics.find((d) => d.departmentId === 'roads');
        const waterRowAll = allData.data.departmentAnalytics.find((d) => d.departmentId === 'water');
        assert.ok(roadsRowAll && roadsRowAll.total >= 1);
        assert.ok(waterRowAll && waterRowAll.total >= 1);

        // 3. Specific department filter as Super Admin
        const superRoadsRes = await fetch(`${baseUrl}/api/analytics?departmentId=roads`, {
          headers: { Authorization: 'Bearer test-token-super_admin-adm303' },
        });
        assert.equal(superRoadsRes.status, 200);
        const superRoadsData = await superRoadsRes.json();
        assert.equal(superRoadsData.success, true);
        assert.equal(superRoadsData.data.departmentAnalytics.length, 1);
        assert.equal(superRoadsData.data.departmentAnalytics[0].departmentId, 'roads');
        assert.ok(superRoadsData.data.departmentAnalytics[0].total >= 1);

        // 4. Department-scoped access as Department Admin (roads)
        const deptAdminRes = await fetch(`${baseUrl}/api/analytics?departmentId=roads`, {
          headers: { Authorization: 'Bearer test-token-department_admin-dept404-roads' },
        });
        assert.equal(deptAdminRes.status, 200);
        const deptAdminData = await deptAdminRes.json();
        assert.equal(deptAdminData.success, true);
        assert.equal(deptAdminData.data.departmentAnalytics.length, 1);
        assert.equal(deptAdminData.data.departmentAnalytics[0].departmentId, 'roads');
        assert.ok(deptAdminData.data.departmentAnalytics[0].total >= 1);
      } finally {
        for (const id of seedIds) {
          inMemoryComplaints.delete(id);
        }
      }
    });
  });

  // ==========================================================================
  // 2. Municipal Overview & Non-Overlapping Status Groupings
  // ==========================================================================
  describe('2. Municipal Overview & Non-Overlapping Status Groupings', () => {
    test('computes accurate non-overlapping KPI metrics for mixed complaint lifecycle', () => {
      const now = Date.now();
      const mockGrievances = [
        {
          id: 'g-1',
          status: COMPLAINT_STATUS.SUBMITTED,
          departmentId: 'roads',
          category: 'pothole',
          priority: 'HIGH',
          createdAt: new Date(now - 3600000).toISOString(),
          assignedTo: null,
          responseDueAt: new Date(now - 1800000).toISOString(),
          responseSlaDue: new Date(now - 1800000).toISOString(), // Response overdue
          resolutionDueAt: new Date(now + 86400000).toISOString(),
          resolutionSlaDue: new Date(now + 86400000).toISOString(),
        },
        {
          id: 'g-2',
          status: COMPLAINT_STATUS.IN_PROGRESS,
          departmentId: 'roads',
          category: 'pothole',
          priority: 'MEDIUM',
          createdAt: new Date(now - 7200000).toISOString(),
          assignedTo: 'off-101',
          assignedOfficerName: 'Officer Ramesh',
          responseDueAt: new Date(now + 3600000).toISOString(),
          responseSlaDue: new Date(now + 3600000).toISOString(),
          resolutionDueAt: new Date(now - 1000).toISOString(),
          resolutionSlaDue: new Date(now - 1000).toISOString(), // Resolution overdue
        },
        {
          id: 'g-3',
          status: COMPLAINT_STATUS.RESOLUTION_SUBMITTED,
          departmentId: 'water',
          category: 'pipe_leak',
          priority: 'CRITICAL',
          createdAt: new Date(now - 14400000).toISOString(),
          assignedTo: 'off-102',
          assignedOfficerName: 'Officer Priya',
          responseDueAt: new Date(now - 7200000).toISOString(),
          responseSlaDue: new Date(now - 7200000).toISOString(),
          resolutionDueAt: new Date(now - 3600000).toISOString(),
          resolutionSlaDue: new Date(now - 3600000).toISOString(), // Overdue resolution SLA
        },
        {
          id: 'g-4',
          status: COMPLAINT_STATUS.VERIFIED_RESOLVED,
          departmentId: 'roads',
          category: 'street_light',
          priority: 'LOW',
          createdAt: new Date(now - 86400000).toISOString(),
          resolvedAt: new Date(now - 3600000).toISOString(),
          verifiedResolvedAt: new Date(now - 3600000).toISOString(),
          assignedTo: 'off-101',
          assignedOfficerName: 'Officer Ramesh',
          responseDueAt: new Date(now - 72000000).toISOString(),
          responseSlaDue: new Date(now - 72000000).toISOString(),
          resolutionDueAt: new Date(now - 36000000).toISOString(),
          resolutionSlaDue: new Date(now - 36000000).toISOString(),
        },
        {
          id: 'g-5',
          status: COMPLAINT_STATUS.CLOSED,
          departmentId: 'sanitation',
          category: 'garbage',
          priority: 'MEDIUM',
          createdAt: new Date(now - 172800000).toISOString(),
          resolvedAt: new Date(now - 86400000).toISOString(),
          verifiedResolvedAt: new Date(now - 86400000).toISOString(),
          assignedTo: 'off-103',
          assignedOfficerName: 'Officer Anand',
          responseDueAt: new Date(now - 144000000).toISOString(),
          responseSlaDue: new Date(now - 144000000).toISOString(),
          resolutionDueAt: new Date(now - 100000000).toISOString(),
          resolutionSlaDue: new Date(now - 100000000).toISOString(),
        },
      ];

      const user = { role: 'super_admin' };
      const analytics = analyticsService.computeAnalyticsFromList(mockGrievances, user, {});

      // Assert KPI counts
      assert.equal(analytics.kpiSummary.totalComplaints, 5);
      assert.equal(analytics.kpiSummary.newlySubmitted, 1);
      assert.equal(analytics.kpiSummary.inProgress, 1);
      assert.equal(analytics.kpiSummary.underVerification, 1);
      assert.equal(analytics.kpiSummary.verifiedResolved, 1);
      assert.equal(analytics.kpiSummary.closed, 1);

      // Verify non-overlapping invariant: totalResolved strictly equals verifiedResolved + closed
      assert.equal(analytics.kpiSummary.totalResolved, 2);
      assert.equal(
        analytics.kpiSummary.totalResolved,
        analytics.kpiSummary.verifiedResolved + analytics.kpiSummary.closed
      );

      // Check SLA Overdue calculations
      assert.equal(analytics.kpiSummary.overdueResponse, 1); // g-1 is SUBMITTED and responseDueAt is past
      assert.equal(analytics.kpiSummary.overdueResolution, 2); // g-2 (IN_PROGRESS) and g-3 (RESOLUTION_SUBMITTED)
      assert.equal(analytics.kpiSummary.totalOverdue, 3);
    });

    test('handles empty complaint list gracefully with all-zero KPIs', () => {
      const user = { role: 'super_admin' };
      const analytics = analyticsService.computeAnalyticsFromList([], user, {});

      assert.equal(analytics.kpiSummary.totalComplaints, 0);
      assert.equal(analytics.kpiSummary.newlySubmitted, 0);
      assert.equal(analytics.kpiSummary.inProgress, 0);
      assert.equal(analytics.kpiSummary.underVerification, 0);
      assert.equal(analytics.kpiSummary.verifiedResolved, 0);
      assert.equal(analytics.kpiSummary.closed, 0);
      assert.equal(analytics.kpiSummary.totalResolved, 0);
      assert.equal(analytics.kpiSummary.totalOverdue, 0);
      assert.equal(analytics.kpiSummary.overallResolutionRate, 0);
      assert.equal(analytics.categoryDistribution.length, 0);
      assert.equal(analytics.officerWorkload.length, 0);
    });

    test('handles missing or malformed fields without crashing', () => {
      const malformedGrievances = [
        { id: 'bad-1' }, // Missing everything
        { id: 'bad-2', status: null, priority: undefined },
        { id: 'bad-3', status: 'UNKNOWN_STATUS', priority: 'INVALID_PRIORITY' },
      ];

      const user = { role: 'super_admin' };
      const analytics = analyticsService.computeAnalyticsFromList(malformedGrievances, user, {});

      assert.equal(analytics.kpiSummary.totalComplaints, 3);
      assert.ok(typeof analytics.kpiSummary.overallResolutionRate === 'number');
      assert.ok(Array.isArray(analytics.categoryDistribution));
      assert.ok(Array.isArray(analytics.officerWorkload));
    });
  });

  // ==========================================================================
  // 3. Department Performance & Officer Workload Distribution
  // ==========================================================================
  describe('3. Department Performance & Officer Workload Distribution', () => {
    test('aggregates officer workload with explicit UNASSIGNED queue preservation', () => {
      const mockGrievances = [
        {
          id: 'c-1',
          status: COMPLAINT_STATUS.IN_PROGRESS,
          departmentId: 'roads',
          assignedTo: 'off-101',
          assignedOfficerName: 'Officer Ramesh',
        },
        {
          id: 'c-2',
          status: COMPLAINT_STATUS.VERIFICATION,
          departmentId: 'roads',
          assignedTo: 'off-101',
          assignedOfficerName: 'Officer Ramesh',
        },
        {
          id: 'c-3',
          status: COMPLAINT_STATUS.SUBMITTED,
          departmentId: 'roads',
          assignedTo: null, // Unassigned
        },
        {
          id: 'c-4',
          status: COMPLAINT_STATUS.VERIFIED_RESOLVED,
          departmentId: 'roads',
          assignedTo: 'off-102',
          assignedOfficerName: 'Officer Priya',
        },
      ];

      const user = { role: 'department_admin', departmentId: 'roads' };
      const analytics = analyticsService.computeAnalyticsFromList(mockGrievances, user, {});

      const workload = analytics.officerWorkload;
      assert.ok(workload.length >= 2);

      // Find Officer Ramesh
      const ramesh = workload.find((o) => o.officerId === 'off-101');
      assert.ok(ramesh);
      assert.equal(ramesh.total, 2);
      assert.equal(ramesh.active, 1);
      assert.equal(ramesh.underVerification, 1);
      assert.equal(ramesh.verifiedResolved, 0);

      // Find UNASSIGNED queue
      const unassigned = workload.find((o) => o.officerId === 'UNASSIGNED');
      assert.ok(unassigned);
      assert.equal(unassigned.total, 1);
      assert.equal(unassigned.officerName, 'Unassigned Queue');

      // Verify total workload entries sum to total complaints
      const totalWorkloadCount = workload.reduce((acc, o) => acc + o.total, 0);
      assert.equal(totalWorkloadCount, 4);
    });

    test('enforces department scoping when department admin filters', () => {
      const mockGrievances = [
        { id: 'c-1', departmentId: 'roads', status: COMPLAINT_STATUS.IN_PROGRESS },
        { id: 'c-2', departmentId: 'water', status: COMPLAINT_STATUS.IN_PROGRESS },
        { id: 'c-3', departmentId: 'roads', status: COMPLAINT_STATUS.VERIFIED_RESOLVED },
      ];

      const user = { role: 'department_admin', departmentId: 'roads' };
      const analytics = analyticsService.computeAnalyticsFromList(mockGrievances, user, {});

      // Department admin must only see roads complaints
      assert.equal(analytics.kpiSummary.totalComplaints, 2);
      assert.equal(analytics.kpiSummary.inProgress, 1);
      assert.equal(analytics.kpiSummary.verifiedResolved, 1);
    });
  });

  // ==========================================================================
  // 4. Dual-Clock SLA Governance Invariance
  // ==========================================================================
  describe('4. Dual-Clock SLA Governance Invariance', () => {
    test('resolution SLA clock runs until VERIFIED_RESOLVED and is not halted by evidence submission', () => {
      const now = Date.now();
      const pastDeadline = new Date(now - 10000).toISOString();

      // Complaint under RESOLUTION_SUBMITTED past deadline -> must be marked overdueResolution
      const evidenceSubmittedComplaint = {
        id: 'c-evidence',
        status: COMPLAINT_STATUS.RESOLUTION_SUBMITTED,
        departmentId: 'electricity',
        resolutionDueAt: pastDeadline,
        resolutionSlaDue: pastDeadline,
        createdAt: new Date(now - 86400000).toISOString(),
      };

      // Complaint VERIFIED_RESOLVED -> resolution SLA is completed, NOT overdue
      const verifiedResolvedComplaint = {
        id: 'c-verified',
        status: COMPLAINT_STATUS.VERIFIED_RESOLVED,
        departmentId: 'electricity',
        resolutionDueAt: pastDeadline,
        resolutionSlaDue: pastDeadline,
        resolvedAt: new Date(now - 20000).toISOString(),
        verifiedResolvedAt: new Date(now - 20000).toISOString(),
        createdAt: new Date(now - 86400000).toISOString(),
      };

      const user = { role: 'super_admin' };
      const analyticsEvidence = analyticsService.computeAnalyticsFromList([evidenceSubmittedComplaint], user, {});
      assert.equal(analyticsEvidence.kpiSummary.overdueResolution, 1);
      assert.equal(analyticsEvidence.kpiSummary.underVerification, 1);

      const analyticsVerified = analyticsService.computeAnalyticsFromList([verifiedResolvedComplaint], user, {});
      assert.equal(analyticsVerified.kpiSummary.overdueResolution, 0);
      assert.equal(analyticsVerified.kpiSummary.verifiedResolved, 1);
    });
  });

  // ==========================================================================
  // 5. Dynamic Operational Window Aggregation for Batch Anomaly Detection
  // ==========================================================================
  describe('5. Dynamic Operational Window Aggregation (anomalyDetectionService)', () => {
    test('aggregateGrievancesToWindows converts real grievances into valid operational windows', () => {
      const now = Date.now();
      const mockGrievances = [
        {
          id: 'g-1',
          createdAt: new Date(now - 1000000).toISOString(),
          priority: 'CRITICAL',
          isDuplicate: true,
          slaPrediction: { breachRisk: 'HIGH' },
        },
        {
          id: 'g-2',
          createdAt: new Date(now - 2000000).toISOString(),
          priority: 'HIGH',
          isDuplicate: false,
          slaPrediction: { breachRisk: 'LOW' },
        },
        {
          id: 'g-3',
          createdAt: new Date(now - 3000000).toISOString(),
          priority: 'MEDIUM',
          isDuplicate: false,
          slaPrediction: { breachRisk: 'MEDIUM' },
        },
      ];

      const windows = anomalyDetectionService.aggregateGrievancesToWindows(mockGrievances);
      assert.ok(Array.isArray(windows));
      assert.ok(windows.length >= 1);

      const win = windows[0];
      assert.ok(win.window_id);
      assert.equal(typeof win.raw_report_count, 'number');
      assert.equal(typeof win.master_issue_count, 'number');
      assert.equal(typeof win.duplicate_ratio, 'number');
      assert.equal(typeof win.critical_ratio, 'number');
      assert.equal(typeof win.high_sla_risk_ratio, 'number');
      assert.equal(typeof win.hotspot_score, 'number');

      // Verify ratios are bounded between 0 and 1
      assert.ok(win.duplicate_ratio >= 0 && win.duplicate_ratio <= 1);
      assert.ok(win.critical_ratio >= 0 && win.critical_ratio <= 1);
      assert.ok(win.high_sla_risk_ratio >= 0 && win.high_sla_risk_ratio <= 1);
    });

    test('aggregateGrievancesToWindows returns empty array when given empty input', () => {
      const windows = anomalyDetectionService.aggregateGrievancesToWindows([]);
      assert.deepEqual(windows, []);
    });

    test('aggregateGrievancesToWindows handles null or undefined safely', () => {
      assert.deepEqual(anomalyDetectionService.aggregateGrievancesToWindows(null), []);
      assert.deepEqual(anomalyDetectionService.aggregateGrievancesToWindows(undefined), []);
    });
  });
});
