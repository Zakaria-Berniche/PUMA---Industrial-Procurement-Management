import React, { useMemo, useState } from 'react';
import {
  BellRing,
  CalendarDays,
  CheckCircle2,
  Clock,
  Play,
  Plus,
  RefreshCw,
  Save,
  Scale,
  ShieldCheck,
  Trash2,
  UserCheck,
  X
} from 'lucide-react';
import { useStore } from '../../store/useStore';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../ui/card';
import { Button } from '../ui/button';
import { Badge } from '../ui/badge';
import { Modal } from '../ui/Modal';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import type { BusinessRulesConfig, DoaTier, InterimDelegation, Role, WorkflowScope } from '../../types';

const DAY_LABELS: Array<{ day: number; short: string }> = [
  { day: 0, short: 'Dim' },
  { day: 1, short: 'Lun' },
  { day: 2, short: 'Mar' },
  { day: 3, short: 'Mer' },
  { day: 4, short: 'Jeu' },
  { day: 5, short: 'Ven' },
  { day: 6, short: 'Sam' }
];

const ROLES: Role[] = ['Responsable Local', 'Responsable Global', 'Admin', 'Collaborateur'];
const SCOPES: WorkflowScope[] = ['ACHATS LOCAUX', 'COMEX', 'TRANSVERSAL'];

export interface GovernanceDoaSettingsProps {
  canCreate?: boolean;
  canEdit?: boolean;
  canDelete?: boolean;
}

export function GovernanceDoaSettings({
  canCreate = true,
  canEdit = true,
  canDelete = true
}: GovernanceDoaSettingsProps) {
  const {
    businessRulesConfig,
    delegations,
    users,
    updateBusinessRulesConfig,
    addDelegation,
    updateDelegation,
    deleteDelegation,
    runBusinessScheduler,
    showToast
  } = useStore();

  const [draft, setDraft] = useState<BusinessRulesConfig>(() => ({ ...businessRulesConfig }));
  const [isSaving, setIsSaving] = useState(false);
  const [isRunningWatcher, setIsRunningWatcher] = useState(false);

  // Waiver reason quick add
  const [newWaiverReason, setNewWaiverReason] = useState('');
  // Public holiday quick add
  const [newHolidayDate, setNewHolidayDate] = useState('');
  const [newHolidayLabel, setNewHolidayLabel] = useState('');

  // Delegation XL Modal state
  const [delegModalOpen, setDelegModalOpen] = useState(false);
  const [editingDeleg, setEditingDeleg] = useState<InterimDelegation | null>(null);
  const [delegForm, setDelegForm] = useState<InterimDelegation>(() => ({
    id: '',
    delegatorId: '',
    delegateId: '',
    startDate: new Date().toISOString().slice(0, 10),
    endDate: new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10),
    scopes: ['ACHATS LOCAUX', 'COMEX', 'TRANSVERSAL'],
    reason: 'Congé annuel',
    isActive: true,
    createdAt: ''
  }));
  const [delegToDelete, setDelegToDelete] = useState<InterimDelegation | null>(null);

  const isDirty = useMemo(
    () => JSON.stringify(draft) !== JSON.stringify(businessRulesConfig),
    [draft, businessRulesConfig]
  );

  const activeUsers = useMemo(() => (users || []).filter((u) => u.isActive !== false), [users]);
  const userMap = useMemo(() => new Map((users || []).map((u) => [u.id, u])), [users]);

  const handleSave = async () => {
    if (!canEdit) return;
    setIsSaving(true);
    const res = await updateBusinessRulesConfig(draft);
    setIsSaving(false);
    showToast({
      message: res.ok ? 'Gouvernance DoA, SLA ouvré et escalades enregistrés' : res.error || 'Échec de sauvegarde',
      type: res.ok ? 'success' : 'error'
    });
  };

  const handleRunWatcher = async (forceDigest = false) => {
    setIsRunningWatcher(true);
    const res = await runBusinessScheduler(forceDigest);
    setIsRunningWatcher(false);
    if (res.ok && res.summary) {
      const s = res.summary;
      showToast({
        message: `Smart Watcher exécuté : ${s.checkedTasks ?? 0} dossiers vérifiés, ${s.escalatedTasks ?? 0} escalade(s), ${s.digestsQueued ?? 0} digest(s)`,
        type: 'success'
      });
    } else {
      showToast({ message: res.error || 'Échec exécution Smart Watcher', type: 'error' });
    }
  };

  const addTier = () => {
    const maxSoFar = draft.doaTiers.reduce((m, t) => Math.max(m, t.maxAmountDZD || t.minAmountDZD), 0);
    const nextTier: DoaTier = {
      id: `doa_${Date.now()}`,
      label: `Palier ${draft.doaTiers.length + 1}`,
      minAmountDZD: maxSoFar > 0 ? maxSoFar + 1 : 0,
      maxAmountDZD: null,
      scopes: ['ACHATS LOCAUX', 'COMEX'],
      requiredRole: 'Responsable Global',
      stepTitle: `Validation DoA Palier ${draft.doaTiers.length + 1}`,
      slaHours: 24,
      isMandatory: true
    };
    setDraft({ ...draft, doaTiers: [...draft.doaTiers, nextTier] });
  };

  const updateTier = (id: string, patch: Partial<DoaTier>) => {
    setDraft({
      ...draft,
      doaTiers: draft.doaTiers.map((t) => (t.id === id ? { ...t, ...patch } : t))
    });
  };

  const removeTier = (id: string) => {
    setDraft({ ...draft, doaTiers: draft.doaTiers.filter((t) => t.id !== id) });
  };

  const toggleWorkDay = (day: number) => {
    const exists = draft.workingDays.includes(day);
    if (exists && draft.workingDays.length === 1) return;
    const next = exists ? draft.workingDays.filter((d) => d !== day) : [...draft.workingDays, day].sort();
    setDraft({ ...draft, workingDays: next });
  };

  const addWaiverReason = () => {
    const clean = newWaiverReason.trim();
    if (!clean || draft.waiverReasons.includes(clean)) return;
    setDraft({ ...draft, waiverReasons: [...draft.waiverReasons, clean] });
    setNewWaiverReason('');
  };

  const addHoliday = () => {
    if (!newHolidayDate || !newHolidayLabel.trim()) return;
    setDraft({
      ...draft,
      holidays: [
        ...draft.holidays,
        { id: `hol_${Date.now()}`, date: newHolidayDate, label: newHolidayLabel.trim() }
      ].sort((a, b) => a.date.localeCompare(b.date))
    });
    setNewHolidayDate('');
    setNewHolidayLabel('');
  };

  const openDelegModal = (item?: InterimDelegation) => {
    if (item) {
      setEditingDeleg(item);
      setDelegForm({ ...item });
    } else {
      setEditingDeleg(null);
      setDelegForm({
        id: `del_${Date.now()}`,
        delegatorId: activeUsers[0]?.id || '',
        delegateId: activeUsers[1]?.id || activeUsers[0]?.id || '',
        startDate: new Date().toISOString().slice(0, 10),
        endDate: new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10),
        scopes: ['ACHATS LOCAUX', 'COMEX', 'TRANSVERSAL'],
        reason: 'Congé / Mission',
        isActive: true,
        createdAt: new Date().toISOString()
      });
    }
    setDelegModalOpen(true);
  };

  const saveDelegation = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = editingDeleg ? await updateDelegation(delegForm) : await addDelegation(delegForm);
    showToast({
      message: res.ok ? 'Délégation d’intérim enregistrée' : res.error || 'Erreur délégation',
      type: res.ok ? 'success' : 'error'
    });
    if (res.ok) setDelegModalOpen(false);
  };

  return (
    <div className="space-y-4">
      {/* Sticky Action Bar */}
      <div className="liquid-glass-strong sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 rounded-2xl px-5 py-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h2 className="text-base font-semibold text-[var(--foreground)]">
              Gouvernance DoA, Conformité 3 Devis, SLA Ouvré & Intérim
            </h2>
            {isDirty && (
              <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-700">
                Non enregistré
              </span>
            )}
          </div>
          <p className="text-xs text-slate-400">
            Tous les paliers de signature, règles de mise en concurrence, jours ouvrés, escalades et suppléances sont configurables ici
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canEdit && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => handleRunWatcher(false)}
              disabled={isRunningWatcher}
              title="Exécuter immédiatement le cycle Smart Watcher (escalades SLA, relances tiers, alertes métier)"
            >
              <Play className={`h-3.5 w-3.5 ${isRunningWatcher ? 'animate-pulse' : ''}`} aria-hidden="true" />
              Lancer Smart Watcher
            </Button>
          )}
          {isDirty && canEdit && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setDraft({ ...businessRulesConfig })}
              disabled={isSaving}
            >
              Annuler
            </Button>
          )}
          {canEdit && (
            <Button type="button" size="sm" onClick={handleSave} disabled={isSaving || !isDirty}>
              {isSaving ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
              Enregistrer
            </Button>
          )}
        </div>
      </div>

      {/* 1. Matrice DoA (Delegation of Authority) */}
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 pb-3">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/12 text-amber-600">
              <Scale className="h-4.5 w-4.5" aria-hidden="true" />
            </div>
            <div>
              <CardTitle className="text-base">Matrice de Délégation de Pouvoir (DoA)</CardTitle>
              <CardDescription className="text-xs">
                Injecte automatiquement les étapes de validation hiérarchique selon le montant DZD et le périmètre
              </CardDescription>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-[var(--foreground)]">
              <input
                type="checkbox"
                disabled={!canEdit}
                checked={draft.doaEnabled}
                onChange={(e) => setDraft({ ...draft, doaEnabled: e.target.checked })}
                className="h-4 w-4 accent-emerald-600"
              />
              Activer la matrice DoA
            </label>
            {canCreate && (
              <Button type="button" variant="outline" size="sm" onClick={addTier} disabled={!draft.doaEnabled}>
                <Plus className="h-3.5 w-3.5" /> Ajouter un palier
              </Button>
            )}
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {draft.doaTiers.map((tier) => (
            <div
              key={tier.id}
              className="liquid-surface grid grid-cols-1 gap-3 rounded-2xl p-4 lg:grid-cols-12 lg:items-end"
            >
              <div className="space-y-1 lg:col-span-3">
                <label className="text-[11px] font-semibold text-slate-400">Libellé du palier</label>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={tier.label}
                  onChange={(e) => updateTier(tier.id, { label: e.target.value })}
                  className="liquid-input h-9 w-full rounded-xl px-3 text-xs"
                />
              </div>
              <div className="space-y-1 lg:col-span-2">
                <label className="text-[11px] font-semibold text-slate-400">Min (DZD)</label>
                <input
                  type="number"
                  min={0}
                  disabled={!canEdit}
                  value={tier.minAmountDZD}
                  onChange={(e) => updateTier(tier.id, { minAmountDZD: Number(e.target.value) || 0 })}
                  className="liquid-input h-9 w-full rounded-xl px-2.5 text-right text-xs tabular-nums"
                />
              </div>
              <div className="space-y-1 lg:col-span-2">
                <label className="text-[11px] font-semibold text-slate-400">Max (vide = illimité)</label>
                <input
                  type="number"
                  min={0}
                  disabled={!canEdit}
                  value={tier.maxAmountDZD ?? ''}
                  placeholder="Illimité"
                  onChange={(e) =>
                    updateTier(tier.id, {
                      maxAmountDZD: e.target.value === '' ? null : Number(e.target.value) || 0
                    })
                  }
                  className="liquid-input h-9 w-full rounded-xl px-2.5 text-right text-xs tabular-nums"
                />
              </div>
              <div className="space-y-1 lg:col-span-2">
                <label className="text-[11px] font-semibold text-slate-400">Rôle valideur</label>
                <select
                  disabled={!canEdit}
                  value={tier.requiredRole}
                  onChange={(e) => updateTier(tier.id, { requiredRole: e.target.value as Role })}
                  className="liquid-input h-9 w-full rounded-xl px-2.5 text-xs"
                >
                  {ROLES.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1 lg:col-span-2">
                <label className="text-[11px] font-semibold text-slate-400">SLA (h)</label>
                <input
                  type="number"
                  min={1}
                  disabled={!canEdit}
                  value={tier.slaHours}
                  onChange={(e) => updateTier(tier.id, { slaHours: Math.max(1, Number(e.target.value) || 12) })}
                  className="liquid-input h-9 w-full rounded-xl px-2.5 text-right text-xs tabular-nums"
                />
              </div>
              <div className="flex items-center justify-end gap-1 lg:col-span-1">
                {canDelete && (
                  <button
                    type="button"
                    onClick={() => removeTier(tier.id)}
                    title="Supprimer ce palier"
                    className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl text-slate-400 hover:bg-red-500/12 hover:text-red-500"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
              <div className="space-y-1 lg:col-span-7">
                <label className="text-[11px] font-semibold text-slate-400">Intitulé de l’étape injectée</label>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={tier.stepTitle}
                  onChange={(e) => updateTier(tier.id, { stepTitle: e.target.value })}
                  className="liquid-input h-9 w-full rounded-xl px-3 text-xs"
                />
              </div>
              <div className="flex flex-wrap items-center gap-2 lg:col-span-5">
                {SCOPES.map((sc) => {
                  const active = tier.scopes.includes(sc);
                  return (
                    <button
                      key={sc}
                      type="button"
                      disabled={!canEdit}
                      onClick={() => {
                        if (active && tier.scopes.length === 1) return;
                        updateTier(tier.id, {
                          scopes: active ? tier.scopes.filter((x) => x !== sc) : [...tier.scopes, sc]
                        });
                      }}
                      className={`cursor-pointer rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors ${
                        active
                          ? 'bg-emerald-500/15 text-emerald-700'
                          : 'bg-[var(--surface-subtle)] text-slate-400 opacity-70'
                      }`}
                    >
                      {sc}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      {/* 2. Conformité 3 Devis & Savings + Calendrier Ouvré */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/12 text-emerald-600">
                <ShieldCheck className="h-4.5 w-4.5" aria-hidden="true" />
              </div>
              <div>
                <CardTitle className="text-base">Règle des 3 Devis, Dérogations & Savings</CardTitle>
                <CardDescription className="text-xs">
                  Contrôle de mise en concurrence via la matrice comparative et suivi des économies négociées
                </CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="liquid-surface flex cursor-pointer items-center justify-between rounded-xl p-3 text-xs font-medium text-[var(--foreground)]">
                <span>Contrôle « N devis » actif</span>
                <input
                  type="checkbox"
                  disabled={!canEdit}
                  checked={draft.threeQuotesEnabled}
                  onChange={(e) => setDraft({ ...draft, threeQuotesEnabled: e.target.checked })}
                  className="h-4 w-4 accent-emerald-600"
                />
              </label>
              <label className="liquid-surface flex cursor-pointer items-center justify-between rounded-xl p-3 text-xs font-medium text-[var(--foreground)]">
                <span>Autoriser dérogation motivée</span>
                <input
                  type="checkbox"
                  disabled={!canEdit}
                  checked={draft.allowWaiver}
                  onChange={(e) => setDraft({ ...draft, allowWaiver: e.target.checked })}
                  className="h-4 w-4 accent-emerald-600"
                />
              </label>
              <label className="liquid-surface flex cursor-pointer items-center justify-between rounded-xl p-3 text-xs font-medium text-[var(--foreground)]">
                <span>Suivi des économies (Savings)</span>
                <input
                  type="checkbox"
                  disabled={!canEdit}
                  checked={draft.trackSavingsEnabled}
                  onChange={(e) => setDraft({ ...draft, trackSavingsEnabled: e.target.checked })}
                  className="h-4 w-4 accent-emerald-600"
                />
              </label>
              <div className="liquid-surface flex items-center justify-between rounded-xl p-3">
                <span className="text-xs font-medium text-[var(--foreground)]">Nombre min. devis</span>
                <input
                  type="number"
                  min={2}
                  max={10}
                  disabled={!canEdit}
                  value={draft.threeQuotesMinCount}
                  onChange={(e) => setDraft({ ...draft, threeQuotesMinCount: Math.max(2, Number(e.target.value) || 3) })}
                  className="liquid-input h-8 w-16 rounded-lg px-2 text-right text-xs font-semibold tabular-nums"
                />
              </div>
            </div>

            <div className="liquid-surface flex items-center justify-between gap-3 rounded-xl p-3">
              <div>
                <p className="text-xs font-semibold text-[var(--foreground)]">Seuil déclencheur (DZD)</p>
                <p className="text-[11px] text-slate-400">Au-dessous, la règle de concurrence est facultative</p>
              </div>
              <input
                type="number"
                min={0}
                disabled={!canEdit}
                value={draft.threeQuotesThresholdDZD}
                onChange={(e) => setDraft({ ...draft, threeQuotesThresholdDZD: Number(e.target.value) || 0 })}
                className="liquid-input h-9 w-36 rounded-xl px-3 text-right text-xs font-semibold tabular-nums"
              />
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold text-slate-400">Motifs de dérogation autorisés</p>
              <div className="flex flex-wrap gap-1.5">
                {draft.waiverReasons.map((r) => (
                  <span
                    key={r}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--surface-subtle)] px-2.5 py-1 text-xs text-[var(--foreground)]"
                  >
                    {r}
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() =>
                          setDraft({ ...draft, waiverReasons: draft.waiverReasons.filter((item) => item !== r) })
                        }
                        className="cursor-pointer text-slate-400 hover:text-red-500"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    )}
                  </span>
                ))}
              </div>
              {canEdit && (
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newWaiverReason}
                    onChange={(e) => setNewWaiverReason(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), addWaiverReason())}
                    placeholder="Ajouter un motif de dérogation…"
                    className="liquid-input h-9 flex-1 rounded-xl px-3 text-xs"
                  />
                  <Button type="button" variant="outline" size="sm" onClick={addWaiverReason}>
                    <Plus className="h-3.5 w-3.5" /> Ajouter
                  </Button>
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Calendrier Ouvré & Jours Fériés */}
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-500/12 text-blue-600">
                  <CalendarDays className="h-4.5 w-4.5" aria-hidden="true" />
                </div>
                <div>
                  <CardTitle className="text-base">SLA en Heures Ouvrées & Jours Fériés</CardTitle>
                  <CardDescription className="text-xs">
                    Exclut automatiquement les week-ends (ex. Ven/Sam DZ) et jours fériés du décompte SLA
                  </CardDescription>
                </div>
              </div>
              <input
                type="checkbox"
                disabled={!canEdit}
                checked={draft.businessHoursSlaEnabled}
                onChange={(e) => setDraft({ ...draft, businessHoursSlaEnabled: e.target.checked })}
                aria-label="Activer le calcul SLA en heures ouvrées"
                className="h-4 w-4 accent-emerald-600"
              />
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-slate-400">Jours travaillés de la semaine</p>
              <div className="flex flex-wrap gap-1.5">
                {DAY_LABELS.map((d) => {
                  const selected = draft.workingDays.includes(d.day);
                  return (
                    <button
                      key={d.day}
                      type="button"
                      disabled={!canEdit}
                      onClick={() => toggleWorkDay(d.day)}
                      className={`h-9 min-w-[46px] cursor-pointer rounded-xl px-2.5 text-xs font-semibold transition-colors ${
                        selected
                          ? 'bg-emerald-600 text-white'
                          : 'bg-[var(--surface-subtle)] text-slate-400 hover:text-[var(--foreground)]'
                      }`}
                    >
                      {d.short}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="liquid-surface rounded-xl p-3">
                <label className="text-[11px] font-semibold text-slate-400">Début de journée</label>
                <div className="mt-1 flex items-center gap-1.5">
                  <input
                    type="number"
                    min={0}
                    max={22}
                    disabled={!canEdit}
                    value={draft.workdayStartHour}
                    onChange={(e) => setDraft({ ...draft, workdayStartHour: Number(e.target.value) || 8 })}
                    className="liquid-input h-8 w-full rounded-lg px-2 text-right text-xs font-semibold tabular-nums"
                  />
                  <span className="text-xs text-slate-400">h</span>
                </div>
              </div>
              <div className="liquid-surface rounded-xl p-3">
                <label className="text-[11px] font-semibold text-slate-400">Fin de journée</label>
                <div className="mt-1 flex items-center gap-1.5">
                  <input
                    type="number"
                    min={1}
                    max={23}
                    disabled={!canEdit}
                    value={draft.workdayEndHour}
                    onChange={(e) => setDraft({ ...draft, workdayEndHour: Number(e.target.value) || 17 })}
                    className="liquid-input h-8 w-full rounded-lg px-2 text-right text-xs font-semibold tabular-nums"
                  />
                  <span className="text-xs text-slate-400">h</span>
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold text-slate-400">Jours fériés ({draft.holidays.length})</p>
              <div className="max-h-36 space-y-1.5 overflow-y-auto pr-1 custom-scrollbar">
                {draft.holidays.map((h) => (
                  <div
                    key={h.id}
                    className="flex items-center justify-between rounded-xl bg-[var(--surface-subtle)] px-3 py-1.5 text-xs"
                  >
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[11px] font-semibold text-emerald-700">{h.date}</span>
                      <span className="text-[var(--foreground)]">{h.label}</span>
                    </div>
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => setDraft({ ...draft, holidays: draft.holidays.filter((x) => x.id !== h.id) })}
                        className="cursor-pointer text-slate-400 hover:text-red-500"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
              {canEdit && (
                <div className="flex flex-wrap gap-2">
                  <input
                    type="date"
                    value={newHolidayDate}
                    onChange={(e) => setNewHolidayDate(e.target.value)}
                    className="liquid-input h-9 rounded-xl px-2.5 text-xs"
                  />
                  <input
                    type="text"
                    value={newHolidayLabel}
                    onChange={(e) => setNewHolidayLabel(e.target.value)}
                    placeholder="Libellé (ex. Aïd El Fitr)"
                    className="liquid-input h-9 flex-1 rounded-xl px-3 text-xs"
                  />
                  <Button type="button" variant="outline" size="sm" onClick={addHoliday}>
                    <Plus className="h-3.5 w-3.5" />
                  </Button>
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* 3. Escalade Automatique, Relances Tiers Zombies & Digest SMTP */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-red-500/12 text-red-600">
              <BellRing className="h-4.5 w-4.5" aria-hidden="true" />
            </div>
            <div>
              <CardTitle className="text-base">Escalade SLA, Relances Tiers & Digest Email SMTP</CardTitle>
              <CardDescription className="text-xs">
                Paramétrage complet des seuils d’alerte, relances dossiers zombies et synthèses périodiques
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <div className="liquid-surface space-y-3 rounded-2xl p-4">
            <label className="flex cursor-pointer items-center justify-between text-xs font-semibold text-[var(--foreground)]">
              <span>Escalade automatique SLA</span>
              <input
                type="checkbox"
                disabled={!canEdit}
                checked={draft.escalationEnabled}
                onChange={(e) => setDraft({ ...draft, escalationEnabled: e.target.checked })}
                className="h-4 w-4 accent-emerald-600"
              />
            </label>
            <div className="space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Alerte préventive à</span>
                <div className="flex items-center gap-1">
                  <input
                    type="number"
                    min={30}
                    max={99}
                    disabled={!canEdit}
                    value={draft.slaWarningPct}
                    onChange={(e) => setDraft({ ...draft, slaWarningPct: Number(e.target.value) || 75 })}
                    className="liquid-input h-8 w-16 rounded-lg px-2 text-right tabular-nums"
                  />
                  <span>%</span>
                </div>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Escalade N+1 après retard</span>
                <div className="flex items-center gap-1">
                  <input
                    type="number"
                    min={0}
                    disabled={!canEdit}
                    value={draft.escalationDelayHours}
                    onChange={(e) => setDraft({ ...draft, escalationDelayHours: Number(e.target.value) || 0 })}
                    className="liquid-input h-8 w-16 rounded-lg px-2 text-right tabular-nums"
                  />
                  <span>h</span>
                </div>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Escalade Direction après</span>
                <div className="flex items-center gap-1">
                  <input
                    type="number"
                    min={1}
                    disabled={!canEdit}
                    value={draft.escalateToGlobalAfterHours}
                    onChange={(e) => setDraft({ ...draft, escalateToGlobalAfterHours: Number(e.target.value) || 24 })}
                    className="liquid-input h-8 w-16 rounded-lg px-2 text-right tabular-nums"
                  />
                  <span>h</span>
                </div>
              </div>
            </div>
          </div>

          <div className="liquid-surface space-y-3 rounded-2xl p-4">
            <label className="flex cursor-pointer items-center justify-between text-xs font-semibold text-[var(--foreground)]">
              <span>Alertes pauses tiers (zombies)</span>
              <input
                type="checkbox"
                disabled={!canEdit}
                checked={draft.zombieThirdPartyAlertEnabled}
                onChange={(e) => setDraft({ ...draft, zombieThirdPartyAlertEnabled: e.target.checked })}
                className="h-4 w-4 accent-emerald-600"
              />
            </label>
            <div className="space-y-2 text-xs">
              {(['Banque', 'Douane', 'Fournisseur'] as const).map((party) => (
                <div key={party} className="flex items-center justify-between">
                  <span className="text-slate-400">Relance Attente {party}</span>
                  <div className="flex items-center gap-1">
                    <input
                      type="number"
                      min={1}
                      max={90}
                      disabled={!canEdit}
                      value={draft.zombieMaxDaysByParty[party]}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          zombieMaxDaysByParty: {
                            ...draft.zombieMaxDaysByParty,
                            [party]: Math.max(1, Number(e.target.value) || 3)
                          }
                        })
                      }
                      className="liquid-input h-8 w-16 rounded-lg px-2 text-right tabular-nums"
                    />
                    <span>j</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="liquid-surface space-y-3 rounded-2xl p-4">
            <label className="flex cursor-pointer items-center justify-between text-xs font-semibold text-[var(--foreground)]">
              <span>Digest email automatique</span>
              <input
                type="checkbox"
                disabled={!canEdit}
                checked={draft.digestEnabled}
                onChange={(e) => setDraft({ ...draft, digestEnabled: e.target.checked })}
                className="h-4 w-4 accent-emerald-600"
              />
            </label>
            <div className="space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Fréquence</span>
                <select
                  disabled={!canEdit}
                  value={draft.digestFrequency}
                  onChange={(e) =>
                    setDraft({ ...draft, digestFrequency: e.target.value as 'daily' | 'weekly' })
                  }
                  className="liquid-input h-8 rounded-lg px-2 text-xs"
                >
                  <option value="daily">Quotidien</option>
                  <option value="weekly">Hebdomadaire (Dimanche)</option>
                </select>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Heure d’envoi</span>
                <div className="flex items-center gap-1">
                  <input
                    type="number"
                    min={0}
                    max={23}
                    disabled={!canEdit}
                    value={draft.digestSendHour}
                    onChange={(e) => setDraft({ ...draft, digestSendHour: Number(e.target.value) || 8 })}
                    className="liquid-input h-8 w-16 rounded-lg px-2 text-right tabular-nums"
                  />
                  <span>h</span>
                </div>
              </div>
              {canEdit && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="w-full"
                  onClick={() => handleRunWatcher(true)}
                  disabled={isRunningWatcher}
                >
                  <Clock className="h-3.5 w-3.5" /> Envoyer un digest test maintenant
                </Button>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* 4. Délégations d'Absence / Intérim */}
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 pb-3">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-violet-500/12 text-violet-600">
              <UserCheck className="h-4.5 w-4.5" aria-hidden="true" />
            </div>
            <div>
              <CardTitle className="text-base">Délégations d’Absence & Intérim ({delegations.length})</CardTitle>
              <CardDescription className="text-xs">
                Redirige temporairement les validations et escalades vers un suppléant avec traçabilité d’audit
              </CardDescription>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-[var(--foreground)]">
              <input
                type="checkbox"
                disabled={!canEdit}
                checked={draft.interimDelegationEnabled}
                onChange={(e) => setDraft({ ...draft, interimDelegationEnabled: e.target.checked })}
                className="h-4 w-4 accent-emerald-600"
              />
              Module Intérim actif
            </label>
            {canCreate && (
              <Button type="button" size="sm" onClick={() => openDelegModal()}>
                <Plus className="h-3.5 w-3.5" /> Nouvelle délégation
              </Button>
            )}
          </div>
        </CardHeader>
        <CardContent>
          {delegations.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[var(--surface-hairline-strong)] py-8 text-center text-xs text-slate-400">
              Aucune délégation d’intérim configurée.
            </div>
          ) : (
            <div className="space-y-2">
              {delegations.map((d) => {
                const delegator = userMap.get(d.delegatorId);
                const delegate = userMap.get(d.delegateId);
                return (
                  <div
                    key={d.id}
                    className="liquid-surface flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3 text-xs"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-[var(--foreground)]">
                          {delegator?.name || d.delegatorId}
                        </span>
                        <span className="text-slate-400">→ suppléé par</span>
                        <span className="font-semibold text-emerald-700">{delegate?.name || d.delegateId}</span>
                        <Badge variant={d.isActive ? 'success' : 'secondary'}>
                          {d.isActive ? 'Actif' : 'Inactif'}
                        </Badge>
                      </div>
                      <p className="text-[11px] text-slate-400">
                        Du {d.startDate} au {d.endDate} · {d.reason} · {d.scopes.join(', ')}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {canEdit && (
                        <Button type="button" variant="outline" size="sm" onClick={() => openDelegModal(d)}>
                          Modifier
                        </Button>
                      )}
                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => setDelegToDelete(d)}
                          className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-xl text-slate-400 hover:bg-red-500/12 hover:text-red-500"
                          title="Supprimer"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* XL Modal — Create / Edit Interim Delegation */}
      <Modal
        isOpen={delegModalOpen}
        onClose={() => setDelegModalOpen(false)}
        title={editingDeleg ? 'Modifier la délégation d’intérim' : 'Nouvelle délégation d’intérim'}
        subtitle="Le suppléant reçoit les droits de validation et escalades sur la période définie"
        size="lg"
      >
        <form onSubmit={saveDelegation} className="space-y-4 p-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-300">Titulaire absent</label>
              <select
                required
                value={delegForm.delegatorId}
                onChange={(e) => setDelegForm({ ...delegForm, delegatorId: e.target.value })}
                className="liquid-input h-10 w-full rounded-xl px-3 text-sm"
              >
                {activeUsers.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name} ({u.role})
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-300">Suppléant désigné</label>
              <select
                required
                value={delegForm.delegateId}
                onChange={(e) => setDelegForm({ ...delegForm, delegateId: e.target.value })}
                className="liquid-input h-10 w-full rounded-xl px-3 text-sm"
              >
                {activeUsers.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name} ({u.role})
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-300">Date début</label>
              <input
                type="date"
                required
                value={delegForm.startDate}
                onChange={(e) => setDelegForm({ ...delegForm, startDate: e.target.value })}
                className="liquid-input h-10 w-full rounded-xl px-3 text-sm"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-300">Date fin</label>
              <input
                type="date"
                required
                value={delegForm.endDate}
                onChange={(e) => setDelegForm({ ...delegForm, endDate: e.target.value })}
                className="liquid-input h-10 w-full rounded-xl px-3 text-sm"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-300">Motif</label>
            <input
              type="text"
              required
              value={delegForm.reason}
              onChange={(e) => setDelegForm({ ...delegForm, reason: e.target.value })}
              className="liquid-input h-10 w-full rounded-xl px-3 text-sm"
              placeholder="Ex. Congé annuel, déplacement usine…"
            />
          </div>

          <div className="flex items-center justify-between rounded-xl bg-[var(--surface-subtle)] p-3">
            <span className="text-xs font-medium text-[var(--foreground)]">Périmètres couverts</span>
            <div className="flex gap-2">
              {SCOPES.map((sc) => {
                const active = delegForm.scopes.includes(sc);
                return (
                  <button
                    key={sc}
                    type="button"
                    onClick={() => {
                      if (active && delegForm.scopes.length === 1) return;
                      setDelegForm({
                        ...delegForm,
                        scopes: active ? delegForm.scopes.filter((x) => x !== sc) : [...delegForm.scopes, sc]
                      });
                    }}
                    className={`cursor-pointer rounded-lg px-2.5 py-1 text-xs font-medium ${
                      active ? 'bg-emerald-600 text-white' : 'bg-[var(--surface-glass)] text-slate-400'
                    }`}
                  >
                    {sc}
                  </button>
                );
              })}
            </div>
          </div>

          <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-[var(--foreground)]">
            <input
              type="checkbox"
              checked={delegForm.isActive}
              onChange={(e) => setDelegForm({ ...delegForm, isActive: e.target.checked })}
              className="h-4 w-4 accent-emerald-600"
            />
            Délégation active
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setDelegModalOpen(false)}>
              Annuler
            </Button>
            <Button type="submit">
              <CheckCircle2 className="h-4 w-4" /> Enregistrer la délégation
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        isOpen={Boolean(delegToDelete)}
        onClose={() => setDelegToDelete(null)}
        onConfirm={async () => {
          if (delegToDelete) {
            await deleteDelegation(delegToDelete.id);
            showToast({ message: 'Délégation supprimée', type: 'info' });
          }
        }}
        title="Supprimer cette délégation d’intérim ?"
        description="Les validations reviendront immédiatement au titulaire initial."
        variant="destructive"
      />
    </div>
  );
}
