/**
 * @file mlClient.js
 * @description Robust HTTP client for coordinating with the upstream Python ML microservice.
 * Enforces timeouts, validates payloads, and guarantees that failures are never
 * falsely masked as successful AI processing.
 */

import { config } from '../config/config.js';

export class MLServiceError extends Error {
  constructor(message, statusCode = 502, details = null) {
    super(message);
    this.name = 'MLServiceError';
    this.statusCode = statusCode;
    this.details = details;
  }
}

/**
 * Execute an HTTP request to the Python ML server with strict timeout and error trapping.
 *
 * @param {string} endpoint - The path (e.g. '/predict', '/health')
 * @param {object} [options] - Fetch options (method, body, timeout)
 * @returns {Promise<object>} The parsed JSON response
 */
async function callML(endpoint, options = {}) {
  const { method = 'POST', body = null, timeoutMs = config.mlService.timeoutMs } = options;
  const url = `${config.mlService.baseUrl.replace(/\/$/, '')}${endpoint}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const fetchOptions = {
      method,
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json'
      },
      signal: controller.signal
    };

    if (body !== null && method !== 'GET') {
      fetchOptions.body = JSON.stringify(body);
    }

    const response = await fetch(url, fetchOptions);

    if (!response.ok) {
      let errorBody = {};
      const rawText = await response.text();
      try {
        errorBody = rawText ? JSON.parse(rawText) : {};
      } catch {
        errorBody = { raw: rawText };
      }
      throw new MLServiceError(
        errorBody.error || `Python ML service returned HTTP ${response.status}`,
        response.status >= 500 ? 502 : response.status,
        errorBody
      );
    }

    const data = await response.json();
    return data;
  } catch (error) {
    if (error.name === 'AbortError') {
      throw new MLServiceError(
        `Python ML service timed out after ${timeoutMs}ms at ${endpoint}`,
        504,
        { timeoutMs, endpoint }
      );
    }
    if (error instanceof MLServiceError) {
      throw error;
    }
    // Network errors (connection refused, DNS failure, etc.)
    throw new MLServiceError(
      `Failed to connect to Python ML service: ${error.message}`,
      503,
      { originalError: error.message, url }
    );
  } finally {
    clearTimeout(timer);
  }
}

export const mlClient = {
  /**
   * Health check
   */
  async checkHealth() {
    return await callML('/health', { method: 'GET', timeoutMs: 3000 });
  },

  /**
   * Component 1: Complaint Classification
   * @param {{ description: string, title?: string }} data
   */
  async predictCategory(data) {
    const combined = `${data?.title || ''} ${data?.description || ''}`.trim();
    if (!data || !combined) {
      throw new MLServiceError('Field "description" is required and cannot be empty for classification', 400);
    }
    return await callML('/predict', { body: data });
  },

  /**
   * Component 2: Multimodal Duplicate Detection
   * @param {{ newComplaint: object, candidateMasters: Array }} data
   */
  async predictDuplicate(data) {
    if (!data || !data.newComplaint) {
      throw new MLServiceError('Field "newComplaint" is required for duplicate detection', 400);
    }
    return await callML('/predict-duplicate', { body: data });
  },

  /**
   * Component 2: Evaluate Pair
   * @param {{ complaint1: object, complaint2: object }} data
   */
  async evaluatePair(data) {
    if (!data || !data.complaint1 || !data.complaint2) {
      throw new MLServiceError('Fields "complaint1" and "complaint2" are required', 400);
    }
    return await callML('/evaluate-pair', { body: data });
  },

  /**
   * Component 3: Geospatial DBSCAN Hotspot Detection
   * @param {{ complaints: Array, mode?: string, department?: string, timeWindow?: string, epsMeters?: number, minSamples?: number }} data
   */
  async predictHotspots(data) {
    if (!data || !Array.isArray(data.complaints)) {
      throw new MLServiceError('Field "complaints" array is required for hotspot detection', 400);
    }
    return await callML('/predict-hotspots', { body: data });
  },

  /**
   * Component 4: Severity / Priority Prediction
   * @param {object} data
   */
  async predictSeverity(data) {
    if (!data || typeof data !== 'object') {
      throw new MLServiceError('Complaint data is required for severity prediction', 400);
    }
    return await callML('/predict-severity', { body: data });
  },

  /**
   * AI Urgency Prediction Engine
   * @param {object} data
   */
  async predictUrgency(data) {
    if (!data || typeof data !== 'object') {
      throw new MLServiceError('Complaint data is required for urgency prediction', 400);
    }
    return await callML('/predict-urgency', { body: data });
  },

  /**
   * Component 5: SLA Breach Prediction
   * @param {object} data
   */
  async predictSla(data) {
    if (!data || typeof data !== 'object') {
      throw new MLServiceError('Complaint data is required for SLA prediction', 400);
    }
    return await callML('/predict-sla-breach', { body: data });
  },

  /**
   * Component 6: Anomaly Detection
   * @param {object} data
   */
  async predictAnomaly(data) {
    if (!data || typeof data !== 'object') {
      throw new MLServiceError('Data payload is required for anomaly prediction', 400);
    }
    return await callML('/predict-anomaly', { body: data });
  },

  /**
   * Component 6: Batch Anomaly Analysis
   * @param {{ windows: Array }} data
   */
  async analyzeAnomalies(data) {
    if (!data || !Array.isArray(data.windows)) {
      throw new MLServiceError('Field "windows" array is required for batch anomaly analysis', 400);
    }
    return await callML('/analyze-anomalies', { body: data });
  }
};

export default mlClient;
