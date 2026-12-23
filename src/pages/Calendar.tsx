import React, { useCallback, useDeferredValue, useEffect, useMemo, useState } from 'react';
import {
  addDays,
  addMonths,
  addWeeks,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isSameMonth,
  isToday,
  parseISO,
  startOfDay,
  startOfMonth,
  startOfWeek,
  subMonths,
  subWeeks
} from 'date-fns';
import { fr } from 'date-fns/locale';
import {
  AlertCircle,
  AlertTriangle,
  Building2,
  Calendar as CalendarIcon,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Layers,
  Lock,
  PauseCircle,
  Plus,
  RotateCcw,
  User as UserIcon
} from 'lucide-react';
import { useStore } from '../store/useStore';
import { Button } from '../components/ui/button';
import { OperationDetailsModal } from '../components/operations/OperationDetailsModal';
import { NewTaskModal } from '../components/NewTaskModal';
import { CalendarDayModal } from '../components/calendar/CalendarDayModal';
import { CalendarBoardSkeleton } from '../components/calendar/CalendarSkeleton';
import {
  CALENDAR_DEADLINE_OPTIONS,
  CALENDAR_TYPE_OPTIONS,
  CALENDAR_VIEW_OPTIONS,
  computeCalendarLegendCounts,
  extractCalendarMilestones,
  getCalendarSlaVisual,
  getMilestoneSlaVisual,
  isObjectiveCriticalDeadline,
  isObjectiveWaitingThirdParty,
  matchesCalendarDeadlineFilter,
  matchesCalendarTypeFilter,
  safeParseCalendarDate,
  sortCalendarDayObjectives,
  validateCalendarReschedule,
  type CalendarDeadlineFilter,
  type CalendarGranularity,
  type CalendarMilestone,
  type CalendarTypeFilter,
  type CalendarViewScale
} from '../components/calendar/calendarHelpers';
import { computeOperationProgress, getFlowBadgeMeta } from '../components/operations/operationsHelpers';
import { isOverdueObjective } from '../components/dashboard/dashboardHelpers';
import { canViewObjective } from '../lib/scope';
import { isObjectiveLaunched, isObjectiveLockedTerminal } from '../lib/workflowStateMachine';
import { normalizeForSearch } from '../lib/textNormalization';
import type { Objective } from '../types';

const WEEKDAY_LABELS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'] as const;

export function CalendarView() {
  const objectives = useStore((s) => s.objectives);
  const sites = useStore((s) => s.sites);
  const users = useStore((s) => s.users);
  const workflowTemplates = useStore((s) => s.workflowTemplates);
  const currentUser = useStore((s) => s.currentUser);
  const searchQuery = useStore((s) => s.searchQuery) || '';
  const setSearchQuery = useStore((s) => s.setSearchQuery);
  const getScope = useStore((s) => s.getScope);
  const hasPermission = useStore((s) => s.hasPermission);
  const updateObjective = useStore((s) => s.updateObjective);
  const isInitialDataLoading = useStore((s) => s.isInitialDataLoading);
  const helpModalOpen = useStore((s) => s.helpModalOpen);
  const activeTourPage = useStore((s) => s.activeTourPage);
  const showToast = useStore((s) => s.showToast);

  const userScope = getScope(currentUser);
  const canCreate = hasPermission(currentUser, 'tasks.create');
  const canEdit = hasPermission(currentUser, 'tasks.edit');

  const [scale, setScale] = useState<CalendarViewScale>('month');
  const [granularity, setGranularity] = useState<CalendarGranularity>('operations');
  const [typeFilter, setTypeFilter] = useState<CalendarTypeFilter>('all');
  const [deadlineFilter, setDeadlineFilter] = useState<CalendarDeadlineFilter>('all');
  const [currentDate, setCurrentDate] = useState<Date>(() => new Date());

  // Zone C XL Modals state (zero drawers, zero context loss on close)
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [selectedDayKey, setSelectedDayKey] = useState<string | null>(null);
  const [createDueDate, setCreateDueDate] = useState<string | null>(null);
  const [duplicateEditorSource, setDuplicateEditorSource] = useState<Objective | null>(null);

  // Drag & Drop rescheduling feedback state
  const [draggingObjective, setDraggingObjective] = useState<Objective | null>(null);
  const [dragOverDayKey, setDragOverDayKey] = useState<string | null>(null);
  const [dragBlockedDayKey, setDragBlockedDayKey] = useState<string | null>(null);

  // Live clock reference (updates every minute for Today indicator & SLA badges)
  const [nowTime, setNowTime] = useState<Date>(() => new Date());
  const nowMs = nowTime.getTime();

  useEffect(() => {
    const timer = window.setInterval(() => setNowTime(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const deferredSearch = useDeferredValue(searchQuery);
  const isFilteringStale = searchQuery !== deferredSearch;

  const siteMap = useMemo(() => new Map((sites || []).map((s) => [s.id, s])), [sites]);
  const userMap = useMemo(() => new Map((users || []).map((u) => [u.id, u])), [users]);

  const jumpToday = useCallback(() => {
    setCurrentDate(new Date());
  }, []);

  // Keyboard shortcut: 'T' jumps immediately to Today when focus is not in an input & no modal is open
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key.toLowerCase() !== 't') return;
      if (selectedTaskId || selectedDayKey || createDueDate !== null || helpModalOpen || activeTourPage) return;

      const target = e.target as HTMLElement | null;
      const isEditable =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (isEditable) return;

      e.preventDefault();
      jumpToday();
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [jumpToday, selectedTaskId, selectedDayKey, createDueDate, helpModalOpen, activeTourPage]);

  const navigatePrev = () => {
    if (scale === 'week') setCurrentDate((d) => subWeeks(d, 1));
    else setCurrentDate((d) => subMonths(d, 1));
  };

  const navigateNext = () => {
    if (scale === 'week') setCurrentDate((d) => addWeeks(d, 1));
    else setCurrentDate((d) => addMonths(d, 1));
  };

  const { monthDays, monthStart, weekCount } = useMemo(() => {
    const ms = startOfMonth(currentDate);
    const me = endOfMonth(ms);
    const sDate = startOfWeek(ms, { weekStartsOn: 1 });
    const eDate = endOfWeek(me, { weekStartsOn: 1 });
    const days = eachDayOfInterval({ start: sDate, end: eDate });
    return {
      monthStart: ms,
      monthDays: days,
      weekCount: Math.ceil(days.length / 7)
    };
  }, [currentDate]);

  const weekDaysRange = useMemo(() => {
    const ws = startOfWeek(currentDate, { weekStartsOn: 1 });
    const we = endOfWeek(currentDate, { weekStartsOn: 1 });
    return eachDayOfInterval({ start: ws, end: we });
  }, [currentDate]);

  // 1. RBAC-scoped base objectives (excluding Supplier Consultations)
  const scopedBaseObjectives = useMemo(() => {
    return (objectives || []).filter(
      (obj) => obj.type !== 'Consultation Fournisseur' && canViewObjective(obj, currentUser, userScope)
    );
  }, [objectives, currentUser, userScope]);

  // 2. Type + Search filtered objectives (used for live SLA legend counts before deadline toggle)
  const typeAndSearchObjectives = useMemo(() => {
    const q = normalizeForSearch(deferredSearch);
    return scopedBaseObjectives.filter((obj) => {
      if (!matchesCalendarTypeFilter(obj, typeFilter, workflowTemplates)) return false;
      if (q) {
        const hay = normalizeForSearch(
          [
            obj.title,
            obj.id,
            obj.internalReference || '',
            obj.supplierName || '',
            obj.department || '',
            obj.type || '',
            obj.description || '',
            ...(obj.tags || []),
            siteMap.get(obj.siteId)?.name || '',
            userMap.get(obj.assigneeId)?.name || ''
          ].join(' ')
        );
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [scopedBaseObjectives, typeFilter, deferredSearch, workflowTemplates, siteMap, userMap]);

  // 3. Fully filtered objectives (Type + Search + Deadline SLA)
  const filteredObjectives = useMemo(
    () => typeAndSearchObjectives.filter((obj) => matchesCalendarDeadlineFilter(obj, deadlineFilter, nowMs)),
    [typeAndSearchObjectives, deadlineFilter, nowMs]
  );

  // 4. Extracted workflow step milestones (including COMEX milestones)
  const milestones = useMemo<CalendarMilestone[]>(
    () => extractCalendarMilestones(filteredObjectives, workflowTemplates),
    [filteredObjectives, workflowTemplates]
  );

  // 5. Indexed day maps for O(1) cell lookups
  const objectivesByDayKey = useMemo(() => {
    const map: Record<string, Objective[]> = {};
    for (const obj of filteredObjectives) {
      const parsed = safeParseCalendarDate(obj.dueDate);
      if (!parsed) continue;
      const key = format(parsed, 'yyyy-MM-dd');
      if (!map[key]) map[key] = [];
      map[key].push(obj);
    }
    for (const key of Object.keys(map)) {
      map[key] = sortCalendarDayObjectives(map[key], nowMs);
    }
    return map;
  }, [filteredObjectives, nowMs]);

  const milestonesByDayKey = useMemo(() => {
    const map: Record<string, CalendarMilestone[]> = {};
    for (const m of milestones) {
      const parsed = safeParseCalendarDate(m.dueDate);
      if (!parsed) continue;
      const key = format(parsed, 'yyyy-MM-dd');
      if (!map[key]) map[key] = [];
      map[key].push(m);
    }
    return map;
  }, [milestones]);

  const legendCounts = useMemo(
    () => computeCalendarLegendCounts(typeAndSearchObjectives, workflowTemplates, nowMs),
    [typeAndSearchObjectives, workflowTemplates, nowMs]
  );

  // 6. Agenda chronological groups & SLA Radar list
  const { agendaGroups, radarObjectives } = useMemo(() => {
    const withDate = filteredObjectives
      .filter((o) => safeParseCalendarDate(o.dueDate) !== null)
      .sort((a, b) => new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime());

    const grouped: Array<{ dayKey: string; date: Date; items: Objective[] }> = [];
    const byKey = new Map<string, { dayKey: string; date: Date; items: Objective[] }>();

    for (const obj of withDate) {
      const parsed = safeParseCalendarDate(obj.dueDate)!;
      const key = format(parsed, 'yyyy-MM-dd');
      let entry = byKey.get(key);
      if (!entry) {
        entry = { dayKey: key, date: startOfDay(parsed), items: [] };
        byKey.set(key, entry);
        grouped.push(entry);
      }
      entry.items.push(obj);
    }

    const radar = sortCalendarDayObjectives(
      filteredObjectives.filter(
        (o) =>
          isOverdueObjective(o, nowMs) ||
          o.status === 'Bloqué' ||
          isObjectiveCriticalDeadline(o, nowMs) ||
          isObjectiveWaitingThirdParty(o, nowMs)
      ),
      nowMs
    );

    return { agendaGroups: grouped, radarObjectives: radar };
  }, [filteredObjectives, nowMs]);

  const milestoneAgendaGroups = useMemo(() => {
    const grouped: Array<{ dayKey: string; date: Date; items: CalendarMilestone[] }> = [];
    const byKey = new Map<string, { dayKey: string; date: Date; items: CalendarMilestone[] }>();
    for (const m of milestones) {
      const parsed = safeParseCalendarDate(m.dueDate);
      if (!parsed) continue;
      const key = format(parsed, 'yyyy-MM-dd');
      let entry = byKey.get(key);
      if (!entry) {
        entry = { dayKey: key, date: startOfDay(parsed), items: [] };
        byKey.set(key, entry);
        grouped.push(entry);
      }
      entry.items.push(m);
    }
    return grouped;
  }, [milestones]);

  const hasActiveFilters =
    typeFilter !== 'all' || deadlineFilter !== 'all' || searchQuery.trim().length > 0;

  const handleResetFiltersWithUndo = () => {
    const prevType = typeFilter;
    const prevDeadline = deadlineFilter;
    const prevQuery = searchQuery;
    setTypeFilter('all');
    setDeadlineFilter('all');
    setSearchQuery('');
    showToast({
      message: 'Filtres du calendrier réinitialisés',
      type: 'info',
      durationMs: 6000,
      undoLabel: 'Annuler',
      onUndo: () => {
        setTypeFilter(prevType);
        setDeadlineFilter(prevDeadline);
        setSearchQuery(prevQuery);
      }
    });
  };

  // Traced & SLA-coherent rescheduling (strictly preserves forward-only workflow status)
  const rescheduleObjectiveToDate = useCallback(
    async (obj: Objective, targetDate: Date, reason?: string): Promise<boolean> => {
      if (!canEdit) return false;
      const check = validateCalendarReschedule(obj, targetDate, Date.now());
      if (!check.allowed || !check.normalizedIso) {
        showToast({
          message: check.error || 'Replanification non autorisée pour cette opération.',
          type: 'warning',
          durationMs: 5500
        });
        return false;
      }
      if (check.unchanged) return true;

      const prevDueDate = obj.dueDate;
      const oldLabel = safeParseCalendarDate(prevDueDate)
        ? format(safeParseCalendarDate(prevDueDate)!, 'd MMM yyyy', { locale: fr })
        : '—';
      const newLabel = format(targetDate, 'd MMM yyyy', { locale: fr });

      const nextAuditLog = reason
        ? [
            ...(obj.auditLog || []),
            {
              id: `log_replan_${Date.now()}`,
              timestamp: new Date().toISOString(),
              userId: currentUser?.id || 'system',
              userName: currentUser?.name || 'Système',
              action: 'REPLANIFICATION',
              details: `Échéance replanifiée du ${oldLabel} au ${newLabel} — ${reason}`,
              oldValue: prevDueDate,
              newValue: check.normalizedIso
            }
          ]
        : obj.auditLog;

      // Never mutate obj.status during rescheduling (strict anti-backward workflow integrity)
      const ok = await updateObjective({
        ...obj,
        dueDate: check.normalizedIso,
        auditLog: nextAuditLog
      });

      if (ok) {
        showToast({
          message: `Échéance replanifiée au ${newLabel} (tracée au journal)`,
          type: 'success',
          durationMs: 6500,
          undoLabel: 'Annuler',
          onUndo: () => {
            const latest = useStore.getState().objectives.find((o) => o.id === obj.id);
            if (latest) {
              void updateObjective({ ...latest, dueDate: prevDueDate });
            }
          }
        });
      }
      return ok;
    },
    [canEdit, currentUser?.id, currentUser?.name, showToast, updateObjective]
  );

  const handleDragStartObjective = (e: React.DragEvent, obj: Objective) => {
    e.stopPropagation();
    if (!canEdit || isObjectiveLockedTerminal(obj.status)) {
      e.preventDefault();
      return;
    }
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', obj.id);
    setDraggingObjective(obj);
  };

  const handleDragEndObjective = () => {
    setDraggingObjective(null);
    setDragOverDayKey(null);
    setDragBlockedDayKey(null);
  };

  const handleDragOverDay = (e: React.DragEvent, day: Date, dayKey: string) => {
    if (!canEdit || granularity !== 'operations') return;
    e.preventDefault();

    if (draggingObjective) {
      const check = validateCalendarReschedule(draggingObjective, day, nowMs);
      if (!check.allowed) {
        e.dataTransfer.dropEffect = 'none';
        if (dragBlockedDayKey !== dayKey) setDragBlockedDayKey(dayKey);
        if (dragOverDayKey !== null) setDragOverDayKey(null);
        return;
      }
    }

    e.dataTransfer.dropEffect = 'move';
    if (dragOverDayKey !== dayKey) setDragOverDayKey(dayKey);
    if (dragBlockedDayKey !== null) setDragBlockedDayKey(null);
  };

  const handleDropOnDay = (e: React.DragEvent, day: Date) => {
    e.preventDefault();
    const draggedId = e.dataTransfer.getData('text/plain') || draggingObjective?.id;
    setDraggingObjective(null);
    setDragOverDayKey(null);
    setDragBlockedDayKey(null);

    if (!draggedId || granularity !== 'operations') return;
    const found = scopedBaseObjectives.find((o) => o.id === draggedId);
    if (found) {
      void rescheduleObjectiveToDate(found, day, 'Glisser-déposer Calendrier');
    }
  };

  const openCreateModalForDate = (targetDate?: Date | string) => {
    const todayStart = startOfDay(new Date());
    if (typeof targetDate === 'string') {
      const parsed = parseISO(targetDate);
      const safeDate = !Number.isNaN(parsed.getTime()) && parsed >= todayStart ? parsed : todayStart;
      setCreateDueDate(format(safeDate, 'yyyy-MM-dd'));
      return;
    }
    const base = targetDate && targetDate >= todayStart ? targetDate : addDays(todayStart, 7);
    setCreateDueDate(format(base, 'yyyy-MM-dd'));
  };

  const periodTitle = useMemo(() => {
    if (scale === 'week') {
      const first = weekDaysRange[0];
      const last = weekDaysRange[6];
      if (isSameMonth(first, last)) {
        return `${format(first, 'd')} – ${format(last, 'd MMM yyyy', { locale: fr })}`;
      }
      return `${format(first, 'd MMM', { locale: fr })} – ${format(last, 'd MMM yyyy', { locale: fr })}`;
    }
    return format(currentDate, 'MMMM yyyy', { locale: fr });
  }, [scale, currentDate, weekDaysRange]);

  const monthGridRowsClass =
    weekCount >= 6 ? 'grid-rows-6' : weekCount === 4 ? 'grid-rows-4' : 'grid-rows-5';

  const selectedDayObjectives = selectedDayKey ? objectivesByDayKey[selectedDayKey] || [] : [];
  const selectedDayMilestones = selectedDayKey ? milestonesByDayKey[selectedDayKey] || [] : [];

  return (
    <div className="flex h-full min-h-0 w-full flex-col gap-2.5 animate-in fade-in duration-150 lg:overflow-hidden">
      {/* =====================================================================
          ZONE A — Compact Single-Line Command Bar (~52px)
          Navigation (< / Aujourd'hui / > + Period) · View Switcher · Inline Filters · 1 CTA
         ===================================================================== */}
      <section
        aria-label="Barre de commande Calendrier"
        data-tour="calendar-toolbar"
        className="liquid-glass flex shrink-0 flex-wrap items-center gap-1.5 rounded-2xl px-2.5 py-2 lg:h-[52px] lg:flex-nowrap lg:py-0 2xl:gap-2 2xl:px-3"
      >
        {/* Temporal Navigation + Active Period Label */}
        <div className="flex shrink-0 items-center gap-1.5">
          <div
            role="group"
            aria-label="Navigation temporelle"
            className="liquid-pill inline-flex shrink-0 items-center rounded-xl p-0.5"
          >
            <button
              type="button"
              aria-label="Période précédente"
              title="Période précédente"
              onClick={navigatePrev}
              className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-slate-300 transition-colors hover:bg-[var(--surface-glass-strong)] hover:text-[var(--foreground)]"
            >
              <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={jumpToday}
              title="Revenir à aujourd’hui (touche T)"
              className="h-7 cursor-pointer whitespace-nowrap rounded-lg px-2 text-[11px] font-medium text-[var(--foreground)] transition-colors hover:bg-[var(--surface-glass-strong)] hover:text-emerald-700"
            >
              Aujourd’hui
            </button>
            <button
              type="button"
              aria-label="Période suivante"
              title="Période suivante"
              onClick={navigateNext}
              className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-slate-300 transition-colors hover:bg-[var(--surface-glass-strong)] hover:text-[var(--foreground)]"
            >
              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          <h1
            aria-live="polite"
            className="min-w-[108px] whitespace-nowrap text-xs font-semibold capitalize tracking-tight text-[var(--foreground)] 2xl:min-w-[132px] 2xl:text-sm"
          >
            {periodTitle}
          </h1>
        </div>

        <span className="hidden h-5 w-px shrink-0 bg-[var(--surface-hairline-strong)] lg:block" aria-hidden="true" />

        {/* Segmented View Selector: Mois / Semaine / Agenda */}
        <div
          role="group"
          aria-label="Mode de vue calendrier"
          className="liquid-pill inline-flex shrink-0 items-center rounded-xl p-0.5"
        >
          {CALENDAR_VIEW_OPTIONS.map((opt) => {
            const active = scale === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                aria-pressed={active}
                onClick={() => setScale(opt.id)}
                className={`h-7 cursor-pointer whitespace-nowrap rounded-lg px-2 text-[11px] font-medium transition-colors 2xl:px-2.5 ${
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

        <span className="hidden h-5 w-px shrink-0 bg-[var(--surface-hairline-strong)] lg:block" aria-hidden="true" />

        {/* Inline Quick Filter Pills: Flow Type + Deadline SLA */}
        <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto no-scrollbar 2xl:gap-2">
          <div
            role="group"
            aria-label="Filtrer par type de flux"
            className="liquid-pill inline-flex shrink-0 items-center rounded-xl p-0.5"
          >
            {CALENDAR_TYPE_OPTIONS.map((opt) => {
              const active = typeFilter === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setTypeFilter(opt.id)}
                  className={`h-7 cursor-pointer whitespace-nowrap rounded-lg px-1.5 text-[10.5px] font-medium transition-colors 2xl:px-2.5 2xl:text-[11px] ${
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

          <span className="h-4 w-px shrink-0 bg-[var(--surface-hairline-strong)]" aria-hidden="true" />

          <div
            role="group"
            aria-label="Filtrer par échéance SLA"
            className="liquid-pill inline-flex shrink-0 items-center rounded-xl p-0.5"
          >
            {CALENDAR_DEADLINE_OPTIONS.map((opt) => {
              const active = deadlineFilter === opt.id;
              const activeStyle =
                opt.id === 'overdue'
                  ? 'bg-red-500/14 font-semibold text-red-700 shadow-xs'
                  : opt.id === 'critical_48h'
                    ? 'bg-amber-500/16 font-semibold text-amber-800 shadow-xs'
                    : opt.id === 'paused'
                      ? 'bg-blue-500/14 font-semibold text-blue-700 shadow-xs'
                      : 'bg-[var(--surface-glass-strong)] font-semibold text-emerald-700 shadow-xs';
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setDeadlineFilter(opt.id)}
                  className={`h-7 cursor-pointer whitespace-nowrap rounded-lg px-1.5 text-[10.5px] font-medium transition-colors 2xl:px-2.5 2xl:text-[11px] ${
                    active ? activeStyle : 'text-slate-400 hover:text-[var(--foreground)]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Right: Discreet Reset (only when filters active) + Single Primary CTA */}
        <div className="flex shrink-0 items-center gap-1.5">
          {hasActiveFilters && (
            <button
              type="button"
              onClick={handleResetFiltersWithUndo}
              aria-label="Réinitialiser les filtres Calendrier"
              title="Réinitialiser les filtres"
              className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-[var(--surface-hairline-strong)] bg-[var(--surface-subtle)] text-slate-300 transition-colors hover:bg-[var(--surface-subtle-hover)] hover:text-[var(--foreground)]"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}

          {canCreate && (
            <Button
              type="button"
              size="sm"
              className="h-8.5 min-h-[34px] shrink-0 px-2.5 text-[11px] font-semibold 2xl:px-3 2xl:text-xs"
              onClick={() => openCreateModalForDate(currentDate)}
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Nouvelle opération
            </Button>
          )}
        </div>
      </section>

      {/* =====================================================================
          ZONE B — Full-Height Calendar Workspace (flex-1 min-h-0)
          Zero global scroll; internal scroll strictly inside Week/Agenda panels
         ===================================================================== */}
      <section
        aria-label="Grille Calendrier"
        data-tour="calendar-grid"
        className={`liquid-glass flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl transition-opacity duration-150 ${
          isFilteringStale ? 'opacity-75' : 'opacity-100'
        }`}
      >
        {isInitialDataLoading && scopedBaseObjectives.length === 0 ? (
          <CalendarBoardSkeleton />
        ) : (
          <div
            key={`${scale}-${granularity}`}
            className="flex min-h-0 flex-1 flex-col overflow-hidden animate-in fade-in duration-150"
          >
            {/* ---------------------------------------------------------------
                VIEW 1: MONTH — Proportional Full-Height 7-Column Grid (0 scroll)
               --------------------------------------------------------------- */}
            {scale === 'month' && (
              <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
                <div className="grid shrink-0 grid-cols-7 border-b border-[var(--surface-hairline)] bg-[var(--surface-subtle)]">
                  {WEEKDAY_LABELS.map((wd, idx) => (
                    <div
                      key={wd}
                      className={`py-1.5 text-center text-[11px] font-semibold tracking-wide ${
                        idx >= 5 ? 'text-slate-400/75' : 'text-slate-400'
                      }`}
                    >
                      {wd}
                    </div>
                  ))}
                </div>

                <div
                  className={`grid min-h-0 flex-1 grid-cols-7 divide-x divide-y divide-[var(--surface-hairline)] overflow-hidden ${monthGridRowsClass}`}
                >
                  {monthDays.map((day) => {
                    const dayKey = format(day, 'yyyy-MM-dd');
                    const dayOps = objectivesByDayKey[dayKey] || [];
                    const dayMilestones = milestonesByDayKey[dayKey] || [];
                    const totalItems = granularity === 'milestones' ? dayMilestones.length : dayOps.length;
                    const inMonth = isSameMonth(day, monthStart);
                    const today = isToday(day);
                    const isWeekend = day.getDay() === 0 || day.getDay() === 6;
                    const isDropValid = dragOverDayKey === dayKey;
                    const isDropBlocked = dragBlockedDayKey === dayKey;

                    // Keep 2-3 compact pills visible without clipping even on 6-row months at 1366x768
                    const maxVisible = weekCount >= 6 ? (totalItems > 3 ? 2 : 3) : 3;
                    const overflowCount = Math.max(0, totalItems - maxVisible);

                    const dayHasOverdue =
                      granularity === 'operations' &&
                      dayOps.some((o) => isOverdueObjective(o, nowMs) || o.status === 'Bloqué');

                    return (
                      <div
                        key={dayKey}
                        data-testid={`calendar-day-${dayKey}`}
                        onDragOver={(e) => handleDragOverDay(e, day, dayKey)}
                        onDragLeave={() => {
                          if (dragOverDayKey === dayKey) setDragOverDayKey(null);
                          if (dragBlockedDayKey === dayKey) setDragBlockedDayKey(null);
                        }}
                        onDrop={(e) => handleDropOnDay(e, day)}
                        onClick={() => {
                          if (canCreate) openCreateModalForDate(dayKey);
                        }}
                        className={`group relative flex min-h-0 min-w-0 flex-col overflow-hidden px-1.5 py-1 transition-colors ${
                          !inMonth
                            ? 'bg-[var(--surface-subtle)]/75 opacity-55'
                            : today
                              ? 'bg-emerald-500/[0.055]'
                              : isWeekend
                                ? 'bg-[var(--surface-subtle)]/35'
                                : ''
                        } ${
                          isDropBlocked
                            ? 'cursor-not-allowed bg-red-500/[0.08] ring-2 ring-inset ring-red-500/45'
                            : isDropValid
                              ? 'bg-emerald-500/14 ring-2 ring-inset ring-emerald-500/50'
                              : canCreate
                                ? 'cursor-pointer hover:bg-[var(--surface-subtle)]/70'
                                : ''
                        }`}
                      >
                        {today && (
                          <span
                            className="pointer-events-none absolute inset-x-0 top-0 h-0.5 bg-emerald-500"
                            aria-hidden="true"
                          />
                        )}

                        {/* Day Number Header */}
                        <div className="mb-1 flex shrink-0 items-center justify-between gap-1">
                          <div className="flex items-center gap-1">
                            <span
                              className={`inline-flex h-5 min-w-[20px] items-center justify-center rounded-full px-1 text-[11px] tabular-nums ${
                                today
                                  ? 'bg-emerald-600 font-semibold text-white'
                                  : 'font-medium text-slate-300'
                              }`}
                            >
                              {format(day, 'd')}
                            </span>
                            {today && (
                              <span className="hidden text-[10px] font-semibold text-emerald-700 xl:inline">
                                Auj.
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-1">
                            {totalItems > 0 ? (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedDayKey(dayKey);
                                }}
                                title={`Voir toutes les opérations du ${format(day, 'd MMMM', { locale: fr })}`}
                                className={`inline-flex h-4.5 cursor-pointer items-center gap-1 rounded-full px-1.5 text-[10px] font-semibold tabular-nums transition-colors ${
                                  dayHasOverdue
                                    ? 'bg-red-500/14 text-red-700 hover:bg-red-500/22'
                                    : 'bg-[var(--surface-subtle)] text-slate-400 hover:bg-[var(--surface-subtle-hover)] hover:text-[var(--foreground)]'
                                }`}
                              >
                                {totalItems}
                              </button>
                            ) : canCreate ? (
                              <span
                                aria-hidden="true"
                                className="flex h-4 w-4 items-center justify-center rounded text-slate-400 opacity-0 transition-opacity group-hover:opacity-75"
                              >
                                <Plus className="h-3 w-3" />
                              </span>
                            ) : null}
                          </div>
                        </div>

                        {/* Compact Event Pills (max 2-3 + interactive "+N autres") */}
                        <div className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-hidden">
                          {granularity === 'operations' ? (
                            <>
                              {dayOps.slice(0, maxVisible).map((obj) => {
                                const visual = getCalendarSlaVisual(obj, workflowTemplates, nowMs);
                                const isLocked = isObjectiveLockedTerminal(obj.status);
                                const isDraggable = canEdit && !isLocked;

                                return (
                                  <button
                                    key={obj.id}
                                    type="button"
                                    draggable={isDraggable}
                                    onDragStart={(e) => handleDragStartObjective(e, obj)}
                                    onDragEnd={handleDragEndObjective}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setSelectedTaskId(obj.id);
                                    }}
                                    title={`${obj.title} · ${visual.label} (${visual.flowLabel})`}
                                    className={`flex h-5 w-full shrink-0 cursor-pointer items-center gap-1 rounded-md px-1.5 text-left text-[10.5px] font-medium leading-none transition-colors ${visual.pillClass} ${
                                      isLocked ? 'opacity-75 line-through decoration-slate-400/50' : ''
                                    }`}
                                  >
                                    {visual.isPaused ? (
                                      <PauseCircle className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                                    ) : visual.tone === 'red' ? (
                                      <AlertCircle className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                                    ) : null}
                                    {visual.isComex && (
                                      <span className="shrink-0 rounded bg-violet-600/15 px-1 py-[1px] text-[8.5px] font-bold uppercase tracking-tight text-violet-800">
                                        COMEX
                                      </span>
                                    )}
                                    <span className="min-w-0 flex-1 truncate">{obj.title}</span>
                                  </button>
                                );
                              })}
                            </>
                          ) : (
                            <>
                              {dayMilestones.slice(0, maxVisible).map((m) => {
                                const mVisual = getMilestoneSlaVisual(m, nowMs);
                                return (
                                  <button
                                    key={m.id}
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setSelectedTaskId(m.parentObjective.id);
                                    }}
                                    title={`${m.category} · ${m.title} (${m.parentObjective.title})`}
                                    className={`flex h-5 w-full shrink-0 cursor-pointer items-center gap-1 rounded-md px-1.5 text-left text-[10.5px] font-medium leading-none transition-colors ${mVisual.pillClass}`}
                                  >
                                    {m.isComex && (
                                      <span className="shrink-0 rounded bg-violet-600/15 px-1 py-[1px] text-[8.5px] font-bold uppercase text-violet-800">
                                        COMEX
                                      </span>
                                    )}
                                    <span className="min-w-0 flex-1 truncate">{m.title}</span>
                                  </button>
                                );
                              })}
                            </>
                          )}

                          {overflowCount > 0 && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedDayKey(dayKey);
                              }}
                              className="mt-auto flex h-4.5 w-full shrink-0 cursor-pointer items-center justify-center rounded-md bg-[var(--surface-subtle)] px-1.5 text-[10px] font-semibold text-emerald-700 tabular-nums transition-colors hover:bg-emerald-500/15"
                            >
                              +{overflowCount} autre{overflowCount > 1 ? 's' : ''}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* ---------------------------------------------------------------
                VIEW 2: WEEK — 7-Column Full-Width Board (Independent Internal Scroll)
               --------------------------------------------------------------- */}
            {scale === 'week' && (
              <div className="grid min-h-0 flex-1 grid-cols-7 divide-x divide-[var(--surface-hairline)] overflow-hidden">
                {weekDaysRange.map((day) => {
                  const dayKey = format(day, 'yyyy-MM-dd');
                  const dayOps = objectivesByDayKey[dayKey] || [];
                  const dayMilestones = milestonesByDayKey[dayKey] || [];
                  const totalItems = granularity === 'milestones' ? dayMilestones.length : dayOps.length;
                  const today = isToday(day);
                  const isDropValid = dragOverDayKey === dayKey;
                  const isDropBlocked = dragBlockedDayKey === dayKey;

                  return (
                    <div
                      key={dayKey}
                      data-testid={`calendar-week-col-${dayKey}`}
                      onDragOver={(e) => handleDragOverDay(e, day, dayKey)}
                      onDragLeave={() => {
                        if (dragOverDayKey === dayKey) setDragOverDayKey(null);
                        if (dragBlockedDayKey === dayKey) setDragBlockedDayKey(null);
                      }}
                      onDrop={(e) => handleDropOnDay(e, day)}
                      className={`flex min-h-0 min-w-0 flex-col overflow-hidden transition-colors ${
                        isDropBlocked
                          ? 'cursor-not-allowed bg-red-500/[0.07] ring-2 ring-inset ring-red-500/45'
                          : isDropValid
                            ? 'bg-emerald-500/10 ring-2 ring-inset ring-emerald-500/45'
                            : today
                              ? 'bg-emerald-500/[0.035]'
                              : ''
                      }`}
                    >
                      {/* Sticky Day Column Header */}
                      <header
                        className={`shrink-0 border-b border-[var(--surface-hairline)] px-2.5 py-2 ${
                          today ? 'bg-emerald-500/10' : 'bg-[var(--surface-subtle)]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <div className="flex min-w-0 items-center gap-1.5">
                            <span className="text-[11px] font-medium capitalize text-slate-400">
                              {format(day, 'EEE', { locale: fr })}
                            </span>
                            <span
                              className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold tabular-nums ${
                                today ? 'bg-emerald-600 text-white' : 'text-[var(--foreground)]'
                              }`}
                            >
                              {format(day, 'd')}
                            </span>
                            {today && (
                              <span className="hidden rounded-full bg-emerald-600/15 px-1.5 py-0.5 font-mono text-[9.5px] font-semibold text-emerald-700 tabular-nums xl:inline">
                                {format(nowTime, 'HH:mm')}
                              </span>
                            )}
                          </div>

                          <div className="flex shrink-0 items-center gap-1">
                            {totalItems > 0 && (
                              <button
                                type="button"
                                onClick={() => setSelectedDayKey(dayKey)}
                                title="Ouvrir la vue complète de cette journée"
                                className="inline-flex h-5 cursor-pointer items-center justify-center rounded-full bg-[var(--surface-glass-strong)] px-1.5 font-mono text-[10px] font-semibold text-slate-300 tabular-nums hover:text-emerald-700"
                              >
                                {totalItems}
                              </button>
                            )}
                            {canCreate && (
                              <button
                                type="button"
                                onClick={() => openCreateModalForDate(dayKey)}
                                aria-label={`Planifier le ${format(day, 'd MMMM', { locale: fr })}`}
                                title="Planifier sur ce jour"
                                className="flex h-5 w-5 cursor-pointer items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-[var(--surface-glass-strong)] hover:text-emerald-700"
                              >
                                <Plus className="h-3 w-3" aria-hidden="true" />
                              </button>
                            )}
                          </div>
                        </div>
                      </header>

                      {/* Independently Scrollable Day Column Body */}
                      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto overflow-x-hidden p-2 custom-scrollbar">
                        {totalItems === 0 ? (
                          <div
                            onClick={() => {
                              if (canCreate) openCreateModalForDate(dayKey);
                            }}
                            className={`flex h-20 items-center justify-center rounded-xl border border-dashed border-[var(--surface-hairline)] px-2 text-center text-[10.5px] text-slate-400 ${
                              canCreate ? 'cursor-pointer hover:border-emerald-500/35 hover:text-emerald-700' : ''
                            }`}
                          >
                            Aucune échéance
                          </div>
                        ) : granularity === 'operations' ? (
                          dayOps.map((obj) => {
                            const visual = getCalendarSlaVisual(obj, workflowTemplates, nowMs);
                            const progress = computeOperationProgress(obj);
                            const assignee = userMap.get(obj.assigneeId);
                            const locked = isObjectiveLockedTerminal(obj.status);
                            const launched = isObjectiveLaunched(obj.status);

                            return (
                              <button
                                key={obj.id}
                                type="button"
                                draggable={canEdit && !locked}
                                onDragStart={(e) => handleDragStartObjective(e, obj)}
                                onDragEnd={handleDragEndObjective}
                                onClick={() => setSelectedTaskId(obj.id)}
                                className={`flex w-full cursor-pointer flex-col gap-1.5 rounded-xl border border-[var(--surface-hairline)] p-2.5 text-left transition-all hover:border-[var(--surface-hairline-strong)] hover:shadow-xs ${visual.cardClass}`}
                              >
                                <div className="flex items-center justify-between gap-1">
                                  <span className="truncate text-[10px] font-semibold opacity-80">
                                    {visual.isComex ? 'COMEX' : visual.flowLabel}
                                  </span>
                                  <span
                                    className={`shrink-0 rounded-full border px-1.5 py-0.5 text-[9.5px] font-semibold tabular-nums ${visual.badgeClass}`}
                                  >
                                    {visual.shortLabel}
                                  </span>
                                </div>

                                <p
                                  className={`line-clamp-2 text-xs font-semibold leading-snug ${
                                    locked ? 'line-through opacity-70' : ''
                                  }`}
                                >
                                  {obj.title}
                                </p>

                                <div className="flex items-center justify-between gap-1 text-[10px] text-slate-400">
                                  <span className="truncate">{assignee?.name || 'Non assigné'}</span>
                                  <span className="inline-flex shrink-0 items-center gap-1 font-mono tabular-nums">
                                    {launched && <Lock className="h-2.5 w-2.5" aria-hidden="true" />}
                                    {progress.pct}%
                                  </span>
                                </div>
                              </button>
                            );
                          })
                        ) : (
                          dayMilestones.map((m) => {
                            const mVisual = getMilestoneSlaVisual(m, nowMs);
                            return (
                              <button
                                key={m.id}
                                type="button"
                                onClick={() => setSelectedTaskId(m.parentObjective.id)}
                                className={`flex w-full cursor-pointer flex-col gap-1 rounded-xl p-2 text-left transition-colors ${mVisual.pillClass}`}
                              >
                                <div className="flex items-center justify-between gap-1">
                                  <span className="truncate text-[9.5px] font-bold uppercase opacity-80">
                                    {m.isComex ? 'COMEX' : m.category}
                                  </span>
                                  <span className="font-mono text-[9.5px] tabular-nums">
                                    {format(parseISO(m.dueDate), 'HH:mm')}
                                  </span>
                                </div>
                                <p className="line-clamp-2 text-xs font-semibold leading-snug">{m.title}</p>
                                <p className="truncate text-[10px] opacity-75">{m.parentObjective.title}</p>
                              </button>
                            );
                          })
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* ---------------------------------------------------------------
                VIEW 3: AGENDA — Chronological List + Priority SLA Radar (Internal Scroll)
               --------------------------------------------------------------- */}
            {scale === 'agenda' && (
              <div className="grid min-h-0 flex-1 grid-cols-1 divide-y divide-[var(--surface-hairline)] overflow-hidden lg:grid-cols-12 lg:divide-x lg:divide-y-0">
                {/* Main Chronological Timeline (~70% = 8/12) */}
                <div
                  aria-label="Liste chronologique des échéances"
                  className="min-h-0 overflow-y-auto p-4 custom-scrollbar lg:col-span-8"
                >
                  {granularity === 'operations' ? (
                    agendaGroups.length === 0 ? (
                      <div className="flex h-full min-h-[240px] flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--surface-hairline-strong)] p-8 text-center">
                        <CalendarIcon className="mb-2.5 h-7 w-7 text-slate-400/60" aria-hidden="true" />
                        <p className="text-sm font-medium text-[var(--foreground)]">
                          Aucune échéance planifiée sur les filtres actifs
                        </p>
                        {hasActiveFilters && (
                          <button
                            type="button"
                            onClick={handleResetFiltersWithUndo}
                            className="mt-2 cursor-pointer text-xs font-semibold text-emerald-700 hover:underline"
                          >
                            Réinitialiser les filtres
                          </button>
                        )}
                      </div>
                    ) : (
                      <div className="space-y-4">
                        {agendaGroups.map((group) => {
                          const groupToday = isToday(group.date);
                          return (
                            <div key={group.dayKey} className="space-y-1.5">
                              <div className="sticky top-0 z-10 flex items-center justify-between rounded-xl border border-[var(--surface-hairline)] bg-[var(--surface-glass-strong)] px-3 py-1.5 backdrop-blur-md">
                                <div className="flex items-center gap-2">
                                  <span className="text-xs font-semibold capitalize text-[var(--foreground)]">
                                    {format(group.date, 'EEEE d MMMM yyyy', { locale: fr })}
                                  </span>
                                  {groupToday && (
                                    <span className="rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-semibold text-white">
                                      Aujourd’hui
                                    </span>
                                  )}
                                </div>
                                <button
                                  type="button"
                                  onClick={() => setSelectedDayKey(group.dayKey)}
                                  className="cursor-pointer text-[11px] font-medium text-emerald-700 tabular-nums hover:underline"
                                >
                                  {group.items.length} opération{group.items.length > 1 ? 's' : ''}
                                </button>
                              </div>

                              <div className="space-y-1.5">
                                {group.items.map((obj) => {
                                  const visual = getCalendarSlaVisual(obj, workflowTemplates, nowMs);
                                  const flowMeta = getFlowBadgeMeta(obj, workflowTemplates);
                                  const progress = computeOperationProgress(obj);
                                  const site = siteMap.get(obj.siteId);
                                  const assignee = userMap.get(obj.assigneeId);
                                  const launched = isObjectiveLaunched(obj.status);

                                  return (
                                    <button
                                      key={obj.id}
                                      type="button"
                                      onClick={() => setSelectedTaskId(obj.id)}
                                      className={`flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl border border-[var(--surface-hairline)] px-3.5 py-2.5 text-left transition-all hover:border-[var(--surface-hairline-strong)] ${visual.cardClass}`}
                                    >
                                      <div className="flex min-w-0 flex-1 items-center gap-3">
                                        <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${visual.dotClass}`} aria-hidden="true" />
                                        <div className="min-w-0 flex-1">
                                          <div className="flex flex-wrap items-center gap-1.5">
                                            <span className="truncate text-sm font-semibold text-[var(--foreground)]">
                                              {obj.title}
                                            </span>
                                            <span
                                              className={`inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${flowMeta.className}`}
                                            >
                                              {flowMeta.label}
                                            </span>
                                            {launched && (
                                              <Lock className="h-3 w-3 shrink-0 text-slate-400" aria-hidden="true" />
                                            )}
                                          </div>
                                          <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-400">
                                            {progress.activeStepTitle && (
                                              <span className="truncate text-slate-300">{progress.activeStepTitle}</span>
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
                                      </div>

                                      <div className="flex shrink-0 items-center gap-2.5">
                                        <div className="hidden items-center gap-1.5 sm:flex">
                                          <div className="h-1.5 w-16 overflow-hidden rounded-full bg-[var(--surface-subtle)]">
                                            <div className={`h-full rounded-full bg-emerald-500 w-p-${progress.pctStep}`} />
                                          </div>
                                          <span className="font-mono text-[10px] font-semibold text-slate-400 tabular-nums">
                                            {progress.pct}%
                                          </span>
                                        </div>

                                        <span
                                          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tabular-nums ${visual.badgeClass}`}
                                        >
                                          {visual.isPaused && <PauseCircle className="h-3 w-3" aria-hidden="true" />}
                                          {visual.label}
                                        </span>
                                      </div>
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )
                  ) : milestoneAgendaGroups.length === 0 ? (
                    <div className="flex h-full min-h-[240px] flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--surface-hairline-strong)] p-8 text-center text-xs text-slate-400">
                      Aucun jalon d’étape planifié sur les filtres actifs.
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {milestoneAgendaGroups.map((group) => (
                        <div key={group.dayKey} className="space-y-1.5">
                          <div className="sticky top-0 z-10 flex items-center justify-between rounded-xl border border-[var(--surface-hairline)] bg-[var(--surface-glass-strong)] px-3 py-1.5 backdrop-blur-md">
                            <span className="text-xs font-semibold capitalize text-[var(--foreground)]">
                              {format(group.date, 'EEEE d MMMM yyyy', { locale: fr })}
                            </span>
                            <span className="text-[11px] text-slate-400 tabular-nums">
                              {group.items.length} jalon{group.items.length > 1 ? 's' : ''}
                            </span>
                          </div>
                          <div className="space-y-1.5">
                            {group.items.map((m) => {
                              const mVisual = getMilestoneSlaVisual(m, nowMs);
                              return (
                                <button
                                  key={m.id}
                                  type="button"
                                  onClick={() => setSelectedTaskId(m.parentObjective.id)}
                                  className={`flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 text-left transition-colors ${mVisual.pillClass}`}
                                >
                                  <div className="min-w-0 flex-1">
                                    <p className="flex items-center gap-1.5 text-sm font-semibold">
                                      {m.isComex && (
                                        <span className="rounded bg-violet-600/15 px-1.5 py-0.5 text-[10px] font-bold text-violet-800">
                                          COMEX
                                        </span>
                                      )}
                                      <span className="truncate">{m.title}</span>
                                    </p>
                                    <p className="mt-0.5 truncate text-[11px] opacity-80">
                                      {m.category} · {m.parentObjective.title}
                                    </p>
                                  </div>
                                  <span className="shrink-0 font-mono text-xs font-semibold tabular-nums">
                                    {format(parseISO(m.dueDate), 'HH:mm')} · {mVisual.label}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Focused Priority SLA Radar (~30% = 4/12, Independent Internal Scroll) */}
                <aside
                  aria-label="Radar prioritaire SLA"
                  className="flex min-h-0 flex-col bg-[var(--surface-subtle)]/65 lg:col-span-4"
                >
                  <header className="flex shrink-0 items-center justify-between border-b border-[var(--surface-hairline)] px-4 py-2.5">
                    <div className="flex items-center gap-2">
                      <AlertTriangle className="h-4 w-4 text-amber-600" aria-hidden="true" />
                      <h2 className="text-xs font-semibold text-[var(--foreground)]">
                        Échéances sous surveillance
                      </h2>
                    </div>
                    <span className="rounded-full bg-[var(--surface-glass-strong)] px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-300 tabular-nums">
                      {radarObjectives.length}
                    </span>
                  </header>

                  <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-3.5 custom-scrollbar">
                    {radarObjectives.length === 0 ? (
                      <div className="liquid-glass flex flex-col items-center justify-center rounded-2xl p-6 text-center">
                        <CheckCircle2 className="mb-2 h-6 w-6 text-emerald-600" aria-hidden="true" />
                        <p className="text-xs font-semibold text-[var(--foreground)]">
                          Toutes les opérations sont dans les temps
                        </p>
                        <p className="mt-1 text-[11px] text-slate-400">
                          Aucun retard, aucune date proche (&lt; 48h) ni attente externe.
                        </p>
                      </div>
                    ) : (
                      radarObjectives.map((obj) => {
                        const visual = getCalendarSlaVisual(obj, workflowTemplates, nowMs);
                        const dueParsed = safeParseCalendarDate(obj.dueDate);
                        return (
                          <button
                            key={obj.id}
                            type="button"
                            onClick={() => setSelectedTaskId(obj.id)}
                            className={`flex w-full cursor-pointer flex-col gap-1 rounded-xl border border-[var(--surface-hairline)] p-3 text-left transition-all hover:border-[var(--surface-hairline-strong)] ${visual.cardClass}`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span
                                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold tabular-nums ${visual.badgeClass}`}
                              >
                                {visual.isPaused ? (
                                  <PauseCircle className="h-3 w-3" aria-hidden="true" />
                                ) : (
                                  <Clock className="h-3 w-3" aria-hidden="true" />
                                )}
                                {visual.label}
                              </span>
                              {dueParsed && (
                                <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                                  {format(dueParsed, 'dd MMM', { locale: fr })}
                                </span>
                              )}
                            </div>
                            <p className="line-clamp-1 text-xs font-semibold text-[var(--foreground)]">{obj.title}</p>
                            <p className="truncate text-[10.5px] text-slate-400">
                              {visual.flowLabel} · {siteMap.get(obj.siteId)?.name || '—'}
                            </p>
                          </button>
                        );
                      })
                    )}
                  </div>
                </aside>
              </div>
            )}
          </div>
        )}

        {/* -----------------------------------------------------------------
            Minimalist Integrated SLA Legend & Granularity Strip (~34px, shrink-0)
           ----------------------------------------------------------------- */}
        <footer
          aria-label="Légende SLA et granularité"
          className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-[var(--surface-hairline)] bg-[var(--surface-subtle)]/80 px-3 py-1.5 text-[11px]"
        >
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <button
              type="button"
              onClick={() => setDeadlineFilter((curr) => (curr === 'overdue' ? 'all' : 'overdue'))}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md px-1 py-0.5 transition-colors ${
                deadlineFilter === 'overdue'
                  ? 'bg-red-500/12 font-semibold text-red-700'
                  : 'text-slate-400 hover:text-[var(--foreground)]'
              }`}
            >
              <span className="h-2 w-2 rounded-full bg-red-500" aria-hidden="true" />
              <span className="tabular-nums">En retard ({legendCounts.overdue})</span>
            </button>

            <button
              type="button"
              onClick={() => setDeadlineFilter((curr) => (curr === 'critical_48h' ? 'all' : 'critical_48h'))}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md px-1 py-0.5 transition-colors ${
                deadlineFilter === 'critical_48h'
                  ? 'bg-amber-500/14 font-semibold text-amber-800'
                  : 'text-slate-400 hover:text-[var(--foreground)]'
              }`}
            >
              <span className="h-2 w-2 rounded-full bg-amber-500" aria-hidden="true" />
              <span className="tabular-nums">Bientôt &lt; 48h ({legendCounts.critical48h})</span>
            </button>

            <button
              type="button"
              onClick={() => setDeadlineFilter((curr) => (curr === 'paused' ? 'all' : 'paused'))}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md px-1 py-0.5 transition-colors ${
                deadlineFilter === 'paused'
                  ? 'bg-blue-500/12 font-semibold text-blue-700'
                  : 'text-slate-400 hover:text-[var(--foreground)]'
              }`}
            >
              <span className="h-2 w-2 rounded-full bg-blue-500" aria-hidden="true" />
              <span className="tabular-nums">En attente ({legendCounts.paused})</span>
            </button>

            <span className="inline-flex items-center gap-1.5 text-slate-400 tabular-nums">
              <span className="h-2 w-2 rounded-full bg-emerald-500" aria-hidden="true" />
              Dans les temps ({legendCounts.onTime})
            </span>

            <button
              type="button"
              onClick={() => setTypeFilter((curr) => (curr === 'comex_import' ? 'all' : 'comex_import'))}
              className={`inline-flex cursor-pointer items-center gap-1 rounded-md px-1 py-0.5 transition-colors ${
                typeFilter === 'comex_import'
                  ? 'bg-violet-500/14 font-semibold text-violet-700'
                  : 'text-slate-400 hover:text-[var(--foreground)]'
              }`}
            >
              <span className="rounded bg-violet-600/15 px-1 text-[9px] font-bold text-violet-800">COMEX</span>
              <span className="tabular-nums">({legendCounts.comex})</span>
            </button>
          </div>

          <div className="flex items-center gap-2.5">
            <div
              role="group"
              aria-label="Granularité d'affichage"
              className="inline-flex items-center rounded-lg border border-[var(--surface-hairline)] bg-[var(--surface-glass)] p-0.5"
            >
              <button
                type="button"
                aria-pressed={granularity === 'operations'}
                onClick={() => setGranularity('operations')}
                className={`cursor-pointer rounded-md px-2 py-0.5 text-[10.5px] font-medium transition-colors ${
                  granularity === 'operations'
                    ? 'bg-[var(--surface-glass-strong)] font-semibold text-emerald-700 shadow-2xs'
                    : 'text-slate-400 hover:text-[var(--foreground)]'
                }`}
              >
                Opérations ({filteredObjectives.length})
              </button>
              <button
                type="button"
                aria-pressed={granularity === 'milestones'}
                onClick={() => setGranularity('milestones')}
                className={`inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-0.5 text-[10.5px] font-medium transition-colors ${
                  granularity === 'milestones'
                    ? 'bg-[var(--surface-glass-strong)] font-semibold text-emerald-700 shadow-2xs'
                    : 'text-slate-400 hover:text-[var(--foreground)]'
                }`}
              >
                <Layers className="h-3 w-3" aria-hidden="true" />
                Jalons ({milestones.length})
              </button>
            </div>

            <span className="hidden items-center gap-1 text-[10.5px] text-slate-400 xl:inline-flex">
              <kbd className="rounded border border-[var(--surface-hairline-strong)] bg-[var(--surface-glass)] px-1 py-0.5 font-mono text-[9.5px] font-semibold text-slate-300">
                T
              </kbd>
              Aujourd’hui
            </span>
          </div>
        </footer>
      </section>

      {/* =====================================================================
          ZONE C — XL Full-Screen Modals (Zero Drawers, Zero Context Loss)
         ===================================================================== */}
      <OperationDetailsModal
        taskId={selectedTaskId}
        isOpen={Boolean(selectedTaskId)}
        onClose={() => setSelectedTaskId(null)}
        onSelectTask={(id) => setSelectedTaskId(id)}
        onDuplicateInEditor={(src) => {
          setDuplicateEditorSource(src);
          setCreateDueDate('');
        }}
      />

      <CalendarDayModal
        dayKey={selectedDayKey}
        isOpen={Boolean(selectedDayKey)}
        onClose={() => setSelectedDayKey(null)}
        objectives={selectedDayObjectives}
        milestones={selectedDayMilestones}
        nowMs={nowMs}
        canCreate={canCreate}
        canEdit={canEdit}
        onOpenObjective={(id) => setSelectedTaskId(id)}
        onCreateOnDate={(dayKey) => openCreateModalForDate(dayKey)}
        onRescheduleObjective={rescheduleObjectiveToDate}
      />

      <NewTaskModal
        isOpen={createDueDate !== null}
        defaultDueDate={createDueDate || undefined}
        initialDuplicateSource={duplicateEditorSource}
        onClose={() => {
          setCreateDueDate(null);
          setDuplicateEditorSource(null);
        }}
      />
    </div>
  );
}
