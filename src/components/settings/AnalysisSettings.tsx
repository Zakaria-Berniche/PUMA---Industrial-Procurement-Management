import React, { useMemo, useState } from 'react';
import { useStore } from '../../store/useStore';
import {
  Plus,
  Trash2,
  Save,
  BarChart3,
  Info,
  Scale,
  Target,
  Ruler,
  RotateCcw,
  Edit2,
  RefreshCw
} from 'lucide-react';
import { ComparisonCriteria } from '../../types';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../ui/card';
import { Button } from '../ui/button';
import { Badge } from '../ui/badge';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { Modal } from '../ui/Modal';

export interface AnalysisSettingsComponentProps {
  canCreate?: boolean;
  canEdit?: boolean;
  canDelete?: boolean;
}

const DEFAULT_STANDARD_CRITERIA: ComparisonCriteria[] = [
  { id: 'c1', label: 'Prix Final', weight: 5, type: 'numeric', unit: 'DZD', betterDirection: 'lower' },
  { id: 'c2', label: 'Délai Livraison', weight: 4, type: 'numeric', unit: 'Jours', betterDirection: 'lower' },
  { id: 'c3', label: 'Qualité Technique', weight: 4, type: 'numeric', unit: '/10', betterDirection: 'higher' }
];

const EMPTY_CRITERION: ComparisonCriteria = {
  id: '',
  label: '',
  weight: 3,
  type: 'numeric',
  unit: 'DZD',
  betterDirection: 'lower'
};

export function AnalysisSettingsComponent({
  canCreate: canCreateProp,
  canEdit: canEditProp,
  canDelete: canDeleteProp
}: AnalysisSettingsComponentProps = {}) {
  const { currentUser, hasPermission, analysisSettings, updateAnalysisSettings, showToast } = useStore();

  const canCreate = canCreateProp ?? hasPermission(currentUser, 'workflow_settings.create');
  const canEdit = canEditProp ?? hasPermission(currentUser, 'workflow_settings.edit');
  const canDelete = canDeleteProp ?? hasPermission(currentUser, 'workflow_settings.delete');

  const criteria = useMemo(
    () => analysisSettings.defaultCriteria || [],
    [analysisSettings.defaultCriteria]
  );
  const initialWindow = analysisSettings.defaultCompareWindow || '30d';
  const initialThreshold = analysisSettings.autoRecommendThreshold ?? 70;

  const [defaultCompareWindow, setDefaultCompareWindow] = useState<'7d' | '30d' | '90d'>(initialWindow);
  const [autoRecommendThreshold, setAutoRecommendThreshold] = useState<number>(initialThreshold);
  const [isSavingParams, setIsSavingParams] = useState(false);

  // XL Modal Criterion Editor state
  const [editingMode, setEditingMode] = useState<'new' | string | null>(null);
  const [initialDraft, setInitialDraft] = useState<ComparisonCriteria>(EMPTY_CRITERION);
  const [draft, setDraft] = useState<ComparisonCriteria>(EMPTY_CRITERION);
  const [isSavingCriterion, setIsSavingCriterion] = useState(false);

  const [criterionToDelete, setCriterionToDelete] = useState<ComparisonCriteria | null>(null);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);

  const paramsDirty =
    defaultCompareWindow !== initialWindow || autoRecommendThreshold !== initialThreshold;

  const modalDirty = useMemo(() => {
    if (!editingMode) return false;
    return JSON.stringify(draft) !== JSON.stringify(initialDraft);
  }, [editingMode, draft, initialDraft]);

  const totalWeight = useMemo(() => criteria.reduce((acc, c) => acc + c.weight, 0), [criteria]);

  const openCreateModal = () => {
    const fresh: ComparisonCriteria = { ...EMPTY_CRITERION, id: `c_${Date.now()}` };
    setInitialDraft(fresh);
    setDraft(fresh);
    setEditingMode('new');
  };

  const openEditModal = (crit: ComparisonCriteria) => {
    const snap: ComparisonCriteria = { ...crit };
    setInitialDraft(snap);
    setDraft(snap);
    setEditingMode(crit.id);
  };

  const closeModal = () => {
    setEditingMode(null);
    setDraft(EMPTY_CRITERION);
  };

  const handleSaveGlobalParams = async () => {
    if (!canEdit) return;
    setIsSavingParams(true);
    const res = await updateAnalysisSettings({
      defaultCriteria: criteria,
      defaultCompareWindow,
      autoRecommendThreshold
    });
    setIsSavingParams(false);
    showToast({
      message: res.ok
        ? 'Paramètres analytiques enregistrés'
        : res.error || "Erreur lors de l'enregistrement",
      type: res.ok ? 'success' : 'error'
    });
  };

  const handleSaveCriterion = async () => {
    if (!draft.label.trim()) return;
    setIsSavingCriterion(true);
    const normalized: ComparisonCriteria = {
      ...draft,
      label: draft.label.trim(),
      unit: draft.unit?.trim() || undefined,
      betterDirection: draft.type === 'numeric' ? draft.betterDirection || 'lower' : undefined
    };

    const nextCriteria =
      editingMode === 'new'
        ? [...criteria, normalized]
        : criteria.map((c) => (c.id === normalized.id ? normalized : c));

    const res = await updateAnalysisSettings({
      defaultCriteria: nextCriteria,
      defaultCompareWindow,
      autoRecommendThreshold
    });
    setIsSavingCriterion(false);
    if (!res.ok) {
      showToast({ message: res.error || "Erreur lors de l'enregistrement du critère", type: 'error' });
      return;
    }
    showToast({
      message:
        editingMode === 'new'
          ? `Critère « ${normalized.label} » ajouté`
          : `Critère « ${normalized.label} » mis à jour`,
      type: 'success'
    });
    closeModal();
  };

  const handleConfirmDelete = async () => {
    if (!criterionToDelete || !canDelete) return;
    const nextCriteria = criteria.filter((c) => c.id !== criterionToDelete.id);
    const res = await updateAnalysisSettings({
      defaultCriteria: nextCriteria,
      defaultCompareWindow,
      autoRecommendThreshold
    });
    showToast({
      message: res.ok
        ? `Critère « ${criterionToDelete.label} » supprimé`
        : res.error || 'Échec de la suppression du critère',
      type: res.ok ? 'info' : 'error'
    });
  };

  const handleConfirmReset = async () => {
    const res = await updateAnalysisSettings({
      defaultCriteria: DEFAULT_STANDARD_CRITERIA,
      defaultCompareWindow: '30d',
      autoRecommendThreshold: 70
    });
    if (res.ok) {
      setDefaultCompareWindow('30d');
      setAutoRecommendThreshold(70);
    }
    showToast({
      message: res.ok ? 'Standards analytiques par défaut restaurés' : res.error || 'Échec de la réinitialisation',
      type: res.ok ? 'success' : 'error'
    });
  };

  const previewWeightTotal = useMemo(() => {
    if (!editingMode) return totalWeight;
    const others = criteria.filter((c) => c.id !== draft.id).reduce((acc, c) => acc + c.weight, 0);
    return others + (draft.weight || 0);
  }, [editingMode, criteria, draft.id, draft.weight, totalWeight]);

  const draftSharePct = previewWeightTotal > 0 ? Math.round(((draft.weight || 0) / previewWeightTotal) * 100) : 0;

  return (
    <div className="space-y-4">
      {/* Single Sticky Action Header */}
      <div className="liquid-glass-strong sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 rounded-2xl px-5 py-3">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-500/12 text-blue-600">
            <BarChart3 className="h-4.5 w-4.5" aria-hidden="true" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-semibold text-[var(--foreground)]">Critères d’analyses & grilles d’évaluation</h2>
              <Badge variant="outline" className="tabular-nums">
                {criteria.length} critères · Poids ×{totalWeight}
              </Badge>
            </div>
            <p className="text-xs text-slate-400">
              Métriques pondérées, fenêtre comparative N vs N-1 et seuil de recommandation
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canEdit && paramsDirty && (
            <Button type="button" size="sm" onClick={handleSaveGlobalParams} disabled={isSavingParams}>
              {isSavingParams ? (
                <RefreshCw className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Save className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              Enregistrer les seuils
            </Button>
          )}
          {canCreate && canEdit && canDelete && (
            <Button type="button" variant="outline" size="sm" onClick={() => setConfirmResetOpen(true)}>
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" /> Standards
            </Button>
          )}
          {canCreate && (
            <Button type="button" size="sm" onClick={openCreateModal}>
              <Plus className="h-4 w-4" aria-hidden="true" /> Ajouter un critère
            </Button>
          )}
        </div>
      </div>

      {/* Exploration Parameters (Full-Width 2 Columns) */}
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
        <Card>
          <CardContent className="flex items-center justify-between gap-4 p-4">
            <div>
              <p className="text-sm font-semibold text-slate-50">Fenêtre comparative N vs N-1</p>
              <p className="text-xs text-slate-400">Période sélectionnée par défaut dans le module Analyses</p>
            </div>
            <select
              aria-label="Fenêtre comparative par défaut"
              value={defaultCompareWindow}
              disabled={!canEdit}
              onChange={(e) => setDefaultCompareWindow(e.target.value as '7d' | '30d' | '90d')}
              className="liquid-input h-9 w-32 cursor-pointer rounded-xl px-3 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-55"
            >
              <option value="7d">7 jours</option>
              <option value="30d">30 jours</option>
              <option value="90d">90 jours</option>
            </select>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex items-center justify-between gap-4 p-4">
            <div>
              <p className="text-sm font-semibold text-slate-50">Seuil de recommandation</p>
              <p className="text-xs text-slate-400">Score pondéré minimal pour recommander une offre</p>
            </div>
            <div className="flex items-center gap-1.5">
              <input
                type="number"
                min={10}
                max={100}
                disabled={!canEdit}
                aria-label="Seuil de recommandation en pourcentage"
                value={autoRecommendThreshold}
                onChange={(e) =>
                  setAutoRecommendThreshold(Math.max(10, Math.min(100, parseInt(e.target.value, 10) || 70)))
                }
                className="liquid-input h-9 w-20 rounded-xl px-2.5 text-right text-sm font-semibold text-emerald-500 tabular-nums disabled:cursor-not-allowed disabled:opacity-55"
              />
              <span className="text-xs text-slate-400">%</span>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Full-Width High-Density Criteria Table */}
      <Card className="overflow-hidden">
        <CardHeader className="border-b border-[var(--surface-hairline)] pb-3">
          <CardTitle className="text-base">Grille standard de pondération</CardTitle>
          <CardDescription className="text-xs">
            Cliquez sur « Éditer » ou « Ajouter un critère » pour configurer un critère dans la XL Modal dédiée.
          </CardDescription>
        </CardHeader>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[var(--surface-hairline)] bg-[var(--surface-subtle)] text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                <th className="px-4 py-3">
                  <span className="flex items-center gap-1.5">
                    <Target className="h-3.5 w-3.5" aria-hidden="true" /> Libellé
                  </span>
                </th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">
                  <span className="flex items-center gap-1.5">
                    <Scale className="h-3.5 w-3.5" aria-hidden="true" /> Coefficient
                  </span>
                </th>
                <th className="px-4 py-3">Poids relatif</th>
                <th className="px-4 py-3">Sens performance</th>
                <th className="px-4 py-3">
                  <span className="flex items-center gap-1.5">
                    <Ruler className="h-3.5 w-3.5" aria-hidden="true" /> Unité
                  </span>
                </th>
                {(canEdit || canDelete) && <th className="px-4 py-3 text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--surface-hairline)]">
              {criteria.map((crit) => {
                const pct = totalWeight > 0 ? Math.round((crit.weight / totalWeight) * 100) : 0;
                return (
                  <tr key={crit.id} className="transition-colors hover:bg-[var(--surface-subtle)]">
                    <td className="px-4 py-3 font-semibold text-slate-50">{crit.label}</td>
                    <td className="px-4 py-3">
                      <Badge variant="secondary">
                        {crit.type === 'numeric' ? 'Numérique' : crit.type === 'boolean' ? 'Oui / Non' : 'Texte'}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 font-semibold text-emerald-600 tabular-nums">×{crit.weight}</td>
                    <td className="px-4 py-3 tabular-nums">
                      <span className="rounded-full bg-blue-500/12 px-2 py-0.5 font-semibold text-blue-700">{pct}%</span>
                    </td>
                    <td className="px-4 py-3">
                      {crit.type === 'numeric' ? (
                        <Badge variant={crit.betterDirection === 'lower' ? 'warning' : 'default'}>
                          {crit.betterDirection === 'lower' ? 'Plus bas = meilleur' : 'Plus haut = meilleur'}
                        </Badge>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono uppercase text-slate-300">{crit.unit || '—'}</td>
                    {(canEdit || canDelete) && (
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          {canEdit && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              aria-label={`Éditer le critère ${crit.label}`}
                              onClick={() => openEditModal(crit)}
                            >
                              <Edit2 className="h-3.5 w-3.5" aria-hidden="true" />
                              Éditer
                            </Button>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => setCriterionToDelete(crit)}
                              aria-label={`Supprimer le critère ${crit.label}`}
                              title="Supprimer ce critère"
                              className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl text-slate-400 transition-colors hover:bg-red-500/10 hover:text-red-500"
                            >
                              <Trash2 className="h-4 w-4" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                );
              })}
              {criteria.length === 0 && (
                <tr>
                  <td colSpan={canEdit || canDelete ? 7 : 6} className="px-4 py-10 text-center text-xs text-slate-400">
                    Aucun critère d’analyse défini.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <div className="flex items-start gap-3 rounded-2xl border border-blue-500/25 bg-blue-500/[0.06] p-4">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-blue-500/15 text-blue-600">
          <Info className="h-4 w-4" aria-hidden="true" />
        </div>
        <div>
          <h4 className="text-xs font-semibold uppercase tracking-wider text-blue-600">Impact sur le scoring</h4>
          <p className="mt-0.5 text-xs leading-relaxed text-slate-300">
            Un coefficient ×5 pèse cinq fois plus qu’un coefficient ×1 dans la note globale. Les modifications s’appliquent
            aux nouvelles matrices de comparaison créées par les équipes.
          </p>
        </div>
      </div>

      {/* XL Full-Screen Criterion Editor Modal */}
      <Modal
        isOpen={Boolean(editingMode)}
        onClose={closeModal}
        size="full"
        testId="analysis-criterion-modal"
        hasUnsavedChanges={modalDirty}
        preventClose={isSavingCriterion}
        headerLeft={
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-500/12 text-blue-600">
            <BarChart3 className="h-5 w-5" aria-hidden="true" />
          </div>
        }
        title={editingMode === 'new' ? 'Nouveau critère d’analyse' : `Éditer le critère — ${draft.label || ''}`}
        subtitle="Réglages des Fonctionnalités & Workflows · Critères d’analyses"
        headerRight={
          <div className="hidden items-center gap-2 sm:flex">
            <Badge variant="success" className="tabular-nums">
              Coeff. ×{draft.weight}
            </Badge>
            <Badge variant="outline" className="tabular-nums">
              Part : {draftSharePct}%
            </Badge>
          </div>
        }
        bodyClassName="p-6"
        footer={
          <div className="flex items-center justify-between gap-3">
            <Button type="button" variant="ghost" onClick={closeModal} disabled={isSavingCriterion}>
              Annuler
            </Button>
            <Button type="button" onClick={handleSaveCriterion} disabled={isSavingCriterion || !draft.label.trim()}>
              <Save className="h-4 w-4" aria-hidden="true" />
              Enregistrer
            </Button>
          </div>
        }
      >
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Left Column: Criterion Parameters */}
          <div className="liquid-glass space-y-4 rounded-2xl p-5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Paramètres du critère d’évaluation
            </h3>

            <div className="space-y-1.5">
              <label htmlFor="crit-label" className="text-xs font-semibold text-slate-300">
                Libellé du critère
              </label>
              <input
                id="crit-label"
                type="text"
                value={draft.label}
                onChange={(e) => setDraft({ ...draft, label: e.target.value })}
                placeholder="Ex. Prix Final, Délai Livraison, Garantie…"
                className="liquid-input min-h-[40px] w-full rounded-xl px-3.5 text-sm placeholder:text-slate-400"
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="crit-type" className="text-xs font-semibold text-slate-300">
                  Type de mesure
                </label>
                <select
                  id="crit-type"
                  value={draft.type}
                  onChange={(e) => setDraft({ ...draft, type: e.target.value as ComparisonCriteria['type'] })}
                  className="liquid-input min-h-[40px] w-full cursor-pointer rounded-xl px-3 text-sm"
                >
                  <option value="numeric">Numérique</option>
                  <option value="boolean">Oui / Non</option>
                  <option value="text">Texte qualitatif</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="crit-weight" className="text-xs font-semibold text-slate-300">
                  Coefficient de pondération
                </label>
                <select
                  id="crit-weight"
                  value={draft.weight}
                  onChange={(e) => setDraft({ ...draft, weight: parseInt(e.target.value, 10) })}
                  className="liquid-input min-h-[40px] w-full cursor-pointer rounded-xl px-3 text-sm font-semibold text-emerald-600"
                >
                  <option value={5}>×5 — Critique</option>
                  <option value={4}>×4 — Important</option>
                  <option value={3}>×3 — Moyen</option>
                  <option value={2}>×2 — Faible</option>
                  <option value={1}>×1 — Mineur</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="crit-direction" className="text-xs font-semibold text-slate-300">
                  Sens de la performance
                </label>
                <select
                  id="crit-direction"
                  value={draft.betterDirection || 'lower'}
                  disabled={draft.type !== 'numeric'}
                  onChange={(e) => setDraft({ ...draft, betterDirection: e.target.value as 'higher' | 'lower' })}
                  className="liquid-input min-h-[40px] w-full cursor-pointer rounded-xl px-3 text-sm disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <option value="lower">Plus bas = meilleur (ex. Prix, Délai)</option>
                  <option value="higher">Plus haut = meilleur (ex. Qualité, Garantie)</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="crit-unit" className="text-xs font-semibold text-slate-300">
                  Unité d’affichage
                </label>
                <input
                  id="crit-unit"
                  type="text"
                  value={draft.unit || ''}
                  onChange={(e) => setDraft({ ...draft, unit: e.target.value })}
                  placeholder="DZD, Jours, /10, Mois…"
                  className="liquid-input min-h-[40px] w-full rounded-xl px-3.5 text-sm placeholder:text-slate-400"
                />
              </div>
            </div>
          </div>

          {/* Right Column: Scoring Weight Simulation */}
          <div className="liquid-glass space-y-4 rounded-2xl p-5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Simulation d’impact dans la grille globale
            </h3>

            <div className="grid grid-cols-2 gap-3">
              <div className="liquid-surface rounded-xl p-4 text-center">
                <p className="text-[11px] text-slate-400">Poids relatif projeté</p>
                <p className="mt-1 text-2xl font-bold text-emerald-600 tabular-nums">{draftSharePct}%</p>
              </div>
              <div className="liquid-surface rounded-xl p-4 text-center">
                <p className="text-[11px] text-slate-400">Poids total grille</p>
                <p className="mt-1 text-2xl font-bold text-blue-600 tabular-nums">×{previewWeightTotal}</p>
              </div>
            </div>

            <div className="liquid-surface space-y-2 rounded-xl p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Répartition complète des critères
              </p>
              <div className="space-y-2">
                {[
                  ...criteria.filter((c) => c.id !== draft.id),
                  { ...draft, label: draft.label.trim() || 'Critère en cours' }
                ].map((c) => {
                  const share = previewWeightTotal > 0 ? Math.round((c.weight / previewWeightTotal) * 100) : 0;
                  const isCurrent = c.id === draft.id;
                  return (
                    <div key={c.id} className="flex items-center justify-between gap-2 text-xs">
                      <span className={`truncate ${isCurrent ? 'font-semibold text-emerald-700' : 'text-slate-300'}`}>
                        {c.label} {isCurrent ? '(actuel)' : ''}
                      </span>
                      <span className="shrink-0 font-mono text-[11px] text-slate-400 tabular-nums">
                        ×{c.weight} ({share}%)
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        isOpen={!!criterionToDelete}
        onClose={() => setCriterionToDelete(null)}
        onConfirm={handleConfirmDelete}
        title={criterionToDelete ? `Supprimer le critère « ${criterionToDelete.label} » ?` : 'Supprimer ce critère ?'}
        description="Ce critère sera retiré des nouvelles grilles d’évaluation et les poids relatifs seront recalculés. L’action est journalisée."
        variant="destructive"
        requireCheckboxLabel="Je confirme la suppression définitive de ce critère d’analyse."
        confirmLabel="Supprimer définitivement"
      />

      <ConfirmDialog
        isOpen={confirmResetOpen}
        onClose={() => setConfirmResetOpen(false)}
        onConfirm={handleConfirmReset}
        title="Rétablir les critères d’analyse standards ?"
        description="Votre liste actuelle de critères sera remplacée par le jeu par défaut (Prix, Délai, Qualité) et enregistrée immédiatement."
        variant="warning"
        requireCheckboxLabel="Je confirme le rétablissement des standards par défaut."
        confirmLabel="Rétablir les standards"
      />
    </div>
  );
}
