// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import Database from 'better-sqlite3';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import request from 'supertest';
import { createDatabase, ensureLocalAdmin } from '../db.js';
import { createApp } from '../app.js';
import { purgeExpiredSecurityAuditLogs, recordSecurityAudit } from '../auditLog.js';
import { MIGRATIONS, runMigrations } from '../migrations.js';
import { canViewObjective, getVisibleSites } from '../../src/lib/scope.js';

const STRONG_SECRET = crypto.randomBytes(32).toString('hex');
const ADMIN_EMAIL = 'admin@grupopuma-dz.com';
const ADMIN_PASS = 'AdminPuma!2026Strong';
const USER_PASS = 'PumaUser!2026Strong';

function buildTaskPayload(overrides: Record<string, unknown> = {}) {
  return {
    id: `task_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    title: 'Maintenance compresseur',
    description: 'Révision périodique',
    siteId: 's1',
    department: 'Achat',
    assigneeId: 'u_collab_s1',
    managerId: 'u_mgr_s1',
    priority: 'Haute',
    status: 'Nouveau',
    type: 'Achat Standard',
    healthStatus: 'Stable',
    riskScore: 15,
    riskLevel: 'Faible',
    complexityScore: 'Simple',
    startDate: new Date().toISOString(),
    dueDate: new Date(Date.now() + 86400000).toISOString(),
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

describe('PUMA Security P2 — Audit Log (N6), Migrations (C18), Site Isolation (C10) & Infra (C21)', () => {
  let db: Database.Database;
  let app: ReturnType<typeof createApp>['app'];
  let adminToken: string;
  let globalMgrToken: string;
  let mgrS1Token: string;
  let mgrS2Token: string;
  let collabS1Token: string;

  beforeEach(async () => {
    db = createDatabase(':memory:');
    ensureLocalAdmin(db, { email: ADMIN_EMAIL, initialPassword: ADMIN_PASS, bcryptRounds: 4 });

    const created = createApp({
      db,
      jwtSecret: STRONG_SECRET,
      loginRateLimit: { windowMs: 60_000, maxPerIp: 15, maxPerAccount: 3 },
      smtpTransporterFactory: () => ({
        async verify() {
          return true;
        },
        async sendMail() {
          return { messageId: 'mock-msg-id' };
        }
      })
    });
    app = created.app;

    const adminLogin = await request(app).post('/api/login').send({ email: ADMIN_EMAIL, password: ADMIN_PASS });
    expect(adminLogin.status).toBe(200);
    adminToken = adminLogin.body.token;

    await request(app)
      .post('/api/sites')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ id: 's1', name: 'Usine Sidi Bel Abbes', location: { lat: 35.2, lng: -0.6 }, type: 'Usine', managerId: 'u_mgr_s1' })
      .expect(201);

    await request(app)
      .post('/api/sites')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ id: 's2', name: 'Usine Constantine', location: { lat: 36.3, lng: 6.6 }, type: 'Usine', managerId: 'u_mgr_s2' })
      .expect(201);

    const seedUsers = [
      { id: 'u_global', name: 'Resp Global', email: 'global@grupopuma-dz.com', role: 'Responsable Global', department: 'Direction', siteId: 's1', siteIds: ['s1', 's2'] },
      { id: 'u_mgr_s1', name: 'Mgr S1', email: 'mgr1@grupopuma-dz.com', role: 'Responsable Local', department: 'Achat', siteId: 's1', siteIds: ['s1'] },
      { id: 'u_mgr_s2', name: 'Mgr S2', email: 'mgr2@grupopuma-dz.com', role: 'Responsable Local', department: 'Achat', siteId: 's2', siteIds: ['s2'] },
      { id: 'u_collab_s1', name: 'Collab S1', email: 'collab1@grupopuma-dz.com', role: 'Collaborateur', department: 'Achat', siteId: 's1', siteIds: ['s1'] }
    ];

    for (const u of seedUsers) {
      await request(app)
        .post('/api/users')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ ...u, password: USER_PASS })
        .expect(201);
    }

    globalMgrToken = (await request(app).post('/api/login').send({ email: 'global@grupopuma-dz.com', password: USER_PASS })).body.token;
    mgrS1Token = (await request(app).post('/api/login').send({ email: 'mgr1@grupopuma-dz.com', password: USER_PASS })).body.token;
    mgrS2Token = (await request(app).post('/api/login').send({ email: 'mgr2@grupopuma-dz.com', password: USER_PASS })).body.token;
    collabS1Token = (await request(app).post('/api/login').send({ email: 'collab1@grupopuma-dz.com', password: USER_PASS })).body.token;
  });

  afterEach(() => {
    db.close();
  });

  describe('N6 — Structured, Append-Only Security Audit Log (12-month retention)', () => {
    it('records auth, rate-limit, role change, deletion, email and access-denied events and enforces Admin-only query', async () => {
      // Trigger LOGIN_FAILURE + LOGIN_RATE_LIMITED
      for (let i = 0; i < 3; i++) {
        await request(app).post('/api/login').send({ email: 'collab1@grupopuma-dz.com', password: 'WrongPassword1!' }).expect(401);
      }
      await request(app).post('/api/login').send({ email: 'collab1@grupopuma-dz.com', password: 'WrongPassword1!' }).expect(429);

      // Trigger ACCESS_DENIED (non-Admin accessing audit logs)
      await request(app).get('/api/admin/audit-logs').set('Authorization', `Bearer ${collabS1Token}`).expect(403);

      // Trigger ROLE_CHANGED
      await request(app)
        .put('/api/users/u_collab_s1')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'Collab S1',
          email: 'collab1@grupopuma-dz.com',
          role: 'Responsable Local',
          department: 'Achat',
          siteId: 's1',
          siteIds: ['s1']
        })
        .expect(200);

      // Trigger SITE_ARCHIVED and TASK_DELETED
      const task = buildTaskPayload({ id: 't_audit_del', siteId: 's1' });
      await request(app).post('/api/tasks').set('Authorization', `Bearer ${adminToken}`).send(task).expect(201);
      await request(app).delete('/api/tasks/t_audit_del').set('Authorization', `Bearer ${adminToken}`).expect(204);
      await request(app).delete('/api/sites/s2').set('Authorization', `Bearer ${adminToken}`).expect(200);

      // Trigger EMAIL_SENT via Admin SMTP test
      await request(app)
        .post('/api/admin/config/smtp/test')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          enabled: true,
          host: 'smtp.grupopuma-dz.com',
          port: 587,
          security: 'starttls',
          caFile: '',
          caPem: '',
          authEnabled: false,
          user: '',
          fromAddress: 'no-reply@grupopuma-dz.com',
          fromName: 'PUMA',
          maxEmailsPerHourPerUser: 30,
          maxRetries: 3
        })
        .expect(200);

      // Query all logs via Admin API
      const res = await request(app).get('/api/admin/audit-logs?limit=100').set('Authorization', `Bearer ${adminToken}`);
      expect(res.status).toBe(200);
      const types = new Set((res.body.logs as Array<{ eventType: string }>).map((l) => l.eventType));
      expect(types.has('LOGIN_SUCCESS')).toBe(true);
      expect(types.has('LOGIN_FAILURE')).toBe(true);
      expect(types.has('LOGIN_RATE_LIMITED')).toBe(true);
      expect(types.has('ACCESS_DENIED')).toBe(true);
      expect(types.has('ROLE_CHANGED')).toBe(true);
      expect(types.has('TASK_DELETED')).toBe(true);
      expect(types.has('SITE_ARCHIVED')).toBe(true);
      expect(types.has('EMAIL_SENT')).toBe(true);

      // Filter by eventType=ROLE_CHANGED
      const roleLogs = await request(app)
        .get('/api/admin/audit-logs?eventType=ROLE_CHANGED')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(roleLogs.status).toBe(200);
      expect(roleLogs.body.logs.length).toBe(1);
      expect(roleLogs.body.logs[0].severity).toBe('critical');
      expect(roleLogs.body.logs[0].details).toMatchObject({ oldRole: 'Collaborateur', newRole: 'Responsable Local' });
    });

    it('scrubs sensitive keys and protects records via SQLite append-only & 12-month retention triggers', () => {
      const entry = recordSecurityAudit(db, {
        eventType: 'LDAP_CONFIG_UPDATED',
        status: 'success',
        details: { url: 'ldaps://dc01:636', bindPassword: 'SuperSecretPassword!', nested: { token: 'abc' } }
      });

      const stored = db.prepare(`SELECT details FROM security_audit_logs WHERE id = ?`).get(entry.id) as { details: string };
      expect(stored.details).not.toContain('SuperSecretPassword!');
      expect(stored.details).not.toContain('abc');
      expect(stored.details).toContain('[REDACTED]');

      // Append-only trigger blocks UPDATE
      expect(() => {
        db.prepare(`UPDATE security_audit_logs SET status = 'failure' WHERE id = ?`).run(entry.id);
      }).toThrow(/append-only/);

      // 12-month retention trigger blocks DELETE of recent records
      expect(() => {
        db.prepare(`DELETE FROM security_audit_logs WHERE id = ?`).run(entry.id);
      }).toThrow(/12 months/);

      // Insert an expired record (> 400 days old) and verify purge removes ONLY the expired record
      const oldTs = new Date(Date.now() - 400 * 24 * 60 * 60 * 1000).toISOString();
      db.prepare(
        `INSERT INTO security_audit_logs (id, timestamp, correlationId, eventType, severity, status)
         VALUES ('sec_old_1', ?, 'corr_old', 'LOGIN_SUCCESS', 'info', 'success')`
      ).run(oldTs);

      const purged = purgeExpiredSecurityAuditLogs(db);
      expect(purged).toBe(1);
      const stillThere = db.prepare(`SELECT id FROM security_audit_logs WHERE id = ?`).get(entry.id);
      expect(stillThere).toBeTruthy();
    });
  });

  describe('C18 — Versioned Transactional Migrations & Atomic Pre-Migration Backup', () => {
    it('backs up existing DB, migrates orphan site1 tasks to s1, drops obsolete procurement tables, and rolls back failed migrations', () => {
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'puma-mig-'));
      const tmpDbPath = path.join(tmpDir, 'legacy.sqlite');
      const legacyDb = new Database(tmpDbPath);

      try {
        // Build legacy DB state before migrations
        legacyDb.exec(`
          CREATE TABLE sites (id TEXT PRIMARY KEY, name TEXT, type TEXT, managerId TEXT, data TEXT NOT NULL);
          CREATE TABLE tasks (id TEXT PRIMARY KEY, title TEXT, siteId TEXT NOT NULL, department TEXT, assigneeId TEXT NOT NULL, priority TEXT, status TEXT NOT NULL, type TEXT, healthStatus TEXT, riskLevel TEXT, startDate TEXT, dueDate TEXT, createdAt TEXT, data TEXT NOT NULL);
          CREATE TABLE procurement_suppliers (id TEXT PRIMARY KEY, data TEXT NOT NULL);
          CREATE TABLE procurement_campaigns (id TEXT PRIMARY KEY, data TEXT NOT NULL);
          CREATE TABLE global_suppliers (id TEXT PRIMARY KEY, data TEXT NOT NULL);
        `);
        legacyDb
          .prepare(`INSERT INTO sites (id, name, type, managerId, data) VALUES ('s1', 'Usine S1', 'Usine', '', ?)`)
          .run(JSON.stringify({ id: 's1', name: 'Usine S1', type: 'Usine', managerId: '' }));
        legacyDb
          .prepare(
            `INSERT INTO tasks (id, title, siteId, assigneeId, status, data) VALUES ('t_orphan', 'Orphan Task', 'site1', 'u1', 'Nouveau', ?)`
          )
          .run(JSON.stringify({ id: 't_orphan', title: 'Orphan Task', siteId: 'site1', assigneeId: 'u1', status: 'Nouveau' }));

        // Execute full migration pipeline
        const firstRun = runMigrations(legacyDb, { dbFilePath: tmpDbPath });
        expect(firstRun.applied.map((m) => m.version)).toEqual(MIGRATIONS.map((m) => m.version));
        expect(firstRun.backupPath).toBeTruthy();
        expect(fs.existsSync(firstRun.backupPath!)).toBe(true);
        expect(fs.statSync(firstRun.backupPath!).size).toBeGreaterThan(0);

        // Orphan site1 task remapped to s1
        const migratedTask = legacyDb.prepare(`SELECT siteId, data FROM tasks WHERE id = 't_orphan'`).get() as {
          siteId: string;
          data: string;
        };
        expect(migratedTask.siteId).toBe('s1');
        expect(JSON.parse(migratedTask.data).siteId).toBe('s1');

        // Obsolete Sourcing IA tables dropped
        const obsolete = legacyDb
          .prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('procurement_suppliers', 'procurement_campaigns', 'global_suppliers')`)
          .all();
        expect(obsolete.length).toBe(0);

        // Second run is idempotent
        const secondRun = runMigrations(legacyDb, { dbFilePath: tmpDbPath });
        expect(secondRun.applied).toEqual([]);
        expect(secondRun.backupPath).toBeUndefined();

        // Failing migration rolls back transactionally
        expect(() => {
          runMigrations(legacyDb, {
            dbFilePath: tmpDbPath,
            skipBackup: true,
            migrations: [
              ...MIGRATIONS,
              {
                version: 99,
                name: 'failing_migration',
                up: (d) => {
                  d.exec(`CREATE TABLE should_rollback (id TEXT PRIMARY KEY)`);
                  throw new Error('Simulated migration crash');
                }
              }
            ]
          });
        }).toThrow(/Simulated migration crash/);

        const rolledBackTable = legacyDb
          .prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'should_rollback'`)
          .get();
        expect(rolledBackTable).toBeUndefined();
        const v99Recorded = legacyDb.prepare(`SELECT version FROM schema_migrations WHERE version = 99`).get();
        expect(v99Recorded).toBeUndefined();
      } finally {
        legacyDb.close();
        fs.rmSync(tmpDir, { recursive: true, force: true });
      }
    });
  });

  describe('C10 — Complete Site Isolation (Server & Frontend Scope Alignment)', () => {
    it('enforces site isolation across Admin, Responsable Global, Responsable Local and Collaborateur', async () => {
      const taskS1 = buildTaskPayload({ id: 't_iso_s1', siteId: 's1', assigneeId: 'u_collab_s1', managerId: 'u_mgr_s1' });
      const taskS2 = buildTaskPayload({ id: 't_iso_s2', siteId: 's2', assigneeId: 'u_mgr_s2', managerId: 'u_mgr_s2' });

      await request(app).post('/api/tasks').set('Authorization', `Bearer ${mgrS1Token}`).send(taskS1).expect(201);
      await request(app).post('/api/tasks').set('Authorization', `Bearer ${mgrS2Token}`).send(taskS2).expect(201);

      // Responsable Global sees both s1 and s2
      const globalList = await request(app).get('/api/tasks').set('Authorization', `Bearer ${globalMgrToken}`).expect(200);
      expect(globalList.body.map((t: { id: string }) => t.id).sort()).toEqual(['t_iso_s1', 't_iso_s2']);

      // Responsable Local S1 sees ONLY s1 and is blocked from reading/creating/moving to s2
      const mgr1List = await request(app).get('/api/tasks').set('Authorization', `Bearer ${mgrS1Token}`).expect(200);
      expect(mgr1List.body.map((t: { id: string }) => t.id)).toEqual(['t_iso_s1']);

      await request(app).get('/api/tasks/t_iso_s2').set('Authorization', `Bearer ${mgrS1Token}`).expect(403);
      await request(app)
        .post('/api/tasks')
        .set('Authorization', `Bearer ${mgrS1Token}`)
        .send(buildTaskPayload({ id: 't_cross_create', siteId: 's2' }))
        .expect(403);
      await request(app)
        .put('/api/tasks/t_iso_s1')
        .set('Authorization', `Bearer ${mgrS1Token}`)
        .send({ ...taskS1, siteId: 's2' })
        .expect(403);

      // Collaborateur on s1 cannot create a task on s2 even assigned to self
      await request(app)
        .post('/api/tasks')
        .set('Authorization', `Bearer ${collabS1Token}`)
        .send(buildTaskPayload({ id: 't_collab_cross', siteId: 's2', assigneeId: 'u_collab_s1', managerId: 'u_collab_s1' }))
        .expect(403);

      // Frontend scope helper mirrors server isolation and filters archived sites
      const localMgr = { id: 'u_mgr_s1', name: 'M1', email: 'm1@x.com', role: 'Responsable Local' as const, department: 'Achat', siteId: 's1', siteIds: ['s1'] };
      expect(canViewObjective({ siteId: 's1', assigneeId: 'u_collab_s1', managerId: 'u_mgr_s1' }, localMgr, 'site')).toBe(true);
      expect(canViewObjective({ siteId: 's2', assigneeId: 'u_mgr_s2', managerId: 'u_mgr_s2' }, localMgr, 'site')).toBe(false);

      const sites = [
        { id: 's1', name: 'S1', location: { lat: 0, lng: 0 }, type: 'Usine' as const, managerId: 'u_mgr_s1', isArchived: false },
        { id: 's2', name: 'S2', location: { lat: 0, lng: 0 }, type: 'Usine' as const, managerId: 'u_mgr_s2', isArchived: false },
        { id: 's3', name: 'S3', location: { lat: 0, lng: 0 }, type: 'Usine' as const, managerId: '', isArchived: true }
      ];
      expect(getVisibleSites(sites, localMgr, 'site').map((s) => s.id)).toEqual(['s1']);
      expect(getVisibleSites(sites, { ...localMgr, role: 'Admin' }, 'global').map((s) => s.id)).toEqual(['s1', 's2']);
    });
  });

  describe('C21 — Docker, Nginx TLS & Compose Hardening Verification', () => {
    it('verifies hardened Dockerfile, Nginx TLS 1.2+ config and docker-compose.yml', () => {
      const root = process.cwd();
      const dockerfile = fs.readFileSync(path.join(root, 'Dockerfile'), 'utf8');
      const nginxConf = fs.readFileSync(path.join(root, 'nginx.conf'), 'utf8');
      const compose = fs.readFileSync(path.join(root, 'docker-compose.yml'), 'utf8');

      expect(dockerfile).toContain('npm ci');
      expect(dockerfile).toContain('npm run build:server');
      expect(dockerfile).toContain('npm prune --omit=dev');
      expect(dockerfile).toContain('USER node');
      expect(dockerfile).toContain('HEALTHCHECK');
      expect(dockerfile).toContain('CMD ["node", "dist-server/index.js"]');
      expect(dockerfile).not.toContain('npm install');
      expect(dockerfile).not.toContain('npx tsx');

      expect(nginxConf).toContain('server_tokens off;');
      expect(nginxConf).toContain('return 301 https://');
      expect(nginxConf).toContain('ssl_protocols TLSv1.2 TLSv1.3;');
      expect(nginxConf).toContain('proxy_buffering off;');
      expect(nginxConf).not.toContain('unsafe-inline');
      expect(nginxConf).not.toContain('unsafe-eval');

      expect(compose).toContain('read_only: true');
      expect(compose).toContain('no-new-privileges:true');
      expect(compose).toContain('cap_drop:');
      expect(compose).toContain('127.0.0.1');
      expect(compose).toContain('JWT_SECRET:?');
      expect(compose).not.toContain('super_puma_secret_key_2026');
    });
  });
});
