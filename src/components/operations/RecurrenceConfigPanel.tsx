import React, { useMemo } from 'react';
import { format } from 'date-fns';
import { fr } from 'date-fns/locale';
import { CalendarClock, CalendarRange, CheckCircle2, PauseCircle, Repeat, Sparkles } from 'lucide-react';
import {
  buildDefaultRecurrence,
  computeNextRecurrenceDateClient,
  formatOccurrenceTitlePreview,
  formatRecurrenceSummaryFr,
  FRENCH_MONTHS,
  FRENCH_WEEKDAYS,
  previewUpcomingOccurrences,
  RECURRENCE_FREQUENCY_LABELS,
  RECURRENCE_PRESETS
} from '../../lib/recurrenceUtils';
import type { OperationRecurrence, RecurrenceFrequency } from '../../types';

interface RecurrenceConfigPanelProps {
  value: OperationRecurrence | null;
  onChange: (next: OperationRecurrence | null) => void;
  operationTitle?: string;
  defaultDurationDays?: number;
  disabled?: boolean;
  compact?: boolean;
  showDisableToggle?: boolean;
}

const FREQUENCIES: RecurrenceFrequency[] = ['Quotidien', 'Hebdomadaire', 'Mensuel', 'Annuel'];

const INTERVAL_UNIT_LABEL: Record<RecurrenceFrequency, string> = {
  Quotidien: 'jour(s)',
  Hebdomadaire: 'semaine(s)',
  Mensuel: 'mois',
  Annuel: 'an(s)'
};

/**
 * Reusable, state-clear configuration panel for scheduled / automated recurring operations
 * (e.g., "chaque 1er du mois", "fin de mois", "chaque lundi", "trimestriel", "annuel").
 * Used both inside NewTaskModal (tab "Automatisation") and OperationDetailsModal (SmartDrawer).
 */
export function RecurrenceConfigPanel({
  value,
  onChange,
  operationTitle = '',
  defaultDurationDays = 7,
  disabled = false,
  compact = false,
  showDisableToggle = true
}: RecurrenceConfigPanelProps) {
  const isConfigured = Boolean(value);

  const patchRule = (patch: Partial<OperationRecurrence>) => {
    const base = value || buildDefaultRecurrence({ durationDays: defaultDurationDays });
    const merged: OperationRecurrence = { ...base, ...patch };

    // Automatically recalculate nextGenerationDate whenever schedule structure changes
    const scheduleKeysChanged =
      patch.frequency !== undefined ||
      patch.interval !== undefined ||
      patch.dayOfMonth !== undefined ||
      patch.dayOfWeek !== undefined ||
      patch.monthOfYear !== undefined;

    if (scheduleKeysChanged && patch.nextGenerationDate === undefined) {
      merged.nextGenerationDate = computeNextRecurrenceDateClient(merged, Date.now());
    }

    onChange(merged);
  };

  const upcomingDates = useMemo(() => {
    if (!value) return [];
    return previewUpcomingOccurrences(value, 3);
  }, [value]);

  const summaryText = useMemo(() => formatRecurrenceSummaryFr(value), [value]);

  const handleToggleEnabled = () => {
    if (disabled) return;
    if (!value) {
      onChange(
        buildDefaultRecurrence({
          frequency: 'Mensuel',
          interval: 1,
          dayOfMonth: 1,
          durationDays: defaultDurationDays,
          appendPeriodToTitle: true,
          isActive: true
        })
      );
    } else {
      onChange(null);
    }
  };

  return (
    <div className={compact ? 'space-y-3' : 'mx-auto max-w-2xl space-y-5'}>
      {/* Master Toggle Banner */}
      {showDisableToggle && (
        <div
          className={`flex items-center justify-between gap-3 rounded-2xl border p-3.5 transition-colors ${
            isConfigured && value?.isActive
              ? 'border-emerald-500/35 bg-emerald-500/[0.06]'
              : isConfigured
                ? 'border-amber-500/30 bg-amber-500/[0.05]'
                : 'border-[var(--surface-hairline)] bg-[var(--surface-subtle)]'
          }`}
        >
          <div className="flex min-w-0 items-center gap-3">
            <div
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                isConfigured && value?.isActive
                  ? 'bg-emerald-500/15 text-emerald-700'
                  : isConfigured
                    ? 'bg-amber-500/15 text-amber-700'
                    : 'bg-[var(--surface-glass-strong)] text-slate-400'
              }`}
            >
              {isConfigured && !value?.isActive ? (
                <PauseCircle className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Repeat className="h-4 w-4" aria-hidden="true" />
              )}
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[var(--foreground)]">
                Répéter automatiquement cette opération
              </p>
              <p className="truncate text-[11px] text-slate-400">
                {isConfigured
                  ? value?.isActive
                    ? summaryText
                    : `En pause · ${summaryText}`
                  : 'Crée automatiquement une nouvelle opération à date fixe (ex. chaque 1er du mois)'}
              </p>
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={isConfigured}
            aria-label="Activer l'automatisation périodique"
            disabled={disabled}
            onClick={handleToggleEnabled}
            data-testid="recurrence-master-toggle"
            className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
              isConfigured ? 'bg-emerald-600' : 'bg-slate-400/40'
            }`}
          >
            <span
              className={`inline-block h-4.5 w-4.5 transform rounded-full bg-white shadow transition-transform ${
                isConfigured ? 'translate-x-5.5' : 'translate-x-1'
              }`}
            />
          </button>
        </div>
      )}

      {isConfigured && value && (
        <div className="space-y-4">
          {/* Quick 1-click Presets */}
          <div className="space-y-1.5">
            <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
              <Sparkles className="h-3 w-3 text-emerald-600" aria-hidden="true" />
              Raccourcis fréquents
            </p>
            <div className="flex flex-wrap gap-1.5">
              {RECURRENCE_PRESETS.map((preset) => {
                const isSelected =
                  (preset.id === 'monthly_1st' &&
                    value.frequency === 'Mensuel' &&
                    value.interval === 1 &&
                    (value.dayOfMonth ?? 1) === 1) ||
                  (preset.id === 'monthly_last' &&
                    value.frequency === 'Mensuel' &&
                    value.interval === 1 &&
                    (value.dayOfMonth ?? 1) >= 31) ||
                  (preset.id === 'weekly_monday' &&
                    value.frequency === 'Hebdomadaire' &&
                    value.interval === 1 &&
                    (value.dayOfWeek ?? 1) === 1) ||
                  (preset.id === 'quarterly_1st' &&
                    value.frequency === 'Mensuel' &&
                    value.interval === 3 &&
                    (value.dayOfMonth ?? 1) === 1) ||
                  (preset.id === 'yearly_jan1' &&
                    value.frequency === 'Annuel' &&
                    value.interval === 1 &&
                    (value.monthOfYear ?? 1) === 1 &&
                    (value.dayOfMonth ?? 1) === 1);

                return (
                  <button
                    key={preset.id}
                    type="button"
                    disabled={disabled}
                    onClick={() => {
                      const built = preset.build(value.durationDays || defaultDurationDays);
                      onChange({
                        ...built,
                        isActive: value.isActive,
                        endDate: value.endDate,
                        maxOccurrences: value.maxOccurrences,
                        generatedCount: value.generatedCount,
                        lastGeneratedDate: value.lastGeneratedDate
                      });
                    }}
                    className={`cursor-pointer rounded-xl border px-2.5 py-1.5 text-[11px] font-medium transition-colors disabled:opacity-50 ${
                      isSelected
                        ? 'border-emerald-600 bg-emerald-600 text-white shadow-xs'
                        : 'border-[var(--surface-hairline-strong)] bg-[var(--surface-glass)] text-[var(--foreground)] hover:border-emerald-500/40 hover:bg-emerald-500/[0.06]'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Core Frequency & Interval Grid */}
          <div className="liquid-surface space-y-3.5 rounded-2xl p-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <label
                  htmlFor="recurrence-frequency-select"
                  className="block text-[11px] font-semibold text-slate-300"
                >
                  Fréquence
                </label>
                <select
                  id="recurrence-frequency-select"
                  disabled={disabled}
                  value={value.frequency}
                  onChange={(e) => {
                    const freq = e.target.value as RecurrenceFrequency;
                    patchRule({
                      frequency: freq,
                      dayOfMonth: freq === 'Mensuel' || freq === 'Annuel' ? value.dayOfMonth ?? 1 : undefined,
                      dayOfWeek: freq === 'Hebdomadaire' ? value.dayOfWeek ?? 1 : undefined,
                      monthOfYear: freq === 'Annuel' ? value.monthOfYear ?? 1 : undefined
                    });
                  }}
                  className="liquid-input h-9 w-full cursor-pointer rounded-xl px-3 text-xs text-[var(--foreground)]"
                >
                  {FREQUENCIES.map((f) => (
                    <option key={f} value={f}>
                      {RECURRENCE_FREQUENCY_LABELS[f]}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="recurrence-interval-input"
                  className="block text-[11px] font-semibold text-slate-300"
                >
                  Répéter tous les
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="recurrence-interval-input"
                    type="number"
                    min={1}
                    max={365}
                    disabled={disabled}
                    value={value.interval}
                    onChange={(e) => {
                      const nextInt = Math.max(1, Math.min(365, parseInt(e.target.value, 10) || 1));
                      patchRule({ interval: nextInt });
                    }}
                    className="liquid-input h-9 w-20 rounded-xl px-3 text-xs font-semibold tabular-nums text-[var(--foreground)]"
                  />
                  <span className="text-xs font-medium text-slate-400">{INTERVAL_UNIT_LABEL[value.frequency]}</span>
                </div>
              </div>
            </div>

            {/* Monthly Day Selector */}
            {value.frequency === 'Mensuel' && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="recurrence-day-of-month"
                    className="text-[11px] font-semibold text-slate-300"
                  >
                    Jour du mois
                  </label>
                  <span className="text-[10.5px] text-slate-400">
                    {(value.dayOfMonth ?? 1) >= 31
                      ? 'S’adapte automatiquement au dernier jour (28/29/30/31)'
                      : `Générée le ${(value.dayOfMonth ?? 1) === 1 ? '1er' : value.dayOfMonth} du mois`}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    id="recurrence-day-of-month"
                    disabled={disabled}
                    value={value.dayOfMonth ?? 1}
                    onChange={(e) => patchRule({ dayOfMonth: Number(e.target.value) })}
                    className="liquid-input h-9 min-w-[170px] flex-1 cursor-pointer rounded-xl px-3 text-xs text-[var(--foreground)]"
                  >
                    {Array.from({ length: 31 }, (_, i) => i + 1).map((day) => (
                      <option key={day} value={day}>
                        {day === 1
                          ? '1er du mois'
                          : day === 31
                            ? '31 (ou dernier jour du mois)'
                            : `Le ${day} du mois`}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            {/* Weekly Day Selector */}
            {value.frequency === 'Hebdomadaire' && (
              <div className="space-y-1.5">
                <span className="block text-[11px] font-semibold text-slate-300">Jour de la semaine</span>
                <div className="flex flex-wrap gap-1.5" role="group" aria-label="Jour de la semaine">
                  {FRENCH_WEEKDAYS.map((day) => {
                    const active = (value.dayOfWeek ?? 1) === day.value;
                    return (
                      <button
                        key={day.value}
                        type="button"
                        disabled={disabled}
                        aria-pressed={active}
                        onClick={() => patchRule({ dayOfWeek: day.value })}
                        className={`h-8 min-w-[42px] cursor-pointer rounded-lg border px-2 text-[11px] font-semibold transition-colors ${
                          active
                            ? 'border-emerald-600 bg-emerald-600 text-white'
                            : 'border-[var(--surface-hairline-strong)] bg-[var(--surface-glass)] text-slate-300 hover:border-emerald-500/40'
                        }`}
                      >
                        {day.short}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Yearly Month + Day Selector */}
            {value.frequency === 'Annuel' && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label htmlFor="recurrence-month-select" className="block text-[11px] font-semibold text-slate-300">
                    Mois
                  </label>
                  <select
                    id="recurrence-month-select"
                    disabled={disabled}
                    value={value.monthOfYear ?? 1}
                    onChange={(e) => patchRule({ monthOfYear: Number(e.target.value) })}
                    className="liquid-input h-9 w-full cursor-pointer rounded-xl px-3 text-xs text-[var(--foreground)]"
                  >
                    {FRENCH_MONTHS.map((m) => (
                      <option key={m.value} value={m.value}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label htmlFor="recurrence-year-day" className="block text-[11px] font-semibold text-slate-300">
                    Jour
                  </label>
                  <select
                    id="recurrence-year-day"
                    disabled={disabled}
                    value={value.dayOfMonth ?? 1}
                    onChange={(e) => patchRule({ dayOfMonth: Number(e.target.value) })}
                    className="liquid-input h-9 w-full cursor-pointer rounded-xl px-3 text-xs text-[var(--foreground)]"
                  >
                    {Array.from({ length: 31 }, (_, i) => i + 1).map((day) => (
                      <option key={day} value={day}>
                        {day === 1 ? '1er' : String(day)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            {/* Next Generation Date Override & Duration */}
            <div className="grid grid-cols-1 gap-3 border-t border-[var(--surface-hairline)] pt-3 sm:grid-cols-2">
              <div className="space-y-1">
                <label
                  htmlFor="recurrence-next-date"
                  className="block text-[11px] font-semibold text-slate-300"
                >
                  Prochaine création automatique
                </label>
                <input
                  id="recurrence-next-date"
                  type="date"
                  disabled={disabled}
                  value={value.nextGenerationDate ? value.nextGenerationDate.slice(0, 10) : ''}
                  onChange={(e) => {
                    if (!e.target.value) return;
                    patchRule({ nextGenerationDate: `${e.target.value}T06:00:00.000Z` });
                  }}
                  className="liquid-input h-9 w-full rounded-xl px-3 text-xs tabular-nums text-[var(--foreground)]"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="recurrence-duration-days"
                  className="block text-[11px] font-semibold text-slate-300"
                >
                  Durée de chaque opération (jours)
                </label>
                <input
                  id="recurrence-duration-days"
                  type="number"
                  min={1}
                  max={3650}
                  disabled={disabled}
                  value={value.durationDays ?? defaultDurationDays}
                  onChange={(e) =>
                    patchRule({ durationDays: Math.max(1, Math.min(3650, parseInt(e.target.value, 10) || 7)) })
                  }
                  className="liquid-input h-9 w-full rounded-xl px-3 text-xs font-semibold tabular-nums text-[var(--foreground)]"
                />
              </div>
            </div>

            {/* Optional End Conditions */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <label htmlFor="recurrence-end-date" className="block text-[11px] font-medium text-slate-400">
                  Date de fin (optionnel)
                </label>
                <input
                  id="recurrence-end-date"
                  type="date"
                  disabled={disabled}
                  value={value.endDate ? value.endDate.slice(0, 10) : ''}
                  onChange={(e) => patchRule({ endDate: e.target.value || undefined })}
                  className="liquid-input h-8.5 w-full rounded-xl px-3 text-xs tabular-nums text-[var(--foreground)]"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="recurrence-max-occ" className="block text-[11px] font-medium text-slate-400">
                  Nombre max de répétitions (optionnel)
                </label>
                <input
                  id="recurrence-max-occ"
                  type="number"
                  min={1}
                  max={1000}
                  disabled={disabled}
                  placeholder="Illimité"
                  value={value.maxOccurrences ?? ''}
                  onChange={(e) => {
                    const raw = e.target.value.trim();
                    patchRule({
                      maxOccurrences: raw ? Math.max(1, Math.min(1000, parseInt(raw, 10) || 1)) : undefined
                    });
                  }}
                  className="liquid-input h-8.5 w-full rounded-xl px-3 text-xs tabular-nums text-[var(--foreground)] placeholder:text-slate-400"
                />
              </div>
            </div>

            {/* Title Suffix Checkbox */}
            <label className="flex cursor-pointer items-center gap-2 pt-1 text-xs text-[var(--foreground)]">
              <input
                type="checkbox"
                disabled={disabled}
                checked={value.appendPeriodToTitle !== false}
                onChange={(e) => patchRule({ appendPeriodToTitle: e.target.checked })}
                className="h-4 w-4 cursor-pointer accent-emerald-600"
              />
              <span>Ajouter automatiquement la période au titre (ex. « — Janvier 2027 »)</span>
            </label>
          </div>

          {/* Live Next-3-Runs Preview */}
          <div
            data-testid="recurrence-preview-box"
            className="rounded-2xl border border-emerald-500/25 bg-emerald-500/[0.04] p-3.5"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700">
                <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
                Aperçu des prochaines créations automatiques
              </span>
              <span className="rounded-full bg-emerald-500/12 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                {summaryText}
              </span>
            </div>

            {upcomingDates.length === 0 ? (
              <p className="mt-2 text-[11px] text-amber-700">
                Aucune répétition restante selon la date de fin ou la limite définie.
              </p>
            ) : (
              <ul className="mt-2.5 space-y-1.5">
                {upcomingDates.map((iso, idx) => (
                  <li
                    key={iso}
                    className="flex items-center justify-between gap-2 rounded-xl bg-[var(--surface-glass-strong)] px-3 py-1.5 text-[11px]"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
                      <span className="truncate font-medium text-[var(--foreground)]">
                        {formatOccurrenceTitlePreview(
                          operationTitle,
                          value.frequency,
                          iso,
                          value.appendPeriodToTitle !== false
                        )}
                      </span>
                    </div>
                    <span className="inline-flex shrink-0 items-center gap-1 font-mono text-[10.5px] font-semibold text-emerald-700 tabular-nums">
                      <CalendarRange className="h-3 w-3" aria-hidden="true" />
                      {idx === 0 ? 'Prochaine : ' : ''}
                      {format(new Date(iso), 'dd MMM yyyy', { locale: fr })}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
