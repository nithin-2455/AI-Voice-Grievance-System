import React from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { useLanguage } from '../../context/LanguageContext';

export const DashboardLayout = ({ title, navItems = [] }) => {
  const { t } = useLanguage();

  return (
    <div className="dashboard-container min-h-[calc(100vh-68px)] flex flex-col md:flex-row bg-slate-100 dark:bg-[#0B1220]">
      {/* Sidebar */}
      <aside className="dashboard-sidebar w-full md:w-64 bg-white border-b md:border-b-0 md:border-r border-slate-200 dark:bg-[#111C30] dark:border-white/[0.08] p-4 flex-shrink-0 transition-colors">
        <div className="mb-6 px-3 py-2 border-b border-slate-200 dark:border-white/[0.06]">
          <h3 className="text-base font-bold text-slate-800 dark:text-[#F1F5F9] tracking-tight">{title}</h3>
          <span className="text-xs text-slate-500 dark:text-[#94A3B8] font-medium">
            {t('navigation.controlNav', {}, 'Control Navigation')}
          </span>
        </div>
        <nav className="dashboard-nav space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const displayLabel = item.labelKey ? t(item.labelKey, {}, item.label) : item.label;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `dashboard-nav-item ${isActive ? 'active' : ''}`
                }
              >
                {Icon && <Icon size={18} className="flex-shrink-0" />}
                <span className="truncate">{displayLabel}</span>
              </NavLink>
            );
          })}
        </nav>
      </aside>

      {/* Main Content Area */}
      <main className="dashboard-content flex-1 p-4 md:p-8 overflow-y-auto bg-slate-50 dark:bg-[#0B1220]">
        <Outlet />
      </main>
    </div>
  );
};

export default DashboardLayout;
