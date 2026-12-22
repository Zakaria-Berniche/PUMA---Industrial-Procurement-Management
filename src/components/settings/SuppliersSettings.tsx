import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Edit2,
  Globe,
  Plus,
  RefreshCw,
  Save,
  Search,
  ShieldCheck,
  Trash2,
  X
} from 'lucide-react';
import { useStore } from '../../store/useStore';
import { computeSupplierMetrics } from '../../lib/businessLogic';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../ui/card';
import { Button } from '../ui/button';
import { Badge } from '../ui/badge';
import { Modal } from '../ui/Modal';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { SmartDrawer, SmartDrawerGroup, SmartDrawerToolbar } from '../ui/SmartDrawer';
import type { Supplier, SupplierGovernanceConfig, SupplierStatus } from '../../types';

const STATUS_OPTIONS: SupplierStatus[] = ['En homologation', 'Agréé', 'Sous surveillance', 'Suspendu'];

export interface SuppliersSettingsProps {
  canCreate?: boolean;
  canEdit?: boolean;
  canDelete?: boolean;
}

export function SuppliersSettings({
  canCreate = true,
  canEdit = true,
  canDelete = true
}: SuppliersSettingsProps) {
  const {
    suppliers,
    objectives,
    sites,
    supplierGovernanceConfig,
    comexConfig,
    updateSupplierGovernanceConfig,
    addSupplier,
    updateSupplier,
    deleteSupplier,
    showToast
  } = useStore();

  const [cfgDraft, setCfgDraft] = useState<SupplierGovernanceConfig>(() => ({ ...supplierGovernanceConfig }));
  const [isSavingCfg, setIsSavingCfg] = useState(false);
  const [newKycDoc, setNewKycDoc] = useState('');
  const [newCategory, setNewCategory] = useState('');

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | SupplierStatus>('ALL');

  // Supplier XL Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingSupplier, setEditingSupplier] = useState<Supplier | null>(null);
  const [form, setForm] = useState<Supplier | null>(null);
  const [supplierToDelete, setSupplierToDelete] = useState<Supplier | null>(null);

  const isCfgDirty = useMemo(
    () => JSON.stringify(cfgDraft) !== JSON.stringify(supplierGovernanceConfig),
    [cfgDraft, supplierGovernanceConfig]
  );

  const handleSaveConfig = async () => {
    if (!canEdit) return;
    setIsSavingCfg(true);
    const res = await updateSupplierGovernanceConfig(cfgDraft);
    setIsSavingCfg(false);
    showToast({
      message: res.ok ? 'Règles KYC et pondérations scoring enregistrées' : res.error || 'Erreur sauvegarde',
      type: res.ok ? 'success' : 'error'
    });
  };

  const enrichedSuppliers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (suppliers || [])
      .map((s) => ({
        supplier: s,
        metrics: computeSupplierMetrics(s, objectives, cfgDraft, comexConfig)
      }))
      .filter(({ supplier }) => {
        if (statusFilter !== 'ALL' && supplier.status !== statusFilter) return false;
        if (!q) return true;
        return `${supplier.name} ${supplier.code || ''} ${supplier.nif || ''} ${supplier.category}`
          .toLowerCase()
          .includes(q);
      });
  }, [suppliers, objectives, cfgDraft, comexConfig, search, statusFilter]);

  const openModal = (item?: Supplier) => {
    if (item) {
      setEditingSupplier(item);
      setForm({ ...item, kycDocs: [...(item.kycDocs || [])], siteIds: [...(item.siteIds || [])] });
    } else {
      setEditingSupplier(null);
      const now = new Date().toISOString();
      setForm({
        id: `sup_${Date.now()}`,
        name: '',
        code: `FRN-${String(Date.now()).slice(-4)}`,
        category: cfgDraft.categories[0] || 'Matières premières',
        isForeign: false,
        status: 'En homologation',
        nif: '',
        nis: '',
        rc: '',
        ai: '',
        rib: '',
        email: '',
        phone: '',
        address: '',
        country: 'Algérie',
        siteIds: [],
        kycDocs: cfgDraft.requiredKycDocs.map((docType) => ({ docType, ref: '', expiresAt: '', verified: false })),
        manualQualityScore: 85,
        notes: '',
        createdAt: now,
        updatedAt: now
      });
    }
    setModalOpen(true);
  };

  const saveSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    const res = editingSupplier ? await updateSupplier(form) : await addSupplier(form);
    showToast({
      message: res.ok ? `Fournisseur « ${form.name} » enregistré` : res.error || 'Erreur sauvegarde fournisseur',
      type: res.ok ? 'success' : 'error'
    });
    if (res.ok) setModalOpen(false);
  };

  const statusBadgeVariant = (status: SupplierStatus) => {
    if (status === 'Agréé') return 'success';
    if (status === 'Suspendu') return 'destructive';
    if (status === 'Sous surveillance') return 'warning';
    return 'secondary';
  };

  return (
    <div className="space-y-4">
      {/* Sticky Governance Save Bar */}
      <div className="liquid-glass-strong sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 rounded-2xl px-5 py-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h2 className="text-base font-semibold text-[var(--foreground)]">
              Référentiel Fournisseurs, KYC Fiscal & Scoring Dynamique
            </h2>
            {isCfgDirty && (
              <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-700">
                Règles non enregistrées
              </span>
            )}
          </div>
          <p className="text-xs text-slate-400">
            Configurez les règles d’homologation KYC, les pondérations de scoring et gérez la base fournisseurs agréés
          </p>
        </div>
        <div className="flex items-center gap-2">
          {canCreate && (
            <Button type="button" variant="outline" size="sm" onClick={() => openModal()}>
              <Plus className="h-3.5 w-3.5" /> Nouveau fournisseur
            </Button>
          )}
          {canEdit && (
            <Button type="button" size="sm" onClick={handleSaveConfig} disabled={isSavingCfg || !isCfgDirty}>
              {isSavingCfg ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
              Enregistrer règles KYC
            </Button>
          )}
        </div>
      </div>

      {/* Configurable KYC & Scoring Rules */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/12 text-emerald-600">
                <ShieldCheck className="h-4.5 w-4.5" />
              </div>
              <div>
                <CardTitle className="text-base">Politique d’Homologation & Alertes KYC</CardTitle>
                <CardDescription className="text-xs">
                  Contrôles appliqués lors de la création de dossier d’achat et dans le Smart Watcher
                </CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <label className="liquid-surface flex cursor-pointer items-center justify-between rounded-xl p-3 text-xs font-medium text-[var(--foreground)]">
                <span>Module Fournisseurs actif</span>
                <input
                  type="checkbox"
                  disabled={!canEdit}
                  checked={cfgDraft.suppliersModuleEnabled}
                  onChange={(e) => setCfgDraft({ ...cfgDraft, suppliersModuleEnabled: e.target.checked })}
                  className="h-4 w-4 accent-emerald-600"
                />
              </label>
              <label className="liquid-surface flex cursor-pointer items-center justify-between rounded-xl p-3 text-xs font-medium text-[var(--foreground)]">
                <span>Exiger fournisseur « Agréé »</span>
                <input
                  type="checkbox"
                  disabled={!canEdit}
                  checked={cfgDraft.enforceApprovedSupplier}
                  onChange={(e) => setCfgDraft({ ...cfgDraft, enforceApprovedSupplier: e.target.checked })}
                  className="h-4 w-4 accent-emerald-600"
                />
              </label>
              <label className="liquid-surface flex cursor-pointer items-center justify-between rounded-xl p-3 text-xs font-medium text-[var(--foreground)]">
                <span>Bloquer si KYC expiré</span>
                <input
                  type="checkbox"
                  disabled={!canEdit}
                  checked={cfgDraft.blockExpiredKyc}
                  onChange={(e) => setCfgDraft({ ...cfgDraft, blockExpiredKyc: e.target.checked })}
                  className="h-4 w-4 accent-emerald-600"
                />
              </label>
              <div className="liquid-surface flex items-center justify-between rounded-xl p-3">
                <span className="text-xs font-medium text-[var(--foreground)]">Alerte expiration KYC</span>
                <div className="flex items-center gap-1">
                  <input
                    type="number"
                    min={1}
                    max={365}
                    disabled={!canEdit}
                    value={cfgDraft.kycExpiryAlertDays}
                    onChange={(e) => setCfgDraft({ ...cfgDraft, kycExpiryAlertDays: Number(e.target.value) || 30 })}
                    className="liquid-input h-8 w-16 rounded-lg px-2 text-right text-xs font-semibold tabular-nums"
                  />
                  <span className="text-xs text-slate-400">j</span>
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-slate-400">Pièces KYC obligatoires (Fournisseurs locaux)</p>
              <div className="flex flex-wrap gap-1.5">
                {cfgDraft.requiredKycDocs.map((doc) => (
                  <span
                    key={doc}
                    className="inline-flex items-center gap-1 rounded-lg bg-[var(--surface-subtle)] px-2.5 py-1 text-xs text-[var(--foreground)]"
                  >
                    {doc}
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() =>
                          setCfgDraft({
                            ...cfgDraft,
                            requiredKycDocs: cfgDraft.requiredKycDocs.filter((d) => d !== doc)
                          })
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
                    value={newKycDoc}
                    onChange={(e) => setNewKycDoc(e.target.value)}
                    placeholder="Ajouter pièce KYC (ex. Agrément ISO)…"
                    className="liquid-input h-8 flex-1 rounded-xl px-3 text-xs"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      const val = newKycDoc.trim();
                      if (!val || cfgDraft.requiredKycDocs.includes(val)) return;
                      setCfgDraft({ ...cfgDraft, requiredKycDocs: [...cfgDraft.requiredKycDocs, val] });
                      setNewKycDoc('');
                    }}
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </Button>
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Pondérations du Scoring & Catégories</CardTitle>
            <CardDescription className="text-xs">
              Calcule automatiquement la note sur 100 (Grades A/B/C/D) à partir des opérations réelles PUMA
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="liquid-surface rounded-xl p-3">
                <span className="text-slate-400">Poids Respect Délais (OTD)</span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  disabled={!canEdit}
                  value={cfgDraft.scoringWeights.otdWeight}
                  onChange={(e) =>
                    setCfgDraft({
                      ...cfgDraft,
                      scoringWeights: { ...cfgDraft.scoringWeights, otdWeight: Number(e.target.value) || 0 }
                    })
                  }
                  className="liquid-input mt-1.5 h-8 w-full rounded-lg px-2 text-right font-semibold tabular-nums"
                />
              </div>
              <div className="liquid-surface rounded-xl p-3">
                <span className="text-slate-400">Poids Qualité Produit</span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  disabled={!canEdit}
                  value={cfgDraft.scoringWeights.qualityBaseWeight}
                  onChange={(e) =>
                    setCfgDraft({
                      ...cfgDraft,
                      scoringWeights: { ...cfgDraft.scoringWeights, qualityBaseWeight: Number(e.target.value) || 0 }
                    })
                  }
                  className="liquid-input mt-1.5 h-8 w-full rounded-lg px-2 text-right font-semibold tabular-nums"
                />
              </div>
              <div className="liquid-surface rounded-xl p-3">
                <span className="text-slate-400">Malus par litige (TRV-LIT-12)</span>
                <input
                  type="number"
                  min={0}
                  max={50}
                  disabled={!canEdit}
                  value={cfgDraft.scoringWeights.litigationPenalty}
                  onChange={(e) =>
                    setCfgDraft({
                      ...cfgDraft,
                      scoringWeights: { ...cfgDraft.scoringWeights, litigationPenalty: Number(e.target.value) || 0 }
                    })
                  }
                  className="liquid-input mt-1.5 h-8 w-full rounded-lg px-2 text-right font-semibold text-red-600 tabular-nums"
                />
              </div>
              <div className="liquid-surface rounded-xl p-3">
                <span className="text-slate-400">Malus retard tiers (&gt;48h)</span>
                <input
                  type="number"
                  min={0}
                  max={50}
                  disabled={!canEdit}
                  value={cfgDraft.scoringWeights.thirdPartyPausePenalty}
                  onChange={(e) =>
                    setCfgDraft({
                      ...cfgDraft,
                      scoringWeights: {
                        ...cfgDraft.scoringWeights,
                        thirdPartyPausePenalty: Number(e.target.value) || 0
                      }
                    })
                  }
                  className="liquid-input mt-1.5 h-8 w-full rounded-lg px-2 text-right font-semibold text-amber-600 tabular-nums"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-slate-400">Catégories fournisseurs</p>
              <div className="flex flex-wrap gap-1.5">
                {cfgDraft.categories.map((cat) => (
                  <span
                    key={cat}
                    className="inline-flex items-center gap-1 rounded-lg bg-[var(--surface-subtle)] px-2.5 py-1 text-xs text-[var(--foreground)]"
                  >
                    {cat}
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() =>
                          setCfgDraft({ ...cfgDraft, categories: cfgDraft.categories.filter((c) => c !== cat) })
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
                    value={newCategory}
                    onChange={(e) => setNewCategory(e.target.value)}
                    placeholder="Ajouter catégorie…"
                    className="liquid-input h-8 flex-1 rounded-xl px-3 text-xs"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      const val = newCategory.trim();
                      if (!val || cfgDraft.categories.includes(val)) return;
                      setCfgDraft({ ...cfgDraft, categories: [...cfgDraft.categories, val] });
                      setNewCategory('');
                    }}
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </Button>
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Suppliers Directory */}
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 pb-3">
          <div>
            <CardTitle className="text-base">Base Fournisseurs ({enrichedSuppliers.length})</CardTitle>
            <CardDescription className="text-xs">
              Scoring dynamique OTD/Litiges, conformité KYC et montant engagé cumulé
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'ALL' | SupplierStatus)}
              className="liquid-input h-9 rounded-xl px-3 text-xs"
            >
              <option value="ALL">Tous statuts</option>
              {STATUS_OPTIONS.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
            <div className="relative w-60">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Nom, code, NIF…"
                className="liquid-input h-9 w-full rounded-xl pl-8 pr-3 text-xs"
              />
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {enrichedSuppliers.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[var(--surface-hairline-strong)] py-10 text-center text-xs text-slate-400">
              Aucun fournisseur enregistré. Ajoutez votre premier fournisseur homologué pour activer le sélecteur dans les opérations.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {enrichedSuppliers.map(({ supplier, metrics }) => (
                <div
                  key={supplier.id}
                  className="liquid-surface flex items-start justify-between gap-3 rounded-2xl p-4"
                >
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {supplier.code && (
                        <span className="rounded bg-[var(--surface-subtle)] px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-300">
                          {supplier.code}
                        </span>
                      )}
                      <Badge variant={statusBadgeVariant(supplier.status)} className="text-[10px]">
                        {supplier.status}
                      </Badge>
                      <Badge
                        variant={
                          metrics.grade === 'A'
                            ? 'success'
                            : metrics.grade === 'B'
                              ? 'default'
                              : metrics.grade === 'C'
                                ? 'warning'
                                : 'destructive'
                        }
                        className="text-[10px]"
                      >
                        Score {metrics.score}/100 ({metrics.grade})
                      </Badge>
                      {supplier.isForeign && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-violet-500/12 px-2 py-0.5 text-[10px] font-semibold text-violet-700">
                          <Globe className="h-2.5 w-2.5" /> COMEX
                        </span>
                      )}
                    </div>
                    <h4 className="truncate text-sm font-semibold text-[var(--foreground)]">{supplier.name}</h4>
                    <p className="text-[11px] text-slate-400">
                      {supplier.category}
                      {supplier.nif ? ` · NIF ${supplier.nif}` : ''}
                      {supplier.rc ? ` · RC ${supplier.rc}` : ''}
                    </p>
                    <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-400 tabular-nums">
                      <span>OTD {metrics.otdPct}%</span>
                      <span>{metrics.totalOrders} dossier(s)</span>
                      <span>{metrics.litigationCount} litige(s)</span>
                      <span>{metrics.totalSpendDZD.toLocaleString('fr-FR')} DZD</span>
                    </div>
                    {(metrics.expiredKycDocs.length > 0 || metrics.missingKycDocs.length > 0) && (
                      <p className="flex items-center gap-1 text-[11px] font-medium text-amber-600">
                        <AlertTriangle className="h-3 w-3 shrink-0" />
                        {metrics.expiredKycDocs.length > 0
                          ? `KYC expiré : ${metrics.expiredKycDocs.join(', ')}`
                          : `KYC incomplet : ${metrics.missingKycDocs.slice(0, 3).join(', ')}`}
                      </p>
                    )}
                  </div>
                  <div className="flex shrink-0 flex-col gap-1">
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => openModal(supplier)}
                        title="Éditer fournisseur"
                        className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-xl text-slate-400 hover:bg-emerald-500/12 hover:text-emerald-600"
                      >
                        <Edit2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => setSupplierToDelete(supplier)}
                        title="Supprimer fournisseur"
                        className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-xl text-slate-400 hover:bg-red-500/12 hover:text-red-500"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* XL Modal — Create / Edit Supplier with SmartDrawers */}
      <Modal
        isOpen={modalOpen && Boolean(form)}
        onClose={() => setModalOpen(false)}
        title={editingSupplier ? `Fournisseur — ${editingSupplier.name}` : 'Nouveau fournisseur (KYC & Fiscal)'}
        subtitle="Identifiants légaux algériens/étrangers, pièces KYC avec dates d’expiration et périmètre sites"
        size="full"
      >
        {form && (
          <form onSubmit={saveSupplier} className="flex h-full flex-col">
            <SmartDrawerGroup className="flex flex-1 flex-col overflow-hidden">
              <SmartDrawerToolbar />
              <div className="flex-1 space-y-3 overflow-y-auto p-6 custom-scrollbar">
                <SmartDrawer
                  title="Identité & Coordonnées"
                  lastStep={form.name || 'À renseigner'}
                  hasChange
                  defaultOpen
                  icon={<Building2 className="h-3.5 w-3.5" />}
                >
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                    <div className="space-y-1 sm:col-span-2">
                      <label className="text-xs font-semibold text-slate-300">Raison sociale *</label>
                      <input
                        type="text"
                        required
                        value={form.name}
                        onChange={(e) => setForm({ ...form, name: e.target.value })}
                        className="liquid-input h-10 w-full rounded-xl px-3 text-sm"
                        placeholder="Ex. SARL Cimenterie Atlas"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-slate-300">Code fournisseur</label>
                      <input
                        type="text"
                        value={form.code || ''}
                        onChange={(e) => setForm({ ...form, code: e.target.value })}
                        className="liquid-input h-10 w-full rounded-xl px-3 font-mono text-sm"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-slate-300">Catégorie</label>
                      <select
                        value={form.category}
                        onChange={(e) => setForm({ ...form, category: e.target.value })}
                        className="liquid-input h-10 w-full rounded-xl px-3 text-sm"
                      >
                        {cfgDraft.categories.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-slate-300">Statut homologation</label>
                      <select
                        value={form.status}
                        onChange={(e) => setForm({ ...form, status: e.target.value as SupplierStatus })}
                        className="liquid-input h-10 w-full rounded-xl px-3 text-sm"
                      >
                        {STATUS_OPTIONS.map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-slate-300">Note Qualité manuelle (/100)</label>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={form.manualQualityScore ?? 85}
                        onChange={(e) => setForm({ ...form, manualQualityScore: Number(e.target.value) || 0 })}
                        className="liquid-input h-10 w-full rounded-xl px-3 text-right text-sm tabular-nums"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-slate-300">Email</label>
                      <input
                        type="email"
                        value={form.email || ''}
                        onChange={(e) => setForm({ ...form, email: e.target.value })}
                        className="liquid-input h-10 w-full rounded-xl px-3 text-sm"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-slate-300">Téléphone</label>
                      <input
                        type="text"
                        value={form.phone || ''}
                        onChange={(e) => setForm({ ...form, phone: e.target.value })}
                        className="liquid-input h-10 w-full rounded-xl px-3 text-sm"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-slate-300">Pays</label>
                      <input
                        type="text"
                        value={form.country || ''}
                        onChange={(e) => setForm({ ...form, country: e.target.value })}
                        className="liquid-input h-10 w-full rounded-xl px-3 text-sm"
                      />
                    </div>
                    <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-[var(--foreground)] sm:col-span-3">
                      <input
                        type="checkbox"
                        checked={form.isForeign}
                        onChange={(e) => setForm({ ...form, isForeign: e.target.checked })}
                        className="h-4 w-4 accent-emerald-600"
                      />
                      Fournisseur étranger (COMEX / Import)
                    </label>
                  </div>
                </SmartDrawer>

                <SmartDrawer
                  title="Identifiants Fiscaux & Bancaires (DZ / International)"
                  lastStep={form.nif ? `NIF ${form.nif}` : 'Non renseigné'}
                  hasChange={Boolean(form.nif || form.rc)}
                >
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    {(['rc', 'nif', 'nis', 'ai', 'rib'] as const).map((field) => (
                      <div key={field} className="space-y-1">
                        <label className="text-xs font-semibold uppercase text-slate-300">{field}</label>
                        <input
                          type="text"
                          value={form[field] || ''}
                          onChange={(e) => setForm({ ...form, [field]: e.target.value })}
                          className="liquid-input h-9 w-full rounded-xl px-3 font-mono text-xs"
                        />
                      </div>
                    ))}
                  </div>
                </SmartDrawer>

                <SmartDrawer
                  title="Dossier KYC & Dates d’Expiration"
                  lastStep={`${form.kycDocs.filter((d) => d.verified).length}/${form.kycDocs.length} vérifiés`}
                  totalItems={form.kycDocs.length}
                  hasChange
                  heavy
                >
                  <div className="space-y-2">
                    {form.kycDocs.map((doc, idx) => (
                      <div
                        key={`${doc.docType}_${idx}`}
                        className="grid grid-cols-1 gap-2 rounded-xl bg-[var(--surface-subtle)] p-2.5 sm:grid-cols-12 sm:items-center"
                      >
                        <span className="text-xs font-semibold text-[var(--foreground)] sm:col-span-3">
                          {doc.docType}
                        </span>
                        <input
                          type="text"
                          placeholder="N° référence"
                          value={doc.ref || ''}
                          onChange={(e) => {
                            const next = [...form.kycDocs];
                            next[idx] = { ...doc, ref: e.target.value };
                            setForm({ ...form, kycDocs: next });
                          }}
                          className="liquid-input h-8 rounded-lg px-2.5 text-xs sm:col-span-4"
                        />
                        <input
                          type="date"
                          value={doc.expiresAt || ''}
                          onChange={(e) => {
                            const next = [...form.kycDocs];
                            next[idx] = { ...doc, expiresAt: e.target.value };
                            setForm({ ...form, kycDocs: next });
                          }}
                          className="liquid-input h-8 rounded-lg px-2.5 text-xs sm:col-span-3"
                        />
                        <label className="inline-flex cursor-pointer items-center justify-end gap-1.5 text-xs sm:col-span-2">
                          <input
                            type="checkbox"
                            checked={doc.verified}
                            onChange={(e) => {
                              const next = [...form.kycDocs];
                              next[idx] = { ...doc, verified: e.target.checked };
                              setForm({ ...form, kycDocs: next });
                            }}
                            className="h-4 w-4 accent-emerald-600"
                          />
                          Vérifié
                        </label>
                      </div>
                    ))}
                  </div>
                </SmartDrawer>

                <SmartDrawer
                  title="Sites desservis"
                  lastStep={form.siteIds.length > 0 ? `${form.siteIds.length} site(s)` : 'Tous les sites'}
                >
                  <div className="flex flex-wrap gap-2">
                    {(sites || [])
                      .filter((s) => !s.isArchived)
                      .map((site) => {
                        const selected = form.siteIds.includes(site.id);
                        return (
                          <button
                            key={site.id}
                            type="button"
                            onClick={() =>
                              setForm({
                                ...form,
                                siteIds: selected
                                  ? form.siteIds.filter((id) => id !== site.id)
                                  : [...form.siteIds, site.id]
                              })
                            }
                            className={`cursor-pointer rounded-xl px-3 py-1.5 text-xs font-medium ${
                              selected
                                ? 'bg-emerald-600 text-white'
                                : 'bg-[var(--surface-subtle)] text-slate-400'
                            }`}
                          >
                            {site.name}
                          </button>
                        );
                      })}
                  </div>
                </SmartDrawer>
              </div>
            </SmartDrawerGroup>

            <div className="flex shrink-0 justify-end gap-2 border-t border-[var(--surface-hairline)] bg-[var(--surface-glass)] px-6 py-3.5">
              <Button type="button" variant="ghost" onClick={() => setModalOpen(false)}>
                Annuler
              </Button>
              <Button type="submit">
                <CheckCircle2 className="h-4 w-4" /> Enregistrer le fournisseur
              </Button>
            </div>
          </form>
        )}
      </Modal>

      <ConfirmDialog
        isOpen={Boolean(supplierToDelete)}
        onClose={() => setSupplierToDelete(null)}
        onConfirm={async () => {
          if (supplierToDelete) {
            await deleteSupplier(supplierToDelete.id);
            showToast({ message: `Fournisseur « ${supplierToDelete.name} » supprimé`, type: 'info' });
          }
        }}
        title="Supprimer ce fournisseur ?"
        description="Les opérations déjà créées conserveront le nom du fournisseur dans leur historique."
        variant="destructive"
      />
    </div>
  );
}
