/**
 * @file urgencyPredictionService.js
 * @description Frontend client service for NagarMitra AI Component (AI-Predicted Urgency Engine).
 * Implements straightforward, explainable 3-level urgency rules:
 * - Urgent: Immediate danger or serious public risk (e.g. open manhole, live electrical wire, dangerous flooding).
 * - Soon: Needs timely attention but has no immediate danger (e.g. overflowing garbage, broken streetlight).
 * - Routine: Can follow the normal queue (e.g. minor pothole, damaged public bench).
 *
 * NOTE: Urgency is evaluated based on non-image complaint text only. Image pixels are NOT analyzed.
 */

import { getApiUrl } from '../../config/apiConfig.js';

const getAiApiBaseUrl = () => getApiUrl('/api/ai');

// Standard 3 Urgency Levels (with legacy Immediate alias)
export const URGENCY_LEVELS = {
  ROUTINE: 'Routine',
  SOON: 'Soon',
  URGENT: 'Urgent',
  // Backward compatibility alias for legacy Phase 4 records and tests
  IMMEDIATE: 'Immediate',
};

/**
 * Clearly documented set of danger keywords and phrases indicating immediate danger or serious public risk.
 * Examples: open manhole, live electrical wire, dangerous flooding, road collapse, gas leak.
 */
export const DANGER_KEYWORDS = [
  'open manhole',
  'manhole open',
  'missing manhole cover',
  'uncovered manhole',
  'live wire',
  'snapped wire',
  'live electrical wire',
  'sparking',
  'electric shock',
  'electrocution',
  'high-voltage',
  'dangerous flooding',
  'flooding',
  'submerged',
  'waterlogging',
  'cave-in',
  'sinkhole',
  'collapse',
  'collapsed',
  'gas leak',
  'chemical leak',
  'explosion',
  'fire',
  'flames',
  'blaze',
  'toxic',
  'poisonous',
  'unconscious',
  'severe illness',
  'cholera',
  'contaminated water',
  'water contamination',
  'burst pipe',
  'major burst',
  'sewage backup',
  'sewage overflow',
];

/**
 * Keywords and phrases indicating a problem needing timely attention but without immediate danger.
 * Examples: overflowing garbage, broken streetlight, leaking pipe, pothole, clogged drain.
 */
export const TIMELY_ATTENTION_KEYWORDS = [
  'overflowing garbage',
  'garbage overflow',
  'garbage dump',
  'waste accumulation',
  'uncollected garbage',
  'trash dump',
  'broken streetlight',
  'streetlight broken',
  'streetlight not working',
  'street light off',
  'fused bulb',
  'dark street',
  'street light',
  'streetlight',
  'water leakage',
  'water leak',
  'leaking pipe',
  'pipe leak',
  'low water pressure',
  'water supply',
  'clogged drain',
  'blocked drain',
  'drain blockage',
  'drain',
  'pothole',
  'road damage',
  'cracked road',
  'damaged road',
  'road obstruction',
  'traffic signal',
  'stagnant water',
];

/**
 * Routine civic maintenance indicators indicating minor, cosmetic, or standard queue items.
 * Examples: minor pothole, damaged public bench, cosmetic, faded paint, loose gravel, litter.
 */
export const ROUTINE_KEYWORDS = [
  'minor pothole',
  'small pothole',
  'damaged public bench',
  'broken bench',
  'public bench',
  'park bench',
  'bench',
  'minor',
  'cosmetic',
  'paint',
  'faded',
  'scratch',
  'scratched',
  'slight',
  'dim',
  'loose gravel',
  'dusty',
  'sticker',
  'leaf',
  'leaves',
  'litter',
  'dustbin lid',
  'trash can lid',
  'bin lid',
  'lid missing',
  'plastic lid',
  'pruning',
  'grass trimming',
];

// Kept for backward compatibility with external utility callers
export function parseDurationInfo(val = '', text = '') {
  const candidates = [];
  if (val != null && String(val).trim()) candidates.push(String(val).toLowerCase().trim());
  if (text != null && String(text).trim()) candidates.push(String(text).toLowerCase().trim());

  for (const target of candidates) {
    const mMonth = target.match(/(\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\s*(?:months?|mths?)/i);
    if (mMonth) {
      const num = parseInt(mMonth[1], 10) || 1;
      return { durationDays: num * 30, hasDuration: true };
    }
    const mWeek = target.match(/(\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\s*(?:weeks?|wks?)/i);
    if (mWeek) {
      const num = parseInt(mWeek[1], 10) || 1;
      return { durationDays: num * 7, hasDuration: true };
    }
    const mDay = target.match(/(\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\s*(?:days?)/i);
    if (mDay) {
      const num = parseInt(mDay[1], 10) || 1;
      return { durationDays: num, hasDuration: true };
    }
    const mHour = target.match(/(\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|few)\s*(?:hours?|hrs?)/i);
    if (mHour) {
      const num = mHour[1] === 'few' ? 2 : (parseInt(mHour[1], 10) || 2);
      return { durationDays: Math.round((num / 24) * 100) / 100, hasDuration: true };
    }
    if (target.includes('immediate') || target.includes('emergency')) {
      return { durationDays: 0.1, hasDuration: true };
    }
  }
  return { durationDays: 0, hasDuration: false };
}

/**
 * Evaluates straightforward, explainable rules for complaint text:
 * 1. Immediate danger detected -> Urgent
 * 2. Problem needing timely attention detected -> Soon
 * 3. Otherwise -> Routine
 */
export function evaluateUrgencyRules(text = '') {
  const cleanText = String(text || '').toLowerCase().trim();
  if (!cleanText) {
    return {
      urgency: URGENCY_LEVELS.ROUTINE,
      urgencyExplanation: 'No complaint description provided; scheduled for normal operational queue.',
      matchedRule: 'EMPTY_TEXT',
    };
  }

  // 1. Analyze description using documented danger keywords/phrases
  const matchedDanger = DANGER_KEYWORDS.find((kw) => cleanText.includes(kw));
  if (matchedDanger) {
    return {
      urgency: URGENCY_LEVELS.URGENT,
      urgencyExplanation: `[Urgent] Immediate danger or serious public risk detected (${matchedDanger}). Requires urgent attention.`,
      matchedRule: 'DANGER_KEYWORD',
      matchedKeyword: matchedDanger,
    };
  }

  // Check if explicit routine / cosmetic item is specified (e.g. minor pothole, public bench)
  const matchedRoutine = ROUTINE_KEYWORDS.find((kw) => cleanText.includes(kw));
  if (matchedRoutine) {
    return {
      urgency: URGENCY_LEVELS.ROUTINE,
      urgencyExplanation: `[Routine] Routine civic maintenance item (${matchedRoutine}); follows normal operational queue.`,
      matchedRule: 'ROUTINE_KEYWORD',
      matchedKeyword: matchedRoutine,
    };
  }

  // 2. Analyze if complaint indicates a problem needing timely attention
  const matchedTimely = TIMELY_ATTENTION_KEYWORDS.find((kw) => cleanText.includes(kw));
  if (matchedTimely) {
    return {
      urgency: URGENCY_LEVELS.SOON,
      urgencyExplanation: `[Soon] Needs timely attention for municipal repair (${matchedTimely}), but presents no immediate danger.`,
      matchedRule: 'TIMELY_KEYWORD',
      matchedKeyword: matchedTimely,
    };
  }

  // 3. Otherwise suggest Routine
  return {
    urgency: URGENCY_LEVELS.ROUTINE,
    urgencyExplanation: '[Routine] Standard civic maintenance item with no immediate danger; follows normal operational queue.',
    matchedRule: 'DEFAULT_ROUTINE',
  };
}

export const urgencyPredictionService = {
  /**
   * Predict urgency level for a municipal complaint using straightforward explainable rules.
   * @param {Object} complaint - { title, description, categoryId, departmentId, mediaUrls, ... }
   * @param {Object} options - Additional operational overrides
   * @returns {Promise<Object>} Simplified urgency assessment
   */
  async predictUrgency(complaint = {}, options = {}) {
    const title = complaint.title || '';
    const description = complaint.description || '';
    const combinedText = `${title} ${description}`.trim();

    const mediaUrls = complaint.mediaUrls || (options && options.mediaUrls) || [];
    const hasEvidence = Boolean(
      (mediaUrls && mediaUrls.length > 0) ||
      complaint.hasEvidence ||
      complaint.has_evidence ||
      (options && options.hasEvidence)
    );

    // Apply explainable local rules
    const ruleResult = evaluateUrgencyRules(combinedText);

    // Try server if accessible, otherwise ruleResult serves directly
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 2000);

      const response = await fetch(`${getAiApiBaseUrl()}/urgency`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          title,
          description,
          category_id: complaint.categoryId || complaint.category_id || 'other',
          department_code: complaint.departmentId || complaint.department_code || 'DEPT_GENERAL',
          has_evidence: hasEvidence,
        }),
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      if (response.ok) {
        const data = await response.json();
        const serverUrgency = data.urgency === 'Immediate' ? URGENCY_LEVELS.URGENT : (data.urgency || ruleResult.urgency);
        return {
          isAvailable: true,
          urgency: serverUrgency,
          urgencyExplanation: data.urgencyExplanation || ruleResult.urgencyExplanation,
          evidenceMetadata: {
            hasEvidence,
            hasComputerVision: false,
            note: 'Urgency assessment is based on non-image text only; image pixels were not analyzed.',
          },
          predictionTimestamp: new Date().toISOString(),
        };
      }
    } catch {
      // Graceful fallback to local explainable rule engine
    }

    return {
      isAvailable: true,
      urgency: ruleResult.urgency,
      urgencyExplanation: ruleResult.urgencyExplanation,
      isFallback: true,
      evidenceMetadata: {
        hasEvidence,
        hasComputerVision: false,
        note: 'Urgency assessment is based on non-image text only; image pixels were not analyzed.',
      },
      predictionTimestamp: new Date().toISOString(),
    };
  },
};

export default urgencyPredictionService;
