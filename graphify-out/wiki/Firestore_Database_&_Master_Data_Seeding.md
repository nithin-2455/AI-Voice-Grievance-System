# Firestore Database & Master Data Seeding

> 30 nodes · cohesion 0.13

## Key Concepts

- **feedbackService.js** (27 connections) — `src/services/governance/feedbackService.js`
- **systemAdminService.js** (26 connections) — `src/services/firebase/systemAdminService.js`
- **auditLogService.js** (21 connections) — `src/services/firebase/auditLogService.js`
- **feedbackAndOfficerAnalyticsPhase10.test.js** (21 connections) — `test/feedbackAndOfficerAnalyticsPhase10.test.js`
- **masterDataPhase7.test.js** (21 connections) — `test/masterDataPhase7.test.js`
- **masterDataService.js** (20 connections) — `src/services/firebase/masterDataService.js`
- **firebaseConfig.js** (15 connections) — `src/services/firebase/firebaseConfig.js`
- **firebase** (13 connections) — `package.json`
- **isFirebaseConfigured()** (11 connections) — `src/services/firebase/firebaseConfig.js`
- **src_services_firebase_firebaseconfig_db** (10 connections)
- **firestoreService.js** (8 connections) — `src/services/firebase/firestoreService.js`
- **masterDataService** (6 connections) — `src/services/firebase/masterDataService.js`
- **formatLocation()** (5 connections) — `src/models/locationMaster.js`
- **FEEDBACK_QUESTIONS** (4 connections) — `src/models/schema.js`
- **seedMasterData.js** (3 connections) — `scripts/seedMasterData.js`
- **appendLocalAuditLog()** (2 connections) — `src/services/firebase/auditLogService.js`
- **getLocalAuditLogs()** (2 connections) — `src/services/firebase/auditLogService.js`
- **getEnv()** (2 connections) — `src/services/firebase/firebaseConfig.js`
- **slugify()** (2 connections) — `src/services/firebase/masterDataService.js`
- **main()** (1 connections) — `scripts/seedMasterData.js`
- **firebaseConfig** (1 connections) — `src/services/firebase/firebaseConfig.js`
- **cachedVillagesByDistrict** (1 connections) — `src/services/firebase/masterDataService.js`
- **getRawLocalUsers()** (1 connections) — `src/services/firebase/systemAdminService.js`
- **getLocalFeedback()** (1 connections) — `src/services/governance/feedbackService.js`
- **getLocalGrievances()** (1 connections) — `src/services/governance/feedbackService.js`
- *... and 5 more nodes in this community*

## Relationships

- [Governance Schema & Escalation Policies](Governance_Schema_&_Escalation_Policies.md) (21 shared connections)
- [Department Analytics & Reporting](Department_Analytics_&_Reporting.md) (20 shared connections)
- [Notification Delivery & Communication Gateway](Notification_Delivery_&_Communication_Gateway.md) (16 shared connections)
- [User Directory & Audit Logging](User_Directory_&_Audit_Logging.md) (14 shared connections)
- [React UI Application & Pages](React_UI_Application_&_Pages.md) (12 shared connections)
- [Grievance Service & Lifecycle Operations](Grievance_Service_&_Lifecycle_Operations.md) (11 shared connections)
- [GPS Location & Citizen Review Components](GPS_Location_&_Citizen_Review_Components.md) (10 shared connections)
- [Role-Based Auth & Verification Tests](Role-Based_Auth_&_Verification_Tests.md) (4 shared connections)
- [Role-Based Routing & Health Tests](Role-Based_Routing_&_Health_Tests.md) (4 shared connections)
- [Package Dependencies & Configuration](Package_Dependencies_&_Configuration.md) (2 shared connections)
- [Geographic Density & Analytics Visualization](Geographic_Density_&_Analytics_Visualization.md) (1 shared connections)
- [conversationalLocationPhotoIntake.test.js](conversationalLocationPhotoIntake.test.js.md) (1 shared connections)

## Source Files

- `package.json`
- `scripts/seedMasterData.js`
- `src/models/locationMaster.js`
- `src/models/schema.js`
- `src/services/firebase/auditLogService.js`
- `src/services/firebase/firebaseConfig.js`
- `src/services/firebase/firestoreService.js`
- `src/services/firebase/masterDataService.js`
- `src/services/firebase/systemAdminService.js`
- `src/services/governance/feedbackService.js`
- `test/feedbackAndOfficerAnalyticsPhase10.test.js`
- `test/masterDataPhase7.test.js`

## Audit Trail

- EXTRACTED: 173 (100%)
- INFERRED: 0 (0%)
- AMBIGUOUS: 0 (0%)

---

*Part of the graphify knowledge wiki. See [index](index.md) to navigate.*