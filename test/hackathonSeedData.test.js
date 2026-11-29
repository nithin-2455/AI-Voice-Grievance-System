import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

const memoryLocal = new Map();
globalThis.localStorage = {
  getItem: (key) => (memoryLocal.has(key) ? memoryLocal.get(key) : null),
  setItem: (key, val) => memoryLocal.set(key, String(val)),
  removeItem: (key) => memoryLocal.delete(key),
  clear: () => memoryLocal.clear(),
};

const { CATEGORIES, COMPLAINT_STATUS, USER_ROLES } = await import('../src/models/schema.js');
const { DISTRICT_MASTER_DATA, isValidDistrictVillage } = await import('../src/models/locationMaster.js');
const { grievanceService } = await import('../src/services/firebase/grievanceService.js');
const { feedbackService } = await import('../src/services/governance/feedbackService.js');
const { notificationService } = await import('../src/services/governance/notificationService.js');
const { auditLogService } = await import('../src/services/firebase/auditLogService.js');
const { analyticsService } = await import('../src/services/analytics/analyticsService.js');
const { aggregateComplaintsByVillage, aggregateDistrictVillagesWithMaster } = await import('../src/services/analytics/geographicDensityService.js');
const { hotspotDetectionService } = await import('../src/services/ai/hotspotDetectionService.js');
const { anomalyDetectionService } = await import('../src/services/ai/anomalyDetectionService.js');
const {
  SEED_TAG,
  buildHackathonDataset,
  summarizeDataset,
  resolveHackathonAccountUids,
  runHackathonSeed,
} = await import('../scripts/seedHackathonDemoData.js');

/**
 * Lightweight in-memory Firestore Admin mock supporting doc(), collection(), getAll(), batch(), where(), get().
 */
function createMockAdminDb() {
  const store = new Map(); // collectionName -> Map(docId -> data)
  const getCol = (name) => {
    if (!store.has(name)) store.set(name, new Map());
    return store.get(name);
  };

  const makeQuery = (colName, filters = []) => ({
    where(field, op, val) {
      return makeQuery(colName, [...filters, { field, op, val }]);
    },
    async get() {
      const col = getCol(colName);
      const docs = [];
      for (const [id, data] of col.entries()) {
        const matches = filters.every((f) => f.op === '==' && data[f.field] === f.val);
        if (matches) {
          docs.push({
            id,
            exists: true,
            data: () => structuredClone(data),
            ref: {
              colName,
              id,
              async get() {
                const d = getCol(colName).get(id);
                return { id, exists: Boolean(d), data: () => (d ? structuredClone(d) : undefined) };
              },
            },
          });
        }
      }
      return { docs };
    },
  });

  return {
    store,
    app: { options: { projectId: 'nagarmitra-ai-233fa' } },
    collection(name) {
      return {
        doc(id) {
          return {
            colName: name,
            id,
            async get() {
              const d = getCol(name).get(id);
              return { id, exists: Boolean(d), data: () => (d ? structuredClone(d) : undefined) };
            },
          };
        },
        where(field, op, val) {
          return makeQuery(name, [{ field, op, val }]);
        },
        async get() {
          return makeQuery(name, []).get();
        },
      };
    },
    async getAll(...refs) {
      return refs.map((ref) => {
        const d = getCol(ref.colName).get(ref.id);
        return { id: ref.id, exists: Boolean(d), data: () => (d ? structuredClone(d) : undefined) };
      });
    },
    batch() {
      const ops = [];
      return {
        set(ref, data) {
          ops.push({ type: 'set', ref, data: structuredClone(data) });
        },
        delete(ref) {
          ops.push({ type: 'delete', ref });
        },
        async commit() {
          for (const op of ops) {
            if (op.type === 'set') getCol(op.ref.colName).set(op.ref.id, op.data);
            if (op.type === 'delete') getCol(op.ref.colName).delete(op.ref.id);
          }
        },
      };
    },
  };
}

describe('Hackathon Demonstration Dataset & Service Isolation', () => {
  test('Builds 60 valid complaints across all 7 departments and 7 districts with isDemo:true and seedTag', async () => {
    const uids = await resolveHackathonAccountUids(null, { allowDryRunPlaceholder: true });
    const dataset = buildHackathonDataset(uids);
    const summary = summarizeDataset(dataset);

    assert.equal(dataset.complaints.length, 60);
    assert.equal(Object.keys(summary.byDepartment).length, 7);
    assert.equal(Object.keys(summary.byDistrict).length, 7);
    assert.ok(dataset.auditLogs.length >= 60);
    assert.ok(dataset.notifications.length >= 60);
    assert.equal(dataset.slaExtensions.length, 6);
    assert.ok(dataset.feedbacks.length >= 7);

    const validDeptIds = new Set(Object.values(CATEGORIES).map((c) => c.id));
    const validStatuses = new Set(Object.values(COMPLAINT_STATUS));

    for (const c of dataset.complaints) {
      assert.equal(c.isDemo, true);
      assert.equal(c.seedTag, SEED_TAG);
      assert.ok(validDeptIds.has(c.departmentId), `Invalid departmentId: ${c.departmentId}`);
      assert.ok(validStatuses.has(c.status), `Invalid status: ${c.status}`);
      assert.equal(isValidDistrictVillage(c.district, c.village), true, `Invalid location: ${c.district}/${c.village}`);

      const distObj = Object.values(DISTRICT_MASTER_DATA).find((d) => d.name === c.district);
      const vilObj = distObj.villages.find((v) => v.name === c.village);
      assert.equal(c.latitude, vilObj.lat);
      assert.equal(c.longitude, vilObj.lng);
      assert.equal(c.citizenId, uids.citizenUid);

      if (c.status !== COMPLAINT_STATUS.SUBMITTED) {
        assert.equal(c.assignedOfficerId, uids.officersByDept[c.departmentId].uid);
        assert.ok(c.seenAt);
      }
      if (c.status === COMPLAINT_STATUS.VERIFICATION) {
        assert.ok(c.resolutionProof);
        assert.ok(c.verificationSubmittedAt);
      }
      if (c.status === COMPLAINT_STATUS.CLOSED) {
        assert.equal(c.hasFeedback, true);
        assert.ok(c.feedbackId);
      }
    }

    for (const col of [dataset.auditLogs, dataset.notifications, dataset.slaExtensions, dataset.feedbacks]) {
      for (const rec of col) {
        assert.equal(rec.isDemo, true);
        assert.equal(rec.seedTag, SEED_TAG);
        for (const [k, v] of Object.entries(rec)) {
          assert.notEqual(v, undefined, `Field ${k} on ${rec.id} must not be undefined`);
        }
      }
    }
  });

  test('Seeder is idempotent, preserves judge edits, and rollback removes ONLY tagged demo docs', async () => {
    const mockDb = createMockAdminDb();
    const uids = await resolveHackathonAccountUids(null, { allowDryRunPlaceholder: true });
    const mockAuth = {
      async getUserByEmail(email) {
        const slug = email.split('@')[0].replace(/\./g, '-');
        return { uid: `uid-${slug}`, displayName: email };
      },
    };

    // Pre-existing production record & manual judge demo record (without seedTag)
    mockDb.store.set('complaints', new Map([
      ['CP-2026-PROD001', { id: 'CP-2026-PROD001', isDemo: false, title: 'Real Production Complaint' }],
      ['CP-2026-JUDGEDEMO1', { id: 'CP-2026-JUDGEDEMO1', isDemo: true, title: 'Manual Judge Complaint' }],
    ]));

    // 1. Dry-run writes nothing
    const dryReport = await runHackathonSeed({ dryRun: true, firestoreDb: mockDb, authClient: mockAuth });
    assert.equal(dryReport.mode, 'dry-run');
    assert.equal(dryReport.totals.complaints, 60);
    assert.equal(mockDb.store.get('complaints').size, 2);

    // 2. First seed writes 60 complaints + correlated records
    const seed1 = await runHackathonSeed({ firestoreDb: mockDb, authClient: mockAuth });
    assert.equal(seed1.writeResults.complaints.created, 60);
    assert.equal(seed1.writeResults.complaints.skipped, 0);
    assert.equal(mockDb.store.get('complaints').size, 62);

    // Simulate a judge editing one seeded complaint
    const edited = mockDb.store.get('complaints').get('CP-2026-HACK001');
    edited.status = COMPLAINT_STATUS.IN_PROGRESS;
    edited.judgeNote = 'Preserved manual edit';
    mockDb.store.get('complaints').set('CP-2026-HACK001', edited);

    // 3. Second seed skips all 60 and preserves judge edit
    const seed2 = await runHackathonSeed({ firestoreDb: mockDb, authClient: mockAuth });
    assert.equal(seed2.writeResults.complaints.created, 0);
    assert.equal(seed2.writeResults.complaints.skipped, 60);
    assert.equal(mockDb.store.get('complaints').get('CP-2026-HACK001').judgeNote, 'Preserved manual edit');

    // 4. Rollback removes ONLY isDemo:true && seedTag:hackathon_demo_v1
    const rollbackRes = await runHackathonSeed({ rollback: true, firestoreDb: mockDb });
    assert.equal(rollbackRes.deleted.complaints, 60);
    assert.equal(mockDb.store.get('complaints').has('CP-2026-PROD001'), true);
    assert.equal(mockDb.store.get('complaints').has('CP-2026-JUDGEDEMO1'), true);
    assert.equal(mockDb.store.size, 5);
  });

  test('All 7 dept inboxes, Citizen visibility, Officer workflow, Verification Queue, SLA, Feedback, Analytics, Heatmap & Isolation work', async () => {
    memoryLocal.clear();
    const uids = await resolveHackathonAccountUids(null, { allowDryRunPlaceholder: true });
    const dataset = buildHackathonDataset(uids);

    // Add a non-demo production complaint, extension, and feedback to verify strict isolation
    const prodComplaint = {
      id: 'CP-2026-PROD999',
      grievanceId: 'CP-2026-PROD999',
      isDemo: false,
      citizenId: 'real-citizen-uid',
      departmentId: 'roads',
      status: COMPLAINT_STATUS.VERIFICATION,
      title: 'Production Complaint Must Stay Isolated',
      district: 'Salem',
      village: 'Attur',
      createdAt: new Date().toISOString(),
    };
    const prodExtension = {
      id: 'EXT-PROD-999',
      isDemo: false,
      grievanceId: 'CP-2026-PROD999',
      departmentId: 'roads',
      status: 'PENDING',
      createdAt: new Date().toISOString(),
    };
    const prodFeedback = {
      id: 'FEEDBACK_CP-2026-PROD999',
      feedbackId: 'FEEDBACK_CP-2026-PROD999',
      isDemo: false,
      complaintId: 'CP-2026-PROD999',
      departmentId: 'roads',
      district: 'Salem',
      responses: { q1_service_rating: 5, q2_timeframe: 'Yes', q3_professionalism: 5, q4_updates_communication: 5, q5_resolution_satisfaction: 5, q6_resolved_as_explained: 'Yes', q7_overall_experience: 5 },
      computedScores: { averageStarRating: 5 },
      createdAt: new Date().toISOString(),
    };

    localStorage.setItem('civicpulse_grievances_db', JSON.stringify([...dataset.complaints, prodComplaint]));
    localStorage.setItem('civicpulse_extensions_db', JSON.stringify([...dataset.slaExtensions, prodExtension]));
    localStorage.setItem('civicpulse_feedback_db', JSON.stringify([...dataset.feedbacks, prodFeedback]));
    localStorage.setItem('civicpulse_notifications_db', JSON.stringify(dataset.notifications));
    localStorage.setItem('civicpulse_audit_logs_db', JSON.stringify(dataset.auditLogs));

    const demoCitizen = { uid: uids.citizenUid, role: USER_ROLES.CITIZEN, isDemo: true };
    const demoSuperAdmin = { uid: uids.superAdminUid, role: USER_ROLES.SUPER_ADMIN, isDemo: true, displayName: 'Super Admin' };
    const roadsAdmin = { uid: uids.adminsByDept.roads.uid, role: USER_ROLES.DEPARTMENT_ADMIN, departmentId: 'roads', isDemo: true, displayName: 'Roads Admin' };
    const roadsOfficer = { uid: uids.officersByDept.roads.uid, role: USER_ROLES.OFFICER, departmentId: 'roads', isDemo: true, displayName: 'Roads Officer' };

    localStorage.setItem('civicpulse_auth_session', JSON.stringify(demoSuperAdmin));

    // 1. All 7 department inboxes
    for (const dept of Object.values(CATEGORIES)) {
      localStorage.setItem('civicpulse_auth_session', JSON.stringify({ uid: uids.officersByDept[dept.id].uid, role: USER_ROLES.OFFICER, departmentId: dept.id, isDemo: true }));
      const deptInbox = await grievanceService.getDepartmentGrievances(dept.id);
      assert.ok(deptInbox.length >= 7, `Expected >=7 complaints for ${dept.id}, got ${deptInbox.length}`);
      assert.equal(deptInbox.every((g) => g.isDemo === true && g.departmentId === dept.id), true);
    }

    // 2. Citizen visibility
    localStorage.setItem('civicpulse_auth_session', JSON.stringify(demoCitizen));
    const citizenList = await grievanceService.getCitizenGrievances(uids.citizenUid);
    assert.equal(citizenList.length, 60);

    // 3. Officer transition & Dept Admin verification
    localStorage.setItem('civicpulse_auth_session', JSON.stringify(roadsOfficer));
    const submittedRoad = dataset.complaints.find((c) => c.departmentId === 'roads' && c.status === COMPLAINT_STATUS.SUBMITTED);
    const acked = await grievanceService.markGrievanceAsSeen(submittedRoad.id, roadsOfficer);
    assert.equal(acked.status, COMPLAINT_STATUS.SEEN);

    const verifRoad = dataset.complaints.find((c) => c.departmentId === 'roads' && c.status === COMPLAINT_STATUS.VERIFICATION);
    localStorage.setItem('civicpulse_auth_session', JSON.stringify(roadsAdmin));
    const verified = await grievanceService.verifyResolution(verifRoad.id, roadsAdmin, { approved: true, verificationNote: 'Verified in test' });
    assert.equal(verified.status, COMPLAINT_STATUS.VERIFIED_RESOLVED);

    // 4. Verification Queue & Stats isolated to isDemo:true
    const vQueue = await grievanceService.getVerificationQueue(demoSuperAdmin, 'pending');
    assert.equal(vQueue.some((g) => g.id === 'CP-2026-PROD999'), false);
    assert.equal(vQueue.every((g) => g.isDemo === true), true);
    const vStats = await grievanceService.getVerificationStats(demoSuperAdmin);
    assert.equal(vStats.totalDepartmentComplaints, 60);

    // 5. SLA Extensions isolated & approvable
    const demoExts = await grievanceService.getSLAExtensions(demoSuperAdmin);
    assert.equal(demoExts.length, 6);
    assert.equal(demoExts.some((e) => e.id === 'EXT-PROD-999'), false);
    const pendingExt = demoExts.find((e) => e.status === 'PENDING');
    const reviewedExt = await grievanceService.reviewSLAExtension(pendingExt.id, demoSuperAdmin, { decision: 'APPROVED', adminRemarks: 'Approved in test' });
    assert.equal(reviewedExt.status, 'APPROVED');

    // 6. Feedback isolated
    const demoFb = await feedbackService.getAllFeedback(demoSuperAdmin);
    assert.equal(demoFb.some((f) => f.id === 'FEEDBACK_CP-2026-PROD999'), false);
    assert.equal(demoFb.every((f) => f.isDemo === true), true);

    // 7. Notifications & Audit Logs isolated
    localStorage.setItem('civicpulse_auth_session', JSON.stringify(demoSuperAdmin));
    const notifs = await notificationService.getNotifications(demoSuperAdmin);
    assert.ok(notifs.length > 0 && notifs.every((n) => n.isDemo === true));
    const logs = await auditLogService.getAuditLogs(demoSuperAdmin);
    assert.ok(logs.length > 0 && logs.every((l) => l.isDemo === true));

    // 8. Super Admin Analytics, Heatmap, Hotspot & Anomaly Detection
    const analytics = await analyticsService.getAnalytics(demoSuperAdmin, { departmentId: 'all' });
    assert.equal(analytics.kpiSummary.totalComplaints, 60);
    const villageDensity = aggregateComplaintsByVillage(dataset.complaints);
    assert.ok(villageDensity.length > 0);
    const salemChoropleth = aggregateDistrictVillagesWithMaster('Salem', dataset.complaints);
    assert.ok(salemChoropleth.some((v) => v.totalComplaints > 0));
    const hotspots = await hotspotDetectionService.detectHotspots(dataset.complaints);
    assert.ok(Array.isArray(hotspots.hotspots));
    const windows = anomalyDetectionService.aggregateGrievancesToWindows(dataset.complaints);
    assert.ok(windows.length > 0);
  });
});
