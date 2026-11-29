/**
 * @file validate.js
 * @description Lightweight, dependency-free input validation middlewares.
 * Validates request bodies and parameters to reject malformed or dangerous inputs early.
 */

export function validateComplaintCreation(req, res, next) {
  const { title, description, category, latitude, longitude } = req.body || {};
  const errors = [];

  if (!title || typeof title !== 'string' || title.trim().length < 3) {
    errors.push('Title is required and must be at least 3 characters.');
  }

  if (!description || typeof description !== 'string' || description.trim().length < 5) {
    errors.push('Description is required and must be at least 5 characters.');
  }

  if (category !== undefined && typeof category !== 'string') {
    errors.push('Category must be a string if provided.');
  }

  if (latitude !== undefined && latitude !== null) {
    const lat = Number(latitude);
    if (isNaN(lat) || lat < -90 || lat > 90) {
      errors.push('Latitude must be a valid number between -90 and 90.');
    }
  }

  if (longitude !== undefined && longitude !== null) {
    const lng = Number(longitude);
    if (isNaN(lng) || lng < -180 || lng > 180) {
      errors.push('Longitude must be a valid number between -180 and 180.');
    }
  }

  const { visibility, isSensitive } = req.body || {};
  if (visibility !== undefined && !['PUBLIC', 'PRIVATE', 'SENSITIVE'].includes(String(visibility).toUpperCase())) {
    errors.push('Visibility must be one of PUBLIC, PRIVATE, or SENSITIVE.');
  }

  if (isSensitive !== undefined && typeof isSensitive !== 'boolean') {
    errors.push('Field isSensitive must be a boolean if provided.');
  }

  if (errors.length > 0) {
    return res.status(400).json({
      success: false,
      error: 'Validation failed',
      details: errors
    });
  }

  next();
}

export function validateStatusUpdate(req, res, next) {
  const { status, remarks } = req.body || {};
  const allowedStatuses = [
    'submitted',
    'seen',
    'verified',
    'under_review',
    'assigned',
    'in_progress',
    'resolution_submitted',
    'community_action_submitted',
    'verification',
    'verification_pending',
    'verified_resolved',
    'closed',
    'resolved',
    'rejected',
    'reopened',
    'rework_required'
  ];

  if (!status || typeof status !== 'string' || !allowedStatuses.includes(status.toLowerCase())) {
    return res.status(400).json({
      success: false,
      error: `Invalid status "${status}". Allowed values: ${allowedStatuses.join(', ')}`
    });
  }

  if (remarks !== undefined && typeof remarks !== 'string') {
    return res.status(400).json({
      success: false,
      error: 'Remarks must be a string if provided.'
    });
  }

  next();
}

export function validatePredictPayload(req, res, next) {
  const { description, title } = req.body || {};
  const combined = `${title || ''} ${description || ''}`.trim();
  if (!combined || combined.length < 3) {
    return res.status(400).json({
      success: false,
      error: 'Field "description" is required and must be at least 3 characters long.'
    });
  }
  next();
}

export function validateDuplicatePayload(req, res, next) {
  const { newComplaint } = req.body || {};
  if (!newComplaint || typeof newComplaint !== 'object') {
    return res.status(400).json({
      success: false,
      error: 'Field "newComplaint" object is required.'
    });
  }
  next();
}

export function validateHotspotPayload(req, res, next) {
  const { complaints } = req.body || {};
  if (!complaints || !Array.isArray(complaints)) {
    return res.status(400).json({
      success: false,
      error: 'Field "complaints" must be an array of complaints.'
    });
  }
  next();
}

export function validateEvaluatePairPayload(req, res, next) {
  const { complaint1, complaint2 } = req.body || {};
  if (!complaint1 || typeof complaint1 !== 'object') {
    return res.status(400).json({
      success: false,
      error: 'Field "complaint1" object is required.'
    });
  }
  if (!complaint2 || typeof complaint2 !== 'object') {
    return res.status(400).json({
      success: false,
      error: 'Field "complaint2" object is required.'
    });
  }
  next();
}

export function validateSeverityPayload(req, res, next) {
  const data = req.body;
  if (!data || typeof data !== 'object' || Array.isArray(data) || Object.keys(data).length === 0) {
    return res.status(400).json({
      success: false,
      error: 'Complaint data payload object is required for severity prediction.'
    });
  }
  next();
}

export function validateUrgencyPayload(req, res, next) {
  const data = req.body;
  if (!data || typeof data !== 'object' || Array.isArray(data) || Object.keys(data).length === 0) {
    return res.status(400).json({
      success: false,
      error: 'Complaint data payload object is required for urgency prediction.'
    });
  }
  next();
}

export function validateSlaPayload(req, res, next) {
  const data = req.body;
  if (!data || typeof data !== 'object' || Array.isArray(data) || Object.keys(data).length === 0) {
    return res.status(400).json({
      success: false,
      error: 'Complaint data payload object is required for SLA prediction.'
    });
  }
  next();
}

export function validateAnomalyPayload(req, res, next) {
  const data = req.body;
  if (!data || typeof data !== 'object' || Array.isArray(data) || Object.keys(data).length === 0) {
    return res.status(400).json({
      success: false,
      error: 'Operational window payload object is required for anomaly prediction.'
    });
  }
  next();
}

export function validateAnalyzeAnomaliesPayload(req, res, next) {
  const { windows } = req.body || {};
  if (!windows || !Array.isArray(windows)) {
    return res.status(400).json({
      success: false,
      error: 'Field "windows" array is required for batch anomaly analysis.'
    });
  }
  next();
}
