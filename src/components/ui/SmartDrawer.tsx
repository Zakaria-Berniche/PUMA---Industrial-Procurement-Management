import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown
} from 'lucide-react';
import { cn } from '../../lib/utils';
import { useStore } from '../../store/useStore';
import {
  SmartDrawerGroupContext,
  formatSmartTimestamp,
  useSmartDrawerGroup,
  type SmartDrawerMeta,
  type SmartDrawerVisualState
} from './smartDrawerContext';

export interface SmartDrawerProps {
  /** Stable identifier inside a SmartDrawerGroup (auto-generated if omitted). */
  id?: string;
  /** Section title displayed on the collapsed header row. */
  title: string;
  /** Signals a change since the user's last visit (Active state). */
  hasChange?: boolean;
  /** Signals an SLA alert, anomaly, or blocking action required (Critical state — auto-opens). */
  hasAlert?: boolean;
  /** Concise badge label for the Critical state (e.g. "SLA dépassé", "Bloqué", "Action requise"). */
  alertLabel?: string;
  /** Single-line summary of the latest valid information/step shown on the closed row. */
  lastStep?: React.ReactNode;
  /** Short timestamp (ISO string, Date, or pre-formatted label). */
  updatedAt?: string | Date | null;
  /** Total item count displayed as a discreet "Voir tout (N)" pill. */
  totalItems?: number;
  /** Optional explicit initial open override. */
  defaultOpen?: boolean;
  /** Heavy content (charts, matrices, full tables): at most one heavy drawer stays open at a time inside a SmartDrawerGroup. */
  heavy?: boolean;
  /** Optional leading icon rendered with state-calibrated opacity & weight. */
  icon?: React.ReactNode;
  /** Optional persistent tracking key so opening marks the current fingerprint as "seen" for future loads. */
  seenKey?: string;
  /** Data version/fingerprint paired with seenKey (when it changes, hasChange re-arms automatically). */
  changeFingerprint?: string;
  /** Optional callback fired whenever the drawer opens or closes. */
  onToggle?: (isOpen: boolean) => void;
  /** Optional container class overrides. */
  className?: string;
  /** Optional expanded body class overrides. */
  bodyClassName?: string;
  /** Optional test identifier. */
  testId?: string;
  /** Detailed content / full history — lazily mounted only when expanded. */
  children: React.ReactNode;
}

export interface SmartDrawerGroupHandle {
  openDrawer: (id: string) => void;
  toggleDrawer: (id: string, nextOpen: boolean) => void;
  collapseAll: () => void;
  expandActive: () => void;
}

/**
 * Coordinates a set of SmartDrawers inside an XL Modal:
 * - Enforces at most ONE open `heavy` drawer at a time (anti-infinite-scroll law).
 * - Exposes global discreet controls: "Tout replier" & "Déplier actifs".
 */
export function SmartDrawerGroup({
  children,
  className,
  groupRef
}: {
  children: React.ReactNode;
  className?: string;
  groupRef?: React.MutableRefObject<SmartDrawerGroupHandle | null>;
}) {
  const [registry, setRegistry] = useState<Record<string, SmartDrawerMeta>>({});
  const registryRef = useRef<Record<string, SmartDrawerMeta>>({});
  const [openMap, setOpenMap] = useState<Record<string, boolean>>({});
  const initializedRef = useRef<Set<string>>(new Set());

  const registerDrawer = useCallback((meta: SmartDrawerMeta) => {
    registryRef.current = { ...registryRef.current, [meta.id]: meta };
    setRegistry((prev) => ({ ...prev, [meta.id]: meta }));

    setOpenMap((prev) => {
      if (initializedRef.current.has(meta.id)) return prev;
      initializedRef.current.add(meta.id);
      const shouldStartOpen = meta.defaultOpen ?? meta.state === 'critical';
      if (!shouldStartOpen) return { ...prev, [meta.id]: false };

      if (meta.heavy) {
        const hasOpenHeavy = Object.entries(prev).some(
          ([otherId, open]) => open && otherId !== meta.id && registryRef.current[otherId]?.heavy
        );
        if (hasOpenHeavy) return { ...prev, [meta.id]: false };
      }
      return { ...prev, [meta.id]: true };
    });

    return () => {
      initializedRef.current.delete(meta.id);
      const nextRef = { ...registryRef.current };
      delete nextRef[meta.id];
      registryRef.current = nextRef;
      setRegistry((prev) => {
        if (!(meta.id in prev)) return prev;
        const next = { ...prev };
        delete next[meta.id];
        return next;
      });
      setOpenMap((prev) => {
        if (!(meta.id in prev)) return prev;
        const next = { ...prev };
        delete next[meta.id];
        return next;
      });
    };
  }, []);

  const updateDrawerMeta = useCallback((meta: SmartDrawerMeta) => {
    const existing = registryRef.current[meta.id];
    if (
      existing &&
      existing.state === meta.state &&
      existing.heavy === meta.heavy &&
      existing.defaultOpen === meta.defaultOpen
    ) {
      return;
    }
    const escalatedToCritical = existing && existing.state !== 'critical' && meta.state === 'critical';
    registryRef.current = { ...registryRef.current, [meta.id]: meta };
    setRegistry((prev) => ({ ...prev, [meta.id]: meta }));

    if (escalatedToCritical) {
      setOpenMap((prev) => {
        if (prev[meta.id] === true) return prev;
        const next = { ...prev, [meta.id]: true };
        if (meta.heavy) {
          for (const otherId of Object.keys(registryRef.current)) {
            if (otherId !== meta.id && registryRef.current[otherId]?.heavy) {
              next[otherId] = false;
            }
          }
        }
        return next;
      });
    }
  }, []);

  const toggleDrawer = useCallback((id: string, nextOpen: boolean) => {
    setOpenMap((prev) => {
      const next: Record<string, boolean> = { ...prev, [id]: nextOpen };
      // Single heavy drawer open at a time
      if (nextOpen && registryRef.current[id]?.heavy) {
        for (const otherId of Object.keys(registryRef.current)) {
          if (otherId !== id && registryRef.current[otherId]?.heavy) {
            next[otherId] = false;
          }
        }
      }
      return next;
    });
  }, []);

  const collapseAll = useCallback(() => {
    setOpenMap((prev) => {
      const next: Record<string, boolean> = {};
      for (const id of Object.keys(prev)) next[id] = false;
      for (const id of Object.keys(registryRef.current)) next[id] = false;
      return next;
    });
  }, []);

  const expandActive = useCallback(() => {
    setOpenMap(() => {
      const next: Record<string, boolean> = {};
      let heavyOpened = false;
      // Prioritize critical drawers first when choosing the single allowed heavy drawer
      const sortedEntries = Object.values(registryRef.current).sort((a, b) => {
        const rank = (s: SmartDrawerVisualState) => (s === 'critical' ? 0 : s === 'active' ? 1 : 2);
        return rank(a.state) - rank(b.state);
      });

      for (const meta of sortedEntries) {
        const isRelevant = meta.state === 'critical' || meta.state === 'active';
        if (!isRelevant) {
          next[meta.id] = false;
          continue;
        }
        if (meta.heavy) {
          if (!heavyOpened) {
            next[meta.id] = true;
            heavyOpened = true;
          } else {
            next[meta.id] = false;
          }
        } else {
          next[meta.id] = true;
        }
      }
      return next;
    });
  }, []);

  const stats = useMemo(() => {
    const list = Object.values(registry);
    let openCount = 0;
    let activeCount = 0;
    let criticalCount = 0;
    for (const item of list) {
      if (openMap[item.id]) openCount += 1;
      if (item.state === 'critical') criticalCount += 1;
      else if (item.state === 'active') activeCount += 1;
    }
    return { openCount, activeCount, criticalCount, totalCount: list.length };
  }, [registry, openMap]);

  useEffect(() => {
    if (!groupRef) return;
    groupRef.current = {
      openDrawer: (id: string) => toggleDrawer(id, true),
      toggleDrawer,
      collapseAll,
      expandActive
    };
    return () => {
      groupRef.current = null;
    };
  }, [groupRef, toggleDrawer, collapseAll, expandActive]);

  const contextValue = useMemo(
    () => ({
      isDrawerOpen: (id: string) => openMap[id],
      registerDrawer,
      updateDrawerMeta,
      toggleDrawer,
      collapseAll,
      expandActive,
      ...stats
    }),
    [openMap, registerDrawer, updateDrawerMeta, toggleDrawer, collapseAll, expandActive, stats]
  );

  return (
    <SmartDrawerGroupContext.Provider value={contextValue}>
      <div className={className}>{children}</div>
    </SmartDrawerGroupContext.Provider>
  );
}

/**
 * Discreet global SmartDrawer controls placed at the top of XL Modals:
 * "Tout replier" & "Déplier actifs" without cluttering the fixed modal header.
 */
export function SmartDrawerToolbar({
  leftSlot,
  rightSlot,
  className
}: {
  leftSlot?: React.ReactNode;
  rightSlot?: React.ReactNode;
  className?: string;
}) {
  const group = useSmartDrawerGroup();
  if (!group) return null;

  const relevantCount = group.activeCount + group.criticalCount;

  return (
    <div
      className={cn(
        'flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--surface-hairline)] bg-[var(--surface-subtle)]/75 px-5 py-1.5 text-[11px]',
        className
      )}
    >
      <div className="flex min-w-0 items-center gap-2 text-slate-400">
        {leftSlot || (
          <span className="truncate opacity-80 tabular-nums">
            {group.criticalCount > 0 ? (
              <span className="font-medium text-red-600">
                {group.criticalCount} critique{group.criticalCount > 1 ? 's' : ''}
              </span>
            ) : null}
            {group.criticalCount > 0 && group.activeCount > 0 ? ' · ' : null}
            {group.activeCount > 0 ? (
              <span className="font-medium text-emerald-700">
                {group.activeCount} actif{group.activeCount > 1 ? 's' : ''}
              </span>
            ) : null}
            {relevantCount === 0 ? 'Toutes les sections sont à jour' : null}
          </span>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          onClick={group.expandActive}
          disabled={relevantCount === 0}
          className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg px-2 text-[11px] font-medium text-slate-400 transition-colors hover:bg-[var(--surface-glass-strong)] hover:text-[var(--foreground)] disabled:cursor-not-allowed disabled:opacity-40"
        >
          <ChevronsUpDown className="h-3 w-3" aria-hidden="true" />
          <span>Déplier actifs</span>
          {relevantCount > 0 && (
            <span className="rounded-full bg-[var(--surface-glass-strong)] px-1.5 text-[10px] tabular-nums">
              {relevantCount}
            </span>
          )}
        </button>
        <span className="h-3 w-px bg-[var(--surface-hairline)]" aria-hidden="true" />
        <button
          type="button"
          onClick={group.collapseAll}
          disabled={group.openCount === 0}
          className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg px-2 text-[11px] font-medium text-slate-400 transition-colors hover:bg-[var(--surface-glass-strong)] hover:text-[var(--foreground)] disabled:cursor-not-allowed disabled:opacity-40"
        >
          <ChevronsDownUp className="h-3 w-3" aria-hidden="true" />
          <span>Tout replier</span>
        </button>
        {rightSlot && (
          <>
            <span className="h-3 w-px bg-[var(--surface-hairline)]" aria-hidden="true" />
            {rightSlot}
          </>
        )}
      </div>
    </div>
  );
}

/**
 * State-Driven Smart Accordion (PUMA UI/UX Law):
 * - Dormant (!hasChange && !hasAlert): closed, compact 36-40px height, 11-12px muted text, no bold.
 * - Active (hasChange): closed by default, crisp 14px text-[var(--foreground)] lastStep, discreet "Nouveau" / "Voir tout (N)" badges.
 * - Critical (hasAlert): auto-opened with discreet left colored accent and priority alert pill.
 * - Lazy-mounts children only when expanded and records seen version so unchanged drawers return dormant on next visit.
 */
export function SmartDrawer({
  id,
  title,
  hasChange = false,
  hasAlert = false,
  alertLabel,
  lastStep,
  updatedAt,
  totalItems,
  defaultOpen,
  heavy = false,
  icon,
  seenKey,
  changeFingerprint,
  onToggle,
  className,
  bodyClassName,
  testId,
  children
}: SmartDrawerProps) {
  const reactId = useId();
  const drawerId = id || reactId;
  const triggerId = `${drawerId}-trigger`;
  const panelId = `${drawerId}-panel`;

  const group = useSmartDrawerGroup();
  const markDrawerSeen = useStore((s) => s.markDrawerSeen);
  const seenVersion = useStore((s) => (seenKey ? s.seenDrawerVersions[seenKey] : undefined));

  // Snapshot seen state on mount so opening during this visit marks it seen for the NEXT load
  // without causing an abrupt visual jump while the user is actively reading.
  const [seenOnMount] = useState(() => Boolean(seenKey && changeFingerprint && seenVersion === changeFingerprint));
  const [lastFingerprint, setLastFingerprint] = useState(changeFingerprint);
  const [wasSeenThisVisit, setWasSeenThisVisit] = useState(seenOnMount);

  if (changeFingerprint !== lastFingerprint) {
    setLastFingerprint(changeFingerprint);
    setWasSeenThisVisit(Boolean(seenKey && changeFingerprint && seenVersion === changeFingerprint));
  }

  const effectiveHasChange = Boolean(hasChange) && !wasSeenThisVisit;
  const visualState: SmartDrawerVisualState = hasAlert
    ? 'critical'
    : effectiveHasChange
      ? 'active'
      : 'dormant';

  // Local fallback state when rendered outside a SmartDrawerGroup
  const [localOpen, setLocalOpen] = useState<boolean>(() => defaultOpen ?? visualState === 'critical');

  const registerDrawer = group?.registerDrawer;
  const updateDrawerMeta = group?.updateDrawerMeta;
  const initialMetaRef = useRef<SmartDrawerMeta>({
    id: drawerId,
    state: visualState,
    heavy,
    defaultOpen
  });

  useEffect(() => {
    if (!registerDrawer) return;
    return registerDrawer({
      ...initialMetaRef.current,
      id: drawerId
    });
  }, [registerDrawer, drawerId]);

  useEffect(() => {
    if (!updateDrawerMeta) return;
    updateDrawerMeta({
      id: drawerId,
      state: visualState,
      heavy,
      defaultOpen
    });
  }, [updateDrawerMeta, drawerId, visualState, heavy, defaultOpen]);

  const groupOpen = group ? group.isDrawerOpen(drawerId) : undefined;
  const isOpen = group ? (groupOpen ?? (defaultOpen ?? visualState === 'critical')) : localOpen;

  // Persist "seen" whenever the drawer transitions from closed -> open (covers both direct click & "Déplier actifs")
  const prevIsOpenRef = useRef<boolean>(isOpen);
  useEffect(() => {
    const wasOpen = prevIsOpenRef.current;
    prevIsOpenRef.current = isOpen;
    if (!wasOpen && isOpen) {
      if (seenKey && changeFingerprint) {
        markDrawerSeen(seenKey, changeFingerprint);
      }
      onToggle?.(true);
    } else if (wasOpen && !isOpen) {
      onToggle?.(false);
    }
  }, [isOpen, seenKey, changeFingerprint, markDrawerSeen, onToggle]);

  const formattedTime = useMemo(() => formatSmartTimestamp(updatedAt), [updatedAt]);

  const handleToggle = () => {
    const nextOpen = !isOpen;
    if (group) {
      group.toggleDrawer(drawerId, nextOpen);
    } else {
      setLocalOpen(nextOpen);
    }
    if (nextOpen && seenKey && changeFingerprint) {
      markDrawerSeen(seenKey, changeFingerprint);
    }
  };

  const isDormant = visualState === 'dormant';
  const isActive = visualState === 'active';
  const isCritical = visualState === 'critical';
  const leadingIcon = icon || (isCritical ? <AlertCircle className="h-3.5 w-3.5" /> : null);

  const containerClass = isCritical
    ? 'liquid-glass rounded-xl border border-red-500/30 border-l-[3px] border-l-red-500 bg-red-500/[0.025]'
    : isActive
      ? 'liquid-glass rounded-xl border border-[var(--surface-hairline-strong)] transition-colors hover:border-emerald-500/35'
      : 'rounded-xl border border-[var(--surface-hairline)] bg-[var(--surface-subtle)]/55 transition-colors hover:border-[var(--surface-hairline-strong)]';

  return (
    <section
      data-smart-drawer-state={visualState}
      data-smart-drawer-heavy={heavy ? 'true' : 'false'}
      data-testid={testId}
      className={cn(!isOpen && 'overflow-hidden', containerClass, className)}
    >
      <button
        id={triggerId}
        type="button"
        aria-expanded={isOpen}
        aria-controls={panelId}
        onClick={handleToggle}
        className={cn(
          'flex w-full cursor-pointer items-center justify-between gap-3 text-left transition-colors hover:bg-[var(--surface-subtle)]/80',
          isOpen ? 'rounded-t-xl' : 'rounded-xl',
          isDormant ? 'min-h-[38px] px-3.5 py-1.5' : 'min-h-[48px] px-4 py-2.5'
        )}
      >
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          {/* Leading state icon (rendered only when an icon or critical cue is present) */}
          {leadingIcon && (
            <span
              className={cn(
                'flex shrink-0 items-center justify-center',
                isCritical
                  ? 'h-6 w-6 rounded-lg bg-red-500/12 text-red-600'
                  : isActive
                    ? 'h-6 w-6 rounded-lg bg-emerald-500/12 text-emerald-600'
                    : 'h-5 w-5 text-slate-400 opacity-65'
              )}
              aria-hidden="true"
            >
              {leadingIcon}
            </span>
          )}

          {/* Title + Latest valid step (reduced-noise typography hierarchy) */}
          <div className="flex min-w-0 flex-1 items-baseline gap-2.5 overflow-hidden">
            <span
              className={cn(
                'shrink-0 truncate',
                isDormant
                  ? 'text-xs font-normal text-slate-400 opacity-85'
                  : isCritical
                    ? 'text-sm font-medium text-[var(--foreground)]'
                    : 'text-sm font-medium text-[var(--foreground)]'
              )}
            >
              {title}
            </span>

            {lastStep !== undefined && lastStep !== null && lastStep !== '' && (
              <>
                <span className="shrink-0 text-[11px] text-slate-400 opacity-45" aria-hidden="true">
                  ·
                </span>
                <span
                  className={cn(
                    'min-w-0 flex-1 truncate',
                    isDormant
                      ? 'text-[11px] font-normal text-slate-400 opacity-70'
                      : 'text-sm font-normal text-[var(--foreground)]/90'
                  )}
                >
                  {lastStep}
                </span>
              </>
            )}
          </div>
        </div>

        {/* Right metadata: discreet state badge, item count, short timestamp, chevron */}
        <div className="flex shrink-0 items-center gap-2">
          {isCritical && (
            <span className="inline-flex items-center gap-1 rounded-full bg-red-500/12 px-2 py-0.5 text-[10px] font-semibold text-red-700">
              <span className="h-1.5 w-1.5 rounded-full bg-red-500" aria-hidden="true" />
              {alertLabel || 'Action requise'}
            </span>
          )}

          {isActive && (
            <span className="rounded-full bg-emerald-500/12 px-2 py-0.5 text-[10px] font-medium text-emerald-700">
              Nouveau
            </span>
          )}

          {typeof totalItems === 'number' && totalItems > 0 && (
            <span
              className={cn(
                'rounded-full px-2 py-0.5 tabular-nums',
                isDormant
                  ? 'bg-[var(--surface-subtle)] text-[10px] font-normal text-slate-400 opacity-75'
                  : 'bg-[var(--surface-subtle)] text-[11px] font-medium text-slate-300'
              )}
            >
              Voir tout ({totalItems})
            </span>
          )}

          {formattedTime && (
            <time
              className={cn(
                'shrink-0 font-mono tabular-nums',
                isDormant
                  ? 'text-[11px] font-normal text-slate-400 opacity-65'
                  : 'text-[11px] font-normal text-slate-400 opacity-80'
              )}
            >
              {formattedTime}
            </time>
          )}

          {isOpen ? (
            <ChevronDown className={cn('shrink-0 text-slate-400', isDormant ? 'h-3.5 w-3.5' : 'h-4 w-4')} aria-hidden="true" />
          ) : (
            <ChevronRight className={cn('shrink-0 text-slate-400', isDormant ? 'h-3.5 w-3.5' : 'h-4 w-4')} aria-hidden="true" />
          )}
        </div>
      </button>

      {/* Lazy-mounted body: only rendered when expanded */}
      {isOpen && (
        <div
          id={panelId}
          role="region"
          aria-labelledby={triggerId}
          className={cn(
            'rounded-b-xl border-t border-[var(--surface-hairline)] bg-[var(--surface-glass-strong)]/60 p-4 animate-in fade-in duration-150',
            bodyClassName
          )}
        >
          {children}
        </div>
      )}
    </section>
  );
}
