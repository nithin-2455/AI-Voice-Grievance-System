/**
 * @file authMiddleware.js
 * @description Authentication middleware for verifying Firebase ID tokens.
 * Extracts the bearer token, verifies authenticity on the server side,
 * and attaches verified user identity claims to req.user.
 */

import { verifyToken } from '../services/firebaseAdmin.js';

export async function authenticateToken(req, res, next) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({
        success: false,
        error: 'Unauthorized: Missing or malformed Authorization header (Bearer token required)'
      });
    }

    const token = authHeader.split('Bearer ')[1]?.trim();
    if (!token) {
      return res.status(401).json({
        success: false,
        error: 'Unauthorized: Empty token provided'
      });
    }

    const decoded = await verifyToken(token);
    req.user = decoded;
    next();
  } catch (error) {
    return res.status(401).json({
      success: false,
      error: 'Unauthorized: Invalid, expired, or revoked authentication token',
      details: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
}

/**
 * Optional authentication: Attaches req.user if valid token present, but does not reject if missing.
 */
export async function optionalAuthenticateToken(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    req.user = null;
    return next();
  }

  const token = authHeader.split('Bearer ')[1]?.trim();
  if (!token) {
    req.user = null;
    return next();
  }

  try {
    const decoded = await verifyToken(token);
    req.user = decoded;
  } catch {
    req.user = null;
  }
  next();
}

export default authenticateToken;
