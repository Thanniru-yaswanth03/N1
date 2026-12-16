import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import http from 'node:http';
import request from 'supertest';
import WebSocket from 'ws';
import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';
import { connectDatabase, disconnectDatabase } from '../src/database/connection.js';
import { BoardRoomModel } from '../src/models/board-room.model.js';
import { boardWebSocketManager } from '../src/websocket/board.socket.js';
import { duelWebSocketManager } from '../src/websocket/duel.socket.js';
import { createBoardParticipantToken, verifyBoardParticipantToken } from '../src/security/tokens.js';

describe('Phase 08 SEC-10: Board Participant-Kick Hardening & Query-Token Deprecation', () => {
  let httpServer: http.Server;
  let app: ReturnType<typeof createApp>;
  let port = 0;
  const activeSockets: WebSocket[] = [];
  const createdBoardCodes: string[] = [];

  beforeAll(async () => {
    await connectDatabase();
    app = createApp();
    httpServer = http.createServer(app);
    boardWebSocketManager.init(httpServer);
    duelWebSocketManager.init(httpServer);
    await new Promise<void>(resolve => {
      httpServer.listen(0, () => {
        const addr = httpServer.address();
        port = typeof addr === 'object' && addr ? addr.port : 0;
        resolve();
      });
    });
  });

  afterEach(async () => {
    for (const sock of activeSockets.splice(0)) {
      if (sock.readyState === WebSocket.OPEN || sock.readyState === WebSocket.CONNECTING) {
        sock.close();
      }
    }
    if (createdBoardCodes.length > 0) {
      await BoardRoomModel.deleteMany({ code: { $in: createdBoardCodes.splice(0) } });
    }
  });

  afterAll(async () => {
    await new Promise<void>(resolve => httpServer.close(() => resolve()));
    await disconnectDatabase();
  });

  function waitForWsMessage(ws: WebSocket, expectedType: string, timeoutMs = 4000): Promise<any> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        ws.off('message', listener);
        reject(new Error(`Timed out waiting for WS message type=${expectedType}`));
      }, timeoutMs);

      const listener = (raw: WebSocket.RawData) => {
        try {
          const parsed = JSON.parse(raw.toString());
          if (parsed.type === expectedType) {
            clearTimeout(timer);
            ws.off('message', listener);
            resolve(parsed);
          }
        } catch {
          // ignore
        }
      };
      ws.on('message', listener);
    });
  }

  it('issues room-bound signed participant tokens and rejects tampered tokens', () => {
    const token = createBoardParticipantToken('AB23CD', 'bp_test_participant_1', env.JWT_SECRET);
    expect(verifyBoardParticipantToken(token, 'ab23cd', env.JWT_SECRET)).toEqual({
      valid: true,
      participantId: 'bp_test_participant_1',
    });
    // Cross-room token rejection
    expect(verifyBoardParticipantToken(token, 'ZZ99YY', env.JWT_SECRET).valid).toBe(false);
    // Tampered token rejection
    expect(verifyBoardParticipantToken(`${token}tampered`, 'AB23CD', env.JWT_SECRET).valid).toBe(false);
  });

  it('prevents non-host kicks, blocks kicked participant even if clientId is cleared, and keeps creator + separate peer unaffected', async () => {
    const createRes = await request(app).post('/api/board/rooms').send({
      title: 'Sec10HardenedBoard',
      template: 'blank',
      expiresInHours: 1,
    });
    expect(createRes.status).toBe(201);
    const { code, creatorToken } = createRes.body.data;
    createdBoardCodes.push(code);

    // Header auth succeeds cleanly WITHOUT query-token deprecation header; query-param emits deprecation header
    const headerGet = await request(app)
      .get(`/api/board/rooms/${code}`)
      .set('x-creator-token', creatorToken);
    expect(headerGet.status).toBe(200);
    expect(headerGet.body.data.isCreator).toBe(true);
    expect(headerGet.headers['x-n1-deprecated-auth']).toBeUndefined();

    const queryGet = await request(app).get(`/api/board/rooms/${code}?token=${encodeURIComponent(creatorToken)}`);
    expect(queryGet.status).toBe(200);
    expect(queryGet.headers['x-n1-deprecated-auth']).toBe('query-token');

    // Host connects cleanly without query tokens and authorizes inside JOIN payload
    const hostWs = new WebSocket(`ws://localhost:${port}/ws/board`);
    activeSockets.push(hostWs);
    hostWs.on('open', () => {
      hostWs.send(
        JSON.stringify({
          type: 'JOIN',
          roomCode: code,
          clientId: 'host_cli_1',
          creatorToken,
        })
      );
    });
    const hostState = await waitForWsMessage(hostWs, 'ROOM_STATE');
    expect(hostState.isCreator).toBe(true);
    expect(hostState.participantToken).toMatch(/^bp_/);

    // Legitimate innocent peer joins BEFORE kick & receives their own signed participantToken
    const peerWs = new WebSocket(`ws://localhost:${port}/ws/board?roomCode=${code}&clientId=peer_cli_ok&name=PeerOK`);
    activeSockets.push(peerWs);
    const peerState = await waitForWsMessage(peerWs, 'ROOM_STATE');
    const peerToken = peerState.participantToken as string;
    expect(peerToken).toMatch(/^bp_/);

    // Target bad guest joins
    const badGuestWs = new WebSocket(`ws://localhost:${port}/ws/board?roomCode=${code}&clientId=bad_cli_orig&name=BadGuest`);
    activeSockets.push(badGuestWs);
    const badState = await waitForWsMessage(badGuestWs, 'ROOM_STATE');
    const badUserId = badState.currentUser.id as string;
    const badParticipantToken = badState.participantToken as string;

    // Guest cannot kick peer or swap identity on open socket
    badGuestWs.send(JSON.stringify({ type: 'KICK_USER', targetUserId: peerState.currentUser.id }));
    const nonAdminErr = await waitForWsMessage(badGuestWs, 'ERROR');
    expect(nonAdminErr.message).toMatch(/admin|creator/i);

    // Host kicks BadGuest authoritatively
    const kickedNoticePromise = waitForWsMessage(badGuestWs, 'KICKED');
    hostWs.send(JSON.stringify({ type: 'KICK_USER', targetUserId: badUserId }));
    const kickedNotice = await kickedNoticePromise;
    expect(kickedNotice.type).toBe('KICKED');

    // 1) Rejoining WITH freshly cleared random clientId (simulating localStorage wipe on same IP) is BLOCKED!
    const wipedClientReconnect = new WebSocket(
      `ws://localhost:${port}/ws/board?roomCode=${code}&clientId=fresh_bypass_attempt`
    );
    activeSockets.push(wipedClientReconnect);
    const wipedKicked = await waitForWsMessage(wipedClientReconnect, 'KICKED');
    expect(wipedKicked.type).toBe('KICKED');

    // 2) Rejoining WITH kicked participantToken is BLOCKED!
    const tokenReconnect = new WebSocket(
      `ws://localhost:${port}/ws/board?roomCode=${code}&clientId=another_fresh_id`
    );
    activeSockets.push(tokenReconnect);
    tokenReconnect.on('open', () => {
      tokenReconnect.send(
        JSON.stringify({
          type: 'JOIN',
          roomCode: code,
          clientId: 'another_fresh_id',
          participantToken: badParticipantToken,
        })
      );
    });
    const tokenKicked = await waitForWsMessage(tokenReconnect, 'KICKED');
    expect(tokenKicked.type).toBe('KICKED');

    // 3) REST GET without valid creator/un-kicked participant token on kicked IP returns 403 USER_KICKED
    const blockedRest = await request(app)
      .get(`/api/board/rooms/${code}`)
      .set('x-client-id', 'fresh_rest_bypass');
    expect(blockedRest.status).toBe(403);
    expect(blockedRest.body.error.code).toBe('USER_KICKED');

    // 4) Host with creatorToken & innocent Peer with their distinct signed participantToken stay ALLOWED
    const hostRestOk = await request(app)
      .get(`/api/board/rooms/${code}`)
      .set('x-creator-token', creatorToken);
    expect(hostRestOk.status).toBe(200);

    const peerRestOk = await request(app)
      .get(`/api/board/rooms/${code}`)
      .set('x-client-id', 'peer_cli_ok')
      .set('x-board-participant-token', peerToken);
    expect(peerRestOk.status).toBe(200);
  });
});
