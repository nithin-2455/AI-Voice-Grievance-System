/**
 * @file provisionDevAccounts.js
 * @description Idempotent local development account provisioning script for NagarMitra AI.
 * Provisions the standard municipal accounts:
 * - 1 Super Admin (superadmin@civicpulse.org)
 * - 7 Department Admins (admin.{roads,sanitation,water,drainage,electricity,works,general}@civicpulse.org)
 * - 7 Field Officers (officer.{roads,sanitation,water,drainage,electricity,works,general}@civicpulse.org)
 *
 * Security & Password Management Requirements:
 * - Generates strong, cryptographically unique passwords for every newly created account.
 * - Never gives all accounts the same password.
 * - Saves credentials securely to scratch/nagarmitra-test-credentials.txt with mode 0600.
 * - Never prints passwords to terminal logs.
 * - Preserves existing accounts and never overwrites their passwords.
 * - Idempotent: repeated runs do not duplicate accounts or reset existing passwords.
 * - Synchronizes Firebase Auth custom claims and Cloud Firestore /users/{uid} profiles.
 * - Enforces correct roles and department assignments; never grants super_admin to department admins or officers.
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { auth as defaultAuth, db as defaultDb, isConfiguredWithServiceAccount } from '../server/services/firebaseAdmin.js';
import { USER_ROLES } from '../src/models/schema.js';

export const DEV_ACCOUNTS = [
  // 1. Super Admin (Municipality-Wide)
  {
    email: 'superadmin@civicpulse.org',
    role: USER_ROLES.SUPER_ADMIN,
    departmentId: null,
    displayName: 'Chief Municipal Super Admin'
  },

  // 2. Department Admins (7 Departments)
  {
    email: 'admin.roads@civicpulse.org',
    role: USER_ROLES.DEPARTMENT_ADMIN,
    departmentId: 'roads',
    displayName: 'Rajesh Varma (Roads Dept Admin)'
  },
  {
    email: 'admin.sanitation@civicpulse.org',
    role: USER_ROLES.DEPARTMENT_ADMIN,
    departmentId: 'garbage',
    displayName: 'Meera Sen (Sanitation Dept Admin)'
  },
  {
    email: 'admin.water@civicpulse.org',
    role: USER_ROLES.DEPARTMENT_ADMIN,
    departmentId: 'water',
    displayName: 'Vikram Nair (Water Dept Admin)'
  },
  {
    email: 'admin.drainage@civicpulse.org',
    role: USER_ROLES.DEPARTMENT_ADMIN,
    departmentId: 'drainage',
    displayName: 'Priya Menon (Drainage Dept Admin)'
  },
  {
    email: 'admin.electricity@civicpulse.org',
    role: USER_ROLES.DEPARTMENT_ADMIN,
    departmentId: 'streetlights',
    displayName: 'Arjun Kumar (Electricity Dept Admin)'
  },
  {
    email: 'admin.works@civicpulse.org',
    role: USER_ROLES.DEPARTMENT_ADMIN,
    departmentId: 'infrastructure',
    displayName: 'Neha Sharma (Public Works Dept Admin)'
  },
  {
    email: 'admin.general@civicpulse.org',
    role: USER_ROLES.DEPARTMENT_ADMIN,
    departmentId: 'other',
    displayName: 'Karthik Raj (General Operations Admin)'
  },

  // 3. Officers (7 Departments)
  {
    email: 'officer.roads@civicpulse.org',
    role: USER_ROLES.OFFICER,
    departmentId: 'roads',
    displayName: 'Dave Peterson (Roads Dept)'
  },
  {
    email: 'officer.sanitation@civicpulse.org',
    role: USER_ROLES.OFFICER,
    departmentId: 'garbage',
    displayName: 'Anil Deshmukh (Sanitation Dept)'
  },
  {
    email: 'officer.water@civicpulse.org',
    role: USER_ROLES.OFFICER,
    departmentId: 'water',
    displayName: 'Suresh Kumar (Water Dept)'
  },
  {
    email: 'officer.drainage@civicpulse.org',
    role: USER_ROLES.OFFICER,
    departmentId: 'drainage',
    displayName: 'Kavita Rao (Drainage Dept)'
  },
  {
    email: 'officer.electricity@civicpulse.org',
    role: USER_ROLES.OFFICER,
    departmentId: 'streetlights',
    displayName: 'Ravi Shankar (Electricity Dept)'
  },
  {
    email: 'officer.works@civicpulse.org',
    role: USER_ROLES.OFFICER,
    departmentId: 'infrastructure',
    displayName: 'Pooja Hegde (Public Works Dept)'
  },
  {
    email: 'officer.general@civicpulse.org',
    role: USER_ROLES.OFFICER,
    departmentId: 'other',
    displayName: 'Amit Roy (General Operations)'
  }
];

/**
 * Generates a strong, cryptographically secure password meeting enterprise complexity requirements:
 * - Minimum 18 characters
 * - Uppercase letters, lowercase letters, numbers, and special symbols
 * - Unpredictable entropy from crypto.randomBytes
 */
export function generateSecurePassword(length = 18) {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const symbols = '!@#$%^&*()-_=+';
  const allChars = upper + lower + digits + symbols;

  // Guarantee at least one of each category
  const required = [
    upper[crypto.randomInt(upper.length)],
    lower[crypto.randomInt(lower.length)],
    digits[crypto.randomInt(digits.length)],
    symbols[crypto.randomInt(symbols.length)],
  ];

  const remainingLength = Math.max(0, length - required.length);
  const remaining = [];
  const randomBytes = crypto.randomBytes(remainingLength);

  for (let i = 0; i < remainingLength; i++) {
    remaining.push(allChars[randomBytes[i] % allChars.length]);
  }

  // Combine and cryptographically shuffle
  const passwordArray = [...required, ...remaining];
  for (let i = passwordArray.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [passwordArray[i], passwordArray[j]] = [passwordArray[j], passwordArray[i]];
  }

  return passwordArray.join('');
}

/**
 * Parse CLI flags
 */
export function parseArgs(rawArgs = process.argv.slice(2)) {
  const opts = {
    dryRun: false,
    outputFile: path.resolve(process.cwd(), 'scratch', 'nagarmitra-test-credentials.txt')
  };

  for (let i = 0; i < rawArgs.length; i++) {
    const arg = rawArgs[i];
    if (arg === '--dry-run') {
      opts.dryRun = true;
    } else if (arg === '--output' || arg === '--output-file') {
      opts.outputFile = path.resolve(rawArgs[++i]);
    }
  }

  return opts;
}

/**
 * Idempotently provisions all dev test accounts.
 *
 * @param {object} options
 * @param {object} deps - Injected dependencies for testing (auth, db, isConfigured)
 * @returns {Promise<object>} Batch provisioning audit report
 */
export async function provisionDevAccounts(options = {}, deps = {}) {
  const dryRun = Boolean(options.dryRun);
  const outputFile = options.outputFile || path.resolve(process.cwd(), 'scratch', 'nagarmitra-test-credentials.txt');

  const auth = deps.auth || defaultAuth;
  const db = deps.db || defaultDb;
  const isConfigured = deps.isConfigured !== undefined ? deps.isConfigured : isConfiguredWithServiceAccount;

  if (!isConfigured || !auth || !db) {
    throw new Error('Firebase Admin SDK is unconfigured or unavailable. Ensure service account credentials are loaded.');
  }

  const results = [];
  const credentialsEntries = [];

  for (const accountDef of DEV_ACCOUNTS) {
    const { email, role, departmentId, displayName } = accountDef;
    const accountReport = {
      email,
      role,
      departmentId: departmentId || 'none',
      displayName,
      uid: null,
      status: null, // 'CREATED', 'PRESERVED', or 'DRY_RUN'
      customClaimsSet: false,
      firestoreUpdated: false,
      passwordGenerated: false,
      error: null
    };

    try {
      // 1. Inspect existing Firebase Auth state
      let existingUser = null;
      try {
        existingUser = await auth.getUserByEmail(email);
      } catch (err) {
        if (err.code !== 'auth/user-not-found' && !err.message?.includes('user-not-found') && !err.message?.includes('no user')) {
          throw err;
        }
      }

      if (dryRun) {
        accountReport.status = existingUser ? 'WOULD_PRESERVE_EXISTING' : 'WOULD_CREATE_NEW';
        accountReport.uid = existingUser ? existingUser.uid : 'TBD (new UID)';
        results.push(accountReport);
        continue;
      }

      let uid;
      let generatedPassword = null;

      // 2. Create missing account or preserve existing account without overwriting password
      if (!existingUser) {
        generatedPassword = generateSecurePassword(18);
        const newUser = await auth.createUser({
          email,
          displayName,
          password: generatedPassword,
          emailVerified: false // Requirement: Do not automatically mark new email as verified
        });
        uid = newUser.uid;
        accountReport.status = 'CREATED';
        accountReport.passwordGenerated = true;
        accountReport.uid = uid;

        credentialsEntries.push({
          email,
          role,
          departmentId: departmentId || 'municipality-wide',
          displayName,
          password: generatedPassword,
          status: 'NEWLY_PROVISIONED',
          uid
        });
      } else {
        uid = existingUser.uid;
        accountReport.status = 'PRESERVED';
        accountReport.passwordGenerated = false;
        accountReport.uid = uid;

        credentialsEntries.push({
          email,
          role,
          departmentId: departmentId || 'municipality-wide',
          displayName,
          password: '[PRESERVED - UNMODIFIED EXISTING CREDENTIAL]',
          status: 'PRESERVED_EXISTING_USER',
          uid,
          recoveryInstruction: `If password is lost, run: node scripts/provisionAdmin.js --email ${email} --send-invite`
        });
      }

      // 3. Set custom claims consistently
      await auth.setCustomUserClaims(uid, {
        role,
        departmentId: departmentId || null,
        department: departmentId || null
      });
      accountReport.customClaimsSet = true;

      // 4. Create or update Firestore profile document (/users/{uid})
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

      if (!existingUser) {
        profileData.createdAt = now;
      }

      await userDocRef.set(profileData, { merge: true });
      accountReport.firestoreUpdated = true;

      results.push(accountReport);
    } catch (err) {
      accountReport.error = err.message;
      results.push(accountReport);
    }
  }

  // 5. Write credentials to scratch/nagarmitra-test-credentials.txt with mode 0o600
  let writtenCredentialsPath = null;
  if (!dryRun && credentialsEntries.length > 0) {
    const targetDir = path.dirname(outputFile);
    if (!fs.existsSync(targetDir)) {
      fs.mkdirSync(targetDir, { recursive: true });
    }

    const timestamp = new Date().toISOString();
    const lines = [
      '================================================================================',
      ' NAGARMITRA AI — LOCAL DEVELOPMENT TEST CREDENTIALS',
      ` Generated: ${timestamp}`,
      ' Storage: Local scratch file (Excluded from Git / Strict permissions: 0600)',
      '================================================================================',
      '',
      'SECURITY & AUDIT NOTICE:',
      '- This file contains initial local development credentials.',
      '- NEVER commit this file or expose credentials to public repositories.',
      '- Existing account passwords are preserved and were NOT overwritten.',
      '- To sign in: Go to http://localhost/login (or http://localhost:5173/login).',
      '- Super Admin and Department Admin will navigate to /admin.',
      '- Officers will navigate to /officer.',
      '',
      '--------------------------------------------------------------------------------',
      ' 1. SUPER ADMIN ACCOUNTS',
      '--------------------------------------------------------------------------------'
    ];

    const superAdmins = credentialsEntries.filter(e => e.role === USER_ROLES.SUPER_ADMIN);
    for (const sa of superAdmins) {
      lines.push(`Email:       ${sa.email}`);
      lines.push(`Role:        ${sa.role}`);
      lines.push(`Department:  ${sa.departmentId}`);
      lines.push(`Status:      ${sa.status}`);
      lines.push(`UID:         ${sa.uid}`);
      lines.push(`Password:    ${sa.password}`);
      if (sa.recoveryInstruction) {
        lines.push(`Recovery:    ${sa.recoveryInstruction}`);
      }
      lines.push('');
    }

    lines.push('--------------------------------------------------------------------------------');
    lines.push(' 2. DEPARTMENT ADMIN ACCOUNTS');
    lines.push('--------------------------------------------------------------------------------');
    const deptAdmins = credentialsEntries.filter(e => e.role === USER_ROLES.DEPARTMENT_ADMIN);
    for (const da of deptAdmins) {
      lines.push(`Email:       ${da.email}`);
      lines.push(`Role:        ${da.role}`);
      lines.push(`Department:  ${da.departmentId}`);
      lines.push(`Status:      ${da.status}`);
      lines.push(`UID:         ${da.uid}`);
      lines.push(`Password:    ${da.password}`);
      if (da.recoveryInstruction) {
        lines.push(`Recovery:    ${da.recoveryInstruction}`);
      }
      lines.push('');
    }

    lines.push('--------------------------------------------------------------------------------');
    lines.push(' 3. OFFICER ACCOUNTS');
    lines.push('--------------------------------------------------------------------------------');
    const officers = credentialsEntries.filter(e => e.role === USER_ROLES.OFFICER);
    for (const off of officers) {
      lines.push(`Email:       ${off.email}`);
      lines.push(`Role:        ${off.role}`);
      lines.push(`Department:  ${off.departmentId}`);
      lines.push(`Status:      ${off.status}`);
      lines.push(`UID:         ${off.uid}`);
      lines.push(`Password:    ${off.password}`);
      if (off.recoveryInstruction) {
        lines.push(`Recovery:    ${off.recoveryInstruction}`);
      }
      lines.push('');
    }

    lines.push('================================================================================');
    lines.push(' END OF CREDENTIALS');
    lines.push('================================================================================');

    fs.writeFileSync(outputFile, lines.join('\n'), { mode: 0o600, encoding: 'utf8' });
    writtenCredentialsPath = outputFile;
  }

  const summary = {
    total: results.length,
    created: results.filter(r => r.status === 'CREATED').length,
    preserved: results.filter(r => r.status === 'PRESERVED').length,
    wouldCreate: results.filter(r => r.status === 'WOULD_CREATE_NEW').length,
    wouldPreserve: results.filter(r => r.status === 'WOULD_PRESERVE_EXISTING').length,
    failed: results.filter(r => r.error !== null).length,
    credentialsFile: writtenCredentialsPath,
    dryRun
  };

  return {
    summary,
    accounts: results
  };
}

/**
 * CLI Entrypoint
 */
async function main() {
  const options = parseArgs();
  console.log('\n[NagarMitra AI] Development Account Provisioning CLI');
  console.log('================================================================');
  console.log(`Mode: ${options.dryRun ? 'DRY-RUN (Audit only - No mutations)' : 'LIVE PROVISIONING'}`);
  console.log(`Credentials Target: ${options.outputFile}\n`);

  try {
    const report = await provisionDevAccounts(options);

    console.log('[Account Audit Table]');
    console.log('--------------------------------------------------------------------------------');
    console.log(
      'Email'.padEnd(36) +
      'Role'.padEnd(18) +
      'Dept'.padEnd(16) +
      'Status'
    );
    console.log('--------------------------------------------------------------------------------');

    for (const acc of report.accounts) {
      const emailCol = acc.email.padEnd(36);
      const roleCol = acc.role.padEnd(18);
      const deptCol = (acc.departmentId || 'none').padEnd(16);
      const statusCol = acc.error ? `ERROR: ${acc.error}` : acc.status;
      console.log(`${emailCol}${roleCol}${deptCol}${statusCol}`);
    }
    console.log('--------------------------------------------------------------------------------');

    console.log('\n[Summary]');
    console.log(`  - Total Accounts Evaluated: ${report.summary.total}`);
    if (report.summary.dryRun) {
      console.log(`  - Would Create (New):      ${report.summary.wouldCreate}`);
      console.log(`  - Would Preserve (Exists): ${report.summary.wouldPreserve}`);
      console.log('\n[DRY RUN COMPLETE] Rerun without --dry-run to provision live.\n');
    } else {
      console.log(`  - Newly Created:           ${report.summary.created}`);
      console.log(`  - Preserved (Unmodified):  ${report.summary.preserved}`);
      console.log(`  - Errors:                  ${report.summary.failed}`);

      if (report.summary.credentialsFile) {
        console.log(`\n[CREDENTIALS FILE WRITTEN]`);
        console.log(`  Path:        ${report.summary.credentialsFile}`);
        console.log(`  Permissions: 0600 (Restricted to owner)`);
        console.log(`  Note:        Passwords are saved ONLY in this local file and never logged.`);
      }

      console.log('\n[ROLE VERIFICATION INSTRUCTIONS]');
      console.log('1. Open your browser and navigate to http://localhost/login (or http://localhost:5173/login).');
      console.log('2. Test SUPER ADMIN login with superadmin@civicpulse.org.');
      console.log('   -> Should land on /admin with full municipal jurisdiction.');
      console.log('3. Test DEPARTMENT ADMIN login (e.g., admin.sanitation@civicpulse.org).');
      console.log('   -> Should land on /admin with department scoped to sanitation.');
      console.log('4. Test OFFICER login (e.g., officer.roads@civicpulse.org).');
      console.log('   -> Should land on /officer dashboard.');
      console.log('5. Preserved accounts (e.g., admin.roads@civicpulse.org) retain their existing password.');
      console.log('   -> If you need a password reset for a preserved account, run:');
      console.log('      node scripts/provisionAdmin.js --email <email> --send-invite\n');
    }
  } catch (error) {
    console.error('\n[Provisioning Error]', error.message);
    process.exit(1);
  }
}

if (process.argv[1] && process.argv[1].endsWith('provisionDevAccounts.js')) {
  main();
}
