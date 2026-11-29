/**
 * @file auditRoutes.js
 * @description Secure audit log routing tier.
 * Restricts audit trail visibility to authorized administrative roles.
 */

import { Router } from 'express';
import { db } from '../services/firebaseAdmin.js';
import { authenticateToken } from '../middleware/authMiddleware.js';
import { requireRole } from '../middleware/rbacMiddleware.js';
import { inMemoryAuditLogs } from './complaintRoutes.js';

const router = Router();

/**
 * GET /api/audit-logs
 * Protected: Requires department_admin or super_admin role.
 */
router.get(
  '/',
  authenticateToken,
  requireRole(['department_admin', 'super_admin']),
  async (req, res) => {
    try {
      const { limit = 50, action, entityId } = req.query;
      const numLimit = Math.min(parseInt(limit, 10) || 50, 100);
      const isDeptAdmin = req.user.role === 'department_admin';
      const reqIsDemo = Boolean(req.user.isDemo === true);
      const userDept = req.user.departmentId || req.user.department || null;

      if (isDeptAdmin && !userDept) {
        return res.status(403).json({
          success: false,
          error: 'Forbidden: Department assignment is required to access department audit logs.',
        });
      }

      let logs = [];

      if (db) {
        try {
          let colRef = db.collection('audit_logs');
          if (reqIsDemo) {
            colRef = colRef.where('isDemo', '==', true);
          }
          if (isDeptAdmin) {
            colRef = colRef.where('departmentId', '==', userDept);
          }
          if (action) {
            colRef = colRef.where('action', '==', action);
          }
          if (entityId) {
            colRef = colRef.where('entityId', '==', entityId);
          }
          const snapshot = await colRef.limit(numLimit).get();
          snapshot.forEach(doc => logs.push(doc.data()));
        } catch (dbErr) {
          console.warn('[AuditLogs] Firestore query notice:', dbErr.message);
        }
      }

      // Merge with in-memory store if needed
      if (logs.length === 0 && inMemoryAuditLogs.length > 0) {
        let filtered = inMemoryAuditLogs;
        if (isDeptAdmin) {
          filtered = filtered.filter(l => (l.departmentId || l.details?.departmentId) === userDept);
        }
        if (action) {
          filtered = filtered.filter(l => l.action === action);
        }
        if (entityId) {
          filtered = filtered.filter(l => l.entityId === entityId);
        }
        logs = filtered.slice(-numLimit).reverse();
      }

      // Enforce demo vs production scope isolation
      logs = logs.filter(l => Boolean(l?.isDemo === true) === reqIsDemo);

      return res.status(200).json({
        success: true,
        count: logs.length,
        auditLogs: logs
      });
    } catch (error) {
      return res.status(500).json({
        success: false,
        error: 'Failed to fetch audit logs',
        details: process.env.NODE_ENV === 'development' ? error.message : undefined
      });
    }
  }
);

/**
 * POST /api/audit-logs
 * Append an audit entry directly from authenticated client actions.
 */
router.post('/', authenticateToken, async (req, res) => {
  try {
    const { action, entityType = 'GENERAL', entityId = 'SYSTEM', details = {} } = req.body;

    if (!action || typeof action !== 'string') {
      return res.status(400).json({
        success: false,
        error: 'Field "action" string is required'
      });
    }

    const auditEntry = {
      id: `AUD-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      action,
      entityType,
      entityId,
      actorId: req.user.uid,
      actorRole: req.user.role || 'citizen',
      departmentId: req.user.departmentId || req.user.department || null,
      isDemo: Boolean(req.user.isDemo === true),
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

    return res.status(201).json({
      success: true,
      auditLog: auditEntry
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: 'Failed to record audit log',
      details: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
});

export default router;
