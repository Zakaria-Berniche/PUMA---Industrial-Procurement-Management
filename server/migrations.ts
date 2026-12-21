import fs from 'fs';
import path from 'path';
import type Database from 'better-sqlite3';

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
