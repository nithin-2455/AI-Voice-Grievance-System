/**
 * @file provisionDevAccounts.test.js
 * @description Test suite for the local development account provisioning script.
 * Verifies:
 * 1. Cryptographic password generator (entropy, complexity, uniqueness).
 * 2. Account definition integrity (1 Super Admin, 7 Dept Admins, 7 Officers).
 * 3. Dry-run safety (zero mutations).
 * 4. Idempotency & existing account password preservation.
 * 5. Role and department claims/profile synchronization.
 * 6. Credentials file structure and safety.
 */

import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  DEV_ACCOUNTS,
  generateSecurePassword,
  parseArgs,
  provisionDevAccounts
} from '../scripts/provisionDevAccounts.js';
import { USER_ROLES } from '../src/models/schema.js';

describe('1. Password Generator & Entropy Security', () => {
  test('generates password of requested minimum length', () => {
    const pwd = generateSecurePassword(18);
    assert.ok(pwd.length >= 18, `Password length was ${pwd.length}, expected >= 18`);
  });

  test('satisfies all complexity classes (upper, lower, digit, symbol)', () => {
    for (let i = 0; i < 20; i++) {
      const pwd = generateSecurePassword(18);
      assert.match(pwd, /[A-Z]/, 'Must include uppercase letter');
      assert.match(pwd, /[a-z]/, 'Must include lowercase letter');
      assert.match(pwd, /[0-9]/, 'Must include digit');
      assert.match(pwd, /[!@#$%^&*()-_=+]/, 'Must include special symbol');
    }
  });

  test('generates completely unique passwords with zero collisions', () => {
    const passwords = new Set();
    const count = 100;
    for (let i = 0; i < count; i++) {
      passwords.add(generateSecurePassword(18));
    }
    assert.equal(passwords.size, count, 'Every generated password must be distinct');
  });
});

describe('2. Account Definitions & RBAC Schema Integrity', () => {
  test('contains exactly 15 canonical dev accounts', () => {
    assert.equal(DEV_ACCOUNTS.length, 15);
  });

  test('contains exactly 1 super_admin with no department assigned', () => {
    const superAdmins = DEV_ACCOUNTS.filter(a => a.role === USER_ROLES.SUPER_ADMIN);
    assert.equal(superAdmins.length, 1);
    assert.equal(superAdmins[0].email, 'superadmin@civicpulse.org');
    assert.equal(superAdmins[0].departmentId, null);
  });

  test('contains 7 department admins with valid unique departments', () => {
    const deptAdmins = DEV_ACCOUNTS.filter(a => a.role === USER_ROLES.DEPARTMENT_ADMIN);
    assert.equal(deptAdmins.length, 7);

    const depts = new Set(deptAdmins.map(a => a.departmentId));
    assert.equal(depts.size, 7);
    assert.ok(depts.has('roads'));
    assert.ok(depts.has('garbage'));
    assert.ok(depts.has('water'));
    assert.ok(depts.has('drainage'));
    assert.ok(depts.has('streetlights'));
    assert.ok(depts.has('infrastructure'));
    assert.ok(depts.has('other'));
  });

  test('contains 7 officers with valid matching departments', () => {
    const officers = DEV_ACCOUNTS.filter(a => a.role === USER_ROLES.OFFICER);
    assert.equal(officers.length, 7);

    const depts = new Set(officers.map(a => a.departmentId));
    assert.equal(depts.size, 7);
    assert.ok(depts.has('roads'));
    assert.ok(depts.has('garbage'));
    assert.ok(depts.has('water'));
    assert.ok(depts.has('drainage'));
    assert.ok(depts.has('streetlights'));
    assert.ok(depts.has('infrastructure'));
    assert.ok(depts.has('other'));
  });

  test('never grants super_admin to department administrators or officers', () => {
    for (const acc of DEV_ACCOUNTS) {
      if (acc.email !== 'superadmin@civicpulse.org') {
        assert.notEqual(acc.role, USER_ROLES.SUPER_ADMIN, `${acc.email} must not have super_admin role`);
      }
    }
  });
});

describe('3. Argument Parsing & CLI Options', () => {
  test('parses --dry-run and custom --output path', () => {
    const parsed = parseArgs(['--dry-run', '--output', './tmp/test-creds.txt']);
    assert.equal(parsed.dryRun, true);
    assert.ok(parsed.outputFile.endsWith('test-creds.txt'));
  });

  test('defaults to live mode and standard scratch credentials path', () => {
    const parsed = parseArgs([]);
    assert.equal(parsed.dryRun, false);
    assert.ok(parsed.outputFile.endsWith('nagarmitra-test-credentials.txt'));
  });
});

describe('4. Mock Provisioning, Idempotency & Account Preservation', () => {
  function createMockEnvironment(initialUsers = {}) {
    const usersByEmail = new Map(Object.entries(initialUsers));
    const createdUsers = [];
    const customClaims = new Map();
    const firestoreDocs = new Map();

    const mockAuth = {
      async getUserByEmail(email) {
        if (usersByEmail.has(email)) {
          return usersByEmail.get(email);
        }
        const err = new Error('auth/user-not-found');
        err.code = 'auth/user-not-found';
        throw err;
      },
      async createUser(params) {
        const uid = `mock-uid-${params.email.split('@')[0]}`;
        const userObj = { uid, ...params };
        usersByEmail.set(params.email, userObj);
        createdUsers.push(userObj);
        return userObj;
      },
      async setCustomUserClaims(uid, claims) {
        customClaims.set(uid, claims);
      }
    };

    const mockDb = {
      collection(colName) {
        return {
          doc(docId) {
            return {
              async get() {
                const key = `${colName}/${docId}`;
                const exists = firestoreDocs.has(key);
                return {
                  exists,
                  data: () => firestoreDocs.get(key)
                };
              },
              async set(data, options = {}) {
                const key = `${colName}/${docId}`;
                const existing = firestoreDocs.get(key) || {};
                firestoreDocs.set(key, options.merge ? { ...existing, ...data } : data);
              }
            };
          }
        };
      }
    };

    return {
      auth: mockAuth,
      db: mockDb,
      createdUsers,
      customClaims,
      firestoreDocs
    };
  }

  test('dry-run mode makes zero mutations to Auth or Firestore', async () => {
    const env = createMockEnvironment({
      'admin.roads@civicpulse.org': { uid: 'uid-roads-admin', email: 'admin.roads@civicpulse.org' }
    });

    const report = await provisionDevAccounts({ dryRun: true }, {
      auth: env.auth,
      db: env.db,
      isConfigured: true
    });

    assert.equal(report.summary.dryRun, true);
    assert.equal(report.summary.wouldPreserve, 1);
    assert.equal(report.summary.wouldCreate, 14);
    assert.equal(env.createdUsers.length, 0, 'No users should be created in dry-run');
    assert.equal(env.customClaims.size, 0, 'No claims should be set in dry-run');
    assert.equal(env.firestoreDocs.size, 0, 'No Firestore docs should be written in dry-run');
  });

  test('provisions all accounts, preserving existing user without password overwrite', async () => {
    const existingAdminRoads = {
      uid: '7zcbnBgCObSUMKukqpN9JWEFe0Y2',
      email: 'admin.roads@civicpulse.org',
      password: 'ExistingUserSecretPassword'
    };

    const env = createMockEnvironment({
      'admin.roads@civicpulse.org': existingAdminRoads
    });

    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nagarmitra-test-'));
    const tempCredFile = path.join(tempDir, 'test-creds.txt');

    try {
      const report = await provisionDevAccounts({ outputFile: tempCredFile }, {
        auth: env.auth,
        db: env.db,
        isConfigured: true
      });

      assert.equal(report.summary.total, 15);
      assert.equal(report.summary.created, 14);
      assert.equal(report.summary.preserved, 1);
      assert.equal(report.summary.failed, 0);

      // Verify that existing user was NOT recreated and password was preserved
      const createdRoadsAdmin = env.createdUsers.find(u => u.email === 'admin.roads@civicpulse.org');
      assert.equal(createdRoadsAdmin, undefined, 'Existing admin.roads must NOT be recreated');
      assert.equal(existingAdminRoads.password, 'ExistingUserSecretPassword');

      // Verify claims were set on all 15
      assert.equal(env.customClaims.size, 15);

      // Verify Super Admin claims
      const saClaims = env.customClaims.get('mock-uid-superadmin');
      assert.equal(saClaims.role, USER_ROLES.SUPER_ADMIN);
      assert.equal(saClaims.departmentId, null);

      // Verify Dept Admin claims
      const roadsClaims = env.customClaims.get('7zcbnBgCObSUMKukqpN9JWEFe0Y2');
      assert.equal(roadsClaims.role, USER_ROLES.DEPARTMENT_ADMIN);
      assert.equal(roadsClaims.departmentId, 'roads');

      // Verify Officer claims
      const officerWaterClaims = env.customClaims.get('mock-uid-officer.water');
      assert.equal(officerWaterClaims.role, USER_ROLES.OFFICER);
      assert.equal(officerWaterClaims.departmentId, 'water');

      // Verify Firestore docs were written for all 15
      assert.equal(env.firestoreDocs.size, 15);

      // Verify credentials file was generated
      assert.ok(fs.existsSync(tempCredFile), 'Credentials file must exist');
      const credsContent = fs.readFileSync(tempCredFile, 'utf8');

      // Check that existing account is clearly marked preserved
      assert.ok(credsContent.includes('[PRESERVED - UNMODIFIED EXISTING CREDENTIAL]'));
      assert.ok(!credsContent.includes('ExistingUserSecretPassword'), 'Existing password must never be exposed or overwritten');

      // Check that newly provisioned accounts are listed
      assert.ok(credsContent.includes('superadmin@civicpulse.org'));
      assert.ok(credsContent.includes('officer.roads@civicpulse.org'));

      // Check that newly provisioned passwords are not all identical
      const passwordMatches = credsContent.match(/Password:\s+(\S+)/g) || [];
      const extractedPasswords = passwordMatches
        .map(m => m.replace(/Password:\s+/, ''))
        .filter(p => !p.startsWith('[PRESERVED'));

      const uniquePasswords = new Set(extractedPasswords);
      assert.equal(uniquePasswords.size, 14, 'All newly created accounts must have distinct passwords');

      // Run provisioning a SECOND time to verify idempotency
      const secondRun = await provisionDevAccounts({ outputFile: tempCredFile }, {
        auth: env.auth,
        db: env.db,
        isConfigured: true
      });

      assert.equal(secondRun.summary.total, 15);
      assert.equal(secondRun.summary.created, 0, 'Second run must create 0 new users');
      assert.equal(secondRun.summary.preserved, 15, 'Second run must preserve all 15 users');
      assert.equal(secondRun.summary.failed, 0);
    } finally {
      if (fs.existsSync(tempDir)) {
        fs.rmSync(tempDir, { recursive: true, force: true });
      }
    }
  });
});
