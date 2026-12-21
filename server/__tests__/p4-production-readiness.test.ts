// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import type Database from 'better-sqlite3';
import { createDatabase, ensureLocalAdmin } from '../db.js';
import { createApp } from '../app.js';
import { recordSecurityAudit } from '../auditLog.js';
import {
  createScheduledBackup,
  gracefulCloseDatabase,
  prepareCleanProductionDb,
  runDatabaseMaintenance
} from '../maintenance.js';

const STRONG_SECRET = crypto.randomBytes(32).toString('hex');
const ADMIN_EMAIL = 'admin@grupopuma-dz.com';
const ADMIN_PASS = 'AdminPuma!2026Strong';
const USER_INIT_PASS = 'TempUser!2026Strong';
const USER_NEW_PASS = 'RotatedUser!2026Strong';

describe('PUMA Production Readiness — Lots 1 & 2 Verification', () => {
  let db: Database.Database;
  let app: ReturnType<typeof createApp>['app'];
  let adminToken: string;

  beforeEach(async () => {
    db = createDatabase(':memory:');
    ensureLocalAdmin(db, {
      email: ADMIN_EMAIL,
      initialPassword: ADMIN_PASS,
      bcryptRounds: 4
    });

    const created = createApp({ db, jwtSecret: STRONG_SECRET });
    app = created.app;

    const loginRes = await request(app).post('/api/login').send({ email: ADMIN_EMAIL, password: ADMIN_PASS });
    expect(loginRes.status).toBe(200);
    adminToken = loginRes.body.token;
  });

  afterEach(() => {
    if (db?.open) db.close();
  });

  describe('Lot 2 — Mandatory First-Login Password Change (mustChangePassword)', () => {
    it('sets mustChangePassword=true when bootstrap admin password is auto-generated', async () => {
      const freshDb = createDatabase(':memory:');
      try {
        const boot = ensureLocalAdmin(freshDb, { email: 'boot@grupopuma-dz.com', bcryptRounds: 4 });
        expect(boot.createdOrReset).toBe(true);
        expect(boot.generatedPassword).toBeTruthy();

        const { app: freshApp } = createApp({ db: freshDb, jwtSecret: STRONG_SECRET });
        const login = await request(freshApp)
          .post('/api/login')
          .send({ email: 'boot@grupopuma-dz.com', password: boot.generatedPassword });

        expect(login.status).toBe(200);
        expect(login.body.user.mustChangePassword).toBe(true);
      } finally {
        freshDb.close();
      }
    });

    it('enforces mustChangePassword on admin-created/reset local accounts and clears it only after a distinct password change', async () => {
      // 1. Admin creates a local user
      const createRes = await request(app)
        .post('/api/users')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          id: 'u_first_login',
          name: 'Opérateur Nouvel Arrivant',
          email: 'new.operator@grupopuma-dz.com',
          role: 'Collaborateur',
          department: 'Production',
          password: USER_INIT_PASS
        });
      expect(createRes.status).toBe(201);
      expect(createRes.body.mustChangePassword).toBe(true);

      // 2. Login reports mustChangePassword=true
      const loginRes = await request(app)
        .post('/api/login')
        .send({ email: 'new.operator@grupopuma-dz.com', password: USER_INIT_PASS });
      expect(loginRes.status).toBe(200);
      expect(loginRes.body.user.mustChangePassword).toBe(true);
      const userToken = loginRes.body.token;

      // 3. User cannot self-clear mustChangePassword via /api/me/profile
      const spoofRes = await request(app)
        .put('/api/me/profile')
        .set('Authorization', `Bearer ${userToken}`)
        .send({ name: 'Opérateur', mustChangePassword: false });
      expect(spoofRes.status).toBe(403);

      // 4. Reject identical new password
      const samePassRes = await request(app)
        .post('/api/me/password')
        .set('Authorization', `Bearer ${userToken}`)
        .send({ currentPassword: USER_INIT_PASS, newPassword: USER_INIT_PASS });
      expect(samePassRes.status).toBe(400);

      // 5. Distinct strong password succeeds and clears mustChangePassword
      const changeRes = await request(app)
        .post('/api/me/password')
        .set('Authorization', `Bearer ${userToken}`)
        .send({ currentPassword: USER_INIT_PASS, newPassword: USER_NEW_PASS });
      expect(changeRes.status).toBe(200);
      expect(changeRes.body.mustChangePassword).toBe(false);

      const meRes = await request(app).get('/api/me').set('Authorization', `Bearer ${userToken}`);
      expect(meRes.status).toBe(200);
      expect(meRes.body.mustChangePassword).toBe(false);

      // 6. Admin reset-password re-enables mustChangePassword=true
      const resetRes = await request(app)
        .post('/api/users/u_first_login/reset-password')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ newPassword: 'AdminReset!2026Strong' });
      expect(resetRes.status).toBe(200);

      const afterResetLogin = await request(app)
        .post('/api/login')
        .send({ email: 'new.operator@grupopuma-dz.com', password: 'AdminReset!2026Strong' });
      expect(afterResetLogin.status).toBe(200);
      expect(afterResetLogin.body.user.mustChangePassword).toBe(true);
    });
  });

  describe('Lot 2 — Audit Logs Export (CSV Formula-Safe & JSON)', () => {
    it('blocks non-admin exports and produces formula-safe CSV + audited JSON for Admin', async () => {
      // Create a non-admin collaborator
      await request(app)
        .post('/api/users')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          id: 'u_std',
          name: 'Standard User',
          email: 'std@grupopuma-dz.com',
          role: 'Collaborateur',
          department: 'Achat',
          password: USER_INIT_PASS
        })
        .expect(201);

      const stdLogin = await request(app)
        .post('/api/login')
        .send({ email: 'std@grupopuma-dz.com', password: USER_INIT_PASS })
        .expect(200);

      // Non-admin denied
      await request(app)
        .get('/api/admin/audit-logs/export?format=csv')
        .set('Authorization', `Bearer ${stdLogin.body.token}`)
        .expect(403);

      // Seed an entry with potential Excel formula payload
      recordSecurityAudit(db, {
        eventType: 'ACCESS_DENIED',
        severity: 'warning',
        status: 'denied',
        actorEmail: '=cmd|\' /C calc\'!A0',
        targetType: 'task',
        targetId: '+SUM(1,2)',
        details: { note: '@HYPERLINK("http://evil")' }
      });

      // CSV export
      const csvRes = await request(app)
        .get('/api/admin/audit-logs/export?format=csv&eventType=ACCESS_DENIED')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      expect(csvRes.headers['content-type']).toContain('text/csv');
      expect(csvRes.headers['content-disposition']).toMatch(/attachment; filename="puma-audit-logs-\d{4}-\d{2}-\d{2}\.csv"/);
      expect(csvRes.text).toContain('id,timestamp,correlationId,eventType,severity,status');
      // Formula cells prefixed with single quote
      expect(csvRes.text).toContain("'=cmd|");
      expect(csvRes.text).toContain("'+SUM(1,2)");

      // JSON export
      const jsonRes = await request(app)
        .get('/api/admin/audit-logs/export?format=json')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      expect(jsonRes.headers['content-type']).toContain('application/json');
      const parsed = JSON.parse(jsonRes.text);
      expect(parsed.exportedAt).toBeTruthy();
      expect(Array.isArray(parsed.logs)).toBe(true);
      expect(parsed.logs.length).toBeGreaterThan(0);

      // Export itself is recorded in security_audit_logs
      const exportAuditRows = db
        .prepare(`SELECT * FROM security_audit_logs WHERE eventType = 'AUDIT_LOG_EXPORTED'`)
        .all();
      expect(exportAuditRows.length).toBe(2);
    });
  });

  describe('Lot 2 — Global API & Refresh Rate Limits + Enriched /api/health', () => {
    it('returns enriched health metadata and enforces rate limits on /api and /api/auth/refresh', async () => {
      const { app: limitedApp } = createApp({
        db,
        jwtSecret: STRONG_SECRET,
        apiRateLimit: { windowMs: 60_000, maxPerIp: 4 },
        refreshRateLimit: { windowMs: 60_000, maxPerIp: 2 }
      });

      const healthRes = await request(limitedApp).get('/api/health').expect(200);
      expect(healthRes.body).toMatchObject({
        status: 'Puma Server Running',
        database: 'Connected',
        authMode: 'local'
      });
      expect(typeof healthRes.body.uptimeSeconds).toBe('number');
      expect(healthRes.body.migrationsVersion).toBeGreaterThanOrEqual(4);

      // Refresh endpoint hits 429 on 3rd call (before global limit of 4)
      await request(limitedApp).post('/api/auth/refresh').expect(401);
      await request(limitedApp).post('/api/auth/refresh').expect(401);
      const refreshLimited = await request(limitedApp).post('/api/auth/refresh');
      expect(refreshLimited.status).toBe(429);

      // 4th call consumes the last global API slot; 5th hits global 429
      await request(limitedApp).get('/api/auth/mode').expect(200);
      const globalLimited = await request(limitedApp).get('/api/auth/mode');
      expect(globalLimited.status).toBe(429);

      // /api/health remains exempt from global limiter
      await request(limitedApp).get('/api/health').expect(200);
    });
  });

  describe('Lot 1 — Scheduled Backups, Periodic DB Hygiene & Production Demo Cleanup', () => {
    it('creates a WAL-safe daily backup and rotates out backups older than retentionDays', () => {
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'puma-backup-'));
      const tmpDbPath = path.join(tmpDir, 'puma.sqlite');
      const fileDb = createDatabase(tmpDbPath);

      try {
        const backupDir = path.join(tmpDir, 'backups');
        fs.mkdirSync(backupDir, { recursive: true });

        // Create one stale backup (20 days old) and one recent backup (2 days old)
        const staleFile = path.join(backupDir, 'puma_daily_2020-01-01.sqlite');
        const recentFile = path.join(backupDir, 'puma_daily_recent.sqlite');
        fs.writeFileSync(staleFile, 'old');
        fs.writeFileSync(recentFile, 'recent');
        const oldDate = new Date(Date.now() - 20 * 24 * 60 * 60 * 1000);
        const recentDate = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000);
        fs.utimesSync(staleFile, oldDate, oldDate);
        fs.utimesSync(recentFile, recentDate, recentDate);

        const result = createScheduledBackup(fileDb, tmpDbPath, { retentionDays: 14 });
        expect(result.backupPath).toBeTruthy();
        expect(fs.existsSync(result.backupPath!)).toBe(true);
        expect(fs.statSync(result.backupPath!).size).toBeGreaterThan(0);
        expect(result.prunedCount).toBe(1);
        expect(fs.existsSync(staleFile)).toBe(false);
        expect(fs.existsSync(recentFile)).toBe(true);

        gracefulCloseDatabase(fileDb);
        expect(fileDb.open).toBe(false);
      } finally {
        if (fileDb.open) fileDb.close();
        fs.rmSync(tmpDir, { recursive: true, force: true });
      }
    });

    it('purges expired refresh tokens, old email queue entries, and old email logs while preserving active records', () => {
      const oldTokenTs = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString();
      const futureTokenTs = new Date(Date.now() + 4 * 60 * 60 * 1000).toISOString();
      const oldQueueTs = new Date(Date.now() - 45 * 24 * 60 * 60 * 1000).toISOString();
      const oldEmailLogTs = new Date(Date.now() - 120 * 24 * 60 * 60 * 1000).toISOString();
      const nowTs = new Date().toISOString();

      // Refresh tokens: 1 expired, 1 revoked >24h, 1 active
      db.prepare(`INSERT INTO refresh_tokens (id, userId, tokenHash, expiresAt, revokedAt, createdAt) VALUES (?, ?, ?, ?, ?, ?)`).run(
        'rt_expired', 'admin_local_001', 'h1', oldTokenTs, null, oldTokenTs
      );
      db.prepare(`INSERT INTO refresh_tokens (id, userId, tokenHash, expiresAt, revokedAt, createdAt) VALUES (?, ?, ?, ?, ?, ?)`).run(
        'rt_revoked', 'admin_local_001', 'h2', futureTokenTs, oldTokenTs, oldTokenTs
      );
      db.prepare(`INSERT INTO refresh_tokens (id, userId, tokenHash, expiresAt, revokedAt, createdAt) VALUES (?, ?, ?, ?, ?, ?)`).run(
        'rt_active', 'admin_local_001', 'h3', futureTokenTs, null, nowTs
      );

      // Email queue: 1 old sent, 1 recent pending
      db.prepare(
        `INSERT INTO email_queue (id, recipientUserId, recipientEmail, type, subject, bodyText, status, attempts, createdAt)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run('eq_old', 'admin_local_001', 'a@grupopuma-dz.com', 'task_assigned', 'Old', 'body', 'sent', 1, oldQueueTs);
      db.prepare(
        `INSERT INTO email_queue (id, recipientUserId, recipientEmail, type, subject, bodyText, status, attempts, createdAt)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run('eq_pending', 'admin_local_001', 'b@grupopuma-dz.com', 'task_assigned', 'Pending', 'body', 'pending', 0, nowTs);

      // Email logs: 1 old (>90d), 1 recent
      db.prepare(`INSERT INTO email_logs (id, type, recipientEmail, status, createdAt) VALUES (?, ?, ?, 'sent', ?)`).run(
        'el_old', 'task_assigned', 'a@grupopuma-dz.com', oldEmailLogTs
      );
      db.prepare(`INSERT INTO email_logs (id, type, recipientEmail, status, createdAt) VALUES (?, ?, ?, 'sent', ?)`).run(
        'el_recent', 'task_assigned', 'b@grupopuma-dz.com', nowTs
      );

      const summary = runDatabaseMaintenance(db);
      expect(summary.purgedRefreshTokens).toBe(2);
      expect(summary.purgedEmailQueue).toBe(1);
      expect(summary.purgedEmailLogs).toBe(1);

      expect(db.prepare(`SELECT id FROM refresh_tokens WHERE id = 'rt_active'`).get()).toBeTruthy();
      expect(db.prepare(`SELECT id FROM email_queue WHERE id = 'eq_pending'`).get()).toBeTruthy();
      expect(db.prepare(`SELECT id FROM email_logs WHERE id = 'el_recent'`).get()).toBeTruthy();
    });

    it('cleans legacy unhashed demo users and obsolete Sourcing tasks while keeping the active Admin and operational tasks', () => {
      // Seed legacy unhashed demo admin + obsolete Sourcing task + legitimate operational task
      db.prepare(
        `INSERT INTO users (id, name, email, role, siteId, department, isActive, isLocal, passwordHash, data)
         VALUES ('u_demo_legacy', 'Demo Admin', 'demo@old.local', 'Admin', NULL, 'IT', 1, 1, NULL, '{}')`
      ).run();
      db.prepare(
        `INSERT INTO tasks (id, title, siteId, assigneeId, status, type, data)
         VALUES ('t_sourcing', '[SOURCING] Consultation acier', 's1', 'admin_local_001', 'Nouveau', 'Consultation Fournisseur', '{}')`
      ).run();
      db.prepare(
        `INSERT INTO tasks (id, title, siteId, assigneeId, status, type, data)
         VALUES ('t_real', 'Maintenance préventive broyeur', 's1', 'admin_local_001', 'En cours', 'Maintenance', '{}')`
      ).run();

      const cleaned = prepareCleanProductionDb(db, ADMIN_EMAIL);
      expect(cleaned.removedLegacyDemoUsers).toBe(1);
      expect(cleaned.removedLegacySourcingTasks).toBe(1);
      expect(cleaned.remainingAdmins.map((a) => a.email)).toContain(ADMIN_EMAIL);

      expect(db.prepare(`SELECT id FROM users WHERE id = 'u_demo_legacy'`).get()).toBeUndefined();
      expect(db.prepare(`SELECT id FROM tasks WHERE id = 't_sourcing'`).get()).toBeUndefined();
      expect(db.prepare(`SELECT id FROM tasks WHERE id = 't_real'`).get()).toBeTruthy();
    });
  });

  describe('Lot 2 — Security CI/CD Workflow Configuration', () => {
    it('defines automated lint, tests, builds, npm audit, gitleaks, and Trivy container scan', () => {
      const ciPath = path.resolve('.github/workflows/ci.yml');
      expect(fs.existsSync(ciPath)).toBe(true);
      const ciYaml = fs.readFileSync(ciPath, 'utf8');
      expect(ciYaml).toContain('npm ci');
      expect(ciYaml).toContain('npm run lint');
      expect(ciYaml).toContain('npm run test');
      expect(ciYaml).toContain('npm run build');
      expect(ciYaml).toContain('npm run build:server');
      expect(ciYaml).toContain('npm audit --omit=dev --audit-level=high');
      expect(ciYaml).toContain('gitleaks');
      expect(ciYaml).toContain('trivy');
    });
  });
});
