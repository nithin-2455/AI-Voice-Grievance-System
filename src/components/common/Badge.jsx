import React from 'react';
import { useTheme } from '../../context/ThemeContext';

export const Badge = ({ children, variant = 'neutral', size = 'md', className = '' }) => {
  const variantStyles = {
    primary: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-500/15 dark:text-blue-400 dark:border-blue-500/25',
    success: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-400 dark:border-emerald-500/25',
    warning: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/15 dark:text-amber-400 dark:border-amber-500/25',
    danger: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/15 dark:text-rose-400 dark:border-rose-500/25',
    neutral: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-700/40 dark:text-slate-300 dark:border-slate-600/30',
  };

  const sizeStyles = {
    sm: 'px-2 py-0.5 text-xs',
    md: 'px-2.5 py-1 text-xs',
    lg: 'px-3 py-1.5 text-sm',
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 font-medium rounded-full border backdrop-blur-sm transition-colors ${variantStyles[variant] || variantStyles.neutral} ${sizeStyles[size] || sizeStyles.md} ${className}`}
    >
      {children}
    </span>
  );
};

export const StatusBadge = ({ status, reworkRequired = false, className = '' }) => {
  const themeContext = useTheme();
  const isDark = themeContext && typeof themeContext.isDark === 'boolean' ? themeContext.isDark : true;

  const darkStatusConfig = {
    SUBMITTED: { label: 'Submitted', color: '#60A5FA', bg: 'rgba(59, 130, 246, 0.15)', border: 'rgba(59, 130, 246, 0.25)', dot: '#3B82F6' },
    SEEN: { label: 'Assigned / Seen', color: '#818CF8', bg: 'rgba(99, 102, 241, 0.15)', border: 'rgba(99, 102, 241, 0.25)', dot: '#6366F1' },
    ASSIGNED: { label: 'Assigned', color: '#818CF8', bg: 'rgba(99, 102, 241, 0.15)', border: 'rgba(99, 102, 241, 0.25)', dot: '#6366F1' },
    IN_PROGRESS: {
      label: reworkRequired ? 'Rework Required' : 'In Progress',
      color: reworkRequired ? '#FB923C' : '#2DD4BF',
      bg: reworkRequired ? 'rgba(249, 115, 22, 0.15)' : 'rgba(20, 184, 166, 0.15)',
      border: reworkRequired ? 'rgba(249, 115, 22, 0.25)' : 'rgba(20, 184, 166, 0.25)',
      dot: reworkRequired ? '#F97316' : '#14B8A6'
    },
    VERIFICATION: { label: 'Pending Verification', color: '#FBBF24', bg: 'rgba(245, 158, 11, 0.15)', border: 'rgba(245, 158, 11, 0.25)', dot: '#F59E0B' },
    RESOLUTION_SUBMITTED: { label: 'Under Verification', color: '#FBBF24', bg: 'rgba(245, 158, 11, 0.15)', border: 'rgba(245, 158, 11, 0.25)', dot: '#F59E0B' },
    COMMUNITY_ACTION_SUBMITTED: { label: 'Community Action', color: '#FBBF24', bg: 'rgba(245, 158, 11, 0.15)', border: 'rgba(245, 158, 11, 0.25)', dot: '#F59E0B' },
    REWORK_REQUIRED: { label: 'Rework Required', color: '#FB923C', bg: 'rgba(249, 115, 22, 0.15)', border: 'rgba(249, 115, 22, 0.25)', dot: '#F97316' },
    VERIFIED_RESOLVED: { label: 'Verified', color: '#34D399', bg: 'rgba(16, 185, 129, 0.15)', border: 'rgba(16, 185, 129, 0.25)', dot: '#10B981' },
    VERIFIED: { label: 'Verified', color: '#34D399', bg: 'rgba(16, 185, 129, 0.15)', border: 'rgba(16, 185, 129, 0.25)', dot: '#10B981' },
    CLOSED: { label: 'Closed', color: '#10B981', bg: 'rgba(16, 185, 129, 0.12)', border: 'rgba(16, 185, 129, 0.2)', dot: '#059669' },
    ESCALATED: { label: 'Escalated', color: '#FB7185', bg: 'rgba(239, 68, 68, 0.15)', border: 'rgba(239, 68, 68, 0.25)', dot: '#EF4444' },
    REJECTED: { label: 'Rejected', color: '#FB7185', bg: 'rgba(239, 68, 68, 0.15)', border: 'rgba(239, 68, 68, 0.25)', dot: '#EF4444' },
  };

  const lightStatusConfig = {
    SUBMITTED: { label: 'Submitted', color: '#1D4ED8', bg: '#EFF6FF', border: '#BFDBFE', dot: '#2563EB' },
    SEEN: { label: 'Assigned / Seen', color: '#4338CA', bg: '#EEF2FF', border: '#C7D2FE', dot: '#4F46E5' },
    ASSIGNED: { label: 'Assigned', color: '#4338CA', bg: '#EEF2FF', border: '#C7D2FE', dot: '#4F46E5' },
    IN_PROGRESS: {
      label: reworkRequired ? 'Rework Required' : 'In Progress',
      color: reworkRequired ? '#C2410C' : '#0F766E',
      bg: reworkRequired ? '#FFF7ED' : '#F0FDFA',
      border: reworkRequired ? '#FED7AA' : '#99F6E4',
      dot: reworkRequired ? '#EA580C' : '#0D9488'
    },
    VERIFICATION: { label: 'Pending Verification', color: '#B45309', bg: '#FFFBEB', border: '#FDE68A', dot: '#D97706' },
    RESOLUTION_SUBMITTED: { label: 'Under Verification', color: '#B45309', bg: '#FFFBEB', border: '#FDE68A', dot: '#D97706' },
    COMMUNITY_ACTION_SUBMITTED: { label: 'Community Action', color: '#B45309', bg: '#FFFBEB', border: '#FDE68A', dot: '#D97706' },
    REWORK_REQUIRED: { label: 'Rework Required', color: '#C2410C', bg: '#FFF7ED', border: '#FED7AA', dot: '#EA580C' },
    VERIFIED_RESOLVED: { label: 'Verified', color: '#047857', bg: '#ECFDF5', border: '#A7F3D0', dot: '#059669' },
    VERIFIED: { label: 'Verified', color: '#047857', bg: '#ECFDF5', border: '#A7F3D0', dot: '#059669' },
    CLOSED: { label: 'Closed', color: '#047857', bg: '#ECFDF5', border: '#A7F3D0', dot: '#059669' },
    ESCALATED: { label: 'Escalated', color: '#B91C1C', bg: '#FEF2F2', border: '#FECACA', dot: '#DC2626' },
    REJECTED: { label: 'Rejected', color: '#B91C1C', bg: '#FEF2F2', border: '#FECACA', dot: '#DC2626' },
  };

  const statusConfig = isDark ? darkStatusConfig : lightStatusConfig;
  const config = statusConfig[status] || {
    label: status,
    color: isDark ? '#94A3B8' : '#475569',
    bg: isDark ? 'rgba(100, 116, 139, 0.15)' : '#F1F5F9',
    border: isDark ? 'rgba(100, 116, 139, 0.25)' : '#CBD5E1',
    dot: isDark ? '#64748B' : '#94A3B8'
  };

  return (
    <span
      className={`status-badge-custom inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold tracking-wide whitespace-nowrap border transition-colors ${className}`}
      style={{
        color: config.color,
        backgroundColor: config.bg,
        borderColor: config.border,
      }}
    >
      <span
        style={{
          width: '6px',
          height: '6px',
          borderRadius: '50%',
          backgroundColor: config.dot || config.color,
          display: 'inline-block',
        }}
      />
      {config.label}
    </span>
  );
};

export const SeverityBadge = ({ severity, className = '' }) => {
  const themeContext = useTheme();
  const isDark = themeContext && typeof themeContext.isDark === 'boolean' ? themeContext.isDark : true;

  const darkSeverityConfig = {
    LOW: { label: 'Low', color: '#34D399', bg: 'rgba(16, 185, 129, 0.15)', border: 'rgba(16, 185, 129, 0.25)' },
    MEDIUM: { label: 'Medium', color: '#FBBF24', bg: 'rgba(245, 158, 11, 0.15)', border: 'rgba(245, 158, 11, 0.25)' },
    HIGH: { label: 'High', color: '#FB923C', bg: 'rgba(249, 115, 22, 0.15)', border: 'rgba(249, 115, 22, 0.25)' },
    CRITICAL: { label: 'Critical', color: '#FB7185', bg: 'rgba(239, 68, 68, 0.18)', border: 'rgba(239, 68, 68, 0.3)' },
  };

  const lightSeverityConfig = {
    LOW: { label: 'Low', color: '#047857', bg: '#ECFDF5', border: '#A7F3D0' },
    MEDIUM: { label: 'Medium', color: '#B45309', bg: '#FFFBEB', border: '#FDE68A' },
    HIGH: { label: 'High', color: '#C2410C', bg: '#FFF7ED', border: '#FED7AA' },
    CRITICAL: { label: 'Critical', color: '#B91C1C', bg: '#FEF2F2', border: '#FECACA' },
  };

  const severityConfig = isDark ? darkSeverityConfig : lightSeverityConfig;
  const config = severityConfig[severity] || {
    label: severity,
    color: isDark ? '#94A3B8' : '#475569',
    bg: isDark ? 'rgba(100, 116, 139, 0.15)' : '#F1F5F9',
    border: isDark ? 'rgba(100, 116, 139, 0.25)' : '#CBD5E1'
  };

  return (
    <span
      className={`severity-badge-custom inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold tracking-wide whitespace-nowrap border transition-colors ${className}`}
      style={{
        color: config.color,
        backgroundColor: config.bg,
        borderColor: config.border,
      }}
    >
      {config.label}
    </span>
  );
};

export const UrgencyBadge = ({ urgency, className = '', showLabel = true }) => {
  const themeContext = useTheme();
  const isDark = themeContext && typeof themeContext.isDark === 'boolean' ? themeContext.isDark : true;

  const key = String(urgency || 'Routine').toUpperCase();

  const darkUrgencyConfig = {
    ROUTINE: { label: 'Routine', color: '#94A3B8', bg: 'rgba(148, 163, 184, 0.12)', border: 'rgba(148, 163, 184, 0.25)', dot: '#94A3B8' },
    SOON: { label: 'Soon', color: '#38BDF8', bg: 'rgba(56, 189, 248, 0.15)', border: 'rgba(56, 189, 248, 0.25)', dot: '#38BDF8' },
    URGENT: { label: 'Urgent', color: '#FB7185', bg: 'rgba(239, 68, 68, 0.20)', border: 'rgba(239, 68, 68, 0.35)', dot: '#EF4444' },
    // Backward compatibility for legacy stored records
    IMMEDIATE: { label: 'Urgent', color: '#FB7185', bg: 'rgba(239, 68, 68, 0.20)', border: 'rgba(239, 68, 68, 0.35)', dot: '#EF4444' },
  };

  const lightUrgencyConfig = {
    ROUTINE: { label: 'Routine', color: '#475569', bg: '#F1F5F9', border: '#CBD5E1', dot: '#64748B' },
    SOON: { label: 'Soon', color: '#0284C7', bg: '#F0F9FF', border: '#BAE6FD', dot: '#0284C7' },
    URGENT: { label: 'Urgent', color: '#B91C1C', bg: '#FEF2F2', border: '#FECACA', dot: '#DC2626' },
    // Backward compatibility for legacy stored records
    IMMEDIATE: { label: 'Urgent', color: '#B91C1C', bg: '#FEF2F2', border: '#FECACA', dot: '#DC2626' },
  };

  const urgencyConfig = isDark ? darkUrgencyConfig : lightUrgencyConfig;
  const config = urgencyConfig[key] || urgencyConfig.ROUTINE;

  return (
    <span
      className={`urgency-badge-custom inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold tracking-wide whitespace-nowrap border transition-colors ${className}`}
      style={{
        color: config.color,
        backgroundColor: config.bg,
        borderColor: config.border,
      }}
      title={`AI-Predicted Urgency: ${config.label}`}
    >
      <span
        style={{
          width: '6px',
          height: '6px',
          borderRadius: '50%',
          backgroundColor: config.dot,
          display: 'inline-block',
        }}
      />
      {showLabel ? `Urgency: ${config.label}` : config.label}
    </span>
  );
};

export const PriorityBadge = ({ priority, score = null, className = '', showLabel = true }) => {
  const themeContext = useTheme();
  const isDark = themeContext && typeof themeContext.isDark === 'boolean' ? themeContext.isDark : true;

  const key = String(priority || 'MEDIUM').toUpperCase();

  const darkPriorityConfig = {
    LOW: { label: 'Low', color: '#34D399', bg: 'rgba(16, 185, 129, 0.15)', border: 'rgba(16, 185, 129, 0.28)', dot: '#10B981' },
    MEDIUM: { label: 'Medium', color: '#FBBF24', bg: 'rgba(245, 158, 11, 0.15)', border: 'rgba(245, 158, 11, 0.28)', dot: '#F59E0B' },
    HIGH: { label: 'High', color: '#FB923C', bg: 'rgba(249, 115, 22, 0.18)', border: 'rgba(249, 115, 22, 0.32)', dot: '#EA580C' },
    CRITICAL: { label: 'Critical', color: '#FB7185', bg: 'rgba(239, 68, 68, 0.22)', border: 'rgba(239, 68, 68, 0.40)', dot: '#DC2626' },
  };

  const lightPriorityConfig = {
    LOW: { label: 'Low', color: '#047857', bg: '#ECFDF5', border: '#A7F3D0', dot: '#059669' },
    MEDIUM: { label: 'Medium', color: '#B45309', bg: '#FFFBEB', border: '#FDE68A', dot: '#D97706' },
    HIGH: { label: 'High', color: '#C2410C', bg: '#FFF7ED', border: '#FED7AA', dot: '#EA580C' },
    CRITICAL: { label: 'Critical', color: '#B91C1C', bg: '#FEF2F2', border: '#FECACA', dot: '#DC2626' },
  };

  const priorityConfig = isDark ? darkPriorityConfig : lightPriorityConfig;
  const config = priorityConfig[key] || priorityConfig.MEDIUM;

  const labelText = showLabel ? `Priority: ${config.label}` : config.label;
  const scoreSuffix = score != null ? ` (${typeof score === 'number' ? score.toFixed(1) : score})` : '';

  return (
    <span
      className={`priority-badge-custom inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold tracking-wide whitespace-nowrap border transition-colors ${className}`}
      style={{
        color: config.color,
        backgroundColor: config.bg,
        borderColor: config.border,
      }}
      title={`Urgency-Aware Multi-Factor Priority: ${config.label}${score != null ? ` (${score}/100)` : ''}`}
    >
      <span
        style={{
          width: '6px',
          height: '6px',
          borderRadius: '50%',
          backgroundColor: config.dot,
          display: 'inline-block',
        }}
      />
      {labelText}{scoreSuffix}
    </span>
  );
};
