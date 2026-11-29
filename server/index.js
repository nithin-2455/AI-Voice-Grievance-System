/**
 * @file index.js
 * @description Main entry point for the NagarMitra AI Express Backend.
 * Sets up middleware, mounts API routes, configures error handling, and boots the HTTP server.
 */

import express from 'express';
import cors from 'cors';
import { fileURLToPath } from 'url';
import { config } from './config/config.js';
import healthRoutes from './routes/healthRoutes.js';
import aiRoutes from './routes/aiRoutes.js';
import complaintRoutes from './routes/complaintRoutes.js';
import auditRoutes from './routes/auditRoutes.js';
import voiceRoutes from './routes/voiceRoutes.js';
import analyticsRoutes from './routes/analyticsRoutes.js';
import evidenceRoutes from './routes/evidenceRoutes.js';
import adminUserRoutes from './routes/adminUserRoutes.js';
import geocodeRoutes from './routes/geocodeRoutes.js';

import { apiLimiter, aiLimiter } from './middleware/rateLimiter.js';

export const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

// Production-safe CORS configuration with explicit allowlist
const corsOptions = {
  origin: (origin, callback) => {
    // Requests without origin header (e.g. server-to-server health checks, curl, mobile apps)
    if (!origin) {
      return callback(null, true);
    }

    const isProd = config.nodeEnv === 'production';
    const allowed = config.corsAllowedOrigins;

    // In production, reject wildcard or unconfigured allowlist
    if (isProd) {
      if (!allowed || allowed.length === 0 || allowed.includes('*')) {
        return callback(new Error('CORS blocked: Production requires an explicit, non-wildcard CORS_ORIGIN allowlist.'));
      }
      if (allowed.includes(origin)) {
        return callback(null, true);
      }
      return callback(new Error(`CORS blocked: Origin '${origin}' is not in the allowed origin list.`));
    }

    // Development & test environments: allow matching origin or wildcard
    if (allowed.includes('*') || allowed.length === 0 || allowed.includes(origin)) {
      return callback(null, true);
    }

    return callback(new Error(`CORS blocked: Origin '${origin}' is not authorized.`));
  },
  credentials: true,
  methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'x-test-bypass-rate-limit']
};

app.use(cors(corsOptions));
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Apply rate limiting
app.use('/api/', apiLimiter);
app.use('/api/ai/', aiLimiter);

// Logging middleware in development
if (config.nodeEnv !== 'test') {
  app.use((req, res, next) => {
    const start = Date.now();
    res.on('finish', () => {
      const duration = Date.now() - start;
      console.log(`[HTTP] ${req.method} ${req.originalUrl} ${res.statusCode} - ${duration}ms`);
    });
    next();
  });
}

// Mount API routes
app.use('/api/health', healthRoutes);
app.use('/api/ai', aiRoutes);
app.use('/api/voice', voiceRoutes);
app.use('/api/complaints', complaintRoutes);
app.use('/api/audit-logs', auditRoutes);
app.use('/api/analytics', analyticsRoutes);
app.use('/api/evidence', evidenceRoutes);
app.use('/api/admin/users', adminUserRoutes);
app.use('/api/geocode', geocodeRoutes);

// Fallback 404 for undefined routes
app.use((req, res) => {
  res.status(404).json({
    success: false,
    error: `Route not found: ${req.method} ${req.originalUrl}`
  });
});

// Centralized error handling middleware
app.use((err, req, res, next) => {
  if (err.message && err.message.startsWith('CORS blocked:')) {
    return res.status(403).json({
      success: false,
      error: 'Forbidden',
      message: err.message
    });
  }

  console.error('[UnhandledError]', err);
  const status = err.status || err.statusCode || 500;
  res.status(status).json({
    success: false,
    error: err.message || 'Internal Server Error',
    details: config.nodeEnv === 'development' ? err.stack : undefined
  });
});

// Boot HTTP server if executed directly
const isDirectExecution = process.argv[1] && (
  process.argv[1].endsWith('server\\index.js') || 
  process.argv[1].endsWith('server/index.js')
);

let server = null;
if (isDirectExecution || process.env.RUN_SERVER === 'true') {
  server = app.listen(config.port, () => {
    console.log(`====================================================`);
    console.log(`  NagarMitra AI Express Backend`);
    console.log(`  Listening on port: ${config.port}`);
    console.log(`  Environment:      ${config.nodeEnv}`);
    console.log(`  Upstream ML URL:  ${config.mlService.baseUrl}`);
    console.log(`====================================================`);
  });
}

export { server };
export default app;
