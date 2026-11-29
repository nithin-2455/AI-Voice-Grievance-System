/**
 * @file config.js
 * @description Centralized server configuration loaded from environment variables.
 * Maintains strict separation between server-side secrets and frontend environment variables.
 */

import fs from 'fs';

// Load local .env into process.env if available (native in Node.js 20+), except in test mode
try {
  if (
    process.env.NODE_ENV !== 'test' &&
    typeof process.loadEnvFile === 'function'
  ) {
    process.loadEnvFile();
  }
} catch (_) {
  // Ignore when .env does not exist or in container environments
}

export const config = {
  port: parseInt(process.env.PORT || '5000', 10),
  nodeEnv: process.env.NODE_ENV || 'development',
  corsOrigin: process.env.CORS_ORIGIN || (process.env.NODE_ENV === 'production' ? '' : '*'),
  corsAllowedOrigins: (process.env.CORS_ORIGIN || (process.env.NODE_ENV === 'production' ? '' : '*'))
    .split(',')
    .map(s => s.trim())
    .filter(Boolean),

  // Upstream Python AI/ML microservice configuration
  mlService: {
    baseUrl: process.env.PYTHON_ML_URL || 'http://127.0.0.1:8000',
    timeoutMs: parseInt(process.env.ML_TIMEOUT_MS || '5000', 10)
  },

  // Sarvam AI Voice Gateway credentials (SERVER-ONLY - never exposed to browser)
  sarvam: {
    apiKey: process.env.SARVAM_API_KEY || process.env.VITE_SARVAM_API_KEY || null,
    sttEndpoint: process.env.SARVAM_STT_URL || 'https://api.sarvam.ai/speech-to-text',
    ttsEndpoint: process.env.SARVAM_TTS_URL || 'https://api.sarvam.ai/text-to-speech',
    translateEndpoint: process.env.SARVAM_TRANSLATE_URL || 'https://api.sarvam.ai/translate',
    timeoutMs: parseInt(process.env.SARVAM_TIMEOUT_MS || '30000', 10),
  },

  // Firebase Admin SDK credentials (SERVER-ONLY - never exposed to browser)
  firebase: {
    projectId: process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID || 'nagarmitra-ai-233fa',
    clientEmail: process.env.FIREBASE_CLIENT_EMAIL || null,
    // Support escaped newlines in private keys
    privateKey: process.env.FIREBASE_PRIVATE_KEY 
      ? process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n')
      : null,
    credentialsPath: process.env.FIREBASE_SERVICE_ACCOUNT_KEY_PATH
      || process.env.GOOGLE_APPLICATION_CREDENTIALS
      || (fs.existsSync('./credentials/serviceAccountKey.json') ? './credentials/serviceAccountKey.json' : null)
  },

  // Evidence storage provider ('cloudinary' | 'local'; auto-detects Cloudinary when configured)
  evidenceStorage: {
    provider: (process.env.EVIDENCE_STORAGE_PROVIDER || '').trim().toLowerCase() || null,
    cloudinary: {
      cloudName: (process.env.CLOUDINARY_CLOUD_NAME || '').trim() || null,
      apiKey: (process.env.CLOUDINARY_API_KEY || '').trim() || null,
      apiSecret: (process.env.CLOUDINARY_API_SECRET || '').trim() || null,
      folder: (process.env.CLOUDINARY_FOLDER || 'nagarmitra/evidence').trim(),
    },
  },
};

export default config;
