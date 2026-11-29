/**
 * @file formUtils.js
 * @description Robust, null-safe form utilities and input normalization for grievance reporting.
 */

/**
 * Safely trims a value without converting null/undefined into the literal string "null".
 * Returns empty string for null, undefined, or empty/whitespace values.
 *
 * @param {*} val - Value to trim
 * @returns {string} Trimmed string or empty string
 */
export const safeTrim = (val) => {
  if (val == null) return '';
  return typeof val === 'string' ? val.trim() : String(val).trim();
};

/**
 * Validates grievance submission fields in a null-safe manner without throwing uncaught exceptions.
 *
 * @param {Object} fields - Form fields object
 * @param {Object} [options] - Options like locationMode and coords
 * @returns {{ isValid: boolean, errorKey: string|null, defaultMessage: string|null }}
 */
export const validateGrievanceForm = (fields = {}, options = {}) => {
  const title = safeTrim(fields.title);
  const description = safeTrim(fields.description);
  const category = safeTrim(fields.category ?? fields.categoryId);
  const customCategory = safeTrim(fields.customCategory);
  const district = safeTrim(fields.district);
  const village = safeTrim(fields.village);
  const landmark = safeTrim(fields.landmark);
  const locationMode = fields.locationSource ?? options.locationMode ?? 'GPS';
  const coords = fields.coords ?? options.coords;

  if (!title) {
    return {
      isValid: false,
      errorKey: 'complaint.validation.titleRequired',
      defaultMessage: 'Please enter a descriptive issue title.',
    };
  }
  if (!description) {
    return {
      isValid: false,
      errorKey: 'complaint.validation.descriptionRequired',
      defaultMessage: 'Please provide a detailed description of the grievance.',
    };
  }
  if (!category) {
    return {
      isValid: false,
      errorKey: 'complaint.validation.categoryRequired',
      defaultMessage: 'Please select a grievance category.',
    };
  }
  if (category === 'other' && !customCategory) {
    return {
      isValid: false,
      errorKey: 'complaint.validation.customCategoryRequired',
      defaultMessage: 'Please specify the custom category for this issue.',
    };
  }
  if (!district) {
    return {
      isValid: false,
      errorKey: 'complaint.validation.districtRequired',
      defaultMessage: 'Please select a municipal District.',
    };
  }
  if (!village) {
    return {
      isValid: false,
      errorKey: 'complaint.validation.villageRequired',
      defaultMessage: 'Please select a Village belonging to the selected District.',
    };
  }

  if (locationMode === 'GPS') {
    if (!coords || coords.lat == null || coords.lng == null) {
      return {
        isValid: false,
        errorKey: 'complaint.validation.gpsRequired',
        defaultMessage:
          'GPS Location is required in GPS Mode. Click "Acquire GPS Coordinates" or switch to "Enter Location Manually".',
      };
    }
  } else {
    if (!landmark) {
      return {
        isValid: false,
        errorKey: 'complaint.validation.landmarkRequired',
        defaultMessage:
          'In manual location mode, a specific landmark or address reference is required for field officers.',
      };
    }
  }

  return { isValid: true, errorKey: null, defaultMessage: null };
};
