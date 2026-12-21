import * as React from 'react';
import { cn } from '../../lib/utils';

export interface BadgeProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: 'default' | 'secondary' | 'destructive' | 'outline' | 'success' | 'warning';
}

function Badge({ className, variant = 'default', ...props }: BadgeProps) {
  return (
    <div
      className={cn(
        'inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold leading-none whitespace-nowrap transition-colors',
        {
          'border-blue-500/20 bg-blue-500/12 text-blue-700 dark:text-blue-300': variant === 'default',
          'border-[var(--surface-hairline)] bg-[var(--surface-subtle)] text-slate-200': variant === 'secondary',
          'border-red-500/25 bg-red-500/12 text-red-700 dark:text-red-300': variant === 'destructive',
          'border-[var(--surface-hairline-strong)] bg-transparent text-slate-200': variant === 'outline',
          'border-emerald-500/25 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300': variant === 'success',
          'border-amber-500/25 bg-amber-500/12 text-amber-800 dark:text-amber-300': variant === 'warning'
        },
        className
      )}
      {...props}
    />
  );
}

export { Badge };
