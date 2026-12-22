/**
 * Strict forward-only workflow state machine (Server-side enforcement).
 * Once a task or step is launched (rank >= 1), it can NEVER transition back
 * to a prior stage (e.g., Nouveau / Non démarré / En cours from Validation / Terminé).
 */

export type ObjectiveStatus =
  | 'Nouveau'
  | 'En cours'
  | 'En validation'
  | 'Bloqué'
  | 'En retard'
  | 'Terminé'
  | 'Annulé';

export type StepStatus =
  | 'Non démarré'
  | 'En traitement'
  | 'En attente'
  | 'En attente tiers'
  | 'Bloqué'
  | 'Fait'
  | 'Validé';

const OBJECTIVE_STATUS_RANK: Record<ObjectiveStatus, number> = {
  Nouveau: 0,
  'En cours': 1,
  Bloqué: 1,
  'En retard': 1,
  'En validation': 2,
  Terminé: 3,
  Annulé: 3
};

const STEP_STATUS_RANK: Record<StepStatus, number> = {
  'Non démarré': 0,
  'En attente': 0,
  'En traitement': 1,
  'En attente tiers': 1,
  Bloqué: 1,
  Fait: 2,
  Validé: 3
};

export interface TransitionCheckResult {
  allowed: boolean;
  error?: string;
}

export function getObjectiveStatusRank(status: string): number {
  return OBJECTIVE_STATUS_RANK[status as ObjectiveStatus] ?? 0;
}

export function getStepStatusRank(status: string): number {
  return STEP_STATUS_RANK[status as StepStatus] ?? 0;
}

export function isObjectiveLaunched(status: string): boolean {
  return getObjectiveStatusRank(status) >= 1;
}

export function isObjectiveTerminal(status: string): boolean {
  return status === 'Terminé' || status === 'Annulé';
}

export function validateObjectiveStatusTransition(fromStatus: string, toStatus: string): TransitionCheckResult {
  if (fromStatus === toStatus) {
    return { allowed: true };
  }

  // Terminal states (Terminé / Annulé) are strictly immutable
  if (isObjectiveTerminal(fromStatus)) {
    return {
      allowed: false,
      error: `Action impossible : une tâche au statut « ${fromStatus} » est verrouillée et ne peut plus être modifiée vers « ${toStatus} ».`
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

export function validateStepStatusTransition(fromStatus: string, toStatus: string): TransitionCheckResult {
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

interface StepLike {
  id: string;
  title?: string;
  status: string;
}

interface BlockLike {
  tasks?: StepLike[];
}

interface TaskLike {
  status: string;
  blocks?: BlockLike[];
  workflow?: StepLike[];
}

/**
 * Validates both top-level objective status and all nested workflow steps
 * against backward transitions.
 */
export function validateTaskUpdateTransitions(oldTask: TaskLike, nextTask: TaskLike): TransitionCheckResult {
  const statusCheck = validateObjectiveStatusTransition(oldTask.status, nextTask.status);
  if (!statusCheck.allowed) return statusCheck;

  const collectSteps = (task: TaskLike): Map<string, StepLike> => {
    const map = new Map<string, StepLike>();
    for (const block of task.blocks || []) {
      for (const step of block.tasks || []) {
        map.set(step.id, step);
      }
    }
    for (const step of task.workflow || []) {
      if (!map.has(step.id)) map.set(step.id, step);
    }
    return map;
  };

  const oldSteps = collectSteps(oldTask);
  const nextSteps = collectSteps(nextTask);

  for (const [stepId, oldStep] of oldSteps.entries()) {
    const nextStep = nextSteps.get(stepId);
    if (!nextStep) continue;
    const stepCheck = validateStepStatusTransition(oldStep.status, nextStep.status);
    if (!stepCheck.allowed) {
      return stepCheck;
    }
  }

  return { allowed: true };
}
