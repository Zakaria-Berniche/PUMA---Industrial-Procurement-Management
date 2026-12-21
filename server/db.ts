import Database from 'better-sqlite3';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import path from 'path';
import { runMigrations } from './migrations.js';
import { createDefaultRbacPolicy, type PermissionAction, type Role, type SafeUser, VALID_PERMISSION_ACTIONS, VALID_ROLES } from './rbac.js';

export interface UserDbRow {
  id: string;
  name: string | null;
  email: string;
  role: string;
  siteId: string | null;
  department: string | null;
  isActive: number;
  isLocal: number;
  mustChangePassword?: number;
  passwordHash: string | null;
  objectGuid: string | null;
  data: string;
}

const VALID_PERM_SET = new Set<string>(VALID_PERMISSION_ACTIONS);

/**
 * Strips any secret or password field from a user object before storing in JSON or returning via API/SSE.
 * Guarantees C3 (no plaintext password in JSON) and C15 (no personal SMTP credentials).
 */
export function stripForbiddenUserFields<T extends Record<string, unknown>>(obj: T): Record<string, unknown> {
  const clean: Record<string, unknown> = { ...obj };
  delete clean.password;
  delete clean.password_hash;
  delete clean.passwordHash;
  delete clean.smtpSettings;
  if (Array.isArray(clean.allowedModules)) {
    clean.allowedModules = (clean.allowedModules as unknown[]).filter(
      (m): m is PermissionAction => typeof m === 'string' && VALID_PERM_SET.has(m)
    );
  }
  return clean;
}

/**
 * Converts a raw SQLite users row into a safe API/SSE representation without any secret fields.
 */
export function sanitizeUserRow(row: UserDbRow): SafeUser {
  let parsed: Record<string, unknown> = {};
  try {
    parsed = JSON.parse(row.data) as Record<string, unknown>;
  } catch {
    parsed = {};
  }
  const clean = stripForbiddenUserFields(parsed);
  const role: Role = (VALID_ROLES as readonly string[]).includes(row.role)
    ? (row.role as Role)
    : 'Collaborateur';

  const allowedModules = Array.isArray(clean.allowedModules)
    ? (clean.allowedModules as PermissionAction[]).filter((m) => m !== 'modules.admin' || role === 'Admin')
    : undefined;

  return {
    id: row.id,
    name: row.name || (typeof clean.name === 'string' ? clean.name : ''),
    email: row.email,
    role,
    siteId: row.siteId ?? (typeof clean.siteId === 'string' ? clean.siteId : undefined),
    siteIds: Array.isArray(clean.siteIds)
      ? (clean.siteIds as unknown[]).filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
      : undefined,
    department: row.department || (typeof clean.department === 'string' ? clean.department : ''),
    avatar: typeof clean.avatar === 'string' ? clean.avatar : undefined,
    phone: typeof clean.phone === 'string' ? clean.phone : undefined,
    position: typeof clean.position === 'string' ? clean.position : undefined,
    themePreference:
      clean.themePreference === 'light' || clean.themePreference === 'dark' || clean.themePreference === 'system'
        ? clean.themePreference
        : undefined,
    createdAt: typeof clean.createdAt === 'string' ? clean.createdAt : undefined,
    lastLogin: typeof clean.lastLogin === 'string' ? clean.lastLogin : undefined,
    isActive: row.isActive !== 0,
    isLocal: row.isLocal !== 0,
    mustChangePassword: row.isLocal !== 0 && row.mustChangePassword === 1,
    allowedModules,
    dashboardWidgetOrder: Array.isArray(clean.dashboardWidgetOrder)
      ? (clean.dashboardWidgetOrder as unknown[]).filter((w): w is string => typeof w === 'string')
      : undefined,
    notificationPreferences:
      clean.notificationPreferences && typeof clean.notificationPreferences === 'object'
        ? (clean.notificationPreferences as SafeUser['notificationPreferences'])
        : undefined
  };
}

/**
 * Minimal directory view of users for non-Admin users (no notification preferences or private profile metadata).
 */
export function toDirectoryUser(user: SafeUser) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    department: user.department,
    siteId: user.siteId,
    siteIds: user.siteIds,
    position: user.position,
    avatar: user.avatar,
    isActive: user.isActive
  };
}

function seedDefaults(db: Database.Database) {
  const configCount = (db.prepare('SELECT count(*) as count FROM task_configurations').get() as { count: number }).count;
  if (configCount === 0) {
    const defaults = [
      { id: 'tc_1_1', category: 'ANALYSE BESOIN', title: 'Vérifier demande interne', type: 'Analyse', defaultSlaHours: 8, defaultMicroSteps: [] },
      { id: 'tc_1_2', category: 'ANALYSE BESOIN', title: 'Identifier article / service demandé', type: 'Analyse', defaultSlaHours: 4, defaultMicroSteps: [] },
      { id: 'tc_1_3', category: 'ANALYSE BESOIN', title: 'Contrôler spécifications techniques', type: 'Analyse', defaultSlaHours: 12, defaultMicroSteps: [] },
      { id: 'tc_1_4', category: 'ANALYSE BESOIN', title: 'Vérifier quantité nécessaire', type: 'Analyse', defaultSlaHours: 4, defaultMicroSteps: [] },
      { id: 'tc_1_5', category: 'ANALYSE BESOIN', title: 'Vérifier stock existant', type: 'Analyse', defaultSlaHours: 4, defaultMicroSteps: [] },
      { id: 'tc_1_6', category: 'ANALYSE BESOIN', title: 'Analyser historique consommation', type: 'Analyse', defaultSlaHours: 8, defaultMicroSteps: [] },
      { id: 'tc_1_7', category: 'ANALYSE BESOIN', title: 'Valider urgence de la demande', type: 'Analyse', defaultSlaHours: 4, defaultMicroSteps: [] },
      { id: 'tc_1_8', category: 'ANALYSE BESOIN', title: 'Confirmer budget prévisionnel', type: 'Validation', defaultSlaHours: 12, defaultMicroSteps: [] },
      { id: 'tc_1_9', category: 'ANALYSE BESOIN', title: 'Reformuler besoin si incomplet', type: 'Analyse', defaultSlaHours: 8, defaultMicroSteps: [] },
      { id: 'tc_2_1', category: 'CONSULTATION FOURNISSEURS', title: 'Rechercher fournisseurs disponibles', type: 'Consultation', defaultSlaHours: 24, defaultMicroSteps: [] },
      { id: 'tc_2_2', category: 'CONSULTATION FOURNISSEURS', title: 'Sélectionner fournisseurs qualifiés', type: 'Consultation', defaultSlaHours: 8, defaultMicroSteps: [] },
      { id: 'tc_2_3', category: 'CONSULTATION FOURNISSEURS', title: 'Envoyer demande de devis', type: 'Consultation', defaultSlaHours: 4, defaultMicroSteps: [] },
      { id: 'tc_2_4', category: 'CONSULTATION FOURNISSEURS', title: 'Relancer fournisseurs', type: 'Consultation', defaultSlaHours: 24, defaultMicroSteps: [] },
      { id: 'tc_2_5', category: 'CONSULTATION FOURNISSEURS', title: 'Réceptionner devis', type: 'Consultation', defaultSlaHours: 4, defaultMicroSteps: [] },
      { id: 'tc_2_6', category: 'CONSULTATION FOURNISSEURS', title: 'Vérifier conformité devis', type: 'Consultation', defaultSlaHours: 8, defaultMicroSteps: [] },
      { id: 'tc_2_7', category: 'CONSULTATION FOURNISSEURS', title: 'Demander clarification technique', type: 'Consultation', defaultSlaHours: 12, defaultMicroSteps: [] },
      { id: 'tc_2_8', category: 'CONSULTATION FOURNISSEURS', title: 'Mettre à jour base fournisseurs', type: 'Administratif', defaultSlaHours: 4, defaultMicroSteps: [] },
      { id: 'tc_2_9', category: 'CONSULTATION FOURNISSEURS', title: 'Vérifier disponibilité produit', type: 'Consultation', defaultSlaHours: 4, defaultMicroSteps: [] },
      { id: 'tc_3_1', category: 'ANALYSE & COMPARAISON', title: 'Comparer prix fournisseurs', type: 'Analyse', defaultSlaHours: 8, defaultMicroSteps: [] },
      { id: 'tc_3_2', category: 'ANALYSE & COMPARAISON', title: 'Comparer délais de livraison', type: 'Analyse', defaultSlaHours: 4, defaultMicroSteps: [] },
      { id: 'tc_3_3', category: 'ANALYSE & COMPARAISON', title: 'Comparer conditions de paiement', type: 'Analyse', defaultSlaHours: 4, defaultMicroSteps: [] },
      { id: 'tc_3_4', category: 'ANALYSE & COMPARAISON', title: 'Analyser qualité produit', type: 'Analyse', defaultSlaHours: 12, defaultMicroSteps: [] },
      { id: 'tc_3_5', category: 'ANALYSE & COMPARAISON', title: 'Évaluer fiabilité fournisseur', type: 'Analyse', defaultSlaHours: 8, defaultMicroSteps: [] },
      { id: 'tc_3_6', category: 'ANALYSE & COMPARAISON', title: 'Calculer coût total (TCO)', type: 'Analyse', defaultSlaHours: 8, defaultMicroSteps: [] },
      { id: 'tc_3_7', category: 'ANALYSE & COMPARAISON', title: 'Préparer tableau comparatif', type: 'Analyse', defaultSlaHours: 12, defaultMicroSteps: [] },
      { id: 'tc_3_8', category: 'ANALYSE & COMPARAISON', title: 'Identifier meilleure offre', type: 'Analyse', defaultSlaHours: 4, defaultMicroSteps: [] },
      { id: 'tc_3_9', category: 'ANALYSE & COMPARAISON', title: 'Rédiger rapport de comparaison', type: 'Analyse', defaultSlaHours: 8, defaultMicroSteps: [] },
      { id: 'tc_4_1', category: 'NÉGOCIATION', title: 'Contacter fournisseur pour négociation', type: 'Négociation', defaultSlaHours: 8, defaultMicroSteps: [] },
      { id: 'tc_4_2', category: 'NÉGOCIATION', title: 'Demander réduction prix', type: 'Négociation', defaultSlaHours: 24, defaultMicroSteps: [] },
      { id: 'tc_4_3', category: 'NÉGOCIATION', title: 'Négocier délais livraison', type: 'Négociation', defaultSlaHours: 24, defaultMicroSteps: [] },
      { id: 'tc_4_4', category: 'NÉGOCIATION', title: 'Négocier conditions paiement', type: 'Négociation', defaultSlaHours: 24, defaultMicroSteps: [] },
      { id: 'tc_4_5', category: 'NÉGOCIATION', title: 'Valider remises obtenues', type: 'Négociation', defaultSlaHours: 12, defaultMicroSteps: [] },
      { id: 'tc_4_6', category: 'NÉGOCIATION', title: 'Ajuster quantités si nécessaire', type: 'Négociation', defaultSlaHours: 4, defaultMicroSteps: [] },
      { id: 'tc_4_7', category: 'NÉGOCIATION', title: 'Confirmer accord commercial', type: 'Négociation', defaultSlaHours: 4, defaultMicroSteps: [] },
      { id: 'tc_4_8', category: 'NÉGOCIATION', title: 'Formaliser accord par écrit', type: 'Négociation', defaultSlaHours: 8, defaultMicroSteps: [] },
      { id: 'tc_5_1', category: 'VALIDATION', title: 'Préparer dossier achat', type: 'Administratif', defaultSlaHours: 12, defaultMicroSteps: [] },
      { id: 'tc_5_2', category: 'VALIDATION', title: 'Vérifier conformité budget', type: 'Validation', defaultSlaHours: 4, defaultMicroSteps: [] },
      { id: 'tc_5_3', category: 'VALIDATION', title: 'Envoyer demande validation manager', type: 'Validation', defaultSlaHours: 4, defaultMicroSteps: [] },
      { id: 'tc_5_4', category: 'VALIDATION', title: 'Envoyer demande validation direction', type: 'Validation', defaultSlaHours: 4, defaultMicroSteps: [] },
      { id: 'tc_5_5', category: 'VALIDATION', title: 'Attendre approbation', type: 'Validation', defaultSlaHours: 72, defaultMicroSteps: [] },
      { id: 'tc_5_6', category: 'VALIDATION', title: 'Gérer refus ou modification', type: 'Analyse', defaultSlaHours: 24, defaultMicroSteps: [] },
      { id: 'tc_5_7', category: 'VALIDATION', title: 'Mettre à jour statut validation', type: 'Administratif', defaultSlaHours: 2, defaultMicroSteps: [] },
      { id: 'tc_5_8', category: 'VALIDATION', title: 'Archiver validation', type: 'Administratif', defaultSlaHours: 2, defaultMicroSteps: [] },
      { id: 'tc_6_1', category: 'COMMANDE', title: 'Créer bon de commande', type: 'Administratif', defaultSlaHours: 4, defaultMicroSteps: [] },
      { id: 'tc_6_2', category: 'COMMANDE', title: 'Vérifier données commande', type: 'Administratif', defaultSlaHours: 2, defaultMicroSteps: [] },
      { id: 'tc_6_3', category: 'COMMANDE', title: 'Envoyer bon de commande fournisseur', type: 'Administratif', defaultSlaHours: 2, defaultMicroSteps: [] },
      { id: 'tc_6_4', category: 'COMMANDE', title: 'Confirmer réception commande fournisseur', type: 'Administratif', defaultSlaHours: 24, defaultMicroSteps: [] },
      { id: 'tc_6_5', category: 'COMMANDE', title: 'Mettre à jour système ERP', type: 'Administratif', defaultSlaHours: 4, defaultMicroSteps: [] },
      { id: 'tc_6_6', category: 'COMMANDE', title: 'Vérifier délai confirmé', type: 'Administratif', defaultSlaHours: 24, defaultMicroSteps: [] },
      { id: 'tc_6_7', category: 'COMMANDE', title: 'Planifier livraison', type: 'Logistique', defaultSlaHours: 8, defaultMicroSteps: [] },
      { id: 'tc_7_1', category: 'SUIVI LIVRAISON', title: 'Suivre statut livraison', type: 'Logistique', defaultSlaHours: 24, defaultMicroSteps: [] },
      { id: 'tc_7_2', category: 'SUIVI LIVRAISON', title: 'Relancer fournisseur livraison', type: 'Logistique', defaultSlaHours: 24, defaultMicroSteps: [] },
      { id: 'tc_7_3', category: 'SUIVI LIVRAISON', title: 'Vérifier transport', type: 'Logistique', defaultSlaHours: 12, defaultMicroSteps: [] },
      { id: 'tc_7_4', category: 'SUIVI LIVRAISON', title: 'Confirmer date livraison', type: 'Logistique', defaultSlaHours: 4, defaultMicroSteps: [] },
      { id: 'tc_7_5', category: 'SUIVI LIVRAISON', title: 'Gérer retard livraison', type: 'Logistique', defaultSlaHours: 24, defaultMicroSteps: [] },
      { id: 'tc_7_6', category: 'SUIVI LIVRAISON', title: 'Informer responsable', type: 'Administratif', defaultSlaHours: 2, defaultMicroSteps: [] },
      { id: 'tc_7_7', category: 'SUIVI LIVRAISON', title: 'Mettre à jour planning', type: 'Administratif', defaultSlaHours: 4, defaultMicroSteps: [] },
      { id: 'tc_8_1', category: 'RÉCEPTION', title: 'Vérifier livraison reçue', type: 'Contrôle', defaultSlaHours: 4, defaultMicroSteps: [] },
      { id: 'tc_8_2', category: 'RÉCEPTION', title: 'Contrôler quantité livrée', type: 'Contrôle', defaultSlaHours: 4, defaultMicroSteps: [] },
      { id: 'tc_8_3', category: 'RÉCEPTION', title: 'Contrôler qualité produit', type: 'Contrôle', defaultSlaHours: 12, defaultMicroSteps: [] },
      { id: 'tc_8_4', category: 'RÉCEPTION', title: 'Comparer avec bon de commande', type: 'Contrôle', defaultSlaHours: 4, defaultMicroSteps: [] },
      { id: 'tc_8_5', category: 'RÉCEPTION', title: 'Signaler non-conformité', type: 'Contrôle', defaultSlaHours: 8, defaultMicroSteps: [] },
      { id: 'tc_8_6', category: 'RÉCEPTION', title: 'Valider réception', type: 'Contrôle', defaultSlaHours: 2, defaultMicroSteps: [] },
      { id: 'tc_8_7', category: 'RÉCEPTION', title: 'Refuser livraison si problème', type: 'Contrôle', defaultSlaHours: 4, defaultMicroSteps: [] },
      { id: 'tc_9_1', category: 'CLÔTURE', title: 'Valider dossier complet', type: 'Administratif', defaultSlaHours: 8, defaultMicroSteps: [] },
      { id: 'tc_9_2', category: 'CLÔTURE', title: 'Archiver documents', type: 'Administratif', defaultSlaHours: 4, defaultMicroSteps: [] },
      { id: 'tc_9_3', category: 'CLÔTURE', title: 'Clôturer objectif', type: 'Administratif', defaultSlaHours: 2, defaultMicroSteps: [] },
      { id: 'tc_9_4', category: 'CLÔTURE', title: 'Mettre à jour historique fournisseur', type: 'Administratif', defaultSlaHours: 4, defaultMicroSteps: [] },
      { id: 'tc_9_5', category: 'CLÔTURE', title: 'Calculer coût final', type: 'Analyse', defaultSlaHours: 8, defaultMicroSteps: [] },
      { id: 'tc_9_6', category: 'CLÔTURE', title: 'Générer rapport final achat', type: 'Analyse', defaultSlaHours: 12, defaultMicroSteps: [] }
    ];

    const insert = db.prepare('INSERT OR IGNORE INTO task_configurations (id, data) VALUES (?, ?)');
    for (const config of defaults) {
      insert.run(config.id, JSON.stringify(config));
    }
  }

  const templateCount = (db.prepare('SELECT count(*) as count FROM workflow_templates').get() as { count: number }).count;
  if (templateCount === 0) {
    const templates = [
      {
        id: 'wt_standard',
        name: 'Achat Standard',
        description: 'Processus de base pour les achats courants.',
        type: 'Achat Standard',
        complexity: 'Simple',
        estimatedTotalSlaHours: 350,
        steps: [
          { id: 'wt_std_1', title: 'Analyse du besoin', type: 'Analyse', isValidationRequired: false, slaHours: 24, order: 0 },
          { id: 'wt_std_2', title: 'Consultation fournisseurs', type: 'Consultation', isValidationRequired: false, slaHours: 48, order: 1 },
          { id: 'wt_std_3', title: 'Négociation & Choix', type: 'Négociation', isValidationRequired: true, slaHours: 24, order: 2 },
          { id: 'wt_std_4', title: 'Validation Administrative', type: 'Validation', isValidationRequired: true, slaHours: 12, order: 3 },
          { id: 'wt_std_5', title: 'Commande & Réception', type: 'Logistique', isValidationRequired: false, slaHours: 72, order: 4 }
        ]
      },
      {
        id: 'wt_urgent',
        name: 'Achat Urgent',
        description: 'Besoin critique production / arrêt machine.',
        type: 'Achat Urgent',
        complexity: 'Simple',
        estimatedTotalSlaHours: 72,
        steps: [
          { id: 'wt_urg_1', title: 'Validation Urgence', type: 'Validation', isValidationRequired: true, slaHours: 2, order: 0 },
          { id: 'wt_urg_2', title: 'Consultation Express', type: 'Consultation', isValidationRequired: false, slaHours: 4, order: 1 },
          { id: 'wt_urg_3', title: 'Commande Immédiate', type: 'Administratif', isValidationRequired: false, slaHours: 2, order: 2 },
          { id: 'wt_urg_4', title: 'Suivi & Livraison', type: 'Logistique', isValidationRequired: false, slaHours: 24, order: 3 }
        ]
      },
      {
        id: 'wt_maintenance',
        name: 'Workflow Maintenance',
        description: 'Pièces machines / réparation / atelier.',
        type: 'Achat Maintenance',
        complexity: 'Moyen',
        estimatedTotalSlaHours: 200,
        steps: [
          { id: 'wt_maint_1', title: 'Analyse Panne / Pièce', type: 'Analyse', isValidationRequired: false, slaHours: 8, order: 0 },
          { id: 'wt_maint_2', title: 'Validation Technique', type: 'Validation', isValidationRequired: true, slaHours: 4, order: 1 },
          { id: 'wt_maint_3', title: 'Commande Pièce', type: 'Administratif', isValidationRequired: false, slaHours: 12, order: 2 },
          { id: 'wt_maint_4', title: 'Réparation / Installation', type: 'Contrôle', isValidationRequired: true, slaHours: 24, order: 3 }
        ]
      },
      {
        id: 'wt_it',
        name: 'Workflow Achat IT',
        description: 'PC, serveurs, équipements réseau.',
        type: 'Achat Projet',
        complexity: 'Moyen',
        estimatedTotalSlaHours: 250,
        steps: [
          { id: 'wt_it_1', title: 'Spécifications IT', type: 'Analyse', isValidationRequired: false, slaHours: 24, order: 0 },
          { id: 'wt_it_2', title: 'Validation DSI', type: 'Validation', isValidationRequired: true, slaHours: 24, order: 1 },
          { id: 'wt_it_3', title: 'Configuration & Inventaire', type: 'Contrôle', isValidationRequired: false, slaHours: 48, order: 2 }
        ]
      },
      {
        id: 'wt_capex',
        name: 'Workflow CAPEX',
        description: 'Investissements lourds et projets stratégiques.',
        type: 'Achat Stratégique',
        complexity: 'Complexe',
        estimatedTotalSlaHours: 1200,
        steps: [
          { id: 'wt_capex_1', title: 'Cahier des charges', type: 'Analyse', isValidationRequired: true, slaHours: 120, order: 0 },
          { id: 'wt_capex_2', title: "Appel d'offres", type: 'Consultation', isValidationRequired: false, slaHours: 240, order: 1 },
          { id: 'wt_capex_3', title: 'Validation Direction', type: 'Validation', isValidationRequired: true, slaHours: 72, order: 2 },
          { id: 'wt_capex_4', title: 'Signature Contrat', type: 'Administratif', isValidationRequired: true, slaHours: 120, order: 3 }
        ]
      },
      {
        id: 'wt_import',
        name: 'Import / Logistique',
        description: 'Achats internationaux et transit.',
        type: 'Achat Stratégique',
        complexity: 'Complexe',
        estimatedTotalSlaHours: 1500,
        steps: [
          { id: 'wt_imp_1', title: 'Sourcing International', type: 'Consultation', isValidationRequired: false, slaHours: 120, order: 0 },
          { id: 'wt_imp_2', title: 'Douane & Documents', type: 'Logistique', isValidationRequired: true, slaHours: 120, order: 1 },
          { id: 'wt_imp_3', title: 'Transit & Réception', type: 'Logistique', isValidationRequired: false, slaHours: 168, order: 2 }
        ]
      }
    ];

    const insertTemplate = db.prepare('INSERT OR IGNORE INTO workflow_templates (id, data) VALUES (?, ?)');
    for (const t of templates) {
      insertTemplate.run(t.id, JSON.stringify(t));
    }
  }

  // Seed each default setting independently (fixes partial settings table)
  const insertSetting = db.prepare('INSERT OR IGNORE INTO settings (id, data) VALUES (?, ?)');

  insertSetting.run(
    'company_info',
    JSON.stringify({
      name: 'PUMA',
      sector: 'Plateforme de gestion des tâches et tickets pour les services Achat et COMEX.',
      logo: '/logo.png'
    })
  );

  insertSetting.run(
    'global_rules',
    JSON.stringify({
      id: 'global_rules',
      validationThresholdDZD: 500000,
      slaMatrix: {
        Analyse: 24,
        Consultation: 48,
        Validation: 24,
        Négociation: 24,
        Administratif: 24,
        Logistique: 168,
        Contrôle: 24,
        Autre: 24
      },
      urgentModeSlaHours: 4
    })
  );

  insertSetting.run(
    'report_config',
    JSON.stringify({
      id: 'report_config',
      primaryColor: '#E10600',
      secondaryColor: '#000000',
      fontFamily: 'helvetica',
      showHeader: true,
      showFooter: true,
      footerText: 'PUMA - Plateforme de Pilotage Industriel - Document Confidentiel'
    })
  );

  insertSetting.run('rbac_policy', JSON.stringify(createDefaultRbacPolicy()));
}

/**
 * Purges forbidden secrets (plaintext passwords, hashes, personal SMTP credentials) from existing users JSON
 * and cleans obsolete Sourcing IA settings.
 */
function purgeLegacySecrets(db: Database.Database) {
  const users = db.prepare('SELECT id, data FROM users').all() as Array<{ id: string; data: string }>;
  const updateUser = db.prepare('UPDATE users SET data = ? WHERE id = ?');

  for (const row of users) {
    try {
      const parsed = JSON.parse(row.data) as Record<string, unknown>;
      const hasForbidden =
        'password' in parsed ||
        'password_hash' in parsed ||
        'passwordHash' in parsed ||
        'smtpSettings' in parsed ||
        (Array.isArray(parsed.allowedModules) && parsed.allowedModules.includes('modules.procurement'));

      if (hasForbidden) {
        const cleaned = stripForbiddenUserFields(parsed);
        updateUser.run(JSON.stringify(cleaned), row.id);
      }
    } catch {
      // Ignore malformed legacy row
    }
  }

  // Remove obsolete Sourcing IA prompt config
  db.prepare(`DELETE FROM settings WHERE id = 'ai_config'`).run();
}

export function initSchema(db: Database.Database, dbFilePath?: string) {
  db.pragma('foreign_keys = ON');
  try {
    db.pragma('journal_mode = WAL');
  } catch {
    // :memory: databases do not support WAL
  }

  // C18: Apply versioned, transactional schema migrations (with atomic pre-migration backup on existing DBs)
  const migrationResult = runMigrations(db, { dbFilePath });
  if (migrationResult.applied.length > 0 && process.env.NODE_ENV !== 'test') {
    console.log(
      `[DB] Migrations appliquées : ${migrationResult.applied.map((m) => `v${m.version}:${m.name}`).join(', ')}`
    );
    if (migrationResult.backupPath) {
      console.log(`[DB] Sauvegarde pré-migration créée : ${migrationResult.backupPath}`);
    }
  }

  const finalize = db.transaction(() => {
    purgeLegacySecrets(db);
    seedDefaults(db);
  });

  finalize();
}

export interface BootstrapAdminResult {
  email: string;
  createdOrReset: boolean;
  generatedPassword?: string;
}

/**
 * Ensures the configured local Admin account exists with a bcrypt-hashed password.
 * Never embeds a hardcoded password in source code (C11).
 */
export function ensureLocalAdmin(
  db: Database.Database,
  options?: { email?: string; initialPassword?: string; bcryptRounds?: number }
): BootstrapAdminResult {
  const email = (options?.email || process.env.ADMIN_EMAIL || 'admin@grupopuma-dz.com').trim().toLowerCase();
  const rounds = options?.bcryptRounds ?? 12;

  const existing = db
    .prepare(`SELECT * FROM users WHERE LOWER(email) = LOWER(?)`)
    .get(email) as UserDbRow | undefined;

  if (existing && existing.passwordHash) {
    return { email, createdOrReset: false };
  }

  const envPassword = options?.initialPassword || process.env.ADMIN_INITIAL_PASSWORD;
  const generated = !envPassword;
  const rawPassword = envPassword || crypto.randomBytes(16).toString('base64url');
  const passwordHash = bcrypt.hashSync(rawPassword, rounds);

  const mustChangeFlag = generated ? 1 : 0;

  if (existing) {
    const clean = sanitizeUserRow(existing);
    clean.role = 'Admin';
    clean.isActive = true;
    clean.isLocal = true;
    clean.mustChangePassword = mustChangeFlag === 1;
    db.prepare(
      `UPDATE users SET role = 'Admin', isActive = 1, isLocal = 1, mustChangePassword = ?, passwordHash = ?, data = ? WHERE id = ?`
    ).run(
      mustChangeFlag,
      passwordHash,
      JSON.stringify(stripForbiddenUserFields(clean as unknown as Record<string, unknown>)),
      existing.id
    );
  } else {
    const now = new Date().toISOString();
    const adminUser = {
      id: 'admin_local_001',
      name: 'Administrateur PUMA',
      email,
      role: 'Admin' as const,
      department: 'IT',
      position: 'Administrateur Système',
      themePreference: 'light' as const,
      createdAt: now,
      isActive: true,
      isLocal: true,
      mustChangePassword: mustChangeFlag === 1
    };
    db.prepare(
      `INSERT INTO users (id, name, email, role, siteId, department, isActive, isLocal, mustChangePassword, passwordHash, data)
       VALUES (?, ?, ?, ?, ?, ?, 1, 1, ?, ?, ?)`
    ).run(
      adminUser.id,
      adminUser.name,
      adminUser.email,
      adminUser.role,
      null,
      adminUser.department,
      mustChangeFlag,
      passwordHash,
      JSON.stringify(adminUser)
    );
  }

  return {
    email,
    createdOrReset: true,
    generatedPassword: generated ? rawPassword : undefined
  };
}

export function createDatabase(dbPath?: string): Database.Database {
  const resolved = dbPath || process.env.DB_PATH || path.resolve('puma_database.sqlite');
  const instance = new Database(resolved);
  initSchema(instance, resolved);
  return instance;
}
