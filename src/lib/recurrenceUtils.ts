import type { Objective, OperationRecurrence, RecurrenceFrequency, WorkflowBlock, WorkflowStep } from '../types';
import { computeSequentialStepSchedule } from './slaUtils';
import type { BusinessRulesConfig } from '../types';

export const RECURRENCE_FREQUENCY_LABELS: Record<RecurrenceFrequency, string> = {
  Quotidien: 'Quotidien',
  Hebdomadaire: 'Hebdomadaire',
  Mensuel: 'Mensuel',
  Annuel: 'Annuel'
};

export const FRENCH_WEEKDAYS: Array<{ value: number; short: string; label: string }> = [
  { value: 0, short: 'Dim', label: 'dimanche' },
  { value: 1, short: 'Lun', label: 'lundi' },
  { value: 2, short: 'Mar', label: 'mardi' },
  { value: 3, short: 'Mer', label: 'mercredi' },
  { value: 4, short: 'Jeu', label: 'jeudi' },
  { value: 5, short: 'Ven', label: 'vendredi' },
  { value: 6, short: 'Sam', label: 'samedi' }
];

export const FRENCH_MONTHS: Array<{ value: number; label: string }> = [
  { value: 1, label: 'Janvier' },
  { value: 2, label: 'Février' },
  { value: 3, label: 'Mars' },
  { value: 4, label: 'Avril' },
  { value: 5, label: 'Mai' },
  { value: 6, label: 'Juin' },
  { value: 7, label: 'Juillet' },
  { value: 8, label: 'Août' },
  { value: 9, label: 'Septembre' },
  { value: 10, label: 'Octobre' },
  { value: 11, label: 'Novembre' },
  { value: 12, label: 'Décembre' }
];

export interface RecurrencePreset {
  id: string;
  label: string;
  description: string;
  build: (durationDays?: number) => OperationRecurrence;
}

const DAY_MS = 86_400_000;

export function clampDayInMonthClient(year: number, monthIndex0: number, targetDay: number): number {
  const lastDay = new Date(Date.UTC(year, monthIndex0 + 1, 0)).getUTCDate();
  return Math.min(Math.max(1, Math.floor(targetDay)), lastDay);
}

function makeUtcDate(year: number, monthIndex0: number, day: number): Date {
  return new Date(Date.UTC(year, monthIndex0, day, 6, 0, 0, 0));
}

function parseYmd(input: string | Date): { year: number; month0: number; day: number } | null {
  if (input instanceof Date) {
    if (Number.isNaN(input.getTime())) return null;
    return { year: input.getUTCFullYear(), month0: input.getUTCMonth(), day: input.getUTCDate() };
  }
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(input.trim());
  if (m) return { year: Number(m[1]), month0: Number(m[2]) - 1, day: Number(m[3]) };
  const parsed = new Date(input);
  if (Number.isNaN(parsed.getTime())) return null;
  return { year: parsed.getUTCFullYear(), month0: parsed.getUTCMonth(), day: parsed.getUTCDate() };
}

/**
 * Computes the next scheduled ISO date strictly after `referenceMs`.
 */
export function computeNextRecurrenceDateClient(
  rule: Pick<OperationRecurrence, 'frequency' | 'interval' | 'dayOfMonth' | 'dayOfWeek' | 'monthOfYear'>,
  referenceMs: number = Date.now(),
  fromAnchorIso?: string
): string {
  const interval = Math.max(1, Math.min(365, Math.floor(rule.interval || 1)));
  const refDate = new Date(referenceMs);
  const ref = parseYmd(refDate)!;

  if (fromAnchorIso) {
    const anchor = parseYmd(fromAnchorIso);
    if (anchor) {
      if (rule.frequency === 'Quotidien') {
        let c = new Date(Date.UTC(anchor.year, anchor.month0, anchor.day + interval, 6, 0, 0, 0));
        while (c.getTime() <= referenceMs) c = new Date(c.getTime() + interval * DAY_MS);
        return c.toISOString();
      }
      if (rule.frequency === 'Hebdomadaire') {
        const targetDow = rule.dayOfWeek ?? new Date(Date.UTC(anchor.year, anchor.month0, anchor.day)).getUTCDay();
        const base = makeUtcDate(anchor.year, anchor.month0, anchor.day);
        const diff = (targetDow - base.getUTCDay() + 7) % 7;
        let c = new Date(base.getTime() + (diff === 0 ? interval * 7 : diff) * DAY_MS);
        while (c.getTime() <= referenceMs) c = new Date(c.getTime() + interval * 7 * DAY_MS);
        return c.toISOString();
      }
      if (rule.frequency === 'Mensuel') {
        const targetDom = rule.dayOfMonth ?? anchor.day;
        let totalMonths = anchor.year * 12 + anchor.month0 + interval;
        for (let i = 0; i < 600; i++) {
          const y = Math.floor(totalMonths / 12);
          const m0 = totalMonths % 12;
          const c = makeUtcDate(y, m0, clampDayInMonthClient(y, m0, targetDom));
          if (c.getTime() > referenceMs) return c.toISOString();
          totalMonths += interval;
        }
      }
      if (rule.frequency === 'Annuel') {
        const m0 = (rule.monthOfYear ?? anchor.month0 + 1) - 1;
        const dom = rule.dayOfMonth ?? anchor.day;
        let y = anchor.year + interval;
        for (let i = 0; i < 100; i++) {
          const c = makeUtcDate(y, m0, clampDayInMonthClient(y, m0, dom));
          if (c.getTime() > referenceMs) return c.toISOString();
          y += interval;
        }
      }
    }
  }

  switch (rule.frequency) {
    case 'Quotidien': {
      let c = makeUtcDate(ref.year, ref.month0, ref.day);
      if (c.getTime() <= referenceMs) c = new Date(c.getTime() + interval * DAY_MS);
      return c.toISOString();
    }
    case 'Hebdomadaire': {
      const targetDow = rule.dayOfWeek ?? refDate.getUTCDay();
      const base = makeUtcDate(ref.year, ref.month0, ref.day);
      const delta = (targetDow - base.getUTCDay() + 7) % 7;
      let c = new Date(base.getTime() + delta * DAY_MS);
      if (c.getTime() <= referenceMs) c = new Date(c.getTime() + interval * 7 * DAY_MS);
      return c.toISOString();
    }
    case 'Mensuel': {
      const dom = rule.dayOfMonth ?? 1;
      let totalMonths = ref.year * 12 + ref.month0;
      for (let i = 0; i < 600; i++) {
        const y = Math.floor(totalMonths / 12);
        const m0 = totalMonths % 12;
        const c = makeUtcDate(y, m0, clampDayInMonthClient(y, m0, dom));
        if (c.getTime() > referenceMs) return c.toISOString();
        totalMonths += interval;
      }
      return makeUtcDate(ref.year, ref.month0 + 1, 1).toISOString();
    }
    case 'Annuel': {
      const m0 = (rule.monthOfYear ?? 1) - 1;
      const dom = rule.dayOfMonth ?? 1;
      let y = ref.year;
      for (let i = 0; i < 100; i++) {
        const c = makeUtcDate(y, m0, clampDayInMonthClient(y, m0, dom));
        if (c.getTime() > referenceMs) return c.toISOString();
        y += interval;
      }
      return makeUtcDate(ref.year + 1, m0, clampDayInMonthClient(ref.year + 1, m0, dom)).toISOString();
    }
  }
}

/**
 * Generates a preview of the next `count` upcoming execution dates respecting endDate and maxOccurrences.
 */
export function previewUpcomingOccurrences(
  rule: OperationRecurrence,
  count: number = 3,
  referenceMs: number = Date.now()
): string[] {
  const results: string[] = [];
  const endMs = rule.endDate ? new Date(`${rule.endDate.slice(0, 10)}T23:59:59.999Z`).getTime() : NaN;
  const remainingSlots =
    typeof rule.maxOccurrences === 'number'
      ? Math.max(0, rule.maxOccurrences - (rule.generatedCount || 0))
      : count;
  const maxItems = Math.min(count, remainingSlots);
  if (maxItems <= 0) return results;

  let cursorIso =
    rule.nextGenerationDate && !Number.isNaN(new Date(rule.nextGenerationDate).getTime())
      ? rule.nextGenerationDate
      : computeNextRecurrenceDateClient(rule, referenceMs);

  for (let i = 0; i < maxItems; i++) {
    const t = new Date(cursorIso).getTime();
    if (Number.isFinite(endMs) && t > endMs) break;
    results.push(cursorIso);
    cursorIso = computeNextRecurrenceDateClient(rule, t, cursorIso);
  }
  return results;
}

export function formatDayOrdinalFr(day: number): string {
  return day === 1 ? '1er' : `${day}`;
}

export function formatRecurrenceSummaryFr(rule?: OperationRecurrence | null): string {
  if (!rule) return 'Non automatisée';
  const interval = Math.max(1, rule.interval || 1);

  switch (rule.frequency) {
    case 'Quotidien':
      return interval === 1 ? 'Chaque jour' : `Tous les ${interval} jours`;
    case 'Hebdomadaire': {
      const wd = FRENCH_WEEKDAYS.find((d) => d.value === (rule.dayOfWeek ?? 1))?.label || 'lundi';
      return interval === 1 ? `Chaque ${wd}` : `Toutes les ${interval} sem. (${wd})`;
    }
    case 'Mensuel': {
      const dom = rule.dayOfMonth ?? 1;
      const dayLabel = dom >= 31 ? 'dernier jour' : formatDayOrdinalFr(dom);
      if (interval === 1) return dom >= 31 ? 'Dernier jour de chaque mois' : `Chaque ${dayLabel} du mois`;
      if (interval === 3) return `Trimestriel (${dayLabel} du mois)`;
      return `Tous les ${interval} mois (le ${dayLabel})`;
    }
    case 'Annuel': {
      const dom = rule.dayOfMonth ?? 1;
      const monthLabel = FRENCH_MONTHS.find((m) => m.value === (rule.monthOfYear ?? 1))?.label.toLowerCase() || 'janvier';
      return interval === 1
        ? `Chaque ${formatDayOrdinalFr(dom)} ${monthLabel}`
        : `Tous les ${interval} ans (${formatDayOrdinalFr(dom)} ${monthLabel})`;
    }
  }
}

export function formatOccurrenceTitlePreview(
  baseTitle: string,
  frequency: RecurrenceFrequency,
  isoDate: string,
  appendPeriod: boolean = true
): string {
  const cleaned = baseTitle
    .replace(/\s*\(Copie(?:\s+\d+)?\)\s*$/i, '')
    .replace(
      /\s*[—–-]\s*(?:(?:Janvier|Février|Mars|Avril|Mai|Juin|Juillet|Août|Septembre|Octobre|Novembre|Décembre)\s+\d{4}|Sem\.\s*\d{1,2}\/\d{4}|\d{2}\/\d{2}\/\d{4}|\d{4})\s*$/i,
      ''
    )
    .trim();
  const root = cleaned || 'Opération planifiée';
  if (!appendPeriod) return root;
  const parts = parseYmd(isoDate);
  if (!parts) return root;
  const dd = String(parts.day).padStart(2, '0');
  const mm = String(parts.month0 + 1).padStart(2, '0');
  const monthName = FRENCH_MONTHS[parts.month0]?.label || mm;
  if (frequency === 'Mensuel') return `${root} — ${monthName} ${parts.year}`;
  if (frequency === 'Annuel') return `${root} — ${parts.year}`;
  if (frequency === 'Quotidien') return `${root} — ${dd}/${mm}/${parts.year}`;
  // Hebdomadaire
  const d = new Date(Date.UTC(parts.year, parts.month0, parts.day));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((d.getTime() - yearStart.getTime()) / DAY_MS + 1) / 7);
  return `${root} — Sem. ${String(weekNo).padStart(2, '0')}/${d.getUTCFullYear()}`;
}

export function buildDefaultRecurrence(
  overrides?: Partial<OperationRecurrence>,
  referenceMs: number = Date.now()
): OperationRecurrence {
  const base: OperationRecurrence = {
    frequency: 'Mensuel',
    interval: 1,
    dayOfMonth: 1,
    dayOfWeek: 1,
    monthOfYear: 1,
    appendPeriodToTitle: true,
    durationDays: 7,
    isActive: true,
    nextGenerationDate: '',
    ...overrides
  };
  return {
    ...base,
    nextGenerationDate:
      overrides?.nextGenerationDate && !Number.isNaN(new Date(overrides.nextGenerationDate).getTime())
        ? overrides.nextGenerationDate
        : computeNextRecurrenceDateClient(base, referenceMs)
  };
}

export const RECURRENCE_PRESETS: RecurrencePreset[] = [
  {
    id: 'monthly_1st',
    label: '1er de chaque mois',
    description: 'Mensuel · jour 1',
    build: (durationDays = 7) =>
      buildDefaultRecurrence({
        frequency: 'Mensuel',
        interval: 1,
        dayOfMonth: 1,
        durationDays,
        appendPeriodToTitle: true,
        isActive: true
      })
  },
  {
    id: 'monthly_last',
    label: 'Fin de mois',
    description: 'Mensuel · dernier jour',
    build: (durationDays = 7) =>
      buildDefaultRecurrence({
        frequency: 'Mensuel',
        interval: 1,
        dayOfMonth: 31,
        durationDays,
        appendPeriodToTitle: true,
        isActive: true
      })
  },
  {
    id: 'weekly_monday',
    label: 'Chaque lundi',
    description: 'Hebdomadaire · lundi',
    build: (durationDays = 5) =>
      buildDefaultRecurrence({
        frequency: 'Hebdomadaire',
        interval: 1,
        dayOfWeek: 1,
        durationDays,
        appendPeriodToTitle: true,
        isActive: true
      })
  },
  {
    id: 'quarterly_1st',
    label: 'Trimestriel (1er)',
    description: 'Tous les 3 mois · jour 1',
    build: (durationDays = 14) =>
      buildDefaultRecurrence({
        frequency: 'Mensuel',
        interval: 3,
        dayOfMonth: 1,
        durationDays,
        appendPeriodToTitle: true,
        isActive: true
      })
  },
  {
    id: 'yearly_jan1',
    label: 'Annuel (1er janv.)',
    description: 'Annuel · 1er janvier',
    build: (durationDays = 30) =>
      buildDefaultRecurrence({
        frequency: 'Annuel',
        interval: 1,
        monthOfYear: 1,
        dayOfMonth: 1,
        durationDays,
        appendPeriodToTitle: true,
        isActive: true
      })
  }
];

export function computeOperationDurationDaysClient(obj: Pick<Objective, 'startDate' | 'dueDate' | 'totalSlaHours'>): number {
  const s = obj.startDate ? new Date(obj.startDate).getTime() : NaN;
  const d = obj.dueDate ? new Date(obj.dueDate).getTime() : NaN;
  if (Number.isFinite(s) && Number.isFinite(d) && d > s) {
    return Math.max(1, Math.min(3650, Math.round((d - s) / DAY_MS)));
  }
  if (typeof obj.totalSlaHours === 'number' && obj.totalSlaHours > 0) {
    return Math.max(1, Math.ceil(obj.totalSlaHours / 24));
  }
  return 7;
}

/**
 * Clones workflow blocks client-side for prefilling `NewTaskModal` during "Modifier avant lancement".
 * Resets all statuses, micro-steps, stepData, and recalculates fresh sequential SLA dates.
 */
export function cloneWorkflowBlocksFresh(
  blocks: WorkflowBlock[],
  startDateIso: string,
  businessRules?: BusinessRulesConfig
): WorkflowBlock[] {
  const stamp = Date.now();
  const resetBlocks: WorkflowBlock[] = (blocks || []).map((block, bIdx) => ({
    id: `block_dup_${stamp}_${bIdx}_${Math.random().toString(36).slice(2, 6)}`,
    title: block.title,
    type: block.type,
    customType: block.customType,
    status: bIdx === 0 ? 'Active' : 'Locked',
    order: bIdx,
    slaHours: block.slaHours,
    tasks: (block.tasks || []).map(
      (step, tIdx): WorkflowStep => ({
        id: `task_dup_${stamp}_${bIdx}_${tIdx}_${Math.random().toString(36).slice(2, 6)}`,
        templateCode: step.templateCode,
        title: step.title,
        description: step.description,
        category: step.category,
        serviceRole: step.serviceRole,
        type: step.type,
        customType: step.customType,
        assigneeId: step.assigneeId,
        validatorId: step.validatorId,
        delegateId: step.delegateId,
        observerIds: step.observerIds ? [...step.observerIds] : undefined,
        role: step.role,
        raciRole: step.raciRole,
        status: 'Non démarré',
        isValidationRequired: step.isValidationRequired,
        isMandatory: step.isMandatory,
        requireNote: step.requireNote,
        requirePhoto: step.requirePhoto,
        slaHours: step.slaHours,
        microSteps: (step.microSteps || []).map((ms, mIdx) => ({
          id: `ms_dup_${stamp}_${bIdx}_${tIdx}_${mIdx}`,
          title: ms.title,
          isCompleted: false
        })),
        order: tIdx
      })
    )
  }));

  return computeSequentialStepSchedule(resetBlocks, startDateIso, businessRules).blocks;
}
