# Voice & Translation Server Gateway

> 36 nodes · cohesion 0.11

## Key Concepts

- **complaintTranslationService.js** (30 connections) — `src/services/complaintTranslationService.js`
- **translationWorkflow.test.js** (23 connections) — `test/translationWorkflow.test.js`
- **test_complaint_translation.mjs** (22 connections) — `test_complaint_translation.mjs`
- **translateComplaint()** (8 connections) — `src/services/complaintTranslationService.js`
- **performTranslationRequest()** (7 connections) — `src/services/complaintTranslationService.js`
- **runTestSuite()** (7 connections) — `test_complaint_translation.mjs`
- **isValidTranslation()** (5 connections) — `src/services/complaintTranslationService.js`
- **clearTranslationCache()** (4 connections) — `src/services/complaintTranslationService.js`
- **complaintTranslationService** (4 connections) — `src/services/complaintTranslationService.js`
- **setMockAdapter()** (4 connections) — `src/services/complaintTranslationService.js`
- **setTranslationApiKey()** (4 connections) — `src/services/complaintTranslationService.js`
- **ref_url** (3 connections)
- **canUserTranslateGrievance()** (3 connections) — `src/services/complaintTranslationService.js`
- **detectLanguage()** (3 connections) — `src/services/complaintTranslationService.js`
- **hasTargetLanguageContent()** (3 connections) — `src/services/complaintTranslationService.js`
- **SUPPORTED_TRANSLATION_LANGUAGES** (3 connections) — `src/services/complaintTranslationService.js`
- **translateTextOffline()** (3 connections) — `src/services/complaintTranslationService.js`
- **buildCacheKey()** (2 connections) — `src/services/complaintTranslationService.js`
- **getTranslationApiKey()** (2 connections) — `src/services/complaintTranslationService.js`
- **getTranslationEndpoint()** (2 connections) — `src/services/complaintTranslationService.js`
- **hashString()** (2 connections) — `src/services/complaintTranslationService.js`
- **isGatewayEndpoint()** (2 connections) — `src/services/complaintTranslationService.js`
- **SARVAM_TRANSLATE_LANGUAGE_MAP** (2 connections) — `src/services/complaintTranslationService.js`
- **assert()** (2 connections) — `test_complaint_translation.mjs`
- **CIVIC_DICTIONARY** (1 connections) — `src/services/complaintTranslationService.js`
- *... and 11 more nodes in this community*

## Relationships

- [Express Backend Routes & Middleware](Express_Backend_Routes_&_Middleware.md) (4 shared connections)
- [I18n Translation Dictionaries](I18n_Translation_Dictionaries.md) (4 shared connections)
- [Role-Based Routing & Health Tests](Role-Based_Routing_&_Health_Tests.md) (4 shared connections)
- [Department Analytics & Reporting](Department_Analytics_&_Reporting.md) (3 shared connections)
- [React UI Application & Pages](React_UI_Application_&_Pages.md) (3 shared connections)
- [sarvamGatewayService.js](sarvamGatewayService.js.md) (3 shared connections)
- [Governance Schema & Escalation Policies](Governance_Schema_&_Escalation_Policies.md) (2 shared connections)
- [Grievance Service & Lifecycle Operations](Grievance_Service_&_Lifecycle_Operations.md) (1 shared connections)

## Source Files

- `src/services/complaintTranslationService.js`
- `test/translationWorkflow.test.js`
- `test_complaint_translation.mjs`

## Audit Trail

- EXTRACTED: 79 (85%)
- INFERRED: 14 (15%)
- AMBIGUOUS: 0 (0%)

---

*Part of the graphify knowledge wiki. See [index](index.md) to navigate.*