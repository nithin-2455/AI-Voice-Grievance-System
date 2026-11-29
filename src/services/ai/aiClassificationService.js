/**
 * @file aiClassificationService.js
 * @description Frontend client service for CivicPulse AI Component 1 (Complaint Classification).
 * Communicates with the Express AI Coordinator (/api/ai/predict).
 * Implements non-blocking graceful fallback if the ML server is unreachable.
 */

import { getApiUrl } from '../../config/apiConfig.js';

let customThreshold = null;

export const getConfidenceThreshold = () => {
  if (customThreshold !== null) return customThreshold;
  if (typeof process !== 'undefined' && process.env?.AI_CONFIDENCE_THRESHOLD) {
    const val = parseFloat(process.env.AI_CONFIDENCE_THRESHOLD);
    if (!isNaN(val)) return val;
  }
  if (typeof import.meta !== 'undefined' && import.meta.env?.VITE_AI_CONFIDENCE_THRESHOLD) {
    const val = parseFloat(import.meta.env.VITE_AI_CONFIDENCE_THRESHOLD);
    if (!isNaN(val)) return val;
  }
  return 0.40;
};

export const setConfidenceThreshold = (threshold) => {
  if (typeof threshold === 'number' && threshold >= 0 && threshold <= 1) {
    customThreshold = threshold;
  }
};

const getAiApiBaseUrl = () => getApiUrl('/api/ai');

export const aiClassificationService = {
  getConfidenceThreshold,
  setConfidenceThreshold,

  /**
   * Predict department and category for a citizen complaint
   * @param {Object} params - { description, title }
   * @returns {Promise<Object>} Prediction result or fallback status
   */
  async predictCategory({ description = '', title = '' }) {
    const threshold = getConfidenceThreshold();
    const cleanTitle = (title || '').trim();
    const cleanDesc = (description || '').trim();
    const combined = `${cleanTitle} ${cleanDesc}`.trim();

    if (!combined) {
      return {
        isAvailable: true,
        category: 'other',
        categoryName: 'Other / New Issue',
        department: 'other',
        departmentName: 'General Municipal Operations',
        departmentCode: 'DEPT_GENERAL',
        confidence: 0.0,
        isLowConfidence: true,
        confidenceThreshold: threshold,
        recommendationNote: 'Low confidence – Manual department selection required.',
        modelVersion: '1.0.0',
        isFallback: true,
        message: 'Description text is required for AI analysis.',
      };
    }

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 3500);

      const response = await fetch(`${getAiApiBaseUrl()}/predict`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          title: title.trim(),
          description: description.trim(),
        }),
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      if (!response.ok) {
        throw new Error(`ML API returned status ${response.status}`);
      }

      const data = await response.json();
      const confidence = typeof data.confidence === 'number' ? data.confidence : 0.0;
      const isLowConfidence = Boolean(data.isLowConfidence ?? (confidence < (data.confidenceThreshold ?? threshold)));

      return {
        isAvailable: true,
        category: data.category || 'other',
        categoryName: data.categoryName || 'Other / New Issue',
        department: data.department || 'other',
        departmentName: data.departmentName || 'General Municipal Operations',
        departmentCode: data.departmentCode || 'DEPT_GENERAL',
        confidence,
        isLowConfidence,
        confidenceThreshold: data.confidenceThreshold ?? threshold,
        recommendationNote: isLowConfidence
          ? 'Low confidence – Manual department selection required.'
          : (data.recommendationNote || 'High-confidence model recommendation.'),
        modelVersion: data.modelVersion || '1.0.0',
        allProbabilities: data.allProbabilities || {},
        isFallback: Boolean(data.isFallback),
      };
    } catch (err) {
      console.warn('AI Classification API unavailable or timed out. Falling back to manual routing.', err.message);
      return {
        isAvailable: false,
        isLowConfidence: true,
        confidenceThreshold: threshold,
        recommendationNote: 'Low confidence – Manual department selection required.',
        error: err.message,
        message: 'AI classification service is currently offline. Manual department selection is active.',
      };
    }
  },

  /**
   * Health check for ML API status
   */
  async checkHealth() {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 2000);
      const healthUrl = `${getAiApiBaseUrl().replace(/\/ai\/?$/, '')}/health`;
      const res = await fetch(healthUrl, { signal: controller.signal });
      clearTimeout(timeoutId);
      if (!res.ok) return false;
      const data = await res.json().catch(() => null);
      if (data?.subsystems?.pythonML) {
        return data.subsystems.pythonML.status === 'healthy';
      }
      return true;
    } catch {
      return false;
    }
  },
};
