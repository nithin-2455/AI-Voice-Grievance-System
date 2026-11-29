/**
 * @file rbacMiddleware.js
 * @description Role-Based Access Control (RBAC) middleware for Express routes.
 * Enforces server-side authorization. Never trusts client-supplied roles.
 */

import { db } from '../services/firebaseAdmin.js';

/**
 * Higher-order middleware to require specific role(s).
 *
 * @param {string|string[]} allowedRoles - Role or array of roles permitted to access route
 */
export function requireRole(allowedRoles) {
  const roles = Array.isArray(allowedRoles) ? allowedRoles : [allowedRoles];

  return async (req, res, next) => {
    try {
      if (!req.user || !req.user.uid) {
        return res.status(401).json({
          success: false,
          error: 'Unauthorized: User authentication required'
        });
      }

      let userRole = req.user.role;
      let userDepartment = req.user.department || req.user.departmentId;

      // If role is not directly embedded in token claims, attempt to verify against Firestore users collection
      if (!userRole && db) {
        try {
          const userDoc = await db.collection('users').doc(req.user.uid).get();
          if (userDoc.exists) {
            const userData = userDoc.data();
            userRole = userData.role;
            userDepartment = userDepartment || userData.department || userData.departmentId;
            // Cache onto req.user for current request lifecycle
            req.user.role = userRole;
          }
        } catch (dbErr) {
          console.warn('[RBAC] Could not fetch user document for role verification:', dbErr.message);
        }
      }

      if (userDepartment) {
        req.user.department = userDepartment;
        req.user.departmentId = userDepartment;
      }

      // Default role fallback to citizen if unassigned
      userRole = userRole || 'citizen';

      // Check if user's verified role is allowed
      if (!roles.includes(userRole)) {
        return res.status(403).json({
          success: false,
          error: `Forbidden: Access requires one of [${roles.join(', ')}]. Current role: '${userRole}'.`,
          code: 'INSUFFICIENT_PERMISSIONS'
        });
      }

      next();
    } catch (error) {
      return res.status(500).json({
        success: false,
        error: 'Internal authorization error',
        details: process.env.NODE_ENV === 'development' ? error.message : undefined
      });
    }
  };
}

export default requireRole;
