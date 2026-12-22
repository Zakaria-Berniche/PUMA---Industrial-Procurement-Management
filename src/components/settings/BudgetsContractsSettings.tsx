import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Edit2,
  FileSignature,
  Plus,
  RefreshCw,
  Save,
  ShieldCheck,
  Trash2,
  Wallet
} from 'lucide-react';
import { useStore } from '../../store/useStore';
import { computeBudgetConsumption, computeContractConsumption } from '../../lib/businessLogic';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../ui/card';
import { Button } from '../ui/button';
import { Badge } from '../ui/badge';
import { Modal } from '../ui/Modal';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import type {
  BudgetCategory,
  BudgetEnvelope,
  BudgetMatchConfig,
  FrameworkContract,
  FrameworkContractStatus
} from '../../types';

const CONTRACT_STATUSES: FrameworkContractStatus[] = ['Actif', 'En renouvellement', 'Expiré', 'Résilié'];

export interface BudgetsContractsSettingsProps {
  canCreate?: boolean;
  canEdit?: boolean;
  canDelete?: boolean;
}

export function BudgetsContractsSettings({
  canCreate = true,
  canEdit = true,
  canDelete = true
}: BudgetsContractsSettingsProps) {
  const {
    budgetMatchConfig,
    budgets,
    frameworkContracts,
    suppliers,
    sites,
    objectives,
    globalRules,
    comexConfig,
    updateBudgetMatchConfig,
    addBudget,
    updateBudget,
    deleteBudget,
    addFrameworkContract,
    updateFrameworkContract,
    deleteFrameworkContract,
    showToast
  } = useStore();

  const [cfgDraft, setCfgDraft] = useState<BudgetMatchConfig>(() => ({ ...budgetMatchConfig }));
  const [isSavingCfg, setIsSavingCfg] = useState(false);

  // Budget XL Modal
  const [budgetModalOpen, setBudgetModalOpen] = useState(false);
  const [editingBudget, setEditingBudget] = useState<BudgetEnvelope | null>(null);
  const [budgetForm, setBudgetForm] = useState<BudgetEnvelope | null>(null);
  const [budgetToDelete, setBudgetToDelete] = useState<BudgetEnvelope | null>(null);

  // Contract XL Modal
  const [contractModalOpen, setContractModalOpen] = useState(false);
  const [editingContract, setEditingContract] = useState<FrameworkContract | null>(null);
  const [contractForm, setContractForm] = useState<FrameworkContract | null>(null);
  const [contractToDelete, setContractToDelete] = useState<FrameworkContract | null>(null);

  const isCfgDirty = useMemo(
    () => JSON.stringify(cfgDraft) !== JSON.stringify(budgetMatchConfig),
    [cfgDraft, budgetMatchConfig]
  );

  const activeSites = useMemo(() => (sites || []).filter((s) => !s.isArchived), [sites]);
  const siteMap = useMemo(() => new Map((sites || []).map((s) => [s.id, s.name])), [sites]);
  const supplierMap = useMemo(() => new Map((suppliers || []).map((s) => [s.id, s.name])), [suppliers]);
  const departments = globalRules?.departments?.length
    ? globalRules.departments
    : ['Achat', 'COMEX', 'Production', 'Maintenance', 'Logistique', 'Qualité', 'Direction', 'IT / DSI'];

  const handleSaveCfg = async () => {
    if (!canEdit) return;
    setIsSavingCfg(true);
    const res = await updateBudgetMatchConfig(cfgDraft);
    setIsSavingCfg(false);
    showToast({
      message: res.ok ? 'Règles Budgétaires, 3-Way Match et Retenues enregistrées' : res.error || 'Échec',
      type: res.ok ? 'success' : 'error'
    });
  };

  const openBudgetModal = (item?: BudgetEnvelope) => {
    if (item) {
      setEditingBudget(item);
      setBudgetForm({ ...item });
    } else {
      setEditingBudget(null);
      setBudgetForm({
        id: `bdg_${Date.now()}`,
        siteId: activeSites[0]?.id || '',
        department: departments[0] || 'Achat',
        fiscalYear: new Date().getFullYear(),
        category: 'OPEX',
        allocatedAmountDZD: 5_000_000,
        notes: '',
        updatedAt: new Date().toISOString()
      });
    }
    setBudgetModalOpen(true);
  };

  const saveBudget = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!budgetForm) return;
    const res = editingBudget ? await updateBudget(budgetForm) : await addBudget(budgetForm);
    showToast({
      message: res.ok ? 'Enveloppe budgétaire enregistrée' : res.error || 'Erreur budget',
      type: res.ok ? 'success' : 'error'
    });
    if (res.ok) setBudgetModalOpen(false);
  };

  const openContractModal = (item?: FrameworkContract) => {
    if (item) {
      setEditingContract(item);
      setContractForm({ ...item, siteIds: [...(item.siteIds || [])] });
    } else {
      setEditingContract(null);
      const today = new Date().toISOString().slice(0, 10);
      const nextYear = new Date(Date.now() + 365 * 86_400_000).toISOString().slice(0, 10);
      setContractForm({
        id: `ctr_${Date.now()}`,
        reference: `CC-${new Date().getFullYear()}-${String(Date.now()).slice(-3)}`,
        title: '',
        supplierId: suppliers[0]?.id || '',
        siteIds: [],
        startDate: today,
        endDate: nextYear,
        annualCeilingDZD: 10_000_000,
        manualConsumedDZD: 0,
        rfaPct: 0,
        currency: 'DZD',
        status: 'Actif',
        notes: '',
        updatedAt: new Date().toISOString()
      });
    }
    setContractModalOpen(true);
  };

  const saveContract = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!contractForm) return;
    const res = editingContract
      ? await updateFrameworkContract(contractForm)
      : await addFrameworkContract(contractForm);
    showToast({
      message: res.ok ? 'Contrat-cadre enregistré' : res.error || 'Erreur contrat-cadre',
      type: res.ok ? 'success' : 'error'
    });
    if (res.ok) setContractModalOpen(false);
  };

  return (
    <div className="space-y-4">
      {/* Sticky Action Bar */}
      <div className="liquid-glass-strong sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 rounded-2xl px-5 py-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h2 className="text-base font-semibold text-[var(--foreground)]">
              Budgets, Contrats-Cadres, 3-Way Match & Portail Demandes
            </h2>
            {isCfgDirty && (
              <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-700">
                Non enregistré
              </span>
            )}
          </div>
          <p className="text-xs text-slate-400">
            Configurez les contrôles d’enveloppe, tolérances 3-Way Match, retenues de garantie et portail terrain
          </p>
        </div>
        <div className="flex items-center gap-2">
          {isCfgDirty && canEdit && (
            <Button type="button" variant="ghost" size="sm" onClick={() => setCfgDraft({ ...budgetMatchConfig })}>
              Annuler
            </Button>
          )}
          {canEdit && (
            <Button type="button" size="sm" onClick={handleSaveCfg} disabled={isSavingCfg || !isCfgDirty}>
              {isSavingCfg ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
              Enregistrer règles
            </Button>
          )}
        </div>
      </div>

      {/* Configurable Controls Grid */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/12 text-emerald-600">
              <ShieldCheck className="h-4.5 w-4.5" />
            </div>
            <div>
              <CardTitle className="text-base">Règles de Contrôle Budgétaire, 3-Way Match & Retenues</CardTitle>
              <CardDescription className="text-xs">
                Tous les seuils de tolérance, blocages et paramètres par défaut sont modifiables à tout moment
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            <label className="liquid-surface flex cursor-pointer items-center justify-between rounded-xl p-3 text-xs font-medium text-[var(--foreground)]">
              <span>Contrôle budgétaire actif</span>
              <input
                type="checkbox"
                disabled={!canEdit}
                checked={cfgDraft.budgetControlEnabled}
                onChange={(e) => setCfgDraft({ ...cfgDraft, budgetControlEnabled: e.target.checked })}
                className="h-4 w-4 accent-emerald-600"
              />
            </label>
            <label className="liquid-surface flex cursor-pointer items-center justify-between rounded-xl p-3 text-xs font-medium text-[var(--foreground)]">
              <span>Bloquer création si dépassement</span>
              <input
                type="checkbox"
                disabled={!canEdit}
                checked={cfgDraft.budgetBlockOnExceed}
                onChange={(e) => setCfgDraft({ ...cfgDraft, budgetBlockOnExceed: e.target.checked })}
                className="h-4 w-4 accent-emerald-600"
              />
            </label>
            <label className="liquid-surface flex cursor-pointer items-center justify-between rounded-xl p-3 text-xs font-medium text-[var(--foreground)]">
              <span>Module 3-Way Match & Réceptions</span>
              <input
                type="checkbox"
                disabled={!canEdit}
                checked={cfgDraft.threeWayMatchEnabled}
                onChange={(e) => setCfgDraft({ ...cfgDraft, threeWayMatchEnabled: e.target.checked })}
                className="h-4 w-4 accent-emerald-600"
              />
            </label>
            <label className="liquid-surface flex cursor-pointer items-center justify-between rounded-xl p-3 text-xs font-medium text-[var(--foreground)]">
              <span>Bloquer paiement si litige lié</span>
              <input
                type="checkbox"
                disabled={!canEdit}
                checked={cfgDraft.autoBlockPaymentOnLitigation}
                onChange={(e) => setCfgDraft({ ...cfgDraft, autoBlockPaymentOnLitigation: e.target.checked })}
                className="h-4 w-4 accent-emerald-600"
              />
            </label>
            <label className="liquid-surface flex cursor-pointer items-center justify-between rounded-xl p-3 text-xs font-medium text-[var(--foreground)]">
              <span>Portail Demandes de Besoin</span>
              <input
                type="checkbox"
                disabled={!canEdit}
                checked={cfgDraft.needRequestsPortalEnabled}
                onChange={(e) => setCfgDraft({ ...cfgDraft, needRequestsPortalEnabled: e.target.checked })}
                className="h-4 w-4 accent-emerald-600"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs md:grid-cols-4">
            <div className="liquid-surface rounded-xl p-3">
              <span className="text-slate-400">Alerte budget (%)</span>
              <input
                type="number"
                min={30}
                max={100}
                disabled={!canEdit}
                value={cfgDraft.budgetWarningPct}
                onChange={(e) => setCfgDraft({ ...cfgDraft, budgetWarningPct: Number(e.target.value) || 85 })}
                className="liquid-input mt-1 h-8 w-full rounded-lg px-2 text-right font-semibold tabular-nums"
              />
            </div>
            <div className="liquid-surface rounded-xl p-3">
              <span className="text-slate-400">Écart prix max 3-Way (%)</span>
              <input
                type="number"
                step="0.5"
                min={0}
                max={100}
                disabled={!canEdit}
                value={cfgDraft.maxPriceVariancePct}
                onChange={(e) => setCfgDraft({ ...cfgDraft, maxPriceVariancePct: Number(e.target.value) || 0 })}
                className="liquid-input mt-1 h-8 w-full rounded-lg px-2 text-right font-semibold tabular-nums"
              />
            </div>
            <div className="liquid-surface rounded-xl p-3">
              <span className="text-slate-400">Retenue garantie défaut (%)</span>
              <input
                type="number"
                step="0.5"
                min={0}
                max={50}
                disabled={!canEdit}
                value={cfgDraft.retentionGuaranteeDefaultPct}
                onChange={(e) =>
                  setCfgDraft({ ...cfgDraft, retentionGuaranteeDefaultPct: Number(e.target.value) || 0 })
                }
                className="liquid-input mt-1 h-8 w-full rounded-lg px-2 text-right font-semibold tabular-nums"
              />
            </div>
            <div className="liquid-surface rounded-xl p-3">
              <span className="text-slate-400">Durée garantie (mois)</span>
              <input
                type="number"
                min={1}
                max={60}
                disabled={!canEdit}
                value={cfgDraft.retentionGuaranteeDefaultMonths}
                onChange={(e) =>
                  setCfgDraft({ ...cfgDraft, retentionGuaranteeDefaultMonths: Number(e.target.value) || 12 })
                }
                className="liquid-input mt-1 h-8 w-full rounded-lg px-2 text-right font-semibold tabular-nums"
              />
            </div>
            <div className="liquid-surface rounded-xl p-3">
              <span className="text-slate-400">Alerte renouvellement contrat (j)</span>
              <input
                type="number"
                min={1}
                max={365}
                disabled={!canEdit}
                value={cfgDraft.frameworkContractAlertDays}
                onChange={(e) =>
                  setCfgDraft({ ...cfgDraft, frameworkContractAlertDays: Number(e.target.value) || 45 })
                }
                className="liquid-input mt-1 h-8 w-full rounded-lg px-2 text-right font-semibold tabular-nums"
              />
            </div>
            <div className="liquid-surface rounded-xl p-3">
              <span className="text-slate-400">Alerte levée garantie (j)</span>
              <input
                type="number"
                min={1}
                max={180}
                disabled={!canEdit}
                value={cfgDraft.retentionAlertDaysBefore}
                onChange={(e) =>
                  setCfgDraft({ ...cfgDraft, retentionAlertDaysBefore: Number(e.target.value) || 30 })
                }
                className="liquid-input mt-1 h-8 w-full rounded-lg px-2 text-right font-semibold tabular-nums"
              />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Budgets & Framework Contracts CRUD */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {/* Enveloppes Budgétaires */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-2 pb-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-500/12 text-blue-600">
                <Wallet className="h-4.5 w-4.5" />
              </div>
              <div>
                <CardTitle className="text-base">Enveloppes Budgétaires ({budgets.length})</CardTitle>
                <CardDescription className="text-xs">Site × Département × OPEX/CAPEX</CardDescription>
              </div>
            </div>
            {canCreate && (
              <Button type="button" size="sm" onClick={() => openBudgetModal()}>
                <Plus className="h-3.5 w-3.5" /> Enveloppe
              </Button>
            )}
          </CardHeader>
          <CardContent className="space-y-2.5">
            {budgets.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[var(--surface-hairline-strong)] py-8 text-center text-xs text-slate-400">
                Aucune enveloppe budgétaire configurée.
              </div>
            ) : (
              budgets.map((env) => {
                const stats = computeBudgetConsumption(env, objectives, comexConfig);
                const over = stats.availableDZD < 0;
                const warn = !over && stats.utilizationPct >= cfgDraft.budgetWarningPct;
                return (
                  <div key={env.id} className="liquid-surface space-y-2 rounded-2xl p-3.5 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-semibold text-[var(--foreground)]">
                            {siteMap.get(env.siteId) || env.siteId}
                          </span>
                          <Badge variant={env.category === 'CAPEX' ? 'warning' : 'default'} className="text-[10px]">
                            {env.category}
                          </Badge>
                          <span className="text-[11px] text-slate-400">
                            {env.department} · {env.fiscalYear}
                          </span>
                        </div>
                        <p className="mt-1 text-[11px] text-slate-400 tabular-nums">
                          Alloué : {env.allocatedAmountDZD.toLocaleString('fr-FR')} DZD · Disponible :{' '}
                          <strong className={over ? 'text-red-600' : 'text-emerald-700'}>
                            {stats.availableDZD.toLocaleString('fr-FR')} DZD
                          </strong>
                        </p>
                      </div>
                      <div className="flex items-center gap-1">
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => openBudgetModal(env)}
                            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-slate-400 hover:bg-emerald-500/12 hover:text-emerald-600"
                          >
                            <Edit2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => setBudgetToDelete(env)}
                            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-slate-400 hover:bg-red-500/12 hover:text-red-500"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-subtle)]">
                      <div
                        className={`h-full rounded-full ${over ? 'bg-red-500' : warn ? 'bg-amber-500' : 'bg-emerald-500'}`}
                        style={{ width: `${Math.min(100, stats.utilizationPct)}%` }}
                      />
                    </div>
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>

        {/* Contrats-Cadres Annuels */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-2 pb-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/12 text-amber-600">
                <FileSignature className="h-4.5 w-4.5" />
              </div>
              <div>
                <CardTitle className="text-base">Contrats-Cadres ({frameworkContracts.length})</CardTitle>
                <CardDescription className="text-xs">Plafonds annuels, RFA et consommation cumulée</CardDescription>
              </div>
            </div>
            {canCreate && (
              <Button type="button" size="sm" onClick={() => openContractModal()}>
                <Plus className="h-3.5 w-3.5" /> Contrat-cadre
              </Button>
            )}
          </CardHeader>
          <CardContent className="space-y-2.5">
            {frameworkContracts.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[var(--surface-hairline-strong)] py-8 text-center text-xs text-slate-400">
                Aucun contrat-cadre annuel enregistré.
              </div>
            ) : (
              frameworkContracts.map((ctr) => {
                const stats = computeContractConsumption(ctr, objectives, comexConfig);
                const over = stats.remainingDZD < 0;
                return (
                  <div key={ctr.id} className="liquid-surface space-y-2 rounded-2xl p-3.5 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="rounded bg-[var(--surface-subtle)] px-1.5 py-0.5 font-mono text-[10px] font-bold">
                            {ctr.reference}
                          </span>
                          <span className="font-semibold text-[var(--foreground)]">{ctr.title}</span>
                          <Badge variant={ctr.status === 'Actif' ? 'success' : 'warning'} className="text-[10px]">
                            {ctr.status}
                          </Badge>
                        </div>
                        <p className="mt-1 text-[11px] text-slate-400">
                          {supplierMap.get(ctr.supplierId) || 'Fournisseur'} · Fin {ctr.endDate}
                          {ctr.rfaPct ? ` · RFA ${ctr.rfaPct}%` : ''}
                        </p>
                        <p className="text-[11px] text-slate-400 tabular-nums">
                          Consommé : {stats.consumedDZD.toLocaleString('fr-FR')} /{' '}
                          {ctr.annualCeilingDZD.toLocaleString('fr-FR')} DZD ({stats.utilizationPct}%)
                        </p>
                      </div>
                      <div className="flex items-center gap-1">
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => openContractModal(ctr)}
                            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-slate-400 hover:bg-emerald-500/12 hover:text-emerald-600"
                          >
                            <Edit2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => setContractToDelete(ctr)}
                            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-slate-400 hover:bg-red-500/12 hover:text-red-500"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-subtle)]">
                      <div
                        className={`h-full rounded-full ${over ? 'bg-red-500' : 'bg-emerald-500'}`}
                        style={{ width: `${Math.min(100, stats.utilizationPct)}%` }}
                      />
                    </div>
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>
      </div>

      {/* XL Modal — Budget */}
      <Modal
        isOpen={budgetModalOpen && Boolean(budgetForm)}
        onClose={() => setBudgetModalOpen(false)}
        title={editingBudget ? 'Modifier l’enveloppe budgétaire' : 'Nouvelle enveloppe budgétaire'}
        size="lg"
      >
        {budgetForm && (
          <form onSubmit={saveBudget} className="space-y-4 p-6">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-300">Site</label>
                <select
                  required
                  value={budgetForm.siteId}
                  onChange={(e) => setBudgetForm({ ...budgetForm, siteId: e.target.value })}
                  className="liquid-input h-10 w-full rounded-xl px-3 text-sm"
                >
                  {activeSites.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-300">Département</label>
                <select
                  required
                  value={budgetForm.department}
                  onChange={(e) => setBudgetForm({ ...budgetForm, department: e.target.value })}
                  className="liquid-input h-10 w-full rounded-xl px-3 text-sm"
                >
                  {departments.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-300">Année fiscale</label>
                <input
                  type="number"
                  required
                  min={2020}
                  max={2100}
                  value={budgetForm.fiscalYear}
                  onChange={(e) => setBudgetForm({ ...budgetForm, fiscalYear: Number(e.target.value) || 2026 })}
                  className="liquid-input h-10 w-full rounded-xl px-3 text-sm tabular-nums"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-300">Nature</label>
                <select
                  value={budgetForm.category}
                  onChange={(e) => setBudgetForm({ ...budgetForm, category: e.target.value as BudgetCategory })}
                  className="liquid-input h-10 w-full rounded-xl px-3 text-sm"
                >
                  <option value="OPEX">OPEX (Exploitation)</option>
                  <option value="CAPEX">CAPEX (Investissement)</option>
                </select>
              </div>
              <div className="space-y-1 sm:col-span-2">
                <label className="text-xs font-semibold text-slate-300">Montant alloué (DZD)</label>
                <input
                  type="number"
                  required
                  min={0}
                  value={budgetForm.allocatedAmountDZD}
                  onChange={(e) =>
                    setBudgetForm({ ...budgetForm, allocatedAmountDZD: Number(e.target.value) || 0 })
                  }
                  className="liquid-input h-10 w-full rounded-xl px-3 text-right text-sm font-semibold tabular-nums"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="ghost" onClick={() => setBudgetModalOpen(false)}>
                Annuler
              </Button>
              <Button type="submit">
                <CheckCircle2 className="h-4 w-4" /> Enregistrer
              </Button>
            </div>
          </form>
        )}
      </Modal>

      {/* XL Modal — Framework Contract */}
      <Modal
        isOpen={contractModalOpen && Boolean(contractForm)}
        onClose={() => setContractModalOpen(false)}
        title={editingContract ? `Contrat-cadre ${editingContract.reference}` : 'Nouveau contrat-cadre annuel'}
        size="lg"
      >
        {contractForm && (
          <form onSubmit={saveContract} className="space-y-4 p-6">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-300">Référence *</label>
                <input
                  type="text"
                  required
                  value={contractForm.reference}
                  onChange={(e) => setContractForm({ ...contractForm, reference: e.target.value })}
                  className="liquid-input h-10 w-full rounded-xl px-3 font-mono text-sm"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-300">Statut</label>
                <select
                  value={contractForm.status}
                  onChange={(e) =>
                    setContractForm({ ...contractForm, status: e.target.value as FrameworkContractStatus })
                  }
                  className="liquid-input h-10 w-full rounded-xl px-3 text-sm"
                >
                  {CONTRACT_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1 sm:col-span-2">
                <label className="text-xs font-semibold text-slate-300">Intitulé *</label>
                <input
                  type="text"
                  required
                  value={contractForm.title}
                  onChange={(e) => setContractForm({ ...contractForm, title: e.target.value })}
                  placeholder="Ex. Fourniture sacs papier 25kg — Usines Est & Ouest"
                  className="liquid-input h-10 w-full rounded-xl px-3 text-sm"
                />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <label className="text-xs font-semibold text-slate-300">Fournisseur titulaire *</label>
                <select
                  required
                  value={contractForm.supplierId}
                  onChange={(e) => setContractForm({ ...contractForm, supplierId: e.target.value })}
                  className="liquid-input h-10 w-full rounded-xl px-3 text-sm"
                >
                  <option value="">Sélectionner un fournisseur…</option>
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.status})
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-300">Date début</label>
                <input
                  type="date"
                  required
                  value={contractForm.startDate}
                  onChange={(e) => setContractForm({ ...contractForm, startDate: e.target.value })}
                  className="liquid-input h-10 w-full rounded-xl px-3 text-sm"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-300">Date fin</label>
                <input
                  type="date"
                  required
                  value={contractForm.endDate}
                  onChange={(e) => setContractForm({ ...contractForm, endDate: e.target.value })}
                  className="liquid-input h-10 w-full rounded-xl px-3 text-sm"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-300">Plafond annuel (DZD)</label>
                <input
                  type="number"
                  required
                  min={0}
                  value={contractForm.annualCeilingDZD}
                  onChange={(e) =>
                    setContractForm({ ...contractForm, annualCeilingDZD: Number(e.target.value) || 0 })
                  }
                  className="liquid-input h-10 w-full rounded-xl px-3 text-right text-sm font-semibold tabular-nums"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-300">RFA fin d’année (%)</label>
                <input
                  type="number"
                  step="0.5"
                  min={0}
                  max={100}
                  value={contractForm.rfaPct ?? 0}
                  onChange={(e) => setContractForm({ ...contractForm, rfaPct: Number(e.target.value) || 0 })}
                  className="liquid-input h-10 w-full rounded-xl px-3 text-right text-sm tabular-nums"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="ghost" onClick={() => setContractModalOpen(false)}>
                Annuler
              </Button>
              <Button type="submit">
                <CheckCircle2 className="h-4 w-4" /> Enregistrer
              </Button>
            </div>
          </form>
        )}
      </Modal>

      <ConfirmDialog
        isOpen={Boolean(budgetToDelete)}
        onClose={() => setBudgetToDelete(null)}
        onConfirm={async () => {
          if (budgetToDelete) {
            await deleteBudget(budgetToDelete.id);
            showToast({ message: 'Enveloppe budgétaire supprimée', type: 'info' });
          }
        }}
        title="Supprimer cette enveloppe budgétaire ?"
        description="Cette action supprime le suivi de plafond pour ce site et ce département."
        variant="destructive"
      />

      <ConfirmDialog
        isOpen={Boolean(contractToDelete)}
        onClose={() => setContractToDelete(null)}
        onConfirm={async () => {
          if (contractToDelete) {
            await deleteFrameworkContract(contractToDelete.id);
            showToast({ message: 'Contrat-cadre supprimé', type: 'info' });
          }
        }}
        title="Supprimer ce contrat-cadre ?"
        description="Les opérations déjà liées resteront intactes."
        variant="destructive"
      />
    </div>
  );
}
