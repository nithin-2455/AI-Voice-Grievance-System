/**
 * @file LanguageContext.jsx
 * @description Centralized Language State Context for NagarMitra AI.
 * Provides currentLanguage, setLanguage, and translation function t()
 * with localStorage persistence across page reloads and route transitions.
 */

import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import {
  SUPPORTED_LANGUAGES,
  SUPPORTED_LANGUAGE_CODES,
  DEFAULT_LANGUAGE,
  LANGUAGE_STORAGE_KEY,
  getTranslation,
} from '../i18n/index.js';

export const LanguageContext = createContext({
  currentLanguage: DEFAULT_LANGUAGE,
  setLanguage: () => {},
  t: (key) => key,
  languages: SUPPORTED_LANGUAGES,
  supportedLanguages: SUPPORTED_LANGUAGES,
});

/**
 * Retrieve persisted language preference from localStorage safely.
 */
function getInitialLanguage() {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const stored = window.localStorage.getItem(LANGUAGE_STORAGE_KEY);
      if (stored && SUPPORTED_LANGUAGE_CODES.includes(stored)) {
        return stored;
      }
    }
  } catch (err) {
    console.warn('Could not read language from localStorage:', err);
  }
  return DEFAULT_LANGUAGE;
}

export const LanguageProvider = ({ children }) => {
  const [currentLanguage, setCurrentLanguageState] = useState(getInitialLanguage);

  /**
   * Set and persist user's chosen language.
   * Does NOT make any network calls or touch Firestore.
   */
  const setLanguage = useCallback((langCode) => {
    if (!langCode || !SUPPORTED_LANGUAGE_CODES.includes(langCode)) {
      console.warn(`Unsupported language code: ${langCode}`);
      return;
    }

    setCurrentLanguageState(langCode);

    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(LANGUAGE_STORAGE_KEY, langCode);
      }
    } catch (err) {
      console.warn('Could not save language to localStorage:', err);
    }
  }, []);

  // Synchronize document language tag for accessibility
  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = currentLanguage;
      // All 4 supported languages (en, ta, kn, hi) are LTR
      document.documentElement.dir = 'ltr';
    }
  }, [currentLanguage]);

  /**
   * Translation helper function.
   * Usage: t('common.save'), t('navigation.home'), t('complaint.submit')
   */
  const t = useCallback(
    (key, params = {}, fallback = null) => {
      return getTranslation(currentLanguage, key, params, fallback);
    },
    [currentLanguage]
  );

  const contextValue = useMemo(
    () => ({
      currentLanguage,
      setLanguage,
      t,
      languages: SUPPORTED_LANGUAGES,
      supportedLanguages: SUPPORTED_LANGUAGES,
    }),
    [currentLanguage, setLanguage, t]
  );

  return (
    <LanguageContext.Provider value={contextValue}>
      {children}
    </LanguageContext.Provider>
  );
};

export const useLanguage = () => {
  const context = useContext(LanguageContext);
  if (!context) {
    throw new Error('useLanguage must be used within a LanguageProvider');
  }
  return context;
};

export default LanguageContext;
