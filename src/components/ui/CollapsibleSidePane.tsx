import React, { useEffect, useId, useRef, useState } from 'react';
import { PanelRightClose, PanelRightOpen } from 'lucide-react';
import { cn } from '../../lib/utils';

export type RailIndicatorTone = 'emerald' | 'amber' | 'red';

export interface CollapsibleSidePaneRailItem {
  id: string;
  label: string;
  icon: React.ReactNode;
  badgeCount?: number;
  indicatorTone?: RailIndicatorTone | null;
  onClick: () => void;
  testId?: string;
}

export interface CollapsibleSidePaneProps {
  /** Controlled open state (starts false so the right pane is collapsed by default). */
  isOpen: boolean;
  onOpenChange: (nextOpen: boolean) => void;
  /** Visible title shown on the collapsed rail and default expanded header. */
  title: string;
  /** Accessible landmark label for the expanded pane. */
  ariaLabel?: string;
  /** Optional count badge shown on the collapsed rail when no railItems are provided. */
  badgeCount?: number;
  /** Optional compact metadata shown vertically on the collapsed rail (e.g. "~5j"). */
  collapsedMeta?: string;
  /** Optional colored dot on the collapsed rail (e.g. amber when customized, red on alert). */
  railIndicatorTone?: RailIndicatorTone | null;
  /** Optional vertical quick-access icon shortcuts on the collapsed rail. */
  railItems?: CollapsibleSidePaneRailItem[];
  /** Optional custom header content placed on the left of the collapse button inside the expanded pane. */
  headerContent?: React.ReactNode;
  /** Optional sub-header slot (e.g. block picker) placed between the pane header and scrollable body. */
  subHeader?: React.ReactNode;
  /** Width classes for the expanded split-pane on >= xl viewports. */
  expandedWidthClassName?: string;
  /** Additional classes for the expanded pane container. */
  paneClassName?: string;
  /** Additional classes for the scrollable body inside the expanded pane. */
  bodyClassName?: string;
  /** Optional test ID prefix for deterministic UI testing. */
  testId?: string;
  children: React.ReactNode;
}

const INDICATOR_DOT_CLASS: Record<RailIndicatorTone, string> = {
  emerald: 'bg-emerald-500',
  amber: 'bg-amber-500',
  red: 'bg-red-500'
};

const INDICATOR_BADGE_CLASS: Record<RailIndicatorTone, string> = {
  emerald: 'border-emerald-500/35 bg-emerald-500/15 text-emerald-700',
  amber: 'border-amber-500/35 bg-amber-500/15 text-amber-800',
  red: 'border-red-500/35 bg-red-500/15 text-red-700'
};

/**
 * Reusable internal right-side collapsible pane for PUMA XL Modals (Option A):
 * - Starts collapsed by default into a compact 48px vertical rail pinned to the right edge.
 * - On >= xl viewports (1280px+): smoothly slides open as a side-by-side split-pane.
 * - On < xl viewports: smoothly slides open as an internal modal overlay with soft backdrop.
 * - Lazily mounts content while open (with a 220ms unmount grace period for smooth close animation)
 *   and sets native `inert` on hidden regions so modal Tab focus-traps never leak.
 */
export function CollapsibleSidePane({
  isOpen,
  onOpenChange,
  title,
  ariaLabel,
  badgeCount,
  collapsedMeta,
  railIndicatorTone,
  railItems,
  headerContent,
  subHeader,
  expandedWidthClassName = 'xl:w-[440px] 2xl:w-[500px]',
  paneClassName,
  bodyClassName,
  testId,
  children
}: CollapsibleSidePaneProps) {
  const panelId = useId();
  const railRef = useRef<HTMLDivElement>(null);
  const paneRef = useRef<HTMLElement>(null);
  const [keepMountedForClose, setKeepMountedForClose] = useState(isOpen);
  if (isOpen && !keepMountedForClose) {
    setKeepMountedForClose(true);
  }

  useEffect(() => {
    if (isOpen || !keepMountedForClose) return;
    const timer = window.setTimeout(() => {
      setKeepMountedForClose(false);
    }, 220);
    return () => window.clearTimeout(timer);
  }, [isOpen, keepMountedForClose]);

  // Keep native `inert` attribute synchronized so hidden regions are excluded from keyboard & pointer interaction.
  useEffect(() => {
    const syncInert = (el: HTMLElement | null, isInert: boolean) => {
      if (!el) return;
      el.inert = isInert;
      if (isInert) {
        el.setAttribute('inert', '');
      } else {
        el.removeAttribute('inert');
      }
    };
    syncInert(paneRef.current, !isOpen);
    syncInert(railRef.current, isOpen);
  }, [isOpen]);

  const shouldRenderBody = isOpen || keepMountedForClose;
  const hasRailItems = Boolean(railItems && railItems.length > 0);

  return (
    <>
      {/* Internal overlay backdrop for viewports < xl (1280px) */}
      {isOpen && (
        <div
          aria-hidden="true"
          data-testid={testId ? `${testId}-overlay-backdrop` : undefined}
          onClick={() => onOpenChange(false)}
          className="absolute inset-0 z-20 bg-[rgba(11,18,32,0.22)] backdrop-blur-[1px] animate-in fade-in duration-150 xl:hidden"
        />
      )}

      {/* Collapsed vertical right rail (48px) */}
      <div
        ref={railRef}
        aria-hidden={isOpen}
        data-testid={testId ? `${testId}-rail` : undefined}
        data-pane-open={isOpen ? 'true' : 'false'}
        className={cn(
          'relative z-10 flex shrink-0 flex-col border-l border-[var(--surface-hairline)] bg-[var(--surface-subtle)]/80 transition-[width,opacity] duration-200 ease-out motion-reduce:transition-none',
          isOpen
            ? 'w-12 opacity-40 xl:pointer-events-none xl:w-0 xl:overflow-hidden xl:border-l-0 xl:opacity-0'
            : 'w-12 opacity-100'
        )}
      >
        {hasRailItems ? (
          <div className="flex h-full flex-col items-center py-2.5">
            <button
              type="button"
              aria-expanded={isOpen}
              aria-controls={panelId}
              aria-label={`Ouvrir le volet ${title}`}
              title={`Ouvrir ${title}`}
              data-testid={testId ? `${testId}-open-btn` : undefined}
              onClick={() => onOpenChange(true)}
              className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl text-slate-400 transition-colors hover:bg-[var(--surface-glass-strong)] hover:text-emerald-600"
            >
              <PanelRightOpen className="h-4.5 w-4.5" aria-hidden="true" />
            </button>

            <span className="my-2 h-px w-6 shrink-0 bg-[var(--surface-hairline-strong)]" aria-hidden="true" />

            <div className="flex flex-col items-center gap-1.5">
              {railItems!.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  title={item.label}
                  aria-label={`${item.label}${typeof item.badgeCount === 'number' && item.badgeCount > 0 ? ` (${item.badgeCount})` : ''}`}
                  data-testid={item.testId}
                  onClick={item.onClick}
                  className="relative flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl text-slate-400 transition-colors hover:bg-[var(--surface-glass-strong)] hover:text-[var(--foreground)]"
                >
                  {item.icon}
                  {typeof item.badgeCount === 'number' && item.badgeCount > 0 ? (
                    <span
                      className={cn(
                        'absolute -right-0.5 -top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full border px-1 text-[9px] font-semibold tabular-nums leading-none',
                        item.indicatorTone
                          ? INDICATOR_BADGE_CLASS[item.indicatorTone]
                          : 'border-[var(--surface-hairline-strong)] bg-[var(--surface-glass-strong)] text-[var(--foreground)]'
                      )}
                    >
                      {item.badgeCount > 99 ? '99+' : item.badgeCount}
                    </span>
                  ) : item.indicatorTone ? (
                    <span
                      aria-hidden="true"
                      className={cn(
                        'absolute right-1.5 top-1.5 h-2 w-2 rounded-full ring-2 ring-[var(--surface-glass-strong)]',
                        INDICATOR_DOT_CLASS[item.indicatorTone]
                      )}
                    />
                  ) : null}
                </button>
              ))}
            </div>

            <button
              type="button"
              aria-expanded={isOpen}
              aria-controls={panelId}
              aria-label={`Déplier ${title}`}
              title={`Déplier ${title}`}
              onClick={() => onOpenChange(true)}
              className="mt-3 flex min-h-0 flex-1 w-full cursor-pointer items-end justify-center pb-3 text-slate-400 transition-colors hover:text-[var(--foreground)]"
            >
              <span className="select-none text-[11px] font-semibold tracking-wide [writing-mode:vertical-rl] rotate-180">
                {title}
              </span>
            </button>
          </div>
        ) : (
          <button
            type="button"
            aria-expanded={isOpen}
            aria-controls={panelId}
            aria-label={`Ouvrir le volet ${title}`}
            title={`Ouvrir ${title}`}
            data-testid={testId ? `${testId}-open-btn` : undefined}
            onClick={() => onOpenChange(true)}
            className="group flex h-full w-full cursor-pointer flex-col items-center gap-3 py-3 text-slate-400 transition-colors hover:bg-[var(--surface-glass)]/85 hover:text-[var(--foreground)]"
          >
            <span className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-colors group-hover:bg-[var(--surface-glass-strong)] group-hover:text-emerald-600">
              <PanelRightOpen className="h-4.5 w-4.5" aria-hidden="true" />
              {railIndicatorTone && (
                <span
                  aria-hidden="true"
                  className={cn(
                    'absolute right-1 top-1 h-2 w-2 rounded-full ring-2 ring-[var(--surface-glass-strong)]',
                    INDICATOR_DOT_CLASS[railIndicatorTone]
                  )}
                />
              )}
            </span>

            {typeof badgeCount === 'number' && (
              <span
                className={cn(
                  'inline-flex h-5 min-w-[22px] shrink-0 items-center justify-center rounded-full px-1.5 text-[11px] font-semibold tabular-nums',
                  railIndicatorTone === 'amber'
                    ? 'bg-amber-500/15 text-amber-800'
                    : railIndicatorTone === 'red'
                      ? 'bg-red-500/15 text-red-700'
                      : 'bg-emerald-500/14 text-emerald-700'
                )}
              >
                {badgeCount}
              </span>
            )}

            <span className="select-none text-xs font-semibold tracking-wide text-[var(--foreground)]/85 [writing-mode:vertical-rl] rotate-180">
              {title}
            </span>

            {collapsedMeta && (
              <span className="mt-auto pb-1 text-[10px] font-medium text-slate-400 tabular-nums [writing-mode:vertical-rl] rotate-180">
                {collapsedMeta}
              </span>
            )}
          </button>
        )}
      </div>

      {/* Sliding right pane:
          - < xl: internal overlay sliding from the right edge (zero layout shift on main pane)
          - >= xl: smooth in-flow split-pane pushing the main pane to the left */}
      <aside
        id={panelId}
        ref={paneRef}
        aria-label={ariaLabel || title}
        aria-hidden={!isOpen}
        data-testid={testId ? `${testId}-panel` : undefined}
        data-pane-open={isOpen ? 'true' : 'false'}
        className={cn(
          'flex min-h-0 flex-col overflow-hidden bg-[var(--surface-glass-strong)] transition-[width,transform,opacity] duration-200 ease-out motion-reduce:transition-none',
          // Mobile / medium viewport (< xl): overlay sliding over right edge
          'absolute inset-y-0 right-0 z-30 w-[min(92%,460px)]',
          // Desktop (>= xl): in-flow split pane
          'xl:static xl:z-auto xl:shrink-0',
          isOpen
            ? cn(
                'translate-x-0 border-l border-[var(--surface-hairline-strong)] opacity-100 shadow-2xl xl:border-[var(--surface-hairline)] xl:shadow-none',
                expandedWidthClassName
              )
            : 'pointer-events-none translate-x-full border-l-0 opacity-0 shadow-none xl:w-0 xl:translate-x-0',
          paneClassName
        )}
      >
        {shouldRenderBody && (
          <div className="flex h-full min-h-0 w-full min-w-[320px] flex-col">
            {/* Sticky Pane Header with Collapse Button */}
            <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--surface-hairline)] bg-[var(--surface-glass)] px-4 py-2.5">
              <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                {headerContent || (
                  <span className="truncate text-xs font-semibold text-[var(--foreground)]">{title}</span>
                )}
              </div>
              <button
                type="button"
                onClick={() => onOpenChange(false)}
                aria-label={`Replier ${title}`}
                title={`Replier ${title}`}
                data-testid={testId ? `${testId}-close-btn` : undefined}
                className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-[var(--surface-subtle)] hover:text-[var(--foreground)]"
              >
                <PanelRightClose className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {subHeader}

            {/* Independently scrollable pane body */}
            <div className={cn('min-h-0 flex-1 overflow-y-auto custom-scrollbar', bodyClassName)}>
              {children}
            </div>
          </div>
        )}
      </aside>
    </>
  );
}
