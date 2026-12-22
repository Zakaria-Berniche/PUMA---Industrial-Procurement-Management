// @vitest-environment node
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import type Database from 'better-sqlite3';
import { createApp } from '../app.js';
import { createDatabase, ensureLocalAdmin } from '../db.js';
import {
  buildSeedTaskConfigurations,
  buildSeedWorkflowTemplates,
  LEGACY_GENERIC_TEMPLATE_IDS,
  RAW_PROCUREMENT_TEMPLATES
} from '../workflowTemplatesSeed.js';

describe('Bibliothèque de 12 Modèles (Achats Locaux & COMEX) + Pause SLA Attente Tiers', () => {
  let db: Database.Database;
  let app: ReturnType<typeof createApp>['app'];
  let sse: ReturnType<typeof createApp>['sse'];
  let adminToken: string;

  beforeAll(async () => {
    db = createDatabase(':memory:');
    ensureLocalAdmin(db, {
      email: 'admin-p6@grupopuma-dz.com',
      initialPassword: 'AdminP6StrongPassword!2026',
      bcryptRounds: 4
    });

    const created = createApp({ db, jwtSecret: 'test-secret-key-p6-templates-lib-32chars!' });
    app = created.app;
    sse = created.sse;

    const loginRes = await request(app)
      .post('/api/login')
      .send({ email: 'admin-p6@grupopuma-dz.com', password: 'AdminP6StrongPassword!2026' });
    expect(loginRes.status).toBe(200);
    adminToken = loginRes.body.token;

    await request(app)
      .post('/api/sites')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        id: 's_comex',
        name: 'Siège / Port Alger',
        location: { lat: 36.75, lng: 3.05 },
        type: 'Usine',
        managerId: 'admin_local_001'
      })
      .expect(201);
  });

  afterAll(() => {
    try {
      sse?.closeAll();
      db?.close();
    } catch {
      // ignore cleanup error
    }
  });

  it('seeds exactly 12 Achats Locaux & COMEX templates with 57 operational units & checklists, replacing legacy generics', async () => {
    expect(RAW_PROCUREMENT_TEMPLATES).toHaveLength(12);
    expect(buildSeedWorkflowTemplates()).toHaveLength(12);
    expect(buildSeedTaskConfigurations()).toHaveLength(57);

    const res = await request(app)
      .get('/api/workflow_templates')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    const templates = res.body as Array<{
      id: string;
      code?: string;
      scope?: string;
      name: string;
      estimatedTotalSlaHours?: number;
      steps: Array<{
        title: string;
        category?: string;
        serviceRole?: string;
        slaHours?: number;
        microSteps?: string[];
      }>;
    }>;

    expect(templates).toHaveLength(12);
    for (const legacyId of LEGACY_GENERIC_TEMPLATE_IDS) {
      expect(templates.some((t) => t.id === legacyId)).toBe(false);
    }

    const byScope = {
      local: templates.filter((t) => t.scope === 'ACHATS LOCAUX'),
      comex: templates.filter((t) => t.scope === 'COMEX'),
      transversal: templates.filter((t) => t.scope === 'TRANSVERSAL')
    };
    expect(byScope.local).toHaveLength(6);
    expect(byScope.comex).toHaveLength(4);
    expect(byScope.transversal).toHaveLength(2);

    const totalUnits = templates.reduce((acc, t) => acc + t.steps.length, 0);
    expect(totalUnits).toBe(57);

    const cmxImport = templates.find((t) => t.code === 'CMX-IMP-07');
    expect(cmxImport).toBeDefined();
    expect(cmxImport?.estimatedTotalSlaHours).toBe(480);
    expect(cmxImport?.steps).toHaveLength(8);
    expect(cmxImport?.steps[2].title).toBe('Ouverture de Domiciliation Bancaire');
    expect(cmxImport?.steps[2].category).toBe('Finance');
    expect(cmxImport?.steps[2].serviceRole).toBe('COMEX / Banque');
    expect(cmxImport?.steps[2].microSteps?.length).toBe(3);

    // Also verify task_configurations contains all 57 enriched units with checklists
    const cfgRes = await request(app)
      .get('/api/task_configurations')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const configs = cfgRes.body as Array<{ id: string; defaultMicroSteps: string[] }>;
    const seededUnits = configs.filter((c) => c.id.startsWith('tc_tpl_'));
    expect(seededUnits).toHaveLength(57);
    expect(seededUnits.every((u) => u.defaultMicroSteps.length >= 2)).toBe(true);
  });

  it('supports En attente tiers (Banque/Douane/Fournisseur) SLA pause/resume while enforcing forward-only 409 lock', async () => {
    const startIso = '2026-12-21T08:00:00.000Z';
    const dueIso = '2026-12-24T08:00:00.000Z';

    const taskPayload = {
      id: 'task_comex_pause_01',
      title: 'Importation adjuvants Lot #42 (CMX-IMP-07)',
      description: 'Dossier import cloné depuis modèle COMEX',
      siteId: 's_comex',
      department: 'COMEX',
      assigneeId: 'admin_local_001',
      managerId: 'admin_local_001',
      priority: 'Haute',
      status: 'Nouveau',
      type: 'Achat Stratégique',
      healthStatus: 'Stable',
      riskScore: 0,
      riskLevel: 'Faible',
      complexityScore: 'Complexe',
      workflowTemplateId: 'wt_cmx_imp_07',
      startDate: startIso,
      dueDate: dueIso,
      createdAt: startIso,
      blocks: [
        {
          id: 'blk_dom',
          title: 'FINANCE',
          type: 'Administratif',
          status: 'Active',
          order: 0,
          tasks: [
            {
              id: 'stp_dom',
              title: 'Ouverture de Domiciliation Bancaire',
              category: 'Finance',
              serviceRole: 'COMEX / Banque',
              type: 'Administratif',
              customType: 'Domiciliation',
              status: 'Non démarré',
              isValidationRequired: true,
              slaHours: 72,
              startDate: startIso,
              dueDate: dueIso,
              microSteps: [
                { id: 'ms_1', title: 'Déposer le dossier à la banque', isCompleted: false }
              ],
              order: 0
            }
          ]
        }
      ],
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

    // 1. Move step to En attente tiers (Banque) with slaPausedAt -> allowed (rank 0 -> 1)
    const pausedTask = {
      ...taskPayload,
      status: 'En cours',
      blocks: [
        {
          ...taskPayload.blocks[0],
          tasks: [
            {
              ...taskPayload.blocks[0].tasks[0],
              status: 'En attente tiers',
              waitingThirdParty: 'Banque',
              slaPausedAt: '2026-12-21T10:00:00.000Z'
            }
          ]
        }
      ]
    };

    await request(app)
      .put('/api/tasks/task_comex_pause_01')
      .set('Authorization', `Bearer ${adminToken}`)
      .send(pausedTask)
      .expect(200);

    // 2. Trying to revert from En attente tiers -> Non démarré must be blocked with HTTP 409!
    const illegalRevert = {
      ...pausedTask,
      blocks: [
        {
          ...pausedTask.blocks[0],
          tasks: [
            {
              ...pausedTask.blocks[0].tasks[0],
              status: 'Non démarré'
            }
          ]
        }
      ]
    };

    const revertRes = await request(app)
      .put('/api/tasks/task_comex_pause_01')
      .set('Authorization', `Bearer ${adminToken}`)
      .send(illegalRevert);
    expect(revertRes.status).toBe(409);

    // 3. Resuming En attente tiers -> En traitement (rank 1 -> 1) with accumulated pause -> allowed!
    const resumedTask = {
      ...pausedTask,
      blocks: [
        {
          ...pausedTask.blocks[0],
          tasks: [
            {
              ...pausedTask.blocks[0].tasks[0],
              status: 'En traitement',
              waitingThirdParty: undefined,
              slaPausedAt: undefined,
              slaPausedTotalMs: 7_200_000,
              dueDate: '2026-12-24T10:00:00.000Z'
            }
          ]
        }
      ]
    };

    await request(app)
      .put('/api/tasks/task_comex_pause_01')
      .set('Authorization', `Bearer ${adminToken}`)
      .send(resumedTask)
      .expect(200);

    // 4. Advance to Fait (rank 2), then verify regressing back to En attente tiers (rank 1) is blocked (409)
    const doneStepTask = {
      ...resumedTask,
      blocks: [
        {
          ...resumedTask.blocks[0],
          tasks: [{ ...resumedTask.blocks[0].tasks[0], status: 'Fait' }]
        }
      ]
    };
    await request(app)
      .put('/api/tasks/task_comex_pause_01')
      .set('Authorization', `Bearer ${adminToken}`)
      .send(doneStepTask)
      .expect(200);

    const illegalPauseAfterFait = {
      ...doneStepTask,
      blocks: [
        {
          ...doneStepTask.blocks[0],
          tasks: [
            {
              ...doneStepTask.blocks[0].tasks[0],
              status: 'En attente tiers',
              waitingThirdParty: 'Douane'
            }
          ]
        }
      ]
    };
    const pauseAfterFaitRes = await request(app)
      .put('/api/tasks/task_comex_pause_01')
      .set('Authorization', `Bearer ${adminToken}`)
      .send(illegalPauseAfterFait);
    expect(pauseAfterFaitRes.status).toBe(409);
  });
});
