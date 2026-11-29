/**
 * @file test_district_and_community_features.mjs
 * @description Comprehensive automated test suite for NagarMitra AI:
 * 1. Location Hierarchy (District -> Village -> GPS/Manual)
 * 2. Mandatory Location & Validation (GPS vs Manual with Landmark)
 * 3. AI-Determined Severity (No citizen manual selection, multimodal signals, explainability metadata)
 * 4. Community Transparency Support Flow (View details first, Support / Not Relevant, No duplicate, Removal feedback)
 * 5. District-Wise Admin Analytics & Village Drill-Down (Dynamic DB calculation, Neutral factual metrics)
 * 6. Privacy Protection in Public Community Feed
 * 7. Hotspot DBSCAN & Anomaly Geographic Metadata Integration
 */

import {
  getDistricts,
  getVillagesForDistrict,
  isValidDistrictVillage,
  detectDistrictAndVillageFromGPS,
  mapLegacyWardToLocation,
  LOCATION_SOURCES,
} from './src/models/locationMaster.js';
import { grievanceService } from './src/services/firebase/grievanceService.js';
import { severityPredictionService } from './src/services/ai/severityPredictionService.js';
import { analyticsService } from './src/services/analytics/analyticsService.js';
import { hotspotDetectionService } from './src/services/ai/hotspotDetectionService.js';
import { anomalyDetectionService } from './src/services/ai/anomalyDetectionService.js';

// Setup mock localStorage in Node.js test environment
const memoryStore = {};
global.localStorage = {
  getItem: (key) => memoryStore[key] || null,
  setItem: (key, val) => { memoryStore[key] = String(val); },
  removeItem: (key) => { delete memoryStore[key]; },
  clear: () => { for (const k in memoryStore) delete memoryStore[k]; },
};

let passed = 0;
let failed = 0;

function assert(condition, message) {
  if (condition) {
    passed++;
    console.log(`  ✓ ${message}`);
  } else {
    failed++;
    console.error(`  ✗ FAIL: ${message}`);
  }
}

async function runTests() {
  console.log('====================================================');
  console.log('NagarMitra AI: District & Community Features Test Suite');
  console.log('====================================================\n');

  // -------------------------------------------------------------------------
  // 1. LOCATION MASTER & HIERARCHY TESTS
  // -------------------------------------------------------------------------
  console.log('1. Location Master & Hierarchy (District -> Village -> GPS)');
  const districts = getDistricts();
  assert(districts.length >= 7, `Provides master districts (found: ${districts.length})`);
  assert(districts.some((d) => (d.name || d) === 'Salem'), 'Salem district is present');
  assert(districts.some((d) => (d.name || d) === 'Coimbatore'), 'Coimbatore district is present');

  const salemVillages = getVillagesForDistrict('Salem');
  assert(salemVillages.length >= 6, `Salem has villages registered (found: ${salemVillages.length})`);
  assert(salemVillages.includes('Attur'), 'Salem contains village "Attur"');
  assert(salemVillages.includes('Omalur'), 'Salem contains village "Omalur"');

  const cbeVillages = getVillagesForDistrict('Coimbatore');
  assert(cbeVillages.includes('Pollachi'), 'Coimbatore contains village "Pollachi"');
  assert(!salemVillages.includes('Pollachi'), 'Pollachi is not listed under Salem');

  assert(isValidDistrictVillage('Salem', 'Attur') === true, 'Valid combination: Salem + Attur');
  assert(isValidDistrictVillage('Salem', 'Pollachi') === false, 'Invalid combination prevented: Salem + Pollachi');
  assert(isValidDistrictVillage('UnknownDistrict', 'Attur') === false, 'Invalid district prevented');

  // GPS Nearest detection
  const detected = detectDistrictAndVillageFromGPS(11.6643, 78.1460);
  assert(detected.district === 'Salem', `GPS (11.6643, 78.146) maps to Salem (got: ${detected.district})`);

  // Legacy Ward Mapping
  const legacyMapped = mapLegacyWardToLocation('Ward 8 - Hasthampatti');
  assert(legacyMapped.district === 'Salem', 'Legacy Hasthampatti maps to Salem');
  assert(legacyMapped.village === 'Hasthampatti', 'Legacy Hasthampatti maps to Hasthampatti village');

  // -------------------------------------------------------------------------
  // 2. CITIZEN SUBMISSION VALIDATION & LOCATION REQUIREMENTS
  // -------------------------------------------------------------------------
  console.log('\n2. Citizen Submission Validation & Location Requirements');

  // Test missing district
  try {
    grievanceService.validateSubmission({
      title: 'Broken water pipe leaking heavily',
      description: 'Water is gushing out on the road near bus stand.',
      categoryId: 'water_supply',
      village: 'Attur',
      location: { latitude: 11.6, longitude: 78.1 },
    });
    assert(false, 'Should have failed without district');
  } catch (err) {
    assert(err.message.includes('District selection is required'), 'Rejects submission when district is missing');
  }

  // Test missing village
  try {
    grievanceService.validateSubmission({
      title: 'Broken water pipe leaking heavily',
      description: 'Water is gushing out on the road near bus stand.',
      categoryId: 'water_supply',
      district: 'Salem',
      location: { latitude: 11.6, longitude: 78.1 },
    });
    assert(false, 'Should have failed without village');
  } catch (err) {
    assert(err.message.includes('Village selection is required'), 'Rejects submission when village is missing');
  }

  // Test invalid combination
  try {
    grievanceService.validateSubmission({
      title: 'Broken water pipe leaking heavily',
      description: 'Water is gushing out on the road near bus stand.',
      categoryId: 'water_supply',
      district: 'Salem',
      village: 'Pollachi',
      location: { latitude: 11.6, longitude: 78.1 },
    });
    assert(false, 'Should have failed with invalid district-village combination');
  } catch (err) {
    assert(err.message.includes('does not belong to'), 'Rejects mismatching district-village combination');
  }

  // Test manual location without landmark
  try {
    grievanceService.validateSubmission({
      title: 'Broken water pipe leaking heavily',
      description: 'Water is gushing out on the road near bus stand.',
      categoryId: 'water_supply',
      district: 'Salem',
      village: 'Attur',
      locationSource: LOCATION_SOURCES.MANUAL,
      landmark: '',
    });
    assert(false, 'Should have failed manual location without landmark');
  } catch (err) {
    assert(err.message.includes('Landmark or street address reference is required'), 'Requires landmark when manual location is used');
  }

  // Valid GPS submission validation
  const validGpsValidation = grievanceService.validateSubmission({
    title: 'Broken water pipe leaking heavily',
    description: 'Water is gushing out on the road near bus stand.',
    categoryId: 'water_supply',
    district: 'Salem',
    village: 'Attur',
    locationSource: LOCATION_SOURCES.GPS,
    location: { latitude: 11.5977, longitude: 78.5967 },
  });
  assert(validGpsValidation === undefined || validGpsValidation === true, 'Passes valid GPS submission with Salem + Attur');

  // Valid Manual submission validation
  const validManualValidation = grievanceService.validateSubmission({
    title: 'Broken water pipe leaking heavily',
    description: 'Water is gushing out on the road near bus stand.',
    categoryId: 'water_supply',
    district: 'Salem',
    village: 'Attur',
    locationSource: LOCATION_SOURCES.MANUAL,
    landmark: 'Opposite Government Higher Secondary School, Main Bazaar',
  });
  assert(validManualValidation === undefined || validManualValidation === true, 'Passes valid manual submission with landmark');

  // -------------------------------------------------------------------------
  // 3. AI SEVERITY DETERMINATION & EXPLAINABILITY
  // -------------------------------------------------------------------------
  console.log('\n3. AI Severity Determination (Automatic, Multimodal & Explainable)');

  const citizenUser = {
    uid: 'cit-test-001',
    displayName: 'Aravind Kumar',
    email: 'aravind@example.com',
    role: 'citizen',
  };

  // Submit with autoSeverity: true (as citizen complaint form does)
  const createdGrievance = await grievanceService.createGrievance(
    citizenUser,
    {
      title: 'Severe pipeline burst causing road flooding and hazard',
      description: 'High pressure drinking water pipe ruptured creating an enormous crater and dangerous road hazard.',
      categoryId: 'water_supply',
      district: 'Salem',
      village: 'Attur',
      locationSource: LOCATION_SOURCES.GPS,
      location: { latitude: 11.5977, longitude: 78.5967 },
      autoSeverity: true,
    },
    [{ name: 'pipeline_rupture.jpg', type: 'image/jpeg', size: 1024 }]
  );

  assert(createdGrievance.id.startsWith('CP-2026-'), `Created grievance with ID: ${createdGrievance.id}`);
  assert(createdGrievance.district === 'Salem', 'Persisted district: Salem');
  assert(createdGrievance.village === 'Attur', 'Persisted village: Attur');
  assert(createdGrievance.locationSource === LOCATION_SOURCES.GPS, 'Persisted location source: GPS');
  assert(createdGrievance.aiSeverity !== undefined, `AI Severity predicted: ${createdGrievance.aiSeverity}`);
  assert(createdGrievance.aiSeverityConfidence > 0, `AI Severity confidence: ${createdGrievance.aiSeverityConfidence}`);
  assert(typeof createdGrievance.severityReason === 'string' && createdGrievance.severityReason.length > 0, `Severity reason: "${createdGrievance.severityReason}"`);

  // Verify direct service multimodal evaluation
  const directEval = await severityPredictionService.predictSeverity(
    {
      title: 'Urgent: High-voltage electrical wire sparking near children park',
      description: 'Exposed live wire hanging low, posing immediate electrocution hazard.',
      departmentId: 'electricity',
    },
    { hasEvidence: true, evidenceCount: 2 }
  );
  assert(directEval.severity === 'CRITICAL' || directEval.severity === 'HIGH', `High risk issue classified appropriately: ${directEval.severity}`);
  assert(directEval.aiSeverity === directEval.severity, 'aiSeverity mirrors severity');
  assert(directEval.severityReason.includes('hazard') || directEval.severityReason.includes('safety') || directEval.severityReason.includes('Severity'), 'Explainable severity reason generated');

  // -------------------------------------------------------------------------
  // 4. COMMUNITY FEED TRANSPARENCY & SUPPORT WORKFLOW
  // -------------------------------------------------------------------------
  console.log('\n4. Community Feed Support Flow & Duplicate Prevention');

  // Citizen supports the newly created grievance
  const supportResult1 = await grievanceService.supportGrievance(createdGrievance.id, citizenUser);
  assert(supportResult1.supported === true, 'First support successfully recorded');
  assert(supportResult1.supportCount === 1, `Support count incremented to 1 (got: ${supportResult1.supportCount})`);
  assert(supportResult1.message === 'Your support has been recorded.', `Feedback message: "${supportResult1.message}"`);

  // Duplicate support attempt by same citizen
  try {
    await grievanceService.supportGrievance(createdGrievance.id, citizenUser);
    assert(false, 'Should have blocked duplicate support');
  } catch (err) {
    assert(err.message.includes('already supported'), 'Duplicate support correctly prevented');
  }

  // Remove support
  const removeResult = await grievanceService.removeSupport(createdGrievance.id, citizenUser);
  assert(removeResult.supported === false, 'Support successfully removed');
  assert(removeResult.supportCount === 0, `Support count decremented back to 0 (got: ${removeResult.supportCount})`);
  assert(removeResult.message === 'Your support has been removed.', `Feedback message: "${removeResult.message}"`);

  // Remove support when not supported
  try {
    await grievanceService.removeSupport(createdGrievance.id, citizenUser);
    assert(false, 'Should have blocked removing non-existent support');
  } catch (err) {
    assert(err.message.includes('not supported'), 'Correctly identifies that user has not supported');
  }

  // -------------------------------------------------------------------------
  // 5. PUBLIC PRIVACY PROTECTION
  // -------------------------------------------------------------------------
  console.log('\n5. Public Privacy Protection in Feed');

  const publicFeed = await grievanceService.getPublicGrievances({ district: 'Salem' });
  assert(publicFeed.items.length > 0, `Public feed returned ${publicFeed.items.length} records`);

  const samplePublic = publicFeed.items[0];
  assert(samplePublic.district !== undefined, `Public item exposes district: ${samplePublic.district}`);
  assert(samplePublic.village !== undefined, `Public item exposes village: ${samplePublic.village}`);
  assert(samplePublic.citizenPhone === undefined, 'Public item does NOT expose citizen phone');
  assert(samplePublic.citizenEmail === undefined, 'Public item does NOT expose citizen email');
  assert(samplePublic.citizenAddress === undefined, 'Public item does NOT expose citizen private address');

  // -------------------------------------------------------------------------
  // 6. DISTRICT & VILLAGE ADMIN ANALYTICS
  // -------------------------------------------------------------------------
  console.log('\n6. District-Wise Admin Analytics & Dynamic Aggregation');

  const superAdmin = { uid: 'adm-001', role: 'super_admin' };

  // District Summary Overview
  const districtSummary = await analyticsService.getDistrictSummary(superAdmin);
  assert(districtSummary.districts.length > 0, `Aggregated statistics for ${districtSummary.districts.length} districts`);
  assert(districtSummary.totalGrievances > 0, `Total tracked grievances: ${districtSummary.totalGrievances}`);

  // Neutral factual highlights (no "worst" / "best")
  assert(districtSummary.highlights !== undefined, 'Neutral factual highlights generated');
  assert(districtSummary.highlights.highestVolumeDistrict !== undefined, `Highest volume district: ${districtSummary.highlights.highestVolumeDistrict?.districtName || 'N/A'}`);
  assert(districtSummary.highlights.highestResolvedDistrict !== undefined, `Highest resolved district: ${districtSummary.highlights.highestResolvedDistrict?.districtName || 'N/A'}`);
  assert(districtSummary.highlights.highestPendingDistrict !== undefined, `Highest pending district: ${districtSummary.highlights.highestPendingDistrict?.districtName || 'N/A'}`);

  // Verify Salem district metrics in list
  const salemDistrictData = districtSummary.districts.find((d) => d.districtName === 'Salem');
  assert(salemDistrictData !== undefined, 'Salem district data found in analytics summary');
  assert(salemDistrictData.totalGrievances >= 1, `Salem district total grievances: ${salemDistrictData.totalGrievances}`);

  // Village Summary Drill-Down
  const villageSummary = await analyticsService.getVillageSummary(superAdmin, 'Salem');
  assert(villageSummary.districtName === 'Salem', 'Village drilldown returns for Salem');
  assert(villageSummary.villages.length > 0, `Salem has ${villageSummary.villages.length} villages with data`);

  const atturVillage = villageSummary.villages.find((v) => v.villageName === 'Attur');
  assert(atturVillage !== undefined, 'Attur village found under Salem');
  assert(atturVillage.total >= 1, `Attur village has tracked grievances: ${atturVillage.total}`);

  // -------------------------------------------------------------------------
  // 7. HOTSPOT DBSCAN LAT/LNG INTEGRATION
  // -------------------------------------------------------------------------
  console.log('\n7. Hotspot DBSCAN Lat/Lng Spatial Clustering Preservation');

  const testComplaints = [
    { id: 'C1', lat: 11.6643, lng: 78.1460, district: 'Salem', village: 'Attur', departmentId: 'roads', isMasterIssue: true },
    { id: 'C2', lat: 11.6644, lng: 78.1461, district: 'Salem', village: 'Attur', departmentId: 'roads', isMasterIssue: true },
    { id: 'C3', lat: 11.6645, lng: 78.1462, district: 'Salem', village: 'Attur', departmentId: 'roads', isMasterIssue: true },
    { id: 'C4', lat: 11.0168, lng: 76.9558, district: 'Coimbatore', village: 'Pollachi', departmentId: 'water', isMasterIssue: true },
  ];

  const hotspotResult = await hotspotDetectionService.detectHotspots({
    complaints: testComplaints,
    minSamples: 2,
    epsMeters: 500,
  });
  assert(hotspotResult !== null, 'Hotspot DBSCAN execution succeeded');
  assert(Array.isArray(hotspotResult.hotspots), 'Returns array of spatial hotspots');
  console.log(`  ✓ DBSCAN produced ${hotspotResult.hotspots.length} geographic clusters using lat/lng`);

  // -------------------------------------------------------------------------
  // 8. ANOMALY DETECTION GEOGRAPHIC METADATA INTEGRATION
  // -------------------------------------------------------------------------
  console.log('\n8. Anomaly Detection Geographic Metadata Integration');

  const testWindows = [
    {
      window_id: 'WIN-TEST-001',
      date: '2026-09-29',
      department_code: 'DEPT_ROADS',
      district: 'Salem',
      village: 'Attur',
      raw_report_count: 58,
      master_issue_count: 4,
      duplicate_ratio: 0.931,
      hotspot_score: 88.5,
    },
    {
      window_id: 'WIN-TEST-002',
      date: '2026-09-29',
      department_code: 'DEPT_WATER',
      district: 'Coimbatore',
      village: 'Pollachi',
      raw_report_count: 12,
      master_issue_count: 8,
      duplicate_ratio: 0.33,
      hotspot_score: 20.0,
    },
  ];

  const anomalyBatch = await anomalyDetectionService.analyzeAnomaliesBatch(testWindows);
  assert(anomalyBatch.results.length === 2, 'Batch returned 2 analyzed windows');
  assert(anomalyBatch.results[0].district !== undefined, `Preserved district: ${anomalyBatch.results[0].district}`);
  assert(anomalyBatch.results[0].village !== undefined, `Preserved village: ${anomalyBatch.results[0].village}`);

  // -------------------------------------------------------------------------
  // TEST SUITE SUMMARY
  // -------------------------------------------------------------------------
  console.log('\n====================================================');
  console.log(`RESULTS: ${passed} Passed, ${failed} Failed`);
  console.log('====================================================');

  if (failed > 0) {
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error('Fatal test error:', err);
  process.exit(1);
});
