import { Server as HttpServer, IncomingMessage } from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';
import type { PairRole, PairSessionSummary, PairSocketServerMessage } from '@n1/shared';
import { pairSocketClientMessageSchema } from '@n1/validation';
import { pairSessionService } from '../services/pair-session.service.js';

interface PairSocketClient {
  ws: WebSocket;
  code: string;
  role: PairRole;
  isAlive: boolean;
  msgCount: number;
  windowStart: number;
}

interface SessionPairWebSocket extends WebSocket {
  __pairClient?: PairSocketClient;
}

export class PairWebSocketManager {
  private wss: WebSocketServer | null = null;
  private pingInterval: NodeJS.Timeout | null = null;
  private sessions = new Map<string, { host?: PairSocketClient; guest?: PairSocketClient }>();

  init(server: HttpServer): WebSocketServer {
    this.wss = new WebSocketServer({ noServer: true, maxPayload: 128 * 1024 });

    server.on('upgrade', (request: IncomingMessage, socket, head) => {
      const url = new URL(request.url || '', `http://${request.headers.host || 'localhost'}`);
      if (url.pathname === '/ws/pair') {
        this.wss?.handleUpgrade(request, socket, head, ws => {
          this.wss?.emit('connection', ws, request);
        });
      }
    });

    this.wss.on('connection', (ws: WebSocket) => {
      this.handleConnection(ws);
    });

    this.pingInterval = setInterval(() => {
      if (!this.wss) return;
      this.wss.clients.forEach(client => {
        const ctx = (client as SessionPairWebSocket).__pairClient;
        if (!ctx) return;
        if (!ctx.isAlive) {
          client.terminate();
          return;
        }
        ctx.isAlive = false;
        client.ping();
      });
    }, 30_000);

    if (typeof this.pingInterval.unref === 'function') {
      this.pingInterval.unref();
    }

    return this.wss;
  }

  private send(ws: WebSocket, msg: PairSocketServerMessage): void {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg));
    }
  }

  private handleConnection(ws: WebSocket): void {
    const sws = ws as SessionPairWebSocket;

    const authTimeout = setTimeout(() => {
      if (!sws.__pairClient && ws.readyState === WebSocket.OPEN) {
        this.send(ws, {
          type: 'ERROR',
          code: 'PAIR_AUTH_TIMEOUT',
          message: 'Authentication required within 10 seconds.',
        });
        ws.close(4001, 'Authentication timeout');
      }
    }, 10_000);
    if (typeof authTimeout.unref === 'function') authTimeout.unref();

    ws.on('pong', () => {
      if (sws.__pairClient) sws.__pairClient.isAlive = true;
    });

    ws.on('message', raw => {
      let parsedJson: unknown;
      try {
        parsedJson = JSON.parse(raw.toString());
      } catch {
        this.send(ws, { type: 'ERROR', code: 'INVALID_JSON', message: 'Malformed signaling message.' });
        return;
      }

      const parsed = pairSocketClientMessageSchema.safeParse(parsedJson);
      if (!parsed.success) {
        this.send(ws, {
          type: 'ERROR',
          code: 'VALIDATION_ERROR',
          message: parsed.error.errors[0]?.message || 'Invalid pairing message.',
        });
        return;
      }

      const msg = parsed.data;
      if (msg.type === 'AUTH') {
        const auth = pairSessionService.authenticateToken(msg.code, msg.pairToken);
        if (!auth.ok || !auth.role || !auth.session) {
          this.send(ws, {
            type: 'ERROR',
            code: auth.errorCode || 'PAIR_UNAUTHORIZED',
            message: auth.message || 'Unauthorized pairing token.',
          });
          ws.close(4003, 'Unauthorized');
          return;
        }

        clearTimeout(authTimeout);
        const code = auth.session.code;
        const entry = this.sessions.get(code) ?? {};
        const prevSlot = entry[auth.role];
        if (prevSlot && prevSlot.ws !== ws && prevSlot.ws.readyState === WebSocket.OPEN) {
          prevSlot.ws.close(4002, 'Replaced by newer connection from same authenticated device');
        }

        const clientCtx: PairSocketClient = {
          ws,
          code,
          role: auth.role,
          isAlive: true,
          msgCount: 0,
          windowStart: Date.now(),
        };
        sws.__pairClient = clientCtx;
        entry[auth.role] = clientCtx;
        this.sessions.set(code, entry);

        const peerSlot = auth.role === 'host' ? entry.guest : entry.host;
        const peerOnline = Boolean(peerSlot && peerSlot.ws.readyState === WebSocket.OPEN);

        this.send(ws, {
          type: 'AUTHENTICATED',
          role: auth.role,
          session: auth.session,
          peerOnline,
        });

        if (peerSlot && peerOnline) {
          this.send(peerSlot.ws, {
            type: 'SESSION_UPDATE',
            session: auth.session,
            peerOnline: true,
          });
        }
        return;
      }

      const ctx = sws.__pairClient;
      if (!ctx) {
        this.send(ws, {
          type: 'ERROR',
          code: 'PAIR_UNAUTHORIZED',
          message: 'Authenticate first before relaying pairing signals.',
        });
        return;
      }

      const now = Date.now();
      if (now - ctx.windowStart > 1000) {
        ctx.windowStart = now;
        ctx.msgCount = 0;
      }
      ctx.msgCount += 1;
      if (ctx.msgCount > 60) {
        this.send(ws, { type: 'ERROR', code: 'RATE_LIMITED', message: 'Signaling rate limit exceeded.' });
        return;
      }

      const room = this.sessions.get(ctx.code);
      const peer = ctx.role === 'host' ? room?.guest : room?.host;
      if (!peer || peer.ws.readyState !== WebSocket.OPEN) {
        return;
      }

      if (msg.type === 'PEER_STATE') {
        if (msg.action === 'DISCONNECT') {
          this.send(peer.ws, { type: 'PEER_DISCONNECTED', reason: 'Peer disconnected cleanly.' });
        } else if (msg.action === 'FALLBACK_DROP' && msg.dropCode) {
          this.send(peer.ws, {
            type: 'FALLBACK_DROP_SHARED',
            fromRole: ctx.role,
            dropCode: msg.dropCode,
          });
        }
        return;
      }

      // Verify both devices confirmed & session active before forwarding WebRTC SDP/ICE
      if (!pairSessionService.isSessionConfirmedAndActive(ctx.code)) {
        this.send(ws, {
          type: 'ERROR',
          code: 'CONFIRMATION_REQUIRED',
          message: 'Both devices must explicitly confirm active pairing before exchanging WebRTC offers.',
        });
        return;
      }

      if (msg.type === 'SDP_OFFER') {
        this.send(peer.ws, { type: 'SDP_OFFER', fromRole: ctx.role, sdp: msg.sdp });
      } else if (msg.type === 'SDP_ANSWER') {
        this.send(peer.ws, { type: 'SDP_ANSWER', fromRole: ctx.role, sdp: msg.sdp });
      } else if (msg.type === 'ICE_CANDIDATE') {
        this.send(peer.ws, { type: 'ICE_CANDIDATE', fromRole: ctx.role, candidate: msg.candidate });
      }
    });

    ws.on('close', () => {
      clearTimeout(authTimeout);
      const ctx = sws.__pairClient;
      if (!ctx) return;
      const room = this.sessions.get(ctx.code);
      if (!room) return;
      if (room[ctx.role]?.ws === ws) {
        delete room[ctx.role];
        const peer = ctx.role === 'host' ? room.guest : room.host;
        if (peer && peer.ws.readyState === WebSocket.OPEN) {
          this.send(peer.ws, { type: 'PEER_DISCONNECTED', reason: 'Remote device closed signaling channel.' });
        }
      }
      if (!room.host && !room.guest) {
        this.sessions.delete(ctx.code);
        this.latestSessions.delete(ctx.code);
      }
    });
  }

  private latestSessions = new Map<string, PairSessionSummary>();

  notifySessionUpdate(summary: PairSessionSummary): void {
    this.latestSessions.set(summary.code, summary);
    const room = this.sessions.get(summary.code);
    if (!room) return;
    const hostOnline = Boolean(room.host && room.host.ws.readyState === WebSocket.OPEN);
    const guestOnline = Boolean(room.guest && room.guest.ws.readyState === WebSocket.OPEN);
    if (room.host && hostOnline) {
      this.send(room.host.ws, { type: 'SESSION_UPDATE', session: summary, peerOnline: guestOnline });
    }
    if (room.guest && guestOnline) {
      this.send(room.guest.ws, { type: 'SESSION_UPDATE', session: summary, peerOnline: hostOnline });
    }
  }

  notifyRevoked(code: string, reason: string): void {
    const clean = code.trim().toUpperCase();
    this.latestSessions.delete(clean);
    const room = this.sessions.get(clean);
    if (!room) return;
    if (room.host && room.host.ws.readyState === WebSocket.OPEN) {
      this.send(room.host.ws, { type: 'SESSION_REVOKED', reason });
      room.host.ws.close(4004, reason);
    }
    if (room.guest && room.guest.ws.readyState === WebSocket.OPEN) {
      this.send(room.guest.ws, { type: 'SESSION_REVOKED', reason });
      room.guest.ws.close(4004, reason);
    }
    this.sessions.delete(clean);
  }

  closeAll(): void {
    if (this.pingInterval) {
      clearInterval(this.pingInterval);
      this.pingInterval = null;
    }
    if (this.wss) {
      this.wss.clients.forEach(c => c.close(1001, 'Server shutting down'));
      this.wss.close();
      this.wss = null;
    }
    this.sessions.clear();
    this.latestSessions.clear();
  }
}

export const pairWebSocketManager = new PairWebSocketManager();
