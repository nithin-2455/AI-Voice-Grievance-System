import React from 'react';

export const Button = ({
  children,
  variant = 'primary',
  size = 'md',
  onClick,
  disabled = false,
  loading = false,
  type = 'button',
  icon: Icon = null,
  className = '',
  ...rest
}) => {
  const variantStyles = {
    primary: 'text-white shadow-sm focus:ring-2 focus:ring-blue-500/40',
    ai: 'bg-[#8B5CF6] hover:bg-purple-600 text-white shadow-sm focus:ring-2 focus:ring-purple-500/40 active:bg-purple-700',
    secondary: 'bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 active:bg-slate-200 dark:bg-[#202F46] dark:hover:bg-[#2A3E5C] dark:text-[#F1F5F9] dark:border-white/[0.08] dark:active:bg-[#17243A]',
    outline: 'bg-transparent hover:bg-slate-100 text-slate-800 border border-slate-300 active:bg-slate-200 dark:text-[#F1F5F9] dark:border-white/[0.15] dark:hover:bg-[#17243A]',
    ghost: 'bg-transparent hover:bg-slate-100 text-slate-700 hover:text-slate-900 active:bg-slate-200 dark:text-[#B0BDD0] dark:hover:text-[#F1F5F9] dark:hover:bg-[#17243A]',
    danger: 'bg-rose-600 hover:bg-rose-700 text-white active:bg-rose-800',
    success: 'bg-emerald-600 hover:bg-emerald-700 text-white active:bg-emerald-800',
    warning: 'bg-amber-600 hover:bg-amber-700 text-white active:bg-amber-800',
  };

  const sizeStyles = {
    sm: 'px-2.5 py-1 text-xs gap-1.5',
    md: 'px-4 py-2 text-sm gap-2',
    lg: 'px-5 py-2.5 text-base gap-2.5',
  };

  const baseStyle =
    'inline-flex items-center justify-center font-semibold rounded-lg transition-all duration-150 select-none disabled:opacity-50 disabled:pointer-events-none cursor-pointer';

  const variantClass = `btn-${variant}`;

  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled || loading}
      className={`btn ${variantClass} ${baseStyle} ${variantStyles[variant] || variantStyles.primary} ${sizeStyles[size] || sizeStyles.md} ${className}`}
      {...rest}
    >
      {loading ? (
        <span className="inline-flex items-center gap-2">
          <svg className="animate-spin h-4 w-4 text-current" fill="none" viewBox="0 0 24 24">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
          </svg>
          Loading...
        </span>
      ) : (
        <>
          {Icon && <Icon size={size === 'sm' ? 14 : size === 'lg' ? 18 : 16} />}
          {children}
        </>
      )}
    </button>
  );
};

export default Button;
