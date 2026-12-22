// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import crypto from 'crypto';
import type Database from 'better-sqlite3';
import type { Response } from 'express';
import { EqualityFilter, OrFilter, type Entry, type SearchOptions } from 'ldapts';
import { createDatabase, ensureLocalAdmin } from '../db.js';
import { createApp } from '../app.js';
import { createDefaultLdapConfig, validateLdapConfigForRuntime, type LdapClientFactory } from '../ldapService.js';
import { isSafeErpUrl } from '../erpService.js';
import { runBusinessAutomationSweep } from '../slaScheduler.js';

const STRONG_SECRET = crypto.randomBytes(32).toString('hex');
const ADMIN_EMAIL = 'admin-p10@grupopuma-dz.com';
const ADMIN_PASS = 'AdminP10StrongPass!2026';
const USER_PASS = 'UserP10StrongPass!2026';

function buildTask(overrides: Record<string, unknown> = {}) {
  const now = new Date().toISOString();
  return {
    id: `t_p10_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    title: 'Achat pièces détachées ligne 1',
    description: 'Description technique complète pour opération industrielle.',
    siteId: 's1',
    department: 'Achat',
    assigneeId: 'u_collab_s1',
    managerId: 'u_mgr_s1',
    priority: 'Haute',
    status: 'En cours',
    type: 'Achat Standard',
    healthStatus: 'Stable',
    riskScore: 10,
    riskLevel: 'Faible',
    complexityScore: 'Simple',
    startDate: now,
    dueDate: new Date(Date.now() + 86_400_000).toISOString(),
    createdAt: now,
    blocks: [],
    workflow: [],
    customFields: {},
    comments: [],
    auditLog: [],
    attachments: [],
    dependencies: [],
    ...overrides
  };
}

describe('PUMA Security P10 — Compliance Retest Remediation (N1, C10, C5, C6, C14, C20, N4, N6, L1, §4.2)', () => {
  let db: Database.Database;
  let app: ReturnType<typeof createApp>['app'];
  let sse: ReturnType<typeof createApp>['sse'];
  let adminToken: string;
  let globalToken: string;
  let mgrS1Token: string;
  let mgrS2Token: string;
  let collabS1Token: string;
  let collabS2Token: string;

  let ldapFailNext = false;
  let adEntries: Entry[] = [];

  const mockLdapFactory: LdapClientFactory = () => ({
    async startTLS() {
      return;
    },
    async bind(dn: string, password?: string) {
      if (ldapFailNext) {
        throw new Error('INTERNAL_DC_SOCKET_SECRET_DETAILS_10.99.88.77');
      }
      if (dn === 'CN=svc-puma,OU=Services,DC=grupopuma-dz,DC=local') {
        if (password !== 'SvcLdapSecret!2026') throw new Error('Invalid service credentials');
        return;
      }
      if (password !== 'AdUserPass!2026') throw new Error('Invalid user credentials');
    },
    async search(_baseDn: string, opts?: SearchOptions) {
      if (ldapFailNext) {
        throw new Error('INTERNAL_DC_SEARCH_SECRET_10.99.88.77');
      }
      const filter = opts?.filter;
      if (filter instanceof EqualityFilter && filter.attribute === 'objectClass') {
        return { searchEntries: adEntries };
      }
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
      return {
        searchEntries: adEntries.filter((e) =>
          assertions.some((a) => typeof e[a.attribute] === 'string' && e[a.attribute].toString().toLowerCase() === a.value.toLowerCase())
        )
      };
    },
    async unbind() {
      return;
    }
  });

  beforeEach(async () => {
    ldapFailNext = false;
    adEntries = [
      {
        dn: 'CN=Karim Mansouri,OU=Users,DC=grupopuma-dz,DC=local',
        sAMAccountName: 'k.mansouri',
        userPrincipalName: 'k.mansouri@grupopuma-dz.com',
        mail: 'karim.mansouri@grupopuma-dz.com',
        displayName: 'Karim Mansouri',
        department: 'Achat',
        physicalDeliveryOfficeName: 'Usine S1',
        objectGUID: Buffer.from('aabbccddeeff00112233445566778899', 'hex'),
        userAccountControl: '512',
        accountExpires: '0',
        memberOf: ['CN=PUMA-Collaborateur,OU=Groups,DC=grupopuma-dz,DC=local']
      }
    ];

    db = createDatabase(':memory:');
    ensureLocalAdmin(db, { email: ADMIN_EMAIL, initialPassword: ADMIN_PASS, bcryptRounds: 4 });

    const created = createApp({
      db,
      jwtSecret: STRONG_SECRET,
      ldapClientFactory: mockLdapFactory,
      smtpTransporterFactory: () => ({
        async verify() {
          return true;
        },
        async sendMail() {
          return { messageId: 'ok' };
        }
      })
    });
    app = created.app;
    sse = created.sse;

    adminToken = (await request(app).post('/api/login').send({ email: ADMIN_EMAIL, password: ADMIN_PASS })).body.token;

    await request(app)
      .post('/api/sites')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ id: 's1', name: 'Usine S1', location: { lat: 35.2, lng: -0.6 }, type: 'Usine', managerId: 'u_mgr_s1' })
      .expect(201);
    await request(app)
      .post('/api/sites')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ id: 's2', name: 'Usine S2', location: { lat: 36.3, lng: 6.6 }, type: 'Usine', managerId: 'u_mgr_s2' })
      .expect(201);

    const seedUsers = [
      { id: 'u_global', name: 'Global', email: 'global@p10.dz', role: 'Responsable Global', department: 'Direction', siteId: 's1', siteIds: ['s1', 's2'] },
      { id: 'u_mgr_s1', name: 'Mgr S1', email: 'mgr1@p10.dz', role: 'Responsable Local', department: 'Achat', siteId: 's1', siteIds: ['s1'] },
      { id: 'u_mgr_s2', name: 'Mgr S2', email: 'mgr2@p10.dz', role: 'Responsable Local', department: 'Achat', siteId: 's2', siteIds: ['s2'] },
      { id: 'u_collab_s1', name: 'Collab S1', email: 'collab1@p10.dz', role: 'Collaborateur', department: 'Achat', siteId: 's1', siteIds: ['s1'] },
      { id: 'u_collab_s2', name: 'Collab S2', email: 'collab2@p10.dz', role: 'Collaborateur', department: 'Achat', siteId: 's2', siteIds: ['s2'] }
    ];

    for (const u of seedUsers) {
      await request(app)
        .post('/api/users')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ ...u, password: USER_PASS })
        .expect(201);
    }

    globalToken = (await request(app).post('/api/login').send({ email: 'global@p10.dz', password: USER_PASS })).body.token;
    mgrS1Token = (await request(app).post('/api/login').send({ email: 'mgr1@p10.dz', password: USER_PASS })).body.token;
    mgrS2Token = (await request(app).post('/api/login').send({ email: 'mgr2@p10.dz', password: USER_PASS })).body.token;
    collabS1Token = (await request(app).post('/api/login').send({ email: 'collab1@p10.dz', password: USER_PASS })).body.token;
    collabS2Token = (await request(app).post('/api/login').send({ email: 'collab2@p10.dz', password: USER_PASS })).body.token;
  });

  afterEach(() => {
    delete process.env.AUTH_REQUIRE_LDAP;
    sse?.closeAll();
    db?.close();
  });

  describe('N1 — Zero cross-site SSE leakage across Smart Watcher, ERP push, Need Requests, Budgets & Delegations', () => {
    it('isolates SSE events from SLA escalation, ERP push, need requests, budgets and delegations strictly by site/user', async () => {
      const received: Record<string, string[]> = { admin: [], mgrS1: [], mgrS2: [], collabS1: [], collabS2: [] };
      const mkRes = (k: string) =>
        ({
          write: (chunk: string) => {
            received[k].push(chunk);
            return true;
          },
          end: () => undefined
        }) as unknown as Response;

      sse.addClient('admin_local_001', mkRes('admin'));
      sse.addClient('u_mgr_s1', mkRes('mgrS1'));
      sse.addClient('u_mgr_s2', mkRes('mgrS2'));
      sse.addClient('u_collab_s1', mkRes('collabS1'));
      sse.addClient('u_collab_s2', mkRes('collabS2'));

      // 1. Overdue task on S1 -> SLA escalation sweep MUST NOT leak to mgrS2 or collabS2
      const pastIso = new Date(Date.now() - 10 * 86_400_000).toISOString();
      await request(app)
        .post('/api/tasks')
        .set('Authorization', `Bearer ${adminToken}`)
        .send(
          buildTask({
            id: 't_sse_s1_esc',
            siteId: 's1',
            assigneeId: 'u_collab_s1',
            managerId: 'u_mgr_s1',
            startDate: pastIso,
            dueDate: pastIso,
            blocks: [
              {
                id: 'b1',
                title: 'ANALYSE',
                type: 'Analyse',
                status: 'Active',
                order: 0,
                tasks: [
                  {
                    id: 'st1',
                    title: 'Etape SLA',
                    type: 'Analyse',
                    status: 'En traitement',
                    isValidationRequired: false,
                    startDate: pastIso,
                    dueDate: pastIso,
                    slaHours: 4,
                    microSteps: [],
                    order: 0
                  }
                ]
              }
            ]
          })
        )
        .expect(201);

      received.mgrS2.length = 0;
      received.collabS2.length = 0;
      received.mgrS1.length = 0;

      runBusinessAutomationSweep(db, sse);
      expect(received.mgrS1.some((e) => e.includes('TASKS_UPDATED') && e.includes('t_sse_s1_esc'))).toBe(true);
      expect(received.mgrS2.some((e) => e.includes('t_sse_s1_esc'))).toBe(false);
      expect(received.collabS2.some((e) => e.includes('t_sse_s1_esc'))).toBe(false);

      // 2. ERP push on S1 task -> MUST NOT leak to S2
      received.mgrS1.length = 0;
      received.mgrS2.length = 0;
      await request(app)
        .post('/api/erp/push/t_sse_s1_esc')
        .set('Authorization', `Bearer ${mgrS1Token}`)
        .send({})
        .expect(200);
      expect(received.mgrS1.some((e) => e.includes('TASKS_UPDATED'))).toBe(true);
      expect(received.mgrS2.some((e) => e.includes('t_sse_s1_esc'))).toBe(false);

      // 3. Need Request on S1 -> SSE delivered to admin/mgrS1/collabS1, NEVER to mgrS2/collabS2
      //    AND mgrS2 MUST NOT receive a server notification for S1!
      received.mgrS1.length = 0;
      received.mgrS2.length = 0;
      received.collabS2.length = 0;
      await request(app)
        .post('/api/need_requests')
        .set('Authorization', `Bearer ${collabS1Token}`)
        .send({
          title: 'Besoin moteur S1',
          description: 'Moteur broyeur S1',
          siteId: 's1',
          department: 'Maintenance',
          quantity: 2,
          unit: 'Unité'
        })
        .expect(201);
      expect(received.mgrS1.some((e) => e.includes('NEED_REQUESTS_CREATED'))).toBe(true);
      expect(received.mgrS2.some((e) => e.includes('NEED_REQUESTS_CREATED'))).toBe(false);
      expect(received.collabS2.some((e) => e.includes('NEED_REQUESTS_CREATED'))).toBe(false);

      const mgrS2Notifs = await request(app).get('/api/notifications').set('Authorization', `Bearer ${mgrS2Token}`).expect(200);
      expect(mgrS2Notifs.body.some((n: { title: string }) => n.title.includes('demande de besoin'))).toBe(false);

      // 4. Budget on S1 -> SSE delivered to S1/admin, NEVER to S2
      received.mgrS1.length = 0;
      received.mgrS2.length = 0;
      await request(app)
        .post('/api/budgets')
        .set('Authorization', `Bearer ${globalToken}`)
        .send({
          id: 'bdg_s1',
          siteId: 's1',
          department: 'Achat',
          fiscalYear: 2026,
          category: 'OPEX',
          allocatedAmountDZD: 1_500_000
        })
        .expect(201);
      expect(received.mgrS1.some((e) => e.includes('BUDGETS_CREATED'))).toBe(true);
      expect(received.mgrS2.some((e) => e.includes('BUDGETS_CREATED'))).toBe(false);

      // 5. Delegation of mgrS1 -> u_global -> NEVER delivered to mgrS2 or collabS2
      received.mgrS1.length = 0;
      received.mgrS2.length = 0;
      received.collabS2.length = 0;
      await request(app)
        .post('/api/delegations')
        .set('Authorization', `Bearer ${mgrS1Token}`)
        .send({
          id: 'del_s1_only',
          delegatorId: 'u_mgr_s1',
          delegateId: 'u_global',
          startDate: '2026-01-01',
          endDate: '2026-12-31',
          scopes: ['ACHATS LOCAUX'],
          reason: 'Congé S1',
          isActive: true
        })
        .expect(201);
      expect(received.mgrS1.some((e) => e.includes('DELEGATIONS_CREATED'))).toBe(true);
      expect(received.mgrS2.some((e) => e.includes('DELEGATIONS_CREATED'))).toBe(false);
      expect(received.collabS2.some((e) => e.includes('DELEGATIONS_CREATED'))).toBe(false);
    });
  });

  describe('C10, C5, N4, N6 — Site isolation / IDOR fixes, logical supplier archiving, strict validation & audit logs', () => {
    it('blocks cross-site ERP push, need request tampering, foreign delegation edits, and filters budgets & matrices', async () => {
      // Seed S1 task
      await request(app)
        .post('/api/tasks')
        .set('Authorization', `Bearer ${mgrS1Token}`)
        .send(buildTask({ id: 't_s1_erp', siteId: 's1', assigneeId: 'u_collab_s1', managerId: 'u_mgr_s1' }))
        .expect(201);

      // Cross-site ERP push MUST return 403
      await request(app)
        .post('/api/erp/push/t_s1_erp')
        .set('Authorization', `Bearer ${mgrS2Token}`)
        .send({})
        .expect(403);

      // Cross-site need request creation blocked (403)
      await request(app)
        .post('/api/need_requests')
        .set('Authorization', `Bearer ${collabS1Token}`)
        .send({
          title: 'Tentative cross-site',
          description: 'Site S2 interdit',
          siteId: 's2',
          department: 'Achat',
          quantity: 1,
          unit: 'Unité'
        })
        .expect(403);

      // Invalid photoDataUrl (XSS / non-image) rejected (400)
      await request(app)
        .post('/api/need_requests')
        .set('Authorization', `Bearer ${collabS1Token}`)
        .send({
          title: 'Test photo invalide',
          description: 'Payload XSS',
          siteId: 's1',
          department: 'Achat',
          quantity: 1,
          unit: 'Unité',
          photoDataUrl: 'javascript:alert(1)'
        })
        .expect(400);

      // Valid S1 need request
      const nrRes = await request(app)
        .post('/api/need_requests')
        .set('Authorization', `Bearer ${collabS1Token}`)
        .send({
          id: 'nr_s1_1',
          title: 'Besoin conforme S1',
          description: 'Valide',
          siteId: 's1',
          department: 'Achat',
          quantity: 3,
          unit: 'Lot'
        })
        .expect(201);

      // Cross-site PUT / DELETE blocked (403)
      await request(app)
        .put(`/api/need_requests/${nrRes.body.id}`)
        .set('Authorization', `Bearer ${mgrS2Token}`)
        .send({ status: 'Rejetée' })
        .expect(403);

      // Immutable requesterId tampering rejected with 400 (N4 strict patch schema)
      await request(app)
        .put(`/api/need_requests/${nrRes.body.id}`)
        .set('Authorization', `Bearer ${mgrS1Token}`)
        .send({ requesterId: 'admin_local_001', status: 'En qualification' })
        .expect(400);

      // Delegation ownership enforced on PUT and DELETE
      await request(app)
        .post('/api/delegations')
        .set('Authorization', `Bearer ${mgrS1Token}`)
        .send({
          id: 'del_own_1',
          delegatorId: 'u_mgr_s1',
          delegateId: 'u_global',
          startDate: '2026-01-01',
          endDate: '2026-12-31',
          scopes: ['ACHATS LOCAUX'],
          reason: 'Absence',
          isActive: true
        })
        .expect(201);

      await request(app)
        .put('/api/delegations/del_own_1')
        .set('Authorization', `Bearer ${mgrS2Token}`)
        .send({
          delegatorId: 'u_mgr_s1',
          delegateId: 'u_mgr_s2',
          startDate: '2026-01-01',
          endDate: '2026-12-31',
          scopes: ['ACHATS LOCAUX'],
          reason: 'Hijack',
          isActive: true
        })
        .expect(403);

      await request(app).delete('/api/delegations/del_own_1').set('Authorization', `Bearer ${mgrS2Token}`).expect(403);

      // Budgets filtered by site on GET
      await request(app)
        .post('/api/budgets')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ id: 'b_s1', siteId: 's1', department: 'Achat', fiscalYear: 2026, category: 'OPEX', allocatedAmountDZD: 500_000 })
        .expect(201);
      await request(app)
        .post('/api/budgets')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ id: 'b_s2', siteId: 's2', department: 'Achat', fiscalYear: 2026, category: 'OPEX', allocatedAmountDZD: 500_000 })
        .expect(201);

      const mgrS2Budgets = await request(app).get('/api/budgets').set('Authorization', `Bearer ${mgrS2Token}`).expect(200);
      expect(mgrS2Budgets.body.map((b: { id: string }) => b.id)).toEqual(['b_s2']);

      // Comparison matrix linked to S1 task hidden from S2 manager
      await request(app)
        .post('/api/comparison_matrices')
        .set('Authorization', `Bearer ${mgrS1Token}`)
        .send({
          id: 'mat_s1',
          taskId: 't_s1_erp',
          title: 'Matrice S1',
          criteria: [],
          options: [],
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString()
        })
        .expect(201);

      const s2Matrices = await request(app).get('/api/comparison_matrices').set('Authorization', `Bearer ${mgrS2Token}`).expect(200);
      expect(s2Matrices.body.some((m: { id: string }) => m.id === 'mat_s1')).toBe(false);
      await request(app).delete('/api/comparison_matrices/mat_s1').set('Authorization', `Bearer ${mgrS2Token}`).expect(403);

      // N4: Scheduler run rejects unknown body fields
      await request(app)
        .post('/api/business/scheduler/run')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ forceDigest: false, injectedParam: true })
        .expect(400);

      // C5: DELETE /api/suppliers/:id performs logical archiving instead of physical deletion
      await request(app)
        .post('/api/suppliers')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ id: 'sup_arch', name: 'Fournisseur Test', category: 'Emballages', isForeign: false, status: 'Agréé', siteIds: ['s1'], kycDocs: [] })
        .expect(201);
      const delSup = await request(app).delete('/api/suppliers/sup_arch').set('Authorization', `Bearer ${adminToken}`).expect(200);
      expect(delSup.body.isArchived).toBe(true);
      const visibleSups = await request(app).get('/api/suppliers').set('Authorization', `Bearer ${collabS1Token}`).expect(200);
      expect(visibleSups.body.some((s: { id: string }) => s.id === 'sup_arch')).toBe(false);
      const rowStillInDb = db.prepare(`SELECT status FROM suppliers WHERE id = 'sup_arch'`).get() as { status: string } | undefined;
      expect(rowStillInDb?.status).toBe('Suspendu');

      // N6: Audit logs capture deletions on contracts, delegations, need_requests & comparison_matrices
      await request(app)
        .post('/api/framework_contracts')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          id: 'ctr_del_1',
          reference: 'CC-DEL-01',
          title: 'Contrat test',
          supplierId: 'sup_arch',
          siteIds: ['s1'],
          startDate: '2026-01-01',
          endDate: '2026-12-31',
          annualCeilingDZD: 1_000_000,
          status: 'Actif'
        })
        .expect(201);
      await request(app).delete('/api/framework_contracts/ctr_del_1').set('Authorization', `Bearer ${adminToken}`).expect(200);
      await request(app).delete('/api/delegations/del_own_1').set('Authorization', `Bearer ${adminToken}`).expect(200);
      await request(app).delete(`/api/need_requests/${nrRes.body.id}`).set('Authorization', `Bearer ${adminToken}`).expect(200);
      await request(app).delete('/api/comparison_matrices/mat_s1').set('Authorization', `Bearer ${adminToken}`).expect(204);

      const audit = await request(app).get('/api/admin/audit-logs?limit=100').set('Authorization', `Bearer ${adminToken}`).expect(200);
      const types = new Set((audit.body.logs as Array<{ eventType: string }>).map((l) => l.eventType));
      expect(types.has('CONTRACT_DELETED')).toBe(true);
      expect(types.has('INTERIM_DELEGATION_DELETED')).toBe(true);
      expect(types.has('NEED_REQUEST_DELETED')).toBe(true);
      expect(types.has('COMPARISON_MATRIX_DELETED')).toBe(true);
    });
  });

  describe('L1, §4.2, C6 (ERP SSRF) & C20 — LDAP defaults/expiry/mandatory mode, AD identity immutability, break-glass alerts & sanitized errors', () => {
    it('enforces breakglassEnabled=false by default, AUTH_REQUIRE_LDAP=true startup guard, and L1 plaintext expiry date', () => {
      expect(createDefaultLdapConfig().breakglassEnabled).toBe(false);

      // AUTH_REQUIRE_LDAP=true refuses startup when LDAP is disabled
      process.env.AUTH_REQUIRE_LDAP = 'true';
      expect(() => createApp({ db, jwtSecret: STRONG_SECRET })).toThrow(/AUTH_REQUIRE_LDAP/);
      delete process.env.AUTH_REQUIRE_LDAP;

      const basePlain = {
        ...createDefaultLdapConfig(),
        enabled: true,
        url: 'ldap://dc01.local:389',
        startTls: false,
        allowPlaintext: true,
        bindDn: 'CN=svc,DC=local',
        baseDn: 'OU=Users,DC=local'
      };

      // Missing expiry date -> refused
      expect(() => validateLdapConfigForRuntime({ ...basePlain, plaintextExceptionExpiresAt: '' }, true)).toThrow(/échéance/);

      // Expired date -> refused
      expect(() => validateLdapConfigForRuntime({ ...basePlain, plaintextExceptionExpiresAt: '2020-01-01' }, true)).toThrow(/expiré/);

      // Valid future date -> accepted with warning
      const ok = validateLdapConfigForRuntime({ ...basePlain, plaintextExceptionExpiresAt: '2028-12-31' }, true, { warn: () => undefined });
      expect(ok.plaintextWarning).toContain('AVERTISSEMENT');
    });

    it('alerts Admin on break-glass login, locks AD identity fields on Admin PUT, immediately revokes disabled AD account on login attempt, and masks LDAP errors (C20)', async () => {
      const ldapPayload = {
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

      await request(app).put('/api/admin/config/ldap').set('Authorization', `Bearer ${adminToken}`).send(ldapPayload).expect(200);

      // Break-glass login triggers an active Admin alert notification
      await request(app).post('/api/login').send({ email: ADMIN_EMAIL, password: ADMIN_PASS }).expect(200);
      const adminNotifs = await request(app).get('/api/notifications').set('Authorization', `Bearer ${adminToken}`).expect(200);
      expect(adminNotifs.body.some((n: { title: string }) => n.title.includes('Break-Glass'))).toBe(true);

      // AD user logs in -> provisioned with isLocal=false
      const adLogin = await request(app).post('/api/login').send({ email: 'k.mansouri', password: 'AdUserPass!2026' }).expect(200);
      const adUserId = adLogin.body.user.id as string;
      const adToken = adLogin.body.token as string;

      // Admin cannot override AD user's email, siteId, department, or role (403)
      for (const override of [
        { email: 'changed@grupopuma-dz.com' },
        { siteId: 's2' },
        { department: 'Direction' },
        { role: 'Admin' }
      ]) {
        await request(app)
          .put(`/api/users/${adUserId}`)
          .set('Authorization', `Bearer ${adminToken}`)
          .send({
            name: 'Karim Mansouri',
            email: 'karim.mansouri@grupopuma-dz.com',
            role: 'Collaborateur',
            department: 'Achat',
            siteId: 's1',
            ...override
          })
          .expect(403);
      }

      // Disable user in AD -> failed login immediately deactivates cached SQLite row and invalidates existing JWT!
      adEntries[0].userAccountControl = '514';
      await request(app).post('/api/login').send({ email: 'k.mansouri', password: 'AdUserPass!2026' }).expect(401);
      await request(app).get('/api/me').set('Authorization', `Bearer ${adToken}`).expect(401);

      // C20: LDAP test failure MUST NOT expose internal socket/IP error text
      ldapFailNext = true;
      const failTest = await request(app)
        .post('/api/admin/config/ldap/test')
        .set('Authorization', `Bearer ${adminToken}`)
        .send(ldapPayload)
        .expect(400);
      expect(failTest.body.message).not.toContain('INTERNAL_DC_SOCKET_SECRET');
      expect(failTest.body.message).not.toContain('10.99.88.77');
    });

    it('blocks SSRF URLs in ERP connector config (C6)', async () => {
      expect(isSafeErpUrl('https://odoo.grupopuma-dz.com')).toBe(true);
      expect(isSafeErpUrl('http://127.0.0.1:8080')).toBe(false);
      expect(isSafeErpUrl('http://localhost:3001/api')).toBe(false);
      expect(isSafeErpUrl('http://169.254.169.254/latest/meta-data/')).toBe(false);
      expect(isSafeErpUrl('http://[::1]:8000')).toBe(false);
      expect(isSafeErpUrl('https://admin:secret@odoo.grupopuma-dz.com')).toBe(false);

      for (const badUrl of ['http://127.0.0.1:8069', 'http://169.254.169.254/latest/meta-data', 'http://localhost:3001']) {
        await request(app)
          .put('/api/admin/config/erp')
          .set('Authorization', `Bearer ${adminToken}`)
          .send({
            enabled: true,
            provider: 'odoo',
            baseUrl: badUrl,
            database: 'prod',
            username: 'svc',
            syncPurchaseOrders: true,
            syncStockCheck: true,
            syncInvoices: true,
            autoPushOnBcStep: false,
            syncIntervalMinutes: 60
          })
          .expect(400);
      }
    });
  });
});
