/**
 * @file firebaseConfig.js
 * @description Firebase app initialization with graceful fallback for local development.
 */
import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';
import { getStorage } from 'firebase/storage';

const getEnv = (key, fallback) => {
  if (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env[key]) {
    return import.meta.env[key];
  }
  if (typeof process !== 'undefined' && process.env && process.env[key]) {
    return process.env[key];
  }
  return fallback;
};

const firebaseConfig = {
  apiKey: getEnv('VITE_FIREBASE_API_KEY', ''),
  authDomain: getEnv('VITE_FIREBASE_AUTH_DOMAIN', 'nagarmitra-ai-233fa.firebaseapp.com'),
  projectId: getEnv('VITE_FIREBASE_PROJECT_ID', 'nagarmitra-ai-233fa'),
  storageBucket: getEnv('VITE_FIREBASE_STORAGE_BUCKET', 'nagarmitra-ai-233fa.firebasestorage.app'),
  messagingSenderId: getEnv('VITE_FIREBASE_MESSAGING_SENDER_ID', ''),
  appId: getEnv('VITE_FIREBASE_APP_ID', ''),
};

// Check if Firebase is configured with real credentials
export const isFirebaseConfigured = () => {
  const apiKey = getEnv('VITE_FIREBASE_API_KEY', '');
  return Boolean(apiKey && apiKey !== 'mock_api_key' && apiKey !== 'your_api_key_here');
};

let app;
let auth;
let db;
let storage;

try {
  app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();
  auth = getAuth(app);
  db = getFirestore(app);
  storage = getStorage(app);
} catch (error) {
  console.warn('Firebase initialization notice (running in prototype mode):', error.message);
}

export { app, auth, db, storage };
