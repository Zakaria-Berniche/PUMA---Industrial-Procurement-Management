import { z } from 'zod';
import { VALID_PERMISSION_ACTIONS, VALID_ROLES, VALID_SCOPES } from './rbac.js';
import {
  MAX_IMAGE_DATA_URL_LENGTH,
  budgetMatchConfigSchema,
  businessRulesConfigSchema,
  comexConfigSchema,
  supplierGovernanceConfigSchema
} from './businessConfig.js';

export const VALID_STATUSES = [
  'Nouveau',
  'En cours',
  'En validation',
  'Bloqué',
  'En retard',
  'Terminé',
  'Annulé'
] as const;

export const VALID_STEP_STATUSES = [
  'Non démarré',
  'En traitement',
  'En attente',
  'En attente tiers',
  'Bloqué',
  'Fait',
  'Validé'
] as const;

export const VALID_WORKFLOW_SCOPES = ['ACHATS LOCAUX', 'COMEX', 'TRANSVERSAL'] as const;
export const VALID_WAITING_THIRD_PARTIES = ['Banque', 'Douane', 'Fournisseur'] as const;

export const VALID_PRIORITIES = ['Faible', 'Normale', 'Haute', 'Urgent'] as const;

export const VALID_TYPES = [
  'Achat Standard',
  'Achat Urgent',
  'Achat Stratégique',
  'Achat Maintenance',
  'Achat Projet',
  'Consultation Fournisseur',
  'Audit Sécurité',
  'Maintenance Préventive'
] as const;

export const VALID_OPERATIONAL_UNITS = [
  'Analyse',
  'Consultation',
  'Validation',
  'Négociation',
  'Finance',
  'Administratif',
  'Logistique',
  'Contrôle',
  'Autre'
] as const;

export const VALID_SITE_TYPES = ['Siège', 'Usine', 'Showroom', 'Dépôt', 'Carrière'] as const;

export const VALID_INCOTERMS = ['EXW', 'FCA', 'FOB', 'CFR', 'CIF', 'CIP', 'DAP', 'DDP'] as const;

export { MAX_IMAGE_DATA_URL_LENGTH };

const safeAvatarUrl = z
  .string()
  .max(MAX_IMAGE_DATA_URL_LENGTH, 'L’image ne doit pas dépasser 5 Mo')
  .refine(
    (val) =>
      val === '' ||
      val.startsWith('https://') ||
      val.startsWith('http://') ||
      val.startsWith('/') ||
      /^data:image\/(png|jpeg|jpg|webp|svg\+xml);base64,/i.test(val),
    { message: 'URL d’avatar non autorisée' }
  );

export const loginSchema = z
  .object({
    email: z.string().trim().min(1, 'Identifiant requis').max(256),
    password: z.string().min(1, 'Mot de passe requis').max(256)
  })
  .strict();

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Mot de passe actuel requis').max(256),
    newPassword: z
      .string()
      .min(12, 'Le nouveau mot de passe doit contenir au moins 12 caractères')
      .max(256)
  })
  .strict();

export const adminResetPasswordSchema = z
  .object({
    newPassword: z
      .string()
      .min(12, 'Le mot de passe doit contenir au moins 12 caractères')
      .max(256)
  })
  .strict();

export const notificationPreferencesSchema = z
  .object({
    email: z.boolean().optional(),
    push: z.boolean().optional(),
    taskAssigned: z.boolean().optional(),
    workflowStepCompleted: z.boolean().optional(),
    validationRequired: z.boolean().optional(),
    taskOverdue: z.boolean().optional(),
    newComment: z.boolean().optional(),
    taskCompleted: z.boolean().optional()
  })
  .strict();

// C1: Strict whitelist for self-profile updates
export const selfProfileUpdateSchema = z
  .object({
    phone: z.string().max(50).optional(),
    position: z.string().max(120).optional(),
    themePreference: z.enum(['light', 'dark', 'system']).optional(),
    avatar: safeAvatarUrl.optional(),
    notificationPreferences: notificationPreferencesSchema.optional(),
    dashboardWidgetOrder: z.array(z.string().max(64)).max(20).optional()
  })
  .strict();

// Fields forbidden in self-edit (if sent by a non-Admin, server must return 403)
export const PROTECTED_USER_FIELDS = new Set([
  'role',
  'email',
  'siteId',
  'siteIds',
  'department',
  'allowedModules',
  'isActive',
  'isLocal',
  'mustChangePassword',
  'password',
  'password_hash',
  'passwordHash',
  'smtpSettings',
  'name'
]);

const permissionActionEnum = z.enum(VALID_PERMISSION_ACTIONS);

export const adminCreateUserSchema = z
  .object({
    id: z.string().min(1).max(128).optional(),
    name: z.string().trim().min(1, 'Nom requis').max(150),
    email: z.string().trim().email('Email invalide').max(256),
    role: z.enum(VALID_ROLES, { message: 'Rôle invalide' }),
    department: z.string().trim().min(1, 'Département requis').max(120),
    password: z
      .string()
      .min(12, 'Le mot de passe initial doit contenir au moins 12 caractères')
      .max(256),
    siteId: z.string().max(128).nullable().optional(),
    siteIds: z.array(z.string().max(128)).max(100).optional(),
    phone: z.string().max(50).optional(),
    position: z.string().max(120).optional(),
    avatar: safeAvatarUrl.optional(),
    themePreference: z.enum(['light', 'dark', 'system']).optional(),
    allowedModules: z.array(permissionActionEnum).max(30).optional(),
    notificationPreferences: notificationPreferencesSchema.optional(),
    isActive: z.boolean().optional()
  })
  .strict();

export const adminUpdateUserSchema = z
  .object({
    id: z.string().min(1).max(128).optional(),
    name: z.string().trim().min(1, 'Nom requis').max(150),
    email: z.string().trim().email('Email invalide').max(256),
    role: z.enum(VALID_ROLES, { message: 'Rôle invalide' }),
    department: z.string().trim().min(1, 'Département requis').max(120),
    siteId: z.string().max(128).nullable().optional(),
    siteIds: z.array(z.string().max(128)).max(100).optional(),
    phone: z.string().max(50).optional(),
    position: z.string().max(120).optional(),
    avatar: safeAvatarUrl.optional(),
    themePreference: z.enum(['light', 'dark', 'system']).optional(),
    allowedModules: z.array(permissionActionEnum).max(30).optional(),
    notificationPreferences: notificationPreferencesSchema.optional(),
    dashboardWidgetOrder: z.array(z.string().max(64)).max(20).optional(),
    isActive: z.boolean().optional(),
    isLocal: z.boolean().optional(),
    mustChangePassword: z.boolean().optional(),
    createdAt: z.string().max(64).optional(),
    lastLogin: z.string().max(64).optional()
  })
  .strict();

export const siteSchema = z
  .object({
    id: z.string().min(1).max(128),
    name: z.string().trim().min(1, 'Nom du site requis').max(150),
    location: z
      .object({
        lat: z.number().min(-90).max(90),
        lng: z.number().min(-180).max(180)
      })
      .strict(),
    type: z.enum(VALID_SITE_TYPES),
    managerId: z.string().max(128),
    isArchived: z.boolean().optional(),
    archivedAt: z.string().max(64).nullable().optional()
  })
  .strict();

const microStepSchema = z
  .object({
    id: z.string().min(1).max(128),
    title: z.string().min(1).max(300),
    isCompleted: z.boolean(),
    completedAt: z.string().max(64).optional(),
    completedBy: z.string().max(128).optional()
  })
  .strict();

const consultedSupplierEntrySchema = z
  .object({
    id: z.string().min(1).max(128),
    name: z.string().max(200),
    contact: z.string().max(200).default(''),
    status: z.enum(['Consulté', 'A répondu', 'Décliné']).default('Consulté')
  })
  .strict();

export const operationalUnitFormDataSchema = z
  .object({
    // Catégorie A — Demande
    daNumber: z.string().max(120).optional(),
    requesterSiteId: z.string().max(128).optional(),
    costCenter: z.string().max(120).optional(),
    needOrigin: z.enum(['Stock courant', 'Nouveau projet', 'Panne / Arrêt ligne', 'CAPEX']).optional(),
    urgencyLevel: z.enum(['Standard', 'Prioritaire', 'Critique (Fast-Track)']).optional(),
    specifications: z.string().max(5000).optional(),
    requestedQty: z.number().min(0).max(1_000_000_000).optional(),
    requestedUnit: z.enum(['Unité', 'Tonne', 'KG', 'Litre', 'Palette', 'Lot']).optional(),
    estimatedBudgetHT: z.number().min(0).optional(),
    currency: z.enum(['DZD', 'EUR', 'USD']).optional(),
    desiredNeedDate: z.string().max(64).optional(),
    stockVerified: z.boolean().optional(),
    availableStockQty: z.number().min(0).optional(),
    urgencyJustification: z.string().max(3000).optional(),

    // Catégorie B — Approbation
    approvalDecision: z.enum(['Approuvé', 'Approuvé sous réserve', 'Rejeté', 'À clarifier']).optional(),
    validatorRole: z.string().max(150).optional(),
    approvedBudgetHT: z.number().min(0).optional(),
    waiverThreeQuotes: z.boolean().optional(),
    decisionReason: z.string().max(3000).optional(),
    signedAt: z.string().max(64).optional(),

    // Catégorie C — Sourcing
    consultationType: z
      .enum(['Consultation restreinte (3 devis)', "Appel d'offres ouvert", 'Gré à gré'])
      .optional(),
    rfqSentDate: z.string().max(64).optional(),
    offerDeadlineDate: z.string().max(64).optional(),
    consultedSuppliers: z.array(consultedSupplierEntrySchema).max(50).optional(),
    siteVisitDone: z.boolean().optional(),
    siteVisitDate: z.string().max(64).optional(),
    offersReceivedCount: z.number().int().min(0).max(200).optional(),

    // Catégorie D — Décision
    selectedSupplierId: z.string().max(128).optional(),
    selectedSupplierName: z.string().max(200).optional(),
    supplierCountry: z.string().max(120).optional(),
    selectedAmountHT: z.number().min(0).optional(),
    offersAverageHT: z.number().min(0).optional(),
    computedSaving: z.number().optional(),
    promisedDeliveryDays: z.number().min(0).max(3650).optional(),
    negotiatedPaymentTerms: z
      .enum(['Virement 30j', 'Chèque', 'Comptant', 'LC à vue', 'LC différée', 'RemDoc'])
      .optional(),
    warrantyMonths: z.number().min(0).max(600).optional(),
    technicalScore: z.number().min(0).max(100).optional(),
    financialScore: z.number().min(0).max(100).optional(),
    isLowestBidder: z.boolean().optional(),
    choiceJustification: z.string().max(3000).optional(),

    // Catégorie E — Contractualisation
    contractDocType: z
      .enum(['Bon de Commande (BC)', 'Contrat / Marché', 'Contrat-Cadre', 'ODS'])
      .optional(),
    poOrContractNumber: z.string().max(120).optional(),
    issueDate: z.string().max(64).optional(),
    expectedDeliveryDate: z.string().max(64).optional(),
    committedAmountHT: z.number().min(0).optional(),
    fiscalIdsVerified: z.boolean().optional(),
    retentionGuaranteePct: z.number().min(0).max(100).optional(),
    delayPenalties: z.string().max(500).optional(),
    supplierAckReceived: z.boolean().optional(),
    supplierAckDate: z.string().max(64).optional(),

    // Catégorie F — Conformité
    hsCode: z.string().max(64).optional(),
    incoterm: z.enum(VALID_INCOTERMS).optional(),
    goodsOriginCountry: z.string().max(120).optional(),
    preAuthRequired: z.boolean().optional(),
    preAuthAuthority: z.string().max(200).optional(),
    licenseNumber: z.string().max(120).optional(),
    kycStatus: z.enum(['Favorable', 'Sous réserve', 'Défavorable']).optional(),
    legalExpiryDate: z.string().max(64).optional(),

    // Catégorie G — Logistique
    deliverySiteId: z.string().max(128).optional(),
    transportMode: z.enum(['Route (Local)', 'Maritime (Conteneur)', 'Aérien', 'Express (DHL/FedEx)']).optional(),
    carrierOrForwarder: z.string().max(200).optional(),
    blNumber: z.string().max(120).optional(),
    brNumber: z.string().max(120).optional(),
    blOrAwbNumber: z.string().max(120).optional(),
    containerAndSeal: z.string().max(200).optional(),
    loadingPort: z.string().max(150).optional(),
    arrivalPort: z.string().max(150).optional(),
    etaDate: z.string().max(64).optional(),
    actualReceptionDate: z.string().max(64).optional(),
    d10Number: z.string().max(120).optional(),
    baeDate: z.string().max(64).optional(),
    physicalConformity: z.enum(['Conforme', 'Avec réserves', 'Non conforme (Quarantaine)']).optional(),
    reservesDetail: z.string().max(3000).optional(),

    // Catégorie H — Finance
    domiciliationBank: z.string().max(150).optional(),
    domiciliationNumber: z.string().max(120).optional(),
    domiciliationDate: z.string().max(64).optional(),
    settlementMode: z.enum(['Virement', 'Chèque', 'Caisse', 'LC', 'RemDoc', 'Transfert libre']).optional(),
    lcRemdocSwiftRef: z.string().max(120).optional(),
    finalInvoiceNumber: z.string().max(120).optional(),
    invoiceDate: z.string().max(64).optional(),
    amountHT: z.number().min(0).optional(),
    tvaAmount: z.number().min(0).optional(),
    stampDutyAmount: z.number().min(0).optional(),
    amountTTC: z.number().min(0).optional(),
    withholdingTaxAmount: z.number().min(0).optional(),
    retentionGuaranteeAmount: z.number().min(0).optional(),
    netPayableAmount: z.number().optional(),
    threeWayMatchValidated: z.boolean().optional(),
    paymentExecutionDate: z.string().max(64).optional(),

    // Catégorie I — Clôture
    fobValue: z.number().min(0).optional(),
    freightCost: z.number().min(0).optional(),
    insuranceCost: z.number().min(0).optional(),
    customsDutiesDZD: z.number().min(0).optional(),
    transitFeesDZD: z.number().min(0).optional(),
    localTransportDZD: z.number().min(0).optional(),
    totalLandedCostDZD: z.number().min(0).optional(),
    appliedFxRate: z.number().min(0).optional(),
    bankClearanceDepositDate: z.string().max(64).optional(),
    erpAssetQrCode: z.string().max(120).optional(),
    creditNoteAmount: z.number().min(0).optional(),
    supplierQualityRating: z.number().min(1).max(5).optional(),
    finalClosedAt: z.string().max(64).optional()
  })
  .strict();

const workflowStepSchema = z
  .object({
    id: z.string().min(1).max(128),
    templateCode: z.string().max(64).optional(),
    title: z.string().min(1).max(300),
    description: z.string().max(2000).optional(),
    category: z.string().max(120).optional(),
    serviceRole: z.string().max(150).optional(),
    type: z.enum(VALID_OPERATIONAL_UNITS),
    customType: z.string().max(150).optional(),
    assigneeId: z.string().max(128).optional(),
    validatorId: z.string().max(128).optional(),
    delegateId: z.string().max(128).optional(),
    observerIds: z.array(z.string().max(128)).max(50).optional(),
    role: z.enum(VALID_ROLES).optional(),
    raciRole: z.enum(['Responsible', 'Accountable', 'Consulted', 'Informed']).optional(),
    status: z.enum(VALID_STEP_STATUSES),
    isValidationRequired: z.boolean(),
    isMandatory: z.boolean().optional(),
    isCritical: z.boolean().optional(),
    requireNote: z.boolean().optional(),
    requirePhoto: z.boolean().optional(),
    dueDate: z.string().max(64).optional(),
    startDate: z.string().max(64).optional(),
    completedAt: z.string().max(64).optional(),
    slaHours: z.number().min(0).max(100_000).optional(),
    slaPausedAt: z.string().max(64).optional(),
    slaPausedTotalMs: z.number().min(0).max(10_000_000_000).optional(),
    waitingThirdParty: z.enum(VALID_WAITING_THIRD_PARTIES).optional(),
    timeSpentMinutes: z.number().min(0).max(1_000_000).optional(),
    comparisonMatrixId: z.string().max(128).optional(),
    blockingReason: z
      .enum([
        'Attente Validation',
        'Devis Manquant',
        'Fournisseur Indisponible',
        'Budget Insuffisant',
        'Problème Technique',
        'Rupture Stock',
        'Force Majeure'
      ])
      .optional(),
    blockingComment: z.string().max(2000).optional(),
    microSteps: z.array(microStepSchema).max(100),
    stepData: operationalUnitFormDataSchema.optional(),
    order: z.number().int().min(0).max(1000),
    parentId: z.string().max(128).optional()
  })
  .strict();

const workflowBlockSchema = z
  .object({
    id: z.string().min(1).max(128),
    title: z.string().min(1).max(300),
    type: z.enum(VALID_OPERATIONAL_UNITS),
    customType: z.string().max(150).optional(),
    status: z.enum(['Locked', 'Active', 'Partial', 'Completed', 'Blocked']),
    order: z.number().int().min(0).max(1000),
    tasks: z.array(workflowStepSchema).max(100),
    slaHours: z.number().min(0).max(100_000).optional(),
    completedAt: z.string().max(64).optional(),
    startedAt: z.string().max(64).optional()
  })
  .strict();

const commentSchema = z
  .object({
    id: z.string().min(1).max(128),
    taskId: z.string().min(1).max(128),
    userId: z.string().min(1).max(128),
    content: z.string().min(1).max(5000),
    createdAt: z.string().max(64),
    stepId: z.string().max(128).optional()
  })
  .strict();

const auditLogEntrySchema = z
  .object({
    id: z.string().min(1).max(128),
    timestamp: z.string().max(64),
    userId: z.string().min(1).max(128),
    userName: z.string().min(1).max(150),
    action: z.string().min(1).max(100),
    details: z.string().max(2000),
    oldValue: z.string().max(500).optional(),
    newValue: z.string().max(500).optional()
  })
  .strict();

const attachmentSchema = z
  .object({
    id: z.string().min(1).max(128),
    name: z.string().min(1).max(256),
    originalName: z.string().max(256).optional(),
    url: z.string().max(MAX_IMAGE_DATA_URL_LENGTH),
    type: z.string().max(120),
    uploadedBy: z.string().max(150),
    uploadedAt: z.string().max(64),
    size: z.number().min(0),
    stepId: z.string().max(128).optional(),
    docType: z.string().max(64).optional()
  })
  .strict();

const objectiveWaiverSchema = z
  .object({
    enabled: z.boolean(),
    reason: z.string().max(300),
    justification: z.string().max(2000).optional(),
    approvedBy: z.string().max(150).optional(),
    approvedAt: z.string().max(64).optional()
  })
  .strict();

const comexDocChecklistItemSchema = z
  .object({
    docCode: z.string().min(1).max(40),
    attachmentId: z.string().max(128).optional(),
    reference: z.string().max(120).optional(),
    receivedAt: z.string().max(64).optional(),
    status: z.enum(['Manquant', 'Reçu', 'Validé'])
  })
  .strict();

const comexDataSchema = z
  .object({
    incoterm: z.enum(VALID_INCOTERMS).optional(),
    hsCode: z.string().max(64).optional(),
    paymentMode: z.enum(['LC', 'RemDoc', 'Transfert libre', 'Virement Export']).optional(),
    bankName: z.string().max(150).optional(),
    domiciliationNumber: z.string().max(120).optional(),
    domiciliationDate: z.string().max(64).optional(),
    blOrAwbNumber: z.string().max(120).optional(),
    forwarderName: z.string().max(150).optional(),
    portName: z.string().max(150).optional(),
    etaDate: z.string().max(64).optional(),
    portArrivalDate: z.string().max(64).optional(),
    freePortDays: z.number().int().min(0).max(120).optional(),
    dailyDemurrageDZD: z.number().min(0).optional(),
    reExportDeadline: z.string().max(64).optional(),
    customsCautionNumber: z.string().max(120).optional(),
    customsCautionAmountDZD: z.number().min(0).optional(),
    d10Number: z.string().max(120).optional(),
    bankClearanceStatus: z.enum(['Non démarré', 'D10 déposé', 'Apuré']).optional(),
    bankClearanceDate: z.string().max(64).optional(),
    landedCost: z
      .object({
        fobAmount: z.number().min(0).optional(),
        currency: z.enum(['EUR', 'USD', 'DZD']).optional(),
        fxRate: z.number().min(0).optional(),
        freightAmount: z.number().min(0).optional(),
        insuranceAmount: z.number().min(0).optional(),
        customsDutyPct: z.number().min(0).max(200).optional(),
        transitFeesDZD: z.number().min(0).optional(),
        otherCostsDZD: z.number().min(0).optional(),
        unitQuantity: z.number().min(0).optional()
      })
      .strict()
      .optional(),
    docChecklist: z.array(comexDocChecklistItemSchema).max(40).optional()
  })
  .strict();

const partialReceptionSchema = z
  .object({
    id: z.string().min(1).max(128),
    blNumber: z.string().min(1).max(120),
    brNumber: z.string().max(120).optional(),
    date: z.string().max(64),
    orderedQty: z.number().min(0),
    receivedQty: z.number().min(0),
    status: z.enum(['Conforme', 'Réserves', 'Refusé']),
    notes: z.string().max(1000).optional(),
    recordedBy: z.string().max(150)
  })
  .strict();

const threeWayMatchSchema = z
  .object({
    poNumber: z.string().max(120).optional(),
    poAmount: z.number().min(0).optional(),
    brNumber: z.string().max(120).optional(),
    brQty: z.number().min(0).optional(),
    invoiceNumber: z.string().max(120).optional(),
    invoiceAmount: z.number().min(0).optional(),
    invoiceDate: z.string().max(64).optional(),
    status: z.enum(['En attente', 'Conforme', 'Écart détecté', 'Bloqué litige']),
    verifiedBy: z.string().max(150).optional(),
    verifiedAt: z.string().max(64).optional(),
    notes: z.string().max(2000).optional()
  })
  .strict();

const retentionGuaranteeSchema = z
  .object({
    enabled: z.boolean(),
    pct: z.number().min(0).max(100),
    retainedAmountDZD: z.number().min(0),
    provisionalPvDate: z.string().max(64).optional(),
    releaseDueDate: z.string().max(64).optional(),
    releasedAt: z.string().max(64).optional(),
    status: z.enum(['Active', 'À libérer', 'Libérée'])
  })
  .strict();

const objectiveErpSyncSchema = z
  .object({
    externalPoNumber: z.string().max(120).optional(),
    externalBrNumber: z.string().max(120).optional(),
    externalInvoiceStatus: z.string().max(120).optional(),
    lastSyncedAt: z.string().max(64).optional()
  })
  .strict();

export const recurrenceSchema = z
  .object({
    frequency: z.enum(['Quotidien', 'Hebdomadaire', 'Mensuel', 'Annuel']),
    interval: z.number().int().min(1).max(365),
    dayOfMonth: z.number().int().min(1).max(31).optional(),
    dayOfWeek: z.number().int().min(0).max(6).optional(),
    monthOfYear: z.number().int().min(1).max(12).optional(),
    nextGenerationDate: z.string().max(64),
    lastGeneratedDate: z.string().max(64).optional(),
    endDate: z.string().max(64).optional(),
    maxOccurrences: z.number().int().min(1).max(1000).optional(),
    generatedCount: z.number().int().min(0).max(100_000).optional(),
    appendPeriodToTitle: z.boolean().optional(),
    durationDays: z.number().int().min(1).max(3650).optional(),
    isActive: z.boolean()
  })
  .strict();

export const duplicateTaskOptionsSchema = z
  .object({
    title: z.string().trim().min(1).max(300).optional(),
    startDate: z.string().max(64).optional(),
    dueDate: z.string().max(64).optional(),
    siteId: z.string().min(1).max(128).optional(),
    assigneeId: z.string().min(1).max(128).optional(),
    managerId: z.string().max(128).optional(),
    priority: z.enum(VALID_PRIORITIES).optional(),
    includeWorkflow: z.boolean().optional(),
    includeFinancials: z.boolean().optional(),
    includeTags: z.boolean().optional(),
    includeCustomFields: z.boolean().optional()
  })
  .strict();

export const recurrenceUpdateSchema = z
  .object({
    recurrence: recurrenceSchema.nullable()
  })
  .strict();

export const taskSchema = z
  .object({
    id: z.string().min(1).max(128),
    title: z.string().trim().min(1, 'Titre requis').max(300),
    description: z.string().max(10_000).default(''),
    siteId: z.string().min(1, 'Site requis').max(128),
    department: z.string().max(120).default(''),
    assigneeId: z.string().min(1, 'Assigné requis').max(128),
    managerId: z.string().max(128).default(''),
    priority: z.enum(VALID_PRIORITIES).default('Normale'),
    status: z.enum(VALID_STATUSES),
    type: z.enum(VALID_TYPES).default('Achat Standard'),
    customType: z.string().max(150).optional(),
    healthStatus: z.enum(['Stable', 'Attention', 'Critique']).default('Stable'),
    riskScore: z.number().min(0).max(100).default(0),
    riskLevel: z.enum(['Faible', 'Modéré', 'Élevé', 'Critique']).default('Faible'),
    complexityScore: z.enum(['Simple', 'Moyen', 'Complexe', 'Critique']).default('Simple'),
    totalSlaHours: z.number().min(0).max(100_000).optional(),
    totalTimeSpentMinutes: z.number().min(0).max(10_000_000).optional(),
    startDate: z.string().max(64).default(''),
    dueDate: z.string().max(64).default(''),
    createdAt: z.string().max(64).default(''),
    completedAt: z.string().max(64).optional(),
    workflowTemplateId: z.string().max(128).optional(),
    templateCode: z.string().max(64).optional(),
    validatorId: z.string().max(128).optional(),
    delegateId: z.string().max(128).optional(),
    observerIds: z.array(z.string().max(128)).max(50).optional(),
    supplierRating: z.number().min(1).max(5).optional(),
    blocks: z.array(workflowBlockSchema).max(50).default([]),
    workflow: z.array(workflowStepSchema).max(200).default([]),
    supplierId: z.string().max(128).optional(),
    supplierName: z.string().max(200).optional(),
    quoteNumber: z.string().max(100).optional(),
    initialEstimateAmount: z.number().min(0).optional(),
    quoteAmount: z.number().min(0).optional(),
    currency: z.string().max(16).optional(),
    internalReference: z.string().max(120).optional(),
    frameworkContractId: z.string().max(128).optional(),
    budgetCategory: z.enum(['OPEX', 'CAPEX']).optional(),
    parentObjectiveId: z.string().max(128).optional(),
    paymentBlocked: z.boolean().optional(),
    waiver: objectiveWaiverSchema.optional(),
    comexData: comexDataSchema.optional(),
    receptions: z.array(partialReceptionSchema).max(100).optional(),
    threeWayMatch: threeWayMatchSchema.optional(),
    retentionGuarantee: retentionGuaranteeSchema.optional(),
    erpSync: objectiveErpSyncSchema.optional(),
    tags: z.array(z.string().max(64)).max(50).optional(),
    initialComment: z.string().max(5000).optional(),
    customFields: z.record(z.string().max(100), z.string().max(1000)).default({}),
    comments: z.array(commentSchema).max(500).default([]),
    auditLog: z.array(auditLogEntrySchema).max(1000).default([]),
    attachments: z.array(attachmentSchema).max(100).default([]),
    dependencies: z.array(z.string().max(128)).max(100).default([]),
    recurrenceSourceId: z.string().max(128).optional(),
    recurrence: recurrenceSchema.optional()
  })
  .strict();

const workflowTemplateStepSchema = z
  .object({
    id: z.string().min(1).max(128),
    title: z.string().min(1).max(300),
    description: z.string().max(2000).optional(),
    category: z.string().max(120).optional(),
    serviceRole: z.string().max(150).optional(),
    type: z.enum(VALID_OPERATIONAL_UNITS),
    customType: z.string().max(150).optional(),
    role: z.enum(VALID_ROLES).optional(),
    raciRole: z.enum(['Responsible', 'Accountable', 'Consulted', 'Informed']).optional(),
    isValidationRequired: z.boolean(),
    isMandatory: z.boolean().optional(),
    isCritical: z.boolean().optional(),
    requireNote: z.boolean().optional(),
    requirePhoto: z.boolean().optional(),
    slaHours: z.number().min(0).max(100_000).optional(),
    order: z.number().int().min(0).max(1000),
    microSteps: z.array(z.string().max(300)).max(100).optional(),
    conditions: z
      .array(
        z
          .object({
            field: z.string().max(100),
            operator: z.enum(['gt', 'lt', 'eq']),
            value: z.union([z.string().max(200), z.number(), z.boolean()])
          })
          .strict()
      )
      .max(50)
      .optional()
  })
  .strict();

export const workflowTemplateSchema = z
  .object({
    id: z.string().min(1).max(128),
    code: z.string().max(64).optional(),
    scope: z.enum(VALID_WORKFLOW_SCOPES).optional(),
    name: z.string().trim().min(1).max(200),
    description: z.string().max(2000).default(''),
    type: z.enum(VALID_TYPES),
    steps: z.array(workflowTemplateStepSchema).max(100),
    complexity: z.enum(['Simple', 'Moyen', 'Complexe']).optional(),
    estimatedTotalSlaHours: z.number().min(0).max(100_000).optional(),
    version: z.number().optional(),
    updatedAt: z.string().max(64).optional(),
    rules: z
      .array(
        z
          .object({
            condition: z.string().max(500),
            action: z.string().max(500),
            value: z.union([z.string().max(200), z.number(), z.boolean()]).optional()
          })
          .strict()
      )
      .max(50)
      .optional()
  })
  .strict();

export const taskConfigurationSchema = z
  .object({
    id: z.string().min(1).max(128),
    title: z.string().trim().min(1).max(300),
    category: z.string().trim().min(1).max(150),
    type: z.enum(VALID_OPERATIONAL_UNITS),
    customType: z.string().max(150).optional(),
    defaultSlaHours: z.number().min(0).max(100_000),
    requireNote: z.boolean().optional(),
    requirePhoto: z.boolean().optional(),
    defaultMicroSteps: z.array(z.string().max(300)).max(100).default([]),
    isArchived: z.boolean().optional(),
    legacy: z.boolean().optional()
  })
  .strict();

export const comparisonMatrixSchema = z
  .object({
    id: z.string().min(1).max(128),
    taskId: z.string().max(128).optional(),
    title: z.string().trim().min(1).max(300),
    productName: z.string().max(200).optional(),
    criteria: z
      .array(
        z
          .object({
            id: z.string().min(1).max(128),
            label: z.string().min(1).max(200),
            weight: z.number().min(0).max(100),
            type: z.enum(['numeric', 'boolean', 'text']),
            unit: z.string().max(32).optional(),
            betterDirection: z.enum(['higher', 'lower']).optional()
          })
          .strict()
      )
      .max(50),
    options: z
      .array(
        z
          .object({
            id: z.string().min(1).max(128),
            name: z.string().min(1).max(200),
            values: z.record(z.string().max(128), z.union([z.string().max(500), z.number(), z.boolean()])),
            score: z.number(),
            pros: z.array(z.string().max(500)).max(50),
            cons: z.array(z.string().max(500)).max(50)
          })
          .strict()
      )
      .max(50),
    recommendation: z.string().max(5000).optional(),
    createdAt: z.string().max(64),
    updatedAt: z.string().max(64)
  })
  .strict();

export const notificationUpdateSchema = z
  .object({
    isRead: z.boolean()
  })
  .strict();

export const companyInfoSchema = z
  .object({
    id: z.literal('company_info').optional(),
    name: z.string().trim().min(1).max(150),
    sector: z.string().max(500),
    logo: safeAvatarUrl.nullable()
  })
  .strict();

export const globalRulesSchema = z
  .object({
    id: z.literal('global_rules').optional(),
    validationThresholdDZD: z.number().min(0),
    slaMatrix: z.partialRecord(z.enum(VALID_OPERATIONAL_UNITS), z.number().min(0).max(100_000)),
    urgentModeSlaHours: z.number().min(0).max(10_000),
    defaultCurrency: z.enum(['DZD', 'EUR', 'USD']).optional(),
    departments: z.array(z.string().trim().min(1).max(80)).max(50).optional(),
    undoDurationSec: z.number().min(3).max(15).optional(),
    slaHealthyThresholdPct: z.number().min(10).max(100).optional(),
    riskWarningThreshold: z.number().min(5).max(95).optional(),
    riskCriticalThreshold: z.number().min(10).max(100).optional(),
    workdayStartHour: z.number().int().min(0).max(22).optional(),
    workdayEndHour: z.number().int().min(1).max(23).optional(),
    autoEscalateOverdue: z.boolean().optional(),
    requireBlockingComment: z.boolean().optional()
  })
  .strict();

export const reportConfigSchema = z
  .object({
    id: z.literal('report_config').optional(),
    primaryColor: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
    secondaryColor: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
    fontFamily: z.enum(['helvetica', 'times', 'courier']),
    showHeader: z.boolean(),
    showFooter: z.boolean(),
    footerText: z.string().max(300),
    openMode: z.enum(['new_tab', 'download']).optional(),
    pageSize: z.enum(['a4', 'letter']).optional(),
    orientation: z.enum(['portrait', 'landscape']).optional(),
    comexOrientation: z.enum(['landscape', 'portrait']).optional(),
    includeProcurementDetails: z.boolean().optional(),
    includeRiskAnalysis: z.boolean().optional(),
    includeWorkflowTable: z.boolean().optional(),
    includeAuditTrail: z.boolean().optional(),
    includeAttachments: z.boolean().optional(),
    includeFinancials: z.boolean().optional()
  })
  .strict();

export const analysisSettingsSchema = z
  .object({
    id: z.literal('analysis_settings').optional(),
    defaultCriteria: z
      .array(
        z
          .object({
            id: z.string().min(1).max(128),
            label: z.string().min(1).max(200),
            weight: z.number().min(0).max(100),
            type: z.enum(['numeric', 'boolean', 'text']),
            unit: z.string().max(32).optional(),
            betterDirection: z.enum(['higher', 'lower']).optional()
          })
          .strict()
      )
      .max(50),
    defaultCompareWindow: z.enum(['7d', '30d', '90d']).optional(),
    autoRecommendThreshold: z.number().min(10).max(100).optional()
  })
  .strict();

export const dashboardWidgetOrderSchema = z
  .object({
    id: z.literal('dashboard_widget_order').optional(),
    order: z.array(z.string().max(64)).max(20)
  })
  .strict();

export const inputGovernanceSchema = z
  .object({
    id: z.literal('input_governance').optional(),
    enabled: z.boolean(),
    titleCaseMode: z.enum(['sentence', 'title']),
    titleMinLength: z.number().int().min(1).max(50),
    titleMaxLength: z.number().int().min(20).max(300),
    stripTrailingPeriodOnTitle: z.boolean(),
    filterSpecialCharsOnTitle: z.boolean(),
    titleAllowedPunctuation: z.string().max(40),
    descriptionRequired: z.boolean(),
    descriptionMinLength: z.number().int().min(0).max(200),
    descriptionMaxLength: z.number().int().min(200).max(10_000),
    capitalizeAfterSentenceEnd: z.boolean(),
    normalizeFrenchPunctuation: z.boolean(),
    preserveAcronyms: z.boolean(),
    antiScreamCaseEnabled: z.boolean(),
    antiScreamCaseThresholdPct: z.number().int().min(50).max(100),
    antiScreamCaseMinLetters: z.number().int().min(3).max(20),
    duplicateDetectionEnabled: z.boolean(),
    duplicateSimilarityThresholdPct: z.number().int().min(40).max(100)
  })
  .strict()
  .refine((cfg) => cfg.titleMinLength < cfg.titleMaxLength, {
    message: 'La longueur minimale du titre doit être strictement inférieure à la longueur maximale.'
  })
  .refine((cfg) => cfg.descriptionMinLength < cfg.descriptionMaxLength, {
    message: 'La longueur minimale de la description doit être strictement inférieure à la longueur maximale.'
  });

const rolePermissionsSchema = z
  .object({
    'tasks.view': z.boolean(),
    'tasks.create': z.boolean(),
    'tasks.edit': z.boolean(),
    'tasks.delete': z.boolean(),
    'tasks.delegate': z.boolean(),
    'tasks.assign': z.boolean(),
    'tasks.close': z.boolean(),
    'workflows.view': z.boolean(),
    'workflows.validate': z.boolean(),
    'workflows.comment': z.boolean(),
    'workflows.edit': z.boolean(),
    'modules.dashboard': z.boolean(),
    'modules.kanban': z.boolean(),
    'modules.tasks': z.boolean(),
    'modules.calendar': z.boolean(),
    'modules.analysis': z.boolean(),
    'modules.workflows': z.boolean(),
    'modules.workflow_settings': z.boolean().optional(),
    'modules.reports': z.boolean(),
    'modules.admin': z.boolean(),
    'workflow_settings.view': z.boolean().optional(),
    'workflow_settings.create': z.boolean().optional(),
    'workflow_settings.edit': z.boolean().optional(),
    'workflow_settings.delete': z.boolean().optional()
  })
  .strict();

export const rbacPolicyUpdateSchema = z
  .object({
    permissions: z
      .object({
        Admin: rolePermissionsSchema,
        'Responsable Global': rolePermissionsSchema,
        'Responsable Local': rolePermissionsSchema,
        Collaborateur: rolePermissionsSchema
      })
      .strict(),
    scopes: z
      .object({
        Admin: z.enum(VALID_SCOPES),
        'Responsable Global': z.enum(VALID_SCOPES),
        'Responsable Local': z.enum(VALID_SCOPES),
        Collaborateur: z.enum(VALID_SCOPES)
      })
      .strict()
  })
  .strict();

export const SETTINGS_SCHEMAS: Record<string, z.ZodTypeAny> = {
  company_info: companyInfoSchema,
  global_rules: globalRulesSchema,
  report_config: reportConfigSchema,
  analysis_settings: analysisSettingsSchema,
  dashboard_widget_order: dashboardWidgetOrderSchema,
  input_governance: inputGovernanceSchema,
  business_rules_config: businessRulesConfigSchema,
  supplier_governance_config: supplierGovernanceConfigSchema,
  comex_config: comexConfigSchema,
  budget_match_config: budgetMatchConfigSchema
};
