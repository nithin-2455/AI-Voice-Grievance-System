# sarvamGatewayService.js

> 30 nodes · cohesion 0.11

## Key Concepts

- **sarvamGatewayService.js** (27 connections) — `server/services/sarvamGatewayService.js`
- **voiceGateway.test.js** (21 connections) — `test/voiceGateway.test.js`
- **voiceRoutes.js** (13 connections) — `server/routes/voiceRoutes.js`
- **VoiceGatewayError** (7 connections) — `server/services/sarvamGatewayService.js`
- **synthesizeSpeechGateway()** (6 connections) — `server/services/sarvamGatewayService.js`
- **transcribeAudioGateway()** (5 connections) — `server/services/sarvamGatewayService.js`
- **translateTextGateway()** (5 connections) — `server/services/sarvamGatewayService.js`
- **normalizeLanguageCode()** (4 connections) — `server/services/sarvamGatewayService.js`
- **getCachedTtsAudio()** (3 connections) — `server/services/sarvamGatewayService.js`
- **getTtsCacheKey()** (3 connections) — `server/services/sarvamGatewayService.js`
- **inspectAudioHeader()** (3 connections) — `server/services/sarvamGatewayService.js`
- **normalizeMimeType()** (3 connections) — `server/services/sarvamGatewayService.js`
- **setCachedTtsAudio()** (3 connections) — `server/services/sarvamGatewayService.js`
- **voiceLimiter** (2 connections) — `server/middleware/rateLimiter.js`
- **router** (2 connections) — `server/routes/voiceRoutes.js`
- **getRecommendedSpeaker()** (2 connections) — `server/services/sarvamGatewayService.js`
- **MAX_AUDIO_SIZE_BYTES** (2 connections) — `server/services/sarvamGatewayService.js`
- **MAX_TEXT_LENGTH** (2 connections) — `server/services/sarvamGatewayService.js`
- **DEFAULT_TTS_GATEWAY** (2 connections) — `src/services/sarvamTtsService.js`
- **clearTtsCache()** (1 connections) — `server/services/sarvamGatewayService.js`
- **DEFAULT_SPEAKER** (1 connections) — `server/services/sarvamGatewayService.js`
- **DEFAULT_STT_MODEL** (1 connections) — `server/services/sarvamGatewayService.js`
- **DEFAULT_TRANSLATE_MODEL** (1 connections) — `server/services/sarvamGatewayService.js`
- **DEFAULT_TTS_MODEL** (1 connections) — `server/services/sarvamGatewayService.js`
- **RECOMMENDED_SPEAKERS** (1 connections) — `server/services/sarvamGatewayService.js`
- *... and 5 more nodes in this community*

## Relationships

- [Express Backend Routes & Middleware](Express_Backend_Routes_&_Middleware.md) (10 shared connections)
- [Sarvam Speech Recognition Client](Sarvam_Speech_Recognition_Client.md) (5 shared connections)
- [Sarvam Text-To-Speech Audio Service](Sarvam_Text-To-Speech_Audio_Service.md) (4 shared connections)
- [Role-Based Routing & Health Tests](Role-Based_Routing_&_Health_Tests.md) (4 shared connections)
- [Voice & Translation Server Gateway](Voice_&_Translation_Server_Gateway.md) (3 shared connections)

## Source Files

- `server/middleware/rateLimiter.js`
- `server/routes/voiceRoutes.js`
- `server/services/sarvamGatewayService.js`
- `src/services/sarvamTtsService.js`
- `test/voiceGateway.test.js`

## Audit Trail

- EXTRACTED: 66 (87%)
- INFERRED: 10 (13%)
- AMBIGUOUS: 0 (0%)

---

*Part of the graphify knowledge wiki. See [index](index.md) to navigate.*