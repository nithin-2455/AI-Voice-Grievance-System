/**
 * @file voiceRoutes.js
 * @description Express routing tier for secure Sarvam Voice Gateway.
 * Exposes /api/voice/transcribe and /api/voice/synthesize endpoints.
 * Never exposes the server-side SARVAM_API_KEY to browser clients.
 */

import { Router } from 'express';
import {
  transcribeAudioGateway,
  synthesizeSpeechGateway,
  translateTextGateway,
  normalizeLanguageCode,
  VoiceGatewayError,
  MAX_AUDIO_SIZE_BYTES,
  MAX_TEXT_LENGTH,
} from '../services/sarvamGatewayService.js';
import { voiceLimiter } from '../middleware/rateLimiter.js';

const router = Router();

// Apply voice rate limiting (e.g., 60 calls/min per client IP)
router.use(voiceLimiter);

/**
 * Speech-to-Text Transcription Route
 * POST /api/voice/transcribe
 * Accepts multipart/form-data with 'file' or JSON with 'audioBase64'
 */
router.post('/transcribe', async (req, res) => {
  try {
    let audioBuffer = null;
    let mimeType = 'audio/webm';
    let filename = 'recording.webm';
    let language = 'en-IN';
    let model = undefined;
    let mode = undefined;

    const contentType = req.headers['content-type'] || '';

    // Handle multipart/form-data upload
    if (contentType.toLowerCase().includes('multipart/form-data')) {
      const contentLength = parseInt(req.headers['content-length'] || '0', 10);
      if (contentLength > MAX_AUDIO_SIZE_BYTES) {
        return res.status(413).json({
          success: false,
          error: 'PAYLOAD_TOO_LARGE',
          message: `Audio file size exceeds the ${MAX_AUDIO_SIZE_BYTES / (1024 * 1024)}MB limit.`,
        });
      }

      let formData;
      try {
        const webResponse = new Response(req, { headers: req.headers });
        formData = await webResponse.formData();
      } catch (parseErr) {
        return res.status(400).json({
          success: false,
          error: 'MALFORMED_MULTIPART_REQUEST',
          message: 'Could not parse multipart audio recording data.',
        });
      }

      const file = formData.get('file') || formData.get('audio');
      if (!file || typeof file.arrayBuffer !== 'function') {
        return res.status(400).json({
          success: false,
          error: 'MISSING_AUDIO',
          message: 'No audio recording provided for transcription.',
        });
      }

      audioBuffer = Buffer.from(await file.arrayBuffer());
      mimeType = file.type || 'audio/webm';
      filename = file.name || 'recording.webm';
      language = formData.get('language_code') || formData.get('language') || 'en-IN';
      model = formData.get('model') || undefined;
      mode = formData.get('mode') || undefined;
    } else if (req.body && typeof req.body === 'object') {
      // Handle JSON payload with base64 audio
      const { audioBase64 } = req.body;
      if (!audioBase64 || typeof audioBase64 !== 'string') {
        return res.status(400).json({
          success: false,
          error: 'MISSING_AUDIO',
          message: 'No audio recording provided for transcription.',
        });
      }

      try {
        audioBuffer = Buffer.from(audioBase64, 'base64');
      } catch (decodeErr) {
        return res.status(400).json({
          success: false,
          error: 'INVALID_AUDIO_ENCODING',
          message: 'Audio base64 encoding could not be decoded.',
        });
      }

      mimeType = req.body.mimeType || 'audio/webm';
      filename = req.body.filename || 'recording.webm';
      language = req.body.language_code || req.body.language || 'en-IN';
      model = req.body.model || undefined;
      mode = req.body.mode || undefined;
    } else {
      return res.status(400).json({
        success: false,
        error: 'MISSING_AUDIO',
        message: 'No audio recording provided for transcription.',
      });
    }

    if (!audioBuffer || audioBuffer.length === 0) {
      return res.status(400).json({
        success: false,
        error: 'EMPTY_AUDIO',
        message: 'Audio recording is empty. Please speak into the microphone and try again.',
      });
    }

    if (audioBuffer.length > MAX_AUDIO_SIZE_BYTES) {
      return res.status(413).json({
        success: false,
        error: 'PAYLOAD_TOO_LARGE',
        message: `Audio file size exceeds the ${MAX_AUDIO_SIZE_BYTES / (1024 * 1024)}MB limit.`,
      });
    }

    const normalizedLang = normalizeLanguageCode(language);
    if (!normalizedLang) {
      return res.status(400).json({
        success: false,
        error: 'UNSUPPORTED_LANGUAGE',
        message: 'Requested language is not supported. Supported languages: English (en), Tamil (ta), Kannada (kn), Hindi (hi).',
      });
    }

    const result = await transcribeAudioGateway({
      audioBuffer,
      mimeType,
      filename,
      languageCode: normalizedLang,
      model,
      mode,
    });

    if (!result.transcript) {
      return res.status(200).json({
        success: false,
        error: 'EMPTY_TRANSCRIPT',
        message: 'No speech could be recognized. Please speak clearly into the microphone and try again.',
        transcript: '',
        language: normalizedLang,
        language_code: result.language_code,
      });
    }

    return res.status(200).json({
      success: true,
      transcript: result.transcript,
      language: normalizedLang,
      language_code: result.language_code,
      request_id: result.request_id,
    });
  } catch (error) {
    if (error instanceof VoiceGatewayError) {
      return res.status(error.statusCode).json({
        success: false,
        error: error.errorCode,
        message: error.message,
        details: process.env.NODE_ENV === 'development' ? error.details : undefined,
      });
    }

    return res.status(500).json({
      success: false,
      error: 'INTERNAL_VOICE_ERROR',
      message: 'Voice gateway encountered an unexpected internal error.',
    });
  }
});

/**
 * Text-to-Speech Synthesis Route
 * POST /api/voice/synthesize
 * Accepts JSON: { text, language, speaker, model }
 */
router.post('/synthesize', async (req, res) => {
  try {
    const { text, language, target_language_code, speaker, model } = req.body || {};

    if (!text || typeof text !== 'string' || !text.trim()) {
      return res.status(400).json({
        success: false,
        error: 'EMPTY_TEXT',
        message: 'No text provided for speech synthesis.',
      });
    }

    const cleanText = text.trim();
    if (cleanText.length > MAX_TEXT_LENGTH) {
      return res.status(400).json({
        success: false,
        error: 'TEXT_TOO_LONG',
        message: `Text length exceeds the maximum limit of ${MAX_TEXT_LENGTH} characters.`,
      });
    }

    const requestedLang = target_language_code || language || 'en-IN';
    const normalizedLang = normalizeLanguageCode(requestedLang) || 'en-IN';

    const result = await synthesizeSpeechGateway({
      text: cleanText,
      languageCode: normalizedLang,
      speaker: speaker || undefined,
      model: model || undefined,
    });

    return res.status(200).json({
      success: true,
      audioBase64: result.audioBase64,
      language: result.language,
      speaker: result.speaker,
      format: result.format,
    });
  } catch (error) {
    if (error instanceof VoiceGatewayError) {
      return res.status(error.statusCode).json({
        success: false,
        error: error.errorCode,
        message: error.message,
        details: process.env.NODE_ENV === 'development' ? error.details : undefined,
      });
    }

    return res.status(500).json({
      success: false,
      error: 'INTERNAL_VOICE_ERROR',
      message: 'Voice gateway encountered an unexpected internal error.',
    });
  }
});

/**
 * Text Translation Route
 * POST /api/voice/translate
 * Accepts JSON: { input, text, source_language_code, target_language_code, sourceLanguage, targetLanguage, mode, model }
 */
router.post('/translate', async (req, res) => {
  try {
    const {
      input,
      text,
      source_language_code,
      target_language_code,
      sourceLanguage,
      targetLanguage,
      mode,
      model,
    } = req.body || {};

    const rawInput = input || text;
    if (!rawInput || typeof rawInput !== 'string' || !rawInput.trim()) {
      return res.status(400).json({
        success: false,
        error: 'EMPTY_INPUT',
        message: 'No text provided for translation.',
      });
    }

    const cleanInput = rawInput.trim();
    if (cleanInput.length > MAX_TEXT_LENGTH) {
      return res.status(400).json({
        success: false,
        error: 'TEXT_TOO_LONG',
        message: `Text length exceeds the maximum limit of ${MAX_TEXT_LENGTH} characters.`,
      });
    }

    const srcLang = source_language_code || sourceLanguage || 'en-IN';
    const tgtLang = target_language_code || targetLanguage || 'ta-IN';

    const result = await translateTextGateway({
      input: cleanInput,
      sourceLanguageCode: srcLang,
      targetLanguageCode: tgtLang,
      mode,
      model,
    });

    return res.status(200).json({
      success: true,
      translated_text: result.translatedText,
      translatedText: result.translatedText,
      source_language_code: result.sourceLanguage,
      target_language_code: result.targetLanguage,
      provider: result.provider,
      model: result.model,
    });
  } catch (error) {
    if (error instanceof VoiceGatewayError) {
      return res.status(error.statusCode).json({
        success: false,
        error: error.errorCode,
        message: error.message,
        details: process.env.NODE_ENV === 'development' ? error.details : undefined,
      });
    }

    return res.status(500).json({
      success: false,
      error: 'INTERNAL_TRANSLATE_ERROR',
      message: 'Translation gateway encountered an unexpected internal error.',
    });
  }
});

export default router;
