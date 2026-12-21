import React, { useEffect } from 'react';
import { CheckCircle2, AlertCircle, Info, X, Undo2 } from 'lucide-react';

export type ToastType = 'success' | 'error' | 'info' | 'warning';

export interface ToastProps {
  message: string;
  type: ToastType;
  undoLabel?: string;
  onUndo?: () => void;
  durationMs?: number;
  onClose: () => void;
}

/**
 * Apple Liquid Glass feedback toast with optional 6-second Undo action.
 */
export function Toast({ message, type, undoLabel = 'Annuler', onUndo, durationMs, onClose }: ToastProps) {
  const effectiveDuration = durationMs ?? (onUndo ? 6500 : 4500);

  useEffect(() => {
    const timer = window.setTimeout(onClose, effectiveDuration);
    return () => window.clearTimeout(timer);
  }, [onClose, effectiveDuration, message]);

  const icons = {
    success: <CheckCircle2 className="h-4.5 w-4.5 text-emerald-500" aria-hidden="true" />,
    error: <AlertCircle className="h-4.5 w-4.5 text-red-500" aria-hidden="true" />,
    info: <Info className="h-4.5 w-4.5 text-blue-500" aria-hidden="true" />,
    warning: <AlertCircle className="h-4.5 w-4.5 text-amber-500" aria-hidden="true" />
  };

  const accents = {
    success: 'border-emerald-500/30',
    error: 'border-red-500/30',
    info: 'border-blue-500/30',
    warning: 'border-amber-500/30'
  };

  return (
    <div
      role="status"
      aria-live="polite"
      className={`liquid-glass-strong fixed bottom-6 right-6 z-[110] flex max-w-md items-center gap-3 rounded-2xl border px-4 py-3 animate-in slide-in-from-bottom-4 fade-in duration-200 ${accents[type]}`}
    >
      <div className="shrink-0">{icons[type]}</div>
      <p className="min-w-0 flex-1 text-sm font-medium text-slate-50">{message}</p>
      {onUndo && (
        <button
          type="button"
          onClick={() => {
            onUndo();
            onClose();
          }}
          className="inline-flex min-h-[34px] shrink-0 cursor-pointer items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-1 text-xs font-semibold text-white transition-colors hover:bg-emerald-500"
        >
          <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
          {undoLabel}
        </button>
      )}
      <button
        type="button"
        onClick={onClose}
        aria-label="Fermer la notification"
        className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-slate-400 transition-colors hover:bg-[var(--surface-subtle)] hover:text-slate-50"
      >
        <X className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  );
}
