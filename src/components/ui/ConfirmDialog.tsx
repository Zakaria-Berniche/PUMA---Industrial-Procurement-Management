import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, HelpCircle, Loader2 } from 'lucide-react';
import { Button } from './button';
import { isTopModalLayer, pushModalLayer } from './modalStack';

export interface ConfirmDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: (inputValue?: string) => void | Promise<void>;
  title: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: 'default' | 'warning' | 'destructive';
  inputLabel?: string;
  inputPlaceholder?: string;
  requireInput?: boolean;
  /** Optional mandatory confirmation checkbox label for critical / irreversible actions */
  requireCheckboxLabel?: string;
  /** Optional exact string the user must type to unlock the destructive action */
  confirmTextMatch?: string;
  /** Locks dismissal (Escape / backdrop) while an async critical operation is in progress */
  isLoading?: boolean;
}

/**
 * Critical Modal Dialog (Apple Liquid Glass):
 * Reserved strictly for irreversible / destructive actions and sensitive validations.
 * Implements keyboard focus trap (Tab/Shift+Tab), Escape dismissal (locked when loading),
 * separated Cancel (left) vs Destructive (right) buttons, and optional checkbox / text-match guard.
 */
export function ConfirmDialog(props: ConfirmDialogProps) {
  if (!props.isOpen) return null;
  return <ConfirmDialogContent {...props} />;
}

function ConfirmDialogContent({
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel = 'Confirmer',
  cancelLabel = 'Annuler',
  variant = 'default',
  inputLabel,
  inputPlaceholder,
  requireInput = false,
  requireCheckboxLabel,
  confirmTextMatch,
  isLoading = false
}: ConfirmDialogProps) {
  const [value, setValue] = useState('');
  const [checked, setChecked] = useState(false);
  const [matchText, setMatchText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

  const busy = isLoading || submitting;

  useEffect(() => {
    const layerId = Symbol('confirm-dialog');
    const releaseLayer = pushModalLayer(layerId);
    const previousFocused = document.activeElement as HTMLElement | null;

    // Move initial focus inside dialog
    const focusables = formRef.current?.querySelectorAll<HTMLElement>(
      'input:not([disabled]), button:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'
    );
    if (focusables && focusables.length > 0) {
      focusables[0].focus();
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (!isTopModalLayer(layerId)) return;

      if (e.key === 'Escape') {
        if (!busy) {
          e.preventDefault();
          onClose();
        }
        return;
      }
      if (e.key === 'Tab' && formRef.current) {
        const nodes = formRef.current.querySelectorAll<HTMLElement>(
          'input:not([disabled]), button:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'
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
      previousFocused?.focus?.();
    };
  }, [onClose, busy]);

  const inputOk = !inputLabel || !requireInput || value.trim().length > 0;
  const checkboxOk = !requireCheckboxLabel || checked;
  const matchOk = !confirmTextMatch || matchText.trim() === confirmTextMatch.trim();
  const canSubmit = !busy && inputOk && checkboxOk && matchOk;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    try {
      setSubmitting(true);
      await onConfirm(inputLabel ? value.trim() : undefined);
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  const dialogContent = (
    <div
      className="liquid-scrim-strong fixed inset-0 z-[85] flex items-center justify-center p-4 backdrop-blur-md animate-in fade-in duration-150"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
      onClick={() => {
        if (!busy) onClose();
      }}
    >
      <form
        ref={formRef}
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="liquid-modal w-full max-w-md overflow-hidden rounded-2xl animate-in zoom-in-95 duration-150"
      >
        <div className="space-y-4 p-6">
          <div className="flex items-start gap-3.5">
            <div
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                variant === 'destructive'
                  ? 'bg-red-500/15 text-red-500'
                  : variant === 'warning'
                    ? 'bg-amber-500/15 text-amber-500'
                    : 'bg-blue-500/15 text-blue-500'
              }`}
            >
              {variant === 'default' ? (
                <HelpCircle className="h-5 w-5" aria-hidden="true" />
              ) : (
                <AlertTriangle className="h-5 w-5" aria-hidden="true" />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <h3 id="confirm-dialog-title" className="text-base font-semibold text-slate-50">
                {title}
              </h3>
              {description && <p className="mt-1 text-sm leading-relaxed text-slate-400">{description}</p>}
            </div>
          </div>

          {inputLabel && (
            <div className="space-y-1.5">
              <label htmlFor="confirm-dialog-input" className="block text-xs font-medium text-slate-300">
                {inputLabel}
              </label>
              <input
                id="confirm-dialog-input"
                type="text"
                value={value}
                onChange={(e) => setValue(e.target.value)}
                placeholder={inputPlaceholder}
                disabled={busy}
                className="h-11 w-full rounded-xl border border-[var(--surface-hairline-strong)] bg-[var(--surface-subtle)] px-3.5 text-sm text-slate-50 placeholder:text-slate-400 focus:border-emerald-500/50 focus:outline-none"
              />
            </div>
          )}

          {confirmTextMatch && (
            <div className="space-y-1.5 rounded-xl border border-red-500/25 bg-red-500/[0.06] p-3">
              <label htmlFor="confirm-dialog-match" className="block text-xs text-slate-300">
                Saisissez <strong className="font-mono text-red-500">{confirmTextMatch}</strong> pour
                confirmer :
              </label>
              <input
                id="confirm-dialog-match"
                type="text"
                value={matchText}
                onChange={(e) => setMatchText(e.target.value)}
                placeholder={confirmTextMatch}
                disabled={busy}
                className="h-10 w-full rounded-lg border border-red-500/30 bg-[var(--surface-glass)] px-3 text-sm text-slate-50 placeholder:text-slate-500 focus:border-red-500 focus:outline-none"
              />
            </div>
          )}

          {requireCheckboxLabel && (
            <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-[var(--surface-hairline)] bg-[var(--surface-subtle)] p-3 text-xs text-slate-200">
              <input
                type="checkbox"
                checked={checked}
                onChange={(e) => setChecked(e.target.checked)}
                disabled={busy}
                className="mt-0.5 h-4 w-4 shrink-0 accent-red-600"
              />
              <span>{requireCheckboxLabel}</span>
            </label>
          )}
        </div>

        {/* Separated Cancel (left) vs Critical Action (right) */}
        <div className="flex items-center justify-between gap-3 border-t border-[var(--surface-hairline)] bg-[var(--surface-subtle)] px-6 py-3.5">
          <Button type="button" variant="ghost" size="sm" onClick={onClose} disabled={busy}>
            {cancelLabel}
          </Button>
          <Button
            type="submit"
            size="sm"
            variant={variant === 'destructive' ? 'destructive' : 'default'}
            disabled={!canSubmit}
          >
            {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
            {confirmLabel}
          </Button>
        </div>
      </form>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(dialogContent, document.body) : dialogContent;
}
