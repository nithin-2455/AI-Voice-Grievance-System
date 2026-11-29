# Express Backend Routes & Middleware

> 50 nodes · cohesion 0.09

## Key Concepts

- **server/index.js** (32 connections) — `server/index.js`
- **complaintRoutes.js** (21 connections) — `server/routes/complaintRoutes.js`
- **evidenceRoutes.js** (19 connections) — `server/routes/evidenceRoutes.js`
- **firebaseAdmin.js** (16 connections) — `server/services/firebaseAdmin.js`
- **config.js** (12 connections) — `server/config/config.js`
- **server.test.js** (12 connections) — `test/server.test.js`
- **analyticsRoutes.js** (11 connections) — `server/routes/analyticsRoutes.js`
- **auditRoutes.js** (11 connections) — `server/routes/auditRoutes.js`
- **express** (10 connections) — `package.json`
- **config** (10 connections) — `server/config/config.js`
- **healthRoutes.js** (10 connections) — `server/routes/healthRoutes.js`
- **authMiddleware.js** (8 connections) — `server/middleware/authMiddleware.js`
- **mlClient.js** (8 connections) — `server/services/mlClient.js`
- **authenticateToken()** (7 connections) — `server/middleware/authMiddleware.js`
- **server_services_firebaseadmin_db** (7 connections)
- **rateLimiter.js** (6 connections) — `server/middleware/rateLimiter.js`
- **rbacMiddleware.js** (6 connections) — `server/middleware/rbacMiddleware.js`
- **verifyToken()** (6 connections) — `server/services/firebaseAdmin.js`
- **MLServiceError** (5 connections) — `server/services/mlClient.js`
- **optionalAuthenticateToken()** (4 connections) — `server/middleware/authMiddleware.js`
- **requireRole()** (4 connections) — `server/middleware/rbacMiddleware.js`
- **mlClient** (4 connections) — `server/services/mlClient.js`
- **inMemoryComplaints** (3 connections) — `server/routes/complaintRoutes.js`
- **express@^5.3.0** (2 connections) — `package.json`
- **aiLimiter** (2 connections) — `server/middleware/rateLimiter.js`
- *... and 25 more nodes in this community*

## Relationships

- [ref_node_fs](ref_node_fs.md) (14 shared connections)
- [Role-Based Routing & Health Tests](Role-Based_Routing_&_Health_Tests.md) (12 shared connections)
- [sarvamGatewayService.js](sarvamGatewayService.js.md) (10 shared connections)
- [AI Backend Route Payload Validation](AI_Backend_Route_Payload_Validation.md) (9 shared connections)
- [Voice & Translation Server Gateway](Voice_&_Translation_Server_Gateway.md) (4 shared connections)
- [Package Dependencies & Configuration](Package_Dependencies_&_Configuration.md) (3 shared connections)
- [I18n Translation Dictionaries](I18n_Translation_Dictionaries.md) (2 shared connections)
- [Sarvam Text-To-Speech Audio Service](Sarvam_Text-To-Speech_Audio_Service.md) (1 shared connections)
- [Notification Delivery & Communication Gateway](Notification_Delivery_&_Communication_Gateway.md) (1 shared connections)
- [SECTION 2: SYSTEM ARCHITECTURE](SECTION_2-_SYSTEM_ARCHITECTURE.md) (1 shared connections)

## Source Files

- `package.json`
- `server/config/config.js`
- `server/index.js`
- `server/middleware/authMiddleware.js`
- `server/middleware/rateLimiter.js`
- `server/middleware/rbacMiddleware.js`
- `server/middleware/validate.js`
- `server/routes/aiRoutes.js`
- `server/routes/analyticsRoutes.js`
- `server/routes/auditRoutes.js`
- `server/routes/complaintRoutes.js`
- `server/routes/evidenceRoutes.js`
- `server/routes/healthRoutes.js`
- `server/services/firebaseAdmin.js`
- `server/services/mlClient.js`
- `test/server.test.js`

## Audit Trail

- EXTRACTED: 153 (93%)
- INFERRED: 12 (7%)
- AMBIGUOUS: 0 (0%)

---

*Part of the graphify knowledge wiki. See [index](index.md) to navigate.*