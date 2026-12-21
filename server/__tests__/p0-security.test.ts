// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import crypto from 'crypto';
import type Database from 'better-sqlite3';
import type { Response } from 'express';
import { createDatabase, ensureLocalAdmin } from '../db.js';
import { createApp, validateJwtSecret } from '../app.js';

const STRONG_SECRET = crypto.randomBytes(32).toString('hex');
const ADMIN_EMAIL = 'admin@grupopuma-dz.com';
const ADMIN_PASS = 'AdminPuma!2026Strong';
const LOCAL_MGR_PASS = 'LocalMgr!2026Strong';
const COLLAB_PASS = 'CollabUser!2026Strong';

function buildTaskPayload(overrides: Record<string, unknown> = {}) {
  return {
    id: `task_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    title: 'Achat pompes centrifuges',
    description: 'Remplacement ligne 2',
    siteId: 's1',
    department: 'Achat',
    assigneeId: 'u_collab',
    managerId: 'u_mgr_s1',
    priority: 'Haute',
    status: 'Nouveau',
    type: 'Achat Standard',
    healthStatus: 'Stable',
    riskScore: 10,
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

describe('PUMA Security P0 — Audit Remediation Verification', () => {
  let db: Database.Database;
  let app: ReturnType<typeof createApp>['app'];
  let sse: ReturnType<typeof createApp>['sse'];
  let adminToken: string;
  let mgrS1Token: string;
  let mgrS2Token: string;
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

    // Login as Admin
    const adminLogin = await request(app).post('/api/login').send({ email: ADMIN_EMAIL, password: ADMIN_PASS });
    expect(adminLogin.status).toBe(200);
    adminToken = adminLogin.body.token;

    // Seed two sites via Admin API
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

    // Create test users via Admin API
    await request(app)
      .post('/api/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        id: 'u_mgr_s1',
        name: 'Manager S1',
        email: 'mgr.s1@grupopuma-dz.com',
        role: 'Responsable Local',
        department: 'Achat',
        siteId: 's1',
        siteIds: ['s1'],
        password: LOCAL_MGR_PASS
      })
      .expect(201);

    await request(app)
      .post('/api/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        id: 'u_mgr_s2',
        name: 'Manager S2',
        email: 'mgr.s2@grupopuma-dz.com',
        role: 'Responsable Local',
        department: 'Achat',
        siteId: 's2',
        siteIds: ['s2'],
        password: LOCAL_MGR_PASS
      })
      .expect(201);

    await request(app)
      .post('/api/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        id: 'u_collab',
        name: 'Collaborateur S1',
        email: 'collab@grupopuma-dz.com',
        role: 'Collaborateur',
        department: 'Achat',
        siteId: 's1',
        siteIds: ['s1'],
        password: COLLAB_PASS
      })
      .expect(201);

    mgrS1Token = (await request(app).post('/api/login').send({ email: 'mgr.s1@grupopuma-dz.com', password: LOCAL_MGR_PASS })).body.token;
    mgrS2Token = (await request(app).post('/api/login').send({ email: 'mgr.s2@grupopuma-dz.com', password: LOCAL_MGR_PASS })).body.token;
    collabToken = (await request(app).post('/api/login').send({ email: 'collab@grupopuma-dz.com', password: COLLAB_PASS })).body.token;
  });

  afterEach(() => {
    db.close();
  });

  describe('C2 — JWT_SECRET enforcement', () => {
    it('refuses startup when JWT_SECRET is missing, too short, or a known default', () => {
      expect(() => validateJwtSecret(undefined)).toThrow();
      expect(() => validateJwtSecret('short_secret')).toThrow();
      expect(() => validateJwtSecret('super_puma_secret_key_2026')).toThrow();
      expect(validateJwtSecret(STRONG_SECRET)).toBe(STRONG_SECRET);
    });
  });

  describe('C11, C16, N5 — Authentication & bcryptjs', () => {
    it('rejects hardcoded password123 and returns identical 401 message for unknown vs wrong password', async () => {
      const r1 = await request(app).post('/api/login').send({ email: ADMIN_EMAIL, password: 'password123' });
      const r2 = await request(app).post('/api/login').send({ email: 'unknown@grupopuma-dz.com', password: 'password123' });

      expect(r1.status).toBe(401);
      expect(r2.status).toBe(401);
      expect(r1.body.error).toBe('Identifiants invalides');
      expect(r2.body.error).toBe('Identifiants invalides');
    });

    it('rejects malformed login payloads with 400 (N5) and never throws 500', async () => {
      const resType = await request(app).post('/api/login').send({ email: { $ne: '' }, password: 12345 });
      expect(resType.status).toBe(400);

      const resLong = await request(app)
        .post('/api/login')
        .send({ email: 'a'.repeat(300) + '@x.com', password: 'validpassword' });
      expect(resLong.status).toBe(400);
    });
  });

  describe('C1, C3, C4, C15, C17 — User self-edit whitelist, no plaintext secrets, hash preserved', () => {
    it('blocks Collaborateur from escalating role, changing site/email, or injecting password_hash (403)', async () => {
      const attempts = [
        { role: 'Admin' },
        { email: 'hijacked@grupopuma-dz.com' },
        { siteId: 's2' },
        { password_hash: 'fakehash' },
        { smtpSettings: { host: '127.0.0.1', pass: 'secret' } }
      ];

      for (const payload of attempts) {
        const res = await request(app)
          .put('/api/users/u_collab')
          .set('Authorization', `Bearer ${collabToken}`)
          .send(payload);
        expect(res.status).toBe(403);
      }

      // Cannot edit another user either
      const otherEdit = await request(app)
        .put('/api/users/u_mgr_s1')
        .set('Authorization', `Bearer ${collabToken}`)
        .send({ phone: '+213000000' });
      expect(otherEdit.status).toBe(403);
    });

    it('allows whitelisted self-edit and preserves passwordHash (C4) without exposing secrets (C3)', async () => {
      const update = await request(app)
        .put('/api/users/u_collab')
        .set('Authorization', `Bearer ${collabToken}`)
        .send({ phone: '+213 550 11 22 33', themePreference: 'light' });

      expect(update.status).toBe(200);
      expect(update.body.phone).toBe('+213 550 11 22 33');
      expect(update.body.role).toBe('Collaborateur');
      expect(update.body.password).toBeUndefined();
      expect(update.body.passwordHash).toBeUndefined();
      expect(update.body.password_hash).toBeUndefined();

      // User can still log in after PUT (hash was NOT erased)
      const relogin = await request(app)
        .post('/api/login')
        .send({ email: 'collab@grupopuma-dz.com', password: COLLAB_PASS });
      expect(relogin.status).toBe(200);

      // Admin PUT also preserves passwordHash and rejects password fields
      const badAdminPut = await request(app)
        .put('/api/users/u_collab')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'Collaborateur S1',
          email: 'collab@grupopuma-dz.com',
          role: 'Collaborateur',
          department: 'Achat',
          password: 'PlaintextPassword123!'
        });
      expect(badAdminPut.status).toBe(400);

      // GET /api/users contains no secrets
      const list = await request(app).get('/api/users').set('Authorization', `Bearer ${adminToken}`);
      expect(list.status).toBe(200);
      for (const u of list.body) {
        expect(u.password).toBeUndefined();
        expect(u.passwordHash).toBeUndefined();
        expect(u.password_hash).toBeUndefined();
        expect(u.smtpSettings).toBeUndefined();
      }
    });

    it('requires strong password on user creation and supports dedicated /api/me/password route (C17)', async () => {
      const noPass = await request(app)
        .post('/api/users')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'No Pass',
          email: 'nopass@grupopuma-dz.com',
          role: 'Collaborateur',
          department: 'IT'
        });
      expect(noPass.status).toBe(400);

      const newPass = 'BrandNewCollab!2026#';
      const changeRes = await request(app)
        .post('/api/me/password')
        .set('Authorization', `Bearer ${collabToken}`)
        .send({ currentPassword: COLLAB_PASS, newPassword: newPass });
      expect(changeRes.status).toBe(200);

      const loginNew = await request(app)
        .post('/api/login')
        .send({ email: 'collab@grupopuma-dz.com', password: newPass });
      expect(loginNew.status).toBe(200);
    });
  });

  describe('C5 — Site deletion restricted to Admin & logical archiving', () => {
    it('blocks Responsable Local from deleting a site (403) and archives logically for Admin without losing tasks', async () => {
      // Create a task on site s1
      const task = buildTaskPayload({ id: 't_site_keep', siteId: 's1' });
      await request(app).post('/api/tasks').set('Authorization', `Bearer ${adminToken}`).send(task).expect(201);

      // Responsable Local -> 403
      const denied = await request(app).delete('/api/sites/s1').set('Authorization', `Bearer ${mgrS1Token}`);
      expect(denied.status).toBe(403);

      // Admin -> archives logically
      const archived = await request(app).delete('/api/sites/s1').set('Authorization', `Bearer ${adminToken}`);
      expect(archived.status).toBe(200);
      expect(archived.body.isArchived).toBe(true);

      // Task still exists in DB (no cascade deletion)
      const taskCheck = await request(app).get('/api/tasks/t_site_keep').set('Authorization', `Bearer ${adminToken}`);
      expect(taskCheck.status).toBe(200);
      expect(taskCheck.body.id).toBe('t_site_keep');
    });
  });

  describe('N2 — Server-only notifications & strict ownership', () => {
    it('blocks POST /api/notifications (403), generates server notifications, and prevents cross-user tampering', async () => {
      // Client cannot forge notifications
      const forge = await request(app)
        .post('/api/notifications')
        .set('Authorization', `Bearer ${collabToken}`)
        .send({ id: 'n_forged', userId: 'admin_local_001', title: 'Fake', message: 'Spoofed' });
      expect(forge.status).toBe(403);

      // Creating a task assigned to u_collab generates a server notification for u_collab
      const task = buildTaskPayload({ id: 't_notif_1', siteId: 's1', assigneeId: 'u_collab', managerId: 'u_mgr_s1' });
      await request(app).post('/api/tasks').set('Authorization', `Bearer ${mgrS1Token}`).send(task).expect(201);

      const collabNotifs = await request(app).get('/api/notifications').set('Authorization', `Bearer ${collabToken}`);
      expect(collabNotifs.status).toBe(200);
      expect(collabNotifs.body.length).toBeGreaterThanOrEqual(1);
      const notifId = collabNotifs.body[0].id;

      // Another user cannot read, edit, or delete u_collab's notification
      const crossRead = await request(app)
        .get(`/api/notifications/${notifId}`)
        .set('Authorization', `Bearer ${mgrS1Token}`);
      expect(crossRead.status).toBe(403);

      const crossPut = await request(app)
        .put(`/api/notifications/${notifId}`)
        .set('Authorization', `Bearer ${mgrS1Token}`)
        .send({ isRead: true });
      expect(crossPut.status).toBe(403);

      const crossDel = await request(app)
        .delete(`/api/notifications/${notifId}`)
        .set('Authorization', `Bearer ${mgrS1Token}`);
      expect(crossDel.status).toBe(403);

      // Owner CAN mark as read
      const ownRead = await request(app)
        .patch(`/api/notifications/${notifId}/read`)
        .set('Authorization', `Bearer ${collabToken}`)
        .send({ isRead: true });
      expect(ownRead.status).toBe(200);
      expect(ownRead.body.isRead).toBe(true);
    });
  });

  describe('N1 — Scoped SSE delivery (site isolation & no secret leaks)', () => {
    it('delivers site S1 task events only to authorized users and never to site S2 manager', () => {
      const received: Record<string, string[]> = { admin: [], mgrS1: [], mgrS2: [] };
      const mockRes = (key: string) =>
        ({
          write: (chunk: string) => {
            received[key].push(chunk);
            return true;
          }
        }) as unknown as Response;

      sse.addClient('admin_local_001', mockRes('admin'));
      sse.addClient('u_mgr_s1', mockRes('mgrS1'));
      sse.addClient('u_mgr_s2', mockRes('mgrS2'));

      sse.broadcastTaskEvent(db, 'TASKS_CREATED', {
        id: 't_sse_1',
        siteId: 's1',
        assigneeId: 'u_collab',
        managerId: 'u_mgr_s1'
      });

      expect(received.admin.length).toBe(1);
      expect(received.mgrS1.length).toBe(1);
      expect(received.mgrS2.length).toBe(0);
    });
  });

  describe('C9, C19, N3, C6 — Sourcing IA & /api/send_email completely removed', () => {
    it('returns 404 for all removed Sourcing IA and supplier email endpoints', async () => {
      const removedEndpoints = [
        { method: 'get' as const, path: '/api/procurement_campaigns' },
        { method: 'post' as const, path: '/api/procurement_campaigns' },
        { method: 'get' as const, path: '/api/procurement_suppliers' },
        { method: 'get' as const, path: '/api/global_suppliers' },
        { method: 'post' as const, path: '/api/send_email' },
        { method: 'post' as const, path: '/api/refresh_supplier_info' },
        { method: 'post' as const, path: '/api/refresh_all_suppliers' }
      ];

      for (const ep of removedEndpoints) {
        const res = await request(app)[ep.method](ep.path).set('Authorization', `Bearer ${adminToken}`).send({});
        expect(res.status).toBe(404);
      }
    });
  });

  describe('N7, N8, C7 & Dynamic RBAC — Settings protection, Cache-Control, live revocation & flexible RBAC', () => {
    it('protects /api/settings (N7), adds Cache-Control: no-store (N8), and enforces dynamic RBAC + immediate revocation (C7)', async () => {
      const settingsListDenied = await request(app).get('/api/settings').set('Authorization', `Bearer ${collabToken}`);
      expect(settingsListDenied.status).toBe(403);
      expect(settingsListDenied.headers['cache-control']).toBe('no-store');

      const publicCompany = await request(app)
        .get('/api/settings/company_info')
        .set('Authorization', `Bearer ${collabToken}`);
      expect(publicCompany.status).toBe(200);

      // Manager S2 cannot see Manager S1 task (C10 site isolation via RBAC scope)
      const taskS1 = buildTaskPayload({ id: 't_s1_only', siteId: 's1', assigneeId: 'u_collab', managerId: 'u_mgr_s1' });
      await request(app).post('/api/tasks').set('Authorization', `Bearer ${mgrS1Token}`).send(taskS1).expect(201);

      const s2Tasks = await request(app).get('/api/tasks').set('Authorization', `Bearer ${mgrS2Token}`);
      expect(s2Tasks.status).toBe(200);
      expect(s2Tasks.body.some((t: { id: string }) => t.id === 't_s1_only')).toBe(false);

      // Admin dynamically grants Collaborateur 'site' scope via /api/admin/rbac and it applies immediately
      const currentRbac = (await request(app).get('/api/admin/rbac').set('Authorization', `Bearer ${adminToken}`)).body;
      const updatedRbac = await request(app)
        .put('/api/admin/rbac')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          permissions: {
            ...currentRbac.permissions,
            Collaborateur: { ...currentRbac.permissions.Collaborateur, 'modules.admin': true } // invariant must force false
          },
          scopes: {
            ...currentRbac.scopes,
            Collaborateur: 'site'
          }
        });
      expect(updatedRbac.status).toBe(200);
      expect(updatedRbac.body.permissions.Collaborateur['modules.admin']).toBe(false);
      expect(updatedRbac.body.scopes.Collaborateur).toBe('site');

      // Deactivating Collaborateur immediately rejects their existing JWT (C7)
      await request(app).delete('/api/users/u_collab').set('Authorization', `Bearer ${adminToken}`).expect(204);
      const revoked = await request(app).get('/api/me').set('Authorization', `Bearer ${collabToken}`);
      expect(revoked.status).toBe(401);
    });
  });
});
