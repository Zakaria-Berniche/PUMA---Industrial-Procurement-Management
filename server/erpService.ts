import crypto from 'crypto';
import type Database from 'better-sqlite3';
import { z } from 'zod';
import { decryptSecret, encryptSecret, isEncryptedSecret } from './crypto.js';
import { recordSecurityAudit } from './auditLog.js';

export interface ErpStoredConfig {
  enabled: boolean;
  provider: 'odoo' | 'webhook' | 'csv';
  baseUrl: string;
  database: string;
  username: string;
  apiKeyEncrypted?: string;
  syncPurchaseOrders: boolean;
  syncStockCheck: boolean;
  syncInvoices: boolean;
  autoPushOnBcStep: boolean;
  syncIntervalMinutes: number;
  lastSyncAt?: string;
  lastSyncStatus?: 'ok' | 'error' | 'never';
}

export interface ErpPublicConfig extends Omit<ErpStoredConfig, 'apiKeyEncrypted'> {
  hasApiKey: boolean;
}

export interface ErpSyncLogEntry {
  id: string;
  timestamp: string;
  direction: 'push' | 'pull' | 'test';
  entityType: string;
  entityId: string;
  status: 'success' | 'error' | 'simulated';
  message: string;
  externalRef?: string;
}

/**
 * C6 (Anti-SSRF): Rejects loopback, link-local / cloud metadata endpoints, embedded credentials,
 * and enforces optional ERP_ALLOWED_HOSTS allowlist.
 */
export function isSafeErpUrl(rawUrl: string): boolean {
  if (!rawUrl) return true;
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
  if (parsed.username || parsed.password) return false;

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return false;

  // Block loopback, unspecified, link-local and cloud metadata hosts
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host === '::' ||
    host.startsWith('127.') ||
    host.startsWith('169.254.') ||
    host.startsWith('fe80:') ||
    host === 'metadata.google.internal' ||
    host === 'metadata.goog'
  ) {
    return false;
  }

  const allowlistRaw = (process.env.ERP_ALLOWED_HOSTS || '').trim();
  if (allowlistRaw) {
    const allowed = allowlistRaw
      .split(',')
      .map((h) => h.trim().toLowerCase())
      .filter(Boolean);
    if (allowed.length > 0 && !allowed.includes(host)) {
      return false;
    }
  }

  return true;
}

export const erpConfigUpdateSchema = z
  .object({
    enabled: z.boolean(),
    provider: z.enum(['odoo', 'webhook', 'csv']),
    baseUrl: z
      .string()
      .trim()
      .max(500)
      .refine((v) => v === '' || /^https?:\/\/.+/i.test(v), 'L’URL ERP doit commencer par http:// ou https://')
      .refine((v) => isSafeErpUrl(v), 'URL ERP refusée par la politique anti-SSRF (hôte interne/loopback interdit)'),
    database: z.string().trim().max(150).default(''),
    username: z.string().trim().max(200).default(''),
    apiKey: z.string().max(500).optional(), // Write-only
    clearApiKey: z.boolean().optional(),
    syncPurchaseOrders: z.boolean(),
    syncStockCheck: z.boolean(),
    syncInvoices: z.boolean(),
    autoPushOnBcStep: z.boolean(),
    syncIntervalMinutes: z.number().int().min(5).max(1440)
  })
  .strict();

export function createDefaultErpConfig(): ErpStoredConfig {
  return {
    enabled: false,
    provider: 'odoo',
    baseUrl: '',
    database: '',
    username: '',
    syncPurchaseOrders: true,
    syncStockCheck: true,
    syncInvoices: true,
    autoPushOnBcStep: false,
    syncIntervalMinutes: 60,
    lastSyncStatus: 'never'
  };
}

export function getErpConfig(db: Database.Database): ErpStoredConfig {
  const row = db.prepare(`SELECT data FROM settings WHERE id = 'erp_connector_config'`).get() as
    | { data: string }
    | undefined;
  if (!row) return createDefaultErpConfig();
  try {
    const parsed = JSON.parse(row.data) as Partial<ErpStoredConfig>;
    return {
      ...createDefaultErpConfig(),
      ...parsed
    };
  } catch {
    return createDefaultErpConfig();
  }
}

export function getPublicErpConfig(db: Database.Database): ErpPublicConfig {
  const cfg = getErpConfig(db);
  const { apiKeyEncrypted, ...rest } = cfg;
  return {
    ...rest,
    hasApiKey: Boolean(apiKeyEncrypted && isEncryptedSecret(apiKeyEncrypted))
  };
}

export function saveErpConfig(
  db: Database.Database,
  input: z.infer<typeof erpConfigUpdateSchema>,
  jwtSecret: string,
  actor: { id: string; email: string; role: string; ip?: string | null }
): ErpPublicConfig {
  const existing = getErpConfig(db);
  let apiKeyEncrypted = existing.apiKeyEncrypted;

  if (input.clearApiKey) {
    apiKeyEncrypted = undefined;
  } else if (typeof input.apiKey === 'string' && input.apiKey.trim().length > 0) {
    apiKeyEncrypted = encryptSecret(input.apiKey.trim(), jwtSecret);
  }

  const next: ErpStoredConfig = {
    enabled: input.enabled,
    provider: input.provider,
    baseUrl: input.baseUrl,
    database: input.database,
    username: input.username,
    apiKeyEncrypted,
    syncPurchaseOrders: input.syncPurchaseOrders,
    syncStockCheck: input.syncStockCheck,
    syncInvoices: input.syncInvoices,
    autoPushOnBcStep: input.autoPushOnBcStep,
    syncIntervalMinutes: input.syncIntervalMinutes,
    lastSyncAt: existing.lastSyncAt,
    lastSyncStatus: existing.lastSyncStatus ?? 'never'
  };

  db.prepare(`INSERT OR REPLACE INTO settings (id, data) VALUES ('erp_connector_config', ?)`).run(JSON.stringify(next));

  recordSecurityAudit(db, {
    eventType: 'ERP_CONFIG_UPDATED',
    severity: 'warning',
    status: 'success',
    actorId: actor.id,
    actorEmail: actor.email,
    actorRole: actor.role,
    ip: actor.ip ?? null,
    targetType: 'erp_connector_config',
    targetId: 'erp_connector_config',
    details: {
      enabled: next.enabled,
      provider: next.provider,
      baseUrl: next.baseUrl,
      database: next.database,
      hasApiKey: Boolean(apiKeyEncrypted)
    }
  });

  return getPublicErpConfig(db);
}

export function recordErpSyncLog(db: Database.Database, entry: Omit<ErpSyncLogEntry, 'id' | 'timestamp'>): ErpSyncLogEntry {
  const full: ErpSyncLogEntry = {
    id: `erp_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
    timestamp: new Date().toISOString(),
    ...entry
  };
  db.prepare(
    `INSERT INTO erp_sync_logs (id, timestamp, direction, entityType, entityId, status, data)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(full.id, full.timestamp, full.direction, full.entityType, full.entityId, full.status, JSON.stringify(full));
  return full;
}

export function getRecentErpSyncLogs(db: Database.Database, limit = 50): ErpSyncLogEntry[] {
  const safeLimit = Math.min(200, Math.max(1, limit));
  const rows = db
    .prepare(`SELECT data FROM erp_sync_logs ORDER BY timestamp DESC LIMIT ?`)
    .all(safeLimit) as Array<{ data: string }>;
  return rows
    .map((r) => {
      try {
        return JSON.parse(r.data) as ErpSyncLogEntry;
      } catch {
        return null;
      }
    })
    .filter((item): item is ErpSyncLogEntry => item !== null);
}

export async function testErpConnection(
  db: Database.Database,
  jwtSecret: string
): Promise<{ ok: boolean; status: 'success' | 'error' | 'simulated'; message: string }> {
  const cfg = getErpConfig(db);
  if (!cfg.enabled) {
    const msg = 'Connecteur ERP désactivé : activez-le dans les réglages pour lancer un test réseau.';
    recordErpSyncLog(db, { direction: 'test', entityType: 'connector', entityId: cfg.provider, status: 'simulated', message: msg });
    return { ok: true, status: 'simulated', message: msg };
  }

  if (cfg.provider === 'csv') {
    const msg = 'Mode passerelle CSV / JSON local prêt (aucun serveur distant requis).';
    recordErpSyncLog(db, { direction: 'test', entityType: 'connector', entityId: 'csv', status: 'success', message: msg });
    updateErpLastSync(db, 'ok');
    return { ok: true, status: 'success', message: msg };
  }

  if (!cfg.baseUrl || !isSafeErpUrl(cfg.baseUrl)) {
    const msg = !cfg.baseUrl
      ? 'URL du serveur ERP manquante.'
      : 'URL du serveur ERP refusée par la politique anti-SSRF.';
    recordErpSyncLog(db, { direction: 'test', entityType: 'connector', entityId: cfg.provider, status: 'error', message: msg });
    updateErpLastSync(db, 'error');
    return { ok: false, status: 'error', message: msg };
  }

  try {
    const apiKey = cfg.apiKeyEncrypted ? decryptSecret(cfg.apiKeyEncrypted, jwtSecret) : '';
    const endpoint = cfg.provider === 'odoo' ? `${cfg.baseUrl.replace(/\/+$/, '')}/jsonrpc` : cfg.baseUrl;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);

    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {})
        },
        body:
          cfg.provider === 'odoo'
            ? JSON.stringify({
                jsonrpc: '2.0',
                method: 'call',
                params: { service: 'common', method: 'version', args: [] },
                id: Date.now()
              })
            : JSON.stringify({ event: 'puma.ping', timestamp: new Date().toISOString() }),
        signal: controller.signal
      });
      clearTimeout(timer);

      if (!response.ok) {
        const msg = `Serveur ERP joignable mais réponse HTTP ${response.status}.`;
        recordErpSyncLog(db, { direction: 'test', entityType: 'connector', entityId: cfg.provider, status: 'error', message: msg });
        updateErpLastSync(db, 'error');
        return { ok: false, status: 'error', message: msg };
      }

      const msg = `Connexion ${cfg.provider.toUpperCase()} validée (${endpoint}).`;
      recordErpSyncLog(db, { direction: 'test', entityType: 'connector', entityId: cfg.provider, status: 'success', message: msg });
      updateErpLastSync(db, 'ok');
      return { ok: true, status: 'success', message: msg };
    } finally {
      clearTimeout(timer);
    }
  } catch (err) {
    // C20: Do not leak raw network/system error message to client
    const correlationId = crypto.randomUUID();
    const isAbort = err instanceof Error && err.name === 'AbortError';
    console.error(`[ERP_TEST_ERROR][${correlationId}]`, err);
    const msg = `Échec connexion ${cfg.provider.toUpperCase()} (${isAbort ? 'TIMEOUT' : 'NETWORK_ERROR'}, réf. : ${correlationId}).`;
    recordErpSyncLog(db, { direction: 'test', entityType: 'connector', entityId: cfg.provider, status: 'error', message: msg });
    updateErpLastSync(db, 'error');
    return { ok: false, status: 'error', message: msg };
  }
}

function updateErpLastSync(db: Database.Database, status: 'ok' | 'error'): void {
  const cfg = getErpConfig(db);
  cfg.lastSyncAt = new Date().toISOString();
  cfg.lastSyncStatus = status;
  db.prepare(`INSERT OR REPLACE INTO settings (id, data) VALUES ('erp_connector_config', ?)`).run(JSON.stringify(cfg));
}

export async function pushTaskToErp(
  db: Database.Database,
  jwtSecret: string,
  task: {
    id: string;
    title: string;
    internalReference?: string;
    supplierName?: string;
    quoteAmount?: number;
    currency?: string;
    siteId: string;
    department: string;
  }
): Promise<{ ok: boolean; externalRef: string; status: 'success' | 'error' | 'simulated'; message: string }> {
  const cfg = getErpConfig(db);
  const generatedRef = task.internalReference || `ODOO-PO-${task.id.slice(-6).toUpperCase()}`;

  if (!cfg.enabled || cfg.provider === 'csv' || !cfg.baseUrl) {
    const msg = `Export ERP préparé (${generatedRef}) — mode ${cfg.enabled ? cfg.provider.toUpperCase() : 'local / simulation'}.`;
    recordErpSyncLog(db, {
      direction: 'push',
      entityType: 'objective',
      entityId: task.id,
      status: cfg.enabled && cfg.provider === 'csv' ? 'success' : 'simulated',
      message: msg,
      externalRef: generatedRef
    });
    updateErpLastSync(db, 'ok');
    return {
      ok: true,
      externalRef: generatedRef,
      status: cfg.enabled && cfg.provider === 'csv' ? 'success' : 'simulated',
      message: msg
    };
  }

  if (!isSafeErpUrl(cfg.baseUrl)) {
    const msg = 'Synchronisation ERP refusée : hôte non autorisé par la politique anti-SSRF.';
    recordErpSyncLog(db, { direction: 'push', entityType: 'objective', entityId: task.id, status: 'error', message: msg });
    updateErpLastSync(db, 'error');
    return { ok: false, externalRef: generatedRef, status: 'error', message: msg };
  }

  try {
    const apiKey = cfg.apiKeyEncrypted ? decryptSecret(cfg.apiKeyEncrypted, jwtSecret) : '';
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const response = await fetch(cfg.baseUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {})
        },
        body: JSON.stringify({
          event: 'puma.objective.sync',
          database: cfg.database,
          payload: task
        }),
        signal: controller.signal
      });
      clearTimeout(timer);
      if (!response.ok) {
        const msg = `Erreur synchronisation ERP (HTTP ${response.status})`;
        recordErpSyncLog(db, {
          direction: 'push',
          entityType: 'objective',
          entityId: task.id,
          status: 'error',
          message: msg
        });
        updateErpLastSync(db, 'error');
        return { ok: false, externalRef: generatedRef, status: 'error', message: msg };
      }

      const msg = `Dossier synchronisé avec ${cfg.provider.toUpperCase()} (${generatedRef}).`;
      recordErpSyncLog(db, {
        direction: 'push',
        entityType: 'objective',
        entityId: task.id,
        status: 'success',
        message: msg,
        externalRef: generatedRef
      });
      updateErpLastSync(db, 'ok');
      return { ok: true, externalRef: generatedRef, status: 'success', message: msg };
    } finally {
      clearTimeout(timer);
    }
  } catch (err) {
    // C20: Never expose raw internal network errors to client
    const correlationId = crypto.randomUUID();
    const isAbort = err instanceof Error && err.name === 'AbortError';
    console.error(`[ERP_PUSH_ERROR][${correlationId}]`, err);
    const msg = `Échec push ERP (${isAbort ? 'TIMEOUT' : 'NETWORK_ERROR'}, réf. : ${correlationId}).`;
    recordErpSyncLog(db, {
      direction: 'push',
      entityType: 'objective',
      entityId: task.id,
      status: 'error',
      message: msg
    });
    updateErpLastSync(db, 'error');
    return { ok: false, externalRef: generatedRef, status: 'error', message: msg };
  }
}
