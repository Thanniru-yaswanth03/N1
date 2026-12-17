import http from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { WebSocket } from 'ws';
import { createApp } from '../src/app.js';
import { connectDatabase, disconnectDatabase } from '../src/database/connection.js';
import { Drop } from '../src/models/drop.model.js';
import { DropFile } from '../src/models/drop-file.model.js';
import { DuelRoom } from '../src/models/duel-room.model.js';
import {
  QUESTION_BANK,
  normalizeQuestionContentKey,
  sampleDuelQuestions,
} from '../src/services/duel-question-bank.js';
import { duelRoomService } from '../src/services/duel-room.service.js';
import { duelWebSocketManager } from '../src/websocket/duel.socket.js';

describe('Phase 20 Regression Suite: Drop View Limits, Unique Duel Questions & Rematch', () => {
  const app = createApp();
  const createdDropCodes: string[] = [];
  let server: http.Server;
  let port: number;
  const activeSockets: WebSocket[] = [];

  beforeAll(async () => {
    await connectDatabase();
    await Drop.deleteMany({});
    await DropFile.deleteMany({});
    await DuelRoom.deleteMany({});

    server = http.createServer(app);
    duelWebSocketManager.init(server);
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
    await new Promise<void>(resolve => server.close(() => resolve()));
    await Drop.deleteMany({ code: { $in: createdDropCodes } });
    await DuelRoom.deleteMany({});
    await disconnectDatabase();
  });

  describe('1. Drop Max View Limit & One-Opening Semantics', () => {
    const sampleTxtA = Buffer.from('File alpha payload for multi-file session download');
    const sampleTxtB = Buffer.from('File beta payload for multi-file session download');

    it('enforces max_views=1 across passphrase unlocks, blocks refresh/re-unlock, and preserves non-consuming meta/failed passwords', async () => {
      const passphrase = 'CorrectHorseBattery#1';
      const createRes = await request(app).post('/api/drop').send({
        drop_type: 'text',
        expiry: '1h',
        text_content: 'Strict one-opening secret message',
        password: passphrase,
        max_views: 1,
      });
      expect(createRes.status).toBe(201);
      const { code, deletionToken } = createRes.body;
      createdDropCodes.push(code);

      // OPTIONS preflight and /meta do not consume views
      const optRes = await request(app)
        .options(`/api/drop/${code}`)
        .set('Origin', 'http://localhost:3000')
        .set('Access-Control-Request-Method', 'GET');
      expect(optRes.status).toBe(204);

      const metaRes = await request(app).get(`/api/drop/${code}/meta`);
      expect(metaRes.status).toBe(200);
      expect(metaRes.body.data.viewCount).toBe(0);

      // Failed password unlock rejects 401 without consuming the 1 allowed view
      for (let i = 0; i < 2; i++) {
        const wrongRes = await request(app)
          .post(`/api/drop/${code}/unlock`)
          .send({ password: `WrongPass_${i}` });
        expect(wrongRes.status).toBe(401);
        expect(wrongRes.body.error.code).toBe('INVALID_PASSWORD');
      }

      const metaAfterFail = await request(app).get(`/api/drop/${code}/meta`);
      expect(metaAfterFail.body.data.viewCount).toBe(0);

      // Initial GET returns PASSWORD_LOCKED without consuming views
      const lockedRes = await request(app).get(`/api/drop/${code}`);
      expect(lockedRes.status).toBe(200);
      expect(lockedRes.body.data.status).toBe('PASSWORD_LOCKED');

      // Owner inspection via x-owner-token does not consume a view
      const ownerRes = await request(app)
        .get(`/api/drop/${code}`)
        .set('x-owner-token', deletionToken);
      expect(ownerRes.status).toBe(200);
      expect(ownerRes.body.data.isOwner).toBe(true);
      expect(ownerRes.body.data.viewCount).toBe(0);

      // First valid passphrase unlock succeeds and increments viewCount 0 -> 1
      const unlock1 = await request(app)
        .post(`/api/drop/${code}/unlock`)
        .send({ password: passphrase });
      expect(unlock1.status).toBe(200);
      expect(unlock1.headers['cache-control']).toContain('no-store');
      expect(unlock1.body.data.drop.textContent).toBe('Strict one-opening secret message');
      expect(unlock1.body.data.drop.viewCount).toBe(1);
      expect(unlock1.body.data.drop.maxViews).toBe(1);
      const tokenFromUnlock = unlock1.body.data.accessToken as string;

      // Refresh (GET without token) AND replay of unlock token against GET both reject 410 VIEW_LIMIT_REACHED
      const refreshGet = await request(app).get(`/api/drop/${code}`);
      expect(refreshGet.status).toBe(410);
      expect(refreshGet.body.error.code).toBe('VIEW_LIMIT_REACHED');

      const replayGet = await request(app)
        .get(`/api/drop/${code}`)
        .set('Authorization', `Bearer ${tokenFromUnlock}`);
      expect(replayGet.status).toBe(410);
      expect(replayGet.body.error.code).toBe('VIEW_LIMIT_REACHED');

      // Re-entering valid passphrase after exhaustion rejects cleanly with 410 VIEW_LIMIT_REACHED
      const unlock2 = await request(app)
        .post(`/api/drop/${code}/unlock`)
        .send({ password: passphrase });
      expect(unlock2.status).toBe(410);
      expect(unlock2.body.error.code).toBe('VIEW_LIMIT_REACHED');
    });

    it('prevents concurrent passphrase unlock requests from exceeding max_views=1', async () => {
      const passphrase = 'ConcurrentRacePass#99';
      const createRes = await request(app).post('/api/drop').send({
        drop_type: 'text',
        expiry: '1h',
        text_content: 'Race-protected confidential secret',
        password: passphrase,
        max_views: 1,
      });
      expect(createRes.status).toBe(201);
      const { code } = createRes.body;
      createdDropCodes.push(code);

      const results = await Promise.all(
        Array.from({ length: 5 }, () =>
          request(app).post(`/api/drop/${code}/unlock`).send({ password: passphrase })
        )
      );

      const successes = results.filter(r => r.status === 200);
      const rejected = results.filter(r => r.status === 410 && r.body?.error?.code === 'VIEW_LIMIT_REACHED');
      expect(successes).toHaveLength(1);
      expect(rejected).toHaveLength(4);

      const dropDoc = await Drop.findOne({ code });
      expect(dropDoc?.viewCount).toBe(1);
    });

    it('permits multi-file and ZIP downloads with download-scoped token while blocking a second unlock', async () => {
      const passphrase = 'FilesSessionPass#2';
      const createRes = await request(app)
        .post('/api/drop')
        .field('drop_type', 'files')
        .field('expiry', '1h')
        .field('password', passphrase)
        .field('max_views', '1')
        .attach('files', sampleTxtA, 'alpha.txt')
        .attach('files', sampleTxtB, 'beta.txt');

      expect(createRes.status).toBe(201);
      const { code } = createRes.body;
      createdDropCodes.push(code);

      const unlockRes = await request(app)
        .post(`/api/drop/${code}/unlock`)
        .send({ password: passphrase });
      expect(unlockRes.status).toBe(200);
      expect(unlockRes.body.data.drop.viewCount).toBe(1);

      const downloadToken = unlockRes.body.data.accessToken as string;
      const files = unlockRes.body.data.drop.files as Array<{ id: string }>;
      expect(files).toHaveLength(2);

      // Legitimate downloads inside the unlocked session succeed without exceeding view limit
      const dl1 = await request(app)
        .get(`/api/drop/${code}/download/${files[0]!.id}`)
        .set('Authorization', `Bearer ${downloadToken}`);
      expect(dl1.status).toBe(200);

      const dl2 = await request(app)
        .get(`/api/drop/${code}/download/${files[1]!.id}?token=${encodeURIComponent(downloadToken)}`);
      expect(dl2.status).toBe(200);

      const zipRes = await request(app)
        .get(`/api/drop/${code}/download-zip`)
        .set('Authorization', `Bearer ${downloadToken}`)
        .responseType('blob');
      expect(zipRes.status).toBe(200);
      expect(zipRes.headers['content-type']).toBe('application/zip');

      // Fresh second unlock / GET stays blocked
      const unlock2 = await request(app)
        .post(`/api/drop/${code}/unlock`)
        .send({ password: passphrase });
      expect(unlock2.status).toBe(410);
      expect(unlock2.body.error.code).toBe('VIEW_LIMIT_REACHED');
    });

    it('preserves passphrase Burn-After-Reading single-read destruction semantics', async () => {
      const passphrase = 'BurnSecretPass#3';
      const createRes = await request(app).post('/api/drop').send({
        drop_type: 'text',
        expiry: '1h',
        text_content: 'Ephemeral burn message',
        password: passphrase,
        burn_after_reading: true,
      });
      expect(createRes.status).toBe(201);
      const { code } = createRes.body;
      createdDropCodes.push(code);

      const firstUnlock = await request(app)
        .post(`/api/drop/${code}/unlock`)
        .send({ password: passphrase });
      expect(firstUnlock.status).toBe(200);
      expect(firstUnlock.body.data.drop.status).toBe('BURNED');
      expect(firstUnlock.body.data.drop.textContent).toBe('Ephemeral burn message');

      const secondUnlock = await request(app)
        .post(`/api/drop/${code}/unlock`)
        .send({ password: passphrase });
      expect(secondUnlock.status).toBe(410);
      expect(secondUnlock.body.error.code).toBe('DROP_BURNED');
    });
  });

  describe('2. Duel Unique Question Selection & Shorter Round Handling', () => {
    it('samples strictly unique Java and mixed questions without replacement or content duplicates', () => {
      for (const cat of ['java', 'python', 'javascript', 'sql'] as const) {
        const sampled = sampleDuelQuestions(cat, 'mixed', 10);
        expect(sampled).toHaveLength(10);
        const uniqueIds = new Set(sampled.map(q => q.id));
        const uniqueContent = new Set(sampled.map(q => normalizeQuestionContentKey(q)));
        expect(uniqueIds.size).toBe(10);
        expect(uniqueContent.size).toBe(10);
        expect(sampled.every(q => q.category === cat)).toBe(true);
      }
    });

    it('deduplicates questions by normalized content even when distinct IDs exist', () => {
      const syntheticBank = [
        {
          id: 'dup-a',
          category: 'java' as const,
          difficulty: 'easy' as const,
          question: '  What  is   polymorphism in Java? ',
          options: ['A', 'B', 'C', 'D'] as [string, string, string, string],
          correctOption: 0,
          explanation: 'Test',
        },
        {
          id: 'dup-b',
          category: 'java' as const,
          difficulty: 'easy' as const,
          question: 'what is polymorphism in java?',
          options: ['A', 'B', 'C', 'D'] as [string, string, string, string],
          correctOption: 0,
          explanation: 'Test',
        },
      ];
      const sampled = sampleDuelQuestions('java', 'easy', 5, syntheticBank);
      expect(sampled).toHaveLength(1);
    });

    it('returns a clearly communicated shorter round without repeats when filtered pool is smaller than requested', async () => {
      const hardJavaCount = QUESTION_BANK.filter(
        q => q.category === 'java' && q.difficulty === 'hard'
      ).length;
      const { room } = await duelRoomService.createRoom({
        category: 'java',
        difficulty: 'hard',
        questionCount: 15,
        hostName: 'JavaChallenger',
      });

      expect(room.questionCount).toBe(hardJavaCount);
      expect(room.questionCount).toBeLessThan(15);
      expect(room.requestedQuestionCount).toBe(15);

      const summary = duelRoomService.toRoomSummary(room);
      expect(summary.questionCount).toBe(hardJavaCount);
      expect(summary.requestedQuestionCount).toBe(15);
      expect(room.questions.every(q => q.category === 'java' && q.difficulty === 'hard')).toBe(true);
      expect(new Set(room.questions.map(q => q.id)).size).toBe(hardJavaCount);
    });
  });

  describe('3. Duel Synchronized Two-Player Rematch Lifecycle', () => {
    function waitForWsMessage(ws: WebSocket, type: string, timeoutMs = 4000): Promise<Record<string, unknown>> {
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          reject(new Error(`Timed out waiting for WS message "${type}"`));
        }, timeoutMs);
        const listener = (raw: Buffer | string) => {
          try {
            const msg = JSON.parse(raw.toString()) as Record<string, unknown>;
            if (msg['type'] === type) {
              clearTimeout(timer);
              ws.off('message', listener);
              resolve(msg);
            }
          } catch {
            // ignore
          }
        };
        ws.on('message', listener);
      });
    }

    function connectAndExpect(
      roomCode: string,
      token: string,
      initialType: string,
      timeoutMs = 5000
    ): Promise<{ ws: WebSocket; firstMsg: Record<string, unknown> }> {
      return new Promise((resolve, reject) => {
        const url = `ws://localhost:${port}/ws/duel?roomCode=${encodeURIComponent(roomCode)}&token=${encodeURIComponent(token)}`;
        const ws = new WebSocket(url);
        activeSockets.push(ws);

        const timer = setTimeout(() => {
          reject(new Error(`Timed out waiting for initial WS message "${initialType}"`));
        }, timeoutMs);

        const listener = (raw: Buffer | string) => {
          try {
            const msg = JSON.parse(raw.toString()) as Record<string, unknown>;
            if (msg['type'] === initialType) {
              clearTimeout(timer);
              ws.off('message', listener);
              resolve({ ws, firstMsg: msg });
            }
          } catch {
            // ignore
          }
        };

        ws.on('message', listener);
        ws.on('error', err => {
          clearTimeout(timer);
          reject(err);
        });
      });
    }

    it('preserves authenticated players and nicknames across rematch without duplicate room creation', async () => {
      const created = await duelRoomService.createRoom({
        category: 'java',
        difficulty: 'mixed',
        questionCount: 3,
        hostName: 'HostAlice',
      });
      const joined = await duelRoomService.joinRoom(created.room.code, 'GuestBob');

      // Mark round finished directly to enter rematch state deterministically
      await DuelRoom.updateOne(
        { code: created.room.code },
        {
          $set: {
            status: 'FINISHED',
            'host.isFinished': true,
            'host.score': 250,
            'opponent.isFinished': true,
            'opponent.score': 150,
          },
        }
      );

      const [{ ws: hostWs }, { ws: guestWs }] = await Promise.all([
        connectAndExpect(created.room.code, created.hostToken, 'MATCH_FINISHED'),
        connectAndExpect(created.room.code, joined.token, 'MATCH_FINISHED'),
      ]);

      const offeredPromise = waitForWsMessage(guestWs, 'REMATCH_OFFERED');
      hostWs.send(JSON.stringify({ type: 'REQUEST_REMATCH' }));
      await offeredPromise;

      const hostAcceptedP = waitForWsMessage(hostWs, 'REMATCH_ACCEPTED');
      const guestAcceptedP = waitForWsMessage(guestWs, 'REMATCH_ACCEPTED');

      // Send duplicate ACCEPT_REMATCH back-to-back to ensure idempotent single room creation
      guestWs.send(JSON.stringify({ type: 'ACCEPT_REMATCH' }));
      guestWs.send(JSON.stringify({ type: 'ACCEPT_REMATCH' }));

      const [hostAcc, guestAcc] = await Promise.all([hostAcceptedP, guestAcceptedP]);
      const nextCode = hostAcc['nextRoomCode'] as string;
      const hostNextToken = hostAcc['sessionToken'] as string;
      const guestNextToken = guestAcc['sessionToken'] as string;

      expect(nextCode).toMatch(/^[A-Z0-9]{6}$/);
      expect(nextCode).not.toBe(created.room.code);
      expect(guestAcc['nextRoomCode']).toBe(nextCode);
      expect(hostNextToken).toBeDefined();
      expect(guestNextToken).toBeDefined();
      expect(hostNextToken).not.toBe(guestNextToken);

      hostWs.close();
      guestWs.close();

      // Reconnect both players into the new rematch room without calling /join or entering nicknames
      const [{ ws: hostWs2, firstMsg: hostLobby2 }, { ws: guestWs2, firstMsg: guestLobby2 }] =
        await Promise.all([
          connectAndExpect(nextCode, hostNextToken, 'LOBBY_STATE'),
          connectAndExpect(nextCode, guestNextToken, 'LOBBY_STATE'),
        ]);

      const matchStartHostP = waitForWsMessage(hostWs2, 'MATCH_START', 6000);
      const matchStartGuestP = waitForWsMessage(guestWs2, 'MATCH_START', 6000);

      const hostUser2 = hostLobby2['currentUser'] as { name: string; isHost: boolean; score: number };
      const guestUser2 = guestLobby2['currentUser'] as { name: string; isHost: boolean; score: number };
      expect(hostUser2.name).toBe('HostAlice');
      expect(hostUser2.isHost).toBe(true);
      expect(hostUser2.score).toBe(0);
      expect(guestUser2.name).toBe('GuestBob');
      expect(guestUser2.isHost).toBe(false);
      expect(guestUser2.score).toBe(0);

      // Wait for synchronized match start in rematch room and verify shared questions have no answers leaked
      const [matchStartHost, matchStartGuest] = await Promise.all([
        matchStartHostP,
        matchStartGuestP,
      ]);
      const qsHost = matchStartHost['questions'] as Array<{ id: string; correctOption?: number }>;
      const qsGuest = matchStartGuest['questions'] as Array<{ id: string }>;
      expect(qsHost.map(q => q.id)).toEqual(qsGuest.map(q => q.id));
      expect(qsHost[0]?.correctOption).toBeUndefined();

      hostWs2.close();
      guestWs2.close();
    });
  });
});
