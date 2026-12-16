import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Express } from 'express';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';

describe('N1 v2 API CORS Preflight Verification', () => {
  const originalClientUrl = env.CLIENT_URL;
  const previewOrigin = 'https://n1-git-n1-v2-yash-529d.vercel.app';
  const prodOrigin = 'https://n1-pi-eight.vercel.app';
  const localOrigin = 'http://localhost:3000';
  let app: Express;

  beforeAll(() => {
    env.CLIENT_URL = prodOrigin;
    app = createApp();
  });

  afterAll(() => {
    env.CLIENT_URL = originalClientUrl;
  });

  const preflightCases = [
    {
      name: 'Board GET room with host/client/participant headers',
      path: '/api/board/rooms/TEST12',
      method: 'GET',
      headers: 'x-creator-token,x-client-id,x-board-participant-token',
    },
    {
      name: 'Board PUT elements sync',
      path: '/api/board/rooms/TEST12/elements',
      method: 'PUT',
      headers: 'content-type,x-creator-token,x-client-id,x-board-participant-token',
    },
    {
      name: 'Board POST clear',
      path: '/api/board/rooms/TEST12/clear',
      method: 'POST',
      headers: 'x-creator-token,x-client-id,x-board-participant-token',
    },
    {
      name: 'Drop GET /api/v1/drops/:code with drop tokens & password',
      path: '/api/v1/drops/TEST12',
      method: 'GET',
      headers: 'authorization,x-unlock-token,x-view-token,x-owner-token,x-drop-password',
    },
    {
      name: 'Drop DELETE with x-deletion-token',
      path: '/api/v1/drops/TEST12',
      method: 'DELETE',
      headers: 'content-type,x-deletion-token',
    },
    {
      name: 'Duel POST create/join room',
      path: '/api/duel/rooms/TEST12/join',
      method: 'POST',
      headers: 'content-type,accept',
    },
    {
      name: 'Admin GET with Bearer / x-admin-key',
      path: '/api/v1/admin/system/health',
      method: 'GET',
      headers: 'authorization,x-admin-key',
    },
    {
      name: 'Admin PATCH abuse report update',
      path: '/api/v1/admin/reports/000000000000000000000000',
      method: 'PATCH',
      headers: 'authorization,content-type',
    },
    {
      name: 'Pairing POST confirm with x-pair-token',
      path: '/api/v1/pair/sessions/TEST12/confirm',
      method: 'POST',
      headers: 'x-pair-token,content-type',
    },
  ];

  for (const origin of [previewOrigin, prodOrigin, localOrigin]) {
    describe(`Origin: ${origin}`, () => {
      for (const tc of preflightCases) {
        it(`allows OPTIONS preflight for ${tc.name}`, async () => {
          const res = await request(app)
            .options(tc.path)
            .set('Origin', origin)
            .set('Access-Control-Request-Method', tc.method)
            .set('Access-Control-Request-Headers', tc.headers);

          expect(res.status).toBe(204);
          expect(res.headers['access-control-allow-origin']).toBe(origin);
          expect(res.headers['access-control-allow-credentials']).toBe('true');

          const allowMethods = (res.headers['access-control-allow-methods'] || '')
            .split(',')
            .map(m => m.trim().toUpperCase());
          expect(allowMethods).toContain(tc.method);

          const allowHeaders = (res.headers['access-control-allow-headers'] || '')
            .split(',')
            .map(h => h.trim().toLowerCase());
          for (const requiredHeader of tc.headers.split(',')) {
            expect(allowHeaders).toContain(requiredHeader.trim().toLowerCase());
          }
        });
      }
    });
  }

  it('rejects untrusted origins without reflecting Access-Control-Allow-Origin', async () => {
    const res = await request(app)
      .options('/api/board/rooms/TEST12')
      .set('Origin', 'https://evil-attacker.example.com')
      .set('Access-Control-Request-Method', 'GET')
      .set('Access-Control-Request-Headers', 'x-creator-token');

    expect(res.headers['access-control-allow-origin']).toBeUndefined();
    expect(res.headers['access-control-allow-headers']).toBeUndefined();
  });
});
