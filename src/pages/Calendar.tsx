import React, { useState } from 'react';
import { useStore } from '../store/useStore';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card';
import { Badge } from '../components/ui/badge';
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
  parseISO
} from 'date-fns';
import { fr } from 'date-fns/locale';
import { ChevronLeft, ChevronRight, Calendar as CalendarIcon, Clock, AlertCircle } from 'lucide-react';
import { TaskDetailsModal } from '../components/TaskDetailsModal';
import { InfoTooltip } from '../components/ui/InfoTooltip';
import { canViewObjective } from '../lib/scope';

export function CalendarView() {
  const { objectives, currentUser, getScope } = useStore();
  const userScope = getScope(currentUser);
  const [currentDate, setCurrentDate] = useState(new Date());
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);

  const nextMonth = () => setCurrentDate(addMonths(currentDate, 1));
  const prevMonth = () => setCurrentDate(subMonths(currentDate, 1));

  const { days, monthStart } = React.useMemo(() => {
    const ms = startOfMonth(currentDate);
    const me = endOfMonth(ms);
    const sDate = startOfWeek(ms, { weekStartsOn: 1 });
    const eDate = endOfWeek(me, { weekStartsOn: 1 });

    return {
      monthStart: ms,
      days: eachDayOfInterval({ start: sDate, end: eDate })
    };
  }, [currentDate]);

  const weekDays = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];

  const scopedObjectives = React.useMemo(() => {
    return (objectives || []).filter(
      (t) => t.type !== 'Consultation Fournisseur' && canViewObjective(t, currentUser, userScope)
    );
  }, [objectives, currentUser, userScope]);

  const { objectivesOfTheDay, importantDeadlines } = React.useMemo(() => {
    const rightNow = new Date();
    return {
      objectivesOfTheDay: scopedObjectives.filter((t) => isSameDay(parseISO(t.dueDate), rightNow) && t.status !== 'Terminé'),
      importantDeadlines: scopedObjectives
        .filter((t) => (t.priority === 'Urgent' || t.priority === 'Haute') && t.status !== 'Terminé')
        .sort((a, b) => new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime())
        .slice(0, 6)
    };
  }, [scopedObjectives]);

  const objectivesByDayStr = React.useMemo(() => {
    const map: Record<string, typeof objectives> = {};
    scopedObjectives.forEach((obj) => {
      const dayStr = format(parseISO(obj.dueDate), 'yyyy-MM-dd');
      if (!map[dayStr]) map[dayStr] = [];
      map[dayStr].push(obj);
    });
    return map;
  }, [scopedObjectives]);

  const getDayObjectives = React.useCallback(
    (day: Date) => objectivesByDayStr[format(day, 'yyyy-MM-dd')] || [],
    [objectivesByDayStr]
  );

  return (
    <div className="flex h-full min-h-0 flex-col gap-5 animate-in fade-in duration-300">
      <div className="shrink-0">
        <h1 className="flex items-center text-2xl font-semibold tracking-tight text-slate-50 sm:text-3xl">
          Calendrier
          <InfoTooltip
            title="Calendrier des échéances"
            definition="Vue mensuelle consolidant toutes les dates limites des opérations visibles sur votre périmètre."
            howTo="Consultez les urgences dans la colonne de gauche ou cliquez sur une pastille du calendrier pour ouvrir le dossier."
            impact="Aide à anticiper les pics de charge et prévenir les dépassements SLA."
          />
        </h1>
        <p className="mt-1 text-sm text-slate-400">Échéances opérationnelles et jalons critiques de votre périmètre</p>
      </div>

      <div className="grid min-h-0 flex-1 grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Independent Side Rail */}
        <div
          data-tour="calendar-rail"
          className="flex min-h-0 flex-col gap-4 overflow-y-auto custom-scrollbar lg:col-span-3"
        >
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center justify-between text-sm">
                <span className="flex items-center gap-2">
                  <CalendarIcon className="h-4 w-4 text-emerald-500" aria-hidden="true" />
                  Aujourd'hui
                </span>
                <Badge variant="secondary" className="tabular-nums">
                  {objectivesOfTheDay.length}
                </Badge>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 pt-0">
              {objectivesOfTheDay.length === 0 ? (
                <p className="text-xs text-slate-400">Aucune échéance aujourd'hui.</p>
              ) : (
                objectivesOfTheDay.map((obj) => (
                  <button
                    key={obj.id}
                    type="button"
                    onClick={() => setSelectedTaskId(obj.id)}
                    className="w-full rounded-xl border border-[var(--surface-hairline)] bg-[var(--surface-subtle)] p-3 text-left transition-colors hover:border-emerald-500/40"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="line-clamp-1 text-sm font-medium text-slate-50">{obj.title}</p>
                      <Badge variant={obj.priority === 'Urgent' ? 'destructive' : 'warning'} className="text-[10px]">
                        {obj.priority}
                      </Badge>
                    </div>
                    <p className="mt-1.5 flex items-center gap-1.5 text-xs text-slate-400 tabular-nums">
                      <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                      {format(parseISO(obj.dueDate), 'HH:mm', { locale: fr })}
                    </p>
                  </button>
                ))
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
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
                <p className="text-xs text-slate-400">Aucune échéance urgente ou haute en attente.</p>
              ) : (
                importantDeadlines.map((obj) => (
                  <button
                    key={obj.id}
                    type="button"
                    onClick={() => setSelectedTaskId(obj.id)}
                    className="w-full rounded-xl border border-red-500/20 bg-red-500/5 p-3 text-left transition-colors hover:border-red-500/40"
                  >
                    <p className="line-clamp-1 text-sm font-medium text-slate-50">{obj.title}</p>
                    <p className="mt-1 text-xs font-medium text-red-500 tabular-nums">
                      Échéance : {format(parseISO(obj.dueDate), 'd MMM yyyy', { locale: fr })}
                    </p>
                  </button>
                ))
              )}
            </CardContent>
          </Card>
        </div>

        {/* Main Calendar Grid */}
        <Card data-tour="calendar-grid" className="flex min-h-[540px] flex-col overflow-hidden lg:col-span-9">
          <CardHeader className="flex shrink-0 flex-row items-center justify-between border-b border-[var(--surface-hairline)] py-4">
            <CardTitle className="text-lg capitalize text-slate-50">
              {format(currentDate, 'MMMM yyyy', { locale: fr })}
            </CardTitle>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                aria-label="Mois précédent"
                title="Mois précédent"
                onClick={prevMonth}
                className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--surface-hairline)] text-slate-400 transition-colors hover:bg-[var(--surface-subtle)] hover:text-slate-50"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => setCurrentDate(new Date())}
                className="h-10 rounded-xl border border-[var(--surface-hairline)] px-3.5 text-xs font-medium text-slate-200 transition-colors hover:bg-[var(--surface-subtle)]"
              >
                Aujourd'hui
              </button>
              <button
                type="button"
                aria-label="Mois suivant"
                title="Mois suivant"
                onClick={nextMonth}
                className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--surface-hairline)] text-slate-400 transition-colors hover:bg-[var(--surface-subtle)] hover:text-slate-50"
              >
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </CardHeader>

          <CardContent className="flex min-h-0 flex-1 flex-col p-0">
            <div className="grid shrink-0 grid-cols-7 border-b border-[var(--surface-hairline)] bg-[var(--surface-subtle)]">
              {weekDays.map((day) => (
                <div key={day} className="py-2.5 text-center text-xs font-medium text-slate-400">
                  {day}
                </div>
              ))}
            </div>
            <div className="grid flex-1 grid-cols-7 divide-x divide-y divide-[var(--surface-hairline)] overflow-y-auto custom-scrollbar">
              {days.map((day) => {
                const dayObjectives = getDayObjectives(day);
                const isCurrentMonth = isSameMonth(day, monthStart);

                return (
                  <div
                    key={day.toISOString()}
                    className={`min-h-[96px] p-2 transition-colors ${
                      !isCurrentMonth ? 'opacity-35' : ''
                    } ${isToday(day) ? 'bg-emerald-500/8' : 'hover:bg-[var(--surface-subtle)]'}`}
                  >
                    <div className="mb-1.5 flex items-center justify-between">
                      <span
                        className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-medium tabular-nums ${
                          isToday(day) ? 'bg-emerald-600 text-white' : 'text-slate-300'
                        }`}
                      >
                        {format(day, 'd')}
                      </span>
                      {dayObjectives.length > 0 && (
                        <span className="text-[10px] font-medium text-slate-400 tabular-nums">
                          {dayObjectives.length}
                        </span>
                      )}
                    </div>
                    <div className="max-h-[74px] space-y-1 overflow-y-auto pr-0.5 custom-scrollbar">
                      {dayObjectives.map((obj) => (
                        <button
                          key={obj.id}
                          type="button"
                          onClick={() => setSelectedTaskId(obj.id)}
                          title={obj.title}
                          className={`block w-full truncate rounded-lg border px-2 py-1 text-left text-[11px] font-medium transition-colors ${
                            obj.status === 'Terminé'
                              ? 'border-emerald-500/20 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 line-through opacity-75'
                              : obj.priority === 'Urgent'
                                ? 'border-red-500/25 bg-red-500/10 text-red-600 dark:text-red-400'
                                : 'border-[var(--surface-hairline)] bg-[var(--surface-glass-strong)] text-slate-200 hover:border-emerald-500/40'
                          }`}
                        >
                          {obj.title}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      </div>

      {selectedTaskId && (
        <TaskDetailsModal taskId={selectedTaskId} isOpen={!!selectedTaskId} onClose={() => setSelectedTaskId(null)} />
      )}
    </div>
  );
}
