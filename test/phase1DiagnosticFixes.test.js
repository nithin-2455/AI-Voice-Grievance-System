/**
 * @file phase1DiagnosticFixes.test.js
 * @description Regression test suite verifying the Phase 1 diagnostic report fixes:
 * 1. Evidence upload routes to /api/evidence/upload and never falls through to Firebase Storage.
 * 2. Error parsing handles both errData.error and errData.message; unauthorized uploads are rejected.
 * 3. Citizen duplicate candidate queries use public grievances and never query restricted department grievances.
 * 4. getCitizenGrievances does not require a composite index and handles local vs remote sessions.
 * 5. Notification service avoids unauthenticated Firestore queries during local dev sessions.
 * 6. Complaint submission form loading state guarantees reset on all paths.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

describe('Phase 1 Diagnostic Fixes Regression Suite', () => {

  describe('Fix 1: Evidence Uploads & storageService.js', () => {
    it('storageService.js source must not import or reference uploadBytes, getDownloadURL, getBytes, or ref from firebase/storage', () => {
      const storageServicePath = path.join(ROOT, 'src', 'services', 'firebase', 'storageService.js');
      const content = fs.readFileSync(storageServicePath, 'utf8');

      assert.strictEqual(
        content.includes("from 'firebase/storage'"),
        false,
        'storageService.js should not import from firebase/storage'
      );
      assert.strictEqual(
        content.includes('uploadBytes('),
        false,
        'storageService.js must not call uploadBytes'
      );
      assert.strictEqual(
        content.includes('getDownloadURL('),
        false,
        'storageService.js must not call getDownloadURL'
      );
      assert.strictEqual(
        content.includes('getBytes('),
        false,
        'storageService.js must not call getBytes'
      );
    });

    it('storageService.js routes uploads through POST /api/evidence/upload and handles both errData.error and errData.message', () => {
      const storageServicePath = path.join(ROOT, 'src', 'services', 'firebase', 'storageService.js');
      const content = fs.readFileSync(storageServicePath, 'utf8');

      assert.ok(
        content.includes('/api/evidence/upload'),
        'Upload endpoint must target /api/evidence/upload'
      );
      assert.ok(
        content.includes('errData.error || errData.message'),
        'Error parsing must check both errData.error and errData.message'
      );
      assert.ok(
        content.includes('throw new Error(errMsg)'),
        'Upload failures must throw an error without fallback'
      );
    });

    it('storageService.js sets mock token in development without fabricating Firebase tokens', () => {
      const storageServicePath = path.join(ROOT, 'src', 'services', 'firebase', 'storageService.js');
      const content = fs.readFileSync(storageServicePath, 'utf8');

      assert.ok(
        content.includes('mock-token-'),
        'storageService must support local dev mock token'
      );
      assert.ok(
        content.includes('isDev'),
        'Mock token generation must strictly be guarded by development mode check'
      );
      assert.ok(
        content.includes('NODE_ENV !== \'production\''),
        'Non-production guard must be present'
      );
    });
  });

  describe('Fix 2: Citizen Complaint Submission & grievanceService.js', () => {
    it('createGrievance candidate retrieval must use getPublicGrievances and NOT getDepartmentGrievances', () => {
      const grievanceServicePath = path.join(ROOT, 'src', 'services', 'firebase', 'grievanceService.js');
      const content = fs.readFileSync(grievanceServicePath, 'utf8');

      const createGrievanceStart = content.indexOf('async createGrievance(');
      const createGrievanceEnd = content.indexOf('async getDuplicatesForMaster(');
      assert.ok(createGrievanceStart !== -1, 'createGrievance must exist');
      const createGrievanceBody = content.substring(createGrievanceStart, createGrievanceEnd);

      assert.strictEqual(
        createGrievanceBody.includes('this.getDepartmentGrievances('),
        false,
        'createGrievance must NOT query getDepartmentGrievances (breaches Firestore security rules)'
      );
      assert.ok(
        createGrievanceBody.includes('this.getPublicGrievances('),
        'createGrievance must query public candidates via getPublicGrievances'
      );
    });

    it('getCitizenGrievances must not use orderBy in Firestore query to avoid composite index requirement', () => {
      const grievanceServicePath = path.join(ROOT, 'src', 'services', 'firebase', 'grievanceService.js');
      const content = fs.readFileSync(grievanceServicePath, 'utf8');

      const fnStart = content.indexOf('async getCitizenGrievances(');
      const fnEnd = content.indexOf('async getDepartmentGrievances(');
      assert.ok(fnStart !== -1, 'getCitizenGrievances must exist');
      const fnBody = content.substring(fnStart, fnEnd);

      assert.strictEqual(
        fnBody.includes("orderBy('createdAt'"),
        false,
        'getCitizenGrievances Firestore query must NOT include orderBy (triggers composite index error)'
      );
      assert.ok(
        fnBody.includes('remoteList.sort('),
        'getCitizenGrievances must sort remoteList in memory'
      );
      assert.ok(
        fnBody.includes('isFirebaseAuthUser'),
        'getCitizenGrievances must check if user has a real Firebase auth session'
      );
    });

    it('createGrievance handles Firestore failures explicitly for Firebase authenticated users', () => {
      const grievanceServicePath = path.join(ROOT, 'src', 'services', 'firebase', 'grievanceService.js');
      const content = fs.readFileSync(grievanceServicePath, 'utf8');

      const fnStart = content.indexOf('async createGrievance(');
      const fnEnd = content.indexOf('async getDuplicatesForMaster(');
      const fnBody = content.substring(fnStart, fnEnd);

      assert.ok(
        fnBody.includes('isFirebaseAuthUser'),
        'createGrievance must check isFirebaseAuthUser before calling Firestore'
      );
      assert.ok(
        fnBody.includes('Failed to save complaint to database'),
        'createGrievance must throw an explicit error if Firestore setDoc fails'
      );
    });
  });

  describe('Fix 3: Notification Service & notificationService.js', () => {
    it('notificationService imports auth and checks isFirebaseAuthUser before querying Firestore', () => {
      const notifServicePath = path.join(ROOT, 'src', 'services', 'governance', 'notificationService.js');
      const content = fs.readFileSync(notifServicePath, 'utf8');

      assert.ok(
        content.includes("import { db, auth, isFirebaseConfigured }"),
        'notificationService must import auth from firebaseConfig.js'
      );

      const getNotifsStart = content.indexOf('async getNotifications(');
      const getNotifsEnd = content.indexOf('async markAsRead(');
      const getNotifsBody = content.substring(getNotifsStart, getNotifsEnd);

      assert.ok(
        getNotifsBody.includes('isFirebaseAuthUser'),
        'getNotifications must check isFirebaseAuthUser'
      );
      assert.ok(
        getNotifsBody.includes('isFirebaseConfigured() && db && isFirebaseAuthUser'),
        'getNotifications must only issue Firestore queries when user is Firebase-authenticated'
      );
      assert.ok(
        getNotifsBody.includes('allNotifs = getLocalNotifications()'),
        'getNotifications must use local notifications for local dev sessions'
      );
    });

    it('createNotification and markAsRead guard remote Firestore writes with isFirebaseAuthUser', () => {
      const notifServicePath = path.join(ROOT, 'src', 'services', 'governance', 'notificationService.js');
      const content = fs.readFileSync(notifServicePath, 'utf8');

      const createNotifStart = content.indexOf('async createNotification(');
      const createNotifEnd = content.indexOf('async markAsRead(');
      const createNotifBody = content.substring(createNotifStart, createNotifEnd);
      assert.ok(
        createNotifBody.includes('isFirebaseConfigured() && db && isFirebaseAuthUser'),
        'createNotification must guard setDoc with isFirebaseAuthUser'
      );

      const markReadStart = content.indexOf('async markAsRead(');
      const markReadEnd = content.indexOf('async markAllAsRead(');
      const markReadBody = content.substring(markReadStart, markReadEnd);
      assert.ok(
        markReadBody.includes('isFirebaseConfigured() && db && isFirebaseAuthUser'),
        'markAsRead must guard updateDoc with isFirebaseAuthUser'
      );
    });
  });

  describe('Fix 4: Complaint Form Loading & ReportGrievancePage.jsx', () => {
    it('ReportGrievancePage.jsx wraps submission in try-finally ensuring setSubmitting(false)', () => {
      const pagePath = path.join(ROOT, 'src', 'pages', 'citizen', 'ReportGrievancePage.jsx');
      const content = fs.readFileSync(pagePath, 'utf8');

      const submitStart = content.indexOf('const handleSubmit = async');
      assert.ok(submitStart !== -1, 'handleSubmit must exist');
      const submitEnd = content.indexOf('if (submittedGrievance)', submitStart);
      assert.ok(submitEnd !== -1, 'submittedGrievance guard must exist');
      const submitBody = content.substring(submitStart, submitEnd);

      assert.ok(
        submitBody.includes('if (submitting) return;'),
        'handleSubmit must prevent concurrent submission while submitting is true'
      );
      assert.ok(
        submitBody.includes('setSubmitting(true);'),
        'handleSubmit must set submitting to true'
      );
      assert.ok(
        submitBody.includes('finally'),
        'handleSubmit must contain a finally block'
      );
      assert.ok(
        submitBody.includes('setSubmitting(false);'),
        'handleSubmit must reset setSubmitting(false)'
      );
      assert.ok(
        content.includes("submittedGrievance.evidenceStatus === 'UPLOAD_FAILED'"),
        'Success screen must handle partial evidence upload failure'
      );
    });
  });

});
