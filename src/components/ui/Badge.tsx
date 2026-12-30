import React from 'react';

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: 'success' | 'warning' | 'danger' | 'info' | 'heritage' | 'neutral';
  size?: 'sm' | 'md';
  icon?: React.ReactNode;
}

export const Badge: React.FC<BadgeProps> = ({
  children,
  variant = 'neutral',
  size = 'md',
  icon,
  className = '',
  ...props
}) => {
  const baseStyles = 'inline-flex items-center font-bold rounded-md select-none';

  const sizeStyles = {
    sm: 'px-2 py-0.5 text-[10px] gap-1',
    md: 'px-2.5 py-1 text-xs gap-1.5',
  }[size];

  const variantStyles = {
    success:
      'bg-[#1B4D3E]/8 dark:bg-[#56A88B]/15 text-[#1B4D3E] dark:text-[#56A88B] border border-[#1B4D3E]/25 dark:border-[#56A88B]/30',
    warning:
      'bg-[#F7F1E3] dark:bg-[#2A2315] text-[#7A541C] dark:text-[#E8C98A] border border-[#DFC99B] dark:border-[#5C4A22]',
    danger:
      'bg-[#FAEEEB] dark:bg-[#2B1714] text-[#9F2B1D] dark:text-[#E68A7C] border border-[#E5B8AE] dark:border-[#5C2921]',
    info:
      'bg-[#1B4D3E]/8 dark:bg-[#56A88B]/15 text-[#1B4D3E] dark:text-[#56A88B] border border-[#1B4D3E]/25 dark:border-[#56A88B]/30',
    heritage:
      'bg-[#F7F2E3] dark:bg-[#2A2315] text-[#0B4F2C] dark:text-[#E8C98A] border border-[#A67C00]/50',
    neutral:
      'bg-[#EFECE5] dark:bg-[#2A2825] text-[#4C4740] dark:text-[#C5BEB3] border border-[#E5E0D8] dark:border-[#2E2C28]',
  }[variant];

  return (
    <span className={`${baseStyles} ${sizeStyles} ${variantStyles} ${className}`} {...props}>
      {icon && <span className="shrink-0">{icon}</span>}
      <span>{children}</span>
    </span>
  );
};
