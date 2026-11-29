/**
 * @file aiHealthCheckAndRules.test.js
 * @description Focused tests for Phase 1 fixes:
 * 1. aiClassificationService.checkHealth() URL routing and execution.
 * 2. Firestore rules visibility & isSensitive logic verification.
 */

import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { aiClassificationService } from '../src/services/ai/aiClassificationService.js';
import { mlClient, MLServiceError } from '../server/services/mlClient.js';
import { config as serverConfig } from '../server/config/config.js';

describe('Phase 1: AI Health Check & Firestore Visibility Logic', () => {
  describe('1. aiClassificationService.checkHealth()', () => {
    test('does not throw ReferenceError for undefined ML_API_BASE_URL when endpoint is offline', async () => {
      // Point to an unused local port to test offline / failure handling
      const originalEnv = process.env.API_BASE_URL;
      try {
        process.env.API_BASE_URL = 'http://127.0.0.1:59999/api/ai';
        // Calling checkHealth should safely return false without crashing
        const isHealthy = await aiClassificationService.checkHealth();
        assert.equal(typeof isHealthy, 'boolean');
        assert.equal(isHealthy, false);
      } finally {
        if (originalEnv) process.env.API_BASE_URL = originalEnv;
        else delete process.env.API_BASE_URL;
      }
    });

    test('returns true when health endpoint reports healthy status', async () => {
      // Start a mock HTTP server to simulate the health endpoint
      const mockServer = http.createServer((req, res) => {
        if (req.url === '/api/health') {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({
            status: 'healthy',
            service: 'NagarMitra AI Express Backend',
            subsystems: {
              pythonML: { status: 'healthy', ready: true }
            }
          }));
        } else {
          res.writeHead(404, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Not found' }));
        }
      });

      await new Promise(resolve => mockServer.listen(0, resolve));
      const port = mockServer.address().port;

      const originalEnv = process.env.API_BASE_URL;
      try {
        process.env.API_BASE_URL = `http://127.0.0.1:${port}/api/ai`;
        const isHealthy = await aiClassificationService.checkHealth();
        assert.equal(isHealthy, true);
      } finally {
        mockServer.closeAllConnections?.();
        await new Promise(resolve => mockServer.close(resolve));
        if (originalEnv) process.env.API_BASE_URL = originalEnv;
        else delete process.env.API_BASE_URL;
      }
    });

    test('returns false when health endpoint reports degraded/unavailable ML status', async () => {
      const mockServer = http.createServer((req, res) => {
        if (req.url === '/api/health') {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({
            status: 'degraded',
            service: 'NagarMitra AI Express Backend',
            subsystems: {
              pythonML: { status: 'unavailable', error: 'Connection refused' }
            }
          }));
        } else {
          res.writeHead(404);
          res.end();
        }
      });

      await new Promise(resolve => mockServer.listen(0, resolve));
      const port = mockServer.address().port;

      const originalEnv = process.env.API_BASE_URL;
      try {
        process.env.API_BASE_URL = `http://127.0.0.1:${port}/api/ai`;
        const isHealthy = await aiClassificationService.checkHealth();
        assert.equal(isHealthy, false);
      } finally {
        mockServer.closeAllConnections?.();
        await new Promise(resolve => mockServer.close(resolve));
        if (originalEnv) process.env.API_BASE_URL = originalEnv;
        else delete process.env.API_BASE_URL;
      }
    });
  });

  describe('2. Firestore Rules Logic for isSensitive & Visibility', () => {
    // Pure logic simulation of firestore.rules allow read expression:
    // (('visibility' in data && data.visibility == 'PUBLIC') &&
    //  ('isSensitive' in data && data.isSensitive == false)) ||
    // data.citizenId == auth.uid ||
    // auth.token.role == 'super_admin' ||
    // (auth.token.role == 'department_admin' && data.departmentId == auth.user.departmentId) ||
    // (auth.token.role == 'officer' && data.departmentId == auth.user.departmentId)

    function evaluateFirestoreReadRule(data, auth) {
      if (!auth) return false;

      const isPublicAndNonSensitive =
        ('visibility' in data && data.visibility === 'PUBLIC') &&
        ('isSensitive' in data && data.isSensitive === false);

      const isOwner = data.citizenId === auth.uid;
      const isSuperAdmin = auth.role === 'super_admin';
      const isDeptAdmin = auth.role === 'department_admin' && data.departmentId === auth.departmentId;
      const isOfficer = auth.role === 'officer' && data.departmentId === auth.departmentId;

      return isPublicAndNonSensitive || isOwner || isSuperAdmin || isDeptAdmin || isOfficer;
    }

    const publicNonSensitive = {
      visibility: 'PUBLIC',
      isSensitive: false,
      citizenId: 'citizen-101',
      departmentId: 'roads',
    };

    const olderComplaintWithoutSensitiveField = {
      visibility: 'PUBLIC',
      // 'isSensitive' field is absent
      citizenId: 'citizen-101',
      departmentId: 'roads',
    };

    const privateComplaint = {
      visibility: 'PRIVATE',
      isSensitive: false,
      citizenId: 'citizen-101',
      departmentId: 'roads',
    };

    const sensitiveComplaint = {
      visibility: 'SENSITIVE',
      isSensitive: true,
      citizenId: 'citizen-101',
      departmentId: 'roads',
    };

    const generalCitizen = { uid: 'citizen-999', role: 'citizen', departmentId: null };
    const ownerCitizen = { uid: 'citizen-101', role: 'citizen', departmentId: null };
    const roadsOfficer = { uid: 'officer-201', role: 'officer', departmentId: 'roads' };
    const waterOfficer = { uid: 'officer-202', role: 'officer', departmentId: 'water' };
    const roadsAdmin = { uid: 'admin-301', role: 'department_admin', departmentId: 'roads' };
    const superAdmin = { uid: 'super-admin-001', role: 'super_admin', departmentId: null };

    test('PUBLIC and isSensitive == false is readable by general authenticated citizens', () => {
      assert.equal(evaluateFirestoreReadRule(publicNonSensitive, generalCitizen), true);
    });

    test('Older document with missing isSensitive is NOT accessible to general citizens', () => {
      assert.equal(evaluateFirestoreReadRule(olderComplaintWithoutSensitiveField, generalCitizen), false);
    });

    test('Older document with missing isSensitive remains accessible to its owner', () => {
      assert.equal(evaluateFirestoreReadRule(olderComplaintWithoutSensitiveField, ownerCitizen), true);
    });

    test('Older document with missing isSensitive remains accessible to assigned officer', () => {
      assert.equal(evaluateFirestoreReadRule(olderComplaintWithoutSensitiveField, roadsOfficer), true);
    });

    test('Older document with missing isSensitive remains accessible to department admin', () => {
      assert.equal(evaluateFirestoreReadRule(olderComplaintWithoutSensitiveField, roadsAdmin), true);
    });

    test('Older document with missing isSensitive remains accessible to super admin', () => {
      assert.equal(evaluateFirestoreReadRule(olderComplaintWithoutSensitiveField, superAdmin), true);
    });

    test('PRIVATE complaint is blocked for general citizens and wrong department officer', () => {
      assert.equal(evaluateFirestoreReadRule(privateComplaint, generalCitizen), false);
      assert.equal(evaluateFirestoreReadRule(privateComplaint, waterOfficer), false);
    });

    test('SENSITIVE complaint is blocked for general citizens and wrong department officer', () => {
      assert.equal(evaluateFirestoreReadRule(sensitiveComplaint, generalCitizen), false);
      assert.equal(evaluateFirestoreReadRule(sensitiveComplaint, waterOfficer), false);
    });
  });

  describe('3. Backend mlClient.checkHealth() Single-Read Response Handling', () => {
    test('returns healthy status when Python ML /health returns 200 JSON', async () => {
      const mockMl = http.createServer((req, res) => {
        if (req.url === '/health') {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ status: 'healthy', ready: true, version: '6.0.0' }));
        } else {
          res.writeHead(404);
          res.end();
        }
      });
      await new Promise((resolve) => mockMl.listen(0, '127.0.0.1', resolve));
      const origBaseUrl = serverConfig.mlService.baseUrl;
      try {
        serverConfig.mlService.baseUrl = `http://127.0.0.1:${mockMl.address().port}`;
        const result = await mlClient.checkHealth();
        assert.equal(result.status, 'healthy');
        assert.equal(result.ready, true);
      } finally {
        serverConfig.mlService.baseUrl = origBaseUrl;
        mockMl.closeAllConnections?.();
        await new Promise((resolve) => mockMl.close(resolve));
      }
    });

    test('handles non-JSON 502 HTML error from upstream without throwing Body has already been read', async () => {
      const mockMl = http.createServer((req, res) => {
        res.writeHead(502, { 'Content-Type': 'text/html' });
        res.end('<html><body>502 Bad Gateway</body></html>');
      });
      await new Promise((resolve) => mockMl.listen(0, '127.0.0.1', resolve));
      const origBaseUrl = serverConfig.mlService.baseUrl;
      try {
        serverConfig.mlService.baseUrl = `http://127.0.0.1:${mockMl.address().port}`;
        await assert.rejects(
          () => mlClient.checkHealth(),
          (err) => {
            assert.ok(err instanceof MLServiceError);
            assert.equal(err.statusCode, 502);
            assert.equal(err.message.includes('Body has already been read'), false);
            assert.match(err.message, /Python ML service returned HTTP 502/);
            assert.match(err.details.raw, /502 Bad Gateway/);
            return true;
          }
        );
      } finally {
        serverConfig.mlService.baseUrl = origBaseUrl;
        mockMl.closeAllConnections?.();
        await new Promise((resolve) => mockMl.close(resolve));
      }
    });

    test('handles connection refused cleanly with 503 MLServiceError', async () => {
      const origBaseUrl = serverConfig.mlService.baseUrl;
      try {
        serverConfig.mlService.baseUrl = 'http://127.0.0.1:59998';
        await assert.rejects(
          () => mlClient.checkHealth(),
          (err) => err instanceof MLServiceError && err.statusCode === 503
        );
      } finally {
        serverConfig.mlService.baseUrl = origBaseUrl;
      }
    });
  });
});
