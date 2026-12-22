import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { cn } from '../../lib/utils';
import { ConfirmDialog } from './ConfirmDialog';
import { isTopModalLayer, pushModalLayer } from './modalStack';

export type ModalSize = 'md' | 'lg' | 'xl' | 'full';

export interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  headerLeft?: React.ReactNode;
  headerRight?: React.ReactNode;
  footer?: React.ReactNode;
  size?: ModalSize;
  zIndexClass?: string;
  /** Reserves top clearance (pt-14) so the always-on-top Help button (z-[115]) never overlaps modal controls. */
  reserveHelpClearance?: boolean;
  /** Prevents closing via backdrop click or Escape when an irreversible async action is running. */
  preventClose?: boolean;
  /** Prompts with a ConfirmDialog before discarding unsaved edits on Escape, backdrop click, or X button. */
  hasUnsavedChanges?: boolean;
  discardTitle?: string;
  discardDescription?: string;
  ariaLabel?: string;
  testId?: string;
  className?: string;
  bodyClassName?: string;
  children: React.ReactNode;
}

const SIZE_CLASSES: Record<ModalSize, string> = {
  md: 'w-[92vw] max-w-2xl max-h-[88vh]',
  lg: 'w-[92vw] max-w-4xl max-h-[90vh]',
  xl: 'h-[88vh] max-h-[91vh] w-[94vw] max-w-6xl',
  full: 'h-[92vh] w-[95vw] max-w-7xl'
};

/**
 * Apple Liquid Glass Centered / XL Full-Screen Modal:
 * Portaled to document.body with a true darkened blurred scrim (.liquid-scrim + backdrop-blur-md),
 * stack-aware Escape dismissal, keyboard focus trap, focus restoration, independent body scrolling,
 * top clearance below the floating Help button (z-[115]), and >= 44x44px accessible close target.
 */
export function Modal({
  isOpen,
  onClose,
  title,
  subtitle,
  headerLeft,
  headerRight,
  footer,
  size = 'xl',
  zIndexClass = 'z-[70]',
  reserveHelpClearance,
  preventClose = false,
  hasUnsavedChanges = false,
  discardTitle = 'Quitter sans enregistrer ?',
  discardDescription = 'Des modifications non enregistrées sont en cours. Si vous fermez cette fenêtre maintenant, elles seront perdues.',
  ariaLabel,
  testId,
  className,
  bodyClassName,
  children
}: ModalProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const shouldReserveHelp = reserveHelpClearance ?? zIndexClass !== 'z-[125]';
  const [confirmDiscardOpen, setConfirmDiscardOpen] = useState(false);

  const requestClose = useCallback(() => {
    if (preventClose) return;
    if (hasUnsavedChanges) {
      setConfirmDiscardOpen(true);
      return;
    }
    onClose();
  }, [preventClose, hasUnsavedChanges, onClose]);

  useEffect(() => {
    if (!isOpen) return;

    const layerId = Symbol('modal');
    const releaseLayer = pushModalLayer(layerId);
    const prevFocused = document.activeElement as HTMLElement | null;

    const onKeyDown = (e: KeyboardEvent) => {
      if (!isTopModalLayer(layerId)) return;

      if (e.key === 'Escape') {
        if (!preventClose) {
          e.preventDefault();
          requestClose();
        }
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
      releaseLayer();
      prevFocused?.focus?.();
    };
  }, [isOpen, requestClose, preventClose]);

  if (!isOpen) return null;

  const modalContent = (
    <>
      <div
        className={cn(
          'liquid-scrim fixed inset-0 flex items-center justify-center backdrop-blur-md animate-in fade-in duration-150',
          shouldReserveHelp ? 'px-5 pb-4 pt-14' : 'p-5',
          zIndexClass
        )}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        aria-label={!title ? ariaLabel : undefined}
        data-testid={testId}
        onClick={(e) => {
          if (e.target === e.currentTarget && !preventClose) {
            requestClose();
          }
        }}
      >
        <div
          ref={panelRef}
          onClick={(e) => e.stopPropagation()}
          className={cn(
            'liquid-modal relative flex flex-col overflow-hidden rounded-2xl animate-in zoom-in-98 duration-150',
            SIZE_CLASSES[size],
            className
          )}
        >
          {(title || headerLeft || headerRight) && (
            <header className="flex shrink-0 items-center justify-between gap-4 border-b border-[var(--surface-hairline)] bg-[var(--surface-glass-strong)] px-6 py-4">
              <div className="flex min-w-0 flex-1 items-center gap-3.5">
                {headerLeft}
                <div className="min-w-0 flex-1">
                  {title && (
                    <h2 id={titleId} className="truncate text-lg font-semibold tracking-tight text-slate-50">
                      {title}
                    </h2>
                  )}
                  {subtitle && (
                    <div
                      className={cn(
                        'mt-0.5 text-xs text-slate-400',
                        typeof subtitle === 'string' && 'truncate'
                      )}
                    >
                      {subtitle}
                    </div>
                  )}
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2.5">
                {headerRight}
                <button
                  type="button"
                  onClick={requestClose}
                  disabled={preventClose}
                  aria-label="Fermer la fenêtre"
                  title="Fermer (Échap)"
                  className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-xl text-slate-400 transition-colors hover:bg-[var(--surface-subtle)] hover:text-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <X className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>
            </header>
          )}

          <div className={cn('min-h-0 flex-1 overflow-y-auto custom-scrollbar', bodyClassName)}>{children}</div>

          {footer && (
            <footer className="shrink-0 border-t border-[var(--surface-hairline)] bg-[var(--surface-glass)] px-6 py-3.5">
              {footer}
            </footer>
          )}
        </div>
      </div>

      <ConfirmDialog
        isOpen={confirmDiscardOpen}
        onClose={() => setConfirmDiscardOpen(false)}
        onConfirm={() => {
          setConfirmDiscardOpen(false);
          onClose();
        }}
        title={discardTitle}
        description={discardDescription}
        variant="warning"
        cancelLabel="Continuer l’édition"
        confirmLabel="Quitter sans enregistrer"
      />
    </>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
}
