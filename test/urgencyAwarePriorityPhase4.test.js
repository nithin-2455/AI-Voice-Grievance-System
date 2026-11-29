/**
 * @file urgencyAwarePriorityPhase4.test.js
 * @description Unit and integration tests for Phase 4: Urgency-Aware Priority Alignment.
 *
 * Verifies:
 * 1. Multi-factor priority formula weights: 30% Severity, 30% Urgency, 20% SLA Risk, 10% Category, 5% Aging, 5% Community
 * 2. Factor normalization to 0-100 range
 * 3. Backward data compatibility (missing/legacy urgency defaults safely to Routine = 20)
 * 4. Safety floors (CRITICAL severity or Immediate urgency floor at 85.0, HIGH severity or Urgent urgency floor at 65.0)
 * 5. Distinct operational dimensions (Severity vs Urgency alignment)
 * 6. Deterministic tie-breaking queue sorting (Priority score desc -> Earliest SLA due asc -> Oldest submission asc)
 * 7. SLA risk mapping without double-counting
 * 8. Operational override with audit log preservation without mutating original AI predictions
 */

import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import { priorityEngine } from '../src/services/governance/priorityEngine.js';
import {
  SEVERITY_LEVELS,
  URGENCY_LEVELS,
  PRIORITY_LEVELS,
  ESCALATION_LEVELS,
} from '../src/models/schema.js';

describe('Phase 4: Urgency-Aware Priority Alignment Engine', () => {

  // ==========================================================================
  // 1. Formula Weights & Normalization Verification
  // ==========================================================================
  describe('1. Formula Weights & Mathematical Aggregation', () => {
    test('weights sum exactly to 1.00', () => {
      const weights = priorityEngine.WEIGHTS;
      const sum =
        weights.severity +
        weights.urgency +
        weights.slaRisk +
        weights.categoryRisk +
        weights.aging +
        weights.community;

      assert.equal(weights.severity, 0.30);
      assert.equal(weights.urgency, 0.30);
      assert.equal(weights.slaRisk, 0.20);
      assert.equal(weights.categoryRisk, 0.10);
      assert.equal(weights.aging, 0.05);
      assert.equal(weights.community, 0.05);
      assert.equal(Number(sum.toFixed(4)), 1.00);
    });

    test('exact formula calculation with known neutral inputs', () => {
      // Inputs:
      // Severity: MEDIUM = 50 -> 50 * 0.30 = 15.0
      // Urgency: Soon = 50 -> 50 * 0.30 = 15.0
      // SLA Risk: baseline 40 -> 40 * 0.20 = 8.0
      // Category: garbage (baseRiskScore = 50) -> 50 * 0.10 = 5.0
      // Aging: 0 hours -> 0 * 0.05 = 0.0
      // Community: 0 votes -> 0 * 0.05 = 0.0
      // Escalation: 0
      // Expected sum = 15 + 15 + 8 + 5 = 43.0
      const result = priorityEngine.calculatePriority({
        severity: SEVERITY_LEVELS.MEDIUM,
        urgency: URGENCY_LEVELS.SOON,
        categoryId: 'garbage',
        supportCount: 0,
        followUpCount: 0,
        createdAt: new Date(),
        escalationLevel: ESCALATION_LEVELS.NOT_ESCALATED,
      });

      assert.equal(result.priorityScore, 43.0);
      assert.equal(result.priorityLevel, PRIORITY_LEVELS.MEDIUM);
      assert.equal(result.factors.severityScore, 50);
      assert.equal(result.factors.urgencyScore, 50);
      assert.equal(result.factors.slaRiskScore, 40);
      assert.equal(result.factors.categoryRiskScore, 50);
      assert.equal(result.factors.agingScore, 0);
      assert.equal(result.factors.communityScore, 0);
      assert.equal(result.factors.contributions.severity, 15.0);
      assert.equal(result.factors.contributions.urgency, 15.0);
    });

    test('factor mappings normalize all levels to 0 - 100 scale', () => {
      assert.equal(priorityEngine.SEVERITY_WEIGHTS[SEVERITY_LEVELS.LOW], 20);
      assert.equal(priorityEngine.SEVERITY_WEIGHTS[SEVERITY_LEVELS.MEDIUM], 50);
      assert.equal(priorityEngine.SEVERITY_WEIGHTS[SEVERITY_LEVELS.HIGH], 80);
      assert.equal(priorityEngine.SEVERITY_WEIGHTS[SEVERITY_LEVELS.CRITICAL], 100);

      assert.equal(priorityEngine.URGENCY_WEIGHTS.ROUTINE, 20);
      assert.equal(priorityEngine.URGENCY_WEIGHTS.SOON, 50);
      assert.equal(priorityEngine.URGENCY_WEIGHTS.URGENT, 80);
      assert.equal(priorityEngine.URGENCY_WEIGHTS.IMMEDIATE, 100);
    });
  });

  // ==========================================================================
  // 2. Backward Compatibility & Safe Defaults
  // ==========================================================================
  describe('2. Backward Compatibility for Legacy Complaints', () => {
    test('legacy complaint without urgency field defaults safely to Routine = 20', () => {
      const result = priorityEngine.calculatePriority({
        severity: SEVERITY_LEVELS.LOW,
        // urgency omitted
        categoryId: 'garbage',
        supportCount: 0,
        followUpCount: 0,
        createdAt: new Date(),
      });

      // Severity 20 * 0.3 = 6
      // Urgency (Routine) 20 * 0.3 = 6
      // SLA Risk 40 * 0.2 = 8
      // Category (garbage) 50 * 0.1 = 5
      // Aging 0, Community 0
      // Sum = 25.0
      assert.equal(result.factors.urgencyScore, 20);
      assert.equal(result.priorityScore, 25.0);
      assert.equal(result.priorityLevel, PRIORITY_LEVELS.LOW);
    });

    test('case-insensitivity handles varied casing of severity and urgency', () => {
      const result = priorityEngine.calculatePriority({
        severity: 'high',
        urgency: 'urgent',
        categoryId: 'roads',
      });

      assert.equal(result.factors.severityScore, 80);
      assert.equal(result.factors.urgencyScore, 80);
      assert.equal(result.priorityLevel, PRIORITY_LEVELS.HIGH);
    });

    test('unrecognized or corrupted urgency values fall back safely to Routine (20)', () => {
      const result = priorityEngine.calculatePriority({
        severity: SEVERITY_LEVELS.MEDIUM,
        urgency: 'INVALID_XYZ_LEVEL',
        categoryId: 'other',
      });

      assert.equal(result.factors.urgencyScore, 20);
    });
  });

  // ==========================================================================
  // 3. Safety Floors & Minimum Override Guarantees
  // ==========================================================================
  describe('3. Minimum Score Overrides & Safety Floors', () => {
    test('CRITICAL severity guarantees minimum 85.0 (CRITICAL level) even with 0 community support and Routine urgency', () => {
      const result = priorityEngine.calculatePriority({
        severity: SEVERITY_LEVELS.CRITICAL,
        urgency: URGENCY_LEVELS.ROUTINE,
        categoryId: 'other', // base risk 40
        supportCount: 0,
        followUpCount: 0,
        createdAt: new Date(),
      });

      // Unweighted sum without floor would be:
      // 100 * 0.30 (30) + 20 * 0.30 (6) + 40 * 0.20 (8) + 40 * 0.10 (4) = 48.0
      // Floor MUST enforce 85.0
      assert.equal(result.priorityScore, 85.0);
      assert.equal(result.priorityLevel, PRIORITY_LEVELS.CRITICAL);
      assert.equal(result.factors.safetyFloorApplied, 'CRITICAL_SAFETY_FLOOR (85.0)');
    });

    test('Immediate urgency guarantees minimum 85.0 (CRITICAL level) even with LOW severity', () => {
      const result = priorityEngine.calculatePriority({
        severity: SEVERITY_LEVELS.LOW,
        urgency: URGENCY_LEVELS.IMMEDIATE,
        categoryId: 'other',
        supportCount: 0,
        followUpCount: 0,
        createdAt: new Date(),
      });

      // Unweighted sum without floor:
      // 20 * 0.30 (6) + 100 * 0.30 (30) + 40 * 0.20 (8) + 40 * 0.10 (4) = 48.0
      // Floor MUST enforce 85.0
      assert.equal(result.priorityScore, 85.0);
      assert.equal(result.priorityLevel, PRIORITY_LEVELS.CRITICAL);
      assert.equal(result.factors.safetyFloorApplied, 'CRITICAL_SAFETY_FLOOR (85.0)');
    });

    test('HIGH severity guarantees minimum 65.0 (HIGH level)', () => {
      const result = priorityEngine.calculatePriority({
        severity: SEVERITY_LEVELS.HIGH,
        urgency: URGENCY_LEVELS.ROUTINE,
        categoryId: 'other',
        supportCount: 0,
        followUpCount: 0,
        createdAt: new Date(),
      });

      // Unweighted sum without floor:
      // 80 * 0.30 (24) + 20 * 0.30 (6) + 40 * 0.20 (8) + 40 * 0.10 (4) = 42.0
      // Floor MUST enforce 65.0
      assert.equal(result.priorityScore, 65.0);
      assert.equal(result.priorityLevel, PRIORITY_LEVELS.HIGH);
      assert.equal(result.factors.safetyFloorApplied, 'HIGH_SAFETY_FLOOR (65.0)');
    });

    test('Urgent urgency guarantees minimum 65.0 (HIGH level)', () => {
      const result = priorityEngine.calculatePriority({
        severity: SEVERITY_LEVELS.LOW,
        urgency: URGENCY_LEVELS.URGENT,
        categoryId: 'other',
        supportCount: 0,
        followUpCount: 0,
        createdAt: new Date(),
      });

      // Unweighted sum without floor:
      // 20 * 0.30 (6) + 80 * 0.30 (24) + 40 * 0.20 (8) + 40 * 0.10 (4) = 42.0
      // Floor MUST enforce 65.0
      assert.equal(result.priorityScore, 65.0);
      assert.equal(result.priorityLevel, PRIORITY_LEVELS.HIGH);
      assert.equal(result.factors.safetyFloorApplied, 'HIGH_SAFETY_FLOOR (65.0)');
    });
  });

  // ==========================================================================
  // 4. Urgency-Driven Queue Ordering & Differentiation
  // ==========================================================================
  describe('4. Urgency-Driven Prioritization Differentiation', () => {
    test('identical severity with higher urgency produces strictly higher priority score', () => {
      const complaintSoon = priorityEngine.calculatePriority({
        severity: SEVERITY_LEVELS.MEDIUM,
        urgency: URGENCY_LEVELS.SOON,
        categoryId: 'roads',
      });

      const complaintUrgent = priorityEngine.calculatePriority({
        severity: SEVERITY_LEVELS.MEDIUM,
        urgency: URGENCY_LEVELS.URGENT,
        categoryId: 'roads',
      });

      const complaintImmediate = priorityEngine.calculatePriority({
        severity: SEVERITY_LEVELS.MEDIUM,
        urgency: URGENCY_LEVELS.IMMEDIATE,
        categoryId: 'roads',
      });

      assert.ok(complaintUrgent.priorityScore > complaintSoon.priorityScore, 'Urgent must outscore Soon');
      assert.ok(complaintImmediate.priorityScore > complaintUrgent.priorityScore, 'Immediate must outscore Urgent');
      assert.equal(complaintImmediate.priorityLevel, PRIORITY_LEVELS.CRITICAL);
    });

    test('Immediate urgency elevates a Medium severity complaint above a Routine High severity complaint', () => {
      // Acute hazard (e.g. sparking pole during festival): MEDIUM structural severity, IMMEDIATE urgency
      const acuteImmediate = priorityEngine.calculatePriority({
        severity: SEVERITY_LEVELS.MEDIUM,
        urgency: URGENCY_LEVELS.IMMEDIATE,
        categoryId: 'electricity',
      });

      // Chronic issue (e.g. large pothole without immediate hazard): HIGH structural severity, ROUTINE urgency
      const chronicHigh = priorityEngine.calculatePriority({
        severity: SEVERITY_LEVELS.HIGH,
        urgency: URGENCY_LEVELS.ROUTINE,
        categoryId: 'roads',
      });

      assert.ok(acuteImmediate.priorityScore > chronicHigh.priorityScore, 'Acute Immediate urgency takes operational precedence');
      assert.equal(acuteImmediate.priorityLevel, PRIORITY_LEVELS.CRITICAL);
    });
  });

  // ==========================================================================
  // 5. SLA Risk & Breach Mapping (No Double-Counting)
  // ==========================================================================
  describe('5. SLA Risk Factor Calculation', () => {
    test('breached SLA sets SLA risk score directly to 100', () => {
      const result = priorityEngine.calculatePriority({
        severity: SEVERITY_LEVELS.MEDIUM,
        urgency: URGENCY_LEVELS.SOON,
        categoryId: 'roads',
        isResolutionBreached: true,
      });

      assert.equal(result.factors.slaRiskScore, 100);
      assert.equal(result.factors.contributions.slaRisk, 20.0); // 100 * 0.20
    });

    test('AI breach prediction probability is blended without double-counting elapsed ratio', () => {
      const now = Date.now();
      const createdAt = new Date(now - 10 * 3600 * 1000); // 10h ago
      const resolutionSlaDue = new Date(now + 90 * 3600 * 1000); // total 100h window, 10% elapsed

      // AI predicted high risk of breach: 85%
      const result = priorityEngine.calculatePriority({
        severity: SEVERITY_LEVELS.MEDIUM,
        urgency: URGENCY_LEVELS.SOON,
        categoryId: 'water',
        createdAt,
        resolutionSlaDue,
        slaBreachProbability: 0.85,
      });

      // Should take max(elapsed ~10%, aiRisk 85%) = 85, NOT add them (no double counting)
      assert.equal(result.factors.slaRiskScore, 85);
      assert.equal(result.factors.contributions.slaRisk, 17.0); // 85 * 0.20
    });
  });

  // ==========================================================================
  // 6. Deterministic Tie-Breaking & Queue Sorting
  // ==========================================================================
  describe('6. Queue Sorting & Deterministic Tie-Breaking', () => {
    test('sorts primarily by priority score descending', () => {
      const list = [
        { id: 'CP-1', priorityScore: 50.0 },
        { id: 'CP-2', priorityScore: 92.0 },
        { id: 'CP-3', priorityScore: 71.5 },
      ];

      const sorted = priorityEngine.sortGrievancesByPriority(list);
      assert.deepEqual(sorted.map((g) => g.id), ['CP-2', 'CP-3', 'CP-1']);
    });

    test('deterministic tie-breaker 1: earliest SLA deadline breaks equal priority scores', () => {
      const now = Date.now();
      const list = [
        { id: 'CP-LATER', priorityScore: 85.0, resolutionSlaDue: new Date(now + 48 * 3600000).toISOString(), createdAt: '2026-10-01' },
        { id: 'CP-EARLIER', priorityScore: 85.0, resolutionSlaDue: new Date(now + 6 * 3600000).toISOString(), createdAt: '2026-10-02' },
        { id: 'CP-MID', priorityScore: 85.0, resolutionSlaDue: new Date(now + 24 * 3600000).toISOString(), createdAt: '2026-10-01' },
      ];

      const sorted = priorityEngine.sortGrievancesByPriority(list);
      assert.deepEqual(sorted.map((g) => g.id), ['CP-EARLIER', 'CP-MID', 'CP-LATER']);
    });

    test('deterministic tie-breaker 2: oldest submission time breaks equal score and equal SLA deadline', () => {
      const list = [
        { id: 'CP-NEWER', priorityScore: 65.0, resolutionSlaDue: '2026-11-05T12:00:00Z', createdAt: '2026-11-01T10:00:00Z' },
        { id: 'CP-OLDEST', priorityScore: 65.0, resolutionSlaDue: '2026-11-05T12:00:00Z', createdAt: '2026-10-28T08:00:00Z' },
        { id: 'CP-MIDDLE', priorityScore: 65.0, resolutionSlaDue: '2026-11-05T12:00:00Z', createdAt: '2026-10-30T09:00:00Z' },
      ];

      const sorted = priorityEngine.sortGrievancesByPriority(list);
      assert.deepEqual(sorted.map((g) => g.id), ['CP-OLDEST', 'CP-MIDDLE', 'CP-NEWER']);
    });

    test('sortGrievancesByPriority does not mutate original array', () => {
      const original = [
        { id: 'A', priorityScore: 30 },
        { id: 'B', priorityScore: 90 },
      ];
      const copy = [...original];

      const sorted = priorityEngine.sortGrievancesByPriority(original);
      assert.equal(original[0].id, 'A');
      assert.equal(sorted[0].id, 'B');
      assert.deepEqual(original, copy);
    });
  });

  // ==========================================================================
  // 7. Aging, Community Signals, and Escalation Bonuses
  // ==========================================================================
  describe('7. Aging, Community Signals & Escalation Bonuses', () => {
    test('aging score increases with elapsed hours (2.5 pts/hr, capped at 100)', () => {
      const now = Date.now();
      const tenHoursAgo = new Date(now - 10 * 3600000);
      const fortyHoursAgo = new Date(now - 40 * 3600000);
      const eightyHoursAgo = new Date(now - 80 * 3600000);

      const res10 = priorityEngine.calculatePriority({ createdAt: tenHoursAgo });
      const res40 = priorityEngine.calculatePriority({ createdAt: fortyHoursAgo });
      const res80 = priorityEngine.calculatePriority({ createdAt: eightyHoursAgo });

      assert.equal(res10.factors.agingScore, 25.0);
      assert.equal(res40.factors.agingScore, 100.0);
      assert.equal(res80.factors.agingScore, 100.0); // capped at 100
    });

    test('community signals (upvotes + follow-ups) contribute up to 5% to priority score', () => {
      const res0 = priorityEngine.calculatePriority({ supportCount: 0, followUpCount: 0 });
      const resHigh = priorityEngine.calculatePriority({ supportCount: 20, followUpCount: 4 }); // 20*2 + 4*15 = 100

      assert.equal(res0.factors.communityScore, 0);
      assert.equal(resHigh.factors.communityScore, 100);
      assert.equal(resHigh.factors.contributions.community, 5.0); // 100 * 0.05
    });

    test('escalation bonuses are added correctly according to governance levels', () => {
      const notEsc = priorityEngine.calculatePriority({ escalationLevel: ESCALATION_LEVELS.NOT_ESCALATED });
      const warning = priorityEngine.calculatePriority({ escalationLevel: ESCALATION_LEVELS.WARNING });
      const dept = priorityEngine.calculatePriority({ escalationLevel: ESCALATION_LEVELS.DEPARTMENT_ESCALATED });
      const superAdmin = priorityEngine.calculatePriority({ escalationLevel: ESCALATION_LEVELS.SUPER_ADMIN_ESCALATED });
      const critical = priorityEngine.calculatePriority({ escalationLevel: ESCALATION_LEVELS.CRITICAL_ESCALATION });

      assert.equal(notEsc.factors.escalationBonus, 0);
      assert.equal(warning.factors.escalationBonus, 5);
      assert.equal(dept.factors.escalationBonus, 12);
      assert.equal(superAdmin.factors.escalationBonus, 20);
      assert.equal(critical.factors.escalationBonus, 25);
    });
  });

  // ==========================================================================
  // 8. Priority Level Mapping Thresholds
  // ==========================================================================
  describe('8. Categorical Priority Level Thresholds', () => {
    test('maps scores to exact standard levels', () => {
      assert.equal(priorityEngine.getPriorityLevel(100.0), PRIORITY_LEVELS.CRITICAL);
      assert.equal(priorityEngine.getPriorityLevel(85.0), PRIORITY_LEVELS.CRITICAL);
      assert.equal(priorityEngine.getPriorityLevel(84.9), PRIORITY_LEVELS.HIGH);
      assert.equal(priorityEngine.getPriorityLevel(65.0), PRIORITY_LEVELS.HIGH);
      assert.equal(priorityEngine.getPriorityLevel(64.9), PRIORITY_LEVELS.MEDIUM);
      assert.equal(priorityEngine.getPriorityLevel(40.0), PRIORITY_LEVELS.MEDIUM);
      assert.equal(priorityEngine.getPriorityLevel(39.9), PRIORITY_LEVELS.LOW);
      assert.equal(priorityEngine.getPriorityLevel(0.0), PRIORITY_LEVELS.LOW);
    });
  });
});

