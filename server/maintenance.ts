import fs from 'fs';
import path from 'path';
import type Database from 'better-sqlite3';
import { purgeExpiredSecurityAuditLogs } from './auditLog.js';

export interface ScheduledBackupResult {
  backupPath?: string;
  prunedCount: number;
}

/**
 * Lot 1: Creates an atomic WAL-safe SQLite snapshot (VACUUM INTO) in <dbDir>/backups/
 * and rotates out daily backups older than retentionDays (default 14 days).
 */
export function createScheduledBackup(
  db: Database.Database,
  dbFilePath: string | undefined,
  options?: { retentionDays?: number; prefix?: string }
): ScheduledBackupResult {
  if (!dbFilePath || dbFilePath === ':memory:' || !fs.existsSync(dbFilePath)) {
    return { prunedCount: 0 };
  }

  const retentionDays = Math.max(1, options?.retentionDays ?? 14);
  const prefix = options?.prefix ?? 'puma_daily_';
  const backupDir = path.join(path.dirname(dbFilePath), 'backups');
  fs.mkdirSync(backupDir, { recursive: true });

  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupFile = path.join(backupDir, `${prefix}${stamp}.sqlite`);
  const escaped = backupFile.replace(/'/g, "''");
  db.exec(`VACUUM INTO '${escaped}'`);

  const cutoffMs = Date.now() - retentionDays * 24 * 60 * 60 * 1000;
  let prunedCount = 0;

  for (const entry of fs.readdirSync(backupDir)) {
    if (!entry.startsWith(prefix) || !entry.endsWith('.sqlite')) continue;
    const full = path.join(backupDir, entry);
    if (full === backupFile) continue;
    try {
      const stat = fs.statSync(full);
      if (stat.mtimeMs < cutoffMs) {
        fs.unlinkSync(full);
        prunedCount++;
      }
    } catch {
      // Ignore concurrent file errors
    }
  }

  return { backupPath: backupFile, prunedCount };
}

export interface MaintenanceSummary {
  purgedRefreshTokens: number;
  purgedEmailQueue: number;
  purgedEmailLogs: number;
  purgedAuditLogs: number;
}

/**
 * Lot 1: Periodic SQLite hygiene — removes expired/revoked refresh tokens (> 24h),
 * completed email queue entries (> 30d), old email logs (> 90d), and expired audit logs (> 365d).
 */
export function runDatabaseMaintenance(db: Database.Database): MaintenanceSummary {
  const tokenCutoff = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const queueCutoff = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
  const emailLogCutoff = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000).toISOString();

  const purgedRefreshTokens = db
    .prepare(
      `DELETE FROM refresh_tokens
       WHERE (revokedAt IS NOT NULL AND revokedAt < ?)
          OR (expiresAt < ?)`
    )
    .run(tokenCutoff, tokenCutoff).changes;

  const purgedEmailQueue = db
    .prepare(
      `DELETE FROM email_queue
       WHERE status IN ('sent', 'failed') AND createdAt < ?`
    )
    .run(queueCutoff).changes;

  const purgedEmailLogs = db
    .prepare(`DELETE FROM email_logs WHERE createdAt < ?`)
    .run(emailLogCutoff).changes;

  const purgedAuditLogs = purgeExpiredSecurityAuditLogs(db);

  return {
    purgedRefreshTokens,
    purgedEmailQueue,
    purgedEmailLogs,
    purgedAuditLogs
  };
}

export interface CleanProductionDbSummary {
  removedLegacyDemoUsers: number;
  removedLegacySourcingTasks: number;
  remainingAdmins: Array<{ id: string; email: string }>;
}

/**
 * Lot 1: Removes legacy unhashed demo Admin accounts and obsolete Sourcing IA demo tasks
 * while preserving the active local Admin and real operational records.
 */
export function prepareCleanProductionDb(
  db: Database.Database,
  preserveAdminEmail = 'admin@grupopuma-dz.com'
): CleanProductionDbSummary {
  const normalizedKeep = preserveAdminEmail.trim().toLowerCase();

  const tx = db.transaction(() => {
    // Delete legacy local accounts with NULL passwordHash (demo seed remnants that can never log in)
    const removedLegacyDemoUsers = db
      .prepare(
        `DELETE FROM users
         WHERE isLocal = 1
           AND passwordHash IS NULL
           AND LOWER(email) != LOWER(?)`
      )
      .run(normalizedKeep).changes;

    // Delete obsolete Sourcing IA / Consultation Fournisseur tasks left from removed module
    const removedLegacySourcingTasks = db
      .prepare(
        `DELETE FROM tasks
         WHERE type = 'Consultation Fournisseur'
            OR title LIKE '[SOURCING]%'`
      )
      .run().changes;

    const remainingAdmins = db
      .prepare(`SELECT id, email FROM users WHERE role = 'Admin' AND isActive = 1 ORDER BY id`)
      .all() as Array<{ id: string; email: string }>;

    return {
      removedLegacyDemoUsers,
      removedLegacySourcingTasks,
      remainingAdmins
    };
  });

  return tx();
}

/**
 * Lot 1: Clean SQLite WAL checkpoint & close during graceful shutdown.
 */
export function gracefulCloseDatabase(db: Database.Database): void {
  if (!db.open) return;
  try {
    db.pragma('wal_checkpoint(TRUNCATE)');
  } catch {
    // :memory: or read-only mode
  }
  db.close();
}
