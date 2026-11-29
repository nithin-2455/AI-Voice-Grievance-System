/**
 * @file evidenceStorageProvider.js
 * @description Pluggable evidence storage provider supporting:
 *  - 'cloudinary': Cloudinary Free Tier (server-side SDK only) + Firestore `evidence_metadata`
 *  - 'local': Local disk storage (`server/storage/evidence` + `metadata.json`) for Docker/dev
 *
 * Security guarantees:
 *  - Server generates all evidence IDs, filenames, and Cloudinary public IDs.
 *  - Private/sensitive evidence uses Cloudinary `type: 'authenticated'` and is streamed
 *    server-side via `private_download_url` with short-lived `expires_at` (never exposed to browser).
 *  - In Cloudinary mode, Firestore `evidence_metadata` is authoritative (no metadata.json fallback),
 *    and failed metadata writes trigger immediate Cloudinary asset deletion.
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { v2 as cloudinary } from 'cloudinary';
import { config as defaultConfig } from '../config/config.js';
import { db as defaultDb } from './firebaseAdmin.js';

const EVIDENCE_METADATA_COLLECTION = 'evidence_metadata';

const MIME_TO_EXT = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'video/mp4': 'mp4',
  'video/quicktime': 'mov',
  'video/webm': 'webm',
};

export function isQuotaError(err) {
  const code = err?.http_code || err?.statusCode || err?.status;
  if ([402, 420, 429].includes(Number(code))) return true;
  const msg = String(err?.message || '');
  return /quota|credit|rate\s*limit|storage\s*limit|plan\s*limit/i.test(msg);
}

function loadLocalMetadataFile(filePath) {
  try {
    if (fs.existsSync(filePath)) {
      const raw = fs.readFileSync(filePath, 'utf8');
      const parsed = JSON.parse(raw);
      return new Map(Object.entries(parsed));
    }
  } catch (err) {
    console.warn('[EvidenceStorage] Could not read local metadata file, starting fresh:', err.message);
  }
  return new Map();
}

function saveLocalMetadataFile(filePath, cache) {
  try {
    const obj = Object.fromEntries(cache.entries());
    fs.writeFileSync(filePath, JSON.stringify(obj, null, 2), 'utf8');
  } catch (err) {
    console.error('[EvidenceStorage] Error saving local metadata file:', err.message);
  }
}

export function createEvidenceStorageProvider({
  config = defaultConfig,
  firestoreDb = defaultDb,
  cloudinaryClient = null,
  storageDir = path.resolve(process.cwd(), 'server', 'storage', 'evidence'),
  fetchFn = globalThis.fetch,
} = {}) {
  const cloudCfg = config?.evidenceStorage?.cloudinary || {};
  const explicitProvider = config?.evidenceStorage?.provider;
  const hasCloudinaryCreds = Boolean(cloudCfg.cloudName && cloudCfg.apiKey && cloudCfg.apiSecret);

  const providerName =
    explicitProvider === 'cloudinary' || explicitProvider === 'local'
      ? explicitProvider
      : hasCloudinaryCreds
      ? 'cloudinary'
      : 'local';

  let activeCloudinary = cloudinaryClient;
  if (providerName === 'cloudinary' && !activeCloudinary) {
    if (!hasCloudinaryCreds) {
      throw new Error(
        'Cloudinary storage provider selected, but CLOUDINARY_CLOUD_NAME / CLOUDINARY_API_KEY / CLOUDINARY_API_SECRET are missing.'
      );
    }
    cloudinary.config({
      cloud_name: cloudCfg.cloudName,
      api_key: cloudCfg.apiKey,
      api_secret: cloudCfg.apiSecret,
      secure: true,
    });
    activeCloudinary = cloudinary;
  }

  const metadataFile = path.join(storageDir, 'metadata.json');
  let localCache = new Map();
  if (providerName === 'local') {
    if (!fs.existsSync(storageDir)) {
      fs.mkdirSync(storageDir, { recursive: true });
    }
    localCache = loadLocalMetadataFile(metadataFile);
  }

  return {
    providerName,
    storageDir,

    async saveEvidence({
      buffer,
      originalName,
      mimeType,
      complaintId,
      citizenId,
      departmentId,
      isDemo,
      visibility,
      isSensitive,
    }) {
      const timestamp = Date.now();
      const uniqueHex = crypto.randomBytes(4).toString('hex');
      const recordId = `EVI_${timestamp}_${uniqueHex}`;
      const cleanOriginalName = String(originalName || 'evidence.jpg').replace(/[^a-zA-Z0-9._-]/g, '_');
      const filename = `${timestamp}_${uniqueHex}_${cleanOriginalName}`;
      const normalizedVisibility = isSensitive ? 'SENSITIVE' : visibility;
      const isPublic = normalizedVisibility === 'PUBLIC' && !isSensitive;
      const storagePath = complaintId ? `complaints/${complaintId}/${filename}` : `evidence/${filename}`;
      const url = `/api/evidence/files/${filename}`;

      if (providerName === 'local') {
        if (!fs.existsSync(storageDir)) {
          fs.mkdirSync(storageDir, { recursive: true });
        }
        fs.writeFileSync(path.join(storageDir, filename), buffer);
        const record = {
          id: recordId,
          filename,
          originalName: originalName || 'evidence.jpg',
          mimeType,
          size: buffer.length,
          complaintId,
          citizenId,
          departmentId: departmentId || null,
          isDemo: Boolean(isDemo),
          visibility: normalizedVisibility,
          isSensitive: Boolean(isSensitive),
          storageProvider: 'local',
          uploadedAt: new Date().toISOString(),
          url,
          storagePath,
        };
        localCache.set(filename, record);
        saveLocalMetadataFile(metadataFile, localCache);
        return record;
      }

      // Cloudinary mode: Firestore is authoritative metadata store
      if (!firestoreDb) {
        const err = new Error('Firestore metadata store is unavailable for Cloudinary evidence upload.');
        err.code = 'METADATA_STORE_UNAVAILABLE';
        err.statusCode = 503;
        throw err;
      }

      const resourceType = mimeType.startsWith('video/') ? 'video' : 'image';
      const deliveryType = isPublic ? 'upload' : 'authenticated';
      const baseFolder = (cloudCfg.folder || 'nagarmitra/evidence').replace(/^\/+|\/+$/g, '');
      const scopeFolder = isDemo ? 'demo' : 'prod';
      const compFolder = complaintId ? complaintId.replace(/[^a-zA-Z0-9_-]/g, '_') : 'general';
      const serverPublicId = `${baseFolder}/${scopeFolder}/${compFolder}/${recordId}`;

      let uploadResult;
      try {
        uploadResult = await new Promise((resolve, reject) => {
          const stream = activeCloudinary.uploader.upload_stream(
            {
              public_id: serverPublicId,
              resource_type: resourceType,
              type: deliveryType,
              overwrite: false,
              use_filename: false,
              unique_filename: false,
            },
            (error, result) => {
              if (error) return reject(error);
              resolve(result);
            }
          );
          stream.end(buffer);
        });
      } catch (uploadErr) {
        if (isQuotaError(uploadErr)) {
          const qErr = new Error('Cloudinary monthly free-tier quota or rate limit exceeded.');
          qErr.code = 'EVIDENCE_QUOTA_EXCEEDED';
          qErr.statusCode = 503;
          throw qErr;
        }
        throw uploadErr;
      }

      const format = uploadResult?.format || MIME_TO_EXT[mimeType] || 'jpg';
      const record = {
        id: recordId,
        filename,
        originalName: originalName || 'evidence.jpg',
        mimeType,
        size: buffer.length,
        complaintId,
        citizenId,
        departmentId: departmentId || null,
        isDemo: Boolean(isDemo),
        visibility: normalizedVisibility,
        isSensitive: Boolean(isSensitive),
        storageProvider: 'cloudinary',
        cloudinaryPublicId: uploadResult?.public_id || serverPublicId,
        cloudinaryResourceType: uploadResult?.resource_type || resourceType,
        cloudinaryDeliveryType: uploadResult?.type || deliveryType,
        cloudinaryFormat: format,
        cloudinarySecureUrl: isPublic ? uploadResult?.secure_url || null : null,
        uploadedAt: new Date().toISOString(),
        url,
        storagePath,
      };

      // Persist authoritative metadata in Firestore; rollback Cloudinary asset on failure
      try {
        await firestoreDb.collection(EVIDENCE_METADATA_COLLECTION).doc(filename).set(record);
      } catch (metaErr) {
        try {
          await activeCloudinary.uploader.destroy(record.cloudinaryPublicId, {
            resource_type: record.cloudinaryResourceType,
            type: record.cloudinaryDeliveryType,
            invalidate: true,
          });
        } catch (rollbackErr) {
          console.error('[EvidenceStorage] Failed to rollback Cloudinary asset after metadata failure:', rollbackErr.message);
        }
        const err = new Error(`Failed to persist evidence metadata: ${metaErr.message}`);
        err.code = 'METADATA_PERSISTENCE_FAILED';
        err.statusCode = 500;
        throw err;
      }

      return record;
    },

    async getMetadata(filename) {
      if (providerName === 'local') {
        return localCache.get(filename) || null;
      }
      if (!firestoreDb) return null;
      const snap = await firestoreDb.collection(EVIDENCE_METADATA_COLLECTION).doc(filename).get();
      if (!snap.exists) return null;
      return { id: snap.id, ...snap.data() };
    },

    async readEvidence(meta, filename) {
      if (providerName === 'local' || meta?.storageProvider === 'local') {
        const filePath = path.join(storageDir, filename);
        if (!fs.existsSync(filePath)) return null;
        return { kind: 'file', filePath };
      }

      if (!meta || !meta.cloudinaryPublicId) return null;

      let targetUrl;
      if (meta.cloudinaryDeliveryType === 'authenticated' || !meta.cloudinarySecureUrl) {
        const expiresAt = Math.floor(Date.now() / 1000) + 60;
        targetUrl = activeCloudinary.utils.private_download_url(
          meta.cloudinaryPublicId,
          meta.cloudinaryFormat || MIME_TO_EXT[meta.mimeType] || 'jpg',
          {
            resource_type: meta.cloudinaryResourceType || 'image',
            type: meta.cloudinaryDeliveryType || 'authenticated',
            expires_at: expiresAt,
          }
        );
      } else {
        targetUrl = meta.cloudinarySecureUrl;
      }

      const upstreamRes = await fetchFn(targetUrl);
      if (!upstreamRes.ok) {
        const err = new Error(`Upstream Cloudinary retrieval failed (${upstreamRes.status})`);
        err.statusCode = upstreamRes.status === 404 ? 404 : 502;
        throw err;
      }
      const arrayBuf = await upstreamRes.arrayBuffer();
      return {
        kind: 'buffer',
        buffer: Buffer.from(arrayBuf),
      };
    },

    getHealth() {
      return {
        storageType: providerName === 'cloudinary' ? 'cloudinary_free_firestore_metadata' : 'persistent_disk_volume',
        provider: providerName,
        directory: providerName === 'local' ? storageDir : null,
        fileCount: providerName === 'local' ? localCache.size : null,
      };
    },
  };
}
