import React, { useMemo, useState } from 'react';
import { useStore } from '../../store/useStore';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../ui/card';
import { Button } from '../ui/button';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { Building2, Save, RefreshCw, Scale, Clock, AlertTriangle, RotateCcw } from 'lucide-react';
import { GlobalRules } from '../../types';

export const CompanySettings: React.FC = () => {
  const {
    companyInfo,
    globalRules,
    updateCompanyInfo,
    updateGlobalRules,
    resetAllTours,
    resetTasksFilters,
    resetKanbanFilters,
    showToast
  } = useStore();

  const [localInfo, setLocalInfo] = useState(companyInfo);
  const [localRules, setLocalRules] = useState<GlobalRules>(globalRules);
  const [isSaving, setIsSaving] = useState(false);
  const [isResetDialogOpen, setIsResetDialogOpen] = useState(false);

  const isDirty = useMemo(
    () => JSON.stringify(localInfo) !== JSON.stringify(companyInfo) || JSON.stringify(localRules) !== JSON.stringify(globalRules),
    [localInfo, companyInfo, localRules, globalRules]
  );

  const handleSave = async () => {
    setIsSaving(true);
    await updateCompanyInfo(localInfo);
    await updateGlobalRules(localRules);
    setIsSaving(false);
    showToast({ message: 'Paramètres généraux et règles SLA enregistrés', type: 'success' });
  };

  const handleDiscard = () => {
    setLocalInfo(companyInfo);
    setLocalRules(globalRules);
    showToast({ message: 'Modifications annulées', type: 'info' });
  };

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/12 text-emerald-600 dark:text-emerald-400">
              <Building2 className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <CardTitle className="text-lg">Informations entreprise</CardTitle>
              <CardDescription>Identité affichée dans la navigation, le fil d’Ariane et les exports PDF</CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="company-name" className="text-xs font-semibold text-slate-300">
              Nom de l’organisation
            </label>
            <input
              id="company-name"
              placeholder="Entrez le nom de l'entreprise…"
              type="text"
              value={localInfo.name}
              onChange={(e) => setLocalInfo({ ...localInfo, name: e.target.value })}
              className="liquid-input min-h-[42px] w-full rounded-xl px-3.5 text-sm placeholder:text-slate-400"
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="company-sector" className="text-xs font-semibold text-slate-300">
              Secteur d’activité
            </label>
            <input
              id="company-sector"
              placeholder="Ex. Industrie matériaux de construction…"
              type="text"
              value={localInfo.sector}
              onChange={(e) => setLocalInfo({ ...localInfo, sector: e.target.value })}
              className="liquid-input min-h-[42px] w-full rounded-xl px-3.5 text-sm placeholder:text-slate-400"
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/12 text-amber-500">
              <Scale className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <CardTitle className="text-lg">Règles métier & seuils SLA</CardTitle>
              <CardDescription>Détermine automatiquement les alertes critiques et les validations requises</CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-amber-500/25 bg-amber-500/[0.06] p-4">
            <div>
              <h4 className="text-sm font-semibold text-slate-50">Seuil de validation Direction</h4>
              <p className="mt-0.5 text-xs text-slate-400">
                Montant au-delà duquel une approbation Direction devient obligatoire
              </p>
            </div>
            <div className="flex items-center gap-2">
              <input
                title="Seuil de validation en DZD"
                type="number"
                value={localRules.validationThresholdDZD}
                onChange={(e) =>
                  setLocalRules({ ...localRules, validationThresholdDZD: parseInt(e.target.value, 10) || 0 })
                }
                className="liquid-input min-h-[40px] w-36 rounded-xl px-3 text-right text-sm font-semibold text-amber-600 tabular-nums dark:text-amber-400"
              />
              <span className="text-xs font-semibold text-slate-400">DZD</span>
            </div>
          </div>

          <div className="space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
              <Clock className="h-3.5 w-3.5 text-emerald-500" aria-hidden="true" /> Délais SLA par unité opérationnelle
            </div>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {Object.entries(localRules.slaMatrix || {}).map(([unit, hours]) => (
                <div key={unit} className="liquid-surface flex items-center justify-between rounded-xl px-4 py-3">
                  <span className="text-xs font-medium text-slate-200">{unit}</span>
                  <div className="flex items-center gap-2">
                    <input
                      title={`Heures SLA pour ${unit}`}
                      type="number"
                      value={hours}
                      onChange={(e) =>
                        setLocalRules({
                          ...localRules,
                          slaMatrix: { ...localRules.slaMatrix, [unit]: parseInt(e.target.value, 10) || 0 }
                        })
                      }
                      className="liquid-input h-9 w-20 rounded-lg px-2.5 text-right text-xs font-semibold tabular-nums"
                    />
                    <span className="text-xs text-slate-400">h</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[var(--surface-hairline)] pt-5">
            <div>
              <h4 className="text-sm font-semibold text-slate-50">SLA mode urgence</h4>
              <p className="mt-0.5 text-xs text-slate-400">Délai cible par étape lorsque la priorité est Urgente</p>
            </div>
            <div className="flex items-center gap-2">
              <input
                title="SLA Mode Urgence (heures)"
                type="number"
                value={localRules.urgentModeSlaHours}
                onChange={(e) =>
                  setLocalRules({ ...localRules, urgentModeSlaHours: parseInt(e.target.value, 10) || 0 })
                }
                className="liquid-input h-10 w-20 rounded-xl px-3 text-right text-sm font-semibold text-red-500 tabular-nums"
              />
              <span className="text-xs font-medium text-slate-400">heures</span>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Isolated Danger Zone */}
      <Card className="border-red-500/30 bg-red-500/[0.03]">
        <CardHeader>
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-red-500/12 text-red-500">
              <AlertTriangle className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <CardTitle className="text-base text-red-600 dark:text-red-400">Zone de danger</CardTitle>
              <CardDescription>Actions sensibles nécessitant une confirmation explicite</CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-red-500/20 bg-[var(--surface-glass)] p-4">
            <div>
              <p className="text-sm font-semibold text-slate-50">Réinitialiser l’environnement d’interface local</p>
              <p className="mt-0.5 text-xs text-slate-400">
                Efface les filtres mémorisés et réactive les visites guidées de 1re visite (sans toucher aux données métier).
              </p>
            </div>
            <Button type="button" variant="destructive" size="sm" onClick={() => setIsResetDialogOpen(true)}>
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Réinitialiser
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Floating Unsaved Changes Save Bar */}
      {isDirty && (
        <div
          role="region"
          aria-label="Modifications non enregistrées"
          className="liquid-glass-strong fixed bottom-6 left-1/2 z-40 flex -translate-x-1/2 items-center gap-3 rounded-2xl border border-emerald-500/35 px-5 py-3 animate-in fade-in slide-in-from-bottom-4 duration-200"
        >
          <span className="text-xs font-semibold text-slate-100">Modifications non enregistrées</span>
          <div className="flex items-center gap-2">
            <Button type="button" variant="ghost" size="sm" onClick={handleDiscard} disabled={isSaving}>
              Annuler
            </Button>
            <Button type="button" size="sm" onClick={handleSave} disabled={isSaving}>
              {isSaving ? (
                <RefreshCw className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Save className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              Enregistrer
            </Button>
          </div>
        </div>
      )}

      <ConfirmDialog
        isOpen={isResetDialogOpen}
        onClose={() => setIsResetDialogOpen(false)}
        onConfirm={() => {
          resetTasksFilters();
          resetKanbanFilters();
          resetAllTours();
          showToast({ message: 'Préférences locales et visites guidées réinitialisées', type: 'info' });
        }}
        title="Réinitialiser l’interface locale ?"
        description="Tous les filtres mémorisés et l'état des visites guidées seront remis à zéro. Vos opérations, utilisateurs et réglages serveur restent intacts."
        variant="destructive"
        confirmLabel="Confirmer la réinitialisation"
      />
    </div>
  );
};
