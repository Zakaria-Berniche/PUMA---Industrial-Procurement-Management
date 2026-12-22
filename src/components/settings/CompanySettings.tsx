import React, { useMemo, useState } from 'react';
import { useStore } from '../../store/useStore';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../ui/card';
import { Button } from '../ui/button';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import {
  Building2,
  Save,
  RefreshCw,
  Scale,
  Clock,
  AlertTriangle,
  RotateCcw,
  Plus,
  X,
  SlidersHorizontal,
  Upload,
  CalendarClock
} from 'lucide-react';
import { GlobalRules } from '../../types';
import { normalizeDescription, normalizeShortText } from '../../lib/textNormalization';
import { LOGO_ALLOWED_TYPES, MAX_IMAGE_UPLOAD_MB, prepareImageDataUrl } from '../../lib/imageUpload';

const DEFAULT_DEPARTMENTS = [
  'Achat',
  'COMEX',
  'Production',
  'Maintenance',
  'Logistique',
  'Qualité',
  'HSE',
  'Commercial',
  'Direction',
  'Comptabilité / Finance',
  'IT / DSI'
];

export const CompanySettings: React.FC = () => {
  const {
    companyInfo,
    globalRules,
    inputGovernance,
    updateCompanyInfo,
    updateGlobalRules,
    resetAllTours,
    resetTasksFilters,
    resetKanbanFilters,
    showToast
  } = useStore();

  const normalizedInitialRules = useMemo<GlobalRules>(
    () => ({
      ...globalRules,
      slaMatrix: {
        Analyse: 24,
        Consultation: 48,
        Validation: 24,
        Négociation: 48,
        Contrôle: 24,
        Administratif: 24,
        Logistique: 72,
        Finance: 24,
        Autre: 24,
        ...(globalRules.slaMatrix || {})
      },
      defaultCurrency: globalRules.defaultCurrency || 'DZD',
      departments: globalRules.departments?.length ? globalRules.departments : DEFAULT_DEPARTMENTS,
      undoDurationSec: globalRules.undoDurationSec ?? 6.5,
      slaHealthyThresholdPct: globalRules.slaHealthyThresholdPct ?? 80,
      riskWarningThreshold: globalRules.riskWarningThreshold ?? 40,
      riskCriticalThreshold: globalRules.riskCriticalThreshold ?? 70,
      workdayStartHour: globalRules.workdayStartHour ?? 8,
      workdayEndHour: globalRules.workdayEndHour ?? 19,
      autoEscalateOverdue: globalRules.autoEscalateOverdue ?? true,
      requireBlockingComment: globalRules.requireBlockingComment ?? true
    }),
    [globalRules]
  );

  const [localInfo, setLocalInfo] = useState(companyInfo);
  const [localRules, setLocalRules] = useState<GlobalRules>(normalizedInitialRules);
  const [newDept, setNewDept] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [isResetDialogOpen, setIsResetDialogOpen] = useState(false);

  const isDirty = useMemo(
    () =>
      JSON.stringify(localInfo) !== JSON.stringify(companyInfo) ||
      JSON.stringify(localRules) !== JSON.stringify(normalizedInitialRules),
    [localInfo, companyInfo, localRules, normalizedInitialRules]
  );

  const handleSave = async () => {
    setIsSaving(true);
    const companyResult = await updateCompanyInfo(localInfo);
    if (!companyResult.ok) {
      setIsSaving(false);
      showToast({
        message: companyResult.error || "Impossible d'enregistrer l'identité de l'organisation",
        type: 'error'
      });
      return;
    }
    await updateGlobalRules(localRules);
    setIsSaving(false);
    showToast({ message: 'Paramètres généraux, règles SLA et gouvernance enregistrés', type: 'success' });
  };

  const handleDiscard = () => {
    setLocalInfo(companyInfo);
    setLocalRules(normalizedInitialRules);
    showToast({ message: 'Modifications annulées', type: 'info' });
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const prepared = await prepareImageDataUrl(file, {
      allowedTypes: LOGO_ALLOWED_TYPES,
      maxDimension: 1024,
      quality: 0.92,
      invalidTypeMessage: 'Format non supporté. Utilisez PNG, JPG, WebP ou SVG.',
      tooLargeMessage: `Le logo ne doit pas dépasser ${MAX_IMAGE_UPLOAD_MB} Mo (PNG, JPG, WebP ou SVG).`
    });

    if (!prepared.ok || !prepared.dataUrl) {
      showToast({ message: prepared.error || 'Impossible de charger le logo.', type: 'error' });
      return;
    }

    setLocalInfo((prev) => ({ ...prev, logo: prepared.dataUrl! }));
  };

  const addDepartment = () => {
    const trimmed = normalizeShortText(newDept, inputGovernance, { stripTrailingPeriod: true }).value;
    if (!trimmed) return;
    const current = localRules.departments || [];
    if (current.some((d) => d.toLowerCase() === trimmed.toLowerCase())) return;
    setLocalRules({ ...localRules, departments: [...current, trimmed] });
    setNewDept('');
  };

  const removeDepartment = (dept: string) => {
    setLocalRules({
      ...localRules,
      departments: (localRules.departments || []).filter((d) => d !== dept)
    });
  };

  return (
    <div className="space-y-4">
      {/* Single Sticky Section Action Bar — zero duplicate save buttons */}
      <div className="liquid-glass-strong sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 rounded-2xl px-5 py-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h2 className="text-base font-semibold text-[var(--foreground)]">Général & Règles SLA</h2>
            {isDirty && (
              <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-700">
                Modifications non enregistrées
              </span>
            )}
          </div>
          <p className="text-xs text-slate-400">
            Identité organisationnelle, règles financières, matrice SLA par défaut et paramètres d’exploitation
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {isDirty && (
            <Button type="button" variant="ghost" size="sm" onClick={handleDiscard} disabled={isSaving}>
              Annuler
            </Button>
          )}
          <Button type="button" size="sm" onClick={handleSave} disabled={isSaving || !isDirty}>
            {isSaving ? (
              <RefreshCw className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Save className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            Enregistrer
          </Button>
        </div>
      </div>

      {/* Full-Width 2-Column Cockpit Grid */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {/* Left Column: Identity + Operations & Departments */}
        <div className="space-y-4">
          <Card>
            <CardHeader className="pb-4">
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/12 text-emerald-600">
                  <Building2 className="h-4.5 w-4.5" aria-hidden="true" />
                </div>
                <div>
                  <CardTitle className="text-base">Identité de l’organisation</CardTitle>
                  <CardDescription className="text-xs">
                    Nom, secteur et logo affichés dans la barre latérale, le fil d’Ariane et les PDF
                  </CardDescription>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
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
                    className="liquid-input min-h-[40px] w-full rounded-xl px-3.5 text-sm placeholder:text-slate-400"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="company-sector" className="text-xs font-semibold text-slate-300">
                    Secteur d’activité / slogan
                  </label>
                  <input
                    id="company-sector"
                    placeholder="Ex. Industrie matériaux de construction…"
                    type="text"
                    value={localInfo.sector}
                    onChange={(e) => setLocalInfo({ ...localInfo, sector: e.target.value })}
                    onBlur={(e) => {
                      const res = normalizeDescription(e.target.value, inputGovernance);
                      if (res.changed) setLocalInfo((prev) => ({ ...prev, sector: res.value }));
                    }}
                    className="liquid-input min-h-[40px] w-full rounded-xl px-3.5 text-sm placeholder:text-slate-400"
                  />
                </div>
              </div>

              <div className="liquid-surface flex flex-wrap items-center justify-between gap-4 rounded-2xl p-3.5">
                <div className="flex items-center gap-3">
                  {localInfo.logo ? (
                    <img
                      src={localInfo.logo}
                      alt={localInfo.name}
                      className="h-11 w-11 rounded-xl border border-[var(--surface-hairline)] bg-[var(--surface-glass)] object-contain p-1"
                    />
                  ) : (
                    <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-600 text-base font-bold text-white">
                      {(localInfo.name || 'P').charAt(0).toUpperCase()}
                    </div>
                  )}
                  <div>
                    <p className="text-sm font-semibold text-slate-50">Logo de la plateforme</p>
                    <p className="text-xs text-slate-400">PNG, JPG, WebP ou SVG ({MAX_IMAGE_UPLOAD_MB} Mo max) ou chemin relatif (/logo.png)</p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <label className="liquid-glass inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-xl px-3 text-xs font-medium text-slate-100 hover:bg-[var(--surface-subtle)]">
                    <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                    Importer
                    <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" onChange={handleLogoUpload} className="hidden" />
                  </label>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setLocalInfo({ ...localInfo, logo: '/logo.png' })}
                  >
                    Défaut
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-4">
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-500/12 text-blue-600">
                  <SlidersHorizontal className="h-4.5 w-4.5" aria-hidden="true" />
                </div>
                <div>
                  <CardTitle className="text-base">Exploitation, horaires & départements</CardTitle>
                  <CardDescription className="text-xs">
                    Plage calendrier, délai d’annulation Undo et services disponibles
                  </CardDescription>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="liquid-surface space-y-1.5 rounded-2xl p-3.5">
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-100">
                    <CalendarClock className="h-3.5 w-3.5 text-blue-500" aria-hidden="true" /> Plage horaire Calendrier
                  </div>
                  <p className="text-[11px] text-slate-400">Vues Jour et Semaine</p>
                  <div className="flex items-center gap-2 pt-1">
                    <input
                      type="number"
                      min={0}
                      max={22}
                      aria-label="Heure de début"
                      value={localRules.workdayStartHour ?? 8}
                      onChange={(e) =>
                        setLocalRules({ ...localRules, workdayStartHour: Math.max(0, Math.min(22, parseInt(e.target.value, 10) || 8)) })
                      }
                      className="liquid-input h-9 w-18 rounded-lg px-2 text-right text-xs font-semibold tabular-nums"
                    />
                    <span className="text-xs text-slate-400">h à</span>
                    <input
                      type="number"
                      min={1}
                      max={23}
                      aria-label="Heure de fin"
                      value={localRules.workdayEndHour ?? 19}
                      onChange={(e) =>
                        setLocalRules({ ...localRules, workdayEndHour: Math.max(1, Math.min(23, parseInt(e.target.value, 10) || 19)) })
                      }
                      className="liquid-input h-9 w-18 rounded-lg px-2 text-right text-xs font-semibold tabular-nums"
                    />
                    <span className="text-xs text-slate-400">h</span>
                  </div>
                </div>

                <div className="liquid-surface space-y-1.5 rounded-2xl p-3.5">
                  <div className="text-xs font-semibold text-slate-100">Délai d’annulation (Undo)</div>
                  <p className="text-[11px] text-slate-400">Durée du bouton Annuler (3–15 s)</p>
                  <div className="flex items-center gap-2 pt-1">
                    <input
                      type="number"
                      min={3}
                      max={15}
                      step={0.5}
                      aria-label="Durée Undo en secondes"
                      value={localRules.undoDurationSec ?? 6.5}
                      onChange={(e) =>
                        setLocalRules({
                          ...localRules,
                          undoDurationSec: Math.max(3, Math.min(15, parseFloat(e.target.value) || 6.5))
                        })
                      }
                      className="liquid-input h-9 w-24 rounded-lg px-2.5 text-right text-xs font-semibold tabular-nums"
                    />
                    <span className="text-xs text-slate-400">sec</span>
                  </div>
                </div>
              </div>

              <div className="divide-y divide-[var(--surface-hairline)] overflow-hidden rounded-2xl border border-[var(--surface-hairline)] bg-[var(--surface-subtle)]">
                <label className="flex cursor-pointer items-center justify-between gap-4 px-4 py-3">
                  <div>
                    <p className="text-sm font-medium text-slate-50">Escalade automatique en retard SLA</p>
                    <p className="text-xs text-slate-400">
                      Bascule automatiquement une opération active en statut En retard / Critique dès dépassement du SLA
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={localRules.autoEscalateOverdue ?? true}
                    onChange={(e) => setLocalRules({ ...localRules, autoEscalateOverdue: e.target.checked })}
                    className="h-4 w-4 shrink-0 accent-emerald-600"
                  />
                </label>
                <label className="flex cursor-pointer items-center justify-between gap-4 px-4 py-3">
                  <div>
                    <p className="text-sm font-medium text-slate-50">Exiger un motif lors d’un blocage</p>
                    <p className="text-xs text-slate-400">
                      Impose une justification documentée avant de passer une étape ou opération à Bloqué
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={localRules.requireBlockingComment ?? true}
                    onChange={(e) => setLocalRules({ ...localRules, requireBlockingComment: e.target.checked })}
                    className="h-4 w-4 shrink-0 accent-emerald-600"
                  />
                </label>
              </div>

              <div className="space-y-2.5">
                <div>
                  <p className="text-xs font-semibold text-slate-200">Départements & services de l’entreprise</p>
                  <p className="text-[11px] text-slate-400">
                    Liste utilisée lors de la création d’opérations et de la gestion des comptes
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {(localRules.departments || []).map((dept) => (
                    <span
                      key={dept}
                      className="inline-flex items-center gap-1.5 rounded-full border border-[var(--surface-hairline-strong)] bg-[var(--surface-subtle)] px-3 py-1 text-xs font-medium text-slate-100"
                    >
                      {dept}
                      <button
                        type="button"
                        onClick={() => removeDepartment(dept)}
                        aria-label={`Retirer le département ${dept}`}
                        className="cursor-pointer rounded-full text-slate-400 hover:text-red-500"
                      >
                        <X className="h-3 w-3" aria-hidden="true" />
                      </button>
                    </span>
                  ))}
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newDept}
                    onChange={(e) => setNewDept(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addDepartment();
                      }
                    }}
                    placeholder="Ajouter un département (ex. HSE, Commercial…)"
                    className="liquid-input h-9 flex-1 rounded-xl px-3 text-xs placeholder:text-slate-400"
                  />
                  <Button type="button" variant="outline" size="sm" onClick={addDepartment}>
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Ajouter
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Right Column: SLA Rules + Danger Zone */}
        <div className="space-y-4">
          <Card>
            <CardHeader className="pb-4">
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/12 text-amber-500">
                  <Scale className="h-4.5 w-4.5" aria-hidden="true" />
                </div>
                <div>
                  <CardTitle className="text-base">Règles métier, finance & seuils SLA</CardTitle>
                  <CardDescription className="text-xs">
                    Validations Direction, engagements de service par défaut et alertes de risque
                  </CardDescription>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="liquid-surface flex items-center justify-between gap-3 rounded-2xl p-3.5">
                  <div>
                    <h4 className="text-xs font-semibold text-slate-50">Devise par défaut</h4>
                    <p className="mt-0.5 text-[11px] text-slate-400">Devis & rapports COMEX</p>
                  </div>
                  <select
                    aria-label="Devise par défaut"
                    value={localRules.defaultCurrency || 'DZD'}
                    onChange={(e) =>
                      setLocalRules({ ...localRules, defaultCurrency: e.target.value as 'DZD' | 'EUR' | 'USD' })
                    }
                    className="liquid-input h-9 w-24 cursor-pointer rounded-xl px-2.5 text-xs font-semibold"
                  >
                    <option value="DZD">DZD</option>
                    <option value="EUR">EUR</option>
                    <option value="USD">USD</option>
                  </select>
                </div>

                <div className="liquid-surface flex items-center justify-between gap-3 rounded-2xl p-3.5">
                  <div>
                    <h4 className="text-xs font-semibold text-slate-50">SLA mode urgence</h4>
                    <p className="mt-0.5 text-[11px] text-slate-400">Priorité Urgente / étape</p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <input
                      title="SLA Mode Urgence (heures)"
                      type="number"
                      min={1}
                      value={localRules.urgentModeSlaHours}
                      onChange={(e) =>
                        setLocalRules({ ...localRules, urgentModeSlaHours: parseInt(e.target.value, 10) || 1 })
                      }
                      className="liquid-input h-9 w-18 rounded-xl px-2.5 text-right text-sm font-semibold text-red-500 tabular-nums"
                    />
                    <span className="text-xs text-slate-400">h</span>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-500/25 bg-amber-500/[0.06] p-3.5">
                <div>
                  <h4 className="text-xs font-semibold text-slate-50">Seuil de validation Direction</h4>
                  <p className="mt-0.5 text-[11px] text-slate-400">
                    Insère automatiquement une étape d’approbation Direction au-delà de ce montant
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    title="Seuil de validation"
                    type="number"
                    min={0}
                    value={localRules.validationThresholdDZD}
                    onChange={(e) =>
                      setLocalRules({ ...localRules, validationThresholdDZD: parseInt(e.target.value, 10) || 0 })
                    }
                    className="liquid-input h-9 w-36 rounded-xl px-3 text-right text-sm font-semibold text-amber-600 tabular-nums"
                  />
                  <span className="text-xs font-semibold text-slate-400">{localRules.defaultCurrency || 'DZD'}</span>
                </div>
              </div>

              <div className="space-y-2.5">
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                  <Clock className="h-3.5 w-3.5 text-emerald-500" aria-hidden="true" /> Délais SLA par type métier
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {Object.entries(localRules.slaMatrix || {}).map(([unit, hours]) => (
                    <div key={unit} className="liquid-surface flex items-center justify-between rounded-xl px-3.5 py-2.5">
                      <span className="text-xs font-medium text-slate-200">{unit}</span>
                      <div className="flex items-center gap-1.5">
                        <input
                          title={`Heures SLA pour ${unit}`}
                          type="number"
                          min={0}
                          value={hours}
                          onChange={(e) =>
                            setLocalRules({
                              ...localRules,
                              slaMatrix: { ...localRules.slaMatrix, [unit]: parseInt(e.target.value, 10) || 0 }
                            })
                          }
                          className="liquid-input h-8 w-20 rounded-lg px-2 text-right text-xs font-semibold tabular-nums"
                        />
                        <span className="text-xs text-slate-400">h</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-2.5 border-t border-[var(--surface-hairline)] pt-4">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Seuils d’alerte santé & risque (Smart Watcher)
                </p>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  <div className="liquid-surface rounded-xl p-3">
                    <label htmlFor="sla-green" className="block text-xs font-semibold text-emerald-600">
                      Objectif santé verte
                    </label>
                    <p className="mt-0.5 text-[10px] text-slate-400">KPI vert Dashboard</p>
                    <div className="mt-2 flex items-center gap-1.5">
                      <input
                        id="sla-green"
                        type="number"
                        min={10}
                        max={100}
                        value={localRules.slaHealthyThresholdPct ?? 80}
                        onChange={(e) =>
                          setLocalRules({ ...localRules, slaHealthyThresholdPct: parseInt(e.target.value, 10) || 80 })
                        }
                        className="liquid-input h-8 w-full rounded-lg px-2 text-right text-xs font-semibold tabular-nums"
                      />
                      <span className="text-xs text-slate-400">%</span>
                    </div>
                  </div>

                  <div className="liquid-surface rounded-xl p-3">
                    <label htmlFor="risk-warn" className="block text-xs font-semibold text-amber-500">
                      Seuil Attention
                    </label>
                    <p className="mt-0.5 text-[10px] text-slate-400">Score risque orange</p>
                    <div className="mt-2 flex items-center gap-1.5">
                      <input
                        id="risk-warn"
                        type="number"
                        min={5}
                        max={95}
                        value={localRules.riskWarningThreshold ?? 40}
                        onChange={(e) =>
                          setLocalRules({ ...localRules, riskWarningThreshold: parseInt(e.target.value, 10) || 40 })
                        }
                        className="liquid-input h-8 w-full rounded-lg px-2 text-right text-xs font-semibold tabular-nums"
                      />
                      <span className="text-xs text-slate-400">pts</span>
                    </div>
                  </div>

                  <div className="liquid-surface rounded-xl p-3">
                    <label htmlFor="risk-crit" className="block text-xs font-semibold text-red-500">
                      Seuil Critique
                    </label>
                    <p className="mt-0.5 text-[10px] text-slate-400">Score alerte rouge</p>
                    <div className="mt-2 flex items-center gap-1.5">
                      <input
                        id="risk-crit"
                        type="number"
                        min={10}
                        max={100}
                        value={localRules.riskCriticalThreshold ?? 70}
                        onChange={(e) =>
                          setLocalRules({ ...localRules, riskCriticalThreshold: parseInt(e.target.value, 10) || 70 })
                        }
                        className="liquid-input h-8 w-full rounded-lg px-2 text-right text-xs font-semibold tabular-nums"
                      />
                      <span className="text-xs text-slate-400">pts</span>
                    </div>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Isolated Danger Zone */}
          <Card className="border-red-500/30 bg-red-500/[0.03]">
            <CardHeader className="pb-3">
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-red-500/12 text-red-500">
                  <AlertTriangle className="h-4.5 w-4.5" aria-hidden="true" />
                </div>
                <div>
                  <CardTitle className="text-sm text-red-600">Zone de danger</CardTitle>
                  <CardDescription className="text-xs">Actions sensibles isolées nécessitant une confirmation explicite</CardDescription>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-500/20 bg-[var(--surface-glass)] p-3.5">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-slate-50">Réinitialiser l’environnement d’interface local</p>
                  <p className="mt-0.5 text-xs text-slate-400">
                    Efface les filtres mémorisés et réactive les visites guidées (sans toucher aux données métier).
                  </p>
                </div>
                <Button type="button" variant="destructive" size="sm" onClick={() => setIsResetDialogOpen(true)}>
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  Réinitialiser
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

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
        requireCheckboxLabel="Je confirme vouloir réinitialiser mes préférences locales d’interface."
        confirmLabel="Confirmer la réinitialisation"
      />
    </div>
  );
};
