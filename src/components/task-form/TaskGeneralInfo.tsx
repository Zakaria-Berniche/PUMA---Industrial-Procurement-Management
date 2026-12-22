import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useFormContext, useWatch } from 'react-hook-form';
import { AlertTriangle, ExternalLink, Sparkles, X } from 'lucide-react';
import { useStore } from '../../store/useStore';
import { canViewObjective } from '../../lib/scope';
import {
  findSimilarOperations,
  normalizeDescription,
  normalizeOperationTitle,
  resolveInputGovernanceConfig
} from '../../lib/textNormalization';
import { InfoTooltip } from '../ui/InfoTooltip';
import { Badge } from '../ui/badge';

interface TaskGeneralInfoProps {
  onNavigateToDuplicate?: () => void;
}

export function TaskGeneralInfo({ onNavigateToDuplicate }: TaskGeneralInfoProps = {}) {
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
          showToast({ message: 'Casse ajustée automatiquement sur le titre', type: 'info', durationMs: 3500 });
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
          showToast({ message: 'Casse ajustée automatiquement sur la description', type: 'info', durationMs: 3500 });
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
      : govConfig.enabled && titleLen >= Math.floor(govConfig.titleMaxLength * 0.9)
        ? 'text-amber-600 font-medium'
        : 'text-slate-400';

  const descCounterTone =
    govConfig.enabled && descLen > govConfig.descriptionMaxLength
      ? 'text-red-600 font-semibold'
      : govConfig.enabled && descLen >= Math.floor(govConfig.descriptionMaxLength * 0.9)
        ? 'text-amber-600 font-medium'
        : 'text-slate-400';

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div className="space-y-4">
        <div className="flex items-center gap-2.5">
          <div className="h-5 w-1 rounded-full bg-emerald-500" />
          <h3 className="text-base font-semibold text-slate-50">Définition de la mission</h3>
        </div>

        <div className="liquid-surface space-y-5 rounded-2xl p-5">
          <div className="space-y-1.5">
            <label className="flex items-center text-xs font-semibold text-slate-300">
              Procédure métier <span className="ml-1 text-emerald-500">*</span>
              <InfoTooltip
                title="Choix de la procédure"
                definition="Définit le flux d'étapes (workflow) que l'opération suivra automatiquement."
                impact="Garantit que les bons services sont sollicités au bon moment avec les bons délais SLA."
              />
            </label>
            <select
              {...register('objectiveType')}
              className="liquid-input min-h-[42px] w-full cursor-pointer rounded-xl px-3.5 text-sm"
            >
              {workflowTemplates.map((t) => (
                <option key={t.id} value={t.type}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center">
                <label htmlFor="operation-title-input" className="text-xs font-semibold text-slate-300">
                  Titre de l’opération <span className="ml-0.5 text-emerald-500">*</span>
                </label>
                <InfoTooltip
                  title="Titre normalisé"
                  definition={`Intitulé explicite (${govConfig.titleMinLength} à ${govConfig.titleMaxLength} car.). Normalisé automatiquement à la perte de focus (majuscule initiale, espaces nettoyés, sans point final ni emojis).`}
                  impact="Garantit une lisibilité homogène dans les tableaux, exports PDF et une recherche fiable sans doublons."
                />
              </div>
              <span
                data-testid="title-char-counter"
                className={`text-[11px] tabular-nums ${titleCounterTone}`}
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
              className="liquid-input min-h-[42px] w-full rounded-xl px-3.5 text-sm placeholder:text-slate-400"
              placeholder="Ex. Remplacement pompe ligne 2 — Usine Nord"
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

            {/* Détection de doublons à la saisie (alerte non bloquante) */}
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
                          {match.internalReference && (
                            <span className="font-mono">{match.internalReference}</span>
                          )}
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

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center">
                <label htmlFor="operation-description-input" className="text-xs font-semibold text-slate-300">
                  Description détaillée{' '}
                  {govConfig.descriptionRequired && <span className="ml-0.5 text-emerald-500">*</span>}
                </label>
                <InfoTooltip
                  title="Détails techniques normalisés"
                  definition={`Précisez les besoins, références pièces ou contraintes (${govConfig.descriptionMinLength} à ${govConfig.descriptionMaxLength.toLocaleString('fr-FR')} car.). Les acronymes (API, SLA, VPN, PDF, N°) sont préservés.`}
                  impact="Réduit les allers-retours entre équipes et uniformise les rapports PDF."
                />
              </div>
              <span
                data-testid="description-char-counter"
                className={`text-[11px] tabular-nums ${descCounterTone}`}
              >
                {descLen.toLocaleString('fr-FR')} / {govConfig.descriptionMaxLength.toLocaleString('fr-FR')}
              </span>
            </div>
            <textarea
              id="operation-description-input"
              {...descReg}
              onBlur={handleDescriptionBlur}
              rows={4}
              className="liquid-input w-full resize-none rounded-xl px-3.5 py-2.5 text-sm placeholder:text-slate-400"
              placeholder="Décrivez les résultats attendus, références techniques (ex. API, SLA, N° de série) et contraintes…"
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
            {errors.description && <p className="text-xs font-medium text-red-500">{errors.description.message as string}</p>}
          </div>
        </div>
      </div>

      <div className="space-y-4">
        <div className="flex items-center gap-2.5">
          <div className="h-5 w-1 rounded-full bg-blue-500" />
          <h3 className="text-base font-semibold text-slate-50">Chronologie industrielle</h3>
        </div>

        <div className="liquid-surface grid grid-cols-1 gap-5 rounded-2xl p-5 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label className="flex items-center text-xs font-semibold text-slate-300">
              Date d’ouverture
              <InfoTooltip
                title="Date de lancement"
                definition="Date à laquelle la première étape du workflow démarre."
                impact="Sert de base de calcul pour les indicateurs SLA."
              />
            </label>
            <input
              {...register('startDate')}
              type="date"
              className="liquid-input min-h-[42px] w-full rounded-xl px-3.5 text-sm tabular-nums"
            />
          </div>
          <div className="space-y-1.5">
            <label className="flex items-center text-xs font-semibold text-slate-300">
              Échéance impérative
              <InfoTooltip
                title="Échéance finale"
                definition="Date limite pour la clôture totale de l'opération."
                impact="Si dépassée, l'opération passe en « En retard » et déclenche une alerte."
              />
            </label>
            <input
              {...register('dueDate')}
              type="date"
              className="liquid-input min-h-[42px] w-full rounded-xl px-3.5 text-sm tabular-nums"
            />
          </div>
        </div>
      </div>
    </div>
  );
}
