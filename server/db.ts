import Database from 'better-sqlite3';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import path from 'path';
import { runMigrations } from './migrations.js';
import { createDefaultRbacPolicy, type PermissionAction, type Role, type SafeUser, VALID_PERMISSION_ACTIONS, VALID_ROLES } from './rbac.js';
import {
  buildSeedTaskConfigurations,
  buildSeedWorkflowTemplates,
  LEGACY_GENERIC_TEMPLATE_IDS
} from './workflowTemplatesSeed.js';
import { DEFAULT_INPUT_GOVERNANCE } from './textNormalization.js';
import {
  DEFAULT_BUDGET_MATCH_CONFIG,
  DEFAULT_BUSINESS_RULES_CONFIG,
  DEFAULT_COMEX_CONFIG,
  DEFAULT_SUPPLIER_GOVERNANCE_CONFIG
} from './businessConfig.js';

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
  // Seed ONLY the 57 canonical enriched operational units (9 unified categories, checklists, proof badges)
  // Legacy 0-micro-step units are no longer seeded on fresh installations (archived cleanly by migration v8 on upgrades).
  const insertUnitConfig = db.prepare('INSERT OR IGNORE INTO task_configurations (id, data) VALUES (?, ?)');
  for (const unitConfig of buildSeedTaskConfigurations()) {
    insertUnitConfig.run(unitConfig.id, JSON.stringify(unitConfig));
  }

  // Replace the 6 legacy generic workflow templates with the 12 Achats Locaux & COMEX templates (idempotent; preserves any custom templates)
  const deleteLegacyTpl = db.prepare('DELETE FROM workflow_templates WHERE id = ?');
  for (const legacyId of LEGACY_GENERIC_TEMPLATE_IDS) {
    deleteLegacyTpl.run(legacyId);
  }

  const insertTemplate = db.prepare('INSERT OR IGNORE INTO workflow_templates (id, data) VALUES (?, ?)');
  for (const tpl of buildSeedWorkflowTemplates()) {
    insertTemplate.run(tpl.id, JSON.stringify(tpl));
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
        Finance: 24,
        Administratif: 24,
        Logistique: 168,
        Contrôle: 24,
        Autre: 24
      },
      urgentModeSlaHours: 4,
      departments: ['Achat', 'COMEX', 'Production', 'Maintenance', 'Logistique', 'Qualité', 'HSE', 'Commercial', 'Direction', 'Comptabilité / Finance', 'IT / DSI']
    })
  );

  // Non-destructively ensure COMEX & Comptabilité / Finance exist in persisted global_rules.departments
  const rulesRow = db.prepare('SELECT data FROM settings WHERE id = ?').get('global_rules') as { data: string } | undefined;
  if (rulesRow) {
    try {
      const parsed = JSON.parse(rulesRow.data) as Record<string, unknown>;
      const existingDepts = Array.isArray(parsed.departments) ? (parsed.departments as string[]) : [];
      const requiredDepts = ['Achat', 'COMEX', 'Comptabilité / Finance'];
      const merged = [...existingDepts];
      let changed = false;
      for (const d of requiredDepts) {
        if (!merged.includes(d)) {
          merged.push(d);
          changed = true;
        }
      }
      if (changed) {
        parsed.departments = merged;
        db.prepare('UPDATE settings SET data = ? WHERE id = ?').run(JSON.stringify(parsed), 'global_rules');
      }
    } catch {
      // Ignore malformed settings JSON
    }
  }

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
  insertSetting.run('input_governance', JSON.stringify(DEFAULT_INPUT_GOVERNANCE));
  insertSetting.run('business_rules_config', JSON.stringify(DEFAULT_BUSINESS_RULES_CONFIG));
  insertSetting.run('supplier_governance_config', JSON.stringify(DEFAULT_SUPPLIER_GOVERNANCE_CONFIG));
  insertSetting.run('comex_config', JSON.stringify(DEFAULT_COMEX_CONFIG));
  insertSetting.run('budget_match_config', JSON.stringify(DEFAULT_BUDGET_MATCH_CONFIG));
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
