import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { adminService } from '../src/services/admin.service.js';

describe('Phase 19 — SEC-09 Admin Session Revocation & Hardening', () => {
  it('immediately rejects an admin JWT after POST /api/admin/auth/logout while leaving valid active tokens working', async () => {
    const app = createApp();
    const token1 = adminService.generateAdminToken('admin');
    const token2 = adminService.generateAdminToken('admin');

    // Before logout: token1 works cleanly
    const meBefore = await request(app)
      .get('/api/admin/auth/me')
      .set('Authorization', `Bearer ${token1}`);
    expect(meBefore.status).toBe(200);

    // Logout using token1
    const logoutRes = await request(app)
      .post('/api/admin/auth/logout')
      .set('Authorization', `Bearer ${token1}`);
    expect(logoutRes.status).toBe(200);

    // Token1 replay MUST return 401 immediately after logout
    const meAfter = await request(app)
      .get('/api/admin/auth/me')
      .set('Authorization', `Bearer ${token1}`);
    expect(meAfter.status).toBe(401);
    expect(meAfter.body.error.code).toBe('ADMIN_UNAUTHORIZED');

    // Distinct active session token2 stays unaffected
    const meToken2 = await request(app)
      .get('/api/admin/auth/me')
      .set('Authorization', `Bearer ${token2}`);
    expect(meToken2.status).toBe(200);
  });
});
