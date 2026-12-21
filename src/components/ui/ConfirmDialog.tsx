import React, { useEffect, useState } from 'react';
import { AlertTriangle, HelpCircle } from 'lucide-react';
import { Button } from './button';

export interface ConfirmDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: (inputValue?: string) => void;
  title: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: 'default' | 'warning' | 'destructive';
  inputLabel?: string;
  inputPlaceholder?: string;
  requireInput?: boolean;
}

/**
 * Lot 4: Apple Liquid Glass replacement for browser-native window.confirm / window.prompt.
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
  requireInput = false
}: ConfirmDialogProps) {
  const [value, setValue] = useState('');

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const canSubmit = !inputLabel || !requireInput || value.trim().length > 0;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    onConfirm(inputLabel ? value.trim() : undefined);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm animate-in fade-in duration-150"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="liquid-glass-strong w-full max-w-md overflow-hidden rounded-2xl animate-in zoom-in-95 duration-150"
      >
        <div className="p-6 space-y-4">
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
              <h3 className="text-base font-semibold text-slate-50">{title}</h3>
              {description && <p className="mt-1 text-sm text-slate-400">{description}</p>}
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
                autoFocus
                value={value}
                onChange={(e) => setValue(e.target.value)}
                placeholder={inputPlaceholder}
                className="h-11 w-full rounded-xl border border-[var(--surface-hairline-strong)] bg-[var(--surface-subtle)] px-3.5 text-sm text-slate-50 placeholder:text-slate-400 focus:border-emerald-500/50 focus:outline-none"
              />
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2.5 border-t border-[var(--surface-hairline)] bg-[var(--surface-subtle)] px-6 py-3.5">
          <Button type="button" variant="ghost" size="sm" onClick={onClose}>
            {cancelLabel}
          </Button>
          <Button
            type="submit"
            size="sm"
            variant={variant === 'destructive' ? 'destructive' : 'default'}
            disabled={!canSubmit}
          >
            {confirmLabel}
          </Button>
        </div>
      </form>
    </div>
  );
}
