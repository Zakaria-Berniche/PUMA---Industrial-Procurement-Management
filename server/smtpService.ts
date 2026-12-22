import crypto from 'crypto';
import fs from 'fs';
import nodemailer, { type SendMailOptions, type TransportConfig } from 'nodemailer';
import type Database from 'better-sqlite3';
import { z } from 'zod';
import { decryptSecret, encryptSecret, isEncryptedSecret } from './crypto.js';
import { sanitizeUserRow, type UserDbRow } from './db.js';
import { recordSecurityAudit } from './auditLog.js';

export interface SmtpTransporterLike {
  verify(): Promise<boolean>;
  sendMail(mailOptions: SendMailOptions): Promise<unknown>;
}

export type SmtpTransporterFactory = (options: TransportConfig | Record<string, unknown>) => SmtpTransporterLike;

export const defaultSmtpTransporterFactory: SmtpTransporterFactory = (options) =>
  nodemailer.createTransport(options as TransportConfig);

export interface SmtpStoredConfig {
  enabled: boolean;
  host: string;
  port: number;
  security: 'smtps' | 'starttls';
  caFile: string;
  caPem: string;
  authEnabled: boolean;
  user: string;
  passwordEncrypted?: string;
  fromAddress: string;
  fromName: string;
  maxEmailsPerHourPerUser: number;
  maxRetries: number;
}

export interface SmtpPublicConfig extends Omit<SmtpStoredConfig, 'passwordEncrypted'> {
  hasPassword: boolean;
  passwordSource: 'env' | 'db' | 'none';
  envOverrides: string[];
}

const CRLF_REGEX = /[\r\n]/;

export function assertNoHeaderInjection(value: string, fieldName: string): void {
  if (CRLF_REGEX.test(value)) {
    throw new Error(`Caractère CR/LF interdit dans le champ ${fieldName}`);
  }
}

export const smtpConfigUpdateSchema = z
  .object({
    enabled: z.boolean(),
    host: z
      .string()
      .trim()
      .max(255)
      .refine((v) => !CRLF_REGEX.test(v), 'Hôte SMTP invalide'),
    port: z.number().int().min(1).max(65535),
    security: z.enum(['smtps', 'starttls']),
    caFile: z.string().trim().max(500).default(''),
    caPem: z.string().max(32_000).default(''),
    authEnabled: z.boolean(),
    user: z.string().trim().max(256).default(''),
    password: z.string().max(500).optional(), // Write-only
    clearPassword: z.boolean().optional(),
    fromAddress: z
      .string()
      .trim()
      .max(256)
      .refine((v) => v === '' || (z.string().email().safeParse(v).success && !CRLF_REGEX.test(v)), 'Adresse From invalide'),
    fromName: z
      .string()
      .trim()
      .max(120)
      .refine((v) => !CRLF_REGEX.test(v), 'Nom expéditeur invalide'),
    maxEmailsPerHourPerUser: z.number().int().min(1).max(500),
    maxRetries: z.number().int().min(1).max(5)
  })
  .strict();

export function createDefaultSmtpConfig(): SmtpStoredConfig {
  return {
    enabled: false,
    host: '',
    port: 587,
    security: 'starttls',
    caFile: '',
    caPem: '',
    authEnabled: false,
    user: '',
    fromAddress: 'no-reply@grupopuma-dz.com',
    fromName: 'PUMA Notifications',
    maxEmailsPerHourPerUser: 30,
    maxRetries: 3
  };
}

function readSecretFromEnvOrFile(envVar: string, fileEnvVar: string): string {
  const direct = (process.env[envVar] || '').trim();
  if (direct) return direct;
  const filePath = (process.env[fileEnvVar] || '').trim();
  if (filePath && fs.existsSync(filePath)) {
    return fs.readFileSync(filePath, 'utf8').trim();
  }
  return '';
}

export function getSmtpConfig(db: Database.Database): {
  config: SmtpStoredConfig;
  envOverrides: string[];
  envPassword: string;
} {
  const defaults = createDefaultSmtpConfig();
  const row = db.prepare(`SELECT data FROM settings WHERE id = 'smtp_config'`).get() as { data: string } | undefined;
  let stored: Partial<SmtpStoredConfig> = {};
  if (row) {
    try {
      stored = JSON.parse(row.data) as Partial<SmtpStoredConfig>;
    } catch {
      stored = {};
    }
  }

  const config: SmtpStoredConfig = {
    ...defaults,
    ...stored
  };

  const envOverrides: string[] = [];
  if (process.env.SMTP_HOST) {
    config.host = process.env.SMTP_HOST.trim();
    config.enabled = true;
    envOverrides.push('SMTP_HOST');
  }
  if (process.env.SMTP_PORT) {
    const port = Number(process.env.SMTP_PORT);
    if (Number.isFinite(port) && port >= 1 && port <= 65535) {
      config.port = Math.floor(port);
      envOverrides.push('SMTP_PORT');
    }
  }
  if (process.env.SMTP_SECURE !== undefined && process.env.SMTP_SECURE !== '') {
    config.security = process.env.SMTP_SECURE === 'true' ? 'smtps' : 'starttls';
    envOverrides.push('SMTP_SECURE');
  }
  if (process.env.SMTP_CA_FILE) {
    config.caFile = process.env.SMTP_CA_FILE.trim();
    envOverrides.push('SMTP_CA_FILE');
  }
  if (process.env.SMTP_USER) {
    config.user = process.env.SMTP_USER.trim();
    config.authEnabled = true;
    envOverrides.push('SMTP_USER');
  }
  if (process.env.SMTP_FROM) {
    config.fromAddress = process.env.SMTP_FROM.trim();
    envOverrides.push('SMTP_FROM');
  }

  const envPassword = readSecretFromEnvOrFile('SMTP_PASS', 'SMTP_PASS_FILE');
  if (envPassword) {
    envOverrides.push('SMTP_PASS');
  }

  return { config, envOverrides, envPassword };
}

export function getPublicSmtpConfig(db: Database.Database): SmtpPublicConfig {
  const { config, envOverrides, envPassword } = getSmtpConfig(db);
  const hasDbSecret = isEncryptedSecret(config.passwordEncrypted);
  const { passwordEncrypted: _ignored, ...rest } = config;
  void _ignored;

  return {
    ...rest,
    hasPassword: Boolean(envPassword || hasDbSecret),
    passwordSource: envPassword ? 'env' : hasDbSecret ? 'db' : 'none',
    envOverrides
  };
}

export function saveSmtpConfig(
  db: Database.Database,
  input: z.infer<typeof smtpConfigUpdateSchema>,
  keyMaterial: string
): SmtpPublicConfig {
  const { config: existing } = getSmtpConfig(db);

  if (input.enabled) {
    if (!input.host) throw new Error('Hôte SMTP requis lorsque le relais est activé');
    if (!input.fromAddress) throw new Error('Adresse expéditeur From requise');
  }

  let passwordEncrypted = existing.passwordEncrypted;
  if (input.clearPassword) {
    passwordEncrypted = undefined;
  } else if (input.password && input.password.length > 0) {
    passwordEncrypted = encryptSecret(input.password, keyMaterial);
  }

  const nextStored: SmtpStoredConfig = {
    enabled: input.enabled,
    host: input.host,
    port: input.port,
    security: input.security,
    caFile: input.caFile,
    caPem: input.caPem,
    authEnabled: input.authEnabled,
    user: input.user,
    passwordEncrypted,
    fromAddress: input.fromAddress,
    fromName: input.fromName || 'PUMA Notifications',
    maxEmailsPerHourPerUser: input.maxEmailsPerHourPerUser,
    maxRetries: input.maxRetries
  };

  db.prepare(`INSERT OR REPLACE INTO settings (id, data) VALUES ('smtp_config', ?)`).run(JSON.stringify(nextStored));
  return getPublicSmtpConfig(db);
}

function buildTransportOptions(config: SmtpStoredConfig, resolvedPassword: string) {
  const tls: Record<string, unknown> = {
    rejectUnauthorized: true,
    minVersion: 'TLSv1.2'
  };
  if (config.caPem && config.caPem.trim()) {
    tls.ca = config.caPem.trim();
  } else if (config.caFile && config.caFile.trim()) {
    if (!fs.existsSync(config.caFile.trim())) {
      throw new Error(`Certificat CA SMTP introuvable : ${config.caFile}`);
    }
    tls.ca = fs.readFileSync(config.caFile.trim());
  }

  return {
    host: config.host,
    port: config.port,
    secure: config.security === 'smtps',
    requireTLS: config.security === 'starttls',
    tls,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    ...(config.authEnabled && config.user
      ? {
          auth: {
            user: config.user,
            pass: resolvedPassword
          }
        }
      : {})
  };
}

function resolveSmtpPassword(config: SmtpStoredConfig, envPassword: string, keyMaterial: string): string {
  if (envPassword) return envPassword;
  if (config.passwordEncrypted) return decryptSecret(config.passwordEncrypted, keyMaterial);
  return '';
}

/**
 * §4.3 & §4.4: Enqueues a notification email using ONLY the recipient's synced DB/AD email address.
 * Never accepts arbitrary external email input; enforces per-user hourly quota and CR/LF rejection.
 */
export function enqueueNotificationEmail(
  db: Database.Database,
  params: {
    recipientUserId: string;
    replyToEmail?: string;
    type: string;
    subject: string;
    bodyText: string;
    relatedTaskId?: string;
  }
): { queued: boolean; id?: string; reason?: string } {
  const { config } = getSmtpConfig(db);
  if (!config.enabled || !config.host || !config.fromAddress) {
    return { queued: false, reason: 'smtp_disabled' };
  }

  const userRow = db.prepare(`SELECT * FROM users WHERE id = ?`).get(params.recipientUserId) as UserDbRow | undefined;
  if (!userRow || userRow.isActive === 0) {
    return { queued: false, reason: 'recipient_inactive' };
  }

  const recipient = sanitizeUserRow(userRow);
  if (recipient.notificationPreferences?.email === false) {
    return { queued: false, reason: 'email_preference_disabled' };
  }

  const emailCheck = z.string().email().safeParse(recipient.email);
  if (!emailCheck.success) {
    return { queued: false, reason: 'invalid_recipient_email' };
  }

  assertNoHeaderInjection(params.subject, 'subject');
  assertNoHeaderInjection(recipient.email, 'to');
  if (params.replyToEmail) {
    assertNoHeaderInjection(params.replyToEmail, 'replyTo');
  }

  // Enforce hourly rate limit per recipient
  const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const sentLastHour = (
    db
      .prepare(`SELECT count(*) as count FROM email_queue WHERE recipientUserId = ? AND createdAt >= ?`)
      .get(recipient.id, oneHourAgo) as { count: number }
  ).count;

  if (sentLastHour >= config.maxEmailsPerHourPerUser) {
    return { queued: false, reason: 'hourly_quota_exceeded' };
  }

  const id = `mail_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO email_queue (id, recipientUserId, recipientEmail, replyToEmail, type, subject, bodyText, relatedTaskId, status, attempts, maxAttempts, nextRetryAt, createdAt)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', 0, ?, ?, ?)`
  ).run(
    id,
    recipient.id,
    recipient.email,
    params.replyToEmail && z.string().email().safeParse(params.replyToEmail).success ? params.replyToEmail : null,
    params.type,
    params.subject,
    params.bodyText,
    params.relatedTaskId ?? null,
    config.maxRetries,
    now,
    now
  );

  return { queued: true, id };
}

interface EmailQueueRow {
  id: string;
  recipientEmail: string;
  replyToEmail: string | null;
  type: string;
  subject: string;
  bodyText: string;
  attempts: number;
  maxAttempts: number;
}

export async function processEmailQueue(
  db: Database.Database,
  keyMaterial: string,
  transporterFactory: SmtpTransporterFactory = defaultSmtpTransporterFactory
): Promise<{ sent: number; failed: number }> {
  const { config, envPassword } = getSmtpConfig(db);
  if (!config.enabled || !config.host || !config.fromAddress) {
    return { sent: 0, failed: 0 };
  }

  const now = new Date().toISOString();
  const pending = db
    .prepare(
      `SELECT id, recipientEmail, replyToEmail, type, subject, bodyText, attempts, maxAttempts
       FROM email_queue
       WHERE status = 'pending' AND (nextRetryAt IS NULL OR nextRetryAt <= ?)
       ORDER BY createdAt ASC
       LIMIT 20`
    )
    .all(now) as EmailQueueRow[];

  if (pending.length === 0) {
    return { sent: 0, failed: 0 };
  }

  const resolvedPassword = resolveSmtpPassword(config, envPassword, keyMaterial);
  const transporter = transporterFactory(buildTransportOptions(config, resolvedPassword));

  let sent = 0;
  let failed = 0;

  for (const item of pending) {
    const attemptNum = item.attempts + 1;
    try {
      assertNoHeaderInjection(item.subject, 'subject');
      assertNoHeaderInjection(item.recipientEmail, 'to');
      if (item.replyToEmail) assertNoHeaderInjection(item.replyToEmail, 'replyTo');

      await transporter.sendMail({
        from: `"${config.fromName}" <${config.fromAddress}>`,
        to: item.recipientEmail,
        ...(item.replyToEmail ? { replyTo: item.replyToEmail } : {}),
        subject: item.subject,
        text: item.bodyText
      });

      const doneAt = new Date().toISOString();
      db.prepare(`UPDATE email_queue SET status = 'sent', attempts = ?, sentAt = ?, lastError = NULL WHERE id = ?`).run(
        attemptNum,
        doneAt,
        item.id
      );
      db.prepare(
        `INSERT INTO email_logs (id, type, recipientEmail, status, errorCode, createdAt) VALUES (?, ?, ?, 'sent', NULL, ?)`
      ).run(`elog_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`, item.type, item.recipientEmail, doneAt);
      recordSecurityAudit(db, {
        eventType: 'EMAIL_SENT',
        severity: 'info',
        status: 'success',
        targetType: 'email',
        targetId: item.id,
        details: { type: item.type, recipientEmail: item.recipientEmail }
      });
      sent++;
    } catch (err) {
      const errorCode =
        err && typeof err === 'object' && 'code' in err ? String((err as { code?: unknown }).code) : 'SMTP_ERROR';
      const isFinal = attemptNum >= item.maxAttempts;
      const nextRetry = isFinal ? null : new Date(Date.now() + attemptNum * 60_000).toISOString();

      db.prepare(
        `UPDATE email_queue SET status = ?, attempts = ?, nextRetryAt = ?, lastError = ? WHERE id = ?`
      ).run(isFinal ? 'failed' : 'pending', attemptNum, nextRetry, errorCode, item.id);

      db.prepare(
        `INSERT INTO email_logs (id, type, recipientEmail, status, errorCode, createdAt) VALUES (?, ?, ?, ?, ?, ?)`
      ).run(
        `elog_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
        item.type,
        item.recipientEmail,
        isFinal ? 'failed' : 'retry_scheduled',
        errorCode,
        new Date().toISOString()
      );
      recordSecurityAudit(db, {
        eventType: 'EMAIL_FAILED',
        severity: isFinal ? 'warning' : 'info',
        status: 'failure',
        targetType: 'email',
        targetId: item.id,
        details: { type: item.type, recipientEmail: item.recipientEmail, errorCode, attempt: attemptNum, isFinal }
      });
      failed++;
    }
  }

  return { sent, failed };
}

/**
 * Admin-only SMTP test: always sends ONLY to the logged-in Admin's own email address in DB (never arbitrary toEmail).
 */
export async function sendAdminTestEmail(
  db: Database.Database,
  adminUser: { email: string; name: string },
  candidateInput: z.infer<typeof smtpConfigUpdateSchema>,
  keyMaterial: string,
  transporterFactory: SmtpTransporterFactory = defaultSmtpTransporterFactory
): Promise<{ ok: boolean; message: string }> {
  const { config: existing, envPassword } = getSmtpConfig(db);
  const resolvedPassword =
    candidateInput.password && candidateInput.password.length > 0
      ? candidateInput.password
      : resolveSmtpPassword(existing, envPassword, keyMaterial);

  if (!candidateInput.host || !candidateInput.fromAddress) {
    return { ok: false, message: 'Hôte SMTP et adresse From requis pour le test.' };
  }

  assertNoHeaderInjection(adminUser.email, 'to');
  assertNoHeaderInjection(candidateInput.fromAddress, 'from');

  const testConfig: SmtpStoredConfig = {
    ...createDefaultSmtpConfig(),
    ...candidateInput,
    enabled: true
  };

  try {
    const transporter = transporterFactory(buildTransportOptions(testConfig, resolvedPassword));
    await transporter.verify();
    await transporter.sendMail({
      from: `"${testConfig.fromName}" <${testConfig.fromAddress}>`,
      to: adminUser.email,
      replyTo: adminUser.email,
      subject: '[PUMA] Test de configuration du relais SMTP central',
      text: `Bonjour ${adminUser.name},\n\nCeci est un message de vérification du relais SMTP central PUMA.\nSi vous recevez cet email, la configuration TLS et le relais sont opérationnels.\n\nPUMA Industrial Task Management`
    });

    db.prepare(
      `INSERT INTO email_logs (id, type, recipientEmail, status, errorCode, createdAt) VALUES (?, 'SMTP_TEST', ?, 'sent', NULL, ?)`
    ).run(`elog_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`, adminUser.email, new Date().toISOString());
    recordSecurityAudit(db, {
      eventType: 'EMAIL_SENT',
      severity: 'info',
      status: 'success',
      actorEmail: adminUser.email,
      targetType: 'smtp_test',
      details: { recipientEmail: adminUser.email }
    });

    return { ok: true, message: `Email de test envoyé avec succès à ${adminUser.email}.` };
  } catch (err) {
    const errorCode =
      err && typeof err === 'object' && 'code' in err ? String((err as { code?: unknown }).code) : 'SMTP_ERROR';
    db.prepare(
      `INSERT INTO email_logs (id, type, recipientEmail, status, errorCode, createdAt) VALUES (?, 'SMTP_TEST', ?, 'failed', ?, ?)`
    ).run(`elog_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`, adminUser.email, errorCode, new Date().toISOString());
    recordSecurityAudit(db, {
      eventType: 'EMAIL_FAILED',
      severity: 'warning',
      status: 'failure',
      actorEmail: adminUser.email,
      targetType: 'smtp_test',
      details: { recipientEmail: adminUser.email, errorCode }
    });

    // Never expose SMTP credentials or sensitive internal stack details
    return { ok: false, message: `Échec du test SMTP (code : ${errorCode}). Vérifiez l'hôte, le port et le certificat TLS.` };
  }
}

export function getRecentEmailLogs(db: Database.Database, limit = 50) {
  return db
    .prepare(`SELECT id, type, recipientEmail, status, errorCode, createdAt FROM email_logs ORDER BY createdAt DESC LIMIT ?`)
    .all(Math.min(200, Math.max(1, limit)));
}
