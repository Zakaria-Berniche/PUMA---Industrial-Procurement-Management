import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useFormContext, useWatch } from 'react-hook-form';
import { AlertTriangle, BookCopy, ExternalLink, Sparkles, X } from 'lucide-react';
import { useStore } from '../../store/useStore';
import { canViewObjective } from '../../lib/scope';
import { formatHoursHuman } from '../../lib/slaUtils';
import {
  findSimilarOperations,
  normalizeDescription,
  normalizeOperationTitle,
  resolveInputGovernanceConfig
} from '../../lib/textNormalization';
import { Badge } from '../ui/badge';
import type { Priority, Site, User, WorkflowTemplate } from '../../types';

interface TaskGeneralInfoProps {
  sites: Site[];
  users: User[];
  selectedTemplateId: string;
  onSelectTemplate: (template: WorkflowTemplate | null) => void;
  onOpenTemplateLibrary: () => void;
  onNavigateToDuplicate?: () => void;
}

const PRIORITY_OPTIONS: Array<{
  value: Priority;
  label: string;
  activeClass: string;
}> = [
  { value: 'Faible', label: 'Faible', activeClass: 'border-slate-400 bg-slate-500/15 text-[var(--foreground)]' },
  { value: 'Normale', label: 'Normale', activeClass: 'border-emerald-600 bg-emerald-600 text-white' },
  { value: 'Haute', label: 'Haute', activeClass: 'border-amber-600 bg-amber-500 text-white' },
  { value: 'Urgent', label: 'Urgent', activeClass: 'border-red-600 bg-red-600 text-white' }
];

export function TaskGeneralInfo({
  sites,
  users,
  selectedTemplateId,
  onSelectTemplate,
  onOpenTemplateLibrary,
  onNavigateToDuplicate
}: TaskGeneralInfoProps) {
  const navigate = useNavigate();
  const {
    workflowTemplates,
    objectives,
    currentUser,
    getScope,
    inputGovernance,
    showToast
  } = useStore();
  const {
    register,
    setValue,
    control,
    formState: { errors }
  } = useFormContext();

  const govConfig = useMemo(() => resolveInputGovernanceConfig(inputGovernance), [inputGovernance]);
  const watchedTitle = (useWatch({ control, name: 'title' }) as string | undefined) || '';
  const watchedDescription = (useWatch({ control, name: 'description' }) as string | undefined) || '';
  const watchedPriority = (useWatch({ control, name: 'priority' }) as Priority | undefined) || 'Normale';
  const watchedType = (useWatch({ control, name: 'objectiveType' }) as string | undefined) || '';

  const [titleNotice, setTitleNotice] = useState<string | null>(null);
  const [descNotice, setDescNotice] = useState<string | null>(null);
  const [debouncedTitle, setDebouncedTitle] = useState(watchedTitle);
  const [dismissedDuplicateKey, setDismissedDuplicateKey] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedTitle(watchedTitle);
    }, 220);
    return () => window.clearTimeout(timer);
  }, [watchedTitle]);

  const userScope = getScope(currentUser);
  const visibleObjectives = useMemo(
    () => (objectives || []).filter((o) => canViewObjective(o, currentUser, userScope)),
    [objectives, currentUser, userScope]
  );

  const duplicateMatches = useMemo(
    () => findSimilarOperations(debouncedTitle, visibleObjectives, govConfig),
    [debouncedTitle, visibleObjectives, govConfig]
  );

  const duplicateKey = duplicateMatches.map((m) => m.id).join(',');
  const showDuplicates =
    govConfig.duplicateDetectionEnabled &&
    duplicateMatches.length > 0 &&
    dismissedDuplicateKey !== duplicateKey;

  const titleReg = register('title');
  const descReg = register('description');

  const handleTitleBlur = (e: React.FocusEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    const normalized = normalizeOperationTitle(raw, govConfig);
    if (normalized.changed) {
      setValue('title', normalized.value, { shouldValidate: true, shouldDirty: true });
      if (normalized.notice) {
        setTitleNotice(normalized.notice);
        if (normalized.antiScreamTriggered) {
          showToast({ message: 'Majuscules ajustées automatiquement', type: 'info', durationMs: 3500 });
        }
      }
    } else {
      setTitleNotice(null);
    }
    titleReg.onBlur(e);
  };

  const handleDescriptionBlur = (e: React.FocusEvent<HTMLTextAreaElement>) => {
    const raw = e.target.value;
    const normalized = normalizeDescription(raw, govConfig);
    if (normalized.changed) {
      setValue('description', normalized.value, { shouldValidate: true, shouldDirty: true });
      if (normalized.notice) {
        setDescNotice(normalized.notice);
        if (normalized.antiScreamTriggered) {
          showToast({ message: 'Majuscules ajustées automatiquement', type: 'info', durationMs: 3500 });
        }
      }
    } else {
      setDescNotice(null);
    }
    descReg.onBlur(e);
  };

  const titleLen = watchedTitle.trim().length;
  const descLen = watchedDescription.trim().length;

  const titleCounterTone =
    govConfig.enabled && titleLen > govConfig.titleMaxLength
      ? 'text-red-600 font-semibold'
      : govConfig.enabled && titleLen >= Math.floor(govConfig.titleMaxLength * 0.85)
        ? 'text-amber-600 font-medium'
        : 'text-slate-400/75';

  const descCounterTone =
    govConfig.enabled && descLen > govConfig.descriptionMaxLength
      ? 'text-red-600 font-semibold'
      : govConfig.enabled && descLen >= Math.floor(govConfig.descriptionMaxLength * 0.85)
        ? 'text-amber-600 font-medium'
        : 'text-slate-400/75';

  // Resolve current select value cleanly: prefer exact selectedTemplateId, else match by type
  const activeSelectValue = useMemo(() => {
    if (selectedTemplateId && workflowTemplates.some((t) => t.id === selectedTemplateId)) {
      return selectedTemplateId;
    }
    const byType = workflowTemplates.find((t) => t.type === watchedType);
    return byType?.id || '';
  }, [selectedTemplateId, workflowTemplates, watchedType]);

  return (
    <div className="space-y-4">
      {/* 1. Titre de l'opération */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <label htmlFor="operation-title-input" className="text-xs font-semibold text-[var(--foreground)]">
            Titre de l’opération <span className="text-emerald-600">*</span>
          </label>
          <span
            data-testid="title-char-counter"
            className={`text-[10.5px] tabular-nums ${titleCounterTone} ${titleLen === 0 ? 'opacity-0' : 'opacity-100'} transition-opacity`}
          >
            {titleLen} / {govConfig.titleMaxLength}
          </span>
        </div>
        <input
          id="operation-title-input"
          {...titleReg}
          onBlur={handleTitleBlur}
          type="text"
          maxLength={govConfig.enabled ? govConfig.titleMaxLength + 20 : undefined}
          className="liquid-input min-h-[42px] w-full rounded-xl px-3.5 text-sm text-[var(--foreground)] placeholder:text-slate-400"
          placeholder="Ex. Remplacement pompe ligne 2 — Usine Oran"
        />
        {titleNotice && !errors.title && (
          <p
            role="status"
            data-testid="title-normalization-notice"
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-700"
          >
            <Sparkles className="h-3 w-3 shrink-0" aria-hidden="true" />
            {titleNotice}
          </p>
        )}
        {errors.title && <p className="text-xs font-medium text-red-500">{errors.title.message as string}</p>}

        {/* Non-blocking duplicate warning */}
        {showDuplicates && (
          <div
            role="status"
            data-testid="duplicate-title-warning"
            className="mt-2 rounded-xl border border-amber-500/30 bg-amber-500/[0.07] p-3 text-xs animate-in fade-in duration-150"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-1.5 font-semibold text-amber-800">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600" aria-hidden="true" />
                <span>
                  {duplicateMatches.length > 1
                    ? `${duplicateMatches.length} opérations similaires existent déjà`
                    : 'Une opération similaire existe déjà'}
                </span>
                <span className="font-normal text-amber-700/80">(non bloquant)</span>
              </div>
              <button
                type="button"
                onClick={() => setDismissedDuplicateKey(duplicateKey)}
                aria-label="Ignorer l'alerte de doublon"
                className="cursor-pointer rounded-md p-0.5 text-amber-700/70 hover:bg-amber-500/15 hover:text-amber-900"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
            <ul className="mt-2 space-y-1.5">
              {duplicateMatches.map((match) => (
                <li
                  key={match.id}
                  className="flex items-center justify-between gap-2 rounded-lg bg-white/75 px-2.5 py-1.5"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium text-[var(--foreground)]">{match.title}</p>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px] text-slate-400">
                      <span className="rounded bg-amber-500/15 px-1.5 py-0.25 font-semibold text-amber-800 tabular-nums">
                        {match.similarity} % similaire
                      </span>
                      {match.status && (
                        <Badge variant="outline" className="px-1.5 py-0 text-[10px]">
                          {match.status}
                        </Badge>
                      )}
                      {match.internalReference && <span className="font-mono">{match.internalReference}</span>}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onNavigateToDuplicate?.();
                      navigate(`/tasks?taskId=${encodeURIComponent(match.id)}`);
                    }}
                    className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-amber-500/25 bg-white px-2 py-1 text-[11px] font-medium text-amber-800 transition-colors hover:bg-amber-500/10"
                  >
                    Voir
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {/* 2. Modèle / Type d'opération (unifié, zéro doublon) */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <label htmlFor="operation-template-select" className="text-xs font-semibold text-[var(--foreground)]">
            Modèle d’opération <span className="text-emerald-600">*</span>
          </label>
          {workflowTemplates.length > 0 && (
            <button
              type="button"
              onClick={onOpenTemplateLibrary}
              className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-medium text-emerald-700 hover:underline"
            >
              <BookCopy className="h-3 w-3" aria-hidden="true" />
              Voir tous les modèles ({workflowTemplates.length})
            </button>
          )}
        </div>
        <select
          id="operation-template-select"
          value={activeSelectValue}
          onChange={(e) => {
            const tpl = workflowTemplates.find((t) => t.id === e.target.value) || null;
            onSelectTemplate(tpl);
          }}
          className="liquid-input min-h-[42px] w-full cursor-pointer rounded-xl px-3.5 text-sm text-[var(--foreground)]"
        >
          {workflowTemplates.map((t) => {
            const totalHours =
              t.estimatedTotalSlaHours ?? (t.steps || []).reduce((acc, s) => acc + (s.slaHours || 24), 0);
            return (
              <option key={t.id} value={t.id}>
                {t.name} ({t.steps.length} étapes · ~{formatHoursHuman(totalHours)})
              </option>
            );
          })}
        </select>
        {errors.objectiveType && (
          <p className="text-xs font-medium text-red-500">{errors.objectiveType.message as string}</p>
        )}
      </div>

      {/* 3. Grille essentielle : Site, Responsable, Date limite, Urgence */}
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
        <div className="space-y-1.5">
          <label htmlFor="operation-site-select" className="block text-xs font-semibold text-[var(--foreground)]">
            Site <span className="text-emerald-600">*</span>
          </label>
          <select
            id="operation-site-select"
            {...register('siteId')}
            className="liquid-input min-h-[40px] w-full cursor-pointer rounded-xl px-3 text-sm text-[var(--foreground)]"
          >
            {(sites || []).map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          {errors.siteId && <p className="text-xs font-medium text-red-500">{errors.siteId.message as string}</p>}
        </div>

        <div className="space-y-1.5">
          <label htmlFor="operation-assignee-select" className="block text-xs font-semibold text-[var(--foreground)]">
            Responsable <span className="text-emerald-600">*</span>
          </label>
          <select
            id="operation-assignee-select"
            {...register('assigneeId')}
            className="liquid-input min-h-[40px] w-full cursor-pointer rounded-xl px-3 text-sm text-[var(--foreground)]"
          >
            {(users || []).map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </select>
          {errors.assigneeId && (
            <p className="text-xs font-medium text-red-500">{errors.assigneeId.message as string}</p>
          )}
        </div>

        <div className="space-y-1.5">
          <label htmlFor="operation-due-date" className="block text-xs font-semibold text-[var(--foreground)]">
            Date limite <span className="text-emerald-600">*</span>
          </label>
          <input
            id="operation-due-date"
            {...register('dueDate')}
            type="date"
            className="liquid-input min-h-[40px] w-full rounded-xl px-3 text-sm tabular-nums text-[var(--foreground)]"
          />
          {errors.dueDate && <p className="text-xs font-medium text-red-500">{errors.dueDate.message as string}</p>}
        </div>

        <div className="space-y-1.5">
          <span className="block text-xs font-semibold text-[var(--foreground)]">Urgence</span>
          <div className="grid grid-cols-4 gap-1" role="group" aria-label="Niveau d’urgence">
            {PRIORITY_OPTIONS.map((opt) => {
              const active = watchedPriority === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setValue('priority', opt.value, { shouldDirty: true })}
                  className={`min-h-[40px] cursor-pointer rounded-xl border px-1.5 text-[11px] font-semibold transition-colors ${
                    active
                      ? opt.activeClass
                      : 'border-[var(--surface-hairline-strong)] bg-[var(--surface-glass)] text-slate-300 hover:bg-[var(--surface-subtle)] hover:text-[var(--foreground)]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* 4. Description (optionnelle par défaut) */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <label htmlFor="operation-description-input" className="text-xs font-semibold text-[var(--foreground)]">
            Description{' '}
            {govConfig.descriptionRequired ? (
              <span className="text-emerald-600">*</span>
            ) : (
              <span className="font-normal text-slate-400">(optionnel)</span>
            )}
          </label>
          <span
            data-testid="description-char-counter"
            className={`text-[10.5px] tabular-nums ${descCounterTone} ${descLen === 0 ? 'opacity-0' : 'opacity-100'} transition-opacity`}
          >
            {descLen.toLocaleString('fr-FR')} / {govConfig.descriptionMaxLength.toLocaleString('fr-FR')}
          </span>
        </div>
        <textarea
          id="operation-description-input"
          {...descReg}
          onBlur={handleDescriptionBlur}
          rows={3}
          className="liquid-input w-full resize-none rounded-xl px-3.5 py-2.5 text-sm text-[var(--foreground)] placeholder:text-slate-400"
          placeholder="Précisez le besoin, la pièce ou les consignes utiles…"
        />
        {descNotice && !errors.description && (
          <p
            role="status"
            data-testid="description-normalization-notice"
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-700"
          >
            <Sparkles className="h-3 w-3 shrink-0" aria-hidden="true" />
            {descNotice}
          </p>
        )}
        {errors.description && (
          <p className="text-xs font-medium text-red-500">{errors.description.message as string}</p>
        )}
      </div>
    </div>
  );
}
