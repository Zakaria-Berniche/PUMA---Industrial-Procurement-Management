import type {
  BusinessRulesConfig,
  Objective,
  WaitingThirdPartyType,
  WorkflowBlock,
  WorkflowScope,
  WorkflowStep,
  WorkflowTemplate
} from '../types';
import { addBusinessHoursClient, computeBusinessElapsedMsClient } from './businessLogic';

export type StepSlaLevel = 'completed' | 'paused' | 'green' | 'orange' | 'red' | 'pending';

export interface StepSlaEvaluation {
  level: StepSlaLevel;
  remainingMs: number;
  remainingPct: number;
  label: string;
  waitingThirdParty?: WaitingThirdPartyType;
}

export interface ObjectiveSlaSummary {
  level: StepSlaLevel;
  label: string;
  remainingMs: number;
  waitingThirdParty?: WaitingThirdPartyType;
  pausedStepCount: number;
  totalPausedMs: number;
}

const HOUR_MS = 3_600_000;

export function formatDurationCompact(ms: number): string {
  const abs = Math.max(0, Math.round(ms));
  const totalMinutes = Math.round(abs / 60_000);
  if (totalMinutes < 60) return `${Math.max(1, totalMinutes)} min`;
  const totalHours = Math.round(abs / HOUR_MS);
  if (totalHours < 48) return `${totalHours}h`;
  const days = Math.floor(totalHours / 24);
  const hours = totalHours % 24;
  return hours > 0 ? `${days}j ${hours}h` : `${days}j`;
}

export function formatHoursHuman(hours: number): string {
  const safe = Math.max(0, Math.round(hours));
  if (safe === 0) return 'Immédiat';
  if (safe < 24) return `${safe}h`;
  const days = Math.round((safe / 24) * 10) / 10;
  if (days === 1) return '1 jour';
  if (Number.isInteger(days)) return `${days} jours`;
  return `${String(days).replace('.', ',')} jours`;
}

/**
 * Computes sequential startDate and dueDate for every step across workflow blocks
 * using each unit's slaHours, starting from `startIso` (defaults to now).
 */
export function computeSequentialStepSchedule(
  blocks: WorkflowBlock[],
  startIso?: string,
  businessRules?: BusinessRulesConfig
): {
  blocks: WorkflowBlock[];
  totalSlaHours: number;
  finalDueDateIso: string;
} {
  const baseDate = startIso ? new Date(startIso) : new Date();
  let cursorMs = Number.isNaN(baseDate.getTime()) ? Date.now() : baseDate.getTime();
  let totalSlaHours = 0;

  const scheduledBlocks: WorkflowBlock[] = (blocks || []).map((block, bIdx) => {
    const blockStartMs = cursorMs;
    let blockSla = 0;

    const scheduledTasks: WorkflowStep[] = (block.tasks || []).map((task, tIdx) => {
      const hours = typeof task.slaHours === 'number' && task.slaHours >= 0 ? task.slaHours : 24;
      const stepStartMs = cursorMs;
      const stepDueDate = businessRules?.businessHoursSlaEnabled
        ? addBusinessHoursClient(new Date(stepStartMs), hours, businessRules)
        : new Date(stepStartMs + hours * HOUR_MS);
      const stepDueMs = stepDueDate.getTime();
      cursorMs = stepDueMs;
      blockSla += hours;
      totalSlaHours += hours;

      return {
        ...task,
        slaHours: hours,
        order: tIdx,
        startDate: task.startDate || new Date(stepStartMs).toISOString(),
        dueDate: task.dueDate || new Date(stepDueMs).toISOString()
      };
    });

    return {
      ...block,
      order: bIdx,
      slaHours: blockSla,
      startedAt: bIdx === 0 ? block.startedAt || new Date(blockStartMs).toISOString() : block.startedAt,
      tasks: scheduledTasks
    };
  });

  return {
    blocks: scheduledBlocks,
    totalSlaHours,
    finalDueDateIso: new Date(cursorMs).toISOString()
  };
}

/**
 * Evaluates a step's real-time SLA indicator:
 * - 'completed' : step is Validé
 * - 'paused'    : step is En attente tiers (Banque / Douane / Fournisseur) — SLA countdown frozen
 * - 'green'     : > 25% of SLA window remaining
 * - 'orange'    : <= 25% of SLA window remaining
 * - 'red'       : SLA deadline exceeded
 * - 'pending'   : no deadline computed yet
 *
 * Note: Upon resuming from a third-party wait, `step.dueDate` is shifted forward by the
 * exact pause duration so `dueDate` always reflects the true adjusted deadline.
 */
export function evaluateStepSla(
  step: WorkflowStep,
  nowMs: number = Date.now(),
  businessRules?: BusinessRulesConfig
): StepSlaEvaluation {
  if (step.status === 'Validé') {
    return {
      level: 'completed',
      remainingMs: 0,
      remainingPct: 100,
      label: 'Terminée'
    };
  }

  const dueMs = step.dueDate ? new Date(step.dueDate).getTime() : NaN;
  const startMs = step.startDate ? new Date(step.startDate).getTime() : NaN;
  const slaHours = typeof step.slaHours === 'number' && step.slaHours > 0 ? step.slaHours : 24;
  const useBiz = Boolean(businessRules?.businessHoursSlaEnabled);
  const windowMs =
    Number.isFinite(dueMs) && Number.isFinite(startMs) && dueMs > startMs
      ? useBiz
        ? Math.max(60_000, computeBusinessElapsedMsClient(startMs, dueMs, businessRules))
        : dueMs - startMs
      : slaHours * HOUR_MS;

  if (step.status === 'En attente tiers') {
    const freezeMs = step.slaPausedAt ? new Date(step.slaPausedAt).getTime() : nowMs;
    const effectiveFreeze = Number.isFinite(freezeMs) ? freezeMs : nowMs;
    const remainingMs = Number.isFinite(dueMs)
      ? useBiz
        ? computeBusinessElapsedMsClient(effectiveFreeze, dueMs, businessRules)
        : dueMs - effectiveFreeze
      : windowMs;
    const remainingPct = Math.max(0, Math.min(100, Math.round((remainingMs / windowMs) * 100)));
    const party = step.waitingThirdParty || 'Fournisseur';
    return {
      level: 'paused',
      remainingMs,
      remainingPct,
      label: `En attente ${party}`,
      waitingThirdParty: party
    };
  }

  if (!Number.isFinite(dueMs)) {
    return {
      level: 'pending',
      remainingMs: windowMs,
      remainingPct: 100,
      label: formatHoursHuman(slaHours)
    };
  }

  const remainingMs = useBiz ? computeBusinessElapsedMsClient(nowMs, dueMs, businessRules) : dueMs - nowMs;
  const remainingPct = Math.round((remainingMs / windowMs) * 100);
  const warningRemainingPct = Math.max(5, 100 - (businessRules?.slaWarningPct ?? 75));

  if (remainingMs < 0) {
    return {
      level: 'red',
      remainingMs,
      remainingPct: 0,
      label: `Retard +${formatDurationCompact(-remainingMs)}`
    };
  }

  if (remainingPct <= warningRemainingPct) {
    return {
      level: 'orange',
      remainingMs,
      remainingPct,
      label: `${formatDurationCompact(remainingMs)} restant`
    };
  }

  return {
    level: 'green',
    remainingMs,
    remainingPct: Math.min(100, remainingPct),
    label: `${formatDurationCompact(remainingMs)} restant`
  };
}

/**
 * Resolves the business perimeter (ACHATS LOCAUX | COMEX | TRANSVERSAL) of an operation
 * from its linked workflow template, department, or type.
 */
export function resolveObjectiveScope(
  objective: Objective,
  templates: WorkflowTemplate[] = []
): WorkflowScope {
  if (objective.workflowTemplateId) {
    const matched = templates.find((t) => t.id === objective.workflowTemplateId);
    if (matched?.scope) return matched.scope;
    const idLower = objective.workflowTemplateId.toLowerCase();
    if (idLower.includes('cmx_')) return 'COMEX';
    if (idLower.includes('trv_')) return 'TRANSVERSAL';
    if (idLower.includes('loc_')) return 'ACHATS LOCAUX';
  }

  const deptUpper = (objective.department || '').toUpperCase();
  if (deptUpper.includes('COMEX') || deptUpper.includes('IMPORT') || deptUpper.includes('EXPORT')) {
    return 'COMEX';
  }

  if (objective.type === 'Audit Sécurité') {
    return 'TRANSVERSAL';
  }

  return 'ACHATS LOCAUX';
}

/**
 * Evaluates the overall live SLA state of an objective across its workflow steps
 * (prioritizing overdue > warning > third-party pause > healthy).
 */
export function evaluateObjectiveSla(
  objective: Objective,
  nowMs: number = Date.now()
): ObjectiveSlaSummary {
  const allSteps: WorkflowStep[] =
    objective.blocks && objective.blocks.length > 0
      ? objective.blocks.flatMap((b) => b.tasks || [])
      : objective.workflow || [];

  const totalPausedMs = allSteps.reduce((acc, step) => {
    let paused = step.slaPausedTotalMs || 0;
    if (step.status === 'En attente tiers' && step.slaPausedAt) {
      const start = new Date(step.slaPausedAt).getTime();
      if (Number.isFinite(start)) paused += Math.max(0, nowMs - start);
    }
    return acc + paused;
  }, 0);

  if (objective.status === 'Terminé' || objective.status === 'Annulé') {
    return {
      level: 'completed',
      label: objective.status === 'Terminé' ? 'Terminée' : 'Annulée',
      remainingMs: 0,
      pausedStepCount: 0,
      totalPausedMs
    };
  }

  const pausedSteps = allSteps.filter((s) => s.status === 'En attente tiers');
  const activeStep = allSteps.find((s) => s.status !== 'Validé');

  if (activeStep) {
    const stepEval = evaluateStepSla(activeStep, nowMs);
    if (stepEval.level === 'paused') {
      return {
        level: 'paused',
        label: `Attente ${stepEval.waitingThirdParty || 'tiers'}`,
        remainingMs: stepEval.remainingMs,
        waitingThirdParty: stepEval.waitingThirdParty,
        pausedStepCount: pausedSteps.length,
        totalPausedMs
      };
    }
    if (stepEval.level === 'red' || stepEval.level === 'orange' || stepEval.level === 'green') {
      return {
        level: stepEval.level,
        label: stepEval.label,
        remainingMs: stepEval.remainingMs,
        pausedStepCount: pausedSteps.length,
        totalPausedMs
      };
    }
  }

  // Fallback to overall objective dueDate when no step dueDate exists
  const dueMs = objective.dueDate ? new Date(objective.dueDate).getTime() : NaN;
  const startMs = objective.startDate ? new Date(objective.startDate).getTime() : NaN;
  if (!Number.isFinite(dueMs)) {
    return {
      level: 'pending',
      label: 'Délai à définir',
      remainingMs: 0,
      pausedStepCount: pausedSteps.length,
      totalPausedMs
    };
  }

  const windowMs =
    Number.isFinite(startMs) && dueMs > startMs
      ? dueMs - startMs
      : Math.max(1, (objective.totalSlaHours || 48) * HOUR_MS);
  const remainingMs = dueMs - nowMs;
  const remainingPct = Math.round((remainingMs / windowMs) * 100);

  if (remainingMs < 0) {
    return {
      level: 'red',
      label: `Retard +${formatDurationCompact(-remainingMs)}`,
      remainingMs,
      pausedStepCount: pausedSteps.length,
      totalPausedMs
    };
  }
  if (remainingPct <= 25) {
    return {
      level: 'orange',
      label: `${formatDurationCompact(remainingMs)} restant`,
      remainingMs,
      pausedStepCount: pausedSteps.length,
      totalPausedMs
    };
  }
  return {
    level: 'green',
    label: `${formatDurationCompact(remainingMs)} restant`,
    remainingMs,
    pausedStepCount: pausedSteps.length,
    totalPausedMs
  };
}

