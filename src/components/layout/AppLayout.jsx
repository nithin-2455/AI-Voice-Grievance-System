import React from 'react';
import { Outlet } from 'react-router-dom';
import { Navbar } from '../common/Navbar';
import { Footer } from '../common/Footer';
import { useTheme } from '../../context/ThemeContext';

export const AppLayout = () => {
  const { themeId, isDark } = useTheme();
  return (
    <div
      className={`app-shell min-h-screen bg-slate-50 text-slate-900 dark:bg-[#0B1220] dark:text-[#F1F5F9] flex flex-col ${isDark ? 'dark' : ''}`}
      data-theme={themeId}
      data-theme-mode={isDark ? 'dark' : 'light'}
    >
      <Navbar />
      <main className="main-content flex-1 flex flex-col">
        <Outlet />
      </main>
      <Footer />
    </div>
  );
};

export default AppLayout;
