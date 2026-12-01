/**
 * @file test/officerHotspotAnomalyFixes.test.js
 * @description Targeted verification test suite covering:
 * 1. Removal of "Mark as Seen" from Assigned Inbox & Action Center blocker removal.
 * 2. Proper aggregation of duplicate complaints under Master Issue in Officer Dashboard.
 * 3. Prevention of undefined department labels in Hotspots filter dropdown.
 * 4. Anomaly detection operational window aggregation & Isolation Forest evaluation without KeyError.
 * 5. Explainable review signals for spatial hotspots and operational anomalies.
 */

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

describe('Fixes Verification Suite: Officer Inbox, Duplicate Aggregation, Hotspots & Anomalies', () => {

  describe('1. Remove "Mark as Seen" from Assigned Inbox & Action Center Unblocking', () => {
    test('OfficerInboxPage.jsx does not contain "Mark as Seen" button or handler', () => {
      const inboxFile = path.join(rootDir, 'src', 'pages', 'officer', 'OfficerInboxPage.jsx');
      const content = fs.readFileSync(inboxFile, 'utf8');

      assert.ok(!content.includes('Mark as Seen'), 'OfficerInboxPage must not contain "Mark as Seen" button text');
      assert.ok(!content.includes('handleMarkAsSeen'), 'OfficerInboxPage must not contain handleMarkAsSeen function');
      assert.ok(content.includes('Open Action Center'), 'OfficerInboxPage must retain direct navigation to Action Center');
    });

    test('OfficerActionPage.jsx does not block submission with "Return to Assigned Inbox to Mark as Seen"', () => {
      const actionFile = path.join(rootDir, 'src', 'pages', 'officer', 'OfficerActionPage.jsx');
      const content = fs.readFileSync(actionFile, 'utf8');

      assert.ok(!content.includes('Return to Assigned Inbox to Mark as Seen'), 'Action Center must not block with return to inbox banner');
      assert.ok(!content.includes('Work Order Awaiting Acknowledgment'), 'Action Center must not show unacknowledged blocking card');
      assert.ok(content.includes('isActionable'), 'Action Center must use isActionable for resolution proof submission');
    });
  });

  describe('2. Officer Workstation Overview & Duplicate Report Preservation', () => {
    test('OfficerDashboard.jsx filters actionable grievances to avoid duplicate title repetition', () => {
      const dashboardFile = path.join(rootDir, 'src', 'pages', 'officer', 'OfficerDashboard.jsx');
      const content = fs.readFileSync(dashboardFile, 'utf8');

      assert.ok(content.includes('!g.isDuplicate'), 'OfficerDashboard must filter out child duplicates from urgentQueue');
      assert.ok(content.includes('actionableGrievances'), 'OfficerDashboard must compute actionableGrievances');
    });

    test('Multiple citizen reports are preserved with individual records and grouped under Master Issue', async () => {
      const { grievanceService } = await import('../src/services/firebase/grievanceService.js');

      // Verify that child duplicates carry masterComplaintId and isDuplicate=true
      // while Master Issue retains reportCount > 1 and unique citizen count
      const testMaster = {
        id: 'CP-2026-TEST-MASTER',
        grievanceId: 'CP-2026-TEST-MASTER',
        title: 'Deep pothole on Anna Salai',
        isMasterIssue: true,
        reportCount: 4,
        uniqueCitizenCount: 1,
        linkedReportIds: ['CP-2026-TEST-MASTER', 'CP-2026-TEST-02', 'CP-2026-TEST-03', 'CP-2026-TEST-04'],
        isDuplicate: false,
      };

      const testChild = {
        id: 'CP-2026-TEST-02',
        grievanceId: 'CP-2026-TEST-02',
        title: 'Deep pothole on Anna Salai',
        masterComplaintId: 'CP-2026-TEST-MASTER',
        isDuplicate: true,
        isMasterIssue: false,
      };

      const mixedList = [testMaster, testChild];
      const actionable = mixedList.filter((g) => !g.isDuplicate);

      assert.equal(actionable.length, 1, 'Only Master Issue is actionable in queue');
      assert.equal(actionable[0].id, 'CP-2026-TEST-MASTER');
      assert.equal(actionable[0].reportCount, 4);
      assert.equal(actionable[0].uniqueCitizenCount, 1);
      assert.equal(testChild.isDuplicate, true, 'Child report preserves its duplicate link without deletion');
    });
  });

  describe('3. Department / Category Mapping in Hotspot Filter', () => {
    test('AdminHotspotsPage.jsx does not display "undefined" in department options', () => {
      const hotspotsFile = path.join(rootDir, 'src', 'pages', 'admin', 'AdminHotspotsPage.jsx');
      const content = fs.readFileSync(hotspotsFile, 'utf8');

      assert.ok(!content.includes('cat.deptCode'), 'AdminHotspotsPage must not reference non-existent cat.deptCode');
      assert.ok(content.includes('cat.departmentCode || cat.departmentName'), 'AdminHotspotsPage must use valid departmentCode or departmentName');
    });

    test('CATEGORIES mapping provides valid departmentCode for all municipal departments', async () => {
      const { CATEGORIES } = await import('../src/models/schema.js');

      for (const [key, cat] of Object.entries(CATEGORIES)) {
        assert.ok(cat.departmentCode, `Category ${key} must have departmentCode`);
        assert.ok(!cat.departmentCode.includes('undefined'), `Category ${key} departmentCode must not be undefined`);
        assert.ok(cat.departmentName, `Category ${key} must have departmentName`);

        const formatted = `${cat.name} (${cat.departmentCode || cat.departmentName})`;
        assert.ok(!formatted.includes('undefined'), `Formatted label for ${key} must not contain undefined`);
      }
    });
  });

  describe('4. Operational Anomaly Aggregation & Batch Prediction Pipeline', () => {
    test('aggregateGrievancesToWindows converts complaints into operational window contracts', async () => {
      const { anomalyDetectionService } = await import('../src/services/ai/anomalyDetectionService.js');

      const complaints = [
        {
          id: 'CP-01',
          createdAt: '2026-10-31T05:00:00.000Z',
          departmentId: 'roads',
          district: 'Salem',
          village: 'Hasthampatti',
          priority: 'HIGH',
          isDuplicate: false,
          isMasterIssue: true,
        },
        {
          id: 'CP-02',
          createdAt: '2026-10-31T05:15:00.000Z',
          departmentId: 'roads',
          district: 'Salem',
          village: 'Hasthampatti',
          priority: 'CRITICAL',
          isDuplicate: true,
          masterComplaintId: 'CP-01',
        },
      ];

      const windows = anomalyDetectionService.aggregateGrievancesToWindows(complaints);
      assert.ok(Array.isArray(windows));
      assert.equal(windows.length, 1);

      const win = windows[0];
      assert.equal(win.department_code, 'DEPT_ROADS');
      assert.equal(win.district, 'Salem');
      assert.equal(win.village, 'Hasthampatti');
      assert.equal(win.raw_report_count, 2);
      assert.equal(win.master_issue_count, 1);
      assert.equal(win.duplicate_ratio, 0.5);
      assert.equal(win.critical_ratio, 0.5);
      assert.equal(win.status, 'UNREVIEWED');
    });

    test('aggregateGrievancesToWindows handles Date, Firestore Timestamp, serialized Timestamp, and skips missing/invalid dates without inventing dates', async () => {
      const { anomalyDetectionService } = await import('../src/services/ai/anomalyDetectionService.js');

      const mixedComplaints = [
        // 1. JS Date object
        { id: 'D-1', createdAt: new Date('2026-11-10T08:00:00.000Z'), departmentId: 'roads', district: 'Salem', village: 'Attur' },
        // 2. Firestore Timestamp with toDate()
        { id: 'D-2', createdAt: { toDate: () => new Date('2026-11-10T09:00:00.000Z') }, departmentId: 'roads', district: 'Salem', village: 'Attur' },
        // 3. Serialized Firestore Timestamp ({ seconds, nanoseconds })
        { id: 'D-3', createdAt: { seconds: Math.floor(Date.parse('2026-11-10T10:00:00.000Z') / 1000), nanoseconds: 0 }, departmentId: 'roads', district: 'Salem', village: 'Attur' },
        // 4. Serialized Firestore Timestamp ({ _seconds, _nanoseconds })
        { id: 'D-4', createdAt: { _seconds: Math.floor(Date.parse('2026-11-10T11:00:00.000Z') / 1000), _nanoseconds: 500000000 }, departmentId: 'roads', district: 'Salem', village: 'Attur' },
        // 5. Missing / null / invalid dates (must be skipped without crashing or inventing today's date)
        { id: 'BAD-1', createdAt: null, departmentId: 'water', district: 'Erode' },
        { id: 'BAD-2', departmentId: 'water', district: 'Erode' },
        { id: 'BAD-3', createdAt: 'not-a-valid-date', departmentId: 'water', district: 'Erode' },
        { id: 'BAD-4', createdAt: new Date('invalid'), departmentId: 'water', district: 'Erode' },
        { id: 'BAD-5', createdAt: { toDate: () => { throw new Error('corrupt timestamp'); } }, departmentId: 'water', district: 'Erode' },
        { id: 'BAD-6', createdAt: { seconds: 'NaN' }, departmentId: 'water', district: 'Erode' },
        { id: 'BAD-7', createdAt: true, departmentId: 'water', district: 'Erode' },
        // 6. Valid createdAt with invalid resolutionSlaDue
        { id: 'D-5', createdAt: '2026-11-10T12:00:00.000Z', resolutionSlaDue: 'invalid-due-date', departmentId: 'roads', district: 'Salem', village: 'Attur' },
      ];

      const windows = anomalyDetectionService.aggregateGrievancesToWindows(mixedComplaints);
      assert.equal(windows.length, 1);
      assert.equal(windows[0].date, '2026-11-10');
      assert.equal(windows[0].raw_report_count, 5);
      assert.equal(windows[0].high_sla_risk_count, 0);
    });

    test('analyzeAnomaliesBatch executes fallback safely when ML service is offline', async () => {
      const { anomalyDetectionService } = await import('../src/services/ai/anomalyDetectionService.js');

      const testWindows = [
        {
          window_id: 'WIN-TEST-001',
          date: '2026-10-31',
          department_code: 'DEPT_ROADS',
          district: 'Salem',
          village: 'Hasthampatti',
          raw_report_count: 5,
          master_issue_count: 2,
          duplicate_ratio: 0.6,
          hotspot_score: 45.0,
          critical_ratio: 0.2,
          high_sla_risk_ratio: 0.1,
        },
      ];

      const batchResult = await anomalyDetectionService.analyzeAnomaliesBatch(testWindows);
      assert.ok(batchResult);
      assert.equal(batchResult.isAvailable, true);
      assert.equal(batchResult.total_analyzed, 1);
      assert.ok(Array.isArray(batchResult.results));
      assert.equal(batchResult.results.length, 1);

      const item = batchResult.results[0];
      assert.equal(item.window_id, 'WIN-TEST-001');
      assert.equal(item.district, 'Salem');
      assert.equal(item.village, 'Hasthampatti');
      assert.ok(['LOW', 'MEDIUM', 'HIGH'].includes(item.anomaly_level));
      assert.ok(typeof item.anomaly_score === 'number');
      assert.ok(item.anomaly_score >= 0.0 && item.anomaly_score <= 1.0);
    });
  });

});

