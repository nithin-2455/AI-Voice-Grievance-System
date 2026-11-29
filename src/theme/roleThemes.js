/**
 * @file roleThemes.js
 * @description Centralized Role-Based Visual Theme System for NagarMitra AI.
 * Implements the Phase 3 Modern Dark Palette:
 * Main background: #0B1120
 * Sidebar: #111827
 * Cards / Surfaces: #172033
 * Primary blue: #3B82F6
 * AI violet: #8B5CF6
 * Success green: #10B981
 * Warning amber: #F59E0B
 * Critical red: #EF4444
 * Primary text: #F8FAFC
 * Secondary text: #94A3B8
 */

export const CITIZEN_THEME = {
  id: 'citizen',
  name: 'Citizen Community',
  role: 'citizen',
  primary: '#16805C', // Civic Green
  primaryHover: '#12684A',
  secondary: '#2E9B6F', // Secondary Green
  secondaryHover: '#237C58',
  accent: '#72C89B',
  accentHover: '#5BB787',
  background: '#EFF9F3',
  bgGradient: 'linear-gradient(135deg, #EFF9F3 0%, #E3F4EA 50%, #EDF8F2 100%)',
  surface: '#FFFFFF',
  surfaceCard: '#FFFFFF',
  surfaceSidebar: '#F7FCF9',
  surfaceSoft: '#E6F5ED',
  text: '#123B32',
  textSecondary: '#2C5A4F',
  mutedText: '#4D7A6F',
  border: '#C3E7D3',
  borderLight: '#D9F2E4',
  active: '#16805C',
  activeBg: 'rgba(22, 128, 92, 0.12)',
  focusRing: 'rgba(22, 128, 92, 0.25)',
  badgeBg: 'rgba(22, 128, 92, 0.12)',
  badgeText: '#16805C',
  badgeBorder: 'rgba(22, 128, 92, 0.3)',
  navBg: 'rgba(255, 255, 255, 0.95)',
  navBorder: '#C3E7D3',
};

export const OFFICER_THEME = {
  id: 'officer',
  name: 'Municipal Operations',
  role: 'officer',
  primary: '#173B5F', // Deep Navy
  primaryHover: '#102A43',
  secondary: '#E67E22', // Operations Orange
  secondaryHover: '#D35400',
  accent: '#F5A45B',
  accentHover: '#E67E22',
  background: '#F1F7FA',
  bgGradient: 'linear-gradient(135deg, #F1F7FA 0%, #E4EFF5 50%, #EFF6FA 100%)',
  surface: '#FFFFFF',
  surfaceCard: '#FFFFFF',
  surfaceSidebar: '#F6FAFC',
  surfaceSoft: '#E5EFF5',
  text: '#102A43',
  textSecondary: '#243B53',
  mutedText: '#486581',
  border: '#CADCE8',
  borderLight: '#DFECF3',
  active: '#173B5F',
  activeBg: 'rgba(23, 59, 95, 0.12)',
  focusRing: 'rgba(23, 59, 95, 0.25)',
  badgeBg: 'rgba(230, 126, 34, 0.15)',
  badgeText: '#D35400',
  badgeBorder: 'rgba(230, 126, 34, 0.3)',
  navBg: 'rgba(255, 255, 255, 0.95)',
  navBorder: '#CADCE8',
};

export const ADMIN_THEME = {
  id: 'admin',
  name: 'Governance & Command',
  role: 'admin',
  primary: '#243B6B', // Command Navy
  primaryHover: '#1A2C52',
  secondary: '#6956A8', // Governance Purple
  secondaryHover: '#54428E',
  accent: '#9584D4',
  accentHover: '#7E6DC2',
  background: '#F4F5FA',
  bgGradient: 'linear-gradient(135deg, #F4F5FA 0%, #ECEEF7 50%, #F3F4FB 100%)',
  surface: '#FFFFFF',
  surfaceCard: '#FFFFFF',
  surfaceSidebar: '#F8F9FC',
  surfaceSoft: '#EAEBF5',
  text: '#17233D',
  textSecondary: '#3B4663',
  mutedText: '#5B6685',
  border: '#D3D4E7',
  borderLight: '#E5E6F2',
  active: '#243B6B',
  activeBg: 'rgba(36, 59, 107, 0.12)',
  focusRing: 'rgba(36, 59, 107, 0.25)',
  badgeBg: 'rgba(105, 86, 168, 0.15)',
  badgeText: '#54428E',
  badgeBorder: 'rgba(105, 86, 168, 0.3)',
  navBg: 'rgba(255, 255, 255, 0.95)',
  navBorder: '#D3D4E7',
};

export const DEFAULT_THEME = {
  id: 'default',
  name: 'NagarMitra AI Platform',
  role: 'public',
  primary: '#2E9B5F',
  primaryHover: '#237C4B',
  secondary: '#173B5F',
  secondaryHover: '#102A43',
  accent: '#72C89B',
  accentHover: '#5BB787',
  background: '#F8FAF9',
  bgGradient: 'linear-gradient(135deg, #F8FAF9 0%, #EFF6F2 50%, #F7FAF8 100%)',
  surface: '#FFFFFF',
  surfaceCard: '#FFFFFF',
  surfaceSidebar: '#FFFFFF',
  surfaceSoft: '#EBF5F0',
  text: '#123B32',
  textSecondary: '#2C5A4F',
  mutedText: '#4D7A6F',
  border: '#D3E7DD',
  borderLight: '#E5F2EC',
  active: '#2E9B5F',
  activeBg: 'rgba(46, 155, 95, 0.12)',
  focusRing: 'rgba(46, 155, 95, 0.25)',
  badgeBg: 'rgba(46, 155, 95, 0.12)',
  badgeText: '#237C4B',
  badgeBorder: 'rgba(46, 155, 95, 0.3)',
  navBg: 'rgba(255, 255, 255, 0.95)',
  navBorder: '#D3E7DD',
};

export const roleThemes = {
  citizen: CITIZEN_THEME,
  officer: OFFICER_THEME,
  admin: ADMIN_THEME,
  department_admin: ADMIN_THEME,
  super_admin: ADMIN_THEME,
  default: DEFAULT_THEME,
};

/**
 * Resolve theme configuration for a given role identifier
 * @param {string|null} role - The role string from auth state
 * @returns {object} The complete theme configuration object
 */
export function getThemeForRole(role) {
  if (!role) return DEFAULT_THEME;
  const normalized = String(role).trim().toLowerCase();
  if (normalized === 'citizen') return CITIZEN_THEME;
  if (normalized === 'officer') return OFFICER_THEME;
  if (
    normalized === 'admin' ||
    normalized === 'department_admin' ||
    normalized === 'super_admin'
  ) {
    return ADMIN_THEME;
  }
  return DEFAULT_THEME;
}
