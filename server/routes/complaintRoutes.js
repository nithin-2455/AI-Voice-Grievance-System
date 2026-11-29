/**
 * @file complaintRoutes.js
 * @description Trusted server-side endpoints for grievance ingestion, queries,
 * 3-tier visibility governance, and status lifecycle transitions backed by Firebase Admin and RBAC.
 */

import { Router } from 'express';
import { db } from '../services/firebaseAdmin.js';
import { authenticateToken, optionalAuthenticateToken } from '../middleware/authMiddleware.js';
import { requireRole } from '../middleware/rbacMiddleware.js';
import { validateComplaintCreation, validateStatusUpdate } from '../middleware/validate.js';

const router = Router();

// In-memory store fallback when Firestore admin credentials are in prototype/mock mode
const inMemoryComplaints = new Map();
const inMemoryAuditLogs = [];

/**
 * Helper to match officer/admin department with complaint department or departmentId
 */
function matchesDepartment(userDept, complaint) {
  if (!userDept || !complaint) return false;
  const normUser = String(userDept).toLowerCase().replace(/[\s_-]+/g, '');
  const normDept = String(complaint.department || '').toLowerCase().replace(/[\s_-]+/g, '');
  const normDeptId = String(complaint.departmentId || '').toLowerCase().replace(/[\s_-]+/g, '');
  return normUser === normDept || normUser === normDeptId;
}

function isDemoUser(user) {
  return Boolean(user && user.isDemo === true);
}

function isDemoComplaint(complaint) {
  return Boolean(complaint && complaint.isDemo === true);
}

function matchesDemoScope(user, complaint) {
  return isDemoUser(user) === isDemoComplaint(complaint);
}

/**
 * Helper to strip download-token URLs to relative storage paths
 */
function extractStoragePath(url) {
  if (!url || typeof url !== 'string') return url;
  if (!url.startsWith('http://') && !url.startsWith('https://')) return url;
  const match = url.match(/\/o\/([^?#]+)/);
  if (match && match[1]) {
    return decodeURIComponent(match[1]);
  }
  return url;
}

/**
 * Helper to write an audit log
 */
async function recordAuditLog({ action, entityId, actorId, actorRole, departmentId = null, isDemo = false, details = {} }) {
  const auditEntry = {
    id: `AUD-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    action,
    entityType: 'COMPLAINT',
    entityId,
    actorId,
    actorRole: actorRole || 'citizen',
    departmentId: departmentId || details?.departmentId || null,
    isDemo: Boolean(isDemo),
    details,
    timestamp: new Date().toISOString()
  };

  if (db) {
    try {
      await db.collection('audit_logs').doc(auditEntry.id).set(auditEntry);
    } catch (err) {
      console.warn('[AuditLog] Firestore write notice:', err.message);
    }
  }
  inMemoryAuditLogs.push(auditEntry);
  return auditEntry;
}

/**
 * POST /api/complaints
 * File a new grievance with server-side validation, verified submitter identity,
 * 3-tier visibility support, and full Firestore schema compatibility.
 */
router.post('/', authenticateToken, validateComplaintCreation, async (req, res) => {
  try {
    const {
      title,
      description,
      category = 'other',
      categoryId,
      problemType = null,
      customCategory = null,
      department = 'General',
      departmentId,
      departmentCode,
      priority = 'MEDIUM',
      priorityScore,
      priorityLevel,
      latitude = null,
      longitude = null,
      lat = null,
      lng = null,
      address = '',
      district = '',
      village = '',
      landmark = '',
      locationSource,
      visibility,
      isSensitive,
      mediaUrls = [],
      attachments = [],
      evidenceStatus,
      evidenceUploadError = null,
      responseSlaHours = 48,
      resolutionSlaHours = 120,
      responseSlaDue,
      resolutionSlaDue,
      citizenName,
      voiceTranscript = null,
      voiceLanguage = null,
      voiceIsCodeMixed = false,
      aiSeverity = null,
      aiUrgency = null,
      aiClassification = null,
      aiSlaPrediction = null,
    } = req.body;

    const complaintId = `GRV-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`;
    const nowIso = new Date().toISOString();

    // 3-Tier Visibility Resolution (secure-by-default: PRIVATE unless explicitly set to PUBLIC)
    let resolvedVisibility = 'PRIVATE';
    if (visibility && ['PUBLIC', 'PRIVATE', 'SENSITIVE'].includes(String(visibility).toUpperCase())) {
      resolvedVisibility = String(visibility).toUpperCase();
    } else if (isSensitive) {
      resolvedVisibility = 'SENSITIVE';
    }
    const resolvedIsSensitive = resolvedVisibility === 'SENSITIVE' || Boolean(isSensitive);

    // Coordinate resolution
    const finalLat = latitude !== null ? Number(latitude) : (lat !== null ? Number(lat) : null);
    const finalLng = longitude !== null ? Number(longitude) : (lng !== null ? Number(lng) : null);
    const resolvedLocSource = locationSource || (finalLat !== null && finalLng !== null ? 'GPS' : 'MANUAL');

    // Evidence resolution
    const initialMedia = Array.isArray(mediaUrls) ? mediaUrls : [];
    const initialAttachments = Array.isArray(attachments) ? attachments : [];
    const resolvedEvidenceStatus = evidenceStatus ||
      (initialMedia.length > 0 || initialAttachments.length > 0 ? 'ATTACHED' : 'NO_EVIDENCE');

    // Category and Department mapping
    const finalCat = categoryId || category;
    const finalDept = department || departmentId || 'General';
    const finalDeptId = departmentId || (department ? department.toLowerCase().replace(/[\s-]+/g, '_') : 'general');
    const finalDeptCode = departmentCode || finalDeptId.toUpperCase();

    // SLA computation
    const finalRespDue = responseSlaDue || new Date(Date.now() + responseSlaHours * 3600 * 1000).toISOString();
    const finalResDue = resolutionSlaDue || new Date(Date.now() + resolutionSlaHours * 3600 * 1000).toISOString();

    const complaintData = {
      id: complaintId,
      complaintId,
      grievanceId: complaintId,
      isDemo: isDemoUser(req.user),
      title: title.trim(),
      description: description.trim(),
      category: finalCat,
      categoryId: finalCat,
      problemType: problemType || null,
      customCategory: customCategory || null,
      department: finalDept,
      departmentId: finalDeptId,
      departmentCode: finalDeptCode,
      priority: priorityLevel || priority,
      priorityScore: priorityScore ?? 50,
      priorityLevel: priorityLevel || priority,
      status: 'SUBMITTED',
      visibility: resolvedVisibility,
      isSensitive: resolvedIsSensitive,
      citizenId: req.user.uid,
      citizenName: req.user.displayName || citizenName || 'Citizen',
      citizenEmail: req.user.email || 'citizen@nagarmitra.gov.in',
      citizenPhone: req.body.citizenPhone || null,
      district: district || '',
      village: village || '',
      landmark: landmark || address || '',
      locationSource: resolvedLocSource,
      location: {
        latitude: finalLat,
        longitude: finalLng,
        lat: finalLat,
        lng: finalLng,
        address: address || landmark || '',
        district: district || '',
        village: village || '',
        landmark: landmark || address || '',
        locationSource: resolvedLocSource
      },
      mediaUrls: initialMedia,
      attachments: initialAttachments,
      evidenceStatus: resolvedEvidenceStatus,
      evidenceUploadError,
      voiceTranscript,
      voiceLanguage,
      voiceIsCodeMixed: Boolean(voiceIsCodeMixed),
      aiSeverity,
      aiUrgency,
      aiClassification,
      aiSlaPrediction,
      resolutionProof: null,
      resolutionEvidence: [],
      resolutionAttempts: [],
      responseSlaHours,
      resolutionSlaHours,
      responseSlaDue: finalRespDue,
      resolutionSlaDue: finalResDue,
      seenAt: null,
      assignedOfficerId: null,
      verifiedResolvedAt: null,
      closedAt: null,
      createdAt: nowIso,
      updatedAt: nowIso,
      history: [
        {
          status: 'SUBMITTED',
          timestamp: nowIso,
          actorId: req.user.uid,
          actorRole: req.user.role || 'citizen',
          remarks: 'Grievance submitted via NagarMitra Secure API'
        }
      ]
    };

    if (db) {
      try {
        await db.collection('complaints').doc(complaintId).set(complaintData);
      } catch (dbErr) {
        console.warn('[Complaints] Firestore write fallback to in-memory:', dbErr.message);
      }
    }
    inMemoryComplaints.set(complaintId, complaintData);

    // Audit log
    await recordAuditLog({
      action: 'COMPLAINT_CREATED',
      entityId: complaintId,
      actorId: req.user.uid,
      actorRole: req.user.role,
      departmentId: finalDeptId,
      isDemo: isDemoUser(req.user),
      details: {
        title,
        category: finalCat,
        department: finalDept,
        visibility: resolvedVisibility,
        isSensitive: resolvedIsSensitive
      }
    });

    return res.status(201).json({
      success: true,
      message: 'Grievance registered successfully',
      complaintId,
      complaint: complaintData
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: 'Failed to create grievance',
      details: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
});

/**
 * GET /api/complaints/public
 * Public community feed with strict privacy protection.
 * NEVER returns PRIVATE or SENSITIVE complaints under any circumstances.
 * Sanitizes submitter personal identity (email, phone, address, precise coords).
 */
router.get('/public', optionalAuthenticateToken, async (req, res) => {
  try {
    const { category, district, village, limit = 50, sortBy = 'recent' } = req.query;
    const lmt = Math.min(Number(limit) || 50, 100);

    let results = [];
    if (db) {
      try {
        let colRef = db.collection('complaints');
        let queryRef = colRef
          .where('visibility', '==', 'PUBLIC')
          .where('isSensitive', '==', false);

        if (category && category !== 'all') {
          queryRef = queryRef.where('category', '==', category);
        }
        if (district && district !== 'all') {
          queryRef = queryRef.where('district', '==', district);
        }

        const snapshot = await queryRef.limit(lmt).get();
        snapshot.forEach(doc => results.push(doc.data()));
      } catch (dbErr) {
        console.warn('[Complaints] Firestore public query fallback:', dbErr.message);
      }
    }

    const mapById = new Map();
    for (const [id, c] of inMemoryComplaints.entries()) {
      mapById.set(id, c);
    }
    for (const c of results) {
      const cid = c.id || c.complaintId;
      if (cid && !mapById.has(cid)) {
        mapById.set(cid, c);
      }
    }
    results = Array.from(mapById.values());

    // Strict in-memory safeguard: Exclude any PRIVATE or SENSITIVE complaint and enforce demo scope
    const reqIsDemo = isDemoUser(req.user);
    results = results.filter(c => {
      if (reqIsDemo !== isDemoComplaint(c)) return false;
      const isRestricted = c.visibility === 'PRIVATE' || c.visibility === 'SENSITIVE' || c.isSensitive === true;
      if (isRestricted) return false;
      if (category && category !== 'all' && c.category !== category && c.categoryId !== category) return false;
      if (district && district !== 'all' && (c.district || c.location?.district)?.toLowerCase() !== district.toLowerCase()) return false;
      if (village && village !== 'all' && (c.village || c.location?.village)?.toLowerCase() !== village.toLowerCase()) return false;
      return true;
    });

    // Privacy Masking: Remove personal contact identifiers
    const sanitized = results.map(c => {
      const { citizenEmail, citizenPhone, phone, citizenAddress, ...safe } = c;
      const genCoords = safe.location?.latitude != null && safe.location?.longitude != null ? {
        latitude: Number(Number(safe.location.latitude).toFixed(2)),
        longitude: Number(Number(safe.location.longitude).toFixed(2))
      } : null;

      return {
        ...safe,
        reportedBy: 'Reported by a NagarMitra citizen',
        citizenName: safe.citizenName ? `${safe.citizenName.charAt(0)}***` : 'Citizen',
        publicCoordinates: genCoords,
        location: {
          ...safe.location,
          latitude: genCoords?.latitude ?? null,
          longitude: genCoords?.longitude ?? null,
          address: safe.landmark || safe.village || 'Municipal Area'
        }
      };
    });

    if (sortBy === 'critical') {
      sanitized.sort((a, b) => (b.priorityScore || 0) - (a.priorityScore || 0));
    } else {
      sanitized.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    }

    return res.status(200).json({
      success: true,
      count: sanitized.length,
      complaints: sanitized
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: 'Failed to fetch public complaints feed',
      details: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
});

/**
 * GET /api/complaints
 * Retrieve grievances with server-side role filtering and department isolation.
 */
router.get('/', authenticateToken, async (req, res) => {
  try {
    const { role = 'citizen', uid } = req.user;
    const userDept = req.user.department || req.user.departmentId || null;

    if ((role === 'officer' || role === 'department_admin') && !userDept) {
      return res.status(403).json({
        success: false,
        error: 'Forbidden: Department assignment is required to access department grievances.'
      });
    }

    let results = [];

    if (db) {
      try {
        let colRef = db.collection('complaints');
        let queryRef;

        if (role === 'citizen') {
          queryRef = colRef.where('citizenId', '==', uid);
          const snapshot = await queryRef.get();
          snapshot.forEach(doc => results.push(doc.data()));
        } else if (role === 'officer' || role === 'department_admin') {
          const snapshot = await colRef.get();
          snapshot.forEach(doc => {
            const data = doc.data();
            if (matchesDepartment(userDept, data)) {
              results.push(data);
            }
          });
        } else {
          // super_admin sees all
          const snapshot = await colRef.get();
          snapshot.forEach(doc => results.push(doc.data()));
        }
      } catch (dbErr) {
        console.warn('[Complaints] Firestore query notice:', dbErr.message);
      }
    }

    // In-memory fallback / merge when running without persistent Firestore
    if (results.length === 0 && inMemoryComplaints.size > 0) {
      const all = Array.from(inMemoryComplaints.values());
      if (role === 'citizen') {
        results = all.filter(c => c.citizenId === uid);
      } else if (role === 'officer' || role === 'department_admin') {
        results = all.filter(c => matchesDepartment(userDept, c));
      } else {
        results = all;
      }
    }

    // Enforce demo vs production isolation
    results = results.filter(c => matchesDemoScope(req.user, c));

    return res.status(200).json({
      success: true,
      count: results.length,
      complaints: results
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: 'Failed to fetch grievances',
      details: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
});

/**
 * GET /api/complaints/:id
 * Retrieve specific grievance details with 3-tier visibility and RBAC checks.
 */
router.get('/:id', authenticateToken, async (req, res) => {
  try {
    const { id } = req.params;
    let complaint = null;

    if (db) {
      try {
        const docSnap = await db.collection('complaints').doc(id).get();
        if (docSnap.exists) {
          complaint = docSnap.data();
        }
      } catch (dbErr) {
        console.warn('[Complaints] Firestore doc get notice:', dbErr.message);
      }
    }

    if (!complaint) {
      complaint = inMemoryComplaints.get(id);
    }

    if (!complaint) {
      return res.status(404).json({
        success: false,
        error: `Grievance with ID "${id}" was not found.`
      });
    }

    if (!matchesDemoScope(req.user, complaint)) {
      return res.status(403).json({
        success: false,
        error: 'Forbidden: Cross-scope complaint access is not permitted.'
      });
    }

    // Authorization & Visibility check:
    // 1. Super Admin: full access
    if (req.user.role === 'super_admin') {
      return res.status(200).json({ success: true, complaint });
    }

    // 2. Officers and Department Admins: must match department
    if (req.user.role === 'officer' || req.user.role === 'department_admin') {
      if (req.user.department && !matchesDepartment(req.user.department, complaint)) {
        return res.status(403).json({
          success: false,
          error: 'Forbidden: You are not authorized to view grievances outside your assigned department.'
        });
      }
      return res.status(200).json({ success: true, complaint });
    }

    // 3. Citizens:
    if (req.user.role === 'citizen') {
      // Submitting citizen can view all details of their own complaint
      if (complaint.citizenId === req.user.uid) {
        return res.status(200).json({ success: true, complaint });
      }

      // If complaint is PRIVATE or SENSITIVE: non-owners are strictly blocked
      if (complaint.visibility === 'PRIVATE' || complaint.visibility === 'SENSITIVE' || complaint.isSensitive === true) {
        return res.status(403).json({
          success: false,
          error: 'Forbidden: You are not authorized to view this grievance.'
        });
      }

      // If complaint is PUBLIC and non-sensitive: citizen can view, with personal identity/contact redacted
      const { citizenEmail, citizenPhone, phone, citizenAddress, ...safeComplaint } = complaint;
      const genCoords = safeComplaint.location?.latitude != null && safeComplaint.location?.longitude != null ? {
        latitude: Number(Number(safeComplaint.location.latitude).toFixed(2)),
        longitude: Number(Number(safeComplaint.location.longitude).toFixed(2)),
      } : null;
      return res.status(200).json({
        success: true,
        complaint: {
          ...safeComplaint,
          citizenName: safeComplaint.citizenName ? `${safeComplaint.citizenName.charAt(0)}***` : 'Verified Citizen',
          location: safeComplaint.location ? {
            ...safeComplaint.location,
            latitude: genCoords?.latitude ?? null,
            longitude: genCoords?.longitude ?? null,
            lat: genCoords?.latitude ?? null,
            lng: genCoords?.longitude ?? null,
          } : safeComplaint.location,
        }
      });
    }

    return res.status(200).json({ success: true, complaint });
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: 'Failed to retrieve grievance',
      details: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
});

/**
 * PATCH /api/complaints/:id/status
 * Transition grievance status with strict server-side RBAC and evidence schema updates.
 */
router.patch(
  '/:id/status',
  authenticateToken,
  requireRole(['officer', 'department_admin', 'super_admin']),
  validateStatusUpdate,
  async (req, res) => {
    try {
      const { id } = req.params;
      const { status, remarks = '', afterMediaUrls = [], resolutionProof = null } = req.body;
      const normalizedStatus = status.toUpperCase();
      const nowIso = new Date().toISOString();

      let complaint = inMemoryComplaints.get(id);

      if (db) {
        try {
          const docRef = db.collection('complaints').doc(id);
          const docSnap = await docRef.get();
          if (docSnap.exists) {
            complaint = docSnap.data();
          }
        } catch (dbErr) {
          console.warn('[Complaints] Firestore lookup notice:', dbErr.message);
        }
      }

      if (!complaint) {
        return res.status(404).json({
          success: false,
          error: `Grievance with ID "${id}" was not found.`
        });
      }

      if (!matchesDemoScope(req.user, complaint)) {
        return res.status(403).json({
          success: false,
          error: 'Forbidden: Cross-scope complaint modification is not permitted.'
        });
      }

      // Department check for officers/department admins
      if (
        (req.user.role === 'officer' || req.user.role === 'department_admin') &&
        req.user.department &&
        !matchesDepartment(req.user.department, complaint)
      ) {
        return res.status(403).json({
          success: false,
          error: `Forbidden: Officer assigned to department "${req.user.department}" cannot modify complaint assigned to "${complaint.department}".`
        });
      }

      // Lifecycle workflow transition validation:
      // 1. Immutable CLOSED state check
      if (complaint.status === 'CLOSED' && normalizedStatus !== 'REOPENED') {
        return res.status(400).json({
          success: false,
          error: 'Invalid status transition: Cannot modify a CLOSED complaint unless officially reopened.'
        });
      }

      // 2. Closure authorization & prerequisite verification gate check
      if (normalizedStatus === 'CLOSED') {
        if (!['department_admin', 'super_admin'].includes(req.user.role)) {
          return res.status(403).json({
            success: false,
            error: 'Forbidden: Only department administrators or super admin can close grievances.'
          });
        }
        if (!['VERIFIED_RESOLVED', 'RESOLVED'].includes(complaint.status)) {
          return res.status(400).json({
            success: false,
            error: `Invalid status transition: A grievance can only be CLOSED after it has been VERIFIED_RESOLVED by an administrator. Current status is ${complaint.status}.`
          });
        }
      }

      // 3. Admin verification sign-off check
      if (normalizedStatus === 'VERIFIED_RESOLVED') {
        if (!['department_admin', 'super_admin'].includes(req.user.role)) {
          return res.status(403).json({
            success: false,
            error: 'Forbidden: Only department administrators or super admin can verify and resolve grievances.'
          });
        }
        if (!['RESOLUTION_SUBMITTED', 'COMMUNITY_ACTION_SUBMITTED', 'VERIFICATION', 'IN_PROGRESS'].includes(complaint.status)) {
          return res.status(400).json({
            success: false,
            error: `Invalid status transition: Cannot verify and resolve a complaint directly from status ${complaint.status}.`
          });
        }
      }

      // 4. Rework required check
      if (normalizedStatus === 'REWORK_REQUIRED') {
        if (!['department_admin', 'super_admin'].includes(req.user.role)) {
          return res.status(403).json({
            success: false,
            error: 'Forbidden: Only department administrators or super admin can request rework.'
          });
        }
      }

      const historyEntry = {
        fromStatus: complaint.status,
        toStatus: normalizedStatus,
        timestamp: nowIso,
        actorId: req.user.uid,
        actorRole: req.user.role,
        remarks: remarks || `Status changed to ${normalizedStatus}`
      };

      complaint.status = normalizedStatus;
      complaint.updatedAt = nowIso;
      complaint.history = [...(complaint.history || []), historyEntry];

      // Handle specific status schema fields
      if (normalizedStatus === 'SEEN') {
        complaint.seenAt = nowIso;
        complaint.assignedOfficerId = req.user.uid;
      } else if (normalizedStatus === 'RESOLUTION_SUBMITTED') {
        const proofObj = resolutionProof || {
          submittedByType: 'OFFICER',
          submittedById: req.user.uid,
          submittedByName: req.user.displayName || 'Field Officer',
          remarks: remarks || 'Resolution evidence attached.',
          afterMediaUrls: Array.isArray(afterMediaUrls) ? afterMediaUrls : [],
          submittedAt: nowIso
        };
        complaint.resolutionProof = proofObj;
        complaint.verificationSubmittedAt = nowIso;
        complaint.verificationSlaDue = new Date(Date.now() + 24 * 3600 * 1000).toISOString();
        complaint.assignedOfficerId = req.user.uid;
        complaint.resolutionAttempts = [
          ...(complaint.resolutionAttempts || []),
          { ...proofObj, attemptNumber: (complaint.resolutionAttempts?.length || 0) + 1 }
        ];
      } else if (normalizedStatus === 'VERIFIED_RESOLVED') {
        complaint.verifiedResolvedAt = nowIso;
        complaint.verifiedById = req.user.uid;
        complaint.verifiedByName = req.user.displayName || 'Admin Supervisor';
        complaint.verificationNote = remarks || 'Resolution inspected and verified.';
        complaint.reworkRequired = false;
      } else if (normalizedStatus === 'REWORK_REQUIRED') {
        complaint.reworkRequired = true;
        complaint.reworkReason = remarks;
        complaint.reworkCount = (complaint.reworkCount || 0) + 1;
      } else if (normalizedStatus === 'CLOSED') {
        complaint.closedAt = nowIso;
        complaint.closedById = req.user.uid;
        complaint.closedByName = req.user.displayName || 'Admin Supervisor';
        complaint.closureRemarks = remarks;
      }

      if (db) {
        try {
          await db.collection('complaints').doc(id).set(complaint, { merge: true });
        } catch (dbErr) {
          console.warn('[Complaints] Firestore update notice:', dbErr.message);
        }
      }
      inMemoryComplaints.set(id, complaint);

      // Record audit log
      await recordAuditLog({
        action: 'STATUS_CHANGED',
        entityId: id,
        actorId: req.user.uid,
        actorRole: req.user.role,
        details: { fromStatus: historyEntry.fromStatus, toStatus: normalizedStatus, remarks }
      });

      return res.status(200).json({
        success: true,
        message: `Status successfully updated to ${normalizedStatus}`,
        complaint
      });
    } catch (error) {
      return res.status(500).json({
        success: false,
        error: 'Failed to update status',
        details: process.env.NODE_ENV === 'development' ? error.message : undefined
      });
    }
  }
);

/**
 * PATCH /api/complaints/:id/visibility
 * Update grievance visibility with authorization check and download-token sanitization.
 */
router.patch('/:id/visibility', authenticateToken, async (req, res) => {
  try {
    const { id } = req.params;
    const { visibility } = req.body || {};
    const normVisibility = String(visibility || '').toUpperCase();

    if (!['PUBLIC', 'PRIVATE', 'SENSITIVE'].includes(normVisibility)) {
      return res.status(400).json({
        success: false,
        error: 'Invalid visibility value. Allowed values: PUBLIC, PRIVATE, SENSITIVE'
      });
    }

    let complaint = inMemoryComplaints.get(id);
    if (db) {
      try {
        const snap = await db.collection('complaints').doc(id).get();
        if (snap.exists) complaint = snap.data();
      } catch (err) {
        console.warn('[Complaints] Firestore lookup notice:', err.message);
      }
    }

    if (!complaint) {
      return res.status(404).json({ success: false, error: `Grievance with ID "${id}" was not found.` });
    }

    const isOwner = req.user.uid === complaint.citizenId;
    const isSuperAdmin = req.user.role === 'super_admin';
    const isDeptAdmin = req.user.role === 'department_admin' && matchesDepartment(req.user.department, complaint);

    if (!isOwner && !isSuperAdmin && !isDeptAdmin) {
      return res.status(403).json({
        success: false,
        error: 'Forbidden: You do not have permission to modify this grievance visibility.'
      });
    }

    const isSensitive = normVisibility === 'SENSITIVE';
    const isRestricted = normVisibility === 'PRIVATE' || isSensitive;
    const nowIso = new Date().toISOString();

    let sanitizedMediaUrls = Array.isArray(complaint.mediaUrls) ? [...complaint.mediaUrls] : [];
    if (isRestricted) {
      sanitizedMediaUrls = sanitizedMediaUrls.map(extractStoragePath);
    }

    let sanitizedResolutionProof = complaint.resolutionProof ? { ...complaint.resolutionProof } : null;
    if (sanitizedResolutionProof && Array.isArray(sanitizedResolutionProof.afterMediaUrls) && isRestricted) {
      sanitizedResolutionProof.afterMediaUrls = sanitizedResolutionProof.afterMediaUrls.map(extractStoragePath);
      sanitizedResolutionProof.evidenceVisibility = 'PRIVATE_EVIDENCE';
    }

    complaint.visibility = normVisibility;
    complaint.isSensitive = isSensitive;
    complaint.mediaUrls = sanitizedMediaUrls;
    if (sanitizedResolutionProof) {
      complaint.resolutionProof = sanitizedResolutionProof;
    }
    complaint.updatedAt = nowIso;
    complaint.history = [
      ...(complaint.history || []),
      {
        action: 'VISIBILITY_CHANGED',
        fromVisibility: complaint.visibility,
        toVisibility: normVisibility,
        isSensitive,
        timestamp: nowIso,
        actorId: req.user.uid,
        actorRole: req.user.role
      }
    ];

    if (db) {
      try {
        await db.collection('complaints').doc(id).update({
          visibility: normVisibility,
          isSensitive,
          mediaUrls: sanitizedMediaUrls,
          ...(sanitizedResolutionProof ? { resolutionProof: sanitizedResolutionProof } : {}),
          updatedAt: nowIso,
          history: complaint.history
        });
      } catch (err) {
        console.warn('[Complaints] Firestore visibility update notice:', err.message);
      }
    }
    inMemoryComplaints.set(id, complaint);

    await recordAuditLog({
      action: 'VISIBILITY_UPDATED',
      entityId: id,
      actorId: req.user.uid,
      actorRole: req.user.role,
      details: { newVisibility: normVisibility, isSensitive }
    });

    return res.status(200).json({
      success: true,
      message: `Visibility successfully updated to ${normVisibility}`,
      complaint
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: 'Failed to update visibility',
      details: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
});

export {
  inMemoryComplaints,
  inMemoryAuditLogs,
  matchesDepartment,
  extractStoragePath,
};
export default router;
