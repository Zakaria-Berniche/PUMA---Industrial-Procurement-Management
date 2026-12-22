import type { WaitingThirdPartyType, WorkflowBlock, WorkflowStep } from '../types';

export type StepSlaLevel = 'completed' | 'paused' | 'green' | 'orange' | 'red' | 'pending';

export interface StepSlaEvaluation {
  level: StepSlaLevel;
  remainingMs: number;
  remainingPct: number;
  label: string;
  waitingThirdParty?: WaitingThirdPartyType;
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

/**
 * Computes sequential startDate and dueDate for every step across workflow blocks
 * using each unit's slaHours, starting from `startIso` (defaults to now).
 */
export function computeSequentialStepSchedule(
  blocks: WorkflowBlock[],
  startIso?: string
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
      const stepDueMs = stepStartMs + hours * HOUR_MS;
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
export function evaluateStepSla(step: WorkflowStep, nowMs: number = Date.now()): StepSlaEvaluation {
  if (step.status === 'Validé') {
    return {
      level: 'completed',
      remainingMs: 0,
      remainingPct: 100,
      label: 'SLA respecté'
    };
  }

  const dueMs = step.dueDate ? new Date(step.dueDate).getTime() : NaN;
  const startMs = step.startDate ? new Date(step.startDate).getTime() : NaN;
  const slaHours = typeof step.slaHours === 'number' && step.slaHours > 0 ? step.slaHours : 24;
  const windowMs =
    Number.isFinite(dueMs) && Number.isFinite(startMs) && dueMs > startMs
      ? dueMs - startMs
      : slaHours * HOUR_MS;

  if (step.status === 'En attente tiers') {
    const freezeMs = step.slaPausedAt ? new Date(step.slaPausedAt).getTime() : nowMs;
    const effectiveFreeze = Number.isFinite(freezeMs) ? freezeMs : nowMs;
    const remainingMs = Number.isFinite(dueMs) ? dueMs - effectiveFreeze : windowMs;
    const remainingPct = Math.max(0, Math.min(100, Math.round((remainingMs / windowMs) * 100)));
    const party = step.waitingThirdParty || 'Fournisseur';
    return {
      level: 'paused',
      remainingMs,
      remainingPct,
      label: `SLA en pause · Attente ${party}`,
      waitingThirdParty: party
    };
  }

  if (!Number.isFinite(dueMs)) {
    return {
      level: 'pending',
      remainingMs: windowMs,
      remainingPct: 100,
      label: `${slaHours}h SLA`
    };
  }

  const remainingMs = dueMs - nowMs;
  const remainingPct = Math.round((remainingMs / windowMs) * 100);

  if (remainingMs < 0) {
    return {
      level: 'red',
      remainingMs,
      remainingPct: 0,
      label: `SLA dépassé (+${formatDurationCompact(-remainingMs)})`
    };
  }

  if (remainingPct <= 25) {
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
