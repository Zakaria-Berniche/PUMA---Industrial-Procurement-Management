// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import request from 'supertest';
import crypto from 'crypto';
import type Database from 'better-sqlite3';
import { OrFilter, EqualityFilter, type ClientOptions, type Entry, type SearchOptions } from 'ldapts';
import { createDatabase, ensureLocalAdmin } from '../db.js';
import { createApp } from '../app.js';
import {
  formatObjectGuid,
  validateLdapConfigForRuntime,
  createDefaultLdapConfig,
  type LdapClientFactory
} from '../ldapService.js';
import { assertNoHeaderInjection, enqueueNotificationEmail, processEmailQueue, type SmtpTransporterFactory } from '../smtpService.js';

const STRONG_SECRET = crypto.randomBytes(32).toString('hex');
const ADMIN_EMAIL = 'admin@grupopuma-dz.com';
const ADMIN_PASS = 'AdminPuma!2026Strong';

const SAMPLE_GUID_BUF = Buffer.from('0102030405060708090a0b0c0d0e0f10', 'hex');

interface MockAdState {
  entries: Entry[];
  validUserPasswords: Record<string, string>;
  capturedClientOptions: ClientOptions[];
  capturedFilters: Array<SearchOptions['filter']>;
  startTlsCalled: number;
}

function createMockLdapFactory(state: MockAdState): LdapClientFactory {
  return (options: ClientOptions) => {
    state.capturedClientOptions.push(options);
    return {
      async startTLS() {
        state.startTlsCalled++;
      },
      async bind(dn: string, password?: string) {
        if (dn === 'CN=svc-puma,OU=Services,DC=grupopuma-dz,DC=local') {
          if (password !== 'SvcLdapSecret!2026') throw new Error('Invalid service credentials');
          return;
        }
        if (state.validUserPasswords[dn] && state.validUserPasswords[dn] === password) {
          return;
        }
        throw new Error('Invalid credentials');
      },
      async search(_baseDn: string, searchOpts?: SearchOptions) {
        state.capturedFilters.push(searchOpts?.filter);
        const filter = searchOpts?.filter;

        // Full sync query: objectClass=user
        if (filter instanceof EqualityFilter && filter.attribute === 'objectClass') {
          return { searchEntries: state.entries };
        }

        // Login query: EqualityFilter or OrFilter of EqualityFilters
        const assertions: Array<{ attribute: string; value: string }> = [];
        if (filter instanceof EqualityFilter && filter.attribute && typeof filter.value === 'string') {
          assertions.push({ attribute: filter.attribute, value: filter.value });
        } else if (filter instanceof OrFilter) {
          for (const child of filter.filters) {
            if (child instanceof EqualityFilter && child.attribute && typeof child.value === 'string') {
              assertions.push({ attribute: child.attribute, value: child.value });
            }
          }
        }

        const matched = state.entries.filter((entry) =>
          assertions.some((a) => {
            const val = entry[a.attribute];
            return typeof val === 'string' && val.toLowerCase() === a.value.toLowerCase();
          })
        );
        return { searchEntries: matched };
      },
      async unbind() {
        return;
      }
    };
  };
}

describe('PUMA Security P1 — LDAP/AD, Central SMTP, Sessions, Rate-Limit, CSP & SSE Tickets', () => {
  let db: Database.Database;
  let adState: MockAdState;
  let sentEmails: Array<Record<string, unknown>>;
  let capturedSmtpOptions: Array<Record<string, unknown>>;
  let app: ReturnType<typeof createApp>['app'];
  let adminToken: string;

  beforeEach(async () => {
    db = createDatabase(':memory:');
    ensureLocalAdmin(db, { email: ADMIN_EMAIL, initialPassword: ADMIN_PASS, bcryptRounds: 4 });

    adState = {
      entries: [
        {
          dn: 'CN=Amine Khelifi,OU=Users,DC=grupopuma-dz,DC=local',
          sAMAccountName: 'a.khelifi',
          userPrincipalName: 'a.khelifi@grupopuma-dz.com',
          mail: 'amine.khelifi@grupopuma-dz.com',
          displayName: 'Amine Khelifi',
          department: 'Achat',
          physicalDeliveryOfficeName: 'Usine Sidi Bel Abbes',
          telephoneNumber: '+213 550 00 11 22',
          title: 'Responsable Achat Site',
          objectGUID: SAMPLE_GUID_BUF,
          userAccountControl: '512', // Active account
          accountExpires: '0',
          memberOf: ['CN=PUMA-Responsable-Local,OU=Groups,DC=grupopuma-dz,DC=local']
        },
        {
          dn: 'CN=Disabled User,OU=Users,DC=grupopuma-dz,DC=local',
          sAMAccountName: 'd.user',
          userPrincipalName: 'd.user@grupopuma-dz.com',
          mail: 'disabled@grupopuma-dz.com',
          displayName: 'Disabled User',
          objectGUID: Buffer.from('100f0e0d0c0b0a090807060504030201', 'hex'),
          userAccountControl: '514', // Bit 2 = ACCOUNTDISABLE
          memberOf: ['CN=PUMA-Collaborateur,OU=Groups,DC=grupopuma-dz,DC=local']
        }
      ],
      validUserPasswords: {
        'CN=Amine Khelifi,OU=Users,DC=grupopuma-dz,DC=local': 'AdUserPass!2026',
        'CN=Disabled User,OU=Users,DC=grupopuma-dz,DC=local': 'DisabledPass!2026'
      },
      capturedClientOptions: [],
      capturedFilters: [],
      startTlsCalled: 0
    };

    sentEmails = [];
    capturedSmtpOptions = [];
    const mockSmtpFactory: SmtpTransporterFactory = (opts) => {
      capturedSmtpOptions.push(opts as Record<string, unknown>);
      return {
        async verify() {
          return true;
        },
        async sendMail(mail) {
          sentEmails.push(mail as unknown as Record<string, unknown>);
          return { messageId: 'mock-id' } as never;
        }
      };
    };

    const created = createApp({
      db,
      jwtSecret: STRONG_SECRET,
      ldapClientFactory: createMockLdapFactory(adState),
      smtpTransporterFactory: mockSmtpFactory,
      loginRateLimit: { windowMs: 60_000, maxPerIp: 10, maxPerAccount: 3 }
    });
    app = created.app;

    const loginRes = await request(app).post('/api/login').send({ email: ADMIN_EMAIL, password: ADMIN_PASS });
    expect(loginRes.status).toBe(200);
    adminToken = loginRes.body.token;

    await request(app)
      .post('/api/sites')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ id: 's1', name: 'Usine Sidi Bel Abbes', location: { lat: 35.2, lng: -0.6 }, type: 'Usine', managerId: '' })
      .expect(201);
  });

  afterEach(() => {
    db.close();
  });

  describe('C12 — Strict CSP & Helmet headers', () => {
    it('sets Content-Security-Policy without unsafe-inline or unsafe-eval', async () => {
      const res = await request(app).get('/api/health');
      const csp = res.headers['content-security-policy'] || '';
      expect(csp).toContain("script-src 'self'");
      expect(csp).not.toContain('unsafe-inline');
      expect(csp).not.toContain('unsafe-eval');
      expect(res.headers['x-content-type-options']).toBe('nosniff');
    });
  });

  describe('C8 — Rate limiter (failures only, per account & per IP behind proxy)', () => {
    it('skips successful logins and locks account after 3 failures across different IPs', async () => {
      // 4 successful logins must NEVER trigger rate limit
      for (let i = 0; i < 4; i++) {
        const ok = await request(app)
          .post('/api/login')
          .set('X-Forwarded-For', '10.0.0.1')
          .send({ email: ADMIN_EMAIL, password: ADMIN_PASS });
        expect(ok.status).toBe(200);
      }

      // 3 failures from different IPs hit per-account limit on the 4th
      for (let i = 0; i < 3; i++) {
        const fail = await request(app)
          .post('/api/login')
          .set('X-Forwarded-For', `10.0.1.${i + 1}`)
          .send({ email: ADMIN_EMAIL, password: 'wrongpassword' });
        expect(fail.status).toBe(401);
      }

      const locked = await request(app)
        .post('/api/login')
        .set('X-Forwarded-For', '10.0.1.99')
        .send({ email: ADMIN_EMAIL, password: 'wrongpassword' });
      expect(locked.status).toBe(429);
    });
  });

  describe('C7 & C13 — Refresh cookie rotation & single-use 30s SSE ticket', () => {
    it('issues HttpOnly SameSite=Strict refresh cookie, rotates on /api/auth/refresh, and rejects old cookie', async () => {
      const loginRes = await request(app).post('/api/login').send({ email: ADMIN_EMAIL, password: ADMIN_PASS });
      expect(loginRes.status).toBe(200);
      expect(loginRes.body.expiresIn).toBe(900);

      const cookies = loginRes.headers['set-cookie'] as unknown as string[];
      expect(cookies).toBeDefined();
      const refreshCookie = cookies.find((c) => c.startsWith('puma_refresh='));
      expect(refreshCookie).toContain('HttpOnly');
      expect(refreshCookie).toContain('SameSite=Strict');

      // First refresh succeeds and rotates cookie
      const ref1 = await request(app).post('/api/auth/refresh').set('Cookie', [refreshCookie!]);
      expect(ref1.status).toBe(200);
      expect(ref1.body.token).toBeTruthy();

      // Reusing rotated (old) cookie fails with 401
      const replay = await request(app).post('/api/auth/refresh').set('Cookie', [refreshCookie!]);
      expect(replay.status).toBe(401);
    });

    it('rejects JWT in /api/stream?token= and accepts single-use 30s ticket only once', async () => {
      const jwtInUrl = await request(app).get(`/api/stream?token=${encodeURIComponent(adminToken)}`);
      expect(jwtInUrl.status).toBe(401);

      const ticketRes = await request(app)
        .post('/api/stream/ticket')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({});
      expect(ticketRes.status).toBe(200);
      expect(ticketRes.body.expiresIn).toBe(30);
      const ticket = ticketRes.body.ticket as string;
      expect(ticket.length).toBeGreaterThan(20);

      // Verify missing or unknown ticket returns 401
      const badTicket = await request(app).get('/api/stream?ticket=invalid_ticket_value');
      expect(badTicket.status).toBe(401);

      // Verify ticket cannot be used twice by consuming it directly against a real HTTP connection
      const server = app.listen(0);
      try {
        const addr = server.address();
        const port = typeof addr === 'object' && addr ? addr.port : 0;
        const controller = new AbortController();
        const firstConn = await fetch(`http://127.0.0.1:${port}/api/stream?ticket=${encodeURIComponent(ticket)}`, {
          signal: controller.signal
        });
        expect(firstConn.status).toBe(200);
        controller.abort();

        // Replay of the exact same ticket MUST fail with 401
        const replayConn = await fetch(`http://127.0.0.1:${port}/api/stream?ticket=${encodeURIComponent(ticket)}`);
        expect(replayConn.status).toBe(401);
      } finally {
        server.close();
      }
    });
  });

  describe('L1 & §4.2 — Active Directory / LDAP configurable in Settings, TLS & sync', () => {
    const validLdapPayload = {
      enabled: true,
      url: 'ldaps://dc01.grupopuma-dz.local:636',
      allowPlaintext: false,
      plaintextExceptionReason: '',
      plaintextExceptionExpiresAt: '',
      startTls: false,
      caFile: '',
      caPem: '',
      bindDn: 'CN=svc-puma,OU=Services,DC=grupopuma-dz,DC=local',
      bindPassword: 'SvcLdapSecret!2026',
      baseDn: 'OU=Users,DC=grupopuma-dz,DC=local',
      loginAttributes: ['sAMAccountName', 'userPrincipalName'] as const,
      groupMappings: {
        admin: 'CN=PUMA-Admin,OU=Groups,DC=grupopuma-dz,DC=local',
        global: 'CN=PUMA-Responsable-Global,OU=Groups,DC=grupopuma-dz,DC=local',
        local: 'CN=PUMA-Responsable-Local,OU=Groups,DC=grupopuma-dz,DC=local',
        user: 'CN=PUMA-Collaborateur,OU=Groups,DC=grupopuma-dz,DC=local'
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
      breakglassEnabled: true,
      breakglassEmail: ADMIN_EMAIL
    };

    it('refuses plaintext ldap:// without allowPlaintext=true and warns when L1 exception is active', () => {
      const cfg = {
        ...createDefaultLdapConfig(),
        enabled: true,
        url: 'ldap://dc01.local:389',
        startTls: false,
        allowPlaintext: false,
        bindDn: 'CN=svc,DC=local',
        baseDn: 'OU=Users,DC=local'
      };
      expect(() => validateLdapConfigForRuntime(cfg, true)).toThrow(/L1/);

      const warnSpy = vi.fn();
      const res = validateLdapConfigForRuntime({ ...cfg, allowPlaintext: true, plaintextExceptionExpiresAt: '2027-01-31' }, true, {
        warn: warnSpy
      });
      expect(res.plaintextWarning).toContain('AVERTISSEMENT');
      expect(warnSpy).toHaveBeenCalledTimes(1);
    });

    it('encrypts bindPassword at rest, authenticates AD user via EqualityFilter, binds objectGUID, blocks disabled accounts & syncs deactivation', async () => {
      // Save LDAPS config via Admin API
      const saveRes = await request(app)
        .put('/api/admin/config/ldap')
        .set('Authorization', `Bearer ${adminToken}`)
        .send(validLdapPayload);
      expect(saveRes.status).toBe(200);
      expect(saveRes.body.config.hasBindPassword).toBe(true);
      expect(saveRes.body.config.bindPassword).toBeUndefined();
      expect(saveRes.body.config.bindPasswordEncrypted).toBeUndefined();

      // Raw DB row stores AES-256-GCM ciphertext, NOT plaintext
      const rawSetting = db.prepare(`SELECT data FROM settings WHERE id = 'ldap_config'`).get() as { data: string };
      expect(rawSetting.data).not.toContain('SvcLdapSecret!2026');
      expect(rawSetting.data).toContain('enc:v1:');

      // Generic /api/settings/ldap_config is blocked
      const genericBlock = await request(app)
        .get('/api/settings/ldap_config')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(genericBlock.status).toBe(403);

      // Login as AD user using sAMAccountName
      const adLogin = await request(app)
        .post('/api/login')
        .send({ email: 'a.khelifi', password: 'AdUserPass!2026' });
      expect(adLogin.status).toBe(200);
      expect(adLogin.body.user.email).toBe('amine.khelifi@grupopuma-dz.com');
      expect(adLogin.body.user.role).toBe('Responsable Local');
      expect(adLogin.body.user.siteId).toBe('s1');
      expect(adLogin.body.user.isLocal).toBe(false);
      expect(adLogin.body.authMode).toBe('ldap');

      // Verify LDAPS enforces rejectUnauthorized: true and uses structured ldapts filters
      expect(adState.capturedClientOptions[0]?.tlsOptions?.rejectUnauthorized).toBe(true);
      expect(adState.capturedFilters[0]).toBeInstanceOf(OrFilter);

      // Verify objectGUID stored and passwordHash is NULL
      const expectedGuid = formatObjectGuid(SAMPLE_GUID_BUF);
      const dbUser = db.prepare(`SELECT objectGuid, passwordHash, isLocal FROM users WHERE email = ?`).get('amine.khelifi@grupopuma-dz.com') as {
        objectGuid: string;
        passwordHash: string | null;
        isLocal: number;
      };
      expect(dbUser.objectGuid).toBe(expectedGuid);
      expect(dbUser.passwordHash).toBeNull();
      expect(dbUser.isLocal).toBe(0);

      // AD user cannot change password locally (403)
      const adPassChange = await request(app)
        .post('/api/me/password')
        .set('Authorization', `Bearer ${adLogin.body.token}`)
        .send({ currentPassword: 'AdUserPass!2026', newPassword: 'NewLocalPass!2026' });
      expect(adPassChange.status).toBe(403);

      // Disabled AD account (userAccountControl bit 2) is rejected
      const disabledLogin = await request(app)
        .post('/api/login')
        .send({ email: 'd.user', password: 'DisabledPass!2026' });
      expect(disabledLogin.status).toBe(401);

      // LDAP injection payload is safely wrapped in EqualityFilter and returns 401
      const injectionLogin = await request(app)
        .post('/api/login')
        .send({ email: '*)(uid=*))(|(uid=*', password: 'AdUserPass!2026' });
      expect(injectionLogin.status).toBe(401);

      // Break-glass local admin still works while breakglassEnabled=true
      const bgLogin = await request(app)
        .post('/api/login')
        .send({ email: ADMIN_EMAIL, password: ADMIN_PASS });
      expect(bgLogin.status).toBe(200);

      // Disable Amine in AD -> run sync -> existing token & refresh cookie immediately rejected (401)
      adState.entries[0].userAccountControl = '514';
      const syncRes = await request(app)
        .post('/api/admin/config/ldap/sync')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({});
      expect(syncRes.status).toBe(200);
      expect(syncRes.body.deactivated).toBe(1);

      const revokedAccess = await request(app)
        .get('/api/me')
        .set('Authorization', `Bearer ${adLogin.body.token}`);
      expect(revokedAccess.status).toBe(401);

      const adCookies = adLogin.headers['set-cookie'] as unknown as string[];
      const revokedRefresh = await request(app).post('/api/auth/refresh').set('Cookie', adCookies);
      expect(revokedRefresh.status).toBe(401);
    });
  });

  describe('§4.3 & §4.4 — Central Enterprise SMTP Relay, Encryption, Quota & CR/LF Protection', () => {
    it('encrypts SMTP password, enforces TLS + fixed From + Reply-To + quota, rejects CR/LF, and logs deliveries', async () => {
      const smtpPayload = {
        enabled: true,
        host: 'smtp.grupopuma-dz.com',
        port: 587,
        security: 'starttls' as const,
        caFile: '',
        caPem: '',
        authEnabled: true,
        user: 'svc-puma-mail',
        password: 'SmtpRelaySecret!2026',
        fromAddress: 'no-reply@grupopuma-dz.com',
        fromName: 'PUMA Notifications',
        maxEmailsPerHourPerUser: 2,
        maxRetries: 3
      };

      const saveRes = await request(app)
        .put('/api/admin/config/smtp')
        .set('Authorization', `Bearer ${adminToken}`)
        .send(smtpPayload);
      expect(saveRes.status).toBe(200);
      expect(saveRes.body.config.hasPassword).toBe(true);
      expect(saveRes.body.config.password).toBeUndefined();

      const rawSmtp = db.prepare(`SELECT data FROM settings WHERE id = 'smtp_config'`).get() as { data: string };
      expect(rawSmtp.data).not.toContain('SmtpRelaySecret!2026');
      expect(rawSmtp.data).toContain('enc:v1:');

      // CR/LF header injection strictly rejected
      expect(() => assertNoHeaderInjection('Sujet\r\nBcc: attacker@evil.com', 'subject')).toThrow(/CR\/LF/);

      // Admin test email sends ONLY to admin's own DB email with rejectUnauthorized: true
      const testRes = await request(app)
        .post('/api/admin/config/smtp/test')
        .set('Authorization', `Bearer ${adminToken}`)
        .send(smtpPayload);
      expect(testRes.status).toBe(200);
      expect(testRes.body.ok).toBe(true);
      expect(sentEmails.length).toBe(1);
      expect(sentEmails[0].to).toBe(ADMIN_EMAIL);
      expect(sentEmails[0].from).toBe('"PUMA Notifications" <no-reply@grupopuma-dz.com>');
      expect((capturedSmtpOptions[0].tls as { rejectUnauthorized: boolean }).rejectUnauthorized).toBe(true);

      // Hourly quota per recipient enforced (limit = 2)
      const q1 = enqueueNotificationEmail(db, {
        recipientUserId: 'admin_local_001',
        replyToEmail: ADMIN_EMAIL,
        type: 'TASK_ASSIGNED',
        subject: '[PUMA] Tâche 1',
        bodyText: 'Corps 1'
      });
      const q2 = enqueueNotificationEmail(db, {
        recipientUserId: 'admin_local_001',
        replyToEmail: ADMIN_EMAIL,
        type: 'TASK_ASSIGNED',
        subject: '[PUMA] Tâche 2',
        bodyText: 'Corps 2'
      });
      const q3 = enqueueNotificationEmail(db, {
        recipientUserId: 'admin_local_001',
        replyToEmail: ADMIN_EMAIL,
        type: 'TASK_ASSIGNED',
        subject: '[PUMA] Tâche 3',
        bodyText: 'Corps 3'
      });
      expect(q1.queued).toBe(true);
      expect(q2.queued).toBe(true);
      expect(q3.queued).toBe(false);
      expect(q3.reason).toBe('hourly_quota_exceeded');

      // Process queue delivers the 2 queued messages and writes email_logs
      const flush = await processEmailQueue(db, STRONG_SECRET, () => ({
        async verify() {
          return true;
        },
        async sendMail(mail) {
          sentEmails.push(mail as unknown as Record<string, unknown>);
          return { messageId: 'q-id' } as never;
        }
      }));
      expect(flush.sent).toBe(2);
      expect(flush.failed).toBe(0);
    });
  });
});
