/**
 * @file priorityEngine.js
 * @description Centralized Urgency-Aware Priority Governance Engine.
 * Implements multi-factor priority scoring incorporating severity, urgency,
 * SLA risk, category risk, complaint aging, and community signals.
 *
 * Formula:
 * Priority Score = (Severity * 0.30) + (Urgency * 0.30) + (SLA Risk * 0.20)
 *                + (Category Risk * 0.10) + (Aging * 0.05) + (Community * 0.05)
 *                + Escalation Bonuses
 */

import {
  CATEGORIES,
  SEVERITY_LEVELS,
  URGENCY_LEVELS,
  PRIORITY_LEVELS,
  ESCALATION_LEVELS,
} from '../../models/schema.js';

export const priorityEngine = {
  /**
   * Severity factor weight mapping (normalized 0 - 100)
   */
  SEVERITY_WEIGHTS: {
    [SEVERITY_LEVELS.CRITICAL]: 100,
    [SEVERITY_LEVELS.HIGH]: 80,
    [SEVERITY_LEVELS.MEDIUM]: 50,
    [SEVERITY_LEVELS.LOW]: 20,
  },

  /**
   * Urgency factor weight mapping (normalized 0 - 100)
   */
  URGENCY_WEIGHTS: {
    IMMEDIATE: 100,
    URGENT: 80,
    SOON: 50,
    ROUTINE: 20,
  },

  /**
   * Normalized factor formula weights
   */
  WEIGHTS: {
    severity: 0.30,
    urgency: 0.30,
    slaRisk: 0.20,
    categoryRisk: 0.10,
    aging: 0.05,
    community: 0.05,
  },

  /**
   * Calculates comprehensive multi-factor priority score
   * @param {Object} params
   * @param {string} [params.severity] - LOW, MEDIUM, HIGH, CRITICAL (default: MEDIUM)
   * @param {string} [params.urgency] - Routine, Soon, Urgent, Immediate (default: Routine)
   * @param {string} [params.categoryId] - Category ID (default: other)
   * @param {number} [params.supportCount] - Citizen support / upvotes
   * @param {number} [params.followUpCount] - Citizen "Still Not Resolved" follow-ups
   * @param {string|Date} [params.createdAt] - Grievance creation date/time
   * @param {string} [params.escalationLevel] - Governance escalation level
   * @param {boolean} [params.isResolutionBreached] - Whether resolution SLA is breached
   * @param {string|Date|null} [params.resolutionSlaDue] - SLA deadline timestamp
   * @param {number|null} [params.resolutionSlaHours] - Total resolution SLA window in hours
   * @param {number|null} [params.slaBreachProbability] - AI-predicted breach probability (0.0 - 1.0)
   * @returns {Object} { priorityScore, priorityLevel, factors }
   */
  calculatePriority({
    severity = SEVERITY_LEVELS.MEDIUM,
    urgency = URGENCY_LEVELS.ROUTINE,
    categoryId = 'other',
    supportCount = 0,
    followUpCount = 0,
    createdAt = new Date(),
    escalationLevel = ESCALATION_LEVELS.NOT_ESCALATED,
    isResolutionBreached = false,
    resolutionSlaDue = null,
    resolutionSlaHours = null,
    slaBreachProbability = null,
  } = {}) {
    // 1. Severity Factor (0 - 100, weight 0.30)
    const normSeverity = String(severity || SEVERITY_LEVELS.MEDIUM).toUpperCase();
    const severityScore = this.SEVERITY_WEIGHTS[normSeverity] || 50;

    // 2. Urgency Factor (0 - 100, weight 0.30)
    // Backward compatibility: complaints without urgency safely default to Routine (20)
    const normUrgency = String(urgency || URGENCY_LEVELS.ROUTINE).toUpperCase();
    const urgencyScore = this.URGENCY_WEIGHTS[normUrgency] || 20;

    // 3. SLA Risk Factor (0 - 100, weight 0.20)
    // Combines resolution breach status, elapsed SLA ratio, and AI breach risk without double counting
    let slaRiskScore = 40; // baseline neutral
    if (isResolutionBreached) {
      slaRiskScore = 100;
    } else {
      const nowMs = Date.now();
      const createdMs = new Date(createdAt).getTime();

      let elapsedPercent = 40;
      if (resolutionSlaDue) {
        const dueMs = new Date(resolutionSlaDue).getTime();
        const totalWindow = dueMs - createdMs;
        if (totalWindow > 0) {
          const elapsed = nowMs - createdMs;
          elapsedPercent = Math.min(100, Math.max(0, (elapsed / totalWindow) * 100));
        }
      } else if (resolutionSlaHours && resolutionSlaHours > 0) {
        const elapsedHours = Math.max(0, (nowMs - createdMs) / (1000 * 3600));
        elapsedPercent = Math.min(100, Math.max(0, (elapsedHours / resolutionSlaHours) * 100));
      }

      if (slaBreachProbability != null && typeof slaBreachProbability === 'number') {
        const aiRiskPercent = Math.min(100, Math.max(0, slaBreachProbability * 100));
        slaRiskScore = Math.max(elapsedPercent, aiRiskPercent);
      } else {
        slaRiskScore = elapsedPercent;
      }
    }
    slaRiskScore = Math.min(100, Math.max(0, slaRiskScore));

    // 4. Category Risk Factor (0 - 100, weight 0.10)
    const catKey = (categoryId || 'other').toUpperCase();
    const catConfig = CATEGORIES[catKey] || CATEGORIES.OTHER;
    const categoryRiskScore = Math.min(100, Math.max(0, catConfig.baseRiskScore ?? 50));

    // 5. Aging Factor (0 - 100, weight 0.05)
    // 2.5 pts per elapsed hour, capped at 100 (40 hours)
    const elapsedHours = Math.max(0, (Date.now() - new Date(createdAt).getTime()) / (1000 * 3600));
    const agingScore = Math.min(100, Math.max(0, elapsedHours * 2.5));

    // 6. Community Signal Factor (0 - 100, weight 0.05)
    // 1 upvote = +2 pts, 1 follow-up = +15 pts, capped at 100
    const communityScore = Math.min(100, Math.max(0, (supportCount || 0) * 2 + (followUpCount || 0) * 15));

    // 7. Escalation Bonus (additive, preserves existing policy)
    let escalationBonus = 0;
    if (escalationLevel === ESCALATION_LEVELS.CRITICAL_ESCALATION) {
      escalationBonus = 25;
    } else if (escalationLevel === ESCALATION_LEVELS.SUPER_ADMIN_ESCALATED) {
      escalationBonus = 20;
    } else if (escalationLevel === ESCALATION_LEVELS.DEPARTMENT_ESCALATED) {
      escalationBonus = 12;
    } else if (escalationLevel === ESCALATION_LEVELS.WARNING) {
      escalationBonus = 5;
    }

    // Weighted aggregation: 30% Severity + 30% Urgency + 20% SLA Risk + 10% Category Risk + 5% Aging + 5% Community + Bonus
    const unweightedSum =
      severityScore * this.WEIGHTS.severity +
      urgencyScore * this.WEIGHTS.urgency +
      slaRiskScore * this.WEIGHTS.slaRisk +
      categoryRiskScore * this.WEIGHTS.categoryRisk +
      agingScore * this.WEIGHTS.aging +
      communityScore * this.WEIGHTS.community +
      escalationBonus;

    let rawScore = unweightedSum;
    let safetyFloorApplied = null;

    // Safety Floor Overrides:
    // 1. Any CRITICAL severity or Immediate urgency is guaranteed a minimum score of 85.0 (CRITICAL level)
    if (normSeverity === 'CRITICAL' || normUrgency === 'IMMEDIATE') {
      if (rawScore < 85.0) {
        rawScore = 85.0;
        safetyFloorApplied = 'CRITICAL_SAFETY_FLOOR (85.0)';
      }
    }
    // 2. Any HIGH severity or Urgent urgency is guaranteed a minimum score of 65.0 (HIGH level)
    else if (normSeverity === 'HIGH' || normUrgency === 'URGENT') {
      if (rawScore < 65.0) {
        rawScore = 65.0;
        safetyFloorApplied = 'HIGH_SAFETY_FLOOR (65.0)';
      }
    }

    // Clamp score to maximum 100.0
    const priorityScore = Number(Math.min(100.0, Math.max(0, rawScore)).toFixed(1));
    const priorityLevel = this.getPriorityLevel(priorityScore);

    return {
      priorityScore,
      priorityLevel,
      factors: {
        severityScore,
        urgencyScore,
        slaRiskScore: Number(slaRiskScore.toFixed(1)),
        categoryRiskScore,
        agingScore: Number(agingScore.toFixed(1)),
        communityScore,
        escalationBonus,
        weights: { ...this.WEIGHTS },
        contributions: {
          severity: Number((severityScore * this.WEIGHTS.severity).toFixed(1)),
          urgency: Number((urgencyScore * this.WEIGHTS.urgency).toFixed(1)),
          slaRisk: Number((slaRiskScore * this.WEIGHTS.slaRisk).toFixed(1)),
          categoryRisk: Number((categoryRiskScore * this.WEIGHTS.categoryRisk).toFixed(1)),
          aging: Number((agingScore * this.WEIGHTS.aging).toFixed(1)),
          community: Number((communityScore * this.WEIGHTS.community).toFixed(1)),
          escalationBonus,
        },
        safetyFloorApplied,
      },
    };
  },

  /**
   * Maps numerical priority score to clear categorical level
   * @param {number} score - Priority score 0 to 100
   * @returns {string} CRITICAL | HIGH | MEDIUM | LOW
   */
  getPriorityLevel(score) {
    if (score >= 85.0) return PRIORITY_LEVELS.CRITICAL;
    if (score >= 65.0) return PRIORITY_LEVELS.HIGH;
    if (score >= 40.0) return PRIORITY_LEVELS.MEDIUM;
    return PRIORITY_LEVELS.LOW;
  },

  /**
   * Sorts grievances for officer queues using deterministic tie-breakers:
   * 1. Priority score descending (highest priority first)
   * 2. Deterministic Tie-Breaker 1: Earliest resolution SLA deadline (resolutionSlaDue ascending)
   * 3. Deterministic Tie-Breaker 2: Oldest submission time (createdAt ascending)
   *
   * @param {Array<Object>} grievances - List of grievance records
   * @returns {Array<Object>} New sorted list
   */
  sortGrievancesByPriority(grievances) {
    if (!Array.isArray(grievances)) return [];

    return [...grievances].sort((a, b) => {
      // 1. Primary: Priority Score descending
      const scoreA = Number(a?.priorityScore ?? 0);
      const scoreB = Number(b?.priorityScore ?? 0);
      if (scoreB !== scoreA) {
        return scoreB - scoreA;
      }

      // 2. Deterministic Tie-Breaker 1: Earliest SLA Due date
      const slaA = a?.resolutionSlaDue ? new Date(a.resolutionSlaDue).getTime() : null;
      const slaB = b?.resolutionSlaDue ? new Date(b.resolutionSlaDue).getTime() : null;
      if (slaA !== null && slaB !== null && slaA !== slaB) {
        return slaA - slaB; // Earliest deadline first
      }
      if (slaA !== null && slaB === null) return -1;
      if (slaA === null && slaB !== null) return 1;

      // 3. Deterministic Tie-Breaker 2: Oldest submission time (createdAt ascending)
      const createdA = a?.createdAt ? new Date(a.createdAt).getTime() : 0;
      const createdB = b?.createdAt ? new Date(b.createdAt).getTime() : 0;
      return createdA - createdB;
    });
  },

  /**
   * Convenient helper to get or recalculate factor breakdown for a grievance
   * @param {Object} grievance
   * @returns {Object} factors breakdown
   */
  getFactorBreakdown(grievance) {
    if (!grievance) return null;
    if (grievance.priorityFactors) return grievance.priorityFactors;

    const calc = this.calculatePriority({
      severity: grievance.severity || grievance.aiSeverity,
      urgency: grievance.urgency || grievance.aiUrgency,
      categoryId: grievance.categoryId,
      supportCount: grievance.supportCount,
      followUpCount: grievance.followUpCount,
      createdAt: grievance.createdAt,
      escalationLevel: grievance.escalationLevel,
      isResolutionBreached: grievance.isResolutionBreached,
      resolutionSlaDue: grievance.resolutionSlaDue,
      resolutionSlaHours: grievance.resolutionSlaHours,
      slaBreachProbability: grievance.aiSlaPrediction?.breachProbability,
    });
    return calc.factors;
  },
};
