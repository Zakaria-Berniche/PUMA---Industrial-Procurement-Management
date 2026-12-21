import React, { useEffect } from 'react';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';

export type ToastType = 'success' | 'error' | 'info' | 'warning';

interface ToastProps {
  message: string;
  type: ToastType;
  onClose: () => void;
}

export function Toast({ message, type, onClose }: ToastProps) {
  useEffect(() => {
    const timer = setTimeout(onClose, 4500);
    return () => clearTimeout(timer);
  }, [onClose]);

  const icons = {
    success: <CheckCircle2 className="h-4.5 w-4.5 text-emerald-500" aria-hidden="true" />,
    error: <AlertCircle className="h-4.5 w-4.5 text-red-500" aria-hidden="true" />,
    info: <Info className="h-4.5 w-4.5 text-blue-500" aria-hidden="true" />,
    warning: <AlertCircle className="h-4.5 w-4.5 text-amber-500" aria-hidden="true" />
  };

  const accents = {
    success: 'border-emerald-500/25',
    error: 'border-red-500/25',
    info: 'border-blue-500/25',
    warning: 'border-amber-500/25'
  };

  return (
    <div
      role="status"
      aria-live="polite"
      className={`liquid-glass-strong fixed bottom-5 right-5 z-[100] flex max-w-md items-center gap-3 rounded-2xl border px-4 py-3 animate-in slide-in-from-bottom-4 fade-in duration-200 ${accents[type]}`}
    >
      <div className="shrink-0">{icons[type]}</div>
      <p className="text-sm font-medium text-slate-100">{message}</p>
      <button
        type="button"
        onClick={onClose}
        aria-label="Fermer la notification"
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-slate-400 transition-colors hover:bg-[var(--surface-subtle)] hover:text-slate-50"
      >
        <X className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  );
}
