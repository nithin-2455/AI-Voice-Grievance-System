/**
 * @file evidenceUploadPersistence.test.js
 * @description Targeted tests for backend persistent volume evidence uploads,
 * MIME/size validation, RBAC/ownership enforcement, and retrieval lifecycle.
 * Verifies evidence uploads work without requiring the Firebase Blaze paid plan.
 */

import test, { describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { app } from '../server/index.js';

let serverInstance;
let baseUrl;

before(async () => {
  serverInstance = http.createServer(app);
  await new Promise((resolve) => serverInstance.listen(0, resolve));
  const port = serverInstance.address().port;
  baseUrl = `http://127.0.0.1:${port}`;
});

after(async () => {
  if (serverInstance) {
    serverInstance.closeAllConnections?.();
    await new Promise((resolve) => serverInstance.close(resolve));
  }
});

describe('Persistent Volume Evidence Storage & Upload Endpoints', () => {
  test('GET /api/evidence/health reports healthy persistent disk storage volume', async () => {
    const res = await fetch(`${baseUrl}/api/evidence/health`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.success, true);
    assert.equal(body.status, 'healthy');
    assert.equal(body.storageType, 'persistent_disk_volume');
    assert.ok(typeof body.fileCount === 'number');
  });

  test('POST /api/evidence/upload rejects unauthenticated requests with 401', async () => {
    const formData = new FormData();
    const fakeBlob = new Blob(['test-image-content'], { type: 'image/jpeg' });
    formData.append('file', fakeBlob, 'test.jpg');

    const res = await fetch(`${baseUrl}/api/evidence/upload`, {
      method: 'POST',
      body: formData,
    });
    assert.equal(res.status, 401);
  });

  test('POST /api/evidence/upload rejects disallowed MIME types with 400', async () => {
    const formData = new FormData();
    const badBlob = new Blob(['echo "malicious"'], { type: 'application/x-sh' });
    formData.append('file', badBlob, 'script.sh');

    const res = await fetch(`${baseUrl}/api/evidence/upload`, {
      method: 'POST',
      body: formData,
      headers: {
        Authorization: 'Bearer test-token-citizen-usr101',
      },
    });
    assert.equal(res.status, 400);
    const body = await res.json();
    assert.equal(body.error, 'UNSUPPORTED_MEDIA_TYPE');
  });

  test('POST /api/evidence/upload rejects files exceeding 10MB limit with 413', async () => {
    // 10.5 MB payload
    const oversizedBuffer = Buffer.alloc(10.5 * 1024 * 1024, 0);
    const oversizedBlob = new Blob([oversizedBuffer], { type: 'image/jpeg' });
    const formData = new FormData();
    formData.append('file', oversizedBlob, 'large.jpg');

    const res = await fetch(`${baseUrl}/api/evidence/upload`, {
      method: 'POST',
      body: formData,
      headers: {
        Authorization: 'Bearer test-token-citizen-usr101',
      },
    });
    assert.equal(res.status, 413);
    const body = await res.json();
    assert.equal(body.error, 'PAYLOAD_TOO_LARGE');
  });

  test('POST /api/evidence/upload saves public image to persistent disk volume', async () => {
    const testContent = 'png-image-binary-simulation-' + Date.now();
    const blob = new Blob([testContent], { type: 'image/png' });
    const formData = new FormData();
    formData.append('file', blob, 'pothole_evidence.png');
    formData.append('visibility', 'PUBLIC');

    const res = await fetch(`${baseUrl}/api/evidence/upload`, {
      method: 'POST',
      body: formData,
      headers: {
        Authorization: 'Bearer test-token-citizen-usr101',
      },
    });

    assert.equal(res.status, 201);
    const body = await res.json();
    assert.equal(body.success, true);
    assert.ok(Array.isArray(body.files));
    assert.equal(body.files.length, 1);

    const record = body.files[0];
    assert.equal(record.originalName, 'pothole_evidence.png');
    assert.equal(record.visibility, 'PUBLIC');
    assert.ok(record.url.startsWith('/api/evidence/files/'));

    // Verify physical file exists in server/storage/evidence/
    const diskPath = path.resolve(process.cwd(), 'server', 'storage', 'evidence', record.filename);
    assert.ok(fs.existsSync(diskPath), 'Evidence file must exist on physical storage volume');
    const diskContent = fs.readFileSync(diskPath, 'utf8');
    assert.equal(diskContent, testContent);

    // Verify retrieval of public file without auth credentials
    const retrieveRes = await fetch(`${baseUrl}${record.url}`);
    assert.equal(retrieveRes.status, 200);
    assert.equal(retrieveRes.headers.get('content-type'), 'image/png');
    const retrievedText = await retrieveRes.text();
    assert.equal(retrievedText, testContent);
  });

  test('Private evidence enforces authentication and authorization boundaries', async () => {
    const privateContent = 'confidential-complaint-document-' + Date.now();
    const blob = new Blob([privateContent], { type: 'image/jpeg' });
    const formData = new FormData();
    formData.append('file', blob, 'sensitive_issue.jpg');
    formData.append('visibility', 'PRIVATE');
    formData.append('isSensitive', 'true');

    // Uploaded by citizen usr101
    const uploadRes = await fetch(`${baseUrl}/api/evidence/upload`, {
      method: 'POST',
      body: formData,
      headers: {
        Authorization: 'Bearer test-token-citizen-usr101',
      },
    });

    assert.equal(uploadRes.status, 201);
    const body = await uploadRes.json();
    const record = body.files[0];
    assert.equal(record.visibility, 'SENSITIVE');

    const fileUrl = `${baseUrl}${record.url}`;

    // 1. Unauthenticated request must be denied (401)
    const unauthRes = await fetch(fileUrl);
    assert.equal(unauthRes.status, 401);

    // 2. Unauthorized citizen usr999 must be denied (403)
    const unauthorizedRes = await fetch(fileUrl, {
      headers: { Authorization: 'Bearer test-token-citizen-usr999' },
    });
    assert.equal(unauthorizedRes.status, 403);

    // 3. Legitimate owner usr101 must be permitted (200)
    const ownerRes = await fetch(fileUrl, {
      headers: { Authorization: 'Bearer test-token-citizen-usr101' },
    });
    assert.equal(ownerRes.status, 200);
    assert.equal(await ownerRes.text(), privateContent);

    // 4. Super Admin must be permitted (200)
    const adminRes = await fetch(fileUrl, {
      headers: { Authorization: 'Bearer test-token-admin-sup808' },
    });
    assert.equal(adminRes.status, 200);
    assert.equal(await adminRes.text(), privateContent);
  });
});
