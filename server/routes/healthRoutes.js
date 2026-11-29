/**
 * @file healthRoutes.js
 * @description Health and status monitoring endpoint for the Express backend
 * and connected subsystem dependencies (Firebase Admin, Python ML microservice).
 */

import { Router } from 'express';
import { config } from '../config/config.js';
import { isConfiguredWithServiceAccount, lastInitError } from '../services/firebaseAdmin.js';
import { mlClient } from '../services/mlClient.js';

const router = Router();

// Liveness probe (Kubernetes / Docker container live check)
router.get('/live', (req, res) => {
  return res.status(200).json({
    status: 'alive',
    timestamp: new Date().toISOString(),
    uptimeSeconds: Math.floor(process.uptime())
  });
});

// Readiness probe (Container ready to accept traffic)
router.get('/ready', async (req, res) => {
  let isReady = true;
  const issues = [];

  // Check if production has valid CORS allowlist
  if (config.nodeEnv === 'production') {
    if (!config.corsAllowedOrigins || config.corsAllowedOrigins.length === 0 || config.corsAllowedOrigins.includes('*')) {
      isReady = false;
      issues.push('Production CORS_ORIGIN is unconfigured or set to wildcard');
    }
  }

  // Check Python ML connectivity
  let mlHealthy = false;
  try {
    const mlHealth = await mlClient.checkHealth();
    mlHealthy = mlHealth.status === 'healthy';
    if (!mlHealthy) {
      issues.push('Upstream Python ML microservice is reporting degraded or unready');
    }
  } catch (err) {
    // Note: Python ML availability can degrade AI classification, but core municipal filing can still operate with fallbacks
    issues.push(`Upstream Python ML unreachable: ${err.message}`);
  }

  const statusCode = isReady ? 200 : 503;
  return res.status(statusCode).json({
    ready: isReady,
    status: isReady ? 'ready' : 'not_ready',
    timestamp: new Date().toISOString(),
    environment: config.nodeEnv,
    issues: issues.length > 0 ? issues : undefined,
    subsystems: {
      nodeServer: 'ready',
      firebaseAdmin: isConfiguredWithServiceAccount ? 'configured' : 'prototype_mode',
      pythonML: mlHealthy ? 'healthy' : 'degraded_or_unavailable'
    }
  });
});

router.get('/', async (req, res) => {
  let pythonMlStatus = { status: 'unreachable', message: 'Could not contact Python ML microservice' };

  try {
    const mlHealth = await mlClient.checkHealth();
    pythonMlStatus = {
      status: mlHealth.status || 'healthy',
      ...mlHealth
    };
  } catch (error) {
    pythonMlStatus = {
      status: 'unavailable',
      error: error.message
    };
  }

  const isHealthy = true; // Node server is responding

  return res.status(200).json({
    status: isHealthy ? 'healthy' : 'degraded',
    service: 'NagarMitra AI Express Backend',
    version: '1.0.0',
    timestamp: new Date().toISOString(),
    uptimeSeconds: Math.floor(process.uptime()),
    environment: config.nodeEnv,
    subsystems: {
      firebaseAdmin: {
        configured: isConfiguredWithServiceAccount,
        projectId: config.firebase.projectId,
        ...(lastInitError ? { error: lastInitError } : {})
      },
      pythonML: pythonMlStatus
    }
  });
});

export default router;
