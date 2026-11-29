import React, { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { useTheme } from '../../context/ThemeContext';
import { USER_ROLES } from '../../models/schema.js';
import {
  LogOut,
  LayoutDashboard,
  PlusCircle,
  Compass,
  HardHat,
  Shield,
  Search,
  FileText,
  CheckSquare,
  Clock,
  Sparkles,
  Menu,
  X,
  Sun,
  Moon,
} from 'lucide-react';
import { Button } from './Button';
import { NotificationBell } from './NotificationBell';
import { LanguageSelector } from './LanguageSelector';

export const Navbar = ({ onOpenAuth }) => {
  const { currentUser, role, isAuthenticated, isDepartmentAdmin, isSuperAdmin, logout } = useAuth();
  const { t } = useLanguage();
  const { isDark, toggleDarkMode } = useTheme();
  const navigate = useNavigate();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const openAuth = (mode = 'login', portal = 'citizen', evaluator = false) => {
    setMobileMenuOpen(false);
    const payload = { mode, portal, evaluator };
    if (onOpenAuth) {
      onOpenAuth(payload);
    } else {
      window.dispatchEvent(new CustomEvent('nagarmitra-open-auth', { detail: payload }));
      const params = new URLSearchParams({ auth: mode });
      if (portal && portal !== 'citizen') params.set('portal', portal);
      if (evaluator) params.set('evaluator', '1');
      navigate(`/?${params.toString()}`);
    }
  };

  const handleHomeClick = (e) => {
    if (e) e.preventDefault();
    setMobileMenuOpen(false);
    const homeEl = document.getElementById('home-details');
    if (homeEl) {
      homeEl.scrollIntoView({ behavior: 'smooth' });
    } else {
      navigate('/');
      setTimeout(() => {
        document.getElementById('home-details')?.scrollIntoView({ behavior: 'smooth' });
      }, 100);
    }
  };

  const handleBrandClick = () => {
    setMobileMenuOpen(false);
    if (window.location.pathname === '/') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const isAnyAdmin = isDepartmentAdmin || isSuperAdmin;

  const getNavLinkClass = ({ isActive }) =>
    `nav-item-link flex items-center gap-1.5 px-2.5 xl:px-3 py-1.5 rounded-lg text-xs 2xl:text-sm font-medium whitespace-nowrap flex-shrink-0 transition-all ${
      isActive
        ? 'active font-semibold'
        : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100 font-medium dark:text-[#B0BDD0] dark:hover:text-white dark:hover:bg-[#17243A]'
    }`;

  const publicLinkClass =
    'px-2.5 xl:px-3 py-1.5 rounded-lg text-xs 2xl:text-sm font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 dark:text-[#B0BDD0] dark:hover:text-white dark:hover:bg-[#17243A] whitespace-nowrap flex-shrink-0 transition-all cursor-pointer';

  return (
    <nav className="navbar sticky top-0 z-50 bg-white/95 text-slate-800 border-b border-slate-200 dark:bg-[#111C30]/95 dark:text-[#F1F5F9] dark:border-white/[0.08] backdrop-blur-md transition-colors" role="navigation" aria-label="Main Navigation">
      <div className="container mx-auto px-3 sm:px-6 lg:px-8 min-h-16 py-2 flex items-center justify-between gap-2 sm:gap-3 xl:gap-4">
        {/* Brand Logo */}
        <Link to="/" className="brand-logo flex items-center gap-2 flex-shrink-0 whitespace-nowrap group" onClick={handleBrandClick}>
          <div
            className="brand-icon w-8 h-8 rounded-lg text-white flex items-center justify-center flex-shrink-0 transition-transform duration-200 group-hover:scale-105"
            style={{ background: 'linear-gradient(135deg, var(--color-primary, #2E9B5F), var(--color-secondary, #173B5F))' }}
          >
            <Sparkles size={18} />
          </div>
          <span className="text-base sm:text-lg font-bold tracking-tight text-slate-800 dark:text-[#F1F5F9]">
            NagarMitra <span className="font-extrabold" style={{ color: 'var(--color-primary, #2E9B5F)' }}>AI</span>
          </span>
        </Link>

        {/* Desktop & Responsive Navigation Links */}
        <ul className={`nav-links ${mobileMenuOpen ? 'flex flex-col items-stretch absolute top-full left-0 right-0 bg-white border-b border-slate-200 dark:bg-[#111C30] dark:border-white/[0.08] p-4 space-y-1.5 shadow-xl z-50 max-h-[calc(100vh-4rem)] overflow-y-auto' : 'hidden xl:flex xl:flex-wrap items-center justify-center gap-1 2xl:gap-1.5 flex-1 min-w-0'}`}>
          {/* Public Visitors */}
          {!isAuthenticated ? (
            <>
              <li>
                <button
                  type="button"
                  className={publicLinkClass}
                  onClick={handleHomeClick}
                >
                  {t('navigation.home', {}, 'Home')}
                </button>
              </li>
              <li>
                <button
                  type="button"
                  className={publicLinkClass}
                  onClick={() => openAuth('login', 'citizen', false)}
                >
                  {t('common.login', {}, 'Sign In')}
                </button>
              </li>
              <li>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => openAuth('register', 'citizen', false)}
                >
                  {t('common.register', {}, 'Register')}
                </Button>
              </li>
              <li>
                <Button
                  variant="outline"
                  size="sm"
                  icon={HardHat}
                  onClick={() => openAuth('login', 'officer', false)}
                  aria-label="Officer & Admin Login"
                >
                  {t('navigation.staffLogin', {}, 'Officer / Admin')}
                </Button>
              </li>
            </>
          ) : (
            /* Authenticated Users */
            <>
              <li>
                <NavLink
                  to="/"
                  className={getNavLinkClass}
                  onClick={() => setMobileMenuOpen(false)}
                  end
                >
                  {t('navigation.home', {}, 'Home')}
                </NavLink>
              </li>

              {/* Citizen Navigation */}
              {role === USER_ROLES.CITIZEN && (
                <>
                  <li>
                    <NavLink
                      to="/citizen"
                      className={getNavLinkClass}
                      onClick={() => setMobileMenuOpen(false)}
                      end
                    >
                      <LayoutDashboard size={15} />
                      {t('common.dashboard', {}, 'Dashboard')}
                    </NavLink>
                  </li>
                  <li>
                    <NavLink
                      to="/citizen/report"
                      className={getNavLinkClass}
                      onClick={() => setMobileMenuOpen(false)}
                    >
                      <PlusCircle size={15} />
                      {t('navigation.reportIssue', {}, 'Report Issue')}
                    </NavLink>
                  </li>
                  <li>
                    <NavLink
                      to="/citizen/my-grievances"
                      className={getNavLinkClass}
                      onClick={() => setMobileMenuOpen(false)}
                    >
                      <FileText size={15} />
                      {t('navigation.mySubmissions', {}, 'My Submissions')}
                    </NavLink>
                  </li>
                  <li>
                    <NavLink
                      to="/feed"
                      className={getNavLinkClass}
                      onClick={() => setMobileMenuOpen(false)}
                    >
                      <Compass size={15} />
                      {t('navigation.communityFeed', {}, 'Community Feed')}
                    </NavLink>
                  </li>
                  <li>
                    <NavLink
                      to="/track"
                      className={getNavLinkClass}
                      onClick={() => setMobileMenuOpen(false)}
                    >
                      <Search size={15} />
                      {t('navigation.track', {}, 'Track')}
                    </NavLink>
                  </li>
                </>
              )}

              {/* Officer Navigation */}
              {role === USER_ROLES.OFFICER && (
                <>
                  <li>
                    <NavLink
                      to="/officer"
                      className={getNavLinkClass}
                      onClick={() => setMobileMenuOpen(false)}
                      end
                    >
                      <HardHat size={15} />
                      {t('navigation.workstation', {}, 'Workstation')}
                    </NavLink>
                  </li>
                  <li>
                    <NavLink
                      to="/officer/inbox"
                      className={getNavLinkClass}
                      onClick={() => setMobileMenuOpen(false)}
                    >
                      {t('navigation.assignedInbox', {}, 'Assigned Inbox')}
                    </NavLink>
                  </li>
                  <li>
                    <NavLink
                      to="/feed"
                      className={getNavLinkClass}
                      onClick={() => setMobileMenuOpen(false)}
                    >
                      <Compass size={15} />
                      {t('navigation.communityFeed', {}, 'Community Feed')}
                    </NavLink>
                  </li>
                  <li>
                    <NavLink
                      to="/track"
                      className={getNavLinkClass}
                      onClick={() => setMobileMenuOpen(false)}
                    >
                      <Search size={15} />
                      {t('navigation.track', {}, 'Track')}
                    </NavLink>
                  </li>
                </>
              )}

              {/* Admin Navigation */}
              {isAnyAdmin && (
                <>
                  <li>
                    <NavLink
                      to="/admin"
                      className={getNavLinkClass}
                      onClick={() => setMobileMenuOpen(false)}
                      end
                    >
                      <Shield size={15} />
                      {isDepartmentAdmin
                        ? `${currentUser?.departmentId ? currentUser.departmentId.toUpperCase() : ''} Admin`
                        : t('navigation.commandCenter', {}, 'Command Center')}
                    </NavLink>
                  </li>
                  <li>
                    <NavLink
                      to="/admin/verifications"
                      className={getNavLinkClass}
                      onClick={() => setMobileMenuOpen(false)}
                    >
                      <CheckSquare size={15} />
                      {t('navigation.verifications', {}, 'Verifications')}
                    </NavLink>
                  </li>
                  <li>
                    <NavLink
                      to="/admin/sla-approvals"
                      className={getNavLinkClass}
                      onClick={() => setMobileMenuOpen(false)}
                    >
                      <Clock size={15} />
                      {t('navigation.slaApprovals', {}, 'SLA Approvals')}
                    </NavLink>
                  </li>
                  <li>
                    <NavLink
                      to="/feed"
                      className={getNavLinkClass}
                      onClick={() => setMobileMenuOpen(false)}
                    >
                      <Compass size={15} />
                      {t('navigation.communityFeed', {}, 'Community Feed')}
                    </NavLink>
                  </li>
                  <li>
                    <NavLink
                      to="/track"
                      className={getNavLinkClass}
                      onClick={() => setMobileMenuOpen(false)}
                    >
                      <Search size={15} />
                      {t('navigation.track', {}, 'Track')}
                    </NavLink>
                  </li>
                </>
              )}
              {/* Mobile / Tablet Profile & Logout inside collapsed menu */}
              {mobileMenuOpen && currentUser && (
                <li className="xl:hidden pt-3 mt-2 border-t border-slate-200 dark:border-white/[0.08] flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-800 dark:text-[#F1F5F9] truncate">
                      {currentUser.displayName || 'User'}
                    </div>
                    <div className="text-[10px] font-mono uppercase tracking-wider text-blue-600 dark:text-blue-400 font-bold truncate">
                      {isDepartmentAdmin
                        ? `${currentUser.departmentId} Admin`
                        : isSuperAdmin
                        ? 'Super Admin'
                        : currentUser.role}
                    </div>
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      handleLogout();
                    }}
                    icon={LogOut}
                    className="sm:hidden flex-shrink-0 whitespace-nowrap"
                  >
                    {t('common.logout', {}, 'Logout')}
                  </Button>
                </li>
              )}
            </>
          )}
        </ul>

        {/* Right Actions: Language Selector, Theme Toggle, Profile / Logout, Mobile Toggle */}
        <div className="nav-actions flex items-center gap-1.5 sm:gap-2.5 flex-shrink-0 min-w-0">
          <LanguageSelector id="header-language-selector" />

          {/* Theme Toggle Button */}
          <button
            type="button"
            onClick={toggleDarkMode}
            className="w-8 h-8 flex-shrink-0 rounded-lg bg-slate-100 border border-slate-200 text-slate-700 hover:bg-slate-200 dark:bg-[#17243A] dark:border-white/[0.08] dark:text-[#B0BDD0] dark:hover:text-white flex items-center justify-center transition-colors cursor-pointer"
            aria-label="Toggle dark mode"
            title={isDark ? 'Switch to Light Theme' : 'Switch to Dark Theme'}
          >
            {isDark ? <Sun size={15} className="text-amber-400" /> : <Moon size={15} className="text-blue-500" />}
          </button>

          {isAuthenticated && currentUser && (
            <div className="flex items-center gap-1.5 sm:gap-2.5 flex-shrink-0 min-w-0">
              <div className="flex-shrink-0">
                <NotificationBell />
              </div>
              <div
                className="user-profile-summary hidden lg:flex flex-col text-right max-w-[140px] 2xl:max-w-[180px] min-w-0"
                title={currentUser.displayName || 'User'}
              >
                <span className="user-profile-name text-xs font-semibold text-slate-800 dark:text-[#F1F5F9] truncate">
                  {currentUser.displayName || 'User'}
                </span>
                <span className="user-profile-role text-[10px] font-mono uppercase tracking-wider text-blue-600 dark:text-blue-400 font-bold truncate">
                  {isDepartmentAdmin
                    ? `${currentUser.departmentId} Admin`
                    : isSuperAdmin
                    ? 'Super Admin'
                    : currentUser.role}
                </span>
              </div>
              <Button
                variant="secondary"
                size="sm"
                onClick={handleLogout}
                icon={LogOut}
                className="hidden sm:inline-flex flex-shrink-0 whitespace-nowrap"
              >
                {t('common.logout', {}, 'Logout')}
              </Button>
            </div>
          )}

          {/* Mobile / Tablet Menu Hamburger */}
          <button
            type="button"
            className="xl:hidden flex-shrink-0 w-8 h-8 rounded-lg bg-slate-100 border border-slate-200 text-slate-700 dark:bg-[#17243A] dark:border-white/[0.08] dark:text-slate-200 flex items-center justify-center cursor-pointer"
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            aria-label="Toggle navigation menu"
          >
            {mobileMenuOpen ? <X size={18} /> : <Menu size={18} />}
          </button>
        </div>
      </div>
    </nav>
  );
};

export default Navbar;
