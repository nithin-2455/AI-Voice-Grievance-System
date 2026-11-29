/**
 * @file test_centralized_verification_queue.mjs
 * @description Comprehensive automated tests for Centralized Resolution Verification Command,
 * District & Village Queue Filtering, Evidence Versioning, Rework Workflow, Audit Trails & Notifications.
 */

import { authService, INITIAL_PROVISIONED_ACCOUNTS } from './src/services/firebase/authService.js';
import { grievanceService } from './src/services/firebase/grievanceService.js';
import { notificationService } from './src/services/governance/notificationService.js';
import { auditLogService } from './src/services/firebase/auditLogService.js';
import { getDistricts, getVillagesForDistrict, isValidDistrictVillage } from './src/models/locationMaster.js';
import {
  USER_ROLES,
  COMPLAINT_STATUS,
  COMPLAINT_VISIBILITY,
  SEVERITY_LEVELS,
  AUDIT_ACTIONS,
  REWORK_REASONS,
} from './src/models/schema.js';

// Setup mock in-memory localStorage
const memoryStore = {};
global.localStorage = {
  getItem: (key) => memoryStore[key] || null,
  setItem: (key, val) => { memoryStore[key] = String(val); },
  removeItem: (key) => { delete memoryStore[key]; },
  clear: () => { for (const k in memoryStore) delete memoryStore[k]; },
};

async function runCentralizedVerificationTests() {
  console.log('================================================================');
  console.log('STARTING CENTRALIZED RESOLUTION VERIFICATION COMMAND CENTER TESTS');
  console.log('================================================================\n');

  let passed = 0;
  let failed = 0;

  function assert(condition, testName, details = '') {
    if (condition) {
      console.log(`✅ [PASS] ${testName}`);
      passed++;
    } else {
      console.error(`❌ [FAIL] ${testName} - ${details}`);
      failed++;
    }
  }

  // --- Step 0: Accounts Setup ---
  console.log('--- Step 0: Account Provisioning ---');
  const citizen = await authService.register('karthik.rajan@example.com', 'Pass@123456', 'Karthik Rajan');
  const citizen2 = await authService.register('priya.selvam@example.com', 'Pass@123456', 'Priya Selvam');

  const roadsAdminCreds = INITIAL_PROVISIONED_ACCOUNTS['admin.roads@civicpulse.org'];
  const sanitationAdminCreds = INITIAL_PROVISIONED_ACCOUNTS['admin.sanitation@civicpulse.org'];
  const roadsOfficerCreds = INITIAL_PROVISIONED_ACCOUNTS['officer.roads@civicpulse.org'];
  const sanitationOfficerCreds = INITIAL_PROVISIONED_ACCOUNTS['officer.sanitation@civicpulse.org'];

  const roadsAdmin = await authService.login(roadsAdminCreds.email, roadsAdminCreds.password, 'admin');
  const sanitationAdmin = await authService.login(sanitationAdminCreds.email, sanitationAdminCreds.password, 'admin');
  const roadsOfficer = await authService.login(roadsOfficerCreds.email, roadsOfficerCreds.password, 'officer');
  const sanitationOfficer = await authService.login(sanitationOfficerCreds.email, sanitationOfficerCreds.password, 'officer');

  assert(Boolean(roadsAdmin), 'TEST 0.1: Roads Department Admin logged in successfully');
  assert(Boolean(roadsOfficer), 'TEST 0.2: Roads Field Officer logged in successfully');

  // --- Step 1: Location Master Integrity for Queue Cascading Filters ---
  console.log('\n--- Step 1: Location Master & Cascading Filter Validation ---');
  const districts = getDistricts();
  assert(districts.length >= 6, 'TEST 1.1: All districts available for filtering', `Count: ${districts.length}`);
  const salemVillages = getVillagesForDistrict('Salem');
  assert(salemVillages.length >= 5, 'TEST 1.2: Salem villages retrieved correctly', `Count: ${salemVillages.length}`);
  const coimbatoreVillages = getVillagesForDistrict('Coimbatore');
  assert(coimbatoreVillages.length >= 5, 'TEST 1.3: Coimbatore villages retrieved correctly', `Count: ${coimbatoreVillages.length}`);
  assert(isValidDistrictVillage('Salem', 'Hasthampatti'), 'TEST 1.4: Valid Salem village recognized');
  assert(!isValidDistrictVillage('Salem', 'Pollachi'), 'TEST 1.5: Cross-district village correctly rejected as invalid pair');

  // --- Step 2: Realistic Acceptance Scenario Setup (Section 28) ---
  console.log('\n--- Step 2: Creating Multi-District Complaints for One Roads Admin ---');
  // 1 Roads Admin handles complaints from:
  // Complaint 1: Salem -> Hasthampatti
  // Complaint 2: Salem -> Meyyanur
  // Complaint 3: Coimbatore -> Pollachi
  // Complaint 4: Erode -> Bhavani

  const c1 = await grievanceService.createGrievance(citizen, {
    title: 'Severe road cave-in and asphalt failure near Hasthampatti junction',
    description: 'Deep trench formed across the intersection causing vehicle damage.',
    categoryId: 'roads',
    district: 'Salem',
    village: 'Hasthampatti',
    locationSource: 'GPS',
    latitude: 11.678,
    longitude: 78.155,
    mediaUrls: ['https://mockstorage/c1_before_salem_hasthampatti.jpg'],
    visibility: COMPLAINT_VISIBILITY.PUBLIC,
  });

  const c2 = await grievanceService.createGrievance(citizen, {
    title: 'Extensive potholes along Meyyanur main bypass',
    description: 'Multiple continuous potholes causing severe traffic congestion.',
    categoryId: 'roads',
    district: 'Salem',
    village: 'Meyyanur',
    locationSource: 'MANUAL',
    landmark: 'Near New Bus Stand flyover pillar 12',
    mediaUrls: ['https://mockstorage/c2_before_salem_meyyanur.jpg'],
    visibility: COMPLAINT_VISIBILITY.PUBLIC,
  });

  const c3 = await grievanceService.createGrievance(citizen2, {
    title: 'Broken road shoulder on Pollachi highway stretch',
    description: 'Eroded road margins posing danger to two-wheelers.',
    categoryId: 'roads',
    district: 'Coimbatore',
    village: 'Pollachi',
    locationSource: 'GPS',
    latitude: 10.66,
    longitude: 77.01,
    mediaUrls: ['https://mockstorage/c3_before_coimbatore_pollachi.jpg'],
    visibility: COMPLAINT_VISIBILITY.PUBLIC,
  });

  const c4 = await grievanceService.createGrievance(citizen2, {
    title: 'Damaged speed breaker causing vehicle undercarriage scraping',
    description: 'Unpainted uneven concrete speed breaker on Bhavani main road.',
    categoryId: 'roads',
    district: 'Erode',
    village: 'Bhavani',
    locationSource: 'GPS',
    latitude: 11.45,
    longitude: 77.68,
    mediaUrls: ['https://mockstorage/c4_before_erode_bhavani.jpg'],
    visibility: COMPLAINT_VISIBILITY.PUBLIC,
  });

  assert(Boolean(c1.id && c2.id && c3.id && c4.id), 'TEST 2.1: Created 4 complaints across 3 districts (Salem, Coimbatore, Erode)');

  // Submit Officer Resolution for all 4 complaints
  await grievanceService.markGrievanceAsSeen(c1.id, roadsOfficer);
  await grievanceService.markGrievanceAsSeen(c2.id, roadsOfficer);
  await grievanceService.markGrievanceAsSeen(c3.id, roadsOfficer);
  await grievanceService.markGrievanceAsSeen(c4.id, roadsOfficer);

  await grievanceService.submitResolutionEvidence(c1.id, roadsOfficer, {
    remarks: 'Trench backfilled with wet-mix macadam and paved with hot-mix bitumen.',
    afterMediaUrls: ['https://mockstorage/c1_after_res1.jpg'],
  });

  await grievanceService.submitResolutionEvidence(c2.id, roadsOfficer, {
    remarks: 'Potholes patched using rapid setting cold emulsion.',
    afterMediaUrls: ['https://mockstorage/c2_after_res1.jpg'],
  });

  await grievanceService.submitResolutionEvidence(c3.id, roadsOfficer, {
    remarks: 'Shoulder gravel compacted and concrete border curbs installed.',
    afterMediaUrls: ['https://mockstorage/c3_after_res1.jpg'],
  });

  await grievanceService.submitResolutionEvidence(c4.id, roadsOfficer, {
    remarks: 'Speed breaker re-profiled to IRC standards and reflective paint applied.',
    afterMediaUrls: ['https://mockstorage/c4_after_res1.jpg'],
  });

  console.log('\n--- Step 3: Centralized Queue Inspection by ONE Roads Department Admin ---');
  // 3.1 All 4 cases appear in the same Roads Department verification queue
  const roadsQueueAll = await grievanceService.getVerificationQueue(roadsAdmin, { statusFilter: 'pending' });
  const c1InQueue = roadsQueueAll.find((g) => g.id === c1.id);
  const c2InQueue = roadsQueueAll.find((g) => g.id === c2.id);
  const c3InQueue = roadsQueueAll.find((g) => g.id === c3.id);
  const c4InQueue = roadsQueueAll.find((g) => g.id === c4.id);

  assert(
    Boolean(c1InQueue && c2InQueue && c3InQueue && c4InQueue),
    'TEST 3.1: One Roads Admin sees all 4 complaints across Salem, Coimbatore, and Erode in pending queue'
  );

  // 3.2 Department isolation: Sanitation Admin must NOT see these Roads complaints
  const sanitationQueue = await grievanceService.getVerificationQueue(sanitationAdmin, { statusFilter: 'pending' });
  const roadsInSanitation = sanitationQueue.filter((g) => [c1.id, c2.id, c3.id, c4.id].includes(g.id));
  assert(roadsInSanitation.length === 0, 'TEST 3.2: Department Isolation strictly enforced (Sanitation Admin sees 0 Roads complaints)');

  // --- Step 4: District & Village Queue Filtering ---
  console.log('\n--- Step 4: District & Village Queue Filtering Tests ---');
  // Filter District = Salem -> Should return c1 and c2 only
  const salemQueue = await grievanceService.getVerificationQueue(roadsAdmin, {
    statusFilter: 'pending',
    district: 'Salem',
  });
  const salemIds = salemQueue.map((g) => g.id);
  assert(salemIds.includes(c1.id) && salemIds.includes(c2.id), 'TEST 4.1: District filter "Salem" includes both Salem complaints');
  assert(!salemIds.includes(c3.id) && !salemIds.includes(c4.id), 'TEST 4.2: District filter "Salem" excludes Coimbatore and Erode complaints');

  // Filter District = Salem AND Village = Hasthampatti -> Should return c1 only
  const hasthampattiQueue = await grievanceService.getVerificationQueue(roadsAdmin, {
    statusFilter: 'pending',
    district: 'Salem',
    village: 'Hasthampatti',
  });
  const hasthampattiIds = hasthampattiQueue.map((g) => g.id);
  assert(hasthampattiIds.includes(c1.id), 'TEST 4.3: Village filter "Hasthampatti" includes c1');
  assert(!hasthampattiIds.includes(c2.id), 'TEST 4.4: Village filter "Hasthampatti" excludes c2 (Meyyanur)');

  // Filter District = Coimbatore -> Should return c3 only
  const coimbatoreQueue = await grievanceService.getVerificationQueue(roadsAdmin, {
    statusFilter: 'pending',
    district: 'Coimbatore',
  });
  assert(coimbatoreQueue.some((g) => g.id === c3.id), 'TEST 4.5: District filter "Coimbatore" includes c3');

  // --- Step 5: Search and Sorting Tests ---
  console.log('\n--- Step 5: Search and Queue Sorting Tests ---');
  const searchResults = await grievanceService.getVerificationQueue(roadsAdmin, {
    search: 'speed breaker',
  });
  assert(searchResults.length === 1 && searchResults[0].id === c4.id, 'TEST 5.1: Search by text ("speed breaker") matches c4');

  const searchIdResults = await grievanceService.getVerificationQueue(roadsAdmin, {
    search: c1.id,
  });
  assert(searchIdResults.length === 1 && searchIdResults[0].id === c1.id, 'TEST 5.2: Search by Complaint ID matches c1');

  // Sorting by SLA risk
  const sortedByRisk = await grievanceService.getVerificationQueue(roadsAdmin, {
    statusFilter: 'pending',
    sortBy: 'sla_risk',
  });
  assert(sortedByRisk.length >= 4, 'TEST 5.3: Queue sorted by SLA risk returns list');
  const prob0 = sortedByRisk[0].aiSlaPrediction?.breachProbability ?? 0.5;
  const probLast = sortedByRisk[sortedByRisk.length - 1].aiSlaPrediction?.breachProbability ?? 0.5;
  assert(prob0 >= probLast, 'TEST 5.4: SLA Risk sort orders descending by breach probability');

  // --- Step 6: Evidence Association & Bug Prevention (Section 21) ---
  console.log('\n--- Step 6: Media Association & Bug Prevention ---');
  // Verify c1 before/after images belong strictly to c1
  const fetchedC1 = await grievanceService.getGrievanceById(c1.id);
  const fetchedC2 = await grievanceService.getGrievanceById(c2.id);

  assert(
    fetchedC1.mediaUrls[0].includes('c1_before_salem_hasthampatti'),
    'TEST 6.1: Complaint 1 BEFORE evidence strictly associated with c1'
  );
  assert(
    fetchedC1.resolutionProof.afterMediaUrls[0].includes('c1_after_res1'),
    'TEST 6.2: Complaint 1 AFTER evidence strictly associated with c1'
  );
  assert(
    !fetchedC1.mediaUrls.some((u) => u.includes('c2_before')),
    'TEST 6.3: Complaint 1 does NOT contain Complaint 2 BEFORE media'
  );
  assert(
    !fetchedC1.resolutionProof.afterMediaUrls.some((u) => u.includes('c2_after')),
    'TEST 6.4: Complaint 1 does NOT contain Complaint 2 AFTER media'
  );

  // --- Step 7: Verification & Rework Workflow (Sections 11, 12, 13) ---
  console.log('\n--- Step 7: Verify Resolution vs Request Rework Workflow ---');

  // 7.1 Admin Verifies c1
  const verifyResC1 = await grievanceService.verifyResolution(c1.id, roadsAdmin, {
    approved: true,
    verificationNote: 'Inspection satisfactory. Bitumen layer even and clean.',
  });
  assert(verifyResC1.status === COMPLAINT_STATUS.VERIFIED_RESOLVED, 'TEST 7.1: c1 successfully verified and moved to VERIFIED_RESOLVED');

  const afterVerifyC1 = await grievanceService.getGrievanceById(c1.id);
  assert(afterVerifyC1.verifiedById === roadsAdmin.uid, 'TEST 7.2: VerifiedById recorded with Admin UID');
  assert(Boolean(afterVerifyC1.verifiedResolvedAt), 'TEST 7.3: verifiedResolvedAt recorded');

  // 7.2 Admin Requests Rework for c2 with Mandatory Reason
  try {
    await grievanceService.verifyResolution(c2.id, roadsAdmin, {
      approved: false,
      rejectionReason: '', // Empty reason should fail
    });
    assert(false, 'TEST 7.4: Empty rework reason should be rejected');
  } catch (err) {
    assert(err.message.includes('Mandatory rejection reason is required'), 'TEST 7.4: Correctly prevented rework without reason');
  }

  const reworkResC2 = await grievanceService.verifyResolution(c2.id, roadsAdmin, {
    approved: false,
    reworkReason: 'Insufficient evidence: Pothole edge sealing unclear. Please attach zoomed angle photo of asphalt joint.',
  });
  assert(reworkResC2.status === COMPLAINT_STATUS.IN_PROGRESS, 'TEST 7.5: c2 reverted to IN_PROGRESS upon rework request');
  assert(reworkResC2.reworkRequired === true, 'TEST 7.6: reworkRequired flag marked true on c2');

  const afterReworkC2 = await grievanceService.getGrievanceById(c2.id);
  assert(afterReworkC2.reworkReason.includes('edge sealing unclear'), 'TEST 7.7: Rework reason saved on complaint');
  assert(afterReworkC2.resolutionAttempts.length === 1, 'TEST 7.8: Resolution Attempt #1 recorded');
  assert(afterReworkC2.resolutionAttempts[0].adminDecision === 'REWORK_REQUIRED', 'TEST 7.9: Attempt #1 marked REWORK_REQUIRED in attempt history');

  // 7.3 Officer receives rework notification
  const officerNotifs = await notificationService.getNotifications(roadsOfficer);
  const reworkNotif = officerNotifs.find((n) => n.grievanceId === c2.id && n.title.includes('Rework Requested'));
  assert(Boolean(reworkNotif), 'TEST 7.10: Officer received notification that rework was requested for c2');

  // --- Step 8: Officer Resubmission & Evidence Versioning (Section 13) ---
  console.log('\n--- Step 8: Officer Resubmits Corrected Evidence (Attempt #2) ---');
  const resubmitRes = await grievanceService.submitResolutionEvidence(c2.id, roadsOfficer, {
    remarks: 'Edge joint sealed with hot bitumen and multi-angle photo captured.',
    afterMediaUrls: ['https://mockstorage/c2_after_res2_corrected.jpg'],
  });

  assert(resubmitRes.status === COMPLAINT_STATUS.VERIFICATION, 'TEST 8.1: c2 transitioned back to VERIFICATION');
  assert(resubmitRes.reworkRequired === false, 'TEST 8.2: reworkRequired reset to false upon resubmission');
  assert(resubmitRes.resolutionAttempts.length === 2, 'TEST 8.3: Evidence Versioning: 2 attempts maintained in history');
  assert(
    resubmitRes.resolutionAttempts[0].afterMediaUrls[0].includes('c2_after_res1'),
    'TEST 8.4: Old Attempt #1 evidence NOT overwritten'
  );
  assert(
    resubmitRes.resolutionAttempts[1].afterMediaUrls[0].includes('c2_after_res2_corrected'),
    'TEST 8.5: New Attempt #2 evidence recorded cleanly'
  );

  // Admin verifies Attempt #2
  const verifyResC2 = await grievanceService.verifyResolution(c2.id, roadsAdmin, {
    approved: true,
    verificationNote: 'Resubmitted edge joint is now properly sealed.',
  });
  assert(verifyResC2.status === COMPLAINT_STATUS.VERIFIED_RESOLVED, 'TEST 8.6: c2 verified after resubmission');

  const afterVerifyC2 = await grievanceService.getGrievanceById(c2.id);
  assert(afterVerifyC2.resolutionAttempts[1].adminDecision === 'VERIFIED', 'TEST 8.7: Attempt #2 marked VERIFIED');

  // --- Step 9: Final Administrative Closure & Audit Trails ---
  console.log('\n--- Step 9: Final Administrative Closure & Audit Trail Verification ---');
  // Admin officially closes c1
  const closedC1 = await grievanceService.closeGrievance(c1.id, roadsAdmin, {
    closureRemarks: 'Inspected on site. Fully closed and archived.',
  });
  assert(closedC1.status === COMPLAINT_STATUS.CLOSED, 'TEST 9.1: c1 officially moved to CLOSED');
  assert(closedC1.isArchived === true, 'TEST 9.2: c1 marked isArchived = true');

  // Audit Logs inspection
  const c1AuditLogs = await auditLogService.getAuditLogs(roadsAdmin, { complaintId: c1.id });
  const verifyLog = c1AuditLogs.find((l) => l.action === AUDIT_ACTIONS.RESOLUTION_VERIFIED);
  const closeLog = c1AuditLogs.find((l) => l.action === AUDIT_ACTIONS.GRIEVANCE_CLOSED);

  assert(Boolean(verifyLog), 'TEST 9.3: RESOLUTION_VERIFIED audit log recorded');
  assert(Boolean(closeLog), 'TEST 9.4: GRIEVANCE_CLOSED audit log recorded');

  const c2AuditLogs = await auditLogService.getAuditLogs(roadsAdmin, { complaintId: c2.id });
  const reworkLog = c2AuditLogs.find((l) => l.action === AUDIT_ACTIONS.RESOLUTION_REJECTED);
  const resubmitLog = c2AuditLogs.find((l) => l.action === AUDIT_ACTIONS.RESOLUTION_RESUBMITTED);

  assert(Boolean(reworkLog), 'TEST 9.5: RESOLUTION_REJECTED / rework audit log recorded with rework reason');
  assert(Boolean(resubmitLog), 'TEST 9.6: RESOLUTION_RESUBMITTED audit log recorded for Attempt #2');

  // --- Step 10: Dynamic Statistics Verification ---
  console.log('\n--- Step 10: Dynamic Verification Statistics Tests ---');
  const dynamicStats = await grievanceService.getVerificationStats(roadsAdmin);
  assert(typeof dynamicStats.pendingCount === 'number', 'TEST 10.1: Dynamic stats pendingCount returned');
  assert(typeof dynamicStats.verifiedCount === 'number', 'TEST 10.2: Dynamic stats verifiedCount returned');
  assert(typeof dynamicStats.closedCount === 'number', 'TEST 10.3: Dynamic stats closedCount returned');
  assert(dynamicStats.closedCount >= 1, 'TEST 10.4: Dynamic stats reflects newly closed c1');

  // --- Step 11: Anti-Self-Approval & RBAC Hardening ---
  console.log('\n--- Step 11: Anti-Self-Approval & RBAC Hardening ---');
  // Citizen cannot verify
  try {
    await grievanceService.verifyResolution(c3.id, citizen, { approved: true });
    assert(false, 'TEST 11.1: Citizen should not verify resolution');
  } catch (err) {
    assert(err.message.includes('Access Denied'), 'TEST 11.1: Correctly blocked citizen from verifying resolution');
  }

  // Submitting Officer cannot verify
  try {
    await grievanceService.verifyResolution(c3.id, roadsOfficer, { approved: true });
    assert(false, 'TEST 11.2: Officer should not verify resolution');
  } catch (err) {
    assert(err.message.includes('Access Denied'), 'TEST 11.2: Correctly blocked officer from self-verification');
  }

  // Cross-department admin cannot verify
  try {
    await grievanceService.verifyResolution(c3.id, sanitationAdmin, { approved: true });
    assert(false, 'TEST 11.3: Cross-department Admin should not verify resolution');
  } catch (err) {
    assert(err.message.includes('Access Denied'), 'TEST 11.3: Correctly blocked Sanitation Admin from verifying Roads resolution');
  }

  console.log('\n================================================================');
  console.log(`CENTRALIZED VERIFICATION TEST SUMMARY: ${passed} PASSED, ${failed} FAILED`);
  console.log('================================================================\n');

  if (failed > 0) {
    process.exit(1);
  }
}

runCentralizedVerificationTests().catch((err) => {
  console.error('Unhandled test runner error:', err);
  process.exit(1);
});
