import type { ObjectiveStatus, StepStatus } from '../types';

/**
 * Strict forward-only workflow state machine (Frontend mirror of server/workflowStateMachine.ts).
 * Once an objective or workflow step is launched (rank >= 1), backward transitions are permanently forbidden.
 */

export const OBJECTIVE_STATUS_RANK: Record<ObjectiveStatus, number> = {
  Nouveau: 0,
  'En cours': 1,
  Bloqué: 1,
  'En retard': 1,
  'En validation': 2,
  Terminé: 3,
  Annulé: 3
};

export const STEP_STATUS_RANK: Record<StepStatus, number> = {
  'Non démarré': 0,
  'En attente': 0,
  'En traitement': 1,
  'En attente tiers': 1,
  Bloqué: 1,
  Fait: 2,
  Validé: 3
};

export interface TransitionCheck {
  allowed: boolean;
  error?: string;
}

export function getObjectiveStatusRank(status: ObjectiveStatus): number {
  return OBJECTIVE_STATUS_RANK[status] ?? 0;
}

export function getStepStatusRank(status: StepStatus): number {
  return STEP_STATUS_RANK[status] ?? 0;
}

export function isObjectiveLaunched(status: ObjectiveStatus): boolean {
  return getObjectiveStatusRank(status) >= 1;
}

export function isObjectiveLockedTerminal(status: ObjectiveStatus): boolean {
  return status === 'Terminé' || status === 'Annulé';
}

export function canTransitionObjectiveStatus(fromStatus: ObjectiveStatus, toStatus: ObjectiveStatus): TransitionCheck {
  if (fromStatus === toStatus) {
    return { allowed: true };
  }

  if (isObjectiveLockedTerminal(fromStatus)) {
    return {
      allowed: false,
      error: `Action impossible : une tâche au statut « ${fromStatus} » est verrouillée et ne peut plus revenir à « ${toStatus} ».`
    };
  }

  const fromRank = getObjectiveStatusRank(fromStatus);
  const toRank = getObjectiveStatusRank(toStatus);

  if (toRank < fromRank) {
    return {
      allowed: false,
      error: `Action impossible : une tâche lancée (« ${fromStatus} ») ne peut pas revenir à un état antérieur (« ${toStatus} »).`
    };
  }

  return { allowed: true };
}

export function canTransitionStepStatus(fromStatus: StepStatus, toStatus: StepStatus): TransitionCheck {
  if (fromStatus === toStatus) {
    return { allowed: true };
  }

  if (fromStatus === 'Validé') {
    return {
      allowed: false,
      error: `Action impossible : une étape validée ne peut pas revenir à « ${toStatus} ».`
    };
  }

  const fromRank = getStepStatusRank(fromStatus);
  const toRank = getStepStatusRank(toStatus);

  if (toRank < fromRank) {
    return {
      allowed: false,
      error: `Action impossible : une étape engagée (« ${fromStatus} ») ne peut pas revenir à un état antérieur (« ${toStatus} »).`
    };
  }

  return { allowed: true };
}
