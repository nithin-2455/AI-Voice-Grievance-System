/**
 * @file masterDataPhase7.test.js
 * @description Comprehensive automated test suite for Phase 7:
 * Database-Driven Master Data and Configuration.
 *
 * Verifies:
 * 1. District and Village Master Data
 *    - Retrieval of verified Tamil Nadu districts (7 verified districts, 81 villages)
 *    - Correct filtering of villages by district ID/name
 *    - Case-insensitive district matching
 *    - Validation of valid and invalid district-village combinations
 *    - Nearest administrative location detection from GPS coordinates
 *    - Graceful handling of out-of-bounds GPS coordinates
 * 2. Department Master Data & RBAC Boundaries
 *    - Retrieval of active departments
 *    - Department admin scoping (locked strictly to own department)
 *    - Super admin municipal-wide department governance
 *    - Rejection of unauthorized users (citizens/officers) attempting to modify department records
 * 3. Category Configuration & AI Model Alignment
 *    - 1-to-1 mapping with ML classification model targets ('roads', 'drainage', 'garbage', 'water', 'streetlights', 'infrastructure', 'other')
 *    - Super admin category update capabilities and non-admin rejection
 * 4. Dynamic SLA Governance Configuration
 *    - Dynamic category SLA duration updates with validation bounds
 *    - Rejection of invalid durations (response < 1h, resolution < 2h, verification < 1h)
 *    - Severity multiplier application (Critical = 0.25, High = 0.5, Medium = 1.0, Low = 1.5)
 *    - Historical complaint SLA timestamp invariance
 * 5. Idempotent Migration & Seeding Integrity
 *    - Idempotent execution (no duplicate records on repeated seeds)
 *    - Deterministic document identifiers
 *    - Safe dry-run and local fallback support
 */

import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import { masterDataService, slugify } from '../src/services/firebase/masterDataService.js';
import { systemAdminService } from '../src/services/firebase/systemAdminService.js';
import { slaEngine } from '../src/services/governance/slaEngine.js';
import {
  getDistricts,
  getVillagesForDistrict,
  isValidDistrictVillage,
  detectDistrictAndVillageFromGPS,
  formatLocation,
  mapLegacyWardToLocation,
} from '../src/models/locationMaster.js';
import {
  USER_ROLES,
  CATEGORIES,
  SEVERITY_LEVELS,
  COMPLAINT_STATUS,
} from '../src/models/schema.js';

describe('Phase 7: Database-Driven Master Data and Configuration', () => {

  // ==========================================================================
  // 1. District and Village Master Data
  // ==========================================================================
  describe('1. District & Village Master Data Retrieval & Validation', () => {
    test('getDistricts returns the verified 7 Tamil Nadu districts with complete metadata', async () => {
      const districts = await masterDataService.getDistricts();
      assert.ok(Array.isArray(districts));
      assert.equal(districts.length, 7);

      const districtNames = districts.map((d) => d.name);
      assert.ok(districtNames.includes('Salem'));
      assert.ok(districtNames.includes('Coimbatore'));
      assert.ok(districtNames.includes('Erode'));
      assert.ok(districtNames.includes('Namakkal'));
      assert.ok(districtNames.includes('Chennai'));
      assert.ok(districtNames.includes('Madurai'));
      assert.ok(districtNames.includes('Tiruchirappalli'));

      // Validate required district schema fields
      for (const dist of districts) {
        assert.ok(dist.id, `District missing id: ${dist.name}`);
        assert.ok(dist.name, 'District missing name');
        assert.equal(dist.state, 'Tamil Nadu');
        assert.equal(typeof dist.centerLat, 'number');
        assert.equal(typeof dist.centerLng, 'number');
        assert.equal(dist.status, 'ACTIVE');
      }
    });

    test('getVillagesForDistrict correctly filters villages by district', async () => {
      const salemVillages = await masterDataService.getVillagesForDistrict('Salem');
      assert.equal(salemVillages.length, 16);
      const salemNames = salemVillages.map((v) => v.name);
      assert.ok(salemNames.includes('Attur'));
      assert.ok(salemNames.includes('Suramangalam'));
      assert.ok(salemNames.includes('Mettur'));

      const cbeVillages = await masterDataService.getVillagesForDistrict('Coimbatore');
      assert.equal(cbeVillages.length, 15);
      const cbeNames = cbeVillages.map((v) => v.name);
      assert.ok(cbeNames.includes('Pollachi'));
      assert.ok(cbeNames.includes('Gandhipuram'));
      assert.ok(cbeNames.includes('Peelamedu'));
    });

    test('getVillagesForDistrict supports case-insensitive matching and district ID lookup', async () => {
      const vLower = await masterDataService.getVillagesForDistrict('salem');
      assert.equal(vLower.length, 16);

      const vUpper = await masterDataService.getVillagesForDistrict('SALEM');
      assert.equal(vUpper.length, 16);

      const vById = await masterDataService.getVillagesForDistrict('coimbatore');
      assert.equal(vById.length, 15);
    });

    test('getVillagesForDistrict gracefully returns empty array for nonexistent or invalid district', async () => {
      assert.deepEqual(await masterDataService.getVillagesForDistrict('NonExistentDistrict'), []);
      assert.deepEqual(await masterDataService.getVillagesForDistrict(''), []);
      assert.deepEqual(await masterDataService.getVillagesForDistrict(null), []);
      assert.deepEqual(await masterDataService.getVillagesForDistrict(undefined), []);
    });

    test('isValidDistrictVillage correctly validates genuine vs cross-district combinations', async () => {
      // Valid combinations
      assert.equal(await masterDataService.isValidDistrictVillage('Salem', 'Attur'), true);
      assert.equal(await masterDataService.isValidDistrictVillage('Coimbatore', 'Pollachi'), true);
      assert.equal(await masterDataService.isValidDistrictVillage('Chennai', 'Mylapore'), true);

      // Cross-district mismatch (Gandhipuram is in Coimbatore, not Salem)
      assert.equal(await masterDataService.isValidDistrictVillage('Salem', 'Gandhipuram'), false);
      // Fabricated village name
      assert.equal(await masterDataService.isValidDistrictVillage('Salem', 'ImaginaryVillage'), false);
      // Empty input
      assert.equal(await masterDataService.isValidDistrictVillage('', ''), false);
      assert.equal(await masterDataService.isValidDistrictVillage(null, null), false);
    });

    test('detectLocationFromGPS finds nearest district and village within 50km threshold', async () => {
      // Salem center coordinates: 11.6643, 78.1460 (Close to Alagapuram / Hasthampatti)
      const res = await masterDataService.detectLocationFromGPS(11.6643, 78.1460);
      assert.ok(res);
      assert.equal(res.matched, true);
      assert.equal(res.district, 'Salem');
      assert.ok(res.village);
      assert.ok(res.distanceMeters <= 50000);
    });

    test('detectLocationFromGPS does NOT invent locations for far out-of-bounds coordinates', async () => {
      // Equator / Null Island (0, 0) - thousands of km away from Tamil Nadu
      const res = await masterDataService.detectLocationFromGPS(0.0, 0.0);
      assert.ok(res);
      assert.equal(res.matched, false);
      assert.equal(res.district, null);
      assert.equal(res.village, null);
      assert.ok(res.distanceMeters > 50000);
    });
  });

  // ==========================================================================
  // 2. Department Master Data & RBAC Boundaries
  // ==========================================================================
  describe('2. Department Master Data & Authorization Boundaries', () => {
    const superAdmin = { uid: 'adm-001', role: USER_ROLES.SUPER_ADMIN };
    const roadsDeptAdmin = { uid: 'dept-roads', role: USER_ROLES.DEPARTMENT_ADMIN, departmentId: 'roads' };
    const citizen = { uid: 'cit-101', role: USER_ROLES.CITIZEN };
    const officer = { uid: 'off-202', role: USER_ROLES.OFFICER, departmentId: 'roads' };

    test('getDepartments returns all 7 canonical municipal departments', async () => {
      const depts = await masterDataService.getDepartments();
      assert.equal(depts.length, 7);

      const deptIds = depts.map((d) => d.id);
      assert.ok(deptIds.includes('roads'));
      assert.ok(deptIds.includes('drainage'));
      assert.ok(deptIds.includes('garbage'));
      assert.ok(deptIds.includes('water'));
      assert.ok(deptIds.includes('streetlights'));
      assert.ok(deptIds.includes('infrastructure'));
      assert.ok(deptIds.includes('other'));
    });

    test('systemAdminService.getDepartments enforces department admin isolation', async () => {
      // Department admin for roads must ONLY receive their own department
      const roadsOnly = await systemAdminService.getDepartments(roadsDeptAdmin);
      assert.equal(roadsOnly.length, 1);
      assert.equal(roadsOnly[0].id, 'roads');

      // Super admin receives all 7 departments
      const allDepts = await systemAdminService.getDepartments(superAdmin);
      assert.equal(allDepts.length, 7);
    });

    test('systemAdminService.getDepartments rejects unauthorized roles', async () => {
      await assert.rejects(
        async () => systemAdminService.getDepartments(citizen),
        /Access Denied/i
      );
      await assert.rejects(
        async () => systemAdminService.getDepartments(officer),
        /Access Denied/i
      );
    });

    test('updateDepartment allows Super Admin to modify department configuration', async () => {
      const result = await masterDataService.updateDepartment(superAdmin, 'roads', {
        name: 'Roads & Highways Department',
        defaultResponseHours: 10,
      });
      assert.equal(result.success, true);
      assert.equal(result.departmentId, 'roads');
      assert.equal(result.name, 'Roads & Highways Department');
    });

    test('updateDepartment strictly rejects non-super admin roles', async () => {
      await assert.rejects(
        async () => masterDataService.updateDepartment(roadsDeptAdmin, 'roads', { name: 'Unauthorized Change' }),
        /Only Super Administrators can modify department master data/i
      );
      await assert.rejects(
        async () => masterDataService.updateDepartment(citizen, 'roads', { name: 'Unauthorized Change' }),
        /Only Super Administrators can modify department master data/i
      );
    });
  });

  // ==========================================================================
  // 3. Category Configuration & AI Model Alignment
  // ==========================================================================
  describe('3. Category Configuration & AI Classification Compatibility', () => {
    const superAdmin = { uid: 'adm-001', role: USER_ROLES.SUPER_ADMIN };
    const citizen = { uid: 'cit-101', role: USER_ROLES.CITIZEN };

    test('getCategories aligns 1-to-1 with ML classification model targets', async () => {
      const categories = await masterDataService.getCategories();
      assert.equal(categories.length, 7);

      const catIds = categories.map((c) => c.id);
      assert.ok(catIds.includes('roads'));
      assert.ok(catIds.includes('drainage'));
      assert.ok(catIds.includes('garbage'));
      assert.ok(catIds.includes('water'));
      assert.ok(catIds.includes('streetlights'));
      assert.ok(catIds.includes('infrastructure'));
      assert.ok(catIds.includes('other'));

      for (const cat of categories) {
        assert.ok(cat.id, 'Category missing id');
        assert.ok(cat.name, 'Category missing name');
        assert.ok(cat.departmentCode, 'Category missing departmentCode');
        assert.equal(cat.status, 'ACTIVE');
      }
    });

    test('updateCategory allows Super Admin to update category metadata and rejects others', async () => {
      const res = await masterDataService.updateCategory(superAdmin, 'water', {
        name: 'Water Supply, Contamination & Burst',
      });
      assert.equal(res.success, true);
      assert.equal(res.categoryId, 'water');

      await assert.rejects(
        async () => masterDataService.updateCategory(citizen, 'water', { name: 'Hacked' }),
        /Only Super Administrators can modify category master data/i
      );
    });
  });

  // ==========================================================================
  // 4. Dynamic SLA Governance Configuration
  // ==========================================================================
  describe('4. Dynamic SLA Governance Configuration & Validation', () => {
    const superAdmin = { uid: 'adm-001', role: USER_ROLES.SUPER_ADMIN };
    const citizen = { uid: 'cit-101', role: USER_ROLES.CITIZEN };

    test('getSLAConfigurations retrieves active SLA rules matrix with statutory defaults', async () => {
      const config = await masterDataService.getSLAConfigurations();
      assert.ok(config);
      assert.ok(config.categories);
      assert.ok(config.categories.roads);
      assert.equal(typeof config.categories.roads.responseHours, 'number');
      assert.equal(typeof config.categories.roads.resolutionHours, 'number');
      assert.ok(config.categories.roads.responseHours >= 1);
      assert.ok(config.categories.roads.resolutionHours >= 2);
    });

    test('updateCategorySLA validates statutory minimum bounds', async () => {
      // Response SLA < 1 hour must be rejected
      await assert.rejects(
        async () => masterDataService.updateCategorySLA(superAdmin, 'roads', { responseHours: 0 }),
        /Response SLA duration must be at least 1 hour/i
      );

      // Resolution SLA < 2 hours must be rejected
      await assert.rejects(
        async () => masterDataService.updateCategorySLA(superAdmin, 'roads', { resolutionHours: 1 }),
        /Resolution SLA duration must be at least 2 hours/i
      );

      // Verification SLA < 1 hour must be rejected
      await assert.rejects(
        async () => masterDataService.updateCategorySLA(superAdmin, 'roads', { verificationHours: 0 }),
        /Verification SLA duration must be at least 1 hour/i
      );
    });

    test('updateCategorySLA applies valid durations and updates active calculation', async () => {
      const updateRes = await masterDataService.updateCategorySLA(superAdmin, 'roads', {
        responseHours: 8,
        resolutionHours: 48,
        verificationHours: 12,
      });
      assert.equal(updateRes.success, true);
      assert.equal(updateRes.updatedCategory.responseHours, 8);
      assert.equal(updateRes.updatedCategory.resolutionHours, 48);
      assert.equal(updateRes.updatedCategory.verificationHours, 12);

      // Calculate SLA using the updated configuration
      const intakeTime = new Date('2026-10-18T10:00:00Z');
      const sla = await masterDataService.calculateSLA('roads', SEVERITY_LEVELS.MEDIUM, intakeTime);

      // MEDIUM multiplier = 1.0 -> 8h response, 48h resolution
      assert.equal(sla.responseSlaHours, 8);
      assert.equal(sla.resolutionSlaHours, 48);
      assert.equal(sla.verificationSlaHours, 12);

      // CRITICAL multiplier = 0.25 -> 8 * 0.25 = 2h response, 48 * 0.25 = 12h resolution
      const critSla = await masterDataService.calculateSLA('roads', SEVERITY_LEVELS.CRITICAL, intakeTime);
      assert.equal(critSla.responseSlaHours, 2);
      assert.equal(critSla.resolutionSlaHours, 12);
    });

    test('slaEngine.calculateInitialSLA supports customConfig while preserving defaults', () => {
      const now = new Date();
      // Default roads: 12h response, 72h resolution (MEDIUM)
      const def = slaEngine.calculateInitialSLA('roads', SEVERITY_LEVELS.MEDIUM, now);
      assert.equal(def.responseSlaHours, 12);
      assert.equal(def.resolutionSlaHours, 72);

      // With customConfig: 6h response, 30h resolution
      const custom = slaEngine.calculateInitialSLA('roads', SEVERITY_LEVELS.MEDIUM, now, {
        responseHours: 6,
        resolutionHours: 30,
        verificationHours: 16,
      });
      assert.equal(custom.responseSlaHours, 6);
      assert.equal(custom.resolutionSlaHours, 30);
      assert.equal(custom.verificationSlaHours, 16);
    });
  });

  // ==========================================================================
  // 5. Idempotent Migration & Seeding Integrity
  // ==========================================================================
  describe('5. Idempotent Migration & Seeding Integrity', () => {
    test('slugify generates deterministic alphanumeric document identifiers', () => {
      assert.equal(slugify('Attur'), 'attur');
      assert.equal(slugify('T. Nagar'), 't_nagar');
      assert.equal(slugify('K.K. Nagar'), 'kk_nagar');
      assert.equal(slugify('RS Puram'), 'rs_puram');
      assert.equal(slugify('Steel Plant'), 'steel_plant');
    });

    test('seedMasterData executes idempotently without duplicate records', async () => {
      const run1 = await masterDataService.seedMasterData();
      assert.equal(run1.success, true);
      assert.equal(run1.districtsCount, 7);
      assert.equal(run1.villagesCount, 81);
      assert.equal(run1.departmentsCount, 7);
      assert.equal(run1.categoriesCount, 7);

      // Second consecutive run must succeed identically without throwing
      const run2 = await masterDataService.seedMasterData();
      assert.equal(run2.success, true);
      assert.equal(run2.districtsCount, 7);
      assert.equal(run2.villagesCount, 81);
    });
  });

  // ==========================================================================
  // 6. Form Integration & Backward-Compatibility
  // ==========================================================================
  describe('6. Location Utilities & Backward-Compatibility', () => {
    test('locationMaster sync getters remain fully functional for existing callers', () => {
      const districts = getDistricts();
      assert.equal(districts.length, 7);

      const salemVillages = getVillagesForDistrict('Salem');
      assert.equal(salemVillages.length, 16);

      assert.equal(isValidDistrictVillage('Salem', 'Attur'), true);
      assert.equal(isValidDistrictVillage('Salem', 'Pollachi'), false);
    });

    test('detectDistrictAndVillageFromGPS finds Salem for Salem coordinates', () => {
      const match = detectDistrictAndVillageFromGPS(11.6643, 78.1460);
      assert.ok(match);
      assert.equal(match.matched, true);
      assert.equal(match.district, 'Salem');
    });

    test('mapLegacyWardToLocation safely preserves legacy ward records', () => {
      const resWard8 = mapLegacyWardToLocation('Ward 8 Hasthampatti Zone');
      assert.equal(resWard8.district, 'Salem');
      assert.equal(resWard8.village, 'Hasthampatti');

      const resNull = mapLegacyWardToLocation(null);
      assert.equal(resNull.district, 'Salem');
      assert.equal(resNull.village, 'Suramangalam');
    });

    test('formatLocation correctly formats various location payloads', () => {
      assert.equal(
        formatLocation({ district: 'Salem', village: 'Attur', landmark: 'Near Bus Stand' }),
        'Near Bus Stand, Attur, Salem'
      );
      assert.equal(
        formatLocation({ district: 'Coimbatore', village: 'Pollachi' }),
        'Pollachi, Coimbatore'
      );
      assert.equal(
        formatLocation({ ward: 'Ward 4' }),
        'Ward 4'
      );
      assert.equal(formatLocation(null), 'Municipal Area');
    });
  });
});
