import React, { useState } from 'react';
import { useStore } from '../../store/useStore';
import { Plus, Trash2, Save, BarChart3, Info, Scale, Target, Ruler, RotateCcw } from 'lucide-react';
import { ComparisonCriteria } from '../../types';
import { Card, CardContent } from '../ui/card';
import { Button } from '../ui/button';
import { ConfirmDialog } from '../ui/ConfirmDialog';

const DEFAULT_STANDARD_CRITERIA: ComparisonCriteria[] = [
  { id: 'c1', label: 'Prix Final', weight: 5, type: 'numeric', unit: 'DZD', betterDirection: 'lower' },
  { id: 'c2', label: 'Délai Livraison', weight: 4, type: 'numeric', unit: 'Jours', betterDirection: 'lower' },
  { id: 'c3', label: 'Qualité Technique', weight: 4, type: 'numeric', unit: '/10', betterDirection: 'higher' }
];

export function AnalysisSettingsComponent() {
  const { analysisSettings, updateAnalysisSettings, showToast } = useStore();
  const [criteria, setCriteria] = useState<ComparisonCriteria[]>(analysisSettings.defaultCriteria);
  const [defaultCompareWindow, setDefaultCompareWindow] = useState<'7d' | '30d' | '90d'>(
    analysisSettings.defaultCompareWindow || '30d'
  );
  const [autoRecommendThreshold, setAutoRecommendThreshold] = useState<number>(
    analysisSettings.autoRecommendThreshold ?? 70
  );
  const [isSaving, setIsSaving] = useState(false);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);

  const handleSave = async () => {
    setIsSaving(true);
    await updateAnalysisSettings({
      defaultCriteria: criteria,
      defaultCompareWindow,
      autoRecommendThreshold
    });
    setIsSaving(false);
    showToast({ message: 'Standards analytiques et critères de scoring enregistrés', type: 'success' });
  };

  const addCriteria = () => {
    const newCrit: ComparisonCriteria = {
      id: `c_${Date.now()}`,
      label: 'Nouveau critère',
      weight: 3,
      type: 'numeric',
      unit: 'DZD',
      betterDirection: 'lower'
    };
    setCriteria([...criteria, newCrit]);
  };

  const removeCriteria = (id: string) => {
    setCriteria(criteria.filter((c) => c.id !== id));
  };

  const updateCriteria = (id: string, updates: Partial<ComparisonCriteria>) => {
    setCriteria(criteria.map((c) => (c.id === id ? { ...c, ...updates } : c)));
  };

  const totalWeight = criteria.reduce((acc, c) => acc + c.weight, 0);

  return (
    <div className="space-y-6">
      <Card>
        <CardContent className="flex flex-col justify-between gap-4 p-6 md:flex-row md:items-center">
          <div className="flex items-center gap-3.5">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-500/12 text-blue-600 dark:text-blue-400">
              <BarChart3 className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h3 className="text-lg font-semibold text-slate-50">Standardisation des analyses</h3>
              <p className="text-xs text-slate-400">
                Critères pondérés, fenêtre comparative N vs N-1 par défaut et seuil de recommandation
              </p>
            </div>
          </div>

          <div className="liquid-surface flex items-center gap-5 rounded-xl px-5 py-2.5">
            <div className="text-center">
              <p className="text-[11px] font-medium text-slate-400">Critères</p>
              <p className="text-lg font-bold text-blue-600 tabular-nums dark:text-blue-400">{criteria.length}</p>
            </div>
            <div className="h-7 w-px bg-[var(--surface-hairline)]" />
            <div className="text-center">
              <p className="text-[11px] font-medium text-slate-400">Poids total</p>
              <p className="text-lg font-bold text-emerald-600 tabular-nums dark:text-emerald-400">×{totalWeight}</p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Default Analytics Exploration Parameters */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Card>
          <CardContent className="flex items-center justify-between gap-4 p-4">
            <div>
              <p className="text-sm font-semibold text-slate-50">Fenêtre comparative N vs N-1</p>
              <p className="text-xs text-slate-400">Période sélectionnée par défaut dans le module Analyses</p>
            </div>
            <select
              aria-label="Fenêtre comparative par défaut"
              value={defaultCompareWindow}
              onChange={(e) => setDefaultCompareWindow(e.target.value as '7d' | '30d' | '90d')}
              className="liquid-input h-10 w-32 cursor-pointer rounded-xl px-3 text-xs font-semibold"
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
                aria-label="Seuil de recommandation en pourcentage"
                value={autoRecommendThreshold}
                onChange={(e) =>
                  setAutoRecommendThreshold(Math.max(10, Math.min(100, parseInt(e.target.value, 10) || 70)))
                }
                className="liquid-input h-10 w-20 rounded-xl px-2.5 text-right text-sm font-semibold text-emerald-500 tabular-nums"
              />
              <span className="text-xs text-slate-400">%</span>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Weighted Criteria Table */}
      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse">
            <thead>
              <tr className="border-b border-[var(--surface-hairline)] bg-[var(--surface-subtle)]">
                <th className="px-4 py-3.5 text-left">
                  <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
                    <Target className="h-3.5 w-3.5" aria-hidden="true" /> Libellé
                  </span>
                </th>
                <th className="w-36 px-4 py-3.5 text-left text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Type
                </th>
                <th className="w-40 px-4 py-3.5 text-left">
                  <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
                    <Scale className="h-3.5 w-3.5" aria-hidden="true" /> Coefficient
                  </span>
                </th>
                <th className="w-48 px-4 py-3.5 text-left">
                  <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
                    <BarChart3 className="h-3.5 w-3.5" aria-hidden="true" /> Performance
                  </span>
                </th>
                <th className="w-32 px-4 py-3.5 text-left">
                  <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
                    <Ruler className="h-3.5 w-3.5" aria-hidden="true" /> Unité
                  </span>
                </th>
                <th className="w-16 px-4 py-3.5 text-right text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Action
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--surface-hairline)]">
              {criteria.map((crit) => (
                <tr key={crit.id} className="group transition-colors hover:bg-[var(--surface-subtle)]">
                  <td className="px-4 py-3">
                    <input
                      value={crit.label}
                      onChange={(e) => updateCriteria(crit.id, { label: e.target.value })}
                      className="liquid-input min-h-[38px] w-full rounded-xl px-3 text-sm font-medium placeholder:text-slate-400"
                      placeholder="Ex. Prix unitaire, délai…"
                    />
                  </td>
                  <td className="px-4 py-3">
                    <select
                      value={crit.type}
                      title="Type de valeur du critère"
                      onChange={(e) => updateCriteria(crit.id, { type: e.target.value as ComparisonCriteria['type'] })}
                      className="liquid-input min-h-[38px] w-full cursor-pointer rounded-xl px-2.5 text-xs font-medium"
                    >
                      <option value="numeric">Numérique</option>
                      <option value="boolean">Oui / Non</option>
                      <option value="text">Texte</option>
                    </select>
                  </td>
                  <td className="px-4 py-3">
                    <select
                      value={crit.weight}
                      title="Importance relative de ce critère"
                      onChange={(e) => updateCriteria(crit.id, { weight: parseInt(e.target.value, 10) })}
                      className="liquid-input min-h-[38px] w-full cursor-pointer rounded-xl px-3 text-xs font-semibold text-emerald-600 dark:text-emerald-400"
                    >
                      <option value={5}>×5 (Critique)</option>
                      <option value={4}>×4 (Important)</option>
                      <option value={3}>×3 (Moyen)</option>
                      <option value={2}>×2 (Faible)</option>
                      <option value={1}>×1 (Mineur)</option>
                    </select>
                  </td>
                  <td className="px-4 py-3">
                    <select
                      value={crit.betterDirection || 'lower'}
                      title="Sens de la performance attendue"
                      disabled={crit.type !== 'numeric'}
                      onChange={(e) => updateCriteria(crit.id, { betterDirection: e.target.value as 'higher' | 'lower' })}
                      className={`liquid-input min-h-[38px] w-full cursor-pointer rounded-xl px-3 text-xs font-semibold disabled:opacity-45 ${
                        crit.betterDirection === 'lower'
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-blue-600 dark:text-blue-400'
                      }`}
                    >
                      <option value="lower">Plus bas = meilleur</option>
                      <option value="higher">Plus haut = meilleur</option>
                    </select>
                  </td>
                  <td className="px-4 py-3">
                    <input
                      value={crit.unit || ''}
                      onChange={(e) => updateCriteria(crit.id, { unit: e.target.value })}
                      className="liquid-input min-h-[38px] w-full rounded-xl px-3 text-xs font-medium uppercase placeholder:text-slate-400"
                      placeholder="DZD, j…"
                    />
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => removeCriteria(crit.id)}
                      aria-label={`Supprimer le critère ${crit.label}`}
                      title="Supprimer ce critère"
                      className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl text-slate-400 transition-colors hover:bg-red-500/10 hover:text-red-500"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--surface-hairline)] bg-[var(--surface-subtle)] p-4">
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="outline" size="sm" onClick={addCriteria}>
              <Plus className="h-4 w-4 text-blue-500" aria-hidden="true" /> Ajouter un critère
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={() => setConfirmResetOpen(true)}>
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" /> Standards par défaut
            </Button>
          </div>
          <Button type="button" onClick={handleSave} disabled={isSaving}>
            <Save className="h-4 w-4" aria-hidden="true" /> {isSaving ? 'Enregistrement…' : 'Valider les standards'}
          </Button>
        </div>
      </Card>

      <div className="flex items-start gap-3.5 rounded-2xl border border-blue-500/25 bg-blue-500/[0.06] p-5">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-500/15 text-blue-600 dark:text-blue-400">
          <Info className="h-5 w-5" aria-hidden="true" />
        </div>
        <div>
          <h4 className="text-xs font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
            Impact sur le scoring
          </h4>
          <p className="mt-1 max-w-3xl text-xs leading-relaxed text-slate-300">
            Un coefficient ×5 pèse cinq fois plus qu’un coefficient ×1 dans la note globale. Les modifications s’appliquent
            automatiquement aux nouvelles matrices de comparaison créées par les équipes.
          </p>
        </div>
      </div>

      <ConfirmDialog
        isOpen={confirmResetOpen}
        onClose={() => setConfirmResetOpen(false)}
        onConfirm={() => {
          setCriteria(DEFAULT_STANDARD_CRITERIA);
          setDefaultCompareWindow('30d');
          setAutoRecommendThreshold(70);
          showToast({ message: 'Critères standards restaurés (pensez à enregistrer)', type: 'info' });
        }}
        title="Rétablir les critères d’analyse standards ?"
        description="Votre liste actuelle de critères sera remplacée par le jeu par défaut (Prix, Délai, Qualité)."
        variant="warning"
        confirmLabel="Rétablir les standards"
      />
    </div>
  );
}
