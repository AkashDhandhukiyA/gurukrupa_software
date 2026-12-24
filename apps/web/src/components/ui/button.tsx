import type { ButtonHTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'default' | 'ghost' | 'outline';
  size?: 'sm' | 'md';
}

export function Button({
  className,
  variant = 'default',
  size = 'md',
  ...props
}: ButtonProps) {
  const variants = {
    default: 'bg-indigo-600 text-white hover:bg-indigo-700',
    ghost: 'bg-transparent text-slate-600 hover:bg-slate-100 hover:text-slate-900',
    outline: 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50',
  };
  const sizes = {
    sm: 'px-2.5 py-1 text-xs rounded-lg',
    md: 'px-3.5 py-2 text-sm rounded-xl',
  };

  return (
    <button
      type="button"
      className={cn(
        'inline-flex items-center justify-center font-semibold transition disabled:opacity-40',
        variants[variant],
        sizes[size],
        className
      )}
      {...props}
    />
  );
}
