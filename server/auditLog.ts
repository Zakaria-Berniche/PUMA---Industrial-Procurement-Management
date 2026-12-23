import crypto from 'crypto';
import type Database from 'better-sqlite3';

export type SecurityEventType =
  | 'LOGIN_SUCCESS'
  | 'LOGIN_FAILURE'
  | 'LOGIN_RATE_LIMITED'
  | 'BREAKGLASS_LOGIN'
  | 'LOGOUT'
  | 'TOKEN_REFRESH_FAILURE'
  | 'PASSWORD_CHANGED'
  | 'PASSWORD_RESET'
  | 'USER_CREATED'
  | 'USER_UPDATED'
  | 'ROLE_CHANGED'
  | 'USER_DEACTIVATED'
  | 'RBAC_UPDATED'
  | 'LDAP_CONFIG_UPDATED'
  | 'LDAP_PLAINTEXT_WARNING'
  | 'LDAP_SYNC_EXECUTED'
  | 'SMTP_CONFIG_UPDATED'
  | 'EMAIL_SENT'
  | 'EMAIL_FAILED'
  | 'SITE_CREATED'
  | 'SITE_ARCHIVED'
  | 'SITE_RESTORED'
  | 'TASK_DELETED'
  | 'TASK_DUPLICATED'
  | 'TASK_RECURRENCE_UPDATED'
  | 'TASK_RECURRENCE_GENERATED'
  | 'TASK_REGRESSION_BLOCKED'
  | 'WORKFLOW_CREATED'
  | 'WORKFLOW_UPDATED'
  | 'WORKFLOW_DELETED'
  | 'OPERATIONAL_UNIT_CREATED'
  | 'OPERATIONAL_UNIT_UPDATED'
  | 'OPERATIONAL_UNIT_DELETED'
  | 'ANALYSIS_SETTINGS_UPDATED'
  | 'BUSINESS_SETTINGS_UPDATED'
  | 'INPUT_GOVERNANCE_UPDATED'
  | 'ERP_CONFIG_UPDATED'
  | 'SUPPLIER_CREATED'
  | 'SUPPLIER_UPDATED'
  | 'SUPPLIER_DELETED'
  | 'BUDGET_CREATED'
  | 'BUDGET_UPDATED'
  | 'BUDGET_DELETED'
  | 'CONTRACT_CREATED'
  | 'CONTRACT_DELETED'
  | 'INTERIM_DELEGATION_CREATED'
  | 'INTERIM_DELEGATION_DELETED'
  | 'NEED_REQUEST_DELETED'
  | 'COMPARISON_MATRIX_DELETED'
  | 'BUSINESS_DIGEST_QUEUED'
  | 'SETTINGS_UPDATED'
  | 'ACCESS_DENIED'
  | 'AUDIT_LOG_EXPORTED';

export type SecuritySeverity = 'info' | 'warning' | 'critical';
export type SecurityStatus = 'success' | 'failure' | 'denied';

export interface SecurityAuditEntry {
  id: string;
  timestamp: string;
  correlationId: string;
  eventType: SecurityEventType;
  severity: SecuritySeverity;
  actorId: string | null;
  actorEmail: string | null;
  actorRole: string | null;
  ip: string | null;
  targetType: string | null;
  targetId: string | null;
  status: SecurityStatus;
  details: Record<string, unknown> | null;
}

const SENSITIVE_KEYS = new Set([
  'password',
  'passwordHash',
  'password_hash',
  'bindPassword',
  'bindPasswordEncrypted',
  'smtpPassword',
  'token',
  'refreshToken',
  'secret',
  'jwtSecret'
]);

function scrubSensitive(obj?: Record<string, unknown> | null): Record<string, unknown> | null {
  if (!obj) return null;
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (SENSITIVE_KEYS.has(k)) {
      clean[k] = '[REDACTED]';
    } else if (v && typeof v === 'object' && !Array.isArray(v)) {
      clean[k] = scrubSensitive(v as Record<string, unknown>);
    } else {
      clean[k] = v;
    }
  }
  return clean;
}

/**
 * N6: Appends a structured, timestamped security audit record to the protected append-only table
 * and emits a structured JSON line for external SIEM / log aggregation (12-month retention).
 */
export function recordSecurityAudit(
  db: Database.Database,
  params: {
    eventType: SecurityEventType;
    severity?: SecuritySeverity;
    actorId?: string | null;
    actorEmail?: string | null;
    actorRole?: string | null;
    ip?: string | null;
    targetType?: string | null;
    targetId?: string | null;
    status: SecurityStatus;
    details?: Record<string, unknown> | null;
    correlationId?: string;
    emitStdout?: boolean;
  }
): SecurityAuditEntry {
  const entry: SecurityAuditEntry = {
    id: `sec_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
    timestamp: new Date().toISOString(),
    correlationId: params.correlationId || crypto.randomUUID(),
    eventType: params.eventType,
    severity: params.severity || (params.status === 'denied' || params.status === 'failure' ? 'warning' : 'info'),
    actorId: params.actorId ?? null,
    actorEmail: params.actorEmail ?? null,
    actorRole: params.actorRole ?? null,
    ip: params.ip ?? null,
    targetType: params.targetType ?? null,
    targetId: params.targetId ?? null,
    status: params.status,
    details: scrubSensitive(params.details)
  };

  try {
    db.prepare(
      `INSERT INTO security_audit_logs
       (id, timestamp, correlationId, eventType, severity, actorId, actorEmail, actorRole, ip, targetType, targetId, status, details)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      entry.id,
      entry.timestamp,
      entry.correlationId,
      entry.eventType,
      entry.severity,
      entry.actorId,
      entry.actorEmail,
      entry.actorRole,
      entry.ip,
      entry.targetType,
      entry.targetId,
      entry.status,
      entry.details ? JSON.stringify(entry.details) : null
    );
  } catch (err) {
    console.error('[AUDIT_WRITE_ERROR]', err);
  }

  if (params.emitStdout !== false && process.env.NODE_ENV !== 'test') {
    console.info(JSON.stringify({ stream: 'security_audit', ...entry }));
  }

  return entry;
}

export interface QueryAuditLogsOptions {
  eventType?: string;
  severity?: string;
  status?: string;
  search?: string;
  limit?: number;
  offset?: number;
}

export function querySecurityAuditLogs(db: Database.Database, opts: QueryAuditLogsOptions = {}) {
  const where: string[] = [];
  const params: unknown[] = [];

  if (opts.eventType && opts.eventType !== 'all') {
    where.push('eventType = ?');
    params.push(opts.eventType);
  }
  if (opts.severity && opts.severity !== 'all') {
    where.push('severity = ?');
    params.push(opts.severity);
  }
  if (opts.status && opts.status !== 'all') {
    where.push('status = ?');
    params.push(opts.status);
  }
  if (opts.search && opts.search.trim()) {
    const q = `%${opts.search.trim()}%`;
    where.push('(actorEmail LIKE ? OR targetId LIKE ? OR eventType LIKE ? OR details LIKE ?)');
    params.push(q, q, q, q);
  }

  const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
  const limit = Math.min(5000, Math.max(1, opts.limit ?? 100));
  const offset = Math.max(0, opts.offset ?? 0);

  const total = (
    db.prepare(`SELECT count(*) as count FROM security_audit_logs ${whereSql}`).get(...params) as { count: number }
  ).count;

  const rows = db
    .prepare(`SELECT * FROM security_audit_logs ${whereSql} ORDER BY timestamp DESC LIMIT ? OFFSET ?`)
    .all(...params, limit, offset) as Array<Omit<SecurityAuditEntry, 'details'> & { details: string | null }>;

  return {
    total,
    limit,
    offset,
    logs: rows.map((r) => ({
      ...r,
      details: r.details ? (JSON.parse(r.details) as Record<string, unknown>) : null
    }))
  };
}

/**
 * Purges audit records strictly older than 365 days (12-month retention policy).
 * Any attempt to delete newer records is blocked at SQLite trigger level.
 */
export function purgeExpiredSecurityAuditLogs(db: Database.Database): number {
  const cutoff = new Date(Date.now() - 365 * 24 * 60 * 60 * 1000).toISOString();
  const result = db.prepare(`DELETE FROM security_audit_logs WHERE timestamp < ?`).run(cutoff);
  return result.changes;
}

const FORMULA_INJECTION_PREFIX = /^[=+\-@\t\r]/;

function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  let str = typeof value === 'string' ? value : JSON.stringify(value);
  // Neutralize CSV formula injection (Excel / LibreOffice)
  if (FORMULA_INJECTION_PREFIX.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Lot 2: RFC-4180 CSV serialization for compliance/ISO-27001 exports with formula-injection protection.
 */
export function formatSecurityAuditLogsCsv(logs: SecurityAuditEntry[]): string {
  const headers = [
    'id',
    'timestamp',
    'correlationId',
    'eventType',
    'severity',
    'status',
    'actorId',
    'actorEmail',
    'actorRole',
    'ip',
    'targetType',
    'targetId',
    'details'
  ];
  const lines = [headers.join(',')];
  for (const log of logs) {
    lines.push(
      [
        log.id,
        log.timestamp,
        log.correlationId,
        log.eventType,
        log.severity,
        log.status,
        log.actorId,
        log.actorEmail,
        log.actorRole,
        log.ip,
        log.targetType,
        log.targetId,
        log.details ? JSON.stringify(log.details) : ''
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }
  return lines.join('\r\n') + '\r\n';
}
