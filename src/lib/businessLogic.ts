import type {
  BudgetEnvelope,
  BudgetMatchConfig,
  BusinessRulesConfig,
  ComexConfig,
  ComexDossierData,
  ComparisonMatrix,
  DoaTier,
  FrameworkContract,
  InterimDelegation,
  Objective,
  Supplier,
  SupplierGovernanceConfig,
  ThreeWayMatchData,
  WorkflowBlock,
  WorkflowScope,
  WorkflowStep
} from '../types';

// ============================================================================
// CLIENT DEFAULTS & RESOLVERS (Mirror of server/businessConfig.ts)
// ============================================================================
export const DEFAULT_BUSINESS_RULES_CLIENT: BusinessRulesConfig = {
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
  workingDays: [0, 1, 2, 3, 4],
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
  zombieMaxDaysByParty: { Banque: 5, Douane: 4, Fournisseur: 3 },
  digestEnabled: false,
  digestFrequency: 'daily',
  digestSendHour: 8,
  interimDelegationEnabled: true
};

export const DEFAULT_SUPPLIER_GOVERNANCE_CLIENT: SupplierGovernanceConfig = {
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

export const DEFAULT_COMEX_CONFIG_CLIENT: ComexConfig = {
  id: 'comex_config',
  comexModuleEnabled: true,
  enforceDocumentBundleOnClose: false,
  demurrageAlertEnabled: true,
  defaultFreePortDays: 7,
  demurrageWarningDaysBefore: 2,
  defaultDailyDemurrageDZD: 25000,
  landedCostEnabled: true,
  fxRatesToDZD: { EUR: 145, USD: 135 },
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

export const DEFAULT_BUDGET_MATCH_CLIENT: BudgetMatchConfig = {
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

export function resolveBusinessRulesClient(raw?: Partial<BusinessRulesConfig> | null): BusinessRulesConfig {
  if (!raw) return { ...DEFAULT_BUSINESS_RULES_CLIENT };
  return {
    ...DEFAULT_BUSINESS_RULES_CLIENT,
    ...raw,
    id: 'business_rules_config',
    doaTiers: Array.isArray(raw.doaTiers) ? raw.doaTiers : DEFAULT_BUSINESS_RULES_CLIENT.doaTiers,
    waiverReasons: Array.isArray(raw.waiverReasons) ? raw.waiverReasons : DEFAULT_BUSINESS_RULES_CLIENT.waiverReasons,
    workingDays:
      Array.isArray(raw.workingDays) && raw.workingDays.length > 0
        ? raw.workingDays
        : DEFAULT_BUSINESS_RULES_CLIENT.workingDays,
    holidays: Array.isArray(raw.holidays) ? raw.holidays : DEFAULT_BUSINESS_RULES_CLIENT.holidays,
    zombieMaxDaysByParty: {
      ...DEFAULT_BUSINESS_RULES_CLIENT.zombieMaxDaysByParty,
      ...(raw.zombieMaxDaysByParty || {})
    }
  };
}

export function resolveSupplierGovernanceClient(
  raw?: Partial<SupplierGovernanceConfig> | null
): SupplierGovernanceConfig {
  if (!raw) return { ...DEFAULT_SUPPLIER_GOVERNANCE_CLIENT };
  return {
    ...DEFAULT_SUPPLIER_GOVERNANCE_CLIENT,
    ...raw,
    id: 'supplier_governance_config',
    requiredKycDocs: Array.isArray(raw.requiredKycDocs)
      ? raw.requiredKycDocs
      : DEFAULT_SUPPLIER_GOVERNANCE_CLIENT.requiredKycDocs,
    categories: Array.isArray(raw.categories) ? raw.categories : DEFAULT_SUPPLIER_GOVERNANCE_CLIENT.categories,
    scoringWeights: {
      ...DEFAULT_SUPPLIER_GOVERNANCE_CLIENT.scoringWeights,
      ...(raw.scoringWeights || {})
    }
  };
}

export function resolveComexConfigClient(raw?: Partial<ComexConfig> | null): ComexConfig {
  if (!raw) return { ...DEFAULT_COMEX_CONFIG_CLIENT };
  return {
    ...DEFAULT_COMEX_CONFIG_CLIENT,
    ...raw,
    id: 'comex_config',
    fxRatesToDZD: { ...DEFAULT_COMEX_CONFIG_CLIENT.fxRatesToDZD, ...(raw.fxRatesToDZD || {}) },
    tempAdmissionAlertDays: Array.isArray(raw.tempAdmissionAlertDays)
      ? raw.tempAdmissionAlertDays
      : DEFAULT_COMEX_CONFIG_CLIENT.tempAdmissionAlertDays,
    documentTypes: Array.isArray(raw.documentTypes) ? raw.documentTypes : DEFAULT_COMEX_CONFIG_CLIENT.documentTypes,
    banks: Array.isArray(raw.banks) ? raw.banks : DEFAULT_COMEX_CONFIG_CLIENT.banks,
    forwarders: Array.isArray(raw.forwarders) ? raw.forwarders : DEFAULT_COMEX_CONFIG_CLIENT.forwarders,
    ports: Array.isArray(raw.ports) ? raw.ports : DEFAULT_COMEX_CONFIG_CLIENT.ports
  };
}

export function resolveBudgetMatchClient(raw?: Partial<BudgetMatchConfig> | null): BudgetMatchConfig {
  if (!raw) return { ...DEFAULT_BUDGET_MATCH_CLIENT };
  return {
    ...DEFAULT_BUDGET_MATCH_CLIENT,
    ...raw,
    id: 'budget_match_config'
  };
}

// ============================================================================
// CURRENCY CONVERSION HELPER
// ============================================================================
export function convertAmountToDZD(amount: number | undefined, currency: string | undefined, comexCfg?: ComexConfig): number {
  const safe = typeof amount === 'number' && Number.isFinite(amount) ? amount : 0;
  if (!currency || currency === 'DZD') return safe;
  const rates = comexCfg?.fxRatesToDZD || DEFAULT_COMEX_CONFIG_CLIENT.fxRatesToDZD;
  if (currency === 'EUR') return Math.round(safe * rates.EUR);
  if (currency === 'USD') return Math.round(safe * rates.USD);
  return safe;
}

// ============================================================================
// LOT A — BUSINESS HOURS SLA, DOA, 3 QUOTES, SAVINGS & INTERIM
// ============================================================================
const HOUR_MS = 3_600_000;

function toLocalIso(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function addBusinessHoursClient(startDate: Date, hours: number, cfg?: BusinessRulesConfig): Date {
  const safeHours = Math.max(0, hours);
  if (!cfg || !cfg.businessHoursSlaEnabled || safeHours === 0) {
    return new Date(startDate.getTime() + safeHours * HOUR_MS);
  }
  const workingDays = cfg.workingDays?.length ? cfg.workingDays : [0, 1, 2, 3, 4];
  const startH = cfg.workdayStartHour ?? 8;
  const endH = cfg.workdayEndHour && cfg.workdayEndHour > startH ? cfg.workdayEndHour : 17;
  const holidaySet = new Set((cfg.holidays || []).map((h) => h.date));

  let remainingMs = safeHours * HOUR_MS;
  const cursor = new Date(startDate.getTime());
  let guard = 0;

  while (remainingMs > 0 && guard < 1500) {
    guard += 1;
    if (!workingDays.includes(cursor.getDay()) || holidaySet.has(toLocalIso(cursor))) {
      cursor.setDate(cursor.getDate() + 1);
      cursor.setHours(startH, 0, 0, 0);
      continue;
    }
    const dayStart = new Date(cursor.getTime());
    dayStart.setHours(startH, 0, 0, 0);
    const dayEnd = new Date(cursor.getTime());
    dayEnd.setHours(endH, 0, 0, 0);

    if (cursor.getTime() < dayStart.getTime()) cursor.setTime(dayStart.getTime());
    if (cursor.getTime() >= dayEnd.getTime()) {
      cursor.setDate(cursor.getDate() + 1);
      cursor.setHours(startH, 0, 0, 0);
      continue;
    }
    const avail = dayEnd.getTime() - cursor.getTime();
    if (remainingMs <= avail) {
      cursor.setTime(cursor.getTime() + remainingMs);
      remainingMs = 0;
    } else {
      remainingMs -= avail;
      cursor.setDate(cursor.getDate() + 1);
      cursor.setHours(startH, 0, 0, 0);
    }
  }
  return cursor;
}

export function computeBusinessElapsedMsClient(fromMs: number, toMs: number, cfg?: BusinessRulesConfig): number {
  if (!cfg || !cfg.businessHoursSlaEnabled) {
    return toMs - fromMs;
  }
  if (fromMs === toMs) return 0;
  const sign = toMs >= fromMs ? 1 : -1;
  const start = new Date(Math.min(fromMs, toMs));
  const end = new Date(Math.max(fromMs, toMs));
  const workingDays = cfg.workingDays?.length ? cfg.workingDays : [0, 1, 2, 3, 4];
  const startH = cfg.workdayStartHour ?? 8;
  const endH = cfg.workdayEndHour && cfg.workdayEndHour > startH ? cfg.workdayEndHour : 17;
  const holidaySet = new Set((cfg.holidays || []).map((h) => h.date));

  let totalMs = 0;
  const cursor = new Date(start.getTime());
  let guard = 0;
  while (cursor.getTime() < end.getTime() && guard < 1500) {
    guard += 1;
    if (!workingDays.includes(cursor.getDay()) || holidaySet.has(toLocalIso(cursor))) {
      cursor.setDate(cursor.getDate() + 1);
      cursor.setHours(startH, 0, 0, 0);
      continue;
    }
    const dayStart = new Date(cursor.getTime());
    dayStart.setHours(startH, 0, 0, 0);
    const dayEnd = new Date(cursor.getTime());
    dayEnd.setHours(endH, 0, 0, 0);
    const segStart = Math.max(cursor.getTime(), dayStart.getTime());
    const segEnd = Math.min(end.getTime(), dayEnd.getTime());
    if (segEnd > segStart) totalMs += segEnd - segStart;
    cursor.setDate(cursor.getDate() + 1);
    cursor.setHours(startH, 0, 0, 0);
  }
  return sign * totalMs;
}

export function resolveMatchingDoaTiers(
  amountDZD: number,
  scope: WorkflowScope,
  cfg?: BusinessRulesConfig
): DoaTier[] {
  if (!cfg || !cfg.doaEnabled || amountDZD <= 0) return [];
  return (cfg.doaTiers || [])
    .filter((tier) => {
      if (!tier.scopes.includes(scope)) return false;
      const aboveMin = amountDZD >= tier.minAmountDZD;
      const belowMax = tier.maxAmountDZD === null || tier.maxAmountDZD === undefined || amountDZD <= tier.maxAmountDZD;
      return aboveMin && belowMax;
    })
    .sort((a, b) => a.minAmountDZD - b.minAmountDZD);
}

/**
 * Injects required DoA validation steps into workflow blocks when missing.
 */
export function injectDoaStepsIntoBlocks(
  blocks: WorkflowBlock[],
  amountDZD: number,
  scope: WorkflowScope,
  cfg?: BusinessRulesConfig
): WorkflowBlock[] {
  const tiers = resolveMatchingDoaTiers(amountDZD, scope, cfg);
  if (tiers.length === 0) return blocks;

  const existingTitles = new Set(blocks.flatMap((b) => b.tasks.map((t) => t.title.toLowerCase())));
  const missingTiers = tiers.filter((tier) => !existingTitles.has(tier.stepTitle.toLowerCase()));
  if (missingTiers.length === 0) return blocks;

  const newDoaSteps: WorkflowStep[] = missingTiers.map((tier, idx) => ({
    id: `doa_${tier.id}_${Date.now()}_${idx}`,
    title: tier.stepTitle,
    description: `Étape injectée automatiquement par la matrice DoA (${tier.label} · Rôle requis : ${tier.requiredRole})`,
    category: 'Approbation',
    serviceRole: tier.requiredRole,
    type: 'Validation',
    customType: 'Matrice DoA',
    role: tier.requiredRole,
    status: 'Non démarré',
    isValidationRequired: true,
    isMandatory: tier.isMandatory,
    slaHours: tier.slaHours,
    microSteps: [
      { id: `ms_doa_${tier.id}_1`, title: `Vérifier conformité palier ${tier.label}`, isCompleted: false },
      { id: `ms_doa_${tier.id}_2`, title: `Signer l’engagement (${tier.requiredRole})`, isCompleted: false }
    ],
    order: idx
  }));

  const clone = blocks.map((b) => ({ ...b, tasks: [...b.tasks] }));
  const validationBlockIdx = clone.findIndex(
    (b) => b.type === 'Validation' || b.title.toUpperCase().includes('APPROBATION') || b.title.toUpperCase().includes('VALIDATION')
  );

  if (validationBlockIdx >= 0) {
    clone[validationBlockIdx].tasks = [...clone[validationBlockIdx].tasks, ...newDoaSteps].map((t, i) => ({
      ...t,
      order: i
    }));
    return clone;
  }

  const insertAt = Math.min(1, clone.length);
  clone.splice(insertAt, 0, {
    id: `block_doa_${Date.now()}`,
    title: 'APPROBATION DOA',
    type: 'Validation',
    customType: 'Délégation de pouvoir',
    status: insertAt === 0 ? 'Active' : 'Locked',
    order: insertAt,
    tasks: newDoaSteps
  });

  return clone.map((b, i) => ({ ...b, order: i }));
}

export interface ThreeQuotesComplianceResult {
  applicable: boolean;
  compliant: boolean;
  requiredCount: number;
  actualQuotesCount: number;
  hasWaiver: boolean;
  linkedMatrix?: ComparisonMatrix;
  message: string;
}

export function evaluateThreeQuotesCompliance(
  objective: Objective,
  matrices: ComparisonMatrix[],
  cfg?: BusinessRulesConfig,
  comexCfg?: ComexConfig
): ThreeQuotesComplianceResult {
  const minCount = cfg?.threeQuotesMinCount ?? 3;
  const threshold = cfg?.threeQuotesThresholdDZD ?? 200000;
  const amountDZD = convertAmountToDZD(objective.quoteAmount, objective.currency, comexCfg);

  if (!cfg?.threeQuotesEnabled || amountDZD < threshold) {
    return {
      applicable: false,
      compliant: true,
      requiredCount: minCount,
      actualQuotesCount: 0,
      hasWaiver: Boolean(objective.waiver?.enabled),
      message: 'Règle des 3 devis non applicable sous le seuil configuré'
    };
  }

  const linkedMatrix = matrices.find(
    (m) =>
      m.taskId === objective.id ||
      (objective.blocks || []).some((b) => b.tasks.some((t) => t.comparisonMatrixId === m.id))
  );
  const actualQuotesCount = linkedMatrix?.options?.length ?? 0;
  const hasWaiver = Boolean(cfg.allowWaiver && objective.waiver?.enabled && objective.waiver.reason);
  const compliant = actualQuotesCount >= minCount || hasWaiver;

  return {
    applicable: true,
    compliant,
    requiredCount: minCount,
    actualQuotesCount,
    hasWaiver,
    linkedMatrix,
    message: hasWaiver
      ? `Dérogation validée : ${objective.waiver?.reason}`
      : actualQuotesCount >= minCount
        ? `Conforme (${actualQuotesCount}/${minCount} offres comparées)`
        : `Non conforme : ${actualQuotesCount}/${minCount} devis dans la matrice comparative (ou dérogation requise)`
  };
}

export function computeObjectiveSavings(objective: Objective, comexCfg?: ComexConfig): {
  hasData: boolean;
  savingsDZD: number;
  savingsPct: number;
} {
  if (
    typeof objective.initialEstimateAmount !== 'number' ||
    objective.initialEstimateAmount <= 0 ||
    typeof objective.quoteAmount !== 'number' ||
    objective.quoteAmount <= 0
  ) {
    return { hasData: false, savingsDZD: 0, savingsPct: 0 };
  }
  const initialDZD = convertAmountToDZD(objective.initialEstimateAmount, objective.currency, comexCfg);
  const finalDZD = convertAmountToDZD(objective.quoteAmount, objective.currency, comexCfg);
  const savingsDZD = initialDZD - finalDZD;
  const savingsPct = initialDZD > 0 ? Math.round((savingsDZD / initialDZD) * 1000) / 10 : 0;
  return { hasData: true, savingsDZD, savingsPct };
}

export function resolveActiveDelegateClient(
  userId: string | undefined,
  scope: WorkflowScope,
  delegations: InterimDelegation[],
  cfg?: BusinessRulesConfig,
  nowMs: number = Date.now()
): InterimDelegation | null {
  if (!userId || !cfg?.interimDelegationEnabled) return null;
  for (const d of delegations || []) {
    if (!d.isActive || d.delegatorId !== userId) continue;
    if (d.scopes?.length && !d.scopes.includes(scope)) continue;
    const startMs = new Date(d.startDate).getTime();
    const endObj = new Date(d.endDate);
    if (/^\d{4}-\d{2}-\d{2}$/.test(d.endDate)) endObj.setHours(23, 59, 59, 999);
    const endMs = endObj.getTime();
    if (Number.isFinite(startMs) && Number.isFinite(endMs) && nowMs >= startMs && nowMs <= endMs) {
      return d;
    }
  }
  return null;
}

// ============================================================================
// LOT B1 — SUPPLIER KYC & LIVE SCORING
// ============================================================================
export interface SupplierScoreSummary {
  score: number;
  grade: 'A' | 'B' | 'C' | 'D';
  otdPct: number;
  totalOrders: number;
  litigationCount: number;
  avgThirdPartyPauseHours: number;
  totalSpendDZD: number;
  expiredKycDocs: string[];
  expiringSoonKycDocs: string[];
  missingKycDocs: string[];
  isKycHealthy: boolean;
}

export function computeSupplierMetrics(
  supplier: Supplier,
  objectives: Objective[],
  cfg: SupplierGovernanceConfig,
  comexCfg?: ComexConfig,
  nowMs: number = Date.now()
): SupplierScoreSummary {
  const related = (objectives || []).filter(
    (o) =>
      o.supplierId === supplier.id ||
      (o.supplierName && o.supplierName.trim().toLowerCase() === supplier.name.trim().toLowerCase())
  );
  const completed = related.filter((o) => o.status === 'Terminé');
  const onTime = completed.filter((o) => !o.completedAt || !o.dueDate || new Date(o.completedAt) <= new Date(o.dueDate));
  const otdPct = completed.length > 0 ? Math.round((onTime.length / completed.length) * 100) : 100;

  const litigationCount = related.filter(
    (o) => (o.workflowTemplateId || '').toLowerCase().includes('trv_lit') || o.type === 'Audit Sécurité'
  ).length;

  const pauseHoursList: number[] = [];
  for (const o of related) {
    const steps = (o.blocks || []).flatMap((b) => b.tasks || []);
    const supplierPauseMs = steps
      .filter((s) => s.waitingThirdParty === 'Fournisseur' && (s.slaPausedTotalMs || 0) > 0)
      .reduce((acc, s) => acc + (s.slaPausedTotalMs || 0), 0);
    if (supplierPauseMs > 0) pauseHoursList.push(supplierPauseMs / HOUR_MS);
  }
  const avgThirdPartyPauseHours =
    pauseHoursList.length > 0
      ? Math.round((pauseHoursList.reduce((a, b) => a + b, 0) / pauseHoursList.length) * 10) / 10
      : 0;

  const totalSpendDZD = related
    .filter((o) => o.status !== 'Annulé')
    .reduce((acc, o) => acc + convertAmountToDZD(o.quoteAmount, o.currency, comexCfg), 0);

  const expiredKycDocs: string[] = [];
  const expiringSoonKycDocs: string[] = [];
  const docMap = new Map((supplier.kycDocs || []).map((d) => [d.docType, d]));
  const required = supplier.isForeign ? ['RC', 'RIB'] : cfg.requiredKycDocs || [];
  const missingKycDocs = required.filter((reqDoc) => !docMap.get(reqDoc)?.verified);

  for (const doc of supplier.kycDocs || []) {
    if (!doc.expiresAt) continue;
    const expMs = new Date(doc.expiresAt).getTime();
    if (!Number.isFinite(expMs)) continue;
    const daysLeft = (expMs - nowMs) / 86_400_000;
    if (daysLeft < 0) expiredKycDocs.push(doc.docType);
    else if (daysLeft <= cfg.kycExpiryAlertDays) expiringSoonKycDocs.push(doc.docType);
  }

  const w = cfg.scoringWeights;
  const totalWeight = Math.max(1, w.otdWeight + w.qualityBaseWeight);
  const baseQuality = supplier.manualQualityScore ?? 85;
  let rawScore = (otdPct * w.otdWeight + baseQuality * w.qualityBaseWeight) / totalWeight;
  rawScore -= litigationCount * w.litigationPenalty;
  if (avgThirdPartyPauseHours > 48) {
    rawScore -= w.thirdPartyPausePenalty;
  }
  const score = Math.max(0, Math.min(100, Math.round(rawScore)));
  const grade: 'A' | 'B' | 'C' | 'D' = score >= 85 ? 'A' : score >= 70 ? 'B' : score >= 50 ? 'C' : 'D';

  return {
    score,
    grade,
    otdPct,
    totalOrders: related.length,
    litigationCount,
    avgThirdPartyPauseHours,
    totalSpendDZD,
    expiredKycDocs,
    expiringSoonKycDocs,
    missingKycDocs,
    isKycHealthy: expiredKycDocs.length === 0 && missingKycDocs.length === 0
  };
}

// ============================================================================
// LOT B2 — COMEX DEMURRAGE, LANDED COST & DOCUMENT BUNDLE
// ============================================================================
export function evaluateComexDemurrage(
  comexData: ComexDossierData | undefined,
  cfg: ComexConfig,
  nowMs: number = Date.now()
): {
  active: boolean;
  daysAtPort: number;
  freeDays: number;
  remainingFreeDays: number;
  overdueDays: number;
  estimatedDemurrageDZD: number;
  level: 'ok' | 'warning' | 'critical';
} {
  const freeDays = comexData?.freePortDays ?? cfg.defaultFreePortDays;
  const dailyRate = comexData?.dailyDemurrageDZD ?? cfg.defaultDailyDemurrageDZD;
  if (!comexData?.portArrivalDate) {
    return {
      active: false,
      daysAtPort: 0,
      freeDays,
      remainingFreeDays: freeDays,
      overdueDays: 0,
      estimatedDemurrageDZD: 0,
      level: 'ok'
    };
  }
  const arrivalMs = new Date(comexData.portArrivalDate).getTime();
  if (!Number.isFinite(arrivalMs)) {
    return {
      active: false,
      daysAtPort: 0,
      freeDays,
      remainingFreeDays: freeDays,
      overdueDays: 0,
      estimatedDemurrageDZD: 0,
      level: 'ok'
    };
  }
  const daysAtPort = Math.max(0, Math.floor((nowMs - arrivalMs) / 86_400_000));
  const remainingFreeDays = freeDays - daysAtPort;
  const overdueDays = Math.max(0, -remainingFreeDays);
  const estimatedDemurrageDZD = overdueDays * dailyRate;
  const level: 'ok' | 'warning' | 'critical' =
    overdueDays > 0
      ? 'critical'
      : remainingFreeDays <= cfg.demurrageWarningDaysBefore
        ? 'warning'
        : 'ok';

  return {
    active: true,
    daysAtPort,
    freeDays,
    remainingFreeDays,
    overdueDays,
    estimatedDemurrageDZD,
    level
  };
}

export function computeComexLandedCost(comexData: ComexDossierData | undefined, cfg: ComexConfig): {
  cifDZD: number;
  customsDutyDZD: number;
  totalLandedCostDZD: number;
  unitLandedCostDZD: number;
} {
  const lc = comexData?.landedCost;
  const fob = lc?.fobAmount || 0;
  const freight = lc?.freightAmount || 0;
  const insurance = lc?.insuranceAmount ?? Math.round((fob + freight) * ((cfg.defaultInsurancePct || 1.2) / 100));
  const currency = lc?.currency || 'EUR';
  const fxRate =
    lc?.fxRate ||
    (currency === 'EUR' ? cfg.fxRatesToDZD.EUR : currency === 'USD' ? cfg.fxRatesToDZD.USD : 1);
  const cifDZD = Math.round((fob + freight + insurance) * fxRate);
  const dutyPct = lc?.customsDutyPct ?? cfg.defaultCustomsDutyPct;
  const customsDutyDZD = Math.round(cifDZD * (dutyPct / 100));
  const transitDZD = lc?.transitFeesDZD ?? cfg.defaultTransitFeeDZD;
  const otherDZD = lc?.otherCostsDZD || 0;
  const demurrage = evaluateComexDemurrage(comexData, cfg).estimatedDemurrageDZD;
  const totalLandedCostDZD = cifDZD + customsDutyDZD + transitDZD + otherDZD + demurrage;
  const qty = lc?.unitQuantity && lc.unitQuantity > 0 ? lc.unitQuantity : 1;
  return {
    cifDZD,
    customsDutyDZD,
    totalLandedCostDZD,
    unitLandedCostDZD: Math.round(totalLandedCostDZD / qty)
  };
}

export function evaluateComexBundleCompleteness(
  objective: Objective,
  cfg: ComexConfig
): {
  requiredDocs: Array<{ code: string; label: string; status: 'Manquant' | 'Reçu' | 'Validé' }>;
  receivedCount: number;
  totalRequired: number;
  isComplete: boolean;
} {
  const tpl = (objective.workflowTemplateId || '').toLowerCase();
  const mode = tpl.includes('cmx_exp') ? 'export' : tpl.includes('cmx_adm') ? 'temp' : 'import';
  const checklistMap = new Map((objective.comexData?.docChecklist || []).map((c) => [c.docCode, c]));
  const attachmentTypes = new Set((objective.attachments || []).map((a) => a.docType).filter(Boolean));

  const requiredDocs = (cfg.documentTypes || [])
    .filter((d) =>
      mode === 'export'
        ? d.mandatoryForExport
        : mode === 'temp'
          ? d.mandatoryForTempAdmission
          : d.mandatoryForImport
    )
    .map((d) => {
      const item = checklistMap.get(d.code);
      const status: 'Manquant' | 'Reçu' | 'Validé' =
        item?.status || (attachmentTypes.has(d.code) ? 'Reçu' : 'Manquant');
      return { code: d.code, label: d.label, status };
    });

  const receivedCount = requiredDocs.filter((d) => d.status !== 'Manquant').length;
  return {
    requiredDocs,
    receivedCount,
    totalRequired: requiredDocs.length,
    isComplete: requiredDocs.length === 0 || receivedCount === requiredDocs.length
  };
}

// ============================================================================
// LOT C — BUDGETS, CONTRACTS & 3-WAY MATCH VARIANCE
// ============================================================================
export function computeBudgetConsumption(
  envelope: BudgetEnvelope,
  objectives: Objective[],
  comexCfg?: ComexConfig
): {
  consumedDZD: number;
  committedDZD: number;
  totalUsedDZD: number;
  availableDZD: number;
  utilizationPct: number;
} {
  let consumedDZD = 0;
  let committedDZD = 0;

  for (const o of objectives || []) {
    if (o.status === 'Annulé') continue;
    if (o.siteId !== envelope.siteId) continue;
    if ((o.department || '').toLowerCase() !== envelope.department.toLowerCase()) continue;
    const year = o.createdAt ? new Date(o.createdAt).getFullYear() : new Date().getFullYear();
    if (year !== envelope.fiscalYear) continue;
    const cat = o.budgetCategory || (o.type === 'Achat Projet' ? 'CAPEX' : 'OPEX');
    if (cat !== envelope.category) continue;
    const amt = convertAmountToDZD(o.quoteAmount, o.currency, comexCfg);
    if (o.status === 'Terminé') consumedDZD += amt;
    else committedDZD += amt;
  }

  const totalUsedDZD = consumedDZD + committedDZD;
  const availableDZD = envelope.allocatedAmountDZD - totalUsedDZD;
  const utilizationPct =
    envelope.allocatedAmountDZD > 0 ? Math.round((totalUsedDZD / envelope.allocatedAmountDZD) * 100) : 0;

  return { consumedDZD, committedDZD, totalUsedDZD, availableDZD, utilizationPct };
}

export function computeContractConsumption(
  contract: FrameworkContract,
  objectives: Objective[],
  comexCfg?: ComexConfig
): {
  linkedOrdersCount: number;
  consumedDZD: number;
  remainingDZD: number;
  utilizationPct: number;
} {
  const linked = (objectives || []).filter(
    (o) => o.frameworkContractId === contract.id && o.status !== 'Annulé'
  );
  const fromOps = linked.reduce((acc, o) => acc + convertAmountToDZD(o.quoteAmount, o.currency, comexCfg), 0);
  const consumedDZD = fromOps + (contract.manualConsumedDZD || 0);
  const remainingDZD = contract.annualCeilingDZD - consumedDZD;
  const utilizationPct =
    contract.annualCeilingDZD > 0 ? Math.round((consumedDZD / contract.annualCeilingDZD) * 100) : 0;

  return {
    linkedOrdersCount: linked.length,
    consumedDZD,
    remainingDZD,
    utilizationPct
  };
}

export function evaluateThreeWayMatchVariance(
  match: ThreeWayMatchData | undefined,
  cfg: BudgetMatchConfig,
  paymentBlocked?: boolean
): {
  priceVariancePct: number;
  hasPriceAlert: boolean;
  computedStatus: ThreeWayMatchData['status'];
} {
  if (paymentBlocked) {
    return { priceVariancePct: 0, hasPriceAlert: true, computedStatus: 'Bloqué litige' };
  }
  if (!match || !match.poAmount || !match.invoiceAmount) {
    return { priceVariancePct: 0, hasPriceAlert: false, computedStatus: match?.status || 'En attente' };
  }
  const diff = Math.abs(match.invoiceAmount - match.poAmount);
  const priceVariancePct = Math.round((diff / match.poAmount) * 1000) / 10;
  const hasPriceAlert = priceVariancePct > cfg.maxPriceVariancePct;
  return {
    priceVariancePct,
    hasPriceAlert,
    computedStatus: hasPriceAlert ? 'Écart détecté' : 'Conforme'
  };
}
