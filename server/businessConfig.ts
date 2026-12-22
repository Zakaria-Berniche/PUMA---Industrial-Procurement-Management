import { z } from 'zod';
import { VALID_ROLES } from './rbac.js';

export const MAX_IMAGE_DATA_URL_LENGTH = 7_000_000; // ~5 Mo raw binary encoded as base64 Data URL

export const VALID_SCOPES_BUSINESS = ['ACHATS LOCAUX', 'COMEX', 'TRANSVERSAL'] as const;
export const VALID_SUPPLIER_STATUSES = ['En homologation', 'Agréé', 'Sous surveillance', 'Suspendu'] as const;
export const VALID_BUDGET_CATEGORIES = ['OPEX', 'CAPEX'] as const;
export const VALID_CONTRACT_STATUSES = ['Actif', 'En renouvellement', 'Expiré', 'Résilié'] as const;
export const VALID_NEED_STATUSES = ['Soumise', 'En qualification', 'Convertie', 'Rejetée'] as const;

// ============================================================================
// LOT A — Business Rules (DoA, 3 Quotes, Business Hours SLA, Escalation, Interim)
// ============================================================================
export const doaTierSchema = z
  .object({
    id: z.string().min(1).max(128),
    label: z.string().trim().min(1).max(150),
    minAmountDZD: z.number().min(0),
    maxAmountDZD: z.number().min(0).nullable().optional(),
    scopes: z.array(z.enum(VALID_SCOPES_BUSINESS)).min(1).max(3),
    requiredRole: z.enum(VALID_ROLES),
    stepTitle: z.string().trim().min(1).max(200),
    slaHours: z.number().min(1).max(1000),
    isMandatory: z.boolean()
  })
  .strict();

export const publicHolidaySchema = z
  .object({
    id: z.string().min(1).max(128),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date au format AAAA-MM-JJ requise'),
    label: z.string().trim().min(1).max(120)
  })
  .strict();

export const businessRulesConfigSchema = z
  .object({
    id: z.literal('business_rules_config').optional(),
    doaEnabled: z.boolean(),
    doaTiers: z.array(doaTierSchema).max(20),
    threeQuotesEnabled: z.boolean(),
    threeQuotesMinCount: z.number().int().min(2).max(10),
    threeQuotesThresholdDZD: z.number().min(0),
    allowWaiver: z.boolean(),
    waiverReasons: z.array(z.string().trim().min(1).max(200)).max(30),
    trackSavingsEnabled: z.boolean(),
    businessHoursSlaEnabled: z.boolean(),
    workingDays: z.array(z.number().int().min(0).max(6)).min(1).max(7),
    workdayStartHour: z.number().int().min(0).max(22),
    workdayEndHour: z.number().int().min(1).max(23),
    holidays: z.array(publicHolidaySchema).max(100),
    escalationEnabled: z.boolean(),
    slaWarningPct: z.number().min(30).max(99),
    escalationDelayHours: z.number().min(0).max(500),
    escalateToGlobalAfterHours: z.number().min(1).max(1000),
    zombieThirdPartyAlertEnabled: z.boolean(),
    zombieMaxDaysByParty: z
      .object({
        Banque: z.number().int().min(1).max(90),
        Douane: z.number().int().min(1).max(90),
        Fournisseur: z.number().int().min(1).max(90)
      })
      .strict(),
    digestEnabled: z.boolean(),
    digestFrequency: z.enum(['daily', 'weekly']),
    digestSendHour: z.number().int().min(0).max(23),
    interimDelegationEnabled: z.boolean()
  })
  .strict()
  .refine((cfg) => cfg.workdayStartHour < cfg.workdayEndHour, {
    message: 'L’heure de début de journée doit être inférieure à l’heure de fin.'
  });

export type BusinessRulesConfigServer = z.infer<typeof businessRulesConfigSchema> & { id: 'business_rules_config' };

export const DEFAULT_BUSINESS_RULES_CONFIG: BusinessRulesConfigServer = {
  id: 'business_rules_config',
  doaEnabled: true,
  doaTiers: [
    {
      id: 'doa_tier_1',
      label: 'Palier 1 — Achats courants',
      minAmountDZD: 0,
      maxAmountDZD: 500000,
      scopes: ['ACHATS LOCAUX', 'TRANSVERSAL'],
      requiredRole: 'Responsable Local',
      stepTitle: 'Validation Responsable Local (DoA Palier 1)',
      slaHours: 12,
      isMandatory: true
    },
    {
      id: 'doa_tier_2',
      label: 'Palier 2 — Engagements intermédiaires',
      minAmountDZD: 500001,
      maxAmountDZD: 3000000,
      scopes: ['ACHATS LOCAUX', 'COMEX', 'TRANSVERSAL'],
      requiredRole: 'Responsable Global',
      stepTitle: 'Validation Direction Achats / Global (DoA Palier 2)',
      slaHours: 24,
      isMandatory: true
    },
    {
      id: 'doa_tier_3',
      label: 'Palier 3 — CAPEX & Direction Générale',
      minAmountDZD: 3000001,
      maxAmountDZD: null,
      scopes: ['ACHATS LOCAUX', 'COMEX', 'TRANSVERSAL'],
      requiredRole: 'Admin',
      stepTitle: 'Approbation Direction Générale / DAF (DoA Palier 3)',
      slaHours: 48,
      isMandatory: true
    }
  ],
  threeQuotesEnabled: true,
  threeQuotesMinCount: 3,
  threeQuotesThresholdDZD: 200000,
  allowWaiver: true,
  waiverReasons: [
    'Fournisseur unique / monopole technique',
    'Urgence arrêt ligne / HSE (Fast-Track)',
    'Contrat-cadre annuel actif',
    'Pièce OEM constructeur imposée'
  ],
  trackSavingsEnabled: true,
  businessHoursSlaEnabled: true,
  workingDays: [0, 1, 2, 3, 4], // Dimanche à Jeudi (Algérie)
  workdayStartHour: 8,
  workdayEndHour: 17,
  holidays: [
    { id: 'hol_0101', date: '2026-01-01', label: 'Jour de l’An' },
    { id: 'hol_0112', date: '2026-01-12', label: 'Yennayer' },
    { id: 'hol_0501', date: '2026-05-01', label: 'Fête du Travail' },
    { id: 'hol_0705', date: '2026-07-05', label: 'Fête de l’Indépendance' },
    { id: 'hol_1101', date: '2026-11-01', label: 'Fête de la Révolution' }
  ],
  escalationEnabled: true,
  slaWarningPct: 75,
  escalationDelayHours: 4,
  escalateToGlobalAfterHours: 24,
  zombieThirdPartyAlertEnabled: true,
  zombieMaxDaysByParty: {
    Banque: 5,
    Douane: 4,
    Fournisseur: 3
  },
  digestEnabled: false,
  digestFrequency: 'daily',
  digestSendHour: 8,
  interimDelegationEnabled: true
};

// ============================================================================
// LOT B1 — Supplier Governance Config
// ============================================================================
export const supplierGovernanceConfigSchema = z
  .object({
    id: z.literal('supplier_governance_config').optional(),
    suppliersModuleEnabled: z.boolean(),
    enforceApprovedSupplier: z.boolean(),
    blockExpiredKyc: z.boolean(),
    kycExpiryAlertDays: z.number().int().min(1).max(365),
    requiredKycDocs: z.array(z.string().trim().min(1).max(100)).max(30),
    categories: z.array(z.string().trim().min(1).max(100)).max(40),
    scoringWeights: z
      .object({
        otdWeight: z.number().min(0).max(100),
        litigationPenalty: z.number().min(0).max(50),
        thirdPartyPausePenalty: z.number().min(0).max(50),
        qualityBaseWeight: z.number().min(0).max(100)
      })
      .strict()
  })
  .strict();

export type SupplierGovernanceConfigServer = z.infer<typeof supplierGovernanceConfigSchema> & {
  id: 'supplier_governance_config';
};

export const DEFAULT_SUPPLIER_GOVERNANCE_CONFIG: SupplierGovernanceConfigServer = {
  id: 'supplier_governance_config',
  suppliersModuleEnabled: true,
  enforceApprovedSupplier: false,
  blockExpiredKyc: false,
  kycExpiryAlertDays: 30,
  requiredKycDocs: ['RC', 'NIF', 'NIS', 'AI', 'RIB', 'Attestation Fiscale', 'Attestation CNAS'],
  categories: [
    'Matières premières',
    'Emballages',
    'Maintenance & Pièces',
    'Transport & Logistique',
    'Prestations & Travaux',
    'IT & Équipements',
    'Fournisseur Étranger COMEX'
  ],
  scoringWeights: {
    otdWeight: 40,
    litigationPenalty: 15,
    thirdPartyPausePenalty: 10,
    qualityBaseWeight: 60
  }
};

// ============================================================================
// LOT B2 — COMEX Configuration
// ============================================================================
export const comexDocTypeConfigSchema = z
  .object({
    code: z.string().trim().min(1).max(40),
    label: z.string().trim().min(1).max(150),
    mandatoryForImport: z.boolean(),
    mandatoryForExport: z.boolean(),
    mandatoryForTempAdmission: z.boolean()
  })
  .strict();

export const comexConfigSchema = z
  .object({
    id: z.literal('comex_config').optional(),
    comexModuleEnabled: z.boolean(),
    enforceDocumentBundleOnClose: z.boolean(),
    demurrageAlertEnabled: z.boolean(),
    defaultFreePortDays: z.number().int().min(1).max(60),
    demurrageWarningDaysBefore: z.number().int().min(0).max(30),
    defaultDailyDemurrageDZD: z.number().min(0),
    landedCostEnabled: z.boolean(),
    fxRatesToDZD: z
      .object({
        EUR: z.number().min(1).max(10_000),
        USD: z.number().min(1).max(10_000)
      })
      .strict(),
    defaultCustomsDutyPct: z.number().min(0).max(200),
    defaultInsurancePct: z.number().min(0).max(50),
    defaultTransitFeeDZD: z.number().min(0),
    bankClearanceAlertDays: z.number().int().min(1).max(365),
    tempAdmissionAlertDays: z.array(z.number().int().min(1).max(365)).max(10),
    documentTypes: z.array(comexDocTypeConfigSchema).max(40),
    banks: z.array(z.string().trim().min(1).max(120)).max(50),
    forwarders: z.array(z.string().trim().min(1).max(120)).max(50),
    ports: z.array(z.string().trim().min(1).max(120)).max(50)
  })
  .strict();

export type ComexConfigServer = z.infer<typeof comexConfigSchema> & { id: 'comex_config' };

export const DEFAULT_COMEX_CONFIG: ComexConfigServer = {
  id: 'comex_config',
  comexModuleEnabled: true,
  enforceDocumentBundleOnClose: false,
  demurrageAlertEnabled: true,
  defaultFreePortDays: 7,
  demurrageWarningDaysBefore: 2,
  defaultDailyDemurrageDZD: 25000,
  landedCostEnabled: true,
  fxRatesToDZD: {
    EUR: 145,
    USD: 135
  },
  defaultCustomsDutyPct: 15,
  defaultInsurancePct: 1.2,
  defaultTransitFeeDZD: 120000,
  bankClearanceAlertDays: 30,
  tempAdmissionAlertDays: [30, 15, 7],
  documentTypes: [
    { code: 'PROFORMA', label: 'Facture Proforma', mandatoryForImport: true, mandatoryForExport: true, mandatoryForTempAdmission: true },
    { code: 'DOM', label: 'Attestation de Domiciliation', mandatoryForImport: true, mandatoryForExport: true, mandatoryForTempAdmission: false },
    { code: 'SWIFT', label: 'SWIFT MT700 / LC / RemDoc', mandatoryForImport: true, mandatoryForExport: false, mandatoryForTempAdmission: false },
    { code: 'BL_LTA', label: 'Connaissement B/L ou LTA', mandatoryForImport: true, mandatoryForExport: true, mandatoryForTempAdmission: true },
    { code: 'PACKING', label: 'Packing List', mandatoryForImport: true, mandatoryForExport: true, mandatoryForTempAdmission: true },
    { code: 'COO', label: 'Certificat d’Origine / EUR.1', mandatoryForImport: true, mandatoryForExport: true, mandatoryForTempAdmission: false },
    { code: 'COA', label: 'Certificat d’Analyse / Conformité', mandatoryForImport: false, mandatoryForExport: false, mandatoryForTempAdmission: false },
    { code: 'D10', label: 'Déclaration Douane (D10)', mandatoryForImport: true, mandatoryForExport: true, mandatoryForTempAdmission: true },
    { code: 'BAE', label: 'Bon à Enlever (BAE)', mandatoryForImport: true, mandatoryForExport: true, mandatoryForTempAdmission: true },
    { code: 'CAUTION', label: 'Caution Douanière / Mainlevée', mandatoryForImport: false, mandatoryForExport: false, mandatoryForTempAdmission: true }
  ],
  banks: ['BEA', 'BNA', 'CPA', 'BDL', 'Société Générale Algérie', 'Natixis Algérie', 'BNP Paribas El Djazaïr', 'AGB'],
  forwarders: ['Transitaire Port Alger', 'Transitaire Port Skikda', 'Transitaire Port Oran', 'DHL / Express Aéroport'],
  ports: ['Port d’Alger', 'Port de Skikda', 'Port d’Oran', 'Port de Béjaïa', 'Aéroport Houari Boumédiène']
};

// ============================================================================
// LOT C — Budgets, Contracts, 3-Way Match & Need Requests Config
// ============================================================================
export const budgetMatchConfigSchema = z
  .object({
    id: z.literal('budget_match_config').optional(),
    budgetControlEnabled: z.boolean(),
    budgetBlockOnExceed: z.boolean(),
    budgetWarningPct: z.number().min(30).max(100),
    frameworkContractAlertDays: z.number().int().min(1).max(365),
    threeWayMatchEnabled: z.boolean(),
    maxPriceVariancePct: z.number().min(0).max(100),
    maxQtyVariancePct: z.number().min(0).max(100),
    autoBlockPaymentOnLitigation: z.boolean(),
    retentionGuaranteeDefaultPct: z.number().min(0).max(50),
    retentionGuaranteeDefaultMonths: z.number().int().min(1).max(60),
    retentionAlertDaysBefore: z.number().int().min(1).max(180),
    needRequestsPortalEnabled: z.boolean()
  })
  .strict();

export type BudgetMatchConfigServer = z.infer<typeof budgetMatchConfigSchema> & { id: 'budget_match_config' };

export const DEFAULT_BUDGET_MATCH_CONFIG: BudgetMatchConfigServer = {
  id: 'budget_match_config',
  budgetControlEnabled: true,
  budgetBlockOnExceed: false,
  budgetWarningPct: 85,
  frameworkContractAlertDays: 45,
  threeWayMatchEnabled: true,
  maxPriceVariancePct: 2,
  maxQtyVariancePct: 0,
  autoBlockPaymentOnLitigation: true,
  retentionGuaranteeDefaultPct: 5,
  retentionGuaranteeDefaultMonths: 12,
  retentionAlertDaysBefore: 30,
  needRequestsPortalEnabled: true
};

// ============================================================================
// ENTITY SCHEMAS (CRUD)
// ============================================================================
export const supplierKycDocSchema = z
  .object({
    docType: z.string().trim().min(1).max(100),
    ref: z.string().max(120).optional(),
    expiresAt: z.string().max(64).optional(),
    verified: z.boolean()
  })
  .strict();

export const supplierSchema = z
  .object({
    id: z.string().min(1).max(128),
    name: z.string().trim().min(1, 'Nom du fournisseur requis').max(200),
    code: z.string().max(64).optional(),
    category: z.string().trim().min(1).max(120),
    isForeign: z.boolean().default(false),
    status: z.enum(VALID_SUPPLIER_STATUSES).default('En homologation'),
    nif: z.string().max(64).optional(),
    nis: z.string().max(64).optional(),
    rc: z.string().max(64).optional(),
    ai: z.string().max(64).optional(),
    rib: z.string().max(64).optional(),
    email: z.string().max(200).optional(),
    phone: z.string().max(64).optional(),
    address: z.string().max(300).optional(),
    country: z.string().max(100).optional(),
    siteIds: z.array(z.string().max(128)).max(100).default([]),
    kycDocs: z.array(supplierKycDocSchema).max(40).default([]),
    manualQualityScore: z.number().min(0).max(100).optional(),
    notes: z.string().max(2000).optional(),
    isArchived: z.boolean().optional(),
    archivedAt: z.string().max(64).nullable().optional(),
    createdAt: z.string().max(64).optional(),
    updatedAt: z.string().max(64).optional()
  })
  .strict();

export const budgetEnvelopeSchema = z
  .object({
    id: z.string().min(1).max(128),
    siteId: z.string().min(1).max(128),
    department: z.string().trim().min(1).max(120),
    fiscalYear: z.number().int().min(2020).max(2100),
    category: z.enum(VALID_BUDGET_CATEGORIES),
    allocatedAmountDZD: z.number().min(0),
    notes: z.string().max(1000).optional(),
    updatedAt: z.string().max(64).optional()
  })
  .strict();

export const frameworkContractSchema = z
  .object({
    id: z.string().min(1).max(128),
    reference: z.string().trim().min(1).max(100),
    title: z.string().trim().min(1).max(200),
    supplierId: z.string().min(1).max(128),
    siteIds: z.array(z.string().max(128)).max(100).default([]),
    startDate: z.string().min(1).max(64),
    endDate: z.string().min(1).max(64),
    annualCeilingDZD: z.number().min(0),
    manualConsumedDZD: z.number().min(0).optional(),
    rfaPct: z.number().min(0).max(100).optional(),
    currency: z.enum(['DZD', 'EUR', 'USD']).optional(),
    status: z.enum(VALID_CONTRACT_STATUSES).default('Actif'),
    notes: z.string().max(2000).optional(),
    updatedAt: z.string().max(64).optional()
  })
  .strict();

export const interimDelegationSchema = z
  .object({
    id: z.string().min(1).max(128),
    delegatorId: z.string().min(1).max(128),
    delegateId: z.string().min(1).max(128),
    startDate: z.string().min(1).max(64),
    endDate: z.string().min(1).max(64),
    scopes: z.array(z.enum(VALID_SCOPES_BUSINESS)).min(1).max(3),
    reason: z.string().trim().min(1).max(300),
    isActive: z.boolean().default(true),
    createdAt: z.string().max(64).optional()
  })
  .strict()
  .refine((d) => d.delegatorId !== d.delegateId, {
    message: 'Le suppléant doit être différent du titulaire.'
  })
  .refine((d) => new Date(d.endDate) >= new Date(d.startDate), {
    message: 'La date de fin d’intérim doit être postérieure ou égale à la date de début.'
  });

const safeImageDataUrl = z
  .string()
  .max(MAX_IMAGE_DATA_URL_LENGTH, 'L’image ne doit pas dépasser 5 Mo')
  .refine((val) => val === '' || /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i.test(val), {
    message: 'Format photoDataUrl non autorisé (PNG, JPEG ou WebP base64 requis)'
  });

export const needRequestSchema = z
  .object({
    id: z.string().min(1).max(128).optional(),
    reference: z.string().max(64).optional(),
    title: z.string().trim().min(2, 'Désignation requise').max(250),
    description: z.string().max(4000).default(''),
    siteId: z.string().min(1, 'Site requis').max(128),
    department: z.string().trim().min(1).max(120),
    requesterId: z.string().max(128).optional(),
    priority: z.enum(['Faible', 'Normale', 'Haute', 'Urgent']).default('Normale'),
    quantity: z.number().min(0.01).max(1_000_000).default(1),
    unit: z.string().trim().min(1).max(40).default('Unité'),
    estimatedAmountDZD: z.number().min(0).optional(),
    desiredDate: z.string().max(64).optional(),
    photoDataUrl: safeImageDataUrl.optional(),
    status: z.enum(VALID_NEED_STATUSES).optional(),
    convertedObjectiveId: z.string().max(128).optional(),
    rejectionReason: z.string().max(1000).optional(),
    createdAt: z.string().max(64).optional(),
    updatedAt: z.string().max(64).optional()
  })
  .strict();

export const needRequestPatchSchema = z
  .object({
    title: z.string().trim().min(2, 'Désignation requise').max(250).optional(),
    description: z.string().max(4000).optional(),
    siteId: z.string().min(1, 'Site requis').max(128).optional(),
    department: z.string().trim().min(1).max(120).optional(),
    priority: z.enum(['Faible', 'Normale', 'Haute', 'Urgent']).optional(),
    quantity: z.number().min(0.01).max(1_000_000).optional(),
    unit: z.string().trim().min(1).max(40).optional(),
    estimatedAmountDZD: z.number().min(0).optional(),
    desiredDate: z.string().max(64).optional(),
    photoDataUrl: safeImageDataUrl.optional(),
    status: z.enum(VALID_NEED_STATUSES).optional(),
    convertedObjectiveId: z.string().max(128).optional(),
    rejectionReason: z.string().max(1000).optional()
  })
  .strict();

export const schedulerRunSchema = z
  .object({
    forceDigest: z.boolean().optional()
  })
  .strict();

export function resolveBusinessRulesConfig(raw?: Partial<BusinessRulesConfigServer> | null): BusinessRulesConfigServer {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_BUSINESS_RULES_CONFIG };
  return {
    ...DEFAULT_BUSINESS_RULES_CONFIG,
    ...raw,
    id: 'business_rules_config',
    doaTiers: Array.isArray(raw.doaTiers) ? raw.doaTiers : DEFAULT_BUSINESS_RULES_CONFIG.doaTiers,
    waiverReasons: Array.isArray(raw.waiverReasons) ? raw.waiverReasons : DEFAULT_BUSINESS_RULES_CONFIG.waiverReasons,
    workingDays: Array.isArray(raw.workingDays) && raw.workingDays.length > 0 ? raw.workingDays : DEFAULT_BUSINESS_RULES_CONFIG.workingDays,
    holidays: Array.isArray(raw.holidays) ? raw.holidays : DEFAULT_BUSINESS_RULES_CONFIG.holidays,
    zombieMaxDaysByParty: {
      ...DEFAULT_BUSINESS_RULES_CONFIG.zombieMaxDaysByParty,
      ...(raw.zombieMaxDaysByParty || {})
    }
  };
}

export function resolveSupplierGovernanceConfig(
  raw?: Partial<SupplierGovernanceConfigServer> | null
): SupplierGovernanceConfigServer {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_SUPPLIER_GOVERNANCE_CONFIG };
  return {
    ...DEFAULT_SUPPLIER_GOVERNANCE_CONFIG,
    ...raw,
    id: 'supplier_governance_config',
    requiredKycDocs: Array.isArray(raw.requiredKycDocs)
      ? raw.requiredKycDocs
      : DEFAULT_SUPPLIER_GOVERNANCE_CONFIG.requiredKycDocs,
    categories: Array.isArray(raw.categories) ? raw.categories : DEFAULT_SUPPLIER_GOVERNANCE_CONFIG.categories,
    scoringWeights: {
      ...DEFAULT_SUPPLIER_GOVERNANCE_CONFIG.scoringWeights,
      ...(raw.scoringWeights || {})
    }
  };
}

export function resolveComexConfig(raw?: Partial<ComexConfigServer> | null): ComexConfigServer {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_COMEX_CONFIG };
  return {
    ...DEFAULT_COMEX_CONFIG,
    ...raw,
    id: 'comex_config',
    fxRatesToDZD: { ...DEFAULT_COMEX_CONFIG.fxRatesToDZD, ...(raw.fxRatesToDZD || {}) },
    tempAdmissionAlertDays: Array.isArray(raw.tempAdmissionAlertDays)
      ? raw.tempAdmissionAlertDays
      : DEFAULT_COMEX_CONFIG.tempAdmissionAlertDays,
    documentTypes: Array.isArray(raw.documentTypes) ? raw.documentTypes : DEFAULT_COMEX_CONFIG.documentTypes,
    banks: Array.isArray(raw.banks) ? raw.banks : DEFAULT_COMEX_CONFIG.banks,
    forwarders: Array.isArray(raw.forwarders) ? raw.forwarders : DEFAULT_COMEX_CONFIG.forwarders,
    ports: Array.isArray(raw.ports) ? raw.ports : DEFAULT_COMEX_CONFIG.ports
  };
}

export function resolveBudgetMatchConfig(raw?: Partial<BudgetMatchConfigServer> | null): BudgetMatchConfigServer {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_BUDGET_MATCH_CONFIG };
  return {
    ...DEFAULT_BUDGET_MATCH_CONFIG,
    ...raw,
    id: 'budget_match_config'
  };
}
