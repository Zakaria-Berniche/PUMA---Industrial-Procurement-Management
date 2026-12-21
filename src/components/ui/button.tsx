import * as React from 'react';
import { cn } from '../../lib/utils';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'default' | 'outline' | 'ghost' | 'destructive' | 'neon';
  size?: 'default' | 'sm' | 'lg' | 'icon';
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = 'default', size = 'default', ...props }, ref) => {
    return (
      <button
        ref={ref}
        className={cn(
          'inline-flex cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-xl text-sm font-medium transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50 disabled:pointer-events-none disabled:opacity-50 active:scale-[0.98]',
          {
            'bg-emerald-600 text-white hover:bg-emerald-500 shadow-sm': variant === 'default',
            'border border-[var(--surface-hairline-strong)] bg-[var(--surface-glass)] text-slate-200 hover:bg-[var(--surface-subtle)] hover:text-slate-50':
              variant === 'outline',
            'text-slate-300 hover:bg-[var(--surface-subtle)] hover:text-slate-50': variant === 'ghost',
            'bg-red-600 text-white hover:bg-red-500 shadow-sm': variant === 'destructive',
            'bg-emerald-600 text-white hover:bg-emerald-500 shadow-[0_6px_18px_-6px_rgba(16,185,129,0.55)]':
              variant === 'neon',
            'min-h-[40px] px-4 py-2': size === 'default',
            'min-h-[36px] rounded-lg px-3 text-xs': size === 'sm',
            'min-h-[44px] rounded-xl px-6': size === 'lg',
            'h-11 w-11 rounded-xl': size === 'icon'
          },
          className
        )}
        {...props}
      />
    );
  }
);
Button.displayName = 'Button';

export { Button };
