// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import crypto from 'crypto';
import request from 'supertest';
import Database from 'better-sqlite3';
import { createDatabase, ensureLocalAdmin } from '../db.js';
import { createApp } from '../app.js';
import { runMigrations } from '../migrations.js';
import {
  DEFAULT_INPUT_GOVERNANCE,
  findSimilarOperations,
  normalizeDescription,
  normalizeForSearch,
  normalizeOperationTitle,
  validateOperationDescription,
  validateOperationTitle
} from '../textNormalization.js';

const STRONG_SECRET = crypto.randomBytes(32).toString('hex');
const ADMIN_EMAIL = 'admin-p7@grupopuma-dz.com';
const ADMIN_PASS = 'AdminP7Strong!2026';
const USER_PASS = 'UserP7Strong!2026';

function buildTaskPayload(overrides: Record<string, unknown> = {}) {
  return {
    id: `task_p7_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    title: 'maintenance préventive ligne 2.',
    description: "vérifier l'API et le SLA! \nobjectif: remplacer la pompe (ex. modèle grundfos).",
    siteId: 's1',
    department: 'Maintenance',
    assigneeId: 'u_s1',
    managerId: 'admin_local_001',
    priority: 'Haute',
    status: 'Nouveau',
    type: 'Maintenance Préventive',
    healthStatus: 'Stable',
    riskScore: 0,
    riskLevel: 'Faible',
    complexityScore: 'Simple',
    startDate: new Date().toISOString(),
    dueDate: new Date(Date.now() + 86_400_000 * 3).toISOString(),
    createdAt: new Date().toISOString(),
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

describe('P7 — Normalisation & Gouvernance des Saisies (Moteur + API + SQLite Search Index)', () => {
  describe('1. Unit tests — Règles de formatage, anti-scream, ponctuation FR, recherche & doublons', () => {
    it('normalizes operation titles (capitalization, spaces, trailing period, special chars & emojis)', () => {
      const basic = normalizeOperationTitle('   maintenance   préventive   ligne 2.   ');
      expect(basic.value).toBe('Maintenance préventive ligne 2');
      expect(basic.adjustments).toContain('trimmed_spaces');
      expect(basic.adjustments).toContain('stripped_trailing_period');
      expect(basic.adjustments).toContain('capitalized');

      const accented = normalizeOperationTitle('équipement réseau — site nord.');
      expect(accented.value).toBe('Équipement réseau — site nord');

      const dirty = normalizeOperationTitle('achat *urgent* #42 @equipe 🚀\nligne 2 (CMX-IMP-07)...');
      expect(dirty.value).toBe('Achat urgent 42 equipe ligne 2 (CMX-IMP-07)');
      expect(dirty.specialCharsRemoved).toBe(true);
      expect(dirty.notice).toBe('Caractères non autorisés nettoyés');

      // Preserves intentional mid-sentence acronyms & business codes
      const withCodes = normalizeOperationTitle("migration API & VPN vers PDF N° 12/2026");
      expect(withCodes.value).toBe('Migration API VPN vers PDF N° 12/2026');

      // Supports optional Title Case mode
      const titleCase = normalizeOperationTitle('maintenance préventive de la ligne 2', {
        titleCaseMode: 'title'
      });
      expect(titleCase.value).toBe('Maintenance Préventive de la Ligne 2');
    });

    it('enforces Anti-Scream Case (> 80% uppercase outside short acronyms) with notice', () => {
      const screamed = normalizeOperationTitle('MAINTENANCE PRÉVENTIVE LIGNE 2');
      expect(screamed.value).toBe('Maintenance préventive ligne 2');
      expect(screamed.antiScreamTriggered).toBe(true);
      expect(screamed.notice).toBe('Casse ajustée automatiquement');

      // Restores standard industrial/IT acronyms inside screamed text
      const screamedAcronyms = normalizeOperationTitle('VALIDATION COMEX POUR API ET PDF N° 42');
      expect(screamedAcronyms.value).toBe('Validation COMEX pour API et PDF N° 42');
      expect(screamedAcronyms.antiScreamTriggered).toBe(true);

      // Short acronyms & technical codes are NOT lowercased
      expect(normalizeOperationTitle('COMEX').value).toBe('COMEX');
      expect(normalizeOperationTitle('CMX-IMP-07').value).toBe('CMX-IMP-07');
    });

    it('normalizes descriptions (sentence case, newlines, acronyms, French nbsp, URLs & times safe)', () => {
      const res = normalizeDescription(
        "  vérifier l'API, le SLA et le VPN à 14:30! voir https://puma.dz:8080/api?k=1 (ex. modèle grundfos).\ncontrôle du PDF N° 42; validation requise?  "
      );
      expect(res.value).toBe(
        "Vérifier l'API, le SLA et le VPN à 14:30\u00A0! Voir https://puma.dz:8080/api?k=1 (ex. modèle grundfos).\nContrôle du PDF N° 42\u00A0; validation requise\u00A0?"
      );
      expect(res.antiScreamTriggered).toBe(false);
    });

    it('validates configurable min/max bounds on title and description', () => {
      expect(validateOperationTitle('test').valid).toBe(false); // 4 < 5
      expect(validateOperationTitle('bug').valid).toBe(false); // 3 < 5
      expect(validateOperationTitle('Achat valide').valid).toBe(true);
      expect(validateOperationTitle('A'.repeat(121)).valid).toBe(false); // > 120

      expect(validateOperationDescription('Court').valid).toBe(false); // 5 < 10
      expect(validateOperationDescription('Description suffisamment détaillée').valid).toBe(true);
      expect(validateOperationDescription('A'.repeat(3001)).valid).toBe(false); // > 3000
    });

    it('produces accentless lowercase search index and detects fuzzy duplicates non-blockingly', () => {
      expect(normalizeForSearch('Opération réseau — Cœur usine (N°2)')).toBe('operation reseau coeur usine n 2');
      expect(normalizeForSearch('Opération réseau')).toContain(normalizeForSearch('operation reseau'));

      const matches = findSimilarOperations('Maintenance preventive ligne 2', [
        { id: 'op-1', title: 'Maintenance préventive ligne 2', status: 'En cours' },
        { id: 'op-2', title: 'Achat fournitures bureau Alger', status: 'Nouveau' },
        { id: 'op-3', title: 'Maintenance préventive ligne 2 — Oran', status: 'En validation' }
      ]);
      expect(matches.length).toBe(2);
      expect(matches[0].id).toBe('op-1');
      expect(matches[0].similarity).toBe(100);
      expect(matches[1].id).toBe('op-3');
      expect(matches[1].similarity).toBeGreaterThanOrEqual(DEFAULT_INPUT_GOVERNANCE.duplicateSimilarityThresholdPct);
    });
  });

  describe('2. Integration tests — Express API, SQLite Migration v6, RBAC duplicate check & Admin config', () => {
    let db: Database.Database;
    let app: ReturnType<typeof createApp>['app'];
    let sse: ReturnType<typeof createApp>['sse'];
    let adminToken: string;
    let userS1Token: string;
    let userS2Token: string;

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
        .send({ id: 's1', name: 'usine oran.', location: { lat: 35.69, lng: -0.63 }, type: 'Usine', managerId: '' })
        .expect(201);

      await request(app)
        .post('/api/sites')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ id: 's2', name: 'usine alger', location: { lat: 36.75, lng: 3.05 }, type: 'Usine', managerId: '' })
        .expect(201);

      await request(app)
        .post('/api/users')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          id: 'u_s1',
          name: 'Resp S1',
          email: 's1@grupopuma-dz.com',
          role: 'Responsable Local',
          department: 'Maintenance',
          siteId: 's1',
          siteIds: ['s1'],
          password: USER_PASS
        })
        .expect(201);

      await request(app)
        .post('/api/users')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          id: 'u_s2',
          name: 'Resp S2',
          email: 's2@grupopuma-dz.com',
          role: 'Responsable Local',
          department: 'Maintenance',
          siteId: 's2',
          siteIds: ['s2'],
          password: USER_PASS
        })
        .expect(201);

      userS1Token = (await request(app).post('/api/login').send({ email: 's1@grupopuma-dz.com', password: USER_PASS })).body.token;
      userS2Token = (await request(app).post('/api/login').send({ email: 's2@grupopuma-dz.com', password: USER_PASS })).body.token;
    });

    afterEach(() => {
      sse?.closeAll();
      db?.close();
    });

    it('normalizes on POST /api/tasks, populates SQLite searchTitle/searchText, and serves accentless ?q= search', async () => {
      const createRes = await request(app)
        .post('/api/tasks')
        .set('Authorization', `Bearer ${adminToken}`)
        .send(
          buildTaskPayload({
            id: 't_norm_1',
            title: '   OPÉRATION *RÉSEAU* 🚀 #12.  ',
            description: "vérifier l'API et le VPN! \nobjectif: sécuriser le flux."
          })
        )
        .expect(201);

      expect(createRes.body.title).toBe('Opération réseau 12');
      expect(createRes.body.description).toBe("Vérifier l'API et le VPN\u00A0!\nObjectif\u00A0: sécuriser le flux.");

      // Verify SQLite normalized search index columns
      const dbRow = db.prepare(`SELECT title, searchTitle, searchText FROM tasks WHERE id = 't_norm_1'`).get() as {
        title: string;
        searchTitle: string;
        searchText: string;
      };
      expect(dbRow.title).toBe('Opération réseau 12');
      expect(dbRow.searchTitle).toBe('operation reseau 12');
      expect(dbRow.searchText).toContain('operation reseau 12');

      // Accentless query on GET /api/tasks?q= returns the operation immediately
      const searchRes = await request(app)
        .get('/api/tasks?q=operation%20reseau')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);
      expect(searchRes.body).toHaveLength(1);
      expect(searchRes.body[0].id).toBe('t_norm_1');
    });

    it('rejects too-short or oversized title/description on POST and changed PUT with HTTP 400', async () => {
      const shortTitle = await request(app)
        .post('/api/tasks')
        .set('Authorization', `Bearer ${adminToken}`)
        .send(buildTaskPayload({ title: 'bug' }));
      expect(shortTitle.status).toBe(400);
      expect(shortTitle.body.error).toMatch(/au moins 5 caractères/i);

      const longTitle = await request(app)
        .post('/api/tasks')
        .set('Authorization', `Bearer ${adminToken}`)
        .send(buildTaskPayload({ title: 'Maintenance ' + 'x'.repeat(120) }));
      expect(longTitle.status).toBe(400);
      expect(longTitle.body.error).toMatch(/120 caractères/i);

      const shortDesc = await request(app)
        .post('/api/tasks')
        .set('Authorization', `Bearer ${adminToken}`)
        .send(buildTaskPayload({ description: 'trop court' === 'trop court' ? 'court' : '' }));
      expect(shortDesc.status).toBe(400);
      expect(shortDesc.body.error).toMatch(/au moins 10 caractères/i);

      // Create valid task then verify PUT with invalid modified title is rejected
      const validTask = buildTaskPayload({ id: 't_put_check' });
      const created = await request(app)
        .post('/api/tasks')
        .set('Authorization', `Bearer ${adminToken}`)
        .send(validTask)
        .expect(201);

      const invalidPut = await request(app)
        .put('/api/tasks/t_put_check')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ ...created.body, title: 'test' });
      expect(invalidPut.status).toBe(400);
      expect(invalidPut.body.error).toMatch(/au moins 5 caractères/i);
    });

    it('detects duplicates via GET /api/tasks/duplicates while enforcing strict RBAC site isolation', async () => {
      await request(app)
        .post('/api/tasks')
        .set('Authorization', `Bearer ${userS1Token}`)
        .send(buildTaskPayload({ id: 't_dup_s1', siteId: 's1', title: 'Maintenance préventive compresseur ligne 2' }))
        .expect(201);

      // User on S1 sees the duplicate warning
      const dupS1 = await request(app)
        .get('/api/tasks/duplicates?title=Maintenance%20preventive%20compresseur%20ligne%202')
        .set('Authorization', `Bearer ${userS1Token}`)
        .expect(200);
      expect(dupS1.body.matches).toHaveLength(1);
      expect(dupS1.body.matches[0].id).toBe('t_dup_s1');
      expect(dupS1.body.matches[0].similarity).toBe(100);

      // User on S2 MUST NOT see S1's operation in duplicate suggestions (C10 isolation)
      const dupS2 = await request(app)
        .get('/api/tasks/duplicates?title=Maintenance%20preventive%20compresseur%20ligne%202')
        .set('Authorization', `Bearer ${userS2Token}`)
        .expect(200);
      expect(dupS2.body.matches).toHaveLength(0);
    });

    it('allows Admin to configure input_governance (blocks non-Admin 403) and applies new bounds immediately', async () => {
      // Non-admin read allowed (for frontend onBlur sync), write strictly 403
      await request(app)
        .get('/api/settings/input_governance')
        .set('Authorization', `Bearer ${userS1Token}`)
        .expect(200);

      await request(app)
        .put('/api/settings/input_governance')
        .set('Authorization', `Bearer ${userS1Token}`)
        .send({ ...DEFAULT_INPUT_GOVERNANCE, titleMinLength: 8 })
        .expect(403);

      // Admin updates min title length to 8
      const updateRes = await request(app)
        .put('/api/settings/input_governance')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ ...DEFAULT_INPUT_GOVERNANCE, titleMinLength: 8 })
        .expect(200);
      expect(updateRes.body.titleMinLength).toBe(8);

      // Audit log records INPUT_GOVERNANCE_UPDATED
      const auditRow = db
        .prepare(`SELECT eventType, severity FROM security_audit_logs WHERE eventType = 'INPUT_GOVERNANCE_UPDATED'`)
        .get() as { eventType: string; severity: string } | undefined;
      expect(auditRow).toEqual({ eventType: 'INPUT_GOVERNANCE_UPDATED', severity: 'warning' });

      // Now a 6-char title is rejected because Admin raised titleMinLength to 8
      const rejected = await request(app)
        .post('/api/tasks')
        .set('Authorization', `Bearer ${adminToken}`)
        .send(buildTaskPayload({ title: 'Sixcar' }));
      expect(rejected.status).toBe(400);
      expect(rejected.body.error).toMatch(/au moins 8 caractères/i);
    });

    it('backfills searchTitle and searchText on legacy tasks via Migration v6', () => {
      const legacyDb = new Database(':memory:');
      try {
        legacyDb.exec(`
          CREATE TABLE tasks (
            id TEXT PRIMARY KEY,
            title TEXT,
            siteId TEXT NOT NULL,
            department TEXT,
            assigneeId TEXT NOT NULL,
            priority TEXT,
            status TEXT NOT NULL,
            type TEXT,
            healthStatus TEXT,
            riskLevel TEXT,
            startDate TEXT,
            dueDate TEXT,
            createdAt TEXT,
            data TEXT NOT NULL
          );
        `);
        legacyDb
          .prepare(
            `INSERT INTO tasks (id, title, siteId, assigneeId, status, data)
             VALUES ('legacy_1', 'Opération réseau sécurisée', 's1', 'u1', 'Nouveau', ?)`
          )
          .run(
            JSON.stringify({
              id: 'legacy_1',
              title: 'Opération réseau sécurisée',
              description: 'Déploiement pare-feu cœur usine',
              siteId: 's1',
              assigneeId: 'u1',
              status: 'Nouveau'
            })
          );

        runMigrations(legacyDb, { skipBackup: true });

        const migrated = legacyDb
          .prepare(`SELECT searchTitle, searchText FROM tasks WHERE id = 'legacy_1'`)
          .get() as { searchTitle: string; searchText: string };
        expect(migrated.searchTitle).toBe('operation reseau securisee');
        expect(migrated.searchText).toContain('operation reseau securisee');
        expect(migrated.searchText).toContain('deploiement pare feu coeur usine');
      } finally {
        legacyDb.close();
      }
    });
  });
});
