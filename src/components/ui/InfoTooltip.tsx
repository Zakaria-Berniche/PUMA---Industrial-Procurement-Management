import React, { useEffect, useRef, useState } from 'react';
import { HelpCircle, Info, X } from 'lucide-react';
import { useStore } from '../../store/useStore';

interface InfoTooltipProps {
  title: string;
  definition: string;
  impact: string;
  howTo?: string;
  method?: string;
  children?: React.ReactNode;
}

/**
 * Apple Liquid Glass contextual help badge.
 * Always clickable for "Comment ça marche" micro-explanations and automatically
 * highlighted when Mode Découverte (isLearningMode) is enabled.
 */
export function InfoTooltip({ title, definition, impact, howTo, method }: InfoTooltipProps) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const { isLearningMode } = useStore();

  useEffect(() => {
    if (!isOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen]);

  return (
    <div ref={containerRef} className="relative inline-flex items-center">
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setIsOpen((prev) => !prev);
        }}
        aria-expanded={isOpen}
        aria-label={`Aide contextuelle : ${title}`}
        title={`Comment ça marche : ${title}`}
        className={`relative ml-1.5 inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-full transition-all duration-150 ${
          isLearningMode
            ? 'bg-blue-500/18 text-blue-600 dark:text-blue-300 ring-2 ring-blue-500/45 shadow-sm'
            : isOpen
              ? 'bg-blue-500/15 text-blue-600 dark:text-blue-300'
              : 'text-slate-400 hover:bg-[var(--surface-subtle)] hover:text-blue-600 dark:hover:text-blue-400'
        }`}
      >
        {isLearningMode && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 rounded-full bg-blue-500/25 animate-ping"
          />
        )}
        {isLearningMode ? (
          <HelpCircle className="relative h-3.5 w-3.5" aria-hidden="true" />
        ) : (
          <Info className="relative h-3.5 w-3.5" aria-hidden="true" />
        )}
      </button>

      {isOpen && (
        <div
          role="dialog"
          aria-label={`Explication : ${title}`}
          onClick={(e) => e.stopPropagation()}
          className="liquid-glass-strong absolute bottom-full left-1/2 z-[120] mb-2.5 w-72 max-w-[85vw] -translate-x-1/2 rounded-2xl p-4 text-left animate-in fade-in zoom-in-95 duration-150"
        >
          <div className="mb-3 flex items-start justify-between gap-2 border-b border-[var(--surface-hairline)] pb-2.5">
            <div className="flex items-center gap-2">
              <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-blue-500/15 text-blue-600 dark:text-blue-400">
                <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
              </div>
              <h4 className="text-xs font-semibold text-slate-50 leading-snug">{title}</h4>
            </div>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              aria-label="Fermer l'aide"
              className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-full text-slate-400 hover:bg-[var(--surface-subtle)] hover:text-slate-50"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          <div className="space-y-2.5">
            <div>
              <p className="mb-0.5 text-[10px] font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                À quoi ça sert
              </p>
              <p className="text-xs leading-relaxed text-slate-200">{definition}</p>
            </div>

            {howTo && (
              <div>
                <p className="mb-0.5 text-[10px] font-semibold uppercase tracking-wider text-violet-600 dark:text-violet-400">
                  Comment l’utiliser
                </p>
                <p className="text-xs leading-relaxed text-slate-200">{howTo}</p>
              </div>
            )}

            <div>
              <p className="mb-0.5 text-[10px] font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                Impact métier
              </p>
              <p className="text-xs leading-relaxed text-slate-200">{impact}</p>
            </div>

            {method && (
              <div className="rounded-lg bg-[var(--surface-subtle)] px-2.5 py-1.5">
                <p className="mb-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">Méthode</p>
                <p className="font-mono text-[11px] text-slate-300">{method}</p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
