/**
 * @file provisionAdmin.js
 * @description Secure, idempotent administrator and officer account provisioning CLI for NagarMitra AI.
 * Uses Firebase Admin SDK to provision Firebase Auth credentials and Firestore /users/{uid} profiles.
 *
 * Supported flags:
 *   --email <email>       Target administrator or officer email address (required)
 *   --name <displayName>  Display name for the administrator
 *   --role <role>         Role: department_admin (default), officer, or super_admin
 *   --dept <departmentId> Department: roads, water, garbage, drainage, streetlights, infrastructure, other
 *   --password <pwd>      Explicit temporary password (never logged or printed)
 *   --send-invite         Generate secure password-reset invitation link after account exists
 *   --dry-run             Audit and validate configuration without modifying Firebase
 *   --output-link-file    Path to write one-time reset link file securely (defaults to scratch/admin-reset-link.txt)
 */

import fs from 'node:fs';
import path from 'node:path';
import { FieldValue } from 'firebase-admin/firestore';
import { auth as defaultAuth, db as defaultDb, isConfiguredWithServiceAccount } from '../server/services/firebaseAdmin.js';
import { USER_ROLES, CATEGORIES } from '../src/models/schema.js';

export const VALID_ROLES = [
  USER_ROLES.DEPARTMENT_ADMIN,
  USER_ROLES.OFFICER,
  USER_ROLES.SUPER_ADMIN
];

export const VALID_DEPARTMENTS = Object.values(CATEGORIES).map(c => c.id);

/**
 * Parse CLI flags into option dictionary
 */
export function parseArgs(rawArgs = process.argv.slice(2)) {
  const opts = {
    email: null,
    displayName: null,
    role: USER_ROLES.DEPARTMENT_ADMIN,
    departmentId: null,
    password: process.env.ADMIN_INITIAL_PASSWORD || null,
    sendInvite: false,
    dryRun: false,
    outputLinkFile: null,
    continueUrl: null
  };

  for (let i = 0; i < rawArgs.length; i++) {
    const arg = rawArgs[i];
    switch (arg) {
      case '--email':
        opts.email = rawArgs[++i];
        break;
      case '--name':
        opts.displayName = rawArgs[++i];
        break;
      case '--role':
        opts.role = rawArgs[++i];
        break;
      case '--dept':
      case '--department':
        opts.departmentId = rawArgs[++i];
        break;
      case '--password':
        opts.password = rawArgs[++i];
        break;
      case '--send-invite':
        opts.sendInvite = true;
        break;
      case '--dry-run':
        opts.dryRun = true;
        break;
      case '--output-link-file':
        opts.outputLinkFile = rawArgs[++i];
        break;
      case '--continue-url':
      case '--action-url':
        opts.continueUrl = rawArgs[++i];
        break;
    }
  }

  return opts;
}

/**
 * Validates the generated Firebase password-reset link.
 * Ensures:
 * - Valid URL structure
 * - mode=resetPassword
 * - Non-empty apiKey
 * - Non-empty oobCode
 * - Non-empty continueUrl (matching expectedContinueUrl if supplied)
 *
 * Never prints or exposes the actual credentials or token values.
 *
 * @param {string} link - The raw generated link
 * @param {string} [expectedContinueUrl] - Optional expected continue URL
 * @returns {object} Link verification summary
 */
export function validateResetLink(link, expectedContinueUrl = null) {
  if (!link || typeof link !== 'string') {
    throw new Error('Verification Error: Generated reset link is empty or not a string.');
  }

  let parsed;
  try {
    parsed = new URL(link);
  } catch (err) {
    throw new Error(`Verification Error: Generated reset link is not a valid URL: ${err.message}`);
  }

  const mode = parsed.searchParams.get('mode');
  if (mode !== 'resetPassword') {
    throw new Error(`Verification Error: Invalid action mode '${mode}'. Expected 'resetPassword'.`);
  }

  const apiKey = parsed.searchParams.get('apiKey');
  if (!apiKey || apiKey.trim() === '') {
    throw new Error('Verification Error: Generated reset link is missing the required apiKey parameter.');
  }

  const oobCode = parsed.searchParams.get('oobCode');
  if (!oobCode || oobCode.trim() === '') {
    throw new Error('Verification Error: Generated reset link is missing the required oobCode parameter.');
  }

  const actualContinueUrl = parsed.searchParams.get('continueUrl');
  if (expectedContinueUrl) {
    if (!actualContinueUrl) {
      throw new Error('Verification Error: Generated reset link is missing the continueUrl parameter.');
    }
    try {
      const parsedExpected = new URL(expectedContinueUrl);
      const parsedActual = new URL(actualContinueUrl);
      if (parsedActual.origin !== parsedExpected.origin || parsedActual.pathname !== parsedExpected.pathname) {
        throw new Error(`Verification Error: Generated continueUrl '${parsedActual.origin}${parsedActual.pathname}' does not match expected '${parsedExpected.origin}${parsedExpected.pathname}'.`);
      }
    } catch (e) {
      if (!actualContinueUrl.includes(expectedContinueUrl)) {
        throw new Error(`Verification Error: Generated continueUrl does not match expected continue URL: ${e.message}`);
      }
    }
  }

  return {
    origin: parsed.origin,
    pathname: parsed.pathname,
    mode,
    hasApiKey: true,
    hasOobCode: true,
    continueUrl: actualContinueUrl || null
  };
}

/**
 * Validates options against the system governance schema
 */
export function validateProvisioningOptions(opts) {
  const email = (opts.email || '').trim().toLowerCase();
  if (!email || !email.includes('@') || !email.includes('.')) {
    throw new Error('Validation Error: A valid email address is required (--email).');
  }

  const role = opts.role || USER_ROLES.DEPARTMENT_ADMIN;
  if (!VALID_ROLES.includes(role)) {
    throw new Error(`Validation Error: Invalid role '${role}'. Must be one of: ${VALID_ROLES.join(', ')}.`);
  }

  let departmentId = opts.departmentId ? opts.departmentId.trim().toLowerCase() : null;

  if (role === USER_ROLES.SUPER_ADMIN) {
    if (departmentId) {
      throw new Error("Validation Error: Super Admin operates municipality-wide and cannot be assigned to a specific department (--dept must be omitted).");
    }
  } else {
    if (!departmentId) {
      throw new Error(`Validation Error: Role '${role}' requires a valid department (--dept). Allowed departments: ${VALID_DEPARTMENTS.join(', ')}.`);
    }
    if (!VALID_DEPARTMENTS.includes(departmentId)) {
      throw new Error(`Validation Error: Unknown department '${departmentId}'. Allowed departments: ${VALID_DEPARTMENTS.join(', ')}.`);
    }
  }

  const displayName = (opts.displayName || opts.name || '').trim() || (
    role === USER_ROLES.SUPER_ADMIN
      ? 'Chief Municipal Super Admin'
      : `${departmentId.toUpperCase()} Department Admin`
  );

  const rawContinueUrl = opts.continueUrl || opts.actionUrl || process.env.APP_URL || 'http://localhost/login';
  let continueUrl;
  try {
    const parsed = new URL(rawContinueUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error('Continue URL must use http or https protocol.');
    }
    continueUrl = parsed.toString();
  } catch (err) {
    throw new Error(`Validation Error: Invalid continue URL '${rawContinueUrl}': ${err.message}`);
  }

  return {
    email,
    role,
    departmentId,
    displayName,
    password: opts.password || null,
    sendInvite: Boolean(opts.sendInvite),
    dryRun: Boolean(opts.dryRun),
    outputLinkFile: opts.outputLinkFile || null,
    continueUrl
  };
}

/**
 * Idempotently provision an administrator or officer account
 * Supports dependency injection for automated testing.
 */
export async function provisionAccount(rawOpts, deps = {}) {
  const validated = validateProvisioningOptions(rawOpts);
  const auth = deps.auth || defaultAuth;
  const db = deps.db || defaultDb;
  const isConfigured = deps.isConfigured !== undefined ? deps.isConfigured : isConfiguredWithServiceAccount;

  if (!isConfigured || !auth || !db) {
    throw new Error('Firebase Admin SDK is unconfigured or unavailable. Ensure service account credentials are loaded.');
  }

  const { email, role, departmentId, displayName, password, sendInvite, dryRun, outputLinkFile, continueUrl } = validated;

  const report = {
    target: {
      email,
      role,
      departmentId: departmentId || 'none (municipality-wide)',
      displayName,
      mode: dryRun ? 'DRY-RUN' : 'LIVE'
    },
    authStatus: null,
    firestoreStatus: null,
    customClaimsSet: false,
    invitationGenerated: false,
    linkFile: null,
    continueUrl: null
  };

  // 1. Inspect existing Firebase Auth state
  let existingUser = null;
  try {
    existingUser = await auth.getUserByEmail(email);
    report.authStatus = `EXISTING_USER (UID: ${existingUser.uid})`;
  } catch (err) {
    if (err.code === 'auth/user-not-found' || err.message?.includes('user-not-found') || err.message?.includes('no user')) {
      report.authStatus = 'NEW_USER_REQUIRED';
    } else {
      throw err;
    }
  }

  // 2. Inspect existing Cloud Firestore user profile
  let existingDoc = null;
  if (existingUser) {
    const docRef = db.collection('users').doc(existingUser.uid);
    const snap = await docRef.get();
    if (snap.exists) {
      existingDoc = snap.data();
      report.firestoreStatus = `PROFILE_EXISTS (Role: ${existingDoc.role || 'unassigned'})`;
    } else {
      report.firestoreStatus = 'PROFILE_MISSING';
    }
  } else {
    report.firestoreStatus = 'WILL_CREATE_WITH_NEW_UID';
  }

  // If in dry-run mode, stop here and return report without mutations
  if (dryRun) {
    report.dryRunCompleted = true;
    return report;
  }

  // 3. Live Execution: Create or resolve Firebase Auth User
  let uid = existingUser ? existingUser.uid : null;

  if (!existingUser) {
    const createParams = {
      email,
      displayName,
      emailVerified: false // Requirement 7: Do not automatically mark a new email as verified
    };

    if (password) {
      createParams.password = password;
    }

    const created = await auth.createUser(createParams);
    uid = created.uid;
    report.authStatus = `CREATED_NEW_USER (UID: ${uid})`;
  } else {
    // If user already exists, NEVER overwrite their password!
    report.authStatus = `PRESERVED_EXISTING_USER (UID: ${uid})`;
  }

  // 4. Set custom claims for fast, secure token authorization
  await auth.setCustomUserClaims(uid, {
    role,
    departmentId: departmentId || null,
    department: departmentId || null
  });
  report.customClaimsSet = true;

  // 5. Create or merge Firestore user profile document (/users/{uid})
  const userDocRef = db.collection('users').doc(uid);
  const now = FieldValue.serverTimestamp ? FieldValue.serverTimestamp() : new Date().toISOString();

  const profileData = {
    uid,
    email,
    displayName,
    role,
    departmentId: departmentId || null,
    department: departmentId || null,
    accountStatus: 'active',
    updatedAt: now
  };

  if (!existingDoc) {
    profileData.createdAt = now;
  }

  await userDocRef.set(profileData, { merge: true });
  report.firestoreStatus = `SAVED_AT_/users/${uid}`;

  // 6. Generate password-reset invitation if requested or if no password was supplied
  // Requirement: Generate invitation ONLY after confirming the account exists in Auth.
  if (sendInvite || !password) {
    const actionCodeSettings = {
      url: continueUrl,
      handleCodeInApp: false
    };

    const resetLink = await auth.generatePasswordResetLink(email, actionCodeSettings);

    // Verify link structure and parameters (Requirement 2)
    const linkMeta = validateResetLink(resetLink, continueUrl);
    report.invitationGenerated = true;
    report.continueUrl = linkMeta.continueUrl;

    // Securely handle sensitive reset link: save to restricted scratch file instead of plain console logs
    const targetDir = outputLinkFile ? path.dirname(path.resolve(outputLinkFile)) : path.resolve(process.cwd(), 'scratch');
    if (!fs.existsSync(targetDir)) {
      fs.mkdirSync(targetDir, { recursive: true });
    }

    const filePath = outputLinkFile ? path.resolve(outputLinkFile) : path.join(targetDir, `reset-link-${role}-${Date.now()}.txt`);
    fs.writeFileSync(filePath, resetLink.trim(), { mode: 0o600, encoding: 'utf8' });
    report.linkFile = filePath;
  }

  return report;
}

/**
 * CLI Entrypoint
 */
async function main() {
  const options = parseArgs();
  console.log('\n[NagarMitra AI] Administrator & Officer Provisioning CLI');
  console.log('================================================================');

  try {
    const report = await provisionAccount(options);
    console.log('[Audit Report] Execution Summary:');
    console.log(`  - Target Email:     ${report.target.email}`);
    console.log(`  - Target Role:      ${report.target.role}`);
    console.log(`  - Department:       ${report.target.departmentId}`);
    console.log(`  - Display Name:     ${report.target.displayName}`);
    console.log(`  - Execution Mode:   ${report.target.mode}`);
    console.log(`  - Auth Record:      ${report.authStatus}`);
    console.log(`  - Firestore Profile: ${report.firestoreStatus}`);
    console.log(`  - Claims Configured: ${report.customClaimsSet}`);

    if (report.dryRunCompleted) {
      console.log('\n[DRY RUN COMPLETE] Validation succeeded. No accounts were created or modified.');
      console.log('To provision this account live, rerun without the --dry-run flag.\n');
      return;
    }

    if (report.invitationGenerated) {
      console.log(`  - Password Link:    GENERATED (Sensitive - written to secure file)`);
      if (report.linkFile) {
        console.log(`  - Link File:        ${report.linkFile}`);
        console.log(`  - Action Mode:      resetPassword`);
        console.log(`  - Continue Target:  ${report.continueUrl || 'http://localhost/login'}`);
        console.log('\n[SECURITY INSTRUCTIONS]');
        console.log('1. A one-time Firebase password-reset invitation was created.');
        console.log('2. The sensitive link has been saved to:');
        console.log(`   ${report.linkFile}`);
        console.log('3. Open the file and copy the link into Google Chrome to set your password.');
        console.log('   (Ensure the entire URL is copied without terminal line-wrapping).');
        console.log('4. Once you complete password setup, delete the link file.\n');
      }
    }

    console.log('[SUCCESS] Account is configured and ready for login.\n');
  } catch (error) {
    console.error('\n[Provisioning Error]', error.message);
    process.exit(1);
  }
}

if (process.argv[1] && process.argv[1].endsWith('provisionAdmin.js')) {
  main();
}
