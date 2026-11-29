/**
 * @file LanguageSelector.jsx
 * @description Accessible, responsive Language Selector dropdown for NagarMitra AI.
 * Displays supported languages: English, தமிழ், ಕನ್ನಡ, हिन्दी.
 */

import React from 'react';
import { Globe } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';

export const LanguageSelector = ({ id = 'nagarmitra-language-selector', className = '', compact = false }) => {
  const { currentLanguage, setLanguage, supportedLanguages, t } = useLanguage();

  const handleChange = (e) => {
    setLanguage(e.target.value);
  };

  return (
    <div
      className={`language-selector-wrapper ${compact ? 'compact' : ''} ${className}`}
      title={t('common.selectLanguage', {}, 'Select Language')}
    >
      <Globe size={15} className="language-selector-icon" aria-hidden="true" />
      <select
        id={id}
        value={currentLanguage}
        onChange={handleChange}
        className="language-selector-select"
        aria-label={t('common.selectLanguage', {}, 'Select Language')}
      >
        {supportedLanguages.map((lang) => (
          <option key={lang.code} value={lang.code}>
            {lang.nativeName}
          </option>
        ))}
      </select>
    </div>
  );
};

export default LanguageSelector;
