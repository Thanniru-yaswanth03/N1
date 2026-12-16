#!/usr/bin/env node
/**
 * Targeted live verification for an isolated N1 v2 staging environment.
 * Reads configuration exclusively from environment variables — never embeds credentials.
 *
 * Usage:
 *   STAGING_API_URL=https://n1-api-staging.onrender.com \
 *   STAGING_WEB_ORIGIN=https://n1-git-n1-v2-yash-529d.vercel.app \
 *   STAGING_ADMIN_USERNAME=admin_staging \
 *   STAGING_ADMIN_PASSWORD='...' \
 *   node scripts/verify-staging.mjs
 */

import assert from 'node:assert/strict';

const API_URL = (process.env.STAGING_API_URL || '').trim().replace(/\/+$/, '');
const WEB_ORIGIN = (process.env.STAGING_WEB_ORIGIN || 'https://n1-git-n1-v2-yash-529d.vercel.app')
  .trim()
  .replace(/\/+$/, '');
const ADMIN_USERNAME = (process.env.STAGING_ADMIN_USERNAME || '').trim();
const ADMIN_PASSWORD = process.env.STAGING_ADMIN_PASSWORD || '';

if (!API_URL) {
  console.error('Missing STAGING_API_URL (e.g. https://n1-api-staging.onrender.com).');
  process.exit(1);
}

if (typeof WebSocket === 'undefined') {
  console.error('Node.js 22+ global WebSocket is required to run WS checks.');
  process.exit(1);
}

const WS_URL = API_URL.replace(/^https:/, 'wss:').replace(/^http:/, 'ws:');
const results = [];

async function step(name, fn) {
  try {
    const detail = await fn();
    results.push({ name, status: 'PASS', detail: detail || '' });
    console.log(`[PASS] ${name}${detail ? ` — ${detail}` : ''}`);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    results.push({ name, status: 'FAIL', detail: msg });
    console.error(`[FAIL] ${name} — ${msg}`);
  }
}

async function wsRoundTrip(wsPath, outgoingMsg, expectType, timeoutMs = 10000) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`${WS_URL}${wsPath}`);
    const timer = setTimeout(() => {
      try {
        ws.close();
      } catch {
        // ignore
      }
      reject(new Error(`Timed out waiting for ${expectType} on ${wsPath}`));
    }, timeoutMs);

    ws.addEventListener('open', () => {
      if (outgoingMsg !== null && outgoingMsg !== undefined) {
        ws.send(JSON.stringify(outgoingMsg));
      }
    });

    ws.addEventListener('message', event => {
      try {
        const parsed = JSON.parse(String(event.data));
        if (parsed.type === expectType) {
          clearTimeout(timer);
          ws.close();
          resolve(parsed);
        } else if (parsed.type === 'ERROR') {
          clearTimeout(timer);
          ws.close();
          reject(new Error(`WS ERROR: ${parsed.message || JSON.stringify(parsed)}`));
        }
      } catch {
        // ignore non-JSON frames
      }
    });

    ws.addEventListener('error', () => {
      clearTimeout(timer);
      reject(new Error(`WebSocket connection failed for ${wsPath}`));
    });
  });
}

async function main() {
  console.log(`Verifying N1 v2 staging API=${API_URL} with Origin=${WEB_ORIGIN}`);

  await step('Health & MongoDB staging connection', async () => {
    const res = await fetch(`${API_URL}/api/v1/health`, {
      headers: { Origin: WEB_ORIGIN },
    });
    assert.equal(res.status, 200, `Expected 200, got ${res.status}`);
    const body = await res.json();
    assert.equal(body.success, true);
    assert.equal(body.data?.database?.connected, true, `DB state: ${JSON.stringify(body.data?.database)}`);
    return `uptime=${body.data?.uptimeSeconds}s db=${body.data?.database?.name}`;
  });

  const preflightCases = [
    {
      label: 'CORS Preflight: Board (x-creator-token, x-client-id, x-board-participant-token)',
      path: '/api/board/rooms/TEST12',
      method: 'GET',
      headers: 'x-creator-token,x-client-id,x-board-participant-token',
    },
    {
      label: 'CORS Preflight: Drop (x-unlock-token, x-view-token, x-owner-token, x-deletion-token)',
      path: '/api/v1/drops/TEST12',
      method: 'GET',
      headers: 'authorization,x-unlock-token,x-view-token,x-owner-token,x-deletion-token,x-drop-password',
    },
    {
      label: 'CORS Preflight: Admin PATCH + x-admin-key',
      path: '/api/v1/admin/reports/000000000000000000000000',
      method: 'PATCH',
      headers: 'authorization,content-type,x-admin-key',
    },
    {
      label: 'CORS Preflight: Pair (x-pair-token)',
      path: '/api/v1/pair/sessions/TEST12/confirm',
      method: 'POST',
      headers: 'x-pair-token,content-type',
    },
  ];

  for (const pf of preflightCases) {
    await step(pf.label, async () => {
      const res = await fetch(`${API_URL}${pf.path}`, {
        method: 'OPTIONS',
        headers: {
          Origin: WEB_ORIGIN,
          'Access-Control-Request-Method': pf.method,
          'Access-Control-Request-Headers': pf.headers,
        },
      });
      assert.equal(res.status, 204, `Expected 204, got ${res.status}`);
      assert.equal(res.headers.get('access-control-allow-origin'), WEB_ORIGIN);
      const allowMethods = (res.headers.get('access-control-allow-methods') || '').toUpperCase();
      assert.ok(allowMethods.includes(pf.method), `Missing method ${pf.method} in ${allowMethods}`);
      const allowHeaders = (res.headers.get('access-control-allow-headers') || '').toLowerCase();
      for (const h of pf.headers.split(',')) {
        assert.ok(allowHeaders.includes(h.trim()), `Missing header ${h} in ${allowHeaders}`);
      }
      return '204 OK';
    });
  }

  await step('Board REST create, GET (headers), PUT elements & /ws/board', async () => {
    const createRes = await fetch(`${API_URL}/api/board/rooms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: WEB_ORIGIN },
      body: JSON.stringify({ title: 'Staging Probe', template: 'blank', expiresInHours: 1 }),
    });
    assert.equal(createRes.status, 201, `Create status ${createRes.status}`);
    const created = (await createRes.json()).data;
    assert.ok(created.code && created.creatorToken, 'Missing code or creatorToken');

    const getRes = await fetch(`${API_URL}/api/board/rooms/${created.code}`, {
      headers: {
        Origin: WEB_ORIGIN,
        'x-client-id': 'cl_staging_probe',
        'x-creator-token': created.creatorToken,
      },
    });
    assert.equal(getRes.status, 200, `GET board status ${getRes.status}`);
    const fetched = (await getRes.json()).data;
    assert.equal(fetched.isCreator, true);

    const putRes = await fetch(`${API_URL}/api/board/rooms/${created.code}/elements`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Origin: WEB_ORIGIN,
        'x-client-id': 'cl_staging_probe',
        'x-creator-token': created.creatorToken,
      },
      body: JSON.stringify({
        elements: [
          {
            id: 'probe_rect_1',
            type: 'text',
            x: 10,
            y: 10,
            text: 'staging-ok',
            color: '#6366f1',
            fontSize: 16,
          },
        ],
      }),
    });
    assert.equal(putRes.status, 200, `PUT elements status ${putRes.status}`);

    const wsState = await wsRoundTrip(
      '/ws/board',
      {
        type: 'JOIN',
        roomCode: created.code,
        userName: 'StagingProbe',
        clientId: 'cl_staging_probe',
        creatorToken: created.creatorToken,
      },
      'ROOM_STATE'
    );
    assert.equal(wsState.room?.code, created.code);
    return `room=${created.code}`;
  });

  await step('Drop REST create, metadata, retrieve & cleanup delete', async () => {
    const createRes = await fetch(`${API_URL}/api/drop`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: WEB_ORIGIN },
      body: JSON.stringify({
        drop_type: 'text',
        expiry: '15m',
        text_content: 'N1 v2 staging health check payload',
      }),
    });
    assert.equal(createRes.status, 201, `Drop create status ${createRes.status}`);
    const created = await createRes.json();
    assert.ok(created.code && created.deletionToken);

    const metaRes = await fetch(`${API_URL}/api/drop/${created.code}/meta`, {
      headers: { Accept: 'application/json', Origin: WEB_ORIGIN },
    });
    assert.equal(metaRes.status, 200, `Drop meta status ${metaRes.status}`);

    const getRes = await fetch(`${API_URL}/api/drop/${created.code}`, {
      headers: { Accept: 'application/json', Origin: WEB_ORIGIN },
    });
    assert.equal(getRes.status, 200, `Drop get status ${getRes.status}`);

    const delRes = await fetch(`${API_URL}/api/drop/${created.code}`, {
      method: 'DELETE',
      headers: {
        'Content-Type': 'application/json',
        'x-deletion-token': created.deletionToken,
        Origin: WEB_ORIGIN,
      },
      body: JSON.stringify({ deletionToken: created.deletionToken }),
    });
    assert.equal(delRes.status, 200, `Drop delete status ${delRes.status}`);
    return `code=${created.code}`;
  });

  await step('Duel REST create, join & /ws/duel WS AUTH', async () => {
    const createRes = await fetch(`${API_URL}/api/duel/rooms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: WEB_ORIGIN },
      body: JSON.stringify({
        category: 'javascript',
        difficulty: 'easy',
        questionCount: 5,
        hostName: 'HostProbe',
      }),
    });
    assert.equal(createRes.status, 201, `Duel create status ${createRes.status}`);
    const created = (await createRes.json()).data;

    const getRes = await fetch(`${API_URL}/api/duel/rooms/${created.code}`, {
      headers: { Origin: WEB_ORIGIN },
    });
    assert.equal(getRes.status, 200, `Duel GET status ${getRes.status}`);

    const wsLobby = await wsRoundTrip(
      `/ws/duel?roomCode=${encodeURIComponent(created.code)}&token=${encodeURIComponent(created.hostToken)}`,
      null,
      'LOBBY_STATE'
    );
    assert.equal(wsLobby.room?.code, created.code);

    const joinRes = await fetch(`${API_URL}/api/duel/rooms/${created.code}/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: WEB_ORIGIN },
      body: JSON.stringify({ playerName: 'RivalProbe' }),
    });
    assert.equal(joinRes.status, 200, `Duel join status ${joinRes.status}`);
    return `room=${created.code}`;
  });

  await step('QR Pairing create, redeem, confirm (x-pair-token), /ws/pair & revoke', async () => {
    const createRes = await fetch(`${API_URL}/api/v1/pair/sessions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: WEB_ORIGIN },
      body: JSON.stringify({ hostLabel: 'HostProbe', ttlSeconds: 120 }),
    });
    assert.equal(createRes.status, 201, `Pair create status ${createRes.status}`);
    const created = (await createRes.json()).data;

    const redeemRes = await fetch(`${API_URL}/api/v1/pair/sessions/redeem`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: WEB_ORIGIN },
      body: JSON.stringify({
        code: created.code,
        redeemNonce: created.redeemNonce,
        guestLabel: 'GuestProbe',
      }),
    });
    assert.equal(redeemRes.status, 200, `Pair redeem status ${redeemRes.status}`);
    const redeemed = (await redeemRes.json()).data;

    const confirmRes = await fetch(`${API_URL}/api/v1/pair/sessions/${created.code}/confirm`, {
      method: 'POST',
      headers: { 'x-pair-token': created.hostToken, Origin: WEB_ORIGIN },
    });
    assert.equal(confirmRes.status, 200, `Pair confirm status ${confirmRes.status}`);

    const wsPair = await wsRoundTrip(
      '/ws/pair',
      { type: 'AUTH', code: created.code, pairToken: redeemed.guestToken },
      'AUTHENTICATED'
    );
    assert.equal(wsPair.session?.code, created.code);

    const revokeRes = await fetch(`${API_URL}/api/v1/pair/sessions/${created.code}/revoke`, {
      method: 'POST',
      headers: { 'x-pair-token': created.hostToken, Origin: WEB_ORIGIN },
    });
    assert.equal(revokeRes.status, 200, `Pair revoke status ${revokeRes.status}`);
    return `code=${created.code}`;
  });

  if (ADMIN_USERNAME && ADMIN_PASSWORD) {
    await step('Admin login, Bearer auth, PATCH check & SEC-09 logout revocation', async () => {
      const loginRes = await fetch(`${API_URL}/api/admin/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: WEB_ORIGIN },
        body: JSON.stringify({ username: ADMIN_USERNAME, password: ADMIN_PASSWORD }),
      });
      assert.equal(loginRes.status, 200, `Admin login status ${loginRes.status}`);
      const token = (await loginRes.json()).data.token;

      const meRes = await fetch(`${API_URL}/api/admin/auth/me`, {
        headers: { Authorization: `Bearer ${token}`, Origin: WEB_ORIGIN },
      });
      assert.equal(meRes.status, 200, `Admin /me status ${meRes.status}`);

      const patchRes = await fetch(`${API_URL}/api/admin/reports/invalid_probe_id`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
          Origin: WEB_ORIGIN,
        },
        body: JSON.stringify({ status: 'resolved' }),
      });
      assert.equal(patchRes.status, 400, `Expected 400 INVALID_ID for probe PATCH, got ${patchRes.status}`);

      const logoutRes = await fetch(`${API_URL}/api/admin/auth/logout`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, Origin: WEB_ORIGIN },
      });
      assert.equal(logoutRes.status, 200, `Admin logout status ${logoutRes.status}`);

      const replayRes = await fetch(`${API_URL}/api/admin/auth/me`, {
        headers: { Authorization: `Bearer ${token}`, Origin: WEB_ORIGIN },
      });
      assert.equal(replayRes.status, 401, `Expected 401 after logout revocation, got ${replayRes.status}`);
      return 'login+PATCH+logout-revocation OK';
    });
  } else {
    console.log('[SKIP] Admin auth/PATCH live probe (set STAGING_ADMIN_USERNAME & STAGING_ADMIN_PASSWORD to verify)');
  }

  const failed = results.filter(r => r.status === 'FAIL');
  console.log(`\nSummary: ${results.length - failed.length}/${results.length} passed.`);
  if (failed.length > 0) process.exit(1);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
