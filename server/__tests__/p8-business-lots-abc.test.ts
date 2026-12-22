// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import crypto from 'crypto';
import type Database from 'better-sqlite3';
import { createDatabase, ensureLocalAdmin } from '../db.js';
import { createApp } from '../app.js';
import { addBusinessHours, buildBusinessHoursOptions, computeBusinessElapsedMs } from '../businessHoursSla.js';
import { runBusinessAutomationSweep } from '../slaScheduler.js';

const STRONG_SECRET = crypto.randomBytes(32).toString('hex');
const ADMIN_EMAIL = 'admin-p8@grupopuma-dz.com';
const ADMIN_PASS = 'AdminP8StrongPass!2026';
const USER_PASS = 'UserP8StrongPass!2026';

describe('Lots A, B, C — Business Rules, Suppliers KYC, COMEX, Budgets, Interim, Need Requests & ERP', () => {
  let db: Database.Database;
  let app: ReturnType<typeof createApp>['app'];
  let sse: ReturnType<typeof createApp>['sse'];
  let adminToken: string;
  let globalToken: string;
  let collabToken: string;

  beforeEach(async () => {
    db = createDatabase(':memory:');
    ensureLocalAdmin(db, { email: ADMIN_EMAIL, initialPassword: ADMIN_PASS, bcryptRounds: 4 });
    const created = createApp({ db, jwtSecret: STRONG_SECRET });
    app = created.app;
    sse = created.sse;

    adminToken = (await request(app).post('/api/login').send({ email: ADMIN_EMAIL, password: ADMIN_PASS })).body.token;

    await request(app)
      .post('/api/sites')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ id: 's1', name: 'Usine Sidi Bel Abbès', location: { lat: 35.2, lng: -0.6 }, type: 'Usine', managerId: '' })
      .expect(201);

    for (const u of [
      { id: 'u_global', name: 'Resp Global', email: 'global.p8@grupopuma-dz.com', role: 'Responsable Global', department: 'Achat', siteId: 's1', siteIds: ['s1'] },
      { id: 'u_local', name: 'Resp Local', email: 'local.p8@grupopuma-dz.com', role: 'Responsable Local', department: 'Achat', siteId: 's1', siteIds: ['s1'] },
      { id: 'u_collab', name: 'Collab Terrain', email: 'collab.p8@grupopuma-dz.com', role: 'Collaborateur', department: 'Maintenance', siteId: 's1', siteIds: ['s1'] }
    ]) {
      await request(app)
        .post('/api/users')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ ...u, password: USER_PASS })
        .expect(201);
    }

    globalToken = (await request(app).post('/api/login').send({ email: 'global.p8@grupopuma-dz.com', password: USER_PASS })).body.token;
    collabToken = (await request(app).post('/api/login').send({ email: 'collab.p8@grupopuma-dz.com', password: USER_PASS })).body.token;
  });

  afterEach(() => {
    sse?.closeAll();
    db?.close();
  });

  it('computes Algeria business-hours SLA skipping Friday/Saturday weekends and public holidays', () => {
    const opts = buildBusinessHoursOptions({
      businessHoursSlaEnabled: true,
      workingDays: [0, 1, 2, 3, 4], // Sun-Thu
      workdayStartHour: 8,
      workdayEndHour: 17, // 9h/day
      holidays: [{ id: 'h1', date: '2026-05-03', label: 'Férié Test' }] // Sunday
    });

    // Thursday 2026-04-30 at 15:00 + 4 business hours -> 2h Thu (15-17), skips Fri May 1, Sat May 2, Sun May 3 (holiday) -> Mon May 4 at 10:00
    const start = new Date(2026, 3, 30, 15, 0, 0);
    const due = addBusinessHours(start, 4, opts);
    expect(due.getFullYear()).toBe(2026);
    expect(due.getMonth()).toBe(4);
    expect(due.getDate()).toBe(4);
    expect(due.getHours()).toBe(10);

    const elapsed = computeBusinessElapsedMs(start.getTime(), due.getTime(), opts);
    expect(elapsed).toBe(4 * 3_600_000);
  });

  it('persists and allows Responsable Global to modify all dedicated Module B business configs while blocking Collaborateur', async () => {
    // 1. All 4 configs are seeded and readable
    for (const key of ['business_rules_config', 'supplier_governance_config', 'comex_config', 'budget_match_config']) {
      const getRes = await request(app)
        .get(`/api/settings/${key}`)
        .set('Authorization', `Bearer ${collabToken}`)
        .expect(200);
      expect(getRes.body.id).toBe(key);

      // Collaborateur cannot mutate business settings (403)
      await request(app)
        .put(`/api/settings/${key}`)
        .set('Authorization', `Bearer ${collabToken}`)
        .send(getRes.body)
        .expect(403);
    }

    // 2. Responsable Global can modify DoA & COMEX settings
    const biz = (await request(app).get('/api/settings/business_rules_config').set('Authorization', `Bearer ${globalToken}`)).body;
    const updatedBiz = await request(app)
      .put('/api/settings/business_rules_config')
      .set('Authorization', `Bearer ${globalToken}`)
      .send({ ...biz, threeQuotesMinCount: 4, threeQuotesThresholdDZD: 350000 })
      .expect(200);
    expect(updatedBiz.body.threeQuotesMinCount).toBe(4);

    const comex = (await request(app).get('/api/settings/comex_config').set('Authorization', `Bearer ${globalToken}`)).body;
    const updatedComex = await request(app)
      .put('/api/settings/comex_config')
      .set('Authorization', `Bearer ${globalToken}`)
      .send({ ...comex, defaultFreePortDays: 10, fxRatesToDZD: { EUR: 150, USD: 140 } })
      .expect(200);
    expect(updatedComex.body.defaultFreePortDays).toBe(10);
  });

  it('supports Suppliers KYC, Budgets, Framework Contracts, Delegations, and Need Requests CRUD with RBAC', async () => {
    // Supplier CRUD
    await request(app)
      .post('/api/suppliers')
      .set('Authorization', `Bearer ${globalToken}`)
      .send({
        id: 'sup_1',
        name: 'Cimenterie Atlas SARL',
        category: 'Matières premières',
        isForeign: false,
        status: 'Agréé',
        nif: '001234567890123',
        siteIds: ['s1'],
        kycDocs: [{ docType: 'CNAS', expiresAt: '2020-01-01', verified: true }]
      })
      .expect(201);

    const supList = await request(app).get('/api/suppliers').set('Authorization', `Bearer ${collabToken}`).expect(200);
    expect(supList.body).toHaveLength(1);

    // Budget CRUD
    await request(app)
      .post('/api/budgets')
      .set('Authorization', `Bearer ${globalToken}`)
      .send({
        id: 'bdg_1',
        siteId: 's1',
        department: 'Achat',
        fiscalYear: 2026,
        category: 'OPEX',
        allocatedAmountDZD: 2_000_000
      })
      .expect(201);

    // Framework Contract CRUD
    await request(app)
      .post('/api/framework_contracts')
      .set('Authorization', `Bearer ${globalToken}`)
      .send({
        id: 'ctr_1',
        reference: 'CC-2026-01',
        title: 'Sacs Kraft 25kg',
        supplierId: 'sup_1',
        siteIds: ['s1'],
        startDate: '2026-01-01',
        endDate: '2026-12-31',
        annualCeilingDZD: 5_000_000,
        status: 'Actif'
      })
      .expect(201);

    // Interim Delegation CRUD
    await request(app)
      .post('/api/delegations')
      .set('Authorization', `Bearer ${globalToken}`)
      .send({
        id: 'del_1',
        delegatorId: 'u_local',
        delegateId: 'u_global',
        startDate: '2020-01-01',
        endDate: '2099-12-31',
        scopes: ['ACHATS LOCAUX', 'COMEX', 'TRANSVERSAL'],
        reason: 'Congé annuel',
        isActive: true
      })
      .expect(201);

    // Need Request submitted by Collaborateur
    const nrRes = await request(app)
      .post('/api/need_requests')
      .set('Authorization', `Bearer ${collabToken}`)
      .send({
        title: 'Roulements broyeur Ligne 1',
        description: 'Usure critique palier',
        siteId: 's1',
        department: 'Maintenance',
        priority: 'Urgent',
        quantity: 4,
        unit: 'Pièce',
        estimatedAmountDZD: 180000
      })
      .expect(201);
    expect(nrRes.body.status).toBe('Soumise');
  });

  it('encrypts ERP connector API key, enforces Admin-only access, and blocks generic /api/settings leakage', async () => {
    // Non-admin blocked from /api/admin/config/erp
    await request(app).get('/api/admin/config/erp').set('Authorization', `Bearer ${globalToken}`).expect(403);

    // Generic /api/settings/erp_connector_config blocked even for Admin
    await request(app).get('/api/settings/erp_connector_config').set('Authorization', `Bearer ${adminToken}`).expect(403);

    // Admin saves ERP config with secret API key
    const saveRes = await request(app)
      .put('/api/admin/config/erp')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        enabled: true,
        provider: 'csv',
        baseUrl: 'https://odoo.grupopuma-dz.com',
        database: 'puma_prod',
        username: 'api-user',
        apiKey: 'SUPER_SECRET_ODOO_KEY_2026',
        syncPurchaseOrders: true,
        syncStockCheck: true,
        syncInvoices: true,
        autoPushOnBcStep: true,
        syncIntervalMinutes: 30
      })
      .expect(200);

    expect(saveRes.body.config.hasApiKey).toBe(true);
    expect(saveRes.body.config.apiKey).toBeUndefined();

    // Verify encrypted at rest in SQLite
    const rawRow = db.prepare(`SELECT data FROM settings WHERE id = 'erp_connector_config'`).get() as { data: string };
    expect(rawRow.data).not.toContain('SUPER_SECRET_ODOO_KEY_2026');
    expect(rawRow.data).toContain('enc:v1:');

    // Test connection (CSV mode succeeds)
    const testRes = await request(app)
      .post('/api/admin/config/erp/test')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({})
      .expect(200);
    expect(testRes.body.ok).toBe(true);
  });

  it('runs Smart Watcher escalation sweep redirecting overdue tasks to active Interim Delegate and queuing digests', async () => {
    const pastIso = new Date(Date.now() - 10 * 86_400_000).toISOString();

    // Create active delegation: u_local -> u_global
    await request(app)
      .post('/api/delegations')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        id: 'del_sweep',
        delegatorId: 'u_local',
        delegateId: 'u_global',
        startDate: '2020-01-01',
        endDate: '2099-12-31',
        scopes: ['COMEX', 'ACHATS LOCAUX'],
        reason: 'Mission usine',
        isActive: true
      })
      .expect(201);

    // Create an overdue COMEX task with demurrage overrun
    await request(app)
      .post('/api/tasks')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        id: 'obj_comex_overdue',
        title: 'Importation adjuvant critique Ligne 2',
        description: 'Dossier import retardé au port',
        siteId: 's1',
        department: 'COMEX',
        assigneeId: 'u_collab',
        managerId: 'u_local',
        priority: 'Urgent',
        status: 'En cours',
        type: 'Achat Stratégique',
        workflowTemplateId: 'wt_cmx_imp_07',
        startDate: pastIso,
        dueDate: pastIso,
        createdAt: pastIso,
        blocks: [
          {
            id: 'b1',
            title: 'LOGISTIQUE',
            type: 'Logistique',
            status: 'Active',
            order: 0,
            tasks: [
              {
                id: 'st1',
                title: 'Dédouanement D10',
                type: 'Logistique',
                status: 'En traitement',
                isValidationRequired: true,
                startDate: pastIso,
                dueDate: pastIso,
                slaHours: 12,
                microSteps: [],
                order: 0
              }
            ]
          }
        ],
        workflow: [],
        comexData: {
          portArrivalDate: pastIso.slice(0, 10),
          freePortDays: 5,
          bankClearanceStatus: 'D10 déposé'
        },
        customFields: {},
        comments: [],
        auditLog: [],
        attachments: [],
        dependencies: []
      })
      .expect(201);

    const summary = runBusinessAutomationSweep(db, sse, { forceDigest: true });
    expect(summary.checkedTasks).toBeGreaterThanOrEqual(1);
    expect(summary.escalatedTasks).toBeGreaterThanOrEqual(1);
    expect(summary.comexAlerts).toBeGreaterThanOrEqual(1);
    expect(summary.digestsQueued).toBeGreaterThanOrEqual(1);

    // Verify u_global (Interim Delegate of u_local) received the SLA escalation notification
    const globalNotifs = db.prepare(`SELECT data FROM notifications WHERE userId = 'u_global'`).all() as Array<{ data: string }>;
    const hasInterimEscalation = globalNotifs.some((r) => r.data.includes('Escalade SLA') && r.data.includes('intérim actif'));
    expect(hasInterimEscalation).toBe(true);
  });
});
