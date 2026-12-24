import http from 'node:http';
import WebSocket from 'ws';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { connectDatabase, disconnectDatabase } from '../src/database/connection.js';
import { BoardRoomModel } from '../src/models/board-room.model.js';
import { boardWebSocketManager } from '../src/websocket/board.socket.js';

interface VoiceParticipantSnapshot {
  userId: string;
  muted: boolean;
  speakRestricted: boolean;
  listenOnly: boolean;
}

interface BoardWsMessage {
  type: string;
  reason?: string;
  fromUserId?: string;
  signalType?: string;
  currentUser?: { id: string };
  voiceState?: {
    enabled: boolean;
    maxParticipants: number;
    participants: VoiceParticipantSnapshot[];
  };
  element?: { id: string };
  message?: { text: string };
}

function waitForMsg<T extends BoardWsMessage = BoardWsMessage>(
  ws: WebSocket,
  predicate: (m: BoardWsMessage) => boolean,
  timeoutMs = 4000
): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error(`Timed out waiting for WS message (${timeoutMs}ms)`));
    }, timeoutMs);
    const onMessage = (raw: WebSocket.RawData) => {
      try {
        const parsed = JSON.parse(raw.toString());
        if (predicate(parsed)) {
          cleanup();
          resolve(parsed as T);
        }
      } catch {
        // ignore
      }
    };
    const cleanup = () => {
      clearTimeout(timer);
      ws.off('message', onMessage);
    };
    ws.on('message', onMessage);
  });
}

async function openBoardClient(
  port: number,
  roomCode: string,
  opts: { name: string; creatorToken?: string; clientId: string }
): Promise<{ ws: WebSocket; userId: string }> {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws/board`);
  await new Promise<void>((resolve, reject) => {
    ws.once('open', () => resolve());
    ws.once('error', err => reject(err));
  });
  const roomStatePromise = waitForMsg(ws, m => m.type === 'ROOM_STATE');
  ws.send(
    JSON.stringify({
      type: 'JOIN',
      roomCode,
      userName: opts.name,
      creatorToken: opts.creatorToken,
      clientId: opts.clientId,
    })
  );
  const state = await roomStatePromise;
  return { ws, userId: state.currentUser!.id };
}

describe('Phase 41 — Study Board Live Voice Chat Signaling, Limits & Host Enforcement', () => {
  let server: http.Server;
  let port: number;
  let app: ReturnType<typeof createApp>;
  const openSockets: WebSocket[] = [];
  const createdBoardCodes: string[] = [];

  beforeAll(async () => {
    await connectDatabase();
    app = createApp();
    server = http.createServer(app);
    boardWebSocketManager.init(server);
    await new Promise<void>(resolve => {
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        port = typeof addr === 'object' && addr ? addr.port : 0;
        resolve();
      });
    });
  }, 30000);

  afterAll(async () => {
    for (const s of openSockets) {
      try {
        s.terminate();
      } catch {
        // ignore
      }
    }
    if (createdBoardCodes.length > 0) {
      await BoardRoomModel.deleteMany({ code: { $in: createdBoardCodes } });
    }
    await boardWebSocketManager.closeAll();
    await new Promise<void>(resolve => server.close(() => resolve()));
    await disconnectDatabase();
  }, 20000);

  it('enforces 5-person voice limit atomically, allows duplicate idempotent join, frees slots, and lets 6th user draw on board', async () => {
    const createRes = await request(app)
      .post('/api/board/rooms')
      .send({ title: 'Voice Cap Test', template: 'blank', expiresInHours: 1 })
      .expect(201);
    const { code, creatorToken } = createRes.body.data;
    createdBoardCodes.push(code);

    const clients: Array<{ ws: WebSocket; userId: string }> = [];
    for (let i = 0; i < 6; i++) {
      const c = await openBoardClient(port, code, {
        name: `User${i + 1}`,
        creatorToken: i === 0 ? creatorToken : undefined,
        clientId: `vcap_cl_${i}_${Date.now()}`,
      });
      clients.push(c);
      openSockets.push(c.ws);
    }

    // First 4 join voice (host counts as 1; 4th is listen-only and still counts!)
    for (let i = 0; i < 4; i++) {
      const p = waitForMsg(clients[i]!.ws, m => m.type === 'VOICE_STATE' && m.voiceState?.participants.length === i + 1);
      clients[i]!.ws.send(JSON.stringify({ type: 'VOICE_JOIN', listenOnly: i === 3 }));
      const st = await p;
      expect(st.voiceState!.maxParticipants).toBe(5);
      // Everyone starts muted by default
      expect(st.voiceState!.participants.every(x => x.muted === true)).toBe(true);
    }

    // Duplicate join by host updates state without consuming a 5th slot
    const dupStateP = waitForMsg(clients[0]!.ws, m => m.type === 'VOICE_STATE');
    clients[0]!.ws.send(JSON.stringify({ type: 'VOICE_JOIN', listenOnly: false }));
    const dupState = await dupStateP;
    expect(dupState.voiceState!.participants.length).toBe(4);

    // Simultaneous race for the 5th (last) slot between User5 and User6!
    const p5Result = Promise.race([
      waitForMsg(
        clients[4]!.ws,
        m =>
          m.type === 'VOICE_STATE' &&
          Boolean(m.voiceState?.participants.some(p => p.userId === clients[4]!.userId))
      ).then(() => 'JOINED' as const),
      waitForMsg(clients[4]!.ws, m => m.type === 'VOICE_REJECTED' && m.reason === 'ROOM_FULL').then(
        () => 'FULL' as const
      ),
    ]);
    const p6Result = Promise.race([
      waitForMsg(
        clients[5]!.ws,
        m =>
          m.type === 'VOICE_STATE' &&
          Boolean(m.voiceState?.participants.some(p => p.userId === clients[5]!.userId))
      ).then(() => 'JOINED' as const),
      waitForMsg(clients[5]!.ws, m => m.type === 'VOICE_REJECTED' && m.reason === 'ROOM_FULL').then(
        () => 'FULL' as const
      ),
    ]);
    clients[4]!.ws.send(JSON.stringify({ type: 'VOICE_JOIN' }));
    clients[5]!.ws.send(JSON.stringify({ type: 'VOICE_JOIN' }));
    const [r5, r6] = await Promise.all([p5Result, p6Result]);
    expect([r5, r6].sort()).toEqual(['FULL', 'JOINED']);

    // Identify the rejected (6th) user so we verify they can still draw on the Study Board!
    const rejectedClient = r5 === 'FULL' ? clients[4]! : clients[5]!;
    const drawSyncP = waitForMsg(clients[0]!.ws, m => m.type === 'ELEMENT_SYNC' && m.element?.id === 'el_voice_6th');
    rejectedClient.ws.send(
      JSON.stringify({
        type: 'ELEMENT_CHANGE',
        action: 'add',
        element: {
          id: 'el_voice_6th',
          type: 'shape',
          x: 10,
          y: 10,
          width: 40,
          height: 40,
          color: '#ff7138',
          strokeWidth: 2,
          zIndex: 1,
          updatedAt: Date.now(),
        },
      })
    );
    const drawSync = await drawSyncP;
    expect(drawSync.element!.id).toBe('el_voice_6th');

    // Relay offer signal strictly between active voice peers (User1 -> User2)
    const sigP = waitForMsg(clients[1]!.ws, m => m.type === 'VOICE_SIGNAL');
    clients[0]!.ws.send(
      JSON.stringify({
        type: 'VOICE_SIGNAL',
        targetUserId: clients[1]!.userId,
        signalType: 'offer',
        sdp: 'v=0\r\no=- 1 1 IN IP4 127.0.0.1\r\n',
      })
    );
    const sig = await sigP;
    expect(sig.fromUserId).toBe(clients[0]!.userId);
    expect(sig.signalType).toBe('offer');

    // Leaving voice frees a slot cleanly
    const freedP = waitForMsg(clients[0]!.ws, m => m.type === 'VOICE_STATE' && m.voiceState?.participants.length === 4);
    clients[1]!.ws.send(JSON.stringify({ type: 'VOICE_LEAVE' }));
    const freed = await freedP;
    expect(freed.voiceState!.participants.length).toBe(4);
  });

  it('enforces host-only voice moderation, speaking restrictions without remote unmute, and voice removal without board kick', async () => {
    const createRes = await request(app)
      .post('/api/board/rooms')
      .send({ title: 'Voice Mod Test', template: 'blank', expiresInHours: 1 })
      .expect(201);
    const { code, creatorToken } = createRes.body.data;
    createdBoardCodes.push(code);

    const host = await openBoardClient(port, code, {
      name: 'HostA',
      creatorToken,
      clientId: `vmod_host_${Date.now()}`,
    });
    const guest = await openBoardClient(port, code, {
      name: 'GuestB',
      clientId: `vmod_guest_${Date.now()}`,
    });
    openSockets.push(host.ws, guest.ws);

    const joinedP = waitForMsg(host.ws, m => m.type === 'VOICE_STATE' && m.voiceState?.participants.length === 2);
    host.ws.send(JSON.stringify({ type: 'VOICE_JOIN' }));
    guest.ws.send(JSON.stringify({ type: 'VOICE_JOIN' }));
    await joinedP;

    // Non-host attempting moderation must fail with UNAUTHORIZED
    const unauthP = waitForMsg(guest.ws, m => m.type === 'VOICE_REJECTED' && m.reason === 'UNAUTHORIZED');
    guest.ws.send(JSON.stringify({ type: 'VOICE_HOST_MUTE', targetUserId: host.userId }));
    await unauthP;

    // Guest unmutes self -> host mutes guest
    const unmutedP = waitForMsg(host.ws, m => m.type === 'VOICE_STATE' && m.voiceState?.participants.find(x => x.userId === guest.userId)?.muted === false);
    guest.ws.send(JSON.stringify({ type: 'VOICE_SET_SELF_STATE', muted: false }));
    await unmutedP;

    const hostMutedP = waitForMsg(guest.ws, m => m.type === 'VOICE_HOST_MUTED');
    host.ws.send(JSON.stringify({ type: 'VOICE_HOST_MUTE', targetUserId: guest.userId }));
    await hostMutedP;

    // Host restricts speaking -> guest cannot unmute
    const restrictStateP = waitForMsg(guest.ws, m => m.type === 'VOICE_STATE' && m.voiceState?.participants.find(x => x.userId === guest.userId)?.speakRestricted === true);
    host.ws.send(JSON.stringify({ type: 'VOICE_HOST_SET_RESTRICT', targetUserId: guest.userId, restricted: true }));
    await restrictStateP;

    const rejectUnmuteP = waitForMsg(guest.ws, m => m.type === 'VOICE_REJECTED' && m.reason === 'RESTRICTED');
    guest.ws.send(JSON.stringify({ type: 'VOICE_SET_SELF_STATE', muted: false }));
    await rejectUnmuteP;

    // Restoring speaking permission MUST keep muted: true (never remotely activates mic!)
    const restoreStateP = waitForMsg(guest.ws, m => m.type === 'VOICE_STATE' && m.voiceState?.participants.find(x => x.userId === guest.userId)?.speakRestricted === false);
    host.ws.send(JSON.stringify({ type: 'VOICE_HOST_SET_RESTRICT', targetUserId: guest.userId, restricted: false }));
    const restoreState = await restoreStateP;
    expect(restoreState.voiceState!.participants.find(x => x.userId === guest.userId)?.muted).toBe(true);

    // Host removes guest from voice WITHOUT removing them from the board
    const removedP = waitForMsg(guest.ws, m => m.type === 'VOICE_REMOVED');
    host.ws.send(JSON.stringify({ type: 'VOICE_HOST_REMOVE', targetUserId: guest.userId }));
    await removedP;
    // Guest can still chat on the board!
    const chatP = waitForMsg(host.ws, m => m.type === 'CHAT_BROADCAST' && m.message?.text === 'Still on board!');
    guest.ws.send(JSON.stringify({ type: 'CHAT_MESSAGE', text: 'Still on board!' }));
    await chatP;

    // Host disables room voice -> clears host & blocks new joins
    const disabledP = waitForMsg(host.ws, m => m.type === 'VOICE_STATE' && m.voiceState?.enabled === false);
    host.ws.send(JSON.stringify({ type: 'VOICE_HOST_SET_ENABLED', enabled: false }));
    await disabledP;
    const blockedJoinP = waitForMsg(guest.ws, m => m.type === 'VOICE_REJECTED' && m.reason === 'VOICE_DISABLED');
    guest.ws.send(JSON.stringify({ type: 'VOICE_JOIN' }));
    await blockedJoinP;
  });
});
