/**
 * @file adminUserRoutes.js
 * @description Secure server-side user and role provisioning endpoints for Super Admin & Department Admin.
 * Uses Firebase Admin SDK so passwords are stored exclusively in Firebase Authentication (never in Firestore).
 */

import { Router } from 'express';
import { FieldValue } from 'firebase-admin/firestore';
import { authenticateToken } from '../middleware/authMiddleware.js';
import { requireRole } from '../middleware/rbacMiddleware.js';
import { auth, db, isConfiguredWithServiceAccount } from '../services/firebaseAdmin.js';
import { USER_ROLES, VALID_DEPARTMENTS } from '../config/constants.js';

const router = Router();

router.use(authenticateToken);
router.use((req, res, next) => {
  if (req.user?.isDemo) {
    return res.status(403).json({
      success: false,
      error: 'DEMO_FORBIDDEN',
      message: 'Demo sessions cannot provision or modify Firebase Authentication staff accounts.',
    });
  }
  next();
});
router.use(requireRole([USER_ROLES.SUPER_ADMIN, USER_ROLES.DEPARTMENT_ADMIN]));

/**
 * POST /api/admin/users
 * Super Admin: may create department_admin or officer for any valid department.
 * Department Admin: may ONLY create officer accounts for their own department.
 */
router.post('/', async (req, res) => {
  try {
    if (!isConfiguredWithServiceAccount || !auth || !db) {
      return res.status(503).json({
        success: false,
        error: 'FIREBASE_ADMIN_UNCONFIGURED',
        message: 'Firebase Admin SDK is not configured on the server.',
      });
    }

    const callerRole = req.user.role;
    const callerDept = req.user.departmentId || req.user.department || null;

    const email = (req.body?.email || '').trim().toLowerCase();
    const displayName = (req.body?.displayName || '').trim();
    const password = req.body?.password || '';
    const requestedRole = (req.body?.role || '').trim();
    const requestedDept = (req.body?.departmentId || '').trim().toLowerCase();

    if (!email || !email.includes('@')) {
      return res.status(400).json({ success: false, error: 'A valid email address is required.' });
    }
    if (!displayName) {
      return res.status(400).json({ success: false, error: 'Display name is required.' });
    }
    if (!password || password.length < 6) {
      return res.status(400).json({ success: false, error: 'Password must be at least 6 characters long.' });
    }

    if (callerRole === USER_ROLES.DEPARTMENT_ADMIN) {
      if (requestedRole !== USER_ROLES.OFFICER) {
        return res.status(403).json({
          success: false,
          error: 'Forbidden: Department Administrators can only create Officer accounts.',
        });
      }
      if (!callerDept || (requestedDept && requestedDept !== callerDept)) {
        return res.status(403).json({
          success: false,
          error: 'Forbidden: Department Administrators can only create Officer accounts for their own department.',
        });
      }
    } else if (callerRole === USER_ROLES.SUPER_ADMIN) {
      if (![USER_ROLES.DEPARTMENT_ADMIN, USER_ROLES.OFFICER].includes(requestedRole)) {
        return res.status(400).json({
          success: false,
          error: 'Invalid role: Super Admin can provision department_admin or officer accounts.',
        });
      }
    }

    const targetDept = callerRole === USER_ROLES.DEPARTMENT_ADMIN ? callerDept : requestedDept;
    if (!targetDept || !VALID_DEPARTMENTS.includes(targetDept)) {
      return res.status(400).json({
        success: false,
        error: `Invalid departmentId. Allowed: ${VALID_DEPARTMENTS.join(', ')}`,
      });
    }

    const userRecord = await auth.createUser({
      email,
      password,
      displayName,
      emailVerified: false,
    });

    await auth.setCustomUserClaims(userRecord.uid, {
      role: requestedRole,
      departmentId: targetDept,
      department: targetDept,
    });

    const now = FieldValue.serverTimestamp();
    const profile = {
      uid: userRecord.uid,
      email,
      displayName,
      role: requestedRole,
      departmentId: targetDept,
      department: targetDept,
      accountStatus: 'active',
      createdBy: req.user.uid,
      createdAt: now,
      updatedAt: now,
    };

    // Never store passwords in Firestore
    await db.collection('users').doc(userRecord.uid).set(profile, { merge: true });

    return res.status(201).json({
      success: true,
      user: {
        uid: userRecord.uid,
        email,
        displayName,
        role: requestedRole,
        departmentId: targetDept,
        accountStatus: 'active',
        createdAt: new Date().toISOString(),
      },
    });
  } catch (error) {
    const status = error.code === 'auth/email-already-exists' ? 409 : 500;
    return res.status(status).json({
      success: false,
      error: error.message || 'Failed to create department user account.',
    });
  }
});

/**
 * PATCH /api/admin/users/:uid/status
 * Activate/approve or suspend an account within caller's authorization scope.
 */
router.patch('/:uid/status', async (req, res) => {
  try {
    if (!isConfiguredWithServiceAccount || !auth || !db) {
      return res.status(503).json({
        success: false,
        error: 'FIREBASE_ADMIN_UNCONFIGURED',
        message: 'Firebase Admin SDK is not configured on the server.',
      });
    }

    const targetUid = req.params.uid;
    const nextStatus = (req.body?.accountStatus || '').trim().toLowerCase();
    if (!['active', 'suspended'].includes(nextStatus)) {
      return res.status(400).json({
        success: false,
        error: "Invalid accountStatus. Must be 'active' or 'suspended'.",
      });
    }

    if (targetUid === req.user.uid) {
      return res.status(400).json({
        success: false,
        error: 'Administrators cannot change their own account status.',
      });
    }

    const targetRef = db.collection('users').doc(targetUid);
    const targetSnap = await targetRef.get();
    if (!targetSnap.exists) {
      return res.status(404).json({ success: false, error: 'Target user profile not found.' });
    }

    const targetData = targetSnap.data();
    const callerRole = req.user.role;
    const callerDept = req.user.departmentId || req.user.department || null;

    if (callerRole === USER_ROLES.DEPARTMENT_ADMIN) {
      if (targetData.role !== USER_ROLES.OFFICER || targetData.departmentId !== callerDept) {
        return res.status(403).json({
          success: false,
          error: 'Forbidden: Department Administrators can only manage Officer accounts in their own department.',
        });
      }
    } else if (targetData.role === USER_ROLES.SUPER_ADMIN) {
      return res.status(403).json({
        success: false,
        error: 'Forbidden: Super Admin accounts cannot be modified via this endpoint.',
      });
    }

    await auth.updateUser(targetUid, { disabled: nextStatus !== 'active' });
    await targetRef.set(
      {
        accountStatus: nextStatus,
        updatedAt: FieldValue.serverTimestamp(),
        updatedBy: req.user.uid,
      },
      { merge: true }
    );

    return res.status(200).json({
      success: true,
      uid: targetUid,
      accountStatus: nextStatus,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: error.message || 'Failed to update account status.',
    });
  }
});

export default router;

