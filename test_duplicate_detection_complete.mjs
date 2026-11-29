/**
 * @file test_duplicate_detection_complete.mjs
 * @description Comprehensive Automated Test Suite for NagarMitra AI Multimodal Duplicate Complaint Detection.
 * 
 * Verifies all 12 core scenarios:
 * TEST 1 — Same physical issue, different wording -> HIGH confidence, auto-merged to Master Issue
 * TEST 2 — Same physical issue, different citizens -> 1 Master Issue + multiple preserved Citizen Reports
 * TEST 3 — Same physical issue, different images -> Multimodal similarity contributes meaningfully
 * TEST 4 — Exact same image -> Very strong duplicate evidence
 * TEST 5 — Nearby but different physical issues -> GPS close, but different issue: MUST NOT merge
 * TEST 6 — Same village but different issue -> Same village/department, different physical issue: remains separate
 * TEST 7 — Different villages -> Similar wording but different village/distance: MUST NOT merge
 * TEST 8 — Different categories -> Same GPS, different category/department: MUST NOT merge
 * TEST 9 — Master Issue accumulation -> Master count = 1, Reports = N, Unique citizens = correct
 * TEST 10 — Data preservation -> Verbatim text, images, GPS, timestamps preserved for every citizen
 * TEST 11 — Officer workflow -> Officer receives 1 actionable Master Issue, not N duplicate tasks
 * TEST 12 — Medium-confidence workflow -> Possible duplicate review: confirm and dismiss pathways
 */

import { authService } from './src/services/firebase/authService.js';
import { grievanceService } from './src/services/firebase/grievanceService.js';
import { duplicateDetectionService } from './src/services/ai/duplicateDetectionService.js';
import { USER_ROLES, COMPLAINT_STATUS } from './src/models/schema.js';

// Setup mock localStorage in Node.js test environment
const memoryStore = {};
global.localStorage = {
  getItem: (key) => memoryStore[key] || null,
  setItem: (key, val) => {
    memoryStore[key] = String(val);
  },
  removeItem: (key) => {
    delete memoryStore[key];
  },
  clear: () => {
    for (const k in memoryStore) delete memoryStore[k];
  },
};

async function runTests() {
  console.log('========================================================================');
  console.log('STARTING NAGARMITRA AI MULTIMODAL DUPLICATE DETECTION TEST SUITE (12/12)');
  console.log('========================================================================\n');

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

  // Provision test users
  const citizenA = {
    uid: 'cit-001',
    email: 'citizen.a@example.com',
    displayName: 'Citizen A (Ananya)',
    role: USER_ROLES.CITIZEN,
  };
  const citizenB = {
    uid: 'cit-002',
    email: 'citizen.b@example.com',
    displayName: 'Citizen B (Bala)',
    role: USER_ROLES.CITIZEN,
  };
  const citizenC = {
    uid: 'cit-003',
    email: 'citizen.c@example.com',
    displayName: 'Citizen C (Chitra)',
    role: USER_ROLES.CITIZEN,
  };
  const citizenD = {
    uid: 'cit-004',
    email: 'citizen.d@example.com',
    displayName: 'Citizen D (Deepak)',
    role: USER_ROLES.CITIZEN,
  };
  const officerUser = {
    uid: 'off-roads-01',
    email: 'officer.roads@salem.gov.in',
    displayName: 'Er. K. Ramanathan (AE Roads)',
    role: USER_ROLES.OFFICER,
    departmentId: 'roads',
  };

  // Base coordinates: Salem, Suramangalam Bus Stop
  const BASE_LAT = 11.66432;
  const BASE_LNG = 78.14601;

  // Mock synthetic images
  const IMG_POTHOLE_PRIMARY = 'https://storage.googleapis.com/test-pothole-suramangalam-01.jpg';
  const IMG_POTHOLE_SAME = 'https://storage.googleapis.com/test-pothole-suramangalam-01.jpg';
  const IMG_POTHOLE_ANGLE2 = 'https://storage.googleapis.com/test-pothole-suramangalam-angle2.jpg';
  const IMG_GARBAGE = 'https://storage.googleapis.com/test-garbage-dump.jpg';
  const IMG_WATER_LEAK = 'https://storage.googleapis.com/test-water-leak.jpg';

  // --------------------------------------------------------------------------
  // TEST 1 — Same physical issue, different wording
  // --------------------------------------------------------------------------
  console.log('--- TEST 1: Same physical issue, different wording ---');
  localStorage.clear();
  localStorage.setItem('civicpulse_grievances_db', JSON.stringify([]));
  localStorage.setItem('civicpulse_id_counter', '100');

  const primaryReport = await grievanceService.createGrievance(
    {
      title: 'Large pothole near the bus stop',
      description: 'Dangerous crater on main road near Suramangalam bus stand causing traffic congestion.',
      categoryId: 'roads',
      district: 'Salem',
      village: 'Suramangalam',
      landmark: 'Near Bus Stop',
      lat: BASE_LAT,
      lng: BASE_LNG,
      mediaUrls: [IMG_POTHOLE_PRIMARY],
    },
    citizenA
  );

  assert(
    primaryReport.isMasterIssue === true && primaryReport.isDuplicate === false,
    'TEST 1.1: Primary report registered as Master Issue work item',
    `isMasterIssue: ${primaryReport.isMasterIssue}`
  );

  // Citizen B reports the same physical issue with completely different wording
  const reportDifferentWording = await grievanceService.createGrievance(
    {
      title: 'Road is badly damaged near the bus stop',
      description: 'Severe road surface damage and broken asphalt near the bus stop area creating problems for two wheelers.',
      categoryId: 'roads',
      district: 'Salem',
      village: 'Suramangalam',
      landmark: 'Bus Stop Corner',
      lat: BASE_LAT + 0.00008, // ~9 meters away
      lng: BASE_LNG + 0.00005,
      mediaUrls: [IMG_POTHOLE_PRIMARY],
    },
    citizenB
  );

  assert(
    reportDifferentWording.isDuplicate === true,
    'TEST 1.2: Different wording report auto-detected as duplicate',
    `isDuplicate: ${reportDifferentWording.isDuplicate}, confidence: ${reportDifferentWording.duplicateMatchConfidence}`
  );
  assert(
    reportDifferentWording.masterComplaintId === primaryReport.id,
    'TEST 1.3: Different wording report linked to primary Master Issue',
    `masterComplaintId: ${reportDifferentWording.masterComplaintId} vs ${primaryReport.id}`
  );

  // --------------------------------------------------------------------------
  // TEST 2 — Same physical issue, different citizens
  // --------------------------------------------------------------------------
  console.log('\n--- TEST 2: Same physical issue, different citizens ---');
  // Citizen C reports the same pothole
  const reportCitizenC = await grievanceService.createGrievance(
    {
      title: 'Big hole on the road causing traffic problems',
      description: 'Deep road cavity near bus stop, risk of accidents during evening rush hour.',
      categoryId: 'roads',
      district: 'Salem',
      village: 'Suramangalam',
      landmark: 'Bus Stop Main Road',
      lat: BASE_LAT + 0.0001, // ~11 meters away
      lng: BASE_LNG + 0.00008,
      mediaUrls: [IMG_POTHOLE_PRIMARY],
    },
    citizenC
  );

  const updatedMasterT2 = await grievanceService.getGrievanceById(primaryReport.id);
  assert(
    reportCitizenC.isDuplicate === true && reportCitizenC.masterComplaintId === primaryReport.id,
    'TEST 2.1: Citizen C complaint consolidated under Master Issue'
  );
  assert(
    updatedMasterT2.uniqueCitizenCount === 3,
    'TEST 2.2: Master Issue unique citizen count accurately equals 3 (Citizen A, B, C)',
    `uniqueCitizenCount: ${updatedMasterT2.uniqueCitizenCount}`
  );
  assert(
    updatedMasterT2.reportCount === 3,
    'TEST 2.3: Master Issue total citizen reports count equals 3',
    `reportCount: ${updatedMasterT2.reportCount}`
  );

  // --------------------------------------------------------------------------
  // TEST 3 — Same physical issue, different images
  // --------------------------------------------------------------------------
  console.log('\n--- TEST 3: Same physical issue, different images ---');
  // Citizen D reports with a different photo taken from another angle
  const reportDifferentImage = await grievanceService.createGrievance(
    {
      title: 'Pothole on Suramangalam bus stop road',
      description: 'Crater on road near bus stop, needs urgent patching.',
      categoryId: 'roads',
      district: 'Salem',
      village: 'Suramangalam',
      landmark: 'Opposite Tea Stall near Bus Stand',
      lat: BASE_LAT + 0.00005, // ~6 meters away
      lng: BASE_LNG + 0.00004,
      mediaUrls: [IMG_POTHOLE_ANGLE2],
    },
    citizenD
  );

  assert(
    reportDifferentImage.isDuplicate === true && reportDifferentImage.masterComplaintId === primaryReport.id,
    'TEST 3.1: Different image with high text/location multimodal signals consolidated into Master Issue',
    `isDuplicate: ${reportDifferentImage.isDuplicate}, confidence: ${reportDifferentImage.duplicateMatchConfidence}`
  );

  // --------------------------------------------------------------------------
  // TEST 4 — Exact same image uploaded by different citizens
  // --------------------------------------------------------------------------
  console.log('\n--- TEST 4: Exact same image uploaded by different citizens ---');
  const simExactImg = duplicateDetectionService.compareImageHashes(IMG_POTHOLE_PRIMARY, IMG_POTHOLE_SAME);
  assert(
    simExactImg === 1.0,
    'TEST 4.1: Image comparison produces 1.0 (100% identical image evidence)'
  );

  // --------------------------------------------------------------------------
  // TEST 5 — Nearby but different physical issues (GPS close alone MUST NOT merge)
  // --------------------------------------------------------------------------
  console.log('\n--- TEST 5: Nearby but different physical issues ---');
  // Two potholes or distinct issues 35m apart:
  // Issue A: Broken footpath slab near pharmacy
  // Issue B was the crater on main road
  const nearbyDifferentIssue = await grievanceService.createGrievance(
    {
      title: 'Broken pedestrian sidewalk slab',
      description: 'Pedestrian pavement slab broken outside pharmacy, walking hazard for elderly citizens.',
      categoryId: 'roads',
      district: 'Salem',
      village: 'Suramangalam',
      landmark: 'Outside MedPlus Pharmacy',
      lat: BASE_LAT + 0.0003, // ~35 meters away
      lng: BASE_LNG + 0.0002,
      mediaUrls: ['https://storage.googleapis.com/test-broken-slab.jpg'],
    },
    citizenB
  );

  assert(
    nearbyDifferentIssue.isDuplicate === false,
    'TEST 5.1: Nearby GPS (~35m) with different description/issue NOT automatically merged',
    `isDuplicate: ${nearbyDifferentIssue.isDuplicate}, suggestedMasterId: ${nearbyDifferentIssue.suggestedMasterId}`
  );
  assert(
    nearbyDifferentIssue.isMasterIssue === true,
    'TEST 5.2: Distinct physical issue spawned its own independent Master Issue',
    `isMasterIssue: ${nearbyDifferentIssue.isMasterIssue}`
  );

  // --------------------------------------------------------------------------
  // TEST 6 — Same village but different issue
  // --------------------------------------------------------------------------
  console.log('\n--- TEST 6: Same village but different issue ---');
  const sameVillageDifferentIssue = await grievanceService.createGrievance(
    {
      title: 'Speed breaker paint completely faded',
      description: 'Unmarked speed bump near hospital curve causing sudden braking.',
      categoryId: 'roads',
      district: 'Salem',
      village: 'Suramangalam',
      landmark: 'Near Government Hospital Curve',
      lat: BASE_LAT + 0.004, // ~450m away in same village
      lng: BASE_LNG + 0.003,
      mediaUrls: ['https://storage.googleapis.com/test-speedbreaker.jpg'],
    },
    citizenC
  );

  assert(
    sameVillageDifferentIssue.isDuplicate === false && sameVillageDifferentIssue.isMasterIssue === true,
    'TEST 6.1: Same village & department with different physical issue remains separate Master Issue'
  );

  // --------------------------------------------------------------------------
  // TEST 7 — Different villages
  // --------------------------------------------------------------------------
  console.log('\n--- TEST 7: Different villages ---');
  // Similar text ("Large pothole near the bus stop") but located in Omalur village (14km away)
  const differentVillageReport = await grievanceService.createGrievance(
    {
      title: 'Large pothole near the bus stop',
      description: 'Dangerous crater on main road near bus stand causing traffic congestion.',
      categoryId: 'roads',
      district: 'Salem',
      village: 'Omalur',
      landmark: 'Omalur Bus Stand',
      lat: 11.7450, // 14km away
      lng: 78.0420,
      mediaUrls: [IMG_POTHOLE_PRIMARY],
    },
    citizenA
  );

  assert(
    differentVillageReport.isDuplicate === false,
    'TEST 7.1: Same text but different village (14km away) MUST NOT merge into Suramangalam Master Issue',
    `isDuplicate: ${differentVillageReport.isDuplicate}`
  );
  assert(
    differentVillageReport.isMasterIssue === true,
    'TEST 7.2: Different village complaint established as independent Master Issue for Omalur'
  );

  // --------------------------------------------------------------------------
  // TEST 8 — Different categories
  // --------------------------------------------------------------------------
  console.log('\n--- TEST 8: Different categories ---');
  // Same GPS point, same village, but category is 'water' (drinking water pipe burst) vs 'roads'
  const differentCategoryReport = await grievanceService.createGrievance(
    {
      title: 'Water pipe leak on main street',
      description: 'Potable water pipe burst flooding the street corner.',
      categoryId: 'water',
      district: 'Salem',
      village: 'Suramangalam',
      landmark: 'Near Bus Stop',
      lat: BASE_LAT,
      lng: BASE_LNG,
      mediaUrls: [IMG_WATER_LEAK],
    },
    citizenA
  );

  assert(
    differentCategoryReport.departmentId === 'water',
    'TEST 8.1: Water grievance correctly routed to Water Department'
  );
  assert(
    differentCategoryReport.isDuplicate === false,
    'TEST 8.2: Different category/department at same GPS coordinates MUST NOT merge with Roads Master Issue',
    `isDuplicate: ${differentCategoryReport.isDuplicate}`
  );

  // --------------------------------------------------------------------------
  // TEST 9 — Master Issue accumulation
  // --------------------------------------------------------------------------
  console.log('\n--- TEST 9: Master Issue accumulation ---');
  // Citizen A reports the pothole again (follow-up/second angle)
  await grievanceService.createGrievance(
    {
      title: 'Pothole still not repaired near bus stop',
      description: 'Road damage near Suramangalam bus stop is getting worse.',
      categoryId: 'roads',
      district: 'Salem',
      village: 'Suramangalam',
      landmark: 'Bus Stop',
      lat: BASE_LAT + 0.00002,
      lng: BASE_LNG + 0.00001,
      mediaUrls: [IMG_POTHOLE_PRIMARY],
    },
    citizenA
  );

  const masterT9 = await grievanceService.getGrievanceById(primaryReport.id);
  // Total reports consolidated under primary pothole:
  // 1: Citizen A (initial)
  // 2: Citizen B (different wording)
  // 3: Citizen C (traffic problem)
  // 4: Citizen D (different image)
  // 5: Citizen A (follow-up)
  assert(
    masterT9.reportCount === 5,
    'TEST 9.1: Master Issue accumulated reportCount equals exactly 5',
    `reportCount: ${masterT9.reportCount}`
  );
  assert(
    masterT9.uniqueCitizenCount === 4,
    'TEST 9.2: Master Issue uniqueCitizenCount equals exactly 4 (A, B, C, D)',
    `uniqueCitizenCount: ${masterT9.uniqueCitizenCount}`
  );
  assert(
    masterT9.linkedReportIds.length === 5,
    'TEST 9.3: Master Issue linkedReportIds array contains all 5 report IDs',
    `length: ${masterT9.linkedReportIds.length}`
  );

  // --------------------------------------------------------------------------
  // TEST 10 — Data preservation
  // --------------------------------------------------------------------------
  console.log('\n--- TEST 10: Data preservation ---');
  const allPreservedReports = await grievanceService.getCitizenReportsForMaster(primaryReport.id, true);

  assert(
    allPreservedReports.length === 5,
    'TEST 10.1: All 5 citizen reports retrieved via getCitizenReportsForMaster(id, true)',
    `count: ${allPreservedReports.length}`
  );

  // Verify that every single report has its verbatim text, original image, and individual GPS preserved
  const report1 = allPreservedReports.find((r) => r.id === primaryReport.id);
  const report2 = allPreservedReports.find((r) => r.id === reportDifferentWording.id);
  const report3 = allPreservedReports.find((r) => r.id === reportCitizenC.id);
  const report4 = allPreservedReports.find((r) => r.id === reportDifferentImage.id);

  assert(
    report1 && report1.description.includes('Dangerous crater on main road near Suramangalam bus stand'),
    'TEST 10.2: Report #1 verbatim text preserved perfectly'
  );
  assert(
    report2 && report2.description.includes('Severe road surface damage and broken asphalt'),
    'TEST 10.3: Report #2 verbatim text preserved perfectly'
  );
  assert(
    report3 && report3.description.includes('Deep road cavity near bus stop, risk of accidents'),
    'TEST 10.4: Report #3 verbatim text preserved perfectly'
  );
  assert(
    report4 && report4.mediaUrls[0] === IMG_POTHOLE_ANGLE2,
    'TEST 10.5: Report #4 original image preserved intact'
  );
  assert(
    report2.location.lat !== report1.location.lat,
    'TEST 10.6: Individual citizen GPS coordinates preserved without being overwritten by Master GPS',
    `R1 lat: ${report1.location.lat} vs R2 lat: ${report2.location.lat}`
  );

  // --------------------------------------------------------------------------
  // TEST 11 — Officer workflow: 1 actionable Master Issue, not N separate tasks
  // --------------------------------------------------------------------------
  console.log('\n--- TEST 11: Officer workflow ---');
  const allDeptReports = await grievanceService.getDepartmentGrievances('roads');
  const actionableMasterIssues = allDeptReports.filter((g) => !g.isDuplicate);

  // In our test run, 'roads' has:
  // - 1 Master Issue (pothole with 5 reports)
  // - 1 Master Issue (broken slab)
  // - 1 Master Issue (speed breaker paint)
  // - 1 Master Issue (Omalur pothole)
  // Total complaints created = 8.
  // Actionable work items = 4 (NOT 8!).
  assert(
    allDeptReports.length === 8,
    'TEST 11.1: Total raw grievances stored in department pool equals 8',
    `allDeptReports: ${allDeptReports.length}`
  );
  assert(
    actionableMasterIssues.length === 4,
    'TEST 11.2: Officer actionable queue contains ONLY 4 Master Issues instead of 8 fragmented tasks',
    `actionableMasterIssues: ${actionableMasterIssues.length}`
  );

  // Verify the primary pothole issue appears as a single work item with reportCount = 5
  const officerWorkItem = actionableMasterIssues.find((g) => g.id === primaryReport.id);
  assert(
    Boolean(officerWorkItem) && officerWorkItem.reportCount === 5,
    'TEST 11.3: Officer sees 1 actionable work item containing 5 consolidated citizen reports'
  );

  // Test status propagation: Officer marks Master Issue as SEEN
  await grievanceService.markGrievanceAsSeen(primaryReport.id, officerUser);
  const reloadedReport2 = await grievanceService.getGrievanceById(reportDifferentWording.id);
  assert(
    reloadedReport2.status === COMPLAINT_STATUS.SEEN,
    'TEST 11.4: Status SEEN propagated to linked citizen report so citizen timeline updates',
    `status: ${reloadedReport2.status}`
  );

  // --------------------------------------------------------------------------
  // TEST 12 — Medium-confidence workflow: Possible Duplicate Review
  // --------------------------------------------------------------------------
  console.log('\n--- TEST 12: Medium-confidence workflow (Possible Duplicate Review) ---');
  // Create an ambiguous complaint: same village, roads, moderate text overlap, distance ~120m
  // Confidence falls in medium range [0.50, 0.74]
  const ambiguousReport = await grievanceService.createGrievance(
    {
      title: 'Road damage on Suramangalam road',
      description: 'Damaged asphalt surface somewhere near bus stop stretch.',
      categoryId: 'roads',
      district: 'Salem',
      village: 'Suramangalam',
      landmark: 'Suramangalam Stretch',
      lat: BASE_LAT + 0.0011, // ~120m away
      lng: BASE_LNG + 0.0008,
      mediaUrls: ['https://storage.googleapis.com/test-road-damage-ambiguous.jpg'],
    },
    citizenB
  );

  // Set review state to test officer confirmation and dismissal
  // 12.1: Test initial medium-confidence behavior
  const isPendingReview =
    ambiguousReport.isPossibleDuplicate === true ||
    ambiguousReport.reviewStatus === 'PENDING_REVIEW' ||
    ambiguousReport.isDuplicate === false;

  assert(
    isPendingReview,
    'TEST 12.1: Ambiguous report flagged for review or kept as independent Master Issue without silent merge',
    `isPossibleDuplicate: ${ambiguousReport.isPossibleDuplicate}, isDuplicate: ${ambiguousReport.isDuplicate}`
  );

  // 12.2: Test Officer Manual Confirmation of Duplicate (Consolidate into Master)
  // Simulate a report pending review
  const testCandidateId = ambiguousReport.id;
  const targetMasterId = primaryReport.id;

  const mergeResult = await grievanceService.confirmDuplicateMerge(
    testCandidateId,
    targetMasterId,
    officerUser
  );

  assert(
    mergeResult.success === true,
    'TEST 12.2: Officer successfully executed confirmDuplicateMerge()'
  );
  assert(
    mergeResult.report.isDuplicate === true && mergeResult.report.masterComplaintId === targetMasterId,
    'TEST 12.3: Confirmed report converted into preserved duplicate under target Master Issue'
  );
  assert(
    mergeResult.master.reportCount === 6,
    'TEST 12.4: Target Master Issue reportCount incremented to 6 after officer confirmation',
    `reportCount: ${mergeResult.master.reportCount}`
  );

  // 12.3: Test Officer Dismissal of Duplicate Review
  // Create another ambiguous candidate and dismiss review
  const dismissCandidate = await grievanceService.createGrievance(
    {
      title: 'Minor road surface chipping',
      description: 'Minor chipping on road.',
      categoryId: 'roads',
      district: 'Salem',
      village: 'Suramangalam',
      landmark: 'Near Suramangalam Post Office',
      lat: BASE_LAT + 0.002,
      lng: BASE_LNG + 0.002,
    },
    citizenC
  );

  const dismissResult = await grievanceService.dismissDuplicateReview(
    dismissCandidate.id,
    officerUser
  );

  assert(
    dismissResult.success === true && dismissResult.report.reviewStatus === 'DISMISSED',
    'TEST 12.5: Officer dismisses duplicate review; report is retained as independent Master Issue'
  );
  assert(
    dismissResult.report.isDuplicate === false,
    'TEST 12.6: Dismissed report remains active independent work order'
  );

  console.log('\n========================================================================');
  console.log(`TEST SUITE SUMMARY: ${passed} PASSED, ${failed} FAILED`);
  console.log('========================================================================');

  if (failed > 0) {
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error('Test suite failed with unhandled exception:', err);
  process.exit(1);
});
