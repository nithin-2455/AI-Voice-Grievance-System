/**
 * @file severityPredictionService.js
 * @description Frontend client service for CivicPulse AI Component 4 (Severity / Priority Prediction).
 * Communicates with the Express AI Coordinator (/api/ai/severity).
 * Includes conservative client-side fallback heuristic engine if the ML server is unreachable.
 * 
 * NOTE: Image evidence is handled as an administrative attachment flag;
 * this service does NOT perform pixel-level computer vision analysis.
 */

import { getApiUrl } from '../../config/apiConfig.js';

const getAiApiBaseUrl = () => getApiUrl('/api/ai');

// High-consequence acute emergency terms posing immediate threat to life, public safety, or critical infrastructure
export const ACUTE_HAZARD_KEYWORDS = [
  'live wire', 'snapped wire', 'sparking', 'electrocution', 'electric shock', 'high-voltage',
  'collapse', 'collapsed', 'caving in', 'cave-in', 'sinkhole',
  'explosion', 'exploded', 'fire', 'flames', 'blaze',
  'toxic', 'poisonous', 'chemical leak', 'gas leak', 'asphyxiation', 'suffocating',
  'fatal', 'fatality', 'casualty', 'unconscious', 'death', 'dying'
];

// Elevated civic disruption terms (significant community impact, but not an acute life-safety emergency)
export const ELEVATED_RISK_KEYWORDS = [
  'flooding', 'submerged', 'waterlogging', 'contamination', 'contaminated',
  'sewage backup', 'cholera', 'epidemic', 'burst pipe', 'major burst',
  'blocked ambulance', 'hospital access', 'deep crater', 'structural crack',
  'prolonged', 'chronic', 'weeks', 'months'
];

// Minor cosmetic terms indicating low severity
export const MINOR_COSMETIC_KEYWORDS = [
  'minor', 'cosmetic', 'paint', 'faded', 'scratch', 'scratched', 'slight', 'dim', 'loose gravel', 'dusty',
  'dustbin lid', 'bin lid', 'lid missing', 'plastic lid'
];

export const severityPredictionService = {
  /**
   * Generates a neutral, explainable rationale for AI-determined severity
   */
  generateSeverityReason({ predicted_severity, category_id, title = '', description = '', hasEvidence = false }) {
    const fullText = (title + ' ' + description).toLowerCase();
    const evidenceNote = hasEvidence ? ' Photographic evidence attached for officer verification.' : '';

    if (predicted_severity === 'CRITICAL') {
      if (fullText.includes('electric') || fullText.includes('wire') || fullText.includes('spark') || category_id === 'streetlights') {
        return `Critical public safety hazard: live electrical danger with acute life-safety risk.${evidenceNote}`;
      }
      if (fullText.includes('sewage') || fullText.includes('toxic') || fullText.includes('contaminat') || category_id === 'water' || category_id === 'drainage') {
        return `Critical sanitation emergency: acute contamination or major pipeline rupture.${evidenceNote}`;
      }
      if (fullText.includes('collapse') || fullText.includes('sinkhole') || fullText.includes('cave')) {
        return `Critical structural failure: severe roadway collapse or structural hazard posing imminent danger.${evidenceNote}`;
      }
      return `Critical municipal emergency with acute public safety hazard requiring immediate intervention.${evidenceNote}`;
    }

    if (predicted_severity === 'HIGH') {
      if (fullText.includes('pothole') || category_id === 'roads') {
        return `High-priority roadway defect causing significant disruption or vehicle safety concern.${evidenceNote}`;
      }
      if (category_id === 'streetlights' || fullText.includes('dark')) {
        return `High-priority illumination outage affecting safety along public transit route.${evidenceNote}`;
      }
      if (category_id === 'garbage' || fullText.includes('waste')) {
        return `Substantial waste accumulation causing elevated public hygiene concern.${evidenceNote}`;
      }
      return `High-impact municipal issue with substantial community disruption scheduled for expedited review.${evidenceNote}`;
    }

    if (predicted_severity === 'MEDIUM') {
      return `Standard civic maintenance issue with moderate local impact scheduled for routine municipal workflow.${evidenceNote}`;
    }

    return `Low-priority minor or localized maintenance issue scheduled for routine municipal servicing.${evidenceNote}`;
  },

  /**
   * Predict severity level for a municipal complaint
   * @param {Object} complaint - { title, description, category_id, department_code, district, village, evidenceCount, mediaUrls, support_count, master_issue_count, hotspot_priority }
   * @param {Object} options - Additional operational overrides
   * @returns {Promise<Object>} Severity prediction result with fallback support and explainability metadata
   */
  async predictSeverity(complaint = {}, options = {}) {
    const {
      title = '',
      description = '',
      district = 'Salem',
      support_count = 0,
      master_issue_count = 1,
      hotspot_priority = 0.0,
      evidenceCount = 0,
      mediaUrls = [],
    } = complaint;

    const category_id = complaint.category_id || complaint.categoryId || complaint.category || (complaint.departmentId === 'electricity' ? 'streetlights' : complaint.departmentId) || 'other';
    const department_code = complaint.department_code || complaint.departmentCode || (complaint.departmentId === 'electricity' ? 'DEPT_STREETLIGHTS' : complaint.departmentId === 'roads' ? 'DEPT_ROADS' : complaint.departmentId === 'water' ? 'DEPT_WATER' : complaint.departmentId === 'drainage' ? 'DEPT_DRAINAGE' : complaint.departmentId === 'garbage' ? 'DEPT_GARBAGE' : 'DEPT_GENERAL');

    const effectiveEvidenceCount = evidenceCount || (options && options.evidenceCount) || (mediaUrls ? mediaUrls.length : 0);
    const hasEvidence = Boolean(
      effectiveEvidenceCount > 0 ||
      (mediaUrls && mediaUrls.length > 0) ||
      complaint.hasEvidence ||
      complaint.has_evidence ||
      (options && (options.hasEvidence || (options.mediaUrls && options.mediaUrls.length > 0)))
    );

    if (!description && !title) {
      const pred = 'MEDIUM';
      const reason = 'No complaint text provided. Defaulting to conservative municipal review baseline.';

      return {
        isAvailable: true,
        severity: pred,
        predicted_severity: pred,
        aiSeverity: pred,
        confidence: 0.35,
        aiSeverityConfidence: 0.35,
        severityReason: reason,
        recommended_action: 'Standard Review',
        isFallback: true,
        isCalibratedConfidence: false,
        isLowConfidence: true,
        multimodalSignals: {
          textAnalyzed: false,
          evidenceAttached: hasEvidence,
          evidenceCount: effectiveEvidenceCount,
          imageAnalysisType: 'ATTACHMENT_FLAG_ONLY',
          hasComputerVision: false,
        },
        message: 'No description text provided for AI analysis.',
      };
    }

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 3500);

      const response = await fetch(`${getAiApiBaseUrl()}/severity`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          title: title.trim(),
          description: description.trim(),
          category_id,
          department_code,
          district,
          support_count,
          master_issue_count,
          hotspot_priority,
          has_evidence: hasEvidence,
          problem_duration: complaint.problemDuration || complaint.problem_duration || options.problem_duration || options.problemDuration || '',
        }),
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      if (!response.ok) {
        throw new Error(`ML API returned status ${response.status}`);
      }

      const data = await response.json();
      const pred = data.predicted_severity || 'MEDIUM';
      const conf = typeof data.confidence === 'number' ? Number(data.confidence.toFixed(4)) : 0.50;

      const reason = data.explanation || this.generateSeverityReason({
        predicted_severity: pred,
        category_id,
        title,
        description,
        hasEvidence,
      });

      return {
        isAvailable: true,
        isFallback: false,
        isCalibratedConfidence: true,
        ...data,
        severity: pred,
        predicted_severity: pred,
        aiSeverity: pred,
        confidence: conf,
        aiSeverityConfidence: conf,
        severityReason: reason,
        multimodalSignals: {
          textAnalyzed: true,
          evidenceAttached: hasEvidence,
          evidenceCount: effectiveEvidenceCount,
          imageAnalysisType: 'ATTACHMENT_FLAG_ONLY',
          hasComputerVision: false,
        },
      };
    } catch (err) {
      console.warn('AI Severity API offline/timeout. Executing conservative JS client fallback engine.', err.message);

      // Conservative JS Client Fallback Engine
      // Evaluates explicit risk indicators without hardcoded category-to-severity forcing
      const fullText = (title + ' ' + description).toLowerCase();

      let acuteMatches = 0;
      ACUTE_HAZARD_KEYWORDS.forEach((kw) => {
        if (fullText.includes(kw)) acuteMatches++;
      });

      let elevatedMatches = 0;
      ELEVATED_RISK_KEYWORDS.forEach((kw) => {
        if (fullText.includes(kw)) elevatedMatches++;
      });

      let minorMatches = 0;
      MINOR_COSMETIC_KEYWORDS.forEach((kw) => {
        if (fullText.includes(kw)) minorMatches++;
      });

      let predSeverity = 'MEDIUM'; // Safe municipal default baseline
      let recommendedAction = 'Standard Municipal Review (Client Fallback)';

      if (acuteMatches >= 1) {
        predSeverity = 'CRITICAL';
        recommendedAction = 'IMMEDIATE FIELD SAFETY CHECK (Client Fallback)';
      } else if (elevatedMatches >= 1) {
        predSeverity = 'HIGH';
        recommendedAction = 'Expedited Field Inspection (Client Fallback)';
      } else if (minorMatches >= 1 && acuteMatches === 0 && elevatedMatches === 0) {
        predSeverity = 'LOW';
        recommendedAction = 'Routine Scheduled Maintenance (Client Fallback)';
      }

      // Conservative uncalibrated fallback confidence: do not present as calibrated model output
      const fallbackConfidence = 0.45;

      const probabilities = {
        LOW: predSeverity === 'LOW' ? 0.45 : (predSeverity === 'MEDIUM' ? 0.25 : 0.10),
        MEDIUM: predSeverity === 'MEDIUM' ? 0.45 : (predSeverity === 'LOW' ? 0.35 : 0.20),
        HIGH: predSeverity === 'HIGH' ? 0.45 : (predSeverity === 'CRITICAL' ? 0.30 : 0.20),
        CRITICAL: predSeverity === 'CRITICAL' ? 0.45 : 0.10,
      };

      const reason = this.generateSeverityReason({
        predicted_severity: predSeverity,
        category_id,
        title,
        description,
        hasEvidence,
      });

      return {
        isAvailable: true,
        isFallback: true,
        isCalibratedConfidence: false,
        severity: predSeverity,
        predicted_severity: predSeverity,
        aiSeverity: predSeverity,
        confidence: fallbackConfidence,
        aiSeverityConfidence: fallbackConfidence,
        severityReason: reason,
        recommended_action: recommendedAction,
        class_probabilities: probabilities,
        multimodalSignals: {
          textAnalyzed: true,
          evidenceAttached: hasEvidence,
          evidenceCount: effectiveEvidenceCount,
          imageAnalysisType: 'ATTACHMENT_FLAG_ONLY',
          hasComputerVision: false,
        },
        modelVersion: '1.0.0-js-conservative-fallback',
      };
    }
  },
};

export default severityPredictionService;
