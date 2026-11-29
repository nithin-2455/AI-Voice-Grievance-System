/**
 * @file citizenReviewService.js
 * @description Feature 7: Intelligent Citizen Review & Confirmation Service for NagarMitra AI.
 * Provides the Human-in-the-Loop governance layer ensuring citizens retain final authority
 * over all AI-suggested complaint draft fields before explicit form submission.
 *
 * Implements:
 * - Pure, explainable validation of citizen-reviewed fields
 * - Strict separation between aiDraft and citizenReviewedComplaint
 * - Audit tracking of editedFields in reviewMetadata
 * - Human-friendly confidence badges ('AI suggested', 'Please verify', 'Not detected')
 * - Safe no-hallucination checks for missing administrative and landmark data
 * - Zero automatic submission safeguards
 */

import { isValidDistrictVillage, getDistricts, getVillagesForDistrict } from '../models/locationMaster.js';
import { CATEGORIES } from '../models/schema.js';

export const REVIEW_STATUS = {
  PENDING_REVIEW: 'PENDING_REVIEW',
  EDITING: 'EDITING',
  CONFIRMED: 'CONFIRMED',
  CANCELLED: 'CANCELLED',
};

export const CONFIDENCE_LEVELS = {
  HIGH_CONFIDENCE_THRESHOLD: 0.75,
};

/**
 * Validates citizen-reviewed complaint fields against municipal business rules.
 *
 * @param {Object} fields - Current complaint fields
 * @param {Object} [options={}] - Options (e.g. isManualLocation)
 * @returns {Object} { isValid: boolean, errors: Object, missingFields: string[] }
 */
export function validateReviewFields(fields = {}, options = {}) {
  const safeFields = fields && typeof fields === 'object' ? fields : {};
  const errors = {};
  const missingFields = [];

  const title = (safeFields.title || '').trim();
  const description = (safeFields.description || '').trim();
  const category = (safeFields.category || '').trim();
  const district = (safeFields.district || '').trim();
  const village = (safeFields.village || '').trim();
  const landmark = (safeFields.landmark || '').trim();

  // 1. Title validation
  if (!title) {
    errors.title = 'Please enter a complaint title.';
    missingFields.push('title');
  }

  // 2. Description validation
  if (!description) {
    errors.description = 'Please enter a complaint description.';
    missingFields.push('description');
  }

  // 3. Category validation
  if (!category) {
    errors.category = 'Please select a complaint category.';
    missingFields.push('category');
  }

  // 4. District validation
  if (!district) {
    errors.district = 'Please select a district before continuing.';
    missingFields.push('district');
  }

  // 5. Village validation
  if (!village) {
    errors.village = 'Please select a village before continuing.';
    missingFields.push('village');
  } else if (district && !isValidDistrictVillage(district, village)) {
    errors.village = `Invalid combination: "${village}" does not belong to District "${district}".`;
    missingFields.push('village');
  }

  // 6. Landmark validation (if in manual mode)
  if (options.isManualLocation && !landmark) {
    errors.landmark = 'In manual location mode, a specific landmark or address reference is required.';
    missingFields.push('landmark');
  }

  return {
    isValid: Object.keys(errors).length === 0,
    errors,
    missingFields,
  };
}

/**
 * Identifies which fields were modified by the citizen compared to the AI-extracted draft.
 *
 * @param {Object} aiDraft - The original Feature 6 AI draft
 * @param {Object} citizenFields - The citizen's current values
 * @returns {string[]} List of modified field names
 */
export function computeEditedFields(aiDraft = {}, citizenFields = {}) {
  const safeAi = aiDraft && typeof aiDraft === 'object' ? aiDraft : {};
  const safeCitizen = citizenFields && typeof citizenFields === 'object' ? citizenFields : {};

  const fieldsToCheck = [
    'title',
    'description',
    'category',
    'problemType',
    'district',
    'village',
    'landmark',
    'problemDuration',
    'visibility',
  ];

  const edited = [];

  for (const field of fieldsToCheck) {
    const aiVal = safeAi[field] != null ? String(safeAi[field]).trim() : '';
    const citVal = safeCitizen[field] != null ? String(safeCitizen[field]).trim() : '';

    if (aiVal !== citVal) {
      edited.push(field);
    }
  }

  return edited;
}

/**
 * Creates auditable review metadata preserving citizen confirmation details.
 *
 * @param {Object} aiDraft - Original AI draft
 * @param {Object} citizenFields - Citizen-confirmed fields
 * @returns {Object} Review metadata object
 */
export function createReviewMetadata(aiDraft = {}, citizenFields = {}) {
  return {
    reviewed: true,
    confirmed: true,
    editedFields: computeEditedFields(aiDraft, citizenFields),
    confirmedAt: new Date().toISOString(),
  };
}

/**
 * Human-in-the-Loop Confirmation Handler:
 * Validates the draft and produces confirmed complaint data while keeping aiDraft intact.
 * Strictly does NOT submit the complaint!
 *
 * @param {Object} params
 * @param {Object} params.aiDraft - Original AI extracted draft
 * @param {Object} params.citizenEdits - Fields edited/reviewed by citizen
 * @param {Object} [params.options={}] - Validation options
 * @returns {Object} Confirmation result
 */
export function confirmReviewComplaint({ aiDraft = {}, citizenEdits = {}, options = {} } = {}) {
  const safeAi = aiDraft && typeof aiDraft === 'object' ? aiDraft : {};
  const safeEdits = citizenEdits && typeof citizenEdits === 'object' ? citizenEdits : {};

  // Merge edits onto AI draft to get complete citizen complaint
  const citizenReviewedComplaint = {
    title: safeEdits.title !== undefined ? safeEdits.title : safeAi.title || '',
    description: safeEdits.description !== undefined ? safeEdits.description : safeAi.description || '',
    category: safeEdits.category !== undefined ? safeEdits.category : safeAi.category || CATEGORIES.ROADS.id,
    problemType: safeEdits.problemType !== undefined ? safeEdits.problemType : safeAi.problemType || null,
    district: safeEdits.district !== undefined ? safeEdits.district : safeAi.district || null,
    village: safeEdits.village !== undefined ? safeEdits.village : safeAi.village || null,
    landmark: safeEdits.landmark !== undefined ? safeEdits.landmark : safeAi.landmark || null,
    problemDuration: safeEdits.problemDuration !== undefined ? safeEdits.problemDuration : safeAi.problemDuration || null,
    visibility: safeEdits.visibility !== undefined ? safeEdits.visibility : (safeAi.visibility || 'PUBLIC'),
    issueLocationConfirmed: safeEdits.issueLocationConfirmed !== undefined ? Boolean(safeEdits.issueLocationConfirmed) : true,
  };

  const validation = validateReviewFields(citizenReviewedComplaint, options);

  if (!validation.isValid) {
    return {
      success: false,
      confirmed: false,
      aiDraft: safeAi,
      citizenReviewedComplaint,
      reviewMetadata: null,
      errors: validation.errors,
      missingFields: validation.missingFields,
    };
  }

  const reviewMetadata = createReviewMetadata(safeAi, citizenReviewedComplaint);

  return {
    success: true,
    confirmed: true,
    aiDraft: safeAi,
    citizenReviewedComplaint,
    reviewMetadata,
    errors: {},
    missingFields: [],
  };
}

/**
 * Returns a human-friendly confidence indicator for UI presentation.
 * Explains whether an AI extraction is confident, requires review, or was not detected.
 *
 * @param {number|null} confidenceScore - Numeric extraction confidence
 * @param {boolean} isDetected - Whether the field was detected in speech
 * @returns {Object} { status: string, badgeKey: string, isWarning: boolean }
 */
export function formatConfidenceIndicator(confidenceScore, isDetected = true) {
  if (!isDetected || confidenceScore == null || confidenceScore === 0) {
    return {
      status: 'NOT_DETECTED',
      badgeKey: 'review.notDetected',
      defaultLabel: 'Not detected',
      isWarning: false,
      variant: 'neutral',
    };
  }

  if (confidenceScore >= CONFIDENCE_LEVELS.HIGH_CONFIDENCE_THRESHOLD) {
    return {
      status: 'AI_SUGGESTED',
      badgeKey: 'review.aiSuggested',
      defaultLabel: 'AI suggested',
      isWarning: false,
      variant: 'success',
    };
  }

  return {
    status: 'PLEASE_VERIFY',
    badgeKey: 'review.pleaseVerify',
    defaultLabel: 'Please verify',
    isWarning: true,
    variant: 'warning',
  };
}

/**
 * Helper to check if any critical required fields are missing
 *
 * @param {Object} fields
 * @returns {boolean}
 */
export function hasMissingRequiredFields(fields = {}) {
  const safe = fields && typeof fields === 'object' ? fields : {};
  return (
    !safe.title?.trim() ||
    !safe.description?.trim() ||
    !safe.category?.trim() ||
    !safe.district?.trim() ||
    !safe.village?.trim()
  );
}

/**
 * Validates GPS or manual location status and issue confirmation
 *
 * @param {Object} locationStatus
 * @param {boolean} [issueLocationConfirmedParam]
 * @returns {Object} { isValid: boolean, error: string|null, errors: Object, isConfirmed: boolean }
 */
export function validateIssueLocation(locationStatus = {}, issueLocationConfirmedParam = undefined) {
  const mode = locationStatus.mode || 'GPS';
  const isConfirmed = issueLocationConfirmedParam !== undefined
    ? Boolean(issueLocationConfirmedParam)
    : locationStatus.issueLocationConfirmed !== undefined
    ? Boolean(locationStatus.issueLocationConfirmed)
    : true;

  if (mode === 'GPS') {
    const hasCoords = Boolean(
      locationStatus.coords &&
      locationStatus.coords.lat != null &&
      locationStatus.coords.lng != null
    );
    if (!hasCoords) {
      return {
        isValid: false,
        error: 'GPS coordinates are required in GPS mode. Please acquire GPS or switch to manual entry.',
        errors: { location: 'GPS coordinates are required in GPS mode.' },
        isConfirmed: false,
      };
    }
  } else {
    // Manual mode requires landmark or address reference
    if (!locationStatus.landmark || !locationStatus.landmark.trim()) {
      return {
        isValid: false,
        error: 'In manual location mode, a specific landmark or address reference is required.',
        errors: { landmark: 'In manual location mode, a specific landmark or address reference is required.' },
        isConfirmed: false,
      };
    }
  }

  if (!isConfirmed) {
    const msg = 'Please confirm the issue location. Never assume current location is problem location.';
    return {
      isValid: false,
      error: msg,
      errors: { locationConfirmation: msg },
      isConfirmed: false,
    };
  }

  return {
    isValid: true,
    error: null,
    errors: {},
    isConfirmed: true,
  };
}

/**
 * Validates evidence file list
 *
 * @param {Array} files
 * @returns {Object} { isValid: boolean, count: number, errors: string[] }
 */
export function validatePhotoEvidence(files = []) {
  const safeFiles = Array.isArray(files) ? files : [];
  const errors = [];
  const allowedTypes = ['image/jpeg', 'image/png', 'image/webp', 'video/mp4'];

  for (const file of safeFiles) {
    if (!file) continue;
    if (file.size > 10 * 1024 * 1024) {
      errors.push(`File "${file.name}" exceeds the 10MB limit.`);
    }
    if (file.type && !allowedTypes.includes(file.type)) {
      errors.push(`File "${file.name}" has unsupported format. Only JPG, PNG, WEBP, MP4 allowed.`);
    }
  }

  return {
    isValid: errors.length === 0,
    count: safeFiles.length,
    errors,
  };
}

export const citizenReviewService = {
  validateReviewFields,
  computeEditedFields,
  createReviewMetadata,
  confirmReviewComplaint,
  formatConfidenceIndicator,
  hasMissingRequiredFields,
  validateIssueLocation,
  validatePhotoEvidence,
  REVIEW_STATUS,
  CONFIDENCE_LEVELS,
};

export default citizenReviewService;
