import {
  isBlockedObjective,
  isCritical48hObjective,
  isOverdueObjective,
  resolveDossierCategory,
  type DossierFlowCategory
} from '../dashboard/dashboardHelpers';
import {
  OPERATION_TYPE_OPTIONS,
  matchesOperationSlaFilter,
  matchesOperationTypeFilter,
  normalizeSlaFilter,
  normalizeTypeFilter,
  type OperationSlaFilter,
  type OperationTypeFilter
} from '../operations/operationsHelpers';
import { evaluateObjectiveSla } from '../../lib/slaUtils';
import {
  canTransitionObjectiveStatus,
  getObjectiveStatusRank,
  isObjectiveLockedTerminal
} from '../../lib/workflowStateMachine';
import type { Objective, ObjectiveStatus, WaitingThirdPartyType, WorkflowTemplate } from '../../types';

export type KanbanColumnId = 'Nouveau' | 'En cours' | 'Bloqué' | 'En validation' | 'Terminé';

export interface KanbanColumnDefinition {
  id: KanbanColumnId;
  title: string;
  dotColor: string;
  barColor: string;
  accentTopClass: string;
  wipSoftLimit: number;
}

export const KANBAN_COLUMNS: KanbanColumnDefinition[] = [
  {
    id: 'Nouveau',
    title: 'En attente',
    dotColor: 'bg-slate-400',
    barColor: 'bg-slate-400',
    accentTopClass: 'border-t-slate-400/50',
    wipSoftLimit: 8
  },
  {
    id: 'En cours',
    title: 'En cours',
    dotColor: 'bg-blue-500',
    barColor: 'bg-blue-500',
    accentTopClass: 'border-t-blue-500/60',
    wipSoftLimit: 8
  },
  {
    id: 'Bloqué',
    title: 'Attente tiers / Bloqué',
    dotColor: 'bg-amber-500',
    barColor: 'bg-amber-500',
    accentTopClass: 'border-t-amber-500/60',
    wipSoftLimit: 6
  },
  {
    id: 'En validation',
    title: 'Validation',
    dotColor: 'bg-violet-500',
    barColor: 'bg-violet-500',
    accentTopClass: 'border-t-violet-500/60',
    wipSoftLimit: 6
  },
  {
    id: 'Terminé',
    title: 'Clôturé',
    dotColor: 'bg-emerald-500',
    barColor: 'bg-emerald-500',
    accentTopClass: 'border-t-emerald-500/60',
    wipSoftLimit: 15
  }
];

export type KanbanTypeFilter = OperationTypeFilter;
export type KanbanUrgencyFilter = 'all' | 'overdue' | 'at_risk' | 'paused';

export const KANBAN_TYPE_OPTIONS: Array<{ id: KanbanTypeFilter; label: string }> = OPERATION_TYPE_OPTIONS;

export const KANBAN_URGENCY_OPTIONS: Array<{ id: KanbanUrgencyFilter; label: string }> = [
  { id: 'all', label: 'Tous' },
  { id: 'overdue', label: 'En retard' },
  { id: 'at_risk', label: 'À risque (< 48h)' },
  { id: 'paused', label: 'Bloqué (tiers)' }
];

const KANBAN_FLOW_SHORT_META: Record<DossierFlowCategory, { label: string; className: string }> = {
  local_biens: {
    label: 'Local',
    className: 'border-emerald-500/25 bg-emerald-500/10 text-emerald-700'
  },
  local_services: {
    label: 'Services',
    className: 'border-blue-500/25 bg-blue-500/10 text-blue-700'
  },
  comex_import: {
    label: 'COMEX',
    className: 'border-violet-500/25 bg-violet-500/10 text-violet-700'
  },
  fast_track: {
    label: 'Urgent',
    className: 'border-amber-500/30 bg-amber-500/14 text-amber-800'
  }
};

export function getKanbanFlowShortMeta(
  objective: Objective,
  templates: WorkflowTemplate[] = []
): { category: DossierFlowCategory; label: string; className: string } {
  const category = resolveDossierCategory(objective, templates);
  return {
    category,
    ...KANBAN_FLOW_SHORT_META[category]
  };
}

export function normalizeKanbanTypeFilter(raw: string | undefined): KanbanTypeFilter {
  return normalizeTypeFilter(raw);
}

export function normalizeKanbanUrgencyFilter(raw: string | undefined): KanbanUrgencyFilter {
  const normalized: OperationSlaFilter = normalizeSlaFilter(raw);
  if (normalized === 'overdue' || normalized === 'at_risk' || normalized === 'paused') {
    return normalized;
  }
  return 'all';
}

export function matchesKanbanTypeFilter(
  objective: Objective,
  rawTypeFilter: string | undefined,
  templates: WorkflowTemplate[] = []
): boolean {
  return matchesOperationTypeFilter(objective, rawTypeFilter, templates);
}

export function matchesKanbanUrgencyFilter(
  objective: Objective,
  rawUrgencyFilter: string | undefined,
  nowMs: number
): boolean {
  const urgency = normalizeKanbanUrgencyFilter(rawUrgencyFilter);
  if (urgency === 'all') return true;
  return matchesOperationSlaFilter(objective, urgency, nowMs);
}

/**
 * Maps every non-cancelled operational objective deterministically to one of the 5 Kanban columns:
 * - Nouveau            -> En attente
 * - En cours/En retard -> En cours (or Attente tiers / Bloqué when a step is paused/blocked)
 * - Bloqué             -> Attente tiers / Bloqué
 * - En validation      -> Validation
 * - Terminé            -> Clôturé
 */
export function resolveKanbanColumnId(objective: Objective, nowMs: number = Date.now()): KanbanColumnId | null {
  if (objective.status === 'Annulé') return null;
  if (objective.status === 'Nouveau') return 'Nouveau';
  if (objective.status === 'Terminé') return 'Terminé';
  if (objective.status === 'En validation') return 'En validation';
  if (objective.status === 'Bloqué') return 'Bloqué';

  const sla = evaluateObjectiveSla(objective, nowMs);
  if (sla.level === 'paused' || isBlockedObjective(objective)) {
    return 'Bloqué';
  }
  return 'En cours';
}

export function getKanbanColumnLabel(columnId: KanbanColumnId | ObjectiveStatus): string {
  const match = KANBAN_COLUMNS.find((c) => c.id === columnId);
  return match ? match.title : columnId;
}

/**
 * Evaluates strict forward-only drag-and-drop eligibility for a target column.
 * Once launched (rank >= 1), an operation can never move back to an earlier rank column.
 */
export function canDropInKanbanColumn(
  fromStatus: ObjectiveStatus,
  targetColumnId: KanbanColumnId
): { allowed: boolean; isLateralResume: boolean; error?: string } {
  if (isObjectiveLockedTerminal(fromStatus)) {
    return {
      allowed: false,
      isLateralResume: false,
      error: `Action impossible : un dossier « ${getKanbanColumnLabel(fromStatus)} » est définitivement verrouillé.`
    };
  }

  const check = canTransitionObjectiveStatus(fromStatus, targetColumnId);
  if (!check.allowed) {
    return {
      allowed: false,
      isLateralResume: false,
      error:
        check.error ||
        `Action impossible : un dossier déjà lancé ne peut pas revenir vers « ${getKanbanColumnLabel(targetColumnId)} ».`
    };
  }

  const isLateralResume =
    getObjectiveStatusRank(fromStatus) === 1 &&
    getObjectiveStatusRank(targetColumnId) === 1 &&
    targetColumnId === 'En cours' &&
    fromStatus === 'Bloqué';

  return { allowed: true, isLateralResume };
}

/**
 * Returns true ONLY when moving between two non-locking rank-1 states (En cours <-> Bloqué).
 * Forward rank promotions (Nouveau -> En cours, * -> En validation, * -> Terminé) are irreversible locks
 * and must NEVER expose an Undo action that would regress state.
 */
export function isKanbanTransitionReversible(fromStatus: ObjectiveStatus, toStatus: ObjectiveStatus): boolean {
  if (fromStatus === toStatus) return false;
  const fromRank = getObjectiveStatusRank(fromStatus);
  const toRank = getObjectiveStatusRank(toStatus);
  return (
    fromRank === 1 &&
    toRank === 1 &&
    canTransitionObjectiveStatus(fromStatus, toStatus).allowed &&
    canTransitionObjectiveStatus(toStatus, fromStatus).allowed
  );
}

export interface KanbanThirdPartyTag {
  kind: 'third_party' | 'blocked';
  label: string;
  party?: WaitingThirdPartyType;
}

/**
 * Extracts a concise discreet tag when a card is waiting on an external third party
 * (Fournisseur, Banque, Douane) or flagged with an internal blocking reason.
 */
export function getKanbanThirdPartyTag(objective: Objective, nowMs: number = Date.now()): KanbanThirdPartyTag | null {
  if (objective.status === 'Terminé' || objective.status === 'Annulé') return null;

  const sla = evaluateObjectiveSla(objective, nowMs);
  if (sla.level === 'paused') {
    const party = sla.waitingThirdParty || 'Fournisseur';
    return {
      kind: 'third_party',
      label: party,
      party
    };
  }

  if (objective.status === 'Bloqué' || isBlockedObjective(objective)) {
    const allSteps =
      objective.blocks && objective.blocks.length > 0
        ? objective.blocks.flatMap((b) => b.tasks || [])
        : objective.workflow || [];
    const blockedStep = allSteps.find((s) => s.status === 'Bloqué');
    return {
      kind: 'blocked',
      label: blockedStep?.blockingReason || 'Bloqué'
    };
  }

  return null;
}

/**
 * Sorts cards inside a column by operational SLA urgency so overdue and at-risk
 * dossiers immediately surface at the top.
 */
export function sortKanbanColumnCards(items: Objective[], nowMs: number): Objective[] {
  const rankCard = (obj: Objective): number => {
    if (obj.status === 'Terminé') return 6;
    if (isOverdueObjective(obj, nowMs)) return 0;
    if (isBlockedObjective(obj)) return 1;
    if (isCritical48hObjective(obj, nowMs) || evaluateObjectiveSla(obj, nowMs).level === 'orange') return 2;
    if (evaluateObjectiveSla(obj, nowMs).level === 'paused') return 3;
    if (obj.priority === 'Urgent') return 4;
    return 5;
  };

  return [...items].sort((a, b) => {
    const rDiff = rankCard(a) - rankCard(b);
    if (rDiff !== 0) return rDiff;
    const dueA = new Date(a.dueDate).getTime();
    const dueB = new Date(b.dueDate).getTime();
    if (Number.isFinite(dueA) && Number.isFinite(dueB) && dueA !== dueB) {
      return dueA - dueB;
    }
    return a.title.localeCompare(b.title, 'fr');
  });
}

export function snapPctTo5(value: number): number {
  return Math.round(Math.max(0, Math.min(100, value)) / 5) * 5;
}
