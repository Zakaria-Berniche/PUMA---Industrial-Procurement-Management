import fs from 'fs';
import path from 'path';
import type Database from 'better-sqlite3';
import { buildTaskSearchText, normalizeForSearch } from './textNormalization.js';
import {
  buildSeedTaskConfigurations,
  buildSeedWorkflowTemplates,
  normalizeLegacyCategory
} from './workflowTemplatesSeed.js';

export interface Migration {
  version: number;
  name: string;
  up: (db: Database.Database) => void;
}

function addColumnIfMissing(db: Database.Database, table: string, column: string, definition: string) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  if (!cols.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

function tableExists(db: Database.Database, tableName: string): boolean {
  const row = db
    .prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?`)
    .get(tableName) as { name: string } | undefined;
  return Boolean(row);
}

/**
 * C18: Versioned, transactional SQLite migrations.
 * Never executes destructive DROP TABLE tasks without transaction or pre-migration backup.
 */
export const MIGRATIONS: Migration[] = [
  {
    version: 1,
    name: 'initial_core_and_security_schema',
    up: (db) => {
      db.exec(`
        CREATE TABLE IF NOT EXISTS users (
          id TEXT PRIMARY KEY,
          name TEXT,
          email TEXT UNIQUE NOT NULL,
          role TEXT NOT NULL,
          siteId TEXT,
          department TEXT,
          isActive INTEGER NOT NULL DEFAULT 1,
          isLocal INTEGER NOT NULL DEFAULT 1,
          passwordHash TEXT,
          objectGuid TEXT,
          data TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS sites (
          id TEXT PRIMARY KEY,
          name TEXT,
          type TEXT,
          managerId TEXT,
          isArchived INTEGER NOT NULL DEFAULT 0,
          data TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS tasks (
          id TEXT PRIMARY KEY,
          title TEXT,
          siteId TEXT NOT NULL,
          department TEXT,
          assigneeId TEXT NOT NULL,
          priority TEXT,
          status TEXT NOT NULL,
          type TEXT,
          healthStatus TEXT,
          riskLevel TEXT,
          startDate TEXT,
          dueDate TEXT,
          createdAt TEXT,
          data TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS workflow_templates (
          id TEXT PRIMARY KEY,
          data TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS task_configurations (
          id TEXT PRIMARY KEY,
          data TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS notifications (
          id TEXT PRIMARY KEY,
          userId TEXT NOT NULL,
          data TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS settings (
          id TEXT PRIMARY KEY,
          data TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS comparison_matrices (
          id TEXT PRIMARY KEY,
          data TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS refresh_tokens (
          id TEXT PRIMARY KEY,
          userId TEXT NOT NULL,
          tokenHash TEXT UNIQUE NOT NULL,
          expiresAt TEXT NOT NULL,
          revokedAt TEXT,
          createdAt TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS email_queue (
          id TEXT PRIMARY KEY,
          recipientUserId TEXT NOT NULL,
          recipientEmail TEXT NOT NULL,
          replyToEmail TEXT,
          type TEXT NOT NULL,
          subject TEXT NOT NULL,
          bodyText TEXT NOT NULL,
          relatedTaskId TEXT,
          status TEXT NOT NULL DEFAULT 'pending',
          attempts INTEGER NOT NULL DEFAULT 0,
          maxAttempts INTEGER NOT NULL DEFAULT 3,
          nextRetryAt TEXT,
          lastError TEXT,
          createdAt TEXT NOT NULL,
          sentAt TEXT
        );

        CREATE TABLE IF NOT EXISTS email_logs (
          id TEXT PRIMARY KEY,
          type TEXT NOT NULL,
          recipientEmail TEXT NOT NULL,
          status TEXT NOT NULL,
          errorCode TEXT,
          createdAt TEXT NOT NULL
        );
      `);

      addColumnIfMissing(db, 'users', 'isActive', 'INTEGER NOT NULL DEFAULT 1');
      addColumnIfMissing(db, 'users', 'isLocal', 'INTEGER NOT NULL DEFAULT 1');
      addColumnIfMissing(db, 'users', 'passwordHash', 'TEXT');
      addColumnIfMissing(db, 'users', 'objectGuid', 'TEXT');
      addColumnIfMissing(db, 'sites', 'isArchived', 'INTEGER NOT NULL DEFAULT 0');

      db.exec(`
        CREATE INDEX IF NOT EXISTS idx_tasks_assignee   ON tasks(assigneeId);
        CREATE INDEX IF NOT EXISTS idx_tasks_status     ON tasks(status);
        CREATE INDEX IF NOT EXISTS idx_tasks_site       ON tasks(siteId);
        CREATE INDEX IF NOT EXISTS idx_tasks_due        ON tasks(dueDate);
        CREATE INDEX IF NOT EXISTS idx_tasks_priority   ON tasks(priority);
        CREATE INDEX IF NOT EXISTS idx_notifs_user      ON notifications(userId);
        CREATE INDEX IF NOT EXISTS idx_users_email      ON users(email);
        CREATE UNIQUE INDEX IF NOT EXISTS idx_users_objectguid ON users(objectGuid) WHERE objectGuid IS NOT NULL;
        CREATE INDEX IF NOT EXISTS idx_sites_archived   ON sites(isArchived);
        CREATE INDEX IF NOT EXISTS idx_refresh_user     ON refresh_tokens(userId);
        CREATE INDEX IF NOT EXISTS idx_email_queue_stat ON email_queue(status, nextRetryAt);
        CREATE INDEX IF NOT EXISTS idx_email_logs_date  ON email_logs(createdAt);
      `);
    }
  },
  {
    version: 2,
    name: 'security_audit_logs_append_only_12m_retention',
    up: (db) => {
      db.exec(`
        CREATE TABLE IF NOT EXISTS security_audit_logs (
          id TEXT PRIMARY KEY,
          timestamp TEXT NOT NULL,
          correlationId TEXT NOT NULL,
          eventType TEXT NOT NULL,
          severity TEXT NOT NULL,
          actorId TEXT,
          actorEmail TEXT,
          actorRole TEXT,
          ip TEXT,
          targetType TEXT,
          targetId TEXT,
          status TEXT NOT NULL,
          details TEXT
        );

        CREATE INDEX IF NOT EXISTS idx_sec_audit_ts    ON security_audit_logs(timestamp);
        CREATE INDEX IF NOT EXISTS idx_sec_audit_type  ON security_audit_logs(eventType);
        CREATE INDEX IF NOT EXISTS idx_sec_audit_actor ON security_audit_logs(actorId);

        CREATE TRIGGER IF NOT EXISTS trg_sec_audit_no_update
        BEFORE UPDATE ON security_audit_logs
        BEGIN
          SELECT RAISE(ABORT, 'security_audit_logs is append-only');
        END;

        CREATE TRIGGER IF NOT EXISTS trg_sec_audit_retention_12m
        BEFORE DELETE ON security_audit_logs
        WHEN OLD.timestamp >= strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-365 days')
        BEGIN
          SELECT RAISE(ABORT, 'security_audit_logs records cannot be deleted before 12 months');
        END;
      `);
    }
  },
  {
    version: 3,
    name: 'remediate_orphan_site1_and_drop_obsolete_procurement_tables',
    up: (db) => {
      // Fix orphan tasks with legacy hardcoded siteId 'site1' when site 's1' exists
      const hasS1 = db.prepare(`SELECT id FROM sites WHERE id = 's1'`).get();
      const hasSite1 = db.prepare(`SELECT id FROM sites WHERE id = 'site1'`).get();
      if (hasS1 && !hasSite1) {
        const orphanTasks = db
          .prepare(`SELECT id, data FROM tasks WHERE siteId = 'site1'`)
          .all() as Array<{ id: string; data: string }>;
        const updateTask = db.prepare(`UPDATE tasks SET siteId = 's1', data = ? WHERE id = ?`);
        for (const t of orphanTasks) {
          try {
            const parsed = JSON.parse(t.data) as Record<string, unknown>;
            parsed.siteId = 's1';
            updateTask.run(JSON.stringify(parsed), t.id);
          } catch {
            // Leave malformed row untouched
          }
        }
      }

      // Drop removed Sourcing IA tables cleanly within the migration transaction
      for (const obsolete of ['procurement_suppliers', 'procurement_campaigns', 'global_suppliers']) {
        if (tableExists(db, obsolete)) {
          db.exec(`DROP TABLE ${obsolete}`);
        }
      }
    }
  },
  {
    version: 4,
    name: 'users_must_change_password_first_login',
    up: (db) => {
      addColumnIfMissing(db, 'users', 'mustChangePassword', 'INTEGER NOT NULL DEFAULT 0');
    }
  },
  {
    version: 5,
    name: 'split_workflow_settings_module_allowed_modules',
    up: (db) => {
      // Non-destructively grant modules.workflow_settings to existing Admin and Responsable Global
      // users who already had an explicit allowedModules allowlist persisted prior to the split.
      if (!tableExists(db, 'users')) return;
      const rows = db
        .prepare(`SELECT id, role, data FROM users WHERE role IN ('Admin', 'Responsable Global')`)
        .all() as Array<{ id: string; role: string; data: string }>;
      const updateStmt = db.prepare(`UPDATE users SET data = ? WHERE id = ?`);
      for (const row of rows) {
        try {
          const parsed = JSON.parse(row.data) as Record<string, unknown>;
          if (Array.isArray(parsed.allowedModules) && !parsed.allowedModules.includes('modules.workflow_settings')) {
            parsed.allowedModules = [...parsed.allowedModules, 'modules.workflow_settings'];
            updateStmt.run(JSON.stringify(parsed), row.id);
          }
        } catch {
          // Leave malformed row untouched
        }
      }
    }
  },
  {
    version: 6,
    name: 'tasks_normalized_search_index',
    up: (db) => {
      if (!tableExists(db, 'tasks')) return;
      addColumnIfMissing(db, 'tasks', 'searchTitle', 'TEXT');
      addColumnIfMissing(db, 'tasks', 'searchText', 'TEXT');
      db.exec(`CREATE INDEX IF NOT EXISTS idx_tasks_search_title ON tasks(searchTitle);`);

      const rows = db.prepare(`SELECT id, title, data FROM tasks`).all() as Array<{
        id: string;
        title: string | null;
        data: string;
      }>;
      const updateStmt = db.prepare(`UPDATE tasks SET searchTitle = ?, searchText = ? WHERE id = ?`);

      for (const row of rows) {
        try {
          const parsed = JSON.parse(row.data) as Record<string, unknown>;
          const title = typeof parsed.title === 'string' ? parsed.title : row.title || '';
          const searchTitle = normalizeForSearch(title);
          const searchText = buildTaskSearchText({
            title,
            description: typeof parsed.description === 'string' ? parsed.description : undefined,
            id: row.id,
            internalReference: typeof parsed.internalReference === 'string' ? parsed.internalReference : undefined,
            supplierName: typeof parsed.supplierName === 'string' ? parsed.supplierName : undefined,
            quoteNumber: typeof parsed.quoteNumber === 'string' ? parsed.quoteNumber : undefined,
            department: typeof parsed.department === 'string' ? parsed.department : undefined,
            type: typeof parsed.type === 'string' ? parsed.type : undefined,
            customType: typeof parsed.customType === 'string' ? parsed.customType : undefined,
            tags: Array.isArray(parsed.tags)
              ? (parsed.tags as unknown[]).filter((t): t is string => typeof t === 'string')
              : undefined
          });
          updateStmt.run(searchTitle, searchText, row.id);
        } catch {
          updateStmt.run(normalizeForSearch(row.title || ''), normalizeForSearch(row.title || ''), row.id);
        }
      }
    }
  },
  {
    version: 7,
    name: 'industrial_business_lots_abc_tables',
    up: (db) => {
      db.exec(`
        CREATE TABLE IF NOT EXISTS suppliers (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          status TEXT NOT NULL,
          isForeign INTEGER NOT NULL DEFAULT 0,
          data TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS budgets (
          id TEXT PRIMARY KEY,
          siteId TEXT NOT NULL,
          department TEXT NOT NULL,
          fiscalYear INTEGER NOT NULL,
          category TEXT NOT NULL,
          data TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS framework_contracts (
          id TEXT PRIMARY KEY,
          supplierId TEXT NOT NULL,
          status TEXT NOT NULL,
          data TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS need_requests (
          id TEXT PRIMARY KEY,
          siteId TEXT NOT NULL,
          requesterId TEXT NOT NULL,
          status TEXT NOT NULL,
          createdAt TEXT NOT NULL,
          data TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS delegations (
          id TEXT PRIMARY KEY,
          delegatorId TEXT NOT NULL,
          delegateId TEXT NOT NULL,
          isActive INTEGER NOT NULL DEFAULT 1,
          data TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS erp_sync_logs (
          id TEXT PRIMARY KEY,
          timestamp TEXT NOT NULL,
          direction TEXT NOT NULL,
          entityType TEXT NOT NULL,
          entityId TEXT NOT NULL,
          status TEXT NOT NULL,
          data TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_suppliers_status ON suppliers(status);
        CREATE INDEX IF NOT EXISTS idx_budgets_site_dept ON budgets(siteId, department, fiscalYear);
        CREATE INDEX IF NOT EXISTS idx_contracts_supplier ON framework_contracts(supplierId);
        CREATE INDEX IF NOT EXISTS idx_needs_site_status ON need_requests(siteId, status);
        CREATE INDEX IF NOT EXISTS idx_delegations_active ON delegations(delegatorId, isActive);
        CREATE INDEX IF NOT EXISTS idx_erp_logs_ts ON erp_sync_logs(timestamp);
      `);
    }
  },
  {
    version: 8,
    name: 'normalize_operational_units_catalog_and_proof_badges',
    up: (db) => {
      // 1. Archive legacy 0-micro-step units & migrate legacy uppercase categories -> 9 canonical categories
      // Never delete any unit or task attached to production history.
      if (tableExists(db, 'task_configurations')) {
        const canonicalUnitsMap = new Map(buildSeedTaskConfigurations().map((u) => [u.id, u]));
        const rows = db.prepare(`SELECT id, data FROM task_configurations`).all() as Array<{
          id: string;
          data: string;
        }>;
        const updateTc = db.prepare(`UPDATE task_configurations SET data = ? WHERE id = ?`);
        const insertTc = db.prepare(`INSERT OR IGNORE INTO task_configurations (id, data) VALUES (?, ?)`);

        for (const row of rows) {
          try {
            const parsed = JSON.parse(row.data) as Record<string, unknown>;
            const seededMatch = canonicalUnitsMap.get(row.id);
            if (seededMatch) {
              // Refresh canonical type_metier (Finance / Analyse / Contrôle) and mandatory proof badges (Note / Photo)
              const updated = {
                ...parsed,
                category: seededMatch.category,
                type: seededMatch.type,
                requireNote: Boolean(parsed.requireNote || seededMatch.requireNote),
                requirePhoto: Boolean(parsed.requirePhoto || seededMatch.requirePhoto),
                isArchived: false,
                legacy: false
              };
              updateTc.run(JSON.stringify(updated), row.id);
              continue;
            }

            const microSteps = Array.isArray(parsed.defaultMicroSteps) ? parsed.defaultMicroSteps : [];
            const isLegacySeedId = /^tc_[1-9]_\d+$/.test(row.id);
            const rawCat = typeof parsed.category === 'string' ? parsed.category : '';
            const normalizedCategory = normalizeLegacyCategory(rawCat);
            const isLegacyZeroStep = isLegacySeedId || (microSteps.length === 0 && rawCat !== normalizedCategory);

            const updated = {
              ...parsed,
              category: normalizedCategory,
              ...(isLegacyZeroStep ? { isArchived: true, legacy: true } : {})
            };
            updateTc.run(JSON.stringify(updated), row.id);
          } catch {
            // Leave malformed row untouched
          }
        }

        // Ensure all 57 canonical units exist
        for (const unit of canonicalUnitsMap.values()) {
          insertTc.run(unit.id, JSON.stringify(unit));
        }
      }

      // 2. Refresh the 12 canonical workflow templates with corrected unit types & proof badges
      if (tableExists(db, 'workflow_templates')) {
        const canonicalTemplates = buildSeedWorkflowTemplates();
        const updateTpl = db.prepare(`UPDATE workflow_templates SET data = ? WHERE id = ?`);
        for (const tpl of canonicalTemplates) {
          const existing = db.prepare(`SELECT data FROM workflow_templates WHERE id = ?`).get(tpl.id) as
            | { data: string }
            | undefined;
          if (!existing) continue;
          try {
            const parsed = JSON.parse(existing.data) as Record<string, unknown>;
            const existingSteps = Array.isArray(parsed.steps)
              ? (parsed.steps as Array<Record<string, unknown>>)
              : [];
            const seededById = new Map(tpl.steps.map((s) => [s.id, s]));
            const mergedSteps =
              existingSteps.length > 0
                ? existingSteps.map((step) => {
                    const match = typeof step.id === 'string' ? seededById.get(step.id) : undefined;
                    if (!match) {
                      return {
                        ...step,
                        ...(typeof step.category === 'string'
                          ? { category: normalizeLegacyCategory(step.category) }
                          : {})
                      };
                    }
                    return {
                      ...step,
                      category: match.category,
                      type: match.type,
                      requireNote: Boolean(step.requireNote || match.requireNote),
                      requirePhoto: Boolean(step.requirePhoto || match.requirePhoto)
                    };
                  })
                : tpl.steps;
            updateTpl.run(JSON.stringify({ ...parsed, steps: mergedSteps }), tpl.id);
          } catch {
            // Ignore malformed template
          }
        }
      }

      // 3. Non-destructively normalize legacy uppercase step categories on existing tasks
      if (tableExists(db, 'tasks')) {
        const taskRows = db.prepare(`SELECT id, data FROM tasks`).all() as Array<{ id: string; data: string }>;
        const updateTask = db.prepare(`UPDATE tasks SET data = ? WHERE id = ?`);
        for (const row of taskRows) {
          try {
            const parsed = JSON.parse(row.data) as {
              blocks?: Array<{ title?: string; tasks?: Array<Record<string, unknown>> }>;
              workflow?: Array<Record<string, unknown>>;
            };
            let mutated = false;
            const normalizeStepRecord = (step: Record<string, unknown>) => {
              if (typeof step.category === 'string') {
                const nextCat = normalizeLegacyCategory(step.category);
                if (nextCat !== step.category) {
                  mutated = true;
                  return { ...step, category: nextCat };
                }
              }
              return step;
            };
            if (Array.isArray(parsed.blocks)) {
              parsed.blocks = parsed.blocks.map((b) => ({
                ...b,
                tasks: Array.isArray(b.tasks) ? b.tasks.map(normalizeStepRecord) : []
              }));
            }
            if (Array.isArray(parsed.workflow)) {
              parsed.workflow = parsed.workflow.map(normalizeStepRecord);
            }
            if (mutated) {
              updateTask.run(JSON.stringify(parsed), row.id);
            }
          } catch {
            // Ignore malformed task row
          }
        }
      }

      // 4. Ensure Finance exists in global_rules.slaMatrix and HSE/Commercial in departments, Natixis in comex banks
      if (tableExists(db, 'settings')) {
        const rulesRow = db.prepare(`SELECT data FROM settings WHERE id = 'global_rules'`).get() as
          | { data: string }
          | undefined;
        if (rulesRow) {
          try {
            const parsed = JSON.parse(rulesRow.data) as Record<string, unknown>;
            const slaMatrix =
              parsed.slaMatrix && typeof parsed.slaMatrix === 'object'
                ? ({ ...(parsed.slaMatrix as Record<string, number>) } as Record<string, number>)
                : {};
            if (slaMatrix.Finance === undefined) slaMatrix.Finance = 24;
            const depts = Array.isArray(parsed.departments) ? [...(parsed.departments as string[])] : [];
            for (const reqDept of ['Achat', 'COMEX', 'Production', 'Maintenance', 'HSE', 'Commercial', 'Comptabilité / Finance', 'IT / DSI']) {
              if (!depts.includes(reqDept)) depts.push(reqDept);
            }
            parsed.slaMatrix = slaMatrix;
            parsed.departments = depts;
            db.prepare(`UPDATE settings SET data = ? WHERE id = 'global_rules'`).run(JSON.stringify(parsed));
          } catch {
            // Ignore malformed global_rules
          }
        }

        const comexRow = db.prepare(`SELECT data FROM settings WHERE id = 'comex_config'`).get() as
          | { data: string }
          | undefined;
        if (comexRow) {
          try {
            const parsed = JSON.parse(comexRow.data) as Record<string, unknown>;
            if (Array.isArray(parsed.banks) && !parsed.banks.includes('Natixis Algérie')) {
              parsed.banks = [...parsed.banks, 'Natixis Algérie'];
              db.prepare(`UPDATE settings SET data = ? WHERE id = 'comex_config'`).run(JSON.stringify(parsed));
            }
          } catch {
            // Ignore malformed comex_config
          }
        }
      }
    }
  }
];

export interface RunMigrationsResult {
  applied: Array<{ version: number; name: string }>;
  backupPath?: string;
}

/**
 * Creates a consistent pre-migration snapshot using SQLite's native VACUUM INTO
 * (WAL-safe, atomic) before running any pending migrations on a file-backed database.
 */
function createPreMigrationBackup(db: Database.Database, dbFilePath: string, targetVersion: number): string | undefined {
  if (!dbFilePath || dbFilePath === ':memory:' || !fs.existsSync(dbFilePath)) {
    return undefined;
  }

  const stat = fs.statSync(dbFilePath);
  if (stat.size === 0) {
    return undefined;
  }

  const userTableCount = (
    db
      .prepare(
        `SELECT count(*) as count FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name != 'schema_migrations'`
      )
      .get() as { count: number }
  ).count;
  if (userTableCount === 0) {
    return undefined;
  }

  const backupDir = path.join(path.dirname(dbFilePath), 'backups');
  fs.mkdirSync(backupDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupFile = path.join(backupDir, `puma_pre_v${targetVersion}_${stamp}.sqlite`);
  const escaped = backupFile.replace(/'/g, "''");
  db.exec(`VACUUM INTO '${escaped}'`);
  return backupFile;
}

export function runMigrations(
  db: Database.Database,
  options?: { dbFilePath?: string; migrations?: Migration[]; skipBackup?: boolean }
): RunMigrationsResult {
  const migrations = options?.migrations ?? MIGRATIONS;

  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      appliedAt TEXT NOT NULL
    );
  `);

  const appliedRows = db.prepare(`SELECT version FROM schema_migrations`).all() as Array<{ version: number }>;
  const appliedSet = new Set(appliedRows.map((r) => r.version));
  const pending = migrations
    .filter((m) => !appliedSet.has(m.version))
    .sort((a, b) => a.version - b.version);

  if (pending.length === 0) {
    return { applied: [] };
  }

  let backupPath: string | undefined;
  if (!options?.skipBackup && options?.dbFilePath) {
    const highestVersion = pending[pending.length - 1].version;
    backupPath = createPreMigrationBackup(db, options.dbFilePath, highestVersion);
  }

  const insertMigration = db.prepare(
    `INSERT INTO schema_migrations (version, name, appliedAt) VALUES (?, ?, ?)`
  );
  const applied: Array<{ version: number; name: string }> = [];

  for (const migration of pending) {
    const runOne = db.transaction(() => {
      migration.up(db);
      insertMigration.run(migration.version, migration.name, new Date().toISOString());
    });
    runOne();
    applied.push({ version: migration.version, name: migration.name });
  }

  return { applied, backupPath };
}
