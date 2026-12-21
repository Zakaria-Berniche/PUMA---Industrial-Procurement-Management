// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import request from 'supertest';
import type Database from 'better-sqlite3';
import type { Response } from 'express';
import { createDatabase, ensureLocalAdmin } from '../db.js';
import { createApp } from '../app.js';
import { clearClientSessionStorage, setAccessToken, api } from '../../src/lib/api.js';

const STRONG_SECRET = crypto.randomBytes(32).toString('hex');
const ADMIN_EMAIL = 'admin@grupopuma-dz.com';
const ADMIN_PASS = 'AdminPuma!2026Strong';
const COLLAB_PASS = 'CollabPuma!2026Strong';

describe('PUMA Security P3 — Final Acceptance Retest (C6, C11, C14, C15, C20, C22, N1, N4)', () => {
  let db: Database.Database;
  let app: ReturnType<typeof createApp>['app'];
  let sse: ReturnType<typeof createApp>['sse'];
  let adminToken: string;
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
      .send({ id: 's1', name: 'Usine S1', location: { lat: 35.2, lng: -0.6 }, type: 'Usine', managerId: '' })
      .expect(201);

    await request(app)
      .post('/api/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        id: 'u_collab_p3',
        name: 'Collaborateur P3',
        email: 'collab.p3@grupopuma-dz.com',
        role: 'Collaborateur',
        department: 'Achat',
        siteId: 's1',
        siteIds: ['s1'],
        password: COLLAB_PASS
      })
      .expect(201);

    collabToken = (
      await request(app).post('/api/login').send({ email: 'collab.p3@grupopuma-dz.com', password: COLLAB_PASS })
    ).body.token;
  });

  afterEach(() => {
    db.close();
  });

  describe('N4 — Strict Zod schemas (.strict()) & 100kb JSON payload limit', () => {
    it('rejects mass-assignment unknown fields with 400 and oversized JSON (> 100kb) with 413', async () => {
      const unknownSiteField = await request(app)
        .post('/api/sites')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          id: 's_extra',
          name: 'Usine Test',
          location: { lat: 36, lng: 3 },
          type: 'Usine',
          managerId: '',
          injectedFlag: true
        });
      expect(unknownSiteField.status).toBe(400);

      const oversized = await request(app)
        .post('/api/sites')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          id: 's_big',
          name: 'A'.repeat(120 * 1024),
          location: { lat: 36, lng: 3 },
          type: 'Usine',
          managerId: ''
        });
      expect(oversized.status).toBe(413);
    });
  });

  describe('C6 & C15 — No personal SMTP credentials or user-controlled SMTP host/port', () => {
    it('rejects smtpSettings on both self-edit (403) and Admin user edit (400), and stores zero personal SMTP data', async () => {
      const selfAttempt = await request(app)
        .put('/api/me/profile')
        .set('Authorization', `Bearer ${collabToken}`)
        .send({ smtpSettings: { host: '169.254.169.254', port: 80, pass: 'secret' } });
      expect(selfAttempt.status).toBe(403);

      const adminAttempt = await request(app)
        .put('/api/users/u_collab_p3')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'Collaborateur P3',
          email: 'collab.p3@grupopuma-dz.com',
          role: 'Collaborateur',
          department: 'Achat',
          smtpSettings: { host: '127.0.0.1', port: 25, pass: 'secret' }
        });
      expect(adminAttempt.status).toBe(400);

      const rawUser = db.prepare(`SELECT data FROM users WHERE id = 'u_collab_p3'`).get() as { data: string };
      expect(rawUser.data).not.toContain('smtpSettings');
    });
  });

  describe('N1 — SSE user event scoping & secret stripping', () => {
    it('delivers USERS_UPDATED only to Admin and target user, never to unrelated users, with secrets stripped', () => {
      const received: Record<string, string[]> = { admin: [], target: [], other: [] };
      const mockRes = (key: string) =>
        ({
          write: (chunk: string) => {
            received[key].push(chunk);
            return true;
          }
        }) as unknown as Response;

      db.prepare(
        `INSERT INTO users (id, name, email, role, siteId, department, isActive, isLocal, data)
         VALUES ('u_other', 'Other User', 'other@grupopuma-dz.com', 'Collaborateur', 's1', 'Achat', 1, 1, ?)`
      ).run(JSON.stringify({ id: 'u_other', name: 'Other User', email: 'other@grupopuma-dz.com', role: 'Collaborateur' }));

      sse.addClient('admin_local_001', mockRes('admin'));
      sse.addClient('u_collab_p3', mockRes('target'));
      sse.addClient('u_other', mockRes('other'));

      sse.broadcastUserEvent(db, 'USERS_UPDATED', 'u_collab_p3', {
        id: 'u_collab_p3',
        name: 'Collaborateur P3',
        passwordHash: 'SHOULD_NOT_LEAK',
        smtpSettings: { pass: 'SMTP_LEAK' }
      });

      expect(received.admin.length).toBe(1);
      expect(received.target.length).toBe(1);
      expect(received.other.length).toBe(0);
      expect(received.admin[0]).not.toContain('SHOULD_NOT_LEAK');
      expect(received.admin[0]).not.toContain('SMTP_LEAK');
    });
  });

  describe('C20 — Generic 500 error with correlationId and zero SQL leakage', () => {
    it('returns generic 500 message with correlationId when SQL constraint fails without exposing SQLite error text', async () => {
      // Duplicate primary key on /api/sites triggers SQLITE_CONSTRAINT_PRIMARYKEY -> centralized error handler
      const dup = await request(app)
        .post('/api/sites')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ id: 's1', name: 'Duplicate', location: { lat: 35, lng: 0 }, type: 'Usine', managerId: '' });

      expect(dup.status).toBe(500);
      expect(dup.body.error).toBe('Erreur interne du serveur');
      expect(typeof dup.body.correlationId).toBe('string');
      expect(dup.body.correlationId.length).toBeGreaterThan(10);
      expect(JSON.stringify(dup.body)).not.toContain('SQLITE_CONSTRAINT');
      expect(JSON.stringify(dup.body)).not.toContain('UNIQUE');
    });

    it('returns 400 on malformed JSON without stack trace', async () => {
      const badJson = await request(app)
        .post('/api/login')
        .set('Content-Type', 'application/json')
        .send('{"email": "broken');
      expect(badJson.status).toBe(400);
      expect(badJson.body.error).toBe('JSON malformé');
    });
  });

  describe('C14 — Browser session storage purged on logout and HTTP 401', () => {
    it('clears puma-task-storage and puma_token via clearClientSessionStorage and on 401 API response', async () => {
      const storage = new Map<string, string>([
        ['puma-task-storage', '{"state":{"isAuthenticated":true}}'],
        ['puma_token', 'legacy_token']
      ]);
      const mockLocalStorage = {
        getItem: (k: string) => storage.get(k) ?? null,
        setItem: (k: string, v: string) => void storage.set(k, v),
        removeItem: (k: string) => void storage.delete(k)
      };

      const origLocalStorage = (globalThis as { localStorage?: unknown }).localStorage;
      const origFetch = globalThis.fetch;

      try {
        Object.defineProperty(globalThis, 'localStorage', { value: mockLocalStorage, configurable: true });

        // 1. Direct clear on logout
        clearClientSessionStorage();
        expect(storage.has('puma-task-storage')).toBe(false);
        expect(storage.has('puma_token')).toBe(false);

        // 2. Automatic purge when API returns 401 and refresh also fails with 401
        storage.set('puma-task-storage', '{"state":{"isAuthenticated":true}}');
        setAccessToken('expired_jwt');
        globalThis.fetch = (async () =>
          new Response(JSON.stringify({ error: 'Token expiré' }), {
            status: 401,
            headers: { 'Content-Type': 'application/json' }
          })) as typeof fetch;

        await expect(api.get('/me')).rejects.toThrow();
        expect(storage.has('puma-task-storage')).toBe(false);
      } finally {
        globalThis.fetch = origFetch;
        if (origLocalStorage === undefined) {
          delete (globalThis as { localStorage?: unknown }).localStorage;
        } else {
          Object.defineProperty(globalThis, 'localStorage', { value: origLocalStorage, configurable: true });
        }
      }
    });
  });

  describe('C11 & C22 — Repository hygiene, no published credentials, no tracked DB/scratch artifacts', () => {
    it('confirms IDENTIFIANTS.md, AUDIT.md and scratch/ are absent and ignored in .gitignore', () => {
      const root = process.cwd();
      expect(fs.existsSync(path.join(root, 'IDENTIFIANTS.md'))).toBe(false);
      expect(fs.existsSync(path.join(root, 'AUDIT.md'))).toBe(false);
      expect(fs.existsSync(path.join(root, 'scratch'))).toBe(false);

      const gitignore = fs.readFileSync(path.join(root, '.gitignore'), 'utf8');
      expect(gitignore).toContain('*.sqlite');
      expect(gitignore).toContain('.env*');
      expect(gitignore).toContain('scratch/');
      expect(gitignore).toContain('backups/');
      expect(gitignore).toContain('AUDIT.md');
      expect(gitignore).toContain('IDENTIFIANTS.md');

      const seedSrc = fs.readFileSync(path.join(root, 'server', 'seed.ts'), 'utf8');
      const dbSrc = fs.readFileSync(path.join(root, 'server', 'db.ts'), 'utf8');
      expect(seedSrc).not.toContain('password123');
      expect(seedSrc).not.toContain('PumaAdmin2026!');
      expect(dbSrc).not.toContain('PumaAdmin2026!');
    });
  });
});
