// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import crypto from 'crypto';
import type Database from 'better-sqlite3';
import { createDatabase, ensureLocalAdmin } from '../db.js';
import { createApp } from '../app.js';

const STRONG_SECRET = crypto.randomBytes(32).toString('hex');
const ADMIN_EMAIL = 'admin-p7@grupopuma-dz.com';
const ADMIN_PASS = 'AdminP7StrongPass!2026';
const USER_PASS = 'UserP7StrongPass!2026';

describe('Module 6 Split — Independent RBAC (Read/Create/Edit/Delete) & Audit Logging', () => {
  let db: Database.Database;
  let app: ReturnType<typeof createApp>['app'];
  let sse: ReturnType<typeof createApp>['sse'];
  let adminToken: string;
  let globalMgrToken: string;
  let localMgrToken: string;
  let collabToken: string;

  beforeEach(async () => {
    db = createDatabase(':memory:');
    ensureLocalAdmin(db, {
      email: ADMIN_EMAIL,
      initialPassword: ADMIN_PASS,
      bcryptRounds: 4
    });

    const created = createApp({ db, jwtSecret: STRONG_SECRET });
    app = created.app;
    sse = created.sse;

    adminToken = (await request(app).post('/api/login').send({ email: ADMIN_EMAIL, password: ADMIN_PASS })).body.token;

    await request(app)
      .post('/api/sites')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ id: 's1', name: 'Usine Oran', location: { lat: 35.7, lng: -0.6 }, type: 'Usine', managerId: '' })
      .expect(201);

    const seedUsers = [
      { id: 'u_global_p7', name: 'Resp Global', email: 'global.p7@grupopuma-dz.com', role: 'Responsable Global', department: 'Direction', siteId: 's1', siteIds: ['s1'] },
      { id: 'u_local_p7', name: 'Resp Local', email: 'local.p7@grupopuma-dz.com', role: 'Responsable Local', department: 'Achat', siteId: 's1', siteIds: ['s1'] },
      { id: 'u_collab_p7', name: 'Collab', email: 'collab.p7@grupopuma-dz.com', role: 'Collaborateur', department: 'Achat', siteId: 's1', siteIds: ['s1'] }
    ];

    for (const u of seedUsers) {
      await request(app)
        .post('/api/users')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ ...u, password: USER_PASS })
        .expect(201);
    }

    globalMgrToken = (await request(app).post('/api/login').send({ email: 'global.p7@grupopuma-dz.com', password: USER_PASS })).body.token;
    localMgrToken = (await request(app).post('/api/login').send({ email: 'local.p7@grupopuma-dz.com', password: USER_PASS })).body.token;
    collabToken = (await request(app).post('/api/login').send({ email: 'collab.p7@grupopuma-dz.com', password: USER_PASS })).body.token;
  });

  afterEach(() => {
    sse?.closeAll();
    db?.close();
  });

  it('isolates Module A (App Settings) from Module B (Workflow Settings) with granular Read/Create/Edit/Delete permissions', async () => {
    // 1. Responsable Global has Module B view/create/edit (NOT delete) and ZERO access to Module A (Admin)
    const globalMeRbac = await request(app)
      .get('/api/rbac/me')
      .set('Authorization', `Bearer ${globalMgrToken}`)
      .expect(200);

    expect(globalMeRbac.body.permissions['modules.admin']).toBe(false);
    expect(globalMeRbac.body.permissions['modules.workflow_settings']).toBe(true);
    expect(globalMeRbac.body.permissions['workflow_settings.view']).toBe(true);
    expect(globalMeRbac.body.permissions['workflow_settings.create']).toBe(true);
    expect(globalMeRbac.body.permissions['workflow_settings.edit']).toBe(true);
    expect(globalMeRbac.body.permissions['workflow_settings.delete']).toBe(false);

    // Module A endpoints remain strictly Admin-only for Responsable Global
    await request(app)
      .put('/api/settings/company_info')
      .set('Authorization', `Bearer ${globalMgrToken}`)
      .send({ name: 'Hacked', sector: 'X', logo: null })
      .expect(403);
    await request(app)
      .get('/api/admin/rbac')
      .set('Authorization', `Bearer ${globalMgrToken}`)
      .expect(403);

    // 2. Responsable Global CAN create & edit an operational unit, but CANNOT delete it (403)
    const unitPayload = {
      id: 'tc_custom_p7',
      title: 'Validation qualité laboratoire',
      category: 'Conformité',
      type: 'Contrôle',
      customType: 'Labo',
      defaultSlaHours: 12,
      requireNote: true,
      requirePhoto: false,
      defaultMicroSteps: ['Prélever échantillon', 'Signer PV conformité']
    };

    await request(app)
      .post('/api/task_configurations')
      .set('Authorization', `Bearer ${globalMgrToken}`)
      .send(unitPayload)
      .expect(201);

    await request(app)
      .put('/api/task_configurations/tc_custom_p7')
      .set('Authorization', `Bearer ${globalMgrToken}`)
      .send({ ...unitPayload, defaultSlaHours: 18 })
      .expect(200);

    await request(app)
      .delete('/api/task_configurations/tc_custom_p7')
      .set('Authorization', `Bearer ${globalMgrToken}`)
      .expect(403);

    // 3. Responsable Global CAN create & edit workflow template, but CANNOT delete it (403)
    const tplPayload = {
      id: 'wt_custom_p7',
      code: 'LOC-P7-01',
      scope: 'ACHATS LOCAUX',
      name: 'Flux Test P7',
      description: 'Modèle de test',
      type: 'Achat Standard',
      steps: [
        {
          id: 'st_p7_1',
          title: 'Analyse initiale',
          type: 'Analyse',
          isValidationRequired: false,
          slaHours: 12,
          order: 1,
          microSteps: ['Contrôle 1']
        }
      ],
      complexity: 'Simple',
      estimatedTotalSlaHours: 12,
      version: 1
    };

    await request(app)
      .post('/api/workflow_templates')
      .set('Authorization', `Bearer ${globalMgrToken}`)
      .send(tplPayload)
      .expect(201);

    await request(app)
      .put('/api/workflow_templates/wt_custom_p7')
      .set('Authorization', `Bearer ${globalMgrToken}`)
      .send({ ...tplPayload, name: 'Flux Test P7 Modifié', version: 2 })
      .expect(200);

    await request(app)
      .delete('/api/workflow_templates/wt_custom_p7')
      .set('Authorization', `Bearer ${globalMgrToken}`)
      .expect(403);

    // 4. Responsable Global CAN add/edit analysis_settings criteria, but CANNOT delete an existing criterion (403)
    const initialAnalysis = {
      defaultCriteria: [
        { id: 'c1', label: 'Prix Final', weight: 5, type: 'numeric', unit: 'DZD', betterDirection: 'lower' },
        { id: 'c2', label: 'Délai', weight: 4, type: 'numeric', unit: 'Jours', betterDirection: 'lower' }
      ],
      defaultCompareWindow: '30d',
      autoRecommendThreshold: 75
    };

    await request(app)
      .put('/api/settings/analysis_settings')
      .set('Authorization', `Bearer ${globalMgrToken}`)
      .send(initialAnalysis)
      .expect(200);

    // Deleting c2 requires workflow_settings.delete -> 403
    await request(app)
      .put('/api/settings/analysis_settings')
      .set('Authorization', `Bearer ${globalMgrToken}`)
      .send({
        ...initialAnalysis,
        defaultCriteria: [initialAnalysis.defaultCriteria[0]]
      })
      .expect(403);

    // 5. Responsable Local & Collaborateur are denied by default on all Module B writes
    await request(app)
      .post('/api/task_configurations')
      .set('Authorization', `Bearer ${localMgrToken}`)
      .send({ ...unitPayload, id: 'tc_denied_local' })
      .expect(403);

    await request(app)
      .post('/api/workflow_templates')
      .set('Authorization', `Bearer ${collabToken}`)
      .send({ ...tplPayload, id: 'wt_denied_collab' })
      .expect(403);

    // 6. Admin dynamically grants Responsable Local delete right via RBAC without granting modules.admin
    const rbacRes = await request(app)
      .get('/api/admin/rbac')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    await request(app)
      .put('/api/admin/rbac')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        permissions: {
          ...rbacRes.body.permissions,
          'Responsable Local': {
            ...rbacRes.body.permissions['Responsable Local'],
            'modules.workflow_settings': true,
            'workflow_settings.view': true,
            'workflow_settings.delete': true
          }
        },
        scopes: rbacRes.body.scopes
      })
      .expect(200);

    // Responsable Local can now delete the custom unit & workflow template, while still blocked from create/edit and Admin
    await request(app)
      .delete('/api/task_configurations/tc_custom_p7')
      .set('Authorization', `Bearer ${localMgrToken}`)
      .expect(204);

    await request(app)
      .delete('/api/workflow_templates/wt_custom_p7')
      .set('Authorization', `Bearer ${localMgrToken}`)
      .expect(204);

    await request(app)
      .post('/api/task_configurations')
      .set('Authorization', `Bearer ${localMgrToken}`)
      .send({ ...unitPayload, id: 'tc_still_denied_create' })
      .expect(403);

    await request(app)
      .get('/api/admin/audit-logs')
      .set('Authorization', `Bearer ${localMgrToken}`)
      .expect(403);

    // 7. Verify all Module B mutations & denials were recorded in security_audit_logs
    const auditRes = await request(app)
      .get('/api/admin/audit-logs?limit=100')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    const events = new Set((auditRes.body.logs as Array<{ eventType: string }>).map((l) => l.eventType));
    expect(events.has('OPERATIONAL_UNIT_CREATED')).toBe(true);
    expect(events.has('OPERATIONAL_UNIT_UPDATED')).toBe(true);
    expect(events.has('OPERATIONAL_UNIT_DELETED')).toBe(true);
    expect(events.has('WORKFLOW_CREATED')).toBe(true);
    expect(events.has('WORKFLOW_UPDATED')).toBe(true);
    expect(events.has('WORKFLOW_DELETED')).toBe(true);
    expect(events.has('ANALYSIS_SETTINGS_UPDATED')).toBe(true);
    expect(events.has('ACCESS_DENIED')).toBe(true);
  });

  it('logs warning severity with inUseTasksCount when updating a workflow template already used by tasks', async () => {
    const taskPayload = {
      id: 'task_using_tpl_p7',
      title: 'Dossier utilisant modèle COMEX',
      description: 'Dossier opérationnel complet utilisant le modèle COMEX pour contrôle d’audit.',
      siteId: 's1',
      department: 'COMEX',
      assigneeId: 'u_collab_p7',
      managerId: 'u_local_p7',
      priority: 'Haute',
      status: 'En cours',
      type: 'Achat Stratégique',
      healthStatus: 'Stable',
      riskScore: 10,
      riskLevel: 'Faible',
      complexityScore: 'Complexe',
      workflowTemplateId: 'wt_cmx_imp_07',
      startDate: new Date().toISOString(),
      dueDate: new Date(Date.now() + 86400_000 * 5).toISOString(),
      createdAt: new Date().toISOString(),
      blocks: [],
      workflow: [],
      customFields: {},
      comments: [],
      auditLog: [],
      attachments: [],
      dependencies: []
    };

    await request(app)
      .post('/api/tasks')
      .set('Authorization', `Bearer ${adminToken}`)
      .send(taskPayload)
      .expect(201);

    const templates = (await request(app).get('/api/workflow_templates').set('Authorization', `Bearer ${adminToken}`)).body;
    const cmx = templates.find((t: { id: string }) => t.id === 'wt_cmx_imp_07');
    expect(cmx).toBeDefined();

    await request(app)
      .put('/api/workflow_templates/wt_cmx_imp_07')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ ...cmx, version: (cmx.version || 1) + 1 })
      .expect(200);

    const audit = await request(app)
      .get('/api/admin/audit-logs?eventType=WORKFLOW_UPDATED')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    expect(audit.body.logs.length).toBeGreaterThanOrEqual(1);
    expect(audit.body.logs[0].severity).toBe('warning');
    expect(audit.body.logs[0].details.inUseTasksCount).toBe(1);
  });

  it('accepts modules.workflow_settings in allowedModules on user create/update and preserves mustChangePassword on SafeUser round-trip', async () => {
    const createRes = await request(app)
      .post('/api/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        id: 'u_wf_modules_p7',
        name: 'Pilote Workflows',
        email: 'pilote.wf.p7@grupopuma-dz.com',
        role: 'Responsable Global',
        department: 'Achat',
        siteId: 's1',
        siteIds: ['s1'],
        password: USER_PASS,
        allowedModules: [
          'modules.dashboard',
          'modules.kanban',
          'modules.tasks',
          'modules.calendar',
          'modules.analysis',
          'modules.workflow_settings'
        ]
      })
      .expect(201);

    expect(createRes.body.allowedModules).toContain('modules.workflow_settings');
    expect(createRes.body.mustChangePassword).toBe(true);

    // Round-trip update (as done when reactivating or editing a user from UsersSettings)
    const updateRes = await request(app)
      .put('/api/users/u_wf_modules_p7')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        ...createRes.body,
        mustChangePassword: false,
        isActive: true
      })
      .expect(200);

    expect(updateRes.body.allowedModules).toContain('modules.workflow_settings');
    expect(updateRes.body.mustChangePassword).toBe(true);
  });
});
