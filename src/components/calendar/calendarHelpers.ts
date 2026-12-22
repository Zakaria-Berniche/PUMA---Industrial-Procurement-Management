import { format, isSameDay, parseISO, startOfDay } from 'date-fns';
import { fr } from 'date-fns/locale';
import {
  DOSSIER_FLOW_LABELS,
  getObjectiveSteps,
  isActiveObjective,
  isCritical48hObjective,
  isOverdueObjective,
  resolveDossierCategory,
  type DossierFlowCategory
} from '../dashboard/dashboardHelpers';
import {
  OPERATION_TYPE_OPTIONS,
  matchesOperationTypeFilter,
  type OperationTypeFilter
} from '../operations/operationsHelpers';
import { evaluateObjectiveSla, evaluateStepSla, formatDurationCompact } from '../../lib/slaUtils';
import { isObjectiveLaunched, isObjectiveLockedTerminal } from '../../lib/workflowStateMachine';
import type { Objective, WaitingThirdPartyType, WorkflowStep, WorkflowTemplate } from '../../types';

export type CalendarViewScale = 'month' | 'week' | 'agenda';
export type CalendarGranularity = 'operations' | 'milestones';
export type CalendarTypeFilter = OperationTypeFilter;
export type CalendarDeadlineFilter = 'all' | 'critical_48h' | 'overdue' | 'paused';

export const CALENDAR_VIEW_OPTIONS: Array<{ id: CalendarViewScale; label: string }> = [
  { id: 'month', label: 'Mois' },
  { id: 'week', label: 'Semaine' },
  { id: 'agenda', label: 'Agenda' }
];

export const CALENDAR_TYPE_OPTIONS: Array<{ id: CalendarTypeFilter; label: string }> = OPERATION_TYPE_OPTIONS;

export const CALENDAR_DEADLINE_OPTIONS: Array<{ id: CalendarDeadlineFilter; label: string }> = [
  { id: 'all', label: 'Tous' },
  { id: 'critical_48h', label: 'Critiques (< 48h)' },
  { id: 'overdue', label: 'En retard' },
  { id: 'paused', label: 'Attente tiers' }
];

export interface CalendarMilestone {
  id: string;
  stepId: string;
  title: string;
  dueDate: string;
  category: string;
  serviceRole?: string;
  status: WorkflowStep['status'];
  slaHours?: number;
  waitingThirdParty?: WaitingThirdPartyType;
  step: WorkflowStep;
  parentObjective: Objective;
  isComex: boolean;
}

export type CalendarSlaTone = 'red' | 'amber' | 'blue' | 'emerald' | 'closed';

export interface CalendarSlaVisual {
  tone: CalendarSlaTone;
  label: string;
  shortLabel: string;
  pillClass: string;
  cardClass: string;
  badgeClass: string;
  dotClass: string;
  isPaused: boolean;
  isComex: boolean;
  flowCategory: DossierFlowCategory;
  flowLabel: string;
}

export function safeParseCalendarDate(iso?: string): Date | null {
  if (!iso) return null;
  const parsed = parseISO(iso);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function isObjectiveWaitingThirdParty(objective: Objective, nowMs: number = Date.now()): boolean {
  if (!isActiveObjective(objective)) return false;
  if (evaluateObjectiveSla(objective, nowMs).level === 'paused') return true;
  return getObjectiveSteps(objective).some((s) => s.status === 'En attente tiers');
}

export function isObjectiveCriticalDeadline(objective: Objective, nowMs: number = Date.now()): boolean {
  if (!isActiveObjective(objective)) return false;
  if (isOverdueObjective(objective, nowMs)) return false;
  if (isObjectiveWaitingThirdParty(objective, nowMs)) return false;
  return (
    isCritical48hObjective(objective, nowMs) ||
    evaluateObjectiveSla(objective, nowMs).level === 'orange' ||
    objective.healthStatus === 'Attention'
  );
}

export function matchesCalendarTypeFilter(
  objective: Objective,
  typeFilter: CalendarTypeFilter,
  templates: WorkflowTemplate[] = []
): boolean {
  return matchesOperationTypeFilter(objective, typeFilter, templates);
}

export function matchesCalendarDeadlineFilter(
  objective: Objective,
  deadlineFilter: CalendarDeadlineFilter,
  nowMs: number = Date.now()
): boolean {
  if (deadlineFilter === 'all') return true;
  if (deadlineFilter === 'overdue') return isOverdueObjective(objective, nowMs);
  if (deadlineFilter === 'critical_48h') return isObjectiveCriticalDeadline(objective, nowMs);
  if (deadlineFilter === 'paused') return isObjectiveWaitingThirdParty(objective, nowMs);
  return true;
}

export function getCalendarSlaVisual(
  objective: Objective,
  templates: WorkflowTemplate[] = [],
  nowMs: number = Date.now()
): CalendarSlaVisual {
  const flowCategory = resolveDossierCategory(objective, templates);
  const flowLabel = DOSSIER_FLOW_LABELS[flowCategory];
  const isComex = flowCategory === 'comex_import';
  const sla = evaluateObjectiveSla(objective, nowMs);

  if (objective.status === 'Terminé' || objective.status === 'Annulé') {
    return {
      tone: 'closed',
      label: objective.status === 'Terminé' ? 'Clôturé' : 'Annulé',
      shortLabel: objective.status === 'Terminé' ? 'Clôturé' : 'Annulé',
      pillClass:
        'border-l-[3px] border-l-slate-400 bg-[var(--surface-subtle)] text-slate-400 hover:bg-[var(--surface-subtle-hover)]',
      cardClass: 'border-l-[3px] border-l-slate-400 bg-[var(--surface-subtle)]/80 text-slate-300',
      badgeClass: 'border-[var(--surface-hairline-strong)] bg-[var(--surface-subtle)] text-slate-400',
      dotClass: 'bg-slate-400',
      isPaused: false,
      isComex,
      flowCategory,
      flowLabel
    };
  }

  if (isObjectiveWaitingThirdParty(objective, nowMs)) {
    const party =
      sla.waitingThirdParty ||
      getObjectiveSteps(objective).find((s) => s.status === 'En attente tiers')?.waitingThirdParty ||
      'tiers';
    return {
      tone: 'blue',
      label: `Attente ${party}`,
      shortLabel: `Pause · ${party}`,
      pillClass:
        'border-l-[3px] border-l-blue-500 bg-blue-500/12 text-blue-900 hover:bg-blue-500/20',
      cardClass: 'border-l-[3px] border-l-blue-500 bg-blue-500/[0.08] text-[var(--foreground)]',
      badgeClass: 'border-blue-500/30 bg-blue-500/12 text-blue-700',
      dotClass: 'bg-blue-500',
      isPaused: true,
      isComex,
      flowCategory,
      flowLabel
    };
  }

  if (isOverdueObjective(objective, nowMs) || objective.status === 'Bloqué') {
    const isOverdue = isOverdueObjective(objective, nowMs);
    const shortLabel = isOverdue
      ? sla.remainingMs < 0
        ? `-${formatDurationCompact(-sla.remainingMs)}`
        : 'Retard'
      : 'Bloqué';
    return {
      tone: 'red',
      label: isOverdue ? sla.label : 'Bloqué',
      shortLabel,
      pillClass: 'border-l-[3px] border-l-red-500 bg-red-500/12 text-red-900 hover:bg-red-500/20',
      cardClass: 'border-l-[3px] border-l-red-500 bg-red-500/[0.07] text-[var(--foreground)]',
      badgeClass: 'border-red-500/30 bg-red-500/12 text-red-700',
      dotClass: 'bg-red-500',
      isPaused: false,
      isComex,
      flowCategory,
      flowLabel
    };
  }

  if (isObjectiveCriticalDeadline(objective, nowMs)) {
    const shortLabel = sla.remainingMs > 0 ? formatDurationCompact(sla.remainingMs) : '< 48h';
    return {
      tone: 'amber',
      label: sla.remainingMs > 0 ? `${formatDurationCompact(sla.remainingMs)} rest.` : 'Critique < 48h',
      shortLabel,
      pillClass:
        'border-l-[3px] border-l-amber-500 bg-amber-500/14 text-amber-950 hover:bg-amber-500/22',
      cardClass: 'border-l-[3px] border-l-amber-500 bg-amber-500/[0.08] text-[var(--foreground)]',
      badgeClass: 'border-amber-500/30 bg-amber-500/14 text-amber-800',
      dotClass: 'bg-amber-500',
      isPaused: false,
      isComex,
      flowCategory,
      flowLabel
    };
  }

  const shortLabel = sla.remainingMs > 0 ? formatDurationCompact(sla.remainingMs) : 'OK';
  return {
    tone: 'emerald',
    label: sla.remainingMs > 0 ? `${formatDurationCompact(sla.remainingMs)} rest.` : 'Dans les temps',
    shortLabel,
    pillClass:
      'border-l-[3px] border-l-emerald-500 bg-emerald-500/10 text-emerald-950 hover:bg-emerald-500/18',
    cardClass: 'border-l-[3px] border-l-emerald-500 bg-emerald-500/[0.06] text-[var(--foreground)]',
    badgeClass: 'border-emerald-500/25 bg-emerald-500/10 text-emerald-700',
    dotClass: 'bg-emerald-500',
    isPaused: false,
    isComex,
    flowCategory,
    flowLabel
  };
}

export function getMilestoneSlaVisual(
  milestone: CalendarMilestone,
  nowMs: number = Date.now()
): {
  tone: CalendarSlaTone;
  label: string;
  pillClass: string;
  badgeClass: string;
  dotClass: string;
} {
  const evalSla = evaluateStepSla(milestone.step, nowMs);
  if (evalSla.level === 'completed') {
    return {
      tone: 'closed',
      label: 'Validé',
      pillClass:
        'border-l-[3px] border-l-slate-400 bg-[var(--surface-subtle)] text-slate-400 hover:bg-[var(--surface-subtle-hover)]',
      badgeClass: 'border-[var(--surface-hairline-strong)] bg-[var(--surface-subtle)] text-slate-400',
      dotClass: 'bg-slate-400'
    };
  }
  if (evalSla.level === 'paused') {
    return {
      tone: 'blue',
      label: `Attente ${evalSla.waitingThirdParty || 'tiers'}`,
      pillClass: 'border-l-[3px] border-l-blue-500 bg-blue-500/12 text-blue-900 hover:bg-blue-500/20',
      badgeClass: 'border-blue-500/30 bg-blue-500/12 text-blue-700',
      dotClass: 'bg-blue-500'
    };
  }
  if (evalSla.level === 'red' || milestone.status === 'Bloqué') {
    return {
      tone: 'red',
      label: milestone.status === 'Bloqué' ? 'Bloqué' : evalSla.label,
      pillClass: 'border-l-[3px] border-l-red-500 bg-red-500/12 text-red-900 hover:bg-red-500/20',
      badgeClass: 'border-red-500/30 bg-red-500/12 text-red-700',
      dotClass: 'bg-red-500'
    };
  }
  if (evalSla.level === 'orange' || milestone.status === 'Fait') {
    return {
      tone: 'amber',
      label: milestone.status === 'Fait' ? 'À valider' : evalSla.label,
      pillClass: 'border-l-[3px] border-l-amber-500 bg-amber-500/14 text-amber-950 hover:bg-amber-500/22',
      badgeClass: 'border-amber-500/30 bg-amber-500/14 text-amber-800',
      dotClass: 'bg-amber-500'
    };
  }
  return {
    tone: 'emerald',
    label: evalSla.label,
    pillClass: 'border-l-[3px] border-l-emerald-500 bg-emerald-500/10 text-emerald-950 hover:bg-emerald-500/18',
    badgeClass: 'border-emerald-500/25 bg-emerald-500/10 text-emerald-700',
    dotClass: 'bg-emerald-500'
  };
}

export function extractCalendarMilestones(
  objectives: Objective[],
  templates: WorkflowTemplate[] = []
): CalendarMilestone[] {
  const list: CalendarMilestone[] = [];
  for (const obj of objectives) {
    const isComex = resolveDossierCategory(obj, templates) === 'comex_import';
    const steps = getObjectiveSteps(obj);
    for (const step of steps) {
      if (!safeParseCalendarDate(step.dueDate)) continue;
      list.push({
        id: `${obj.id}__${step.id}`,
        stepId: step.id,
        title: step.title,
        dueDate: step.dueDate!,
        category: step.category || step.type,
        serviceRole: step.serviceRole,
        status: step.status,
        slaHours: step.slaHours,
        waitingThirdParty: step.waitingThirdParty,
        step,
        parentObjective: obj,
        isComex
      });
    }
  }
  return list.sort((a, b) => new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime());
}

/**
 * Sorts items inside a day cell / day modal so SLA emergencies always surface first.
 */
export function sortCalendarDayObjectives(items: Objective[], nowMs: number = Date.now()): Objective[] {
  const rank = (obj: Objective): number => {
    if (obj.status === 'Terminé' || obj.status === 'Annulé') return 5;
    if (isOverdueObjective(obj, nowMs)) return 0;
    if (obj.status === 'Bloqué') return 1;
    if (isObjectiveCriticalDeadline(obj, nowMs)) return 2;
    if (isObjectiveWaitingThirdParty(obj, nowMs)) return 3;
    return 4;
  };

  return [...items].sort((a, b) => {
    const rDiff = rank(a) - rank(b);
    if (rDiff !== 0) return rDiff;
    const dueA = new Date(a.dueDate).getTime();
    const dueB = new Date(b.dueDate).getTime();
    if (Number.isFinite(dueA) && Number.isFinite(dueB) && dueA !== dueB) {
      return dueA - dueB;
    }
    return a.title.localeCompare(b.title, 'fr');
  });
}

export interface RescheduleValidationResult {
  allowed: boolean;
  unchanged?: boolean;
  normalizedIso?: string;
  error?: string;
}

/**
 * Enforces strict SLA coherence & forward-only workflow integrity when rescheduling an objective:
 * 1. Terminal operations (Terminé / Annulé) are permanently locked.
 * 2. Target dueDate can never precede the operation's startDate.
 * 3. Launched operations (rank >= 1) never regress status, cannot be moved earlier than
 *    the last validated step completion date, and cannot be backdated into the past (< today)
 *    when moving earlier than their current dueDate.
 */
export function validateCalendarReschedule(
  objective: Objective,
  targetDate: Date,
  nowMs: number = Date.now()
): RescheduleValidationResult {
  if (Number.isNaN(targetDate.getTime())) {
    return { allowed: false, error: 'Date cible invalide.' };
  }

  if (isObjectiveLockedTerminal(objective.status)) {
    return {
      allowed: false,
      error: `Replanification bloquée : l’opération au statut « ${objective.status} » est verrouillée définitivement.`
    };
  }

  const origDue = safeParseCalendarDate(objective.dueDate);
  if (origDue && isSameDay(origDue, targetDate)) {
    return { allowed: true, unchanged: true, normalizedIso: objective.dueDate };
  }

  const targetStart = startOfDay(targetDate);
  const startDate = safeParseCalendarDate(objective.startDate);
  if (startDate && targetStart < startOfDay(startDate)) {
    return {
      allowed: false,
      error: `Cohérence SLA : l’échéance ne peut pas être antérieure au début du dossier (${format(startDate, 'd MMM yyyy', { locale: fr })}).`
    };
  }

  if (isObjectiveLaunched(objective.status)) {
    const steps = getObjectiveSteps(objective);
    let latestValidatedMs = -Infinity;
    for (const st of steps) {
      if (st.status === 'Validé' && st.completedAt) {
        const ms = new Date(st.completedAt).getTime();
        if (Number.isFinite(ms) && ms > latestValidatedMs) {
          latestValidatedMs = ms;
        }
      }
    }
    if (Number.isFinite(latestValidatedMs) && targetStart < startOfDay(new Date(latestValidatedMs))) {
      return {
        allowed: false,
        error: `Intégrité du flux : impossible de reculer l’échéance avant la dernière étape validée (${format(new Date(latestValidatedMs), 'd MMM yyyy', { locale: fr })}).`
      };
    }

    const todayStart = startOfDay(new Date(nowMs));
    const isMovingEarlier = origDue ? targetStart < startOfDay(origDue) : true;
    if (isMovingEarlier && targetStart < todayStart) {
      return {
        allowed: false,
        error:
          'Cohérence SLA : un dossier déjà lancé ne peut pas être replanifié rétroactivement sur une date passée.'
      };
    }
  }

  const hours = origDue ? origDue.getHours() : 17;
  const minutes = origDue ? origDue.getMinutes() : 0;
  const normalized = new Date(
    targetDate.getFullYear(),
    targetDate.getMonth(),
    targetDate.getDate(),
    hours,
    minutes,
    0,
    0
  );

  return {
    allowed: true,
    normalizedIso: normalized.toISOString()
  };
}

export interface CalendarLegendCounts {
  overdue: number;
  critical48h: number;
  paused: number;
  onTime: number;
  comex: number;
}

export function computeCalendarLegendCounts(
  objectives: Objective[],
  templates: WorkflowTemplate[] = [],
  nowMs: number = Date.now()
): CalendarLegendCounts {
  let overdue = 0;
  let critical48h = 0;
  let paused = 0;
  let onTime = 0;
  let comex = 0;

  for (const obj of objectives) {
    if (resolveDossierCategory(obj, templates) === 'comex_import' && isActiveObjective(obj)) {
      comex += 1;
    }
    if (!isActiveObjective(obj)) continue;
    if (isObjectiveWaitingThirdParty(obj, nowMs)) {
      paused += 1;
    } else if (isOverdueObjective(obj, nowMs) || obj.status === 'Bloqué') {
      overdue += 1;
    } else if (isObjectiveCriticalDeadline(obj, nowMs)) {
      critical48h += 1;
    } else {
      onTime += 1;
    }
  }

  return { overdue, critical48h, paused, onTime, comex };
}
