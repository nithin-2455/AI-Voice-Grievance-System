import React from 'react';

export const Card = ({
  children,
  className = '',
  hoverable = false,
  onClick,
  style,
  ...rest
}) => {
  const hoverStyles = hoverable
    ? 'hover:border-slate-300 hover:shadow-md dark:hover:border-white/20 dark:hover:bg-[#202F46] dark:hover:shadow-lg transition-all duration-200 cursor-pointer'
    : '';

  return (
    <div
      onClick={onClick}
      className={`card bg-white border border-slate-200 rounded-xl p-5 shadow-sm text-slate-800 dark:bg-[#17243A] dark:border-white/[0.08] dark:text-[#F1F5F9] dark:shadow-nm-card ${hoverStyles} ${className}`}
      style={style}
      {...rest}
    >
      {children}
    </div>
  );
};

export default Card;
