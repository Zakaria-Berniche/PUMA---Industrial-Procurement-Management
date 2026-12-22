import crypto from 'crypto';
import fs from 'fs';
import type * as tls from 'node:tls';
import type Database from 'better-sqlite3';
import { Client, EqualityFilter, OrFilter, type ClientOptions, type Entry, type SearchOptions } from 'ldapts';
import { z } from 'zod';
import { decryptSecret, encryptSecret, isEncryptedSecret } from './crypto.js';
import { sanitizeUserRow, stripForbiddenUserFields, type UserDbRow } from './db.js';
import type { Role, SafeUser } from './rbac.js';

export interface LdapClientLike {
  startTLS(options?: tls.ConnectionOptions): Promise<void>;
  bind(dn: string, password?: string): Promise<void>;
  search(baseDN: string, options?: SearchOptions): Promise<{ searchEntries: Entry[] }>;
  unbind(): Promise<void>;
}

export type LdapClientFactory = (options: ClientOptions) => LdapClientLike;

export const defaultLdapClientFactory: LdapClientFactory = (options) => new Client(options);

export interface LdapStoredConfig {
  enabled: boolean;
  url: string;
  allowPlaintext: boolean;
  plaintextExceptionReason: string;
  plaintextExceptionExpiresAt: string;
  startTls: boolean;
  caFile: string;
  caPem: string;
  bindDn: string;
  bindPasswordEncrypted?: string;
  baseDn: string;
  loginAttributes: ('sAMAccountName' | 'userPrincipalName' | 'mail')[];
  groupMappings: {
    admin: string;
    global: string;
    local: string;
    user: string;
  };
  attributeMappings: {
    guid: string;
    email: string;
    displayName: string;
    department: string;
    site: string;
    phone: string;
    title: string;
    memberOf: string;
  };
  timeoutMs: number;
  syncIntervalHours: number;
  breakglassEnabled: boolean;
  breakglassEmail: string;
  lastSyncAt?: string | null;
  lastSyncSummary?: string | null;
}

export interface LdapPublicConfig extends Omit<LdapStoredConfig, 'bindPasswordEncrypted'> {
  hasBindPassword: boolean;
  bindPasswordSource: 'env' | 'db' | 'none';
  envOverrides: string[];
}

export const ldapConfigUpdateSchema = z
  .object({
    enabled: z.boolean(),
    url: z.string().trim().max(500),
    allowPlaintext: z.boolean(),
    plaintextExceptionReason: z.string().max(500).default(''),
    plaintextExceptionExpiresAt: z.string().max(64).default(''),
    startTls: z.boolean(),
    caFile: z.string().trim().max(500).default(''),
    caPem: z.string().max(32_000).default(''),
    bindDn: z.string().trim().max(500),
    bindPassword: z.string().max(500).optional(), // Write-only; omitted or empty preserves existing secret
    clearBindPassword: z.boolean().optional(),
    baseDn: z.string().trim().max(500),
    loginAttributes: z
      .array(z.enum(['sAMAccountName', 'userPrincipalName', 'mail']))
      .min(1)
      .max(3),
    groupMappings: z
      .object({
        admin: z.string().trim().max(500),
        global: z.string().trim().max(500),
        local: z.string().trim().max(500),
        user: z.string().trim().max(500)
      })
      .strict(),
    attributeMappings: z
      .object({
        guid: z.string().trim().min(1).max(100),
        email: z.string().trim().min(1).max(100),
        displayName: z.string().trim().min(1).max(100),
        department: z.string().trim().min(1).max(100),
        site: z.string().trim().min(1).max(100),
        phone: z.string().trim().min(1).max(100),
        title: z.string().trim().min(1).max(100),
        memberOf: z.string().trim().min(1).max(100)
      })
      .strict(),
    timeoutMs: z.number().int().min(1000).max(30_000),
    syncIntervalHours: z.number().int().min(1).max(168),
    breakglassEnabled: z.boolean(),
    breakglassEmail: z.string().trim().email('Email break-glass invalide').max(256)
  })
  .strict();

export function createDefaultLdapConfig(): LdapStoredConfig {
  return {
    enabled: false,
    url: '',
    allowPlaintext: false,
    plaintextExceptionReason: '',
    plaintextExceptionExpiresAt: '',
    startTls: false,
    caFile: '',
    caPem: '',
    bindDn: '',
    baseDn: '',
    loginAttributes: ['sAMAccountName', 'userPrincipalName'],
    groupMappings: {
      admin: '',
      global: '',
      local: '',
      user: ''
    },
    attributeMappings: {
      guid: 'objectGUID',
      email: 'mail',
      displayName: 'displayName',
      department: 'department',
      site: 'physicalDeliveryOfficeName',
      phone: 'telephoneNumber',
      title: 'title',
      memberOf: 'memberOf'
    },
    timeoutMs: 5000,
    syncIntervalHours: 24,
    breakglassEnabled: false,
    breakglassEmail: (process.env.ADMIN_EMAIL || 'admin@grupopuma-dz.com').trim().toLowerCase(),
    lastSyncAt: null,
    lastSyncSummary: null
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

export function getLdapConfig(db: Database.Database): {
  config: LdapStoredConfig;
  envOverrides: string[];
  envBindPassword: string;
} {
  const defaults = createDefaultLdapConfig();
  const row = db.prepare(`SELECT data FROM settings WHERE id = 'ldap_config'`).get() as { data: string } | undefined;
  let stored: Partial<LdapStoredConfig> = {};
  if (row) {
    try {
      stored = JSON.parse(row.data) as Partial<LdapStoredConfig>;
    } catch {
      stored = {};
    }
  }

  const config: LdapStoredConfig = {
    ...defaults,
    ...stored,
    groupMappings: { ...defaults.groupMappings, ...(stored.groupMappings || {}) },
    attributeMappings: { ...defaults.attributeMappings, ...(stored.attributeMappings || {}) },
    loginAttributes:
      Array.isArray(stored.loginAttributes) && stored.loginAttributes.length > 0
        ? stored.loginAttributes
        : defaults.loginAttributes
  };

  const envOverrides: string[] = [];
  if (process.env.LDAP_URL) {
    config.url = process.env.LDAP_URL.trim();
    config.enabled = true;
    envOverrides.push('LDAP_URL');
  }
  if (process.env.LDAP_ALLOW_PLAINTEXT !== undefined && process.env.LDAP_ALLOW_PLAINTEXT !== '') {
    config.allowPlaintext = process.env.LDAP_ALLOW_PLAINTEXT === 'true';
    envOverrides.push('LDAP_ALLOW_PLAINTEXT');
  }
  if (process.env.LDAP_PLAINTEXT_EXPIRES_AT) {
    config.plaintextExceptionExpiresAt = process.env.LDAP_PLAINTEXT_EXPIRES_AT.trim();
    envOverrides.push('LDAP_PLAINTEXT_EXPIRES_AT');
  }
  if (process.env.LDAP_STARTTLS !== undefined && process.env.LDAP_STARTTLS !== '') {
    config.startTls = process.env.LDAP_STARTTLS === 'true';
    envOverrides.push('LDAP_STARTTLS');
  }
  if (process.env.LDAP_CA_FILE) {
    config.caFile = process.env.LDAP_CA_FILE.trim();
    envOverrides.push('LDAP_CA_FILE');
  }
  if (process.env.LDAP_BIND_DN) {
    config.bindDn = process.env.LDAP_BIND_DN.trim();
    envOverrides.push('LDAP_BIND_DN');
  }
  if (process.env.LDAP_BASE_DN) {
    config.baseDn = process.env.LDAP_BASE_DN.trim();
    envOverrides.push('LDAP_BASE_DN');
  }
  if (process.env.LDAP_GROUP_ADMIN) {
    config.groupMappings.admin = process.env.LDAP_GROUP_ADMIN.trim();
    envOverrides.push('LDAP_GROUP_ADMIN');
  }
  if (process.env.LDAP_GROUP_GLOBAL) {
    config.groupMappings.global = process.env.LDAP_GROUP_GLOBAL.trim();
    envOverrides.push('LDAP_GROUP_GLOBAL');
  }
  if (process.env.LDAP_GROUP_LOCAL) {
    config.groupMappings.local = process.env.LDAP_GROUP_LOCAL.trim();
    envOverrides.push('LDAP_GROUP_LOCAL');
  }
  if (process.env.LDAP_GROUP_USER) {
    config.groupMappings.user = process.env.LDAP_GROUP_USER.trim();
    envOverrides.push('LDAP_GROUP_USER');
  }
  if (process.env.LDAP_TIMEOUT_MS) {
    const parsed = Number(process.env.LDAP_TIMEOUT_MS);
    if (Number.isFinite(parsed) && parsed >= 1000 && parsed <= 30_000) {
      config.timeoutMs = Math.floor(parsed);
      envOverrides.push('LDAP_TIMEOUT_MS');
    }
  }
  if (process.env.BREAKGLASS_ENABLED !== undefined && process.env.BREAKGLASS_ENABLED !== '') {
    config.breakglassEnabled = process.env.BREAKGLASS_ENABLED === 'true';
    envOverrides.push('BREAKGLASS_ENABLED');
  }

  const envBindPassword = readSecretFromEnvOrFile('LDAP_BIND_PASSWORD', 'LDAP_BIND_PASSWORD_FILE');
  if (envBindPassword) {
    envOverrides.push('LDAP_BIND_PASSWORD');
  }

  return { config, envOverrides, envBindPassword };
}

export function getPublicLdapConfig(db: Database.Database): LdapPublicConfig {
  const { config, envOverrides, envBindPassword } = getLdapConfig(db);
  const hasDbSecret = isEncryptedSecret(config.bindPasswordEncrypted);
  const { bindPasswordEncrypted: _ignored, ...rest } = config;
  void _ignored;

  return {
    ...rest,
    hasBindPassword: Boolean(envBindPassword || hasDbSecret),
    bindPasswordSource: envBindPassword ? 'env' : hasDbSecret ? 'db' : 'none',
    envOverrides
  };
}

/**
 * L1 & §4.2 validation:
 * - Rejects ldap:// without StartTLS unless allowPlaintext=true is explicitly set.
 * - Logs explicit security warning when running in plaintext LDAP mode.
 */
export function validateLdapConfigForRuntime(
  config: LdapStoredConfig,
  hasBindPassword: boolean,
  logger: Pick<Console, 'warn'> = console
): { plaintextWarning?: string } {
  if (!config.enabled) {
    if (process.env.AUTH_REQUIRE_LDAP === 'true') {
      throw new Error(
        'SECURITE (§4.2): AUTH_REQUIRE_LDAP=true impose une configuration Active Directory / LDAP active et valide au démarrage.'
      );
    }
    return {};
  }

  if (!config.url || (!config.url.startsWith('ldaps://') && !config.url.startsWith('ldap://'))) {
    throw new Error('URL LDAP invalide : doit commencer par ldaps:// ou ldap://');
  }
  if (!config.bindDn) {
    throw new Error('LDAP_BIND_DN requis lorsque LDAP est activé');
  }
  if (!config.baseDn) {
    throw new Error('LDAP_BASE_DN requis lorsque LDAP est activé');
  }
  if (!hasBindPassword) {
    throw new Error('Mot de passe du compte de service LDAP requis (LDAP_BIND_PASSWORD ou configuré dans Réglages)');
  }

  const isPlaintext = config.url.startsWith('ldap://') && !config.startTls;
  if (isPlaintext && !config.allowPlaintext) {
    throw new Error(
      'SECURITE (L1): LDAP non chiffré (ldap:// sans StartTLS) refusé. Activez LDAPS/StartTLS ou définissez explicitement LDAP_ALLOW_PLAINTEXT=true pour l’exception transitoire.'
    );
  }

  if (isPlaintext && config.allowPlaintext) {
    const expiry = (config.plaintextExceptionExpiresAt || '').trim();
    if (!expiry || !/^\d{4}-\d{2}-\d{2}$/.test(expiry)) {
      throw new Error(
        'SECURITE (L1): Une date d’échéance valide (AAAA-MM-JJ via LDAP_PLAINTEXT_EXPIRES_AT ou plaintextExceptionExpiresAt) est obligatoire pour l’exception transitoire LDAP en clair.'
      );
    }
    const expiryEndMs = Date.parse(`${expiry}T23:59:59.999Z`);
    if (!Number.isFinite(expiryEndMs) || expiryEndMs < Date.now()) {
      throw new Error(
        `SECURITE (L1): L’exception transitoire LDAP non chiffré a expiré le ${expiry}. Basculez vers LDAPS (636) / StartTLS ou renouvelez la dérogation validée.`
      );
    }
    const warning = `[SECURITY][L1] AVERTISSEMENT : LDAP fonctionne en clair sur ${config.url} (exception transitoire active, échéance: ${expiry}). Le flux doit être restreint par pare-feu au seul serveur PUMA -> contrôleur de domaine. Basculez vers LDAPS (636) ou StartTLS dès que possible.`;
    logger.warn(warning);
    return { plaintextWarning: warning };
  }

  return {};
}

export function saveLdapConfig(
  db: Database.Database,
  input: z.infer<typeof ldapConfigUpdateSchema>,
  keyMaterial: string
): { config: LdapPublicConfig; plaintextWarning?: string } {
  const { config: existing, envBindPassword } = getLdapConfig(db);

  let bindPasswordEncrypted = existing.bindPasswordEncrypted;
  if (input.clearBindPassword) {
    bindPasswordEncrypted = undefined;
  } else if (input.bindPassword && input.bindPassword.length > 0) {
    bindPasswordEncrypted = encryptSecret(input.bindPassword, keyMaterial);
  }

  const nextStored: LdapStoredConfig = {
    enabled: input.enabled,
    url: input.url,
    allowPlaintext: input.allowPlaintext,
    plaintextExceptionReason: input.plaintextExceptionReason,
    plaintextExceptionExpiresAt: input.plaintextExceptionExpiresAt,
    startTls: input.startTls,
    caFile: input.caFile,
    caPem: input.caPem,
    bindDn: input.bindDn,
    bindPasswordEncrypted,
    baseDn: input.baseDn,
    loginAttributes: input.loginAttributes,
    groupMappings: input.groupMappings,
    attributeMappings: input.attributeMappings,
    timeoutMs: input.timeoutMs,
    syncIntervalHours: input.syncIntervalHours,
    breakglassEnabled: input.breakglassEnabled,
    breakglassEmail: input.breakglassEmail.toLowerCase(),
    lastSyncAt: existing.lastSyncAt ?? null,
    lastSyncSummary: existing.lastSyncSummary ?? null
  };

  const hasPassword = Boolean(envBindPassword || isEncryptedSecret(bindPasswordEncrypted));
  const { plaintextWarning } = validateLdapConfigForRuntime(nextStored, hasPassword);

  db.prepare(`INSERT OR REPLACE INTO settings (id, data) VALUES ('ldap_config', ?)`).run(JSON.stringify(nextStored));
  return { config: getPublicLdapConfig(db), plaintextWarning };
}

function buildTlsOptions(config: LdapStoredConfig): tls.ConnectionOptions {
  const tlsOptions: tls.ConnectionOptions = {
    rejectUnauthorized: true
  };
  if (config.caPem && config.caPem.trim()) {
    tlsOptions.ca = config.caPem.trim();
  } else if (config.caFile && config.caFile.trim()) {
    if (!fs.existsSync(config.caFile.trim())) {
      throw new Error(`Certificat CA LDAP introuvable : ${config.caFile}`);
    }
    tlsOptions.ca = fs.readFileSync(config.caFile.trim());
  }
  return tlsOptions;
}

function createConnectedLdapClient(config: LdapStoredConfig, factory: LdapClientFactory): LdapClientLike {
  const isLdaps = config.url.startsWith('ldaps://');
  return factory({
    url: config.url,
    timeout: config.timeoutMs,
    connectTimeout: config.timeoutMs,
    strictDN: true,
    ...(isLdaps ? { tlsOptions: buildTlsOptions(config) } : {})
  });
}

/**
 * Formats an Active Directory binary objectGUID (16 bytes) into canonical UUID string.
 */
export function formatObjectGuid(raw: unknown): string | null {
  if (!raw) return null;
  if (Buffer.isBuffer(raw) && raw.length === 16) {
    const hex = raw.toString('hex');
    const p1 = hex.slice(6, 8) + hex.slice(4, 6) + hex.slice(2, 4) + hex.slice(0, 2);
    const p2 = hex.slice(10, 12) + hex.slice(8, 10);
    const p3 = hex.slice(14, 16) + hex.slice(12, 14);
    const p4 = hex.slice(16, 20);
    const p5 = hex.slice(20, 32);
    return `${p1}-${p2}-${p3}-${p4}-${p5}`.toLowerCase();
  }
  if (typeof raw === 'string' && raw.trim()) {
    return raw.trim().toLowerCase();
  }
  return null;
}

function extractFirstString(entry: Entry, attr: string): string {
  const val = entry[attr];
  if (typeof val === 'string') return val.trim();
  if (Array.isArray(val) && typeof val[0] === 'string') return val[0].trim();
  if (Buffer.isBuffer(val)) return val.toString('utf8').trim();
  return '';
}

function extractStringArray(entry: Entry, attr: string): string[] {
  const val = entry[attr];
  if (typeof val === 'string') return [val];
  if (Array.isArray(val)) return val.filter((v): v is string => typeof v === 'string');
  return [];
}

/**
 * Checks AD userAccountControl bit 2 (ACCOUNTDISABLE) and accountExpires (Windows FILETIME).
 */
export function isAdAccountActive(entry: Entry): boolean {
  const uacRaw = extractFirstString(entry, 'userAccountControl');
  if (uacRaw) {
    const uac = Number.parseInt(uacRaw, 10);
    if (!Number.isNaN(uac) && (uac & 2) !== 0) {
      return false;
    }
  }

  const expiresRaw = extractFirstString(entry, 'accountExpires');
  if (expiresRaw && expiresRaw !== '0' && expiresRaw !== '9223372036854775807') {
    try {
      const filetime = BigInt(expiresRaw);
      const unixMs = Number((filetime - 116444736000000000n) / 10000n);
      if (Number.isFinite(unixMs) && unixMs > 0 && unixMs < Date.now()) {
        return false;
      }
    } catch {
      // Ignore malformed value
    }
  }

  return true;
}

export function resolveRoleFromAdGroups(memberOf: string[], mappings: LdapStoredConfig['groupMappings']): Role | null {
  const normalized = new Set(memberOf.map((g) => g.trim().toLowerCase()));
  const check = (dn: string) => Boolean(dn.trim() && normalized.has(dn.trim().toLowerCase()));

  if (check(mappings.admin)) return 'Admin';
  if (check(mappings.global)) return 'Responsable Global';
  if (check(mappings.local)) return 'Responsable Local';
  if (check(mappings.user)) return 'Collaborateur';
  return null;
}

function resolveSiteIdFromAdAttribute(db: Database.Database, adSiteValue: string): string | null {
  if (!adSiteValue.trim()) return null;
  const rows = db.prepare(`SELECT id, name FROM sites WHERE isArchived = 0`).all() as Array<{ id: string; name: string }>;
  const target = adSiteValue.trim().toLowerCase();
  const match = rows.find((s) => s.id.toLowerCase() === target || (s.name || '').toLowerCase() === target);
  return match ? match.id : null;
}

function buildLoginSearchFilter(username: string, attributes: LdapStoredConfig['loginAttributes']) {
  const filters = attributes.map((attribute) => new EqualityFilter({ attribute, value: username }));
  return filters.length === 1 ? filters[0] : new OrFilter({ filters });
}

function resolveBindPassword(config: LdapStoredConfig, envBindPassword: string, keyMaterial: string): string {
  if (envBindPassword) return envBindPassword;
  if (config.bindPasswordEncrypted) {
    return decryptSecret(config.bindPasswordEncrypted, keyMaterial);
  }
  return '';
}

function upsertAdUser(db: Database.Database, config: LdapStoredConfig, entry: Entry, role: Role): SafeUser {
  const attrs = config.attributeMappings;
  const guid = formatObjectGuid(entry[attrs.guid]);
  if (!guid) {
    throw new Error(`Attribut identifiant stable (${attrs.guid}) absent de l’entrée AD`);
  }

  const email = (
    extractFirstString(entry, attrs.email) ||
    extractFirstString(entry, 'userPrincipalName') ||
    `${guid}@ldap.local`
  ).toLowerCase();
  const displayName = extractFirstString(entry, attrs.displayName) || email;
  const department = extractFirstString(entry, attrs.department) || 'Général';
  const adSiteVal = extractFirstString(entry, attrs.site);
  const resolvedSiteId = resolveSiteIdFromAdAttribute(db, adSiteVal);
  const phone = extractFirstString(entry, attrs.phone);
  const title = extractFirstString(entry, attrs.title);

  // Match by immutable objectGUID first (never rely solely on mutable email)
  const existing = db
    .prepare(`SELECT * FROM users WHERE objectGuid = ?`)
    .get(guid) as UserDbRow | undefined;

  const now = new Date().toISOString();

  if (existing) {
    const current = sanitizeUserRow(existing);
    const updated: SafeUser = {
      ...current,
      name: displayName,
      email,
      role,
      department,
      siteId: resolvedSiteId ?? current.siteId ?? undefined,
      siteIds: resolvedSiteId ? Array.from(new Set([...(current.siteIds || []), resolvedSiteId])) : current.siteIds,
      phone: current.phone || phone || undefined,
      position: title || current.position || undefined,
      isActive: true,
      isLocal: false,
      lastLogin: now
    };

    db.prepare(
      `UPDATE users SET name = ?, email = ?, role = ?, siteId = ?, department = ?, isActive = 1, isLocal = 0, passwordHash = NULL, data = ? WHERE id = ?`
    ).run(
      updated.name,
      updated.email,
      updated.role,
      updated.siteId ?? null,
      updated.department,
      JSON.stringify(stripForbiddenUserFields(updated as unknown as Record<string, unknown>)),
      existing.id
    );
    return updated;
  }

  const newId = `ad_${crypto.createHash('sha256').update(guid).digest('hex').slice(0, 16)}`;
  const newUser: SafeUser = {
    id: newId,
    name: displayName,
    email,
    role,
    department,
    siteId: resolvedSiteId ?? undefined,
    siteIds: resolvedSiteId ? [resolvedSiteId] : [],
    phone: phone || undefined,
    position: title || undefined,
    themePreference: 'light',
    createdAt: now,
    lastLogin: now,
    isActive: true,
    isLocal: false
  };

  db.prepare(
    `INSERT INTO users (id, name, email, role, siteId, department, isActive, isLocal, passwordHash, objectGuid, data)
     VALUES (?, ?, ?, ?, ?, ?, 1, 0, NULL, ?, ?)`
  ).run(
    newUser.id,
    newUser.name,
    newUser.email,
    newUser.role,
    newUser.siteId ?? null,
    newUser.department,
    guid,
    JSON.stringify(stripForbiddenUserFields(newUser as unknown as Record<string, unknown>))
  );

  return newUser;
}

export async function authenticateWithLdap(
  db: Database.Database,
  username: string,
  password: string,
  keyMaterial: string,
  clientFactory: LdapClientFactory = defaultLdapClientFactory
): Promise<SafeUser | null> {
  // Never allow empty username or empty password (AD anonymous bind guard)
  if (!username.trim() || !password) {
    return null;
  }

  const { config, envBindPassword } = getLdapConfig(db);
  if (!config.enabled) {
    return null;
  }

  const bindPassword = resolveBindPassword(config, envBindPassword, keyMaterial);
  validateLdapConfigForRuntime(config, Boolean(bindPassword));

  const serviceClient = createConnectedLdapClient(config, clientFactory);
  let matchedEntry: Entry | null = null;

  try {
    if (config.startTls && config.url.startsWith('ldap://')) {
      await serviceClient.startTLS(buildTlsOptions(config));
    }

    await serviceClient.bind(config.bindDn, bindPassword);

    const attrs = config.attributeMappings;
    const requestedAttributes = Array.from(
      new Set([
        attrs.guid,
        attrs.email,
        attrs.displayName,
        attrs.department,
        attrs.site,
        attrs.phone,
        attrs.title,
        attrs.memberOf,
        'userPrincipalName',
        'sAMAccountName',
        'userAccountControl',
        'accountExpires'
      ])
    );

    const filter = buildLoginSearchFilter(username.trim(), config.loginAttributes);
    const { searchEntries } = await serviceClient.search(config.baseDn, {
      scope: 'sub',
      filter,
      sizeLimit: 2,
      attributes: requestedAttributes,
      explicitBufferAttributes: [attrs.guid]
    });

    // Require EXACTLY 1 matching DN
    if (searchEntries.length !== 1) {
      return null;
    }

    matchedEntry = searchEntries[0];
  } catch {
    return null;
  } finally {
    await serviceClient.unbind().catch(() => undefined);
  }

  if (!matchedEntry?.dn || !isAdAccountActive(matchedEntry)) {
    // §6 #3: Immediately deactivate cached PUMA account and revoke active refresh tokens if AD disabled/expired the user
    if (matchedEntry) {
      const disabledGuid = formatObjectGuid(matchedEntry[config.attributeMappings.guid]);
      if (disabledGuid) {
        const cachedRow = db.prepare(`SELECT * FROM users WHERE objectGuid = ?`).get(disabledGuid) as
          | UserDbRow
          | undefined;
        if (cachedRow && cachedRow.isActive !== 0) {
          const safe = sanitizeUserRow(cachedRow);
          safe.isActive = false;
          db.prepare(`UPDATE users SET isActive = 0, data = ? WHERE id = ?`).run(
            JSON.stringify(stripForbiddenUserFields(safe as unknown as Record<string, unknown>)),
            cachedRow.id
          );
          db.prepare(`UPDATE refresh_tokens SET revokedAt = ? WHERE userId = ? AND revokedAt IS NULL`).run(
            new Date().toISOString(),
            cachedRow.id
          );
        }
      }
    }
    return null;
  }

  const memberOf = extractStringArray(matchedEntry, config.attributeMappings.memberOf);
  const role = resolveRoleFromAdGroups(memberOf, config.groupMappings);
  if (!role) {
    return null;
  }

  // Verify user credentials by binding as the user's DN
  const userClient = createConnectedLdapClient(config, clientFactory);
  try {
    if (config.startTls && config.url.startsWith('ldap://')) {
      await userClient.startTLS(buildTlsOptions(config));
    }
    await userClient.bind(matchedEntry.dn, password);
  } catch {
    return null;
  } finally {
    await userClient.unbind().catch(() => undefined);
  }

  return upsertAdUser(db, config, matchedEntry, role);
}

/**
 * Daily / manual AD resynchronization: disables PUMA users whose AD account was disabled/removed
 * and updates role, email, department, and site from AD.
 */
export async function syncLdapUsers(
  db: Database.Database,
  keyMaterial: string,
  clientFactory: LdapClientFactory = defaultLdapClientFactory
): Promise<{ checked: number; updated: number; deactivated: number }> {
  const { config, envBindPassword } = getLdapConfig(db);
  if (!config.enabled) {
    return { checked: 0, updated: 0, deactivated: 0 };
  }

  const bindPassword = resolveBindPassword(config, envBindPassword, keyMaterial);
  validateLdapConfigForRuntime(config, Boolean(bindPassword));

  const adUsers = db
    .prepare(`SELECT * FROM users WHERE isLocal = 0 AND objectGuid IS NOT NULL`)
    .all() as UserDbRow[];

  let updated = 0;
  let deactivated = 0;

  const client = createConnectedLdapClient(config, clientFactory);
  try {
    if (config.startTls && config.url.startsWith('ldap://')) {
      await client.startTLS(buildTlsOptions(config));
    }
    await client.bind(config.bindDn, bindPassword);

    const attrs = config.attributeMappings;
    const requestedAttributes = Array.from(
      new Set([
        attrs.guid,
        attrs.email,
        attrs.displayName,
        attrs.department,
        attrs.site,
        attrs.phone,
        attrs.title,
        attrs.memberOf,
        'userPrincipalName',
        'userAccountControl',
        'accountExpires'
      ])
    );

    const { searchEntries } = await client.search(config.baseDn, {
      scope: 'sub',
      filter: new EqualityFilter({ attribute: 'objectClass', value: 'user' }),
      attributes: requestedAttributes,
      explicitBufferAttributes: [attrs.guid]
    });

    const entryByGuid = new Map<string, Entry>();
    for (const entry of searchEntries) {
      const guid = formatObjectGuid(entry[attrs.guid]);
      if (guid) entryByGuid.set(guid, entry);
    }

    for (const row of adUsers) {
      const guid = (row.objectGuid || '').toLowerCase();
      const entry = entryByGuid.get(guid);
      const memberOf = entry ? extractStringArray(entry, attrs.memberOf) : [];
      const role = entry ? resolveRoleFromAdGroups(memberOf, config.groupMappings) : null;

      if (!entry || !isAdAccountActive(entry) || !role) {
        if (row.isActive !== 0) {
          const safe = sanitizeUserRow(row);
          safe.isActive = false;
          db.prepare(`UPDATE users SET isActive = 0, data = ? WHERE id = ?`).run(
            JSON.stringify(stripForbiddenUserFields(safe as unknown as Record<string, unknown>)),
            row.id
          );
          // Immediately revoke all refresh tokens for this deactivated user
          db.prepare(`UPDATE refresh_tokens SET revokedAt = ? WHERE userId = ? AND revokedAt IS NULL`).run(
            new Date().toISOString(),
            row.id
          );
          deactivated++;
        }
      } else {
        upsertAdUser(db, config, entry, role);
        updated++;
      }
    }
  } finally {
    await client.unbind().catch(() => undefined);
  }

  // Record sync summary
  const nextStored: LdapStoredConfig = {
    ...config,
    lastSyncAt: new Date().toISOString(),
    lastSyncSummary: `${adUsers.length} vérifié(s), ${updated} mis à jour, ${deactivated} désactivé(s)`
  };
  db.prepare(`INSERT OR REPLACE INTO settings (id, data) VALUES ('ldap_config', ?)`).run(JSON.stringify(nextStored));

  return { checked: adUsers.length, updated, deactivated };
}

export async function testLdapConnection(
  db: Database.Database,
  candidateInput: z.infer<typeof ldapConfigUpdateSchema>,
  keyMaterial: string,
  clientFactory: LdapClientFactory = defaultLdapClientFactory
): Promise<{ ok: boolean; message: string; entriesFound?: number; plaintextWarning?: string }> {
  const { config: existing, envBindPassword } = getLdapConfig(db);
  const bindPassword =
    candidateInput.bindPassword && candidateInput.bindPassword.length > 0
      ? candidateInput.bindPassword
      : resolveBindPassword(existing, envBindPassword, keyMaterial);

  const testConfig: LdapStoredConfig = {
    ...createDefaultLdapConfig(),
    ...candidateInput,
    enabled: true,
    bindPasswordEncrypted: existing.bindPasswordEncrypted
  };

  const { plaintextWarning } = validateLdapConfigForRuntime(testConfig, Boolean(bindPassword));

  const client = createConnectedLdapClient(testConfig, clientFactory);
  try {
    if (testConfig.startTls && testConfig.url.startsWith('ldap://')) {
      await client.startTLS(buildTlsOptions(testConfig));
    }
    await client.bind(testConfig.bindDn, bindPassword);

    const { searchEntries } = await client.search(testConfig.baseDn, {
      scope: 'sub',
      filter: new EqualityFilter({ attribute: 'objectClass', value: 'user' }),
      sizeLimit: 5,
      attributes: ['dn']
    });

    return {
      ok: true,
      message: `Connexion LDAP réussie (${searchEntries.length} entrée(s) utilisateur détectée(s) dans la Base DN).`,
      entriesFound: searchEntries.length,
      plaintextWarning
    };
  } catch (err) {
    // C20: Never expose raw LDAP/network error text to the client
    const correlationId = crypto.randomUUID();
    const errorCode =
      err && typeof err === 'object' && 'code' in err ? String((err as { code?: unknown }).code) : 'LDAP_ERROR';
    console.error(`[LDAP_TEST_ERROR][${correlationId}]`, err);
    return {
      ok: false,
      message: `Échec de la connexion LDAP (code : ${errorCode}, réf. : ${correlationId}). Vérifiez l’URL, le compte de service et le certificat TLS.`
    };
  } finally {
    await client.unbind().catch(() => undefined);
  }
}
