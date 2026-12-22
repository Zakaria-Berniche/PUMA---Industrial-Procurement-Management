import React, { useEffect, useMemo, useState } from 'react';
import { useStore } from '../store/useStore';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Drawer } from '../components/ui/Drawer';
import {
  startOfMonth,
  endOfMonth,
  startOfWeek,
  endOfWeek,
  eachDayOfInterval,
  format,
  isSameMonth,
  isSameDay,
  isToday,
  addMonths,
  subMonths,
  addWeeks,
  subWeeks,
  addDays,
  subDays,
  parseISO
} from 'date-fns';
import { fr } from 'date-fns/locale';
import {
  ChevronLeft,
  ChevronRight,
  Calendar as CalendarIcon,
  Clock,
  AlertCircle,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  MapPin,
  User as UserIcon,
  ExternalLink,
  Lock,
  PauseCircle,
  Layers
} from 'lucide-react';
import { TaskDetailsModal } from '../components/TaskDetailsModal';
import { NewTaskModal } from '../components/NewTaskModal';
import { canViewObjective, getVisibleSites } from '../lib/scope';
import { resolveObjectiveScope } from '../lib/slaUtils';
import { isObjectiveLaunched, isObjectiveLockedTerminal } from '../lib/workflowStateMachine';
import { InfoTooltip } from '../components/ui/InfoTooltip';
import type { Objective, WorkflowScope, WorkflowStep } from '../types';

type CalendarScale = 'day' | 'week' | 'month' | 'agenda';
type CalendarMode = 'operations' | 'milestones';

interface CalendarMilestone {
  id: string;
  stepId: string;
  title: string;
  dueDate: string;
  category: string;
  serviceRole?: string;
  status: WorkflowStep['status'];
  waitingThirdParty?: WorkflowStep['waitingThirdParty'];
  parentObjective: Objective;
}

function safeParseDate(iso?: string): Date | null {
  if (!iso) return null;
  const parsed = parseISO(iso);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function isObjectivePaused(obj: Objective): boolean {
  const steps =
    obj.blocks && obj.blocks.length > 0 ? obj.blocks.flatMap((b) => b.tasks || []) : obj.workflow || [];
  return steps.some((s) => s.status === 'En attente tiers');
}

function getEventAccentClasses(obj: Objective): string {
  if (obj.status === 'Terminé') {
    return 'border-l-[3px] border-l-emerald-500 bg-emerald-500/10 text-emerald-800 hover:bg-emerald-500/18';
  }
  if (isObjectivePaused(obj)) {
    return 'border-l-[3px] border-l-sky-500 bg-sky-500/12 text-sky-900 hover:bg-sky-500/20';
  }
  if (obj.priority === 'Urgent' || obj.status === 'Bloqué' || obj.healthStatus === 'Critique') {
    return 'border-l-[3px] border-l-red-500 bg-red-500/10 text-red-800 hover:bg-red-500/18';
  }
  if (obj.priority === 'Haute' || obj.status === 'En validation') {
    return 'border-l-[3px] border-l-amber-500 bg-amber-500/12 text-amber-800 hover:bg-amber-500/20';
  }
  return 'border-l-[3px] border-l-blue-500 bg-blue-500/10 text-blue-800 hover:bg-blue-500/18';
}

function getMilestoneAccentClasses(m: CalendarMilestone): string {
  if (m.status === 'Validé') {
    return 'border-l-[3px] border-l-emerald-500 bg-emerald-500/10 text-emerald-800 hover:bg-emerald-500/18';
  }
  if (m.status === 'En attente tiers') {
    return 'border-l-[3px] border-l-sky-500 bg-sky-500/12 text-sky-900 hover:bg-sky-500/20';
  }
  if (m.status === 'Bloqué') {
    return 'border-l-[3px] border-l-red-500 bg-red-500/10 text-red-800 hover:bg-red-500/18';
  }
  if (m.status === 'Fait') {
    return 'border-l-[3px] border-l-amber-500 bg-amber-500/12 text-amber-800 hover:bg-amber-500/20';
  }
  return 'border-l-[3px] border-l-blue-500 bg-blue-500/10 text-blue-800 hover:bg-blue-500/18';
}

export function CalendarView() {
  const {
    objectives,
    sites,
    users,
    workflowTemplates,
    currentUser,
    getScope,
    hasPermission,
    updateObjective,
    globalRules,
    showToast
  } = useStore();

  const userScope = getScope(currentUser);
  const visibleSites = useMemo(() => getVisibleSites(sites, currentUser, userScope), [sites, currentUser, userScope]);
  const canCreate = hasPermission(currentUser, 'tasks.create');
  const canEdit = hasPermission(currentUser, 'tasks.edit');

  const workHours = useMemo(() => {
    const start = Math.max(0, Math.min(22, globalRules?.workdayStartHour ?? 8));
    const end = Math.max(start + 1, Math.min(23, globalRules?.workdayEndHour ?? 19));
    return Array.from({ length: end - start + 1 }, (_, i) => start + i);
  }, [globalRules?.workdayStartHour, globalRules?.workdayEndHour]);

  const [scale, setScale] = useState<CalendarScale>('month');
  const [calendarMode, setCalendarMode] = useState<CalendarMode>('operations');
  const [siteFilter, setSiteFilter] = useState('all');
  const [scopeFilter, setScopeFilter] = useState<'all' | WorkflowScope>('all');
  const [currentDate, setCurrentDate] = useState(new Date());
  const [sideOpen, setSideOpen] = useState(false);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [previewTask, setPreviewTask] = useState<Objective | null>(null);
  const [createDueDate, setCreateDueDate] = useState<string | null>(null);
  const [dragOverDateKey, setDragOverDateKey] = useState<string | null>(null);
  const [nowTime, setNowTime] = useState(new Date());

  // Live current-hour indicator updates every minute
  useEffect(() => {
    const timer = window.setInterval(() => setNowTime(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const navigatePrev = () => {
    if (scale === 'day') setCurrentDate((d) => subDays(d, 1));
    else if (scale === 'week') setCurrentDate((d) => subWeeks(d, 1));
    else setCurrentDate((d) => subMonths(d, 1));
  };

  const navigateNext = () => {
    if (scale === 'day') setCurrentDate((d) => addDays(d, 1));
    else if (scale === 'week') setCurrentDate((d) => addWeeks(d, 1));
    else setCurrentDate((d) => addMonths(d, 1));
  };

  const jumpToday = () => setCurrentDate(new Date());

  const { monthDays, monthStart } = useMemo(() => {
    const ms = startOfMonth(currentDate);
    const me = endOfMonth(ms);
    const sDate = startOfWeek(ms, { weekStartsOn: 1 });
    const eDate = endOfWeek(me, { weekStartsOn: 1 });
    return {
      monthStart: ms,
      monthDays: eachDayOfInterval({ start: sDate, end: eDate })
    };
  }, [currentDate]);

  const weekDaysRange = useMemo(() => {
    const ws = startOfWeek(currentDate, { weekStartsOn: 1 });
    const we = endOfWeek(currentDate, { weekStartsOn: 1 });
    return eachDayOfInterval({ start: ws, end: we });
  }, [currentDate]);

  const weekLabels = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];

  const scopedObjectives = useMemo(() => {
    return (objectives || []).filter((t) => {
      if (t.type === 'Consultation Fournisseur') return false;
      if (!canViewObjective(t, currentUser, userScope)) return false;
      if (siteFilter !== 'all' && t.siteId !== siteFilter) return false;
      if (scopeFilter !== 'all' && resolveObjectiveScope(t, workflowTemplates) !== scopeFilter) return false;
      return true;
    });
  }, [objectives, currentUser, userScope, siteFilter, scopeFilter, workflowTemplates]);

  const milestones = useMemo<CalendarMilestone[]>(() => {
    const list: CalendarMilestone[] = [];
    for (const obj of scopedObjectives) {
      const steps =
        obj.blocks && obj.blocks.length > 0 ? obj.blocks.flatMap((b) => b.tasks || []) : obj.workflow || [];
      for (const step of steps) {
        if (!safeParseDate(step.dueDate)) continue;
        list.push({
          id: `${obj.id}__${step.id}`,
          stepId: step.id,
          title: step.title,
          dueDate: step.dueDate!,
          category: step.category || step.type,
          serviceRole: step.serviceRole,
          status: step.status,
          waitingThirdParty: step.waitingThirdParty,
          parentObjective: obj
        });
      }
    }
    return list.sort((a, b) => new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime());
  }, [scopedObjectives]);

  const milestonesByDayStr = useMemo(() => {
    const map: Record<string, CalendarMilestone[]> = {};
    milestones.forEach((m) => {
      const parsed = safeParseDate(m.dueDate);
      if (!parsed) return;
      const dayStr = format(parsed, 'yyyy-MM-dd');
      if (!map[dayStr]) map[dayStr] = [];
      map[dayStr].push(m);
    });
    return map;
  }, [milestones]);

  const getDayMilestones = (day: Date) => milestonesByDayStr[format(day, 'yyyy-MM-dd')] || [];
  const activeCalendarFilterCount = (siteFilter !== 'all' ? 1 : 0) + (scopeFilter !== 'all' ? 1 : 0);

  const { objectivesOfTheDay, importantDeadlines, agendaSorted } = useMemo(() => {
    const rightNow = new Date();
    const withValidDate = scopedObjectives.filter((t) => safeParseDate(t.dueDate) !== null);
    return {
      objectivesOfTheDay: withValidDate.filter((t) => {
        const d = safeParseDate(t.dueDate);
        return d !== null && isSameDay(d, rightNow) && t.status !== 'Terminé';
      }),
      importantDeadlines: withValidDate
        .filter((t) => (t.priority === 'Urgent' || t.priority === 'Haute') && t.status !== 'Terminé')
        .sort((a, b) => new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime())
        .slice(0, 6),
      agendaSorted: [...withValidDate].sort(
        (a, b) => new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime()
      )
    };
  }, [scopedObjectives]);

  const objectivesByDayStr = useMemo(() => {
    const map: Record<string, Objective[]> = {};
    scopedObjectives.forEach((obj) => {
      const parsed = safeParseDate(obj.dueDate);
      if (!parsed) return;
      const dayStr = format(parsed, 'yyyy-MM-dd');
      if (!map[dayStr]) map[dayStr] = [];
      map[dayStr].push(obj);
    });
    return map;
  }, [scopedObjectives]);

  const getDayObjectives = (day: Date) => objectivesByDayStr[format(day, 'yyyy-MM-dd')] || [];

  const rescheduleObjectiveToDate = (obj: Objective, targetDate: Date) => {
    if (!canEdit || isObjectiveLockedTerminal(obj.status)) return;
    const prevDueDate = obj.dueDate;
    const orig = safeParseDate(obj.dueDate) || new Date();
    const updatedDate = new Date(
      targetDate.getFullYear(),
      targetDate.getMonth(),
      targetDate.getDate(),
      orig.getHours(),
      orig.getMinutes()
    ).toISOString();

    if (format(orig, 'yyyy-MM-dd') === format(targetDate, 'yyyy-MM-dd')) return;

    updateObjective({ ...obj, dueDate: updatedDate });
    setPreviewTask((curr) => (curr && curr.id === obj.id ? { ...curr, dueDate: updatedDate } : curr));

    showToast({
      message: `Échéance déplacée au ${format(targetDate, 'd MMM yyyy', { locale: fr })}`,
      type: 'success',
      undoLabel: 'Annuler',
      onUndo: () => updateObjective({ ...obj, dueDate: prevDueDate })
    });
  };

  const handleDropOnDay = (e: React.DragEvent, day: Date) => {
    e.preventDefault();
    setDragOverDateKey(null);
    const draggedId = e.dataTransfer.getData('text/plain');
    const found = scopedObjectives.find((o) => o.id === draggedId);
    if (found) rescheduleObjectiveToDate(found, day);
  };

  const periodTitle =
    scale === 'day'
      ? format(currentDate, 'EEEE d MMMM yyyy', { locale: fr })
      : scale === 'week'
        ? `Semaine du ${format(weekDaysRange[0], 'd MMM', { locale: fr })} au ${format(weekDaysRange[6], 'd MMM yyyy', { locale: fr })}`
        : format(currentDate, 'MMMM yyyy', { locale: fr });

  const nowHour = nowTime.getHours();
  const nowLabel = format(nowTime, 'HH:mm');

  return (
    <div className="flex h-full min-h-0 flex-col gap-4 animate-in fade-in duration-200">
      {/* Top Toolbar */}
      <div className="flex shrink-0 flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1 className="flex items-center text-2xl font-semibold tracking-tight text-slate-50 sm:text-3xl">
            Calendrier
            <InfoTooltip
              title="Calendrier multi-échelles"
              definition="Planification en vues Jour, Semaine, Mois et Planning avec manipulation directe."
              howTo="Cliquez sur un jour vide pour créer une opération, glissez-déposez un événement pour replanifier son échéance, ou cliquez dessus pour l'aperçu rapide."
              impact="Visualise la charge temporelle sans surcharge et prévient les retards SLA."
            />
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Cliquez sur une case vide pour planifier · glissez une opération pour déplacer son échéance
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-tour="calendar-rail"
            onClick={() => setSideOpen((o) => !o)}
            aria-label={sideOpen ? 'Masquer le panneau priorités & mini-calendrier' : 'Afficher le mini-calendrier & priorités'}
            title={sideOpen ? 'Masquer le volet mini-calendrier' : 'Ouvrir mini-calendrier & échéances du jour'}
            className="liquid-glass inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl px-3 text-xs font-medium text-slate-200 transition-colors hover:text-slate-50"
          >
            {sideOpen ? (
              <PanelLeftClose className="h-4 w-4 text-emerald-500" aria-hidden="true" />
            ) : (
              <PanelLeftOpen className="h-4 w-4 text-emerald-500" aria-hidden="true" />
            )}
            <span className="hidden sm:inline">Mini-calendrier</span>
            {(importantDeadlines.length > 0 || activeCalendarFilterCount > 0) && (
              <Badge variant={activeCalendarFilterCount > 0 ? 'success' : 'warning'} className="px-1.5 py-0 text-[10px] tabular-nums">
                {activeCalendarFilterCount > 0 ? `${activeCalendarFilterCount} filtre` : importantDeadlines.length}
              </Badge>
            )}
          </button>

          {/* Operations vs Step Milestones Switcher */}
          <div className="liquid-pill inline-flex rounded-xl p-1" role="group" aria-label="Granularité calendrier">
            <button
              type="button"
              onClick={() => setCalendarMode('operations')}
              className={`min-h-[34px] cursor-pointer rounded-lg px-2.5 text-xs font-medium transition-colors ${
                calendarMode === 'operations'
                  ? 'bg-[var(--surface-glass-strong)] text-emerald-700 shadow-xs'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              Opérations
            </button>
            <button
              type="button"
              onClick={() => setCalendarMode('milestones')}
              className={`inline-flex min-h-[34px] cursor-pointer items-center gap-1 rounded-lg px-2.5 text-xs font-medium transition-colors ${
                calendarMode === 'milestones'
                  ? 'bg-[var(--surface-glass-strong)] text-emerald-700 shadow-xs'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              <Layers className="h-3.5 w-3.5" aria-hidden="true" />
              Jalons ({milestones.length})
            </button>
          </div>

          {/* Scale Switcher: Jour / Semaine / Mois / Planning */}
          <div className="liquid-pill inline-flex rounded-xl p-1" role="group" aria-label="Échelle du calendrier">
            {(
              [
                { id: 'day', label: 'Jour' },
                { id: 'week', label: 'Semaine' },
                { id: 'month', label: 'Mois' },
                { id: 'agenda', label: 'Planning' }
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setScale(opt.id)}
                className={`min-h-[34px] cursor-pointer rounded-lg px-3 text-xs font-medium transition-colors ${
                  scale === opt.id
                    ? 'bg-[var(--surface-glass-strong)] text-emerald-700 shadow-xs'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <Button type="button" variant="outline" size="sm" onClick={jumpToday} className="h-10">
            Aujourd’hui
          </Button>

          {canCreate && (
            <Button type="button" onClick={() => setCreateDueDate(format(currentDate, 'yyyy-MM-dd'))}>
              <Plus className="h-4 w-4" aria-hidden="true" /> Planifier
            </Button>
          )}
        </div>
      </div>

      {/* Full-Width Multi-Scale Calendar Canvas (100% width; Mini-Calendar opens as Slide-Over Drawer) */}
      <div className="flex min-h-0 flex-1 flex-col">
        <Card
          data-tour="calendar-grid"
          className="flex min-h-[520px] flex-1 flex-col overflow-hidden"
        >
          <CardHeader className="flex shrink-0 flex-row items-center justify-between border-b border-[var(--surface-hairline)] py-3.5">
            <CardTitle className="text-base capitalize text-slate-50 sm:text-lg">{periodTitle}</CardTitle>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                aria-label="Période précédente"
                onClick={navigatePrev}
                className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-[var(--surface-hairline)] text-slate-300 transition-colors hover:bg-[var(--surface-subtle)] hover:text-slate-50"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label="Période suivante"
                onClick={navigateNext}
                className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-[var(--surface-hairline)] text-slate-300 transition-colors hover:bg-[var(--surface-subtle)] hover:text-slate-50"
              >
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </CardHeader>

          <CardContent className="flex flex-1 flex-col overflow-auto p-0 custom-scrollbar">
            {/* VIEW 1: MONTH */}
            {scale === 'month' && (
              <div className="flex flex-1 flex-col">
                <div className="grid grid-cols-7 border-b border-[var(--surface-hairline)] bg-[var(--surface-subtle)]">
                  {weekLabels.map((wd) => (
                    <div key={wd} className="py-2 text-center text-xs font-semibold text-slate-400">
                      {wd}
                    </div>
                  ))}
                </div>
                <div className="grid flex-1 grid-cols-7 divide-x divide-y divide-[var(--surface-hairline)]">
                  {monthDays.map((day) => {
                    const dayKey = format(day, 'yyyy-MM-dd');
                    const dayTasks = getDayObjectives(day);
                    const dayMilestones = getDayMilestones(day);
                    const dayCount = calendarMode === 'milestones' ? dayMilestones.length : dayTasks.length;
                    const inMonth = isSameMonth(day, monthStart);
                    const today = isToday(day);
                    const isDropTarget = dragOverDateKey === dayKey;

                    return (
                      <div
                        key={dayKey}
                        onDragOver={(e) => {
                          if (!canEdit || calendarMode === 'milestones') return;
                          e.preventDefault();
                          if (dragOverDateKey !== dayKey) setDragOverDateKey(dayKey);
                        }}
                        onDragLeave={() => setDragOverDateKey(null)}
                        onDrop={(e) => {
                          if (calendarMode === 'operations') handleDropOnDay(e, day);
                        }}
                        onClick={() => {
                          if (canCreate) setCreateDueDate(dayKey);
                        }}
                        className={`min-h-[104px] p-2 transition-colors ${
                          !inMonth ? 'bg-[var(--surface-subtle)] opacity-55' : ''
                        } ${isDropTarget ? 'bg-emerald-500/12 ring-2 ring-inset ring-emerald-500/50' : ''} ${
                          canCreate ? 'cursor-pointer hover:bg-[var(--surface-subtle)]' : ''
                        }`}
                      >
                        <div className="mb-1.5 flex items-center justify-between">
                          <span
                            className={`flex h-6 w-6 items-center justify-center rounded-full text-xs tabular-nums ${
                              today
                                ? 'bg-emerald-600 font-semibold text-white'
                                : 'font-medium text-slate-300'
                            }`}
                          >
                            {format(day, 'd')}
                          </span>
                          {dayCount > 0 && (
                            <span className="text-[10px] font-medium text-slate-400 tabular-nums">
                              {dayCount}
                            </span>
                          )}
                        </div>

                        <div className="space-y-1">
                          {calendarMode === 'operations' ? (
                            <>
                              {dayTasks.slice(0, 3).map((obj) => (
                                <button
                                  key={obj.id}
                                  type="button"
                                  draggable={canEdit && !isObjectiveLockedTerminal(obj.status)}
                                  onDragStart={(e) => {
                                    e.stopPropagation();
                                    e.dataTransfer.setData('text/plain', obj.id);
                                  }}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setPreviewTask(obj);
                                  }}
                                  className={`flex w-full cursor-pointer items-center gap-1 truncate rounded-md px-2 py-1 text-left text-[11px] font-medium transition-colors ${getEventAccentClasses(obj)}`}
                                >
                                  {isObjectivePaused(obj) && (
                                    <PauseCircle className="h-3 w-3 shrink-0" aria-hidden="true" />
                                  )}
                                  <span className="truncate">{obj.title}</span>
                                </button>
                              ))}
                              {dayTasks.length > 3 && (
                                <p className="px-1 text-[10px] font-medium text-slate-400 tabular-nums">
                                  +{dayTasks.length - 3} autres
                                </p>
                              )}
                            </>
                          ) : (
                            <>
                              {dayMilestones.slice(0, 3).map((m) => (
                                <button
                                  key={m.id}
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setPreviewTask(m.parentObjective);
                                  }}
                                  title={`${m.category} · ${m.title} (${m.parentObjective.title})`}
                                  className={`flex w-full cursor-pointer items-center gap-1 truncate rounded-md px-2 py-1 text-left text-[11px] font-medium transition-colors ${getMilestoneAccentClasses(m)}`}
                                >
                                  {m.status === 'En attente tiers' && (
                                    <PauseCircle className="h-3 w-3 shrink-0" aria-hidden="true" />
                                  )}
                                  <span className="truncate">{m.title}</span>
                                </button>
                              ))}
                              {dayMilestones.length > 3 && (
                                <p className="px-1 text-[10px] font-medium text-slate-400 tabular-nums">
                                  +{dayMilestones.length - 3} jalons
                                </p>
                              )}
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* VIEW 2: WEEK (with Current-Time Line & Drag-Drop) */}
            {scale === 'week' && (
              <div className="flex min-w-[700px] flex-1 flex-col">
                <div className="grid grid-cols-8 border-b border-[var(--surface-hairline)] bg-[var(--surface-subtle)]">
                  <div className="p-2 text-center text-[11px] font-semibold text-slate-400">Heure</div>
                  {weekDaysRange.map((d) => (
                    <div
                      key={d.toISOString()}
                      className={`border-l border-[var(--surface-hairline)] p-2 text-center ${
                        isToday(d) ? 'bg-emerald-500/10' : ''
                      }`}
                    >
                      <span className="block text-[11px] font-medium capitalize text-slate-400">
                        {format(d, 'EEE', { locale: fr })}
                      </span>
                      <span
                        className={`mt-0.5 inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold tabular-nums ${
                          isToday(d) ? 'bg-emerald-600 text-white' : 'text-slate-100'
                        }`}
                      >
                        {format(d, 'd')}
                      </span>
                    </div>
                  ))}
                </div>

                {/* All-day / due-date strip */}
                <div className="grid grid-cols-8 border-b border-[var(--surface-hairline)] bg-[var(--surface-subtle)]/50">
                  <div className="p-2 text-center text-[10px] font-semibold text-slate-400">Échéances</div>
                  {weekDaysRange.map((day) => {
                    const dayKey = format(day, 'yyyy-MM-dd');
                    const dayTasks = getDayObjectives(day);
                    const dayMilestones = getDayMilestones(day);
                    return (
                      <div
                        key={dayKey}
                        onDragOver={(e) => {
                          if (!canEdit || calendarMode === 'milestones') return;
                          e.preventDefault();
                          setDragOverDateKey(dayKey);
                        }}
                        onDragLeave={() => setDragOverDateKey(null)}
                        onDrop={(e) => {
                          if (calendarMode === 'operations') handleDropOnDay(e, day);
                        }}
                        onClick={() => canCreate && setCreateDueDate(dayKey)}
                        className={`min-h-[68px] space-y-1 border-l border-[var(--surface-hairline)] p-1.5 transition-colors ${
                          dragOverDateKey === dayKey ? 'bg-emerald-500/12' : ''
                        } ${canCreate ? 'cursor-pointer hover:bg-[var(--surface-subtle)]' : ''}`}
                      >
                        {calendarMode === 'operations'
                          ? dayTasks.map((obj) => (
                              <button
                                key={obj.id}
                                type="button"
                                draggable={canEdit && !isObjectiveLockedTerminal(obj.status)}
                                onDragStart={(e) => e.dataTransfer.setData('text/plain', obj.id)}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setPreviewTask(obj);
                                }}
                                className={`flex w-full cursor-pointer items-center gap-1 truncate rounded-md px-1.5 py-1 text-left text-[11px] font-medium ${getEventAccentClasses(obj)}`}
                              >
                                {isObjectivePaused(obj) && (
                                  <PauseCircle className="h-3 w-3 shrink-0" aria-hidden="true" />
                                )}
                                <span className="truncate">{obj.title}</span>
                              </button>
                            ))
                          : dayMilestones.map((m) => (
                              <button
                                key={m.id}
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setPreviewTask(m.parentObjective);
                                }}
                                title={`${m.category} · ${m.title} (${m.parentObjective.title})`}
                                className={`flex w-full cursor-pointer items-center gap-1 truncate rounded-md px-1.5 py-1 text-left text-[11px] font-medium ${getMilestoneAccentClasses(m)}`}
                              >
                                {m.status === 'En attente tiers' && (
                                  <PauseCircle className="h-3 w-3 shrink-0" aria-hidden="true" />
                                )}
                                <span className="truncate">{m.title}</span>
                              </button>
                            ))}
                      </div>
                    );
                  })}
                </div>

                {/* Hourly grid with live real-time indicator bar */}
                <div className="divide-y divide-[var(--surface-hairline)]">
                  {workHours.map((hour) => {
                    const isCurrentHour = hour === nowHour;
                    return (
                      <div key={hour} className="relative grid h-12 grid-cols-8">
                        <div className="flex items-start justify-center pt-1 text-[11px] text-slate-400 tabular-nums">
                          {String(hour).padStart(2, '0')}:00
                        </div>
                        {weekDaysRange.map((d) => (
                          <div
                            key={d.toISOString()}
                            onClick={() => canCreate && setCreateDueDate(format(d, 'yyyy-MM-dd'))}
                            className={`border-l border-[var(--surface-hairline)] ${
                              canCreate ? 'cursor-pointer hover:bg-[var(--surface-subtle)]' : ''
                            }`}
                          />
                        ))}
                        {isCurrentHour && (
                          <div
                            aria-label={`Heure actuelle ${nowLabel}`}
                            className="pointer-events-none absolute inset-x-0 top-1/2 z-10 flex items-center"
                          >
                            <span className="ml-1 rounded-full bg-red-500 px-1.5 py-0.5 text-[10px] font-bold text-white tabular-nums">
                              {nowLabel}
                            </span>
                            <span className="h-0.5 flex-1 bg-red-500/80" />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* VIEW 3: DAY (Hourly timeline with current-hour line) */}
            {scale === 'day' && (
              <div className="flex flex-1 flex-col p-5">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    {calendarMode === 'milestones'
                      ? `Jalons d’étapes prévus ce jour (${getDayMilestones(currentDate).length})`
                      : `Opérations planifiées ce jour (${getDayObjectives(currentDate).length})`}
                  </span>
                </div>

                <div className="mb-5 space-y-2">
                  {calendarMode === 'operations' ? (
                    getDayObjectives(currentDate).length === 0 ? (
                      <div className="rounded-xl border border-dashed border-[var(--surface-hairline-strong)] p-6 text-center text-xs text-slate-400">
                        Aucune échéance prévue le {format(currentDate, 'd MMMM yyyy', { locale: fr })}.
                      </div>
                    ) : (
                      getDayObjectives(currentDate).map((obj) => (
                        <button
                          key={obj.id}
                          type="button"
                          onClick={() => setPreviewTask(obj)}
                          className={`flex w-full cursor-pointer items-center justify-between rounded-xl p-3 text-left ${getEventAccentClasses(obj)}`}
                        >
                          <span className="flex items-center gap-2 text-sm font-semibold">
                            {isObjectivePaused(obj) && <PauseCircle className="h-4 w-4 shrink-0" aria-hidden="true" />}
                            {obj.title}
                          </span>
                          <Badge variant="outline">{obj.status}</Badge>
                        </button>
                      ))
                    )
                  ) : getDayMilestones(currentDate).length === 0 ? (
                    <div className="rounded-xl border border-dashed border-[var(--surface-hairline-strong)] p-6 text-center text-xs text-slate-400">
                      Aucun jalon d’étape prévu le {format(currentDate, 'd MMMM yyyy', { locale: fr })}.
                    </div>
                  ) : (
                    getDayMilestones(currentDate).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setPreviewTask(m.parentObjective)}
                        className={`flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl p-3 text-left ${getMilestoneAccentClasses(m)}`}
                      >
                        <div className="min-w-0">
                          <p className="flex items-center gap-1.5 text-sm font-semibold">
                            {m.status === 'En attente tiers' && (
                              <PauseCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                            )}
                            <span className="truncate">{m.title}</span>
                          </p>
                          <p className="mt-0.5 truncate text-xs opacity-80">
                            {m.category}
                            {m.serviceRole ? ` · ${m.serviceRole}` : ''} · {m.parentObjective.title}
                          </p>
                        </div>
                        <Badge variant="outline">{m.status}</Badge>
                      </button>
                    ))
                  )}
                </div>

                <div className="divide-y divide-[var(--surface-hairline)] overflow-hidden rounded-2xl border border-[var(--surface-hairline)]">
                  {workHours.map((hour) => {
                    const isCurrentHour = isToday(currentDate) && hour === nowHour;
                    return (
                      <div
                        key={hour}
                        onClick={() => canCreate && setCreateDueDate(format(currentDate, 'yyyy-MM-dd'))}
                        className={`relative flex h-12 items-center px-4 ${
                          canCreate ? 'cursor-pointer hover:bg-[var(--surface-subtle)]' : ''
                        }`}
                      >
                        <span className="w-16 text-xs font-medium text-slate-400 tabular-nums">
                          {String(hour).padStart(2, '0')}:00
                        </span>
                        <div className="flex-1" />
                        {isCurrentHour && (
                          <div className="pointer-events-none absolute inset-x-0 top-1/2 z-10 flex items-center">
                            <span className="ml-2 rounded-full bg-red-500 px-2 py-0.5 text-[10px] font-bold text-white tabular-nums">
                              {nowLabel}
                            </span>
                            <span className="h-0.5 flex-1 bg-red-500/80" />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* VIEW 4: AGENDA / PLANNING */}
            {scale === 'agenda' && (
              <div className="divide-y divide-[var(--surface-hairline)] p-4">
                {calendarMode === 'operations' ? (
                  agendaSorted.length === 0 ? (
                    <div className="py-16 text-center text-sm text-slate-400">
                      Aucune opération planifiée dans votre périmètre.
                    </div>
                  ) : (
                    agendaSorted.map((obj) => {
                      const site = sites.find((s) => s.id === obj.siteId);
                      const assignee = users.find((u) => u.id === obj.assigneeId);
                      return (
                        <button
                          key={obj.id}
                          type="button"
                          onClick={() => setPreviewTask(obj)}
                          className="flex w-full cursor-pointer flex-wrap items-center justify-between gap-3 rounded-xl px-3 py-3.5 text-left transition-colors hover:bg-[var(--surface-subtle)]"
                        >
                          <div className="flex items-center gap-4">
                            <div className="w-24 shrink-0 text-xs font-semibold text-slate-300 tabular-nums">
                              {format(parseISO(obj.dueDate), 'dd MMM yyyy', { locale: fr })}
                            </div>
                            <div className={`rounded-lg px-3 py-1.5 ${getEventAccentClasses(obj)}`}>
                              <p className="flex items-center gap-1.5 text-sm font-semibold">
                                {isObjectivePaused(obj) && (
                                  <PauseCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                )}
                                {obj.title}
                              </p>
                              <p className="text-[11px] opacity-80">
                                {site?.name || '—'} · {assignee?.name || 'Non assigné'}
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            <Badge variant="outline">{obj.status}</Badge>
                            <Badge variant={obj.priority === 'Urgent' ? 'destructive' : obj.priority === 'Haute' ? 'warning' : 'secondary'}>
                              {obj.priority}
                            </Badge>
                          </div>
                        </button>
                      );
                    })
                  )
                ) : milestones.length === 0 ? (
                  <div className="py-16 text-center text-sm text-slate-400">
                    Aucun jalon d’étape planifié sur les filtres actifs.
                  </div>
                ) : (
                  milestones.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setPreviewTask(m.parentObjective)}
                      className="flex w-full cursor-pointer flex-wrap items-center justify-between gap-3 rounded-xl px-3 py-3.5 text-left transition-colors hover:bg-[var(--surface-subtle)]"
                    >
                      <div className="flex items-center gap-4">
                        <div className="w-28 shrink-0 text-xs font-semibold text-slate-300 tabular-nums">
                          {format(parseISO(m.dueDate), 'dd MMM · HH:mm', { locale: fr })}
                        </div>
                        <div className={`rounded-lg px-3 py-1.5 ${getMilestoneAccentClasses(m)}`}>
                          <p className="flex items-center gap-1.5 text-sm font-semibold">
                            {m.status === 'En attente tiers' && (
                              <PauseCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            )}
                            {m.title}
                          </p>
                          <p className="text-[11px] opacity-80">
                            {m.category}
                            {m.serviceRole ? ` · ${m.serviceRole}` : ''} · {m.parentObjective.title}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge variant="outline">
                          {m.status === 'En attente tiers'
                            ? `Attente ${m.waitingThirdParty || 'tiers'}`
                            : m.status}
                        </Badge>
                      </div>
                    </button>
                  ))
                )}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Slide-Over Mini-Calendar & Priorities Drawer (Task 1 — 0 grid compression) */}
      <Drawer
        isOpen={sideOpen}
        onClose={() => setSideOpen(false)}
        size="md"
        headerLeft={
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/12 text-emerald-600">
            <CalendarIcon className="h-5 w-5" aria-hidden="true" />
          </div>
        }
        title="Mini-calendrier & priorités"
        subtitle="Navigation rapide et échéances urgentes sans réduire la grille"
        bodyClassName="p-5 space-y-4"
      >
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Filtres calendrier
            </CardTitle>
            {activeCalendarFilterCount > 0 && (
              <button
                type="button"
                onClick={() => {
                  setSiteFilter('all');
                  setScopeFilter('all');
                }}
                className="cursor-pointer text-[11px] font-medium text-emerald-600 hover:underline"
              >
                Réinitialiser
              </button>
            )}
          </CardHeader>
          <CardContent className="space-y-3 pt-1">
            <div className="space-y-1">
              <label htmlFor="calendar-filter-scope" className="text-[11px] font-semibold text-slate-300">
                Périmètre métier
              </label>
              <select
                id="calendar-filter-scope"
                value={scopeFilter}
                onChange={(e) => setScopeFilter(e.target.value as 'all' | WorkflowScope)}
                className="liquid-input h-9 w-full cursor-pointer rounded-xl px-3 text-xs"
              >
                <option value="all">Tous périmètres</option>
                <option value="ACHATS LOCAUX">Achats Locaux</option>
                <option value="COMEX">COMEX</option>
                <option value="TRANSVERSAL">Transversal</option>
              </select>
            </div>
            {visibleSites.length > 0 && (
              <div className="space-y-1">
                <label htmlFor="calendar-filter-site" className="text-[11px] font-semibold text-slate-300">
                  Site d’exploitation
                </label>
                <select
                  id="calendar-filter-site"
                  value={siteFilter}
                  onChange={(e) => setSiteFilter(e.target.value)}
                  className="liquid-input h-9 w-full cursor-pointer rounded-xl px-3 text-xs"
                >
                  <option value="all">Tous mes sites ({visibleSites.length})</option>
                  {visibleSites.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-semibold capitalize text-slate-100">
              {format(currentDate, 'MMMM yyyy', { locale: fr })}
            </CardTitle>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setCurrentDate((d) => subMonths(d, 1))}
                aria-label="Mois précédent (mini-calendrier)"
                className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-slate-400 hover:bg-[var(--surface-subtle)] hover:text-slate-50"
              >
                <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => setCurrentDate((d) => addMonths(d, 1))}
                aria-label="Mois suivant (mini-calendrier)"
                className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-slate-400 hover:bg-[var(--surface-subtle)] hover:text-slate-50"
              >
                <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </CardHeader>
          <CardContent className="pt-1">
            <div className="mb-1 grid grid-cols-7 text-center text-[10px] font-medium text-slate-400">
              {['L', 'M', 'M', 'J', 'V', 'S', 'D'].map((d, i) => (
                <span key={i}>{d}</span>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-0.5 text-center">
              {monthDays.map((d) => {
                const hasItems =
                  calendarMode === 'milestones' ? getDayMilestones(d).length > 0 : getDayObjectives(d).length > 0;
                const selected = isSameDay(d, currentDate);
                const today = isToday(d);
                return (
                  <button
                    key={d.toISOString()}
                    type="button"
                    onClick={() => setCurrentDate(d)}
                    className={`relative flex h-8 w-full cursor-pointer items-center justify-center rounded-lg text-xs tabular-nums transition-colors ${
                      selected
                        ? 'bg-emerald-600 font-semibold text-white'
                        : today
                          ? 'bg-emerald-500/15 font-semibold text-emerald-600'
                          : isSameMonth(d, monthStart)
                            ? 'text-slate-200 hover:bg-[var(--surface-subtle)]'
                            : 'text-slate-400/40'
                    }`}
                  >
                    {format(d, 'd')}
                    {hasItems && !selected && (
                      <span className="absolute bottom-0.5 h-1 w-1 rounded-full bg-emerald-500" aria-hidden="true" />
                    )}
                  </button>
                );
              })}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2.5">
            <CardTitle className="flex items-center justify-between text-sm">
              <span className="flex items-center gap-2">
                <CalendarIcon className="h-4 w-4 text-emerald-500" aria-hidden="true" />
                Aujourd’hui
              </span>
              <Badge variant="secondary" className="tabular-nums">
                {objectivesOfTheDay.length}
              </Badge>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 pt-0">
            {objectivesOfTheDay.length === 0 ? (
              <p className="text-xs text-slate-400">Aucune échéance aujourd’hui.</p>
            ) : (
              objectivesOfTheDay.map((obj) => (
                <button
                  key={obj.id}
                  type="button"
                  onClick={() => {
                    setSideOpen(false);
                    setPreviewTask(obj);
                  }}
                  className={`w-full cursor-pointer rounded-xl p-2.5 text-left transition-colors ${getEventAccentClasses(obj)}`}
                >
                  <p className="line-clamp-1 text-xs font-semibold">{obj.title}</p>
                  <p className="mt-1 flex items-center gap-1 text-[11px] opacity-80 tabular-nums">
                    <Clock className="h-3 w-3" aria-hidden="true" />
                    {format(parseISO(obj.dueDate), 'HH:mm', { locale: fr })}
                  </p>
                </button>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2.5">
            <CardTitle className="flex items-center justify-between text-sm">
              <span className="flex items-center gap-2">
                <AlertCircle className="h-4 w-4 text-red-500" aria-hidden="true" />
                Échéances prioritaires
              </span>
              <Badge variant="secondary" className="tabular-nums">
                {importantDeadlines.length}
              </Badge>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 pt-0">
            {importantDeadlines.length === 0 ? (
              <p className="text-xs text-slate-400">Aucune échéance prioritaire en attente.</p>
            ) : (
              importantDeadlines.map((obj) => (
                <button
                  key={obj.id}
                  type="button"
                  onClick={() => {
                    setSideOpen(false);
                    setPreviewTask(obj);
                  }}
                  className={`w-full cursor-pointer rounded-xl p-2.5 text-left transition-colors ${getEventAccentClasses(obj)}`}
                >
                  <p className="line-clamp-1 text-xs font-semibold">{obj.title}</p>
                  <p className="mt-1 text-[11px] opacity-80 tabular-nums">
                    {format(parseISO(obj.dueDate), 'd MMM yyyy', { locale: fr })}
                  </p>
                </button>
              ))
            )}
          </CardContent>
        </Card>
      </Drawer>

      {/* Slide-Over Quick Preview Drawer (Task 1 — replaces centered modal & duplicate close button) */}
      <Drawer
        isOpen={Boolean(previewTask)}
        onClose={() => setPreviewTask(null)}
        size="md"
        title={previewTask?.title || ''}
        subtitle={
          previewTask ? (
            <span className="inline-flex flex-wrap items-center gap-1.5 pt-1">
              <Badge
                variant={
                  previewTask.priority === 'Urgent'
                    ? 'destructive'
                    : previewTask.priority === 'Haute'
                      ? 'warning'
                      : 'secondary'
                }
              >
                {previewTask.priority}
              </Badge>
              <Badge variant="outline">{previewTask.status}</Badge>
              {isObjectiveLaunched(previewTask.status) && (
                <Badge variant="secondary" className="gap-1 text-[10px]">
                  <Lock className="h-2.5 w-2.5" aria-hidden="true" />
                  {isObjectiveLockedTerminal(previewTask.status) ? 'Verrouillée' : 'Engagée'}
                </Badge>
              )}
            </span>
          ) : undefined
        }
        bodyClassName="p-6 space-y-5"
        footer={
          previewTask ? (
            <div className="flex justify-end">
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  const id = previewTask.id;
                  setPreviewTask(null);
                  setSelectedTaskId(id);
                }}
              >
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" /> Ouvrir la fiche complète
              </Button>
            </div>
          ) : undefined
        }
      >
        {previewTask && (
          <>
            <div className="liquid-surface space-y-3 rounded-2xl p-4 text-sm text-slate-300">
              <p className="flex items-center gap-2.5 tabular-nums">
                <Clock className="h-4 w-4 shrink-0 text-emerald-500" aria-hidden="true" />
                <span>
                  Échéance :{' '}
                  <strong className="text-slate-50">
                    {safeParseDate(previewTask.dueDate)
                      ? format(safeParseDate(previewTask.dueDate)!, 'EEEE d MMMM yyyy', { locale: fr })
                      : 'Non définie'}
                  </strong>
                </span>
              </p>
              <p className="flex items-center gap-2.5">
                <MapPin className="h-4 w-4 shrink-0 text-blue-500" aria-hidden="true" />
                <span>Site : {sites.find((s) => s.id === previewTask.siteId)?.name || 'Non spécifié'}</span>
              </p>
              <p className="flex items-center gap-2.5">
                <UserIcon className="h-4 w-4 shrink-0 text-violet-500" aria-hidden="true" />
                <span>Porteur : {users.find((u) => u.id === previewTask.assigneeId)?.name || 'Non assigné'}</span>
              </p>
            </div>

            {previewTask.description && (
              <div className="space-y-1.5">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Description</p>
                <p className="text-sm leading-relaxed text-slate-300">{previewTask.description}</p>
              </div>
            )}

            {canEdit && !isObjectiveLockedTerminal(previewTask.status) && (
              <div className="flex items-center justify-between rounded-xl border border-[var(--surface-hairline)] bg-[var(--surface-subtle)] px-3.5 py-3">
                <span className="text-xs font-medium text-slate-400">Décaler l’échéance :</span>
                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => rescheduleObjectiveToDate(previewTask, subDays(parseISO(previewTask.dueDate), 1))}
                  >
                    −1 jour
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => rescheduleObjectiveToDate(previewTask, addDays(parseISO(previewTask.dueDate), 1))}
                  >
                    +1 jour
                  </Button>
                </div>
              </div>
            )}
          </>
        )}
      </Drawer>

      <NewTaskModal
        isOpen={createDueDate !== null}
        defaultDueDate={createDueDate || undefined}
        onClose={() => setCreateDueDate(null)}
      />
      <TaskDetailsModal taskId={selectedTaskId} isOpen={!!selectedTaskId} onClose={() => setSelectedTaskId(null)} />
    </div>
  );
}
