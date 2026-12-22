import {
  DOSSIER_FLOW_LABELS,
  getActiveStepSummary,
  getEffectiveRemainingMs,
  getObjectiveSteps,
  isActiveObjective,
  isBlockedObjective,
  isCritical48hObjective,
  isOverdueObjective,
  matchesDossierFlowFilter,
  resolveDossierCategory,
  type DossierFlowCategory,
  type DossierFlowFilter
} from '../dashboard/dashboardHelpers';
import { evaluateObjectiveSla, formatDurationCompact } from '../../lib/slaUtils';
import {
  canTransitionObjectiveStatus,
  canTransitionStepStatus,
  isObjectiveLockedTerminal
} from '../../lib/workflowStateMachine';
import type { Objective, ObjectiveStatus, User, WaitingThirdPartyType, WorkflowStep, WorkflowTemplate } from '../../types';

export type OperationTypeFilter = DossierFlowFilter;
export type OperationSlaFilter = 'all' | 'on_time' | 'at_risk' | 'overdue' | 'paused';
export type OperationSortKey = 'sla_urgency' | 'recent' | 'stage';

export const OPERATION_TYPE_OPTIONS: Array<{ id: OperationTypeFilter; label: string }> = [
  { id: 'all', label: 'Tous' },
  { id: 'local_biens', label: 'Local Biens' },
  { id: 'local_services', label: 'Local Services' },
  { id: 'comex_import', label: 'COMEX Import' },
  { id: 'fast_track', label: 'Fast-Track' }
];

export const OPERATION_SLA_OPTIONS: Array<{ id: OperationSlaFilter; label: string }> = [
  { id: 'all', label: 'Tous' },
  { id: 'on_time', label: 'Dans les temps' },
  { id: 'at_risk', label: 'À risque (< 48h)' },
  { id: 'overdue', label: 'En retard' },
  { id: 'paused', label: 'Bloqué (tiers)' }
];

export const OPERATION_SORT_OPTIONS: Array<{ id: OperationSortKey; label: string }> = [
  { id: 'sla_urgency', label: 'Urgence SLA' },
  { id: 'recent', label: 'Plus récent' },
  { id: 'stage', label: 'Étape' }
];

export const FLOW_BADGE_STYLES: Record<DossierFlowCategory, string> = {
  local_biens: 'border-emerald-500/25 bg-emerald-500/10 text-emerald-700',
  local_services: 'border-blue-500/25 bg-blue-500/10 text-blue-700',
  comex_import: 'border-violet-500/25 bg-violet-500/10 text-violet-700',
  fast_track: 'border-amber-500/30 bg-amber-500/12 text-amber-800'
};

export function getFlowBadgeMeta(objective: Objective, templates: WorkflowTemplate[] = []): {
  category: DossierFlowCategory;
  label: string;
  className: string;
} {
  const category = resolveDossierCategory(objective, templates);
  return {
    category,
    label: DOSSIER_FLOW_LABELS[category],
    className: FLOW_BADGE_STYLES[category]
  };
}

/**
 * Normalizes persisted/drill-down `scopeFilter` values into Module 2's inline type filter.
 */
export function normalizeTypeFilter(raw: string | undefined): OperationTypeFilter {
  if (!raw || raw === 'all') return 'all';
  if (raw === 'local_biens' || raw === 'local_services' || raw === 'comex_import' || raw === 'fast_track') {
    return raw;
  }
  if (raw === 'COMEX') return 'comex_import';
  if (raw === 'ACHATS LOCAUX') return 'local_biens';
  if (raw === 'TRANSVERSAL') return 'local_services';
  return 'all';
}

/**
 * Normalizes persisted/drill-down `slaFilter` values into Module 2's inline SLA filter.
 */
export function normalizeSlaFilter(raw: string | undefined): OperationSlaFilter {
  if (!raw || raw === 'all') return 'all';
  if (raw === 'on_time' || raw === 'at_risk' || raw === 'overdue' || raw === 'paused') return raw;
  if (raw === 'green') return 'on_time';
  if (raw === 'orange') return 'at_risk';
  if (raw === 'red') return 'overdue';
  return 'all';
}

export function matchesOperationTypeFilter(
  objective: Objective,
  rawTypeFilter: string | undefined,
  templates: WorkflowTemplate[] = []
): boolean {
  const normalized = normalizeTypeFilter(rawTypeFilter);
  return matchesDossierFlowFilter(objective, normalized, templates);
}

export function isPausedThirdPartyObjective(objective: Objective, nowMs: number): boolean {
  return evaluateObjectiveSla(objective, nowMs).level === 'paused';
}

export function matchesOperationSlaFilter(
  objective: Objective,
  rawSlaFilter: string | undefined,
  nowMs: number
): boolean {
  const filter = normalizeSlaFilter(rawSlaFilter);
  if (filter === 'all') return true;

  const sla = evaluateObjectiveSla(objective, nowMs);
  const paused = sla.level === 'paused';
  const blocked = isBlockedObjective(objective);
  const overdue = isOverdueObjective(objective, nowMs);
  const atRisk =
    isActiveObjective(objective) &&
    !overdue &&
    !paused &&
    (isCritical48hObjective(objective, nowMs) || sla.level === 'orange' || objective.healthStatus === 'Attention');

  switch (filter) {
    case 'paused':
      return paused || blocked;
    case 'overdue':
      return overdue;
    case 'at_risk':
      return atRisk;
    case 'on_time':
      return !overdue && !atRisk && !paused && !blocked && objective.status !== 'Annulé';
    default:
      return true;
  }
}

export interface OperationProgressSummary {
  completedCount: number;
  totalCount: number;
  pct: number;
  pctStep: number;
  unit: 'micro' | 'steps';
  completedSteps: number;
  totalSteps: number;
  completedMicroSteps: number;
  totalMicroSteps: number;
  activeStepTitle: string | null;
}

/**
 * Computes progress for both micro-steps (preferred when defined in the template/model)
 * and workflow steps (fallback when an operation has no micro-steps).
 */
export function computeOperationProgress(objective: Objective): OperationProgressSummary {
  const steps = getObjectiveSteps(objective);
  const totalSteps = steps.length;
  const completedSteps = steps.filter((s) => s.status === 'Validé').length;

  let totalMicroSteps = 0;
  let completedMicroSteps = 0;

  for (const step of steps) {
    const msList = step.microSteps || [];
    totalMicroSteps += msList.length;
    if (step.status === 'Validé') {
      completedMicroSteps += msList.length;
    } else {
      completedMicroSteps += msList.filter((m) => m.isCompleted).length;
    }
  }

  const activeSummary = getActiveStepSummary(objective);

  if (objective.status === 'Terminé') {
    const useMicro = totalMicroSteps > 0;
    const total = useMicro ? totalMicroSteps : totalSteps;
    return {
      completedCount: total,
      totalCount: total,
      pct: 100,
      pctStep: 100,
      unit: useMicro ? 'micro' : 'steps',
      completedSteps: totalSteps,
      totalSteps,
      completedMicroSteps: totalMicroSteps,
      totalMicroSteps,
      activeStepTitle: null
    };
  }

  if (totalMicroSteps > 0) {
    const pct = Math.round((completedMicroSteps / totalMicroSteps) * 100);
    return {
      completedCount: completedMicroSteps,
      totalCount: totalMicroSteps,
      pct,
      pctStep: Math.min(100, Math.max(0, Math.round((pct / 100) * 20) * 5)),
      unit: 'micro',
      completedSteps,
      totalSteps,
      completedMicroSteps,
      totalMicroSteps,
      activeStepTitle: activeSummary.activeStep?.title ?? null
    };
  }

  const pct = totalSteps > 0 ? Math.round((completedSteps / totalSteps) * 100) : 0;
  return {
    completedCount: completedSteps,
    totalCount: totalSteps,
    pct,
    pctStep: Math.min(100, Math.max(0, Math.round((pct / 100) * 20) * 5)),
    unit: 'steps',
    completedSteps,
    totalSteps,
    completedMicroSteps: 0,
    totalMicroSteps: 0,
    activeStepTitle: activeSummary.activeStep?.title ?? null
  };
}

export interface OperationSlaDisplay {
  tone: 'emerald' | 'amber' | 'red' | 'blue' | 'slate';
  label: string;
  subLabel?: string;
  tooltip: string;
  isPausedThirdParty: boolean;
  waitingThirdParty?: WaitingThirdPartyType;
  badgeClass: string;
}

export function formatOperationSlaDisplay(objective: Objective, nowMs: number): OperationSlaDisplay {
  const sla = evaluateObjectiveSla(objective, nowMs);

  if (objective.status === 'Terminé') {
    return {
      tone: 'emerald',
      label: 'Clôturée',
      tooltip: 'Opération terminée et verrouillée',
      isPausedThirdParty: false,
      badgeClass: 'border-emerald-500/25 bg-emerald-500/10 text-emerald-700'
    };
  }

  if (objective.status === 'Annulé') {
    return {
      tone: 'slate',
      label: 'Annulée',
      tooltip: 'Opération annulée et verrouillée',
      isPausedThirdParty: false,
      badgeClass: 'border-[var(--surface-hairline-strong)] bg-[var(--surface-subtle)] text-slate-400'
    };
  }

  if (sla.level === 'paused') {
    const party = sla.waitingThirdParty || 'Fournisseur';
    return {
      tone: 'blue',
      label: `En attente ${party}`,
      subLabel: 'Pause SLA',
      tooltip: `Décompte SLA suspendu — en attente du tiers externe (${party})`,
      isPausedThirdParty: true,
      waitingThirdParty: party,
      badgeClass: 'border-blue-500/30 bg-blue-500/12 text-blue-700'
    };
  }

  if (isOverdueObjective(objective, nowMs)) {
    const remMs = getEffectiveRemainingMs(objective, nowMs);
    const delayLabel = remMs !== null && remMs < 0 ? formatDurationCompact(-remMs) : '';
    return {
      tone: 'red',
      label: delayLabel ? `Retard ${delayLabel}` : 'En retard',
      subLabel: objective.status === 'Bloqué' ? 'Bloqué' : undefined,
      tooltip: 'Délai SLA dépassé — action prioritaire requise',
      isPausedThirdParty: false,
      badgeClass: 'border-red-500/30 bg-red-500/12 text-red-700'
    };
  }

  if (isBlockedObjective(objective)) {
    return {
      tone: 'red',
      label: 'Bloqué',
      subLabel: sla.remainingMs > 0 ? `${formatDurationCompact(sla.remainingMs)} rest.` : undefined,
      tooltip: 'Un blocage interne empêche la progression normale du dossier',
      isPausedThirdParty: false,
      badgeClass: 'border-red-500/25 bg-red-500/10 text-red-700'
    };
  }

  const remMs = getEffectiveRemainingMs(objective, nowMs);
  const compactRemaining = remMs !== null && remMs > 0 ? `${formatDurationCompact(remMs)} rest.` : sla.label;

  if (isCritical48hObjective(objective, nowMs) || sla.level === 'orange' || objective.healthStatus === 'Attention') {
    return {
      tone: 'amber',
      label: compactRemaining,
      subLabel: 'À risque',
      tooltip: 'Échéance proche (< 48h ou ≤ 25% du SLA restant)',
      isPausedThirdParty: false,
      badgeClass: 'border-amber-500/30 bg-amber-500/14 text-amber-800'
    };
  }

  return {
    tone: 'emerald',
    label: compactRemaining,
    tooltip: 'Dossier dans les délais SLA nominaux',
    isPausedThirdParty: false,
    badgeClass: 'border-emerald-500/25 bg-emerald-500/10 text-emerald-700'
  };
}

export function sortOperations(objectives: Objective[], sortKey: OperationSortKey, nowMs: number): Objective[] {
  const getSlaUrgencyRank = (obj: Objective): number => {
    if (obj.status === 'Terminé') return 6;
    if (obj.status === 'Annulé') return 7;
    if (isOverdueObjective(obj, nowMs)) return 0;
    if (isBlockedObjective(obj)) return 1;
    if (isCritical48hObjective(obj, nowMs) || evaluateObjectiveSla(obj, nowMs).level === 'orange') return 2;
    if (evaluateObjectiveSla(obj, nowMs).level === 'paused') return 3;
    if (obj.priority === 'Urgent') return 4;
    return 5;
  };

  return [...objectives].sort((a, b) => {
    if (sortKey === 'recent') {
      const timeA = new Date(a.createdAt || a.startDate).getTime();
      const timeB = new Date(b.createdAt || b.startDate).getTime();
      return (Number.isFinite(timeB) ? timeB : 0) - (Number.isFinite(timeA) ? timeA : 0);
    }

    if (sortKey === 'stage') {
      const progA = computeOperationProgress(a);
      const progB = computeOperationProgress(b);
      if (progA.pct !== progB.pct) return progA.pct - progB.pct;
      return a.title.localeCompare(b.title, 'fr');
    }

    // Default: sla_urgency
    const rankDiff = getSlaUrgencyRank(a) - getSlaUrgencyRank(b);
    if (rankDiff !== 0) return rankDiff;
    const remA = getEffectiveRemainingMs(a, nowMs) ?? Number.POSITIVE_INFINITY;
    const remB = getEffectiveRemainingMs(b, nowMs) ?? Number.POSITIVE_INFINITY;
    if (remA !== remB) return remA - remB;
    return a.title.localeCompare(b.title, 'fr');
  });
}

export interface CompactTimelineEntry {
  id: string;
  kind: 'audit' | 'comment';
  actorName: string;
  badge: string;
  detail: string;
  timestamp: string;
  timestampMs: number;
  tone: 'emerald' | 'blue' | 'amber' | 'red' | 'slate';
  stepTitle?: string;
}

export function buildCompactOperationTimeline(objective: Objective, users: User[]): CompactTimelineEntry[] {
  const userMap = new Map((users || []).map((u) => [u.id, u.name]));
  const stepMap = new Map(getObjectiveSteps(objective).map((s) => [s.id, s.title]));
  const entries: CompactTimelineEntry[] = [];

  for (const log of objective.auditLog || []) {
    const tsMs = new Date(log.timestamp).getTime();
    if (!Number.isFinite(tsMs)) continue;
    const act = (log.action || '').toUpperCase();
    let tone: CompactTimelineEntry['tone'] = 'slate';
    let badge = log.action || 'Action';

    if (act.includes('SLA_PAUSE')) {
      tone = 'blue';
      badge = 'Pause SLA';
    } else if (act.includes('SLA_REPRISE')) {
      tone = 'emerald';
      badge = 'Reprise SLA';
    } else if (act.includes('REPLANIF')) {
      tone = 'amber';
      badge = 'Replanification';
    } else if (act.includes('VALID') || act.includes('CLÔT') || (log.newValue || '') === 'Terminé') {
      tone = 'emerald';
      badge = 'Validation';
    } else if (act.includes('ANNUL') || act.includes('BLOC')) {
      tone = 'red';
      badge = act.includes('ANNUL') ? 'Annulation' : 'Blocage';
    } else if (act.includes('STATUT')) {
      tone = 'amber';
      badge = 'Statut';
    } else if (act.includes('CRÉATION') || act.includes('CREATION')) {
      tone = 'blue';
      badge = 'Création';
    } else if (act.includes('DOCUMENT')) {
      tone = 'blue';
      badge = 'Document';
    } else if (act.includes('COMMENTAIRE')) {
      // Comments themselves are listed directly below to avoid duplicate lines
      continue;
    }

    entries.push({
      id: `audit_${log.id}`,
      kind: 'audit',
      actorName: log.userName || userMap.get(log.userId) || 'Système',
      badge,
      detail: log.details,
      timestamp: log.timestamp,
      timestampMs: tsMs,
      tone
    });
  }

  for (const comment of objective.comments || []) {
    const tsMs = new Date(comment.createdAt).getTime();
    if (!Number.isFinite(tsMs)) continue;
    entries.push({
      id: `comment_${comment.id}`,
      kind: 'comment',
      actorName: userMap.get(comment.userId) || 'Collaborateur',
      badge: comment.stepId ? 'Note étape' : 'Note',
      detail: comment.content,
      timestamp: comment.createdAt,
      timestampMs: tsMs,
      tone: 'slate',
      stepTitle: comment.stepId ? stepMap.get(comment.stepId) : undefined
    });
  }

  return entries.sort((a, b) => b.timestampMs - a.timestampMs);
}

export type ForwardFooterAction =
  | {
      kind: 'locked';
      label: string;
      tooltip: string;
    }
  | {
      kind: 'awaiting_manager';
      label: string;
      tooltip: string;
    }
  | {
      kind: 'validate_step';
      step: WorkflowStep;
      label: string;
      willCloseObjective: boolean;
    }
  | {
      kind: 'submit_step';
      step: WorkflowStep;
      label: string;
    }
  | {
      kind: 'advance_status';
      nextStatus: ObjectiveStatus;
      label: string;
      requiresConfirmation: boolean;
    };

/**
 * Resolves the single strictly forward-only advancement action for the XL Modal Sticky Footer.
 * Guarantees no backward action is ever offered once an operation or step is launched.
 */
export function resolveForwardFooterAction(
  objective: Objective,
  isManager: boolean,
  canEdit: boolean
): ForwardFooterAction {
  if (isObjectiveLockedTerminal(objective.status)) {
    return {
      kind: 'locked',
      label: objective.status === 'Terminé' ? 'Dossier clôturé (verrouillé)' : 'Dossier annulé (verrouillé)',
      tooltip: 'Cette opération est dans un état final verrouillé : aucun retour arrière n’est autorisé.'
    };
  }

  const steps = getObjectiveSteps(objective);
  const activeStep = steps.find((s) => s.status !== 'Validé');

  if (activeStep) {
    const remainingUnvalidated = steps.filter((s) => s.status !== 'Validé').length;
    const isLastStep = remainingUnvalidated === 1;
    const hasValidationStep = steps.some((s) => s.isValidationRequired || s.type === 'Validation');
    const willCloseObjective = isLastStep && !hasValidationStep;

    if (activeStep.status === 'Fait' || activeStep.status === 'Bloqué') {
      if (isManager && canTransitionStepStatus(activeStep.status, 'Validé').allowed) {
        return {
          kind: 'validate_step',
          step: activeStep,
          label: isLastStep ? 'Valider & clôturer le dossier' : 'Valider & passer à l’étape suivante',
          willCloseObjective: isLastStep
        };
      }
      return {
        kind: 'awaiting_manager',
        label: 'En attente validation responsable',
        tooltip: 'Étape soumise et verrouillée en sens unique : seul un responsable peut valider pour débloquer la suite.'
      };
    }

    if (!canEdit) {
      return {
        kind: 'locked',
        label: 'Lecture seule',
        tooltip: 'Vous disposez d’un accès en lecture seule sur cette opération.'
      };
    }

    // If manager OR step does not require external validation, allow direct forward advancement
    if ((isManager || !activeStep.isValidationRequired) && canTransitionStepStatus(activeStep.status, 'Validé').allowed) {
      return {
        kind: 'validate_step',
        step: activeStep,
        label: isLastStep ? 'Valider & clôturer le dossier' : 'Valider & passer à l’étape suivante',
        willCloseObjective: isLastStep || willCloseObjective
      };
    }

    return {
      kind: 'submit_step',
      step: activeStep,
      label: 'Soumettre l’étape pour validation'
    };
  }

  // All workflow steps validated (or operation without steps): advance objective status strictly forward
  if (!canEdit) {
    return {
      kind: 'locked',
      label: 'Lecture seule',
      tooltip: 'Vous disposez d’un accès en lecture seule sur cette opération.'
    };
  }

  if (objective.status === 'Nouveau' && canTransitionObjectiveStatus(objective.status, 'En cours').allowed) {
    return {
      kind: 'advance_status',
      nextStatus: 'En cours',
      label: 'Lancer l’opération',
      requiresConfirmation: false
    };
  }

  if (
    objective.status !== 'En validation' &&
    canTransitionObjectiveStatus(objective.status, 'En validation').allowed &&
    !isManager
  ) {
    return {
      kind: 'advance_status',
      nextStatus: 'En validation',
      label: 'Soumettre pour validation',
      requiresConfirmation: false
    };
  }

  if (canTransitionObjectiveStatus(objective.status, 'Terminé').allowed) {
    return {
      kind: 'advance_status',
      nextStatus: 'Terminé',
      label: 'Clôturer définitivement',
      requiresConfirmation: true
    };
  }

  return {
    kind: 'locked',
    label: 'Flux verrouillé',
    tooltip: 'Aucune transition ultérieure disponible.'
  };
}
