import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import http from 'node:http';
import request from 'supertest';
import WebSocket from 'ws';
import { createApp } from '../src/app.js';
import { pairSessionService } from '../src/services/pair-session.service.js';
import { pairWebSocketManager } from '../src/websocket/pair.socket.js';

function waitForWsMessage(
  ws: WebSocket,
  predicate: (msg: Record<string, unknown>) => boolean,
  timeoutMs = 3000
): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Timed out waiting for WS message')), timeoutMs);
    const handler = (raw: WebSocket.RawData) => {
      try {
        const parsed = JSON.parse(raw.toString()) as Record<string, unknown>;
        if (predicate(parsed)) {
          clearTimeout(timer);
          ws.off('message', handler);
          resolve(parsed);
        }
      } catch {
        // ignore non-json
      }
    };
    ws.on('message', handler);
  });
}

describe('Phase 16 — QR Device Pairing Security, Replay Defense & WS Signaling Authorization', () => {
  let server: http.Server;
  let port = 0;
  const openSockets: WebSocket[] = [];

  beforeAll(async () => {
    const app = createApp();
    server = http.createServer(app);
    pairWebSocketManager.init(server);
    await new Promise<void>(resolve => {
      server.listen(0, () => {
        const addr = server.address();
        port = typeof addr === 'object' && addr ? addr.port : 0;
        resolve();
      });
    });
  });

  afterEach(() => {
    for (const ws of openSockets.splice(0)) {
      if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
        ws.close();
      }
    }
    pairSessionService.resetForTests();
  });

  afterAll(async () => {
    pairWebSocketManager.closeAll();
    await new Promise<void>(resolve => server.close(() => resolve()));
  });

  it('enforces short-lived single-use credentials, blocks replay, expiry, guessing, and unauthorized probes', async () => {
    const createRes = await request(server).post('/api/v1/pair/sessions').send({
      hostLabel: 'Host Laptop',
      ttlSeconds: 120,
    });
    expect(createRes.status).toBe(201);
    const { code, redeemNonce, hostToken } = createRes.body.data;
    expect(code).toMatch(/^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{6}$/);
    expect(redeemNonce.length).toBeGreaterThanOrEqual(32);

    // Unauthenticated status probe must be rejected
    const unauthProbe = await request(server).get(`/api/v1/pair/sessions/${code}`);
    expect(unauthProbe.status).toBe(401);

    // Wrong token must be forbidden
    const wrongProbe = await request(server)
      .get(`/api/v1/pair/sessions/${code}`)
      .set('x-pair-token', 'pair_guest_invalid_0000000000000000');
    expect(wrongProbe.status).toBe(403);

    // Legitimate guest redemption succeeds once
    const redeemRes = await request(server).post('/api/v1/pair/sessions/redeem').send({
      code,
      redeemNonce,
      guestLabel: 'Phone Browser',
    });
    expect(redeemRes.status).toBe(200);
    const guestToken = redeemRes.body.data.guestToken as string;
    expect(redeemRes.body.data.session.status).toBe('PENDING_CONFIRMATION');

    // Replaying the same single-use nonce must fail (409)
    const replayRes = await request(server).post('/api/v1/pair/sessions/redeem').send({
      code,
      redeemNonce,
      guestLabel: 'Attacker Replay',
    });
    expect(replayRes.status).toBe(409);

    // Confirming ONLY host does not mark CONNECTED yet
    const cHost = await request(server)
      .post(`/api/v1/pair/sessions/${code}/confirm`)
      .set('x-pair-token', hostToken);
    expect(cHost.status).toBe(200);
    expect(cHost.body.data.session.status).toBe('PENDING_CONFIRMATION');

    // Confirming guest transitions to CONNECTED
    const cGuest = await request(server)
      .post(`/api/v1/pair/sessions/${code}/confirm`)
      .set('x-pair-token', guestToken);
    expect(cGuest.status).toBe(200);
    expect(cGuest.body.data.session.status).toBe('CONNECTED');

    // Expiration rejects subsequent status/redemption cleanly
    const expSession = await request(server).post('/api/v1/pair/sessions').send({});
    pairSessionService.forceExpireForTests(expSession.body.data.code);
    const expiredRedeem = await request(server).post('/api/v1/pair/sessions/redeem').send({
      code: expSession.body.data.code,
      redeemNonce: expSession.body.data.redeemNonce,
    });
    expect(expiredRedeem.status).toBe(410);

    // Repeated invalid nonce guessing revokes session cleanly after 5 failures
    const guessSession = await request(server).post('/api/v1/pair/sessions').send({});
    for (let i = 0; i < 5; i += 1) {
      const bad = await request(server).post('/api/v1/pair/sessions/redeem').send({
        code: guessSession.body.data.code,
        redeemNonce: 'deadbeefdeadbeefdeadbeefdeadbeef',
      });
      expect(bad.status).toBe(403);
    }
    const locked = await request(server).post('/api/v1/pair/sessions/redeem').send({
      code: guessSession.body.data.code,
      redeemNonce: guessSession.body.data.redeemNonce,
    });
    expect(locked.status).toBe(410);
  });

  it('requires authenticated WS tokens + mutual confirmation before relaying SDP/ICE and closes cleanly on revoke', async () => {
    const createRes = await request(server).post('/api/v1/pair/sessions').send({});
    const { code, redeemNonce, hostToken } = createRes.body.data;
    const redeemRes = await request(server)
      .post('/api/v1/pair/sessions/redeem')
      .send({ code, redeemNonce });
    const guestToken = redeemRes.body.data.guestToken as string;

    const hostWs = new WebSocket(`ws://127.0.0.1:${port}/ws/pair`);
    const guestWs = new WebSocket(`ws://127.0.0.1:${port}/ws/pair`);
    openSockets.push(hostWs, guestWs);

    // Unauthenticated SDP offer before AUTH must be rejected
    await new Promise<void>(r => hostWs.once('open', () => r()));
    hostWs.send(JSON.stringify({ type: 'SDP_OFFER', sdp: 'v=0\r\no=- 1 1 IN IP4 127.0.0.1' }));
    const errUnauth = await waitForWsMessage(hostWs, m => m.type === 'ERROR');
    expect(errUnauth.code).toBe('PAIR_UNAUTHORIZED');

    // Authenticate both sockets
    hostWs.send(JSON.stringify({ type: 'AUTH', code, pairToken: hostToken }));
    await waitForWsMessage(hostWs, m => m.type === 'AUTHENTICATED');

    await new Promise<void>(r => {
      if (guestWs.readyState === WebSocket.OPEN) r();
      else guestWs.once('open', () => r());
    });
    guestWs.send(JSON.stringify({ type: 'AUTH', code, pairToken: guestToken }));
    await waitForWsMessage(guestWs, m => m.type === 'AUTHENTICATED');

    // Before dual confirm, SDP_OFFER must be blocked
    hostWs.send(JSON.stringify({ type: 'SDP_OFFER', sdp: 'v=0\r\no=- 2 2 IN IP4 127.0.0.1' }));
    const errNeedConfirm = await waitForWsMessage(hostWs, m => m.type === 'ERROR');
    expect(errNeedConfirm.code).toBe('CONFIRMATION_REQUIRED');

    // Confirm both sides -> now SDP_OFFER relays cleanly
    await request(server).post(`/api/v1/pair/sessions/${code}/confirm`).set('x-pair-token', hostToken);
    await request(server).post(`/api/v1/pair/sessions/${code}/confirm`).set('x-pair-token', guestToken);

    const guestGotOffer = waitForWsMessage(guestWs, m => m.type === 'SDP_OFFER');
    hostWs.send(JSON.stringify({ type: 'SDP_OFFER', sdp: 'v=0\r\no=- 3 3 IN IP4 127.0.0.1' }));
    const offerMsg = await guestGotOffer;
    expect(offerMsg.fromRole).toBe('host');

    // Revoking immediately closes connected peer sockets with SESSION_REVOKED
    const revokedNotice = waitForWsMessage(guestWs, m => m.type === 'SESSION_REVOKED');
    const rev = await request(server)
      .post(`/api/v1/pair/sessions/${code}/revoke`)
      .set('x-pair-token', hostToken);
    expect(rev.status).toBe(200);
    await revokedNotice;
  });
});
