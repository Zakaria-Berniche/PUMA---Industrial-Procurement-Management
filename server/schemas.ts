import { z } from 'zod';
import { VALID_PERMISSION_ACTIONS, VALID_ROLES, VALID_SCOPES } from './rbac.js';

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
  'Administratif',
  'Logistique',
  'Contrôle',
  'Autre'
] as const;

export const VALID_SITE_TYPES = ['Usine', 'Showroom', 'Dépôt', 'Carrière'] as const;

const safeAvatarUrl = z
  .string()
  .max(60_000)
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

const workflowStepSchema = z
  .object({
    id: z.string().min(1).max(128),
    title: z.string().min(1).max(300),
    description: z.string().max(2000).optional(),
    category: z.string().max(120).optional(),
    serviceRole: z.string().max(150).optional(),
    type: z.enum(VALID_OPERATIONAL_UNITS),
    customType: z.string().max(150).optional(),
    assigneeId: z.string().max(128).optional(),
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
    url: z.string().max(50_000),
    type: z.string().max(120),
    uploadedBy: z.string().max(150),
    uploadedAt: z.string().max(64),
    size: z.number().min(0),
    stepId: z.string().max(128).optional()
  })
  .strict();

const recurrenceSchema = z
  .object({
    frequency: z.enum(['Quotidien', 'Hebdomadaire', 'Mensuel', 'Annuel']),
    interval: z.number().int().min(1).max(365),
    nextGenerationDate: z.string().max(64),
    lastGeneratedDate: z.string().max(64).optional(),
    isActive: z.boolean()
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
    blocks: z.array(workflowBlockSchema).max(50).default([]),
    workflow: z.array(workflowStepSchema).max(200).default([]),
    supplierName: z.string().max(200).optional(),
    quoteNumber: z.string().max(100).optional(),
    quoteAmount: z.number().min(0).optional(),
    currency: z.string().max(16).optional(),
    internalReference: z.string().max(120).optional(),
    tags: z.array(z.string().max(64)).max(50).optional(),
    initialComment: z.string().max(5000).optional(),
    customFields: z.record(z.string().max(100), z.string().max(1000)).default({}),
    comments: z.array(commentSchema).max(500).default([]),
    auditLog: z.array(auditLogEntrySchema).max(1000).default([]),
    attachments: z.array(attachmentSchema).max(100).default([]),
    dependencies: z.array(z.string().max(128)).max(100).default([]),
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
    defaultMicroSteps: z.array(z.string().max(300)).max(100).default([])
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
    slaMatrix: z.record(z.enum(VALID_OPERATIONAL_UNITS), z.number().min(0).max(100_000)),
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
    'modules.reports': z.boolean(),
    'modules.admin': z.boolean()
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
  dashboard_widget_order: dashboardWidgetOrderSchema
};
