import type {
  AuditLogEntry,
  CanonicalUnitCategory,
  CurrencyCode,
  IncotermCode,
  NegotiatedPaymentTermsType,
  Objective,
  ObjectiveAttachment,
  OperationalUnitFormData,
  SettlementModeType,
  WorkflowBlock,
  WorkflowScope,
  WorkflowStep,
  WorkflowTemplate
} from '../types';
import { resolveObjectiveScope } from './slaUtils';

export const CANONICAL_CATEGORIES: readonly CanonicalUnitCategory[] = [
  'Demande',
  'Approbation',
  'Sourcing',
  'Décision',
  'Contractualisation',
  'Conformité',
  'Logistique',
  'Finance',
  'Clôture'
] as const;

export const ALLOWED_ATTACHMENT_EXTENSIONS = ['PDF', 'XLSX', 'XLS', 'JPG', 'JPEG', 'PNG', 'WEBP'] as const;
export const ALLOWED_ATTACHMENT_ACCEPT = '.pdf,.xlsx,.xls,.jpg,.jpeg,.png,.webp';

export const COUNTRIES_LIST = [
  'Algérie',
  'France',
  'Espagne',
  'Italie',
  'Allemagne',
  'Turquie',
  'Chine',
  'Belgique',
  'Pays-Bas',
  'Portugal',
  'Royaume-Uni',
  'États-Unis',
  'Émirats arabes unis',
  'Tunisie',
  'Maroc',
  'Inde',
  'Autre'
] as const;

export interface DocTypeOption {
  code: string;
  label: string;
}

export const CATEGORY_DOC_TYPES: Record<CanonicalUnitCategory, DocTypeOption[]> = {
  Demande: [
    { code: 'DA', label: "Demande d'Achat (DA)" },
    { code: 'CDC', label: 'Cahier des Charges (CDC)' },
    { code: 'FICHE_TECH', label: 'Fiche technique' },
    { code: 'PHOTO_NC', label: 'Photo pièce cassée / constat' }
  ],
  Approbation: [
    { code: 'DEROGATION', label: 'Fiche de dérogation signée' },
    { code: 'PV_COMITE', label: "PV comité d'investissement / DG" },
    { code: 'VISA_BUDGET', label: 'Visa budgétaire / DAF' }
  ],
  Sourcing: [
    { code: 'RFQ', label: 'Demande de cotation (RFQ)' },
    { code: 'PROFORMA', label: 'Facture proforma reçue' },
    { code: 'PV_VISITE', label: 'PV de visite de site' }
  ],
  Décision: [
    { code: 'TCO', label: 'Tableau comparatif des offres (TCO)' },
    { code: 'DEPOUILLEMENT', label: 'Rapport de dépouillement' },
    { code: 'HOMOLOGATION', label: "PV d'homologation fournisseur" }
  ],
  Contractualisation: [
    { code: 'BC', label: 'Bon de Commande (BC) signé' },
    { code: 'CONTRAT', label: 'Contrat / Marché paraphé' },
    { code: 'AR_FOURN', label: 'Accusé de réception fournisseur' },
    { code: 'ODS', label: 'Ordre de Service (ODS)' }
  ],
  Conformité: [
    { code: 'MSDS', label: 'Fiche MSDS / Sécurité' },
    { code: 'COO', label: "Certificat d'Origine / EUR.1" },
    { code: 'COA', label: "Certificat d'Analyse / Conformité" },
    { code: 'KYC_FISCAL', label: 'RC / NIF / NIS / AI' },
    { code: 'LICENCE', label: 'Pré-autorisation / Licence Algex' },
    { code: 'MISE_DEMEURE', label: 'Mise en demeure / Réclamation' }
  ],
  Logistique: [
    { code: 'BL', label: 'Bon de Livraison (BL) signé' },
    { code: 'BR', label: 'Bon de Réception (BR)' },
    { code: 'PACKING', label: 'Packing List' },
    { code: 'BL_LTA', label: 'Connaissement B/L ou LTA' },
    { code: 'D10', label: 'Déclaration Douane (D10)' },
    { code: 'BAE', label: 'Bon à Enlever (BAE)' },
    { code: 'PV_RECEPTION', label: 'PV de réception / mise en service' },
    { code: 'PHOTO_AVARIE', label: "Photos d'avaries / installation" }
  ],
  Finance: [
    { code: 'FACTURE', label: 'Facture définitive originale' },
    { code: 'DOM', label: 'Attestation de domiciliation' },
    { code: 'SWIFT', label: 'SWIFT MT700 / LC / RemDoc' },
    { code: 'OV', label: 'Ordre de virement / preuve paiement' }
  ],
  Clôture: [
    { code: 'APUREMENT', label: "Accusé d'apurement banque (D10)" },
    { code: 'IMMO', label: "Fiche d'immobilisation ERP" },
    { code: 'AVOIR', label: "Facture d'avoir" },
    { code: 'MAINLEVEE', label: 'Quittance / Mainlevée caution' }
  ]
};

export const ALL_DOC_TYPES: DocTypeOption[] = Object.values(CATEGORY_DOC_TYPES).flat();

const LEGACY_CAT_MAP: Record<string, CanonicalUnitCategory> = {
  'ANALYSE BESOIN': 'Demande',
  'CONSULTATION FOURNISSEURS': 'Sourcing',
  'ANALYSE & COMPARAISON': 'Décision',
  'NÉGOCIATION': 'Décision',
  'NEGOCIATION': 'Décision',
  'VALIDATION': 'Approbation',
  'COMMANDE': 'Contractualisation',
  'SUIVI LIVRAISON': 'Logistique',
  'RÉCEPTION': 'Logistique',
  'RECEPTION': 'Logistique',
  'CLÔTURE': 'Clôture',
  'CLOTURE': 'Clôture',
  'GESTION BLOQUAGE': 'Conformité',
  'ADMINISTRATIVES': 'Contractualisation'
};

/**
 * Resolves any workflow step into one of the 9 canonical operational categories (A–I).
 */
export function resolveStepCategory(step: Pick<WorkflowStep, 'category' | 'type' | 'title'>): CanonicalUnitCategory {
  if (step.category) {
    const trimmed = step.category.trim();
    if ((CANONICAL_CATEGORIES as readonly string[]).includes(trimmed)) {
      return trimmed as CanonicalUnitCategory;
    }
    const mapped = LEGACY_CAT_MAP[trimmed.toUpperCase()];
    if (mapped) return mapped;
  }

  const title = (step.title || '').toLowerCase();
  if (title.includes('clôture') || title.includes('apurement') || title.includes('immobilisation') || title.includes('mainlevée')) {
    return 'Clôture';
  }
  if (title.includes('facture') || title.includes('domiciliation') || title.includes('paiement') || title.includes('caisse') || title.includes('encaissement')) {
    return 'Finance';
  }
  if (title.includes('réception') || title.includes('livraison') || title.includes('dédouanement') || title.includes('embarquement') || title.includes('expédition') || title.includes('installation')) {
    return 'Logistique';
  }
  if (title.includes('conformité') || title.includes('liasse') || title.includes('kyc') || title.includes('réclamation') || title.includes('admission temporaire')) {
    return 'Conformité';
  }
  if (title.includes('bon de commande') || title.includes('contrat') || title.includes('ods') || title.includes('commande')) {
    return 'Contractualisation';
  }
  if (title.includes('comparative') || title.includes('dépouillement') || title.includes('homologation') || title.includes('évaluation technique')) {
    return 'Décision';
  }
  if (title.includes('consultation') || title.includes('appel d\'offres') || title.includes('visite de site') || title.includes('sourcing')) {
    return 'Sourcing';
  }
  if (title.includes('validation') || title.includes('approbation') || title.includes('dérogation') || title.includes('comité')) {
    return 'Approbation';
  }
  if (title.includes('besoin') || title.includes('cahier des charges') || title.includes('demande') || title.includes('alerte') || title.includes('constat')) {
    return 'Demande';
  }

  switch (step.type) {
    case 'Validation':
      return 'Approbation';
    case 'Consultation':
      return 'Sourcing';
    case 'Négociation':
      return 'Décision';
    case 'Finance':
      return 'Finance';
    case 'Logistique':
      return 'Logistique';
    case 'Contrôle':
      return 'Conformité';
    case 'Administratif':
      return 'Contractualisation';
    default:
      return 'Demande';
  }
}

export interface OperationContextInfo {
  scope: WorkflowScope;
  templateCode?: string;
  isComex: boolean;
  isLocal: boolean;
  isCapex: boolean;
  isLitigation: boolean;
  isServiceOrWorks: boolean;
  isTempAdmission: boolean;
  isSupplierOnboarding: boolean;
}

export function resolveOperationContext(
  objective: Objective,
  templates: WorkflowTemplate[] = []
): OperationContextInfo {
  const matchedTpl = objective.workflowTemplateId
    ? templates.find((t) => t.id === objective.workflowTemplateId)
    : undefined;
  const templateCode = objective.templateCode || matchedTpl?.code;
  const codeUpper = (templateCode || objective.workflowTemplateId || '').toUpperCase();
  const scope = resolveObjectiveScope(objective, templates);

  const steps = getAllSteps(objective);
  const demandeData = steps.find((s) => resolveStepCategory(s) === 'Demande')?.stepData;
  const decisionData = steps.find((s) => resolveStepCategory(s) === 'Décision')?.stepData;

  const isForeignSupplier = Boolean(
    decisionData?.supplierCountry &&
      decisionData.supplierCountry.trim().toLowerCase() !== 'algérie' &&
      decisionData.supplierCountry.trim().toLowerCase() !== 'algerie'
  );
  const isComex = scope === 'COMEX' || codeUpper.includes('CMX') || isForeignSupplier;
  const isLocal = !isComex && (scope === 'ACHATS LOCAUX' || codeUpper.includes('LOC'));
  const isCapex =
    codeUpper.includes('LOC-CAP') ||
    codeUpper.includes('LOC_CAP') ||
    objective.budgetCategory === 'CAPEX' ||
    demandeData?.needOrigin === 'CAPEX';
  const isLitigation = codeUpper.includes('TRV-LIT') || codeUpper.includes('TRV_LIT') || objective.type === 'Audit Sécurité';
  const isServiceOrWorks =
    codeUpper.includes('LOC-SRV') || codeUpper.includes('LOC_SRV') || objective.type === 'Achat Maintenance';
  const isTempAdmission = codeUpper.includes('CMX-ADM') || codeUpper.includes('CMX_ADM');
  const isSupplierOnboarding = codeUpper.includes('TRV-REF') || codeUpper.includes('TRV_REF');

  return {
    scope,
    templateCode,
    isComex,
    isLocal,
    isCapex,
    isLitigation,
    isServiceOrWorks,
    isTempAdmission,
    isSupplierOnboarding
  };
}

function getAllSteps(objective: Objective): WorkflowStep[] {
  if (objective.blocks && objective.blocks.length > 0) {
    return objective.blocks.flatMap((b) => b.tasks || []);
  }
  return objective.workflow || [];
}

/**
 * Checks whether an uploaded file has an allowed format (PDF, XLSX/XLS, JPG/PNG).
 */
export function isAllowedAttachmentFile(fileName: string, mimeType?: string): boolean {
  const ext = fileName.split('.').pop()?.toUpperCase() || '';
  if ((ALLOWED_ATTACHMENT_EXTENSIONS as readonly string[]).includes(ext)) return true;
  if (mimeType) {
    const m = mimeType.toLowerCase();
    if (
      m === 'application/pdf' ||
      m === 'image/jpeg' ||
      m === 'image/png' ||
      m === 'image/webp' ||
      m.includes('spreadsheet') ||
      m.includes('excel')
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Generates normalized filename for attachments:
 * e.g. `DA-2026-001_SOURCING_PROFORMA_20261222_devis-alpha.pdf`
 */
export function buildNormalizedAttachmentName(
  originalName: string,
  docType: string | undefined,
  refCode: string | undefined,
  category?: CanonicalUnitCategory
): string {
  const dotIdx = originalName.lastIndexOf('.');
  const rawBase = dotIdx > 0 ? originalName.slice(0, dotIdx) : originalName;
  const rawExt = dotIdx > 0 ? originalName.slice(dotIdx + 1).toLowerCase() : 'pdf';

  const sanitize = (str: string) =>
    str
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9_-]+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '');

  const refPart = sanitize(refCode || 'PUMA').toUpperCase().slice(0, 20) || 'PUMA';
  const catPart = category ? sanitize(category).toUpperCase().slice(0, 12) : 'DOC';
  const tagPart = sanitize(docType || 'PIECE').toUpperCase().slice(0, 16) || 'PIECE';
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const basePart = sanitize(rawBase).toLowerCase().slice(0, 40) || 'fichier';

  return `${refPart}_${catPart}_${tagPart}_${datePart}_${basePart}.${rawExt}`;
}

export function mapPaymentTermsToSettlementMode(
  terms?: NegotiatedPaymentTermsType
): SettlementModeType | undefined {
  switch (terms) {
    case 'Virement 30j':
      return 'Virement';
    case 'Chèque':
      return 'Chèque';
    case 'Comptant':
      return 'Caisse';
    case 'LC à vue':
    case 'LC différée':
      return 'LC';
    case 'RemDoc':
      return 'RemDoc';
    default:
      return undefined;
  }
}

function mapPriorityToUrgency(priority?: string): OperationalUnitFormData['urgencyLevel'] {
  if (priority === 'Urgent') return 'Critique (Fast-Track)';
  if (priority === 'Haute') return 'Prioritaire';
  return 'Standard';
}

function isNonEmpty(val: unknown): boolean {
  if (val === undefined || val === null) return false;
  if (typeof val === 'string') return val.trim().length > 0;
  if (typeof val === 'number') return Number.isFinite(val);
  if (typeof val === 'boolean') return true;
  if (Array.isArray(val)) return val.length > 0;
  return true;
}

/**
 * Hydrates initial step data from the Objective root fields and executes ALL 4 automatic
 * cross-step propagation rules (Zero Double Entry):
 * 1. Demande -> Approbation -> Sourcing: site_id, centre_cout, designation_specs, quantite, budget_estime_ht
 * 2. Décision -> Contractualisation -> Finance: fournisseur_retenu, montant_retenu_ht, devise, conditions_paiement
 * 3. Contractualisation -> Logistique -> Finance: numero_bc_contrat, date_livraison_prevue, retenue_garantie_pct
 * 4. Logistique -> Clôture: numero_d10, date_reception_effective, statut_conformite_physique
 *
 * Also calculates derived values (Saving, TTC, Net à payer, Coût de revient DZD) and syncs key fields
 * back to Objective root properties so KPIs, DoA, Budgets, Suppliers, COMEX & PDFs stay 100% in sync.
 */
export function hydrateAndPropagateObjective(
  objective: Objective,
  templates: WorkflowTemplate[] = [],
  options?: { updatedStepId?: string }
): Objective {
  const ctx = resolveOperationContext(objective, templates);
  const currencyDefault = (
    objective.currency === 'EUR' || objective.currency === 'USD' ? objective.currency : 'DZD'
  ) as CurrencyCode;

  // Clone blocks & tasks deeply enough to avoid mutating input
  const rawBlocks: WorkflowBlock[] =
    objective.blocks && objective.blocks.length > 0
      ? objective.blocks.map((b) => ({
          ...b,
          tasks: (b.tasks || []).map((t) => ({
            ...t,
            templateCode: t.templateCode || ctx.templateCode,
            stepData: t.stepData ? { ...t.stepData } : {}
          }))
        }))
      : objective.workflow && objective.workflow.length > 0
        ? [
            {
              id: 'default-block',
              title: 'ÉTAPES DU PROCESSUS',
              type: objective.workflow[0]?.type || 'Analyse',
              status: 'Active',
              order: 0,
              tasks: objective.workflow.map((t) => ({
                ...t,
                templateCode: t.templateCode || ctx.templateCode,
                stepData: t.stepData ? { ...t.stepData } : {}
              }))
            }
          ]
        : [];

  const allSteps = rawBlocks.flatMap((b) => b.tasks);

  // Collect latest valid data per category (if updatedStepId is given, prioritize it as source of truth)
  const findCategoryStep = (cat: CanonicalUnitCategory): WorkflowStep | undefined => {
    if (options?.updatedStepId) {
      const updated = allSteps.find((s) => s.id === options.updatedStepId && resolveStepCategory(s) === cat);
      if (updated) return updated;
    }
    return allSteps.find((s) => resolveStepCategory(s) === cat);
  };

  // --- 0. Hydrate Demande from Objective root fields if missing ---
  const demandeStep = findCategoryStep('Demande');
  if (demandeStep) {
    const d = demandeStep.stepData || {};
    if (!d.daNumber && objective.internalReference) d.daNumber = objective.internalReference;
    if (!d.requesterSiteId && objective.siteId) d.requesterSiteId = objective.siteId;
    if (!d.costCenter && objective.department) d.costCenter = objective.department;
    if (!d.specifications && objective.description) d.specifications = objective.description;
    if (d.estimatedBudgetHT === undefined && typeof objective.initialEstimateAmount === 'number') {
      d.estimatedBudgetHT = objective.initialEstimateAmount;
    } else if (d.estimatedBudgetHT === undefined && typeof objective.quoteAmount === 'number') {
      d.estimatedBudgetHT = objective.quoteAmount;
    }
    if (!d.currency) d.currency = currencyDefault;
    if (!d.urgencyLevel) d.urgencyLevel = mapPriorityToUrgency(objective.priority);
    if (!d.desiredNeedDate && objective.dueDate) {
      d.desiredNeedDate = objective.dueDate.slice(0, 10);
    }
    if (!d.needOrigin && ctx.isCapex) d.needOrigin = 'CAPEX';
    demandeStep.stepData = d;
  }

  // Hydrate Conformité / Logistique / Finance / Clôture from existing Objective.comexData / threeWayMatch / retentionGuarantee
  const comex = objective.comexData;
  const match = objective.threeWayMatch;
  const retention = objective.retentionGuarantee;

  const conformiteStep = findCategoryStep('Conformité');
  if (conformiteStep && comex) {
    const f = conformiteStep.stepData || {};
    if (!f.hsCode && comex.hsCode) f.hsCode = comex.hsCode;
    if (!f.incoterm && comex.incoterm) f.incoterm = comex.incoterm as IncotermCode;
    if (!f.legalExpiryDate && comex.reExportDeadline) f.legalExpiryDate = comex.reExportDeadline;
    conformiteStep.stepData = f;
  }

  const logistiqueStep = findCategoryStep('Logistique');
  if (logistiqueStep) {
    const g = logistiqueStep.stepData || {};
    if (!g.deliverySiteId && objective.siteId) g.deliverySiteId = objective.siteId;
    if (comex) {
      if (!g.blOrAwbNumber && comex.blOrAwbNumber) g.blOrAwbNumber = comex.blOrAwbNumber;
      if (!g.carrierOrForwarder && comex.forwarderName) g.carrierOrForwarder = comex.forwarderName;
      if (!g.arrivalPort && comex.portName) g.arrivalPort = comex.portName;
      if (!g.etaDate && comex.etaDate) g.etaDate = comex.etaDate;
      if (!g.d10Number && comex.d10Number) g.d10Number = comex.d10Number;
    }
    const lastRec = objective.receptions?.[objective.receptions.length - 1];
    if (lastRec) {
      if (!g.blNumber && lastRec.blNumber) g.blNumber = lastRec.blNumber;
      if (!g.brNumber && lastRec.brNumber) g.brNumber = lastRec.brNumber;
      if (!g.actualReceptionDate && lastRec.date) g.actualReceptionDate = lastRec.date;
    }
    logistiqueStep.stepData = g;
  }

  const financeStep = findCategoryStep('Finance');
  if (financeStep) {
    const h = financeStep.stepData || {};
    if (comex) {
      if (!h.domiciliationBank && comex.bankName) h.domiciliationBank = comex.bankName;
      if (!h.domiciliationNumber && comex.domiciliationNumber) h.domiciliationNumber = comex.domiciliationNumber;
      if (!h.domiciliationDate && comex.domiciliationDate) h.domiciliationDate = comex.domiciliationDate;
      if (!h.settlementMode && comex.paymentMode && comex.paymentMode !== 'Virement Export') {
        h.settlementMode = comex.paymentMode as SettlementModeType;
      }
    }
    if (match) {
      if (!h.poOrContractNumber && match.poNumber) h.poOrContractNumber = match.poNumber;
      if (!h.finalInvoiceNumber && match.invoiceNumber) h.finalInvoiceNumber = match.invoiceNumber;
      if (!h.invoiceDate && match.invoiceDate) h.invoiceDate = match.invoiceDate;
      if (h.amountHT === undefined && typeof match.invoiceAmount === 'number' && match.invoiceAmount > 0) {
        h.amountHT = match.invoiceAmount;
      }
      if (h.threeWayMatchValidated === undefined && match.status === 'Conforme') {
        h.threeWayMatchValidated = true;
      }
    }
    if (retention?.enabled) {
      if (h.retentionGuaranteePct === undefined) h.retentionGuaranteePct = retention.pct;
      if (h.retentionGuaranteeAmount === undefined) h.retentionGuaranteeAmount = retention.retainedAmountDZD;
    }
    financeStep.stepData = h;
  }

  const clotureStep = findCategoryStep('Clôture');
  if (clotureStep && comex) {
    const cl = clotureStep.stepData || {};
    if (cl.appliedFxRate === undefined && comex.landedCost?.fxRate) cl.appliedFxRate = comex.landedCost.fxRate;
    if (cl.fobValue === undefined && comex.landedCost?.fobAmount) cl.fobValue = comex.landedCost.fobAmount;
    if (cl.freightCost === undefined && comex.landedCost?.freightAmount) cl.freightCost = comex.landedCost.freightAmount;
    if (cl.insuranceCost === undefined && comex.landedCost?.insuranceAmount) cl.insuranceCost = comex.landedCost.insuranceAmount;
    if (cl.transitFeesDZD === undefined && comex.landedCost?.transitFeesDZD) cl.transitFeesDZD = comex.landedCost.transitFeesDZD;
    if (cl.localTransportDZD === undefined && comex.landedCost?.otherCostsDZD) cl.localTransportDZD = comex.landedCost.otherCostsDZD;
    if (!cl.bankClearanceDepositDate && comex.bankClearanceDate) cl.bankClearanceDepositDate = comex.bankClearanceDate;
    if (!cl.d10Number && comex.d10Number) cl.d10Number = comex.d10Number;
    clotureStep.stepData = cl;
  }

  // --- Shared values extracted from authoritative upstream steps ---
  const dData = demandeStep?.stepData || {};
  const approbStep = findCategoryStep('Approbation');
  const bData = approbStep?.stepData || {};
  const decisionStep = findCategoryStep('Décision');
  const decData = decisionStep?.stepData || {};
  const contractStep = findCategoryStep('Contractualisation');
  const eData = contractStep?.stepData || {};
  const gData = logistiqueStep?.stepData || {};

  // Hydrate Décision from objective supplier/quote if empty
  if (decisionStep) {
    if (!decData.selectedSupplierName && objective.supplierName) decData.selectedSupplierName = objective.supplierName;
    if (!decData.selectedSupplierId && objective.supplierId) decData.selectedSupplierId = objective.supplierId;
    if (decData.selectedAmountHT === undefined && typeof objective.quoteAmount === 'number') {
      decData.selectedAmountHT = objective.quoteAmount;
    }
    if (!decData.currency) decData.currency = dData.currency || currencyDefault;
    decisionStep.stepData = decData;
  }

  // Hydrate Approbation waiver from objective.waiver if present
  if (approbStep && objective.waiver?.enabled && bData.waiverThreeQuotes === undefined) {
    bData.waiverThreeQuotes = true;
    if (!bData.decisionReason && objective.waiver.justification) {
      bData.decisionReason = objective.waiver.justification;
    }
    approbStep.stepData = bData;
  }

  // =========================================================================
  // PROPAGATION RULE 1: Demande -> Approbation -> Sourcing
  // Fields: requesterSiteId, costCenter, specifications, requestedQty, requestedUnit, estimatedBudgetHT, currency
  // =========================================================================
  const demandeShared = {
    requesterSiteId: dData.requesterSiteId || objective.siteId,
    costCenter: dData.costCenter || objective.department,
    specifications: dData.specifications || objective.description,
    requestedQty: dData.requestedQty,
    requestedUnit: dData.requestedUnit,
    estimatedBudgetHT: dData.estimatedBudgetHT ?? objective.initialEstimateAmount,
    currency: dData.currency || currencyDefault
  };

  for (const step of allSteps) {
    const cat = resolveStepCategory(step);
    const data = step.stepData || {};

    if (cat === 'Approbation') {
      if (demandeShared.requesterSiteId) data.requesterSiteId = demandeShared.requesterSiteId;
      if (demandeShared.costCenter) data.costCenter = demandeShared.costCenter;
      if (demandeShared.specifications) data.specifications = demandeShared.specifications;
      if (demandeShared.requestedQty !== undefined) data.requestedQty = demandeShared.requestedQty;
      if (demandeShared.requestedUnit) data.requestedUnit = demandeShared.requestedUnit;
      if (demandeShared.estimatedBudgetHT !== undefined) {
        data.estimatedBudgetHT = demandeShared.estimatedBudgetHT;
        // Pre-fill approvedBudgetHT from estimatedBudgetHT only if not already modified by validator
        if (data.approvedBudgetHT === undefined) {
          data.approvedBudgetHT = demandeShared.estimatedBudgetHT;
        }
      }
      if (!data.currency && demandeShared.currency) data.currency = demandeShared.currency;
    }

    if (cat === 'Sourcing') {
      if (demandeShared.requesterSiteId) data.requesterSiteId = demandeShared.requesterSiteId;
      if (demandeShared.costCenter) data.costCenter = demandeShared.costCenter;
      if (demandeShared.specifications) data.specifications = demandeShared.specifications;
      if (demandeShared.requestedQty !== undefined) data.requestedQty = demandeShared.requestedQty;
      if (demandeShared.requestedUnit) data.requestedUnit = demandeShared.requestedUnit;
      if (demandeShared.estimatedBudgetHT !== undefined) data.estimatedBudgetHT = demandeShared.estimatedBudgetHT;
      if (!data.currency && demandeShared.currency) data.currency = demandeShared.currency;
      // Propagate waiver status from Approbation for the < 3 offers alert check
      if (bData.waiverThreeQuotes !== undefined) {
        data.waiverThreeQuotes = bData.waiverThreeQuotes;
      }
    }

    if (cat === 'Décision') {
      if (demandeShared.estimatedBudgetHT !== undefined && data.estimatedBudgetHT === undefined) {
        data.estimatedBudgetHT = demandeShared.estimatedBudgetHT;
      }
      if (!data.currency && demandeShared.currency) data.currency = demandeShared.currency;
      // Compute Saving live: (offersAverageHT || estimatedBudgetHT) - selectedAmountHT
      const baseline =
        typeof data.offersAverageHT === 'number' && data.offersAverageHT > 0
          ? data.offersAverageHT
          : typeof data.estimatedBudgetHT === 'number' && data.estimatedBudgetHT > 0
            ? data.estimatedBudgetHT
            : typeof objective.initialEstimateAmount === 'number' && objective.initialEstimateAmount > 0
              ? objective.initialEstimateAmount
              : undefined;
      if (baseline !== undefined && typeof data.selectedAmountHT === 'number' && data.selectedAmountHT > 0) {
        data.computedSaving = Math.round((baseline - data.selectedAmountHT) * 100) / 100;
      }
    }

    step.stepData = data;
  }

  // Re-read Décision after saving calculation
  const decisionLatest = findCategoryStep('Décision')?.stepData || {};

  // =========================================================================
  // PROPAGATION RULE 2: Décision -> Contractualisation -> Finance
  // Fields: selectedSupplierId/Name, selectedAmountHT, currency, negotiatedPaymentTerms
  // =========================================================================
  const decisionShared = {
    selectedSupplierId: decisionLatest.selectedSupplierId || objective.supplierId,
    selectedSupplierName: decisionLatest.selectedSupplierName || objective.supplierName,
    selectedAmountHT: decisionLatest.selectedAmountHT ?? objective.quoteAmount,
    currency: decisionLatest.currency || demandeShared.currency || currencyDefault,
    negotiatedPaymentTerms: decisionLatest.negotiatedPaymentTerms
  };

  for (const step of allSteps) {
    const cat = resolveStepCategory(step);
    const data = step.stepData || {};

    if (cat === 'Contractualisation') {
      if (decisionShared.selectedSupplierId) data.selectedSupplierId = decisionShared.selectedSupplierId;
      if (decisionShared.selectedSupplierName) data.selectedSupplierName = decisionShared.selectedSupplierName;
      if (decisionShared.currency) data.currency = decisionShared.currency;
      if (decisionShared.negotiatedPaymentTerms) data.negotiatedPaymentTerms = decisionShared.negotiatedPaymentTerms;
      if (decisionShared.selectedAmountHT !== undefined && data.committedAmountHT === undefined) {
        data.committedAmountHT = decisionShared.selectedAmountHT;
      }
    }

    step.stepData = data;
  }

  // Re-read Contractualisation
  const contractLatest = findCategoryStep('Contractualisation')?.stepData || {};

  // =========================================================================
  // PROPAGATION RULE 3: Contractualisation -> Logistique -> Finance
  // Fields: poOrContractNumber, expectedDeliveryDate, retentionGuaranteePct
  // =========================================================================
  const contractShared = {
    poOrContractNumber:
      contractLatest.poOrContractNumber ||
      eData.poOrContractNumber ||
      objective.threeWayMatch?.poNumber ||
      objective.erpSync?.externalPoNumber,
    expectedDeliveryDate: contractLatest.expectedDeliveryDate || eData.expectedDeliveryDate,
    committedAmountHT: contractLatest.committedAmountHT ?? decisionShared.selectedAmountHT,
    retentionGuaranteePct: contractLatest.retentionGuaranteePct ?? objective.retentionGuarantee?.pct
  };

  for (const step of allSteps) {
    const cat = resolveStepCategory(step);
    const data = step.stepData || {};

    if (cat === 'Logistique') {
      if (!data.deliverySiteId && demandeShared.requesterSiteId) {
        data.deliverySiteId = demandeShared.requesterSiteId;
      }
      if (contractShared.poOrContractNumber) data.poOrContractNumber = contractShared.poOrContractNumber;
      if (contractShared.expectedDeliveryDate) data.expectedDeliveryDate = contractShared.expectedDeliveryDate;
    }

    if (cat === 'Finance') {
      if (decisionShared.selectedSupplierId) data.selectedSupplierId = decisionShared.selectedSupplierId;
      if (decisionShared.selectedSupplierName) data.selectedSupplierName = decisionShared.selectedSupplierName;
      if (decisionShared.currency) data.currency = decisionShared.currency;
      if (decisionShared.negotiatedPaymentTerms) {
        data.negotiatedPaymentTerms = decisionShared.negotiatedPaymentTerms;
        if (!data.settlementMode) {
          const mappedMode = mapPaymentTermsToSettlementMode(decisionShared.negotiatedPaymentTerms);
          if (mappedMode) data.settlementMode = mappedMode;
        }
      }
      if (contractShared.poOrContractNumber) data.poOrContractNumber = contractShared.poOrContractNumber;
      if (contractShared.expectedDeliveryDate) data.expectedDeliveryDate = contractShared.expectedDeliveryDate;
      if (contractShared.retentionGuaranteePct !== undefined) {
        data.retentionGuaranteePct = contractShared.retentionGuaranteePct;
      }
      if (data.amountHT === undefined && typeof contractShared.committedAmountHT === 'number') {
        data.amountHT = contractShared.committedAmountHT;
      }

      // Compute Finance TTC & Net à Payer automatically
      const ht = typeof data.amountHT === 'number' && Number.isFinite(data.amountHT) ? data.amountHT : 0;
      const tva = typeof data.tvaAmount === 'number' && Number.isFinite(data.tvaAmount) ? data.tvaAmount : 0;
      const stamp =
        typeof data.stampDutyAmount === 'number' && Number.isFinite(data.stampDutyAmount) ? data.stampDutyAmount : 0;
      if (ht > 0 || tva > 0 || stamp > 0) {
        data.amountTTC = Math.round((ht + tva + stamp) * 100) / 100;
      }
      if (
        data.retentionGuaranteeAmount === undefined &&
        typeof data.retentionGuaranteePct === 'number' &&
        data.retentionGuaranteePct > 0 &&
        ht > 0
      ) {
        data.retentionGuaranteeAmount = Math.round(ht * (data.retentionGuaranteePct / 100) * 100) / 100;
      }
      if (typeof data.amountTTC === 'number') {
        const wht =
          typeof data.withholdingTaxAmount === 'number' && Number.isFinite(data.withholdingTaxAmount)
            ? data.withholdingTaxAmount
            : 0;
        const retAmt =
          typeof data.retentionGuaranteeAmount === 'number' && Number.isFinite(data.retentionGuaranteeAmount)
            ? data.retentionGuaranteeAmount
            : 0;
        data.netPayableAmount = Math.round((data.amountTTC - wht - retAmt) * 100) / 100;
      }
    }

    step.stepData = data;
  }

  // Re-read Logistique
  const logLatest = findCategoryStep('Logistique')?.stepData || gData;

  // =========================================================================
  // PROPAGATION RULE 4: Logistique -> Clôture
  // Fields: d10Number, actualReceptionDate, physicalConformity
  // =========================================================================
  for (const step of allSteps) {
    const cat = resolveStepCategory(step);
    if (cat !== 'Clôture') continue;
    const data = step.stepData || {};

    if (logLatest.d10Number) data.d10Number = logLatest.d10Number;
    if (logLatest.actualReceptionDate) data.actualReceptionDate = logLatest.actualReceptionDate;
    if (logLatest.physicalConformity) data.physicalConformity = logLatest.physicalConformity;

    // Auto-calculate totalLandedCostDZD when breakdown components are present
    const hasBreakdown =
      (typeof data.fobValue === 'number' && data.fobValue > 0) ||
      (typeof data.freightCost === 'number' && data.freightCost > 0) ||
      (typeof data.customsDutiesDZD === 'number' && data.customsDutiesDZD > 0) ||
      (typeof data.transitFeesDZD === 'number' && data.transitFeesDZD > 0) ||
      (typeof data.localTransportDZD === 'number' && data.localTransportDZD > 0);
    if (hasBreakdown) {
      const fx = typeof data.appliedFxRate === 'number' && data.appliedFxRate > 0 ? data.appliedFxRate : 1;
      const foreignSum = (data.fobValue || 0) + (data.freightCost || 0) + (data.insuranceCost || 0);
      data.totalLandedCostDZD = Math.round(
        foreignSum * fx +
          (data.customsDutiesDZD || 0) +
          (data.transitFeesDZD || 0) +
          (data.localTransportDZD || 0)
      );
    }

    if (objective.status === 'Terminé' && !data.finalClosedAt) {
      data.finalClosedAt = objective.completedAt || new Date().toISOString();
    }

    step.stepData = data;
  }

  // =========================================================================
  // SYNC BACK TO OBJECTIVE ROOT FIELDS (Single Source of Truth)
  // =========================================================================
  const confLatest = findCategoryStep('Conformité')?.stepData || {};
  const finLatest = findCategoryStep('Finance')?.stepData || {};
  const cloLatest = findCategoryStep('Clôture')?.stepData || {};

  const nextComexData =
    ctx.isComex ||
    confLatest.hsCode ||
    confLatest.incoterm ||
    logLatest.d10Number ||
    finLatest.domiciliationNumber ||
    objective.comexData
      ? {
          ...(objective.comexData || {}),
          ...(confLatest.hsCode ? { hsCode: confLatest.hsCode } : {}),
          ...(confLatest.incoterm ? { incoterm: confLatest.incoterm } : {}),
          ...(confLatest.legalExpiryDate ? { reExportDeadline: confLatest.legalExpiryDate } : {}),
          ...(logLatest.blOrAwbNumber ? { blOrAwbNumber: logLatest.blOrAwbNumber } : {}),
          ...(logLatest.carrierOrForwarder ? { forwarderName: logLatest.carrierOrForwarder } : {}),
          ...(logLatest.arrivalPort ? { portName: logLatest.arrivalPort } : {}),
          ...(logLatest.etaDate ? { etaDate: logLatest.etaDate } : {}),
          ...(logLatest.d10Number ? { d10Number: logLatest.d10Number } : {}),
          ...(finLatest.domiciliationBank ? { bankName: finLatest.domiciliationBank } : {}),
          ...(finLatest.domiciliationNumber ? { domiciliationNumber: finLatest.domiciliationNumber } : {}),
          ...(finLatest.domiciliationDate ? { domiciliationDate: finLatest.domiciliationDate } : {}),
          ...(cloLatest.bankClearanceDepositDate
            ? {
                bankClearanceDate: cloLatest.bankClearanceDepositDate,
                bankClearanceStatus: 'D10 déposé' as const
              }
            : {}),
          ...(cloLatest.fobValue !== undefined || cloLatest.appliedFxRate !== undefined
            ? {
                landedCost: {
                  ...(objective.comexData?.landedCost || {}),
                  ...(cloLatest.fobValue !== undefined ? { fobAmount: cloLatest.fobValue } : {}),
                  ...(cloLatest.freightCost !== undefined ? { freightAmount: cloLatest.freightCost } : {}),
                  ...(cloLatest.insuranceCost !== undefined ? { insuranceAmount: cloLatest.insuranceCost } : {}),
                  ...(cloLatest.appliedFxRate !== undefined ? { fxRate: cloLatest.appliedFxRate } : {}),
                  ...(cloLatest.transitFeesDZD !== undefined ? { transitFeesDZD: cloLatest.transitFeesDZD } : {}),
                  ...(cloLatest.localTransportDZD !== undefined ? { otherCostsDZD: cloLatest.localTransportDZD } : {})
                }
              }
            : {})
        }
      : objective.comexData;

  const nextThreeWayMatch =
    finLatest.finalInvoiceNumber || contractLatest.poOrContractNumber || objective.threeWayMatch
      ? {
          ...(objective.threeWayMatch || { status: 'En attente' as const }),
          ...(contractLatest.poOrContractNumber ? { poNumber: contractLatest.poOrContractNumber } : {}),
          ...(typeof contractLatest.committedAmountHT === 'number' ? { poAmount: contractLatest.committedAmountHT } : {}),
          ...(logLatest.brNumber ? { brNumber: logLatest.brNumber } : {}),
          ...(finLatest.finalInvoiceNumber ? { invoiceNumber: finLatest.finalInvoiceNumber } : {}),
          ...(typeof finLatest.amountHT === 'number' ? { invoiceAmount: finLatest.amountHT } : {}),
          ...(finLatest.invoiceDate ? { invoiceDate: finLatest.invoiceDate } : {}),
          ...(finLatest.threeWayMatchValidated ? { status: 'Conforme' as const } : {})
        }
      : objective.threeWayMatch;

  const nextRetention =
    (typeof contractLatest.retentionGuaranteePct === 'number' && contractLatest.retentionGuaranteePct > 0) ||
    objective.retentionGuarantee
      ? {
          ...(objective.retentionGuarantee || {
            enabled: true,
            pct: contractLatest.retentionGuaranteePct || 5,
            retainedAmountDZD: finLatest.retentionGuaranteeAmount || 0,
            status: 'Active' as const
          }),
          enabled:
            typeof contractLatest.retentionGuaranteePct === 'number'
              ? contractLatest.retentionGuaranteePct > 0
              : Boolean(objective.retentionGuarantee?.enabled),
          pct: contractLatest.retentionGuaranteePct ?? objective.retentionGuarantee?.pct ?? 0,
          retainedAmountDZD:
            finLatest.retentionGuaranteeAmount ?? objective.retentionGuarantee?.retainedAmountDZD ?? 0
        }
      : objective.retentionGuarantee;

  const nextWaiver =
    bData.waiverThreeQuotes === true
      ? {
          enabled: true,
          reason: objective.waiver?.reason || 'Dérogation validée en étape Approbation',
          justification: bData.decisionReason || objective.waiver?.justification,
          approvedBy: objective.waiver?.approvedBy,
          approvedAt: bData.signedAt || objective.waiver?.approvedAt
        }
      : bData.waiverThreeQuotes === false
        ? undefined
        : objective.waiver;

  return {
    ...objective,
    templateCode: ctx.templateCode || objective.templateCode,
    internalReference: dData.daNumber || objective.internalReference,
    siteId: dData.requesterSiteId || objective.siteId,
    department: dData.costCenter || objective.department,
    description: dData.specifications || objective.description,
    initialEstimateAmount:
      typeof dData.estimatedBudgetHT === 'number' ? dData.estimatedBudgetHT : objective.initialEstimateAmount,
    quoteAmount:
      typeof contractLatest.committedAmountHT === 'number'
        ? contractLatest.committedAmountHT
        : typeof decisionLatest.selectedAmountHT === 'number'
          ? decisionLatest.selectedAmountHT
          : objective.quoteAmount,
    currency:
      decisionLatest.currency || contractLatest.currency || dData.currency || objective.currency,
    supplierId: decisionLatest.selectedSupplierId || objective.supplierId,
    supplierName: decisionLatest.selectedSupplierName || objective.supplierName,
    supplierRating:
      typeof cloLatest.supplierQualityRating === 'number'
        ? cloLatest.supplierQualityRating
        : objective.supplierRating,
    budgetCategory: dData.needOrigin === 'CAPEX' ? 'CAPEX' : objective.budgetCategory,
    waiver: nextWaiver,
    comexData: nextComexData,
    threeWayMatch: nextThreeWayMatch,
    retentionGuarantee: nextRetention,
    blocks: rawBlocks,
    workflow: rawBlocks.flatMap((b) => b.tasks)
  };
}

export interface StepValidationResult {
  category: CanonicalUnitCategory;
  valid: boolean;
  missingFields: string[];
  warnings: string[];
  alerts: string[];
  filledRequiredCount: number;
  totalRequiredCount: number;
  summaryText: string;
}

function getStepAttachments(step: WorkflowStep, objective: Objective, category: CanonicalUnitCategory): ObjectiveAttachment[] {
  const expectedDocCodes = new Set(CATEGORY_DOC_TYPES[category].map((d) => d.code));
  return (objective.attachments || []).filter(
    (att) => att.stepId === step.id || (att.docType && expectedDocCodes.has(att.docType))
  );
}

/**
 * Validates ALL mandatory and conditional business rules for an operational unit (Categories A–I + Socle Commun)
 * before allowing submission/validation/closure.
 */
export function validateStepFormForCompletion(
  step: WorkflowStep,
  objective: Objective,
  templates: WorkflowTemplate[] = [],
  options?: { nowMs?: number }
): StepValidationResult {
  const nowMs = options?.nowMs ?? Date.now();
  const todayIso = new Date(nowMs).toISOString().slice(0, 10);
  const category = resolveStepCategory(step);
  const ctx = resolveOperationContext(objective, templates);
  const data: OperationalUnitFormData = step.stepData || {};
  const stepAtts = getStepAttachments(step, objective, category);
  const stepNotes = (objective.comments || []).filter((c) => c.stepId === step.id);

  const missingFields: string[] = [];
  const warnings: string[] = [];
  const alerts: string[] = [];
  let totalRequiredCount = 0;
  let filledRequiredCount = 0;

  const checkRequired = (label: string, condition: boolean) => {
    totalRequiredCount += 1;
    if (condition) {
      filledRequiredCount += 1;
    } else {
      missingFields.push(label);
    }
  };

  // --- Socle Commun checks ---
  checkRequired('Responsable nominatif', Boolean(step.assigneeId || objective.assigneeId));

  // Checklist micro_etapes: all checked OR justification note on step
  const microSteps = step.microSteps || [];
  if (microSteps.length > 0 && step.status !== 'Validé') {
    const uncheckedCount = microSteps.filter((m) => !m.isCompleted).length;
    if (uncheckedCount > 0 && stepNotes.length === 0) {
      checkRequired(`Checklist micro-étapes (${microSteps.length - uncheckedCount}/${microSteps.length}) ou note justificative`, false);
    } else {
      checkRequired('Checklist micro-étapes', true);
    }
  }

  // Proof badge requirement (Note / Photo)
  if (step.requirePhoto) {
    checkRequired('Preuve Photo / pièce jointe obligatoire (badge Photo)', stepAtts.length > 0);
  }
  if (step.requireNote) {
    const hasNoteOrJustification =
      stepNotes.length > 0 ||
      stepAtts.length > 0 ||
      isNonEmpty(data.decisionReason) ||
      isNonEmpty(data.d10Number) ||
      isNonEmpty(data.domiciliationNumber) ||
      isNonEmpty(data.lcRemdocSwiftRef) ||
      isNonEmpty(data.finalInvoiceNumber) ||
      isNonEmpty(data.reservesDetail);
    checkRequired('Justificatif / référence obligatoire (badge Note)', hasNoteOrJustification);
  }

  // --- Category-specific exhaustive checks (A through I) ---
  switch (category) {
    case 'Demande': {
      checkRequired("N° Demande d'Achat (DA)", isNonEmpty(data.daNumber || objective.internalReference));
      checkRequired('Site demandeur', isNonEmpty(data.requesterSiteId || objective.siteId));
      checkRequired('Centre de coût / Département', isNonEmpty(data.costCenter || objective.department));
      checkRequired('Origine du besoin', isNonEmpty(data.needOrigin));
      checkRequired("Niveau d'urgence", isNonEmpty(data.urgencyLevel));
      checkRequired('Désignation & Spécifications', isNonEmpty(data.specifications || objective.description));
      checkRequired('Quantité demandée (> 0)', typeof data.requestedQty === 'number' && data.requestedQty > 0);
      checkRequired('Unité de mesure', isNonEmpty(data.requestedUnit));
      checkRequired(
        'Budget estimé (HT)',
        typeof data.estimatedBudgetHT === 'number' && data.estimatedBudgetHT > 0
      );
      checkRequired('Date de besoin souhaitée', isNonEmpty(data.desiredNeedDate));
      if (data.desiredNeedDate && step.status !== 'Validé' && data.desiredNeedDate < todayIso) {
        alerts.push('La date de besoin souhaitée ne peut pas être antérieure à la date du jour.');
        missingFields.push('Date de besoin souhaitée (>= aujourd’hui)');
      }
      if (data.urgencyLevel === 'Critique (Fast-Track)') {
        checkRequired("Justification d'urgence (Critique)", isNonEmpty(data.urgencyJustification));
        alerts.push('Mode Fast-Track Critique : justification d’impact opérationnel requise.');
      }
      if (ctx.isServiceOrWorks) {
        checkRequired('Cahier des Charges (CDC) en pièce jointe', stepAtts.length > 0);
      }
      break;
    }

    case 'Approbation': {
      checkRequired('Décision de validation', isNonEmpty(data.approvalDecision));
      checkRequired(
        'Budget validé / Plafond autorisé',
        typeof data.approvedBudgetHT === 'number' && data.approvedBudgetHT > 0
      );
      const needsReason =
        data.approvalDecision === 'Rejeté' ||
        data.approvalDecision === 'Approuvé sous réserve' ||
        data.waiverThreeQuotes === true;
      if (needsReason) {
        checkRequired('Motif de la décision / réserve / dérogation', isNonEmpty(data.decisionReason));
      }
      if (data.approvalDecision === 'Rejeté') {
        alerts.push('Décision « Rejeté » : impossible de valider vers l’étape suivante. Créez une tâche corrective ou annulez le dossier.');
        missingFields.push('Décision favorable requise pour avancer (actuellement Rejeté)');
      }
      if (data.waiverThreeQuotes || ctx.isCapex) {
        checkRequired('Justificatif signé (Fiche dérogation / PV comité)', stepAtts.length > 0);
      }
      break;
    }

    case 'Sourcing': {
      checkRequired('Type de consultation', isNonEmpty(data.consultationType));
      checkRequired("Date d'envoi des RFQ", isNonEmpty(data.rfqSentDate));
      checkRequired('Date limite de remise des offres', isNonEmpty(data.offerDeadlineDate));
      if (data.rfqSentDate && data.offerDeadlineDate && data.offerDeadlineDate < data.rfqSentDate) {
        alerts.push("La date limite des offres doit être postérieure ou égale à la date d'envoi des RFQ.");
        missingFields.push('Date limite des offres (>= date envoi RFQ)');
      }
      checkRequired(
        'Tableau des fournisseurs consultés (min. 1)',
        Array.isArray(data.consultedSuppliers) && data.consultedSuppliers.some((s) => s.name.trim().length > 0)
      );
      const offersCount =
        typeof data.offersReceivedCount === 'number'
          ? data.offersReceivedCount
          : (data.consultedSuppliers || []).filter((s) => s.status === 'A répondu').length;
      checkRequired("Nombre d'offres reçues", typeof data.offersReceivedCount === 'number' && data.offersReceivedCount >= 0);

      const hasWaiver = Boolean(data.waiverThreeQuotes || objective.waiver?.enabled);
      if (offersCount < 3 && !hasWaiver && data.consultationType !== 'Gré à gré') {
        alerts.push(`Alerte 3 devis : seulement ${offersCount}/3 offres reçues sans dérogation validée.`);
      }
      if (data.offerDeadlineDate && step.status !== 'Validé') {
        const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(data.offerDeadlineDate.trim());
        if (m) {
          const nowD = new Date(nowMs);
          const todayUtc = Date.UTC(nowD.getUTCFullYear(), nowD.getUTCMonth(), nowD.getUTCDate());
          const targetUtc = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
          const diffDays = Math.round((targetUtc - todayUtc) / 86_400_000);
          if (diffDays === 1) {
            warnings.push('Rappel J-1 : relancer les fournisseurs avant la clôture des offres demain.');
          } else if (diffDays <= 0) {
            warnings.push('Date limite de remise des offres atteinte ou dépassée.');
          }
        }
      }
      checkRequired('Pièces jointes Sourcing (RFQ / Proformas / PV visite)', stepAtts.length > 0);
      break;
    }

    case 'Décision': {
      checkRequired('Fournisseur retenu', isNonEmpty(data.selectedSupplierName));
      checkRequired("Pays d'origine du fournisseur", isNonEmpty(data.supplierCountry));
      checkRequired(
        'Montant retenu (HT)',
        typeof data.selectedAmountHT === 'number' && data.selectedAmountHT > 0
      );
      checkRequired(
        'Délai de livraison promis (jours)',
        typeof data.promisedDeliveryDays === 'number' && data.promisedDeliveryDays > 0
      );
      checkRequired('Conditions de paiement négociées', isNonEmpty(data.negotiatedPaymentTerms));
      if (data.isLowestBidder === false) {
        checkRequired('Justification du choix (hors moins-disant)', isNonEmpty(data.choiceJustification));
        warnings.push('Fournisseur retenu différent du moins-disant : justification tracée en audit.');
      }
      checkRequired('Pièces jointes Décision (TCO / Rapport dépouillement)', stepAtts.length > 0);
      break;
    }

    case 'Contractualisation': {
      checkRequired('Type de document contractuel', isNonEmpty(data.contractDocType));
      checkRequired('N° BC / N° Contrat (ERP Odoo)', isNonEmpty(data.poOrContractNumber));
      checkRequired("Date d'émission", isNonEmpty(data.issueDate));
      checkRequired('Date de livraison / fin prévue', isNonEmpty(data.expectedDeliveryDate));
      checkRequired(
        'Montant ferme engagé (HT)',
        typeof data.committedAmountHT === 'number' && data.committedAmountHT > 0
      );
      if (ctx.isLocal) {
        checkRequired('Identifiants fiscaux vérifiés (RC, NIF, NIS, AI)', data.fiscalIdsVerified === true);
      }
      checkRequired(
        'Accusé de réception fournisseur + date',
        data.supplierAckReceived === true && isNonEmpty(data.supplierAckDate)
      );
      checkRequired('Pièces jointes Contractualisation (BC / Contrat / AR / ODS)', stepAtts.length > 0);
      break;
    }

    case 'Conformité': {
      if (ctx.isComex) {
        const cleanHs = (data.hsCode || '').replace(/[\s.-]/g, '');
        checkRequired('Code HS douanier (8 ou 10 chiffres)', /^\d{8}(\d{2})?$/.test(cleanHs));
        checkRequired('Incoterm', isNonEmpty(data.incoterm));
        checkRequired("Pays d'origine de la marchandise", isNonEmpty(data.goodsOriginCountry));
        checkRequired('Pré-autorisation / Licence évaluée', typeof data.preAuthRequired === 'boolean');
      }
      if (data.preAuthRequired) {
        checkRequired('N° Licence / Autorisation', isNonEmpty(data.licenseNumber));
      }
      if (ctx.isSupplierOnboarding) {
        checkRequired('Statut KYC / Homologation', isNonEmpty(data.kycStatus));
        if (data.kycStatus === 'Défavorable') {
          alerts.push('Avis KYC Défavorable : intégration fournisseur bloquée.');
        }
      }
      if (data.legalExpiryDate) {
        const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(data.legalExpiryDate.trim());
        if (m) {
          const nowD = new Date(nowMs);
          const todayUtc = Date.UTC(nowD.getUTCFullYear(), nowD.getUTCMonth(), nowD.getUTCDate());
          const targetUtc = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
          const daysLeft = Math.round((targetUtc - todayUtc) / 86_400_000);
          if (daysLeft <= 0) {
            alerts.push(`Échéance légale dépassée (${data.legalExpiryDate}) !`);
          } else if (daysLeft <= 30) {
            alerts.push(`Alerte J-30 : échéance légale / Admission Temporaire dans ${daysLeft} jour(s).`);
          }
        }
      }
      checkRequired('Pièces jointes Conformité (MSDS / COO / KYC / Licence)', stepAtts.length > 0);
      break;
    }

    case 'Logistique': {
      checkRequired('Site de livraison / dépotage', isNonEmpty(data.deliverySiteId || objective.siteId));
      checkRequired('Mode de transport', isNonEmpty(data.transportMode));
      checkRequired('Transporteur / Compagnie / Transitaire', isNonEmpty(data.carrierOrForwarder));
      if (ctx.isLocal) {
        checkRequired('N° BL (Bon de Livraison)', isNonEmpty(data.blNumber));
        checkRequired('N° BR (Bon de Réception)', isNonEmpty(data.brNumber));
      }
      if (ctx.isComex) {
        checkRequired('N° B/L (Connaissement) / LTA (AWB)', isNonEmpty(data.blOrAwbNumber));
        checkRequired("Port / Aéroport d'embarquement & arrivée", isNonEmpty(data.loadingPort) && isNonEmpty(data.arrivalPort));
        checkRequired('Date ETA (arrivée estimée)', isNonEmpty(data.etaDate));
        checkRequired('N° Déclaration en douane (D10)', isNonEmpty(data.d10Number));
        checkRequired('Date du Bon à Enlever (BAE)', isNonEmpty(data.baeDate));
      }
      checkRequired('Date de réception effective', isNonEmpty(data.actualReceptionDate));
      checkRequired('Statut conformité physique', isNonEmpty(data.physicalConformity));
      if (
        data.physicalConformity === 'Avec réserves' ||
        data.physicalConformity === 'Non conforme (Quarantaine)'
      ) {
        checkRequired('Détail des réserves / avaries', isNonEmpty(data.reservesDetail));
        alerts.push(
          data.physicalConformity === 'Non conforme (Quarantaine)'
            ? 'Marchandise en Quarantaine — pensez à déclarer un Litige / NC (TRV-LIT-12).'
            : 'Réception avec réserves documentées.'
        );
      }
      checkRequired('Pièces jointes Logistique (BL / Packing List / D10 / BAE / PV)', stepAtts.length > 0);
      break;
    }

    case 'Finance': {
      if (ctx.isComex) {
        checkRequired('Banque domiciliataire', isNonEmpty(data.domiciliationBank));
        checkRequired('N° de Domiciliation bancaire', isNonEmpty(data.domiciliationNumber));
        checkRequired('Date de domiciliation', isNonEmpty(data.domiciliationDate));
      }
      checkRequired('Mode de règlement', isNonEmpty(data.settlementMode));
      if (ctx.isComex || data.settlementMode === 'LC' || data.settlementMode === 'RemDoc') {
        checkRequired('N° Dossier LC / RemDoc / SWIFT (MT700)', isNonEmpty(data.lcRemdocSwiftRef));
      }
      checkRequired('N° Facture définitive', isNonEmpty(data.finalInvoiceNumber));
      checkRequired('Date de facture', isNonEmpty(data.invoiceDate));
      checkRequired('Montant HT', typeof data.amountHT === 'number' && data.amountHT > 0);
      checkRequired('Rapprochement 3 voies (3-Way Match : BC = BR = Facture)', data.threeWayMatchValidated === true);
      checkRequired("Date d'exécution du paiement", isNonEmpty(data.paymentExecutionDate));
      checkRequired('Pièces jointes Finance (Facture / Domiciliation / SWIFT / OV)', stepAtts.length > 0);
      break;
    }

    case 'Clôture': {
      if (ctx.isComex) {
        checkRequired(
          'Coût de revient total (DZD)',
          typeof data.totalLandedCostDZD === 'number' && data.totalLandedCostDZD > 0
        );
        checkRequired(
          'Taux de change appliqué',
          typeof data.appliedFxRate === 'number' && data.appliedFxRate > 0
        );
        checkRequired("Date dépôt dossier d'apurement", isNonEmpty(data.bankClearanceDepositDate));
      }
      if (ctx.isCapex) {
        checkRequired("N° d'immobilisation ERP / Code QR", isNonEmpty(data.erpAssetQrCode));
      }
      if (ctx.isLitigation) {
        checkRequired("Montant de l'avoir reçu", typeof data.creditNoteAmount === 'number' && data.creditNoteAmount >= 0);
      }
      checkRequired('Pièces jointes Clôture (Apurement / Immo / Avoir)', stepAtts.length > 0);
      break;
    }
  }

  const summaryText = buildStepDataSummary(category, data, objective);

  return {
    category,
    valid: missingFields.length === 0,
    missingFields,
    warnings,
    alerts,
    filledRequiredCount,
    totalRequiredCount,
    summaryText
  };
}

/**
 * Generates a concise single-line valid summary for the closed SmartDrawer header (AGENTS.md Golden Rule).
 */
export function buildStepDataSummary(
  category: CanonicalUnitCategory,
  data: OperationalUnitFormData,
  objective: Objective
): string {
  const cur = data.currency || objective.currency || 'DZD';
  const fmtMoney = (n?: number, c = cur) =>
    typeof n === 'number' && Number.isFinite(n) && n > 0 ? `${n.toLocaleString('fr-FR')} ${c}` : null;

  switch (category) {
    case 'Demande':
      return (
        [
          data.daNumber || objective.internalReference,
          data.requestedQty ? `${data.requestedQty} ${data.requestedUnit || 'Unité'}` : null,
          fmtMoney(data.estimatedBudgetHT)
        ]
          .filter(Boolean)
          .join(' · ') || 'Fiche Demande à renseigner'
      );
    case 'Approbation':
      return (
        [
          data.approvalDecision,
          fmtMoney(data.approvedBudgetHT),
          data.waiverThreeQuotes ? 'Dérogation 3 devis' : null
        ]
          .filter(Boolean)
          .join(' · ') || 'En attente de décision'
      );
    case 'Sourcing':
      return (
        [
          data.consultationType,
          typeof data.offersReceivedCount === 'number' ? `${data.offersReceivedCount} offre(s)` : null,
          data.offerDeadlineDate ? `Éch. ${data.offerDeadlineDate}` : null
        ]
          .filter(Boolean)
          .join(' · ') || 'Consultation à lancer'
      );
    case 'Décision':
      return (
        [
          data.selectedSupplierName,
          fmtMoney(data.selectedAmountHT),
          typeof data.computedSaving === 'number' && data.computedSaving !== 0
            ? `Saving ${data.computedSaving > 0 ? '+' : ''}${data.computedSaving.toLocaleString('fr-FR')} ${cur}`
            : null
        ]
          .filter(Boolean)
          .join(' · ') || 'Attribution à renseigner'
      );
    case 'Contractualisation':
      return (
        [
          data.poOrContractNumber,
          fmtMoney(data.committedAmountHT),
          data.supplierAckReceived ? 'AR reçu' : null
        ]
          .filter(Boolean)
          .join(' · ') || 'BC / Contrat à émettre'
      );
    case 'Conformité':
      return (
        [
          data.hsCode ? `HS ${data.hsCode}` : null,
          data.incoterm,
          data.kycStatus ? `KYC ${data.kycStatus}` : null
        ]
          .filter(Boolean)
          .join(' · ') || 'Contrôle réglementaire à renseigner'
      );
    case 'Logistique':
      return (
        [
          data.d10Number ? `D10 ${data.d10Number}` : data.blNumber ? `BL ${data.blNumber}` : null,
          data.actualReceptionDate ? `Reçu ${data.actualReceptionDate}` : null,
          data.physicalConformity
        ]
          .filter(Boolean)
          .join(' · ') || 'Réception / transit à renseigner'
      );
    case 'Finance':
      return (
        [
          data.finalInvoiceNumber ? `Fact. ${data.finalInvoiceNumber}` : null,
          fmtMoney(data.netPayableAmount ?? data.amountTTC ?? data.amountHT),
          data.threeWayMatchValidated ? '3-Way OK' : null
        ]
          .filter(Boolean)
          .join(' · ') || 'Facturation / règlement à renseigner'
      );
    case 'Clôture':
      return (
        [
          fmtMoney(data.totalLandedCostDZD, 'DZD'),
          data.erpAssetQrCode ? `Immo ${data.erpAssetQrCode}` : null,
          data.supplierQualityRating ? `${data.supplierQualityRating}/5 ★` : null
        ]
          .filter(Boolean)
          .join(' · ') || 'Clôture définitive à renseigner'
      );
  }
}

const STEP_FIELD_LABELS: Record<string, string> = {
  daNumber: 'N° DA',
  requesterSiteId: 'Site demandeur',
  costCenter: 'Centre de coût',
  needOrigin: 'Origine du besoin',
  urgencyLevel: "Niveau d'urgence",
  specifications: 'Désignation & Spécifications',
  requestedQty: 'Quantité demandée',
  requestedUnit: 'Unité',
  estimatedBudgetHT: 'Budget estimé HT',
  currency: 'Devise',
  desiredNeedDate: 'Date besoin souhaitée',
  stockVerified: 'Stock ERP vérifié',
  availableStockQty: 'Stock disponible',
  urgencyJustification: "Justification d'urgence",
  approvalDecision: 'Décision',
  validatorRole: 'Rôle valideur',
  approvedBudgetHT: 'Budget validé HT',
  waiverThreeQuotes: 'Dérogation 3 devis',
  decisionReason: 'Motif décision',
  signedAt: 'Date signature',
  consultationType: 'Type consultation',
  rfqSentDate: 'Date envoi RFQ',
  offerDeadlineDate: 'Date limite offres',
  consultedSuppliers: 'Fournisseurs consultés',
  siteVisitDone: 'Visite technique',
  siteVisitDate: 'Date visite technique',
  offersReceivedCount: 'Nombre offres reçues',
  selectedSupplierName: 'Fournisseur retenu',
  supplierCountry: 'Pays fournisseur',
  selectedAmountHT: 'Montant retenu HT',
  computedSaving: 'Saving calculé',
  promisedDeliveryDays: 'Délai livraison (j)',
  negotiatedPaymentTerms: 'Conditions paiement',
  warrantyMonths: 'Garantie (mois)',
  technicalScore: 'Note technique',
  financialScore: 'Note financière',
  isLowestBidder: 'Moins-disant',
  choiceJustification: 'Justification choix',
  contractDocType: 'Type document',
  poOrContractNumber: 'N° BC / Contrat',
  issueDate: 'Date émission',
  expectedDeliveryDate: 'Date livraison prévue',
  committedAmountHT: 'Montant engagé HT',
  fiscalIdsVerified: 'Identifiants fiscaux vérifiés',
  retentionGuaranteePct: 'Retenue garantie (%)',
  delayPenalties: 'Pénalités de retard',
  supplierAckReceived: 'AR fournisseur',
  supplierAckDate: 'Date AR fournisseur',
  hsCode: 'Code HS',
  incoterm: 'Incoterm',
  goodsOriginCountry: 'Pays origine marchandise',
  preAuthRequired: 'Licence requise',
  preAuthAuthority: 'Autorité licence',
  licenseNumber: 'N° Licence',
  kycStatus: 'Statut KYC',
  legalExpiryDate: 'Échéance légale',
  deliverySiteId: 'Site livraison',
  transportMode: 'Mode transport',
  carrierOrForwarder: 'Transporteur / Transitaire',
  blNumber: 'N° BL',
  brNumber: 'N° BR',
  blOrAwbNumber: 'N° B/L ou LTA',
  containerAndSeal: 'Conteneur & Plomb',
  loadingPort: 'Port embarquement',
  arrivalPort: 'Port arrivée',
  etaDate: 'Date ETA',
  actualReceptionDate: 'Date réception effective',
  d10Number: 'N° D10',
  baeDate: 'Date BAE',
  physicalConformity: 'Conformité physique',
  reservesDetail: 'Détail réserves',
  domiciliationBank: 'Banque domiciliataire',
  domiciliationNumber: 'N° Domiciliation',
  domiciliationDate: 'Date domiciliation',
  settlementMode: 'Mode règlement',
  lcRemdocSwiftRef: 'N° LC/RemDoc/SWIFT',
  finalInvoiceNumber: 'N° Facture',
  invoiceDate: 'Date facture',
  amountHT: 'Montant HT',
  tvaAmount: 'TVA',
  stampDutyAmount: 'Timbre fiscal',
  amountTTC: 'Montant TTC',
  withholdingTaxAmount: 'Retenue à la source',
  retentionGuaranteeAmount: 'Retenue garantie',
  netPayableAmount: 'Net à payer',
  threeWayMatchValidated: '3-Way Match validé',
  paymentExecutionDate: 'Date paiement',
  totalLandedCostDZD: 'Coût de revient (DZD)',
  appliedFxRate: 'Taux de change',
  bankClearanceDepositDate: 'Date apurement banque',
  erpAssetQrCode: 'N° Immo / QR ERP',
  creditNoteAmount: 'Montant avoir',
  supplierQualityRating: 'Score fournisseur (1-5)'
};

function stringifyAuditVal(v: unknown): string {
  if (v === undefined || v === null || v === '') return '—';
  if (typeof v === 'boolean') return v ? 'Oui' : 'Non';
  if (Array.isArray(v)) return `${v.length} élément(s)`;
  return String(v).slice(0, 120);
}

/**
 * Generates granular, immutable field-level AuditLogEntry items whenever fields change
 * on an Objective or inside any WorkflowStep.stepData (Socle Commun §1 Audit Log).
 */
export function buildFieldDiffAuditEntries(
  prev: Objective,
  next: Objective,
  actor: { id: string; name: string },
  timestampIso: string = new Date().toISOString()
): AuditLogEntry[] {
  const entries: AuditLogEntry[] = [];
  let seq = 0;

  const pushEntry = (action: string, details: string, oldValue?: unknown, newValue?: unknown) => {
    seq += 1;
    entries.push({
      id: `log_diff_${Date.now()}_${seq}`,
      timestamp: timestampIso,
      userId: actor.id,
      userName: actor.name,
      action,
      details,
      oldValue: oldValue !== undefined ? stringifyAuditVal(oldValue) : undefined,
      newValue: newValue !== undefined ? stringifyAuditVal(newValue) : undefined
    });
  };

  // 1. Key root fields
  const rootChecks: Array<[keyof Objective, string]> = [
    ['assigneeId', 'Porteur opérationnel'],
    ['managerId', 'Valideur / Donneur d’ordre'],
    ['validatorId', 'Valideur désigné'],
    ['delegateId', 'Suppléant'],
    ['siteId', 'Site'],
    ['department', 'Centre de coût'],
    ['supplierName', 'Fournisseur'],
    ['quoteAmount', 'Montant retenu'],
    ['currency', 'Devise'],
    ['internalReference', 'Réf. DA / ERP']
  ];

  for (const [key, label] of rootChecks) {
    if (prev[key] !== next[key]) {
      pushEntry(
        'MODIFICATION_CHAMP',
        `${label} : ${stringifyAuditVal(prev[key])} → ${stringifyAuditVal(next[key])}`,
        prev[key],
        next[key]
      );
    }
  }

  const prevObs = (prev.observerIds || []).join(',');
  const nextObs = (next.observerIds || []).join(',');
  if (prevObs !== nextObs) {
    pushEntry(
      'MODIFICATION_CHAMP',
      `Observateurs en copie mis à jour (${(next.observerIds || []).length})`,
      prevObs || '—',
      nextObs || '—'
    );
  }

  // 2. Step-level stepData & assignation diffs
  const prevSteps = new Map(getAllSteps(prev).map((s) => [s.id, s]));
  for (const nextStep of getAllSteps(next)) {
    const prevStep = prevSteps.get(nextStep.id);
    if (!prevStep) continue;

    if (prevStep.assigneeId !== nextStep.assigneeId) {
      pushEntry(
        'MODIFICATION_ETAPE',
        `[${nextStep.title}] Responsable modifié`,
        prevStep.assigneeId,
        nextStep.assigneeId
      );
    }

    const oldData = (prevStep.stepData || {}) as Record<string, unknown>;
    const newData = (nextStep.stepData || {}) as Record<string, unknown>;
    const keys = new Set([...Object.keys(oldData), ...Object.keys(newData)]);
    for (const k of keys) {
      const ov = oldData[k];
      const nv = newData[k];
      if (JSON.stringify(ov) === JSON.stringify(nv)) continue;
      const fieldLabel = STEP_FIELD_LABELS[k] || k;
      pushEntry(
        'MODIFICATION_FORMULAIRE',
        `[${nextStep.title}] ${fieldLabel} : ${stringifyAuditVal(ov)} → ${stringifyAuditVal(nv)}`,
        ov,
        nv
      );
    }
  }

  return entries.slice(0, 25);
}
