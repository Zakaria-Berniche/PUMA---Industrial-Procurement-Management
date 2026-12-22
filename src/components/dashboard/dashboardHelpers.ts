import { subDays } from 'date-fns';
import { evaluateObjectiveSla, formatDurationCompact, resolveObjectiveScope } from '../../lib/slaUtils';
import type { DashboardPeriod } from '../../store/slices/createUISlice';
import type { Objective, User, WorkflowStep, WorkflowTemplate } from '../../types';

export type DossierFlowCategory = 'local_biens' | 'local_services' | 'comex_import' | 'fast_track';
export type DossierFlowFilter = 'all' | DossierFlowCategory;
export type DashboardStatusFilter = 'all' | 'active' | 'overdue' | 'blocked';

export const DASHBOARD_PERIOD_OPTIONS: Array<{ id: DashboardPeriod; label: string; days: number }> = [
  { id: '7d', label: 'Semaine', days: 7 },
  { id: '30d', label: 'Mois', days: 30 },
  { id: '90d', label: 'Trimestre', days: 90 },
  { id: '365d', label: 'Année', days: 365 }
];

export const DOSSIER_FLOW_LABELS: Record<DossierFlowCategory, string> = {
  local_biens: 'Local Biens',
  local_services: 'Local Services',
  comex_import: 'COMEX Import',
  fast_track: 'Fast-Track'
};

export const DOSSIER_FLOW_SHORT_LABELS: Record<DossierFlowCategory, string> = {
  local_biens: 'Local Biens',
  local_services: 'Services / Travaux',
  comex_import: 'COMEX',
  fast_track: 'Urgent'
};

export const HOUR_MS = 3_600_000;
export const CRITICAL_WINDOW_MS = 48 * HOUR_MS;

export function getObjectiveSteps(objective: Objective): WorkflowStep[] {
  if (objective.blocks && objective.blocks.length > 0) {
    return objective.blocks.flatMap((b) => b.tasks || []);
  }
  return objective.workflow || [];
}

export function getActiveStepSummary(objective: Objective): {
  activeStep: WorkflowStep | null;
  stepNumber: number;
  totalSteps: number;
  completedSteps: number;
  label: string;
} {
  const steps = getObjectiveSteps(objective);
  const totalSteps = steps.length;
  const completedSteps = steps.filter((s) => s.status === 'Validé').length;

  if (totalSteps === 0) {
    return {
      activeStep: null,
      stepNumber: 0,
      totalSteps: 0,
      completedSteps: 0,
      label: objective.status
    };
  }

  const activeIndex = steps.findIndex((s) => s.status !== 'Validé');
  if (activeIndex === -1) {
    return {
      activeStep: null,
      stepNumber: totalSteps,
      totalSteps,
      completedSteps,
      label: `${totalSteps}/${totalSteps} étapes validées`
    };
  }

  const activeStep = steps[activeIndex];
  return {
    activeStep,
    stepNumber: activeIndex + 1,
    totalSteps,
    completedSteps,
    label: `Étape ${activeIndex + 1}/${totalSteps} · ${activeStep.title}`
  };
}

export function isActiveObjective(objective: Objective): boolean {
  return objective.status !== 'Terminé' && objective.status !== 'Annulé';
}

export function isFastTrackObjective(objective: Objective): boolean {
  const tplId = (objective.workflowTemplateId || '').toLowerCase();
  return (
    objective.priority === 'Urgent' ||
    objective.type === 'Achat Urgent' ||
    tplId.includes('loc_urg') ||
    tplId.includes('cmx_air') ||
    tplId === 'wt_urgent'
  );
}

export function isServicesObjective(objective: Objective): boolean {
  const tplId = (objective.workflowTemplateId || '').toLowerCase();
  return (
    tplId.includes('loc_srv') ||
    tplId.includes('trv_') ||
    tplId === 'wt_maintenance' ||
    objective.type === 'Achat Maintenance' ||
    objective.type === 'Maintenance Préventive' ||
    objective.type === 'Audit Sécurité'
  );
}

/**
 * Assigns each dossier a single mutually-exclusive business flow category for badges & flow breakdown.
 */
export function resolveDossierCategory(
  objective: Objective,
  templates: WorkflowTemplate[] = []
): DossierFlowCategory {
  if (isFastTrackObjective(objective)) return 'fast_track';
  if (resolveObjectiveScope(objective, templates) === 'COMEX') return 'comex_import';
  if (isServicesObjective(objective)) return 'local_services';
  return 'local_biens';
}

/**
 * Evaluates whether a dossier matches the Zone A global type filter.
 */
export function matchesDossierFlowFilter(
  objective: Objective,
  filter: DossierFlowFilter,
  templates: WorkflowTemplate[] = []
): boolean {
  if (filter === 'all') return true;
  if (filter === 'fast_track') return isFastTrackObjective(objective);
  if (filter === 'comex_import') return resolveObjectiveScope(objective, templates) === 'COMEX';
  if (filter === 'local_services') {
    return isServicesObjective(objective) && resolveObjectiveScope(objective, templates) !== 'COMEX';
  }
  return resolveDossierCategory(objective, templates) === 'local_biens';
}

export function isOverdueObjective(objective: Objective, nowMs: number): boolean {
  if (!isActiveObjective(objective)) return false;
  if (objective.status === 'En retard') return true;
  const sla = evaluateObjectiveSla(objective, nowMs);
  if (sla.level === 'paused') return false;
  if (sla.level === 'red') return true;
  const dueMs = objective.dueDate ? new Date(objective.dueDate).getTime() : NaN;
  return Number.isFinite(dueMs) && dueMs < nowMs;
}

export function isBlockedObjective(objective: Objective): boolean {
  if (!isActiveObjective(objective)) return false;
  if (objective.status === 'Bloqué') return true;
  return getObjectiveSteps(objective).some((s) => s.status === 'Bloqué');
}

export function getEffectiveRemainingMs(objective: Objective, nowMs: number): number | null {
  const sla = evaluateObjectiveSla(objective, nowMs);
  if (sla.level === 'green' || sla.level === 'orange' || sla.level === 'red') {
    return sla.remainingMs;
  }
  const dueMs = objective.dueDate ? new Date(objective.dueDate).getTime() : NaN;
  return Number.isFinite(dueMs) ? dueMs - nowMs : null;
}

export function isCritical48hObjective(objective: Objective, nowMs: number): boolean {
  if (!isActiveObjective(objective)) return false;
  if (isOverdueObjective(objective, nowMs)) return false;
  const sla = evaluateObjectiveSla(objective, nowMs);
  if (sla.level === 'paused') return false;
  const remainingMs = getEffectiveRemainingMs(objective, nowMs);
  return remainingMs !== null && remainingMs > 0 && remainingMs <= CRITICAL_WINDOW_MS;
}

export function matchesStatusFilter(
  objective: Objective,
  statusFilter: DashboardStatusFilter,
  nowMs: number
): boolean {
  if (statusFilter === 'all') return true;
  if (statusFilter === 'active') return isActiveObjective(objective);
  if (statusFilter === 'overdue') return isOverdueObjective(objective, nowMs);
  if (statusFilter === 'blocked') return isBlockedObjective(objective);
  return true;
}

export function resolvePeriodDays(period: DashboardPeriod): number {
  const match = DASHBOARD_PERIOD_OPTIONS.find((p) => p.id === period);
  return match ? match.days : 365;
}

export function splitByPeriod(
  objectives: Objective[],
  period: DashboardPeriod,
  nowMs: number
): { current: Objective[]; previous: Objective[] } {
  const days = resolvePeriodDays(period);
  const now = new Date(nowMs);
  const cutoff = subDays(now, days);
  const prevCutoff = subDays(cutoff, days);

  const current = objectives.filter((o) => {
    const refDate = new Date(o.createdAt || o.startDate);
    if (Number.isNaN(refDate.getTime())) return true;
    return refDate >= cutoff || isActiveObjective(o);
  });

  const previous = objectives.filter((o) => {
    const refDate = new Date(o.createdAt || o.startDate);
    if (Number.isNaN(refDate.getTime())) return false;
    return refDate >= prevCutoff && refDate < cutoff;
  });

  return { current, previous };
}

export function computeCycleMetrics(
  objectives: Objective[],
  nowMs: number,
  defaultTargetHours = 72
): {
  avgCycleLabel: string;
  targetLabel: string;
  avgCycleHours: number;
  targetHours: number;
  isWithinTarget: boolean;
  basisLabel: string;
} {
  const nonCancelled = objectives.filter((o) => o.status !== 'Annulé');
  const completed = nonCancelled.filter((o) => o.status === 'Terminé');

  const slaTargets = nonCancelled
    .map((o) => o.totalSlaHours)
    .filter((h): h is number => typeof h === 'number' && h > 0);
  const targetHours =
    slaTargets.length > 0
      ? Math.round(slaTargets.reduce((sum, h) => sum + h, 0) / slaTargets.length)
      : defaultTargetHours;

  const extractCompletedHours = (o: Objective): number | null => {
    if (typeof o.totalTimeSpentMinutes === 'number' && o.totalTimeSpentMinutes > 0) {
      return o.totalTimeSpentMinutes / 60;
    }
    if (o.completedAt && (o.createdAt || o.startDate)) {
      const diffMs = new Date(o.completedAt).getTime() - new Date(o.createdAt || o.startDate).getTime();
      if (Number.isFinite(diffMs) && diffMs > 0) return diffMs / HOUR_MS;
    }
    return null;
  };

  const completedDurations = completed
    .map(extractCompletedHours)
    .filter((h): h is number => h !== null);

  if (completedDurations.length > 0) {
    const avgHours = completedDurations.reduce((a, b) => a + b, 0) / completedDurations.length;
    return {
      avgCycleLabel: formatDurationCompact(avgHours * HOUR_MS),
      targetLabel: formatDurationCompact(targetHours * HOUR_MS),
      avgCycleHours: avgHours,
      targetHours,
      isWithinTarget: avgHours <= targetHours,
      basisLabel: `sur ${completedDurations.length} clôturé${completedDurations.length > 1 ? 's' : ''}`
    };
  }

  // Fallback to elapsed age of active dossiers when none are closed in the window
  const activeDurations = nonCancelled
    .filter(isActiveObjective)
    .map((o) => {
      const startMs = new Date(o.createdAt || o.startDate).getTime();
      return Number.isFinite(startMs) ? Math.max(0.5, (nowMs - startMs) / HOUR_MS) : null;
    })
    .filter((h): h is number => h !== null);

  if (activeDurations.length > 0) {
    const avgHours = activeDurations.reduce((a, b) => a + b, 0) / activeDurations.length;
    return {
      avgCycleLabel: formatDurationCompact(avgHours * HOUR_MS),
      targetLabel: formatDurationCompact(targetHours * HOUR_MS),
      avgCycleHours: avgHours,
      targetHours,
      isWithinTarget: avgHours <= targetHours,
      basisLabel: 'cycle en cours'
    };
  }

  return {
    avgCycleLabel: '—',
    targetLabel: formatDurationCompact(targetHours * HOUR_MS),
    avgCycleHours: 0,
    targetHours,
    isWithinTarget: true,
    basisLabel: 'aucune donnée'
  };
}

export function computeComplianceMetrics(
  current: Objective[],
  previous: Objective[],
  nowMs: number
): {
  rate: number;
  deltaPts: number;
  direction: 'up' | 'down' | 'flat';
  compliantCount: number;
  evaluatedCount: number;
} {
  const evaluateSet = (list: Objective[]) => {
    const valid = list.filter((o) => o.status !== 'Annulé');
    if (valid.length === 0) return { rate: 100, compliant: 0, total: 0 };
    const compliant = valid.filter((o) => !isOverdueObjective(o, nowMs) && o.healthStatus !== 'Critique').length;
    return {
      rate: Math.round((compliant / valid.length) * 100),
      compliant,
      total: valid.length
    };
  };

  const curr = evaluateSet(current);
  const prev = evaluateSet(previous);

  if (prev.total === 0) {
    return {
      rate: curr.rate,
      deltaPts: 0,
      direction: 'flat',
      compliantCount: curr.compliant,
      evaluatedCount: curr.total
    };
  }

  const diff = curr.rate - prev.rate;
  return {
    rate: curr.rate,
    deltaPts: Math.abs(diff),
    direction: diff > 0 ? 'up' : diff < 0 ? 'down' : 'flat',
    compliantCount: curr.compliant,
    evaluatedCount: curr.total
  };
}

export function sortActionQueue(objectives: Objective[], nowMs: number): Objective[] {
  const getUrgencyRank = (obj: Objective): number => {
    if (isOverdueObjective(obj, nowMs)) return 0;
    if (isBlockedObjective(obj)) return 1;
    if (isCritical48hObjective(obj, nowMs)) return 2;
    if (obj.status === 'En validation') return 3;
    if (obj.priority === 'Urgent') return 4;
    if (obj.healthStatus === 'Attention') return 5;
    if (obj.status === 'En cours') return 6;
    return 7;
  };

  return [...objectives].sort((a, b) => {
    const rankDiff = getUrgencyRank(a) - getUrgencyRank(b);
    if (rankDiff !== 0) return rankDiff;
    const dueA = new Date(a.dueDate).getTime();
    const dueB = new Date(b.dueDate).getTime();
    return (Number.isFinite(dueA) ? dueA : Infinity) - (Number.isFinite(dueB) ? dueB : Infinity);
  });
}

export interface ActivityFeedItem {
  id: string;
  objectiveId: string;
  objectiveTitle: string;
  actorName: string;
  actionLabel: string;
  detail: string;
  timestamp: string;
  timestampMs: number;
  tone: 'success' | 'warning' | 'danger' | 'info' | 'neutral';
}

function classifyAuditAction(action: string, details: string): {
  label: string;
  tone: ActivityFeedItem['tone'];
} {
  const upper = (action || '').toUpperCase();
  const detailLower = (details || '').toLowerCase();

  if (upper.includes('CRÉATION') || upper.includes('CREATION')) {
    return { label: 'Dossier créé', tone: 'info' };
  }
  if (upper.includes('SLA_PAUSE')) {
    return { label: 'Pause SLA tiers', tone: 'info' };
  }
  if (upper.includes('SLA_REPRISE')) {
    return { label: 'Reprise SLA', tone: 'success' };
  }
  if (upper.includes('REPLANIF')) {
    return { label: 'Échéance replanifiée', tone: 'warning' };
  }
  if (upper.includes('BLOC') || detailLower.includes('bloqué')) {
    return { label: 'Blocage signalé', tone: 'danger' };
  }
  if (detailLower.includes('terminé') || upper.includes('CLÔT') || upper.includes('VALID')) {
    return { label: 'Validation / Clôture', tone: 'success' };
  }
  if (upper.includes('STATUT')) {
    return { label: 'Changement de statut', tone: 'warning' };
  }
  if (upper.includes('DOCUMENT') || upper.includes('PIÈCE')) {
    return { label: 'Document ajouté', tone: 'info' };
  }
  return { label: 'Mise à jour', tone: 'neutral' };
}

export function buildActivityFeed(
  objectives: Objective[],
  users: User[],
  maxItems = 25
): ActivityFeedItem[] {
  const userMap = new Map(users.map((u) => [u.id, u.name]));
  const items: ActivityFeedItem[] = [];

  for (const obj of objectives) {
    const logs = obj.auditLog || [];
    for (const log of logs) {
      const tsMs = new Date(log.timestamp).getTime();
      if (!Number.isFinite(tsMs)) continue;
      const meta = classifyAuditAction(log.action, log.details);
      items.push({
        id: `${obj.id}_${log.id}`,
        objectiveId: obj.id,
        objectiveTitle: obj.title,
        actorName: log.userName || userMap.get(log.userId) || 'Système',
        actionLabel: meta.label,
        detail: log.details || meta.label,
        timestamp: log.timestamp,
        timestampMs: tsMs,
        tone: meta.tone
      });
    }

    const comments = obj.comments || [];
    for (const c of comments) {
      const tsMs = new Date(c.createdAt).getTime();
      if (!Number.isFinite(tsMs)) continue;
      items.push({
        id: `${obj.id}_c_${c.id}`,
        objectiveId: obj.id,
        objectiveTitle: obj.title,
        actorName: userMap.get(c.userId) || 'Collaborateur',
        actionLabel: 'Commentaire',
        detail: c.content,
        timestamp: c.createdAt,
        timestampMs: tsMs,
        tone: 'neutral'
      });
    }

    // Fallback when a record has no explicit audit log yet
    if (logs.length === 0 && comments.length === 0) {
      const ts = obj.completedAt || obj.createdAt || obj.startDate;
      const tsMs = new Date(ts).getTime();
      if (Number.isFinite(tsMs)) {
        const isDanger = obj.status === 'Bloqué' || obj.status === 'En retard' || obj.healthStatus === 'Critique';
        const isDone = obj.status === 'Terminé';
        items.push({
          id: `${obj.id}_init`,
          objectiveId: obj.id,
          objectiveTitle: obj.title,
          actorName: userMap.get(obj.assigneeId) || userMap.get(obj.managerId) || 'Équipe',
          actionLabel: isDone ? 'Dossier clôturé' : isDanger ? `Alerte · ${obj.status}` : `Statut · ${obj.status}`,
          detail: obj.department || obj.type,
          timestamp: ts,
          timestampMs: tsMs,
          tone: isDone ? 'success' : isDanger ? 'danger' : 'info'
        });
      }
    }
  }

  return items.sort((a, b) => b.timestampMs - a.timestampMs).slice(0, maxItems);
}
