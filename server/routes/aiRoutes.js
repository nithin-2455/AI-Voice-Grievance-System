/**
 * @file aiRoutes.js
 * @description Express routing tier for coordinating with the Python AI/ML microservice.
 * Enforces request validation, catches timeouts and connection failures,
 * and ensures failed AI inferences are never reported as successful.
 */

import { Router } from 'express';
import { mlClient, MLServiceError } from '../services/mlClient.js';
import {
  validatePredictPayload,
  validateDuplicatePayload,
  validateHotspotPayload,
  validateEvaluatePairPayload,
  validateSeverityPayload,
  validateUrgencyPayload,
  validateSlaPayload,
  validateAnomalyPayload,
  validateAnalyzeAnomaliesPayload
} from '../middleware/validate.js';

const router = Router();

/**
 * Common error handler for ML service operations
 */
function handleMLError(error, res) {
  if (error instanceof MLServiceError) {
    return res.status(error.statusCode).json({
      success: false,
      error: error.message,
      details: error.details
    });
  }

  return res.status(500).json({
    success: false,
    error: 'Unexpected AI coordinator error',
    details: process.env.NODE_ENV === 'development' ? error.message : undefined
  });
}

/**
 * Component 1: Complaint Classification
 * POST /api/ai/predict
 */
router.post(['/predict', '/api/predict'], validatePredictPayload, async (req, res) => {
  try {
    const result = await mlClient.predictCategory(req.body);
    return res.status(200).json({
      success: true,
      ...result
    });
  } catch (error) {
    return handleMLError(error, res);
  }
});

/**
 * Component 2: Multimodal Duplicate Detection
 * POST /api/ai/duplicate-check (alias: /predict-duplicate)
 */
router.post(['/duplicate-check', '/predict-duplicate'], validateDuplicatePayload, async (req, res) => {
  try {
    const result = await mlClient.predictDuplicate(req.body);
    return res.status(200).json({
      success: true,
      ...result
    });
  } catch (error) {
    return handleMLError(error, res);
  }
});

/**
 * Component 2: Evaluate Pair
 * POST /api/ai/evaluate-pair
 */
router.post(['/evaluate-pair', '/api/evaluate-pair'], validateEvaluatePairPayload, async (req, res) => {
  try {
    const result = await mlClient.evaluatePair(req.body);
    return res.status(200).json({
      success: true,
      ...result
    });
  } catch (error) {
    return handleMLError(error, res);
  }
});

/**
 * Component 3: Geospatial DBSCAN Hotspot Detection
 * POST /api/ai/hotspots (alias: /predict-hotspots)
 */
router.post(['/hotspots', '/predict-hotspots'], validateHotspotPayload, async (req, res) => {
  try {
    const result = await mlClient.predictHotspots(req.body);
    return res.status(200).json({
      success: true,
      ...result
    });
  } catch (error) {
    return handleMLError(error, res);
  }
});

/**
 * Component 4: AI Severity / Priority Prediction
 * POST /api/ai/severity (alias: /predict-severity)
 */
router.post(['/severity', '/predict-severity'], validateSeverityPayload, async (req, res) => {
  try {
    const result = await mlClient.predictSeverity(req.body);
    return res.status(200).json({
      success: true,
      ...result
    });
  } catch (error) {
    return handleMLError(error, res);
  }
});

/**
 * AI Urgency Prediction Engine
 * POST /api/ai/urgency (alias: /predict-urgency)
 */
router.post(['/urgency', '/predict-urgency'], validateUrgencyPayload, async (req, res) => {
  try {
    const result = await mlClient.predictUrgency(req.body);
    return res.status(200).json({
      success: true,
      ...result
    });
  } catch (error) {
    return handleMLError(error, res);
  }
});

/**
 * Component 5: AI SLA Breach Prediction
 * POST /api/ai/sla (alias: /predict-sla-breach)
 */
router.post(['/sla', '/predict-sla-breach'], validateSlaPayload, async (req, res) => {
  try {
    const result = await mlClient.predictSla(req.body);
    return res.status(200).json({
      success: true,
      ...result
    });
  } catch (error) {
    return handleMLError(error, res);
  }
});

/**
 * Component 6: AI Anomaly & Suspicious Pattern Detection
 * POST /api/ai/anomaly (alias: /predict-anomaly)
 */
router.post(['/anomaly', '/predict-anomaly'], validateAnomalyPayload, async (req, res) => {
  try {
    const result = await mlClient.predictAnomaly(req.body);
    return res.status(200).json({
      success: true,
      ...result
    });
  } catch (error) {
    return handleMLError(error, res);
  }
});

/**
 * Component 6: Batch Anomaly Analysis
 * POST /api/ai/analyze-anomalies
 */
router.post(['/analyze-anomalies', '/api/analyze-anomalies'], validateAnalyzeAnomaliesPayload, async (req, res) => {
  try {
    const result = await mlClient.analyzeAnomalies(req.body);
    return res.status(200).json({
      success: true,
      ...result
    });
  } catch (error) {
    return handleMLError(error, res);
  }
});

export default router;
