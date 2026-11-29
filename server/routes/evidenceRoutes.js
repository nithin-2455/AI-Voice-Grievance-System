/**
 * @file evidenceRoutes.js
 * @description Secure server-side evidence upload, persistent storage (Cloudinary Free or local disk),
 * and authorization-gated retrieval endpoints.
 * Operates without requiring Firebase Blaze plan or paid Cloud Storage buckets.
 */

import { Router } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { authenticateToken, optionalAuthenticateToken } from '../middleware/authMiddleware.js';
import { db } from '../services/firebaseAdmin.js';
import { createEvidenceStorageProvider } from '../services/evidenceStorageProvider.js';

const ALLOWED_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'video/mp4',
  'video/quicktime',
  'video/webm',
];

const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB per file limit

function matchesDepartment(userDept, itemDept) {
  if (!userDept || !itemDept) return false;
  const normUser = String(userDept).toLowerCase().replace(/[\s_-]+/g, '');
  const normItem = String(itemDept).toLowerCase().replace(/[\s_-]+/g, '');
  return normUser === normItem;
}

export function createEvidenceRouter(customProvider = null, { firestoreDb = db } = {}) {
  const router = Router();
  const provider = customProvider || createEvidenceStorageProvider({ firestoreDb });

  /**
   * POST /api/evidence/upload
   * Securely uploads evidence attachments using multipart/form-data or JSON base64.
   * Requires Firebase ID token authentication.
   */
  router.post('/upload', authenticateToken, async (req, res) => {
    try {
      let filesToProcess = [];
      let visibility = 'PUBLIC';
      let isSensitive = false;
      let complaintId = '';

      const contentType = req.headers['content-type'] || '';

      if (contentType.toLowerCase().includes('multipart/form-data')) {
        let formData;
        try {
          const webResponse = new Response(req, { headers: req.headers });
          formData = await webResponse.formData();
        } catch (parseErr) {
          return res.status(400).json({
            success: false,
            error: 'MALFORMED_MULTIPART_REQUEST',
            message: 'Could not parse multipart form data.',
          });
        }

        const candidates = [
          ...formData.getAll('files'),
          ...formData.getAll('file'),
          ...formData.getAll('evidence'),
          ...formData.getAll('attachments'),
        ];

        for (const item of candidates) {
          if (item && typeof item.arrayBuffer === 'function' && item.size > 0) {
            filesToProcess.push(item);
          }
        }

        visibility = (formData.get('visibility') || 'PUBLIC').toString().toUpperCase();
        isSensitive = formData.get('isSensitive') === 'true' || visibility === 'SENSITIVE';
        complaintId = (formData.get('complaintId') || formData.get('path') || '').toString().trim();
      } else if (req.body && typeof req.body === 'object') {
        visibility = (req.body.visibility || 'PUBLIC').toString().toUpperCase();
        isSensitive = Boolean(req.body.isSensitive) || visibility === 'SENSITIVE';
        complaintId = (req.body.complaintId || '').toString().trim();

        const items = Array.isArray(req.body.files)
          ? req.body.files
          : req.body.file
          ? [req.body.file]
          : [];
        for (const item of items) {
          if (item && item.base64) {
            const buffer = Buffer.from(item.base64, 'base64');
            filesToProcess.push({
              name: item.name || 'evidence.jpg',
              type: item.type || 'image/jpeg',
              size: buffer.length,
              arrayBuffer: async () => buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength),
            });
          }
        }
      }

      if (filesToProcess.length === 0) {
        return res.status(400).json({
          success: false,
          error: 'NO_FILES_PROVIDED',
          message: 'No valid evidence files attached for upload.',
        });
      }

      if (complaintId.includes('/')) {
        const parts = complaintId.split('/');
        complaintId = parts[1] || parts[0];
      }

      let complaintDepartmentId = null;
      if (complaintId && firestoreDb) {
        try {
          const snap = await firestoreDb.collection('complaints').doc(complaintId).get();
          if (snap.exists) {
            const compData = snap.data();
            complaintDepartmentId = compData.departmentId || null;
            const isOwner = compData.citizenId === req.user.uid;
            const isSuperAdmin = req.user.role === 'super_admin' || req.user.role === 'admin';
            const isDeptOfficial = matchesDepartment(
              req.user.departmentId || req.user.department,
              compData.departmentId
            );

            if (!isOwner && !isSuperAdmin && !isDeptOfficial) {
              return res.status(403).json({
                success: false,
                error: 'FORBIDDEN',
                message: "Access Denied: You cannot attach evidence to another citizen's grievance.",
              });
            }
          }
        } catch (err) {
          console.warn('[EvidenceRoutes] Error checking complaint ownership:', err.message);
        }
      }

      const uploadedRecords = [];

      for (const file of filesToProcess) {
        const mime = (file.type || '').toLowerCase();
        if (!ALLOWED_MIME_TYPES.includes(mime)) {
          return res.status(400).json({
            success: false,
            error: 'UNSUPPORTED_MEDIA_TYPE',
            message: `Unsupported file format (${mime || 'unknown'}). Please upload JPG, PNG, WEBP, or MP4.`,
          });
        }

        if (file.size > MAX_FILE_SIZE_BYTES) {
          const sizeMB = (file.size / (1024 * 1024)).toFixed(1);
          return res.status(413).json({
            success: false,
            error: 'PAYLOAD_TOO_LARGE',
            message: `File is too large (${sizeMB}MB). Maximum allowed size is 10MB per file.`,
          });
        }

        const buffer = Buffer.from(await file.arrayBuffer());
        const record = await provider.saveEvidence({
          buffer,
          originalName: file.name || 'evidence.jpg',
          mimeType: mime,
          complaintId,
          citizenId: req.user.uid,
          departmentId: complaintDepartmentId || req.user.departmentId || req.user.department || null,
          isDemo: Boolean(req.user?.isDemo === true),
          visibility,
          isSensitive: Boolean(isSensitive),
        });

        uploadedRecords.push(record);
      }

      return res.status(201).json({
        success: true,
        message: `Successfully uploaded ${uploadedRecords.length} evidence file(s).`,
        files: uploadedRecords,
        urls: uploadedRecords.map((r) => r.url),
        storagePaths: uploadedRecords.map((r) => r.storagePath),
      });
    } catch (error) {
      console.error('[EvidenceRoutes] Upload failed:', error);
      const status = error.statusCode || 500;
      return res.status(status).json({
        success: false,
        error: error.code || 'UPLOAD_FAILED',
        message: error.message || 'An error occurred during evidence upload.',
      });
    }
  });

  /**
   * GET /api/evidence/files/:filename
   * Secure retrieval of evidence files.
   * - PUBLIC non-sensitive evidence is delivered without requiring authentication (still demo-isolated).
   * - PRIVATE and SENSITIVE evidence strictly verifies Firebase token, ownership/department/role, and isDemo scope.
   */
  router.get('/files/:filename', optionalAuthenticateToken, async (req, res) => {
    try {
      const filename = path.basename(req.params.filename);
      const storedMeta = await provider.getMetadata(filename);

      // In Cloudinary mode, Firestore metadata is authoritative; never guess visibility if missing
      if (!storedMeta && provider.providerName === 'cloudinary') {
        return res.status(404).json({
          success: false,
          error: 'FILE_NOT_FOUND',
          message: 'The requested evidence metadata record was not found.',
        });
      }

      const meta = storedMeta || {
        visibility: 'PUBLIC',
        isSensitive: false,
        mimeType: 'image/jpeg',
        isDemo: false,
      };

      const isPublic = meta.visibility === 'PUBLIC' && !meta.isSensitive;
      const metaIsDemo = Boolean(meta.isDemo === true);

      if (req.user && Boolean(req.user.isDemo === true) !== metaIsDemo) {
        return res.status(403).json({
          success: false,
          error: 'FORBIDDEN',
          message: 'Access Denied: Cross-scope evidence access is not permitted.',
        });
      }

      if (!isPublic) {
        if (!req.user) {
          return res.status(401).json({
            success: false,
            error: 'UNAUTHORIZED',
            message: 'Authentication required to access private evidence.',
          });
        }

        const isOwner = req.user.uid === meta.citizenId;
        const isSuperAdmin = req.user.role === 'super_admin' || req.user.role === 'admin';
        const isDeptOfficial = matchesDepartment(
          req.user.departmentId || req.user.department,
          meta.departmentId
        );

        if (!isOwner && !isSuperAdmin && !isDeptOfficial) {
          return res.status(403).json({
            success: false,
            error: 'FORBIDDEN',
            message: 'Access Denied: You are not authorized to view this confidential evidence.',
          });
        }
      }

      const asset = await provider.readEvidence(meta, filename);
      if (!asset) {
        return res.status(404).json({
          success: false,
          error: 'FILE_NOT_FOUND',
          message: 'The requested evidence file does not exist on the storage volume.',
        });
      }

      res.setHeader('Content-Type', meta.mimeType || 'application/octet-stream');
      res.setHeader('Cache-Control', isPublic ? 'public, max-age=86400' : 'private, max-age=300');
      res.setHeader('X-Content-Type-Options', 'nosniff');

      if (asset.kind === 'file') {
        const stream = fs.createReadStream(asset.filePath);
        return stream.pipe(res);
      }

      return res.send(asset.buffer);
    } catch (error) {
      console.error('[EvidenceRoutes] Retrieval failed:', error);
      const status = error.statusCode || 500;
      return res.status(status).json({
        success: false,
        error: error.code || 'RETRIEVAL_FAILED',
        message: error.message || 'Could not retrieve evidence file.',
      });
    }
  });

  /**
   * GET /api/evidence/health
   * Reports health and active provider of the evidence storage subsystem.
   */
  router.get('/health', (req, res) => {
    res.json({
      success: true,
      status: 'healthy',
      ...provider.getHealth(),
    });
  });

  return router;
}

export default createEvidenceRouter();
