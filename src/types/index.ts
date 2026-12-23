export type Role = 'Admin' | 'Responsable Global' | 'Responsable Local' | 'Collaborateur';
export type Priority = 'Faible' | 'Normale' | 'Haute' | 'Urgent';

// Statuts Opérationnels Standardisés
export type ObjectiveStatus = 'Nouveau' | 'En cours' | 'En validation' | 'Bloqué' | 'En retard' | 'Terminé' | 'Annulé';
export type StepStatus = 'Non démarré' | 'En traitement' | 'En attente' | 'En attente tiers' | 'Bloqué' | 'Fait' | 'Validé';
export type WorkflowScope = 'ACHATS LOCAUX' | 'COMEX' | 'TRANSVERSAL';
export type WaitingThirdPartyType = 'Banque' | 'Douane' | 'Fournisseur';

// Types d'Opérations
export type ObjectiveType = 
  | 'Achat Standard' 
  | 'Achat Urgent' 
  | 'Achat Stratégique' 
  | 'Achat Maintenance' 
  | 'Achat Projet' 
  | 'Consultation Fournisseur'
  | 'Audit Sécurité'
  | 'Maintenance Préventive';

// Indice de Santé
export type HealthStatus = 'Stable' | 'Attention' | 'Critique';
export type RiskLevel = 'Faible' | 'Modéré' | 'Élevé' | 'Critique';

// Compatibilité descendante (alias)
export type Status = ObjectiveStatus;

export type PermissionAction =
  | 'tasks.view'
  | 'tasks.create'
  | 'tasks.edit'
  | 'tasks.delete'
  | 'tasks.delegate'
  | 'tasks.assign'
  | 'tasks.close'
  | 'workflows.view'
  | 'workflows.validate'
  | 'workflows.comment'
  | 'workflows.edit'
  | 'modules.dashboard'
  | 'modules.kanban'
  | 'modules.tasks'
  | 'modules.calendar'
  | 'modules.analysis'
  | 'modules.workflows'
  | 'modules.workflow_settings'
  | 'modules.reports'
  | 'modules.admin'
  | 'workflow_settings.view'
  | 'workflow_settings.create'
  | 'workflow_settings.edit'
  | 'workflow_settings.delete';

export type SiteScope = 'global' | 'multi-site' | 'site' | 'own';

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  userId: string;
  userName: string;
  action: string;
  details: string;
  oldValue?: string;
  newValue?: string;
}

export interface AuditLog {
  id: string;
  timestamp: string;
  adminId: string;
  adminName: string;
  roleModified: Role;
  permissionModified: PermissionAction | 'scope';
  newValue: boolean | SiteScope;
}

export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
  siteId?: string; // Active or primary site
  siteIds?: string[]; // List of all accessible sites for multi-site users
  department: string;
  avatar?: string;
  phone?: string;
  position?: string;
  createdAt?: string;
  lastLogin?: string;
  isActive?: boolean;
  isLocal?: boolean;
  mustChangePassword?: boolean;
  allowedModules?: PermissionAction[];
  dashboardWidgetOrder?: string[];
  notificationPreferences?: {
    email?: boolean;
    push?: boolean;
    taskAssigned?: boolean;
    workflowStepCompleted?: boolean;
    validationRequired?: boolean;
    taskOverdue?: boolean;
    newComment?: boolean;
    taskCompleted?: boolean;
  };
}

export interface Site {
  id: string;
  name: string;
  location: { lat: number; lng: number };
  type: 'Siège' | 'Usine' | 'Showroom' | 'Dépôt' | 'Carrière';
  managerId: string;
  isArchived?: boolean;
  archivedAt?: string | null;
}

export interface WorkflowTemplateStep {
  id: string;
  title: string;
  description?: string;
  category?: string;
  serviceRole?: string;
  type: OperationalUnitType;
  customType?: string; // Domaine personnalisé optionnel
  role?: Role;
  raciRole?: 'Responsible' | 'Accountable' | 'Consulted' | 'Informed';
  isValidationRequired: boolean;
  isMandatory?: boolean;
  isCritical?: boolean;
  requireNote?: boolean;
  requirePhoto?: boolean;
  slaHours?: number;
  order: number;
  microSteps?: string[]; // Liste de titres de micro-étapes par défaut
  conditions?: {
    field: string;
    operator: 'gt' | 'lt' | 'eq';
    value: string | number | boolean;
  }[];
}

export interface WorkflowTemplate {
  id: string;
  code?: string;
  scope?: WorkflowScope;
  name: string;
  description: string;
  type: ObjectiveType;
  steps: WorkflowTemplateStep[];
  complexity?: 'Simple' | 'Moyen' | 'Complexe';
  estimatedTotalSlaHours?: number;
  version?: number;
  updatedAt?: string;
  rules?: {
    condition: string;
    action: string;
    value?: string | number | boolean;
  }[];
}

// Catégories canoniques uniques des Unités Opérationnelles (9 catégories)
export type CanonicalUnitCategory =
  | 'Demande'
  | 'Approbation'
  | 'Sourcing'
  | 'Décision'
  | 'Contractualisation'
  | 'Conformité'
  | 'Logistique'
  | 'Finance'
  | 'Clôture';

// Types d'Unités Opérationnelles (Types Métier)
export type OperationalUnitType =
  | 'Analyse'
  | 'Consultation'
  | 'Validation'
  | 'Négociation'
  | 'Finance'
  | 'Administratif'
  | 'Logistique'
  | 'Contrôle'
  | 'Autre';

// Configuration Globale d'une Tâche (Bibliothèque)
export interface TaskConfiguration {
  id: string;
  title: string;
  category: string;
  type: OperationalUnitType;
  customType?: string; // Domaine sémantique dynamique généré par l'IA ou personnalisé
  defaultSlaHours: number;
  requireNote?: boolean;
  requirePhoto?: boolean;
  defaultMicroSteps: string[];
  isArchived?: boolean;
  legacy?: boolean;
}
export interface FunctionalBlock {
  id: string;
  name: string;
  description: string;
  icon: string;
  type: OperationalUnitType;
  defaultTasks: Partial<WorkflowTemplateStep>[];
  suggestedSlaHours: number;
}

export interface GlobalRules {
  id: 'global_rules';
  validationThresholdDZD: number;
  slaMatrix: Record<OperationalUnitType, number>;
  urgentModeSlaHours: number;
  defaultCurrency?: 'DZD' | 'EUR' | 'USD';
  departments?: string[];
  undoDurationSec?: number;
  slaHealthyThresholdPct?: number;
  riskWarningThreshold?: number;
  riskCriticalThreshold?: number;
  workdayStartHour?: number;
  workdayEndHour?: number;
  autoEscalateOverdue?: boolean;
  requireBlockingComment?: boolean;
}

export type TitleCaseMode = 'sentence' | 'title';

export interface InputGovernanceConfig {
  id: 'input_governance';
  enabled: boolean;
  titleCaseMode: TitleCaseMode;
  titleMinLength: number;
  titleMaxLength: number;
  stripTrailingPeriodOnTitle: boolean;
  filterSpecialCharsOnTitle: boolean;
  titleAllowedPunctuation: string;
  descriptionRequired: boolean;
  descriptionMinLength: number;
  descriptionMaxLength: number;
  capitalizeAfterSentenceEnd: boolean;
  normalizeFrenchPunctuation: boolean;
  preserveAcronyms: boolean;
  antiScreamCaseEnabled: boolean;
  antiScreamCaseThresholdPct: number;
  antiScreamCaseMinLetters: number;
  duplicateDetectionEnabled: boolean;
  duplicateSimilarityThresholdPct: number;
}

export interface ReportConfig {
  id: 'report_config';
  primaryColor: string;
  secondaryColor: string;
  fontFamily: string;
  showHeader: boolean;
  showFooter: boolean;
  footerText: string;
  openMode?: 'new_tab' | 'download';
  pageSize?: 'a4' | 'letter';
  orientation?: 'portrait' | 'landscape';
  comexOrientation?: 'landscape' | 'portrait';
  includeProcurementDetails?: boolean;
  includeFinancials?: boolean;
  includeWorkflowTable?: boolean;
  includeAttachments?: boolean;
  includeRiskAnalysis?: boolean;
  /** @deprecated Retiré du briefing opérationnel (conservé pour compatibilité ascendante). */
  includeAuditTrail?: boolean;
}

// Motif de Blocage Industriel
export type BlockingReason = 
  | 'Attente Validation' 
  | 'Devis Manquant' 
  | 'Fournisseur Indisponible' 
  | 'Budget Insuffisant' 
  | 'Problème Technique'
  | 'Rupture Stock'
  | 'Force Majeure';

// Micro-Jalon (Checklist interne d'une tâche)
export interface MicroStep {
  id: string;
  title: string;
  isCompleted: boolean;
  completedAt?: string;
  completedBy?: string;
}

// Fournisseur consulté dans une unité Sourcing (Catégorie C)
export interface ConsultedSupplierEntry {
  id: string;
  name: string;
  contact: string;
  status: 'Consulté' | 'A répondu' | 'Décliné';
}

export type CurrencyCode = 'DZD' | 'EUR' | 'USD';
export type IncotermCode = 'EXW' | 'FCA' | 'FOB' | 'CFR' | 'CIF' | 'CIP' | 'DAP' | 'DDP';
export type NeedOriginType = 'Stock courant' | 'Nouveau projet' | 'Panne / Arrêt ligne' | 'CAPEX';
export type UrgencyLevelType = 'Standard' | 'Prioritaire' | 'Critique (Fast-Track)';
export type MeasureUnitType = 'Unité' | 'Tonne' | 'KG' | 'Litre' | 'Palette' | 'Lot';
export type ApprovalDecisionType = 'Approuvé' | 'Approuvé sous réserve' | 'Rejeté' | 'À clarifier';
export type ConsultationType = 'Consultation restreinte (3 devis)' | "Appel d'offres ouvert" | 'Gré à gré';
export type NegotiatedPaymentTermsType = 'Virement 30j' | 'Chèque' | 'Comptant' | 'LC à vue' | 'LC différée' | 'RemDoc';
export type ContractDocumentType = 'Bon de Commande (BC)' | 'Contrat / Marché' | 'Contrat-Cadre' | 'ODS';
export type KycApprovalStatusType = 'Favorable' | 'Sous réserve' | 'Défavorable';
export type TransportModeType = 'Route (Local)' | 'Maritime (Conteneur)' | 'Aérien' | 'Express (DHL/FedEx)';
export type PhysicalConformityType = 'Conforme' | 'Avec réserves' | 'Non conforme (Quarantaine)';
export type SettlementModeType = 'Virement' | 'Chèque' | 'Caisse' | 'LC' | 'RemDoc' | 'Transfert libre';

/**
 * Données métier dynamiques d'une unité opérationnelle (Catégories A à I).
 * Stockées sur chaque WorkflowStep et propagées automatiquement entre unités (zéro double saisie).
 */
export interface OperationalUnitFormData {
  // Catégorie A — Demande
  daNumber?: string;
  requesterSiteId?: string;
  costCenter?: string;
  needOrigin?: NeedOriginType;
  urgencyLevel?: UrgencyLevelType;
  specifications?: string;
  requestedQty?: number;
  requestedUnit?: MeasureUnitType;
  estimatedBudgetHT?: number;
  currency?: CurrencyCode;
  desiredNeedDate?: string;
  stockVerified?: boolean;
  availableStockQty?: number;
  urgencyJustification?: string;

  // Catégorie B — Approbation
  approvalDecision?: ApprovalDecisionType;
  validatorRole?: string;
  approvedBudgetHT?: number;
  waiverThreeQuotes?: boolean;
  decisionReason?: string;
  signedAt?: string;

  // Catégorie C — Sourcing
  consultationType?: ConsultationType;
  rfqSentDate?: string;
  offerDeadlineDate?: string;
  consultedSuppliers?: ConsultedSupplierEntry[];
  siteVisitDone?: boolean;
  siteVisitDate?: string;
  offersReceivedCount?: number;

  // Catégorie D — Décision
  selectedSupplierId?: string;
  selectedSupplierName?: string;
  supplierCountry?: string;
  selectedAmountHT?: number;
  offersAverageHT?: number;
  computedSaving?: number;
  promisedDeliveryDays?: number;
  negotiatedPaymentTerms?: NegotiatedPaymentTermsType;
  warrantyMonths?: number;
  technicalScore?: number;
  financialScore?: number;
  isLowestBidder?: boolean;
  choiceJustification?: string;

  // Catégorie E — Contractualisation
  contractDocType?: ContractDocumentType;
  poOrContractNumber?: string;
  issueDate?: string;
  expectedDeliveryDate?: string;
  committedAmountHT?: number;
  fiscalIdsVerified?: boolean;
  retentionGuaranteePct?: number;
  delayPenalties?: string;
  supplierAckReceived?: boolean;
  supplierAckDate?: string;

  // Catégorie F — Conformité
  hsCode?: string;
  incoterm?: IncotermCode;
  goodsOriginCountry?: string;
  preAuthRequired?: boolean;
  preAuthAuthority?: string;
  licenseNumber?: string;
  kycStatus?: KycApprovalStatusType;
  legalExpiryDate?: string;

  // Catégorie G — Logistique
  deliverySiteId?: string;
  transportMode?: TransportModeType;
  carrierOrForwarder?: string;
  blNumber?: string;
  brNumber?: string;
  blOrAwbNumber?: string;
  containerAndSeal?: string;
  loadingPort?: string;
  arrivalPort?: string;
  etaDate?: string;
  actualReceptionDate?: string;
  d10Number?: string;
  baeDate?: string;
  physicalConformity?: PhysicalConformityType;
  reservesDetail?: string;

  // Catégorie H — Finance
  domiciliationBank?: string;
  domiciliationNumber?: string;
  domiciliationDate?: string;
  settlementMode?: SettlementModeType;
  lcRemdocSwiftRef?: string;
  finalInvoiceNumber?: string;
  invoiceDate?: string;
  amountHT?: number;
  tvaAmount?: number;
  stampDutyAmount?: number;
  amountTTC?: number;
  withholdingTaxAmount?: number;
  retentionGuaranteeAmount?: number;
  netPayableAmount?: number;
  threeWayMatchValidated?: boolean;
  paymentExecutionDate?: string;

  // Catégorie I — Clôture
  fobValue?: number;
  freightCost?: number;
  insuranceCost?: number;
  customsDutiesDZD?: number;
  transitFeesDZD?: number;
  localTransportDZD?: number;
  totalLandedCostDZD?: number;
  appliedFxRate?: number;
  bankClearanceDepositDate?: string;
  erpAssetQrCode?: string;
  creditNoteAmount?: number;
  supplierQualityRating?: number;
  finalClosedAt?: string;
}

export interface WorkflowStep {
  id: string;
  templateCode?: string;
  title: string;
  description?: string;
  category?: string;
  serviceRole?: string;
  type: OperationalUnitType;
  customType?: string; // Domaine personnalisé optionnel
  assigneeId?: string;
  validatorId?: string;
  delegateId?: string;
  observerIds?: string[];
  role?: Role;
  raciRole?: 'Responsible' | 'Accountable' | 'Consulted' | 'Informed';
  status: StepStatus;
  isValidationRequired: boolean;
  isMandatory?: boolean;
  requireNote?: boolean;
  requirePhoto?: boolean;
  dueDate?: string;
  startDate?: string;
  completedAt?: string;
  slaHours?: number; // Temps maximal autorisé en heures
  slaPausedAt?: string; // Horodatage début de suspension SLA (En attente tiers)
  slaPausedTotalMs?: number; // Cumul des pauses SLA externes en ms
  waitingThirdParty?: WaitingThirdPartyType;
  timeSpentMinutes?: number;
  comparisonMatrixId?: string;
  blockingReason?: BlockingReason;
  blockingComment?: string;
  microSteps: MicroStep[];
  stepData?: OperationalUnitFormData;
  order: number;
  parentId?: string;
}

export interface ComparisonCriteria {
  id: string;
  label: string;
  weight: number; // 1 to 5
  type: 'numeric' | 'boolean' | 'text';
  unit?: string;
  betterDirection?: 'higher' | 'lower';
}

export interface ComparisonOption {
  id: string;
  name: string;
  values: Record<string, string | number | boolean>; // criteriaId -> value
  score: number;
  pros: string[];
  cons: string[];
}

export interface ComparisonMatrix {
  id: string;
  taskId?: string; // Optionnel pour les analyses hors-opération
  title: string;
  productName?: string;
  criteria: ComparisonCriteria[];
  options: ComparisonOption[];
  recommendation?: string;
  createdAt: string;
  updatedAt: string;
}

export type BlockStatus = 'Locked' | 'Active' | 'Partial' | 'Completed' | 'Blocked';

export interface WorkflowBlock {
  id: string;
  title: string;
  type: OperationalUnitType;
  customType?: string; // Domaine sémantique dynamique généré par l'IA ou personnalisé
  status: BlockStatus;
  order: number;
  tasks: WorkflowStep[];
  slaHours?: number;
  completedAt?: string;
  startedAt?: string;
}

export interface ObjectiveAttachment {
  id: string;
  name: string;
  originalName?: string;
  url: string;
  type: string;
  uploadedBy: string;
  uploadedAt: string;
  size: number;
  stepId?: string;
  docType?: string;
}

// ============================================================================
// LOT A — DoA, Conformité 3 Devis, SLA Heures Ouvrées, Escalade & Intérim
// ============================================================================
export interface DoaTier {
  id: string;
  label: string;
  minAmountDZD: number;
  maxAmountDZD?: number | null;
  scopes: WorkflowScope[];
  requiredRole: Role;
  stepTitle: string;
  slaHours: number;
  isMandatory: boolean;
}

export interface PublicHoliday {
  id: string;
  date: string; // YYYY-MM-DD
  label: string;
}

export interface BusinessRulesConfig {
  id: 'business_rules_config';
  doaEnabled: boolean;
  doaTiers: DoaTier[];
  threeQuotesEnabled: boolean;
  threeQuotesMinCount: number;
  threeQuotesThresholdDZD: number;
  allowWaiver: boolean;
  waiverReasons: string[];
  trackSavingsEnabled: boolean;
  businessHoursSlaEnabled: boolean;
  workingDays: number[]; // 0=Dim .. 6=Sam (Algérie: [0,1,2,3,4])
  workdayStartHour: number;
  workdayEndHour: number;
  holidays: PublicHoliday[];
  escalationEnabled: boolean;
  slaWarningPct: number;
  escalationDelayHours: number;
  escalateToGlobalAfterHours: number;
  zombieThirdPartyAlertEnabled: boolean;
  zombieMaxDaysByParty: Record<WaitingThirdPartyType, number>;
  digestEnabled: boolean;
  digestFrequency: 'daily' | 'weekly';
  digestSendHour: number;
  interimDelegationEnabled: boolean;
}

export interface InterimDelegation {
  id: string;
  delegatorId: string;
  delegateId: string;
  startDate: string;
  endDate: string;
  scopes: WorkflowScope[];
  reason: string;
  isActive: boolean;
  createdAt: string;
}

// ============================================================================
// LOT B — Référentiel Fournisseurs KYC & Scoring + Dossier COMEX Structuré
// ============================================================================
export type SupplierStatus = 'En homologation' | 'Agréé' | 'Sous surveillance' | 'Suspendu';

export interface SupplierKycDoc {
  docType: string;
  ref?: string;
  expiresAt?: string;
  verified: boolean;
}

export interface Supplier {
  id: string;
  name: string;
  code?: string;
  category: string;
  isForeign: boolean;
  status: SupplierStatus;
  nif?: string;
  nis?: string;
  rc?: string;
  ai?: string;
  rib?: string;
  email?: string;
  phone?: string;
  address?: string;
  country?: string;
  siteIds: string[];
  kycDocs: SupplierKycDoc[];
  manualQualityScore?: number; // 0-100
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SupplierGovernanceConfig {
  id: 'supplier_governance_config';
  suppliersModuleEnabled: boolean;
  enforceApprovedSupplier: boolean;
  blockExpiredKyc: boolean;
  kycExpiryAlertDays: number;
  requiredKycDocs: string[];
  categories: string[];
  scoringWeights: {
    otdWeight: number;
    litigationPenalty: number;
    thirdPartyPausePenalty: number;
    qualityBaseWeight: number;
  };
}

export interface ComexDocTypeConfig {
  code: string;
  label: string;
  mandatoryForImport: boolean;
  mandatoryForExport: boolean;
  mandatoryForTempAdmission: boolean;
}

export interface ComexConfig {
  id: 'comex_config';
  comexModuleEnabled: boolean;
  enforceDocumentBundleOnClose: boolean;
  demurrageAlertEnabled: boolean;
  defaultFreePortDays: number;
  demurrageWarningDaysBefore: number;
  defaultDailyDemurrageDZD: number;
  landedCostEnabled: boolean;
  fxRatesToDZD: {
    EUR: number;
    USD: number;
  };
  defaultCustomsDutyPct: number;
  defaultInsurancePct: number;
  defaultTransitFeeDZD: number;
  bankClearanceAlertDays: number;
  tempAdmissionAlertDays: number[];
  documentTypes: ComexDocTypeConfig[];
  banks: string[];
  forwarders: string[];
  ports: string[];
}

export interface ComexDocChecklistItem {
  docCode: string;
  attachmentId?: string;
  reference?: string;
  receivedAt?: string;
  status: 'Manquant' | 'Reçu' | 'Validé';
}

export interface ComexDossierData {
  incoterm?: IncotermCode;
  hsCode?: string;
  paymentMode?: 'LC' | 'RemDoc' | 'Transfert libre' | 'Virement Export';
  bankName?: string;
  domiciliationNumber?: string;
  domiciliationDate?: string;
  blOrAwbNumber?: string;
  forwarderName?: string;
  portName?: string;
  etaDate?: string;
  portArrivalDate?: string;
  freePortDays?: number;
  dailyDemurrageDZD?: number;
  reExportDeadline?: string;
  customsCautionNumber?: string;
  customsCautionAmountDZD?: number;
  d10Number?: string;
  bankClearanceStatus?: 'Non démarré' | 'D10 déposé' | 'Apuré';
  bankClearanceDate?: string;
  landedCost?: {
    fobAmount?: number;
    currency?: 'EUR' | 'USD' | 'DZD';
    fxRate?: number;
    freightAmount?: number;
    insuranceAmount?: number;
    customsDutyPct?: number;
    transitFeesDZD?: number;
    otherCostsDZD?: number;
    unitQuantity?: number;
  };
  docChecklist?: ComexDocChecklistItem[];
}

// ============================================================================
// LOT C — Budgets, Contrats-Cadres, 3-Way Match, Retenues, Demandes & ERP Odoo
// ============================================================================
export type BudgetCategory = 'OPEX' | 'CAPEX';

export interface BudgetEnvelope {
  id: string;
  siteId: string;
  department: string;
  fiscalYear: number;
  category: BudgetCategory;
  allocatedAmountDZD: number;
  notes?: string;
  updatedAt: string;
}

export type FrameworkContractStatus = 'Actif' | 'En renouvellement' | 'Expiré' | 'Résilié';

export interface FrameworkContract {
  id: string;
  reference: string;
  title: string;
  supplierId: string;
  siteIds: string[];
  startDate: string;
  endDate: string;
  annualCeilingDZD: number;
  manualConsumedDZD?: number;
  rfaPct?: number;
  currency?: 'DZD' | 'EUR' | 'USD';
  status: FrameworkContractStatus;
  notes?: string;
  updatedAt: string;
}

export interface PartialReception {
  id: string;
  blNumber: string;
  brNumber?: string;
  date: string;
  orderedQty: number;
  receivedQty: number;
  status: 'Conforme' | 'Réserves' | 'Refusé';
  notes?: string;
  recordedBy: string;
}

export interface ThreeWayMatchData {
  poNumber?: string;
  poAmount?: number;
  brNumber?: string;
  brQty?: number;
  invoiceNumber?: string;
  invoiceAmount?: number;
  invoiceDate?: string;
  status: 'En attente' | 'Conforme' | 'Écart détecté' | 'Bloqué litige';
  verifiedBy?: string;
  verifiedAt?: string;
  notes?: string;
}

export interface RetentionGuaranteeData {
  enabled: boolean;
  pct: number;
  retainedAmountDZD: number;
  provisionalPvDate?: string;
  releaseDueDate?: string;
  releasedAt?: string;
  status: 'Active' | 'À libérer' | 'Libérée';
}

export interface BudgetMatchConfig {
  id: 'budget_match_config';
  budgetControlEnabled: boolean;
  budgetBlockOnExceed: boolean;
  budgetWarningPct: number;
  frameworkContractAlertDays: number;
  threeWayMatchEnabled: boolean;
  maxPriceVariancePct: number;
  maxQtyVariancePct: number;
  autoBlockPaymentOnLitigation: boolean;
  retentionGuaranteeDefaultPct: number;
  retentionGuaranteeDefaultMonths: number;
  retentionAlertDaysBefore: number;
  needRequestsPortalEnabled: boolean;
}

export type NeedRequestStatus = 'Soumise' | 'En qualification' | 'Convertie' | 'Rejetée';

export interface NeedRequest {
  id: string;
  reference: string;
  title: string;
  description: string;
  siteId: string;
  department: string;
  requesterId: string;
  priority: Priority;
  quantity: number;
  unit: string;
  estimatedAmountDZD?: number;
  desiredDate?: string;
  photoDataUrl?: string;
  status: NeedRequestStatus;
  convertedObjectiveId?: string;
  rejectionReason?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ErpConnectorPublicConfig {
  enabled: boolean;
  provider: 'odoo' | 'webhook' | 'csv';
  baseUrl: string;
  database: string;
  username: string;
  hasApiKey: boolean;
  syncPurchaseOrders: boolean;
  syncStockCheck: boolean;
  syncInvoices: boolean;
  autoPushOnBcStep: boolean;
  syncIntervalMinutes: number;
  lastSyncAt?: string;
  lastSyncStatus?: 'ok' | 'error' | 'never';
}

export interface ErpSyncLog {
  id: string;
  timestamp: string;
  direction: 'push' | 'pull' | 'test';
  entityType: string;
  entityId: string;
  status: 'success' | 'error' | 'simulated';
  message: string;
  externalRef?: string;
}

export interface ObjectiveWaiver {
  enabled: boolean;
  reason: string;
  justification?: string;
  approvedBy?: string;
  approvedAt?: string;
}

export interface ObjectiveErpSync {
  externalPoNumber?: string;
  externalBrNumber?: string;
  externalInvoiceStatus?: string;
  lastSyncedAt?: string;
}

export interface Objective {
  id: string;
  title: string;
  description: string;
  siteId: string;
  department: string;
  assigneeId: string;
  managerId: string;
  priority: Priority;
  status: ObjectiveStatus;
  type: ObjectiveType;
  customType?: string; // Domaine sémantique dynamique généré par l'IA ou personnalisé
  healthStatus: HealthStatus;
  riskScore: number; // 0-100
  riskLevel: RiskLevel;
  
  // Métriques Industrielles
  complexityScore: 'Simple' | 'Moyen' | 'Complexe' | 'Critique';
  totalSlaHours?: number;
  totalTimeSpentMinutes?: number;
  
  startDate: string;
  dueDate: string;
  createdAt: string;
  completedAt?: string;
  
  workflowTemplateId?: string;
  templateCode?: string;
  validatorId?: string;
  delegateId?: string;
  observerIds?: string[];
  supplierRating?: number;
  blocks: WorkflowBlock[]; // Nouveau système basé sur des blocs
  workflow: WorkflowStep[]; // Gardé pour compatibilité temporaire
  
  // Données opérationnelles
  supplierId?: string;
  supplierName?: string;
  quoteNumber?: string;
  initialEstimateAmount?: number;
  quoteAmount?: number;
  currency?: string;
  internalReference?: string;
  frameworkContractId?: string;
  budgetCategory?: BudgetCategory;
  parentObjectiveId?: string;
  paymentBlocked?: boolean;
  waiver?: ObjectiveWaiver;
  comexData?: ComexDossierData;
  receptions?: PartialReception[];
  threeWayMatch?: ThreeWayMatchData;
  retentionGuarantee?: RetentionGuaranteeData;
  erpSync?: ObjectiveErpSync;
  
  tags?: string[];
  initialComment?: string;
  customFields: Record<string, string>;
  comments: Comment[];
  auditLog: AuditLogEntry[];
  attachments: ObjectiveAttachment[];
  dependencies: string[];
  
  // Récurrence & Automatisation (CDG 17.7)
  recurrenceSourceId?: string;
  recurrence?: OperationRecurrence;
}

export type RecurrenceFrequency = 'Quotidien' | 'Hebdomadaire' | 'Mensuel' | 'Annuel';

export interface OperationRecurrence {
  frequency: RecurrenceFrequency;
  interval: number;
  dayOfMonth?: number;
  dayOfWeek?: number;
  monthOfYear?: number;
  nextGenerationDate: string;
  lastGeneratedDate?: string;
  endDate?: string;
  maxOccurrences?: number;
  generatedCount?: number;
  appendPeriodToTitle?: boolean;
  durationDays?: number;
  isActive: boolean;
}

export interface DuplicateOperationOptions {
  title?: string;
  startDate?: string;
  dueDate?: string;
  siteId?: string;
  assigneeId?: string;
  managerId?: string;
  priority?: Priority;
  includeWorkflow?: boolean;
  includeFinancials?: boolean;
  includeTags?: boolean;
  includeCustomFields?: boolean;
}

// Alias pour compatibilité
export type Task = Objective;

export type NotificationType =
  | 'TASK_ASSIGNED'
  | 'WORKFLOW_STEP_COMPLETED'
  | 'VALIDATION_REQUIRED'
  | 'TASK_OVERDUE'
  | 'NEW_COMMENT'
  | 'TASK_COMPLETED'
  | 'SLA_ESCALATION'
  | 'BUSINESS_ALERT'
  | 'NEED_REQUEST';

export interface Notification {
  id: string;
  userId: string;
  type: NotificationType;
  title: string;
  message: string;
  isRead: boolean;
  createdAt: string;
  relatedTaskId?: string;
}

export interface Comment {
  id: string;
  taskId: string;
  userId: string;
  content: string;
  createdAt: string;
  stepId?: string;
}
