import React, { useMemo, useState } from 'react';
import { addDays, format, isToday, parseISO } from 'date-fns';
import { fr } from 'date-fns/locale';
import {
  AlertCircle,
  ArrowRight,
  Building2,
  Calendar as CalendarIcon,
  CalendarClock,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileText,
  History,
  Layers,
  Lock,
  PauseCircle,
  Plus,
  Search,
  User as UserIcon,
  X
} from 'lucide-react';
import { Modal } from '../ui/Modal';
import { SmartDrawer, SmartDrawerGroup, SmartDrawerToolbar } from '../ui/SmartDrawer';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { useStore } from '../../store/useStore';
import {
  buildCompactOperationTimeline,
  computeOperationProgress,
  getFlowBadgeMeta
} from '../operations/operationsHelpers';
import { isObjectiveLaunched, isObjectiveLockedTerminal } from '../../lib/workflowStateMachine';
import {
  getCalendarSlaVisual,
  getMilestoneSlaVisual,
  isObjectiveCriticalDeadline,
  isObjectiveWaitingThirdParty,
  safeParseCalendarDate,
  sortCalendarDayObjectives,
  validateCalendarReschedule,
  type CalendarMilestone
} from './calendarHelpers';
import { isOverdueObjective } from '../dashboard/dashboardHelpers';
import type { Objective } from '../../types';

type DayQuickFilter = 'all' | 'overdue' | 'critical_48h' | 'paused' | 'comex';

interface CalendarDayModalProps {
  dayKey: string | null;
  isOpen: boolean;
  onClose: () => void;
  objectives: Objective[];
  milestones: CalendarMilestone[];
  nowMs: number;
  canCreate: boolean;
  canEdit: boolean;
  onOpenObjective: (taskId: string) => void;
  onCreateOnDate: (dayKey: string) => void;
  onRescheduleObjective: (objective: Objective, targetDate: Date, reason?: string) => Promise<boolean>;
}

/**
 * Zone C — Day Overview XL Full-Screen Modal (opened via "+N autres" or day count pill).
 * Follows PUMA UI/UX Law: .liquid-scrim backdrop-blur-md, z-[70] below Help (z-[115]),
 * Sticky Header & Footer, 2-column independently scrollable body (~65% list / ~35% SmartDrawers).
 */
export function CalendarDayModal(props: CalendarDayModalProps) {
  if (!props.isOpen || !props.dayKey) return null;
  return <CalendarDayModalContent key={props.dayKey} {...props} dayKey={props.dayKey} />;
}

function CalendarDayModalContent({
  dayKey,
  onClose,
  objectives,
  milestones,
  nowMs,
  canCreate,
  canEdit,
  onOpenObjective,
  onCreateOnDate,
  onRescheduleObjective
}: Omit<CalendarDayModalProps, 'dayKey'> & { dayKey: string }) {
  const { sites, users, workflowTemplates } = useStore();

  const [quickSearch, setQuickSearch] = useState('');
  const [quickFilter, setQuickFilter] = useState<DayQuickFilter>('all');
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const [draftDate, setDraftDate] = useState('');
  const [draftReason, setDraftReason] = useState('');
  const [rescheduleError, setRescheduleError] = useState<string | null>(null);
  const [savingDate, setSavingDate] = useState(false);

  const dayDate = useMemo(() => parseISO(dayKey), [dayKey]);
  const isCurrentDay = useMemo(() => !Number.isNaN(dayDate.getTime()) && isToday(dayDate), [dayDate]);
  const formattedDate = useMemo(
    () => (Number.isNaN(dayDate.getTime()) ? dayKey : format(dayDate, 'EEEE d MMMM yyyy', { locale: fr })),
    [dayDate, dayKey]
  );

  const siteMap = useMemo(() => new Map((sites || []).map((s) => [s.id, s])), [sites]);
  const userMap = useMemo(() => new Map((users || []).map((u) => [u.id, u])), [users]);

  const sortedDayObjectives = useMemo(() => sortCalendarDayObjectives(objectives, nowMs), [objectives, nowMs]);

  const filteredObjectives = useMemo(() => {
    const q = quickSearch.trim().toLowerCase();
    return sortedDayObjectives.filter((obj) => {
      if (quickFilter === 'overdue' && !isOverdueObjective(obj, nowMs) && obj.status !== 'Bloqué') return false;
      if (quickFilter === 'critical_48h' && !isObjectiveCriticalDeadline(obj, nowMs)) return false;
      if (quickFilter === 'paused' && !isObjectiveWaitingThirdParty(obj, nowMs)) return false;
      if (quickFilter === 'comex' && getFlowBadgeMeta(obj, workflowTemplates).category !== 'comex_import') return false;

      if (q) {
        const hay = [
          obj.title,
          obj.internalReference || '',
          obj.department,
          obj.type,
          siteMap.get(obj.siteId)?.name || '',
          userMap.get(obj.assigneeId)?.name || ''
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [sortedDayObjectives, quickFilter, quickSearch, nowMs, workflowTemplates, siteMap, userMap]);

  const focusedObjective = useMemo(() => {
    if (focusedId) {
      const exact = sortedDayObjectives.find((o) => o.id === focusedId);
      if (exact) return exact;
    }
    return filteredObjectives[0] || sortedDayObjectives[0] || null;
  }, [focusedId, filteredObjectives, sortedDayObjectives]);

  const focusedDueInputValue = useMemo(() => {
    if (draftDate) return draftDate;
    const parsed = safeParseCalendarDate(focusedObjective?.dueDate);
    return parsed ? format(parsed, 'yyyy-MM-dd') : dayKey;
  }, [draftDate, focusedObjective?.dueDate, dayKey]);

  const hasPendingDateChange = useMemo(() => {
    if (!focusedObjective || !draftDate) return false;
    const orig = safeParseCalendarDate(focusedObjective.dueDate);
    return !orig || format(orig, 'yyyy-MM-dd') !== draftDate;
  }, [focusedObjective, draftDate]);

  const dayOverdueCount = useMemo(
    () => sortedDayObjectives.filter((o) => isOverdueObjective(o, nowMs) || o.status === 'Bloqué').length,
    [sortedDayObjectives, nowMs]
  );
  const dayCriticalCount = useMemo(
    () => sortedDayObjectives.filter((o) => isObjectiveCriticalDeadline(o, nowMs)).length,
    [sortedDayObjectives, nowMs]
  );

  // Aggregate recent validations & replanifications across the day's operations
  const dayJournalEntries = useMemo(() => {
    const combined: Array<{
      id: string;
      objectiveTitle: string;
      actorName: string;
      badge: string;
      detail: string;
      timestamp: string;
      timestampMs: number;
      tone: 'emerald' | 'blue' | 'amber' | 'red' | 'slate';
    }> = [];

    for (const obj of sortedDayObjectives) {
      const entries = buildCompactOperationTimeline(obj, users || []);
      for (const item of entries) {
        combined.push({
          id: `${obj.id}_${item.id}`,
          objectiveTitle: obj.title,
          actorName: item.actorName,
          badge: item.badge,
          detail: item.detail,
          timestamp: item.timestamp,
          timestampMs: item.timestampMs,
          tone: item.tone
        });
      }
    }
    return combined.sort((a, b) => b.timestampMs - a.timestampMs).slice(0, 30);
  }, [sortedDayObjectives, users]);

  const handleSelectFocus = (obj: Objective) => {
    setFocusedId(obj.id);
    const parsed = safeParseCalendarDate(obj.dueDate);
    setDraftDate(parsed ? format(parsed, 'yyyy-MM-dd') : dayKey);
    setDraftReason('');
    setRescheduleError(null);
  };

  const handleSaveReschedule = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!focusedObjective || !canEdit) return;
    const target = parseISO(focusedDueInputValue);
    const check = validateCalendarReschedule(focusedObjective, target, nowMs);
    if (!check.allowed) {
      setRescheduleError(check.error || 'Date non autorisée pour cette opération.');
      return;
    }
    if (check.unchanged) {
      setRescheduleError(null);
      return;
    }
    setSavingDate(true);
    setRescheduleError(null);
    try {
      const ok = await onRescheduleObjective(focusedObjective, target, draftReason.trim() || undefined);
      if (ok) {
        setDraftDate('');
        setDraftReason('');
      }
    } finally {
      setSavingDate(false);
    }
  };

  const focusedSla = focusedObjective ? getCalendarSlaVisual(focusedObjective, workflowTemplates, nowMs) : null;
  const focusedSite = focusedObjective ? siteMap.get(focusedObjective.siteId) : undefined;
  const focusedAssignee = focusedObjective ? userMap.get(focusedObjective.assigneeId) : undefined;
  const focusedManager = focusedObjective ? userMap.get(focusedObjective.managerId) : undefined;
  const focusedLocked = focusedObjective ? isObjectiveLockedTerminal(focusedObjective.status) : true;
  const focusedLaunched = focusedObjective ? isObjectiveLaunched(focusedObjective.status) : false;

  const hasAlertMilestones = milestones.some(
    (m) => getMilestoneSlaVisual(m, nowMs).tone === 'red' || m.status === 'Bloqué'
  );

  return (
    <Modal
      isOpen
      onClose={onClose}
      size="full"
      testId="calendar-day-xl-modal"
      headerLeft={
        <div
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${
            dayOverdueCount > 0
              ? 'border-red-500/30 bg-red-500/12 text-red-600'
              : dayCriticalCount > 0
                ? 'border-amber-500/30 bg-amber-500/14 text-amber-700'
                : 'border-emerald-500/30 bg-emerald-500/12 text-emerald-600'
          }`}
        >
          <CalendarIcon className="h-5 w-5" aria-hidden="true" />
        </div>
      }
      title={
        <span className="inline-flex items-center gap-2 capitalize">
          <span>{formattedDate}</span>
          {isCurrentDay && (
            <span className="rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-semibold normal-case text-white">
              Aujourd’hui
            </span>
          )}
        </span>
      }
      subtitle={
        <span className="tabular-nums">
          {sortedDayObjectives.length} dossier{sortedDayObjectives.length > 1 ? 's' : ''} planifié
          {sortedDayObjectives.length > 1 ? 's' : ''}
          {milestones.length > 0
            ? ` · ${milestones.length} jalon${milestones.length > 1 ? 's' : ''} d’étape`
            : ''}
        </span>
      }
      headerRight={
        <div className="flex items-center gap-2">
          {dayOverdueCount > 0 ? (
            <span className="inline-flex items-center gap-1.5 rounded-xl border border-red-500/30 bg-red-500/12 px-3 py-1.5 text-xs font-semibold text-red-700 tabular-nums">
              <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
              {dayOverdueCount} en retard
            </span>
          ) : dayCriticalCount > 0 ? (
            <span className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/30 bg-amber-500/14 px-3 py-1.5 text-xs font-semibold text-amber-800 tabular-nums">
              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
              {dayCriticalCount} critique{dayCriticalCount > 1 ? 's' : ''} (&lt; 48h)
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3 py-1.5 text-xs font-semibold text-emerald-700">
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              Dans les temps SLA
            </span>
          )}
        </div>
      }
      bodyClassName="flex flex-col p-0 overflow-hidden"
      footer={
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-400">
            <Lock className="h-3 w-3 shrink-0" aria-hidden="true" />
            Replanifications tracées au journal · aucun retour arrière sur flux engagé
          </span>

          <div className="flex items-center gap-2.5">
            <Button type="button" variant="outline" size="sm" onClick={onClose}>
              Fermer
            </Button>

            {canCreate && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  onClose();
                  onCreateOnDate(dayKey);
                }}
              >
                <Plus className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                Planifier ce jour
              </Button>
            )}

            {hasPendingDateChange && focusedObjective && canEdit && !focusedLocked ? (
              <Button type="button" size="sm" disabled={savingDate} onClick={() => void handleSaveReschedule()}>
                <CalendarClock className="h-4 w-4" aria-hidden="true" />
                Enregistrer l’échéance
              </Button>
            ) : focusedObjective ? (
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  const id = focusedObjective.id;
                  onClose();
                  onOpenObjective(id);
                }}
              >
                Ouvrir la fiche complète
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
            ) : null}
          </div>
        </div>
      }
    >
      <SmartDrawerGroup className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <SmartDrawerToolbar
          leftSlot={
            <span className="truncate tabular-nums text-slate-400">
              <strong className="font-semibold text-[var(--foreground)]">{filteredObjectives.length}</strong> /{' '}
              {sortedDayObjectives.length} opération{sortedDayObjectives.length > 1 ? 's' : ''} affichée
              {filteredObjectives.length > 1 ? 's' : ''}
            </span>
          }
        />

        <div className="grid min-h-0 flex-1 grid-cols-1 divide-y divide-[var(--surface-hairline)] overflow-y-auto custom-scrollbar lg:grid-cols-12 lg:divide-x lg:divide-y-0 lg:overflow-hidden">
          {/* =================================================================
              LEFT COLUMN (~65% = 8/12) — Day Operations List & Quick Filter
             ================================================================= */}
          <section
            aria-label="Opérations de la journée"
            className="flex min-h-0 flex-col gap-3 p-5 lg:col-span-8 lg:overflow-y-auto custom-scrollbar"
          >
            {/* Quick Inline Filter Bar */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-[200px] flex-1">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={quickSearch}
                  onChange={(e) => setQuickSearch(e.target.value)}
                  placeholder="Filtrer les dossiers de cette journée…"
                  aria-label="Filtrer les opérations de la journée"
                  className="liquid-input h-9 w-full rounded-xl pl-8.5 pr-8 text-xs placeholder:text-slate-400"
                />
                {quickSearch && (
                  <button
                    type="button"
                    onClick={() => setQuickSearch('')}
                    aria-label="Effacer le filtre de la journée"
                    className="absolute right-2 top-1/2 flex h-5 w-5 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-slate-400 hover:bg-[var(--surface-subtle)] hover:text-[var(--foreground)]"
                  >
                    <X className="h-3 w-3" aria-hidden="true" />
                  </button>
                )}
              </div>

              <div
                role="group"
                aria-label="Filtre rapide SLA du jour"
                className="liquid-pill inline-flex items-center rounded-xl p-0.5"
              >
                {(
                  [
                    { id: 'all', label: 'Tous' },
                    { id: 'overdue', label: 'En retard' },
                    { id: 'critical_48h', label: '< 48h' },
                    { id: 'paused', label: 'Attente tiers' },
                    { id: 'comex', label: 'COMEX' }
                  ] as const
                ).map((opt) => {
                  const active = quickFilter === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setQuickFilter(opt.id)}
                      className={`h-7 cursor-pointer whitespace-nowrap rounded-lg px-2.5 text-[11px] font-medium transition-colors ${
                        active
                          ? 'bg-[var(--surface-glass-strong)] font-semibold text-emerald-700 shadow-xs'
                          : 'text-slate-400 hover:text-[var(--foreground)]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Structured Operations List */}
            {filteredObjectives.length === 0 ? (
              <div className="liquid-surface flex flex-1 flex-col items-center justify-center rounded-2xl border-dashed p-10 text-center">
                <CheckCircle2 className="mb-2.5 h-7 w-7 text-emerald-600/70" aria-hidden="true" />
                <p className="text-sm font-medium text-[var(--foreground)]">
                  {sortedDayObjectives.length === 0
                    ? 'Aucune opération planifiée sur cette date'
                    : 'Aucun dossier ne correspond au filtre actif'}
                </p>
                {quickFilter !== 'all' || quickSearch ? (
                  <button
                    type="button"
                    onClick={() => {
                      setQuickFilter('all');
                      setQuickSearch('');
                    }}
                    className="mt-2 cursor-pointer text-xs font-medium text-emerald-700 hover:underline"
                  >
                    Afficher tous les dossiers du jour
                  </button>
                ) : null}
              </div>
            ) : (
              <div className="space-y-2.5">
                {filteredObjectives.map((obj) => {
                  const visual = getCalendarSlaVisual(obj, workflowTemplates, nowMs);
                  const flowMeta = getFlowBadgeMeta(obj, workflowTemplates);
                  const progress = computeOperationProgress(obj);
                  const site = siteMap.get(obj.siteId);
                  const assignee = userMap.get(obj.assigneeId);
                  const isFocused = focusedObjective?.id === obj.id;
                  const launched = isObjectiveLaunched(obj.status);
                  const locked = isObjectiveLockedTerminal(obj.status);
                  const dueParsed = safeParseCalendarDate(obj.dueDate);

                  return (
                    <div
                      key={obj.id}
                      onClick={() => handleSelectFocus(obj)}
                      onDoubleClick={() => {
                        onClose();
                        onOpenObjective(obj.id);
                      }}
                      className={`liquid-glass cursor-pointer rounded-2xl border p-3.5 transition-all ${
                        isFocused
                          ? 'border-emerald-500/45 ring-2 ring-emerald-500/18'
                          : 'border-[var(--surface-hairline)] hover:border-[var(--surface-hairline-strong)]'
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2.5">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className={`h-2 w-2 shrink-0 rounded-full ${visual.dotClass}`} aria-hidden="true" />
                            <span className="font-mono text-[10px] font-semibold text-slate-400 tabular-nums">
                              {obj.internalReference || `#${obj.id.slice(-6).toUpperCase()}`}
                            </span>
                            <span
                              className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${flowMeta.className}`}
                            >
                              {flowMeta.label}
                            </span>
                            <Badge variant="outline" className="px-1.5 py-0 text-[10px]">
                              {obj.status}
                            </Badge>
                            {launched && (
                              <span
                                title={
                                  locked
                                    ? 'Opération verrouillée définitivement'
                                    : 'Flux engagé : aucun retour arrière autorisé'
                                }
                                className="inline-flex items-center gap-0.5 text-[10px] text-slate-400"
                              >
                                <Lock className="h-2.5 w-2.5" aria-hidden="true" />
                              </span>
                            )}
                          </div>

                          <h3 className="mt-1 truncate text-sm font-semibold text-[var(--foreground)]">{obj.title}</h3>

                          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-400">
                            {progress.activeStepTitle && (
                              <span className="truncate text-slate-300">
                                Étape active : <strong className="font-medium">{progress.activeStepTitle}</strong>
                              </span>
                            )}
                            {site && (
                              <span className="inline-flex items-center gap-1">
                                <Building2 className="h-3 w-3" aria-hidden="true" />
                                {site.name}
                              </span>
                            )}
                            {assignee && (
                              <span className="inline-flex items-center gap-1">
                                <UserIcon className="h-3 w-3" aria-hidden="true" />
                                {assignee.name}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex shrink-0 flex-col items-end gap-1.5">
                          <span
                            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tabular-nums ${visual.badgeClass}`}
                          >
                            {visual.isPaused ? (
                              <PauseCircle className="h-3 w-3" aria-hidden="true" />
                            ) : visual.tone === 'red' ? (
                              <AlertCircle className="h-3 w-3" aria-hidden="true" />
                            ) : (
                              <Clock className="h-3 w-3" aria-hidden="true" />
                            )}
                            {visual.label}
                          </span>
                          {dueParsed && (
                            <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                              Cible {format(dueParsed, 'HH:mm')}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Progress + Quick Actions Row */}
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--surface-hairline)] pt-2.5">
                        <div className="flex items-center gap-2 text-[11px] tabular-nums">
                          <div className="h-1.5 w-24 overflow-hidden rounded-full bg-[var(--surface-subtle)]">
                            <div
                              className={`h-full rounded-full w-p-${progress.pctStep} ${
                                visual.tone === 'red'
                                  ? 'bg-red-500'
                                  : visual.tone === 'blue'
                                    ? 'bg-blue-500'
                                    : visual.tone === 'amber'
                                      ? 'bg-amber-500'
                                      : 'bg-emerald-500'
                              }`}
                            />
                          </div>
                          <span className="font-medium text-slate-300">
                            {progress.completedCount}/{progress.totalCount || 1} ({progress.pct}%)
                          </span>
                        </div>

                        <div className="flex items-center gap-1.5">
                          {canEdit && !locked && dueParsed && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="h-7 min-h-[28px] px-2 text-[11px]"
                              onClick={(e) => {
                                e.stopPropagation();
                                void onRescheduleObjective(obj, addDays(dueParsed, 1), 'Report +24h depuis la vue jour');
                              }}
                            >
                              +24h
                            </Button>
                          )}
                          <Button
                            type="button"
                            size="sm"
                            variant={isFocused ? 'default' : 'outline'}
                            className="h-7 min-h-[28px] px-2.5 text-[11px]"
                            onClick={(e) => {
                              e.stopPropagation();
                              onClose();
                              onOpenObjective(obj.id);
                            }}
                          >
                            Détail
                            <ExternalLink className="h-3 w-3" aria-hidden="true" />
                          </Button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* =================================================================
              RIGHT COLUMN (~35% = 4/12) — Metadata, Replanification & Traceability SmartDrawers
             ================================================================= */}
          <aside
            aria-label="Détails et traçabilité de la journée"
            className="flex min-h-0 flex-col gap-3 bg-[var(--surface-subtle)] p-5 lg:col-span-4 lg:overflow-y-auto custom-scrollbar"
          >
            {/* 1. Focused Dossier Metadata & Traced Reschedule SmartDrawer */}
            {focusedObjective && focusedSla && (
              <SmartDrawer
                id="day-focused-meta"
                title="Détails & Replanification"
                icon={<FileText className="h-3.5 w-3.5" />}
                hasAlert={focusedSla.tone === 'red' || focusedSla.tone === 'amber'}
                alertLabel={focusedSla.tone === 'red' ? 'SLA critique' : focusedSla.tone === 'amber' ? 'SLA < 48h' : undefined}
                hasChange
                lastStep={`${focusedObjective.title} · ${focusedSla.label}`}
                updatedAt={focusedObjective.dueDate}
                seenKey={`cal-day:${dayKey}:meta:${focusedObjective.id}`}
                changeFingerprint={`${focusedObjective.id}:${focusedObjective.dueDate}:${focusedObjective.status}`}
                bodyClassName="space-y-3.5 p-4"
              >
                <div className="space-y-1">
                  <p className="text-xs font-semibold text-[var(--foreground)]">{focusedObjective.title}</p>
                  {focusedObjective.description && (
                    <p className="line-clamp-3 text-[11px] leading-relaxed text-slate-400">
                      {focusedObjective.description}
                    </p>
                  )}
                </div>

                <dl className="grid grid-cols-2 gap-2 text-xs">
                  <div className="rounded-xl bg-[var(--surface-subtle)] p-2.5">
                    <dt className="text-[10px] font-medium uppercase tracking-wide text-slate-400">
                      Domaine / Sous-type
                    </dt>
                    <dd className="mt-0.5 truncate font-semibold text-[var(--foreground)]">
                      {focusedObjective.customType || focusedObjective.type}
                    </dd>
                    <dd className="truncate text-[10px] text-slate-400">{focusedObjective.department}</dd>
                  </div>

                  <div className="rounded-xl bg-[var(--surface-subtle)] p-2.5">
                    <dt className="text-[10px] font-medium uppercase tracking-wide text-slate-400">SLA par défaut</dt>
                    <dd className="mt-0.5 font-semibold text-[var(--foreground)] tabular-nums">
                      {focusedObjective.totalSlaHours ? `${focusedObjective.totalSlaHours}h` : 'Standard'}
                    </dd>
                    <dd className="truncate text-[10px] text-slate-400">Priorité {focusedObjective.priority}</dd>
                  </div>

                  <div className="rounded-xl bg-[var(--surface-subtle)] p-2.5">
                    <dt className="text-[10px] font-medium uppercase tracking-wide text-slate-400">Porteur</dt>
                    <dd className="mt-0.5 truncate font-semibold text-[var(--foreground)]">
                      {focusedAssignee?.name || 'Non assigné'}
                    </dd>
                    {focusedManager && (
                      <dd className="truncate text-[10px] text-slate-400">Resp. {focusedManager.name}</dd>
                    )}
                  </div>

                  <div className="rounded-xl bg-[var(--surface-subtle)] p-2.5">
                    <dt className="text-[10px] font-medium uppercase tracking-wide text-slate-400">Dates clés</dt>
                    <dd className="mt-0.5 font-semibold text-[var(--foreground)] tabular-nums">
                      {safeParseCalendarDate(focusedObjective.dueDate)
                        ? format(safeParseCalendarDate(focusedObjective.dueDate)!, 'dd MMM yyyy', { locale: fr })
                        : '—'}
                    </dd>
                    <dd className="truncate text-[10px] text-slate-400 tabular-nums">
                      Début{' '}
                      {safeParseCalendarDate(focusedObjective.startDate)
                        ? format(safeParseCalendarDate(focusedObjective.startDate)!, 'dd/MM/yy')
                        : '—'}
                    </dd>
                  </div>

                  {focusedSite && (
                    <div className="col-span-2 flex items-center justify-between rounded-xl bg-[var(--surface-subtle)] px-2.5 py-2">
                      <dt className="text-[11px] text-slate-400">Site</dt>
                      <dd className="truncate font-semibold text-[var(--foreground)]">{focusedSite.name}</dd>
                    </div>
                  )}
                </dl>

                {/* Inline Traced Reschedule Form */}
                {canEdit && !focusedLocked ? (
                  <form
                    onSubmit={(e) => void handleSaveReschedule(e)}
                    className="space-y-2.5 rounded-xl border border-[var(--surface-hairline-strong)] bg-[var(--surface-glass)] p-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor="day-modal-reschedule-date"
                        className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--foreground)]"
                      >
                        <CalendarClock className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                        Replanifier l’échéance
                      </label>
                      {focusedLaunched && (
                        <span className="inline-flex items-center gap-1 text-[10px] text-slate-400">
                          <Lock className="h-2.5 w-2.5" aria-hidden="true" />
                          Sens unique
                        </span>
                      )}
                    </div>

                    <input
                      id="day-modal-reschedule-date"
                      type="date"
                      value={focusedDueInputValue}
                      onChange={(e) => {
                        setDraftDate(e.target.value);
                        setRescheduleError(null);
                      }}
                      className="liquid-input h-8.5 w-full rounded-lg px-2.5 text-xs tabular-nums"
                    />

                    <input
                      type="text"
                      value={draftReason}
                      onChange={(e) => setDraftReason(e.target.value)}
                      placeholder="Motif de replanification (tracé au journal)…"
                      aria-label="Motif de replanification"
                      className="liquid-input h-8.5 w-full rounded-lg px-2.5 text-xs placeholder:text-slate-400"
                    />

                    {rescheduleError && (
                      <p role="alert" className="text-[11px] font-medium text-red-600">
                        {rescheduleError}
                      </p>
                    )}

                    <Button
                      type="submit"
                      size="sm"
                      disabled={!hasPendingDateChange || savingDate}
                      className="h-8 min-h-[32px] w-full text-xs"
                    >
                      Enregistrer l’échéance
                    </Button>
                  </form>
                ) : (
                  <div className="flex items-center gap-2 rounded-xl border border-[var(--surface-hairline)] bg-[var(--surface-subtle)] px-3 py-2 text-[11px] text-slate-400">
                    <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>
                      {focusedLocked
                        ? 'Dossier verrouillé définitivement : replanification impossible.'
                        : 'Accès en lecture seule.'}
                    </span>
                  </div>
                )}
              </SmartDrawer>
            )}

            {/* 2. Day Step Milestones & COMEX SmartDrawer */}
            <SmartDrawer
              id="day-milestones"
              title="Jalons d’étapes & COMEX"
              icon={<Layers className="h-3.5 w-3.5" />}
              hasAlert={hasAlertMilestones}
              alertLabel={hasAlertMilestones ? 'Jalon critique' : undefined}
              hasChange={milestones.length > 0}
              lastStep={
                milestones[0]
                  ? `${milestones[0].title} (${milestones[0].parentObjective.title})`
                  : 'Aucun jalon d’étape sur cette date'
              }
              updatedAt={milestones[0]?.dueDate}
              totalItems={milestones.length}
              bodyClassName="space-y-2 p-3.5"
            >
              {milestones.length === 0 ? (
                <p className="text-xs text-slate-400">Aucun jalon d’étape planifié ce jour.</p>
              ) : (
                milestones.map((m) => {
                  const mVisual = getMilestoneSlaVisual(m, nowMs);
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenObjective(m.parentObjective.id);
                      }}
                      className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl px-3 py-2 text-left transition-colors ${mVisual.pillClass}`}
                    >
                      <div className="min-w-0 flex-1">
                        <p className="flex items-center gap-1.5 truncate text-xs font-semibold">
                          {m.isComex && (
                            <span className="shrink-0 rounded bg-violet-500/18 px-1 py-0.5 text-[9px] font-bold text-violet-800">
                              COMEX
                            </span>
                          )}
                          <span className="truncate">{m.title}</span>
                        </p>
                        <p className="mt-0.5 truncate text-[10px] opacity-80">
                          {m.category} · {m.parentObjective.title}
                        </p>
                      </div>
                      <span className="shrink-0 font-mono text-[10px] font-semibold tabular-nums">
                        {format(parseISO(m.dueDate), 'HH:mm')}
                      </span>
                    </button>
                  );
                })
              )}
            </SmartDrawer>

            {/* 3. Day Validations & Reschedules Journal SmartDrawer (Heavy — collapsed by default) */}
            <SmartDrawer
              id="day-journal"
              title="Journal validations & replanifications"
              heavy
              icon={<History className="h-3.5 w-3.5" />}
              hasChange={dayJournalEntries.length > 0}
              lastStep={
                dayJournalEntries[0]
                  ? `${dayJournalEntries[0].actorName} — ${dayJournalEntries[0].detail}`
                  : 'Aucune activité enregistrée'
              }
              updatedAt={dayJournalEntries[0]?.timestamp}
              totalItems={dayJournalEntries.length}
              seenKey={`cal-day:${dayKey}:journal`}
              changeFingerprint={`${dayJournalEntries.length}:${dayJournalEntries[0]?.id || 'empty'}`}
              bodyClassName="space-y-2 p-3.5"
            >
              {dayJournalEntries.length === 0 ? (
                <p className="text-xs text-slate-400">Aucune validation ni replanification enregistrée.</p>
              ) : (
                <ol className="space-y-2">
                  {dayJournalEntries.map((item) => {
                    const dotColor =
                      item.tone === 'emerald'
                        ? 'bg-emerald-500'
                        : item.tone === 'blue'
                          ? 'bg-blue-500'
                          : item.tone === 'red'
                            ? 'bg-red-500'
                            : item.tone === 'amber'
                              ? 'bg-amber-500'
                              : 'bg-slate-400';

                    return (
                      <li
                        key={item.id}
                        className="rounded-xl border border-[var(--surface-hairline)] bg-[var(--surface-subtle)] px-3 py-2 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-1.5">
                            <span className={`h-2 w-2 shrink-0 rounded-full ${dotColor}`} aria-hidden="true" />
                            <span className="truncate font-semibold text-[var(--foreground)]">{item.actorName}</span>
                            <span className="shrink-0 rounded bg-[var(--surface-glass-strong)] px-1.5 py-0.5 text-[10px] font-semibold text-slate-300">
                              {item.badge}
                            </span>
                          </div>
                          <time className="shrink-0 font-mono text-[10px] text-slate-400 tabular-nums">
                            {format(new Date(item.timestamp), 'dd/MM HH:mm')}
                          </time>
                        </div>
                        <p className="mt-0.5 truncate text-[10px] font-medium text-slate-400">
                          {item.objectiveTitle}
                        </p>
                        <p className="mt-0.5 leading-snug text-slate-300">{item.detail}</p>
                      </li>
                    );
                  })}
                </ol>
              )}
            </SmartDrawer>
          </aside>
        </div>
      </SmartDrawerGroup>
    </Modal>
  );
}
