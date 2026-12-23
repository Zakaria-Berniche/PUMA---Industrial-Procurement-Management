// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import crypto from 'crypto';
import type Database from 'better-sqlite3';
import { createDatabase, ensureLocalAdmin } from '../db.js';
import { createApp } from '../app.js';
import { clampDayInMonth, computeNextOccurrenceDate } from '../recurrenceEngine.js';
import { processRecurringTasks, runBusinessAutomationSweep } from '../slaScheduler.js';

const STRONG_SECRET = crypto.randomBytes(32).toString('hex');
const ADMIN_EMAIL = 'admin-p11@grupopuma-dz.com';
const ADMIN_PASS = 'AdminP11StrongPass!2026';
const USER_PASS = 'UserP11StrongPass!2026';

describe('P11 — Operation Duplication & Automated Periodic Recurrence (e.g. 1st of month)', () => {
  let db: Database.Database;
  let app: ReturnType<typeof createApp>['app'];
  let sse: ReturnType<typeof createApp>['sse'];
  let adminToken: string;
  let site2Token: string;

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
      .send({ id: 's1', name: 'Usine Alger', location: { lat: 36.75, lng: 3.05 }, type: 'Usine', managerId: '' })
      .expect(201);

    await request(app)
      .post('/api/sites')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ id: 's2', name: 'Usine Oran', location: { lat: 35.69, lng: -0.63 }, type: 'Usine', managerId: '' })
      .expect(201);

    await request(app)
      .post('/api/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        id: 'u_site2',
        name: 'Resp Oran',
        email: 'oran.p11@grupopuma-dz.com',
        role: 'Responsable Local',
        department: 'Achat',
        siteId: 's2',
        siteIds: ['s2'],
        password: USER_PASS
      })
      .expect(201);

    site2Token = (await request(app).post('/api/login').send({ email: 'oran.p11@grupopuma-dz.com', password: USER_PASS })).body.token;
  });

  afterEach(() => {
    sse?.closeAll();
    db?.close();
  });

  const createCompletedSourceTask = async (id: string) => {
    const startIso = '2026-12-01T08:00:00.000Z';
    const dueIso = '2026-12-10T17:00:00.000Z';
    const res = await request(app)
      .post('/api/tasks')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        id,
        title: 'Entretien préventif compresseur',
        description: 'Vérification mensuelle des filtres, huile et pression ligne 1',
        siteId: 's1',
        department: 'Maintenance',
        assigneeId: 'admin_local_001',
        managerId: 'admin_local_001',
        priority: 'Haute',
        status: 'Terminé',
        type: 'Maintenance Préventive',
        healthStatus: 'Stable',
        riskScore: 0,
        riskLevel: 'Faible',
        complexityScore: 'Simple',
        totalSlaHours: 48,
        startDate: startIso,
        dueDate: dueIso,
        createdAt: startIso,
        completedAt: '2026-12-08T14:00:00.000Z',
        supplierName: 'CompAir Algérie',
        quoteNumber: 'DEV-2026-099',
        quoteAmount: 185000,
        currency: 'DZD',
        internalReference: 'MP-2026-12',
        tags: ['Préventif', 'Ligne 1'],
        customFields: { Equipement: 'CMP-01' },
        comments: [
          { id: 'c_old_1', taskId: id, userId: 'admin_local_001', content: 'Ancien commentaire', createdAt: startIso }
        ],
        attachments: [
          {
            id: 'att_old_1',
            name: 'ancien_rapport.pdf',
            url: '#',
            type: 'PDF',
            uploadedBy: 'Admin',
            uploadedAt: startIso,
            size: 1024
          }
        ],
        auditLog: [],
        dependencies: [],
        blocks: [
          {
            id: 'blk_orig_1',
            title: 'DEMANDE',
            type: 'Analyse',
            status: 'Completed',
            order: 0,
            completedAt: '2026-12-03T10:00:00.000Z',
            tasks: [
              {
                id: 'step_orig_1',
                title: 'Contrôle initial',
                type: 'Analyse',
                status: 'Validé',
                isValidationRequired: false,
                slaHours: 24,
                completedAt: '2026-12-03T10:00:00.000Z',
                stepData: { daNumber: 'DA-OLD-01', finalClosedAt: '2026-12-08T14:00:00.000Z' },
                microSteps: [{ id: 'ms_orig_1', title: 'Vérifier pression', isCompleted: true, completedBy: 'Admin' }],
                order: 0
              }
            ]
          },
          {
            id: 'blk_orig_2',
            title: 'CLÔTURE',
            type: 'Contrôle',
            status: 'Completed',
            order: 1,
            tasks: [
              {
                id: 'step_orig_2',
                title: 'Rapport final',
                type: 'Contrôle',
                status: 'Validé',
                isValidationRequired: true,
                slaHours: 24,
                microSteps: [{ id: 'ms_orig_2', title: 'Signer PV', isCompleted: true }],
                order: 0
              }
            ]
          }
        ],
        workflow: []
      })
      .expect(201);
    return res.body;
  };

  it('computes exact monthly 1st-of-month schedules and clamps day 31 on short months (Feb 28/29)', () => {
    expect(clampDayInMonth(2027, 1, 31)).toBe(28); // Feb 2027
    expect(clampDayInMonth(2028, 1, 31)).toBe(29); // Leap year Feb 2028

    // Dec 22, 2026 -> every 1st of month -> Jan 1, 2027
    const dec22 = Date.UTC(2026, 11, 22, 16, 0, 0);
    const jan1 = computeNextOccurrenceDate({ frequency: 'Mensuel', interval: 1, dayOfMonth: 1 }, dec22);
    expect(jan1.slice(0, 10)).toBe('2027-01-01');

    // Advance from Jan 1 -> Feb 1 -> Mar 1
    const feb1 = computeNextOccurrenceDate(
      { frequency: 'Mensuel', interval: 1, dayOfMonth: 1 },
      new Date(jan1).getTime(),
      { fromAnchorIso: jan1 }
    );
    expect(feb1.slice(0, 10)).toBe('2027-02-01');

    // Day 31: Jan 31 -> Feb 28 -> Mar 31 (never drifts to 28th in March!)
    const jan31 = '2027-01-31T06:00:00.000Z';
    const feb28 = computeNextOccurrenceDate(
      { frequency: 'Mensuel', interval: 1, dayOfMonth: 31 },
      new Date(jan31).getTime(),
      { fromAnchorIso: jan31 }
    );
    expect(feb28.slice(0, 10)).toBe('2027-02-28');

    const mar31 = computeNextOccurrenceDate(
      { frequency: 'Mensuel', interval: 1, dayOfMonth: 31 },
      new Date(feb28).getTime(),
      { fromAnchorIso: feb28 }
    );
    expect(mar31.slice(0, 10)).toBe('2027-03-31');
  });

  it('duplicates an operation cleanly with reset workflow/micro-steps/execution state while enforcing RBAC isolation', async () => {
    await createCompletedSourceTask('task_src_dup');

    // Site 2 user MUST NOT be able to duplicate Site 1 task (C10 isolation)
    await request(app)
      .post('/api/tasks/task_src_dup/duplicate')
      .set('Authorization', `Bearer ${site2Token}`)
      .send({})
      .expect(403);

    // Admin duplicates with clean reset
    const dupRes = await request(app)
      .post('/api/tasks/task_src_dup/duplicate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: 'Entretien préventif compresseur (Copie Janvier)',
        includeWorkflow: true,
        includeFinancials: true,
        includeTags: true,
        includeCustomFields: true
      })
      .expect(201);

    const dup = dupRes.body;
    expect(dup.id).not.toBe('task_src_dup');
    expect(dup.parentObjectiveId).toBe('task_src_dup');
    expect(dup.status).toBe('Nouveau');
    expect(dup.completedAt).toBeUndefined();
    expect(dup.quoteNumber).toBeUndefined();
    expect(dup.internalReference).toBeUndefined();
    expect(dup.recurrence).toBeUndefined();
    expect(dup.comments).toHaveLength(0);
    expect(dup.attachments).toHaveLength(0);

    // Preserved structural fields
    expect(dup.supplierName).toBe('CompAir Algérie');
    expect(dup.quoteAmount).toBe(185000);
    expect(dup.tags).toEqual(['Préventif', 'Ligne 1']);
    expect(dup.customFields).toEqual({ Equipement: 'CMP-01' });

    // Workflow blocks & steps completely reset with fresh IDs and unchecked microSteps
    expect(dup.blocks).toHaveLength(2);
    expect(dup.blocks[0].id).not.toBe('blk_orig_1');
    expect(dup.blocks[0].status).toBe('Active');
    expect(dup.blocks[1].status).toBe('Locked');
    expect(dup.blocks[0].tasks[0].id).not.toBe('step_orig_1');
    expect(dup.blocks[0].tasks[0].status).toBe('Non démarré');
    expect(dup.blocks[0].tasks[0].stepData).toBeUndefined();
    expect(dup.blocks[0].tasks[0].microSteps[0].isCompleted).toBe(false);
    expect(dup.auditLog[0].action).toBe('DUPLICATION');
  });

  it('configures monthly 1st-of-month automation, generates occurrences atomically on schedule, and honors maxOccurrences', async () => {
    await createCompletedSourceTask('task_src_auto');

    // Site 2 user cannot configure recurrence on Site 1 operation
    await request(app)
      .put('/api/tasks/task_src_auto/recurrence')
      .set('Authorization', `Bearer ${site2Token}`)
      .send({
        recurrence: {
          frequency: 'Mensuel',
          interval: 1,
          dayOfMonth: 1,
          nextGenerationDate: '2027-01-01T06:00:00.000Z',
          isActive: true
        }
      })
      .expect(403);

    // Admin enables "Chaque 1er du mois" with maxOccurrences = 2 (even on a Terminé task!)
    const cfgRes = await request(app)
      .put('/api/tasks/task_src_auto/recurrence')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        recurrence: {
          frequency: 'Mensuel',
          interval: 1,
          dayOfMonth: 1,
          nextGenerationDate: '2027-01-01T06:00:00.000Z',
          appendPeriodToTitle: true,
          durationDays: 10,
          maxOccurrences: 2,
          isActive: true
        }
      })
      .expect(200);

    expect(cfgRes.body.recurrence.isActive).toBe(true);
    expect(cfgRes.body.recurrence.dayOfMonth).toBe(1);

    // Before Jan 1, 2027 (Dec 31, 2026) -> nothing generated
    const beforeSweep = runBusinessAutomationSweep(db, sse, { nowMs: Date.UTC(2026, 11, 31, 23, 0, 0) });
    expect(beforeSweep.generatedRecurringTasks).toBe(0);

    // On Jan 1, 2027 at 07:00 UTC -> generates 1st occurrence ("— Janvier 2027") and advances to Feb 1, 2027
    const janSweep = runBusinessAutomationSweep(db, sse, { nowMs: Date.UTC(2027, 0, 1, 7, 0, 0) });
    expect(janSweep.generatedRecurringTasks).toBe(1);

    // Re-running sweep 15 min later is strictly idempotent (zero duplicate)
    const janRepeat = processRecurringTasks(db, sse, Date.UTC(2027, 0, 1, 7, 15, 0));
    expect(janRepeat).toBe(0);

    const tasksAfterJan = (
      await request(app).get('/api/tasks').set('Authorization', `Bearer ${adminToken}`).expect(200)
    ).body as Array<{ id: string; title: string; status: string; recurrenceSourceId?: string; recurrence?: { isActive: boolean; nextGenerationDate: string; generatedCount?: number } }>;

    const janOccurrence = tasksAfterJan.find((t) => t.recurrenceSourceId === 'task_src_auto');
    expect(janOccurrence).toBeDefined();
    expect(janOccurrence?.title).toContain('Janvier 2027');
    expect(janOccurrence?.status).toBe('Nouveau');
    // Crucial: generated occurrence NEVER copies active recurrence (no self-replication loop!)
    expect(janOccurrence?.recurrence).toBeUndefined();

    const parentAfterJan = tasksAfterJan.find((t) => t.id === 'task_src_auto');
    expect(parentAfterJan?.recurrence?.generatedCount).toBe(1);
    expect(parentAfterJan?.recurrence?.nextGenerationDate.slice(0, 10)).toBe('2027-02-01');
    expect(parentAfterJan?.recurrence?.isActive).toBe(true);

    // On Feb 1, 2027 -> generates 2nd occurrence ("— Février 2027") and auto-stops (maxOccurrences = 2 reached)
    const febSweep = processRecurringTasks(db, sse, Date.UTC(2027, 1, 1, 8, 0, 0));
    expect(febSweep).toBe(1);

    const parentAfterFeb = (
      await request(app).get('/api/tasks/task_src_auto').set('Authorization', `Bearer ${adminToken}`).expect(200)
    ).body;
    expect(parentAfterFeb.recurrence.generatedCount).toBe(2);
    expect(parentAfterFeb.recurrence.isActive).toBe(false);

    // On Mar 1, 2027 -> stays inactive, zero generation
    const marSweep = processRecurringTasks(db, sse, Date.UTC(2027, 2, 1, 8, 0, 0));
    expect(marSweep).toBe(0);
  });

  it('supports manual on-demand trigger (POST /api/tasks/:id/recurrence/trigger)', async () => {
    await createCompletedSourceTask('task_src_trig');

    await request(app)
      .put('/api/tasks/task_src_trig/recurrence')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        recurrence: {
          frequency: 'Mensuel',
          interval: 1,
          dayOfMonth: 1,
          nextGenerationDate: '2027-05-01T06:00:00.000Z',
          appendPeriodToTitle: true,
          isActive: true
        }
      })
      .expect(200);

    const trigRes = await request(app)
      .post('/api/tasks/task_src_trig/recurrence/trigger')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({})
      .expect(201);

    expect(trigRes.body.generatedTask.recurrenceSourceId).toBe('task_src_trig');
    expect(trigRes.body.generatedTask.status).toBe('Nouveau');
    expect(trigRes.body.parentTask.recurrence.generatedCount).toBe(1);
  });
});
