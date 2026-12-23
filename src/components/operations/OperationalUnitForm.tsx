import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  FileUp,
  Link2,
  Lock,
  Plus,
  Save,
  SlidersHorizontal,
  Star,
  Trash2,
  Upload
} from 'lucide-react';
import { useStore } from '../../store/useStore';
import { Button } from '../ui/button';
import { Badge } from '../ui/badge';
import {
  ALLOWED_ATTACHMENT_ACCEPT,
  CATEGORY_DOC_TYPES,
  COUNTRIES_LIST,
  buildNormalizedAttachmentName,
  isAllowedAttachmentFile,
  resolveOperationContext,
  resolveStepCategory,
  validateStepFormForCompletion
} from '../../lib/operationalUnitEngine';
import type {
  ApprovalDecisionType,
  ConsultationType,
  ConsultedSupplierEntry,
  ContractDocumentType,
  CurrencyCode,
  IncotermCode,
  KycApprovalStatusType,
  MeasureUnitType,
  NeedOriginType,
  NegotiatedPaymentTermsType,
  Objective,
  ObjectiveAttachment,
  OperationalUnitFormData,
  OperationalUnitType,
  PhysicalConformityType,
  SettlementModeType,
  TransportModeType,
  UrgencyLevelType,
  WorkflowStep
} from '../../types';

interface OperationalUnitFormProps {
  objective: Objective;
  step: WorkflowStep;
  readOnly: boolean;
  onSaveStepData: (
    stepId: string,
    nextData: OperationalUnitFormData,
    stepPatch?: Partial<Pick<WorkflowStep, 'assigneeId' | 'validatorId' | 'delegateId' | 'type'>>,
    objectiveSiteId?: string
  ) => Promise<boolean>;
  onUploadStepAttachment: (
    stepId: string,
    attachment: Omit<ObjectiveAttachment, 'id'>
  ) => Promise<void>;
}

const UNIT_TYPES: OperationalUnitType[] = [
  'Analyse',
  'Consultation',
  'Négociation',
  'Validation',
  'Contrôle',
  'Logistique',
  'Finance',
  'Administratif'
];

const NEED_ORIGINS: NeedOriginType[] = ['Stock courant', 'Nouveau projet', 'Panne / Arrêt ligne', 'CAPEX'];
const URGENCY_LEVELS: UrgencyLevelType[] = ['Standard', 'Prioritaire', 'Critique (Fast-Track)'];
const MEASURE_UNITS: MeasureUnitType[] = ['Unité', 'Tonne', 'KG', 'Litre', 'Palette', 'Lot'];
const CURRENCIES: CurrencyCode[] = ['DZD', 'EUR', 'USD'];
const APPROVAL_DECISIONS: ApprovalDecisionType[] = ['Approuvé', 'Approuvé sous réserve', 'Rejeté', 'À clarifier'];
const CONSULTATION_TYPES: ConsultationType[] = [
  'Consultation restreinte (3 devis)',
  "Appel d'offres ouvert",
  'Gré à gré'
];
const PAYMENT_TERMS: NegotiatedPaymentTermsType[] = [
  'Virement 30j',
  'Chèque',
  'Comptant',
  'LC à vue',
  'LC différée',
  'RemDoc'
];
const CONTRACT_DOC_TYPES: ContractDocumentType[] = [
  'Bon de Commande (BC)',
  'Contrat / Marché',
  'Contrat-Cadre',
  'ODS'
];
const INCOTERMS: IncotermCode[] = ['EXW', 'FCA', 'FOB', 'CFR', 'CIF', 'CIP', 'DAP', 'DDP'];
const KYC_STATUSES: KycApprovalStatusType[] = ['Favorable', 'Sous réserve', 'Défavorable'];
const TRANSPORT_MODES: TransportModeType[] = [
  'Route (Local)',
  'Maritime (Conteneur)',
  'Aérien',
  'Express (DHL/FedEx)'
];
const CONFORMITY_STATUSES: PhysicalConformityType[] = [
  'Conforme',
  'Avec réserves',
  'Non conforme (Quarantaine)'
];
const SETTLEMENT_MODES: SettlementModeType[] = [
  'Virement',
  'Chèque',
  'Caisse',
  'LC',
  'RemDoc',
  'Transfert libre'
];

const CATEGORY_FRIENDLY_LABELS: Record<string, string> = {
  Demande: 'Demande',
  Approbation: 'Validation',
  Sourcing: 'Consultation fournisseurs',
  Décision: 'Choix fournisseur',
  Contractualisation: 'Commande / Contrat',
  Conformité: 'Documents & Conformité',
  Logistique: 'Livraison & Réception',
  Finance: 'Facture & Paiement',
  Clôture: 'Clôture'
};

const URGENCY_DISPLAY_LABELS: Record<UrgencyLevelType, string> = {
  Standard: 'Normale',
  Prioritaire: 'Haute',
  'Critique (Fast-Track)': 'Urgente (prioritaire)'
};

function parseOptionalNumber(raw: string): number | undefined {
  if (raw.trim() === '') return undefined;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function PropagatedPill() {
  return (
    <span className="inline-flex items-center gap-0.5 rounded bg-blue-500/10 px-1.5 py-0.25 text-[9px] font-semibold text-blue-700">
      <Link2 className="h-2.5 w-2.5" aria-hidden="true" />
      Pré-rempli
    </span>
  );
}

function RequiredDot() {
  return <span className="text-red-500 font-bold">*</span>;
}

export function OperationalUnitForm({
  objective,
  step,
  readOnly,
  onSaveStepData,
  onUploadStepAttachment
}: OperationalUnitFormProps) {
  const {
    sites,
    users,
    suppliers,
    workflowTemplates,
    globalRules,
    comexConfig,
    currentUser,
    showToast
  } = useStore();

  const category = useMemo(() => resolveStepCategory(step), [step]);
  const ctx = useMemo(() => resolveOperationContext(objective, workflowTemplates), [objective, workflowTemplates]);
  const docOptions = CATEGORY_DOC_TYPES[category];

  const [draft, setDraft] = useState<OperationalUnitFormData>(() => ({ ...(step.stepData || {}) }));
  const [assigneeDraft, setAssigneeDraft] = useState<string>(step.assigneeId || objective.assigneeId || '');
  const [typeDraft, setTypeDraft] = useState<OperationalUnitType>(step.type || 'Administratif');
  const [siteDraft, setSiteDraft] = useState<string>(objective.siteId || '');
  const [selectedDocType, setSelectedDocType] = useState<string>(docOptions[0]?.code || 'PIECE');
  const [showStepOptions, setShowStepOptions] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [newSupplierName, setNewSupplierName] = useState('');
  const [newSupplierContact, setNewSupplierContact] = useState('');
  const [newSupplierStatus, setNewSupplierStatus] = useState<ConsultedSupplierEntry['status']>('Consulté');
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Sync draft when external propagation or step selection changes
  const externalSyncKey = `${step.id}::${step.assigneeId || objective.assigneeId || ''}::${step.type}::${objective.siteId}::${JSON.stringify(step.stepData || {})}`;
  const [prevSyncKey, setPrevSyncKey] = useState(externalSyncKey);
  if (prevSyncKey !== externalSyncKey) {
    setPrevSyncKey(externalSyncKey);
    setDraft({ ...(step.stepData || {}) });
    setAssigneeDraft(step.assigneeId || objective.assigneeId || '');
    setTypeDraft(step.type || 'Administratif');
    setSiteDraft(objective.siteId || '');
  }

  const isDirty =
    JSON.stringify(draft) !== JSON.stringify(step.stepData || {}) ||
    assigneeDraft !== (step.assigneeId || objective.assigneeId || '') ||
    typeDraft !== (step.type || 'Administratif') ||
    siteDraft !== (objective.siteId || '');

  // Live preview of validation against draft
  const draftStep: WorkflowStep = useMemo(
    () => ({ ...step, assigneeId: assigneeDraft || undefined, type: typeDraft, stepData: draft }),
    [step, assigneeDraft, typeDraft, draft]
  );
  const validation = useMemo(
    () => validateStepFormForCompletion(draftStep, objective, workflowTemplates),
    [draftStep, objective, workflowTemplates]
  );

  const stepAttachments = useMemo(() => {
    const expectedCodes = new Set(docOptions.map((d) => d.code));
    return (objective.attachments || []).filter(
      (a) => a.stepId === step.id || (a.docType && expectedCodes.has(a.docType))
    );
  }, [objective.attachments, step.id, docOptions]);

  const departments = useMemo(() => {
    const base = globalRules.departments?.length
      ? globalRules.departments
      : ['Production', 'Maintenance', 'IT / DSI', 'HSE', 'Commercial', 'Achat', 'COMEX', 'Comptabilité / Finance'];
    if (draft.costCenter && !base.includes(draft.costCenter)) {
      return [...base, draft.costCenter];
    }
    return base;
  }, [globalRules.departments, draft.costCenter]);

  const banks = useMemo(() => {
    const base = comexConfig.banks?.length
      ? comexConfig.banks
      : ['BEA', 'BNA', 'CPA', 'Société Générale Algérie', 'Natixis Algérie', 'AGB'];
    if (draft.domiciliationBank && !base.includes(draft.domiciliationBank)) {
      return [...base, draft.domiciliationBank];
    }
    return base;
  }, [comexConfig.banks, draft.domiciliationBank]);

  const activeSites = useMemo(() => (sites || []).filter((s) => !s.isArchived), [sites]);
  const currency = draft.currency || (objective.currency as CurrencyCode) || 'DZD';

  // Live computed values for immediate visual feedback
  const computedSaving = useMemo(() => {
    const baseline =
      typeof draft.offersAverageHT === 'number' && draft.offersAverageHT > 0
        ? draft.offersAverageHT
        : typeof draft.estimatedBudgetHT === 'number' && draft.estimatedBudgetHT > 0
          ? draft.estimatedBudgetHT
          : typeof objective.initialEstimateAmount === 'number' && objective.initialEstimateAmount > 0
            ? objective.initialEstimateAmount
            : undefined;
    if (baseline === undefined || typeof draft.selectedAmountHT !== 'number' || draft.selectedAmountHT <= 0) {
      return undefined;
    }
    return Math.round((baseline - draft.selectedAmountHT) * 100) / 100;
  }, [draft.offersAverageHT, draft.estimatedBudgetHT, draft.selectedAmountHT, objective.initialEstimateAmount]);

  const computedFinance = useMemo(() => {
    const ht = draft.amountHT || 0;
    const tva = draft.tvaAmount || 0;
    const stamp = draft.stampDutyAmount || 0;
    const ttc = Math.round((ht + tva + stamp) * 100) / 100;
    const retGar =
      draft.retentionGuaranteeAmount !== undefined
        ? draft.retentionGuaranteeAmount
        : typeof draft.retentionGuaranteePct === 'number' && draft.retentionGuaranteePct > 0 && ht > 0
          ? Math.round(ht * (draft.retentionGuaranteePct / 100) * 100) / 100
          : 0;
    const wht = draft.withholdingTaxAmount || 0;
    const netPayable = Math.round((ttc - wht - retGar) * 100) / 100;
    return { ttc, retGar, netPayable };
  }, [
    draft.amountHT,
    draft.tvaAmount,
    draft.stampDutyAmount,
    draft.retentionGuaranteeAmount,
    draft.retentionGuaranteePct,
    draft.withholdingTaxAmount
  ]);

  const computedLandedCost = useMemo(() => {
    const hasParts =
      (draft.fobValue || 0) > 0 ||
      (draft.freightCost || 0) > 0 ||
      (draft.insuranceCost || 0) > 0 ||
      (draft.customsDutiesDZD || 0) > 0 ||
      (draft.transitFeesDZD || 0) > 0 ||
      (draft.localTransportDZD || 0) > 0;
    if (!hasParts) return draft.totalLandedCostDZD;
    const fx = draft.appliedFxRate && draft.appliedFxRate > 0 ? draft.appliedFxRate : 1;
    const foreignPart = (draft.fobValue || 0) + (draft.freightCost || 0) + (draft.insuranceCost || 0);
    return Math.round(
      foreignPart * fx + (draft.customsDutiesDZD || 0) + (draft.transitFeesDZD || 0) + (draft.localTransportDZD || 0)
    );
  }, [
    draft.fobValue,
    draft.freightCost,
    draft.insuranceCost,
    draft.appliedFxRate,
    draft.customsDutiesDZD,
    draft.transitFeesDZD,
    draft.localTransportDZD,
    draft.totalLandedCostDZD
  ]);

  const patch = (updates: Partial<OperationalUnitFormData>) => {
    setDraft((prev) => ({ ...prev, ...updates }));
  };

  const handleSave = async () => {
    if (readOnly) return;
    setIsSaving(true);
    const enriched: OperationalUnitFormData = { ...draft };

    if (category === 'Approbation' && enriched.approvalDecision) {
      enriched.validatorRole = enriched.validatorRole || currentUser?.position || currentUser?.role || step.serviceRole;
      if (!enriched.signedAt) enriched.signedAt = new Date().toISOString();
    }
    if (category === 'Décision' && computedSaving !== undefined) {
      enriched.computedSaving = computedSaving;
    }
    if (category === 'Finance') {
      if (computedFinance.ttc > 0) enriched.amountTTC = computedFinance.ttc;
      if (computedFinance.retGar > 0 && enriched.retentionGuaranteeAmount === undefined) {
        enriched.retentionGuaranteeAmount = computedFinance.retGar;
      }
      if (computedFinance.ttc > 0) enriched.netPayableAmount = computedFinance.netPayable;
    }
    if (category === 'Clôture' && computedLandedCost !== undefined && computedLandedCost > 0) {
      enriched.totalLandedCostDZD = computedLandedCost;
    }

    const ok = await onSaveStepData(
      step.id,
      enriched,
      {
        assigneeId: assigneeDraft || undefined,
        type: typeDraft
      },
      siteDraft || undefined
    );
    setIsSaving(false);
    if (ok) {
      showToast({
        message: 'Informations enregistrées',
        type: 'success',
        durationMs: 3500
      });
    }
  };

  const processFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0 || readOnly) return;
    const files = Array.from(fileList);
    for (const file of files) {
      if (!isAllowedAttachmentFile(file.name, file.type)) {
        showToast({
          message: `Format non autorisé pour « ${file.name} » (formats acceptés : PDF, XLSX, JPG, PNG).`,
          type: 'error'
        });
        continue;
      }
      const refCode = draft.daNumber || objective.internalReference || ctx.templateCode || objective.id.slice(-6);
      const normalizedName = buildNormalizedAttachmentName(file.name, selectedDocType, refCode, category);
      const ext = file.name.split('.').pop()?.toUpperCase() || 'FILE';
      await onUploadStepAttachment(step.id, {
        name: normalizedName,
        originalName: file.name,
        url: '#',
        type: ext,
        uploadedBy: currentUser?.name || 'Inconnu',
        uploadedAt: new Date().toISOString(),
        size: file.size,
        stepId: step.id,
        docType: selectedDocType
      });
      showToast({
        message: `Pièce jointe normalisée : ${normalizedName}`,
        type: 'success',
        durationMs: 4500
      });
    }
  };

  const addConsultedSupplier = () => {
    const cleanName = newSupplierName.trim();
    if (!cleanName) return;
    const entry: ConsultedSupplierEntry = {
      id: `cs_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      name: cleanName,
      contact: newSupplierContact.trim(),
      status: newSupplierStatus
    };
    const nextList = [...(draft.consultedSuppliers || []), entry];
    const respondedCount = nextList.filter((s) => s.status === 'A répondu').length;
    patch({
      consultedSuppliers: nextList,
      offersReceivedCount:
        typeof draft.offersReceivedCount === 'number'
          ? Math.max(draft.offersReceivedCount, respondedCount)
          : respondedCount
    });
    setNewSupplierName('');
    setNewSupplierContact('');
    setNewSupplierStatus('Consulté');
  };

  const updateConsultedSupplierStatus = (id: string, status: ConsultedSupplierEntry['status']) => {
    const nextList = (draft.consultedSuppliers || []).map((s) => (s.id === id ? { ...s, status } : s));
    const respondedCount = nextList.filter((s) => s.status === 'A répondu').length;
    patch({ consultedSuppliers: nextList, offersReceivedCount: respondedCount });
  };

  const removeConsultedSupplier = (id: string) => {
    const nextList = (draft.consultedSuppliers || []).filter((s) => s.id !== id);
    const respondedCount = nextList.filter((s) => s.status === 'A répondu').length;
    patch({ consultedSuppliers: nextList, offersReceivedCount: respondedCount });
  };

  const siteLabel = (siteId?: string) => activeSites.find((s) => s.id === siteId)?.name || '—';

  const inputCls =
    'liquid-input mt-1 h-8.5 w-full rounded-lg px-2.5 text-xs text-[var(--foreground)] placeholder:text-slate-400 disabled:opacity-65';
  const labelCls = 'flex items-center gap-1 text-[11px] font-medium text-slate-300';

  return (
    <div
      data-testid={`operational-unit-form-${category.toLowerCase()}`}
      className="mt-3 space-y-3 rounded-xl border border-[var(--surface-hairline-strong)] bg-[var(--surface-glass)] p-3.5 text-xs"
    >
      {/* Form Header: Clean Category Title, Required Counter & Collapsible Step Options */}
      <div className="space-y-2 border-b border-[var(--surface-hairline)] pb-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <ClipboardCheck className="h-4 w-4 text-emerald-600" aria-hidden="true" />
            <span className="font-semibold text-[var(--foreground)]">
              Détails · {CATEGORY_FRIENDLY_LABELS[category] || category}
            </span>
            {step.requireNote && <Badge variant="default" className="text-[10px]">Note requise</Badge>}
            {step.requirePhoto && <Badge variant="success" className="text-[10px]">Photo requise</Badge>}
            {readOnly && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/12 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                <Lock className="h-2.5 w-2.5" aria-hidden="true" />
                Lecture seule
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {!readOnly && (
              <button
                type="button"
                onClick={() => setShowStepOptions((v) => !v)}
                className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-slate-400 transition-colors hover:bg-[var(--surface-subtle)] hover:text-[var(--foreground)]"
              >
                <SlidersHorizontal className="h-3 w-3" aria-hidden="true" />
                {showStepOptions ? 'Masquer options' : 'Responsable / Site'}
              </button>
            )}
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold tabular-nums ${
                validation.valid
                  ? 'bg-emerald-500/12 text-emerald-700'
                  : 'bg-amber-500/15 text-amber-800'
              }`}
            >
              {validation.filledRequiredCount}/{validation.totalRequiredCount} complétés
            </span>
          </div>
        </div>

        {showStepOptions && (
          <div className="flex flex-wrap items-center gap-2 rounded-lg bg-[var(--surface-subtle)] p-2">
            <label className="flex items-center gap-1.5 text-[11px] text-slate-400">
              <span>Responsable :</span>
              <select
                disabled={readOnly}
                aria-label={`Responsable de l'étape ${step.title}`}
                value={assigneeDraft}
                onChange={(e) => setAssigneeDraft(e.target.value)}
                className="liquid-input h-7 rounded-lg px-2 text-[11px] font-medium text-[var(--foreground)]"
              >
                <option value="">Non assigné</option>
                {(users || []).map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-1.5 text-[11px] text-slate-400">
              <span>Catégorie :</span>
              <select
                disabled={readOnly}
                aria-label={`Type métier de l'étape ${step.title}`}
                value={typeDraft}
                onChange={(e) => setTypeDraft(e.target.value as OperationalUnitType)}
                className="liquid-input h-7 rounded-lg px-2 text-[11px] font-medium text-[var(--foreground)]"
              >
                {UNIT_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-1.5 text-[11px] text-slate-400">
              <span>Site :</span>
              <select
                disabled={readOnly}
                aria-label={`Site de l'étape ${step.title}`}
                value={siteDraft}
                onChange={(e) => {
                  setSiteDraft(e.target.value);
                  if (category === 'Demande') {
                    patch({ requesterSiteId: e.target.value });
                  }
                }}
                className="liquid-input h-7 max-w-[190px] rounded-lg px-2 text-[11px] font-medium text-[var(--foreground)]"
              >
                <option value="">Sélectionner…</option>
                {activeSites.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
        )}
      </div>

      {/* Live Business Alerts & Warnings */}
      {(validation.alerts.length > 0 || validation.warnings.length > 0) && (
        <div className="space-y-1.5">
          {validation.alerts.map((msg, i) => (
            <div
              key={`al_${i}`}
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-red-500/30 bg-red-500/10 px-2.5 py-1.5 text-[11px] font-medium text-red-700"
            >
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{msg}</span>
            </div>
          ))}
          {validation.warnings.map((msg, i) => (
            <div
              key={`wn_${i}`}
              className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-[11px] font-medium text-amber-800"
            >
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{msg}</span>
            </div>
          ))}
        </div>
      )}

      {/* =====================================================================
          CATÉGORIE A : DEMANDE
         ===================================================================== */}
      {category === 'Demande' && (
        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <div>
              <label className={labelCls}>
                N° Demande d’Achat (DA) <RequiredDot />
              </label>
              <input
                type="text"
                disabled={readOnly}
                value={draft.daNumber || ''}
                onChange={(e) => patch({ daNumber: e.target.value })}
                placeholder="Ex. DA-2026-0042 / Odoo"
                className={`${inputCls} font-mono`}
              />
            </div>
            <div>
              <label className={labelCls}>
                Site demandeur <RequiredDot />
              </label>
              <select
                disabled={readOnly}
                value={draft.requesterSiteId || objective.siteId || ''}
                onChange={(e) => patch({ requesterSiteId: e.target.value })}
                className={inputCls}
              >
                <option value="">Sélectionner un site…</option>
                {activeSites.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls}>
                Centre de coût / Département <RequiredDot />
              </label>
              <select
                disabled={readOnly}
                value={draft.costCenter || objective.department || ''}
                onChange={(e) => patch({ costCenter: e.target.value })}
                className={inputCls}
              >
                <option value="">Sélectionner…</option>
                {departments.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div>
              <span className={labelCls}>
                Origine du besoin <RequiredDot />
              </span>
              <div className="mt-1 flex flex-wrap gap-1.5">
                {NEED_ORIGINS.map((orig) => (
                  <button
                    key={orig}
                    type="button"
                    disabled={readOnly}
                    onClick={() => patch({ needOrigin: orig })}
                    className={`cursor-pointer rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                      draft.needOrigin === orig
                        ? 'border-emerald-600 bg-emerald-600 text-white'
                        : 'border-[var(--surface-hairline-strong)] bg-white text-[var(--foreground)] hover:bg-[var(--surface-subtle)]'
                    }`}
                  >
                    {orig}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className={labelCls}>
                Niveau d’urgence <RequiredDot />
              </label>
              <select
                disabled={readOnly}
                value={draft.urgencyLevel || 'Standard'}
                onChange={(e) => patch({ urgencyLevel: e.target.value as UrgencyLevelType })}
                className={inputCls}
              >
                {URGENCY_LEVELS.map((u) => (
                  <option key={u} value={u}>
                    {URGENCY_DISPLAY_LABELS[u]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className={labelCls}>
              Désignation & Spécifications techniques <RequiredDot />
            </label>
            <textarea
              disabled={readOnly}
              rows={2}
              value={draft.specifications || ''}
              onChange={(e) => patch({ specifications: e.target.value })}
              placeholder="Référence fabricant, dimensions, tolérances techniques, livrables attendus…"
              className="liquid-input mt-1 w-full rounded-lg p-2.5 text-xs text-[var(--foreground)] placeholder:text-slate-400"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
            <div>
              <label className={labelCls}>
                Quantité <RequiredDot />
              </label>
              <input
                type="number"
                min={0}
                step="any"
                disabled={readOnly}
                value={draft.requestedQty ?? ''}
                onChange={(e) => patch({ requestedQty: parseOptionalNumber(e.target.value) })}
                placeholder="Ex. 10"
                className={`${inputCls} text-right tabular-nums`}
              />
            </div>
            <div>
              <label className={labelCls}>
                Unité <RequiredDot />
              </label>
              <select
                disabled={readOnly}
                value={draft.requestedUnit || ''}
                onChange={(e) => patch({ requestedUnit: e.target.value as MeasureUnitType })}
                className={inputCls}
              >
                <option value="">Choisir…</option>
                {MEASURE_UNITS.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls}>
                Budget estimé HT <RequiredDot />
              </label>
              <input
                type="number"
                min={0}
                step="any"
                disabled={readOnly}
                value={draft.estimatedBudgetHT ?? ''}
                onChange={(e) => patch({ estimatedBudgetHT: parseOptionalNumber(e.target.value) })}
                placeholder="0.00"
                className={`${inputCls} text-right tabular-nums`}
              />
            </div>
            <div>
              <label className={labelCls}>
                Devise <RequiredDot />
              </label>
              <select
                disabled={readOnly}
                value={draft.currency || currency}
                onChange={(e) => patch({ currency: e.target.value as CurrencyCode })}
                className={inputCls}
              >
                {CURRENCIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls}>
                Date besoin souhaitée <RequiredDot />
              </label>
              <input
                type="date"
                disabled={readOnly}
                value={draft.desiredNeedDate || ''}
                onChange={(e) => patch({ desiredNeedDate: e.target.value })}
                className={inputCls}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2.5 rounded-lg bg-[var(--surface-subtle)] p-2.5 sm:grid-cols-2">
            <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-[var(--foreground)]">
              <input
                type="checkbox"
                disabled={readOnly}
                checked={Boolean(draft.stockVerified)}
                onChange={(e) => patch({ stockVerified: e.target.checked })}
                className="h-4 w-4 accent-emerald-600"
              />
              Stock ERP vérifié
            </label>
            {draft.stockVerified && (
              <div className="flex items-center gap-2">
                <label className="text-[11px] text-slate-400">Qté dispo en stock :</label>
                <input
                  type="number"
                  min={0}
                  disabled={readOnly}
                  value={draft.availableStockQty ?? 0}
                  onChange={(e) => patch({ availableStockQty: parseOptionalNumber(e.target.value) ?? 0 })}
                  className="liquid-input h-7 w-24 rounded-lg px-2 text-right text-xs tabular-nums"
                />
              </div>
            )}
          </div>

          {draft.urgencyLevel === 'Critique (Fast-Track)' && (
            <div>
              <label className={`${labelCls} text-red-700`}>
                Justification d’urgence (impact arrêt production / coût) <RequiredDot />
              </label>
              <textarea
                disabled={readOnly}
                rows={2}
                value={draft.urgencyJustification || ''}
                onChange={(e) => patch({ urgencyJustification: e.target.value })}
                placeholder="Documentez l'impact opérationnel (arrêt machine, sécurité HSE, perte horaire)…"
                className="liquid-input mt-1 w-full rounded-lg border-red-500/35 p-2.5 text-xs"
              />
            </div>
          )}
        </div>
      )}

      {/* =====================================================================
          CATÉGORIE B : APPROBATION
         ===================================================================== */}
      {category === 'Approbation' && (
        <div className="space-y-3">
          {/* Propagated Demande summary (Zero double entry) */}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg bg-blue-500/[0.06] px-3 py-2 text-[11px] text-slate-300">
            <PropagatedPill />
            <span>
              <strong>Site :</strong> {siteLabel(draft.requesterSiteId || objective.siteId)}
            </span>
            <span>
              <strong>Centre coût :</strong> {draft.costCenter || objective.department}
            </span>
            {draft.requestedQty !== undefined && (
              <span>
                <strong>Qté :</strong> {draft.requestedQty} {draft.requestedUnit || ''}
              </span>
            )}
            {draft.estimatedBudgetHT !== undefined && (
              <span className="tabular-nums">
                <strong>Budget DA :</strong> {draft.estimatedBudgetHT.toLocaleString('fr-FR')} {currency}
              </span>
            )}
          </div>

          <div>
            <span className={labelCls}>
              Décision de validation <RequiredDot />
            </span>
            <div className="mt-1 flex flex-wrap gap-1.5">
              {APPROVAL_DECISIONS.map((dec) => (
                <button
                  key={dec}
                  type="button"
                  disabled={readOnly}
                  onClick={() =>
                    patch({
                      approvalDecision: dec,
                      validatorRole: draft.validatorRole || currentUser?.position || currentUser?.role || step.serviceRole,
                      signedAt: new Date().toISOString()
                    })
                  }
                  className={`cursor-pointer rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                    draft.approvalDecision === dec
                      ? dec === 'Rejeté'
                        ? 'border-red-600 bg-red-600 text-white'
                        : dec === 'Approuvé sous réserve'
                          ? 'border-amber-600 bg-amber-600 text-white'
                          : 'border-emerald-600 bg-emerald-600 text-white'
                      : 'border-[var(--surface-hairline-strong)] bg-white text-[var(--foreground)] hover:bg-[var(--surface-subtle)]'
                  }`}
                >
                  {dec}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <div>
              <label className={labelCls}>Rôle du valideur (auto)</label>
              <input
                type="text"
                readOnly
                value={draft.validatorRole || currentUser?.position || currentUser?.role || step.serviceRole || ''}
                className={`${inputCls} bg-[var(--surface-subtle)]`}
              />
            </div>
            <div>
              <label className={labelCls}>
                Budget validé / Plafond HT ({currency}) <RequiredDot /> <PropagatedPill />
              </label>
              <input
                type="number"
                min={0}
                step="any"
                disabled={readOnly}
                value={draft.approvedBudgetHT ?? ''}
                onChange={(e) => patch({ approvedBudgetHT: parseOptionalNumber(e.target.value) })}
                className={`${inputCls} text-right tabular-nums`}
              />
            </div>
            <div>
              <label className={labelCls}>Date & heure de signature (auto)</label>
              <input
                type="text"
                readOnly
                value={draft.signedAt ? new Date(draft.signedAt).toLocaleString('fr-FR') : 'Horodaté à la validation'}
                className={`${inputCls} bg-[var(--surface-subtle)] font-mono text-[11px]`}
              />
            </div>
          </div>

          <label className="flex cursor-pointer items-center gap-2 rounded-lg bg-[var(--surface-subtle)] px-3 py-2 text-xs font-medium text-[var(--foreground)]">
            <input
              type="checkbox"
              disabled={readOnly}
              checked={Boolean(draft.waiverThreeQuotes)}
              onChange={(e) => patch({ waiverThreeQuotes: e.target.checked })}
              className="h-4 w-4 accent-emerald-600"
            />
            Dérogation 3 devis (achat direct / fournisseur unique / urgence Fast-Track)
          </label>

          <div>
            <label className={labelCls}>
              Motif de la décision / réserve / dérogation
              {(draft.approvalDecision === 'Rejeté' ||
                draft.approvalDecision === 'Approuvé sous réserve' ||
                draft.waiverThreeQuotes) && <RequiredDot />}
            </label>
            <textarea
              disabled={readOnly}
              rows={2}
              value={draft.decisionReason || ''}
              onChange={(e) => patch({ decisionReason: e.target.value })}
              placeholder="Obligatoire si Rejeté, Approuvé sous réserve ou Dérogation cochée…"
              className="liquid-input mt-1 w-full rounded-lg p-2.5 text-xs"
            />
          </div>
        </div>
      )}

      {/* =====================================================================
          CATÉGORIE C : SOURCING
         ===================================================================== */}
      {category === 'Sourcing' && (
        <div className="space-y-3">
          {/* Propagated Demande context */}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg bg-blue-500/[0.06] px-3 py-2 text-[11px] text-slate-300">
            <PropagatedPill />
            <span>
              <strong>Site :</strong> {siteLabel(draft.requesterSiteId || objective.siteId)}
            </span>
            <span>
              <strong>Centre coût :</strong> {draft.costCenter || objective.department}
            </span>
            {draft.requestedQty !== undefined && (
              <span>
                <strong>Qté :</strong> {draft.requestedQty} {draft.requestedUnit || ''}
              </span>
            )}
            {draft.estimatedBudgetHT !== undefined && (
              <span className="tabular-nums">
                <strong>Budget estimé :</strong> {draft.estimatedBudgetHT.toLocaleString('fr-FR')} {currency}
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-4">
            <div className="sm:col-span-2">
              <label className={labelCls}>
                Type de consultation <RequiredDot />
              </label>
              <select
                disabled={readOnly}
                value={draft.consultationType || ''}
                onChange={(e) => patch({ consultationType: e.target.value as ConsultationType })}
                className={inputCls}
              >
                <option value="">Sélectionner…</option>
                {CONSULTATION_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls}>
                Date d’envoi des RFQ <RequiredDot />
              </label>
              <input
                type="date"
                disabled={readOnly}
                value={draft.rfqSentDate || ''}
                onChange={(e) => patch({ rfqSentDate: e.target.value })}
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>
                Date limite offres (rappel J-1) <RequiredDot />
              </label>
              <input
                type="date"
                disabled={readOnly}
                value={draft.offerDeadlineDate || ''}
                onChange={(e) => patch({ offerDeadlineDate: e.target.value })}
                className={inputCls}
              />
            </div>
          </div>

          {/* Repeatable Consulted Suppliers Table */}
          <div className="space-y-2 rounded-lg border border-[var(--surface-hairline)] p-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-[var(--foreground)]">
                Fournisseurs consultés ({(draft.consultedSuppliers || []).length}) <RequiredDot />
              </span>
              <span className="text-[10px] text-slate-400">
                A répondu : {(draft.consultedSuppliers || []).filter((s) => s.status === 'A répondu').length}
              </span>
            </div>

            {(draft.consultedSuppliers || []).length > 0 && (
              <div className="space-y-1.5">
                {(draft.consultedSuppliers || []).map((entry) => (
                  <div
                    key={entry.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[var(--surface-subtle)] px-2.5 py-1.5"
                  >
                    <div className="min-w-0 flex-1">
                      <span className="font-semibold text-[var(--foreground)]">{entry.name}</span>
                      {entry.contact && <span className="ml-2 text-[11px] text-slate-400">{entry.contact}</span>}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <select
                        disabled={readOnly}
                        value={entry.status}
                        onChange={(e) =>
                          updateConsultedSupplierStatus(entry.id, e.target.value as ConsultedSupplierEntry['status'])
                        }
                        className="liquid-input h-7 rounded-md px-2 text-[11px]"
                      >
                        <option value="Consulté">Consulté</option>
                        <option value="A répondu">A répondu</option>
                        <option value="Décliné">Décliné</option>
                      </select>
                      {!readOnly && (
                        <button
                          type="button"
                          onClick={() => removeConsultedSupplier(entry.id)}
                          aria-label={`Retirer ${entry.name}`}
                          className="cursor-pointer rounded p-1 text-slate-400 hover:bg-red-500/10 hover:text-red-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {!readOnly && (
              <div className="grid grid-cols-1 gap-1.5 pt-1 sm:grid-cols-12">
                <input
                  type="text"
                  placeholder="Nom fournisseur *"
                  value={newSupplierName}
                  onChange={(e) => setNewSupplierName(e.target.value)}
                  className="liquid-input h-8 rounded-lg px-2 text-xs sm:col-span-4"
                />
                <input
                  type="text"
                  placeholder="Email / Tél contact"
                  value={newSupplierContact}
                  onChange={(e) => setNewSupplierContact(e.target.value)}
                  className="liquid-input h-8 rounded-lg px-2 text-xs sm:col-span-4"
                />
                <select
                  value={newSupplierStatus}
                  onChange={(e) => setNewSupplierStatus(e.target.value as ConsultedSupplierEntry['status'])}
                  className="liquid-input h-8 rounded-lg px-2 text-xs sm:col-span-2"
                >
                  <option value="Consulté">Consulté</option>
                  <option value="A répondu">A répondu</option>
                  <option value="Décliné">Décliné</option>
                </select>
                <Button type="button" size="sm" onClick={addConsultedSupplier} className="h-8 sm:col-span-2">
                  <Plus className="h-3.5 w-3.5" /> Ajouter
                </Button>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <div>
              <label className={labelCls}>
                Nombre d’offres reçues <RequiredDot />
              </label>
              <input
                type="number"
                min={0}
                disabled={readOnly}
                value={draft.offersReceivedCount ?? ''}
                onChange={(e) => patch({ offersReceivedCount: parseOptionalNumber(e.target.value) })}
                className={`${inputCls} text-right tabular-nums`}
              />
            </div>
            <div className="flex items-end pb-1">
              <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-[var(--foreground)]">
                <input
                  type="checkbox"
                  disabled={readOnly}
                  checked={Boolean(draft.siteVisitDone)}
                  onChange={(e) => patch({ siteVisitDone: e.target.checked })}
                  className="h-4 w-4 accent-emerald-600"
                />
                Visite technique réalisée
              </label>
            </div>
            {draft.siteVisitDone && (
              <div>
                <label className={labelCls}>Date de visite technique</label>
                <input
                  type="date"
                  disabled={readOnly}
                  value={draft.siteVisitDate || ''}
                  onChange={(e) => patch({ siteVisitDate: e.target.value })}
                  className={inputCls}
                />
              </div>
            )}
          </div>
        </div>
      )}

      {/* =====================================================================
          CATÉGORIE D : DÉCISION
         ===================================================================== */}
      {category === 'Décision' && (
        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <div>
              <label className={labelCls}>
                Fournisseur retenu <RequiredDot />
              </label>
              <input
                type="text"
                list={`suppliers-list-${step.id}`}
                disabled={readOnly}
                value={draft.selectedSupplierName || ''}
                onChange={(e) => {
                  const val = e.target.value;
                  const match = (suppliers || []).find((s) => s.name.toLowerCase() === val.trim().toLowerCase());
                  patch({
                    selectedSupplierName: val,
                    selectedSupplierId: match?.id,
                    ...(match?.country ? { supplierCountry: match.country } : {})
                  });
                }}
                placeholder="Sélectionner ou saisir…"
                className={inputCls}
              />
              <datalist id={`suppliers-list-${step.id}`}>
                {(suppliers || []).map((s) => (
                  <option key={s.id} value={s.name} />
                ))}
              </datalist>
            </div>
            <div>
              <label className={labelCls}>
                Pays d’origine du fournisseur <RequiredDot />
              </label>
              <select
                disabled={readOnly}
                value={draft.supplierCountry || ''}
                onChange={(e) => patch({ supplierCountry: e.target.value })}
                className={inputCls}
              >
                <option value="">Sélectionner…</option>
                {COUNTRIES_LIST.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls}>
                Conditions de paiement négociées <RequiredDot />
              </label>
              <select
                disabled={readOnly}
                value={draft.negotiatedPaymentTerms || ''}
                onChange={(e) =>
                  patch({ negotiatedPaymentTerms: e.target.value as NegotiatedPaymentTermsType })
                }
                className={inputCls}
              >
                <option value="">Sélectionner…</option>
                {PAYMENT_TERMS.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div>
              <label className={labelCls}>
                Montant retenu HT <RequiredDot />
              </label>
              <input
                type="number"
                min={0}
                step="any"
                disabled={readOnly}
                value={draft.selectedAmountHT ?? ''}
                onChange={(e) => patch({ selectedAmountHT: parseOptionalNumber(e.target.value) })}
                className={`${inputCls} text-right tabular-nums`}
              />
            </div>
            <div>
              <label className={labelCls}>Devise</label>
              <select
                disabled={readOnly}
                value={draft.currency || currency}
                onChange={(e) => patch({ currency: e.target.value as CurrencyCode })}
                className={inputCls}
              >
                {CURRENCIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls}>Moyenne offres HT (base Saving)</label>
              <input
                type="number"
                min={0}
                step="any"
                disabled={readOnly}
                value={draft.offersAverageHT ?? ''}
                onChange={(e) => patch({ offersAverageHT: parseOptionalNumber(e.target.value) })}
                placeholder={draft.estimatedBudgetHT ? `Défaut DA: ${draft.estimatedBudgetHT}` : 'Optionnel'}
                className={`${inputCls} text-right tabular-nums`}
              />
            </div>
            <div className="rounded-lg bg-emerald-500/10 px-2.5 py-1.5">
              <span className="text-[10px] font-semibold uppercase text-emerald-700">Économie (Saving)</span>
              <p
                className={`mt-0.5 text-sm font-bold tabular-nums ${
                  computedSaving !== undefined && computedSaving < 0 ? 'text-red-600' : 'text-emerald-700'
                }`}
              >
                {computedSaving !== undefined
                  ? `${computedSaving >= 0 ? '+' : ''}${computedSaving.toLocaleString('fr-FR')} ${draft.currency || currency}`
                  : '—'}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div>
              <label className={labelCls}>
                Délai livraison promis (j) <RequiredDot />
              </label>
              <input
                type="number"
                min={1}
                disabled={readOnly}
                value={draft.promisedDeliveryDays ?? ''}
                onChange={(e) => patch({ promisedDeliveryDays: parseOptionalNumber(e.target.value) })}
                className={`${inputCls} text-right tabular-nums`}
              />
            </div>
            <div>
              <label className={labelCls}>Garantie proposée (mois)</label>
              <input
                type="number"
                min={0}
                disabled={readOnly}
                value={draft.warrantyMonths ?? ''}
                onChange={(e) => patch({ warrantyMonths: parseOptionalNumber(e.target.value) })}
                placeholder="Ex. 12"
                className={`${inputCls} text-right tabular-nums`}
              />
            </div>
            <div>
              <label className={labelCls}>Note technique (0–100)</label>
              <input
                type="number"
                min={0}
                max={100}
                disabled={readOnly}
                value={draft.technicalScore ?? ''}
                onChange={(e) => patch({ technicalScore: parseOptionalNumber(e.target.value) })}
                className={`${inputCls} text-right tabular-nums`}
              />
            </div>
            <div>
              <label className={labelCls}>Note financière (0–100)</label>
              <input
                type="number"
                min={0}
                max={100}
                disabled={readOnly}
                value={draft.financialScore ?? ''}
                onChange={(e) => patch({ financialScore: parseOptionalNumber(e.target.value) })}
                className={`${inputCls} text-right tabular-nums`}
              />
            </div>
          </div>

          <div className="space-y-2">
            <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-[var(--foreground)]">
              <input
                type="checkbox"
                disabled={readOnly}
                checked={draft.isLowestBidder !== false}
                onChange={(e) => patch({ isLowestBidder: e.target.checked })}
                className="h-4 w-4 accent-emerald-600"
              />
              Le fournisseur retenu est le moins-disant
            </label>
            {draft.isLowestBidder === false && (
              <div>
                <label className={labelCls}>
                  Justification du choix (mieux-disant / hors moins-disant) <RequiredDot />
                </label>
                <textarea
                  disabled={readOnly}
                  rows={2}
                  value={draft.choiceJustification || ''}
                  onChange={(e) => patch({ choiceJustification: e.target.value })}
                  placeholder="Expliquez les critères techniques, délai ou SAV justifiant cet écart…"
                  className="liquid-input mt-1 w-full rounded-lg p-2.5 text-xs"
                />
              </div>
            )}
          </div>
        </div>
      )}

      {/* =====================================================================
          CATÉGORIE E : CONTRACTUALISATION
         ===================================================================== */}
      {category === 'Contractualisation' && (
        <div className="space-y-3">
          {draft.selectedSupplierName && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg bg-blue-500/[0.06] px-3 py-2 text-[11px] text-slate-300">
              <PropagatedPill />
              <span>
                <strong>Fournisseur :</strong> {draft.selectedSupplierName}
              </span>
              {draft.negotiatedPaymentTerms && (
                <span>
                  <strong>Paiement :</strong> {draft.negotiatedPaymentTerms}
                </span>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <div>
              <label className={labelCls}>
                Type de document <RequiredDot />
              </label>
              <select
                disabled={readOnly}
                value={draft.contractDocType || ''}
                onChange={(e) => patch({ contractDocType: e.target.value as ContractDocumentType })}
                className={inputCls}
              >
                <option value="">Sélectionner…</option>
                {CONTRACT_DOC_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls}>
                N° BC / N° Contrat (Odoo) <RequiredDot />
              </label>
              <input
                type="text"
                disabled={readOnly}
                value={draft.poOrContractNumber || ''}
                onChange={(e) => patch({ poOrContractNumber: e.target.value })}
                placeholder="Ex. PO-2026-0188"
                className={`${inputCls} font-mono`}
              />
            </div>
            <div>
              <label className={labelCls}>
                Montant ferme engagé HT ({currency}) <RequiredDot /> <PropagatedPill />
              </label>
              <input
                type="number"
                min={0}
                step="any"
                disabled={readOnly}
                value={draft.committedAmountHT ?? ''}
                onChange={(e) => patch({ committedAmountHT: parseOptionalNumber(e.target.value) })}
                className={`${inputCls} text-right tabular-nums`}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-4">
            <div>
              <label className={labelCls}>
                Date d’émission <RequiredDot />
              </label>
              <input
                type="date"
                disabled={readOnly}
                value={draft.issueDate || ''}
                onChange={(e) => patch({ issueDate: e.target.value })}
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>
                Date livraison / fin prévue <RequiredDot />
              </label>
              <input
                type="date"
                disabled={readOnly}
                value={draft.expectedDeliveryDate || ''}
                onChange={(e) => patch({ expectedDeliveryDate: e.target.value })}
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Retenue de garantie (%)</label>
              <input
                type="number"
                min={0}
                max={100}
                step="0.5"
                disabled={readOnly}
                value={draft.retentionGuaranteePct ?? ''}
                onChange={(e) => patch({ retentionGuaranteePct: parseOptionalNumber(e.target.value) })}
                placeholder="Ex. 5 ou 10"
                className={`${inputCls} text-right tabular-nums`}
              />
            </div>
            <div>
              <label className={labelCls}>Pénalités de retard prévues</label>
              <input
                type="text"
                disabled={readOnly}
                value={draft.delayPenalties || ''}
                onChange={(e) => patch({ delayPenalties: e.target.value })}
                placeholder="0.5% / sem., plafonné 10%"
                className={inputCls}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2.5 rounded-lg bg-[var(--surface-subtle)] p-2.5 sm:grid-cols-3">
            <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-[var(--foreground)]">
              <input
                type="checkbox"
                disabled={readOnly}
                checked={Boolean(draft.fiscalIdsVerified)}
                onChange={(e) => patch({ fiscalIdsVerified: e.target.checked })}
                className="h-4 w-4 accent-emerald-600"
              />
              Identifiants fiscaux vérifiés (RC, NIF, NIS, AI) {ctx.isLocal && <RequiredDot />}
            </label>
            <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-[var(--foreground)]">
              <input
                type="checkbox"
                disabled={readOnly}
                checked={Boolean(draft.supplierAckReceived)}
                onChange={(e) => patch({ supplierAckReceived: e.target.checked })}
                className="h-4 w-4 accent-emerald-600"
              />
              Accusé de réception fournisseur reçu <RequiredDot />
            </label>
            {draft.supplierAckReceived && (
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] text-slate-400">Date AR :</span>
                <input
                  type="date"
                  disabled={readOnly}
                  value={draft.supplierAckDate || ''}
                  onChange={(e) => patch({ supplierAckDate: e.target.value })}
                  className="liquid-input h-7 flex-1 rounded-lg px-2 text-xs"
                />
              </div>
            )}
          </div>
        </div>
      )}

      {/* =====================================================================
          CATÉGORIE F : CONFORMITÉ
         ===================================================================== */}
      {category === 'Conformité' && (
        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <div>
              <label className={labelCls}>
                Code HS (8–10 chiffres) {ctx.isComex && <RequiredDot />}
              </label>
              <input
                type="text"
                disabled={readOnly}
                value={draft.hsCode || ''}
                onChange={(e) => patch({ hsCode: e.target.value })}
                placeholder="Ex. 3824.40.00"
                className={`${inputCls} font-mono`}
              />
            </div>
            <div>
              <label className={labelCls}>
                Incoterm {ctx.isComex && <RequiredDot />}
              </label>
              <select
                disabled={readOnly}
                value={draft.incoterm || ''}
                onChange={(e) => patch({ incoterm: e.target.value as IncotermCode })}
                className={inputCls}
              >
                <option value="">Sélectionner…</option>
                {INCOTERMS.map((i) => (
                  <option key={i} value={i}>
                    {i}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls}>
                Pays d’origine marchandise {ctx.isComex && <RequiredDot />}
              </label>
              <select
                disabled={readOnly}
                value={draft.goodsOriginCountry || ''}
                onChange={(e) => patch({ goodsOriginCountry: e.target.value })}
                className={inputCls}
              >
                <option value="">Sélectionner…</option>
                {COUNTRIES_LIST.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2.5 rounded-lg bg-[var(--surface-subtle)] p-2.5 sm:grid-cols-3">
            <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-[var(--foreground)]">
              <input
                type="checkbox"
                disabled={readOnly}
                checked={Boolean(draft.preAuthRequired)}
                onChange={(e) => patch({ preAuthRequired: e.target.checked })}
                className="h-4 w-4 accent-emerald-600"
              />
              Pré-autorisation / Licence requise
            </label>
            <input
              type="text"
              disabled={readOnly || !draft.preAuthRequired}
              value={draft.preAuthAuthority || ''}
              onChange={(e) => patch({ preAuthAuthority: e.target.value })}
              placeholder="Autorité (Algex, Ministère Industrie…)"
              className="liquid-input h-8 rounded-lg px-2 text-xs disabled:opacity-50"
            />
            <input
              type="text"
              disabled={readOnly || !draft.preAuthRequired}
              value={draft.licenseNumber || ''}
              onChange={(e) => patch({ licenseNumber: e.target.value })}
              placeholder={draft.preAuthRequired ? 'N° Licence / Autorisation *' : 'N° Licence'}
              className="liquid-input h-8 rounded-lg px-2 font-mono text-xs disabled:opacity-50"
            />
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div>
              <label className={labelCls}>
                Statut KYC / Homologation {ctx.isSupplierOnboarding && <RequiredDot />}
              </label>
              <select
                disabled={readOnly}
                value={draft.kycStatus || ''}
                onChange={(e) => patch({ kycStatus: e.target.value as KycApprovalStatusType })}
                className={inputCls}
              >
                <option value="">Sélectionner…</option>
                {KYC_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls}>Date d’expiration / échéance légale (alerte J-30)</label>
              <input
                type="date"
                disabled={readOnly}
                value={draft.legalExpiryDate || ''}
                onChange={(e) => patch({ legalExpiryDate: e.target.value })}
                className={inputCls}
              />
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          CATÉGORIE G : LOGISTIQUE
         ===================================================================== */}
      {category === 'Logistique' && (
        <div className="space-y-3">
          {(draft.poOrContractNumber || draft.expectedDeliveryDate) && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg bg-blue-500/[0.06] px-3 py-2 text-[11px] text-slate-300">
              <PropagatedPill />
              {draft.poOrContractNumber && (
                <span>
                  <strong>N° BC / Contrat :</strong> <span className="font-mono">{draft.poOrContractNumber}</span>
                </span>
              )}
              {draft.expectedDeliveryDate && (
                <span>
                  <strong>Livraison prévue :</strong> {draft.expectedDeliveryDate}
                </span>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <div>
              <label className={labelCls}>
                Site de livraison / dépotage <RequiredDot />
              </label>
              <select
                disabled={readOnly}
                value={draft.deliverySiteId || objective.siteId || ''}
                onChange={(e) => patch({ deliverySiteId: e.target.value })}
                className={inputCls}
              >
                <option value="">Sélectionner…</option>
                {activeSites.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls}>
                Mode de transport <RequiredDot />
              </label>
              <select
                disabled={readOnly}
                value={draft.transportMode || ''}
                onChange={(e) => patch({ transportMode: e.target.value as TransportModeType })}
                className={inputCls}
              >
                <option value="">Sélectionner…</option>
                {TRANSPORT_MODES.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls}>
                Transporteur / Compagnie / Transitaire <RequiredDot />
              </label>
              <input
                type="text"
                disabled={readOnly}
                value={draft.carrierOrForwarder || ''}
                onChange={(e) => patch({ carrierOrForwarder: e.target.value })}
                placeholder="Nom prestataire / transitaire agréé"
                className={inputCls}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div>
              <label className={labelCls}>
                N° BL (Livraison) {ctx.isLocal && <RequiredDot />}
              </label>
              <input
                type="text"
                disabled={readOnly}
                value={draft.blNumber || ''}
                onChange={(e) => patch({ blNumber: e.target.value })}
                className={`${inputCls} font-mono`}
              />
            </div>
            <div>
              <label className={labelCls}>
                N° BR (Réception) {ctx.isLocal && <RequiredDot />}
              </label>
              <input
                type="text"
                disabled={readOnly}
                value={draft.brNumber || ''}
                onChange={(e) => patch({ brNumber: e.target.value })}
                className={`${inputCls} font-mono`}
              />
            </div>
            <div>
              <label className={labelCls}>
                Date de réception effective <RequiredDot />
              </label>
              <input
                type="date"
                disabled={readOnly}
                value={draft.actualReceptionDate || ''}
                onChange={(e) => patch({ actualReceptionDate: e.target.value })}
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>N° Conteneur(s) & Plomb</label>
              <input
                type="text"
                disabled={readOnly}
                value={draft.containerAndSeal || ''}
                onChange={(e) => patch({ containerAndSeal: e.target.value })}
                placeholder="Ex. MSCU1234567"
                className={`${inputCls} font-mono`}
              />
            </div>
          </div>

          {ctx.isComex && (
            <div className="grid grid-cols-2 gap-2.5 rounded-lg border border-violet-500/20 bg-violet-500/[0.04] p-2.5 sm:grid-cols-3">
              <div>
                <label className={labelCls}>
                  N° B/L (Connaissement) / LTA <RequiredDot />
                </label>
                <input
                  type="text"
                  disabled={readOnly}
                  value={draft.blOrAwbNumber || ''}
                  onChange={(e) => patch({ blOrAwbNumber: e.target.value })}
                  className={`${inputCls} font-mono`}
                />
              </div>
              <div>
                <label className={labelCls}>
                  Port / Aéroport embarquement <RequiredDot />
                </label>
                <input
                  type="text"
                  disabled={readOnly}
                  value={draft.loadingPort || ''}
                  onChange={(e) => patch({ loadingPort: e.target.value })}
                  placeholder="Ex. Valence"
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>
                  Port / Aéroport d’arrivée <RequiredDot />
                </label>
                <input
                  type="text"
                  disabled={readOnly}
                  value={draft.arrivalPort || ''}
                  onChange={(e) => patch({ arrivalPort: e.target.value })}
                  placeholder="Ex. Oran / Alger"
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>
                  Date ETA (arrivée estimée) <RequiredDot />
                </label>
                <input
                  type="date"
                  disabled={readOnly}
                  value={draft.etaDate || ''}
                  onChange={(e) => patch({ etaDate: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>
                  N° Déclaration Douane (D10) <RequiredDot />
                </label>
                <input
                  type="text"
                  disabled={readOnly}
                  value={draft.d10Number || ''}
                  onChange={(e) => patch({ d10Number: e.target.value })}
                  className={`${inputCls} font-mono`}
                />
              </div>
              <div>
                <label className={labelCls}>
                  Date Bon à Enlever (BAE) <RequiredDot />
                </label>
                <input
                  type="date"
                  disabled={readOnly}
                  value={draft.baeDate || ''}
                  onChange={(e) => patch({ baeDate: e.target.value })}
                  className={inputCls}
                />
              </div>
            </div>
          )}

          <div>
            <span className={labelCls}>
              Statut conformité physique <RequiredDot />
            </span>
            <div className="mt-1 flex flex-wrap gap-1.5">
              {CONFORMITY_STATUSES.map((st) => (
                <button
                  key={st}
                  type="button"
                  disabled={readOnly}
                  onClick={() => patch({ physicalConformity: st })}
                  className={`cursor-pointer rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                    draft.physicalConformity === st
                      ? st.startsWith('Non')
                        ? 'border-red-600 bg-red-600 text-white'
                        : st.startsWith('Avec')
                          ? 'border-amber-600 bg-amber-600 text-white'
                          : 'border-emerald-600 bg-emerald-600 text-white'
                      : 'border-[var(--surface-hairline-strong)] bg-white text-[var(--foreground)] hover:bg-[var(--surface-subtle)]'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>

          {(draft.physicalConformity === 'Avec réserves' ||
            draft.physicalConformity === 'Non conforme (Quarantaine)') && (
            <div>
              <label className={`${labelCls} text-red-700`}>
                Détail des réserves / avaries <RequiredDot />
              </label>
              <textarea
                disabled={readOnly}
                rows={2}
                value={draft.reservesDetail || ''}
                onChange={(e) => patch({ reservesDetail: e.target.value })}
                placeholder="Quantités manquantes, casse, numéro de lot en quarantaine…"
                className="liquid-input mt-1 w-full rounded-lg border-red-500/35 p-2.5 text-xs"
              />
            </div>
          )}
        </div>
      )}

      {/* =====================================================================
          CATÉGORIE H : FINANCE
         ===================================================================== */}
      {category === 'Finance' && (
        <div className="space-y-3">
          {(draft.selectedSupplierName || draft.poOrContractNumber || draft.retentionGuaranteePct !== undefined) && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg bg-blue-500/[0.06] px-3 py-2 text-[11px] text-slate-300">
              <PropagatedPill />
              {draft.selectedSupplierName && (
                <span>
                  <strong>Fournisseur :</strong> {draft.selectedSupplierName}
                </span>
              )}
              {draft.poOrContractNumber && (
                <span>
                  <strong>N° BC :</strong> <span className="font-mono">{draft.poOrContractNumber}</span>
                </span>
              )}
              {draft.retentionGuaranteePct !== undefined && (
                <span>
                  <strong>Retenue garantie :</strong> {draft.retentionGuaranteePct}%
                </span>
              )}
            </div>
          )}

          {ctx.isComex && (
            <div className="grid grid-cols-1 gap-2.5 rounded-lg border border-violet-500/20 bg-violet-500/[0.04] p-2.5 sm:grid-cols-4">
              <div>
                <label className={labelCls}>
                  Banque domiciliataire <RequiredDot />
                </label>
                <select
                  disabled={readOnly}
                  value={draft.domiciliationBank || ''}
                  onChange={(e) => patch({ domiciliationBank: e.target.value })}
                  className={inputCls}
                >
                  <option value="">Sélectionner…</option>
                  {banks.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelCls}>
                  N° Domiciliation bancaire <RequiredDot />
                </label>
                <input
                  type="text"
                  disabled={readOnly}
                  value={draft.domiciliationNumber || ''}
                  onChange={(e) => patch({ domiciliationNumber: e.target.value })}
                  className={`${inputCls} font-mono`}
                />
              </div>
              <div>
                <label className={labelCls}>
                  Date de domiciliation <RequiredDot />
                </label>
                <input
                  type="date"
                  disabled={readOnly}
                  value={draft.domiciliationDate || ''}
                  onChange={(e) => patch({ domiciliationDate: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>
                  N° LC / RemDoc / SWIFT <RequiredDot />
                </label>
                <input
                  type="text"
                  disabled={readOnly}
                  value={draft.lcRemdocSwiftRef || ''}
                  onChange={(e) => patch({ lcRemdocSwiftRef: e.target.value })}
                  placeholder="Ex. MT700-2026-884"
                  className={`${inputCls} font-mono`}
                />
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div>
              <label className={labelCls}>
                Mode de règlement <RequiredDot />
              </label>
              <select
                disabled={readOnly}
                value={draft.settlementMode || ''}
                onChange={(e) => patch({ settlementMode: e.target.value as SettlementModeType })}
                className={inputCls}
              >
                <option value="">Sélectionner…</option>
                {SETTLEMENT_MODES.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls}>
                N° Facture définitive <RequiredDot />
              </label>
              <input
                type="text"
                disabled={readOnly}
                value={draft.finalInvoiceNumber || ''}
                onChange={(e) => patch({ finalInvoiceNumber: e.target.value })}
                className={`${inputCls} font-mono`}
              />
            </div>
            <div>
              <label className={labelCls}>
                Date de facture <RequiredDot />
              </label>
              <input
                type="date"
                disabled={readOnly}
                value={draft.invoiceDate || ''}
                onChange={(e) => patch({ invoiceDate: e.target.value })}
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>
                Date exécution paiement <RequiredDot />
              </label>
              <input
                type="date"
                disabled={readOnly}
                value={draft.paymentExecutionDate || ''}
                onChange={(e) => patch({ paymentExecutionDate: e.target.value })}
                className={inputCls}
              />
            </div>
          </div>

          {!ctx.isComex && (draft.settlementMode === 'LC' || draft.settlementMode === 'RemDoc') && (
            <div>
              <label className={labelCls}>
                N° Dossier LC / RemDoc / SWIFT <RequiredDot />
              </label>
              <input
                type="text"
                disabled={readOnly}
                value={draft.lcRemdocSwiftRef || ''}
                onChange={(e) => patch({ lcRemdocSwiftRef: e.target.value })}
                placeholder="Réf. SWIFT MT700"
                className={`${inputCls} font-mono`}
              />
            </div>
          )}

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
            <div>
              <label className={labelCls}>
                Montant HT ({currency}) <RequiredDot />
              </label>
              <input
                type="number"
                min={0}
                step="any"
                disabled={readOnly}
                value={draft.amountHT ?? ''}
                onChange={(e) => patch({ amountHT: parseOptionalNumber(e.target.value) })}
                className={`${inputCls} text-right tabular-nums`}
              />
            </div>
            <div>
              <div className="flex items-center justify-between">
                <label className={labelCls}>TVA</label>
                {!readOnly && draft.amountHT ? (
                  <button
                    type="button"
                    onClick={() => patch({ tvaAmount: Math.round((draft.amountHT || 0) * 0.19 * 100) / 100 })}
                    className="cursor-pointer text-[10px] font-semibold text-emerald-700 hover:underline"
                  >
                    19%
                  </button>
                ) : null}
              </div>
              <input
                type="number"
                min={0}
                step="any"
                disabled={readOnly}
                value={draft.tvaAmount ?? ''}
                onChange={(e) => patch({ tvaAmount: parseOptionalNumber(e.target.value) })}
                className={`${inputCls} text-right tabular-nums`}
              />
            </div>
            <div>
              <label className={labelCls}>Timbre fiscal</label>
              <input
                type="number"
                min={0}
                step="any"
                disabled={readOnly}
                value={draft.stampDutyAmount ?? ''}
                onChange={(e) => patch({ stampDutyAmount: parseOptionalNumber(e.target.value) })}
                className={`${inputCls} text-right tabular-nums`}
              />
            </div>
            <div>
              <label className={labelCls}>Retenue source</label>
              <input
                type="number"
                min={0}
                step="any"
                disabled={readOnly}
                value={draft.withholdingTaxAmount ?? ''}
                onChange={(e) => patch({ withholdingTaxAmount: parseOptionalNumber(e.target.value) })}
                className={`${inputCls} text-right tabular-nums`}
              />
            </div>
            <div>
              <label className={labelCls}>Retenue garantie</label>
              <input
                type="number"
                min={0}
                step="any"
                disabled={readOnly}
                value={draft.retentionGuaranteeAmount ?? computedFinance.retGar}
                onChange={(e) => patch({ retentionGuaranteeAmount: parseOptionalNumber(e.target.value) })}
                className={`${inputCls} text-right tabular-nums`}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-emerald-500/10 px-3 py-2 text-xs text-emerald-800 tabular-nums">
            <span>
              <strong>TTC brut (HT + TVA + Timbre) :</strong> {computedFinance.ttc.toLocaleString('fr-FR')} {currency}
            </span>
            <span>
              <strong>Net TTC à payer (HT + TVA/Timbre − Retenues) :</strong>{' '}
              {computedFinance.netPayable.toLocaleString('fr-FR')} {currency}
            </span>
          </div>

          <label className="flex cursor-pointer items-center gap-2 rounded-lg bg-[var(--surface-subtle)] px-3 py-2 text-xs font-semibold text-[var(--foreground)]">
            <input
              type="checkbox"
              disabled={readOnly}
              checked={Boolean(draft.threeWayMatchValidated)}
              onChange={(e) => patch({ threeWayMatchValidated: e.target.checked })}
              className="h-4 w-4 accent-emerald-600"
            />
            Rapprochement 3 voies validé (3-Way Match : BC = BR = Facture) <RequiredDot />
          </label>
        </div>
      )}

      {/* =====================================================================
          CATÉGORIE I : CLÔTURE
         ===================================================================== */}
      {category === 'Clôture' && (
        <div className="space-y-3">
          {(draft.d10Number || draft.actualReceptionDate || draft.physicalConformity) && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg bg-blue-500/[0.06] px-3 py-2 text-[11px] text-slate-300">
              <PropagatedPill />
              {draft.d10Number && (
                <span>
                  <strong>N° D10 :</strong> <span className="font-mono">{draft.d10Number}</span>
                </span>
              )}
              {draft.actualReceptionDate && (
                <span>
                  <strong>Réception effective :</strong> {draft.actualReceptionDate}
                </span>
              )}
              {draft.physicalConformity && (
                <span>
                  <strong>Conformité :</strong> {draft.physicalConformity}
                </span>
              )}
            </div>
          )}

          {ctx.isComex && (
            <div className="space-y-2.5 rounded-lg border border-violet-500/20 bg-violet-500/[0.04] p-2.5">
              <p className="text-[11px] font-semibold text-violet-800">
                Coût de revient COMEX & Apurement bancaire D10
              </p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <div>
                  <label className={labelCls}>Valeur FOB ({currency})</label>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    disabled={readOnly}
                    value={draft.fobValue ?? ''}
                    onChange={(e) => patch({ fobValue: parseOptionalNumber(e.target.value) })}
                    className={`${inputCls} text-right tabular-nums`}
                  />
                </div>
                <div>
                  <label className={labelCls}>Fret ({currency})</label>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    disabled={readOnly}
                    value={draft.freightCost ?? ''}
                    onChange={(e) => patch({ freightCost: parseOptionalNumber(e.target.value) })}
                    className={`${inputCls} text-right tabular-nums`}
                  />
                </div>
                <div>
                  <label className={labelCls}>Assurance ({currency})</label>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    disabled={readOnly}
                    value={draft.insuranceCost ?? ''}
                    onChange={(e) => patch({ insuranceCost: parseOptionalNumber(e.target.value) })}
                    className={`${inputCls} text-right tabular-nums`}
                  />
                </div>
                <div>
                  <label className={labelCls}>
                    Taux de change <RequiredDot />
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    disabled={readOnly}
                    value={draft.appliedFxRate ?? ''}
                    onChange={(e) => patch({ appliedFxRate: parseOptionalNumber(e.target.value) })}
                    className={`${inputCls} text-right tabular-nums`}
                  />
                </div>
                <div>
                  <label className={labelCls}>Droits / Taxes (DZD)</label>
                  <input
                    type="number"
                    min={0}
                    disabled={readOnly}
                    value={draft.customsDutiesDZD ?? ''}
                    onChange={(e) => patch({ customsDutiesDZD: parseOptionalNumber(e.target.value) })}
                    className={`${inputCls} text-right tabular-nums`}
                  />
                </div>
                <div>
                  <label className={labelCls}>Frais Transit (DZD)</label>
                  <input
                    type="number"
                    min={0}
                    disabled={readOnly}
                    value={draft.transitFeesDZD ?? ''}
                    onChange={(e) => patch({ transitFeesDZD: parseOptionalNumber(e.target.value) })}
                    className={`${inputCls} text-right tabular-nums`}
                  />
                </div>
                <div>
                  <label className={labelCls}>Transport local (DZD)</label>
                  <input
                    type="number"
                    min={0}
                    disabled={readOnly}
                    value={draft.localTransportDZD ?? ''}
                    onChange={(e) => patch({ localTransportDZD: parseOptionalNumber(e.target.value) })}
                    className={`${inputCls} text-right tabular-nums`}
                  />
                </div>
                <div>
                  <label className={labelCls}>
                    Coût de revient (DZD) <RequiredDot />
                  </label>
                  <input
                    type="number"
                    min={0}
                    disabled={readOnly}
                    value={computedLandedCost ?? ''}
                    onChange={(e) => patch({ totalLandedCostDZD: parseOptionalNumber(e.target.value) })}
                    className={`${inputCls} text-right font-semibold tabular-nums`}
                  />
                </div>
              </div>
              <div>
                <label className={labelCls}>
                  Date dépôt dossier d’apurement banque (D10) <RequiredDot />
                </label>
                <input
                  type="date"
                  disabled={readOnly}
                  value={draft.bankClearanceDepositDate || ''}
                  onChange={(e) => patch({ bankClearanceDepositDate: e.target.value })}
                  className={inputCls}
                />
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <div>
              <label className={labelCls}>
                N° d’immobilisation ERP / Code QR {ctx.isCapex && <RequiredDot />}
              </label>
              <input
                type="text"
                disabled={readOnly}
                value={draft.erpAssetQrCode || ''}
                onChange={(e) => patch({ erpAssetQrCode: e.target.value })}
                placeholder="Ex. PUMA/002576"
                className={`${inputCls} font-mono`}
              />
            </div>
            <div>
              <label className={labelCls}>
                Montant de l’avoir reçu ({currency}) {ctx.isLitigation && <RequiredDot />}
              </label>
              <input
                type="number"
                min={0}
                step="any"
                disabled={readOnly}
                value={draft.creditNoteAmount ?? ''}
                onChange={(e) => patch({ creditNoteAmount: parseOptionalNumber(e.target.value) })}
                className={`${inputCls} text-right tabular-nums`}
              />
            </div>
            <div>
              <span className={labelCls}>Score qualité fournisseur (1–5)</span>
              <div className="mt-1.5 flex items-center gap-1">
                {[1, 2, 3, 4, 5].map((star) => {
                  const active = (draft.supplierQualityRating || 0) >= star;
                  return (
                    <button
                      key={star}
                      type="button"
                      disabled={readOnly}
                      aria-label={`Noter ${star} sur 5`}
                      onClick={() => patch({ supplierQualityRating: star })}
                      className="cursor-pointer rounded p-0.5 transition-transform hover:scale-110 disabled:cursor-not-allowed"
                    >
                      <Star
                        className={`h-4.5 w-4.5 ${
                          active ? 'fill-amber-400 text-amber-500' : 'text-slate-300'
                        }`}
                      />
                    </button>
                  );
                })}
                {draft.supplierQualityRating && (
                  <span className="ml-1 text-[11px] font-semibold text-amber-700 tabular-nums">
                    {draft.supplierQualityRating}/5
                  </span>
                )}
              </div>
            </div>
          </div>

          {draft.finalClosedAt && (
            <p className="text-[11px] text-emerald-700">
              Clôturé définitivement le {new Date(draft.finalClosedAt).toLocaleString('fr-FR')} (verrouillé en lecture seule).
            </p>
          )}
        </div>
      )}

      {/* =====================================================================
          STEP DRAG-AND-DROP ATTACHMENTS & PROOFS ZONE (PDF / XLSX / JPG / PNG)
         ===================================================================== */}
      <div className="space-y-2 border-t border-[var(--surface-hairline)] pt-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--foreground)]">
            <FileUp className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
            Pièces justificatives · {category} ({stepAttachments.length})
          </span>
          {!readOnly && (
            <div className="flex items-center gap-1.5">
              <select
                aria-label={`Type de document pour ${category}`}
                value={selectedDocType}
                onChange={(e) => setSelectedDocType(e.target.value)}
                className="liquid-input h-7 rounded-lg px-2 text-[11px]"
              >
                {docOptions.map((d) => (
                  <option key={d.code} value={d.code}>
                    [{d.code}] {d.label}
                  </option>
                ))}
              </select>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 px-2 text-[11px]"
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload className="h-3 w-3" aria-hidden="true" />
                Joindre
              </Button>
            </div>
          )}
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept={ALLOWED_ATTACHMENT_ACCEPT}
          multiple
          className="hidden"
          onChange={(e) => {
            void processFiles(e.target.files);
            e.target.value = '';
          }}
        />

        {!readOnly && (
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              void processFiles(e.dataTransfer.files);
            }}
            onClick={() => fileInputRef.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
            className={`flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed px-3 py-2 text-[11px] transition-colors ${
              isDragging
                ? 'border-emerald-500 bg-emerald-500/10 text-emerald-700'
                : 'border-[var(--surface-hairline-strong)] bg-[var(--surface-subtle)]/60 text-slate-400 hover:border-emerald-500/40'
            }`}
          >
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Glisser un fichier ici ou cliquer (PDF, Excel, image)</span>
          </div>
        )}

        {stepAttachments.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {stepAttachments.map((att) => (
              <span
                key={att.id}
                title={att.originalName ? `Original : ${att.originalName}` : att.name}
                className="inline-flex max-w-full items-center gap-1.5 rounded-lg border border-[var(--surface-hairline)] bg-[var(--surface-subtle)] px-2 py-1 text-[10px]"
              >
                {att.docType && (
                  <span className="rounded bg-emerald-500/15 px-1 font-mono font-bold text-emerald-700">
                    {att.docType}
                  </span>
                )}
                <span className="max-w-[200px] truncate font-medium text-[var(--foreground)]">{att.name}</span>
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Footer: Missing fields helper + Save button */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--surface-hairline)] pt-2.5">
        <div className="min-w-0 flex-1 text-[11px]">
          {validation.valid ? (
            <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              Tout est complet pour cette étape
            </span>
          ) : (
            <span className="text-amber-800">
              <strong>À compléter :</strong> {validation.missingFields.slice(0, 3).join(', ')}
              {validation.missingFields.length > 3 ? ` (+${validation.missingFields.length - 3})` : ''}
            </span>
          )}
        </div>

        {!readOnly && (
          <Button
            type="button"
            size="sm"
            variant={isDirty ? 'default' : 'outline'}
            disabled={isSaving}
            onClick={() => void handleSave()}
            className="h-8"
          >
            <Save className="h-3.5 w-3.5" aria-hidden="true" />
            {isSaving ? 'Enregistrement…' : isDirty ? 'Enregistrer' : 'Enregistré'}
          </Button>
        )}
      </div>
    </div>
  );
}
