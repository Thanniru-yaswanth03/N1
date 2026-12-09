import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import http from 'http';
import request from 'supertest';
import { WebSocket } from 'ws';
import { createApp } from '../src/app.js';
import { buildApiEnv } from '../src/config/env.js';
import { validateMagicBytes } from '../src/security/magic-bytes.js';
import { connectDatabase, disconnectDatabase } from '../src/database/connection.js';
import { DuelRoom } from '../src/models/duel-room.model.js';
import { BoardRoomModel } from '../src/models/board-room.model.js';
import { Drop } from '../src/models/drop.model.js';
import { DropFile } from '../src/models/drop-file.model.js';
import { duelWebSocketManager } from '../src/websocket/duel.socket.js';
import { boardWebSocketManager } from '../src/websocket/board.socket.js';
import { storageService } from '../src/services/storage.service.js';

describe('N1 2.0 Phase 01: Security & Integrity Regression Suite', () => {
  let server: http.Server;
  let port: number;
  let app: ReturnType<typeof createApp>;
  const activeSockets: WebSocket[] = [];
  const createdDropCodes: string[] = [];
  const createdBoardCodes: string[] = [];

  const samplePngBuffer = Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
    0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
    0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4, 0x89,
  ]);

  beforeAll(async () => {
    await connectDatabase();
    app = createApp();
    server = http.createServer(app);
    duelWebSocketManager.init(server);
    boardWebSocketManager.init(server);

    await new Promise<void>(resolve => {
      server.listen(0, () => {
        const addr = server.address();
        if (typeof addr === 'object' && addr) {
          port = addr.port;
        }
        resolve();
      });
    });
  });

  afterAll(async () => {
    for (const ws of activeSockets) {
      try {
        ws.terminate();
      } catch {
        // ignore
      }
    }
    duelWebSocketManager.closeAll();
    await boardWebSocketManager.closeAll();
    await new Promise<void>(resolve => server.close(() => resolve()));

    if (createdDropCodes.length > 0) {
      const drops = await Drop.find({ code: { $in: createdDropCodes } });
      const dropIds = drops.map(d => d._id);
      const files = await DropFile.find({ dropId: { $in: dropIds } });
      for (const file of files) {
        await storageService.deleteFile(file.filePath);
      }
      await DropFile.deleteMany({ dropId: { $in: dropIds } });
      await Drop.deleteMany({ code: { $in: createdDropCodes } });
    }
    if (createdBoardCodes.length > 0) {
      await BoardRoomModel.deleteMany({ code: { $in: createdBoardCodes } });
    }
    await DuelRoom.deleteMany({ 'host.name': /^Phase01/ });
    await disconnectDatabase();
  });

  interface WsMessageData {
    type?: string;
    message?: string;
    sessionToken?: string;
    isCreator?: boolean;
    success?: boolean;
    nextRoomCode?: string;
    results?: unknown;
    questions?: unknown[];
    currentUser?: { id?: string; isHost?: boolean; name?: string };
    [key: string]: unknown;
  }

  function waitForWsMessage(
    ws: WebSocket,
    type: string,
    timeoutMs: number = 4000,
    predicate?: (msg: WsMessageData) => boolean
  ): Promise<WsMessageData> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        ws.off('message', listener);
        reject(new Error(`Timed out waiting for message type "${type}"`));
      }, timeoutMs);

      const listener = (data: Buffer | string) => {
        try {
          const parsed = JSON.parse(data.toString());
          if (parsed.type === type && (!predicate || predicate(parsed))) {
            clearTimeout(timer);
            ws.off('message', listener);
            resolve(parsed);
          }
        } catch {
          // ignore invalid frames
        }
      };

      ws.on('message', listener);
    });
  }

  describe('SEC-04: Production Env Validation & Health Fail-Fast', () => {
    it('throws in production when required security configuration uses defaults or is missing', () => {
      expect(() =>
        buildApiEnv({
          NODE_ENV: 'production',
          JWT_SECRET: 'dev_fallback_secret_for_n1_drop_key_32chars_zero_cost',
          ADMIN_PASSWORD: 'StrongAdminPassword123!',
          ADMIN_API_KEY: 'a'.repeat(32),
          MONGODB_URI: 'mongodb://127.0.0.1:27017/n1_drop',
        })
      ).toThrow(/JWT_SECRET/);

      expect(() =>
        buildApiEnv({
          NODE_ENV: 'production',
          JWT_SECRET: 'b'.repeat(40),
          ADMIN_PASSWORD: 'short',
          ADMIN_API_KEY: 'a'.repeat(32),
          MONGODB_URI: 'mongodb://127.0.0.1:27017/n1_drop',
        })
      ).toThrow(/ADMIN_PASSWORD/);

      expect(() =>
        buildApiEnv({
          NODE_ENV: 'production',
          JWT_SECRET: 'b'.repeat(40),
          ADMIN_PASSWORD: 'StrongAdminPassword123!',
          ADMIN_API_KEY: 'dev_only_key',
          MONGODB_URI: 'mongodb://127.0.0.1:27017/n1_drop',
        })
      ).toThrow(/ADMIN_API_KEY/);

      expect(() =>
        buildApiEnv({
          NODE_ENV: 'production',
          JWT_SECRET: 'b'.repeat(40),
          ADMIN_PASSWORD: 'StrongAdminPassword123!',
          ADMIN_API_KEY: 'a'.repeat(32),
          MONGODB_URI: '',
        })
      ).toThrow(/MONGODB_URI/);
    });

    it('succeeds in production when strong non-default secrets and URI are provided', () => {
      const cfg = buildApiEnv({
        NODE_ENV: 'production',
        JWT_SECRET: 'c'.repeat(48),
        ADMIN_PASSWORD: 'StrongAdminPassword123!',
        ADMIN_API_KEY: 'd'.repeat(32),
        MONGODB_URI: 'mongodb://127.0.0.1:27017/n1_drop',
        TOMBSTONE_RETENTION_SECONDS: '0',
      });
      expect(cfg.NODE_ENV).toBe('production');
      expect(cfg.TOMBSTONE_RETENTION_SECONDS).toBe(0);
    });
  });

  describe('SEC-06: Short-Buffer & Malicious Text Upload Validation', () => {
    it('rejects <4-byte MZ/null/control executables spoofed as .txt and accepts valid UTF-8 .txt', () => {
      expect(validateMagicBytes(Buffer.from('MZ'), '.txt').valid).toBe(false);
      expect(validateMagicBytes(Buffer.from('\x00\x01\x02'), '.txt').valid).toBe(false);
      expect(validateMagicBytes(Buffer.from([0x7f, 0x45, 0x4c]), '.txt').valid).toBe(false);
      expect(validateMagicBytes(Buffer.from([0xff, 0xfe]), '.txt').valid).toBe(false);
      expect(validateMagicBytes(Buffer.from('A\x07B'), '.txt').valid).toBe(false);
      expect(validateMagicBytes(Buffer.from('Hi'), '.txt').valid).toBe(true);
      expect(validateMagicBytes(Buffer.from('UTF-8 café 🚀'), '.txt').valid).toBe(true);
    });
  });

  describe('SEC-01: Duel Credential Separation, Hijack Defense & Lifecycle Guards', () => {
    it('separates public player IDs from bearer session tokens in REST & WS and blocks hijacks', async () => {
      const createRes = await request(app).post('/api/duel/rooms').send({
        category: 'javascript',
        difficulty: 'easy',
        questionCount: 5,
        hostName: 'Phase01Host',
      });
      expect(createRes.status).toBe(201);
      const { code, hostToken, hostPlayer } = createRes.body.data;
      expect(hostPlayer.id).toMatch(/^host_/);
      expect(hostToken).toMatch(/^dt_/);
      expect(hostPlayer.id).not.toBe(hostToken);

      const getRes = await request(app).get(`/api/duel/rooms/${code}`);
      expect(getRes.status).toBe(200);
      expect(getRes.body.data.host.id).toBe(hostPlayer.id);
      expect(JSON.stringify(getRes.body.data)).not.toContain(hostToken);
      expect(getRes.body.data.hostTokenHash).toBeUndefined();

      // Unauthorized socket using public hostPlayer.id instead of secret hostToken must not take host seat
      const impersonatorWs = new WebSocket(
        `ws://localhost:${port}/ws/duel?roomCode=${code}&token=${encodeURIComponent(hostPlayer.id)}&playerName=Attacker`
      );
      activeSockets.push(impersonatorWs);
      const errMsg = await waitForWsMessage(impersonatorWs, 'ERROR');
      expect(errMsg.message).toMatch(/unauthorized|invalid/i);

      // Legitimate host connects using hostToken
      const hostWs = new WebSocket(`ws://localhost:${port}/ws/duel?roomCode=${code}&token=${encodeURIComponent(hostToken)}`);
      activeSockets.push(hostWs);
      const hostLobby = await waitForWsMessage(hostWs, 'LOBBY_STATE');
      expect(hostLobby.currentUser.isHost).toBe(true);
      expect(hostLobby.currentUser.id).toBe(hostPlayer.id);

      // Opponent joins openly and receives private sessionToken
      const oppWs = new WebSocket(`ws://localhost:${port}/ws/duel?roomCode=${code}&playerName=Phase01Opp`);
      activeSockets.push(oppWs);
      const oppLobby = await waitForWsMessage(oppWs, 'LOBBY_STATE');
      const oppToken = oppLobby.sessionToken as string;
      expect(oppToken).toMatch(/^dt_/);
      expect(oppLobby.currentUser.id).toMatch(/^opp_/);

      // Host must NOT be told opponent's sessionToken
      expect(JSON.stringify(hostLobby)).not.toContain(oppToken);

      // Third player trying to hijack occupied opponent slot fails
      const intruderWs = new WebSocket(`ws://localhost:${port}/ws/duel?roomCode=${code}&playerName=Intruder`);
      activeSockets.push(intruderWs);
      const intruderErr = await waitForWsMessage(intruderWs, 'ERROR');
      expect(intruderErr.message).toMatch(/full|unauthorized|started/i);

      // Early ACCEPT_REMATCH before finish fails safely
      oppWs.send(JSON.stringify({ type: 'ACCEPT_REMATCH' }));
      const earlyRematchErr = await waitForWsMessage(oppWs, 'ERROR');
      expect(earlyRematchErr.message).toMatch(/finished/i);

      // Wait for MATCH_START
      const matchStart = await waitForWsMessage(hostWs, 'MATCH_START', 5000);
      expect(matchStart.questions.length).toBe(5);

      // Finish match via opponent submitting all 5 answers & host submitting all 5 answers
      for (let i = 0; i < 5; i++) {
        hostWs.send(JSON.stringify({ type: 'SUBMIT_ANSWER', questionIndex: i, selectedOption: 0 }));
        oppWs.send(JSON.stringify({ type: 'SUBMIT_ANSWER', questionIndex: i, selectedOption: 0 }));
      }
      const finishMsg = await waitForWsMessage(hostWs, 'MATCH_FINISHED', 4000);
      expect(finishMsg.results).toBeDefined();

      // Rematch gate: initiator cannot accept own offer, opponent can accept
      hostWs.send(JSON.stringify({ type: 'REQUEST_REMATCH' }));
      await waitForWsMessage(oppWs, 'REMATCH_OFFERED');

      hostWs.send(JSON.stringify({ type: 'ACCEPT_REMATCH' }));
      const selfAcceptErr = await waitForWsMessage(hostWs, 'ERROR');
      expect(selfAcceptErr.message).toMatch(/no pending rematch request/i);

      oppWs.send(JSON.stringify({ type: 'ACCEPT_REMATCH' }));
      const rematchAccepted = await waitForWsMessage(oppWs, 'REMATCH_ACCEPTED');
      expect(rematchAccepted.nextRoomCode).toMatch(/^[A-Z0-9]{6}$/);

      // Reconnecting opponent with real token on finished room succeeds cleanly
      oppWs.close();
      const oppReconnectWs = new WebSocket(
        `ws://localhost:${port}/ws/duel?roomCode=${code}&token=${encodeURIComponent(oppToken)}`
      );
      activeSockets.push(oppReconnectWs);
      const reconnectLobby = await waitForWsMessage(oppReconnectWs, 'LOBBY_STATE');
      expect(reconnectLobby.currentUser.isHost).toBe(false);
    });
  });

  describe('SEC-03: Board Authorization & Persistence Across REST + WS', () => {
    it('enforces creator-only locks on PUT/clear REST endpoints, CLAIM_HOST WS, and persists ELEMENT_CHANGE', async () => {
      const createRes = await request(app).post('/api/board/rooms').send({
        title: 'Phase01Sec03Board',
        template: 'blank',
        expiresInHours: 1,
      });
      expect(createRes.status).toBe(201);
      const { code, creatorToken } = createRes.body.data;
      createdBoardCodes.push(code);

      // Host connects via WS and locks participant editing
      const hostWs = new WebSocket(
        `ws://localhost:${port}/ws/board?roomCode=${code}&clientId=p01_host&token=${encodeURIComponent(creatorToken)}&name=Host`
      );
      activeSockets.push(hostWs);
      const hostState = await waitForWsMessage(hostWs, 'ROOM_STATE');
      expect(hostState.isCreator).toBe(true);

      hostWs.send(JSON.stringify({ type: 'TOGGLE_PERMISSIONS', allowParticipantEditing: false }));
      await waitForWsMessage(hostWs, 'PERMISSIONS_UPDATED');

      // Anonymous guest tries REST PUT /elements & POST /clear without creatorToken -> 403
      const blockedPut = await request(app)
        .put(`/api/board/rooms/${code}/elements?clientId=intruder`)
        .send({ elements: [] });
      expect(blockedPut.status).toBe(403);

      const blockedClear = await request(app).post(`/api/board/rooms/${code}/clear?clientId=intruder`);
      expect(blockedClear.status).toBe(403);

      // Guest connects via WS, tries invalid CLAIM_HOST, then tries STOP_PRESENTING -> ERROR
      const guestWs = new WebSocket(
        `ws://localhost:${port}/ws/board?roomCode=${code}&clientId=p01_guest&name=Guest`
      );
      activeSockets.push(guestWs);
      await waitForWsMessage(guestWs, 'ROOM_STATE');

      guestWs.send(JSON.stringify({ type: 'CLAIM_HOST', token: 'wrong_token' }));
      const claimErr = await waitForWsMessage(guestWs, 'ERROR');
      expect(claimErr.message).toMatch(/invalid host/i);

      guestWs.send(JSON.stringify({ type: 'STOP_PRESENTING' }));
      const stopErr = await waitForWsMessage(guestWs, 'ERROR');
      expect(stopErr.message).toMatch(/host|admin/i);

      // Host draws element via ELEMENT_CHANGE; verify persisted in MongoDB even immediately
      hostWs.send(
        JSON.stringify({
          type: 'ELEMENT_CHANGE',
          action: 'add',
          element: {
            id: 'elem_phase01_1',
            type: 'rect',
            x: 20,
            y: 30,
            width: 120,
            height: 80,
            color: '#06b6d4',
            strokeWidth: 2,
            zIndex: 1,
            updatedAt: Date.now(),
          },
        })
      );
      await waitForWsMessage(guestWs, 'ELEMENT_SYNC');

      // Valid CLAIM_HOST with real creatorToken upgrades guest safely
      guestWs.send(JSON.stringify({ type: 'CLAIM_HOST', token: creatorToken }));
      const claimOk = await waitForWsMessage(guestWs, 'HOST_CLAIMED');
      expect(claimOk.success).toBe(true);

      // Wait for 2s debounced persistence and verify REST GET contains element (and does not leak creatorToken)
      await new Promise(r => setTimeout(r, 2300));
      const roomGet = await request(app).get(`/api/board/rooms/${code}`);
      expect(roomGet.status).toBe(200);
      expect(roomGet.body.data.elements.some((el: { id?: string }) => el.id === 'elem_phase01_1')).toBe(true);
      expect(JSON.stringify(roomGet.body.data)).not.toContain(creatorToken);

      // Creator with valid x-creator-token CAN clear via REST even while locked
      const allowedClear = await request(app)
        .post(`/api/board/rooms/${code}/clear`)
        .set('x-creator-token', creatorToken);
      expect(allowedClear.status).toBe(200);
    });
  });

  describe('Drop Burn-After-Reading Multi-File Cleanup', () => {
    it('destroys multi-file burnAfterReading drop cleanly after serving ZIP', async () => {
      const uploadRes = await request(app)
        .post('/api/drop')
        .field('drop_type', 'files')
        .field('expiry', '1h')
        .field('burn_after_reading', 'true')
        .attach('files', samplePngBuffer, 'a.png')
        .attach('files', samplePngBuffer, 'b.png');
      expect(uploadRes.status).toBe(201);
      const { code } = uploadRes.body.data;
      createdDropCodes.push(code);

      const zipRes = await request(app).get(`/api/drop/${code}/download-zip`);
      expect(zipRes.status).toBe(200);

      // Wait briefly for async res.on('finish') finalizeBurnedDrop
      await new Promise(r => setTimeout(r, 250));

      const afterDrop = await Drop.findOne({ code });
      expect(afterDrop?.status).toBe('burned');
      expect(afterDrop?.fileCount).toBe(0);
      expect(afterDrop?.totalSizeBytes).toBe(0);

      const remainingFiles = await DropFile.countDocuments({ dropId: afterDrop?._id });
      expect(remainingFiles).toBe(0);

      const secondGet = await request(app).get(`/api/drop/${code}`);
      expect(secondGet.status).toBe(410);
    });
  });
});
