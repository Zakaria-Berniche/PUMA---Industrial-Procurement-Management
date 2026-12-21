// @vitest-environment node
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import type Database from 'better-sqlite3';
import { createApp } from '../app.js';
import { createDatabase, ensureLocalAdmin } from '../db.js';
import { validateObjectiveStatusTransition, validateStepStatusTransition } from '../workflowStateMachine.js';

describe('Tâche 5 — Verrouillage irréversible à sens unique (API + State Machine)', () => {
  let db: Database.Database;
  let app: ReturnType<typeof createApp>['app'];
  let sse: ReturnType<typeof createApp>['sse'];
  let adminToken: string;

  const baseTask = (id: string, status = 'Nouveau') => ({
    id,
    title: `Opération ${id}`,
    description: 'Test machine à états',
    siteId: 's_p5',
    department: 'Production',
    assigneeId: 'admin_local_001',
    managerId: 'admin_local_001',
    priority: 'Normale',
    status,
    type: 'Achat Standard',
    healthStatus: 'Stable',
    riskScore: 10,
    riskLevel: 'Faible',
    complexityScore: 'Simple',
    startDate: new Date().toISOString(),
    dueDate: new Date(Date.now() + 86400_000 * 5).toISOString(),
    createdAt: new Date().toISOString(),
    blocks: [
      {
        id: 'b_1',
        title: 'ANALYSE',
        type: 'Analyse',
        status: 'Active',
        order: 0,
        tasks: [
          {
            id: 'st_1',
            title: 'Qualifier le besoin',
            type: 'Analyse',
            status: 'Non démarré',
            isValidationRequired: false,
            microSteps: [],
            order: 0
          }
        ]
      }
    ],
    workflow: [
      {
        id: 'st_1',
        title: 'Qualifier le besoin',
        type: 'Analyse',
        status: 'Non démarré',
        isValidationRequired: false,
        microSteps: [],
        order: 0
      }
    ],
    customFields: {},
    comments: [],
    auditLog: [],
    attachments: [],
    dependencies: []
  });

  beforeAll(async () => {
    db = createDatabase(':memory:');
    ensureLocalAdmin(db, {
      email: 'admin-p5@grupopuma-dz.com',
      initialPassword: 'AdminP5StrongPassword!2026',
      bcryptRounds: 4
    });

    const created = createApp({ db, jwtSecret: 'test-secret-key-p5-forward-only-32chars!!' });
    app = created.app;
    sse = created.sse;

    const loginRes = await request(app)
      .post('/api/login')
      .send({ email: 'admin-p5@grupopuma-dz.com', password: 'AdminP5StrongPassword!2026' });
    expect(loginRes.status).toBe(200);
    adminToken = loginRes.body.token;

    await request(app)
      .post('/api/sites')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        id: 's_p5',
        name: 'Usine P5',
        location: { lat: 36.7, lng: 3.0 },
        type: 'Usine',
        managerId: 'admin_local_001'
      });
  });

  afterAll(() => {
    try {
      sse?.closeAll();
      db?.close();
    } catch {
      // ignore cleanup error
    }
  });

  it('validates forward-only state machine unit rules strictly', () => {
    expect(validateObjectiveStatusTransition('Nouveau', 'En cours').allowed).toBe(true);
    expect(validateObjectiveStatusTransition('En cours', 'En validation').allowed).toBe(true);
    expect(validateObjectiveStatusTransition('En validation', 'Terminé').allowed).toBe(true);

    // Forbidden regressions
    expect(validateObjectiveStatusTransition('En cours', 'Nouveau').allowed).toBe(false);
    expect(validateObjectiveStatusTransition('En validation', 'En cours').allowed).toBe(false);
    expect(validateObjectiveStatusTransition('En validation', 'Nouveau').allowed).toBe(false);
    expect(validateObjectiveStatusTransition('Terminé', 'En validation').allowed).toBe(false);
    expect(validateObjectiveStatusTransition('Terminé', 'En cours').allowed).toBe(false);
    expect(validateObjectiveStatusTransition('Annulé', 'En cours').allowed).toBe(false);

    // Step transitions
    expect(validateStepStatusTransition('Non démarré', 'En traitement').allowed).toBe(true);
    expect(validateStepStatusTransition('En traitement', 'Fait').allowed).toBe(true);
    expect(validateStepStatusTransition('Fait', 'Validé').allowed).toBe(true);
    expect(validateStepStatusTransition('En traitement', 'Non démarré').allowed).toBe(false);
    expect(validateStepStatusTransition('Fait', 'En traitement').allowed).toBe(false);
    expect(validateStepStatusTransition('Validé', 'Fait').allowed).toBe(false);
  });

  it('rejects HTTP 409 on PUT /api/tasks/:id when reverting a launched task or step backward', async () => {
    const task = baseTask('t_forward_only_1', 'Nouveau');
    const createRes = await request(app)
      .post('/api/tasks')
      .set('Authorization', `Bearer ${adminToken}`)
      .send(task);
    expect(createRes.status).toBe(201);

    // 1) Move Nouveau -> En cours (allowed)
    const launchRes = await request(app)
      .put('/api/tasks/t_forward_only_1')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ ...task, status: 'En cours' });
    expect(launchRes.status).toBe(200);
    expect(launchRes.body.status).toBe('En cours');

    // 2) Attempt En cours -> Nouveau (MUST BE REJECTED with 409)
    const revertToNew = await request(app)
      .put('/api/tasks/t_forward_only_1')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ ...task, status: 'Nouveau' });
    expect(revertToNew.status).toBe(409);
    expect(revertToNew.body.error).toMatch(/Action impossible/i);

    // 3) Advance En cours -> En validation (allowed) and step -> Fait (allowed)
    const inValTask = {
      ...task,
      status: 'En validation',
      blocks: [
        {
          ...task.blocks[0],
          tasks: [{ ...task.blocks[0].tasks[0], status: 'Fait' }]
        }
      ],
      workflow: [{ ...task.workflow[0], status: 'Fait' }]
    };
    const valRes = await request(app)
      .put('/api/tasks/t_forward_only_1')
      .set('Authorization', `Bearer ${adminToken}`)
      .send(inValTask);
    expect(valRes.status).toBe(200);

    // 4) Attempt En validation -> En cours (REJECTED 409)
    const revertFromVal = await request(app)
      .put('/api/tasks/t_forward_only_1')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ ...inValTask, status: 'En cours' });
    expect(revertFromVal.status).toBe(409);

    // 5) Attempt step regression Fait -> Non démarré while keeping objective status (REJECTED 409)
    const revertStep = await request(app)
      .put('/api/tasks/t_forward_only_1')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        ...inValTask,
        blocks: [{ ...inValTask.blocks[0], tasks: [{ ...inValTask.blocks[0].tasks[0], status: 'Non démarré' }] }],
        workflow: [{ ...inValTask.workflow[0], status: 'Non démarré' }]
      });
    expect(revertStep.status).toBe(409);

    // 6) Advance En validation -> Terminé (allowed), then block Terminé -> En validation (409)
    const finishRes = await request(app)
      .put('/api/tasks/t_forward_only_1')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ ...inValTask, status: 'Terminé' });
    expect(finishRes.status).toBe(200);

    const reopenRes = await request(app)
      .put('/api/tasks/t_forward_only_1')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ ...inValTask, status: 'En validation' });
    expect(reopenRes.status).toBe(409);
  });
});
