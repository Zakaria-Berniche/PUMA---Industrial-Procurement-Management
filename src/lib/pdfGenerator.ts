import type jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { format } from 'date-fns';
import { fr } from 'date-fns/locale';
import type {
  CanonicalUnitCategory,
  ComexConfig,
  ComparisonMatrix,
  FrameworkContract,
  Objective,
  ObjectiveAttachment,
  OperationalUnitFormData,
  ReportConfig,
  Site,
  Supplier,
  User,
  WorkflowStep,
  WorkflowTemplate
} from '../types';
import type { CompanyInfo } from '../store/slices/createDataSlice';
import {
  DEFAULT_COMEX_CONFIG_CLIENT,
  computeComexLandedCost,
  computeObjectiveSavings,
  convertAmountToDZD,
  evaluateComexBundleCompleteness,
  evaluateComexDemurrage
} from './businessLogic';
import {
  hydrateAndPropagateObjective,
  resolveOperationContext,
  resolveStepCategory
} from './operationalUnitEngine';
import {
  evaluateObjectiveSla,
  formatDurationCompact,
  resolveObjectiveScope
} from './slaUtils';
import { presentPdf } from './pdfUtils';
import {
  PdfLayoutContext,
  TONE_PALETTES,
  buildPillTableHooks,
  contrastTextRgb,
  formatPdfAmount,
  formatPdfCompactAmount,
  formatPdfDate,
  formatPdfNumber,
  sanitizePdfText,
  toneForHealth,
  toneForObjectiveStatus,
  toneForPriority,
  toneForRiskScore,
  toneForStepStatus,
  type PdfKeyValueItem,
  type PdfKpiCard,
  type SemanticTone
} from './pdfTheme';

export interface ObjectivePdfOptions {
  workflowTemplates?: WorkflowTemplate[];
  comexConfig?: ComexConfig;
  sites?: Site[];
  suppliers?: Supplier[];
  frameworkContracts?: FrameworkContract[];
  comparisonMatrices?: ComparisonMatrix[];
  returnDoc?: boolean;
}

export interface ComexPdfOptions {
  periodLabel?: string;
  comexConfig?: ComexConfig;
  workflowTemplates?: WorkflowTemplate[];
  returnDoc?: boolean;
}

export interface ComparisonMatrixPdfOptions {
  linkedTask?: Objective;
  returnDoc?: boolean;
}

interface FlatStepRow {
  step: WorkflowStep;
  blockTitle?: string;
}

function collectOrderedSteps(objective: Objective): FlatStepRow[] {
  if (objective.blocks && objective.blocks.length > 0) {
    return objective.blocks.flatMap((block) =>
      (block.tasks || []).map((step) => ({
        step,
        blockTitle: block.title
      }))
    );
  }
  return (objective.workflow || []).map((step) => ({ step }));
}

const DOC_TYPE_EXECUTIVE_LABELS: Record<string, { singular: string; plural: string }> = {
  DA: { singular: 'Demande d’Achat (DA)', plural: 'Demandes d’Achat (DA)' },
  CDC: { singular: 'Cahier des Charges', plural: 'Cahiers des Charges' },
  FICHE_TECH: { singular: 'Fiche technique', plural: 'Fiches techniques' },
  PHOTO_NC: { singular: 'Photo constat', plural: 'Photos constat' },
  DEROGATION: { singular: 'Fiche de dérogation', plural: 'Fiches de dérogation' },
  PV_COMITE: { singular: 'PV Comité / DG', plural: 'PV Comité / DG' },
  VISA_BUDGET: { singular: 'Visa budgétaire', plural: 'Visas budgétaires' },
  RFQ: { singular: 'Demande de cotation (RFQ)', plural: 'Demandes de cotation (RFQ)' },
  PROFORMA: { singular: 'Proforma', plural: 'Proformas' },
  PV_VISITE: { singular: 'PV visite de site', plural: 'PV visite de site' },
  TCO: { singular: 'Tableau comparatif (TCO)', plural: 'Tableaux comparatifs (TCO)' },
  DEPOUILLEMENT: { singular: 'Rapport de dépouillement', plural: 'Rapports de dépouillement' },
  HOMOLOGATION: { singular: 'PV homologation fournisseur', plural: 'PV homologation fournisseur' },
  BC: { singular: 'Bon de Commande (BC)', plural: 'Bons de Commande (BC)' },
  CONTRAT: { singular: 'Contrat / Marché', plural: 'Contrats / Marchés' },
  AR_FOURN: { singular: 'AR Fournisseur', plural: 'AR Fournisseur' },
  ODS: { singular: 'Ordre de Service (ODS)', plural: 'Ordres de Service (ODS)' },
  MSDS: { singular: 'Fiche MSDS', plural: 'Fiches MSDS' },
  COO: { singular: 'Certificat d’Origine', plural: 'Certificats d’Origine' },
  COA: { singular: 'Certificat d’Analyse', plural: 'Certificats d’Analyse' },
  KYC_FISCAL: { singular: 'Dossier fiscal / KYC', plural: 'Dossiers fiscaux / KYC' },
  LICENCE: { singular: 'Licence / Pré-autorisation', plural: 'Licences / Pré-autorisations' },
  MISE_DEMEURE: { singular: 'Mise en demeure', plural: 'Mises en demeure' },
  BL: { singular: 'Bon de Livraison (BL)', plural: 'Bons de Livraison (BL)' },
  BR: { singular: 'Bon de Réception (BR)', plural: 'Bons de Réception (BR)' },
  PACKING: { singular: 'Packing List', plural: 'Packing Lists' },
  BL_LTA: { singular: 'Connaissement B/L ou LTA', plural: 'Connaissements B/L ou LTA' },
  D10: { singular: 'Déclaration Douane (D10)', plural: 'Déclarations Douane (D10)' },
  BAE: { singular: 'Bon à Enlever (BAE)', plural: 'Bons à Enlever (BAE)' },
  PV_RECEPTION: { singular: 'PV de réception', plural: 'PV de réception' },
  PHOTO_AVARIE: { singular: 'Photo réception / avarie', plural: 'Photos réception / avarie' },
  FACTURE: { singular: 'Facture', plural: 'Factures' },
  DOM: { singular: 'Domiciliation bancaire', plural: 'Domiciliations bancaires' },
  SWIFT: { singular: 'SWIFT / LC / RemDoc', plural: 'SWIFT / LC / RemDoc' },
  OV: { singular: 'Preuve de paiement (OV)', plural: 'Preuves de paiement (OV)' },
  APUREMENT: { singular: 'Apurement banque (D10)', plural: 'Apurements banque (D10)' },
  IMMO: { singular: 'Fiche d’immobilisation', plural: 'Fiches d’immobilisation' },
  AVOIR: { singular: 'Facture d’avoir', plural: 'Factures d’avoir' },
  MAINLEVEE: { singular: 'Mainlevée caution', plural: 'Mainlevées caution' }
};

function resolveAttachmentExecutiveLabel(att: ObjectiveAttachment): { key: string; singular: string; plural: string } {
  const rawCode = (att.docType || '').trim();
  if (rawCode) {
    const upper = rawCode.toUpperCase();
    const mapped = DOC_TYPE_EXECUTIVE_LABELS[upper];
    if (mapped) return { key: upper, ...mapped };
    if (upper !== 'PIECE' && upper !== 'DOC' && upper !== 'AUTRE') {
      const clean = sanitizePdfText(rawCode);
      return { key: upper, singular: clean, plural: clean };
    }
  }

  const rawName = (att.originalName || att.name || '').trim();
  if (rawName) {
    const noExt = rawName.replace(/\.[a-z0-9]{1,5}$/i, '');
    // Extract readable tail if normalized format `REF_CAT_TAG_YYYYMMDD_slug`
    const normalizedMatch = /^[^_]+_[^_]+_([A-Z0-9_-]+)_\d{8}_(.+)$/i.exec(noExt);
    if (normalizedMatch) {
      const embeddedTag = normalizedMatch[1].toUpperCase();
      if (DOC_TYPE_EXECUTIVE_LABELS[embeddedTag]) {
        return { key: embeddedTag, ...DOC_TYPE_EXECUTIVE_LABELS[embeddedTag] };
      }
    }
    const readable = sanitizePdfText(noExt.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim());
    if (readable) {
      const short = readable.length > 34 ? `${readable.slice(0, 33).trim()}…` : readable;
      return { key: short.toUpperCase(), singular: short, plural: short };
    }
  }

  return { key: 'DOCUMENT', singular: 'Document joint', plural: 'Documents joints' };
}

/**
 * Formats a concise one-line summary of attached documents for executive briefings:
 * e.g. `Facture` (1 doc) or `2 Proformas, Bon de Commande (BC), Facture` (4 docs).
 */
export function formatAttachmentsBriefingSummary(attachments?: ObjectiveAttachment[]): {
  count: number;
  label: string;
  value: string;
} {
  const list = attachments || [];
  if (list.length === 0) return { count: 0, label: 'Pièces au dossier', value: '' };

  const grouped = new Map<string, { singular: string; plural: string; count: number }>();
  for (const att of list) {
    const meta = resolveAttachmentExecutiveLabel(att);
    const existing = grouped.get(meta.key);
    if (existing) {
      existing.count += 1;
    } else {
      grouped.set(meta.key, { singular: meta.singular, plural: meta.plural, count: 1 });
    }
  }

  const parts = [...grouped.values()].map((item) =>
    item.count > 1 ? `${item.count} ${item.plural}` : item.singular
  );

  return {
    count: list.length,
    label: list.length > 1 ? `Pièces au dossier (${list.length})` : 'Pièces au dossier',
    value: parts.join(', ')
  };
}

export interface CompactProgressRow {
  milestone: 'Dernière étape validée' | 'Étape en cours' | 'Prochaine étape';
  title: string;
  detail: string;
  statusLabel: string;
  tone: SemanticTone;
}

/**
 * Builds an ultra-compact 3-line workflow summary for management briefings:
 * 1) Dernière étape validée · 2) Étape en cours · 3) Prochaine étape
 */
export function buildCompactProgressRows(
  flatSteps: FlatStepRow[],
  objective: Objective,
  users: User[]
): CompactProgressRow[] {
  const resolveActor = (step?: WorkflowStep): string => {
    if (!step) return '—';
    const u = step.assigneeId ? users.find((x) => x.id === step.assigneeId) : undefined;
    return sanitizePdfText(u?.name || step.serviceRole || step.role || '—');
  };

  if (flatSteps.length === 0) {
    return [
      {
        milestone: 'Dernière étape validée',
        title: 'Aucune étape définie',
        detail: '—',
        statusLabel: '—',
        tone: 'neutral'
      },
      {
        milestone: 'Étape en cours',
        title: objective.status === 'Terminé' ? 'Opération clôturée' : 'Suivi direct sans workflow découpé',
        detail: `Statut global : ${objective.status || '—'}`,
        statusLabel: objective.status || '—',
        tone: toneForObjectiveStatus(objective.status)
      },
      {
        milestone: 'Prochaine étape',
        title: objective.status === 'Terminé' ? 'Aucune — Dossier finalisé' : 'Clôture opérationnelle',
        detail: objective.dueDate ? `Éch. ${formatPdfDate(objective.dueDate, 'dd/MM/yyyy')}` : '—',
        statusLabel: objective.status === 'Terminé' ? 'Terminé' : 'À venir',
        tone: 'neutral'
      }
    ];
  }

  const allValidated =
    flatSteps.every((s) => s.step.status === 'Validé') || objective.status === 'Terminé';

  // 1. Dernière étape validée
  let lastValidatedIdx = -1;
  for (let i = flatSteps.length - 1; i >= 0; i--) {
    if (flatSteps[i].step.status === 'Validé') {
      lastValidatedIdx = i;
      break;
    }
  }
  const lastValidated = lastValidatedIdx >= 0 ? flatSteps[lastValidatedIdx] : null;
  const row1: CompactProgressRow = lastValidated
    ? {
        milestone: 'Dernière étape validée',
        title: sanitizePdfText(lastValidated.step.title),
        detail: [
          resolveActor(lastValidated.step),
          lastValidated.step.completedAt
            ? `Validée le ${formatPdfDate(lastValidated.step.completedAt, 'dd/MM/yyyy')}`
            : 'Validée'
        ]
          .filter(Boolean)
          .join(' · '),
        statusLabel: 'Validé',
        tone: 'success'
      }
    : {
        milestone: 'Dernière étape validée',
        title: 'Aucune étape encore validée',
        detail: 'Opération en phase de démarrage',
        statusLabel: 'Démarrage',
        tone: 'neutral'
      };

  // Terminal cases (Terminé / Annulé)
  if (objective.status === 'Annulé') {
    return [
      row1,
      {
        milestone: 'Étape en cours',
        title: 'Opération annulée',
        detail: 'Dossier interrompu',
        statusLabel: 'Annulé',
        tone: 'neutral'
      },
      {
        milestone: 'Prochaine étape',
        title: 'Aucune — Dossier annulé',
        detail: '—',
        statusLabel: '—',
        tone: 'neutral'
      }
    ];
  }

  if (allValidated) {
    return [
      row1,
      {
        milestone: 'Étape en cours',
        title: 'Toutes les étapes sont terminées',
        detail: objective.completedAt
          ? `Clôturée le ${formatPdfDate(objective.completedAt, 'dd/MM/yyyy')}`
          : 'Opération clôturée',
        statusLabel: 'Terminé',
        tone: 'success'
      },
      {
        milestone: 'Prochaine étape',
        title: 'Aucune — Dossier finalisé',
        detail: 'Archivé',
        statusLabel: 'Clôturé',
        tone: 'success'
      }
    ];
  }

  // 2. Étape en cours (prioritize Bloqué > En attente tiers > En traitement > Fait > En attente > first Non démarré)
  const priorityStatuses: WorkflowStep['status'][] = [
    'Bloqué',
    'En attente tiers',
    'En traitement',
    'Fait',
    'En attente'
  ];
  let currentIdx = -1;
  for (const st of priorityStatuses) {
    const idx = flatSteps.findIndex((item) => item.step.status === st);
    if (idx >= 0) {
      currentIdx = idx;
      break;
    }
  }
  if (currentIdx === -1) {
    currentIdx = flatSteps.findIndex(
      (item, idx) => idx > lastValidatedIdx && item.step.status !== 'Validé'
    );
  }
  if (currentIdx === -1) {
    currentIdx = flatSteps.findIndex((item) => item.step.status !== 'Validé');
  }

  const currentItem = currentIdx >= 0 ? flatSteps[currentIdx] : null;
  const otherActiveCount = flatSteps.filter(
    (item, idx) =>
      idx !== currentIdx &&
      (item.step.status === 'Bloqué' ||
        item.step.status === 'En attente tiers' ||
        item.step.status === 'En traitement' ||
        item.step.status === 'Fait')
  ).length;

  let currentTitle = currentItem ? sanitizePdfText(currentItem.step.title) : '—';
  if (currentItem) {
    if (currentItem.step.status === 'Bloqué' && currentItem.step.blockingReason) {
      currentTitle += ` — Blocage : ${sanitizePdfText(currentItem.step.blockingReason)}`;
    } else if (currentItem.step.status === 'En attente tiers') {
      currentTitle += ` — Attente ${sanitizePdfText(currentItem.step.waitingThirdParty || 'tiers')}`;
    }
    if (otherActiveCount > 0) {
      currentTitle += ` (+${otherActiveCount} autre${otherActiveCount > 1 ? 's' : ''})`;
    }
  }

  const row2: CompactProgressRow = currentItem
    ? {
        milestone: 'Étape en cours',
        title: currentTitle,
        detail: [
          resolveActor(currentItem.step),
          currentItem.step.dueDate
            ? `Éch. ${formatPdfDate(currentItem.step.dueDate, 'dd/MM/yyyy')}`
            : null
        ]
          .filter(Boolean)
          .join(' · '),
        statusLabel: sanitizePdfText(currentItem.step.status),
        tone: toneForStepStatus(currentItem.step.status)
      }
    : {
        milestone: 'Étape en cours',
        title: 'En attente de lancement',
        detail: '—',
        statusLabel: 'En attente',
        tone: 'neutral'
      };

  // 3. Prochaine étape (first unvalidated step after currentIdx, or any other remaining unvalidated step)
  let nextIdx = -1;
  if (currentIdx >= 0) {
    for (let i = currentIdx + 1; i < flatSteps.length; i++) {
      if (flatSteps[i].step.status !== 'Validé') {
        nextIdx = i;
        break;
      }
    }
  }
  if (nextIdx === -1) {
    nextIdx = flatSteps.findIndex((item, idx) => idx !== currentIdx && item.step.status !== 'Validé');
  }

  const nextItem = nextIdx >= 0 ? flatSteps[nextIdx] : null;
  const row3: CompactProgressRow = nextItem
    ? {
        milestone: 'Prochaine étape',
        title: sanitizePdfText(nextItem.step.title),
        detail: [
          resolveActor(nextItem.step),
          nextItem.step.dueDate
            ? `Prévue éch. ${formatPdfDate(nextItem.step.dueDate, 'dd/MM/yyyy')}`
            : 'À suivre'
        ]
          .filter(Boolean)
          .join(' · '),
        statusLabel: nextItem.step.status === 'Non démarré' ? 'À venir' : sanitizePdfText(nextItem.step.status),
        tone: nextItem.step.status === 'Non démarré' ? 'neutral' : toneForStepStatus(nextItem.step.status)
      }
    : {
        milestone: 'Prochaine étape',
        title: 'Clôture du dossier',
        detail: 'Dernière étape avant finalisation',
        statusLabel: 'Dernière étape',
        tone: 'info'
      };

  return [row1, row2, row3];
}

function mergeCategoryStepData(flatSteps: FlatStepRow[], category: CanonicalUnitCategory): OperationalUnitFormData {
  const merged: Record<string, unknown> = {};
  for (const { step } of flatSteps) {
    if (resolveStepCategory(step) !== category || !step.stepData) continue;
    for (const [key, val] of Object.entries(step.stepData)) {
      if (val === undefined || val === null) continue;
      if (typeof val === 'string' && val.trim() === '') continue;
      if (Array.isArray(val) && val.length === 0) continue;
      merged[key] = val;
    }
  }
  return merged as OperationalUnitFormData;
}

function findLinkedComparisonMatrix(
  objective: Objective,
  flatSteps: FlatStepRow[],
  matrices?: ComparisonMatrix[]
): ComparisonMatrix | undefined {
  if (!matrices || matrices.length === 0) return undefined;
  const stepMatrixIds = new Set(flatSteps.map((s) => s.step.comparisonMatrixId).filter(Boolean));
  return matrices.find(
    (m) =>
      stepMatrixIds.has(m.id) ||
      (m.taskId &&
        (m.taskId === objective.id ||
          (objective.internalReference && m.taskId === objective.internalReference)))
  );
}

function hasAnyProcurementData(
  objective: Objective,
  approbData: OperationalUnitFormData,
  sourcingData: OperationalUnitFormData,
  decisionData: OperationalUnitFormData,
  contractData: OperationalUnitFormData,
  confData: OperationalUnitFormData,
  linkedMatrix?: ComparisonMatrix,
  frameworkContract?: FrameworkContract
): boolean {
  return Boolean(
    objective.supplierName ||
      decisionData.selectedSupplierName ||
      objective.quoteNumber ||
      contractData.poOrContractNumber ||
      contractData.contractDocType ||
      objective.erpSync?.externalPoNumber ||
      sourcingData.consultationType ||
      (sourcingData.consultedSuppliers && sourcingData.consultedSuppliers.length > 0) ||
      typeof sourcingData.offersReceivedCount === 'number' ||
      approbData.approvalDecision ||
      objective.waiver?.enabled ||
      approbData.waiverThreeQuotes ||
      decisionData.choiceJustification ||
      decisionData.negotiatedPaymentTerms ||
      typeof decisionData.promisedDeliveryDays === 'number' ||
      typeof decisionData.warrantyMonths === 'number' ||
      typeof decisionData.technicalScore === 'number' ||
      typeof decisionData.financialScore === 'number' ||
      confData.kycStatus ||
      confData.licenseNumber ||
      confData.goodsOriginCountry ||
      frameworkContract ||
      (linkedMatrix && linkedMatrix.options.length > 0)
  );
}

function hasAnyFinancialOrComexData(
  objective: Objective,
  approbData: OperationalUnitFormData,
  finData: OperationalUnitFormData,
  clotureData: OperationalUnitFormData
): boolean {
  return Boolean(
    (typeof objective.initialEstimateAmount === 'number' && objective.initialEstimateAmount > 0) ||
      (typeof objective.quoteAmount === 'number' && objective.quoteAmount > 0) ||
      (typeof approbData.approvedBudgetHT === 'number' && approbData.approvedBudgetHT > 0) ||
      (typeof finData.amountHT === 'number' && finData.amountHT > 0) ||
      (typeof finData.amountTTC === 'number' && finData.amountTTC > 0) ||
      (typeof finData.netPayableAmount === 'number' && finData.netPayableAmount > 0) ||
      finData.finalInvoiceNumber ||
      finData.paymentExecutionDate ||
      objective.budgetCategory ||
      objective.threeWayMatch ||
      objective.retentionGuarantee?.enabled ||
      objective.comexData ||
      (typeof clotureData.totalLandedCostDZD === 'number' && clotureData.totalLandedCostDZD > 0)
  );
}

function hasAnyLogisticsData(objective: Objective, logData: OperationalUnitFormData): boolean {
  return Boolean(
    (objective.receptions && objective.receptions.length > 0) ||
      logData.transportMode ||
      logData.carrierOrForwarder ||
      logData.blNumber ||
      logData.brNumber ||
      logData.actualReceptionDate ||
      logData.physicalConformity ||
      logData.reservesDetail ||
      logData.containerAndSeal
  );
}

// ============================================================================
// 1. BRIEFING OPÉRATIONNEL & DOSSIER ACHAT — FORMAT DIRECTION (OBJECTIVE PDF)
// ============================================================================
export function generateObjectivePDF(
  rawObjective: Objective,
  site: Site | undefined,
  assignee: User | undefined,
  manager: User | undefined,
  users: User[],
  reportConfig: ReportConfig,
  companyInfo: CompanyInfo,
  options?: ObjectivePdfOptions
): jsPDF {
  const orientation = reportConfig.orientation === 'landscape' ? 'l' : 'p';
  const ctx = new PdfLayoutContext(orientation, reportConfig);
  const { doc, font } = ctx;
  const templates = options?.workflowTemplates || [];
  const comexCfg = options?.comexConfig || DEFAULT_COMEX_CONFIG_CLIENT;

  // Pure non-mutating hydration so stepData (Demande -> Clôture) and root fields are unified
  const objective = hydrateAndPropagateObjective(rawObjective, templates);
  const opCtx = resolveOperationContext(objective, templates);
  const scope = opCtx.scope;
  const flatSteps = collectOrderedSteps(objective);
  const totalSteps = flatSteps.length;
  const validatedSteps = flatSteps.filter((s) => s.step.status === 'Validé').length;
  const progressPct =
    totalSteps > 0
      ? Math.round((validatedSteps / totalSteps) * 100)
      : objective.status === 'Terminé'
        ? 100
        : 0;
  const slaSummary = evaluateObjectiveSla(objective);
  const refCode = sanitizePdfText(objective.internalReference || `#${(objective.id || 'N/A').toUpperCase()}`);
  const generatedLabel = formatPdfDate(new Date().toISOString(), 'dd/MM/yyyy HH:mm');
  const companyName = sanitizePdfText(companyInfo?.name || 'PUMA');

  // Extract consolidated purchasing & operational data by canonical category
  const demandeData = mergeCategoryStepData(flatSteps, 'Demande');
  const approbData = mergeCategoryStepData(flatSteps, 'Approbation');
  const sourcingData = mergeCategoryStepData(flatSteps, 'Sourcing');
  const decisionData = mergeCategoryStepData(flatSteps, 'Décision');
  const contractData = mergeCategoryStepData(flatSteps, 'Contractualisation');
  const confData = mergeCategoryStepData(flatSteps, 'Conformité');
  const logData = mergeCategoryStepData(flatSteps, 'Logistique');
  const finData = mergeCategoryStepData(flatSteps, 'Finance');
  const clotureData = mergeCategoryStepData(flatSteps, 'Clôture');

  const linkedMatrix = findLinkedComparisonMatrix(objective, flatSteps, options?.comparisonMatrices);
  const matchedSupplier = (options?.suppliers || []).find(
    (s) =>
      (objective.supplierId && s.id === objective.supplierId) ||
      (decisionData.selectedSupplierId && s.id === decisionData.selectedSupplierId) ||
      (objective.supplierName && s.name.trim().toLowerCase() === objective.supplierName.trim().toLowerCase())
  );
  const matchedContract = objective.frameworkContractId
    ? (options?.frameworkContracts || []).find((c) => c.id === objective.frameworkContractId)
    : undefined;

  const cur = decisionData.currency || contractData.currency || demandeData.currency || objective.currency || 'DZD';
  const savings = computeObjectiveSavings(objective, comexCfg);
  const includeProcurement = reportConfig.includeProcurementDetails !== false;
  const includeFinancials = reportConfig.includeFinancials !== false;
  const includeWorkflow = reportConfig.includeWorkflowTable !== false;
  const includeAttachments = reportConfig.includeAttachments !== false;

  const selectedSupplierName = decisionData.selectedSupplierName || objective.supplierName || matchedSupplier?.name;
  const supplierCountry = decisionData.supplierCountry || matchedSupplier?.country;
  const poNumber =
    contractData.poOrContractNumber ||
    objective.threeWayMatch?.poNumber ||
    objective.erpSync?.externalPoNumber ||
    objective.quoteNumber;

  const progressRows = buildCompactProgressRows(flatSteps, objective, users);
  const activeStepRow = progressRows[1];

  const blockedSteps = flatSteps.filter((s) => s.step.status === 'Bloqué');
  const pausedSteps = flatSteps.filter((s) => s.step.status === 'En attente tiers');
  const demurrage = objective.comexData ? evaluateComexDemurrage(objective.comexData, comexCfg) : null;

  // --- HERO BANNER (EXECUTIVE BRIEFING) ---
  ctx.drawHeroBanner({
    eyebrow: `BRIEFING OPÉRATIONNEL & ACHAT · ${scope}`,
    title: objective.title || 'Briefing Opérationnel',
    subtitle: [
      companyName,
      `Site : ${site?.name || 'Global'}`,
      objective.department ? `Service : ${objective.department}` : null
    ]
      .filter(Boolean)
      .join(' · '),
    metaRight: [
      `Réf. : ${refCode}`,
      `Édité le ${generatedLabel}`,
      `Statut : ${objective.status || '—'}`,
      `Priorité : ${objective.priority || 'Normale'}`
    ],
    companyInfo
  });

  // --- 4 EXECUTIVE KPI CARDS (ORIENTED MANAGEMENT & PURCHASING) ---
  const slaTone: SemanticTone =
    slaSummary.level === 'red'
      ? 'danger'
      : slaSummary.level === 'orange' || slaSummary.level === 'paused'
        ? 'warning'
        : slaSummary.level === 'completed' || slaSummary.level === 'green'
          ? 'success'
          : 'neutral';

  const committedAmount =
    typeof contractData.committedAmountHT === 'number' && contractData.committedAmountHT > 0
      ? contractData.committedAmountHT
      : typeof decisionData.selectedAmountHT === 'number' && decisionData.selectedAmountHT > 0
        ? decisionData.selectedAmountHT
        : typeof objective.quoteAmount === 'number' && objective.quoteAmount > 0
          ? objective.quoteAmount
          : undefined;
  const estimatedAmount =
    typeof approbData.approvedBudgetHT === 'number' && approbData.approvedBudgetHT > 0
      ? approbData.approvedBudgetHT
      : typeof demandeData.estimatedBudgetHT === 'number' && demandeData.estimatedBudgetHT > 0
        ? demandeData.estimatedBudgetHT
        : typeof objective.initialEstimateAmount === 'number' && objective.initialEstimateAmount > 0
          ? objective.initialEstimateAmount
          : undefined;

  const kpiCards: PdfKpiCard[] = [
    {
      label: 'Avancement Opération',
      value: totalSteps > 0 ? `${progressPct}% (${validatedSteps}/${totalSteps})` : objective.status || '—',
      sublabel:
        totalSteps > 0
          ? validatedSteps === totalSteps || objective.status === 'Terminé'
            ? 'Opération clôturée'
            : `En cours : ${activeStepRow.title}`
          : `Statut : ${objective.status || '—'}`,
      tone:
        progressPct === 100 || objective.status === 'Terminé'
          ? 'success'
          : blockedSteps.length > 0
            ? 'danger'
            : pausedSteps.length > 0
              ? 'warning'
              : 'info'
    },
    includeFinancials
      ? {
          label: committedAmount !== undefined ? 'Montant Engagé' : 'Budget Estimé',
          value:
            committedAmount !== undefined
              ? formatPdfCompactAmount(committedAmount, cur)
              : estimatedAmount !== undefined
                ? formatPdfCompactAmount(estimatedAmount, cur)
                : 'Non chiffré',
          sublabel: savings.hasData
            ? `Économie : ${savings.savingsDZD >= 0 ? '+' : ''}${formatPdfNumber(savings.savingsPct, 1)}% vs estimé`
            : [objective.budgetCategory, objective.type].filter(Boolean).join(' · ') || 'Budget opération',
          tone: savings.hasData ? (savings.savingsDZD >= 0 ? 'success' : 'danger') : 'neutral'
        }
      : {
          label: 'Nature d’Opération',
          value: objective.type || 'Achat',
          sublabel: demandeData.needOrigin ? `Origine : ${demandeData.needOrigin}` : `Périmètre : ${scope}`,
          tone: 'neutral'
        },
    {
      label: 'Fournisseur',
      value: selectedSupplierName
        ? selectedSupplierName
        : typeof sourcingData.offersReceivedCount === 'number' && sourcingData.offersReceivedCount > 0
          ? `${sourcingData.offersReceivedCount} offre(s) reçue(s)`
          : sourcingData.consultedSuppliers && sourcingData.consultedSuppliers.length > 0
            ? `${sourcingData.consultedSuppliers.length} consulté(s)`
            : 'À attribuer',
      sublabel: selectedSupplierName
        ? [matchedSupplier?.status, supplierCountry, poNumber ? `Réf. ${poNumber}` : null]
            .filter(Boolean)
            .join(' · ') || 'Fournisseur retenu'
        : sourcingData.consultationType || 'Sélection fournisseur en cours',
      tone: selectedSupplierName
        ? matchedSupplier?.status === 'Suspendu'
          ? 'danger'
          : matchedSupplier?.status === 'Sous surveillance'
            ? 'warning'
            : 'success'
        : 'info'
    },
    {
      label: 'Délai & Échéance',
      value: slaSummary.label,
      sublabel: contractData.expectedDeliveryDate
        ? `Livraison prévue : ${formatPdfDate(contractData.expectedDeliveryDate)}`
        : demandeData.desiredNeedDate
          ? `Besoin souhaité : ${formatPdfDate(demandeData.desiredNeedDate)}`
          : slaSummary.totalPausedMs > 0
            ? `Éch. ${formatPdfDate(objective.dueDate, 'dd/MM/yy')} · Pause ${formatDurationCompact(slaSummary.totalPausedMs)}`
            : `Échéance : ${formatPdfDate(objective.dueDate)}`,
      tone: slaTone
    }
  ];
  ctx.drawKpiRow(kpiCards);

  // --- CONDITIONAL ALERT / DECISION CALLOUT (ONLY WHEN AN ACTUAL ISSUE EXISTS) ---
  const alertLines: string[] = [];
  if (objective.paymentBlocked) {
    alertLines.push('Paiement bloqué suite à un écart ou litige facture (contrôle 3-Way Match).');
  }
  blockedSteps.forEach(({ step }) => {
    const reason = step.blockingReason ? ` (${step.blockingReason})` : '';
    const comment = step.blockingComment ? ` : ${step.blockingComment}` : '';
    alertLines.push(`Blocage sur « ${step.title} »${reason}${comment}`);
  });
  pausedSteps.forEach(({ step }) => {
    alertLines.push(
      `En attente externe (${step.waitingThirdParty || 'Tiers'}) sur l’étape « ${step.title} ».`
    );
  });
  if (demurrage && demurrage.estimatedDemurrageDZD > 0) {
    alertLines.push(
      `Alerte surestaries port : ${formatPdfAmount(demurrage.estimatedDemurrageDZD, 'DZD')} estimés (${demurrage.overdueDays} j au-delà de la franchise).`
    );
  }
  if (logData.physicalConformity && logData.physicalConformity !== 'Conforme') {
    alertLines.push(
      `Réception ${logData.physicalConformity}${logData.reservesDetail ? ` : ${logData.reservesDetail}` : ''}.`
    );
  }
  if (alertLines.length === 0 && (objective.healthStatus === 'Critique' || objective.status === 'En retard')) {
    alertLines.push(
      `Opération en état ${objective.healthStatus || objective.status} (${slaSummary.label}) — arbitrage ou relance recommandé.`
    );
  }

  if (alertLines.length > 0) {
    const isCriticalAlert =
      objective.paymentBlocked ||
      blockedSteps.length > 0 ||
      Boolean(demurrage && demurrage.estimatedDemurrageDZD > 0) ||
      logData.physicalConformity === 'Non conforme (Quarantaine)' ||
      objective.healthStatus === 'Critique' ||
      objective.status === 'En retard';
    ctx.drawCallout(
      isCriticalAlert ? 'danger' : 'warning',
      isCriticalAlert ? 'POINT D’ATTENTION · ACTION / DÉCISION REQUISE' : 'SUIVI EXTERNE · ATTENTE TIERS',
      alertLines
    );
  }

  let sectionNum = 1;

  // --- SECTION 1: BRIEFING DE L'OPÉRATION (LE BESOIN & LE CADRE) ---
  ctx.drawSectionHeading(
    `${sectionNum++}. Briefing de l’opération`,
    'Cadrage du besoin, responsables en charge et périmètre opérationnel.'
  );

  const validator = objective.validatorId ? users.find((u) => u.id === objective.validatorId) : undefined;
  const delegate = objective.delegateId ? users.find((u) => u.id === objective.delegateId) : undefined;
  const costCenter = demandeData.costCenter || objective.department;

  const briefingItems: PdfKeyValueItem[] = [
    { label: 'Référence / N° DA', value: refCode },
    {
      label: 'Site & Centre de coût',
      value: [
        site ? `${site.name} (${site.type})` : 'Global / Multi-sites',
        costCenter && costCenter !== site?.name ? costCenter : null
      ]
        .filter(Boolean)
        .join(' · ')
    },
    {
      label: 'Type & Origine du besoin',
      value: [
        `${objective.type || '—'}${objective.customType ? ` (${objective.customType})` : ''}`,
        demandeData.needOrigin || null
      ]
        .filter(Boolean)
        .join(' · ')
    },
    {
      label: 'Urgence & Priorité',
      value: demandeData.urgencyLevel
        ? `${demandeData.urgencyLevel} (Priorité ${objective.priority || 'Normale'})`
        : `Priorité ${objective.priority || 'Normale'}`,
      tone: toneForPriority(objective.priority)
    },
    {
      label: 'Donneur d’ordre (Manager)',
      value: manager ? manager.name : 'Non assigné'
    },
    {
      label: 'Acheteur / Porteur',
      value: assignee ? assignee.name : 'Non assigné'
    }
  ];

  if (typeof demandeData.requestedQty === 'number' && demandeData.requestedQty > 0) {
    briefingItems.push({
      label: 'Quantité demandée',
      value: `${formatPdfNumber(demandeData.requestedQty, demandeData.requestedQty % 1 !== 0 ? 2 : 0)}${demandeData.requestedUnit ? ` ${demandeData.requestedUnit}` : ''}`
    });
  }
  if (demandeData.stockVerified !== undefined) {
    briefingItems.push({
      label: 'Vérification stock interne',
      value: `${demandeData.stockVerified ? 'Vérifié' : 'Non vérifié'}${
        typeof demandeData.availableStockQty === 'number'
          ? ` (dispo : ${formatPdfNumber(demandeData.availableStockQty)}${demandeData.requestedUnit ? ` ${demandeData.requestedUnit}` : ''})`
          : ''
      }`
    });
  }
  if (validator || delegate) {
    briefingItems.push({
      label: validator ? 'Validateur désigné' : 'Délégué / Intérim',
      value: [validator?.name, delegate ? `Intérim : ${delegate.name}` : null].filter(Boolean).join(' · ')
    });
  }

  briefingItems.push({
    label: 'Calendrier cible',
    value: [
      objective.startDate ? `Début ${formatPdfDate(objective.startDate)}` : null,
      demandeData.desiredNeedDate
        ? `Besoin ${formatPdfDate(demandeData.desiredNeedDate)}`
        : `Échéance ${formatPdfDate(objective.dueDate)}`
    ]
      .filter(Boolean)
      .join(' · '),
    tone: slaSummary.level === 'red' ? 'danger' : undefined
  });

  if (objective.completedAt) {
    briefingItems.push({
      label: 'Date de clôture',
      value: formatPdfDate(objective.completedAt, 'dd/MM/yyyy'),
      tone: 'success'
    });
  }
  if (demandeData.urgencyJustification) {
    briefingItems.push({
      label: 'Motif d’urgence',
      value: demandeData.urgencyJustification,
      tone: 'warning'
    });
  }

  ctx.drawKeyValueGrid(briefingItems, orientation === 'l' ? 3 : 2);

  const briefDescription = demandeData.specifications || objective.description;
  ctx.drawTextBlock(
    briefDescription || 'Aucune spécification détaillée renseignée pour cette opération.',
    'Objet de l’opération & spécifications du besoin'
  );

  // --- SECTION 2: AVANCEMENT OPÉRATIONNEL (RÉSUMÉ ULTRA-COMPACT SUR 3 LIGNES) ---
  if (includeWorkflow && flatSteps.length > 0) {
    ctx.drawSectionHeading(
      `${sectionNum++}. Avancement de l’opération`,
      `${validatedSteps} étape(s) validée(s) sur ${totalSteps} (${progressPct}%) · Vue synthétique en 3 jalons.`
    );

    const compactStepHooks = buildPillTableHooks(font, (data) => {
      if (data.column.index !== 3) return null;
      const row = progressRows[data.row.index];
      if (!row || !row.statusLabel || row.statusLabel === '—') return null;
      return { label: row.statusLabel, tone: row.tone };
    });

    autoTable(
      doc,
      ctx.baseTableOptions({
        startY: ctx.y,
        head: [['Jalon', 'Étape', 'Responsable & Repère', 'Statut']],
        body: progressRows.map((row) => [row.milestone, row.title, row.detail, row.statusLabel]),
        columnStyles: {
          0: { cellWidth: orientation === 'l' ? 46 : 38, fontStyle: 'bold' },
          1: { cellWidth: 'auto' },
          2: { cellWidth: orientation === 'l' ? 62 : 46 },
          3: { cellWidth: 28, halign: 'center' }
        },
        ...compactStepHooks
      })
    );
    ctx.y = ctx.getLastTableY() + 6.5;
  }

  // --- SECTION 3: DOSSIER ACHAT (SOURCING, SÉLECTION & CONDITIONS COMMERCIALES) ---
  if (
    includeProcurement &&
    hasAnyProcurementData(
      objective,
      approbData,
      sourcingData,
      decisionData,
      contractData,
      confData,
      linkedMatrix,
      matchedContract
    )
  ) {
    ctx.drawSectionHeading(
      `${sectionNum++}. Dossier Achat — Sourcing, sélection & conditions`,
      'Mise en concurrence, fournisseur retenu, justification du choix et modalités contractuelles.'
    );

    const procItems: PdfKeyValueItem[] = [];

    if (selectedSupplierName) {
      procItems.push({
        label: 'Fournisseur retenu',
        value: [
          selectedSupplierName,
          supplierCountry ? `(${supplierCountry})` : null,
          matchedSupplier?.status ? `· ${matchedSupplier.status}` : null
        ]
          .filter(Boolean)
          .join(' '),
        tone:
          matchedSupplier?.status === 'Suspendu'
            ? 'danger'
            : matchedSupplier?.status === 'Sous surveillance'
              ? 'warning'
              : 'info'
      });
    }

    if (sourcingData.consultationType || typeof sourcingData.offersReceivedCount === 'number') {
      const offersTxt =
        typeof sourcingData.offersReceivedCount === 'number'
          ? `${sourcingData.offersReceivedCount} offre(s) reçue(s)`
          : sourcingData.consultedSuppliers?.length
            ? `${sourcingData.consultedSuppliers.length} fournisseur(s) consulté(s)`
            : null;
      procItems.push({
        label: 'Consultation & Offres',
        value: [sourcingData.consultationType, offersTxt].filter(Boolean).join(' · ')
      });
    }

    if (matchedContract) {
      procItems.push({
        label: 'Contrat-cadre appliqué',
        value: `${matchedContract.reference} — ${matchedContract.title}`
      });
    }

    if (approbData.approvalDecision) {
      procItems.push({
        label: 'Décision d’approbation',
        value: [
          approbData.approvalDecision,
          approbData.validatorRole ? `(${approbData.validatorRole})` : null,
          approbData.signedAt ? `le ${formatPdfDate(approbData.signedAt)}` : null
        ]
          .filter(Boolean)
          .join(' '),
        tone:
          approbData.approvalDecision === 'Approuvé'
            ? 'success'
            : approbData.approvalDecision === 'Rejeté'
              ? 'danger'
              : 'warning'
      });
    }

    if (objective.waiver?.enabled || approbData.waiverThreeQuotes) {
      procItems.push({
        label: 'Dérogation 3 devis',
        value: [
          objective.waiver?.reason || 'Activée',
          objective.waiver?.approvedBy ? `Visa : ${objective.waiver.approvedBy}` : null
        ]
          .filter(Boolean)
          .join(' · '),
        tone: 'warning'
      });
    }

    if (
      typeof decisionData.technicalScore === 'number' ||
      typeof decisionData.financialScore === 'number' ||
      decisionData.isLowestBidder !== undefined
    ) {
      const evalParts: string[] = [];
      if (typeof decisionData.technicalScore === 'number') evalParts.push(`Tech. ${decisionData.technicalScore}/100`);
      if (typeof decisionData.financialScore === 'number') evalParts.push(`Fin. ${decisionData.financialScore}/100`);
      if (decisionData.isLowestBidder !== undefined) {
        evalParts.push(decisionData.isLowestBidder ? 'Moins-disant' : 'Mieux-disant (hors moins-disant)');
      }
      procItems.push({
        label: 'Évaluation & Positionnement',
        value: evalParts.join(' · ')
      });
    }

    if (contractData.contractDocType || poNumber) {
      procItems.push({
        label: 'Document contractuel / N° BC',
        value: [
          contractData.contractDocType || 'BC / Devis',
          poNumber,
          contractData.issueDate ? `du ${formatPdfDate(contractData.issueDate)}` : null
        ]
          .filter(Boolean)
          .join(' · ')
      });
    }

    if (decisionData.negotiatedPaymentTerms || finData.settlementMode) {
      procItems.push({
        label: 'Conditions de paiement',
        value: decisionData.negotiatedPaymentTerms || finData.settlementMode || '—'
      });
    }

    if (typeof decisionData.promisedDeliveryDays === 'number' || contractData.expectedDeliveryDate) {
      procItems.push({
        label: 'Délai & Livraison prévue',
        value: [
          typeof decisionData.promisedDeliveryDays === 'number'
            ? `${formatPdfNumber(decisionData.promisedDeliveryDays)} j promis`
            : null,
          contractData.expectedDeliveryDate
            ? `Prévue le ${formatPdfDate(contractData.expectedDeliveryDate)}`
            : null
        ]
          .filter(Boolean)
          .join(' · ')
      });
    }

    if (typeof decisionData.warrantyMonths === 'number' || contractData.delayPenalties) {
      procItems.push({
        label: 'Garantie & Pénalités',
        value: [
          typeof decisionData.warrantyMonths === 'number'
            ? `Garantie ${formatPdfNumber(decisionData.warrantyMonths)} mois`
            : null,
          contractData.delayPenalties ? `Pénalités : ${contractData.delayPenalties}` : null
        ]
          .filter(Boolean)
          .join(' · ')
      });
    }

    if (
      contractData.supplierAckReceived !== undefined ||
      contractData.fiscalIdsVerified !== undefined ||
      confData.kycStatus
    ) {
      const confParts: string[] = [];
      if (contractData.supplierAckReceived !== undefined) {
        confParts.push(
          contractData.supplierAckReceived
            ? `AR fournisseur reçu${contractData.supplierAckDate ? ` (${formatPdfDate(contractData.supplierAckDate)})` : ''}`
            : 'AR fournisseur en attente'
        );
      }
      if (confData.kycStatus) confParts.push(`KYC : ${confData.kycStatus}`);
      if (contractData.fiscalIdsVerified) confParts.push('Dossier fiscal vérifié');
      procItems.push({
        label: 'Conformité & Accusé réception',
        value: confParts.join(' · '),
        tone: confData.kycStatus === 'Défavorable' ? 'danger' : undefined
      });
    }

    if (confData.goodsOriginCountry || confData.licenseNumber || confData.preAuthAuthority) {
      procItems.push({
        label: 'Origine & Autorisation',
        value: [
          confData.goodsOriginCountry ? `Origine : ${confData.goodsOriginCountry}` : null,
          confData.preAuthAuthority ? `Autorité : ${confData.preAuthAuthority}` : null,
          confData.licenseNumber ? `Licence : ${confData.licenseNumber}` : null
        ]
          .filter(Boolean)
          .join(' · ')
      });
    }

    if (procItems.length > 0) {
      ctx.drawKeyValueGrid(procItems, 2);
    }

    // Choice / Waiver justification (critical decision context for superior)
    const rationaleParts: string[] = [];
    if (decisionData.choiceJustification) {
      rationaleParts.push(`Justification du choix fournisseur : ${decisionData.choiceJustification}`);
    }
    if (objective.waiver?.enabled && objective.waiver.justification) {
      rationaleParts.push(`Justification dérogation 3 devis : ${objective.waiver.justification}`);
    } else if (approbData.decisionReason && approbData.decisionReason !== objective.waiver?.justification) {
      rationaleParts.push(`Note d’approbation : ${approbData.decisionReason}`);
    }
    if (rationaleParts.length > 0) {
      ctx.drawTextBlock(rationaleParts.join('\n'), 'Justification & arbitrage achat');
    }

    // Mini Comparison Matrix (TCO) summary OR Consulted Suppliers compact table
    if (linkedMatrix && linkedMatrix.options.length > 0) {
      const ranked = [...linkedMatrix.options].sort((a, b) => (b.score || 0) - (a.score || 0)).slice(0, 5);
      const priceCrit = (linkedMatrix.criteria || []).find(
        (c) =>
          /prix|co[uû]t|montant|tarif|budget|tco/i.test(c.label) ||
          /dzd|da|eur|€|usd|\$/i.test(c.unit || '')
      );
      const tcoHooks = buildPillTableHooks(font, (data) => {
        if (data.column.index !== (priceCrit ? 4 : 3)) return null;
        const raw = String(data.cell.raw || '');
        const tone: SemanticTone = raw === 'Recommandé' ? 'success' : raw === 'Alternative' ? 'info' : 'neutral';
        return { label: raw, tone };
      });
      const tcoHead = priceCrit
        ? [['Rang', 'Fournisseur comparé (TCO)', 'Offre détectée', 'Score', 'Position']]
        : [['Rang', 'Fournisseur comparé (TCO)', 'Score', 'Position']];
      const tcoBody = ranked.map((opt, idx) => {
        const status = idx === 0 ? 'Recommandé' : idx === 1 ? 'Alternative' : 'Non retenu';
        if (priceCrit) {
          const rawVal = parseFloat(String(opt.values?.[priceCrit.id] ?? ''));
          const priceStr =
            Number.isFinite(rawVal) && rawVal > 0
              ? `${formatPdfNumber(rawVal, 0)} ${sanitizePdfText(priceCrit.unit || cur)}`
              : '—';
          return [`#${idx + 1}`, sanitizePdfText(opt.name), priceStr, `${opt.score}%`, status];
        }
        return [`#${idx + 1}`, sanitizePdfText(opt.name), `${opt.score}%`, status];
      });
      autoTable(
        doc,
        ctx.baseTableOptions({
          startY: ctx.y,
          head: tcoHead,
          body: tcoBody,
          columnStyles: priceCrit
            ? {
                0: { cellWidth: 14, halign: 'center', fontStyle: 'bold' },
                1: { cellWidth: 'auto', fontStyle: 'bold' },
                2: { cellWidth: 36, halign: 'right' },
                3: { cellWidth: 18, halign: 'center', fontStyle: 'bold' },
                4: { cellWidth: 28, halign: 'center' }
              }
            : {
                0: { cellWidth: 14, halign: 'center', fontStyle: 'bold' },
                1: { cellWidth: 'auto', fontStyle: 'bold' },
                2: { cellWidth: 20, halign: 'center', fontStyle: 'bold' },
                3: { cellWidth: 28, halign: 'center' }
              },
          ...tcoHooks
        })
      );
      ctx.y = ctx.getLastTableY() + 4.5;
      if (linkedMatrix.recommendation) {
        ctx.drawInfoStrip('Recommandation TCO', linkedMatrix.recommendation, 'success');
      }
    } else if (sourcingData.consultedSuppliers && sourcingData.consultedSuppliers.length > 0) {
      const supHooks = buildPillTableHooks(font, (data) => {
        if (data.column.index !== 2) return null;
        const raw = String(data.cell.raw || '');
        const tone: SemanticTone = raw === 'A répondu' ? 'success' : raw === 'Décliné' ? 'danger' : 'info';
        return { label: raw, tone };
      });
      autoTable(
        doc,
        ctx.baseTableOptions({
          startY: ctx.y,
          head: [['Fournisseur consulté', 'Contact', 'Statut réponse']],
          body: sourcingData.consultedSuppliers.slice(0, 6).map((cs) => [
            sanitizePdfText(cs.name || '—'),
            sanitizePdfText(cs.contact || '—'),
            sanitizePdfText(cs.status || 'Consulté')
          ]),
          columnStyles: {
            0: { cellWidth: 'auto', fontStyle: 'bold' },
            1: { cellWidth: orientation === 'l' ? 70 : 52 },
            2: { cellWidth: 28, halign: 'center' }
          },
          ...supHooks
        })
      );
      ctx.y = ctx.getLastTableY() + 6;
    }
  }

  // --- SECTION 4: SYNTHÈSE FINANCIÈRE, FACTURATION & DOSSIER COMEX ---
  if (includeFinancials && hasAnyFinancialOrComexData(objective, approbData, finData, clotureData)) {
    ctx.drawSectionHeading(
      `${sectionNum++}. Synthèse financière${opCtx.isComex || objective.comexData ? ' & dossier COMEX' : ' & facturation'}`,
      'Budget engagé, économies négociées, contrôle facture et coût de revient.'
    );

    const finItems: PdfKeyValueItem[] = [];

    if (typeof objective.initialEstimateAmount === 'number' && objective.initialEstimateAmount > 0) {
      finItems.push({ label: 'Estimation initiale HT', value: formatPdfAmount(objective.initialEstimateAmount, cur) });
    }
    if (
      typeof approbData.approvedBudgetHT === 'number' &&
      approbData.approvedBudgetHT > 0 &&
      approbData.approvedBudgetHT !== objective.initialEstimateAmount
    ) {
      finItems.push({ label: 'Budget approuvé HT', value: formatPdfAmount(approbData.approvedBudgetHT, cur) });
    }
    if (committedAmount !== undefined) {
      finItems.push({ label: 'Montant engagé / Retenu HT', value: formatPdfAmount(committedAmount, cur), tone: 'info' });
    }
    if (savings.hasData) {
      finItems.push({
        label: 'Économie réalisée (Saving)',
        value: `${savings.savingsDZD >= 0 ? '+' : ''}${formatPdfAmount(savings.savingsDZD, 'DZD')} (${savings.savingsPct >= 0 ? '+' : ''}${formatPdfNumber(savings.savingsPct, 1)}%)`,
        tone: savings.savingsDZD >= 0 ? 'success' : 'danger'
      });
    } else if (typeof decisionData.computedSaving === 'number' && decisionData.computedSaving !== 0) {
      finItems.push({
        label: 'Économie calculée',
        value: `${decisionData.computedSaving >= 0 ? '+' : ''}${formatPdfAmount(decisionData.computedSaving, cur)}`,
        tone: decisionData.computedSaving >= 0 ? 'success' : 'danger'
      });
    }
    if (objective.budgetCategory || objective.erpSync?.externalPoNumber) {
      finItems.push({
        label: 'Imputation budgétaire / ERP',
        value: [
          objective.budgetCategory || null,
          objective.erpSync?.externalPoNumber ? `PO ERP : ${objective.erpSync.externalPoNumber}` : null
        ]
          .filter(Boolean)
          .join(' · ')
      });
    }

    // Invoice & Payment breakdown (when Finance stepData is filled)
    if (finData.finalInvoiceNumber) {
      finItems.push({
        label: 'Facture finale',
        value: `N° ${finData.finalInvoiceNumber}${finData.invoiceDate ? ` (${formatPdfDate(finData.invoiceDate)})` : ''}`
      });
    }
    if (typeof finData.amountTTC === 'number' && finData.amountTTC > 0) {
      const taxBreakdown = [
        typeof finData.amountHT === 'number' ? `HT ${formatPdfAmount(finData.amountHT, cur)}` : null,
        typeof finData.tvaAmount === 'number' && finData.tvaAmount > 0 ? `TVA ${formatPdfAmount(finData.tvaAmount, cur)}` : null,
        typeof finData.stampDutyAmount === 'number' && finData.stampDutyAmount > 0
          ? `Timbre ${formatPdfAmount(finData.stampDutyAmount, cur)}`
          : null
      ]
        .filter(Boolean)
        .join(' · ');
      finItems.push({
        label: 'Montant TTC',
        value: taxBreakdown ? `${formatPdfAmount(finData.amountTTC, cur)} (${taxBreakdown})` : formatPdfAmount(finData.amountTTC, cur)
      });
    }
    if (typeof finData.netPayableAmount === 'number' && finData.netPayableAmount > 0) {
      finItems.push({
        label: 'Net à payer',
        value: [
          formatPdfAmount(finData.netPayableAmount, cur),
          finData.paymentExecutionDate ? `Réglé le ${formatPdfDate(finData.paymentExecutionDate)}` : null
        ]
          .filter(Boolean)
          .join(' · '),
        tone: finData.paymentExecutionDate ? 'success' : 'info'
      });
    } else if (finData.paymentExecutionDate) {
      finItems.push({
        label: 'Date de règlement',
        value: formatPdfDate(finData.paymentExecutionDate),
        tone: 'success'
      });
    }

    if (objective.threeWayMatch) {
      const twm = objective.threeWayMatch;
      const twmTone: SemanticTone =
        twm.status === 'Conforme'
          ? 'success'
          : twm.status === 'Bloqué litige' || twm.status === 'Écart détecté'
            ? 'danger'
            : 'warning';
      finItems.push(
        { label: 'Contrôle 3-Way Match', value: twm.status, tone: twmTone },
        {
          label: 'Triptyque BC / BR / Facture',
          value: `BC ${twm.poNumber || '—'} · BR ${twm.brNumber || '—'} · Fact. ${twm.invoiceNumber || '—'}${
            typeof twm.invoiceAmount === 'number' ? ` (${formatPdfAmount(twm.invoiceAmount, cur)})` : ''
          }`
        }
      );
    }

    if (objective.retentionGuarantee?.enabled) {
      const rg = objective.retentionGuarantee;
      finItems.push({
        label: 'Retenue de garantie',
        value: `${formatPdfNumber(rg.pct, 1)}% (${formatPdfAmount(rg.retainedAmountDZD, 'DZD')}) — ${rg.status}${
          rg.releaseDueDate ? ` · Lib. ${formatPdfDate(rg.releaseDueDate)}` : ''
        }`,
        tone: rg.status === 'Libérée' ? 'success' : rg.status === 'À libérer' ? 'warning' : 'info'
      });
    }

    if (finItems.length > 0) {
      ctx.drawKeyValueGrid(finItems, 2);
    }

    // COMEX structured dossier block (rendered ONLY when COMEX data exists)
    if (objective.comexData) {
      const cx = objective.comexData;
      const landed = computeComexLandedCost(cx, comexCfg);
      const cxDemurrage = demurrage || evaluateComexDemurrage(cx, comexCfg);
      const bundle = evaluateComexBundleCompleteness(objective, comexCfg);

      const comexItems: PdfKeyValueItem[] = [
        { label: 'Incoterm & Code SH', value: `${cx.incoterm || '—'} · SH ${cx.hsCode || '—'}` },
        { label: 'Mode règlement & Banque', value: `${cx.paymentMode || '—'} · ${cx.bankName || '—'}` },
        {
          label: 'Domiciliation bancaire',
          value: cx.domiciliationNumber
            ? `${cx.domiciliationNumber}${cx.domiciliationDate ? ` (${formatPdfDate(cx.domiciliationDate)})` : ''}`
            : '—'
        },
        { label: 'B/L ou LTA · Transitaire', value: `${cx.blOrAwbNumber || '—'} · ${cx.forwarderName || '—'}` },
        {
          label: 'Port & Arrivée (ETA)',
          value: `${cx.portName || '—'} · ETA ${formatPdfDate(cx.etaDate)}${cx.portArrivalDate ? ` · Arr. ${formatPdfDate(cx.portArrivalDate)}` : ''}`
        },
        {
          label: 'Douane D10 & Apurement',
          value: `D10 ${cx.d10Number || '—'} · Apurement : ${cx.bankClearanceStatus || 'Non démarré'}`
        }
      ];

      const finalLandedDZD =
        landed.totalLandedCostDZD > 0
          ? landed.totalLandedCostDZD
          : typeof clotureData.totalLandedCostDZD === 'number' && clotureData.totalLandedCostDZD > 0
            ? clotureData.totalLandedCostDZD
            : 0;

      if (finalLandedDZD > 0) {
        comexItems.push(
          {
            label: 'Coût de revient (Landed Cost)',
            value:
              landed.totalLandedCostDZD > 0
                ? `${formatPdfAmount(landed.totalLandedCostDZD, 'DZD')} (CIF ${formatPdfAmount(landed.cifDZD, 'DZD')} · Droits ${formatPdfAmount(landed.customsDutyDZD, 'DZD')})`
                : formatPdfAmount(finalLandedDZD, 'DZD'),
            tone: 'info'
          },
          {
            label: 'Surestaries & Liasse COMEX',
            value: `${cxDemurrage.estimatedDemurrageDZD > 0 ? `Surestaries ${formatPdfAmount(cxDemurrage.estimatedDemurrageDZD, 'DZD')}` : 'Aucune surestarie'} · Liasse ${bundle.receivedCount}/${bundle.totalRequired}`,
            tone: cxDemurrage.estimatedDemurrageDZD > 0 ? 'danger' : bundle.isComplete ? 'success' : 'warning'
          }
        );
      }

      ctx.drawKeyValueGrid(comexItems, 2);
    }
  }

  // --- SECTION 5: SUIVI LOGISTIQUE & RÉCEPTIONS (CONDITIONNEL) ---
  if (includeWorkflow && hasAnyLogisticsData(objective, logData)) {
    ctx.drawSectionHeading(
      `${sectionNum++}. Logistique & réceptions`,
      'Acheminement, contrôle de conformité physique et réceptions enregistrées.'
    );

    const logItems: PdfKeyValueItem[] = [];
    const deliverySite = logData.deliverySiteId
      ? (options?.sites || []).find((s) => s.id === logData.deliverySiteId)?.name
      : undefined;

    if (deliverySite) logItems.push({ label: 'Site de livraison', value: deliverySite });
    if (logData.transportMode || logData.carrierOrForwarder) {
      logItems.push({
        label: 'Transport & Prestataire',
        value: [logData.transportMode, logData.carrierOrForwarder].filter(Boolean).join(' · ')
      });
    }
    if (logData.actualReceptionDate) {
      logItems.push({ label: 'Date réception effective', value: formatPdfDate(logData.actualReceptionDate) });
    }
    if (logData.physicalConformity) {
      logItems.push({
        label: 'Conformité physique',
        value: `${logData.physicalConformity}${logData.reservesDetail ? ` — ${logData.reservesDetail}` : ''}`,
        tone:
          logData.physicalConformity === 'Conforme'
            ? 'success'
            : logData.physicalConformity === 'Avec réserves'
              ? 'warning'
              : 'danger'
      });
    }
    if (logData.containerAndSeal) {
      logItems.push({ label: 'Conteneur / Scellé', value: logData.containerAndSeal });
    }

    if (logItems.length > 0) {
      ctx.drawKeyValueGrid(logItems, 2);
    }

    if (objective.receptions && objective.receptions.length > 0) {
      ctx.ensureSpace(24);
      const recHooks = buildPillTableHooks(font, (data) => {
        if (data.column.index !== 5) return null;
        const raw = String(data.cell.raw || '');
        const tone: SemanticTone = raw === 'Conforme' ? 'success' : raw === 'Refusé' ? 'danger' : 'warning';
        return { label: raw, tone };
      });
      autoTable(
        doc,
        ctx.baseTableOptions({
          startY: ctx.y,
          head: [['N° BL', 'N° BR', 'Date réception', 'Qté commandée', 'Qté reçue', 'Conformité']],
          body: objective.receptions.map((r) => [
            sanitizePdfText(r.blNumber || '—'),
            sanitizePdfText(r.brNumber || '—'),
            formatPdfDate(r.date),
            formatPdfNumber(r.orderedQty),
            formatPdfNumber(r.receivedQty),
            sanitizePdfText(r.status)
          ]),
          columnStyles: {
            3: { halign: 'right' },
            4: { halign: 'right' },
            5: { halign: 'center', cellWidth: 28 }
          },
          ...recHooks
        })
      );
      ctx.y = ctx.getLastTableY() + 6;
    }
  }

  // --- MENTION COMPACTE DES PIÈCES AU DOSSIER (ZÉRO TABLEAU TECHNIQUE) ---
  if (includeAttachments && objective.attachments && objective.attachments.length > 0) {
    const attSummary = formatAttachmentsBriefingSummary(objective.attachments);
    ctx.drawInfoStrip(attSummary.label, attSummary.value, 'neutral');
  }

  // --- VISA & DÉCISION HIÉRARCHIQUE ---
  ctx.drawSignatureBlock('Visa & décision hiérarchique', [
    { role: 'Acheteur / Porteur', subtitle: assignee?.name || 'Préparation du dossier' },
    { role: 'Responsable Achats / Manager', subtitle: manager?.name || 'Revue & conformité' },
    { role: 'Direction / Supérieur', subtitle: `${companyName} · ${site?.name || 'Validation'}` }
  ]);

  // --- RUNNING HEADERS & PAGINATED FOOTERS ---
  ctx.finalizeChrome(
    `${companyName} — Briefing Opération ${refCode}`,
    `${site?.name || 'Global'} · ${generatedLabel}`,
    `Briefing Direction — ${companyName} · Dossier Opération & Achat (${refCode})`
  );

  doc.setProperties({
    subject: `Briefing Opérationnel & Achat ${refCode}`,
    author: companyName,
    creator: 'PUMA Industrial Procurement Management'
  });

  if (!options?.returnDoc) {
    const filename = `PUMA_BRIEFING_${(objective.internalReference || objective.id).toUpperCase()}_${format(new Date(), 'yyyyMMdd')}.pdf`;
    presentPdf(doc, filename, reportConfig.openMode ?? 'new_tab');
  }
  return doc;
}

// ============================================================================
// 2. RAPPORT STRATÉGIQUE ACHATS — COMEX
// ============================================================================
export function generateCOMEXReport(
  objectives: Objective[],
  sites: Site[],
  users: User[],
  reportConfig: ReportConfig,
  companyInfo: CompanyInfo,
  options?: ComexPdfOptions
): jsPDF {
  const comexOrientation = reportConfig.comexOrientation === 'portrait' ? 'p' : 'l';
  const ctx = new PdfLayoutContext(comexOrientation, reportConfig);
  const { doc, palette, font } = ctx;
  const comexCfg = options?.comexConfig || DEFAULT_COMEX_CONFIG_CLIENT;
  const companyName = sanitizePdfText(companyInfo?.name || 'PUMA');
  const periodLabel =
    options?.periodLabel || sanitizePdfText(format(new Date(), 'MMMM yyyy', { locale: fr }).toUpperCase());
  const generatedLabel = formatPdfDate(new Date().toISOString(), 'dd/MM/yyyy HH:mm');
  const includeFinancials = reportConfig.includeFinancials !== false;
  const includeRisk = reportConfig.includeRiskAnalysis !== false;

  // Non-mutating clone for safe sorting & aggregation
  const list = [...(objectives || [])];
  const totalCount = list.length;
  const completedCount = list.filter((o) => o.status === 'Terminé').length;
  const criticalCount = list.filter((o) => o.healthStatus === 'Critique').length;
  const blockedOrOverdueCount = list.filter(
    (o) => o.status === 'Bloqué' || o.status === 'En retard' || evaluateObjectiveSla(o).level === 'red'
  ).length;
  const activeHealthyCount = list.filter(
    (o) => o.status !== 'Terminé' && o.status !== 'Annulé' && o.healthStatus === 'Stable'
  ).length;
  const warningCount = Math.max(0, totalCount - completedCount - criticalCount - activeHealthyCount);

  const avgRisk =
    totalCount > 0 ? Math.round(list.reduce((acc, obj) => acc + (Number(obj.riskScore) || 0), 0) / totalCount) : 0;
  const slaCompliantCount = list.filter((o) => {
    const sla = evaluateObjectiveSla(o);
    return sla.level !== 'red' && o.status !== 'En retard' && o.status !== 'Bloqué';
  }).length;
  const slaRatePct = totalCount > 0 ? Math.round((slaCompliantCount / totalCount) * 100) : 100;

  // Multi-currency safe consolidation into DZD equivalent
  const currencyTotals = new Map<string, number>();
  let totalSpendDZD = 0;
  let totalSavingsDZD = 0;
  for (const obj of list) {
    const amt = typeof obj.quoteAmount === 'number' && Number.isFinite(obj.quoteAmount) ? obj.quoteAmount : 0;
    if (amt > 0) {
      const cur = obj.currency || 'DZD';
      currencyTotals.set(cur, (currencyTotals.get(cur) || 0) + amt);
      totalSpendDZD += convertAmountToDZD(amt, cur, comexCfg);
    }
    const sav = computeObjectiveSavings(obj, comexCfg);
    if (sav.hasData) totalSavingsDZD += sav.savingsDZD;
  }

  const fxBreakdownParts = [...currencyTotals.entries()]
    .filter(([cur, val]) => cur !== 'DZD' && val > 0)
    .map(([cur, val]) => `${formatPdfNumber(val)} ${cur}`);

  // --- HERO BANNER ---
  ctx.drawHeroBanner({
    eyebrow: 'DIRECTION ACHATS & COMMERCE EXTÉRIEUR (COMEX)',
    title: 'Rapport Stratégique du Portefeuille Achats',
    subtitle: `${companyName} · Synthèse exécutive multi-sites, respect SLA et pilotage des risques`,
    metaRight: [
      `Période : ${periodLabel}`,
      `Généré le ${generatedLabel}`,
      `Périmètre : ${totalCount} opération(s)`,
      `Sites couverts : ${sites.length}`
    ],
    companyInfo
  });

  // --- 4 EXECUTIVE KPI CARDS ---
  const kpis: PdfKpiCard[] = [
    includeFinancials
      ? {
          label: 'Volume Achats Consolidé',
          value: formatPdfCompactAmount(totalSpendDZD, 'DZD'),
          sublabel:
            fxBreakdownParts.length > 0
              ? `Dont ${fxBreakdownParts.join(' · ')}`
              : totalSavingsDZD > 0
                ? `Économies négociées : +${formatPdfCompactAmount(totalSavingsDZD, 'DZD')}`
                : `${totalCount} opération(s) suivie(s)`,
          tone: 'info'
        }
      : {
          label: 'Volume du Portefeuille',
          value: `${totalCount} dossiers`,
          sublabel: `${totalCount - completedCount} actifs · ${completedCount} clôturés`,
          tone: 'info'
        },
    {
      label: 'Opérations Clôturées',
      value: `${completedCount} / ${totalCount}`,
      sublabel: totalCount > 0 ? `${Math.round((completedCount / totalCount) * 100)}% du portefeuille finalisé` : 'Portefeuille vide',
      tone: 'success'
    },
    {
      label: 'Alertes & Hors SLA',
      value: `${criticalCount} ${criticalCount > 1 ? 'critiques' : 'critique'}`,
      sublabel: `${blockedOrOverdueCount} dossier(s) bloqué(s) ou en retard`,
      tone: criticalCount > 0 || blockedOrOverdueCount > 0 ? 'danger' : 'success'
    },
    {
      label: includeRisk ? 'Respect SLA & Risque' : 'Respect Global SLA',
      value: `${slaRatePct}% SLA`,
      sublabel: includeRisk ? `Index risque moyen : ${avgRisk}%` : `${slaCompliantCount}/${totalCount} dossiers maîtrisés`,
      tone: slaRatePct >= 80 ? 'success' : slaRatePct >= 60 ? 'warning' : 'danger'
    }
  ];
  ctx.drawKpiRow(kpis);

  // --- SEGMENTED HEALTH DISTRIBUTION BAR ---
  if (totalCount > 0) {
    ctx.drawSegmentedBar(
      [
        { label: 'Terminées', count: completedCount, color: TONE_PALETTES.success.solid },
        { label: 'En cours saines', count: activeHealthyCount, color: TONE_PALETTES.info.solid },
        { label: 'Attention', count: warningCount, color: TONE_PALETTES.warning.solid },
        { label: 'Critiques', count: criticalCount, color: TONE_PALETTES.danger.solid }
      ],
      `Conformité SLA : ${slaRatePct}%`
    );
  }

  // --- SECTION 1: RÉPARTITION PAR SITE ---
  const siteStats = new Map<
    string,
    { name: string; total: number; completed: number; critical: number; spendDZD: number; riskSum: number }
  >();
  for (const obj of list) {
    const sObj = sites.find((s) => s.id === obj.siteId);
    const key = sObj?.id || '__unknown__';
    const cur = siteStats.get(key) || {
      name: sObj?.name || 'Site non assigné',
      total: 0,
      completed: 0,
      critical: 0,
      spendDZD: 0,
      riskSum: 0
    };
    cur.total += 1;
    if (obj.status === 'Terminé') cur.completed += 1;
    if (obj.healthStatus === 'Critique' || obj.status === 'Bloqué' || obj.status === 'En retard') cur.critical += 1;
    cur.spendDZD += convertAmountToDZD(obj.quoteAmount, obj.currency, comexCfg);
    cur.riskSum += Number(obj.riskScore) || 0;
    siteStats.set(key, cur);
  }

  if (siteStats.size > 0) {
    ctx.drawSectionHeading(
      '1. Synthèse consolidée par site opérationnel',
      'Répartition de la charge, des alertes critiques et des engagements budgétaires par site.'
    );

    const siteHead = ['Site opérationnel', 'Dossiers', 'Clôturés', 'Alertes / Critiques'];
    if (includeFinancials) siteHead.push('Volume engagé (équiv. DZD)');
    if (includeRisk) siteHead.push('Risque moyen');

    const siteRows = [...siteStats.values()]
      .sort((a, b) => b.spendDZD - a.spendDZD || b.total - a.total)
      .map((st) => {
        const row = [
          sanitizePdfText(st.name),
          formatPdfNumber(st.total),
          `${st.completed} (${Math.round((st.completed / Math.max(1, st.total)) * 100)}%)`,
          String(st.critical)
        ];
        if (includeFinancials) row.push(formatPdfAmount(st.spendDZD, 'DZD'));
        if (includeRisk) row.push(`${Math.round(st.riskSum / Math.max(1, st.total))}%`);
        return row;
      });

    const siteColStyles: Record<number, { halign?: 'left' | 'center' | 'right'; fontStyle?: 'normal' | 'bold' }> = {
      0: { fontStyle: 'bold' },
      1: { halign: 'center' },
      2: { halign: 'center' },
      3: { halign: 'center' }
    };
    let nextIdx = 4;
    if (includeFinancials) {
      siteColStyles[nextIdx++] = { halign: 'right', fontStyle: 'bold' };
    }
    if (includeRisk) {
      siteColStyles[nextIdx] = { halign: 'center' };
    }

    autoTable(
      doc,
      ctx.baseTableOptions({
        startY: ctx.y,
        head: [siteHead],
        body: siteRows,
        columnStyles: siteColStyles
      })
    );
    ctx.y = ctx.getLastTableY() + 7;
  }

  // --- SECTION 2: PORTEFEUILLE DÉTAILLÉ DES OPÉRATIONS ---
  const maxRows = 40;
  const sortedOps = [...list].sort((a, b) => {
    const aCrit = a.healthStatus === 'Critique' || a.status === 'Bloqué' ? 1 : 0;
    const bCrit = b.healthStatus === 'Critique' || b.status === 'Bloqué' ? 1 : 0;
    if (bCrit !== aCrit) return bCrit - aCrit;
    const aAmt = convertAmountToDZD(a.quoteAmount, a.currency, comexCfg);
    const bAmt = convertAmountToDZD(b.quoteAmount, b.currency, comexCfg);
    if (bAmt !== aAmt) return bAmt - aAmt;
    return (b.riskScore || 0) - (a.riskScore || 0);
  });
  const shownOps = sortedOps.slice(0, maxRows);

  ctx.drawSectionHeading(
    '2. Portefeuille des opérations stratégiques',
    totalCount > maxRows
      ? `Top ${maxRows} opérations prioritaires affichées sur ${totalCount} (classées par criticité et montant consolidé).`
      : `${totalCount} opération(s) classée(s) par criticité et montant engagé.`
  );

  if (shownOps.length === 0) {
    ctx.drawCallout('info', 'PORTEFEUILLE VIDE SUR LA PÉRIODE', [
      'Aucune opération enregistrée dans le périmètre sélectionné.'
    ]);
  } else {
    const headCols = ['Réf.', 'Opération', 'Site', 'Porteur'];
    if (comexOrientation === 'l') headCols.push('Filière');
    if (includeFinancials) headCols.push('Montant');
    headCols.push('Avanc.', 'Statut');
    if (includeRisk) headCols.push('Risque');

    const statusColIdx = headCols.indexOf('Statut');
    const riskColIdx = headCols.indexOf('Risque');
    const amountColIdx = headCols.indexOf('Montant');
    const progColIdx = headCols.indexOf('Avanc.');

    const tableBody = shownOps.map((obj) => {
      const steps = collectOrderedSteps(obj);
      const done = steps.filter((s) => s.step.status === 'Validé').length;
      const pct = steps.length > 0 ? `${done}/${steps.length}` : obj.status === 'Terminé' ? '100%' : '—';
      const row = [
        sanitizePdfText(obj.internalReference || obj.id.toUpperCase()),
        sanitizePdfText(obj.title),
        sanitizePdfText(sites.find((s) => s.id === obj.siteId)?.name || '—'),
        sanitizePdfText(users.find((u) => u.id === obj.assigneeId)?.name || '—')
      ];
      if (comexOrientation === 'l') {
        row.push(resolveObjectiveScope(obj, options?.workflowTemplates || []));
      }
      if (includeFinancials) {
        row.push(
          typeof obj.quoteAmount === 'number' && obj.quoteAmount > 0
            ? formatPdfAmount(obj.quoteAmount, obj.currency || 'DZD')
            : '—'
        );
      }
      row.push(pct, sanitizePdfText(obj.status));
      if (includeRisk) {
        row.push(`${Math.round(Number(obj.riskScore) || 0)}%`);
      }
      return row;
    });

    // Footer totals row
    const totalRow = headCols.map((col, idx) => {
      if (idx === 0) return 'TOTAL';
      if (idx === 1) return `${totalCount} opération(s) consolidée(s)`;
      if (col === 'Montant') return `${formatPdfAmount(totalSpendDZD, 'DZD')} (éq.)`;
      if (col === 'Statut') return `${completedCount} ${completedCount > 1 ? 'clôturées' : 'clôturée'}`;
      if (col === 'Risque') return `Moy. ${avgRisk}%`;
      return '';
    });

    const pillHooks = buildPillTableHooks(font, (data) => {
      if (data.column.index === statusColIdx) {
        const val = String(data.cell.raw || '');
        return { label: val, tone: toneForObjectiveStatus(val) };
      }
      if (riskColIdx >= 0 && data.column.index === riskColIdx) {
        const num = parseInt(String(data.cell.raw || '0'), 10) || 0;
        return { label: `${num}%`, tone: toneForRiskScore(num) };
      }
      return null;
    });

    const colStyles: Record<number, { cellWidth?: number | 'auto'; halign?: 'left' | 'center' | 'right'; fontStyle?: 'normal' | 'bold' }> = {
      0: { cellWidth: comexOrientation === 'l' ? 24 : 20, fontStyle: 'bold' },
      1: { cellWidth: 'auto' },
      2: { cellWidth: comexOrientation === 'l' ? 30 : 22 },
      3: { cellWidth: comexOrientation === 'l' ? 30 : 24 }
    };
    if (comexOrientation === 'l') colStyles[4] = { cellWidth: 26, halign: 'center' };
    if (amountColIdx >= 0) colStyles[amountColIdx] = { cellWidth: comexOrientation === 'l' ? 32 : 26, halign: 'right', fontStyle: 'bold' };
    if (progColIdx >= 0) colStyles[progColIdx] = { cellWidth: 15, halign: 'center' };
    if (statusColIdx >= 0) colStyles[statusColIdx] = { cellWidth: 25, halign: 'center' };
    if (riskColIdx >= 0) colStyles[riskColIdx] = { cellWidth: 17, halign: 'center' };

    autoTable(
      doc,
      ctx.baseTableOptions({
        startY: ctx.y,
        head: [headCols],
        body: tableBody,
        foot: [totalRow],
        footStyles: {
          fillColor: palette.surfaceAlt,
          textColor: palette.ink,
          font,
          fontStyle: 'bold',
          fontSize: 7.6
        },
        didParseCell: (data) => {
          if (data.section === 'foot') {
            if (amountColIdx >= 0 && data.column.index === amountColIdx) {
              data.cell.styles.halign = 'right';
            } else if (
              data.column.index === statusColIdx ||
              (riskColIdx >= 0 && data.column.index === riskColIdx) ||
              (progColIdx >= 0 && data.column.index === progColIdx)
            ) {
              data.cell.styles.halign = 'center';
            }
          }
        },
        columnStyles: colStyles,
        ...pillHooks
      })
    );
    ctx.y = ctx.getLastTableY() + 7;
  }

  // --- SECTION 3: ESCALADES & POINTS D'ATTENTION DIRECTION ---
  const escalationOps = sortedOps
    .filter((o) => o.healthStatus === 'Critique' || o.status === 'Bloqué' || o.status === 'En retard')
    .slice(0, 10);

  if (escalationOps.length > 0) {
    ctx.drawSectionHeading(
      '3. Escalades & points d’attention direction',
      `${escalationOps.length} dossier(s) prioritaire(s) nécessitant un arbitrage ou déblocage COMEX.`
    );

    const escHooks = buildPillTableHooks(font, (data) => {
      if (data.column.index !== 4) return null;
      const val = String(data.cell.raw || '');
      return { label: val, tone: toneForHealth(val) };
    });

    autoTable(
      doc,
      ctx.baseTableOptions({
        startY: ctx.y,
        head: [['Réf.', 'Opération', 'Motif / État SLA', 'Porteur', 'Santé']],
        body: escalationOps.map((obj) => {
          const steps = collectOrderedSteps(obj);
          const blocked = steps.find((s) => s.step.status === 'Bloqué');
          const paused = steps.find((s) => s.step.status === 'En attente tiers');
          const sla = evaluateObjectiveSla(obj);
          const reason = blocked
            ? `Bloqué : ${blocked.step.blockingReason || blocked.step.title}`
            : paused
              ? `Attente ${paused.step.waitingThirdParty || 'tiers'} (${paused.step.title})`
              : sla.label;
          return [
            sanitizePdfText(obj.internalReference || obj.id.toUpperCase()),
            sanitizePdfText(obj.title),
            sanitizePdfText(reason),
            sanitizePdfText(users.find((u) => u.id === obj.assigneeId)?.name || '—'),
            sanitizePdfText(obj.healthStatus || 'Critique')
          ];
        }),
        columnStyles: {
          0: { cellWidth: 24, fontStyle: 'bold' },
          1: { cellWidth: 'auto' },
          2: { cellWidth: comexOrientation === 'l' ? 72 : 48 },
          3: { cellWidth: 32 },
          4: { cellWidth: 24, halign: 'center' }
        },
        ...escHooks
      })
    );
    ctx.y = ctx.getLastTableY() + 6;
  }

  ctx.finalizeChrome(
    `${companyName} — Rapport Stratégique COMEX (${periodLabel})`,
    `Généré le ${generatedLabel}`,
    `CONFIDENTIEL — DIRECTION ${companyName} · Rapport Stratégique Achats & COMEX`
  );

  doc.setProperties({
    subject: `Rapport Stratégique COMEX — ${periodLabel}`,
    author: companyName,
    creator: 'PUMA Industrial Procurement Management'
  });

  if (!options?.returnDoc) {
    presentPdf(doc, `PUMA_COMEX_REPORT_${format(new Date(), 'yyyyMMdd')}.pdf`, reportConfig.openMode ?? 'new_tab');
  }
  return doc;
}

// ============================================================================
// 3. RAPPORT D'ANALYSE & COMPARAISON FOURNISSEURS (COMPARISON MATRIX PDF)
// ============================================================================
export function generateComparisonMatrixPDF(
  matrix: ComparisonMatrix,
  reportConfig?: ReportConfig,
  companyInfo?: Partial<CompanyInfo>,
  options?: ComparisonMatrixPdfOptions
): jsPDF {
  const autoLandscape = (matrix.options?.length || 0) >= 4;
  const orientation: 'p' | 'l' =
    reportConfig?.orientation === 'landscape' || autoLandscape ? 'l' : 'p';
  const ctx = new PdfLayoutContext(orientation, reportConfig);
  const { doc, palette, font } = ctx;
  const companyName = sanitizePdfText(companyInfo?.name || 'PUMA');
  const generatedLabel = formatPdfDate(new Date().toISOString(), 'dd/MM/yyyy HH:mm');
  const rankedOptions = [...(matrix.options || [])].sort((a, b) => (b.score || 0) - (a.score || 0));
  const winner = rankedOptions[0] || null;
  const runnerUp = rankedOptions[1] || null;
  const scoreGap = winner && runnerUp ? winner.score - runnerUp.score : null;

  // Detect price criterion if present
  const priceCrit = (matrix.criteria || []).find(
    (c) =>
      /prix|co[uû]t|montant|tarif|budget|tco/i.test(c.label) ||
      /dzd|da|eur|€|usd|\$/i.test(c.unit || '')
  );
  const winnerPriceRaw = winner && priceCrit ? parseFloat(String(winner.values?.[priceCrit.id] ?? '')) : NaN;
  const winnerPriceText =
    Number.isFinite(winnerPriceRaw) && winnerPriceRaw > 0
      ? `${formatPdfNumber(winnerPriceRaw, 0)} ${sanitizePdfText(priceCrit?.unit || options?.linkedTask?.currency || 'DZD')}`
      : null;

  // --- HERO BANNER ---
  ctx.drawHeroBanner({
    eyebrow: 'ANALYSE MULTICRITÈRES · COMPARATIF OFFRES FOURNISSEURS',
    title: matrix.title || 'Rapport d’Analyse & Comparaison',
    subtitle: [
      `Objet / Produit : ${matrix.productName || 'Non spécifié'}`,
      options?.linkedTask ? `Opération liée : ${options.linkedTask.internalReference || options.linkedTask.title}` : null
    ]
      .filter(Boolean)
      .join(' · '),
    metaRight: [
      `Réf. : ${sanitizePdfText((matrix.taskId || matrix.id).toUpperCase())}`,
      `Généré le ${generatedLabel}`,
      `${rankedOptions.length} offre(s) comparée(s)`,
      `${matrix.criteria.length} critère(s) pondéré(s)`
    ],
    companyInfo
  });

  // --- EXECUTIVE RECOMMENDATION CALLOUT ---
  if (winner) {
    const verdictLines = [
      `Offre recommandée : ${winner.name} avec un score global pondéré de ${winner.score}%.`
    ];
    if (scoreGap !== null && runnerUp) {
      verdictLines.push(
        scoreGap > 0
          ? `Écart de +${scoreGap} point(s) devant #2 (${runnerUp.name} — ${runnerUp.score}%).`
          : `Égalité de score avec ${runnerUp.name} (${runnerUp.score}%) — arbitrage qualitatif recommandé.`
      );
    }
    if (winnerPriceText) {
      verdictLines.push(`Montant proposé détecté (${priceCrit?.label || 'Prix'}) : ${winnerPriceText}.`);
    }
    if (matrix.recommendation) {
      verdictLines.push(`Note d’analyse : ${matrix.recommendation}`);
    }
    ctx.drawCallout(
      winner.score >= 70 ? 'success' : winner.score >= 40 ? 'info' : 'warning',
      `RECOMMANDATION FINALE : ${winner.name.toUpperCase()} (${winner.score}%)`,
      verdictLines
    );
  }

  // --- SECTION 1: CLASSEMENT PONDÉRÉ ---
  ctx.drawSectionHeading(
    '1. Classement pondéré des offres',
    'Synthèse des scores normalisés sur 100% selon la grille de pondération définie.'
  );

  const rankHooks = buildPillTableHooks(font, (data) => {
    if (data.column.index !== 4) return null;
    const raw = String(data.cell.raw || '');
    const tone: SemanticTone = raw === 'Recommandé' ? 'success' : raw === 'Alternative' ? 'info' : 'neutral';
    return { label: raw, tone };
  });

  autoTable(
    doc,
    ctx.baseTableOptions({
      startY: ctx.y,
      head: [['Rang', 'Fournisseur / Option', 'Score pondéré', 'Écart vs #1', 'Décision']],
      body: rankedOptions.map((opt, idx) => {
        const diff = winner ? opt.score - winner.score : 0;
        const status = idx === 0 ? 'Recommandé' : idx === 1 ? 'Alternative' : 'Non retenu';
        return [
          `#${idx + 1}`,
          sanitizePdfText(opt.name),
          `${opt.score}%`,
          idx === 0 ? 'Référence' : `${diff} pts`,
          status
        ];
      }),
      columnStyles: {
        0: { cellWidth: 16, halign: 'center', fontStyle: 'bold' },
        1: { cellWidth: 'auto', fontStyle: 'bold' },
        2: { cellWidth: 38, halign: 'center', fontStyle: 'bold', valign: 'top' },
        3: { cellWidth: 26, halign: 'center' },
        4: { cellWidth: 30, halign: 'center' }
      },
      ...rankHooks,
      didDrawCell: (data) => {
        rankHooks.didDrawCell?.(data);
        // Draw crisp centered mini visual score bar underneath the centered score text (col 2)
        if (data.section === 'body' && data.column.index === 2) {
          const score = Math.max(0, Math.min(100, rankedOptions[data.row.index]?.score || 0));
          const barW = Math.max(14, data.cell.width - 10);
          const barX = data.cell.x + (data.cell.width - barW) / 2;
          const barY = data.cell.y + data.cell.height - 2.6;
          doc.setFillColor(...palette.surfaceAlt);
          doc.roundedRect(barX, barY, barW, 1.6, 0.5, 0.5, 'F');
          const fillColor =
            score >= 70 ? TONE_PALETTES.success.solid : score >= 40 ? TONE_PALETTES.warning.solid : TONE_PALETTES.danger.solid;
          doc.setFillColor(...fillColor);
          doc.roundedRect(barX, barY, Math.max(1.5, (barW * score) / 100), 1.6, 0.5, 0.5, 'F');
        }
      }
    })
  );
  ctx.y = ctx.getLastTableY() + 7;

  // --- SECTION 2: MATRICE DÉTAILLÉE DES CRITÈRES ---
  ctx.drawSectionHeading(
    '2. Matrice comparative détaillée par critère',
    'Valeurs saisies par fournisseur, pondération appliquée et sens d’optimisation.'
  );

  const totalWeight = matrix.criteria.reduce((acc, c) => acc + (Number(c.weight) || 0), 0);
  const matrixHead = [
    'Critère d’évaluation',
    'Poids',
    'Sens',
    ...rankedOptions.map((o) => sanitizePdfText(o.name))
  ];

  const matrixBody = matrix.criteria.map((crit) => {
    const dirLabel =
      crit.type === 'numeric'
        ? crit.betterDirection === 'lower'
          ? 'Bas = mieux'
          : 'Haut = mieux'
        : 'Note /10';
    const values = rankedOptions.map((opt) => {
      const raw = opt.values?.[crit.id];
      if (raw === undefined || raw === null || raw === '') return '—';
      const num = typeof raw === 'number' ? raw : parseFloat(String(raw));
      if (Number.isFinite(num) && String(raw).trim() !== '') {
        return `${formatPdfNumber(num, num % 1 !== 0 ? 2 : 0)}${crit.unit ? ` ${sanitizePdfText(crit.unit)}` : ''}`;
      }
      return sanitizePdfText(raw);
    });
    return [
      `${sanitizePdfText(crit.label)}${crit.unit ? ` (${sanitizePdfText(crit.unit)})` : ''}`,
      `×${formatPdfNumber(crit.weight)}`,
      dirLabel,
      ...values
    ];
  });

  const scoreFooterRow = [
    'SCORE FINAL PONDÉRÉ (%)',
    `Total ${formatPdfNumber(totalWeight)}`,
    'Sur 100%',
    ...rankedOptions.map((o) => `${o.score}%`)
  ];

  const matrixColStyles: Record<number, { cellWidth?: number | 'auto'; halign?: 'left' | 'center' | 'right'; fontStyle?: 'normal' | 'bold'; fillColor?: [number, number, number] }> = {
    0: { fontStyle: 'bold', cellWidth: orientation === 'l' ? 62 : 46 },
    1: { halign: 'center', cellWidth: 16 },
    2: { halign: 'center', cellWidth: 24 }
  };
  rankedOptions.forEach((_, idx) => {
    matrixColStyles[3 + idx] = {
      halign: 'right',
      ...(idx === 0 ? { fillColor: TONE_PALETTES.success.bg, fontStyle: 'bold' } : {})
    };
  });

  autoTable(
    doc,
    ctx.baseTableOptions({
      startY: ctx.y,
      head: [matrixHead],
      body: matrixBody,
      foot: [scoreFooterRow],
      footStyles: {
        fillColor: palette.secondary,
        textColor: contrastTextRgb(palette.secondary),
        font,
        fontStyle: 'bold',
        fontSize: 8
      },
      didParseCell: (data) => {
        if (data.section === 'foot') {
          if (data.column.index === 1 || data.column.index === 2) {
            data.cell.styles.halign = 'center';
          } else if (data.column.index >= 3) {
            data.cell.styles.halign = 'right';
          }
        }
      },
      columnStyles: matrixColStyles
    })
  );
  ctx.y = ctx.getLastTableY() + 7;

  // --- SECTION 3: PROS / CONS (IF ANY FILLED) ---
  const hasProsCons = rankedOptions.some((o) => (o.pros?.length || 0) > 0 || (o.cons?.length || 0) > 0);
  if (hasProsCons) {
    ctx.drawSectionHeading(
      '3. Points forts & points de vigilance par offre',
      'Synthèse qualitative complémentaire au scoring chiffré.'
    );

    autoTable(
      doc,
      ctx.baseTableOptions({
        startY: ctx.y,
        head: [['Fournisseur', 'Score', 'Points forts (+)', 'Points de vigilance (-)']],
        body: rankedOptions.map((opt) => [
          sanitizePdfText(opt.name),
          `${opt.score}%`,
          opt.pros?.length ? opt.pros.map((p) => `• ${sanitizePdfText(p)}`).join('\n') : '—',
          opt.cons?.length ? opt.cons.map((c) => `• ${sanitizePdfText(c)}`).join('\n') : '—'
        ]),
        columnStyles: {
          0: { cellWidth: 38, fontStyle: 'bold' },
          1: { cellWidth: 16, halign: 'center', fontStyle: 'bold' },
          2: { cellWidth: 'auto' },
          3: { cellWidth: 'auto' }
        }
      })
    );
    ctx.y = ctx.getLastTableY() + 7;
  }

  // --- VALIDATION DIRECTION ---
  ctx.drawSignatureBlock('Décision d’attribution & validation direction', [
    { role: 'Acheteur / Analyste', subtitle: 'Préparation & vérification des devis' },
    { role: 'Responsable Achats', subtitle: 'Revue pondération & conformité' },
    { role: 'Direction / Comité', subtitle: winner ? `Attribution : ${winner.name}` : 'Décision finale' }
  ]);

  ctx.finalizeChrome(
    `${companyName} — Comparatif Offres · ${matrix.productName || matrix.title}`,
    `Généré le ${generatedLabel}`,
    `Document confidentiel — ${companyName} · Matrice d’Analyse & Comparaison Fournisseurs`
  );

  doc.setProperties({
    subject: `Comparaison Fournisseurs — ${matrix.productName || matrix.title}`,
    author: companyName,
    creator: 'PUMA Industrial Procurement Management'
  });

  if (!options?.returnDoc) {
    presentPdf(
      doc,
      `Comparaison_${matrix.taskId || matrix.id}.pdf`,
      reportConfig?.openMode ?? 'new_tab'
    );
  }
  return doc;
}

// ============================================================================
// 4. APERÇU EN DIRECT DE LA CHARTE PDF (REPORT SETTINGS PREVIEW)
// ============================================================================
export function generateSamplePreviewPDF(
  reportConfig: ReportConfig,
  companyInfo: CompanyInfo,
  options?: { returnDoc?: boolean }
): jsPDF {
  const orientation = reportConfig.orientation === 'landscape' ? 'l' : 'p';
  const ctx = new PdfLayoutContext(orientation, reportConfig);
  const { doc, palette, font } = ctx;
  const companyName = sanitizePdfText(companyInfo?.name || 'PUMA');
  const generatedLabel = formatPdfDate(new Date().toISOString(), 'dd/MM/yyyy HH:mm');

  ctx.drawHeroBanner({
    eyebrow: 'SPÉCIMEN OFFICIEL · BRIEFING OPÉRATIONNEL & ACHAT',
    title: `${companyName} — Aperçu de Briefing PDF`,
    subtitle: `Format ${(reportConfig.pageSize || 'a4').toUpperCase()} · ${orientation === 'l' ? 'Paysage' : 'Portrait'} · Police ${font.toUpperCase()}`,
    metaRight: [
      `Généré le ${generatedLabel}`,
      `COMEX : ${reportConfig.comexOrientation === 'portrait' ? 'Portrait' : 'Paysage'}`,
      `Mode : ${reportConfig.openMode === 'download' ? 'Téléchargement' : 'Nouvel onglet'}`
    ],
    companyInfo
  });

  // Sample Executive KPI Row (mirrors the Briefing Direction structure)
  ctx.drawKpiRow([
    {
      label: 'Avancement Opération',
      value: '67% (4/6)',
      sublabel: 'En cours : Contractualisation BC',
      tone: 'info'
    },
    {
      label: reportConfig.includeFinancials !== false ? 'Montant Engagé' : 'Nature d’Opération',
      value: reportConfig.includeFinancials !== false ? '1 850 000 DZD' : 'Achat Stratégique',
      sublabel: reportConfig.includeFinancials !== false ? 'Économie : +8,4% vs estimé' : 'Périmètre : ACHATS LOCAUX',
      tone: reportConfig.includeFinancials !== false ? 'success' : 'neutral'
    },
    {
      label: 'Fournisseur',
      value: 'BASF Industrial',
      sublabel: 'Agréé · BC-2026-042',
      tone: 'success'
    },
    {
      label: 'Délai & Échéance',
      value: 'Dans les délais',
      sublabel: 'Livraison prévue : 28/12/2026',
      tone: 'success'
    }
  ]);

  ctx.drawSectionHeading(
    '1. Blocs actifs du Briefing Opérationnel & Achat',
    'Rapport orienté Direction : focus opération & achat, sans journal d’audit ni bruit technique.'
  );

  const statusHooks = buildPillTableHooks(font, (data) => {
    if (data.column.index !== 2) return null;
    const val = String(data.cell.raw || '');
    return { label: val, tone: val === 'Activée' ? 'success' : 'neutral' };
  });

  autoTable(
    doc,
    ctx.baseTableOptions({
      startY: ctx.y,
      head: [['Bloc du briefing PDF', 'Contenu exporté pour la Direction', 'Statut']],
      body: [
        [
          'Dossier Achat & Sélection fournisseur',
          'Consultation, offres / TCO, fournisseur retenu, justification du choix et conditions commerciales',
          reportConfig.includeProcurementDetails !== false ? 'Activée' : 'Masquée'
        ],
        [
          'Synthèse financière, facturation & COMEX',
          'Budget vs engagé, économies, HT/TTC/Net à payer, 3-Way Match et Landed Cost COMEX',
          reportConfig.includeFinancials !== false ? 'Activée' : 'Masquée'
        ],
        [
          'Résumé d’avancement (3 lignes) & Logistique',
          'Dernière étape validée · Étape en cours · Prochaine étape + réceptions',
          reportConfig.includeWorkflowTable !== false ? 'Activée' : 'Masquée'
        ],
        [
          'Mention compacte des pièces au dossier',
          'Une ligne synthétique listant les justificatifs ajoutés (ex. Pièces au dossier : Facture)',
          reportConfig.includeAttachments !== false ? 'Activée' : 'Masquée'
        ],
        [
          'Indicateur de risque (COMEX uniquement)',
          'Colonne et score moyen de risque réservés au rapport portefeuille COMEX',
          reportConfig.includeRiskAnalysis !== false ? 'Activée' : 'Masquée'
        ]
      ],
      columnStyles: {
        0: { fontStyle: 'bold', cellWidth: orientation === 'l' ? 76 : 56 },
        1: { cellWidth: 'auto' },
        2: { cellWidth: 26, halign: 'center' }
      },
      ...statusHooks
    })
  );
  ctx.y = ctx.getLastTableY() + 6;

  if (reportConfig.includeAttachments !== false) {
    ctx.drawInfoStrip(
      'Pièces au dossier (3)',
      'Demande d’Achat (DA), Proforma, Facture',
      'neutral'
    );
  }

  ctx.drawSectionHeading(
    '2. Aperçu typographique & palette appliquée',
    'Contrôle de lisibilité, contraste des en-têtes et formatage des montants et accents français.'
  );

  ctx.drawKeyValueGrid(
    [
      { label: 'Couleur primaire', value: (reportConfig.primaryColor || '#10B981').toUpperCase() },
      { label: 'Couleur secondaire', value: (reportConfig.secondaryColor || '#0F172A').toUpperCase() },
      { label: 'Typographie', value: font === 'times' ? 'Times New Roman' : font === 'courier' ? 'Courier' : 'Helvetica' },
      { label: 'En-tête & Pied de page', value: `${reportConfig.showHeader ? 'En-tête actif' : 'En-tête masqué'} · ${reportConfig.showFooter ? 'Pied de page actif' : 'Pied masqué'}` },
      { label: 'Format nombres & devises', value: '1 250 000 DZD · 45 800,50 EUR · 12 400 USD' },
      { label: 'Accents & ponctuation', value: 'Échéance, Clôture, Délai maîtrisé, N° 42 — « Conforme »' }
    ],
    2
  );

  // Subtle palette color swatches preview
  ctx.ensureSpace(12);
  doc.setFillColor(...palette.primary);
  doc.roundedRect(ctx.marginX, ctx.y, 26, 5.5, 1.5, 1.5, 'F');
  doc.setFillColor(...palette.secondary);
  doc.roundedRect(ctx.marginX + 30, ctx.y, 26, 5.5, 1.5, 1.5, 'F');
  doc.setFont(font, 'normal');
  doc.setFontSize(7.4);
  doc.setTextColor(...palette.inkSoft);
  doc.text('Nuancier institutionnel appliqué aux bandeaux, tableaux et indicateurs clés.', ctx.marginX + 61, ctx.y + 3.9);
  ctx.y += 9;

  ctx.finalizeChrome(
    `${companyName} — Aperçu de Charte PDF`,
    `Généré le ${generatedLabel}`,
    `Briefing Direction — ${companyName} · Spécimen de Charte PDF`
  );

  doc.setProperties({
    subject: 'Aperçu de Charte Graphique PDF — Briefing Direction',
    author: companyName,
    creator: 'PUMA Industrial Procurement Management'
  });

  if (!options?.returnDoc) {
    presentPdf(doc, 'PUMA_APERCU_RAPPORT.pdf', 'new_tab');
  }
  return doc;
}
