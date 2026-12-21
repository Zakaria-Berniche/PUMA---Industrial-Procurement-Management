import * as React from 'react';
import { cn } from '../../lib/utils';

export interface BadgeProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: 'default' | 'secondary' | 'destructive' | 'outline' | 'success' | 'warning';
}

function Badge({ className, variant = 'default', ...props }: BadgeProps) {
  return (
    <div
      className={cn(
        'inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap transition-colors',
        {
          'border-transparent bg-blue-500/12 text-blue-600 dark:text-blue-300': variant === 'default',
          'border-transparent bg-[var(--surface-subtle)] text-slate-300': variant === 'secondary',
          'border-red-500/20 bg-red-500/12 text-red-600 dark:text-red-400': variant === 'destructive',
          'border-[var(--surface-hairline-strong)] bg-transparent text-slate-300': variant === 'outline',
          'border-emerald-500/20 bg-emerald-500/12 text-emerald-700 dark:text-emerald-400': variant === 'success',
          'border-amber-500/25 bg-amber-500/12 text-amber-700 dark:text-amber-400': variant === 'warning'
        },
        className
      )}
      {...props}
    />
  );
}

export { Badge };
