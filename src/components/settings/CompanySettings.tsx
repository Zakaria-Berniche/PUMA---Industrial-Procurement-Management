import React, { useState } from 'react';
import { useStore } from '../../store/useStore';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../ui/card';
import { Button } from '../ui/button';
import { Building2, Save, RefreshCw, Scale, Clock } from 'lucide-react';
import { GlobalRules } from '../../types';

export const CompanySettings: React.FC = () => {
  const { companyInfo, globalRules, updateCompanyInfo, updateGlobalRules } = useStore();
  const [localInfo, setLocalInfo] = useState(companyInfo);
  const [localRules, setLocalRules] = useState<GlobalRules>(globalRules);
  const [isSaving, setIsSaving] = useState(false);

  const handleSave = async () => {
    setIsSaving(true);
    await updateCompanyInfo(localInfo);
    await updateGlobalRules(localRules);
    setIsSaving(false);
  };

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/12 text-emerald-600 dark:text-emerald-400">
              <Building2 className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <CardTitle className="text-lg">Informations entreprise</CardTitle>
              <CardDescription>Identité visuelle et informations générales de l’organisation</CardDescription>
            </div>
          </div>
          <Button type="button" onClick={handleSave} disabled={isSaving}>
            {isSaving ? <RefreshCw className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Save className="h-4 w-4" aria-hidden="true" />}
            Enregistrer
          </Button>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2">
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
              <CardTitle className="text-lg">Règles métier & seuils</CardTitle>
              <CardDescription>Configuration des limites financières et délais SLA industriels</CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-amber-500/25 bg-amber-500/[0.06] p-4">
            <div>
              <h4 className="text-sm font-semibold text-slate-50">Seuil de validation Direction</h4>
              <p className="mt-0.5 text-xs text-slate-400">
                Montant au-delà duquel une approbation de la Direction est requise
              </p>
            </div>
            <div className="flex items-center gap-2.5">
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
              <Clock className="h-3.5 w-3.5 text-emerald-500" aria-hidden="true" /> Matrice des délais (SLA) par unité
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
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
              <p className="mt-0.5 text-xs text-slate-400">Délai maximum par étape en mode accéléré</p>
            </div>
            <div className="flex items-center gap-2.5">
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
    </div>
  );
};
