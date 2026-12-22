// @vitest-environment node
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import Database from 'better-sqlite3';
import { createApp } from '../app.js';
import { createDatabase, ensureLocalAdmin } from '../db.js';
import { MIGRATIONS, runMigrations } from '../migrations.js';
import { runBusinessAutomationSweep } from '../slaScheduler.js';
import { SSEBroker } from '../sse.js';
import { CANONICAL_UNIT_CATEGORIES, buildSeedTaskConfigurations, buildSeedWorkflowTemplates } from '../workflowTemplatesSeed.js';

describe('P9 — Normalisation Catalogue 9 Catégories, Migration v8, Schéma Formulaires Dynamiques A–I & Alertes RFQ/J-30', () => {
  let db: Database.Database;
  let app: ReturnType<typeof createApp>['app'];
  let sse: ReturnType<typeof createApp>['sse'];
  let adminToken: string;

  beforeAll(async () => {
    db = createDatabase(':memory:');
    ensureLocalAdmin(db, {
      email: 'admin-p9@grupopuma-dz.com',
      initialPassword: 'AdminP9StrongPassword!2026',
      bcryptRounds: 4
    });

    const created = createApp({ db, jwtSecret: 'test-secret-key-p9-dynamic-forms-32chars!' });
    app = created.app;
    sse = created.sse;

    const loginRes = await request(app)
      .post('/api/login')
      .send({ email: 'admin-p9@grupopuma-dz.com', password: 'AdminP9StrongPassword!2026' });
    expect(loginRes.status).toBe(200);
    adminToken = loginRes.body.token;

    // Supports new 'Siège' site type alongside Usine/Carrière/etc.
    await request(app)
      .post('/api/sites')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        id: 's_siege_sba',
        name: 'Siège Sidi Bel Abbès',
        location: { lat: 35.19, lng: -0.63 },
        type: 'Siège',
        managerId: 'admin_local_001'
      })
      .expect(201);
  });

  afterAll(() => {
    try {
      sse?.closeAll();
      db?.close();
    } catch {
      // ignore cleanup
    }
  });

  it('exposes exactly 57 active operational units across 9 canonical categories with corrected Finance/Analyse/Contrôle types & proof badges', async () => {
    const res = await request(app)
      .get('/api/task_configurations')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    const configs = res.body as Array<{
      id: string;
      title: string;
      category: string;
      type: string;
      requireNote?: boolean;
      requirePhoto?: boolean;
      defaultMicroSteps: string[];
      isArchived?: boolean;
    }>;

    expect(configs).toHaveLength(57);
    const uniqueCats = Array.from(new Set(configs.map((c) => c.category)));
    expect(uniqueCats.length).toBe(9);
    for (const cat of uniqueCats) {
      expect((CANONICAL_UNIT_CATEGORIES as readonly string[]).includes(cat)).toBe(true);
    }
    expect(configs.every((c) => c.defaultMicroSteps.length >= 2 && !c.isArchived)).toBe(true);

    // Section 1.B — Corrected type_metier
    const byTitle = (t: string) => configs.find((c) => c.title === t);
    expect(byTitle('Analyse Comparative & Négociation')?.type).toBe('Négociation');
    expect(byTitle('Dépouillement Technique & Financier')?.type).toBe('Analyse');
    expect(byTitle('Évaluation Technique & Qualité')?.type).toBe('Contrôle');

    const financeTitles = [
      'Contrôle Facture (3-Way Match) & Paiement',
      'Validation Facture & Retenue de Garantie',
      'Régularisation Administrative & Clôture',
      'Justification & Clôture Caisse',
      'Ouverture de Domiciliation Bancaire',
      'Mise en Place Moyen de Paiement (LC / RemDoc)',
      'Domiciliation / Transfert & Enlèvement Express',
      'Transmission Documents & Suivi Encaissement'
    ];
    for (const title of financeTitles) {
      expect(byTitle(title)?.type).toBe('Finance');
    }

    // Section 1.C — Harmonized proof badges (Note / Photo)
    expect(byTitle('Dédouanement & Enlèvement Portuaire (D10)')?.requireNote).toBe(true);
    expect(byTitle('Dédouanement Aéroportuaire & Livraison Usine')?.requireNote).toBe(true);
    expect(byTitle('Contrôle Facture (3-Way Match) & Paiement')?.requireNote).toBe(true);
    expect(byTitle('Mise en Place Moyen de Paiement (LC / RemDoc)')?.requireNote).toBe(true);
    expect(byTitle('Ouverture de Domiciliation Bancaire')?.requireNote).toBe(true);
    expect(byTitle('Installation, Recette & Mise en Service')?.requirePhoto).toBe(true);

    // Templates also mirror corrected types and proof badges
    const seededTemplates = buildSeedWorkflowTemplates();
    const cmxImp = seededTemplates.find((t) => t.code === 'CMX-IMP-07');
    expect(cmxImp?.steps.find((s) => s.title === 'Ouverture de Domiciliation Bancaire')?.type).toBe('Finance');
    expect(cmxImp?.steps.find((s) => s.title === 'Ouverture de Domiciliation Bancaire')?.requireNote).toBe(true);
    expect(buildSeedTaskConfigurations()).toHaveLength(57);
  });

  it('Migration v8 archives legacy 0-micro-step units and migrates uppercase categories without deleting active tasks', () => {
    const legacyDb = new Database(':memory:');
    // Run migrations v1..v7 only
    runMigrations(legacyDb, { migrations: MIGRATIONS.filter((m) => m.version <= 7) });

    // Seed legacy uppercase 0-micro-step units + an active task with legacy uppercase category
    const insertTc = legacyDb.prepare(`INSERT INTO task_configurations (id, data) VALUES (?, ?)`);
    insertTc.run(
      'tc_1_1',
      JSON.stringify({
        id: 'tc_1_1',
        category: 'ANALYSE BESOIN',
        title: 'Vérifier demande interne',
        type: 'Analyse',
        defaultSlaHours: 8,
        defaultMicroSteps: []
      })
    );
    insertTc.run(
      'tc_2_1',
      JSON.stringify({
        id: 'tc_2_1',
        category: 'CONSULTATION FOURNISSEURS',
        title: 'Rechercher fournisseurs disponibles',
        type: 'Consultation',
        defaultSlaHours: 24,
        defaultMicroSteps: []
      })
    );
    insertTc.run(
      'tc_tpl_loc_std_01_7',
      JSON.stringify({
        id: 'tc_tpl_loc_std_01_7',
        category: 'Finance',
        title: 'Contrôle Facture (3-Way Match) & Paiement',
        type: 'Administratif',
        defaultSlaHours: 48,
        requireNote: false,
        requirePhoto: false,
        defaultMicroSteps: ['Step 1', 'Step 2']
      })
    );

    const activeTask = {
      id: 'task_prod_legacy_1',
      title: 'Tâche active en production',
      siteId: 's1',
      department: 'Achat',
      assigneeId: 'u1',
      status: 'En cours',
      blocks: [
        {
          id: 'blk_1',
          title: 'ANALYSE BESOIN',
          type: 'Analyse',
          status: 'Active',
          order: 0,
          tasks: [
            {
              id: 'st_legacy_1',
              title: 'Vérifier demande interne',
              category: 'ANALYSE BESOIN',
              type: 'Analyse',
              status: 'En traitement',
              isValidationRequired: false,
              microSteps: [],
              order: 0
            }
          ]
        }
      ],
      workflow: []
    };
    legacyDb
      .prepare(
        `INSERT INTO tasks (id, title, siteId, department, assigneeId, priority, status, type, healthStatus, riskLevel, startDate, dueDate, createdAt, data)
         VALUES (?, ?, ?, ?, ?, 'Normale', 'En cours', 'Achat Standard', 'Stable', 'Faible', '', '', '', ?)`
      )
      .run(activeTask.id, activeTask.title, activeTask.siteId, activeTask.department, activeTask.assigneeId, JSON.stringify(activeTask));

    // Apply Migration v8
    const result = runMigrations(legacyDb);
    expect(result.applied.some((m) => m.version === 8)).toBe(true);

    // Legacy 0-micro-step units are archived (NOT deleted) and normalized to canonical categories
    const tc1 = JSON.parse(
      (legacyDb.prepare(`SELECT data FROM task_configurations WHERE id = 'tc_1_1'`).get() as { data: string }).data
    );
    expect(tc1.isArchived).toBe(true);
    expect(tc1.legacy).toBe(true);
    expect(tc1.category).toBe('Demande');

    const tc2 = JSON.parse(
      (legacyDb.prepare(`SELECT data FROM task_configurations WHERE id = 'tc_2_1'`).get() as { data: string }).data
    );
    expect(tc2.isArchived).toBe(true);
    expect(tc2.category).toBe('Sourcing');

    // Enriched Finance unit updated to type 'Finance' + requireNote: true
    const tcFin = JSON.parse(
      (legacyDb.prepare(`SELECT data FROM task_configurations WHERE id = 'tc_tpl_loc_std_01_7'`).get() as { data: string }).data
    );
    expect(tcFin.type).toBe('Finance');
    expect(tcFin.requireNote).toBe(true);
    expect(tcFin.isArchived).toBe(false);

    // Active production task is preserved intact with category migrated to 'Demande'
    const taskRow = legacyDb.prepare(`SELECT data FROM tasks WHERE id = 'task_prod_legacy_1'`).get() as
      | { data: string }
      | undefined;
    expect(taskRow).toBeDefined();
    const migratedTask = JSON.parse(taskRow!.data);
    expect(migratedTask.blocks[0].tasks[0].category).toBe('Demande');

    legacyDb.close();
  });

  it('persists full dynamic stepData (Categories A–I), observers, delegate, FCA/CIP incoterms and triggers RFQ J-1 & J-30 alerts', async () => {
    const nowMs = new Date('2026-12-22T10:00:00.000Z').getTime();
    const tomorrowIso = '2026-12-23';
    const expiryIn15Days = '2027-01-06';

    const payload = {
      id: 'task_p9_full_spec',
      title: 'Importation adjuvants COMEX complet',
      description: 'Test persistance complète Catégories A à I',
      siteId: 's_siege_sba',
      department: 'COMEX',
      assigneeId: 'admin_local_001',
      managerId: 'admin_local_001',
      validatorId: 'admin_local_001',
      delegateId: 'admin_local_001',
      observerIds: ['admin_local_001'],
      templateCode: 'CMX-IMP-07',
      workflowTemplateId: 'wt_cmx_imp_07',
      priority: 'Haute',
      status: 'En cours',
      type: 'Achat Stratégique',
      healthStatus: 'Stable',
      riskScore: 0,
      riskLevel: 'Faible',
      complexityScore: 'Complexe',
      startDate: '2026-12-22T08:00:00.000Z',
      dueDate: '2027-01-20T08:00:00.000Z',
      createdAt: '2026-12-22T08:00:00.000Z',
      comexData: {
        incoterm: 'CIP',
        hsCode: '38244000'
      },
      blocks: [
        {
          id: 'blk_sourcing',
          title: 'SOURCING',
          type: 'Consultation',
          status: 'Active',
          order: 0,
          tasks: [
            {
              id: 'stp_src_1',
              templateCode: 'CMX-IMP-07',
              title: 'Consultation internationale',
              category: 'Sourcing',
              type: 'Consultation',
              status: 'En traitement',
              isValidationRequired: false,
              microSteps: [],
              stepData: {
                consultationType: 'Consultation restreinte (3 devis)',
                rfqSentDate: '2026-12-20',
                offerDeadlineDate: tomorrowIso,
                consultedSuppliers: [
                  { id: 'cs1', name: 'BASF GmbH', contact: 'sales@basf.de', status: 'A répondu' }
                ],
                offersReceivedCount: 1
              },
              order: 0
            }
          ]
        },
        {
          id: 'blk_conf',
          title: 'CONFORMITÉ',
          type: 'Contrôle',
          status: 'Locked',
          order: 1,
          tasks: [
            {
              id: 'stp_conf_1',
              templateCode: 'CMX-IMP-07',
              title: 'Conformité Réglementaire & Pré-autorisation',
              category: 'Conformité',
              type: 'Contrôle',
              status: 'Non démarré',
              isValidationRequired: true,
              requireNote: true,
              microSteps: [],
              stepData: {
                hsCode: '38244000',
                incoterm: 'FCA',
                goodsOriginCountry: 'Allemagne',
                preAuthRequired: true,
                preAuthAuthority: 'Algex',
                licenseNumber: 'ALG-2026-991',
                legalExpiryDate: expiryIn15Days
              },
              order: 0
            }
          ]
        }
      ],
      workflow: [],
      customFields: {},
      comments: [],
      auditLog: [],
      attachments: [
        {
          id: 'att_p9_1',
          name: 'DA-001_SOURCING_RFQ_20261222_rfq.pdf',
          originalName: 'rfq.pdf',
          url: '#',
          type: 'PDF',
          uploadedBy: 'Admin',
          uploadedAt: '2026-12-22T09:00:00.000Z',
          size: 12000,
          stepId: 'stp_src_1',
          docType: 'RFQ'
        }
      ],
      dependencies: []
    };

    const createRes = await request(app)
      .post('/api/tasks')
      .set('Authorization', `Bearer ${adminToken}`)
      .send(payload);
    expect(createRes.status).toBe(201);
    expect(createRes.body.templateCode).toBe('CMX-IMP-07');
    expect(createRes.body.comexData.incoterm).toBe('CIP');
    expect(createRes.body.blocks[1].tasks[0].stepData.incoterm).toBe('FCA');

    // Run scheduler sweep: expects RFQ J-1 reminder + Conformité J-30 expiry alert
    const localSse = new SSEBroker();
    const sweep = runBusinessAutomationSweep(db, localSse, { nowMs });
    expect(sweep.rfqReminderAlerts).toBeGreaterThanOrEqual(1);
    expect(sweep.comexAlerts).toBeGreaterThanOrEqual(1);
    localSse.closeAll();
  });
});
