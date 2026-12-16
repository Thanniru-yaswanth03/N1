import { describe, expect, it, vi } from 'vitest';
import mongoose from 'mongoose';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { RevokedToken } from '../src/models/revoked-token.model.js';
import { adminService, AdminService } from '../src/services/admin.service.js';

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

  it('persists revoked JTIs via RevokedToken store so a fresh AdminService instance rejects replayed tokens across server restart', async () => {
    const persisted = new Map<string, Date>();
    const readySpy = vi.spyOn(mongoose.connection, 'readyState', 'get').mockReturnValue(1);
    const updateSpy = vi
      .spyOn(RevokedToken, 'updateOne')
      .mockImplementation((async (filter: { tokenKey: string }, update: { $set: { expiresAt: Date } }) => {
        persisted.set(filter.tokenKey, update.$set.expiresAt);
        return { acknowledged: true } as never;
      }) as never);
    const existsSpy = vi
      .spyOn(RevokedToken, 'exists')
      .mockImplementation((async (filter: { tokenKey: string }) => {
        const exp = persisted.get(filter.tokenKey);
        return exp && exp.getTime() > Date.now() ? { _id: filter.tokenKey } : null;
      }) as never);

    try {
      const instanceBeforeRestart = new AdminService();
      const token = instanceBeforeRestart.generateAdminToken('admin');
      await instanceBeforeRestart.revokeAdminTokenAsync(token);

      // Fresh instance simulating process restart (empty in-memory Map)
      const instanceAfterRestart = new AdminService();
      const verified = await instanceAfterRestart.verifyAdminTokenAsync(token);
      expect(verified.valid).toBe(false);
    } finally {
      readySpy.mockRestore();
      updateSpy.mockRestore();
      existsSpy.mockRestore();
    }
  });
});
