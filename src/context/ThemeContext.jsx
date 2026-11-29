/**
 * @file ThemeContext.jsx
 * @description Role-Based and Dark Mode Theme Context for NagarMitra AI.
 * Automatically synchronizes visual theme with authenticated user's role and
 * provides a dark-mode first design system conforming to the Phase 3 palette.
 */
import React, { createContext, useContext, useEffect, useState, useMemo } from 'react';
import { useAuth } from './AuthContext';
import { getThemeForRole, DEFAULT_THEME } from '../theme/roleThemes.js';

const ThemeContext = createContext({
  theme: DEFAULT_THEME,
  themeId: 'default',
  isDark: true,
  toggleDarkMode: () => {},
});

export const ThemeProvider = ({ children }) => {
  const { role, isAuthenticated } = useAuth();

  const [isDark, setIsDark] = useState(() => {
    try {
      const saved = localStorage.getItem('nm_theme_mode');
      return saved !== null ? saved === 'dark' : true; // Default to modern dark mode
    } catch {
      return true;
    }
  });

  const toggleDarkMode = () => {
    setIsDark(prev => {
      const next = !prev;
      try {
        localStorage.setItem('nm_theme_mode', next ? 'dark' : 'light');
      } catch (err) {
        console.warn('Could not save theme mode:', err);
      }
      return next;
    });
  };

  const theme = useMemo(() => {
    if (!isAuthenticated || !role) {
      return DEFAULT_THEME;
    }
    return getThemeForRole(role);
  }, [role, isAuthenticated]);

  useEffect(() => {
    const themeId = theme.id;
    const root = document.documentElement;

    root.setAttribute('data-theme', themeId);
    root.setAttribute('data-theme-mode', isDark ? 'dark' : 'light');

    if (isDark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [theme.id, isDark]);

  return (
    <ThemeContext.Provider value={{ theme, themeId: theme.id, isDark, toggleDarkMode }}>
      {children}
    </ThemeContext.Provider>
  );
};

export const useTheme = () => useContext(ThemeContext);
