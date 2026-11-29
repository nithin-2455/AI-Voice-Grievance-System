/**
 * @file firebaseAdmin.js
 * @description Secure server-side Firebase Admin SDK initialization.
 * Keeps service account credentials strictly on the server and provides
 * token verification and trusted database operations.
 */

import fs from 'fs';
import { initializeApp, getApps, cert } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { config } from '../config/config.js';

let app = null;
let auth = null;
let db = null;
let isConfiguredWithServiceAccount = false;
let lastInitError = null;

try {
  const skipLiveFirebaseInTest =
    process.env.NODE_ENV === 'test' &&
    !process.env.FIRESTORE_EMULATOR_HOST &&
    process.env.ALLOW_LIVE_FIREBASE_IN_TESTS !== 'true';

  const existingApps = getApps();
  if (skipLiveFirebaseInTest) {
    isConfiguredWithServiceAccount = false;
  } else if (existingApps.length > 0) {
    app = existingApps[0];
    isConfiguredWithServiceAccount = Boolean(app.options && app.options.credential);
  } else {
    const { projectId, clientEmail, privateKey, credentialsPath } = config.firebase;

    if (clientEmail && privateKey) {
      app = initializeApp({
        credential: cert({
          projectId,
          clientEmail,
          privateKey
        }),
        projectId
      });
      isConfiguredWithServiceAccount = true;
    } else if (credentialsPath && fs.existsSync(credentialsPath)) {
      app = initializeApp({
        credential: cert(credentialsPath),
        projectId
      });
      isConfiguredWithServiceAccount = true;
    } else if (process.env.GOOGLE_APPLICATION_CREDENTIALS && fs.existsSync(process.env.GOOGLE_APPLICATION_CREDENTIALS)) {
      app = initializeApp({
        credential: cert(process.env.GOOGLE_APPLICATION_CREDENTIALS),
        projectId
      });
      isConfiguredWithServiceAccount = true;
    } else {
      // Prototype / Test mode without service account key
      app = initializeApp({
        projectId: projectId || 'nagarmitra-ai-233fa'
      });
      isConfiguredWithServiceAccount = false;
    }
  }

  if (isConfiguredWithServiceAccount) {
    auth = getAuth(app);
    db = getFirestore(app);
  } else {
    // Graceful offline/test mode without credentials
    auth = null;
    db = null;
  }
} catch (error) {
  lastInitError = error.message;
  console.warn('[FirebaseAdmin] Initialization warning (running in degraded/prototype mode):', error.message);
}

/**
 * Verify Firebase ID Token securely.
 * In production: strictly calls Firebase Admin auth().verifyIdToken.
 * In local dev / test: handles mock test tokens when configured without breaking.
 *
 * @param {string} token - The raw ID token from the Authorization header
 * @returns {Promise<object>} Decoded token payload
 */
export async function verifyToken(token) {
  if (!token || typeof token !== 'string') {
    throw new Error('Authentication token is required');
  }

  // Explicitly reject development mock tokens in production
  if (token.startsWith('mock-token-') || token.startsWith('test-token-')) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('Security Violation: Development and test mock tokens are strictly prohibited in production.');
    }

    if (token.startsWith('test-token-demo|')) {
      const [, role = 'citizen', uid = 'demo-citizen-01', dept = 'none'] = token.split('|');
      const departmentId = dept && dept !== 'none' ? dept : null;
      return {
        uid,
        email: `demo.${role}@nagarmitra.demo`,
        role,
        departmentId,
        department: departmentId,
        isDemo: true,
        auth_time: Math.floor(Date.now() / 1000),
        iss: 'mock-demo-issuer',
        aud: config.firebase.projectId
      };
    }

    const parts = token.split('-');
    const role = parts[2] || 'citizen';
    const uid = parts[3] || `usr-${role}-001`;
    const department = parts[4] || (role === 'officer' ? 'roads' : undefined);

    return {
      uid,
      email: `${role}@nagarmitra.gov.in`,
      role,
      department,
      auth_time: Math.floor(Date.now() / 1000),
      iss: 'mock-issuer',
      aud: config.firebase.projectId
    };
  }

  if (!auth) {
    throw new Error('Firebase Admin Auth service is uninitialized');
  }

  return await auth.verifyIdToken(token);
}

export { app, auth, db, isConfiguredWithServiceAccount, lastInitError };
export default { app, auth, db, verifyToken, isConfiguredWithServiceAccount, lastInitError };
