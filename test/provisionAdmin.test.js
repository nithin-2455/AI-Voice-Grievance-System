/**
 * @file provisionAdmin.test.js
 * @description Unit and regression test suite for administrator account provisioning CLI.
 * Verifies validation rules, dry-run safety, idempotency, password protection, and schema compliance.
 */

import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  parseArgs,
  validateProvisioningOptions,
  validateResetLink,
  provisionAccount,
  VALID_ROLES,
  VALID_DEPARTMENTS
} from '../scripts/provisionAdmin.js';
import { USER_ROLES } from '../src/models/schema.js';

describe('1. Provisioning CLI Argument Parsing & Validation', () => {
  test('parseArgs correctly maps CLI flags', () => {
    const raw = [
      '--email', 'admin.roads@civicpulse.org',
      '--name', 'Roads Admin User',
      '--role', 'department_admin',
      '--dept', 'roads',
      '--dry-run',
      '--send-invite'
    ];

    const parsed = parseArgs(raw);
    assert.equal(parsed.email, 'admin.roads@civicpulse.org');
    assert.equal(parsed.displayName, 'Roads Admin User');
    assert.equal(parsed.role, 'department_admin');
    assert.equal(parsed.departmentId, 'roads');
    assert.equal(parsed.dryRun, true);
    assert.equal(parsed.sendInvite, true);
  });

  test('validateProvisioningOptions rejects invalid or missing email', () => {
    assert.throws(
      () => validateProvisioningOptions({ email: '' }),
      /A valid email address is required/
    );
    assert.throws(
      () => validateProvisioningOptions({ email: 'invalid-email-no-at' }),
      /A valid email address is required/
    );
  });

  test('validateProvisioningOptions rejects unknown roles', () => {
    assert.throws(
      () => validateProvisioningOptions({ email: 'test@example.com', role: 'invented_role' }),
      /Invalid role 'invented_role'/
    );
  });

  test('validateProvisioningOptions requires department for department_admin and officer', () => {
    assert.throws(
      () => validateProvisioningOptions({ email: 'test@example.com', role: 'department_admin' }),
      /requires a valid department/
    );
    assert.throws(
      () => validateProvisioningOptions({ email: 'test@example.com', role: 'officer' }),
      /requires a valid department/
    );
  });

  test('validateProvisioningOptions rejects invalid department IDs', () => {
    assert.throws(
      () => validateProvisioningOptions({ email: 'test@example.com', role: 'department_admin', departmentId: 'invalid_dept' }),
      /Unknown department 'invalid_dept'/
    );
  });

  test('validateProvisioningOptions rejects super_admin with a department assigned', () => {
    assert.throws(
      () => validateProvisioningOptions({ email: 'test@example.com', role: 'super_admin', departmentId: 'roads' }),
      /Super Admin operates municipality-wide and cannot be assigned to a specific department/
    );
  });

  test('validateProvisioningOptions defaults role to department_admin and never silently grants super_admin', () => {
    const validated = validateProvisioningOptions({ email: 'test@example.com', departmentId: 'roads' });
    assert.equal(validated.role, USER_ROLES.DEPARTMENT_ADMIN);
    assert.equal(validated.departmentId, 'roads');
  });

  test('validateProvisioningOptions accepts valid super_admin when explicitly requested', () => {
    const validated = validateProvisioningOptions({ email: 'chief@example.com', role: 'super_admin' });
    assert.equal(validated.role, USER_ROLES.SUPER_ADMIN);
    assert.equal(validated.departmentId, null);
  });
});

describe('2. Dry-Run Safety & Idempotent Mock Execution', () => {
  function createMockDependencies(options = {}) {
    const createdUsers = [];
    const customClaims = {};
    const firestoreDocs = {};
    const resetLinksGenerated = [];

    const mockAuth = {
      async getUserByEmail(email) {
        if (options.existingUser && options.existingUser.email === email) {
          return options.existingUser;
        }
        const notFoundErr = new Error(`No user found with email: ${email}`);
        notFoundErr.code = 'auth/user-not-found';
        throw notFoundErr;
      },
      async createUser(params) {
        createdUsers.push(params);
        return {
          uid: 'mock-uid-' + Date.now(),
          email: params.email,
          displayName: params.displayName,
          emailVerified: params.emailVerified
        };
      },
      async setCustomUserClaims(uid, claims) {
        customClaims[uid] = claims;
      },
      async generatePasswordResetLink(email, actionCodeSettings) {
        resetLinksGenerated.push({ email, actionCodeSettings });
        const continueParam = actionCodeSettings?.url ? `&continueUrl=${encodeURIComponent(actionCodeSettings.url)}` : '';
        return `https://mock-auth.firebaseapp.com/__/auth/action?mode=resetPassword&email=${encodeURIComponent(email)}&apiKey=AIzaSyMockKeyForTest12345&oobCode=mockCode123${continueParam}&lang=en`;
      }
    };

    const mockDb = {
      collection(colName) {
        assert.equal(colName, 'users');
        return {
          doc(docId) {
            return {
              async get() {
                const doc = firestoreDocs[docId];
                return {
                  exists: Boolean(doc),
                  data: () => doc
                };
              },
              async set(data, setOpts) {
                firestoreDocs[docId] = { ...(firestoreDocs[docId] || {}), ...data };
              }
            };
          }
        };
      }
    };

    return {
      deps: { auth: mockAuth, db: mockDb, isConfigured: true },
      tracking: { createdUsers, customClaims, firestoreDocs, resetLinksGenerated }
    };
  }

  test('Dry-run mode inspects state without creating users or writing documents', async () => {
    const { deps, tracking } = createMockDependencies();

    const report = await provisionAccount({
      email: 'admin.roads@civicpulse.org',
      role: 'department_admin',
      departmentId: 'roads',
      dryRun: true
    }, deps);

    assert.equal(report.dryRunCompleted, true);
    assert.equal(report.target.mode, 'DRY-RUN');
    assert.equal(report.authStatus, 'NEW_USER_REQUIRED');
    assert.equal(report.firestoreStatus, 'WILL_CREATE_WITH_NEW_UID');

    // Ensure zero mutations occurred
    assert.equal(tracking.createdUsers.length, 0);
    assert.equal(Object.keys(tracking.customClaims).length, 0);
    assert.equal(Object.keys(tracking.firestoreDocs).length, 0);
    assert.equal(tracking.resetLinksGenerated.length, 0);
  });

  test('Live provisioning creates new user with emailVerified=false and matching Firestore profile', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nagarmitra-link-test-'));
    const linkFilePath = path.join(tmpDir, 'test-reset-link.txt');

    try {
      const { deps, tracking } = createMockDependencies();

      const report = await provisionAccount({
        email: 'admin.water@civicpulse.org',
        name: 'Vikram Water Admin',
        role: 'department_admin',
        departmentId: 'water',
        sendInvite: true,
        outputLinkFile: linkFilePath
      }, deps);

      // Verify Auth account creation
      assert.equal(tracking.createdUsers.length, 1);
      assert.equal(tracking.createdUsers[0].email, 'admin.water@civicpulse.org');
      assert.equal(tracking.createdUsers[0].displayName, 'Vikram Water Admin');
      // Requirement 7: Do not automatically mark a new email as verified
      assert.equal(tracking.createdUsers[0].emailVerified, false);

      // Verify Custom Claims
      const uid = tracking.createdUsers[0].email ? Object.keys(tracking.customClaims)[0] : null;
      assert.ok(uid);
      assert.equal(tracking.customClaims[uid].role, 'department_admin');
      assert.equal(tracking.customClaims[uid].departmentId, 'water');

      // Verify Firestore Document
      const userProfile = tracking.firestoreDocs[uid];
      assert.ok(userProfile);
      assert.equal(userProfile.email, 'admin.water@civicpulse.org');
      assert.equal(userProfile.displayName, 'Vikram Water Admin');
      assert.equal(userProfile.role, 'department_admin');
      assert.equal(userProfile.departmentId, 'water');
      assert.equal(userProfile.accountStatus, 'active');

      // Verify password reset invitation generation
      assert.equal(tracking.resetLinksGenerated.length, 1);
      assert.equal(tracking.resetLinksGenerated[0].email, 'admin.water@civicpulse.org');
      assert.equal(tracking.resetLinksGenerated[0].actionCodeSettings.url, 'http://localhost/login');
      assert.equal(tracking.resetLinksGenerated[0].actionCodeSettings.handleCodeInApp, false);

      // Verify link file was written with all required parameters
      assert.ok(fs.existsSync(linkFilePath));
      const fileContent = fs.readFileSync(linkFilePath, 'utf8');
      assert.match(fileContent, /mode=resetPassword/);
      assert.match(fileContent, /apiKey=/);
      assert.match(fileContent, /oobCode=/);
      assert.match(fileContent, /continueUrl=/);
      assert.equal(fileContent, fileContent.trim());
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  test('Existing user is preserved and password is never overwritten', async () => {
    const existingUid = 'existing-firebase-uid-789';
    const { deps, tracking } = createMockDependencies({
      existingUser: {
        uid: existingUid,
        email: 'admin.sanitation@civicpulse.org',
        displayName: 'Existing Sanitation Admin'
      }
    });

    const report = await provisionAccount({
      email: 'admin.sanitation@civicpulse.org',
      role: 'department_admin',
      departmentId: 'garbage'
    }, deps);

    // Ensure auth.createUser was NOT called
    assert.equal(tracking.createdUsers.length, 0);
    assert.match(report.authStatus, /PRESERVED_EXISTING_USER/);

    // Ensure custom claims and Firestore profile are synced to the existing UID
    assert.equal(tracking.customClaims[existingUid].role, 'department_admin');
    assert.equal(tracking.customClaims[existingUid].departmentId, 'garbage');
    assert.equal(tracking.firestoreDocs[existingUid].role, 'department_admin');
    assert.equal(tracking.firestoreDocs[existingUid].departmentId, 'garbage');
  });
});

describe('3. Password-Reset Link Generation & Format Validation', () => {
  test('validateResetLink successfully validates a well-formed Firebase action link', () => {
    const validLink = 'https://nagarmitra-ai-233fa.firebaseapp.com/__/auth/action?mode=resetPassword&oobCode=code12345&apiKey=AIzaFakeKey&continueUrl=http%3A%2F%2Flocalhost%2Flogin&lang=en';
    const result = validateResetLink(validLink, 'http://localhost/login');
    assert.equal(result.mode, 'resetPassword');
    assert.equal(result.hasApiKey, true);
    assert.equal(result.hasOobCode, true);
    assert.equal(result.continueUrl, 'http://localhost/login');
  });

  test('validateResetLink rejects missing or empty string', () => {
    assert.throws(() => validateResetLink(''), /Generated reset link is empty/);
    assert.throws(() => validateResetLink(null), /Generated reset link is empty/);
  });

  test('validateResetLink rejects malformed URL string', () => {
    assert.throws(() => validateResetLink('not-a-valid-url'), /Generated reset link is not a valid URL/);
  });

  test('validateResetLink rejects invalid or mismatched mode', () => {
    const wrongMode = 'https://nagarmitra-ai-233fa.firebaseapp.com/__/auth/action?mode=verifyEmail&oobCode=code12345&apiKey=AIzaFakeKey&continueUrl=http%3A%2F%2Flocalhost%2Flogin';
    assert.throws(() => validateResetLink(wrongMode), /Invalid action mode 'verifyEmail'/);

    const missingMode = 'https://nagarmitra-ai-233fa.firebaseapp.com/__/auth/action?oobCode=code12345&apiKey=AIzaFakeKey';
    assert.throws(() => validateResetLink(missingMode), /Invalid action mode/);
  });

  test('validateResetLink rejects link missing apiKey', () => {
    const missingKey = 'https://nagarmitra-ai-233fa.firebaseapp.com/__/auth/action?mode=resetPassword&oobCode=code12345&apiKey=&continueUrl=http%3A%2F%2Flocalhost%2Flogin';
    assert.throws(() => validateResetLink(missingKey), /missing the required apiKey parameter/);
  });

  test('validateResetLink rejects link missing oobCode', () => {
    const missingOob = 'https://nagarmitra-ai-233fa.firebaseapp.com/__/auth/action?mode=resetPassword&apiKey=AIzaFakeKey&continueUrl=http%3A%2F%2Flocalhost%2Flogin';
    assert.throws(() => validateResetLink(missingOob), /missing the required oobCode parameter/);
  });

  test('validateResetLink rejects link missing continueUrl when expected', () => {
    const missingContinue = 'https://nagarmitra-ai-233fa.firebaseapp.com/__/auth/action?mode=resetPassword&apiKey=AIzaFakeKey&oobCode=code123';
    assert.throws(() => validateResetLink(missingContinue, 'http://localhost/login'), /missing the continueUrl parameter/);
  });

  test('validateResetLink rejects mismatched continueUrl', () => {
    const linkWithLocalhost = 'https://nagarmitra-ai-233fa.firebaseapp.com/__/auth/action?mode=resetPassword&apiKey=AIzaFakeKey&oobCode=code123&continueUrl=http%3A%2F%2Flocalhost%2Flogin';
    assert.throws(() => validateResetLink(linkWithLocalhost, 'https://different-domain.org/login'), /does not match expected/);
  });

  test('parseArgs and validateProvisioningOptions correctly handle custom continue URLs', () => {
    const parsed = parseArgs(['--email', 'admin.roads@civicpulse.org', '--dept', 'roads', '--continue-url', 'http://localhost:5173/login']);
    assert.equal(parsed.continueUrl, 'http://localhost:5173/login');

    const validated = validateProvisioningOptions(parsed);
    assert.equal(validated.continueUrl, 'http://localhost:5173/login');
  });

  test('validateProvisioningOptions rejects non-http/https continue URLs', () => {
    assert.throws(
      () => validateProvisioningOptions({ email: 'admin.roads@civicpulse.org', departmentId: 'roads', continueUrl: 'ftp://localhost/login' }),
      /Continue URL must use http or https protocol/
    );
  });
});
