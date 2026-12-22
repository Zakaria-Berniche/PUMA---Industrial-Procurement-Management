import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type Database from 'better-sqlite3';
import { createDatabase } from '../db.js';
import { createApp } from '../app.js';
import { MAX_IMAGE_DATA_URL_LENGTH } from '../schemas.js';

const STRONG_SECRET = crypto.randomBytes(32).toString('hex');
const ADMIN_PASS = 'Admin#ImageTest2026!';
const COLLAB_PASS = 'Collab#ImageTest2026!';

function makeBase64Image(mime: 'image/png' | 'image/jpeg' | 'image/webp' | 'image/svg+xml', rawBytes: number): string {
  const b64 = Buffer.alloc(rawBytes, 0x41).toString('base64');
  return `data:${mime};base64,${b64}`;
}

describe('Image upload size limits (up to 5 Mo) with N4 100 Ko preservation on standard routes', () => {
  let db: Database.Database;
  let app: ReturnType<typeof createApp>['app'];
  let adminToken: string;
  let collabToken: string;

  beforeEach(async () => {
    db = createDatabase(':memory:');
    ({ app } = createApp({
      db,
      jwtSecret: STRONG_SECRET,
      cookieSecure: false
    }));

    const adminHash = bcrypt.hashSync(ADMIN_PASS, 4);
    const collabHash = bcrypt.hashSync(COLLAB_PASS, 4);

    db.prepare(
      `INSERT INTO users (id, name, email, role, passwordHash, department, isActive, isLocal, mustChangePassword, data)
       VALUES (?, ?, ?, ?, ?, ?, 1, 1, 0, ?)`
    ).run(
      'u_admin_img',
      'Admin Image',
      'admin.img@grupopuma-dz.com',
      'Admin',
      adminHash,
      'IT',
      JSON.stringify({
        id: 'u_admin_img',
        name: 'Admin Image',
        email: 'admin.img@grupopuma-dz.com',
        role: 'Admin',
        department: 'IT',
        isActive: true,
        isLocal: true
      })
    );

    db.prepare(
      `INSERT INTO users (id, name, email, role, passwordHash, department, isActive, isLocal, mustChangePassword, data)
       VALUES (?, ?, ?, ?, ?, ?, 1, 1, 0, ?)`
    ).run(
      'u_collab_img',
      'Collab Image',
      'collab.img@grupopuma-dz.com',
      'Collaborateur',
      collabHash,
      'Achat',
      JSON.stringify({
        id: 'u_collab_img',
        name: 'Collab Image',
        email: 'collab.img@grupopuma-dz.com',
        role: 'Collaborateur',
        department: 'Achat',
        siteId: 's1',
        siteIds: ['s1'],
        isActive: true,
        isLocal: true
      })
    );

    adminToken = (
      await request(app).post('/api/login').send({ email: 'admin.img@grupopuma-dz.com', password: ADMIN_PASS })
    ).body.token;

    collabToken = (
      await request(app).post('/api/login').send({ email: 'collab.img@grupopuma-dz.com', password: COLLAB_PASS })
    ).body.token;
  });

  afterEach(() => {
    db.close();
  });

  it('accepts > 500 Ko images on profile avatar, company logo, user edit, and need request photo', async () => {
    // 600 Ko raw -> ~800 Ko base64 Data URL (far above the old 40 Ko / 100 Ko caps)
    const largePng = makeBase64Image('image/png', 600 * 1024);
    const largeWebp = makeBase64Image('image/webp', 550 * 1024);

    const profileRes = await request(app)
      .put('/api/me/profile')
      .set('Authorization', `Bearer ${collabToken}`)
      .send({ avatar: largePng });
    expect(profileRes.status).toBe(200);
    expect(profileRes.body.avatar).toBe(largePng);

    const logoRes = await request(app)
      .put('/api/settings/company_info')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Grupo PUMA Algérie',
        sector: 'Matériaux de construction',
        logo: largeWebp
      });
    expect(logoRes.status).toBe(200);
    expect(logoRes.body.logo).toBe(largeWebp);

    // Admin updating a user who already has a large avatar must also succeed
    const userEditRes = await request(app)
      .put('/api/users/u_collab_img')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Collab Image Modifié',
        email: 'collab.img@grupopuma-dz.com',
        role: 'Collaborateur',
        department: 'Achat',
        siteId: 's1',
        siteIds: ['s1'],
        avatar: largePng,
        isActive: true
      });
    expect(userEditRes.status).toBe(200);
    expect(userEditRes.body.avatar).toBe(largePng);

    const needRes = await request(app)
      .post('/api/need_requests')
      .set('Authorization', `Bearer ${collabToken}`)
      .send({
        title: 'Roulement haute capacité ligne 3',
        description: 'Photo prise sur le terrain',
        siteId: 's1',
        department: 'Maintenance',
        quantity: 2,
        unit: 'Pièce',
        photoDataUrl: largePng
      });
    expect(needRes.status).toBe(201);
    expect(needRes.body.photoDataUrl).toBe(largePng);
  });

  it('rejects images exceeding 5 Mo (Zod 400 or Express 413) while keeping N4 100 Ko cap on standard routes', async () => {
    // Just above MAX_IMAGE_DATA_URL_LENGTH (7_000_000 chars) but below 8mb Express limit -> 400 Zod
    const slightlyTooBig = `data:image/png;base64,${'A'.repeat(MAX_IMAGE_DATA_URL_LENGTH + 100)}`;
    const zodReject = await request(app)
      .put('/api/me/profile')
      .set('Authorization', `Bearer ${collabToken}`)
      .send({ avatar: slightlyTooBig });
    expect(zodReject.status).toBe(400);
    expect(String(zodReject.body.error || '')).toContain('5 Mo');

    // Above 8mb Express limit -> 413 with image limit message
    const wayTooBig = `data:image/png;base64,${'A'.repeat(8_500_000)}`;
    const bodyReject = await request(app)
      .put('/api/settings/company_info')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'PUMA', sector: 'Industrie', logo: wayTooBig });
    expect(bodyReject.status).toBe(413);
    expect(String(bodyReject.body.error || '')).toContain('5 Mo');

    // Non-image routes MUST keep the strict N4 100 Ko cap
    const sitesReject = await request(app)
      .post('/api/sites')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        id: 's_oversized',
        name: 'A'.repeat(120 * 1024),
        location: { lat: 36, lng: 3 },
        type: 'Usine',
        managerId: ''
      });
    expect(sitesReject.status).toBe(413);
    expect(sitesReject.body.error).toBe('Charge utile trop volumineuse (limite 100 Ko)');

    // Non-logo settings MUST also keep the 100 Ko cap
    const rulesReject = await request(app)
      .put('/api/settings/global_rules')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ padding: 'B'.repeat(120 * 1024) });
    expect(rulesReject.status).toBe(413);
    expect(rulesReject.body.error).toBe('Charge utile trop volumineuse (limite 100 Ko)');
  });
});
