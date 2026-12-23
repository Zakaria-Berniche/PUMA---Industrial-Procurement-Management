import express, { type NextFunction, type Request, type Response } from 'express';
import bcrypt from 'bcryptjs';
import cookieParser from 'cookie-parser';
import crypto from 'crypto';
import fs from 'fs';
import helmet from 'helmet';
import jwt from 'jsonwebtoken';
import path from 'path';
import { rateLimit } from 'express-rate-limit';
import type Database from 'better-sqlite3';
import {
  sanitizeUserRow,
  stripForbiddenUserFields,
  toDirectoryUser,
  type UserDbRow
} from './db.js';
import {
  canAccessTask,
  getEffectivePermissions,
  getRbacPolicy,
  getUserScope,
  hasPermission,
  saveRbacPolicy,
  type PermissionAction,
  type SafeUser
} from './rbac.js';
import {
  adminCreateUserSchema,
  adminResetPasswordSchema,
  adminUpdateUserSchema,
  changePasswordSchema,
  comparisonMatrixSchema,
  duplicateTaskOptionsSchema,
  loginSchema,
  notificationUpdateSchema,
  PROTECTED_USER_FIELDS,
  rbacPolicyUpdateSchema,
  recurrenceUpdateSchema,
  selfProfileUpdateSchema,
  SETTINGS_SCHEMAS,
  siteSchema,
  taskConfigurationSchema,
  taskSchema,
  workflowTemplateSchema
} from './schemas.js';
import { SSEBroker } from './sse.js';
import { dispatchServerNotification, handleTaskCreatedNotifications, handleTaskUpdatedNotifications } from './notifications.js';
import { validateTaskUpdateTransitions } from './workflowStateMachine.js';
import { normalizeLegacyCategory } from './workflowTemplatesSeed.js';
import { resolveBusinessRulesConfig, type BusinessRulesConfigServer } from './businessConfig.js';
import {
  buildClonedTaskRecord,
  computeNextOccurrenceDate,
  type GenericTaskRecord
} from './recurrenceEngine.js';
import { executeRecurrenceForTask } from './slaScheduler.js';
import {
  buildTaskSearchText,
  findSimilarOperations,
  normalizeDescription,
  normalizeForSearch,
  normalizeOperationTitle,
  normalizeShortText,
  resolveInputGovernanceConfig,
  validateOperationDescription,
  validateOperationTitle,
  type InputGovernanceConfig
} from './textNormalization.js';
import {
  authenticateWithLdap,
  defaultLdapClientFactory,
  getLdapConfig,
  getPublicLdapConfig,
  ldapConfigUpdateSchema,
  saveLdapConfig,
  syncLdapUsers,
  testLdapConnection,
  validateLdapConfigForRuntime,
  type LdapClientFactory
} from './ldapService.js';
import {
  defaultSmtpTransporterFactory,
  getPublicSmtpConfig,
  getRecentEmailLogs,
  processEmailQueue,
  saveSmtpConfig,
  sendAdminTestEmail,
  smtpConfigUpdateSchema,
  type SmtpTransporterFactory
} from './smtpService.js';
import { formatSecurityAuditLogsCsv, querySecurityAuditLogs, recordSecurityAudit } from './auditLog.js';
import { registerBusinessRoutes } from './businessRoutes.js';

// Pre-computed dummy bcrypt hash for constant-time rejection of unknown emails (C16)
const DUMMY_BCRYPT_HASH = bcrypt.hashSync('puma_dummy_constant_time_value_do_not_use', 12);

const FORBIDDEN_DEFAULT_SECRETS = new Set([
  'super_puma_secret_key_2026',
  'CHANGE_ME_GENERATE_AT_LEAST_32_CHARS_RANDOM_HEX_SECRET',
  'secret',
  'changeme'
]);

const PUBLIC_SETTINGS_KEYS = new Set([
  'company_info',
  'global_rules',
  'report_config',
  'analysis_settings',
  'input_governance',
  'business_rules_config',
  'supplier_governance_config',
  'comex_config',
  'budget_match_config'
]);

const BUSINESS_MODULE_SETTINGS_KEYS = new Set([
  'business_rules_config',
  'supplier_governance_config',
  'comex_config',
  'budget_match_config'
]);

const ACCESS_TOKEN_TTL = '15m';
const ACCESS_TOKEN_TTL_SECONDS = 900;
const REFRESH_TOKEN_TTL_MS = 8 * 60 * 60 * 1000; // 8h max (C7)
const REFRESH_COOKIE_NAME = 'puma_refresh';
const SSE_TICKET_TTL_MS = 30_000; // 30s single-use ticket (C13)

export interface AuthenticatedRequest extends Request {
  user?: SafeUser;
  userRow?: UserDbRow;
}

/**
 * C2: Refuse startup without a strong JWT secret (>= 32 chars, no default value).
 */
export function validateJwtSecret(secret: string | undefined): string {
  const trimmed = (secret || '').trim();
  if (trimmed.length < 32 || FORBIDDEN_DEFAULT_SECRETS.has(trimmed)) {
    throw new Error(
      'CONFIGURATION INVALIDE (C2): JWT_SECRET doit être défini dans les variables d’environnement et contenir au moins 32 caractères aléatoires.'
    );
  }
  return trimmed;
}

function hashToken(raw: string): string {
  return crypto.createHash('sha256').update(raw, 'utf8').digest('hex');
}

export interface CreateAppOptions {
  db: Database.Database;
  jwtSecret: string;
  distPath?: string;
  ldapClientFactory?: LdapClientFactory;
  smtpTransporterFactory?: SmtpTransporterFactory;
  trustProxy?: boolean | number | string;
  loginRateLimit?: {
    windowMs?: number;
    maxPerIp?: number;
    maxPerAccount?: number;
  };
  refreshRateLimit?: {
    windowMs?: number;
    maxPerIp?: number;
  };
  apiRateLimit?: {
    windowMs?: number;
    maxPerIp?: number;
  };
  cookieSecure?: boolean;
  skipStartupLdapCheck?: boolean;
}

export function createApp({
  db,
  jwtSecret,
  distPath,
  ldapClientFactory = defaultLdapClientFactory,
  smtpTransporterFactory = defaultSmtpTransporterFactory,
  trustProxy,
  loginRateLimit,
  refreshRateLimit,
  apiRateLimit,
  cookieSecure,
  skipStartupLdapCheck = false
}: CreateAppOptions) {
  const validJwtSecret = validateJwtSecret(jwtSecret);

  // L1 & §4.2: Validate active LDAP configuration on app creation
  if (!skipStartupLdapCheck) {
    const { config: ldapCfg, envBindPassword } = getLdapConfig(db);
    const ldapValidation = validateLdapConfigForRuntime(
      ldapCfg,
      Boolean(envBindPassword || ldapCfg.bindPasswordEncrypted)
    );
    if (ldapValidation.plaintextWarning) {
      recordSecurityAudit(db, {
        eventType: 'LDAP_PLAINTEXT_WARNING',
        severity: 'critical',
        status: 'success',
        targetType: 'ldap_config',
        details: {
          url: ldapCfg.url,
          expiresAt: ldapCfg.plaintextExceptionExpiresAt || null
        }
      });
    }
  }

  const app = express();
  const sse = new SSEBroker();
  const sseTickets = new Map<string, { userId: string; expiresAt: number }>();

  const isSecureCookie =
    cookieSecure ?? (process.env.NODE_ENV === 'production' || process.env.COOKIE_SECURE === 'true');

  // C8: Configure trust proxy for accurate client IP detection behind reverse proxy / Nginx
  const resolvedTrustProxy =
    trustProxy !== undefined
      ? trustProxy
      : process.env.TRUST_PROXY !== undefined
        ? Number.isNaN(Number(process.env.TRUST_PROXY))
          ? process.env.TRUST_PROXY === 'true'
          : Number(process.env.TRUST_PROXY)
        : 1;
  app.set('trust proxy', resolvedTrustProxy);

  // C12: Helmet with strict CSP (no 'unsafe-inline', no 'unsafe-eval')
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", 'https://fonts.googleapis.com'],
          fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
          imgSrc: ["'self'", 'data:', 'https://ui-avatars.com', 'https://api.dicebear.com'],
          connectSrc: ["'self'"],
          objectSrc: ["'none'"],
          frameAncestors: ["'none'"],
          baseUri: ["'self'"],
          formAction: ["'self'"]
        }
      },
      crossOriginEmbedderPolicy: false
    })
  );

  app.use(cookieParser());

  // Scoped JSON payload limit (8mb) for image-bearing routes (up to 5 Mo raw binary in base64 Data URL)
  const imageJsonParser = express.json({ limit: '8mb' });
  const IMAGE_UPLOAD_ROUTES: Array<{ method: string; pattern: RegExp }> = [
    { method: 'PUT', pattern: /^\/api\/me\/profile\/?$/ },
    { method: 'PUT', pattern: /^\/api\/settings\/company_info\/?$/ },
    { method: 'POST', pattern: /^\/api\/users\/?$/ },
    { method: 'PUT', pattern: /^\/api\/users\/[^/]+\/?$/ },
    { method: 'POST', pattern: /^\/api\/need_requests\/?$/ },
    { method: 'PUT', pattern: /^\/api\/need_requests\/[^/]+\/?$/ }
  ];
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (IMAGE_UPLOAD_ROUTES.some((route) => route.method === req.method && route.pattern.test(req.path))) {
      return imageJsonParser(req, res, next);
    }
    return next();
  });

  // N4: Explicit JSON payload limit for all other API routes
  app.use(express.json({ limit: '100kb' }));

  // N8: Prevent caching of sensitive API responses
  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Pragma', 'no-cache');
    next();
  });

  // Lot 2: Lightweight global API rate limit (protects against abuse/client loops without blocking normal usage)
  const globalApiLimiter = rateLimit({
    windowMs: apiRateLimit?.windowMs ?? 60 * 1000,
    max: apiRateLimit?.maxPerIp ?? 300,
    standardHeaders: true,
    legacyHeaders: false,
    skip: (req) => req.path === '/health' || req.path === '/login',
    message: { error: 'Trop de requêtes API. Veuillez patienter quelques instants.' }
  });
  app.use('/api', globalApiLimiter);

  const refreshLimiter = rateLimit({
    windowMs: refreshRateLimit?.windowMs ?? 15 * 60 * 1000,
    max: refreshRateLimit?.maxPerIp ?? 30,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Trop de tentatives de rafraîchissement de session.' }
  });

  // Helper: issue short-lived 15m access token + 8h rotating HttpOnly/SameSite=Strict refresh cookie (C7)
  const issueSessionTokens = (res: Response, user: SafeUser) => {
    const accessToken = jwt.sign(
      { id: user.id, email: user.email, role: user.role },
      validJwtSecret,
      { expiresIn: ACCESS_TOKEN_TTL }
    );

    const rawRefresh = crypto.randomBytes(48).toString('base64url');
    const refreshId = `rt_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    const now = new Date();
    const expiresAt = new Date(now.getTime() + REFRESH_TOKEN_TTL_MS);

    db.prepare(
      `INSERT INTO refresh_tokens (id, userId, tokenHash, expiresAt, createdAt) VALUES (?, ?, ?, ?, ?)`
    ).run(refreshId, user.id, hashToken(rawRefresh), expiresAt.toISOString(), now.toISOString());

    res.cookie(REFRESH_COOKIE_NAME, rawRefresh, {
      httpOnly: true,
      secure: isSecureCookie,
      sameSite: 'strict',
      path: '/api/auth',
      maxAge: REFRESH_TOKEN_TTL_MS
    });

    return accessToken;
  };

  const clearRefreshCookie = (res: Response) => {
    res.clearCookie(REFRESH_COOKIE_NAME, {
      httpOnly: true,
      secure: isSecureCookie,
      sameSite: 'strict',
      path: '/api/auth'
    });
  };

  const triggerQueueFlushAsync = () => {
    processEmailQueue(db, validJwtSecret, smtpTransporterFactory).catch((err) => {
      console.error('[SMTP] Queue processing error:', err instanceof Error ? err.message : err);
    });
  };

  const getInputGovernanceConfig = (): InputGovernanceConfig => {
    const row = db.prepare(`SELECT data FROM settings WHERE id = 'input_governance'`).get() as
      | { data: string }
      | undefined;
    if (!row) return resolveInputGovernanceConfig();
    try {
      return resolveInputGovernanceConfig(JSON.parse(row.data) as Partial<InputGovernanceConfig>);
    } catch {
      return resolveInputGovernanceConfig();
    }
  };

  const normalizeAndValidateTaskPayload = (
    rawTask: ReturnType<typeof taskSchema.parse>,
    config: InputGovernanceConfig,
    previousTask?: { title?: string; description?: string; comments?: Array<{ id: string }> }
  ):
    | { ok: true; data: ReturnType<typeof taskSchema.parse>; searchTitle: string; searchText: string }
    | { ok: false; error: string } => {
    const titleResult = normalizeOperationTitle(rawTask.title, config);
    const descResult = normalizeDescription(rawTask.description || '', config);

    const isUpdate = Boolean(previousTask);
    const titleChanged = !isUpdate || rawTask.title !== previousTask?.title;
    const descChanged = !isUpdate || (rawTask.description || '') !== (previousTask?.description || '');

    if (titleChanged) {
      const titleCheck = validateOperationTitle(titleResult.value, config);
      if (!titleCheck.valid) {
        return { ok: false, error: titleCheck.error || 'Titre d’opération invalide' };
      }
    }

    if (descChanged) {
      const descCheck = validateOperationDescription(descResult.value, config);
      if (!descCheck.valid) {
        return { ok: false, error: descCheck.error || 'Description d’opération invalide' };
      }
    }

    const existingCommentIds = new Set((previousTask?.comments || []).map((c) => c.id));
    const normalizedComments = (rawTask.comments || []).map((comment) =>
      existingCommentIds.has(comment.id)
        ? comment
        : {
            ...comment,
            content: normalizeDescription(comment.content, config).value || comment.content.trim()
          }
    );

    const normalizeStep = <T extends { title: string; description?: string; blockingComment?: string; microSteps?: Array<{ id: string; title: string; isCompleted: boolean; completedAt?: string; completedBy?: string }> }>(
      step: T
    ): T => ({
      ...step,
      title: normalizeShortText(step.title, config, { stripTrailingPeriod: true, filterSpecialChars: false }).value || step.title,
      ...(step.description ? { description: normalizeDescription(step.description, config).value } : {}),
      ...(step.blockingComment ? { blockingComment: normalizeDescription(step.blockingComment, config).value } : {}),
      ...(Array.isArray(step.microSteps)
        ? {
            microSteps: step.microSteps.map((ms) => ({
              ...ms,
              title: normalizeShortText(ms.title, config, { stripTrailingPeriod: true, filterSpecialChars: false }).value || ms.title
            }))
          }
        : {})
    });

    const normalizedBlocks = (rawTask.blocks || []).map((block) => ({
      ...block,
      tasks: (block.tasks || []).map(normalizeStep)
    }));

    const normalizedWorkflow = (rawTask.workflow || []).map(normalizeStep);

    const normalizedTags = Array.isArray(rawTask.tags)
      ? Array.from(
          new Set(
            rawTask.tags
              .map((tag) => normalizeShortText(tag, config, { stripTrailingPeriod: true, filterSpecialChars: true }).value)
              .filter((tag) => tag.length > 0)
          )
        )
      : undefined;

    const normalizedTask: ReturnType<typeof taskSchema.parse> = {
      ...rawTask,
      title: titleResult.value,
      description: descResult.value,
      ...(rawTask.supplierName !== undefined
        ? {
            supplierName:
              normalizeShortText(rawTask.supplierName, config, { stripTrailingPeriod: false, filterSpecialChars: false })
                .value || undefined
          }
        : {}),
      ...(rawTask.initialComment !== undefined
        ? {
            initialComment: normalizeDescription(rawTask.initialComment, config).value || undefined
          }
        : {}),
      ...(normalizedTags ? { tags: normalizedTags } : {}),
      blocks: normalizedBlocks,
      workflow: normalizedWorkflow,
      comments: normalizedComments
    };

    const searchTitle = normalizeForSearch(normalizedTask.title);
    const searchText = buildTaskSearchText(normalizedTask);

    return { ok: true, data: normalizedTask, searchTitle, searchText };
  };

  // --- PUBLIC ROUTES ---
  app.get('/api/health', (_req, res) => {
    let migrationsVersion = 0;
    try {
      const row = db.prepare(`SELECT MAX(version) as v FROM schema_migrations`).get() as { v: number | null } | undefined;
      migrationsVersion = row?.v ?? 0;
    } catch {
      migrationsVersion = 0;
    }
    const { config: ldapCfg } = getLdapConfig(db);
    res.json({
      status: 'Puma Server Running',
      database: db.open ? 'Connected' : 'Disconnected',
      uptimeSeconds: Math.floor(process.uptime()),
      migrationsVersion,
      authMode: ldapCfg.enabled ? 'ldap' : 'local'
    });
  });

  app.get('/api/auth/mode', (_req, res) => {
    const { config } = getLdapConfig(db);
    res.json({
      ldapEnabled: config.enabled,
      breakglassEnabled: config.breakglassEnabled
    });
  });

  // C8: Rate limiters on /api/login — count ONLY failed attempts, limit by IP AND by account
  const rlWindowMs = loginRateLimit?.windowMs ?? 15 * 60 * 1000;
  const loginIpLimiter = rateLimit({
    windowMs: rlWindowMs,
    max: loginRateLimit?.maxPerIp ?? 20,
    skipSuccessfulRequests: true,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (req, res) => {
      const attemptedEmail =
        req.body && typeof req.body === 'object' && typeof (req.body as { email?: unknown }).email === 'string'
          ? (req.body as { email: string }).email.trim().toLowerCase()
          : null;
      recordSecurityAudit(db, {
        eventType: 'LOGIN_RATE_LIMITED',
        severity: 'warning',
        status: 'denied',
        actorEmail: attemptedEmail,
        ip: req.ip ?? null,
        details: { scope: 'ip' }
      });
      res.status(429).json({
        error: 'Trop de tentatives de connexion échouées depuis cette adresse. Réessayez plus tard.'
      });
    }
  });

  const loginAccountLimiter = rateLimit({
    windowMs: rlWindowMs,
    max: loginRateLimit?.maxPerAccount ?? 5,
    skipSuccessfulRequests: true,
    standardHeaders: true,
    legacyHeaders: false,
    validate: { keyGeneratorIpFallback: false },
    keyGenerator: (req: Request) => {
      const email =
        req.body && typeof req.body === 'object' && typeof (req.body as { email?: unknown }).email === 'string'
          ? (req.body as { email: string }).email.trim().toLowerCase()
          : '';
      return email ? `acct:${email}` : `ip:${req.ip || 'unknown'}`;
    },
    handler: (req, res) => {
      const attemptedEmail =
        req.body && typeof req.body === 'object' && typeof (req.body as { email?: unknown }).email === 'string'
          ? (req.body as { email: string }).email.trim().toLowerCase()
          : null;
      recordSecurityAudit(db, {
        eventType: 'LOGIN_RATE_LIMITED',
        severity: 'warning',
        status: 'denied',
        actorEmail: attemptedEmail,
        ip: req.ip ?? null,
        details: { scope: 'account' }
      });
      res.status(429).json({
        error: 'Compte temporairement verrouillé suite à de multiples échecs. Réessayez plus tard.'
      });
    }
  });

  // C16 + N5 + C11 + LDAP + Break-glass: Secure Login
  app.post('/api/login', loginIpLimiter, loginAccountLimiter, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = loginSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Requête de connexion invalide' });
      }

      const { email: identifier, password } = parsed.data;
      const { config: ldapCfg } = getLdapConfig(db);
      let authenticatedUser: SafeUser | null = null;
      let usedBreakglass = false;

      if (ldapCfg.enabled) {
        const isBreakglassAttempt =
          ldapCfg.breakglassEnabled && identifier.toLowerCase() === ldapCfg.breakglassEmail.toLowerCase();

        if (isBreakglassAttempt) {
          const userRow = db
            .prepare(`SELECT * FROM users WHERE LOWER(email) = LOWER(?) AND isLocal = 1 AND role = 'Admin'`)
            .get(identifier) as UserDbRow | undefined;

          const hashToCompare = userRow?.passwordHash || DUMMY_BCRYPT_HASH;
          const passwordMatches = await bcrypt.compare(password, hashToCompare);

          if (userRow && userRow.isActive !== 0 && userRow.passwordHash && passwordMatches) {
            usedBreakglass = true;
            console.warn(
              `[SECURITY][BREAKGLASS] Connexion Administrateur local de secours réussie pour ${userRow.email} depuis IP=${req.ip}`
            );
            authenticatedUser = sanitizeUserRow(userRow);
            authenticatedUser.lastLogin = new Date().toISOString();
            db.prepare(`UPDATE users SET data = ? WHERE id = ?`).run(
              JSON.stringify(stripForbiddenUserFields(authenticatedUser as unknown as Record<string, unknown>)),
              userRow.id
            );
          }
        } else {
          authenticatedUser = await authenticateWithLdap(db, identifier, password, validJwtSecret, ldapClientFactory);
          if (!authenticatedUser) {
            // Timing normalization on failed AD lookup/bind
            await bcrypt.compare(password, DUMMY_BCRYPT_HASH);
          }
        }
      } else {
        // Local bcryptjs authentication mode (P0)
        const userRow = db
          .prepare(`SELECT * FROM users WHERE LOWER(email) = LOWER(?)`)
          .get(identifier) as UserDbRow | undefined;

        const hashToCompare = userRow?.passwordHash || DUMMY_BCRYPT_HASH;
        const passwordMatches = await bcrypt.compare(password, hashToCompare);

        if (userRow && userRow.isActive !== 0 && userRow.passwordHash && passwordMatches) {
          authenticatedUser = sanitizeUserRow(userRow);
          authenticatedUser.lastLogin = new Date().toISOString();
          db.prepare(`UPDATE users SET data = ? WHERE id = ?`).run(
            JSON.stringify(stripForbiddenUserFields(authenticatedUser as unknown as Record<string, unknown>)),
            userRow.id
          );
        }
      }

      if (!authenticatedUser) {
        recordSecurityAudit(db, {
          eventType: 'LOGIN_FAILURE',
          severity: 'warning',
          status: 'failure',
          actorEmail: identifier.toLowerCase(),
          ip: req.ip ?? null,
          details: { authMode: ldapCfg.enabled ? 'ldap' : 'local' }
        });
        return res.status(401).json({ error: 'Identifiants invalides' });
      }

      recordSecurityAudit(db, {
        eventType: usedBreakglass ? 'BREAKGLASS_LOGIN' : 'LOGIN_SUCCESS',
        severity: usedBreakglass ? 'critical' : 'info',
        status: 'success',
        actorId: authenticatedUser.id,
        actorEmail: authenticatedUser.email,
        actorRole: authenticatedUser.role,
        ip: req.ip ?? null,
        details: { authMode: usedBreakglass ? 'breakglass' : ldapCfg.enabled ? 'ldap' : 'local' }
      });

      // §4.2: Proactively alert all active Admins (in-app SSE + central SMTP queue) when break-glass account is used
      if (usedBreakglass) {
        const adminRows = db
          .prepare(`SELECT id FROM users WHERE role = 'Admin' AND isActive = 1`)
          .all() as Array<{ id: string }>;
        for (const adm of adminRows) {
          dispatchServerNotification(db, sse, {
            userId: adm.id,
            type: 'BUSINESS_ALERT',
            title: 'ALERTE SÉCURITÉ — Connexion Break-Glass Admin',
            message: `Le compte Administrateur local de secours (${authenticatedUser.email}) vient d'être utilisé depuis l'adresse IP ${req.ip || 'inconnue'}.`,
            replyToEmail: authenticatedUser.email
          });
        }
        triggerQueueFlushAsync();
      }

      const token = issueSessionTokens(res, authenticatedUser);
      const policy = getRbacPolicy(db);

      res.json({
        token,
        expiresIn: ACCESS_TOKEN_TTL_SECONDS,
        user: authenticatedUser,
        permissions: getEffectivePermissions(policy, authenticatedUser),
        scope: getUserScope(policy, authenticatedUser),
        authMode: ldapCfg.enabled ? 'ldap' : 'local'
      });
    } catch (err) {
      next(err);
    }
  });

  // C7: Refresh token rotation via HttpOnly; SameSite=Strict cookie (+ Lot 2 rate limiter)
  app.post('/api/auth/refresh', refreshLimiter, (req: Request, res: Response, next: NextFunction) => {
    try {
      const rawRefresh = typeof req.cookies?.[REFRESH_COOKIE_NAME] === 'string' ? req.cookies[REFRESH_COOKIE_NAME] : '';
      if (!rawRefresh) {
        return res.status(401).json({ error: 'Session expirée' });
      }

      const tokenHash = hashToken(rawRefresh);
      const tokenRow = db
        .prepare(`SELECT id, userId, expiresAt, revokedAt FROM refresh_tokens WHERE tokenHash = ?`)
        .get(tokenHash) as { id: string; userId: string; expiresAt: string; revokedAt: string | null } | undefined;

      if (!tokenRow || tokenRow.revokedAt || new Date(tokenRow.expiresAt).getTime() <= Date.now()) {
        clearRefreshCookie(res);
        recordSecurityAudit(db, {
          eventType: 'TOKEN_REFRESH_FAILURE',
          severity: 'warning',
          status: 'failure',
          actorId: tokenRow?.userId ?? null,
          ip: req.ip ?? null,
          details: { reason: !tokenRow ? 'unknown' : tokenRow.revokedAt ? 'revoked_replay' : 'expired' }
        });
        return res.status(401).json({ error: 'Jeton de rafraîchissement invalide ou expiré' });
      }

      // Revoke used token (rotation)
      db.prepare(`UPDATE refresh_tokens SET revokedAt = ? WHERE id = ?`).run(new Date().toISOString(), tokenRow.id);

      const userRow = db.prepare(`SELECT * FROM users WHERE id = ?`).get(tokenRow.userId) as UserDbRow | undefined;
      if (!userRow || userRow.isActive === 0) {
        clearRefreshCookie(res);
        recordSecurityAudit(db, {
          eventType: 'TOKEN_REFRESH_FAILURE',
          severity: 'warning',
          status: 'denied',
          actorId: tokenRow.userId,
          ip: req.ip ?? null,
          details: { reason: 'account_inactive' }
        });
        return res.status(401).json({ error: 'Compte désactivé ou introuvable' });
      }

      const safeUser = sanitizeUserRow(userRow);
      const token = issueSessionTokens(res, safeUser);
      const policy = getRbacPolicy(db);
      const { config: ldapCfg } = getLdapConfig(db);

      res.json({
        token,
        expiresIn: ACCESS_TOKEN_TTL_SECONDS,
        user: safeUser,
        permissions: getEffectivePermissions(policy, safeUser),
        scope: getUserScope(policy, safeUser),
        authMode: ldapCfg.enabled ? 'ldap' : 'local'
      });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/auth/logout', (req: Request, res: Response) => {
    const rawRefresh = typeof req.cookies?.[REFRESH_COOKIE_NAME] === 'string' ? req.cookies[REFRESH_COOKIE_NAME] : '';
    let actorId: string | null = null;
    if (rawRefresh) {
      const hashed = hashToken(rawRefresh);
      const row = db.prepare(`SELECT userId FROM refresh_tokens WHERE tokenHash = ?`).get(hashed) as
        | { userId: string }
        | undefined;
      actorId = row?.userId ?? null;
      db.prepare(`UPDATE refresh_tokens SET revokedAt = ? WHERE tokenHash = ? AND revokedAt IS NULL`).run(
        new Date().toISOString(),
        hashed
      );
    }
    recordSecurityAudit(db, {
      eventType: 'LOGOUT',
      severity: 'info',
      status: 'success',
      actorId,
      ip: req.ip ?? null
    });
    clearRefreshCookie(res);
    res.status(204).end();
  });

  // C13: SSE Endpoint authenticated ONLY via single-use 30s ticket (JWT in URL query is strictly refused!)
  app.get('/api/stream', (req: Request, res: Response) => {
    // Explicitly reject JWT passed in ?token= (C13)
    if (req.query.token !== undefined) {
      return res.status(401).json({ error: 'Jeton JWT interdit dans l’URL. Utilisez un ticket SSE à usage unique.' });
    }

    const ticket = typeof req.query.ticket === 'string' ? req.query.ticket.trim() : '';
    if (!ticket) {
      return res.status(401).json({ error: 'Ticket SSE manquant' });
    }

    const entry = sseTickets.get(ticket);
    // Single-use: consume immediately whether valid or expired
    sseTickets.delete(ticket);

    if (!entry || entry.expiresAt <= Date.now()) {
      return res.status(401).json({ error: 'Ticket SSE expiré ou invalide' });
    }

    const userRow = db.prepare(`SELECT * FROM users WHERE id = ?`).get(entry.userId) as UserDbRow | undefined;
    if (!userRow || userRow.isActive === 0) {
      return res.status(401).json({ error: 'Compte désactivé ou introuvable' });
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-store');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    const client = sse.addClient(userRow.id, res);
    res.on('close', () => {
      sse.removeClient(client);
    });
  });

  // Authentication Middleware for all remaining /api/* routes: Bearer header ONLY + DB re-read (C7, C13)
  const authMiddleware = (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    if (
      req.path === '/api/login' ||
      req.path === '/api/health' ||
      req.path === '/api/auth/mode' ||
      req.path === '/api/auth/refresh' ||
      req.path === '/api/auth/logout' ||
      req.path === '/api/stream'
    ) {
      return next();
    }

    if (!req.path.startsWith('/api/')) {
      return next();
    }

    const authHeader = req.headers.authorization;
    const token = authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';

    if (!token) {
      return res.status(401).json({ error: 'Token manquant ou invalide' });
    }

    try {
      const decoded = jwt.verify(token, validJwtSecret) as { id?: string };
      if (!decoded?.id) {
        return res.status(401).json({ error: 'Token invalide' });
      }

      const userRow = db.prepare(`SELECT * FROM users WHERE id = ?`).get(decoded.id) as UserDbRow | undefined;
      if (!userRow || userRow.isActive === 0) {
        return res.status(401).json({ error: 'Compte désactivé ou introuvable' });
      }

      req.userRow = userRow;
      req.user = sanitizeUserRow(userRow);
      return next();
    } catch {
      return res.status(401).json({ error: 'Token expiré ou invalide' });
    }
  };

  app.use(authMiddleware);

  const requireAdmin = (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    if (req.user?.role !== 'Admin') {
      recordSecurityAudit(db, {
        eventType: 'ACCESS_DENIED',
        severity: 'warning',
        status: 'denied',
        actorId: req.user?.id ?? null,
        actorEmail: req.user?.email ?? null,
        actorRole: req.user?.role ?? null,
        ip: req.ip ?? null,
        details: { method: req.method, path: req.path, required: 'Admin' }
      });
      return res.status(403).json({ error: 'Accès réservé aux administrateurs' });
    }
    return next();
  };

  const requirePermission = (action: PermissionAction) => {
    return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      const policy = getRbacPolicy(db);
      if (!hasPermission(policy, req.user ?? null, action)) {
        recordSecurityAudit(db, {
          eventType: 'ACCESS_DENIED',
          severity: 'warning',
          status: 'denied',
          actorId: req.user?.id ?? null,
          actorEmail: req.user?.email ?? null,
          actorRole: req.user?.role ?? null,
          ip: req.ip ?? null,
          details: { method: req.method, path: req.path, required: action }
        });
        return res.status(403).json({ error: 'Permission insuffisante pour cette action' });
      }
      return next();
    };
  };

  // C13: Issue single-use 30-second SSE ticket
  app.post('/api/stream/ticket', (req: AuthenticatedRequest, res: Response) => {
    // Cleanup expired tickets opportunistically
    const now = Date.now();
    for (const [k, v] of sseTickets.entries()) {
      if (v.expiresAt <= now) sseTickets.delete(k);
    }

    const ticket = crypto.randomBytes(32).toString('base64url');
    sseTickets.set(ticket, { userId: req.user!.id, expiresAt: now + SSE_TICKET_TTL_MS });
    res.json({ ticket, expiresIn: 30 });
  });

  // --- CURRENT SESSION & SELF PROFILE ---
  app.get('/api/me', (req: AuthenticatedRequest, res: Response) => {
    res.json(req.user!);
  });

  app.put('/api/me/profile', (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
      for (const key of Object.keys(body)) {
        if (PROTECTED_USER_FIELDS.has(key)) {
          recordSecurityAudit(db, {
            eventType: 'ACCESS_DENIED',
            severity: 'warning',
            status: 'denied',
            actorId: req.user!.id,
            actorEmail: req.user!.email,
            actorRole: req.user!.role,
            ip: req.ip ?? null,
            targetType: 'user',
            targetId: req.user!.id,
            details: { path: req.path, attemptedField: key }
          });
          return res.status(403).json({ error: `Champ protégé non modifiable en auto-édition : ${key}` });
        }
      }

      const parsed = selfProfileUpdateSchema.safeParse(body);
      if (!parsed.success) {
        return res.status(400).json({
          error: parsed.error.issues[0]?.message || 'Erreur de validation du profil'
        });
      }

      const existing = sanitizeUserRow(req.userRow!);
      const updated: SafeUser = {
        ...existing,
        ...parsed.data,
        notificationPreferences: parsed.data.notificationPreferences
          ? { ...(existing.notificationPreferences || {}), ...parsed.data.notificationPreferences }
          : existing.notificationPreferences
      };

      const cleanData = stripForbiddenUserFields(updated as unknown as Record<string, unknown>);
      db.prepare(`UPDATE users SET data = ? WHERE id = ?`).run(JSON.stringify(cleanData), existing.id);

      sse.broadcastUserEvent(db, 'USERS_UPDATED', existing.id, updated);
      res.json(updated);
    } catch (err) {
      next(err);
    }
  });

  // C4 + C17: Dedicated password change route (disabled for AD-managed accounts)
  app.post('/api/me/password', async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const userRow = req.userRow!;
      if (userRow.isLocal === 0) {
        return res.status(403).json({
          error: 'Votre mot de passe est géré par Active Directory et ne peut pas être modifié dans PUMA.'
        });
      }

      const parsed = changePasswordSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          error: parsed.error.issues[0]?.message || 'Mot de passe invalide'
        });
      }

      if (!userRow.passwordHash) {
        return res.status(400).json({ error: 'Changement de mot de passe non disponible pour ce compte' });
      }

      const matches = await bcrypt.compare(parsed.data.currentPassword, userRow.passwordHash);
      if (!matches) {
        recordSecurityAudit(db, {
          eventType: 'PASSWORD_CHANGED',
          severity: 'warning',
          status: 'denied',
          actorId: req.user!.id,
          actorEmail: req.user!.email,
          actorRole: req.user!.role,
          ip: req.ip ?? null,
          targetType: 'user',
          targetId: userRow.id,
          details: { reason: 'wrong_current_password' }
        });
        return res.status(403).json({ error: 'Mot de passe actuel incorrect' });
      }

      if (parsed.data.newPassword === parsed.data.currentPassword) {
        return res.status(400).json({ error: 'Le nouveau mot de passe doit être différent de l’actuel' });
      }

      const newHash = await bcrypt.hash(parsed.data.newPassword, 12);
      db.prepare(`UPDATE users SET passwordHash = ?, mustChangePassword = 0 WHERE id = ?`).run(newHash, userRow.id);
      recordSecurityAudit(db, {
        eventType: 'PASSWORD_CHANGED',
        severity: 'info',
        status: 'success',
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        actorRole: req.user!.role,
        ip: req.ip ?? null,
        targetType: 'user',
        targetId: userRow.id
      });

      res.json({ success: true, mustChangePassword: false, message: 'Mot de passe mis à jour avec succès' });
    } catch (err) {
      next(err);
    }
  });

  // --- DYNAMIC RBAC POLICY ---
  app.get('/api/rbac/me', (req: AuthenticatedRequest, res: Response) => {
    const policy = getRbacPolicy(db);
    res.json({
      permissions: getEffectivePermissions(policy, req.user!),
      scope: getUserScope(policy, req.user!)
    });
  });

  app.get('/api/admin/rbac', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
    res.json(getRbacPolicy(db));
  });

  app.put('/api/admin/rbac', requireAdmin, (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const parsed = rbacPolicyUpdateSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Politique RBAC invalide' });
      }

      const saved = saveRbacPolicy(db, parsed.data, { id: req.user!.id, name: req.user!.name });
      recordSecurityAudit(db, {
        eventType: 'RBAC_UPDATED',
        severity: 'warning',
        status: 'success',
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        actorRole: req.user!.role,
        ip: req.ip ?? null,
        targetType: 'rbac_policy',
        details: { scopes: saved.scopes }
      });
      sse.broadcastAuthenticated(db, 'RBAC_UPDATED', { updatedAt: new Date().toISOString() });
      res.json(saved);
    } catch (err) {
      next(err);
    }
  });

  // --- ADMIN SECURITY AUDIT LOGS ROUTE (N6) ---
  app.get('/api/admin/audit-logs', requireAdmin, (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const eventType = typeof req.query.eventType === 'string' ? req.query.eventType : undefined;
      const severity = typeof req.query.severity === 'string' ? req.query.severity : undefined;
      const status = typeof req.query.status === 'string' ? req.query.status : undefined;
      const search = typeof req.query.search === 'string' ? req.query.search : undefined;
      const limit = req.query.limit !== undefined ? Number(req.query.limit) : undefined;
      const offset = req.query.offset !== undefined ? Number(req.query.offset) : undefined;

      const result = querySecurityAuditLogs(db, {
        eventType,
        severity,
        status,
        search,
        limit: Number.isFinite(limit) ? Math.min(200, limit!) : 100,
        offset: Number.isFinite(offset) ? offset : undefined
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  // Lot 2: Export filtered security audit logs as CSV (formula-safe) or JSON for compliance/ISO-27001
  app.get('/api/admin/audit-logs/export', requireAdmin, (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const formatParam = req.query.format === 'json' ? 'json' : 'csv';
      const eventType = typeof req.query.eventType === 'string' ? req.query.eventType : undefined;
      const severity = typeof req.query.severity === 'string' ? req.query.severity : undefined;
      const status = typeof req.query.status === 'string' ? req.query.status : undefined;
      const search = typeof req.query.search === 'string' ? req.query.search : undefined;

      const result = querySecurityAuditLogs(db, {
        eventType,
        severity,
        status,
        search,
        limit: 5000,
        offset: 0
      });

      recordSecurityAudit(db, {
        eventType: 'AUDIT_LOG_EXPORTED',
        severity: 'info',
        status: 'success',
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        actorRole: req.user!.role,
        ip: req.ip ?? null,
        targetType: 'security_audit_logs',
        details: { format: formatParam, count: result.logs.length, eventType: eventType || 'all' }
      });

      const dateStamp = new Date().toISOString().slice(0, 10);
      if (formatParam === 'json') {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename="puma-audit-logs-${dateStamp}.json"`);
        return res.send(JSON.stringify({ exportedAt: new Date().toISOString(), total: result.total, logs: result.logs }, null, 2));
      }

      const csv = formatSecurityAuditLogsCsv(result.logs);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="puma-audit-logs-${dateStamp}.csv"`);
      return res.send(csv);
    } catch (err) {
      next(err);
    }
  });

  // --- ADMIN LDAP / ACTIVE DIRECTORY CONFIGURATION ROUTES ---
  app.get('/api/admin/config/ldap', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
    res.json(getPublicLdapConfig(db));
  });

  app.put('/api/admin/config/ldap', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const parsed = ldapConfigUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Configuration LDAP invalide'
      });
    }
    try {
      const result = saveLdapConfig(db, parsed.data, validJwtSecret);
      recordSecurityAudit(db, {
        eventType: 'LDAP_CONFIG_UPDATED',
        severity: 'warning',
        status: 'success',
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        actorRole: req.user!.role,
        ip: req.ip ?? null,
        targetType: 'ldap_config',
        details: {
          enabled: result.config.enabled,
          url: result.config.url,
          startTls: result.config.startTls,
          allowPlaintext: result.config.allowPlaintext
        }
      });
      if (result.plaintextWarning) {
        recordSecurityAudit(db, {
          eventType: 'LDAP_PLAINTEXT_WARNING',
          severity: 'critical',
          status: 'success',
          actorId: req.user!.id,
          actorEmail: req.user!.email,
          actorRole: req.user!.role,
          ip: req.ip ?? null,
          targetType: 'ldap_config',
          details: { url: result.config.url, expiresAt: result.config.plaintextExceptionExpiresAt || null }
        });
      }
      return res.json(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.startsWith('SECURITE') || msg.startsWith('URL LDAP') || msg.startsWith('LDAP_') || msg.startsWith('Mot de passe')) {
        return res.status(400).json({ error: msg });
      }
      const correlationId = crypto.randomUUID();
      console.error(`[LDAP_SAVE_ERROR][${correlationId}]`, err);
      return res.status(400).json({ error: 'Configuration LDAP rejetée', correlationId });
    }
  });

  app.post('/api/admin/config/ldap/test', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    const parsed = ldapConfigUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        ok: false,
        message: parsed.error.issues[0]?.message || 'Configuration LDAP invalide'
      });
    }
    try {
      const result = await testLdapConnection(db, parsed.data, validJwtSecret, ldapClientFactory);
      return res.status(result.ok ? 200 : 400).json(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.startsWith('SECURITE') || msg.startsWith('URL LDAP') || msg.startsWith('LDAP_') || msg.startsWith('Mot de passe')) {
        return res.status(400).json({ ok: false, message: msg });
      }
      const correlationId = crypto.randomUUID();
      console.error(`[LDAP_TEST_VALIDATION_ERROR][${correlationId}]`, err);
      return res.status(400).json({
        ok: false,
        message: `Erreur de validation LDAP (réf. : ${correlationId})`,
        correlationId
      });
    }
  });

  app.post('/api/admin/config/ldap/sync', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const summary = await syncLdapUsers(db, validJwtSecret, ldapClientFactory);
      recordSecurityAudit(db, {
        eventType: 'LDAP_SYNC_EXECUTED',
        severity: 'info',
        status: 'success',
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        actorRole: req.user!.role,
        ip: req.ip ?? null,
        targetType: 'ldap_sync',
        details: summary as unknown as Record<string, unknown>
      });
      return res.json(summary);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.startsWith('SECURITE') || msg.startsWith('URL LDAP') || msg.startsWith('LDAP_') || msg.startsWith('Mot de passe')) {
        return res.status(400).json({ error: msg });
      }
      const correlationId = crypto.randomUUID();
      console.error(`[LDAP_SYNC_ERROR][${correlationId}]`, err);
      return res.status(400).json({
        error: `Échec de la synchronisation AD (réf. : ${correlationId})`,
        correlationId
      });
    }
  });

  // --- ADMIN CENTRAL SMTP RELAY CONFIGURATION ROUTES ---
  app.get('/api/admin/config/smtp', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
    res.json({
      config: getPublicSmtpConfig(db),
      logs: getRecentEmailLogs(db, 50)
    });
  });

  app.put('/api/admin/config/smtp', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const parsed = smtpConfigUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Configuration SMTP invalide'
      });
    }
    try {
      const saved = saveSmtpConfig(db, parsed.data, validJwtSecret);
      recordSecurityAudit(db, {
        eventType: 'SMTP_CONFIG_UPDATED',
        severity: 'warning',
        status: 'success',
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        actorRole: req.user!.role,
        ip: req.ip ?? null,
        targetType: 'smtp_config',
        details: {
          enabled: saved.enabled,
          host: saved.host,
          port: saved.port,
          security: saved.security,
          fromAddress: saved.fromAddress
        }
      });
      return res.json({ config: saved, logs: getRecentEmailLogs(db, 50) });
    } catch (err) {
      return res.status(400).json({
        error: err instanceof Error ? err.message : 'Configuration SMTP rejetée'
      });
    }
  });

  app.post('/api/admin/config/smtp/test', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    const parsed = smtpConfigUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        ok: false,
        message: parsed.error.issues[0]?.message || 'Configuration SMTP invalide'
      });
    }
    try {
      const result = await sendAdminTestEmail(
        db,
        { email: req.user!.email, name: req.user!.name },
        parsed.data,
        validJwtSecret,
        smtpTransporterFactory
      );
      return res.status(result.ok ? 200 : 400).json({ ...result, logs: getRecentEmailLogs(db, 50) });
    } catch (err) {
      return res.status(400).json({
        ok: false,
        message: err instanceof Error ? err.message : 'Erreur lors du test SMTP'
      });
    }
  });

  app.post('/api/admin/config/smtp/flush', requireAdmin, async (_req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const result = await processEmailQueue(db, validJwtSecret, smtpTransporterFactory);
      return res.json({ ...result, logs: getRecentEmailLogs(db, 50) });
    } catch (err) {
      return next(err);
    }
  });

  // --- USERS ROUTES (C1, C3, C4) ---
  app.get('/api/users', (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const rows = db.prepare(`SELECT * FROM users`).all() as UserDbRow[];
      const sanitized = rows.map(sanitizeUserRow);
      if (req.user!.role === 'Admin') {
        return res.json(sanitized);
      }
      return res.json(sanitized.filter((u) => u.isActive).map(toDirectoryUser));
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/users/:id', (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      if (req.user!.role !== 'Admin' && req.params.id !== req.user!.id) {
        return res.status(403).json({ error: 'Accès non autorisé à ce profil utilisateur' });
      }
      const row = db.prepare(`SELECT * FROM users WHERE id = ?`).get(req.params.id) as UserDbRow | undefined;
      if (!row) return res.status(404).json({ error: 'Utilisateur introuvable' });
      res.json(sanitizeUserRow(row));
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/users', requireAdmin, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const { config: ldapCfg } = getLdapConfig(db);
      if (ldapCfg.enabled) {
        return res.status(403).json({
          error: 'Création manuelle désactivée : les comptes sont provisionnés automatiquement via Active Directory.'
        });
      }

      const parsed = adminCreateUserSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          error: parsed.error.issues[0]?.message || 'Données utilisateur invalides'
        });
      }

      const { password, ...userInput } = parsed.data;
      const id = userInput.id || `u_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
      const normalizedEmail = userInput.email.toLowerCase();

      const existing = db
        .prepare(`SELECT id FROM users WHERE LOWER(email) = LOWER(?)`)
        .get(normalizedEmail);
      if (existing) {
        return res.status(409).json({ error: 'Un utilisateur avec cet email existe déjà' });
      }

      const passwordHash = await bcrypt.hash(password, 12);
      const allowedModules = userInput.allowedModules?.filter(
        (m) => m !== 'modules.admin' || userInput.role === 'Admin'
      );

      const safeUser: SafeUser = {
        ...userInput,
        id,
        email: normalizedEmail,
        siteId: userInput.siteId || undefined,
        allowedModules,
        createdAt: new Date().toISOString(),
        isActive: userInput.isActive ?? true,
        isLocal: true,
        mustChangePassword: true
      };

      const cleanData = stripForbiddenUserFields(safeUser as unknown as Record<string, unknown>);
      db.prepare(
        `INSERT INTO users (id, name, email, role, siteId, department, isActive, isLocal, mustChangePassword, passwordHash, data)
         VALUES (?, ?, ?, ?, ?, ?, ?, 1, 1, ?, ?)`
      ).run(
        safeUser.id,
        safeUser.name,
        safeUser.email,
        safeUser.role,
        safeUser.siteId ?? null,
        safeUser.department,
        safeUser.isActive ? 1 : 0,
        passwordHash,
        JSON.stringify(cleanData)
      );

      sse.broadcastUserEvent(db, 'USERS_CREATED', safeUser.id, safeUser);
      recordSecurityAudit(db, {
        eventType: 'USER_CREATED',
        severity: 'info',
        status: 'success',
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        actorRole: req.user!.role,
        ip: req.ip ?? null,
        targetType: 'user',
        targetId: safeUser.id,
        details: { email: safeUser.email, role: safeUser.role, siteId: safeUser.siteId ?? null }
      });
      res.status(201).json(safeUser);
    } catch (err) {
      next(err);
    }
  });

  app.put('/api/users/:id', (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const targetId = req.params.id;
      const isAdmin = req.user!.role === 'Admin';
      const isSelf = targetId === req.user!.id;

      if (!isAdmin && !isSelf) {
        recordSecurityAudit(db, {
          eventType: 'ACCESS_DENIED',
          severity: 'warning',
          status: 'denied',
          actorId: req.user!.id,
          actorEmail: req.user!.email,
          actorRole: req.user!.role,
          ip: req.ip ?? null,
          targetType: 'user',
          targetId,
          details: { path: req.path, reason: 'cross_user_edit' }
        });
        return res.status(403).json({ error: 'Vous ne pouvez pas modifier un autre utilisateur' });
      }

      const existingRow = db.prepare(`SELECT * FROM users WHERE id = ?`).get(targetId) as UserDbRow | undefined;
      if (!existingRow) {
        return res.status(404).json({ error: 'Utilisateur introuvable' });
      }

      const existing = sanitizeUserRow(existingRow);

      if (!isAdmin) {
        const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
        for (const key of Object.keys(body)) {
          if (PROTECTED_USER_FIELDS.has(key)) {
            recordSecurityAudit(db, {
              eventType: 'ACCESS_DENIED',
              severity: 'warning',
              status: 'denied',
              actorId: req.user!.id,
              actorEmail: req.user!.email,
              actorRole: req.user!.role,
              ip: req.ip ?? null,
              targetType: 'user',
              targetId,
              details: { path: req.path, attemptedField: key }
            });
            return res.status(403).json({ error: `Modification interdite du champ protégé : ${key}` });
          }
        }

        const parsedSelf = selfProfileUpdateSchema.safeParse(body);
        if (!parsedSelf.success) {
          return res.status(400).json({ error: 'Erreur de validation des préférences' });
        }

        const mergedSelf: SafeUser = {
          ...existing,
          ...parsedSelf.data,
          notificationPreferences: parsedSelf.data.notificationPreferences
            ? { ...(existing.notificationPreferences || {}), ...parsedSelf.data.notificationPreferences }
            : existing.notificationPreferences
        };

        db.prepare(`UPDATE users SET data = ? WHERE id = ?`).run(
          JSON.stringify(stripForbiddenUserFields(mergedSelf as unknown as Record<string, unknown>)),
          targetId
        );

        sse.broadcastUserEvent(db, 'USERS_UPDATED', targetId, mergedSelf);
        return res.json(mergedSelf);
      }

      const parsedAdmin = adminUpdateUserSchema.safeParse(req.body);
      if (!parsedAdmin.success) {
        return res.status(400).json({
          error: parsedAdmin.error.issues[0]?.message || 'Erreur de validation utilisateur'
        });
      }

      const nextData = parsedAdmin.data;
      const { config: ldapCfg } = getLdapConfig(db);

      // §4.2: When LDAP is enabled, AD is the sole source of truth for AD-managed identity attributes
      if (ldapCfg.enabled && existingRow.isLocal === 0) {
        const nextEmail = nextData.email.toLowerCase();
        const nextSiteId = nextData.siteId || undefined;
        const existingSiteId = existing.siteId || undefined;
        if (
          nextData.role !== existing.role ||
          nextEmail !== existing.email.toLowerCase() ||
          nextSiteId !== existingSiteId ||
          nextData.department !== existing.department
        ) {
          return res.status(403).json({
            error:
              'Les attributs d’identité (rôle, email, site, service) d’un utilisateur Active Directory sont pilotés exclusivement par l’annuaire AD.'
          });
        }
      }

      const nextActive = nextData.isActive ?? existing.isActive;

      if (existing.role === 'Admin' && (nextData.role !== 'Admin' || !nextActive)) {
        const activeAdmins = (
          db.prepare(`SELECT count(*) as count FROM users WHERE role = 'Admin' AND isActive = 1 AND id != ?`).get(targetId) as {
            count: number;
          }
        ).count;
        if (activeAdmins === 0) {
          return res.status(400).json({ error: 'Impossible de rétrograder ou désactiver le dernier administrateur actif' });
        }
      }

      const allowedModules = nextData.allowedModules?.filter(
        (m) => m !== 'modules.admin' || nextData.role === 'Admin'
      );

      const updatedUser: SafeUser = {
        ...existing,
        ...nextData,
        id: targetId,
        email: nextData.email.toLowerCase(),
        siteId: nextData.siteId || undefined,
        allowedModules,
        isActive: nextActive,
        isLocal: existing.isLocal ?? true,
        mustChangePassword: existing.mustChangePassword
      };

      db.prepare(
        `UPDATE users SET name = ?, email = ?, role = ?, siteId = ?, department = ?, isActive = ?, data = ? WHERE id = ?`
      ).run(
        updatedUser.name,
        updatedUser.email,
        updatedUser.role,
        updatedUser.siteId ?? null,
        updatedUser.department,
        updatedUser.isActive ? 1 : 0,
        JSON.stringify(stripForbiddenUserFields(updatedUser as unknown as Record<string, unknown>)),
        targetId
      );

      if (!updatedUser.isActive) {
        db.prepare(`UPDATE refresh_tokens SET revokedAt = ? WHERE userId = ? AND revokedAt IS NULL`).run(
          new Date().toISOString(),
          targetId
        );
      }

      if (existing.role !== updatedUser.role) {
        recordSecurityAudit(db, {
          eventType: 'ROLE_CHANGED',
          severity: 'critical',
          status: 'success',
          actorId: req.user!.id,
          actorEmail: req.user!.email,
          actorRole: req.user!.role,
          ip: req.ip ?? null,
          targetType: 'user',
          targetId,
          details: { email: updatedUser.email, oldRole: existing.role, newRole: updatedUser.role }
        });
      } else {
        recordSecurityAudit(db, {
          eventType: 'USER_UPDATED',
          severity: 'info',
          status: 'success',
          actorId: req.user!.id,
          actorEmail: req.user!.email,
          actorRole: req.user!.role,
          ip: req.ip ?? null,
          targetType: 'user',
          targetId,
          details: { email: updatedUser.email, isActive: updatedUser.isActive, siteId: updatedUser.siteId ?? null }
        });
      }

      sse.broadcastUserEvent(db, 'USERS_UPDATED', targetId, updatedUser);
      res.json(updatedUser);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/users/:id/reset-password', requireAdmin, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const existing = db.prepare(`SELECT id, isLocal FROM users WHERE id = ?`).get(req.params.id) as
        | { id: string; isLocal: number }
        | undefined;
      if (!existing) return res.status(404).json({ error: 'Utilisateur introuvable' });
      if (existing.isLocal === 0) {
        return res.status(403).json({ error: 'Mot de passe géré par Active Directory pour cet utilisateur' });
      }

      const parsed = adminResetPasswordSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          error: parsed.error.issues[0]?.message || 'Mot de passe invalide'
        });
      }

      const passwordHash = await bcrypt.hash(parsed.data.newPassword, 12);
      db.prepare(`UPDATE users SET passwordHash = ?, mustChangePassword = 1 WHERE id = ?`).run(passwordHash, req.params.id);
      recordSecurityAudit(db, {
        eventType: 'PASSWORD_RESET',
        severity: 'warning',
        status: 'success',
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        actorRole: req.user!.role,
        ip: req.ip ?? null,
        targetType: 'user',
        targetId: req.params.id
      });
      res.json({ success: true, mustChangePassword: true });
    } catch (err) {
      next(err);
    }
  });

  app.delete('/api/users/:id', requireAdmin, (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const targetId = req.params.id;
      if (targetId === req.user!.id) {
        return res.status(400).json({ error: 'Impossible de supprimer votre propre compte administrateur' });
      }
      const existing = db.prepare(`SELECT * FROM users WHERE id = ?`).get(targetId) as UserDbRow | undefined;
      if (!existing) return res.status(404).json({ error: 'Utilisateur introuvable' });

      if (existing.role === 'Admin') {
        const otherAdmins = (
          db.prepare(`SELECT count(*) as count FROM users WHERE role = 'Admin' AND isActive = 1 AND id != ?`).get(targetId) as {
            count: number;
          }
        ).count;
        if (otherAdmins === 0) {
          return res.status(400).json({ error: 'Impossible de supprimer le dernier administrateur actif' });
        }
      }

      const safe = sanitizeUserRow(existing);
      safe.isActive = false;
      db.prepare(`UPDATE users SET isActive = 0, data = ? WHERE id = ?`).run(
        JSON.stringify(stripForbiddenUserFields(safe as unknown as Record<string, unknown>)),
        targetId
      );
      db.prepare(`UPDATE refresh_tokens SET revokedAt = ? WHERE userId = ? AND revokedAt IS NULL`).run(
        new Date().toISOString(),
        targetId
      );

      sse.broadcastUserEvent(db, 'USERS_DELETED', targetId, { id: targetId });
      recordSecurityAudit(db, {
        eventType: 'USER_DEACTIVATED',
        severity: 'warning',
        status: 'success',
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        actorRole: req.user!.role,
        ip: req.ip ?? null,
        targetType: 'user',
        targetId,
        details: { email: safe.email, role: safe.role }
      });
      res.status(204).end();
    } catch (err) {
      next(err);
    }
  });

  // --- SITES ROUTES (C5) ---
  app.get('/api/sites', (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const includeArchived = req.user!.role === 'Admin' && req.query.includeArchived === 'true';
      const rows = includeArchived
        ? (db.prepare(`SELECT isArchived, data FROM sites`).all() as Array<{ isArchived: number; data: string }>)
        : (db.prepare(`SELECT isArchived, data FROM sites WHERE isArchived = 0`).all() as Array<{
            isArchived: number;
            data: string;
          }>);
      res.json(
        rows.map((r) => ({
          ...JSON.parse(r.data),
          isArchived: r.isArchived === 1
        }))
      );
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/sites/:id', (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const row = db.prepare(`SELECT isArchived, data FROM sites WHERE id = ?`).get(req.params.id) as
        | { isArchived: number; data: string }
        | undefined;
      if (!row || (row.isArchived === 1 && req.user!.role !== 'Admin')) {
        return res.status(404).json({ error: 'Site introuvable' });
      }
      res.json({ ...JSON.parse(row.data), isArchived: row.isArchived === 1 });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/sites', requireAdmin, (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const parsed = siteSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Données de site invalides' });
      }
      const govCfg = getInputGovernanceConfig();
      const normalizedSiteName =
        normalizeShortText(parsed.data.name, govCfg, { stripTrailingPeriod: true, filterSpecialChars: false }).value ||
        parsed.data.name;
      const data = { ...parsed.data, name: normalizedSiteName, isArchived: false, archivedAt: null };
      db.prepare(`INSERT INTO sites (id, name, type, managerId, isArchived, data) VALUES (?, ?, ?, ?, 0, ?)`).run(
        data.id,
        data.name,
        data.type,
        data.managerId,
        JSON.stringify(data)
      );
      sse.broadcastAuthenticated(db, 'SITES_CREATED', data);
      recordSecurityAudit(db, {
        eventType: 'SITE_CREATED',
        severity: 'info',
        status: 'success',
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        actorRole: req.user!.role,
        ip: req.ip ?? null,
        targetType: 'site',
        targetId: data.id,
        details: { name: data.name }
      });
      res.status(201).json(data);
    } catch (err) {
      next(err);
    }
  });

  app.put('/api/sites/:id', requireAdmin, (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const parsed = siteSchema.safeParse({ ...req.body, id: req.params.id });
      if (!parsed.success) {
        return res.status(400).json({ error: 'Données de site invalides' });
      }
      const existing = db.prepare(`SELECT isArchived FROM sites WHERE id = ?`).get(req.params.id) as
        | { isArchived: number }
        | undefined;
      if (!existing) return res.status(404).json({ error: 'Site introuvable' });

      const govCfg = getInputGovernanceConfig();
      const normalizedSiteName =
        normalizeShortText(parsed.data.name, govCfg, { stripTrailingPeriod: true, filterSpecialChars: false }).value ||
        parsed.data.name;
      const data = {
        ...parsed.data,
        name: normalizedSiteName,
        isArchived: parsed.data.isArchived ?? existing.isArchived === 1
      };
      db.prepare(`UPDATE sites SET name = ?, type = ?, managerId = ?, isArchived = ?, data = ? WHERE id = ?`).run(
        data.name,
        data.type,
        data.managerId,
        data.isArchived ? 1 : 0,
        JSON.stringify(data),
        req.params.id
      );
      sse.broadcastAuthenticated(db, 'SITES_UPDATED', data);
      res.json(data);
    } catch (err) {
      next(err);
    }
  });

  app.delete('/api/sites/:id', requireAdmin, (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const row = db.prepare(`SELECT data FROM sites WHERE id = ?`).get(req.params.id) as { data: string } | undefined;
      if (!row) return res.status(404).json({ error: 'Site introuvable' });

      const parsed = JSON.parse(row.data);
      const archived = { ...parsed, isArchived: true, archivedAt: new Date().toISOString() };
      db.prepare(`UPDATE sites SET isArchived = 1, data = ? WHERE id = ?`).run(JSON.stringify(archived), req.params.id);

      sse.broadcastAuthenticated(db, 'SITES_ARCHIVED', archived);
      recordSecurityAudit(db, {
        eventType: 'SITE_ARCHIVED',
        severity: 'warning',
        status: 'success',
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        actorRole: req.user!.role,
        ip: req.ip ?? null,
        targetType: 'site',
        targetId: req.params.id,
        details: { name: archived.name }
      });
      res.json(archived);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/sites/:id/restore', requireAdmin, (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const row = db.prepare(`SELECT data FROM sites WHERE id = ?`).get(req.params.id) as { data: string } | undefined;
      if (!row) return res.status(404).json({ error: 'Site introuvable' });

      const parsed = JSON.parse(row.data);
      const restored = { ...parsed, isArchived: false, archivedAt: null };
      db.prepare(`UPDATE sites SET isArchived = 0, data = ? WHERE id = ?`).run(JSON.stringify(restored), req.params.id);

      sse.broadcastAuthenticated(db, 'SITES_UPDATED', restored);
      recordSecurityAudit(db, {
        eventType: 'SITE_RESTORED',
        severity: 'info',
        status: 'success',
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        actorRole: req.user!.role,
        ip: req.ip ?? null,
        targetType: 'site',
        targetId: req.params.id,
        details: { name: restored.name }
      });
      res.json(restored);
    } catch (err) {
      next(err);
    }
  });

  // --- TASKS ROUTES ---
  app.get('/api/tasks', requirePermission('tasks.view'), (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const policy = getRbacPolicy(db);
      const rawQuery =
        typeof req.query.q === 'string'
          ? req.query.q
          : typeof req.query.search === 'string'
            ? req.query.search
            : '';
      const normQuery = normalizeForSearch(rawQuery);

      const rows = normQuery
        ? (db
            .prepare(`SELECT data, searchTitle, searchText FROM tasks WHERE searchText LIKE ? OR searchTitle LIKE ?`)
            .all(`%${normQuery}%`, `%${normQuery}%`) as Array<{ data: string; searchTitle?: string | null; searchText?: string | null }>)
        : (db.prepare(`SELECT data FROM tasks`).all() as Array<{ data: string }>);

      const accessible = rows
        .map((r) => JSON.parse(r.data))
        .filter((task) => canAccessTask(policy, req.user!, task));

      const { page, limit } = req.query;
      if (page !== undefined && limit !== undefined) {
        const pageNum = Math.max(1, parseInt(String(page), 10) || 1);
        const limitNum = Math.min(200, Math.max(1, parseInt(String(limit), 10) || 50));
        const offset = (pageNum - 1) * limitNum;
        return res.json({
          data: accessible.slice(offset, offset + limitNum),
          pagination: {
            page: pageNum,
            limit: limitNum,
            total: accessible.length,
            totalPages: Math.ceil(accessible.length / limitNum)
          }
        });
      }

      res.json(accessible);
    } catch (err) {
      next(err);
    }
  });

  // Non-blocking duplicate detection against RBAC-scoped normalized searchTitle index
  app.get('/api/tasks/duplicates', requirePermission('tasks.view'), (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const titleParam = typeof req.query.title === 'string' ? req.query.title : '';
      const excludeId = typeof req.query.excludeId === 'string' ? req.query.excludeId : undefined;
      const govCfg = getInputGovernanceConfig();

      if (!govCfg.duplicateDetectionEnabled || normalizeForSearch(titleParam).length < 4) {
        return res.json({
          enabled: govCfg.duplicateDetectionEnabled,
          thresholdPct: govCfg.duplicateSimilarityThresholdPct,
          matches: []
        });
      }

      const policy = getRbacPolicy(db);
      const rows = db.prepare(`SELECT id, title, searchTitle, data FROM tasks`).all() as Array<{
        id: string;
        title: string | null;
        searchTitle: string | null;
        data: string;
      }>;

      const candidates: Array<{
        id: string;
        title: string;
        searchTitle?: string;
        status?: string;
        priority?: string;
        dueDate?: string;
        internalReference?: string;
      }> = [];

      for (const row of rows) {
        try {
          const parsedTask = JSON.parse(row.data);
          if (!canAccessTask(policy, req.user!, parsedTask)) continue;
          candidates.push({
            id: row.id,
            title: parsedTask.title || row.title || '',
            searchTitle: row.searchTitle || undefined,
            status: parsedTask.status,
            priority: parsedTask.priority,
            dueDate: parsedTask.dueDate,
            internalReference: parsedTask.internalReference
          });
        } catch {
          // Ignore malformed row
        }
      }

      const matches = findSimilarOperations(titleParam, candidates, govCfg, excludeId);
      return res.json({
        enabled: govCfg.duplicateDetectionEnabled,
        thresholdPct: govCfg.duplicateSimilarityThresholdPct,
        matches
      });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/tasks/:id', requirePermission('tasks.view'), (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const row = db.prepare(`SELECT data FROM tasks WHERE id = ?`).get(req.params.id) as { data: string } | undefined;
      if (!row) return res.status(404).json({ error: 'Opération introuvable' });
      const task = JSON.parse(row.data);
      const policy = getRbacPolicy(db);
      if (!canAccessTask(policy, req.user!, task)) {
        recordSecurityAudit(db, {
          eventType: 'ACCESS_DENIED',
          severity: 'warning',
          status: 'denied',
          actorId: req.user!.id,
          actorEmail: req.user!.email,
          actorRole: req.user!.role,
          ip: req.ip ?? null,
          targetType: 'task',
          targetId: req.params.id,
          details: { method: 'GET', taskSiteId: task.siteId }
        });
        return res.status(403).json({ error: 'Opération hors de votre périmètre' });
      }
      res.json(task);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/tasks', requirePermission('tasks.create'), (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const parsed = taskSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Données d’opération invalides' });
      }
      const govCfg = getInputGovernanceConfig();
      const normalized = normalizeAndValidateTaskPayload(parsed.data, govCfg);
      if ('error' in normalized) {
        return res.status(400).json({ error: normalized.error });
      }
      const data = normalized.data;
      const policy = getRbacPolicy(db);
      if (!canAccessTask(policy, req.user!, data)) {
        recordSecurityAudit(db, {
          eventType: 'ACCESS_DENIED',
          severity: 'warning',
          status: 'denied',
          actorId: req.user!.id,
          actorEmail: req.user!.email,
          actorRole: req.user!.role,
          ip: req.ip ?? null,
          targetType: 'task',
          targetId: data.id,
          details: { method: 'POST', taskSiteId: data.siteId }
        });
        return res.status(403).json({ error: 'Impossible de créer une opération hors de votre périmètre' });
      }

      db.prepare(
        `INSERT INTO tasks (id, title, siteId, department, assigneeId, priority, status, type, healthStatus, riskLevel, startDate, dueDate, createdAt, searchTitle, searchText, data)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        data.id,
        data.title,
        data.siteId,
        data.department,
        data.assigneeId,
        data.priority,
        data.status,
        data.type,
        data.healthStatus,
        data.riskLevel,
        data.startDate,
        data.dueDate,
        data.createdAt,
        normalized.searchTitle,
        normalized.searchText,
        JSON.stringify(data)
      );

      sse.broadcastTaskEvent(db, 'TASKS_CREATED', data);
      handleTaskCreatedNotifications(db, sse, data, req.user!.id, req.user!.name, req.user!.email);
      triggerQueueFlushAsync();
      res.status(201).json(data);
    } catch (err) {
      next(err);
    }
  });

  app.put('/api/tasks/:id', requirePermission('tasks.edit'), (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const oldRow = db.prepare(`SELECT data FROM tasks WHERE id = ?`).get(req.params.id) as { data: string } | undefined;
      if (!oldRow) return res.status(404).json({ error: 'Opération introuvable' });
      const oldTask = JSON.parse(oldRow.data);

      const policy = getRbacPolicy(db);
      if (!canAccessTask(policy, req.user!, oldTask)) {
        recordSecurityAudit(db, {
          eventType: 'ACCESS_DENIED',
          severity: 'warning',
          status: 'denied',
          actorId: req.user!.id,
          actorEmail: req.user!.email,
          actorRole: req.user!.role,
          ip: req.ip ?? null,
          targetType: 'task',
          targetId: req.params.id,
          details: { method: 'PUT', taskSiteId: oldTask.siteId }
        });
        return res.status(403).json({ error: 'Opération hors de votre périmètre' });
      }

      const parsed = taskSchema.safeParse({ ...req.body, id: req.params.id });
      if (!parsed.success) {
        return res.status(400).json({ error: 'Données d’opération invalides' });
      }
      const govCfg = getInputGovernanceConfig();
      const normalized = normalizeAndValidateTaskPayload(parsed.data, govCfg, oldTask);
      if ('error' in normalized) {
        return res.status(400).json({ error: normalized.error });
      }
      const data = normalized.data;
      if (!canAccessTask(policy, req.user!, data)) {
        recordSecurityAudit(db, {
          eventType: 'ACCESS_DENIED',
          severity: 'warning',
          status: 'denied',
          actorId: req.user!.id,
          actorEmail: req.user!.email,
          actorRole: req.user!.role,
          ip: req.ip ?? null,
          targetType: 'task',
          targetId: req.params.id,
          details: { method: 'PUT', targetSiteId: data.siteId }
        });
        return res.status(403).json({ error: 'Impossible de déplacer l’opération hors de votre périmètre' });
      }

      // Forward-only state machine enforcement: launched tasks/steps can never revert backward
      const transitionCheck = validateTaskUpdateTransitions(oldTask, data);
      if (!transitionCheck.allowed) {
        recordSecurityAudit(db, {
          eventType: 'TASK_REGRESSION_BLOCKED',
          severity: 'warning',
          status: 'denied',
          actorId: req.user!.id,
          actorEmail: req.user!.email,
          actorRole: req.user!.role,
          ip: req.ip ?? null,
          targetType: 'task',
          targetId: req.params.id,
          details: { fromStatus: oldTask.status, toStatus: data.status }
        });
        return res.status(409).json({
          error:
            transitionCheck.error ||
            'Action impossible : une tâche lancée ne peut pas revenir à un état antérieur'
        });
      }

      db.prepare(
        `UPDATE tasks SET title = ?, siteId = ?, department = ?, assigneeId = ?, priority = ?, status = ?, type = ?, healthStatus = ?, riskLevel = ?, startDate = ?, dueDate = ?, createdAt = ?, searchTitle = ?, searchText = ?, data = ? WHERE id = ?`
      ).run(
        data.title,
        data.siteId,
        data.department,
        data.assigneeId,
        data.priority,
        data.status,
        data.type,
        data.healthStatus,
        data.riskLevel,
        data.startDate,
        data.dueDate,
        data.createdAt,
        normalized.searchTitle,
        normalized.searchText,
        JSON.stringify(data),
        req.params.id
      );

      sse.broadcastTaskEvent(db, 'TASKS_UPDATED', data);
      handleTaskUpdatedNotifications(db, sse, oldTask, data, req.user!.id, req.user!.name, req.user!.email);
      triggerQueueFlushAsync();
      res.json(data);
    } catch (err) {
      next(err);
    }
  });

  app.delete('/api/tasks/:id', requirePermission('tasks.delete'), (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const oldRow = db.prepare(`SELECT data FROM tasks WHERE id = ?`).get(req.params.id) as { data: string } | undefined;
      if (!oldRow) return res.status(404).json({ error: 'Opération introuvable' });
      const oldTask = JSON.parse(oldRow.data);

      const policy = getRbacPolicy(db);
      if (!canAccessTask(policy, req.user!, oldTask)) {
        recordSecurityAudit(db, {
          eventType: 'ACCESS_DENIED',
          severity: 'warning',
          status: 'denied',
          actorId: req.user!.id,
          actorEmail: req.user!.email,
          actorRole: req.user!.role,
          ip: req.ip ?? null,
          targetType: 'task',
          targetId: req.params.id,
          details: { method: 'DELETE', taskSiteId: oldTask.siteId }
        });
        return res.status(403).json({ error: 'Opération hors de votre périmètre' });
      }

      db.prepare(`DELETE FROM tasks WHERE id = ?`).run(req.params.id);
      recordSecurityAudit(db, {
        eventType: 'TASK_DELETED',
        severity: 'warning',
        status: 'success',
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        actorRole: req.user!.role,
        ip: req.ip ?? null,
        targetType: 'task',
        targetId: req.params.id,
        details: { title: oldTask.title, siteId: oldTask.siteId }
      });
      sse.broadcastTaskEvent(db, 'TASKS_DELETED', oldTask, { id: req.params.id });
      res.status(204).end();
    } catch (err) {
      next(err);
    }
  });

  // Duplicate an existing operation (resets workflow blocks, micro-steps, SLA dates, execution state; never clones active recurrence)
  app.post('/api/tasks/:id/duplicate', requirePermission('tasks.create'), (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const sourceRow = db.prepare(`SELECT data FROM tasks WHERE id = ?`).get(req.params.id) as { data: string } | undefined;
      if (!sourceRow) return res.status(404).json({ error: 'Opération source introuvable' });
      const sourceTask = JSON.parse(sourceRow.data) as GenericTaskRecord;

      const policy = getRbacPolicy(db);
      if (!canAccessTask(policy, req.user!, sourceTask)) {
        recordSecurityAudit(db, {
          eventType: 'ACCESS_DENIED',
          severity: 'warning',
          status: 'denied',
          actorId: req.user!.id,
          actorEmail: req.user!.email,
          actorRole: req.user!.role,
          ip: req.ip ?? null,
          targetType: 'task',
          targetId: req.params.id,
          details: { method: 'POST', path: req.path, taskSiteId: sourceTask.siteId }
        });
        return res.status(403).json({ error: 'Opération hors de votre périmètre' });
      }

      const parsedOpts = duplicateTaskOptionsSchema.safeParse(req.body ?? {});
      if (!parsedOpts.success) {
        return res.status(400).json({
          error: parsedOpts.error.issues[0]?.message || 'Options de duplication invalides'
        });
      }

      const govCfg = getInputGovernanceConfig();
      const bizRow = db.prepare(`SELECT data FROM settings WHERE id = 'business_rules_config'`).get() as
        | { data: string }
        | undefined;
      let businessCfg: BusinessRulesConfigServer | undefined;
      if (bizRow) {
        try {
          businessCfg = resolveBusinessRulesConfig(JSON.parse(bizRow.data));
        } catch {
          businessCfg = resolveBusinessRulesConfig();
        }
      }

      const { task: clonedTask, searchTitle, searchText } = buildClonedTaskRecord({
        source: sourceTask,
        mode: 'duplicate',
        actor: { id: req.user!.id, name: req.user!.name },
        govCfg,
        businessCfg,
        options: parsedOpts.data
      });

      const titleCheck = validateOperationTitle(clonedTask.title, govCfg);
      if (!titleCheck.valid) {
        return res.status(400).json({ error: titleCheck.error || 'Titre de la copie invalide' });
      }

      if (!canAccessTask(policy, req.user!, clonedTask)) {
        recordSecurityAudit(db, {
          eventType: 'ACCESS_DENIED',
          severity: 'warning',
          status: 'denied',
          actorId: req.user!.id,
          actorEmail: req.user!.email,
          actorRole: req.user!.role,
          ip: req.ip ?? null,
          targetType: 'task',
          targetId: clonedTask.id,
          details: { method: 'POST', path: req.path, targetSiteId: clonedTask.siteId }
        });
        return res.status(403).json({ error: 'Impossible de dupliquer vers un site ou périmètre non autorisé' });
      }

      db.prepare(
        `INSERT INTO tasks (id, title, siteId, department, assigneeId, priority, status, type, healthStatus, riskLevel, startDate, dueDate, createdAt, searchTitle, searchText, data)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        clonedTask.id,
        clonedTask.title,
        clonedTask.siteId,
        clonedTask.department,
        clonedTask.assigneeId,
        clonedTask.priority,
        clonedTask.status,
        clonedTask.type,
        clonedTask.healthStatus,
        clonedTask.riskLevel,
        clonedTask.startDate,
        clonedTask.dueDate,
        clonedTask.createdAt,
        searchTitle,
        searchText,
        JSON.stringify(clonedTask)
      );

      recordSecurityAudit(db, {
        eventType: 'TASK_DUPLICATED',
        severity: 'info',
        status: 'success',
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        actorRole: req.user!.role,
        ip: req.ip ?? null,
        targetType: 'task',
        targetId: clonedTask.id,
        details: { sourceTaskId: sourceTask.id, title: clonedTask.title, siteId: clonedTask.siteId }
      });

      sse.broadcastTaskEvent(db, 'TASKS_CREATED', clonedTask);
      handleTaskCreatedNotifications(db, sse, clonedTask, req.user!.id, req.user!.name, req.user!.email);
      triggerQueueFlushAsync();
      res.status(201).json(clonedTask);
    } catch (err) {
      next(err);
    }
  });

  // Configure, pause, resume, or disable automated periodic recurrence on an operation
  app.put('/api/tasks/:id/recurrence', requirePermission('tasks.edit'), (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const policy = getRbacPolicy(db);
      if (!hasPermission(policy, req.user!, 'tasks.create')) {
        return res.status(403).json({ error: 'La permission de création d’opérations est requise pour configurer une automatisation' });
      }

      const existingRow = db.prepare(`SELECT data FROM tasks WHERE id = ?`).get(req.params.id) as { data: string } | undefined;
      if (!existingRow) return res.status(404).json({ error: 'Opération introuvable' });
      const existingTask = JSON.parse(existingRow.data) as GenericTaskRecord;

      if (!canAccessTask(policy, req.user!, existingTask)) {
        recordSecurityAudit(db, {
          eventType: 'ACCESS_DENIED',
          severity: 'warning',
          status: 'denied',
          actorId: req.user!.id,
          actorEmail: req.user!.email,
          actorRole: req.user!.role,
          ip: req.ip ?? null,
          targetType: 'task',
          targetId: req.params.id,
          details: { method: 'PUT', path: req.path, taskSiteId: existingTask.siteId }
        });
        return res.status(403).json({ error: 'Opération hors de votre périmètre' });
      }

      if (existingTask.status === 'Annulé' && req.body?.recurrence?.isActive) {
        return res.status(409).json({ error: 'Impossible d’activer une automatisation sur une opération annulée' });
      }

      const parsed = recurrenceUpdateSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          error: parsed.error.issues[0]?.message || 'Configuration de récurrence invalide'
        });
      }

      const nowIso = new Date().toISOString();
      const incoming = parsed.data.recurrence;
      let nextRecurrence = incoming ?? undefined;

      if (nextRecurrence) {
        const nextDateValid =
          nextRecurrence.nextGenerationDate && !Number.isNaN(new Date(nextRecurrence.nextGenerationDate).getTime());
        nextRecurrence = {
          ...nextRecurrence,
          generatedCount: nextRecurrence.generatedCount ?? existingTask.recurrence?.generatedCount ?? 0,
          lastGeneratedDate: nextRecurrence.lastGeneratedDate ?? existingTask.recurrence?.lastGeneratedDate,
          nextGenerationDate: nextDateValid
            ? new Date(nextRecurrence.nextGenerationDate).toISOString()
            : computeNextOccurrenceDate(nextRecurrence, Date.now())
        };
      }

      const auditDetails = !nextRecurrence
        ? 'Automatisation périodique supprimée'
        : nextRecurrence.isActive
          ? `Automatisation activée (${nextRecurrence.frequency}, intervalle ${nextRecurrence.interval}${
              nextRecurrence.dayOfMonth ? `, jour ${nextRecurrence.dayOfMonth}` : ''
            }) — prochaine génération : ${nextRecurrence.nextGenerationDate.slice(0, 10)}`
          : 'Automatisation périodique mise en pause';

      const updatedTask: GenericTaskRecord = {
        ...existingTask,
        recurrence: nextRecurrence,
        auditLog: [
          ...(existingTask.auditLog || []),
          {
            id: `log_rec_cfg_${Date.now()}`,
            timestamp: nowIso,
            userId: req.user!.id,
            userName: req.user!.name,
            action: 'AUTOMATISATION_CONFIG',
            details: auditDetails
          }
        ].slice(-1000)
      };

      db.prepare(`UPDATE tasks SET data = ? WHERE id = ?`).run(JSON.stringify(updatedTask), req.params.id);

      recordSecurityAudit(db, {
        eventType: 'TASK_RECURRENCE_UPDATED',
        severity: 'info',
        status: 'success',
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        actorRole: req.user!.role,
        ip: req.ip ?? null,
        targetType: 'task',
        targetId: req.params.id,
        details: {
          enabled: Boolean(nextRecurrence?.isActive),
          frequency: nextRecurrence?.frequency ?? null,
          interval: nextRecurrence?.interval ?? null,
          dayOfMonth: nextRecurrence?.dayOfMonth ?? null,
          nextGenerationDate: nextRecurrence?.nextGenerationDate ?? null
        }
      });

      sse.broadcastTaskEvent(db, 'TASKS_UPDATED', updatedTask);
      res.json(updatedTask);
    } catch (err) {
      next(err);
    }
  });

  // Immediately run an automated operation once on demand ("Générer maintenant")
  app.post('/api/tasks/:id/recurrence/trigger', requirePermission('tasks.create'), (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const policy = getRbacPolicy(db);
      if (!hasPermission(policy, req.user!, 'tasks.edit')) {
        return res.status(403).json({ error: 'Permission insuffisante pour exécuter cette automatisation' });
      }

      const existingRow = db.prepare(`SELECT data FROM tasks WHERE id = ?`).get(req.params.id) as { data: string } | undefined;
      if (!existingRow) return res.status(404).json({ error: 'Opération introuvable' });
      const existingTask = JSON.parse(existingRow.data) as GenericTaskRecord;

      if (!canAccessTask(policy, req.user!, existingTask)) {
        recordSecurityAudit(db, {
          eventType: 'ACCESS_DENIED',
          severity: 'warning',
          status: 'denied',
          actorId: req.user!.id,
          actorEmail: req.user!.email,
          actorRole: req.user!.role,
          ip: req.ip ?? null,
          targetType: 'task',
          targetId: req.params.id,
          details: { method: 'POST', path: req.path, taskSiteId: existingTask.siteId }
        });
        return res.status(403).json({ error: 'Opération hors de votre périmètre' });
      }
      if (!existingTask.recurrence) {
        return res.status(400).json({ error: 'Aucune règle d’automatisation configurée sur cette opération' });
      }
      if (existingTask.status === 'Annulé') {
        return res.status(409).json({ error: 'Impossible de déclencher une automatisation sur une opération annulée' });
      }

      const triggered = executeRecurrenceForTask(db, sse, req.params.id, {
        force: true,
        actor: {
          id: req.user!.id,
          name: req.user!.name,
          email: req.user!.email,
          role: req.user!.role,
          ip: req.ip ?? null
        }
      });

      if (!triggered) {
        return res.status(400).json({ error: 'Impossible de générer une occurrence pour cette opération' });
      }

      triggerQueueFlushAsync();
      res.status(201).json(triggered);
    } catch (err) {
      next(err);
    }
  });

  // --- NOTIFICATIONS ROUTES (N2) ---
  app.post('/api/notifications', (_req: AuthenticatedRequest, res: Response) => {
    return res.status(403).json({ error: 'La création directe de notifications est interdite (générées côté serveur uniquement)' });
  });

  app.get('/api/notifications', (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const rows = db
        .prepare(`SELECT data FROM notifications WHERE userId = ? ORDER BY rowid DESC`)
        .all(req.user!.id) as Array<{ data: string }>;
      res.json(rows.map((r) => JSON.parse(r.data)));
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/notifications/:id', (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const row = db
        .prepare(`SELECT userId, data FROM notifications WHERE id = ?`)
        .get(req.params.id) as { userId: string; data: string } | undefined;
      if (!row) return res.status(404).json({ error: 'Notification introuvable' });
      if (row.userId !== req.user!.id) {
        return res.status(403).json({ error: 'Accès interdit à la notification d’un autre utilisateur' });
      }
      res.json(JSON.parse(row.data));
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/notifications/mark-all-read', (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const rows = db
        .prepare(`SELECT id, data FROM notifications WHERE userId = ?`)
        .all(req.user!.id) as Array<{ id: string; data: string }>;
      const updateStmt = db.prepare(`UPDATE notifications SET data = ? WHERE id = ? AND userId = ?`);
      const tx = db.transaction(() => {
        for (const r of rows) {
          const parsed = JSON.parse(r.data);
          if (!parsed.isRead) {
            parsed.isRead = true;
            updateStmt.run(JSON.stringify(parsed), r.id, req.user!.id);
          }
        }
      });
      tx();
      res.json({ success: true });
    } catch (err) {
      next(err);
    }
  });

  const handleNotificationReadUpdate = (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const row = db
        .prepare(`SELECT userId, data FROM notifications WHERE id = ?`)
        .get(req.params.id) as { userId: string; data: string } | undefined;
      if (!row) return res.status(404).json({ error: 'Notification introuvable' });
      if (row.userId !== req.user!.id) {
        return res.status(403).json({ error: 'Modification interdite sur la notification d’un autre utilisateur' });
      }

      const parsed = notificationUpdateSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Seul le champ isRead (booléen) peut être modifié' });
      }

      const existing = JSON.parse(row.data);
      const updated = { ...existing, isRead: parsed.data.isRead };
      db.prepare(`UPDATE notifications SET data = ? WHERE id = ? AND userId = ?`).run(
        JSON.stringify(updated),
        req.params.id,
        req.user!.id
      );
      res.json(updated);
    } catch (err) {
      next(err);
    }
  };

  app.put('/api/notifications/:id', handleNotificationReadUpdate);
  app.patch('/api/notifications/:id/read', handleNotificationReadUpdate);

  app.delete('/api/notifications/:id', (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const row = db
        .prepare(`SELECT userId FROM notifications WHERE id = ?`)
        .get(req.params.id) as { userId: string } | undefined;
      if (!row) return res.status(404).json({ error: 'Notification introuvable' });
      if (row.userId !== req.user!.id) {
        return res.status(403).json({ error: 'Suppression interdite sur la notification d’un autre utilisateur' });
      }

      db.prepare(`DELETE FROM notifications WHERE id = ? AND userId = ?`).run(req.params.id, req.user!.id);
      res.status(204).end();
    } catch (err) {
      next(err);
    }
  });

  // --- WORKFLOW TEMPLATES & TASK CONFIGURATIONS ---
  app.get('/api/workflow_templates', (_req, res, next) => {
    try {
      const rows = db.prepare(`SELECT data FROM workflow_templates`).all() as Array<{ data: string }>;
      res.json(rows.map((r) => JSON.parse(r.data)));
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/workflow_templates', requirePermission('workflow_settings.create'), (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const parsed = workflowTemplateSchema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ error: 'Modèle de workflow invalide' });
      const govCfg = getInputGovernanceConfig();
      const tplData = {
        ...parsed.data,
        name: normalizeShortText(parsed.data.name, govCfg, { stripTrailingPeriod: true }).value || parsed.data.name,
        description: normalizeDescription(parsed.data.description || '', govCfg).value,
        steps: parsed.data.steps.map((s) => ({
          ...s,
          title: normalizeShortText(s.title, govCfg, { stripTrailingPeriod: true }).value || s.title,
          ...(s.description ? { description: normalizeDescription(s.description, govCfg).value } : {})
        }))
      };
      db.prepare(`INSERT INTO workflow_templates (id, data) VALUES (?, ?)`).run(tplData.id, JSON.stringify(tplData));
      recordSecurityAudit(db, {
        eventType: 'WORKFLOW_CREATED',
        severity: 'info',
        status: 'success',
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        actorRole: req.user!.role,
        ip: req.ip ?? null,
        targetType: 'workflow_template',
        targetId: tplData.id,
        details: { name: tplData.name, code: tplData.code || null, scope: tplData.scope || null, stepsCount: tplData.steps.length }
      });
      sse.broadcastAuthenticated(db, 'WORKFLOW_TEMPLATES_CREATED', tplData);
      res.status(201).json(tplData);
    } catch (err) {
      next(err);
    }
  });

  app.put('/api/workflow_templates/:id', requirePermission('workflow_settings.edit'), (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const parsed = workflowTemplateSchema.safeParse({ ...req.body, id: req.params.id });
      if (!parsed.success) return res.status(400).json({ error: 'Modèle de workflow invalide' });
      const govCfg = getInputGovernanceConfig();
      const tplData = {
        ...parsed.data,
        name: normalizeShortText(parsed.data.name, govCfg, { stripTrailingPeriod: true }).value || parsed.data.name,
        description: normalizeDescription(parsed.data.description || '', govCfg).value,
        steps: parsed.data.steps.map((s) => ({
          ...s,
          title: normalizeShortText(s.title, govCfg, { stripTrailingPeriod: true }).value || s.title,
          ...(s.description ? { description: normalizeDescription(s.description, govCfg).value } : {})
        }))
      };
      const result = db
        .prepare(`UPDATE workflow_templates SET data = ? WHERE id = ?`)
        .run(JSON.stringify(tplData), req.params.id);
      if (result.changes === 0) return res.status(404).json({ error: 'Modèle introuvable' });

      const taskRows = db.prepare(`SELECT data FROM tasks`).all() as Array<{ data: string }>;
      let inUseTasksCount = 0;
      for (const row of taskRows) {
        try {
          const t = JSON.parse(row.data) as { workflowTemplateId?: string };
          if (t.workflowTemplateId === req.params.id) inUseTasksCount += 1;
        } catch {
          // ignore malformed task JSON
        }
      }

      recordSecurityAudit(db, {
        eventType: 'WORKFLOW_UPDATED',
        severity: inUseTasksCount > 0 ? 'warning' : 'info',
        status: 'success',
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        actorRole: req.user!.role,
        ip: req.ip ?? null,
        targetType: 'workflow_template',
        targetId: req.params.id,
        details: { name: tplData.name, code: tplData.code || null, version: tplData.version ?? null, inUseTasksCount }
      });
      sse.broadcastAuthenticated(db, 'WORKFLOW_TEMPLATES_UPDATED', tplData);
      res.json(tplData);
    } catch (err) {
      next(err);
    }
  });

  app.delete('/api/workflow_templates/:id', requirePermission('workflow_settings.delete'), (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const existingRow = db.prepare(`SELECT data FROM workflow_templates WHERE id = ?`).get(req.params.id) as { data: string } | undefined;
      const result = db.prepare(`DELETE FROM workflow_templates WHERE id = ?`).run(req.params.id);
      if (result.changes === 0) return res.status(404).json({ error: 'Modèle introuvable' });

      let templateName: string | null = null;
      if (existingRow) {
        try {
          templateName = (JSON.parse(existingRow.data) as { name?: string }).name || null;
        } catch {
          templateName = null;
        }
      }

      recordSecurityAudit(db, {
        eventType: 'WORKFLOW_DELETED',
        severity: 'warning',
        status: 'success',
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        actorRole: req.user!.role,
        ip: req.ip ?? null,
        targetType: 'workflow_template',
        targetId: req.params.id,
        details: { name: templateName }
      });
      sse.broadcastAuthenticated(db, 'WORKFLOW_TEMPLATES_DELETED', { id: req.params.id });
      res.status(204).end();
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/task_configurations', (req, res, next) => {
    try {
      const includeArchived = req.query.includeArchived === 'true';
      const rows = db.prepare(`SELECT data FROM task_configurations`).all() as Array<{ data: string }>;
      const parsed = rows.map((r) => JSON.parse(r.data) as { isArchived?: boolean; legacy?: boolean });
      res.json(includeArchived ? parsed : parsed.filter((c) => !c.isArchived));
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/task_configurations', requirePermission('workflow_settings.create'), (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const parsed = taskConfigurationSchema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ error: 'Configuration de tâche invalide' });
      const govCfg = getInputGovernanceConfig();
      const cfgData = {
        ...parsed.data,
        category: normalizeLegacyCategory(parsed.data.category),
        title: normalizeShortText(parsed.data.title, govCfg, { stripTrailingPeriod: true }).value || parsed.data.title,
        defaultMicroSteps: parsed.data.defaultMicroSteps.map(
          (ms) => normalizeShortText(ms, govCfg, { stripTrailingPeriod: true }).value || ms
        )
      };
      db.prepare(`INSERT INTO task_configurations (id, data) VALUES (?, ?)`).run(cfgData.id, JSON.stringify(cfgData));
      recordSecurityAudit(db, {
        eventType: 'OPERATIONAL_UNIT_CREATED',
        severity: 'info',
        status: 'success',
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        actorRole: req.user!.role,
        ip: req.ip ?? null,
        targetType: 'task_configuration',
        targetId: cfgData.id,
        details: { title: cfgData.title, category: cfgData.category, type: cfgData.type, defaultSlaHours: cfgData.defaultSlaHours }
      });
      sse.broadcastAuthenticated(db, 'TASK_CONFIGURATIONS_CREATED', cfgData);
      res.status(201).json(cfgData);
    } catch (err) {
      next(err);
    }
  });

  app.put('/api/task_configurations/:id', requirePermission('workflow_settings.edit'), (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const parsed = taskConfigurationSchema.safeParse({ ...req.body, id: req.params.id });
      if (!parsed.success) return res.status(400).json({ error: 'Configuration de tâche invalide' });
      const govCfg = getInputGovernanceConfig();
      const cfgData = {
        ...parsed.data,
        category: normalizeLegacyCategory(parsed.data.category),
        title: normalizeShortText(parsed.data.title, govCfg, { stripTrailingPeriod: true }).value || parsed.data.title,
        defaultMicroSteps: parsed.data.defaultMicroSteps.map(
          (ms) => normalizeShortText(ms, govCfg, { stripTrailingPeriod: true }).value || ms
        )
      };
      const result = db
        .prepare(`UPDATE task_configurations SET data = ? WHERE id = ?`)
        .run(JSON.stringify(cfgData), req.params.id);
      if (result.changes === 0) return res.status(404).json({ error: 'Configuration introuvable' });
      recordSecurityAudit(db, {
        eventType: 'OPERATIONAL_UNIT_UPDATED',
        severity: 'info',
        status: 'success',
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        actorRole: req.user!.role,
        ip: req.ip ?? null,
        targetType: 'task_configuration',
        targetId: req.params.id,
        details: { title: cfgData.title, category: cfgData.category, defaultSlaHours: cfgData.defaultSlaHours }
      });
      sse.broadcastAuthenticated(db, 'TASK_CONFIGURATIONS_UPDATED', cfgData);
      res.json(cfgData);
    } catch (err) {
      next(err);
    }
  });

  app.delete('/api/task_configurations/:id', requirePermission('workflow_settings.delete'), (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const existingRow = db.prepare(`SELECT data FROM task_configurations WHERE id = ?`).get(req.params.id) as { data: string } | undefined;
      const result = db.prepare(`DELETE FROM task_configurations WHERE id = ?`).run(req.params.id);
      if (result.changes === 0) return res.status(404).json({ error: 'Configuration introuvable' });
      let unitTitle: string | null = null;
      if (existingRow) {
        try {
          unitTitle = (JSON.parse(existingRow.data) as { title?: string }).title || null;
        } catch {
          unitTitle = null;
        }
      }
      recordSecurityAudit(db, {
        eventType: 'OPERATIONAL_UNIT_DELETED',
        severity: 'warning',
        status: 'success',
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        actorRole: req.user!.role,
        ip: req.ip ?? null,
        targetType: 'task_configuration',
        targetId: req.params.id,
        details: { title: unitTitle }
      });
      sse.broadcastAuthenticated(db, 'TASK_CONFIGURATIONS_DELETED', { id: req.params.id });
      res.status(204).end();
    } catch (err) {
      next(err);
    }
  });

  // --- COMPARISON MATRICES (C10 & N6) ---
  const canAccessMatrixByTaskId = (user: SafeUser, taskId?: string): boolean => {
    if (!taskId) return true;
    const taskRow = db.prepare(`SELECT data FROM tasks WHERE id = ?`).get(taskId) as { data: string } | undefined;
    if (!taskRow) return true;
    try {
      const task = JSON.parse(taskRow.data);
      return canAccessTask(getRbacPolicy(db), user, task);
    } catch {
      return true;
    }
  };

  app.get('/api/comparison_matrices', requirePermission('modules.analysis'), (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const rows = db.prepare(`SELECT data FROM comparison_matrices`).all() as Array<{ data: string }>;
      const visible = rows
        .map((r) => JSON.parse(r.data) as { taskId?: string })
        .filter((m) => canAccessMatrixByTaskId(req.user!, m.taskId));
      res.json(visible);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/comparison_matrices', requirePermission('modules.analysis'), (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const parsed = comparisonMatrixSchema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ error: 'Matrice de comparaison invalide' });
      if (!canAccessMatrixByTaskId(req.user!, parsed.data.taskId)) {
        return res.status(403).json({ error: 'Opération liée hors de votre périmètre' });
      }
      const govCfg = getInputGovernanceConfig();
      const matData = {
        ...parsed.data,
        title: normalizeShortText(parsed.data.title, govCfg, { stripTrailingPeriod: true }).value || parsed.data.title,
        ...(parsed.data.productName
          ? { productName: normalizeShortText(parsed.data.productName, govCfg, { stripTrailingPeriod: true }).value }
          : {}),
        ...(parsed.data.recommendation
          ? { recommendation: normalizeDescription(parsed.data.recommendation, govCfg).value }
          : {})
      };
      db.prepare(`INSERT INTO comparison_matrices (id, data) VALUES (?, ?)`).run(matData.id, JSON.stringify(matData));
      res.status(201).json(matData);
    } catch (err) {
      next(err);
    }
  });

  app.put('/api/comparison_matrices/:id', requirePermission('modules.analysis'), (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const existingRow = db.prepare(`SELECT data FROM comparison_matrices WHERE id = ?`).get(req.params.id) as
        | { data: string }
        | undefined;
      if (!existingRow) return res.status(404).json({ error: 'Matrice introuvable' });
      const existingMat = JSON.parse(existingRow.data) as { taskId?: string };
      if (!canAccessMatrixByTaskId(req.user!, existingMat.taskId)) {
        return res.status(403).json({ error: 'Matrice hors de votre périmètre' });
      }
      const parsed = comparisonMatrixSchema.safeParse({ ...req.body, id: req.params.id });
      if (!parsed.success) return res.status(400).json({ error: 'Matrice de comparaison invalide' });
      if (!canAccessMatrixByTaskId(req.user!, parsed.data.taskId)) {
        return res.status(403).json({ error: 'Opération liée hors de votre périmètre' });
      }
      const govCfg = getInputGovernanceConfig();
      const matData = {
        ...parsed.data,
        title: normalizeShortText(parsed.data.title, govCfg, { stripTrailingPeriod: true }).value || parsed.data.title,
        ...(parsed.data.productName
          ? { productName: normalizeShortText(parsed.data.productName, govCfg, { stripTrailingPeriod: true }).value }
          : {}),
        ...(parsed.data.recommendation
          ? { recommendation: normalizeDescription(parsed.data.recommendation, govCfg).value }
          : {})
      };
      db.prepare(`UPDATE comparison_matrices SET data = ? WHERE id = ?`).run(JSON.stringify(matData), req.params.id);
      res.json(matData);
    } catch (err) {
      next(err);
    }
  });

  app.delete('/api/comparison_matrices/:id', requirePermission('modules.analysis'), (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const existingRow = db.prepare(`SELECT data FROM comparison_matrices WHERE id = ?`).get(req.params.id) as
        | { data: string }
        | undefined;
      if (!existingRow) return res.status(404).json({ error: 'Matrice introuvable' });
      const existingMat = JSON.parse(existingRow.data) as { taskId?: string; title?: string };
      if (!canAccessMatrixByTaskId(req.user!, existingMat.taskId)) {
        return res.status(403).json({ error: 'Matrice hors de votre périmètre' });
      }
      db.prepare(`DELETE FROM comparison_matrices WHERE id = ?`).run(req.params.id);
      recordSecurityAudit(db, {
        eventType: 'COMPARISON_MATRIX_DELETED',
        severity: 'warning',
        status: 'success',
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        actorRole: req.user!.role,
        ip: req.ip ?? null,
        targetType: 'comparison_matrix',
        targetId: req.params.id,
        details: { title: existingMat.title ?? null, taskId: existingMat.taskId ?? null }
      });
      res.status(204).end();
    } catch (err) {
      next(err);
    }
  });

  // --- SETTINGS ROUTES (N7) ---
  app.get('/api/settings', requireAdmin, (_req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const rows = db
        .prepare(
          `SELECT id, data FROM settings WHERE id IN ('company_info', 'global_rules', 'report_config', 'analysis_settings', 'dashboard_widget_order', 'input_governance', 'business_rules_config', 'supplier_governance_config', 'comex_config', 'budget_match_config')`
        )
        .all() as Array<{ id: string; data: string }>;
      res.json(rows.map((r) => ({ id: r.id, ...JSON.parse(r.data) })));
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/settings/:id', (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const settingId = req.params.id;
      // Never expose ldap_config, smtp_config, erp_connector_config or rbac_policy through generic /api/settings
      if (
        settingId === 'ldap_config' ||
        settingId === 'smtp_config' ||
        settingId === 'erp_connector_config' ||
        settingId === 'rbac_policy'
      ) {
        return res.status(403).json({ error: 'Utilisez la route d’administration dédiée pour ce paramètre' });
      }
      if (!PUBLIC_SETTINGS_KEYS.has(settingId) && req.user!.role !== 'Admin') {
        return res.status(403).json({ error: 'Paramètre réservé aux administrateurs' });
      }
      const row = db.prepare(`SELECT data FROM settings WHERE id = ?`).get(settingId) as { data: string } | undefined;
      if (!row) return res.status(404).json({ error: 'Paramètre introuvable' });
      res.json(JSON.parse(row.data));
    } catch (err) {
      next(err);
    }
  });

  app.put('/api/settings/:id', (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const settingId = req.params.id;
      const schema = SETTINGS_SCHEMAS[settingId];
      if (!schema) {
        return res.status(400).json({ error: 'Clé de paramètre non autorisée' });
      }

      if (settingId === 'analysis_settings') {
        const policy = getRbacPolicy(db);
        const canCreate = hasPermission(policy, req.user ?? null, 'workflow_settings.create');
        const canEdit = hasPermission(policy, req.user ?? null, 'workflow_settings.edit');
        const canDelete = hasPermission(policy, req.user ?? null, 'workflow_settings.delete');

        const parsed = schema.safeParse(req.body);
        if (!parsed.success) {
          return res.status(400).json({ error: 'Valeur de paramètre invalide' });
        }

        const existingRow = db.prepare(`SELECT data FROM settings WHERE id = 'analysis_settings'`).get() as
          | { data: string }
          | undefined;
        let existingCriteria: Array<{ id: string; [key: string]: unknown }> = [];
        let existingWindow: string | undefined;
        let existingThreshold: number | undefined;
        if (existingRow) {
          try {
            const prev = JSON.parse(existingRow.data) as {
              defaultCriteria?: Array<{ id: string; [key: string]: unknown }>;
              defaultCompareWindow?: string;
              autoRecommendThreshold?: number;
            };
            existingCriteria = Array.isArray(prev.defaultCriteria) ? prev.defaultCriteria : [];
            existingWindow = prev.defaultCompareWindow;
            existingThreshold = prev.autoRecommendThreshold;
          } catch {
            existingCriteria = [];
          }
        }

        const incoming = parsed.data as {
          defaultCriteria: Array<{ id: string; [key: string]: unknown }>;
          defaultCompareWindow?: string;
          autoRecommendThreshold?: number;
        };
        const existingMap = new Map(existingCriteria.map((c) => [c.id, c]));
        const incomingMap = new Map(incoming.defaultCriteria.map((c) => [c.id, c]));

        const hasAdded = incoming.defaultCriteria.some((c) => !existingMap.has(c.id));
        const hasRemoved = existingCriteria.some((c) => !incomingMap.has(c.id));
        const hasModifiedExisting =
          incoming.defaultCriteria.some((c) => {
            const prev = existingMap.get(c.id);
            return prev ? JSON.stringify(prev) !== JSON.stringify(c) : false;
          }) ||
          (incoming.defaultCompareWindow !== undefined && incoming.defaultCompareWindow !== existingWindow) ||
          (incoming.autoRecommendThreshold !== undefined && incoming.autoRecommendThreshold !== existingThreshold);

        const requiredMissing: PermissionAction[] = [];
        if (hasAdded && !canCreate) requiredMissing.push('workflow_settings.create');
        if (hasRemoved && !canDelete) requiredMissing.push('workflow_settings.delete');
        if (hasModifiedExisting && !canEdit) requiredMissing.push('workflow_settings.edit');
        if (!hasAdded && !hasRemoved && !hasModifiedExisting && !canEdit && !canCreate && !canDelete) {
          requiredMissing.push('workflow_settings.edit');
        }

        if (requiredMissing.length > 0) {
          recordSecurityAudit(db, {
            eventType: 'ACCESS_DENIED',
            severity: 'warning',
            status: 'denied',
            actorId: req.user?.id ?? null,
            actorEmail: req.user?.email ?? null,
            actorRole: req.user?.role ?? null,
            ip: req.ip ?? null,
            targetType: 'analysis_settings',
            targetId: settingId,
            details: { method: req.method, path: req.path, required: requiredMissing }
          });
          return res.status(403).json({ error: 'Permission insuffisante pour modifier les critères d’analyses' });
        }

        db.prepare(`INSERT OR REPLACE INTO settings (id, data) VALUES (?, ?)`).run(settingId, JSON.stringify(parsed.data));
        recordSecurityAudit(db, {
          eventType: 'ANALYSIS_SETTINGS_UPDATED',
          severity: hasRemoved ? 'warning' : 'info',
          status: 'success',
          actorId: req.user!.id,
          actorEmail: req.user!.email,
          actorRole: req.user!.role,
          ip: req.ip ?? null,
          targetType: 'analysis_settings',
          targetId: settingId,
          details: {
            criteriaCount: incoming.defaultCriteria.length,
            defaultCompareWindow: incoming.defaultCompareWindow ?? null,
            autoRecommendThreshold: incoming.autoRecommendThreshold ?? null
          }
        });
        sse.broadcastAuthenticated(db, 'SETTINGS_UPDATED', { id: settingId, data: parsed.data });
        return res.json(parsed.data);
      }

      if (BUSINESS_MODULE_SETTINGS_KEYS.has(settingId)) {
        const policy = getRbacPolicy(db);
        const canEditBusiness =
          req.user?.role === 'Admin' || hasPermission(policy, req.user ?? null, 'workflow_settings.edit');
        if (!canEditBusiness) {
          recordSecurityAudit(db, {
            eventType: 'ACCESS_DENIED',
            severity: 'warning',
            status: 'denied',
            actorId: req.user?.id ?? null,
            actorEmail: req.user?.email ?? null,
            actorRole: req.user?.role ?? null,
            ip: req.ip ?? null,
            targetType: 'business_settings',
            targetId: settingId,
            details: { method: req.method, path: req.path, required: 'workflow_settings.edit' }
          });
          return res.status(403).json({ error: 'Permission insuffisante pour modifier ces réglages métier' });
        }
        const parsed = schema.safeParse(req.body);
        if (!parsed.success) {
          return res.status(400).json({
            error: parsed.error.issues[0]?.message || 'Valeur de paramètre métier invalide'
          });
        }
        const valueToSave = { ...(parsed.data as Record<string, unknown>), id: settingId };
        db.prepare(`INSERT OR REPLACE INTO settings (id, data) VALUES (?, ?)`).run(settingId, JSON.stringify(valueToSave));
        recordSecurityAudit(db, {
          eventType: 'BUSINESS_SETTINGS_UPDATED',
          severity: 'warning',
          status: 'success',
          actorId: req.user!.id,
          actorEmail: req.user!.email,
          actorRole: req.user!.role,
          ip: req.ip ?? null,
          targetType: 'business_settings',
          targetId: settingId
        });
        sse.broadcastAuthenticated(db, 'SETTINGS_UPDATED', { id: settingId, data: valueToSave });
        return res.json(valueToSave);
      }

      // All Application Settings keys remain strictly Admin-only (N7)
      if (req.user?.role !== 'Admin') {
        recordSecurityAudit(db, {
          eventType: 'ACCESS_DENIED',
          severity: 'warning',
          status: 'denied',
          actorId: req.user?.id ?? null,
          actorEmail: req.user?.email ?? null,
          actorRole: req.user?.role ?? null,
          ip: req.ip ?? null,
          targetType: 'settings',
          targetId: settingId,
          details: { method: req.method, path: req.path, required: 'Admin' }
        });
        return res.status(403).json({ error: 'Accès réservé aux administrateurs' });
      }

      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          error: parsed.error.issues[0]?.message || 'Valeur de paramètre invalide'
        });
      }
      const valueToSave =
        settingId === 'input_governance'
          ? { ...(parsed.data as Record<string, unknown>), id: 'input_governance' }
          : settingId === 'company_info'
            ? {
                ...(parsed.data as { name: string; sector: string; logo: string | null }),
                sector: normalizeDescription((parsed.data as { sector: string }).sector || '', getInputGovernanceConfig()).value
              }
            : parsed.data;
      db.prepare(`INSERT OR REPLACE INTO settings (id, data) VALUES (?, ?)`).run(settingId, JSON.stringify(valueToSave));
      recordSecurityAudit(db, {
        eventType: settingId === 'input_governance' ? 'INPUT_GOVERNANCE_UPDATED' : 'SETTINGS_UPDATED',
        severity: settingId === 'global_rules' || settingId === 'input_governance' ? 'warning' : 'info',
        status: 'success',
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        actorRole: req.user!.role,
        ip: req.ip ?? null,
        targetType: 'settings',
        targetId: settingId,
        ...(settingId === 'input_governance'
          ? {
              details: {
                enabled: (valueToSave as InputGovernanceConfig).enabled,
                titleMinLength: (valueToSave as InputGovernanceConfig).titleMinLength,
                titleMaxLength: (valueToSave as InputGovernanceConfig).titleMaxLength,
                antiScreamCaseEnabled: (valueToSave as InputGovernanceConfig).antiScreamCaseEnabled
              }
            }
          : {})
      });
      sse.broadcastAuthenticated(db, 'SETTINGS_UPDATED', { id: settingId, data: valueToSave });
      res.json(valueToSave);
    } catch (err) {
      next(err);
    }
  });

  registerBusinessRoutes(app, { db, sse, jwtSecret, requireAdmin, requirePermission });

  app.all('/api/*', (_req, res) => {
    res.status(404).json({ error: 'Endpoint API introuvable' });
  });

  if (distPath && fs.existsSync(distPath)) {
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  // C20: Centralized error handler with correlationId
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err && typeof err === 'object' && 'type' in err && (err as { type?: string }).type === 'entity.too.large') {
      const limitBytes =
        'limit' in err && typeof (err as { limit?: unknown }).limit === 'number'
          ? (err as { limit: number }).limit
          : 102_400;
      return res.status(413).json({
        error:
          limitBytes > 1024 * 1024
            ? 'Image ou charge utile trop volumineuse (limite 5 Mo par image)'
            : 'Charge utile trop volumineuse (limite 100 Ko)'
      });
    }
    if (err instanceof SyntaxError && 'status' in err && (err as { status?: number }).status === 400) {
      return res.status(400).json({ error: 'JSON malformé' });
    }
    const correlationId = crypto.randomUUID();
    console.error(`[ERROR][${correlationId}]`, err);
    return res.status(500).json({
      error: 'Erreur interne du serveur',
      correlationId
    });
  });

  return { app, sse };
}
