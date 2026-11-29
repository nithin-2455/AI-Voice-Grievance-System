import React, { useState, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { USER_ROLES } from '../../models/schema.js';
import { Button } from '../common/Button';
import {
  Shield,
  UserCheck,
  HardHat,
  LogIn,
  UserPlus,
  AlertCircle,
  X,
  Sparkles,
} from 'lucide-react';

const HACKATHON_CITIZEN_ACCOUNT = {
  label: 'Hackathon Citizen',
  email: 'hackathon.citizen@civicpulse.org',
  password: 'HackCitizen@2026!',
};

const HACKATHON_OFFICER_ACCOUNTS = [
  { label: 'Roads & Infrastructure Officer', email: 'hackathon.officer.roads@civicpulse.org', password: 'HackRoadsOff@2026!' },
  { label: 'Drainage & Sewerage Officer', email: 'hackathon.officer.drainage@civicpulse.org', password: 'HackDrainOff@2026!' },
  { label: 'Sanitation & Solid Waste Officer', email: 'hackathon.officer.sanitation@civicpulse.org', password: 'HackSanitOff@2026!' },
  { label: 'Water Supply & Quality Officer', email: 'hackathon.officer.water@civicpulse.org', password: 'HackWaterOff@2026!' },
  { label: 'Electricity & Streetlights Officer', email: 'hackathon.officer.electricity@civicpulse.org', password: 'HackElecOff@2026!' },
  { label: 'Public Works & Infrastructure Officer', email: 'hackathon.officer.works@civicpulse.org', password: 'HackWorksOff@2026!' },
  { label: 'General Municipal Operations Officer', email: 'hackathon.officer.general@civicpulse.org', password: 'HackGenOff@2026!' },
];

const HACKATHON_ADMIN_ACCOUNTS = [
  { label: 'Super Admin (Municipality-Wide)', email: 'hackathon.superadmin@civicpulse.org', password: 'HackSuperAdm@2026!' },
  { label: 'Roads & Infrastructure Admin', email: 'hackathon.admin.roads@civicpulse.org', password: 'HackRoadsAdm@2026!' },
  { label: 'Drainage & Sewerage Admin', email: 'hackathon.admin.drainage@civicpulse.org', password: 'HackDrainAdm@2026!' },
  { label: 'Sanitation & Solid Waste Admin', email: 'hackathon.admin.sanitation@civicpulse.org', password: 'HackSanitAdm@2026!' },
  { label: 'Water Supply & Quality Admin', email: 'hackathon.admin.water@civicpulse.org', password: 'HackWaterAdm@2026!' },
  { label: 'Electricity & Streetlights Admin', email: 'hackathon.admin.electricity@civicpulse.org', password: 'HackElecAdm@2026!' },
  { label: 'Public Works & Infrastructure Admin', email: 'hackathon.admin.works@civicpulse.org', password: 'HackWorksAdm@2026!' },
  { label: 'General Municipal Operations Admin', email: 'hackathon.admin.general@civicpulse.org', password: 'HackGenAdm@2026!' },
];

export const AuthModal = ({
  isOpen = false,
  initialMode = 'login', // 'login' | 'register' | 'reset'
  initialPortal = 'citizen', // 'citizen' | 'officer' | 'admin'
  isEvaluatorAccess = false,
  selectedDepartment = null,
  requireSuperAdmin = false,
  onClose,
}) => {
  const { login, register, resetPassword, loading, authError, setAuthError } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [mode, setMode] = useState(initialMode); // 'login' | 'register' | 'reset'
  const [selectedPortal, setSelectedPortal] = useState(initialPortal || 'citizen'); // 'citizen' | 'officer' | 'admin'

  // Form state
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [localError, setLocalError] = useState('');
  const [resetMessage, setResetMessage] = useState('');
  const [resetLoading, setResetLoading] = useState(false);

  // Target destination if redirected from a protected route
  const from = location.state?.from?.pathname;

  useEffect(() => {
    setMode(initialMode);
    if (initialPortal) {
      setSelectedPortal(initialPortal);
    }
    setLocalError('');
    setResetMessage('');
  }, [initialMode, initialPortal, isOpen]);

  // Handle ESC key to close modal
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (onClose) onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const getPortalDetails = () => {
    switch (selectedPortal) {
      case 'officer':
        return {
          title: 'Officer Workstation',
          description: 'Authorized access for Municipal Field Officers and Department Engineers.',
          buttonLabel: 'Sign In to Officer Workstation',
          icon: HardHat,
          targetPath: '/officer',
          placeholder: 'officer.department@civicpulse.org',
        };
      case 'admin':
        return {
          title: 'Admin Command Center',
          description: 'Supervisory access for Municipal Administration, Department Heads & Auditors.',
          buttonLabel: 'Sign In to Admin Command Center',
          icon: Shield,
          targetPath: '/admin',
          placeholder: 'admin@civicpulse.org',
        };
      case 'citizen':
      default:
        return {
          title: 'Citizen Portal',
          description: 'Sign in to file grievances, support community issues, and track resolutions.',
          buttonLabel: 'Sign In to Citizen Portal',
          icon: UserCheck,
          targetPath: '/citizen',
          placeholder: 'citizen@email.com',
        };
    }
  };

  const currentPortal = getPortalDetails();
  const PortalIcon = currentPortal.icon;

  const handleLoginSubmit = async (e) => {
    e.preventDefault();
    setLocalError('');
    if (setAuthError) setAuthError(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setLocalError('Please enter both your email address and password.');
      return;
    }

    try {
      const isSuperAdminEmail =
        requireSuperAdmin ||
        trimmedEmail.toLowerCase() === 'hackathon.superadmin@civicpulse.org' ||
        trimmedEmail.toLowerCase() === 'superadmin@civicpulse.org' ||
        trimmedEmail.toLowerCase() === 'admin@civicpulse.org';
      const portalContext = isSuperAdminEmail && selectedPortal === 'admin' ? 'super_admin' : selectedPortal;
      const user = await login(trimmedEmail, password, portalContext, selectedDepartment?.id || null);
      if (onClose) onClose();

      // Resolve role-based default dashboard path
      let roleTargetPath = '/citizen';
      if (user?.role === USER_ROLES.SUPER_ADMIN || user?.role === USER_ROLES.DEPARTMENT_ADMIN) {
        roleTargetPath = '/admin';
      } else if (user?.role === USER_ROLES.OFFICER) {
        roleTargetPath = '/officer';
      }

      // Check if `from` destination was an auth route or root
      const isAuthOrRoot = !from || from === '/' || from === '/login' || from === '/register';
      const destination = isAuthOrRoot ? roleTargetPath : from;
      navigate(destination, { replace: true });
    } catch (err) {
      setLocalError(err.message || 'Authentication failed. Please verify your credentials.');
    }
  };

  const handleRegisterSubmit = async (e) => {
    e.preventDefault();
    setLocalError('');
    if (setAuthError) setAuthError(null);

    const trimmedName = name.trim();
    const trimmedEmail = email.trim().toLowerCase();

    if (!trimmedName || !trimmedEmail || !password || !confirmPassword) {
      setLocalError('Please fill in all required fields.');
      return;
    }

    if (password.length < 6) {
      setLocalError('Password must be at least 6 characters in length.');
      return;
    }

    if (password !== confirmPassword) {
      setLocalError('Passwords do not match. Please re-enter.');
      return;
    }

    try {
      await register(trimmedEmail, password, trimmedName);
      if (onClose) onClose();
      navigate('/citizen', { replace: true });
    } catch (err) {
      setLocalError(err.message || 'Registration failed. Please try again.');
    }
  };

  const handleResetSubmit = async (e) => {
    e.preventDefault();
    setLocalError('');
    setResetMessage('');
    if (setAuthError) setAuthError(null);

    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setLocalError('Please enter your registered email address.');
      return;
    }

    setResetLoading(true);
    try {
      const result = await resetPassword(trimmedEmail);
      setResetMessage(result?.message || `Password reset request processed for ${trimmedEmail}.`);
    } catch (err) {
      setLocalError(err.message || 'Unable to process password reset request.');
    } finally {
      setResetLoading(false);
    }
  };

  const handleBackdropClick = (e) => {
    if (e.target === e.currentTarget && onClose) {
      onClose();
    }
  };

  return (
    <div
      className="auth-modal-backdrop"
      onClick={handleBackdropClick}
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div className="auth-modal-card" data-portal-theme={mode === 'register' ? 'citizen' : selectedPortal}>
        {/* Close Button */}
        <button
          type="button"
          className="auth-modal-close"
          onClick={onClose}
          aria-label="Close dialog"
        >
          <X size={18} />
        </button>

        {/* Brand Header */}
        <div style={{ textAlign: 'center', marginBottom: '1.5rem' }}>
          <div className="auth-modal-badge">
            <Sparkles size={13} />{' '}
            {mode === 'register'
              ? 'Citizen Registration'
              : requireSuperAdmin
              ? 'Super Admin Authentication'
              : selectedPortal === 'officer'
              ? 'Officer Workstation Portal'
              : selectedPortal === 'admin'
              ? 'Admin Command Center'
              : 'Citizen Public Portal'}
          </div>

          {mode === 'login' && selectedDepartment && (selectedPortal === 'officer' || selectedPortal === 'admin') && !requireSuperAdmin && (
            <div
              style={{
                marginTop: '0.65rem',
                display: 'inline-block',
                padding: '0.3rem 0.75rem',
                borderRadius: 'var(--radius-full, 9999px)',
                background: 'var(--primary-50, #ecfdf5)',
                border: '1px solid var(--primary-200, #a7f3d0)',
                color: 'var(--primary-800, #065f46)',
                fontSize: '0.775rem',
                fontWeight: 700,
              }}
            >
              Department: {selectedDepartment.name}
            </div>
          )}

          <h1 id="auth-modal-title" style={{ fontSize: '1.5rem', color: 'var(--navy-deep)', marginBottom: '0.35rem' }}>
            {mode === 'login'
              ? 'Welcome Back'
              : mode === 'reset'
              ? 'Reset Your Password'
              : 'Create your NagarMitra AI Account'}
          </h1>
          <p style={{ color: 'var(--slate-500)', fontSize: '0.875rem' }}>
            {mode === 'login'
              ? 'Sign in to continue to NagarMitra AI'
              : mode === 'reset'
              ? 'Enter your email address to receive password reset instructions.'
              : 'Register to report civic grievances and track municipal resolutions.'}
          </p>
        </div>

        {/* Portal Tabs Selector (only on Sign In) */}
        {mode === 'login' && (
          <div className="portal-tabs-container">
            <button
              type="button"
              className={`portal-tab-btn portal-tab-citizen ${selectedPortal === 'citizen' ? 'active' : ''}`}
              onClick={() => {
                setSelectedPortal('citizen');
                setLocalError('');
              }}
            >
              <UserCheck size={15} />
              <span>Citizen</span>
            </button>

            <button
              type="button"
              className={`portal-tab-btn portal-tab-officer ${selectedPortal === 'officer' ? 'active' : ''}`}
              onClick={() => {
                setSelectedPortal('officer');
                setLocalError('');
              }}
            >
              <HardHat size={15} />
              <span>Officer</span>
            </button>

            <button
              type="button"
              className={`portal-tab-btn portal-tab-admin ${selectedPortal === 'admin' ? 'active' : ''}`}
              onClick={() => {
                setSelectedPortal('admin');
                setLocalError('');
              }}
            >
              <Shield size={15} />
              <span>Admin</span>
            </button>
          </div>
        )}

        {/* Citizen Role Clarification (only on Register) */}
        {mode === 'register' && (
          <div
            style={{
              padding: '0.65rem 0.85rem',
              background: 'var(--primary-50)',
              border: '1px solid var(--primary-200)',
              borderRadius: 'var(--radius-md)',
              color: 'var(--primary-800)',
              fontSize: '0.775rem',
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
              marginBottom: '1.25rem',
            }}
          >
            <Shield size={16} style={{ flexShrink: 0, color: 'var(--green-primary)' }} />
            <span>
              Public registrations are assigned the <strong>Citizen</strong> role. Department Officer and Admin accounts are provisioned exclusively through authorized administrative processes.
            </span>
          </div>
        )}

        {/* Error Notification Banner */}
        {(localError || authError) && (
          <div
            style={{
              padding: '0.75rem 1rem',
              background: 'var(--danger-bg)',
              border: '1px solid var(--danger-border)',
              borderRadius: 'var(--radius-md)',
              color: 'var(--danger-text)',
              fontSize: '0.85rem',
              display: 'flex',
              alignItems: 'flex-start',
              gap: '0.5rem',
              marginBottom: '1.25rem',
            }}
          >
            <AlertCircle size={18} style={{ flexShrink: 0, marginTop: '2px' }} />
            <span>{localError || authError}</span>
          </div>
        )}

        {/* FORM: Sign In */}
        {mode === 'login' ? (
          <form onSubmit={handleLoginSubmit}>
            {/* Paired Hackathon Quick-Select Dropdowns for Officer & Admin only (Citizen unchanged) */}
            {(selectedPortal === 'officer' || selectedPortal === 'admin') && (() => {
              const accountOptions = selectedPortal === 'officer' ? HACKATHON_OFFICER_ACCOUNTS : HACKATHON_ADMIN_ACCOUNTS;
              const selectEmailId = selectedPortal === 'officer' ? 'officer-hackathon-email-select' : 'admin-hackathon-email-select';
              const selectPwdId = selectedPortal === 'officer' ? 'officer-hackathon-password-select' : 'admin-hackathon-password-select';
              return (
                <div
                  style={{
                    padding: '0.75rem',
                    marginBottom: '1rem',
                    borderRadius: 'var(--radius-md)',
                    background: 'var(--primary-50, #f0fdf4)',
                    border: '1px solid var(--primary-200, #bbf7d0)',
                  }}
                >
                  <div style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--primary-800, #166534)', marginBottom: '0.5rem', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                    Hackathon {selectedPortal === 'officer' ? 'Department Officer' : 'Admin'} Quick Select
                  </div>
                  <div className="form-group" style={{ marginBottom: '0.5rem' }}>
                    <label htmlFor={selectEmailId} className="form-label" style={{ fontSize: '0.8rem' }}>
                      {selectedPortal === 'officer' ? 'Department Email' : 'Admin Email'}
                    </label>
                    <select
                      id={selectEmailId}
                      value={accountOptions.some((a) => a.email === email) ? email : ''}
                      onChange={(e) => {
                        const chosen = accountOptions.find((a) => a.email === e.target.value);
                        if (chosen) {
                          setEmail(chosen.email);
                          setPassword(chosen.password);
                          setLocalError('');
                        }
                      }}
                      className="form-input"
                      disabled={loading}
                    >
                      <option value="">-- Select {selectedPortal === 'officer' ? 'Department Officer' : 'Admin'} Account --</option>
                      {accountOptions.map((acc) => (
                        <option key={acc.email} value={acc.email}>
                          {acc.label} ({acc.email})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label htmlFor={selectPwdId} className="form-label" style={{ fontSize: '0.8rem' }}>
                      Corresponding Password
                    </label>
                    <select
                      id={selectPwdId}
                      value={accountOptions.some((a) => a.password === password) ? password : ''}
                      onChange={(e) => {
                        const chosen = accountOptions.find((a) => a.password === e.target.value);
                        if (chosen) {
                          setPassword(chosen.password);
                          if (!email) setEmail(chosen.email);
                          setLocalError('');
                        }
                      }}
                      className="form-input"
                      disabled={loading}
                    >
                      <option value="">-- Auto-selected with account --</option>
                      {accountOptions.map((acc) => (
                        <option key={acc.email} value={acc.password}>
                          {acc.label} — {acc.password}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              );
            })()}

            <div className="form-group">
              <label className="form-label">Email Address</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => {
                  const val = e.target.value;
                  setEmail(val);
                  setLocalError('');
                  const lower = val.trim().toLowerCase();
                  if (lower.startsWith('admin.') || lower.startsWith('superadmin@') || lower.startsWith('admin@')) {
                    setSelectedPortal('admin');
                  } else if (lower.startsWith('officer.')) {
                    setSelectedPortal('officer');
                  }
                }}
                placeholder={currentPortal.placeholder}
                className="form-input"
                disabled={loading}
                autoFocus
              />
            </div>

            <div className="form-group">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <label className="form-label" style={{ marginBottom: '0.25rem' }}>Password</label>
                <button
                  type="button"
                  onClick={() => {
                    setMode('reset');
                    setLocalError('');
                    setResetMessage('');
                  }}
                  className="auth-modal-link"
                  style={{ fontSize: '0.78rem', marginBottom: '0.25rem' }}
                >
                  Forgot password?
                </button>
              </div>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  setLocalError('');
                }}
                placeholder="••••••••"
                className="form-input"
                disabled={loading}
              />
            </div>

            <Button
              type="submit"
              variant="primary"
              icon={LogIn}
              loading={loading}
              disabled={loading}
              style={{ width: '100%', marginTop: '0.5rem' }}
            >
              {loading ? 'Authenticating...' : currentPortal.buttonLabel}
            </Button>

            {/* Hackathon Citizen Quick Select (below normal Citizen login form) */}
            {selectedPortal === 'citizen' && (
              <div
                style={{
                  padding: '0.75rem',
                  marginTop: '1rem',
                  borderRadius: 'var(--radius-md)',
                  background: 'var(--primary-50, #f0fdf4)',
                  border: '1px solid var(--primary-200, #bbf7d0)',
                }}
              >
                <div style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--primary-800, #166534)', marginBottom: '0.5rem', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                  Hackathon Citizen Quick Select
                </div>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label htmlFor="citizen-hackathon-account-select" className="form-label" style={{ fontSize: '0.8rem' }}>
                    Demo Citizen Account
                  </label>
                  <select
                    id="citizen-hackathon-account-select"
                    value={email === HACKATHON_CITIZEN_ACCOUNT.email ? HACKATHON_CITIZEN_ACCOUNT.email : ''}
                    onChange={(e) => {
                      if (e.target.value === HACKATHON_CITIZEN_ACCOUNT.email) {
                        setEmail(HACKATHON_CITIZEN_ACCOUNT.email);
                        setPassword(HACKATHON_CITIZEN_ACCOUNT.password);
                        setLocalError('');
                      } else {
                        setEmail('');
                        setPassword('');
                        setLocalError('');
                      }
                    }}
                    className="form-input"
                    disabled={loading}
                  >
                    <option value="">-- Select Hackathon Citizen Account --</option>
                    <option value={HACKATHON_CITIZEN_ACCOUNT.email}>
                      {HACKATHON_CITIZEN_ACCOUNT.label} — {HACKATHON_CITIZEN_ACCOUNT.email}
                    </option>
                  </select>
                </div>
              </div>
            )}

            {/* Toggle to Register */}
            {selectedPortal === 'citizen' && (
              <div style={{ textAlign: 'center', marginTop: '1.25rem', fontSize: '0.875rem', color: 'var(--slate-500)' }}>
                New to NagarMitra AI?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setMode('register');
                    setLocalError('');
                  }}
                  className="auth-modal-link"
                >
                  Create Citizen Account
                </button>
              </div>
            )}

            {selectedPortal !== 'citizen' && (
              <div
                style={{
                  marginTop: '1.15rem',
                  padding: '0.75rem 0.9rem',
                  background: 'var(--slate-50, #f8fafc)',
                  border: '1px solid var(--border-color, #e2e8f0)',
                  borderRadius: 'var(--radius-md)',
                  fontSize: '0.775rem',
                  color: 'var(--slate-600)',
                  lineHeight: '1.5',
                }}
              >
                <div style={{ fontWeight: 700, color: 'var(--navy-deep)', marginBottom: '0.25rem' }}>
                  {isEvaluatorAccess ? 'Department & Staff Authentication' : 'Department Portal Sign-In'}
                </div>
                <div>
                  {requireSuperAdmin
                    ? 'Sign in with an authorized Super Admin account to access the central Command Center.'
                    : selectedDepartment
                    ? `Sign in with an authorized ${selectedPortal === 'officer' ? 'Officer' : 'Department Admin'} account assigned to ${selectedDepartment.name}.`
                    : 'Municipal Officer, Department Admin, and Super Admin accounts require authorized staff credentials.'}
                </div>
                <div style={{ marginTop: '0.45rem' }}>
                  <button
                    type="button"
                    onClick={() => {
                      if (onClose) onClose();
                      navigate('/evaluator');
                    }}
                    className="auth-modal-link"
                    style={{ fontWeight: 700 }}
                  >
                    Select a different role or department &rarr;
                  </button>
                </div>
              </div>
            )}
            {/* Toggle to Register / Reset */}
          </form>
        ) : mode === 'reset' ? (
          /* FORM: Reset Password */
          <form onSubmit={handleResetSubmit}>
            {resetMessage && (
              <div
                role="status"
                style={{
                  padding: '0.75rem 1rem',
                  background: 'var(--primary-50, #ecfdf5)',
                  border: '1px solid var(--primary-200, #a7f3d0)',
                  borderRadius: 'var(--radius-md)',
                  color: 'var(--primary-900, #065f46)',
                  fontSize: '0.85rem',
                  marginBottom: '1rem',
                  lineHeight: '1.45',
                }}
              >
                {resetMessage}
              </div>
            )}

            <div className="form-group">
              <label className="form-label">Registered Email Address *</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setLocalError('');
                  setResetMessage('');
                }}
                placeholder="citizen@email.com"
                className="form-input"
                disabled={resetLoading}
                autoFocus
              />
            </div>

            <Button
              type="submit"
              variant="primary"
              loading={resetLoading}
              disabled={resetLoading}
              style={{ width: '100%', marginTop: '0.5rem' }}
            >
              {resetLoading ? 'Sending Reset Link...' : 'Send Password Reset Link'}
            </Button>

            <div style={{ textAlign: 'center', marginTop: '1.25rem', fontSize: '0.85rem', color: 'var(--slate-500)' }}>
              Remembered your password?{' '}
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setLocalError('');
                  setResetMessage('');
                }}
                className="auth-modal-link"
              >
                Back to Sign In
              </button>
            </div>
          </form>
        ) : (
          /* FORM: Register */
          <form onSubmit={handleRegisterSubmit}>
            <div className="form-group">
              <label className="form-label">Full Name *</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setLocalError('');
                }}
                placeholder="e.g. Priya Nair"
                className="form-input"
                disabled={loading}
                autoFocus
              />
            </div>

            <div className="form-group">
              <label className="form-label">Email Address *</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setLocalError('');
                }}
                placeholder="e.g. priya.nair@example.com"
                className="form-input"
                disabled={loading}
              />
            </div>

            <div className="form-group">
              <label className="form-label">Password *</label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  setLocalError('');
                }}
                placeholder="At least 6 characters"
                className="form-input"
                disabled={loading}
              />
            </div>

            <div className="form-group">
              <label className="form-label">Confirm Password *</label>
              <input
                type="password"
                required
                value={confirmPassword}
                onChange={(e) => {
                  setConfirmPassword(e.target.value);
                  setLocalError('');
                }}
                placeholder="Re-enter password"
                className="form-input"
                disabled={loading}
              />
            </div>

            <Button
              type="submit"
              variant="primary"
              icon={UserPlus}
              loading={loading}
              disabled={loading}
              style={{ width: '100%', marginTop: '0.5rem' }}
            >
              {loading ? 'Creating Account...' : 'Complete Citizen Registration'}
            </Button>

            {/* Toggle to Sign In */}
            <div style={{ textAlign: 'center', marginTop: '1.25rem', fontSize: '0.85rem', color: 'var(--slate-500)' }}>
              Already have an account?{' '}
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setLocalError('');
                }}
                className="auth-modal-link"
              >
                Sign In
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
