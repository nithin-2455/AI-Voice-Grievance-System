import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Writable } from 'node:stream';

const { createEvidenceRouter } = await import('../server/routes/evidenceRoutes.js');
const { createEvidenceStorageProvider } = await import('../server/services/evidenceStorageProvider.js');

const PNG_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

function createMockFirestore(initialComplaints = [], { failMetadataWrite = false } = {}) {
  const collections = new Map();
  collections.set('complaints', new Map(initialComplaints.map((c) => [c.id, c])));
  collections.set('evidence_metadata', new Map());

  return {
    collections,
    failMetadataWrite,
    collection(name) {
      if (!collections.has(name)) collections.set(name, new Map());
      const col = collections.get(name);
      return {
        doc(id) {
          return {
            async get() {
              const data = col.get(id);
              return { id, exists: Boolean(data), data: () => (data ? structuredClone(data) : undefined) };
            },
            async set(data) {
              if (name === 'evidence_metadata' && failMetadataWrite) {
                throw new Error('Simulated Firestore write failure');
              }
              col.set(id, structuredClone(data));
            },
          };
        },
      };
    },
  };
}

function createMockCloudinary({ failWithQuota = false, failUpload = false } = {}) {
  const assets = new Map();
  const destroyed = [];
  const privateDownloadCalls = [];

  return {
    assets,
    destroyed,
    privateDownloadCalls,
    uploader: {
      upload_stream(options, cb) {
        const chunks = [];
        return new Writable({
          write(chunk, _enc, next) {
            chunks.push(chunk);
            next();
          },
          final(done) {
            if (failWithQuota) {
              const err = new Error('Monthly credit quota exceeded');
              err.http_code = 420;
              cb(err);
              return done();
            }
            if (failUpload) {
              cb(new Error('Simulated Cloudinary upload error'));
              return done();
            }
            const buf = Buffer.concat(chunks);
            const publicId = options.public_id;
            assets.set(publicId, { buffer: buf, options });
            cb(null, {
              public_id: publicId,
              resource_type: options.resource_type,
              type: options.type,
              format: 'png',
              secure_url: options.type === 'upload' ? `https://res.cloudinary.com/demo/image/upload/${publicId}.png` : undefined,
            });
            done();
          },
        });
      },
      async destroy(publicId, opts) {
        destroyed.push({ publicId, opts });
        assets.delete(publicId);
        return { result: 'ok' };
      },
    },
    utils: {
      private_download_url(publicId, format, opts) {
        privateDownloadCalls.push({ publicId, format, opts });
        return `https://api.cloudinary.com/v1_1/demo/image/download?public_id=${encodeURIComponent(publicId)}&expires_at=${opts.expires_at}`;
      },
    },
  };
}

async function startTestApp(router) {
  const app = express();
  app.use(express.json({ limit: '10mb' }));
  app.use('/api/evidence', router);
  return await new Promise((resolve) => {
    const server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

describe('Cloudinary Free Evidence Storage & Security', () => {
  let server;
  let baseUrl;
  let mockDb;
  let mockCloud;

  const citizenProd = 'test-token-citizen-cit01-none';
  const otherCitizenProd = 'test-token-citizen-cit02-none';
  const roadsOfficerProd = 'test-token-officer-off01-roads';
  const waterOfficerProd = 'test-token-officer-off02-water';
  const superAdminProd = 'test-token-super_admin-sa01-none';
  const demoCitizen = 'test-token-demo|citizen|hackcit01|none';
  const demoRoadsOfficer = 'test-token-demo|officer|hackoff01|roads';

  before(async () => {
    mockDb = createMockFirestore([
      { id: 'CP-2026-PRIV01', citizenId: 'cit01', departmentId: 'roads', visibility: 'PRIVATE', isDemo: false },
      { id: 'CP-2026-PUB01', citizenId: 'cit01', departmentId: 'roads', visibility: 'PUBLIC', isDemo: false },
      { id: 'CP-2026-DEMO01', citizenId: 'hackcit01', departmentId: 'roads', visibility: 'PRIVATE', isDemo: true },
    ]);
    mockCloud = createMockCloudinary();

    const mockFetch = async (url) => {
      const parsed = new URL(url);
      let asset = null;
      if (parsed.searchParams.has('public_id')) {
        asset = mockCloud.assets.get(parsed.searchParams.get('public_id'));
      } else {
        for (const [k, v] of mockCloud.assets.entries()) {
          if (url.includes(k)) {
            asset = v;
            break;
          }
        }
      }
      if (!asset) return new Response('Not found', { status: 404 });
      return new Response(asset.buffer, { status: 200 });
    };

    const provider = createEvidenceStorageProvider({
      config: {
        evidenceStorage: {
          provider: 'cloudinary',
          cloudinary: { cloudName: 'demo', apiKey: 'key', apiSecret: 'secret', folder: 'nagarmitra/evidence' },
        },
      },
      firestoreDb: mockDb,
      cloudinaryClient: mockCloud,
      fetchFn: mockFetch,
    });

    const router = createEvidenceRouter(provider, { firestoreDb: mockDb });
    const started = await startTestApp(router);
    server = started.server;
    baseUrl = started.baseUrl;
  });

  after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
  });

  test('Public upload uses Cloudinary type:upload, generates server-side IDs, and returns /api/evidence/files URL', async () => {
    const res = await fetch(`${baseUrl}/api/evidence/upload`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${citizenProd}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        complaintId: 'CP-2026-PUB01',
        visibility: 'PUBLIC',
        files: [{ name: '../../evil-name.png', type: 'image/png', base64: PNG_BASE64, publicId: 'browser-supplied-id' }],
      }),
    });
    assert.equal(res.status, 201);
    const data = await res.json();
    assert.equal(data.files[0].cloudinaryDeliveryType, 'upload');
    assert.ok(data.files[0].cloudinaryPublicId.startsWith('nagarmitra/evidence/prod/CP-2026-PUB01/EVI_'));
    assert.equal(data.files[0].cloudinaryPublicId.includes('browser-supplied-id'), false);
    assert.ok(data.urls[0].startsWith('/api/evidence/files/'));

    // Public retrieval succeeds without auth
    const getRes = await fetch(`${baseUrl}${data.urls[0]}`);
    assert.equal(getRes.status, 200);
  });

  test('Private & Sensitive evidence uses authenticated delivery and enforces RBAC, ownership, dept & isDemo isolation', async () => {
    const uploadRes = await fetch(`${baseUrl}/api/evidence/upload`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${citizenProd}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        complaintId: 'CP-2026-PRIV01',
        visibility: 'SENSITIVE',
        isSensitive: true,
        files: [{ name: 'private-id.png', type: 'image/png', base64: PNG_BASE64 }],
      }),
    });
    assert.equal(uploadRes.status, 201);
    const upData = await uploadRes.json();
    const fileRecord = upData.files[0];
    assert.equal(fileRecord.cloudinaryDeliveryType, 'authenticated');
    assert.equal(fileRecord.cloudinarySecureUrl, null);
    assert.equal(fileRecord.storagePath, `complaints/CP-2026-PRIV01/${fileRecord.filename}`);

    const fileEndpoint = `${baseUrl}/api/evidence/files/${fileRecord.filename}`;

    // 1. Unauthenticated blocked (401)
    assert.equal((await fetch(fileEndpoint)).status, 401);
    // 2. Wrong citizen blocked (403)
    assert.equal((await fetch(fileEndpoint, { headers: { Authorization: `Bearer ${otherCitizenProd}` } })).status, 403);
    // 3. Wrong department officer blocked (403)
    assert.equal((await fetch(fileEndpoint, { headers: { Authorization: `Bearer ${waterOfficerProd}` } })).status, 403);
    // 4. Cross-demo isolation: demo officer cannot access prod private evidence (403)
    assert.equal((await fetch(fileEndpoint, { headers: { Authorization: `Bearer ${demoRoadsOfficer}` } })).status, 403);

    // 5. Authorized owner, assigned dept officer, and super_admin succeed via private_download_url stream
    const ownerRes = await fetch(fileEndpoint, { headers: { Authorization: `Bearer ${citizenProd}` } });
    assert.equal(ownerRes.status, 200);
    assert.equal((await fetch(fileEndpoint, { headers: { Authorization: `Bearer ${roadsOfficerProd}` } })).status, 200);
    assert.equal((await fetch(fileEndpoint, { headers: { Authorization: `Bearer ${superAdminProd}` } })).status, 200);

    // Verify private_download_url was called with expires_at and never leaked in response
    assert.ok(mockCloud.privateDownloadCalls.length >= 3);
    assert.equal(mockCloud.privateDownloadCalls[0].opts.type, 'authenticated');
    assert.ok(typeof mockCloud.privateDownloadCalls[0].opts.expires_at === 'number');
  });

  test('Demo private evidence is isolated from production users', async () => {
    const upRes = await fetch(`${baseUrl}/api/evidence/upload`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${demoCitizen}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        complaintId: 'CP-2026-DEMO01',
        visibility: 'PRIVATE',
        files: [{ name: 'demo.png', type: 'image/png', base64: PNG_BASE64 }],
      }),
    });
    assert.equal(upRes.status, 201);
    const upData = await upRes.json();
    const fileEndpoint = `${baseUrl}/api/evidence/files/${upData.files[0].filename}`;

    assert.equal((await fetch(fileEndpoint, { headers: { Authorization: `Bearer ${superAdminProd}` } })).status, 403);
    assert.equal((await fetch(fileEndpoint, { headers: { Authorization: `Bearer ${demoRoadsOfficer}` } })).status, 200);
  });

  test('Firestore metadata write failure triggers immediate Cloudinary asset rollback (destroy)', async () => {
    const failDb = createMockFirestore([], { failMetadataWrite: true });
    const cloud = createMockCloudinary();
    const provider = createEvidenceStorageProvider({
      config: { evidenceStorage: { provider: 'cloudinary', cloudinary: { cloudName: 'demo', apiKey: 'k', apiSecret: 's' } } },
      firestoreDb: failDb,
      cloudinaryClient: cloud,
    });
    const started = await startTestApp(createEvidenceRouter(provider, { firestoreDb: failDb }));
    try {
      const res = await fetch(`${started.baseUrl}/api/evidence/upload`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${citizenProd}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ complaintId: 'CP-1', visibility: 'PUBLIC', files: [{ name: 'a.png', type: 'image/png', base64: PNG_BASE64 }] }),
      });
      assert.equal(res.status, 500);
      assert.equal(cloud.destroyed.length, 1);
      assert.equal(cloud.assets.size, 0);
    } finally {
      await new Promise((r) => started.server.close(r));
    }
  });

  test('Cloudinary quota exhaustion returns 503 EVIDENCE_QUOTA_EXCEEDED and upload failure returns 500', async () => {
    const quotaCloud = createMockCloudinary({ failWithQuota: true });
    const quotaProvider = createEvidenceStorageProvider({
      config: { evidenceStorage: { provider: 'cloudinary', cloudinary: { cloudName: 'demo', apiKey: 'k', apiSecret: 's' } } },
      firestoreDb: createMockFirestore(),
      cloudinaryClient: quotaCloud,
    });
    const s1 = await startTestApp(createEvidenceRouter(quotaProvider, { firestoreDb: createMockFirestore() }));
    try {
      const res = await fetch(`${s1.baseUrl}/api/evidence/upload`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${citizenProd}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ complaintId: 'CP-1', visibility: 'PUBLIC', files: [{ name: 'a.png', type: 'image/png', base64: PNG_BASE64 }] }),
      });
      assert.equal(res.status, 503);
      const body = await res.json();
      assert.equal(body.error, 'EVIDENCE_QUOTA_EXCEEDED');
    } finally {
      await new Promise((r) => s1.server.close(r));
    }

    const errCloud = createMockCloudinary({ failUpload: true });
    const errProvider = createEvidenceStorageProvider({
      config: { evidenceStorage: { provider: 'cloudinary', cloudinary: { cloudName: 'demo', apiKey: 'k', apiSecret: 's' } } },
      firestoreDb: createMockFirestore(),
      cloudinaryClient: errCloud,
    });
    const s2 = await startTestApp(createEvidenceRouter(errProvider, { firestoreDb: createMockFirestore() }));
    try {
      const res = await fetch(`${s2.baseUrl}/api/evidence/upload`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${citizenProd}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ complaintId: 'CP-1', visibility: 'PUBLIC', files: [{ name: 'a.png', type: 'image/png', base64: PNG_BASE64 }] }),
      });
      assert.equal(res.status, 500);
    } finally {
      await new Promise((r) => s2.server.close(r));
    }
  });

  test('Local disk provider mode preserves metadata.json and disk storage compatibility', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nagarmitra-evi-'));
    try {
      const localProvider = createEvidenceStorageProvider({
        config: { evidenceStorage: { provider: 'local', cloudinary: {} } },
        firestoreDb: null,
        storageDir: tmpDir,
      });
      const started = await startTestApp(createEvidenceRouter(localProvider, { firestoreDb: null }));
      try {
        const res = await fetch(`${started.baseUrl}/api/evidence/upload`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${citizenProd}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ complaintId: 'CP-LOC', visibility: 'PUBLIC', files: [{ name: 'local.png', type: 'image/png', base64: PNG_BASE64 }] }),
        });
        assert.equal(res.status, 201);
        const data = await res.json();
        assert.equal(data.files[0].storageProvider, 'local');
        assert.equal(fs.existsSync(path.join(tmpDir, 'metadata.json')), true);
        assert.equal(fs.existsSync(path.join(tmpDir, data.files[0].filename)), true);
        assert.equal((await fetch(`${started.baseUrl}${data.urls[0]}`)).status, 200);
      } finally {
        await new Promise((r) => started.server.close(r));
      }
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
