import React, { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { cn } from '../../lib/utils';

export interface DrawerProps {
  isOpen: boolean;
  onClose: () => void;
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  headerLeft?: React.ReactNode;
  headerRight?: React.ReactNode;
  footer?: React.ReactNode;
  size?: 'md' | 'lg' | 'xl' | '2xl';
  zIndexClass?: string;
  /** Reserves top-right clearance for the always-on-top Help button (true by default for drawers below z-[125]). */
  reserveHelpClearance?: boolean;
  className?: string;
  bodyClassName?: string;
  children: React.ReactNode;
}

const SIZE_CLASSES: Record<NonNullable<DrawerProps['size']>, string> = {
  md: 'max-w-md',
  lg: 'max-w-xl',
  xl: 'max-w-3xl',
  '2xl': 'max-w-5xl'
};

/**
 * Apple Liquid Glass Slide-Over Drawer:
 * Keeps primary context visible behind a subtle translucent scrim,
 * supports keyboard focus trap, Escape key dismissal, independent internal scrolling, and >= 44px close target.
 */
export function Drawer({
  isOpen,
  onClose,
  title,
  subtitle,
  headerLeft,
  headerRight,
  footer,
  size = 'lg',
  zIndexClass = 'z-50',
  reserveHelpClearance,
  className,
  bodyClassName,
  children
}: DrawerProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const shouldReserveHelp = reserveHelpClearance ?? zIndexClass !== 'z-[125]';

  useEffect(() => {
    if (!isOpen) return;
    const prevFocused = document.activeElement as HTMLElement | null;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
        return;
      }
      if (e.key === 'Tab' && panelRef.current) {
        const nodes = panelRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        );
        if (nodes.length === 0) return;
        const first = nodes[0];
        const last = nodes[nodes.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      prevFocused?.focus?.();
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className={cn(
        'fixed inset-0 flex justify-end bg-slate-900/35 backdrop-blur-sm animate-in fade-in duration-200',
        zIndexClass
      )}
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <div
        ref={panelRef}
        onClick={(e) => e.stopPropagation()}
        className={cn(
          'liquid-drawer relative flex h-full w-full flex-col overflow-hidden animate-in slide-in-from-right duration-300',
          SIZE_CLASSES[size],
          className
        )}
      >
        {(title || headerLeft || headerRight) && (
          <div
            className={cn(
              'flex shrink-0 items-center justify-between gap-4 border-b border-[var(--surface-hairline)] px-6 py-4',
              shouldReserveHelp && 'pr-28 sm:pr-32'
            )}
          >
            <div className="flex min-w-0 items-center gap-3.5">
              {headerLeft}
              <div className="min-w-0">
                {title && <div className="truncate text-lg font-semibold tracking-tight text-slate-50">{title}</div>}
                {subtitle && <div className="mt-0.5 truncate text-xs text-slate-400">{subtitle}</div>}
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {headerRight}
              <button
                type="button"
                onClick={onClose}
                aria-label="Fermer le panneau"
                title="Fermer (Échap)"
                className="flex h-11 w-11 items-center justify-center rounded-full text-slate-400 transition-colors hover:bg-[var(--surface-subtle)] hover:text-slate-50"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}

        <div className={cn('flex-1 overflow-y-auto custom-scrollbar', bodyClassName)}>{children}</div>

        {footer && (
          <div className="shrink-0 border-t border-[var(--surface-hairline)] bg-[var(--surface-glass)] px-6 py-4">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
