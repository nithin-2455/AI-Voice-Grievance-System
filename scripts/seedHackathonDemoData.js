/**
 * @file seedHackathonDemoData.js
 * @description Idempotent Hackathon Demonstration Dataset seeder for NagarMitra AI.
 *
 * Seeds ~60 realistic synthetic complaints across all 7 departments and 7 districts,
 * plus correlated audit_logs, notifications, sla_extensions, and complaint_feedback
 * records—all stamped with `isDemo: true` and `seedTag: 'hackathon_demo_v1'`.
 *
 * Usage:
 *   node scripts/seedHackathonDemoData.js --dry-run    # Preview counts & validate without writing
 *   node scripts/seedHackathonDemoData.js              # Seed missing hackathon demo records (idempotent)
 *   node scripts/seedHackathonDemoData.js --rollback   # Remove ONLY records with isDemo:true & seedTag:'hackathon_demo_v1'
 */

import { pathToFileURL } from 'node:url';
import { auth, db, isConfiguredWithServiceAccount } from '../server/services/firebaseAdmin.js';
import {
  CATEGORIES,
  COMPLAINT_STATUS,
  COMPLAINT_VISIBILITY,
  EVIDENCE_VISIBILITY,
  SEVERITY_LEVELS,
  URGENCY_LEVELS,
  PRIORITY_LEVELS,
  ESCALATION_LEVELS,
  USER_ROLES,
  AUDIT_ACTIONS,
  NOTIFICATION_TYPES,
  NOTIFICATION_SEVERITY,
  DEFAULT_VERIFICATION_SLA_HOURS,
  SEVERITY_MULTIPLIERS,
} from '../src/models/schema.js';
import { DISTRICT_MASTER_DATA, LOCATION_SOURCES } from '../src/models/locationMaster.js';
import { HACKATHON_ACCOUNTS } from './provisionHackathonAccounts.js';

if (process.env.NODE_ENV !== 'test' && typeof process.loadEnvFile === 'function') {
  try { process.loadEnvFile(); } catch {}
}

export const SEED_TAG = 'hackathon_demo_v1';

const COLLECTIONS = [
  'complaints',
  'audit_logs',
  'notifications',
  'sla_extensions',
  'complaint_feedback',
];

const DEPT_LIST = [
  CATEGORIES.ROADS,
  CATEGORIES.GARBAGE,
  CATEGORIES.WATER,
  CATEGORIES.DRAINAGE,
  CATEGORIES.STREETLIGHTS,
  CATEGORIES.INFRASTRUCTURE,
  CATEGORIES.OTHER,
];

const DISTRICTS_ARRAY = Object.values(DISTRICT_MASTER_DATA);

// Realistic synthetic templates per department (no real citizen PII)
const DEPT_SCENARIOS = {
  roads: [
    { title: 'Deep pothole cluster near main bus terminus', desc: 'Multiple deep potholes causing two-wheeler skids and peak-hour congestion.', sev: SEVERITY_LEVELS.HIGH, urg: URGENCY_LEVELS.URGENT },
    { title: 'Collapsed road shoulder after heavy rain', desc: 'Roadside embankment eroded along junction curve, creating lane hazard.', sev: SEVERITY_LEVELS.CRITICAL, urg: URGENCY_LEVELS.IMMEDIATE },
    { title: 'Damaged speed breaker without reflective paint', desc: 'Unmarked concrete speed breaker causing sudden braking and minor collisions.', sev: SEVERITY_LEVELS.MEDIUM, urg: URGENCY_LEVELS.SOON },
    { title: 'Cracked asphalt surface along market approach road', desc: 'Uneven road surface obstructing ambulance and delivery access.', sev: SEVERITY_LEVELS.MEDIUM, urg: URGENCY_LEVELS.SOON },
    { title: 'Waterlogged crater at school crossing', desc: 'Large road depression filled with rainwater right in front of school gate.', sev: SEVERITY_LEVELS.HIGH, urg: URGENCY_LEVELS.URGENT },
    { title: 'Missing footpath slabs over roadside trench', desc: 'Pedestrian walkway slabs broken leaving open drop along busy corridor.', sev: SEVERITY_LEVELS.HIGH, urg: URGENCY_LEVELS.URGENT },
    { title: 'Faded zebra crossing and lane markings', desc: 'Pedestrian crossing markings completely worn out near hospital intersection.', sev: SEVERITY_LEVELS.LOW, urg: URGENCY_LEVELS.ROUTINE },
    { title: 'Sunken manhole cover creating road bump', desc: 'Stormwater chamber frame sunk 10 cm below carriageway level.', sev: SEVERITY_LEVELS.MEDIUM, urg: URGENCY_LEVELS.SOON },
    { title: 'Gravel spillover on arterial turning lane', desc: 'Loose construction aggregate scattered across main turning radius.', sev: SEVERITY_LEVELS.LOW, urg: URGENCY_LEVELS.ROUTINE },
    { title: 'Broken median barrier near flyover ramp', desc: 'Damaged concrete divider blocks protruding into fast lane.', sev: SEVERITY_LEVELS.CRITICAL, urg: URGENCY_LEVELS.IMMEDIATE },
  ],
  garbage: [
    { title: 'Overflowing community waste bin at market corner', desc: 'Uncollected municipal waste spilling onto pedestrian path for 3 days.', sev: SEVERITY_LEVELS.HIGH, urg: URGENCY_LEVELS.URGENT },
    { title: 'Missed door-to-door waste collection in ward block', desc: 'Segregated household waste bags left uncollected across 4 streets.', sev: SEVERITY_LEVELS.MEDIUM, urg: URGENCY_LEVELS.SOON },
    { title: 'Illegal dumping of construction debris on vacant plot', desc: 'Mixed rubble and plastic waste dumped beside residential compound.', sev: SEVERITY_LEVELS.MEDIUM, urg: URGENCY_LEVELS.SOON },
    { title: 'Decomposing organic waste near vegetable mandi', desc: 'Foul odor and stray animal scavenging around unemptied compactor bin.', sev: SEVERITY_LEVELS.CRITICAL, urg: URGENCY_LEVELS.IMMEDIATE },
    { title: 'Blocked street sweeping schedule in residential lane', desc: 'Dry leaves and silt accumulating along kerbside for over a week.', sev: SEVERITY_LEVELS.LOW, urg: URGENCY_LEVELS.ROUTINE },
    { title: 'Broken leachate valve on waste transfer trolley', desc: 'Leachate dripping along collection route causing sanitation hazard.', sev: SEVERITY_LEVELS.HIGH, urg: URGENCY_LEVELS.URGENT },
    { title: 'Open burning of dry municipal trash', desc: 'Smoke nuisance reported near park perimeter during evening hours.', sev: SEVERITY_LEVELS.HIGH, urg: URGENCY_LEVELS.URGENT },
    { title: 'Plastic waste choking stormwater grating', desc: 'Single-use plastics accumulated around roadside drain inlets.', sev: SEVERITY_LEVELS.MEDIUM, urg: URGENCY_LEVELS.SOON },
    { title: 'Damaged twin-bin public litter station', desc: 'Public park recycling bin knocked over and awaiting replacement.', sev: SEVERITY_LEVELS.LOW, urg: URGENCY_LEVELS.ROUTINE },
  ],
  water: [
    { title: 'Major distribution pipe burst flooding street', desc: 'High-pressure potable water main leaking continuously and reducing ward pressure.', sev: SEVERITY_LEVELS.CRITICAL, urg: URGENCY_LEVELS.IMMEDIATE },
    { title: 'Turbid and discolored tap water supply', desc: 'Morning supply showing muddy discoloration across 20 households.', sev: SEVERITY_LEVELS.HIGH, urg: URGENCY_LEVELS.URGENT },
    { title: 'Low water pressure in tail-end residential street', desc: 'Elevated houses receiving less than 15 minutes of supply per cycle.', sev: SEVERITY_LEVELS.MEDIUM, urg: URGENCY_LEVELS.SOON },
    { title: 'Leaking public standpost valve wasting water', desc: 'Broken brass tap continuously discharging treated water onto road.', sev: SEVERITY_LEVELS.MEDIUM, urg: URGENCY_LEVELS.SOON },
    { title: 'Suspected cross-contamination near valve pit', desc: 'Foul odor noticed in morning water supply after nearby drain work.', sev: SEVERITY_LEVELS.CRITICAL, urg: URGENCY_LEVELS.IMMEDIATE },
    { title: 'Damaged overhead tank level indicator', desc: 'Overflow observed from municipal overhead tank during early morning pumping.', sev: SEVERITY_LEVELS.MEDIUM, urg: URGENCY_LEVELS.SOON },
    { title: 'Broken water meter chamber cover on footpath', desc: 'Exposed meter pit posing trip hazard to pedestrians.', sev: SEVERITY_LEVELS.LOW, urg: URGENCY_LEVELS.ROUTINE },
    { title: 'Irregular tanker schedule in outer extension', desc: 'Scheduled supplementary water tanker missed two consecutive rounds.', sev: SEVERITY_LEVELS.HIGH, urg: URGENCY_LEVELS.URGENT },
    { title: 'Corroded air-release valve dripping continuously', desc: 'Slow continuous leak forming mossy patch near bus shelter.', sev: SEVERITY_LEVELS.LOW, urg: URGENCY_LEVELS.ROUTINE },
  ],
  drainage: [
    { title: 'Sewage overflow from blocked main manhole', desc: 'Untreated wastewater backing up onto residential street.', sev: SEVERITY_LEVELS.CRITICAL, urg: URGENCY_LEVELS.IMMEDIATE },
    { title: 'Clogged stormwater drain causing stagnation', desc: 'Silt and debris blocking culvert outlet before monsoon showers.', sev: SEVERITY_LEVELS.HIGH, urg: URGENCY_LEVELS.URGENT },
    { title: 'Missing concrete cover on open roadside drain', desc: 'Uncovered 4-foot drain section adjacent to elementary school lane.', sev: SEVERITY_LEVELS.HIGH, urg: URGENCY_LEVELS.URGENT },
    { title: 'Collapsed side wall of masonry drainage channel', desc: 'Brick lining caved in partially, restricting flow toward trunk sewer.', sev: SEVERITY_LEVELS.MEDIUM, urg: URGENCY_LEVELS.SOON },
    { title: 'Foul sewage backflow in low-lying courtyard', desc: 'Inspection chamber surcharging during peak morning water usage.', sev: SEVERITY_LEVELS.HIGH, urg: URGENCY_LEVELS.URGENT },
    { title: 'Mosquito breeding in stagnant open drain', desc: 'Unlined drain holding stagnant greywater for over 10 days.', sev: SEVERITY_LEVELS.MEDIUM, urg: URGENCY_LEVELS.SOON },
    { title: 'Desilting sludge left beside road kerb', desc: 'Removed drain silt piled on roadside awaiting haulage.', sev: SEVERITY_LEVELS.LOW, urg: URGENCY_LEVELS.ROUTINE },
    { title: 'Broken grating over cross-drainage culvert', desc: 'Bent iron grille rattling under heavy vehicles and trapping debris.', sev: SEVERITY_LEVELS.MEDIUM, urg: URGENCY_LEVELS.SOON },
    { title: 'Blocked gully trap outside community hall', desc: 'Rainwater pooling around entrance due to silted inlet chamber.', sev: SEVERITY_LEVELS.LOW, urg: URGENCY_LEVELS.ROUTINE },
  ],
  streetlights: [
    { title: 'Entire stretch of 8 streetlights dark at night', desc: 'Feeder pillar trip leaving main approach road unlit after 6:30 PM.', sev: SEVERITY_LEVELS.HIGH, urg: URGENCY_LEVELS.URGENT },
    { title: 'Sparking junction box on streetlight pole', desc: 'Loose service wire arcing intermittently during humid evening hours.', sev: SEVERITY_LEVELS.CRITICAL, urg: URGENCY_LEVELS.IMMEDIATE },
    { title: 'Tilted streetlight pole after vehicle graze', desc: 'Tubular pole leaning 15 degrees toward pedestrian walkway.', sev: SEVERITY_LEVELS.HIGH, urg: URGENCY_LEVELS.URGENT },
    { title: 'Flickering LED luminaire at junction', desc: 'Faulty driver causing rapid strobing at busy four-way crossing.', sev: SEVERITY_LEVELS.MEDIUM, urg: URGENCY_LEVELS.SOON },
    { title: 'Streetlight timer stuck on during daytime', desc: 'Automated photocell switch failed, keeping 6 fixtures powered at noon.', sev: SEVERITY_LEVELS.LOW, urg: URGENCY_LEVELS.ROUTINE },
    { title: 'Missing inspection door on pole base', desc: 'Exposed internal wiring at child height near neighborhood park.', sev: SEVERITY_LEVELS.CRITICAL, urg: URGENCY_LEVELS.IMMEDIATE },
    { title: 'Dim high-mast lamp at bus bay', desc: 'Two of four floodlights on high-mast tower non-functional.', sev: SEVERITY_LEVELS.MEDIUM, urg: URGENCY_LEVELS.SOON },
    { title: 'Tree branches obscuring streetlamp beam', desc: 'Overgrown canopy blocking illumination over pedestrian footpath.', sev: SEVERITY_LEVELS.LOW, urg: URGENCY_LEVELS.ROUTINE },
  ],
  infrastructure: [
    { title: 'Damaged bus shelter roof sheets', desc: 'Corrugated roofing loosened by wind, dripping onto waiting commuters.', sev: SEVERITY_LEVELS.MEDIUM, urg: URGENCY_LEVELS.SOON },
    { title: 'Broken public park bench and railing', desc: 'Rusted perimeter fence and bench slats posing injury risk to children.', sev: SEVERITY_LEVELS.LOW, urg: URGENCY_LEVELS.ROUTINE },
    { title: 'Cracked retaining wall near community tank', desc: 'Vertical hairline cracks widening along boundary retaining structure.', sev: SEVERITY_LEVELS.HIGH, urg: URGENCY_LEVELS.URGENT },
    { title: 'Non-functional public toilet water connection', desc: 'Community sanitation block lacking running water and door latches.', sev: SEVERITY_LEVELS.HIGH, urg: URGENCY_LEVELS.URGENT },
    { title: 'Damaged pedestrian handrail on footbridge', desc: 'Welded steel rail detached on east stair landing.', sev: SEVERITY_LEVELS.CRITICAL, urg: URGENCY_LEVELS.IMMEDIATE },
    { title: 'Peeling plaster in ward reading room', desc: 'Dampness seepage damaging ceiling plaster in municipal library annex.', sev: SEVERITY_LEVELS.MEDIUM, urg: URGENCY_LEVELS.SOON },
    { title: 'Broken directional signage board at civic center', desc: 'Ward office directional signpost bent and illegible.', sev: SEVERITY_LEVELS.LOW, urg: URGENCY_LEVELS.ROUTINE },
    { title: 'Uneven paver blocks at primary health center ramp', desc: 'Settled interlocking pavers obstructing wheelchair ramp access.', sev: SEVERITY_LEVELS.HIGH, urg: URGENCY_LEVELS.URGENT },
  ],
  other: [
    { title: 'Stray cattle congregation blocking market lane', desc: 'Repeated morning traffic disruption requiring municipal cattle squad.', sev: SEVERITY_LEVELS.MEDIUM, urg: URGENCY_LEVELS.SOON },
    { title: 'Fallen tree branch resting on roadside fence', desc: 'Large dry branch snapped overnight and obstructing half of service lane.', sev: SEVERITY_LEVELS.HIGH, urg: URGENCY_LEVELS.URGENT },
    { title: 'Unauthorized commercial banner blocking traffic sign', desc: 'Large hoarding obscuring regulatory turn sign at junction.', sev: SEVERITY_LEVELS.MEDIUM, urg: URGENCY_LEVELS.SOON },
    { title: 'Noise nuisance from late-night generator set', desc: 'Unshielded diesel generator operating beyond permitted hours.', sev: SEVERITY_LEVELS.LOW, urg: URGENCY_LEVELS.ROUTINE },
    { title: 'Abandoned rusted vehicle frame on public lane', desc: 'Unclaimed chassis occupying turning bay for over three weeks.', sev: SEVERITY_LEVELS.LOW, urg: URGENCY_LEVELS.ROUTINE },
    { title: 'Request for fogging drive after stagnant water', desc: 'Vector-control fogging requested across two adjoining residential blocks.', sev: SEVERITY_LEVELS.HIGH, urg: URGENCY_LEVELS.URGENT },
    { title: 'Damaged ward notice board glass', desc: 'Public information display case shattered and needing replacement.', sev: SEVERITY_LEVELS.LOW, urg: URGENCY_LEVELS.ROUTINE },
  ],
};

// Target counts: 10 + 9 + 9 + 9 + 8 + 8 + 7 = 60 complaints
const DEPT_STATUS_PLAN = {
  roads: [
    COMPLAINT_STATUS.SUBMITTED, COMPLAINT_STATUS.SUBMITTED,
    COMPLAINT_STATUS.SEEN, COMPLAINT_STATUS.IN_PROGRESS, COMPLAINT_STATUS.IN_PROGRESS, COMPLAINT_STATUS.IN_PROGRESS,
    COMPLAINT_STATUS.VERIFICATION, COMPLAINT_STATUS.VERIFICATION,
    COMPLAINT_STATUS.VERIFIED_RESOLVED, COMPLAINT_STATUS.CLOSED,
  ],
  garbage: [
    COMPLAINT_STATUS.SUBMITTED, COMPLAINT_STATUS.SUBMITTED,
    COMPLAINT_STATUS.SEEN, COMPLAINT_STATUS.IN_PROGRESS, COMPLAINT_STATUS.IN_PROGRESS,
    COMPLAINT_STATUS.VERIFICATION, COMPLAINT_STATUS.VERIFICATION,
    COMPLAINT_STATUS.VERIFIED_RESOLVED, COMPLAINT_STATUS.CLOSED,
  ],
  water: [
    COMPLAINT_STATUS.SUBMITTED, COMPLAINT_STATUS.SUBMITTED,
    COMPLAINT_STATUS.SEEN, COMPLAINT_STATUS.IN_PROGRESS, COMPLAINT_STATUS.IN_PROGRESS,
    COMPLAINT_STATUS.VERIFICATION, COMPLAINT_STATUS.VERIFICATION,
    COMPLAINT_STATUS.CLOSED, COMPLAINT_STATUS.CLOSED,
  ],
  drainage: [
    COMPLAINT_STATUS.SUBMITTED, COMPLAINT_STATUS.SUBMITTED,
    COMPLAINT_STATUS.SEEN, COMPLAINT_STATUS.IN_PROGRESS, COMPLAINT_STATUS.IN_PROGRESS,
    COMPLAINT_STATUS.VERIFICATION, COMPLAINT_STATUS.VERIFICATION,
    COMPLAINT_STATUS.VERIFIED_RESOLVED, COMPLAINT_STATUS.CLOSED,
  ],
  streetlights: [
    COMPLAINT_STATUS.SUBMITTED,
    COMPLAINT_STATUS.SEEN, COMPLAINT_STATUS.IN_PROGRESS, COMPLAINT_STATUS.IN_PROGRESS,
    COMPLAINT_STATUS.VERIFICATION, COMPLAINT_STATUS.VERIFICATION,
    COMPLAINT_STATUS.VERIFIED_RESOLVED, COMPLAINT_STATUS.CLOSED,
  ],
  infrastructure: [
    COMPLAINT_STATUS.SUBMITTED,
    COMPLAINT_STATUS.SEEN, COMPLAINT_STATUS.IN_PROGRESS, COMPLAINT_STATUS.IN_PROGRESS,
    COMPLAINT_STATUS.VERIFICATION, COMPLAINT_STATUS.VERIFICATION,
    COMPLAINT_STATUS.CLOSED, COMPLAINT_STATUS.CLOSED,
  ],
  other: [
    COMPLAINT_STATUS.SUBMITTED,
    COMPLAINT_STATUS.SEEN, COMPLAINT_STATUS.IN_PROGRESS,
    COMPLAINT_STATUS.VERIFICATION, COMPLAINT_STATUS.VERIFICATION,
    COMPLAINT_STATUS.VERIFIED_RESOLVED, COMPLAINT_STATUS.CLOSED,
  ],
};

function priorityFromSeverity(sev) {
  switch (sev) {
    case SEVERITY_LEVELS.CRITICAL:
      return { score: 92, level: PRIORITY_LEVELS.CRITICAL };
    case SEVERITY_LEVELS.HIGH:
      return { score: 78, level: PRIORITY_LEVELS.HIGH };
    case SEVERITY_LEVELS.LOW:
      return { score: 34, level: PRIORITY_LEVELS.LOW };
    case SEVERITY_LEVELS.MEDIUM:
    default:
      return { score: 56, level: PRIORITY_LEVELS.MEDIUM };
  }
}

function addHours(baseMs, hours) {
  return new Date(baseMs + hours * 3600 * 1000).toISOString();
}

/**
 * Resolve the 16 Hackathon Firebase Auth UIDs (or deterministic placeholders for offline --dry-run).
 */
export async function resolveHackathonAccountUids(authClient = auth, { allowDryRunPlaceholder = false } = {}) {
  const officersByDept = {};
  const adminsByDept = {};
  let citizenUid = null;
  let citizenName = 'Hackathon Citizen (Demo)';
  let citizenEmail = 'hackathon.citizen@civicpulse.org';
  let superAdminUid = null;
  let superAdminName = 'Municipal Super Admin (Hackathon)';
  let uidSource = 'firebase-auth';

  if (!authClient) {
    if (!allowDryRunPlaceholder) {
      throw new Error('Firebase Admin Auth is not configured. Cannot resolve hackathon account UIDs.');
    }
    uidSource = 'dry-run-placeholder';
    for (const acc of HACKATHON_ACCOUNTS) {
      const slug = acc.email.split('@')[0].replace(/\./g, '-');
      const placeholderUid = `placeholder-${slug}`;
      if (acc.role === USER_ROLES.CITIZEN) {
        citizenUid = placeholderUid;
        citizenName = acc.displayName;
        citizenEmail = acc.email;
      } else if (acc.role === USER_ROLES.SUPER_ADMIN) {
        superAdminUid = placeholderUid;
        superAdminName = acc.displayName;
      } else if (acc.role === USER_ROLES.OFFICER) {
        officersByDept[acc.departmentId] = { uid: placeholderUid, name: acc.displayName, email: acc.email };
      } else if (acc.role === USER_ROLES.DEPARTMENT_ADMIN) {
        adminsByDept[acc.departmentId] = { uid: placeholderUid, name: acc.displayName, email: acc.email };
      }
    }
    return { citizenUid, citizenName, citizenEmail, superAdminUid, superAdminName, officersByDept, adminsByDept, uidSource };
  }

  for (const acc of HACKATHON_ACCOUNTS) {
    try {
      const userRecord = await authClient.getUserByEmail(acc.email);
      const uid = userRecord.uid;
      const displayName = userRecord.displayName || acc.displayName;
      if (acc.role === USER_ROLES.CITIZEN) {
        citizenUid = uid;
        citizenName = displayName;
        citizenEmail = acc.email;
      } else if (acc.role === USER_ROLES.SUPER_ADMIN) {
        superAdminUid = uid;
        superAdminName = displayName;
      } else if (acc.role === USER_ROLES.OFFICER) {
        officersByDept[acc.departmentId] = { uid, name: displayName, email: acc.email };
      } else if (acc.role === USER_ROLES.DEPARTMENT_ADMIN) {
        adminsByDept[acc.departmentId] = { uid, name: displayName, email: acc.email };
      }
    } catch (err) {
      if (allowDryRunPlaceholder) {
        return resolveHackathonAccountUids(null, { allowDryRunPlaceholder: true });
      }
      throw err;
    }
  }

  return { citizenUid, citizenName, citizenEmail, superAdminUid, superAdminName, officersByDept, adminsByDept, uidSource };
}

/**
 * Pure deterministic dataset builder for 60 complaints and correlated governance records.
 */
export function buildHackathonDataset(uids, nowMs = Date.now()) {
  const complaints = [];
  const auditLogs = [];
  const notifications = [];
  const slaExtensions = [];
  const feedbacks = [];

  let globalIndex = 0;
  let extSeq = 0;
  let logSeq = 0;
  let notifSeq = 0;

  const pushAudit = (entry) => {
    logSeq += 1;
    const id = `LOG-HACK-${String(logSeq).padStart(4, '0')}`;
    auditLogs.push({
      id,
      auditLogId: id,
      isDemo: true,
      seedTag: SEED_TAG,
      ...entry,
    });
  };

  const pushNotif = (entry) => {
    notifSeq += 1;
    const id = `NOTIF_HACK_${String(notifSeq).padStart(4, '0')}`;
    notifications.push({
      id,
      notificationId: id,
      isDemo: true,
      seedTag: SEED_TAG,
      readAt: entry.isRead ? entry.createdAt : null,
      relatedSlaDeadline: null,
      escalationStage: 0,
      metadata: {},
      ...entry,
    });
  };

  for (const dept of DEPT_LIST) {
    const statuses = DEPT_STATUS_PLAN[dept.id];
    const scenarios = DEPT_SCENARIOS[dept.id];
    const officer = uids.officersByDept[dept.id];
    const deptAdmin = uids.adminsByDept[dept.id];

    for (let i = 0; i < statuses.length; i += 1) {
      globalIndex += 1;
      const status = statuses[i];
      const tpl = scenarios[i];
      const id = `CP-2026-HACK${String(globalIndex).padStart(3, '0')}`;

      // Geographic selection: create dense clusters in Salem & Coimbatore + full 7-district coverage
      let districtObj;
      let villageObj;
      if (globalIndex <= 14) {
        // Salem cluster (supports Hotspot & Heatmap density)
        districtObj = DISTRICT_MASTER_DATA.Salem || DISTRICTS_ARRAY.find((d) => d.id === 'salem');
        villageObj = districtObj.villages[globalIndex % 4];
      } else if (globalIndex <= 26) {
        // Coimbatore cluster
        districtObj = DISTRICT_MASTER_DATA.Coimbatore || DISTRICTS_ARRAY.find((d) => d.id === 'coimbatore');
        villageObj = districtObj.villages[(globalIndex - 14) % 4];
      } else {
        districtObj = DISTRICTS_ARRAY[(globalIndex + i) % DISTRICTS_ARRAY.length];
        villageObj = districtObj.villages[(globalIndex * 3 + i) % districtObj.villages.length];
      }

      // Staggered creation times over 30 days, with recent spike in last 2 days for anomaly/trend signal
      let ageHours;
      if (status === COMPLAINT_STATUS.SUBMITTED) {
        ageHours = i === 0 && (dept.id === 'roads' || dept.id === 'water') ? 18 : 2 + (globalIndex % 8);
      } else if (status === COMPLAINT_STATUS.SEEN || status === COMPLAINT_STATUS.IN_PROGRESS) {
        // Half are older (triggering SLA breach / extensions), half recent
        ageHours = i % 2 === 0 ? 96 + (globalIndex % 48) : 14 + (globalIndex % 18);
      } else if (status === COMPLAINT_STATUS.VERIFICATION) {
        ageHours = 36 + (globalIndex % 72);
      } else {
        ageHours = 120 + (globalIndex % 480);
      }

      const createdMs = nowMs - ageHours * 3600 * 1000;
      const createdAt = new Date(createdMs).toISOString();

      const multiplier = SEVERITY_MULTIPLIERS[tpl.sev] ?? 1.0;
      const responseSlaHours = Math.max(1, Math.round(dept.defaultResponseHours * multiplier));
      const resolutionSlaHours = Math.max(4, Math.round(dept.defaultResolutionHours * multiplier));
      const verificationSlaHours = DEFAULT_VERIFICATION_SLA_HOURS;

      let responseSlaDue = addHours(createdMs, responseSlaHours);
      let resolutionSlaDue = addHours(createdMs, resolutionSlaHours);

      const { score: priorityScore, level: priorityLevel } = priorityFromSeverity(tpl.sev);

      // Scenario flags
      const isOverdueActive =
        (status === COMPLAINT_STATUS.SUBMITTED && ageHours > responseSlaHours) ||
        (status === COMPLAINT_STATUS.IN_PROGRESS && i % 2 === 0 && ageHours > resolutionSlaHours);
      const isReworkCase = status === COMPLAINT_STATUS.IN_PROGRESS && (globalIndex === 5 || globalIndex === 15 || globalIndex === 24 || globalIndex === 34);
      const isUploadFailedCase = status === COMPLAINT_STATUS.IN_PROGRESS && (globalIndex === 6 || globalIndex === 25 || globalIndex === 43);
      const isFollowUpEscalated = status === COMPLAINT_STATUS.IN_PROGRESS && (globalIndex === 14 || globalIndex === 33 || globalIndex === 50);
      const isPossibleDup = status === COMPLAINT_STATUS.SUBMITTED && (globalIndex === 11 || globalIndex === 20 || globalIndex === 39);
      const isConfirmedDup = status === COMPLAINT_STATUS.IN_PROGRESS && (globalIndex === 4 || globalIndex === 23);

      let seenAt = null;
      let verificationSubmittedAt = null;
      let verificationSlaDue = null;
      let verifiedResolvedAt = null;
      let closedAt = null;
      let assignedOfficerId = null;
      let assignedOfficerName = '';
      let escalationLevel = ESCALATION_LEVELS.NOT_ESCALATED;
      let escalationReason = '';
      let resolutionProof = null;
      const resolutionAttempts = [];
      let reworkRequired = false;
      let reworkReason = '';
      let reworkCount = 0;
      let rejectionReason = '';
      let rejectedBy = null;
      let rejectedAt = null;
      let verifiedById = null;
      let verifiedByName = '';
      let verificationNote = '';
      let isArchived = false;
      let closedById = null;
      let closedByName = '';
      let closureRemarks = '';
      let hasFeedback = false;
      let feedbackId = null;
      let feedbackSubmittedAt = null;
      let extensionCount = 0;
      const extensionHistory = [];

      if (status !== COMPLAINT_STATUS.SUBMITTED) {
        assignedOfficerId = officer.uid;
        assignedOfficerName = officer.name;
        seenAt = addHours(createdMs, Math.min(2, responseSlaHours * 0.5));
      }

      if (isOverdueActive || isFollowUpEscalated) {
        escalationLevel = ESCALATION_LEVELS.DEPARTMENT_ESCALATED;
        escalationReason = isFollowUpEscalated
          ? 'Citizen submitted 3 unresolved follow-ups requiring department intervention.'
          : 'SLA deadline elapsed without resolution closure.';
        // Ensure resolutionSlaDue is clearly in the past for overdue active items
        if (status === COMPLAINT_STATUS.IN_PROGRESS && new Date(resolutionSlaDue).getTime() > nowMs) {
          resolutionSlaDue = addHours(nowMs, -12);
        }
      }

      if (isReworkCase) {
        const attemptAt = addHours(createdMs, 10);
        const rejectAt = addHours(createdMs, 14);
        reworkRequired = true;
        reworkCount = 1;
        reworkReason = 'After-rectification photo lacks clear wide-angle view of the repaired site.';
        rejectionReason = reworkReason;
        rejectedBy = deptAdmin.uid;
        rejectedAt = rejectAt;
        resolutionAttempts.push({
          attemptNumber: 1,
          submittedByType: 'OFFICER',
          submittedById: officer.uid,
          submittedByName: officer.name,
          remarks: 'Initial site rectification completed; uploading proof for review.',
          afterMediaUrls: [`https://placehold.co/800x600/e2e8f0/1e293b?text=${id}+Attempt+1`],
          evidenceVisibility: EVIDENCE_VISIBILITY.PUBLIC_EVIDENCE,
          submittedAt: attemptAt,
          adminDecision: 'REWORK_REQUIRED',
          decisionReason: reworkReason,
          decisionAt: rejectAt,
          decidedById: deptAdmin.uid,
          decidedByName: deptAdmin.name,
          verificationNote: reworkReason,
        });
      }

      if (status === COMPLAINT_STATUS.VERIFICATION || status === COMPLAINT_STATUS.VERIFIED_RESOLVED || status === COMPLAINT_STATUS.CLOSED) {
        const subMs = Math.min(nowMs - 3 * 3600 * 1000, createdMs + 16 * 3600 * 1000);
        const subIso = new Date(subMs).toISOString();
        resolutionProof = {
          submittedByType: 'OFFICER',
          submittedById: officer.uid,
          submittedByName: officer.name,
          remarks: `Field team completed rectification for ${dept.departmentName} issue and verified site safety.`,
          afterMediaUrls: [`https://placehold.co/800x600/dcfce7/166534?text=${id}+Resolved+Proof`],
          evidenceVisibility: EVIDENCE_VISIBILITY.PUBLIC_EVIDENCE,
          submittedAt: subIso,
          attemptNumber: 1,
        };
        const isDone = status === COMPLAINT_STATUS.VERIFIED_RESOLVED || status === COMPLAINT_STATUS.CLOSED;
        const verIso = isDone ? new Date(subMs + 2 * 3600 * 1000).toISOString() : null;
        resolutionAttempts.push({
          ...resolutionProof,
          adminDecision: isDone ? 'VERIFIED' : null,
          decisionReason: isDone ? 'Verified photographic proof and engineering remarks.' : null,
          decisionAt: verIso,
          decidedById: isDone ? deptAdmin.uid : null,
          decidedByName: isDone ? deptAdmin.name : null,
          verificationNote: isDone ? 'Approved by Department Admin.' : '',
        });

        if (status === COMPLAINT_STATUS.VERIFICATION) {
          verificationSubmittedAt = subIso;
          verificationSlaDue = addHours(subMs, verificationSlaHours);
        } else {
          verifiedResolvedAt = verIso;
          verifiedById = deptAdmin.uid;
          verifiedByName = deptAdmin.name;
          verificationNote = 'Verified against photographic evidence and field inspection log.';
          escalationLevel = ESCALATION_LEVELS.RESOLVED;
          if (status === COMPLAINT_STATUS.CLOSED) {
            const closeIso = new Date(subMs + 4 * 3600 * 1000).toISOString();
            closedAt = closeIso;
            isArchived = true;
            closedById = deptAdmin.uid;
            closedByName = deptAdmin.name;
            closureRemarks = 'Formally verified and closed in Hackathon Sample Data.';
          }
        }
      }

      // SLA Extension records (6 total across departments: 3 PENDING, 2 APPROVED, 1 REJECTED)
      if (status === COMPLAINT_STATUS.IN_PROGRESS && extSeq < 6 && i === 3) {
        extSeq += 1;
        const extId = `EXT-HACK-${String(extSeq).padStart(3, '0')}`;
        const extStatus = extSeq <= 3 ? 'PENDING' : extSeq <= 5 ? 'APPROVED' : 'REJECTED';
        const requiresSuperAdmin = extSeq === 3;
        const reqHours = requiresSuperAdmin ? 36 : 18;
        const prevDue = resolutionSlaDue;
        const propDue = addHours(new Date(prevDue).getTime(), reqHours);
        const reviewedAt = extStatus === 'PENDING' ? null : addHours(createdMs, 12);
        const reviewer = requiresSuperAdmin ? { uid: uids.superAdminUid, name: uids.superAdminName } : deptAdmin;

        slaExtensions.push({
          id: extId,
          isDemo: true,
          seedTag: SEED_TAG,
          grievanceId: id,
          departmentId: dept.id,
          requestedByOfficerId: officer.uid,
          requestedByOfficerName: officer.name,
          requestedHours: reqHours,
          reason: 'Awaiting specialized spare parts and utility clearance before final restoration.',
          previousDeadline: prevDue,
          proposedDeadline: propDue,
          status: extStatus,
          isSecondExtension: requiresSuperAdmin,
          requiresSuperAdmin,
          reviewedByAdminId: extStatus === 'PENDING' ? null : reviewer.uid,
          reviewedByAdminName: extStatus === 'PENDING' ? '' : reviewer.name,
          adminRemarks:
            extStatus === 'APPROVED'
              ? 'Approved after verifying material procurement challan.'
              : extStatus === 'REJECTED'
              ? 'Insufficient justification; prioritize immediate crew dispatch.'
              : '',
          createdAt: addHours(createdMs, 8),
          reviewedAt,
        });

        if (extStatus === 'APPROVED') {
          resolutionSlaDue = propDue;
          extensionCount = 1;
          extensionHistory.push({
            extensionId: extId,
            approvedHours: reqHours,
            reason: 'Awaiting specialized spare parts and utility clearance before final restoration.',
            previousDeadline: prevDue,
            newDeadline: propDue,
            approvedBy: reviewer.name,
            approvedAt: reviewedAt,
          });
        }
      }

      // Feedback for CLOSED complaints
      if (status === COMPLAINT_STATUS.CLOSED) {
        feedbackId = `FEEDBACK_${id}`;
        hasFeedback = true;
        feedbackSubmittedAt = addHours(new Date(closedAt).getTime(), 2);
        const baseStar = 4 + (globalIndex % 2); // 4 or 5
        const avg = Math.round(((baseStar + 4 + baseStar + 4 + baseStar) / 5) * 10) / 10;
        feedbacks.push({
          id: feedbackId,
          feedbackId,
          isDemo: true,
          seedTag: SEED_TAG,
          complaintId: id,
          citizenId: uids.citizenUid,
          citizenName: uids.citizenName,
          assignedOfficerId: officer.uid,
          officerName: officer.name,
          departmentId: dept.id,
          departmentName: dept.departmentName,
          district: districtObj.name,
          village: villageObj.name,
          responses: {
            q1_service_rating: baseStar,
            q2_timeframe: 'Yes',
            q3_professionalism: 4,
            q4_updates_communication: baseStar,
            q5_resolution_satisfaction: 4,
            q6_resolved_as_explained: 'Yes',
            q7_overall_experience: baseStar,
          },
          computedScores: { averageStarRating: avg },
          createdAt: feedbackSubmittedAt,
        });
      }

      const updatedAt = closedAt || verifiedResolvedAt || verificationSubmittedAt || seenAt || createdAt;
      const wardLabel = `${villageObj.zone} (${villageObj.name})`;
      const addressStr = `${villageObj.name}, ${districtObj.name}, Tamil Nadu`;
      const isPublic = globalIndex % 7 !== 0;

      const complaintDoc = {
        id,
        grievanceId: id,
        isDemo: true,
        seedTag: SEED_TAG,
        citizenId: uids.citizenUid,
        citizenName: uids.citizenName,
        citizenEmail: uids.citizenEmail,
        title: `[Hackathon Sample Data] ${tpl.title}`,
        description: `${tpl.desc} [Hackathon Sample Data — synthetic demonstration record for ${districtObj.name} / ${villageObj.name}.]`,
        categoryId: dept.id,
        customCategory: '',
        departmentId: dept.id,
        departmentName: dept.departmentName,
        departmentCode: dept.departmentCode,
        assignedOfficerId,
        assignedOfficerName,
        visibility: isPublic ? COMPLAINT_VISIBILITY.PUBLIC : COMPLAINT_VISIBILITY.PRIVATE,
        isSensitive: false,
        status,
        severity: tpl.sev,
        aiSeverity: tpl.sev,
        aiSeverityConfidence: 0.87,
        severityReason: `Automated severity assessment (${tpl.sev}) based on ${dept.departmentName} risk profile.`,
        urgency: tpl.urg,
        aiUrgency: tpl.urg,
        urgencyExplanation: `${tpl.urg} response priority assigned for ${villageObj.name}.`,
        priorityScore,
        priorityLevel,
        district: districtObj.name,
        village: villageObj.name,
        ward: wardLabel,
        landmark: `${villageObj.name} Main Junction`,
        address: addressStr,
        state: 'Tamil Nadu',
        country: 'India',
        locationSource: LOCATION_SOURCES.GPS,
        latitude: villageObj.lat,
        longitude: villageObj.lng,
        isLocationConfirmed: true,
        location: {
          district: districtObj.name,
          village: villageObj.name,
          locationSource: LOCATION_SOURCES.GPS,
          address: addressStr,
          landmark: `${villageObj.name} Main Junction`,
          ward: wardLabel,
          generalizedLocation: `${villageObj.name}, ${districtObj.name}`,
          lat: villageObj.lat,
          lng: villageObj.lng,
        },
        mediaUrls: isUploadFailedCase ? [] : [`https://placehold.co/800x600/f1f5f9/334155?text=${id}`],
        evidenceStatus: isUploadFailedCase ? 'UPLOAD_FAILED' : 'COMPLETE',
        evidenceUploadError: isUploadFailedCase ? 'Simulated network interruption during initial evidence upload.' : null,
        supportCount: isPublic ? (globalIndex % 6) : 0,
        followUpCount: isFollowUpEscalated ? 3 : 0,
        responseSlaHours,
        resolutionSlaHours,
        verificationSlaHours,
        responseSlaDue,
        resolutionSlaDue,
        verificationSlaDue,
        seenAt,
        verificationSubmittedAt,
        verifiedResolvedAt,
        closedAt,
        archivedAt: closedAt,
        isArchived,
        closedById,
        closedByName,
        closureRemarks,
        verifiedById,
        verifiedByName,
        verificationNote,
        resolutionProof,
        resolutionAttempts,
        reworkRequired,
        reworkReason,
        reworkCount,
        rejectionReason,
        rejectedBy,
        rejectedAt,
        extensionCount,
        extensionHistory,
        escalationLevel,
        escalationReason,
        isMasterIssue: !isConfirmedDup,
        masterComplaintId: isConfirmedDup ? 'CP-2026-HACK001' : '',
        duplicateGroupId: isConfirmedDup ? 'DUP-HACK-001' : '',
        isDuplicate: isConfirmedDup,
        isPossibleDuplicate: isPossibleDup,
        suggestedMasterId: isPossibleDup ? 'CP-2026-HACK001' : null,
        reviewStatus: isPossibleDup ? 'PENDING_REVIEW' : null,
        reportCount: id === 'CP-2026-HACK001' ? 3 : 1,
        duplicateCount: id === 'CP-2026-HACK001' ? 2 : 0,
        uniqueCitizenCount: id === 'CP-2026-HACK001' ? 2 : 1,
        duplicateMatchConfidence: isPossibleDup ? 0.84 : 0,
        duplicateMatchSignals: isPossibleDup ? { sameDepartment: true, distanceMeters: 120 } : null,
        hasFeedback,
        feedbackId,
        feedbackSubmittedAt,
        aiSlaPrediction: {
          riskLevel: isOverdueActive || tpl.sev === SEVERITY_LEVELS.CRITICAL ? 'HIGH' : 'LOW',
          breachProbability: isOverdueActive ? 0.89 : tpl.sev === SEVERITY_LEVELS.CRITICAL ? 0.72 : 0.21,
          predictedBreach: isOverdueActive,
        },
        createdAt,
        updatedAt,
      };

      complaints.push(complaintDoc);

      // Audit logs for lifecycle consistency
      pushAudit({
        grievanceId: id,
        complaintNumber: id,
        actorUid: uids.citizenUid,
        actorName: uids.citizenName,
        actorRole: USER_ROLES.CITIZEN,
        departmentId: dept.id,
        action: AUDIT_ACTIONS.GRIEVANCE_CREATED,
        previousStatus: null,
        newStatus: COMPLAINT_STATUS.SUBMITTED,
        timestamp: createdAt,
        details: `Hackathon sample grievance submitted under ${dept.departmentName} (${districtObj.name} - ${villageObj.name}).`,
        metadata: { categoryId: dept.id, district: districtObj.name, village: villageObj.name },
      });

      if (seenAt) {
        pushAudit({
          grievanceId: id,
          complaintNumber: id,
          actorUid: officer.uid,
          actorName: officer.name,
          actorRole: USER_ROLES.OFFICER,
          departmentId: dept.id,
          action: AUDIT_ACTIONS.GRIEVANCE_ACKNOWLEDGED,
          previousStatus: COMPLAINT_STATUS.SUBMITTED,
          newStatus: status === COMPLAINT_STATUS.SEEN ? COMPLAINT_STATUS.SEEN : COMPLAINT_STATUS.IN_PROGRESS,
          timestamp: seenAt,
          details: `Officer acknowledged grievance and initiated field inspection.`,
          metadata: {},
        });
      }

      if (isOverdueActive || isFollowUpEscalated) {
        pushAudit({
          grievanceId: id,
          complaintNumber: id,
          actorUid: 'SYSTEM_ESCALATION_ENGINE',
          actorName: 'Automated SLA Monitor',
          actorRole: 'SYSTEM',
          departmentId: dept.id,
          action: AUDIT_ACTIONS.COMPLAINT_ESCALATED,
          previousStatus: status,
          newStatus: status,
          timestamp: addHours(createdMs, Math.min(ageHours - 1, responseSlaHours + 2)),
          details: escalationReason,
          metadata: { escalationLevel },
        });
      }

      if (verifiedResolvedAt) {
        pushAudit({
          grievanceId: id,
          complaintNumber: id,
          actorUid: deptAdmin.uid,
          actorName: deptAdmin.name,
          actorRole: USER_ROLES.DEPARTMENT_ADMIN,
          departmentId: dept.id,
          action: AUDIT_ACTIONS.RESOLUTION_VERIFIED,
          previousStatus: COMPLAINT_STATUS.VERIFICATION,
          newStatus: COMPLAINT_STATUS.VERIFIED_RESOLVED,
          timestamp: verifiedResolvedAt,
          details: `Department Admin verified resolution proof and marked grievance VERIFIED_RESOLVED.`,
          metadata: {},
        });
      }

      // Notifications for Citizen, Officer & Admin
      pushNotif({
        grievanceId: id,
        complaintNumber: id,
        recipientUid: uids.citizenUid,
        recipientRole: 'CITIZEN',
        departmentId: dept.id,
        type: NOTIFICATION_TYPES.SUBMITTED,
        severity: NOTIFICATION_SEVERITY.NORMAL,
        title: `Complaint ${id} Registered`,
        message: `Your grievance "${tpl.title}" has been routed to ${dept.departmentName}.`,
        destination: `/citizen/grievance/${id}`,
        isRead: status !== COMPLAINT_STATUS.SUBMITTED,
        createdAt,
      });

      if (status === COMPLAINT_STATUS.SUBMITTED) {
        pushNotif({
          grievanceId: id,
          complaintNumber: id,
          recipientUid: officer.uid,
          recipientRole: 'OFFICER',
          departmentId: dept.id,
          type: NOTIFICATION_TYPES.ASSIGNED,
          severity: isOverdueActive ? NOTIFICATION_SEVERITY.CRITICAL : NOTIFICATION_SEVERITY.NORMAL,
          title: `New Grievance Assigned: ${id}`,
          message: `${tpl.title} in ${villageObj.name}, ${districtObj.name}.`,
          destination: `/officer/grievance/${id}`,
          isRead: false,
          createdAt,
        });
      }

      if (isOverdueActive) {
        pushNotif({
          grievanceId: id,
          complaintNumber: id,
          recipientUid: deptAdmin.uid,
          recipientRole: 'DEPARTMENT_ADMIN',
          departmentId: dept.id,
          type: NOTIFICATION_TYPES.ESCALATED,
          severity: NOTIFICATION_SEVERITY.ESCALATED,
          title: `SLA Escalation Alert: ${id}`,
          message: `Grievance ${id} in ${dept.departmentName} breached SLA deadline.`,
          destination: `/admin/verification`,
          isRead: false,
          createdAt: addHours(nowMs, -2),
          escalationStage: 3,
        });
      }

      if (status === COMPLAINT_STATUS.VERIFICATION) {
        pushNotif({
          grievanceId: id,
          complaintNumber: id,
          recipientUid: deptAdmin.uid,
          recipientRole: 'DEPARTMENT_ADMIN',
          departmentId: dept.id,
          type: NOTIFICATION_TYPES.AWAITING_VERIFICATION,
          severity: NOTIFICATION_SEVERITY.NORMAL,
          title: `Resolution Ready for Verification: ${id}`,
          message: `${officer.name} submitted rectification proof for ${id}.`,
          destination: `/admin/verification`,
          isRead: false,
          createdAt: verificationSubmittedAt,
        });
      }

      if (isReworkCase) {
        pushNotif({
          grievanceId: id,
          complaintNumber: id,
          recipientUid: officer.uid,
          recipientRole: 'OFFICER',
          departmentId: dept.id,
          type: NOTIFICATION_TYPES.REWORK_REQUESTED,
          severity: NOTIFICATION_SEVERITY.WARNING,
          title: `Rework Requested: ${id}`,
          message: reworkReason,
          destination: `/officer/grievance/${id}`,
          isRead: false,
          createdAt: rejectedAt,
        });
      }

      if (status === COMPLAINT_STATUS.CLOSED) {
        pushNotif({
          grievanceId: id,
          complaintNumber: id,
          recipientUid: uids.citizenUid,
          recipientRole: 'CITIZEN',
          departmentId: dept.id,
          type: NOTIFICATION_TYPES.CLOSED,
          severity: NOTIFICATION_SEVERITY.NORMAL,
          title: `Grievance ${id} Verified & Closed`,
          message: `Your grievance in ${villageObj.name} has been resolved and closed.`,
          destination: `/citizen/grievance/${id}`,
          isRead: true,
          createdAt: closedAt,
        });
      }
    }
  }

  return { complaints, auditLogs, notifications, slaExtensions, feedbacks };
}

/**
 * Summarizes dataset counts for --dry-run and reporting.
 */
export function summarizeDataset(dataset) {
  const byDepartment = {};
  const byStatus = {};
  const byDistrict = {};
  for (const c of dataset.complaints) {
    byDepartment[c.departmentId] = (byDepartment[c.departmentId] || 0) + 1;
    byStatus[c.status] = (byStatus[c.status] || 0) + 1;
    byDistrict[c.district] = (byDistrict[c.district] || 0) + 1;
  }
  return {
    seedTag: SEED_TAG,
    totals: {
      complaints: dataset.complaints.length,
      audit_logs: dataset.auditLogs.length,
      notifications: dataset.notifications.length,
      sla_extensions: dataset.slaExtensions.length,
      complaint_feedback: dataset.feedbacks.length,
    },
    byDepartment,
    byStatus,
    byDistrict,
    scenarios: {
      overdueOrEscalated: dataset.complaints.filter((c) => c.escalationLevel === ESCALATION_LEVELS.DEPARTMENT_ESCALATED).length,
      reworkRequired: dataset.complaints.filter((c) => c.reworkRequired).length,
      evidenceRetry: dataset.complaints.filter((c) => c.evidenceStatus === 'UPLOAD_FAILED').length,
      possibleDuplicates: dataset.complaints.filter((c) => c.isPossibleDuplicate).length,
      confirmedDuplicates: dataset.complaints.filter((c) => c.isDuplicate).length,
      slaExtensionsPending: dataset.slaExtensions.filter((e) => e.status === 'PENDING').length,
      slaExtensionsApproved: dataset.slaExtensions.filter((e) => e.status === 'APPROVED').length,
      slaExtensionsRejected: dataset.slaExtensions.filter((e) => e.status === 'REJECTED').length,
    },
  };
}

/**
 * Idempotently writes dataset to Firestore (skipping any existing docs so judge edits are never overwritten).
 */
async function writeMissingDocs(firestoreDb, collectionName, records) {
  let created = 0;
  let skipped = 0;
  const CHUNK_SIZE = 400;

  for (let i = 0; i < records.length; i += CHUNK_SIZE) {
    const chunk = records.slice(i, i + CHUNK_SIZE);
    const refs = chunk.map((r) => firestoreDb.collection(collectionName).doc(r.id));
    const snaps = await firestoreDb.getAll(...refs);
    const batch = firestoreDb.batch();
    let batchWrites = 0;

    snaps.forEach((snap, idx) => {
      if (snap.exists) {
        skipped += 1;
      } else {
        batch.set(refs[idx], chunk[idx]);
        batchWrites += 1;
        created += 1;
      }
    });

    if (batchWrites > 0) {
      await batch.commit();
    }
  }

  return { created, skipped };
}

/**
 * Rollback ONLY documents matching BOTH `isDemo == true` and `seedTag == SEED_TAG`.
 */
export async function rollbackHackathonSeed(firestoreDb) {
  const deletedCounts = {};
  for (const colName of COLLECTIONS) {
    const snap = await firestoreDb
      .collection(colName)
      .where('isDemo', '==', true)
      .where('seedTag', '==', SEED_TAG)
      .get();

    let deleted = 0;
    const docs = snap.docs;
    for (let i = 0; i < docs.length; i += 400) {
      const batch = firestoreDb.batch();
      const chunk = docs.slice(i, i + 400);
      for (const d of chunk) {
        batch.delete(d.ref);
        deleted += 1;
      }
      if (chunk.length > 0) await batch.commit();
    }
    deletedCounts[colName] = deleted;
  }
  return deletedCounts;
}

export async function runHackathonSeed({
  dryRun = false,
  rollback = false,
  firestoreDb = db,
  authClient = auth,
} = {}) {
  if (rollback) {
    if (!firestoreDb) {
      throw new Error('Firebase Admin Firestore is not configured. Cannot run --rollback.');
    }
    const deleted = await rollbackHackathonSeed(firestoreDb);
    return { mode: 'rollback', seedTag: SEED_TAG, deleted };
  }

  const uids = await resolveHackathonAccountUids(authClient, { allowDryRunPlaceholder: dryRun });
  const dataset = buildHackathonDataset(uids);
  const summary = summarizeDataset(dataset);

  if (dryRun) {
    return {
      mode: 'dry-run',
      uidSource: uids.uidSource,
      firebaseConfigured: Boolean(isConfiguredWithServiceAccount && firestoreDb),
      ...summary,
    };
  }

  if (!firestoreDb) {
    throw new Error('Firebase Admin Firestore is not configured. Cannot write hackathon dataset.');
  }

  const activeProjectId = authClient?.app?.options?.projectId || firestoreDb?.app?.options?.projectId || null;
  if (activeProjectId !== 'nagarmitra-ai-233fa') {
    throw new Error(`Aborted: active Firebase project is "${activeProjectId}", expected "nagarmitra-ai-233fa".`);
  }

  const resolvedDeptCount =
    Object.keys(uids.officersByDept).length +
    Object.keys(uids.adminsByDept).length +
    (uids.citizenUid ? 1 : 0) +
    (uids.superAdminUid ? 1 : 0);
  if (uids.uidSource !== 'firebase-auth' || resolvedDeptCount !== 16) {
    throw new Error(`Aborted: expected 16 real Firebase Auth UIDs, resolved ${resolvedDeptCount} (source: ${uids.uidSource}).`);
  }

  const allRecords = [
    ...dataset.complaints,
    ...dataset.auditLogs,
    ...dataset.notifications,
    ...dataset.slaExtensions,
    ...dataset.feedbacks,
  ];
  for (const rec of allRecords) {
    if (rec.isDemo !== true || rec.seedTag !== SEED_TAG) {
      throw new Error(`Aborted: record ${rec.id} missing isDemo:true or seedTag:${SEED_TAG}.`);
    }
  }

  const results = {
    complaints: await writeMissingDocs(firestoreDb, 'complaints', dataset.complaints),
    audit_logs: await writeMissingDocs(firestoreDb, 'audit_logs', dataset.auditLogs),
    notifications: await writeMissingDocs(firestoreDb, 'notifications', dataset.notifications),
    sla_extensions: await writeMissingDocs(firestoreDb, 'sla_extensions', dataset.slaExtensions),
    complaint_feedback: await writeMissingDocs(firestoreDb, 'complaint_feedback', dataset.feedbacks),
  };

  return {
    mode: 'seed',
    projectId: activeProjectId,
    uidSource: uids.uidSource,
    resolvedAccounts: resolvedDeptCount,
    ...summary,
    writeResults: results,
  };
}

// CLI Entrypoint
const isMainModule =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (isMainModule) {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const rollback = args.includes('--rollback');

  runHackathonSeed({ dryRun, rollback })
    .then((report) => {
      console.log(JSON.stringify(report, null, 2));
      process.exit(0);
    })
    .catch((err) => {
      console.error('[seedHackathonDemoData] Error:', err.message);
      process.exit(1);
    });
}
