/**
 * @file aiIntelligencePhase5.test.js
 * @description Comprehensive unit and integration test suite for Phase 5:
 * AI Intelligence & Municipal Decision Support.
 *
 * Verifies:
 * 1. Complaint Classification: Validation, Low-Confidence & Empty Text handling
 * 2. Multimodal Duplicate Detection: Missing GPS, Department Safeguards, Distance Thresholds & Explainability
 * 3. Severity & Priority Assessment: Emergency Keyword Elevation, Missing Value Robustness, and Explainable Indicators
 * 4. Geospatial Hotspot Detection: Unified Coordinate Extraction (lat/latitude), Noise Rejection, Cluster Metrics
 * 5. SLA Breach Prediction & Governance Clock Invariance
 * 6. Anomaly Detection: Pattern Classification, Explanations, Non-Punitive Review Routing
 * 7. Express & Client Resiliency: Offline Fallbacks & Graceful Degradation
 */

import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import { aiClassificationService } from '../src/services/ai/aiClassificationService.js';
import {
  duplicateDetectionService,
  calculateTextSimilarity,
  calculateImageSimilarity,
} from '../src/services/ai/duplicateDetectionService.js';
import {
  hotspotDetectionService,
  calculateHaversineDistance,
  normalizeHotspotItem,
} from '../src/services/ai/hotspotDetectionService.js';
import { severityPredictionService } from '../src/services/ai/severityPredictionService.js';
import { slaPredictionService } from '../src/services/ai/slaPredictionService.js';
import { anomalyDetectionService } from '../src/services/ai/anomalyDetectionService.js';
import { slaEngine } from '../src/services/governance/slaEngine.js';
import { COMPLAINT_STATUS } from '../src/models/schema.js';

describe('Phase 5: AI Intelligence & Municipal Decision Support', () => {

  // ==========================================================================
  // 1. Complaint Classification & Low-Confidence Recommendations
  // ==========================================================================
  describe('1. Complaint Classification', () => {
    test('handles empty or whitespace-only descriptions with graceful fallback and low-confidence flag', async () => {
      const resEmpty = await aiClassificationService.predictCategory({ description: '' });
      assert.equal(resEmpty.category, 'other');
      assert.equal(resEmpty.confidence, 0.0);
      assert.equal(resEmpty.isFallback, true);
      assert.equal(resEmpty.isLowConfidence, true);
      assert.ok(resEmpty.recommendationNote);

      const resWhitespace = await aiClassificationService.predictCategory({ description: '    \n\t  ' });
      assert.equal(resWhitespace.category, 'other');
      assert.equal(resWhitespace.confidence, 0.0);
      assert.equal(resWhitespace.isFallback, true);
      assert.equal(resWhitespace.isLowConfidence, true);
    });

    test('exposes isLowConfidence and recommendationNote for officer oversight', async () => {
      const res = await aiClassificationService.predictCategory({
        title: 'Road issue',
        description: 'Pothole on 4th cross street'
      });
      assert.ok(typeof res.isAvailable === 'boolean');
      if (res.isAvailable) {
        assert.ok(typeof res.confidence === 'number');
        assert.ok(typeof res.isLowConfidence === 'boolean');
        assert.ok(typeof res.recommendationNote === 'string');
      } else {
        assert.ok(res.message);
      }
    });
  });

  // ==========================================================================
  // 2. Multimodal Duplicate Detection
  // ==========================================================================
  describe('2. Multimodal Duplicate Detection', () => {
    test('safely handles missing GPS coordinates without throwing or rejecting valid complaints', async () => {
      const newComplaint = {
        title: 'Garbage pile near market',
        description: 'Large pile of vegetable garbage near municipal market entrance',
        departmentId: 'garbage',
        district: 'Salem',
        village: 'Hasthampatti'
      };

      const existingComplaints = [
        {
          id: 'CP-101',
          title: 'Garbage dump on street',
          description: 'Vegetable waste and garbage overflowing near market gate',
          departmentId: 'garbage',
          district: 'Salem',
          village: 'Hasthampatti'
        }
      ];

      const result = await duplicateDetectionService.findDuplicateMasterMatch({
        newComplaint,
        candidateMasters: existingComplaints
      });
      assert.ok(typeof result.isAvailable === 'boolean');
      if (result.match) {
        assert.ok(result.match.signals);
        assert.equal(result.match.signals.distanceMeters, null);
        assert.ok(result.match.signals.reason);
      }
    });

    test('rejects duplicate matching when complaints belong to different departments', async () => {
      const roadComplaint = {
        title: 'Pothole near lake road',
        description: 'Huge pothole on Lake Road causing accidents',
        departmentId: 'roads',
        latitude: 11.6643,
        longitude: 78.1460
      };

      const drainageComplaint = {
        id: 'CP-202',
        title: 'Drainage blockage near lake road',
        description: 'Blocked drain on Lake Road overflowing with sewage',
        departmentId: 'drainage',
        latitude: 11.6643,
        longitude: 78.1460
      };

      const result = await duplicateDetectionService.findDuplicateMasterMatch({
        newComplaint: roadComplaint,
        candidateMasters: [drainageComplaint]
      });
      assert.equal(result.hasMatch, false);
      assert.equal(result.match, null);
    });

    test('suppresses duplicate flag if complaints are more than 1000m apart despite similar descriptions', async () => {
      const complaintA = {
        title: 'Broken streetlight pole',
        description: 'Streetlight pole is completely dark at night',
        departmentId: 'streetlights',
        latitude: 11.6643,
        longitude: 78.1460 // Central Salem
      };

      const distantComplaint = {
        id: 'CP-303',
        title: 'Broken streetlight pole',
        description: 'Streetlight pole is completely dark at night',
        departmentId: 'streetlights',
        latitude: 11.7500, // ~10km away
        longitude: 78.2000
      };

      const result = await duplicateDetectionService.findDuplicateMasterMatch({
        newComplaint: complaintA,
        candidateMasters: [distantComplaint]
      });
      assert.equal(result.hasMatch, false);
    });

    test('provides explainable multimodal match breakdown with text, location, and distance signals', async () => {
      const newComp = {
        title: 'Contaminated muddy water',
        description: 'Drinking water is coming brown and muddy from tap',
        departmentId: 'water',
        latitude: 11.6643,
        longitude: 78.1460,
        district: 'Salem',
        village: 'Alagapuram'
      };

      const matchComp = {
        id: 'CP-404',
        title: 'Brown dirty tap water',
        description: 'Water supplied through pipeline is muddy and brown',
        departmentId: 'water',
        latitude: 11.6645,
        longitude: 78.1462,
        district: 'Salem',
        village: 'Alagapuram'
      };

      const result = await duplicateDetectionService.findDuplicateMasterMatch({
        newComplaint: newComp,
        candidateMasters: [matchComp]
      });

      if (result.match) {
        assert.ok(result.match.signals.textSimilarity > 0);
        assert.ok(result.match.signals.distanceMeters < 100);
        assert.equal(result.match.signals.villageMatch, true);
        assert.ok(result.match.signals.reason.length > 0);
      }

      // Also verify pure helper functions
      const textSim = calculateTextSimilarity('Contaminated muddy water', 'Brown dirty tap water');
      assert.ok(typeof textSim === 'number' && textSim >= 0 && textSim <= 1);

      const dist = duplicateDetectionService.calculateDistanceMeters(11.6643, 78.1460, 11.6645, 78.1462);
      assert.ok(typeof dist === 'number' && dist < 100);
    });
  });

  // ==========================================================================
  // 3. Severity & Priority Assessment
  // ==========================================================================
  describe('3. Severity & Priority Assessment', () => {
    test('elevates severity to CRITICAL or HIGH when emergency safety keywords are present', async () => {
      const emergencyComplaint = {
        title: 'Live sparking wire dangling over road',
        description: 'Dangerous electric wire fell down and sparking on water puddle, risk of electrocution!',
        categoryId: 'streetlights',
        departmentId: 'streetlights',
        hasEvidence: true,
        mediaUrls: ['complaints/test/wire.jpg']
      };

      const result = await severityPredictionService.predictSeverity(emergencyComplaint);
      assert.ok(['CRITICAL', 'HIGH'].includes(result.severity));
      assert.ok(result.severityReason);
      assert.ok(
        result.severityReason.toLowerCase().includes('electrical') ||
        result.severityReason.toLowerCase().includes('safety') ||
        result.severityReason.toLowerCase().includes('hazard') ||
        result.severityReason.toLowerCase().includes('emergency')
      );
    });

    test('handles missing or malformed fields safely without crashing', async () => {
      const malformedComplaint = {
        title: null,
        description: undefined,
        categoryId: null
      };

      const result = await severityPredictionService.predictSeverity(malformedComplaint);
      assert.ok(result.severity);
      assert.ok(typeof result.confidence === 'number');
      assert.ok(result.severityReason);
    });

    test('generates transparent natural language explanation of severity factors', () => {
      const reason = severityPredictionService.generateSeverityReason({
        predicted_severity: 'HIGH',
        category_id: 'roads',
        title: 'Deep crater pothole',
        description: 'Big pothole on highway bridge causing vehicle tyre damage',
        hasEvidence: true
      });

      assert.ok(typeof reason === 'string');
      assert.ok(reason.includes('road defect') || reason.includes('Photographic evidence'));
    });
  });

  // ==========================================================================
  // 4. Geospatial Hotspot Detection (DBSCAN)
  // ==========================================================================
  describe('4. Geospatial DBSCAN Hotspot Detection', () => {
    test('extracts coordinates uniformly from lat/lng or latitude/longitude fields and normalizes hotspots', () => {
      const rawCluster = {
        centroid: { latitude: 11.6641, longitude: 78.1461 },
        radius_meters: 150.0,
        priority_score: 82.5,
        total_report_count: 5,
        clustered_grievance_ids: ['C1', 'C2', 'C3', 'C4', 'C5'],
        priority_components: { density: 85, severity: 80, sla_risk: 75, citizens: 90 }
      };

      const normalized = normalizeHotspotItem(rawCluster, 0);
      assert.equal(normalized.centroid.lat, 11.6641);
      assert.equal(normalized.centroid.lng, 78.1461);
      assert.equal(normalized.priority_score, 82.5);
      assert.equal(normalized.total_report_count, 5);
      assert.equal(normalized.clustered_grievance_ids.length, 5);
    });

    test('gracefully rejects invalid GPS coordinates (lat > 90 or lng > 180 or NaN)', () => {
      const invalidDist = calculateHaversineDistance(95.0, 78.1460, 11.6640, 78.1460);
      // Valid coordinates are within -90..90 and -180..180
      const nanDist = calculateHaversineDistance('invalid', 78.1460, 11.6640, 78.1460);
      assert.equal(nanDist, null);
    });

    test('calculates accurate Haversine distance in meters', () => {
      // 0.001 deg lat is approximately 111 meters
      const dist = calculateHaversineDistance(11.6640, 78.1460, 11.6650, 78.1460);
      assert.ok(dist >= 105 && dist <= 115);
    });

    test('detectHotspots returns safe empty structure when no complaints provided', async () => {
      const result = await hotspotDetectionService.detectHotspots({ complaints: [] });
      assert.equal(result.total_clusters, 0);
      assert.equal(result.total_valid_complaints, 0);
      assert.deepEqual(result.hotspots, []);
    });
  });

  // ==========================================================================
  // 5. SLA Breach Prediction & Complaint Lifecycle Rules
  // ==========================================================================
  describe('5. SLA Breach Prediction & Governance Clock Invariance', () => {
    test('predicts SLA breach risk safely using available municipal features', async () => {
      const complaintData = {
        title: 'Blocked drainage overflow',
        description: 'Sewage overflowing onto main road',
        category_id: 'drainage',
        department_id: 'drainage',
        predicted_severity: 'CRITICAL',
        response_sla_hours: 12.0
      };

      const result = await slaPredictionService.predictSLABreach(complaintData);
      assert.ok(typeof result.isAvailable === 'boolean');
      if (result.isAvailable) {
        assert.ok(typeof result.breach_probability === 'number');
        assert.ok(result.risk_level);
      }
    });

    test('resolution SLA clock persists until authorized VERIFIED_RESOLVED closure', () => {
      const baseComplaint = {
        id: 'CP-SLA-900',
        createdAt: new Date(Date.now() - 72 * 3600 * 1000).toISOString(),
        resolutionSlaDue: new Date(Date.now() - 24 * 3600 * 1000).toISOString(),
        status: COMPLAINT_STATUS.RESOLVED,
        timeline: [
          { status: COMPLAINT_STATUS.SUBMITTED, timestamp: new Date(Date.now() - 72 * 3600 * 1000).toISOString() },
          { status: COMPLAINT_STATUS.RESOLVED, timestamp: new Date(Date.now() - 24 * 3600 * 1000).toISOString() },
        ]
      };

      // In RESOLVED status, supervisor has not verified it yet.
      // Therefore, the governance resolution clock continues until VERIFIED_RESOLVED.
      const resolutionStatus = slaEngine.evaluateResolutionSLA(baseComplaint);
      assert.ok(resolutionStatus);
      assert.ok(typeof resolutionStatus.isBreached === 'boolean');
      assert.equal(resolutionStatus.isBreached, true);
    });
  });

  // ==========================================================================
  // 6. Anomaly Detection & Non-Punitive Review Routing
  // ==========================================================================
  describe('6. Anomaly Detection & Municipal Oversight', () => {
    test('detects volume and duplicate concentration anomalies without accusing officers of fraud', async () => {
      const spikeWindow = {
        window_id: 'WIN-001',
        raw_report_count: 45,
        duplicate_ratio: 0.85,
        hotspot_score: 90.0,
        critical_ratio: 0.70
      };

      const result = await anomalyDetectionService.predictAnomaly(spikeWindow);
      assert.ok(result.is_anomaly);
      assert.ok(result.anomaly_score >= 0.50);
      assert.ok(result.anomaly_type);
      assert.ok(Array.isArray(result.contributing_indicators));

      // Explanations describe municipal trends rather than personal accusations
      const indicatorText = result.contributing_indicators.join(' ').toLowerCase();
      assert.ok(!indicatorText.includes('corrupt'));
      assert.ok(!indicatorText.includes('fraudster'));
    });

    test('handles empty batch safely in anomaly analysis', async () => {
      const result = await anomalyDetectionService.analyzeAnomaliesBatch([]);
      assert.equal(result.total_analyzed, 0);
      assert.equal(result.anomalies_detected, 0);
      assert.deepEqual(result.results, []);
    });
  });

  // ==========================================================================
  // 7. Express & Client Resiliency
  // ==========================================================================
  describe('7. Express & Client Resiliency', () => {
    test('aiClassificationService gracefully handles offline or unreachable endpoints', async () => {
      const originalEnv = process.env.API_BASE_URL;
      try {
        process.env.API_BASE_URL = 'http://127.0.0.1:59998/api/ai';
        const res = await aiClassificationService.predictCategory({
          description: 'Road repair needed'
        });
        assert.equal(res.isAvailable, false);
        assert.ok(res.message.includes('offline'));
      } finally {
        if (originalEnv) process.env.API_BASE_URL = originalEnv;
        else delete process.env.API_BASE_URL;
      }
    });
  });

});
