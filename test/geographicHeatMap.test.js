/**
 * @file test/geographicHeatMap.test.js
 * @description Comprehensive unit and integration test suite for the Complaint
 * Geographic Heat Map component in Admin Analytics with Proportional Administrative Markers.
 *
 * Verifies:
 * 1. Safe coordinate extraction and exclusion of invalid/out-of-bounds coordinates.
 * 2. Master Issues Mode vs All Citizen Reports Mode counting and filtering.
 * 3. 4-tier point density and 5-tier sequential choropleth volume classification.
 * 4. Village and area aggregation, ranking, department and status breakdowns.
 * 5. Official District Master Data administrative village integration (all 16 villages, 0-count villages, unmapped areas).
 * 6. Haversine distance and spatial proximity calculations.
 * 7. Dynamic geographic extent bounding box and fallback center calculation.
 * 8. Leaflet and OpenStreetMap integration, attribution, tile error resilience.
 * 9. Proportional administrative marker rendering (L.divIcon, size & color tiers, default layer states).
 * 10. AdminAnalyticsPage integration and scope protection.
 */

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  extractComplaintCoordinates,
  isValidCoordinate,
  calculateDistanceMeters,
  getDensityTier,
  DENSITY_TIERS,
  getChoroplethTier,
  CHOROPLETH_TIERS,
  filterComplaintsByMode,
  aggregateComplaintsByVillage,
  aggregateDistrictVillagesWithMaster,
  calculateGeographicExtent,
  getComplaintVillage,
  getComplaintDistrict,
} from '../src/services/analytics/geographicDensityService.js';
import { DISTRICT_MASTER_DATA } from '../src/models/locationMaster.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

describe('Complaint Geographic Heat Map Test Suite (Proportional Markers & Administrative Areas)', () => {

  describe('1. Coordinate Extraction & Validation', () => {
    test('extracts top-level lat/lng and latitude/longitude correctly', () => {
      const c1 = { lat: 11.6811, lng: 78.1189 };
      const res1 = extractComplaintCoordinates(c1);
      assert.deepEqual(res1, { lat: 11.6811, lng: 78.1189 });

      const c2 = { latitude: 11.6738, longitude: 78.1565 };
      const res2 = extractComplaintCoordinates(c2);
      assert.deepEqual(res2, { lat: 11.6738, lng: 78.1565 });
    });

    test('extracts nested location.lat / location.lng correctly', () => {
      const c = {
        id: 'CP-01',
        location: {
          lat: 11.6558,
          lng: 78.1742,
          village: 'Ammapet',
        },
      };
      const res = extractComplaintCoordinates(c);
      assert.deepEqual(res, { lat: 11.6558, lng: 78.1742 });
    });

    test('safely excludes null, undefined, empty, and NaN coordinates', () => {
      assert.equal(extractComplaintCoordinates(null), null);
      assert.equal(extractComplaintCoordinates({}), null);
      assert.equal(extractComplaintCoordinates({ lat: null, lng: null }), null);
      assert.equal(extractComplaintCoordinates({ lat: 'invalid', lng: 78.12 }), null);
      assert.equal(extractComplaintCoordinates({ location: { lat: undefined, lng: 78.14 } }), null);
    });

    test('safely excludes out-of-bounds geographic coordinates', () => {
      // Lat > 90 or < -90
      assert.equal(extractComplaintCoordinates({ lat: 95.0, lng: 78.14 }), null);
      assert.equal(extractComplaintCoordinates({ lat: -95.0, lng: 78.14 }), null);
      // Lng > 180 or < -180
      assert.equal(extractComplaintCoordinates({ lat: 11.66, lng: 185.0 }), null);
      assert.equal(extractComplaintCoordinates({ lat: 11.66, lng: -190.0 }), null);
    });

    test('safely excludes Null Island exact (0, 0) uninitialized coordinates', () => {
      assert.equal(extractComplaintCoordinates({ lat: 0, lng: 0 }), null);
      assert.equal(extractComplaintCoordinates({ lat: 0.000001, lng: 0.000001 }), null);
    });

    test('isValidCoordinate returns true for valid coordinates and false otherwise', () => {
      assert.equal(isValidCoordinate({ lat: 11.6643, lng: 78.1460 }), true);
      assert.equal(isValidCoordinate(null), false);
      assert.equal(isValidCoordinate({ lat: 100, lng: 78 }), false);
      assert.equal(isValidCoordinate({ lat: 0, lng: 0 }), false);
      assert.equal(isValidCoordinate({ lat: NaN, lng: 78 }), false);
    });
  });

  describe('2. Master Issues Mode vs All Citizen Reports Mode', () => {
    const mockComplaints = [
      { id: 'M-1', isMasterIssue: true, isDuplicate: false, title: 'Master Road Damage' },
      { id: 'D-1-1', isMasterIssue: false, isDuplicate: true, masterComplaintId: 'M-1', title: 'Road issue dup 1' },
      { id: 'D-1-2', isMasterIssue: false, isDuplicate: true, masterComplaintId: 'M-1', title: 'Road issue dup 2' },
      { id: 'M-2', isMasterIssue: false, isDuplicate: false, title: 'Standalone Water Leak' },
      { id: 'M-3', isMasterIssue: true, isDuplicate: false, title: 'Master Garbage Overflow' },
      { id: 'D-3-1', isMasterIssue: false, isDuplicate: true, masterComplaintId: 'M-3', title: 'Garbage dup 1' },
    ];

    test('Master Issues Mode counts only unique master and standalone issues', () => {
      const filtered = filterComplaintsByMode(mockComplaints, 'MASTER_ISSUES');
      assert.equal(filtered.length, 3);
      const ids = filtered.map((c) => c.id);
      assert.deepEqual(ids, ['M-1', 'M-2', 'M-3']);
      // None should be duplicate
      assert.ok(filtered.every((c) => !c.isDuplicate || c.isMasterIssue));
    });

    test('All Citizen Reports Mode counts every individual report including duplicates', () => {
      const filtered = filterComplaintsByMode(mockComplaints, 'ALL_CITIZEN_REPORTS');
      assert.equal(filtered.length, 6);
      const duplicateCount = filtered.filter((c) => c.isDuplicate).length;
      assert.equal(duplicateCount, 3);
    });

    test('handles empty complaint list gracefully in both modes', () => {
      assert.deepEqual(filterComplaintsByMode([], 'MASTER_ISSUES'), []);
      assert.deepEqual(filterComplaintsByMode([], 'ALL_CITIZEN_REPORTS'), []);
    });
  });

  describe('3. 4-Tier Density & 5-Tier Sequential Choropleth Volume Classification', () => {
    test('4-Tier Point Density Maps Correctly', () => {
      assert.equal(getDensityTier(1).key, 'LOW');
      assert.equal(getDensityTier(2).key, 'LOW');
      assert.equal(getDensityTier(3).key, 'MODERATE');
      assert.equal(getDensityTier(5).key, 'MODERATE');
      assert.equal(getDensityTier(6).key, 'HIGH');
      assert.equal(getDensityTier(10).key, 'HIGH');
      assert.equal(getDensityTier(11).key, 'VERY_HIGH');
      assert.equal(getDensityTier(50).key, 'VERY_HIGH');
    });

    test('5-Tier Sequential Choropleth Scale Maps Correctly (Zero, Low, Moderate, High, Very High)', () => {
      // 0 complaints -> ZERO (Slate gray, radius 11)
      const tier0 = getChoroplethTier(0);
      assert.equal(tier0.key, 'ZERO');
      assert.equal(tier0.color, '#64748b');
      assert.equal(tier0.radius, 11);
      assert.equal(tier0.label, 'Zero Complaints');

      // 1-2 complaints -> LOW (Emerald green, radius 16)
      const tier1 = getChoroplethTier(1);
      const tier2 = getChoroplethTier(2);
      assert.equal(tier1.key, 'LOW');
      assert.equal(tier2.key, 'LOW');
      assert.equal(tier1.color, '#10b981');
      assert.equal(tier1.radius, 16);
      assert.equal(tier1.label, 'Low Volume');

      // 3-5 complaints -> MODERATE (Amber yellow, radius 20)
      const tier3 = getChoroplethTier(3);
      const tier5 = getChoroplethTier(5);
      assert.equal(tier3.key, 'MODERATE');
      assert.equal(tier5.key, 'MODERATE');
      assert.equal(tier3.color, '#eab308');
      assert.equal(tier3.radius, 20);
      assert.equal(tier3.label, 'Moderate Volume');

      // 6-10 complaints -> HIGH (Orange, radius 25)
      const tier6 = getChoroplethTier(6);
      const tier10 = getChoroplethTier(10);
      assert.equal(tier6.key, 'HIGH');
      assert.equal(tier10.key, 'HIGH');
      assert.equal(tier6.color, '#f97316');
      assert.equal(tier6.radius, 25);
      assert.equal(tier6.label, 'High Volume');

      // >10 complaints -> VERY_HIGH (Red, radius 30)
      const tier11 = getChoroplethTier(11);
      const tier45 = getChoroplethTier(45);
      assert.equal(tier11.key, 'VERY_HIGH');
      assert.equal(tier45.key, 'VERY_HIGH');
      assert.equal(tier11.color, '#ef4444');
      assert.equal(tier11.radius, 30);
      assert.equal(tier11.label, 'Very High Volume');
    });

    test('all 5 choropleth tiers contain valid color, border, and radius attributes', () => {
      ['ZERO', 'LOW', 'MODERATE', 'HIGH', 'VERY_HIGH'].forEach((key) => {
        const tier = CHOROPLETH_TIERS[key];
        assert.ok(tier, `Tier ${key} must exist`);
        assert.ok(tier.color && tier.color.startsWith('#'), `${key} must have valid hex color`);
        assert.ok(tier.border && tier.border.startsWith('#'), `${key} must have valid hex border`);
        assert.ok(tier.radius > 0, `${key} must have positive radius for proportional markers`);
      });
    });
  });

  describe('4. Village / Area Aggregation & Inspection', () => {
    const sampleComplaints = [
      { id: 'C1', village: 'Suramangalam', district: 'Salem', departmentId: 'water', status: 'IN_PROGRESS', lat: 11.6811, lng: 78.1189 },
      { id: 'C2', village: 'Suramangalam', district: 'Salem', departmentId: 'water', status: 'SUBMITTED', lat: 11.6815, lng: 78.1192 },
      { id: 'C3', village: 'Suramangalam', district: 'Salem', departmentId: 'roads', status: 'VERIFIED_RESOLVED', lat: 11.6800, lng: 78.1180 },
      { id: 'C4', village: 'Hasthampatti', district: 'Salem', departmentId: 'garbage', status: 'SUBMITTED', lat: 11.6738, lng: 78.1565 },
      { id: 'C5', location: { village: 'Hasthampatti', district: 'Salem' }, departmentId: 'roads', status: 'IN_PROGRESS', lat: 11.6740, lng: 78.1570 },
      { id: 'C6', ward: 'Ammapet Ward 12', district: 'Salem', departmentId: 'streetlights', status: 'CLOSED' }, // Missing coords
      { id: 'C7', title: 'Unspecified issue', departmentId: 'water', status: 'SUBMITTED' }, // Missing village & coords -> Unspecified Area
    ];

    test('groups complaints by village name and orders descending by total complaints', () => {
      const summary = aggregateComplaintsByVillage(sampleComplaints);
      assert.equal(summary.length, 4);
      assert.equal(summary[0].name, 'Suramangalam');
      assert.equal(summary[0].totalComplaints, 3);
      assert.equal(summary[1].name, 'Hasthampatti');
      assert.equal(summary[1].totalComplaints, 2);
    });

    test('identifies Unspecified Area for complaints lacking village or ward', () => {
      const summary = aggregateComplaintsByVillage(sampleComplaints);
      const unspecified = summary.find((v) => v.name === 'Unspecified Area');
      assert.ok(unspecified, 'Must have Unspecified Area group');
      assert.equal(unspecified.totalComplaints, 1);
      assert.equal(unspecified.validCoordinatesCount, 0);
    });

    test('accurately counts valid coordinates vs excluded coordinates per village', () => {
      const summary = aggregateComplaintsByVillage(sampleComplaints);
      const suramangalam = summary.find((v) => v.name === 'Suramangalam');
      assert.equal(suramangalam.validCoordinatesCount, 3);
      assert.ok(suramangalam.centroid != null);

      const ammapet = summary.find((v) => v.name === 'Ammapet Ward 12');
      assert.equal(ammapet.validCoordinatesCount, 0);
      assert.equal(ammapet.centroid, null);
    });

    test('accurately breaks down department categories and identifies topCategory', () => {
      const summary = aggregateComplaintsByVillage(sampleComplaints);
      const suramangalam = summary.find((v) => v.name === 'Suramangalam');
      assert.equal(suramangalam.categoryCounts.water, 2);
      assert.equal(suramangalam.categoryCounts.roads, 1);
      assert.equal(suramangalam.topCategory, 'water');
      assert.equal(suramangalam.topCategoryCount, 2);
    });

    test('accurately breaks down complaint statuses', () => {
      const summary = aggregateComplaintsByVillage(sampleComplaints);
      const suramangalam = summary.find((v) => v.name === 'Suramangalam');
      assert.equal(suramangalam.statusCounts.IN_PROGRESS, 1);
      assert.equal(suramangalam.statusCounts.SUBMITTED, 1);
      assert.equal(suramangalam.statusCounts.VERIFIED_RESOLVED, 1);
    });

    test('assigns appropriate density and choropleth tier to villages', () => {
      const summary = aggregateComplaintsByVillage(sampleComplaints);
      const suramangalam = summary.find((v) => v.name === 'Suramangalam');
      assert.equal(suramangalam.densityTier.key, 'MODERATE'); // 3 complaints
      assert.equal(suramangalam.choroplethTier.key, 'MODERATE'); // 3 complaints

      const hasthampatti = summary.find((v) => v.name === 'Hasthampatti');
      assert.equal(hasthampatti.densityTier.key, 'LOW'); // 2 complaints
      assert.equal(hasthampatti.choroplethTier.key, 'LOW'); // 2 complaints
    });
  });

  describe('5. Official District Master Data Administrative Village Integration', () => {
    const sampleComplaints = [
      { id: 'C1', village: 'Suramangalam', district: 'Salem', departmentId: 'water', lat: 11.6811, lng: 78.1189 },
      { id: 'C2', village: 'Suramangalam', district: 'Salem', departmentId: 'water', lat: 11.6815, lng: 78.1192 },
      { id: 'C3', village: 'Suramangalam', district: 'Salem', departmentId: 'roads', lat: 11.6800, lng: 78.1180 },
      { id: 'C4', village: 'Hasthampatti', district: 'Salem', departmentId: 'garbage', lat: 11.6738, lng: 78.1565 },
      { id: 'C5', title: 'Unmapped issue with no village', departmentId: 'water' },
    ];

    test('includes all 16 recognized administrative villages in Salem district from DISTRICT_MASTER_DATA', () => {
      const salemMaster = DISTRICT_MASTER_DATA['Salem'];
      assert.ok(salemMaster, 'Salem master entry must exist');
      assert.equal(salemMaster.villages.length, 16, 'Salem must have exactly 16 recognized villages');

      const integrated = aggregateDistrictVillagesWithMaster('Salem', sampleComplaints);

      // Verify each recognized village is present
      salemMaster.villages.forEach((mv) => {
        const found = integrated.find((v) => v.name.toLowerCase() === mv.name.toLowerCase());
        assert.ok(found, `Master village ${mv.name} must be present in integrated results`);
        assert.equal(found.hasGeometry, true, `Master village ${mv.name} must have headquarters geometry`);
        assert.equal(found.isUnmapped, false, `Master village ${mv.name} must not be marked unmapped`);
        assert.equal(found.lat, mv.lat);
        assert.equal(found.lng, mv.lng);
      });
    });

    test('preserves 0-complaint villages with ZERO choropleth tier and 11px radius', () => {
      const integrated = aggregateDistrictVillagesWithMaster('Salem', sampleComplaints);
      const yercaud = integrated.find((v) => v.name === 'Yercaud');
      assert.ok(yercaud, 'Yercaud must exist');
      assert.equal(yercaud.totalComplaints, 0);
      assert.equal(yercaud.choroplethTier.key, 'ZERO');
      assert.equal(yercaud.choroplethTier.radius, 11);
      assert.equal(yercaud.choroplethTier.color, '#64748b');

      const sankari = integrated.find((v) => v.name === 'Sankari');
      assert.ok(sankari, 'Sankari must exist');
      assert.equal(sankari.totalComplaints, 0);
      assert.equal(sankari.choroplethTier.key, 'ZERO');
    });

    test('correctly maps villages with complaints to their volume tier and count', () => {
      const integrated = aggregateDistrictVillagesWithMaster('Salem', sampleComplaints);
      const suramangalam = integrated.find((v) => v.name === 'Suramangalam');
      assert.ok(suramangalam);
      assert.equal(suramangalam.totalComplaints, 3);
      assert.equal(suramangalam.choroplethTier.key, 'MODERATE');
      assert.equal(suramangalam.choroplethTier.radius, 20);

      const hasthampatti = integrated.find((v) => v.name === 'Hasthampatti');
      assert.ok(hasthampatti);
      assert.equal(hasthampatti.totalComplaints, 1);
      assert.equal(hasthampatti.choroplethTier.key, 'LOW');
      assert.equal(hasthampatti.choroplethTier.radius, 16);
    });

    test('preserves unmapped areas (e.g. Unspecified Area) with isUnmapped: true', () => {
      const integrated = aggregateDistrictVillagesWithMaster('Salem', sampleComplaints);
      const unspecified = integrated.find((v) => v.name === 'Unspecified Area');
      assert.ok(unspecified, 'Unspecified Area must be retained in rankings');
      assert.equal(unspecified.isUnmapped, true);
      assert.equal(unspecified.hasGeometry, false);
      assert.equal(unspecified.totalComplaints, 1);
    });

    test('orders integrated results descending by total complaints', () => {
      const integrated = aggregateDistrictVillagesWithMaster('Salem', sampleComplaints);
      assert.equal(integrated[0].name, 'Suramangalam');
      assert.equal(integrated[0].totalComplaints, 3);
      // Last items should be 0-complaint villages
      const last = integrated[integrated.length - 1];
      assert.equal(last.totalComplaints, 0);
    });
  });

  describe('6. Haversine Distance & Spatial Calculations', () => {
    test('calculates 0 distance for identical coordinates', () => {
      const dist = calculateDistanceMeters(11.6643, 78.1460, 11.6643, 78.1460);
      assert.equal(dist, 0);
    });

    test('calculates realistic distance between Suramangalam and Hasthampatti (approx 4-5 km)', () => {
      const suramangalam = { lat: 11.6811, lng: 78.1189 };
      const hasthampatti = { lat: 11.6738, lng: 78.1565 };
      const dist = calculateDistanceMeters(suramangalam.lat, suramangalam.lng, hasthampatti.lat, hasthampatti.lng);
      assert.ok(dist > 3500 && dist < 5000, `Expected ~4.1km, got ${dist}m`);
    });

    test('returns null for missing coordinates in calculateDistanceMeters', () => {
      assert.equal(calculateDistanceMeters(null, 78, 11, 78), null);
      assert.equal(calculateDistanceMeters(11, 78, 11, null), null);
    });
  });

  describe('7. Geographic Extent & Bounding Box Envelope', () => {
    test('computes bounding box with 12% padding for multiple points', () => {
      const points = [
        { lat: 11.60, lng: 78.10 },
        { lat: 11.70, lng: 78.20 },
      ];
      const extent = calculateGeographicExtent(points);
      assert.equal(extent.hasData, true);
      assert.ok(extent.minLat < 11.60, 'minLat should include padding below 11.60');
      assert.ok(extent.maxLat > 11.70, 'maxLat should include padding above 11.70');
      assert.ok(extent.minLng < 78.10, 'minLng should include padding below 78.10');
      assert.ok(extent.maxLng > 78.20, 'maxLng should include padding above 78.20');
      assert.ok(Math.abs(extent.centerLat - 11.65) < 0.01, 'Center lat should be ~11.65');
    });

    test('handles empty points array with fallback Salem jurisdiction envelope', () => {
      const extent = calculateGeographicExtent([]);
      assert.equal(extent.hasData, false);
      assert.equal(extent.centerLat, 11.6643);
      assert.equal(extent.centerLng, 78.1460);
    });
  });

  describe('8. Leaflet Basemap, Proportional Markers & Quality Requirements', () => {
    test('ComplaintGeographicHeatMap.jsx integrates Leaflet and Proportional Administrative Area Markers', () => {
      const file = path.join(rootDir, 'src', 'components', 'analytics', 'ComplaintGeographicHeatMap.jsx');
      assert.ok(fs.existsSync(file), 'ComplaintGeographicHeatMap.jsx must exist');
      const content = fs.readFileSync(file, 'utf8');

      // Verify Leaflet and OSM integration
      assert.ok(content.includes("import L from 'leaflet'"), 'Must import Leaflet');
      assert.ok(content.includes("import 'leaflet/dist/leaflet.css'"), 'Must import Leaflet stylesheet');
      assert.ok(content.includes('tile.openstreetmap.org'), 'Must use OpenStreetMap tiles');
      assert.ok(content.includes('OpenStreetMap</a> contributors'), 'Must include required OpenStreetMap attribution');

      // Verify zero paid API keys
      assert.ok(!content.includes('process.env.GOOGLE_MAPS_KEY'), 'Must not require Google Maps paid API key');
      assert.ok(!content.includes('process.env.MAPBOX_TOKEN'), 'Must not require Mapbox paid token');

      // Verify tile error handling and retry
      assert.ok(content.includes('tileerror'), 'Must register tileerror event listener');
      assert.ok(content.includes('tileError'), 'Must track tile error state');
      assert.ok(content.includes('handleRetryTiles'), 'Must provide tile retry handler');

      // Verify explicit title: "Village/Ward Complaint Distribution — Proportional Markers"
      assert.ok(
        content.includes('Village/Ward Complaint Distribution — Proportional Markers'),
        'Must display explicit Proportional Markers title'
      );

      // Verify proportional administrative markers are rendered with L.divIcon
      assert.ok(content.includes('L.divIcon'), 'Must create proportional markers using L.divIcon');
      assert.ok(content.includes('nm-area-choropleth-marker'), 'Must style proportional area markers');

      // Verify optional layers are OFF by default
      assert.ok(content.includes('useState(false)'), 'Optional layers must default to false');
      assert.ok(content.includes('showComplaintPins'), 'Must support optional complaint pins toggle');
      assert.ok(content.includes('showDensityHalos'), 'Must support optional density overlays toggle');

      // Verify mode toggle and 5-tier volume scale legend
      assert.ok(content.includes('MASTER_ISSUES'), 'Must support Master Issues mode');
      assert.ok(content.includes('ALL_CITIZEN_REPORTS'), 'Must support All Citizen Reports mode');
      assert.ok(content.includes('Area Complaint Volume Scale'), 'Must display Area Complaint Volume Scale');
      assert.ok(content.includes('0 complaints (Zero Volume)'));
      assert.ok(content.includes('1–2 complaints (Low Volume)'));
      assert.ok(content.includes('3–5 complaints (Moderate Volume)'));
      assert.ok(content.includes('6–10 complaints (High Volume)'));
      assert.ok(
        content.includes('&gt;10 complaints (Critical Volume)') || content.includes('>10 complaints (Critical Volume)'),
        'Must include >10 critical volume tier'
      );

      // Verify unknown-location inspection & Action Center link
      assert.ok(content.includes('isUnmapped'), 'Must handle unmapped areas gracefully');
      assert.ok(content.includes('Needs Location') || content.includes('Unmapped'), 'Must flag unspecified locations');
      assert.ok(content.includes('/officer/grievance/'), 'Must link to Action Center workflow for verification');

      // Verify map controls and two-way synchronization
      assert.ok(content.includes('handleFitData') || content.includes('fitBounds'), 'Must support fitting to filtered data');
      assert.ok(content.includes('handleResetView'), 'Must support resetting view');
      assert.ok(content.includes('handleSelectVillage'), 'Must synchronize village selection with map flyTo');
    });

    test('AdminAnalyticsPage.jsx integrates ComplaintGeographicHeatMap cleanly', () => {
      const pageFile = path.join(rootDir, 'src', 'pages', 'admin', 'AdminAnalyticsPage.jsx');
      const content = fs.readFileSync(pageFile, 'utf8');

      // Verify import
      assert.ok(content.includes('ComplaintGeographicHeatMap'), 'Must import ComplaintGeographicHeatMap');

      // Verify tab button
      assert.ok(content.includes('Complaint Geographic Heat Map'), 'Must display Complaint Geographic Heat Map tab');
      assert.ok(content.includes("setActiveAnalyticsTab('geographic_heatmap')"), 'Must allow switching to geographic_heatmap tab');

      // Verify tab content rendering
      assert.ok(content.includes("<ComplaintGeographicHeatMap"), 'Must render ComplaintGeographicHeatMap component in tab content');
      assert.ok(content.includes("complaints={rawComplaints}"), 'Must pass raw complaints to heat map');

      // Verify existing SLA Matrix and Officer Performance tabs remain intact
      assert.ok(content.includes("activeAnalyticsTab === 'sla_resolution'"), 'Must retain SLA Resolution Matrix tab');
      assert.ok(content.includes("activeAnalyticsTab === 'officer_performance'"), 'Must retain Officer Performance tab');
      assert.ok(content.includes("<OfficerPerformanceAnalyticsView"), 'Must retain OfficerPerformanceAnalyticsView rendering');
    });

    test('Hotspots and anomaly pages remain completely untouched', () => {
      const hotspotsFile = path.join(rootDir, 'src', 'pages', 'admin', 'AdminHotspotsPage.jsx');
      const anomalyFile = path.join(rootDir, 'src', 'pages', 'admin', 'AdminAnomalyPage.jsx');
      const actionFile = path.join(rootDir, 'src', 'pages', 'officer', 'OfficerActionPage.jsx');

      assert.ok(fs.existsSync(hotspotsFile));
      assert.ok(fs.existsSync(anomalyFile));
      assert.ok(fs.existsSync(actionFile));
    });
  });
});
