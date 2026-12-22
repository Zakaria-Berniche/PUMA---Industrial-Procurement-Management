import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  CopyCheck,
  FileText,
  FlaskConical,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldAlert,
  Sparkles,
  Type
} from 'lucide-react';
import { useStore } from '../../store/useStore';
import {
  DEFAULT_INPUT_GOVERNANCE,
  normalizeDescription,
  normalizeOperationTitle,
  resolveInputGovernanceConfig,
  validateOperationDescription,
  validateOperationTitle
} from '../../lib/textNormalization';
import type { InputGovernanceConfig, TitleCaseMode } from '../../types';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../ui/card';
import { Button } from '../ui/button';
import { Badge } from '../ui/badge';
import { ConfirmDialog } from '../ui/ConfirmDialog';

export const InputGovernanceSettings: React.FC = () => {
  const { inputGovernance, updateInputGovernance, showToast } = useStore();

  const resolvedInitial = useMemo(
    () => resolveInputGovernanceConfig(inputGovernance),
    [inputGovernance]
  );

  const [localConfig, setLocalConfig] = useState<InputGovernanceConfig>(resolvedInitial);
  const [isSaving, setIsSaving] = useState(false);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);

  // Live normalization simulator inputs
  const [sampleTitle, setSampleTitle] = useState('  MAINTENANCE *PRÉVENTIVE* LIGNE 2 🚀.  ');
  const [sampleDescription, setSampleDescription] = useState(
    "vérifier l'API et le SLA! \nobjectif: remplacer la pompe (ex. modèle grundfos)."
  );

  const isDirty = useMemo(
    () => JSON.stringify(localConfig) !== JSON.stringify(resolvedInitial),
    [localConfig, resolvedInitial]
  );

  const validationError = useMemo(() => {
    if (localConfig.titleMinLength >= localConfig.titleMaxLength) {
      return 'La longueur minimale du titre doit être inférieure à sa longueur maximale.';
    }
    if (localConfig.descriptionMinLength >= localConfig.descriptionMaxLength) {
      return 'La longueur minimale de la description doit être inférieure à sa longueur maximale.';
    }
    return null;
  }, [localConfig]);

  const titlePreview = useMemo(
    () => normalizeOperationTitle(sampleTitle, localConfig),
    [sampleTitle, localConfig]
  );
  const titleCheck = useMemo(
    () => validateOperationTitle(titlePreview.value, localConfig),
    [titlePreview.value, localConfig]
  );
  const descPreview = useMemo(
    () => normalizeDescription(sampleDescription, localConfig),
    [sampleDescription, localConfig]
  );
  const descCheck = useMemo(
    () => validateOperationDescription(descPreview.value, localConfig),
    [descPreview.value, localConfig]
  );

  const handleSave = async () => {
    if (validationError) {
      showToast({ message: validationError, type: 'error' });
      return;
    }
    setIsSaving(true);
    const res = await updateInputGovernance(localConfig);
    setIsSaving(false);
    if (!res.ok) {
      showToast({ message: res.error || 'Échec de l’enregistrement des règles de saisie', type: 'error' });
      return;
    }
    showToast({ message: 'Règles de normalisation & gouvernance des saisies enregistrées', type: 'success' });
  };

  const handleDiscard = () => {
    setLocalConfig(resolvedInitial);
    showToast({ message: 'Modifications annulées', type: 'info' });
  };

  const handleResetDefaults = async () => {
    setLocalConfig({ ...DEFAULT_INPUT_GOVERNANCE });
    setIsSaving(true);
    const res = await updateInputGovernance({ ...DEFAULT_INPUT_GOVERNANCE });
    setIsSaving(false);
    if (res.ok) {
      showToast({ message: 'Gouvernance des saisies rétablie aux valeurs recommandées', type: 'info' });
    }
  };

  return (
    <div data-testid="input-governance-settings" className="space-y-4">
      {/* Top Action Header */}
      <div className="liquid-glass flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-semibold text-[var(--foreground)]">
              Normalisation & Gouvernance des Saisies
            </h2>
            <Badge variant={localConfig.enabled ? 'success' : 'secondary'} className="text-[10px]">
              {localConfig.enabled ? 'Actif Front + Back' : 'Désactivé'}
            </Badge>
            {isDirty && (
              <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-700">
                Modifications non enregistrées
              </span>
            )}
          </div>
          <p className="text-xs text-slate-400">
            Loi universelle de formatage (casse, anti-majuscules, liste blanche, bornes min/max, indexation sans accents et détection de doublons)
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setConfirmResetOpen(true)}
            disabled={isSaving}
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Défauts
          </Button>
          {isDirty && (
            <Button type="button" variant="ghost" size="sm" onClick={handleDiscard} disabled={isSaving}>
              Annuler
            </Button>
          )}
          <Button
            type="button"
            size="sm"
            onClick={handleSave}
            disabled={isSaving || !isDirty || Boolean(validationError)}
          >
            {isSaving ? (
              <RefreshCw className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Save className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            Enregistrer
          </Button>
        </div>
      </div>

      {validationError && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-xs font-medium text-red-700"
        >
          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
          {validationError}
        </div>
      )}

      {/* Full-Width 2-Column Cockpit Grid */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {/* Column 1: Title Rules + Anti-Scream & Duplicate Detection */}
        <div className="space-y-4">
          <Card>
            <CardHeader className="pb-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/12 text-emerald-600">
                    <Type className="h-4.5 w-4.5" aria-hidden="true" />
                  </div>
                  <div>
                    <CardTitle className="text-base">Titre de l’opération</CardTitle>
                    <CardDescription className="text-xs">
                      Formatage onBlur & API, bornes de longueur et liste blanche de caractères
                    </CardDescription>
                  </div>
                </div>
                <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-[var(--foreground)]">
                  <input
                    type="checkbox"
                    aria-label="Activer la normalisation globale des saisies"
                    checked={localConfig.enabled}
                    onChange={(e) => setLocalConfig({ ...localConfig, enabled: e.target.checked })}
                    className="h-4 w-4 accent-emerald-600"
                  />
                  Activer
                </label>
              </div>
            </CardHeader>

            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="space-y-1.5 sm:col-span-1">
                  <label htmlFor="gov-title-case" className="text-xs font-semibold text-slate-300">
                    Style de casse
                  </label>
                  <select
                    id="gov-title-case"
                    value={localConfig.titleCaseMode}
                    onChange={(e) =>
                      setLocalConfig({ ...localConfig, titleCaseMode: e.target.value as TitleCaseMode })
                    }
                    className="liquid-input h-9 w-full cursor-pointer rounded-xl px-2.5 text-xs font-medium"
                  >
                    <option value="sentence">Sentence Case strict</option>
                    <option value="title">Title Case métier</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="gov-title-min" className="text-xs font-semibold text-slate-300">
                    Longueur min.
                  </label>
                  <div className="flex items-center gap-1.5">
                    <input
                      id="gov-title-min"
                      type="number"
                      min={1}
                      max={50}
                      value={localConfig.titleMinLength}
                      onChange={(e) =>
                        setLocalConfig({
                          ...localConfig,
                          titleMinLength: Math.max(1, Math.min(50, parseInt(e.target.value, 10) || 1))
                        })
                      }
                      className="liquid-input h-9 w-full rounded-xl px-2.5 text-right text-xs font-semibold tabular-nums"
                    />
                    <span className="text-[11px] text-slate-400">car.</span>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="gov-title-max" className="text-xs font-semibold text-slate-300">
                    Longueur max.
                  </label>
                  <div className="flex items-center gap-1.5">
                    <input
                      id="gov-title-max"
                      type="number"
                      min={20}
                      max={300}
                      value={localConfig.titleMaxLength}
                      onChange={(e) =>
                        setLocalConfig({
                          ...localConfig,
                          titleMaxLength: Math.max(20, Math.min(300, parseInt(e.target.value, 10) || 120))
                        })
                      }
                      className="liquid-input h-9 w-full rounded-xl px-2.5 text-right text-xs font-semibold tabular-nums"
                    />
                    <span className="text-[11px] text-slate-400">car.</span>
                  </div>
                </div>
              </div>

              <div className="divide-y divide-[var(--surface-hairline)] overflow-hidden rounded-2xl border border-[var(--surface-hairline)] bg-[var(--surface-subtle)]">
                <label className="flex cursor-pointer items-center justify-between gap-4 px-3.5 py-2.5">
                  <div>
                    <p className="text-xs font-medium text-[var(--foreground)]">Supprimer le point final (.)</p>
                    <p className="text-[11px] text-slate-400">
                      Préserve une hiérarchie propre dans les tableaux et rapports PDF
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={localConfig.stripTrailingPeriodOnTitle}
                    onChange={(e) =>
                      setLocalConfig({ ...localConfig, stripTrailingPeriodOnTitle: e.target.checked })
                    }
                    className="h-4 w-4 shrink-0 accent-emerald-600"
                  />
                </label>

                <label className="flex cursor-pointer items-center justify-between gap-4 px-3.5 py-2.5">
                  <div>
                    <p className="text-xs font-medium text-[var(--foreground)]">
                      Filtrer les caractères parasites & emojis
                    </p>
                    <p className="text-[11px] text-slate-400">
                      Nettoie *, #, @, emojis et sauts de ligne pour protéger les tris et exports CSV/Excel/PDF
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={localConfig.filterSpecialCharsOnTitle}
                    onChange={(e) =>
                      setLocalConfig({ ...localConfig, filterSpecialCharsOnTitle: e.target.checked })
                    }
                    className="h-4 w-4 shrink-0 accent-emerald-600"
                  />
                </label>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="gov-allowed-punct" className="text-xs font-semibold text-slate-300">
                  Liste blanche des ponctuations métiers autorisées sur le titre
                </label>
                <input
                  id="gov-allowed-punct"
                  type="text"
                  maxLength={40}
                  value={localConfig.titleAllowedPunctuation}
                  disabled={!localConfig.filterSpecialCharsOnTitle}
                  onChange={(e) =>
                    setLocalConfig({ ...localConfig, titleAllowedPunctuation: e.target.value })
                  }
                  className="liquid-input h-9 w-full rounded-xl px-3 font-mono text-xs disabled:opacity-50"
                />
                <p className="text-[11px] text-slate-400">
                  Toujours autorisés : lettres Unicode (accents inclus), chiffres et espaces simples.
                </p>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-4">
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/12 text-amber-600">
                  <ShieldAlert className="h-4.5 w-4.5" aria-hidden="true" />
                </div>
                <div>
                  <CardTitle className="text-base">Anti-Scream Case & Détection de doublons</CardTitle>
                  <CardDescription className="text-xs">
                    Garde-fous anti-ambiguïté pour éviter le « TOUT EN MAJUSCULES » et les dossiers redondants
                  </CardDescription>
                </div>
              </div>
            </CardHeader>

            <CardContent className="space-y-4">
              <div className="liquid-surface space-y-3 rounded-2xl p-3.5">
                <label className="flex cursor-pointer items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold text-[var(--foreground)]">
                      Filtrage Anti-Scream Case (TOUT EN MAJUSCULES)
                    </p>
                    <p className="text-[11px] text-slate-400">
                      Convertit automatiquement en Sentence Case au-delà du seuil (hors sigles courts)
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    aria-label="Activer le filtrage Anti-Scream Case"
                    checked={localConfig.antiScreamCaseEnabled}
                    onChange={(e) =>
                      setLocalConfig({ ...localConfig, antiScreamCaseEnabled: e.target.checked })
                    }
                    className="h-4 w-4 shrink-0 accent-emerald-600"
                  />
                </label>

                <div className="grid grid-cols-2 gap-3 pt-1">
                  <div className="space-y-1">
                    <label htmlFor="gov-scream-pct" className="text-[11px] font-medium text-slate-300">
                      Seuil de majuscules
                    </label>
                    <div className="flex items-center gap-1.5">
                      <input
                        id="gov-scream-pct"
                        type="number"
                        min={50}
                        max={100}
                        disabled={!localConfig.antiScreamCaseEnabled}
                        value={localConfig.antiScreamCaseThresholdPct}
                        onChange={(e) =>
                          setLocalConfig({
                            ...localConfig,
                            antiScreamCaseThresholdPct: Math.max(
                              50,
                              Math.min(100, parseInt(e.target.value, 10) || 80)
                            )
                          })
                        }
                        className="liquid-input h-8.5 w-full rounded-lg px-2.5 text-right text-xs font-semibold tabular-nums disabled:opacity-50"
                      />
                      <span className="text-xs text-slate-400">%</span>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label htmlFor="gov-scream-min" className="text-[11px] font-medium text-slate-300">
                      Min. lettres (hors sigles)
                    </label>
                    <div className="flex items-center gap-1.5">
                      <input
                        id="gov-scream-min"
                        type="number"
                        min={3}
                        max={20}
                        disabled={!localConfig.antiScreamCaseEnabled}
                        value={localConfig.antiScreamCaseMinLetters}
                        onChange={(e) =>
                          setLocalConfig({
                            ...localConfig,
                            antiScreamCaseMinLetters: Math.max(
                              3,
                              Math.min(20, parseInt(e.target.value, 10) || 6)
                            )
                          })
                        }
                        className="liquid-input h-8.5 w-full rounded-lg px-2.5 text-right text-xs font-semibold tabular-nums disabled:opacity-50"
                      />
                      <span className="text-xs text-slate-400">car.</span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="liquid-surface space-y-3 rounded-2xl p-3.5">
                <label className="flex cursor-pointer items-center justify-between gap-3">
                  <div className="flex items-start gap-2">
                    <CopyCheck className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
                    <div>
                      <p className="text-xs font-semibold text-[var(--foreground)]">
                        Détection de doublons à la saisie (non bloquante)
                      </p>
                      <p className="text-[11px] text-slate-400">
                        Signale les opérations existantes au titre similaire dès la saisie
                      </p>
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    aria-label="Activer la détection de doublons à la saisie"
                    checked={localConfig.duplicateDetectionEnabled}
                    onChange={(e) =>
                      setLocalConfig({ ...localConfig, duplicateDetectionEnabled: e.target.checked })
                    }
                    className="h-4 w-4 shrink-0 accent-emerald-600"
                  />
                </label>

                <div className="flex items-center justify-between gap-3 pt-1">
                  <label htmlFor="gov-dup-pct" className="text-[11px] font-medium text-slate-300">
                    Seuil de similarité déclencheur
                  </label>
                  <div className="flex items-center gap-1.5">
                    <input
                      id="gov-dup-pct"
                      type="number"
                      min={40}
                      max={100}
                      disabled={!localConfig.duplicateDetectionEnabled}
                      value={localConfig.duplicateSimilarityThresholdPct}
                      onChange={(e) =>
                        setLocalConfig({
                          ...localConfig,
                          duplicateSimilarityThresholdPct: Math.max(
                            40,
                            Math.min(100, parseInt(e.target.value, 10) || 65)
                          )
                        })
                      }
                      className="liquid-input h-8.5 w-20 rounded-lg px-2.5 text-right text-xs font-semibold tabular-nums disabled:opacity-50"
                    />
                    <span className="text-xs text-slate-400">%</span>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Column 2: Description Rules + Live Interactive Simulator */}
        <div className="space-y-4">
          <Card>
            <CardHeader className="pb-4">
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-500/12 text-blue-600">
                  <FileText className="h-4.5 w-4.5" aria-hidden="true" />
                </div>
                <div>
                  <CardTitle className="text-base">Description détaillée & textes libres</CardTitle>
                  <CardDescription className="text-xs">
                    Sentence Case intelligent, respect des acronymes et typographie française
                  </CardDescription>
                </div>
              </div>
            </CardHeader>

            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label htmlFor="gov-desc-min" className="text-xs font-semibold text-slate-300">
                    Longueur min. description
                  </label>
                  <div className="flex items-center gap-1.5">
                    <input
                      id="gov-desc-min"
                      type="number"
                      min={0}
                      max={200}
                      value={localConfig.descriptionMinLength}
                      onChange={(e) =>
                        setLocalConfig({
                          ...localConfig,
                          descriptionMinLength: Math.max(0, Math.min(200, parseInt(e.target.value, 10) || 0))
                        })
                      }
                      className="liquid-input h-9 w-full rounded-xl px-2.5 text-right text-xs font-semibold tabular-nums"
                    />
                    <span className="text-[11px] text-slate-400">car.</span>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="gov-desc-max" className="text-xs font-semibold text-slate-300">
                    Longueur max. description
                  </label>
                  <div className="flex items-center gap-1.5">
                    <input
                      id="gov-desc-max"
                      type="number"
                      min={200}
                      max={10000}
                      step={100}
                      value={localConfig.descriptionMaxLength}
                      onChange={(e) =>
                        setLocalConfig({
                          ...localConfig,
                          descriptionMaxLength: Math.max(
                            200,
                            Math.min(10000, parseInt(e.target.value, 10) || 3000)
                          )
                        })
                      }
                      className="liquid-input h-9 w-full rounded-xl px-2.5 text-right text-xs font-semibold tabular-nums"
                    />
                    <span className="text-[11px] text-slate-400">car.</span>
                  </div>
                </div>
              </div>

              <div className="divide-y divide-[var(--surface-hairline)] overflow-hidden rounded-2xl border border-[var(--surface-hairline)] bg-[var(--surface-subtle)]">
                <label className="flex cursor-pointer items-center justify-between gap-4 px-3.5 py-2.5">
                  <div>
                    <p className="text-xs font-medium text-[var(--foreground)]">Description obligatoire</p>
                    <p className="text-[11px] text-slate-400">
                      Exige une description détaillée valide lors de la création d’une opération
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={localConfig.descriptionRequired}
                    onChange={(e) =>
                      setLocalConfig({ ...localConfig, descriptionRequired: e.target.checked })
                    }
                    className="h-4 w-4 shrink-0 accent-emerald-600"
                  />
                </label>

                <label className="flex cursor-pointer items-center justify-between gap-4 px-3.5 py-2.5">
                  <div>
                    <p className="text-xs font-medium text-[var(--foreground)]">
                      Majuscule après fin de phrase & retour à la ligne
                    </p>
                    <p className="text-[11px] text-slate-400">
                      Capitalise après ., !, ? et retours à la ligne (en préservant ex., etc., réf.)
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={localConfig.capitalizeAfterSentenceEnd}
                    onChange={(e) =>
                      setLocalConfig({ ...localConfig, capitalizeAfterSentenceEnd: e.target.checked })
                    }
                    className="h-4 w-4 shrink-0 accent-emerald-600"
                  />
                </label>

                <label className="flex cursor-pointer items-center justify-between gap-4 px-3.5 py-2.5">
                  <div>
                    <p className="text-xs font-medium text-[var(--foreground)]">
                      Respect des acronymes & codes métiers
                    </p>
                    <p className="text-[11px] text-slate-400">
                      Préserve API, SLA, VPN, PDF, COMEX, N° et codes machines en milieu de phrase
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={localConfig.preserveAcronyms}
                    onChange={(e) =>
                      setLocalConfig({ ...localConfig, preserveAcronyms: e.target.checked })
                    }
                    className="h-4 w-4 shrink-0 accent-emerald-600"
                  />
                </label>

                <label className="flex cursor-pointer items-center justify-between gap-4 px-3.5 py-2.5">
                  <div>
                    <p className="text-xs font-medium text-[var(--foreground)]">
                      Ponctuation française (espace insécable)
                    </p>
                    <p className="text-[11px] text-slate-400">
                      Insère automatiquement une espace insécable avant :, ;, ! et ? (URL et horaires protégés)
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={localConfig.normalizeFrenchPunctuation}
                    onChange={(e) =>
                      setLocalConfig({ ...localConfig, normalizeFrenchPunctuation: e.target.checked })
                    }
                    className="h-4 w-4 shrink-0 accent-emerald-600"
                  />
                </label>
              </div>
            </CardContent>
          </Card>

          {/* Live Normalization Simulator */}
          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-violet-500/12 text-violet-600">
                  <FlaskConical className="h-4.5 w-4.5" aria-hidden="true" />
                </div>
                <div>
                  <CardTitle className="text-base">Simulateur en direct</CardTitle>
                  <CardDescription className="text-xs">
                    Testez immédiatement le rendu Front-end, Back-end et l’index de recherche normalisé
                  </CardDescription>
                </div>
              </div>
            </CardHeader>

            <CardContent className="space-y-4">
              <div className="space-y-2">
                <label htmlFor="sim-title" className="text-xs font-semibold text-slate-300">
                  Exemple de Titre brut
                </label>
                <input
                  id="sim-title"
                  type="text"
                  value={sampleTitle}
                  onChange={(e) => setSampleTitle(e.target.value)}
                  className="liquid-input h-9 w-full rounded-xl px-3 text-xs"
                />
                <div
                  data-testid="sim-title-output"
                  className="liquid-surface space-y-1.5 rounded-xl p-3 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-[var(--foreground)]">
                      {titlePreview.value || '—'}
                    </span>
                    {titleCheck.valid ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/12 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                        Valide ({titlePreview.value.length} car.)
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-red-500/12 px-2 py-0.5 text-[10px] font-semibold text-red-700">
                        <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                        {titleCheck.error}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-slate-400">
                    {titlePreview.notice && (
                      <span className="inline-flex items-center gap-1 rounded bg-emerald-500/10 px-1.5 py-0.5 font-medium text-emerald-700">
                        <Sparkles className="h-2.5 w-2.5" aria-hidden="true" />
                        {titlePreview.notice}
                      </span>
                    )}
                    <span>
                      Index recherche :{' '}
                      <code className="rounded bg-[var(--surface-subtle)] px-1 py-0.5 font-mono text-[10px] text-slate-200">
                        {titlePreview.searchIndex || '—'}
                      </code>
                    </span>
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <label htmlFor="sim-desc" className="text-xs font-semibold text-slate-300">
                  Exemple de Description brute
                </label>
                <textarea
                  id="sim-desc"
                  rows={2}
                  value={sampleDescription}
                  onChange={(e) => setSampleDescription(e.target.value)}
                  className="liquid-input w-full resize-none rounded-xl px-3 py-2 text-xs"
                />
                <div
                  data-testid="sim-desc-output"
                  className="liquid-surface space-y-1.5 rounded-xl p-3 text-xs"
                >
                  <p className="whitespace-pre-wrap font-medium text-[var(--foreground)]">
                    {descPreview.value || '—'}
                  </p>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-400">
                    {descPreview.notice ? (
                      <span className="inline-flex items-center gap-1 rounded bg-emerald-500/10 px-1.5 py-0.5 font-medium text-emerald-700">
                        <Sparkles className="h-2.5 w-2.5" aria-hidden="true" />
                        {descPreview.notice}
                      </span>
                    ) : (
                      <span>Aucun ajustement requis</span>
                    )}
                    <span className={descCheck.valid ? 'text-emerald-700 font-semibold' : 'text-red-600 font-semibold'}>
                      {descCheck.valid ? `Valide (${descPreview.value.length} car.)` : descCheck.error}
                    </span>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      <ConfirmDialog
        isOpen={confirmResetOpen}
        onClose={() => setConfirmResetOpen(false)}
        onConfirm={handleResetDefaults}
        title="Rétablir la gouvernance des saisies par défaut ?"
        description="Tous les seuils (min/max, anti-majuscules à 80 %, liste blanche et détection de doublons) seront restaurés aux valeurs standards recommandées."
        variant="warning"
        confirmLabel="Rétablir les défauts"
      />
    </div>
  );
};
