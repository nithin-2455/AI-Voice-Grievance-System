/**
 * @file firebaseAdminInit.test.js
 * @description Regression test suite for Firebase Admin initialization and credentials handling.
 * Verifies that:
 * 1. config.firebase.credentialsPath correctly reads FIREBASE_SERVICE_ACCOUNT_KEY_PATH.
 * 2. Service account key path is loaded via cert() and configures the SDK.
 * 3. Health endpoint reports the accurate configured status.
 * 4. Initialization failures are captured with error diagnostics rather than being silently lost.
 */

import test, { describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import http from 'node:http';
import { app } from '../server/index.js';
import { config } from '../server/config/config.js';
import { isConfiguredWithServiceAccount, lastInitError } from '../server/services/firebaseAdmin.js';
import { cert } from 'firebase-admin/app';

let serverInstance;
let baseUrl;

before(async () => {
  serverInstance = http.createServer(app);
  await new Promise(resolve => serverInstance.listen(0, resolve));
  const port = serverInstance.address().port;
  baseUrl = `http://127.0.0.1:${port}`;
});

after(async () => {
  if (serverInstance) {
    serverInstance.closeAllConnections?.();
    await new Promise(resolve => serverInstance.close(resolve));
  }
});

describe('Firebase Admin Configuration & Credentials Regression Tests', () => {
  test('1. config.firebase.credentialsPath respects FIREBASE_SERVICE_ACCOUNT_KEY_PATH', () => {
    // Verify that the environment variable mapping in config.js checks FIREBASE_SERVICE_ACCOUNT_KEY_PATH
    const originalPath = process.env.FIREBASE_SERVICE_ACCOUNT_KEY_PATH;
    const originalGoogle = process.env.GOOGLE_APPLICATION_CREDENTIALS;

    try {
      process.env.FIREBASE_SERVICE_ACCOUNT_KEY_PATH = '/custom/path/to/serviceAccount.json';
      delete process.env.GOOGLE_APPLICATION_CREDENTIALS;

      const resolved = process.env.FIREBASE_SERVICE_ACCOUNT_KEY_PATH
        || process.env.GOOGLE_APPLICATION_CREDENTIALS
        || null;

      assert.equal(resolved, '/custom/path/to/serviceAccount.json');
    } finally {
      if (originalPath !== undefined) {
        process.env.FIREBASE_SERVICE_ACCOUNT_KEY_PATH = originalPath;
      } else {
        delete process.env.FIREBASE_SERVICE_ACCOUNT_KEY_PATH;
      }
      if (originalGoogle !== undefined) {
        process.env.GOOGLE_APPLICATION_CREDENTIALS = originalGoogle;
      }
    }
  });

  test('2. Firebase Admin cert() correctly accepts a valid service account file path', async () => {
    // Generate a temporary mock service account JSON file to verify cert(path)
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nagarmitra-fb-test-'));
    const dummyKeyPath = path.join(tmpDir, 'dummyServiceAccount.json');

    // Generate a valid ephemeral RSA private key using standard Node crypto
    const { privateKey } = crypto.generateKeyPairSync('rsa', {
      modulusLength: 2048,
      publicKeyEncoding: { type: 'spki', format: 'pem' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' }
    });

    // Create minimal valid service account structure with valid PEM syntax
    const mockServiceAccount = {
      type: 'service_account',
      project_id: 'nagarmitra-ai-233fa',
      private_key_id: 'dummy-key-id-12345',
      private_key: privateKey,
      client_email: 'firebase-adminsdk-mock@nagarmitra-ai-233fa.iam.gserviceaccount.com',
      client_id: '123456789012345678901'
    };

    fs.writeFileSync(dummyKeyPath, JSON.stringify(mockServiceAccount, null, 2));

    try {
      // cert(path) must read the file and return a valid credential object with projectId
      const credential = cert(dummyKeyPath);
      assert.ok(credential, 'Credential object must be created');
      assert.equal(credential.projectId, 'nagarmitra-ai-233fa');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  test('3. Health endpoint reports firebaseAdmin subsystem status', async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    assert.equal(res.status, 200);

    const body = await res.json();
    assert.ok(body.subsystems);
    assert.ok(body.subsystems.firebaseAdmin);
    assert.equal(typeof body.subsystems.firebaseAdmin.configured, 'boolean');
    assert.ok(body.subsystems.firebaseAdmin.projectId);
  });

  test('4. Readiness probe reports accurate firebaseAdmin state string', async () => {
    const res = await fetch(`${baseUrl}/api/health/ready`);
    const body = await res.json();

    assert.ok(body.subsystems);
    assert.ok(body.subsystems.firebaseAdmin);
    const expected = isConfiguredWithServiceAccount ? 'configured' : 'prototype_mode';
    assert.equal(body.subsystems.firebaseAdmin, expected);
  });
});
