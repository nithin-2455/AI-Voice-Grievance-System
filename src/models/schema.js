/**
 * @file schema.js
 * @description Core entity definitions, status enums, role definitions, and governance constants
 * for the Smart Public Grievance & Issue Management Platform.
 */

export const USER_ROLES = {
  CITIZEN: 'citizen',
  OFFICER: 'officer',
  DEPARTMENT_ADMIN: 'department_admin',
  SUPER_ADMIN: 'super_admin',
};

export const COMPLAINT_STATUS = {
  SUBMITTED: 'SUBMITTED',
  SEEN: 'SEEN',
  VERIFIED: 'VERIFIED',
  IN_PROGRESS: 'IN_PROGRESS',
  RESOLUTION_SUBMITTED: 'RESOLUTION_SUBMITTED',
  COMMUNITY_ACTION_SUBMITTED: 'COMMUNITY_ACTION_SUBMITTED',
  VERIFICATION: 'VERIFICATION',
  VERIFIED_RESOLVED: 'VERIFIED_RESOLVED',
  CLOSED: 'CLOSED',
  REJECTED: 'REJECTED',
  REOPENED: 'REOPENED',
  REWORK_REQUIRED: 'REWORK_REQUIRED',
};

export const COMPLAINT_VISIBILITY = {
  PUBLIC: 'PUBLIC',
  PRIVATE: 'PRIVATE',
  SENSITIVE: 'SENSITIVE',
};

export const EVIDENCE_VISIBILITY = {
  PUBLIC_EVIDENCE: 'PUBLIC_EVIDENCE',
  PRIVATE_EVIDENCE: 'PRIVATE_EVIDENCE',
  INTERNAL_EVIDENCE: 'INTERNAL_EVIDENCE',
};

export const LOCATION_SOURCES = {
  GPS: 'GPS',
  MANUAL: 'MANUAL',
};

export const SEVERITY_LEVELS = {
  LOW: 'LOW',
  MEDIUM: 'MEDIUM',
  HIGH: 'HIGH',
  CRITICAL: 'CRITICAL',
};

export const URGENCY_LEVELS = {
  ROUTINE: 'Routine',
  SOON: 'Soon',
  URGENT: 'Urgent',
  // Backward compatibility alias for legacy Phase 4 records and tests
  IMMEDIATE: 'Immediate',
};

export const PRIORITY_LEVELS = {
  LOW: 'LOW',
  MEDIUM: 'MEDIUM',
  HIGH: 'HIGH',
  CRITICAL: 'CRITICAL',
};

export const ESCALATION_LEVELS = {
  NOT_ESCALATED: 'NOT_ESCALATED',
  WARNING: 'WARNING',
  DEPARTMENT_ESCALATED: 'DEPARTMENT_ESCALATED',
  SUPER_ADMIN_ESCALATED: 'SUPER_ADMIN_ESCALATED',
  CRITICAL_ESCALATION: 'CRITICAL_ESCALATION',
  RESOLVED: 'RESOLVED',
};

export const SLA_WARNING_THRESHOLDS = {
  NORMAL: { minPercent: 0, maxPercent: 74, label: 'On Schedule', color: 'success' },
  WARNING: { minPercent: 75, maxPercent: 89, label: 'SLA Warning (75% Elapsed)', color: 'warning' },
  URGENT: { minPercent: 90, maxPercent: 99, label: 'Urgent SLA Warning (90% Elapsed)', color: 'danger' },
  BREACHED: { minPercent: 100, maxPercent: Infinity, label: 'SLA Breached (100% Elapsed)', color: 'danger' },
};

export const DEFAULT_VERIFICATION_SLA_HOURS = 24;

export const REWORK_REASONS = [
  'Incorrect evidence',
  'Insufficient evidence',
  'Issue not fully resolved',
  'Wrong location',
  'Image unclear',
  'Missing evidence',
  'Resolution description insufficient',
  'Other',
];

export const NOTIFICATION_TYPES = {
  SUBMITTED: 'SUBMITTED',
  ASSIGNED: 'ASSIGNED',
  REASSIGNED: 'REASSIGNED',
  ACKNOWLEDGED: 'ACKNOWLEDGED',
  STATUS_UPDATE: 'STATUS_UPDATE',
  EVIDENCE_SUBMITTED: 'EVIDENCE_SUBMITTED',
  AWAITING_VERIFICATION: 'AWAITING_VERIFICATION',
  REWORK_REQUESTED: 'REWORK_REQUESTED',
  VERIFIED_RESOLVED: 'VERIFIED_RESOLVED',
  CLOSED: 'CLOSED',
  REMINDER: 'REMINDER',
  WARNING_1: 'WARNING_1',
  WARNING_2: 'WARNING_2',
  ESCALATED: 'ESCALATED',
  SLA_WARNING: 'SLA_WARNING',
  SLA_BREACHED: 'SLA_BREACHED',
  SLA_DELAY: 'SLA_DELAY',
  FEEDBACK_INVITATION: 'FEEDBACK_INVITATION',
  FEEDBACK_SUBMITTED: 'FEEDBACK_SUBMITTED',
};

export const NOTIFICATION_SEVERITY = {
  NORMAL: 'NORMAL',
  WARNING: 'WARNING',
  CRITICAL: 'CRITICAL',
  ESCALATED: 'ESCALATED',
};

export const AUDIT_ACTIONS = {
  LOGIN: 'LOGIN',
  LOGOUT: 'LOGOUT',
  GRIEVANCE_CREATED: 'GRIEVANCE_CREATED',
  GRIEVANCE_ACKNOWLEDGED: 'GRIEVANCE_ACKNOWLEDGED',
  OFFICER_ASSIGNED: 'OFFICER_ASSIGNED',
  STATUS_CHANGED: 'STATUS_CHANGED',
  RESOLUTION_SUBMITTED: 'RESOLUTION_SUBMITTED',
  RESOLUTION_RESUBMITTED: 'RESOLUTION_RESUBMITTED',
  RESOLUTION_REJECTED: 'RESOLUTION_REJECTED',
  RESOLUTION_REWORK_REQUESTED: 'RESOLUTION_REWORK_REQUESTED',
  RESOLUTION_VERIFIED: 'RESOLUTION_VERIFIED',
  RESOLUTION_VERIFICATION_APPROVED: 'RESOLUTION_VERIFIED',
  GRIEVANCE_CLOSED: 'GRIEVANCE_CLOSED',
  CITIZEN_FEEDBACK_SUBMITTED: 'CITIZEN_FEEDBACK_SUBMITTED',
  SLA_ACTION: 'SLA_ACTION',
  SLA_EXTENSION_REQUESTED: 'SLA_EXTENSION_REQUESTED',
  SLA_EXTENSION_APPROVED: 'SLA_EXTENSION_APPROVED',
  SLA_EXTENSION_REJECTED: 'SLA_EXTENSION_REJECTED',
  NOTIFICATION_CREATED: 'NOTIFICATION_CREATED',
  RESPONSE_REMINDER_GENERATED: 'RESPONSE_REMINDER_GENERATED',
  SLA_BREACHED: 'SLA_BREACHED',
  WARNING_1_GENERATED: 'WARNING_1_GENERATED',
  WARNING_2_GENERATED: 'WARNING_2_GENERATED',
  COMPLAINT_ESCALATED: 'COMPLAINT_ESCALATED',
  GRIEVANCE_DUPLICATE_LINKED: 'GRIEVANCE_DUPLICATE_LINKED',
  MASTER_ISSUE_CONSOLIDATED: 'MASTER_ISSUE_CONSOLIDATED',
  PRIORITY_OVERRIDDEN: 'PRIORITY_OVERRIDDEN',
};

/**
 * Standard Seven Citizen Feedback Questions for Formally Closed Complaints.
 * Strict response types: Star ratings (1-5) and specific multiple-choice values.
 * No optional comments or free-text fields are allowed.
 */
export const FEEDBACK_QUESTIONS = [
  {
    id: 'q1_service_rating',
    key: 'q1_service_rating',
    number: 1,
    question: "How would you rate the officer's overall service?",
    type: 'stars',
    min: 1,
    max: 5,
    required: true,
  },
  {
    id: 'q2_timeframe',
    key: 'q2_timeframe',
    number: 2,
    question: "Was your complaint attended to within the expected timeframe?",
    type: 'single_choice',
    options: ['Yes', 'No', 'Not sure'],
    required: true,
  },
  {
    id: 'q3_professionalism',
    key: 'q3_professionalism',
    number: 3,
    question: "How would you rate the officer's politeness and professionalism?",
    type: 'stars',
    min: 1,
    max: 5,
    required: true,
  },
  {
    id: 'q4_updates_communication',
    key: 'q4_updates_communication',
    number: 4,
    question: "Were you kept informed about the progress of your complaint, whenever updates were necessary?",
    type: 'stars_or_na',
    min: 1,
    max: 5,
    naOption: 'Not applicable',
    required: true,
  },
  {
    id: 'q5_resolution_satisfaction',
    key: 'q5_resolution_satisfaction',
    number: 5,
    question: "How satisfied are you with the resolution of your complaint?",
    type: 'stars',
    min: 1,
    max: 5,
    required: true,
  },
  {
    id: 'q6_resolved_as_explained',
    key: 'q6_resolved_as_explained',
    number: 6,
    question: "Was your complaint resolved as explained to you?",
    type: 'single_choice',
    options: ['Yes', 'Partially', 'No'],
    required: true,
  },
  {
    id: 'q7_overall_experience',
    key: 'q7_overall_experience',
    number: 7,
    question: "How would you rate your overall experience with the complaint resolution process?",
    type: 'stars',
    min: 1,
    max: 5,
    required: true,
  },
];

export const CATEGORIES = {
  ROADS: {
    id: 'roads',
    name: 'Road Damage & Potholes',
    departmentCode: 'DEPT_ROADS',
    departmentName: 'Roads & Infrastructure',
    defaultResponseHours: 12,
    defaultResolutionHours: 72,
    baseRiskScore: 75,
  },
  DRAINAGE: {
    id: 'drainage',
    name: 'Drainage & Sewage Overflow',
    departmentCode: 'DEPT_DRAINAGE',
    departmentName: 'Drainage & Sewerage',
    defaultResponseHours: 6,
    defaultResolutionHours: 24,
    baseRiskScore: 80,
  },
  GARBAGE: {
    id: 'garbage',
    name: 'Garbage & Waste Disposal',
    departmentCode: 'DEPT_SANITATION',
    departmentName: 'Sanitation & Solid Waste',
    defaultResponseHours: 12,
    defaultResolutionHours: 36,
    baseRiskScore: 50,
  },
  WATER: {
    id: 'water',
    name: 'Water Supply Contamination / Burst',
    departmentCode: 'DEPT_WATER',
    departmentName: 'Water Supply & Quality',
    defaultResponseHours: 4,
    defaultResolutionHours: 18,
    baseRiskScore: 90,
  },
  STREETLIGHTS: {
    id: 'streetlights',
    name: 'Streetlights & Electrical Hazards',
    departmentCode: 'DEPT_ELECTRICITY',
    departmentName: 'Electricity & Streetlights',
    defaultResponseHours: 4,
    defaultResolutionHours: 24,
    baseRiskScore: 90,
  },
  INFRASTRUCTURE: {
    id: 'infrastructure',
    name: 'Public Infrastructure Damage',
    departmentCode: 'DEPT_WORKS',
    departmentName: 'Public Works & Infrastructure',
    defaultResponseHours: 24,
    defaultResolutionHours: 168, // 7 days
    baseRiskScore: 60,
  },
  OTHER: {
    id: 'other',
    name: 'Other / New Issue',
    departmentCode: 'DEPT_GENERAL',
    departmentName: 'General Municipal Operations',
    defaultResponseHours: 12,
    defaultResolutionHours: 48,
    baseRiskScore: 40,
  },
};

/**
 * Centralized mapping from Category ID to official Municipal Department.
 * Guarantees that only valid, configured municipal departments are assigned.
 */
export const CATEGORY_DEPARTMENT_MAP = Object.values(CATEGORIES).reduce((acc, cat) => {
  acc[cat.id] = {
    departmentCode: cat.departmentCode,
    departmentName: cat.departmentName,
  };
  return acc;
}, {});

/**
 * Returns the verified municipal department for a given complaint category.
 * If unknown or missing, safely defaults to General Municipal Operations (DEPT_GENERAL).
 *
 * @param {string} categoryId
 * @returns {{ departmentCode: string, departmentName: string }}
 */
export function getDepartmentForCategory(categoryId) {
  const norm = (categoryId || 'other').toLowerCase().trim();
  return CATEGORY_DEPARTMENT_MAP[norm] || CATEGORY_DEPARTMENT_MAP.other;
}


export const SEVERITY_MULTIPLIERS = {
  CRITICAL: 0.25,
  HIGH: 0.5,
  MEDIUM: 1.0,
  LOW: 1.5,
};

export const EXTENSION_LIMITS = {
  MAX_EXTENSIONS_PER_COMPLAINT: 2,
  FIRST_EXTENSION_MAX_HOURS: 24,
  SECOND_EXTENSION_REQUIRES_SUPER_ADMIN: true,
  FOLLOWUP_ESCALATION_THRESHOLD: 3, // Unique citizen follow-ups triggering higher authority review
};

/**
 * Entity schema templates for Firestore documents
 */
export const EntitySchemas = {
  User: {
    uid: '',
    email: '',
    displayName: '',
    role: USER_ROLES.CITIZEN,
    departmentId: null,
    accountStatus: 'active',
    phone: '',
    createdAt: null,
  },
  Department: {
    id: '',
    name: '',
    code: '',
    headAdminId: '',
    defaultResponseHours: 12,
    defaultResolutionHours: 48,
  },
  Complaint: {
    id: '',
    grievanceId: '',
    citizenId: '',
    citizenName: '',
    citizenEmail: '',
    title: '',
    description: '',
    categoryId: 'roads',
    customCategory: '',
    departmentId: 'roads',
    departmentName: 'Roads & Infrastructure',
    departmentCode: 'DEPT_ROADS',
    assignedOfficerId: null,
    visibility: COMPLAINT_VISIBILITY.PUBLIC,
    isSensitive: false,
    status: COMPLAINT_STATUS.SUBMITTED,
    severity: SEVERITY_LEVELS.MEDIUM,
    aiSeverity: 'MEDIUM',
    aiSeverityConfidence: 0.75,
    severityReason: '',
    priorityScore: 0,
    priorityLevel: 'MEDIUM',
    district: '',
    village: '',
    locationSource: 'GPS', // 'GPS' | 'MANUAL'
    location: {
      district: '',
      village: '',
      locationSource: 'GPS', // 'GPS' | 'MANUAL'
      address: '',
      landmark: '',
      ward: '',
      generalizedLocation: '',
      lat: null,
      lng: null,
    },
    mediaUrls: [],
    supportCount: 0,
    followUpCount: 0,
    responseSlaHours: 12,
    resolutionSlaHours: 72,
    verificationSlaHours: 24,
    responseSlaDue: null,
    resolutionSlaDue: null,
    verificationSlaDue: null,
    seenAt: null,
    verificationSubmittedAt: null,
    verifiedResolvedAt: null,
    closedAt: null,
    closedById: null,
    closedByName: '',
    closureRemarks: '',
    extensionCount: 0,
    extensionHistory: [],
    escalationLevel: ESCALATION_LEVELS.NOT_ESCALATED,
    escalationReason: '',
    // Master Issue & Multimodal Duplicate Grouping Fields
    isMasterIssue: true,
    masterComplaintId: '',
    duplicateGroupId: '',
    isDuplicate: false,
    reportCount: 1,
    duplicateCount: 0,
    uniqueCitizenCount: 1,
    duplicateMatchConfidence: 0,
    duplicateMatchSignals: null,
    hasFeedback: false,
    feedbackId: null,
    feedbackSubmittedAt: null,
    createdAt: null,
    updatedAt: null,
  },
  Feedback: {
    id: '',
    feedbackId: '',
    complaintId: '',
    citizenId: '',
    citizenName: '',
    assignedOfficerId: null,
    officerName: '',
    departmentId: '',
    departmentName: '',
    district: '',
    village: '',
    responses: {
      q1_service_rating: 5,
      q2_timeframe: 'Yes',
      q3_professionalism: 5,
      q4_updates_communication: 5,
      q5_resolution_satisfaction: 5,
      q6_resolved_as_explained: 'Yes',
      q7_overall_experience: 5,
    },
    computedScores: {
      averageStarRating: 5,
    },
    createdAt: null,
  },
  SLAExtension: {
    id: '',
    grievanceId: '',
    requestedByOfficerId: '',
    requestedByOfficerName: '',
    requestedHours: 0,
    reason: '',
    previousDeadline: null,
    proposedDeadline: null,
    status: 'PENDING', // PENDING, APPROVED, REJECTED
    reviewedByAdminId: null,
    reviewedByAdminName: '',
    adminRemarks: '',
    createdAt: null,
    reviewedAt: null,
  },
  Resolution: {
    id: '',
    grievanceId: '',
    submittedByType: 'OFFICER', // OFFICER | COMMUNITY
    submittedById: '',
    submittedByName: '',
    remarks: '',
    beforeMediaUrls: [],
    afterMediaUrls: [],
    evidenceVisibility: EVIDENCE_VISIBILITY.PUBLIC_EVIDENCE,
    submittedAt: null,
    verificationStatus: 'PENDING_VERIFICATION', // PENDING_VERIFICATION | VERIFIED | REJECTED
    verifiedById: null,
    verifiedByName: '',
    rejectionReason: '',
    verifiedAt: null,
  },
  AuditLog: {
    id: '',
    auditLogId: '',
    grievanceId: null,
    complaintNumber: null,
    actorUid: '',
    actorName: '',
    actorRole: '',
    departmentId: null,
    action: '',
    previousStatus: null,
    newStatus: null,
    timestamp: null,
    details: '',
    metadata: {},
  },
  Notification: {
    id: '',
    notificationId: '',
    grievanceId: '',
    complaintNumber: '',
    recipientUid: null,
    recipientRole: 'OFFICER',
    departmentId: 'roads',
    type: 'ASSIGNED',
    severity: 'NORMAL',
    title: '',
    message: '',
    createdAt: null,
    readAt: null,
    isRead: false,
    relatedSlaDeadline: null,
    escalationStage: 0,
  },
};
