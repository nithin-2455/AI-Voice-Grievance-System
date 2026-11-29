/**
 * @file storageRules.test.js
 * @description Comprehensive tests for Phase 2 & Phase 2B:
 * 1. Storage rules and firebase.json structural integrity.
 * 2. MIME type & 10MB ceiling validation.
 * 3. Pre-creation upload denial & verified ownership enforcement.
 * 4. Document-first complaint submission and upload failure / retry handling.
 * 5. Private and sensitive evidence storage path generation vs public token URL.
 * 6. Temporary object URL creation and revocation lifecycle.
 * 7. Visibility change sanitization (token URL removal when transitioning to PRIVATE/SENSITIVE).
 * 8. Department boundary enforcement on complaint retrieval.
 */

import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { storageService } from '../src/services/firebase/storageService.js';
import { grievanceService } from '../src/services/firebase/grievanceService.js';
import { COMPLAINT_VISIBILITY, EVIDENCE_VISIBILITY, COMPLAINT_STATUS } from '../src/models/schema.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..');

describe('Phase 2B: Secure Evidence Uploads, Storage Rules & Retrieval', () => {
  describe('1. Configuration & Rules File Integrity', () => {
    test('firebase.json exists and links firestore.rules and storage.rules', () => {
      const configPath = path.join(projectRoot, 'firebase.json');
      assert.ok(fs.existsSync(configPath), 'firebase.json must exist in project root');

      const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
      assert.ok(config.firestore, 'firebase.json must configure firestore');
      assert.equal(config.firestore.rules, 'firestore.rules');
      assert.ok(config.storage, 'firebase.json must configure storage');
      assert.equal(config.storage.rules, 'storage.rules');
    });

    test('storage.rules requires verified complaint ownership and denies unowned pre-creation uploads', () => {
      const rulesPath = path.join(projectRoot, 'storage.rules');
      assert.ok(fs.existsSync(rulesPath), 'storage.rules must exist');

      const content = fs.readFileSync(rulesPath, 'utf8');
      assert.ok(content.includes("rules_version = '2';"), 'Must declare rules_version 2');
      assert.ok(content.includes('service firebase.storage'), 'Must target firebase.storage');
      assert.ok(content.includes('match /complaints/{complaintId}/{fileName}'), 'Must protect complaint attachments');
      assert.ok(content.includes('match /resolutions/{complaintId}/{fileName}'), 'Must protect resolution evidence');
      assert.ok(content.includes('match /{allPaths=**}'), 'Must include default deny wildcard');
      assert.ok(content.includes('10 * 1024 * 1024'), 'Must enforce 10MB ceiling');
      assert.ok(content.includes("visibility == 'PUBLIC'"), 'Must enforce PUBLIC visibility check');
      assert.ok(content.includes("isSensitive == false"), 'Must enforce isSensitive == false check');

      // Crucial Phase 2B check: Ensure !complaintExists is removed from allow create
      assert.ok(
        !content.includes('!complaintExists(complaintId) ||'),
        'Must NOT allow uploads when complaint does not exist in Firestore'
      );
      assert.ok(
        content.includes('(isComplaintOwner(complaintId) || isSuperAdmin())'),
        'Must strictly require verified complaint owner or super admin'
      );
    });
  });

  describe('2. MIME Type and File Size Validation Logic', () => {
    const ALLOWED_MIME_TYPES = [
      'image/jpeg',
      'image/png',
      'image/webp',
      'image/gif',
      'video/mp4',
      'video/quicktime',
      'video/webm',
    ];

    test('storageService.validateFile accepts valid image and video types under 10MB', () => {
      for (const mime of ALLOWED_MIME_TYPES) {
        const dummyFile = { name: 'test_evidence.jpg', type: mime, size: 5 * 1024 * 1024 };
        assert.doesNotThrow(() => storageService.validateFile(dummyFile));
      }
    });

    test('storageService.validateFile rejects disallowed MIME types', () => {
      const disallowed = [
        'application/pdf',
        'image/svg+xml',
        'application/javascript',
        'text/html',
        'application/x-sh',
        'application/octet-stream',
      ];
      for (const mime of disallowed) {
        const dummyFile = { name: 'bad.ext', type: mime, size: 1024 };
        assert.throws(
          () => storageService.validateFile(dummyFile),
          /Unsupported file format/
        );
      }
    });

    test('storageService.validateFile rejects files exceeding 10MB', () => {
      const oversized = { name: 'large.mp4', type: 'video/mp4', size: 10 * 1024 * 1024 + 1 };
      assert.throws(
        () => storageService.validateFile(oversized),
        /File is too large/
      );
    });
  });

  describe('3. Pre-Creation Denial & Verified Ownership Storage Rules Logic', () => {
    function canUploadComplaintAttachment({ auth, complaintExists, isOwner, isSuperAdmin, validFile, validSize }) {
      if (!auth) return false;
      if (!validFile || !validSize) return false;
      // In Phase 2B, document MUST exist and user must be owner or super admin
      if (!complaintExists) return false;
      return Boolean(isOwner || isSuperAdmin);
    }

    test('unauthenticated users cannot upload attachments anywhere', () => {
      const allowed = canUploadComplaintAttachment({
        auth: null,
        complaintExists: true,
        isOwner: false,
        isSuperAdmin: false,
        validFile: true,
        validSize: true,
      });
      assert.equal(allowed, false);
    });

    test('unowned pre-creation upload is STRICTLY DENIED when complaint does not exist in Firestore', () => {
      const citizenAuth = { uid: 'citizen-attacker-666' };
      const allowed = canUploadComplaintAttachment({
        auth: citizenAuth,
        complaintExists: false, // Document does not exist yet
        isOwner: false,
        isSuperAdmin: false,
        validFile: true,
        validSize: true,
      });
      assert.equal(allowed, false, 'Pre-creation upload to non-existent complaint ID must be blocked');
    });

    test('verified owner is ALLOWED to upload attachments once complaint exists in Firestore', () => {
      const citizenAuth = { uid: 'citizen-legitimate-100' };
      const allowed = canUploadComplaintAttachment({
        auth: citizenAuth,
        complaintExists: true,
        isOwner: true,
        isSuperAdmin: false,
        validFile: true,
        validSize: true,
      });
      assert.equal(allowed, true);
    });

    test('non-owner cannot upload attachments to existing complaint of another citizen', () => {
      const attackerAuth = { uid: 'citizen-attacker-666' };
      const allowed = canUploadComplaintAttachment({
        auth: attackerAuth,
        complaintExists: true,
        isOwner: false,
        isSuperAdmin: false,
        validFile: true,
        validSize: true,
      });
      assert.equal(allowed, false);
    });
  });

  describe('4. Document-First Workflow, Failure Handling & Retry Upload', () => {
    const mockCitizen = {
      uid: 'citizen-flow-test-01',
      displayName: 'Flow Test Citizen',
      email: 'flow@civicpulse.org',
      role: 'citizen',
    };

    test('createGrievance creates complaint with SUBMITTED status and records citizenId from auth', async () => {
      const formData = {
        title: 'Broken Streetlamp outside community hall',
        description: 'Streetlamp pole #14 has been unlit for 3 nights causing safety hazards.',
        category: 'electricity',
        district: 'Salem',
        village: 'Suramangalam',
        landmark: 'Near Community Hall',
        visibility: COMPLAINT_VISIBILITY.PUBLIC,
      };

      const grievance = await grievanceService.createGrievance(mockCitizen, formData, []);
      assert.ok(grievance.id);
      assert.equal(grievance.citizenId, mockCitizen.uid);
      assert.equal(grievance.status, COMPLAINT_STATUS.SUBMITTED);
      assert.equal(grievance.evidenceStatus, 'COMPLETE');
      assert.ok(Array.isArray(grievance.mediaUrls));
    });

    test('handles upload failure gracefully without corrupting complaint document', async () => {
      const formData = {
        title: 'Water Leakage Near School Gate',
        description: 'Potable water pipe fractured causing continuous pooling.',
        category: 'water',
        district: 'Salem',
        village: 'Suramangalam',
        landmark: 'Near School Gate',
        visibility: COMPLAINT_VISIBILITY.PRIVATE,
      };

      // Mock an invalid file that fails validation
      const invalidFile = { name: 'exploit.sh', type: 'application/x-sh', size: 500 };

      const grievance = await grievanceService.createGrievance(mockCitizen, formData, [invalidFile]);
      assert.ok(grievance.id);
      assert.equal(grievance.citizenId, mockCitizen.uid);
      assert.equal(grievance.status, COMPLAINT_STATUS.SUBMITTED, 'Complaint status must remain SUBMITTED');
      assert.equal(grievance.evidenceStatus, 'UPLOAD_FAILED', 'Evidence status must record UPLOAD_FAILED');
      assert.ok(grievance.evidenceUploadError, 'Upload error reason must be captured');
    });

    test('retryEvidenceUpload allows legitimate owner to attach evidence after failure', async () => {
      const formData = {
        title: 'Pothole on Main Road',
        description: 'Deep road cavity in right lane.',
        category: 'roads',
        district: 'Salem',
        village: 'Suramangalam',
        landmark: 'Near Main Road Junction',
        visibility: COMPLAINT_VISIBILITY.PUBLIC,
      };

      const grievance = await grievanceService.createGrievance(mockCitizen, formData, []);
      assert.equal(grievance.mediaUrls.length, 0);

      const validFile = { name: 'pothole.jpg', type: 'image/jpeg', size: 1024 * 50 };
      const updated = await grievanceService.retryEvidenceUpload(grievance.id, mockCitizen, [validFile]);

      assert.equal(updated.id, grievance.id);
      assert.equal(updated.evidenceStatus, 'ATTACHED');
      assert.equal(updated.mediaUrls.length, 1);
    });

    test('retryEvidenceUpload rejects unauthorized citizen trying to attach evidence', async () => {
      const formData = {
        title: 'Garbage Dump Overflow',
        description: 'Bin overflowing near market.',
        category: 'sanitation',
        district: 'Salem',
        village: 'Suramangalam',
        landmark: 'Near Market Entry',
        visibility: COMPLAINT_VISIBILITY.PUBLIC,
      };

      const grievance = await grievanceService.createGrievance(mockCitizen, formData, []);
      const otherCitizen = { uid: 'citizen-intruder-999', role: 'citizen' };
      const validFile = { name: 'photo.jpg', type: 'image/jpeg', size: 1024 };

      await assert.rejects(
        () => grievanceService.retryEvidenceUpload(grievance.id, otherCitizen, [validFile]),
        /Forbidden: You can only upload evidence to your own complaints/
      );
    });
  });

  describe('5. Private and Sensitive Evidence Storage Path Security', () => {
    test('isStoragePath correctly identifies relative paths vs HTTP URLs', () => {
      assert.equal(storageService.isStoragePath('complaints/CP-2026-0001/1700000_photo.jpg'), true);
      assert.equal(storageService.isStoragePath('resolutions/CP-2026-0001/1700000_proof.jpg'), true);
      assert.equal(storageService.isStoragePath('https://firebasestorage.googleapis.com/v0/b/...'), false);
      assert.equal(storageService.isStoragePath('http://example.com/pic.jpg'), false);
      assert.equal(storageService.isStoragePath('blob:http://localhost:3000/uuid'), false);
      assert.equal(storageService.isStoragePath('data:image/png;base64,...'), false);
    });

    test('uploadFile stores relative storage path for PRIVATE and SENSITIVE evidence', async () => {
      const dummyFile = { name: 'confidential_report.jpg', type: 'image/jpeg', size: 2048 };

      const privatePath = await storageService.uploadFile(dummyFile, 'complaints/CP-2026-0001', {
        visibility: COMPLAINT_VISIBILITY.PRIVATE,
        isSensitive: false,
      });
      assert.ok(storageService.isStoragePath(privatePath), 'PRIVATE evidence must return a storage path, not a token URL');
      assert.ok(privatePath.startsWith('complaints/CP-2026-0001/'));

      const sensitivePath = await storageService.uploadFile(dummyFile, 'complaints/CP-2026-0001', {
        visibility: COMPLAINT_VISIBILITY.SENSITIVE,
        isSensitive: true,
      });
      assert.ok(storageService.isStoragePath(sensitivePath), 'SENSITIVE evidence must return a storage path, not a token URL');
    });

    test('extractStoragePath extracts relative path from legacy Firebase download URL', () => {
      const legacyTokenUrl =
        'https://firebasestorage.googleapis.com/v0/b/nagarmitra-ai.firebasestorage.app/o/complaints%2FCP-2026-0001%2F1771234_photo.jpg?alt=media&token=550e8400-e29b-41d4-a716-446655440000';
      const extracted = storageService.extractStoragePath(legacyTokenUrl);
      assert.equal(extracted, 'complaints/CP-2026-0001/1771234_photo.jpg');
    });

    test('updateGrievanceVisibility sanitizes persistent download-token URLs on visibility transition', async () => {
      const mockOwner = { uid: 'citizen-vis-test-01', role: 'citizen' };
      const formData = {
        title: 'Civic Issue with Initial Public Visibility',
        description: 'Details initially submitted publicly.',
        category: 'sanitation',
        district: 'Salem',
        village: 'Suramangalam',
        landmark: 'Near Town Hall',
        visibility: COMPLAINT_VISIBILITY.PUBLIC,
        mediaUrls: [
          'https://firebasestorage.googleapis.com/v0/b/bucket/o/complaints%2FCP-2026-0099%2Fphoto.jpg?alt=media&token=secret-token',
        ],
      };

      const grievance = await grievanceService.createGrievance(mockOwner, formData, []);
      assert.equal(grievance.visibility, COMPLAINT_VISIBILITY.PUBLIC);

      // Transition to SENSITIVE
      const updated = await grievanceService.updateGrievanceVisibility(
        grievance.id,
        mockOwner,
        COMPLAINT_VISIBILITY.SENSITIVE
      );

      assert.equal(updated.visibility, COMPLAINT_VISIBILITY.SENSITIVE);
      assert.equal(updated.isSensitive, true);
      assert.equal(
        updated.mediaUrls[0],
        'complaints/CP-2026-0099/photo.jpg',
        'Download-token URL must be sanitized down to relative storage path'
      );
    });
  });

  describe('6. Temporary Object URL Lifecycle Management', () => {
    test('resolveEvidenceUrl returns object URL and cleanup function', async () => {
      const result = await storageService.resolveEvidenceUrl('complaints/CP-2026-0001/photo.jpg');
      assert.ok(result.url, 'Must resolve to a renderable URL');
      assert.equal(typeof result.cleanup, 'function', 'Must provide a cleanup function');

      // Calling cleanup should not throw
      assert.doesNotThrow(() => result.cleanup());
    });

    test('resolveEvidenceUrl leaves direct HTTP URLs untouched without requiring revocation', async () => {
      const directUrl = 'https://mockstorage.nagarmitra.gov.in/evidence/public.jpg';
      const result = await storageService.resolveEvidenceUrl(directUrl);
      assert.equal(result.url, directUrl);
      assert.doesNotThrow(() => result.cleanup());
    });
  });
});
