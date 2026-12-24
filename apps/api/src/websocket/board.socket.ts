import crypto from 'node:crypto';
import { Server as HttpServer } from 'http';
import { WebSocketServer, WebSocket } from 'ws';
import { IncomingMessage } from 'http';
import { boardRoomService } from '../services/board-room.service.js';
import { env } from '../config/env.js';
import {
  buildBoardIpKickMarker,
  createBoardParticipantToken,
  verifyBoardParticipantToken,
} from '../security/tokens.js';
import { boardSocketClientMessageSchema } from '@n1/validation';
import {
  BoardElement,
  BoardTemplate,
  BoardVoiceParticipantState,
  BoardVoiceRoomState,
  ConnectedBoardUser,
  BoardSocketClientMessage,
  BoardSocketServerMessage,
  BoardChatMessage,
  MAX_BOARD_VOICE_PARTICIPANTS,
} from '@n1/shared';

const ANONYMOUS_NAMES = [
  'Anonymous Falcon',
  'Anonymous Lynx',
  'Anonymous Otter',
  'Anonymous Eagle',
  'Anonymous Fox',
  'Anonymous Panda',
  'Anonymous Badger',
  'Anonymous Hawk',
  'Anonymous Tiger',
  'Anonymous Wolf',
  'Anonymous Dolphin',
  'Anonymous Bear',
];

const ANONYMOUS_COLORS = [
  '#a855f7', // Purple
  '#38bdf8', // Cyan
  '#34d399', // Emerald
  '#fbbf24', // Gold
  '#f43f5e', // Rose
  '#ec4899', // Pink
  '#6366f1', // Indigo
  '#14b8a6', // Teal
];

interface ClientSession {
  ws: WebSocket;
  userId: string;
  participantId: string;
  participantToken: string | null;
  ipKickMarker: string | null;
  clientId: string;
  userName: string;
  userColor: string;
  roomCode: string | null;
  isCreator: boolean;
  role: 'admin' | 'participant';
  creatorToken: string | null;
  isAlive: boolean;
  messageCount: number;
  windowStart: number;
  voiceSignalCount: number;
  voiceSignalWindowStart: number;
  handRaised?: boolean;
  joinPromise?: Promise<void> | null;
}

interface RoomVoiceState {
  enabled: boolean;
  participants: Map<string, BoardVoiceParticipantState>;
}

interface SessionWebSocket extends WebSocket {
  __session?: ClientSession;
}

export class BoardWebSocketManager {
  private wss: WebSocketServer | null = null;
  private pingInterval: NodeJS.Timeout | null = null;
  private roomClients = new Map<string, Set<ClientSession>>();
  private roomPermissions = new Map<string, boolean>();
  private roomAdmins = new Map<string, Set<string>>();
  private roomPresenters = new Map<string, string | null>();
  private roomMessages = new Map<string, BoardChatMessage[]>();
  private roomKickedUsers = new Map<string, Set<string>>();
  private roomVoice = new Map<string, RoomVoiceState>();
  private saveDebounceTimers = new Map<string, NodeJS.Timeout>();
  private pendingElements = new Map<string, BoardElement[]>();

  init(server: HttpServer): WebSocketServer {
    this.wss = new WebSocketServer({ noServer: true });

    server.on('upgrade', (request: IncomingMessage, socket, head) => {
      const url = new URL(request.url || '', `http://${request.headers.host || 'localhost'}`);
      if (url.pathname === '/ws/board') {
        this.wss?.handleUpgrade(request, socket, head, ws => {
          this.wss?.emit('connection', ws, request);
        });
      }
    });

    this.wss.on('connection', (ws: WebSocket, req: IncomingMessage) => {
      this.handleConnection(ws, req);
    });

    // Heartbeat check every 30 seconds
    this.pingInterval = setInterval(() => {
      if (!this.wss) return;
      this.wss.clients.forEach(client => {
        const session = (client as SessionWebSocket).__session;
        if (!session) return;
        if (session.isAlive === false) {
          return client.terminate();
        }
        session.isAlive = false;
        client.ping();
      });
    }, 30000);

    if (typeof this.pingInterval.unref === 'function') {
      this.pingInterval.unref();
    }

    this.wss.on('close', () => {
      if (this.pingInterval) {
        clearInterval(this.pingInterval);
        this.pingInterval = null;
      }
    });

    return this.wss;
  }

  private handleConnection(ws: WebSocket, req: IncomingMessage) {
    const url = new URL(req.url || '', `http://${req.headers.host || 'localhost'}`);
    const queryRoom =
      (url.searchParams.get('room') || url.searchParams.get('roomCode'))?.toUpperCase().trim() || null;
    const queryName = url.searchParams.get('name')?.trim() || null;
    const queryToken = url.searchParams.get('token')?.trim() || null;
    const queryClientId = url.searchParams.get('clientId')?.trim() || null;

    const validQueryRoom =
      queryRoom && /^[A-Z0-9]{6}$/.test(queryRoom) ? queryRoom : null;
    const ipKickMarker = buildBoardIpKickMarker(
      req.headers['x-forwarded-for'],
      req.socket?.remoteAddress
    );

    const session: ClientSession = {
      ws,
      userId: `u_${crypto.randomBytes(6).toString('hex')}`,
      participantId: `bp_${crypto.randomUUID()}`,
      participantToken: null,
      ipKickMarker,
      clientId: queryClientId || `cl_${crypto.randomBytes(6).toString('hex')}`,
      userName:
        queryName || ANONYMOUS_NAMES[Math.floor(Math.random() * ANONYMOUS_NAMES.length)]!,
      userColor:
        ANONYMOUS_COLORS[Math.floor(Math.random() * ANONYMOUS_COLORS.length)]!,
      roomCode: null,
      isCreator: false,
      role: 'participant',
      creatorToken: queryToken,
      isAlive: true,
      messageCount: 0,
      windowStart: Date.now(),
      voiceSignalCount: 0,
      voiceSignalWindowStart: Date.now(),
      joinPromise: null,
    };

    (ws as SessionWebSocket).__session = session;

    ws.on('pong', () => {
      session.isAlive = true;
    });

    ws.on('message', async (data: Buffer | string) => {
      // Wait for initial handshake joinRoom() to finish before processing messages
      if (session.joinPromise) {
        await session.joinPromise;
        session.joinPromise = null;
      }

      // 1. Rate limiting: Max 120 messages per second per client for silky smooth live drawing
      const now = Date.now();
      if (now - session.windowStart > 1000) {
        session.windowStart = now;
        session.messageCount = 1;
      } else {
        session.messageCount++;
        if (session.messageCount > 120) {
          this.send(ws, {
            type: 'ERROR',
            message: 'Rate limit exceeded: too many socket messages',
          });
          return;
        }
      }

      // 2. Payload JSON Parsing & Zod Schema Validation
      let raw: unknown;
      try {
        raw = JSON.parse(data.toString());
      } catch {
        this.send(ws, {
          type: 'ERROR',
          message: 'Malformed JSON payload',
        });
        return;
      }

      const parseResult = boardSocketClientMessageSchema.safeParse(raw);
      if (!parseResult.success) {
        this.send(ws, {
          type: 'ERROR',
          message: 'Invalid socket payload: ' + parseResult.error.issues[0]?.message,
        });
        return;
      }

      const message = parseResult.data as BoardSocketClientMessage;

      // Protocol-level keepalive heartbeat (never requires room authorization)
      if (message.type === 'PING') {
        session.isAlive = true;
        this.send(ws, {
          type: 'PONG',
        });
        return;
      }

      // 3. Authorization: Client must be in a room to perform operations other than JOIN
      if (message.type !== 'JOIN' && !session.roomCode) {
        this.send(ws, {
          type: 'ERROR',
          message: 'Unauthorized: must join a room first',
        });
        return;
      }

      await this.handleClientMessage(session, message);
    });

    ws.on('close', () => {
      this.handleDisconnect(session);
    });

    ws.on('error', () => {
      this.handleDisconnect(session);
    });

    // If query room was provided in handshake URL, track the async join promise cleanly
    if (validQueryRoom) {
      session.joinPromise = this.joinRoom(session, validQueryRoom, queryToken, queryClientId).finally(
        () => {
          session.joinPromise = null;
        }
      );
    }
  }

  private async joinRoom(
    session: ClientSession,
    roomCode: string,
    providedCreatorToken?: string | null,
    clientPassedId?: string | null,
    providedParticipantToken?: string | null
  ) {
    // Already joined this exact room cleanly: never allow clientId/participantId swap,
    // but allow legitimate creatorToken verification if connecting client omitted token in query string.
    if (session.roomCode === roomCode) {
      if (providedCreatorToken && !session.isCreator) {
        const verified = await boardRoomService.verifyOrClaimCreator(roomCode, providedCreatorToken);
        if (verified.isCreator) {
          session.isCreator = true;
          session.role = 'admin';
          session.creatorToken = verified.token;
          if (!this.roomAdmins.has(roomCode)) {
            this.roomAdmins.set(roomCode, new Set());
          }
          this.roomAdmins.get(roomCode)!.add(session.userId);
          this.broadcastToRoom(roomCode, {
            type: 'ROLE_UPDATED',
            userId: session.userId,
            role: 'admin',
            userName: session.userName,
          });
        }
      }
      return;
    }

    // Leave previous room if joined and changing rooms
    if (session.roomCode && session.roomCode !== roomCode) {
      this.leaveRoom(session);
    }

    if (clientPassedId && !session.roomCode) {
      session.clientId = clientPassedId;
    }

    const roomDetail = await boardRoomService.getRoom(roomCode);
    if (!roomDetail) {
      session.roomCode = null;
      this.send(session.ws, {
        type: 'ERROR',
        message: 'Study room not found',
      });
      try {
        session.ws.close(4004, 'Room not found');
      } catch {
        // ignore close error
      }
      return;
    }

    if (roomDetail.isExpired) {
      session.roomCode = null;
      this.send(session.ws, {
        type: 'ROOM_EXPIRED',
      });
      try {
        session.ws.close(4010, 'Room expired');
      } catch {
        // ignore close error
      }
      return;
    }

    // Verify creator status FIRST cleanly (creators always bypass guest IP-level kick collisions behind NAT)
    const tokenToTest = providedCreatorToken || session.creatorToken;
    const { isCreator, token } = await boardRoomService.verifyOrClaimCreator(roomCode, tokenToTest);

    // Verify optional server-signed participantToken bound to this room
    const verifiedParticipant = verifyBoardParticipantToken(
      providedParticipantToken,
      roomCode,
      env.JWT_SECRET
    );
    if (verifiedParticipant.valid && verifiedParticipant.participantId) {
      session.participantId = verifiedParticipant.participantId;
    }

    // SEC-10: Authoritative kick validation across server-issued participantId, clientId, userId, and salted IP marker
    if (!this.roomKickedUsers.has(roomCode)) {
      this.roomKickedUsers.set(roomCode, new Set(roomDetail.kickedUserIds || []));
    }
    const kickedSet = this.roomKickedUsers.get(roomCode)!;
    const isIdKicked =
      kickedSet.has(session.participantId) ||
      kickedSet.has(session.clientId) ||
      kickedSet.has(session.userId);
    const isAnonymousIpBlocked =
      !isCreator &&
      !verifiedParticipant.valid &&
      Boolean(session.ipKickMarker && kickedSet.has(session.ipKickMarker));

    if (isIdKicked || isAnonymousIpBlocked) {
      session.roomCode = null;
      this.send(session.ws, {
        type: 'KICKED',
        reason: 'You have been removed from this study room by an admin.',
      });
      try {
        session.ws.close(4003, 'Kicked by admin');
      } catch {
        // ignore
      }
      return;
    }

    // Mint server-signed participantToken for this verified session
    session.participantToken = createBoardParticipantToken(
      roomCode,
      session.participantId,
      env.JWT_SECRET
    );

    // Populate in-memory caches from persistent DB if not already loaded
    if (!this.roomMessages.has(roomCode)) {
      this.roomMessages.set(roomCode, roomDetail.messages || []);
    }
    if (!this.pendingElements.has(roomCode)) {
      this.pendingElements.set(roomCode, roomDetail.elements || []);
    }

    session.isCreator = isCreator;
    session.creatorToken = isCreator ? token : null;

    if (!this.roomAdmins.has(roomCode)) {
      this.roomAdmins.set(roomCode, new Set());
    }
    const adminSet = this.roomAdmins.get(roomCode)!;
    if (isCreator) {
      adminSet.add(session.userId);
      session.role = 'admin';
    } else if (adminSet.has(session.userId)) {
      session.role = 'admin';
    } else {
      session.role = 'participant';
    }

    if (!this.roomPermissions.has(roomCode)) {
      this.roomPermissions.set(roomCode, roomDetail.allowParticipantEditing ?? true);
    }

    session.roomCode = roomCode;

    if (!this.roomClients.has(roomCode)) {
      this.roomClients.set(roomCode, new Set());
    }
    const clients = this.roomClients.get(roomCode)!;
    clients.add(session);

    const currentPresenter = this.roomPresenters.get(roomCode) || null;

    const currentUser: ConnectedBoardUser = {
      id: session.userId,
      name: session.userName,
      color: session.userColor,
      role: session.role,
      isOwner: session.isCreator,
      isPresenter: currentPresenter === session.userId,
      handRaised: Boolean(session.handRaised),
    };

    const activeUsers: ConnectedBoardUser[] = Array.from(clients).map(c => ({
      id: c.userId,
      name: c.userName,
      color: c.userColor,
      role: c.role,
      isOwner: c.isCreator,
      isSameDevice:
        session.isCreator && c.isCreator && c.userId !== session.userId && c.clientId === session.clientId,
      isPresenter: currentPresenter === c.userId,
      handRaised: Boolean(c.handRaised),
    }));

    // Send full room state to the newly joined client
    this.send(session.ws, {
      type: 'ROOM_STATE',
      room: {
        code: roomDetail.code,
        title: roomDetail.title,
        template: roomDetail.template as BoardTemplate,
        elementCount: (this.pendingElements.get(roomCode) || roomDetail.elements).length,
        allowParticipantEditing: this.roomPermissions.get(roomCode) ?? true,
        creatorToken: session.isCreator ? token : undefined,
        createdAt: roomDetail.createdAt,
        expiresAt: roomDetail.expiresAt,
        isExpired: roomDetail.isExpired,
        messages: this.roomMessages.get(roomCode) || [],
      },
      elements: this.pendingElements.get(roomCode) || roomDetail.elements,
      users: activeUsers,
      currentUser,
      isCreator: session.isCreator,
      role: session.role,
      allowParticipantEditing: this.roomPermissions.get(roomCode) ?? true,
      presenterUserId: currentPresenter,
      recentMessages: this.roomMessages.get(roomCode) || [],
      messages: this.roomMessages.get(roomCode) || [],
      participantToken: session.participantToken || undefined,
      voiceState: this.buildVoiceRoomSnapshot(roomCode),
    });

    // Notify other peers in this room (send isSameDevice only to matching owner sessions)
    clients.forEach(peer => {
      if (peer.userId === session.userId) return;
      this.send(peer.ws, {
        type: 'USER_JOINED',
        user: {
          ...currentUser,
          isSameDevice:
            peer.isCreator && session.isCreator && peer.clientId === session.clientId,
        },
      });
    });
  }

  private leaveRoom(session: ClientSession) {
    if (!session.roomCode) return;
    const roomCode = session.roomCode;
    const clients = this.roomClients.get(roomCode);
    if (clients) {
      if (this.roomPresenters.get(roomCode) === session.userId) {
        this.roomPresenters.set(roomCode, null);
        this.broadcastToRoom(roomCode, {
          type: 'PRESENTATION_STATE',
          presenterUserId: null,
        });
      }

      clients.delete(session);
      const voice = this.roomVoice.get(roomCode);
      if (voice && voice.participants.delete(session.userId)) {
        this.broadcastVoiceState(roomCode);
      }

      if (clients.size === 0) {
        this.roomClients.delete(roomCode);
        this.roomPermissions.delete(roomCode);
        this.roomAdmins.delete(roomCode);
        this.roomPresenters.delete(roomCode);
        this.roomMessages.delete(roomCode);
        this.roomKickedUsers.delete(roomCode);
        this.roomVoice.delete(roomCode);
        // Flush any pending elements to database
        this.flushPendingElements(roomCode);
      } else {
        this.broadcastToRoom(roomCode, {
          type: 'USER_LEFT',
          userId: session.userId,
        });
      }
    }
    session.roomCode = null;
  }

  private handleDisconnect(session: ClientSession) {
    this.leaveRoom(session);
  }

  private async handleClientMessage(
    session: ClientSession,
    msg: BoardSocketClientMessage
  ) {
    const roomCode = session.roomCode;

    // Check if client is kicked
    if (
      roomCode &&
      (this.roomKickedUsers.get(roomCode)?.has(session.participantId) ||
        this.roomKickedUsers.get(roomCode)?.has(session.clientId) ||
        this.roomKickedUsers.get(roomCode)?.has(session.userId))
    ) {
      this.send(session.ws, {
        type: 'KICKED',
        reason: 'You have been removed from this study room by an admin.',
      });
      try {
        session.ws.close(4003, 'Kicked by admin');
      } catch {
        // ignore
      }
      return;
    }

    switch (msg.type) {
      case 'JOIN': {
        const token = msg.creatorToken || (msg as any).token;
        const participantToken = msg.participantToken;
        if (!session.roomCode) {
          if (msg.userName) session.userName = msg.userName;
          if (msg.userColor) session.userColor = msg.userColor;
          if (token) session.creatorToken = token;
        }
        const passedClientId = (msg as any).clientId;
        await this.joinRoom(
          session,
          msg.roomCode.toUpperCase().trim(),
          token,
          passedClientId,
          participantToken
        );
        break;
      }

      case 'CURSOR_MOVE': {
        if (!roomCode) return;
        this.broadcastToRoom(
          roomCode,
          {
            type: 'USER_CURSOR',
            userId: session.userId,
            userName: session.userName,
            userColor: session.userColor,
            x: msg.x,
            y: msg.y,
          },
          session.userId
        );
        break;
      }

      case 'PROMOTE_USER': {
        if (!roomCode) return;
        const isAdmin = session.role === 'admin' || session.isCreator;
        if (!isAdmin) {
          this.send(session.ws, {
            type: 'ERROR',
            message: 'Only a Room Admin can promote participants.',
          });
          return;
        }

        const clients = this.roomClients.get(roomCode);
        const target = Array.from(clients || []).find(c => c.userId === msg.targetUserId);
        if (!target) {
          this.send(session.ws, {
            type: 'ERROR',
            message: 'Participant not found in room.',
          });
          return;
        }

        if (target.isCreator) {
          this.send(session.ws, {
            type: 'ERROR',
            message: 'The host already has full control.',
          });
          return;
        }

        target.role = 'admin';
        if (!this.roomAdmins.has(roomCode)) {
          this.roomAdmins.set(roomCode, new Set());
        }
        this.roomAdmins.get(roomCode)!.add(target.userId);

        // Notify entire room immediately
        this.broadcastToRoom(roomCode, {
          type: 'ROLE_UPDATED',
          userId: target.userId,
          role: 'admin',
          userName: target.userName,
        });

        this.broadcastToRoom(roomCode, {
          type: 'ACTIVITY_INDICATOR',
          userId: session.userId,
          userName: session.userName,
          action: `made ${target.userName} a co-host`,
          timestamp: Date.now(),
        });
        break;
      }

      case 'REVOKE_ADMIN': {
        if (!roomCode) return;
        const isAdmin = session.role === 'admin' || session.isCreator;
        if (!isAdmin) {
          this.send(session.ws, {
            type: 'ERROR',
            message: 'Only a Room Admin can revoke admin privileges.',
          });
          return;
        }

        const clients = this.roomClients.get(roomCode);
        const target = Array.from(clients || []).find(c => c.userId === msg.targetUserId);
        if (!target) {
          this.send(session.ws, {
            type: 'ERROR',
            message: 'Participant not found in room.',
          });
          return;
        }

        if (target.isCreator) {
          this.send(session.ws, {
            type: 'ERROR',
            message: 'The host cannot lose host access.',
          });
          return;
        }

        target.role = 'participant';
        this.roomAdmins.get(roomCode)?.delete(target.userId);

        // Notify entire room immediately
        this.broadcastToRoom(roomCode, {
          type: 'ROLE_UPDATED',
          userId: target.userId,
          role: 'participant',
          userName: target.userName,
        });

        this.broadcastToRoom(roomCode, {
          type: 'ACTIVITY_INDICATOR',
          userId: session.userId,
          userName: session.userName,
          action: `removed co-host role from ${target.userName}`,
          timestamp: Date.now(),
        });
        break;
      }

      case 'KICK_USER': {
        if (!roomCode) return;
        const isAdmin = session.role === 'admin' || session.isCreator;
        if (!isAdmin) {
          this.send(session.ws, {
            type: 'ERROR',
            message: 'Only a Room Admin or Creator can remove participants.',
          });
          return;
        }

        const clients = this.roomClients.get(roomCode);
        const target = Array.from(clients || []).find(c => c.userId === msg.targetUserId);
        if (!target) {
          this.send(session.ws, {
            type: 'ERROR',
            message: 'User is no longer in this study room.',
          });
          return;
        }

        if (target.userId === session.userId || target.clientId === session.clientId) {
          this.send(session.ws, {
            type: 'ERROR',
            message: 'You cannot remove your own session from this board.',
          });
          return;
        }

        if (target.isCreator) {
          this.send(session.ws, {
            type: 'ERROR',
            message: 'The host cannot be removed from this board.',
          });
          return;
        }

        if (target.role === 'admin' && !session.isCreator) {
          this.send(session.ws, {
            type: 'ERROR',
            message: 'Only the host can remove a co-host.',
          });
          return;
        }

        const reason = msg.reason || 'You were removed from this board by the host.';

        const kickIdentifiers = [target.participantId, target.clientId, target.userId];
        if (target.ipKickMarker) {
          kickIdentifiers.push(target.ipKickMarker);
        }

        // 1. Authoritative persistence: Record server-issued participantId, clientId, userId & salted IP hash in MongoDB
        await boardRoomService.kickUser(roomCode, kickIdentifiers);

        // 2. In-memory set
        if (!this.roomKickedUsers.has(roomCode)) {
          this.roomKickedUsers.set(roomCode, new Set());
        }
        for (const kid of kickIdentifiers) {
          this.roomKickedUsers.get(roomCode)!.add(kid);
        }

        // 3. Notify target directly
        this.send(target.ws, {
          type: 'KICKED',
          reason,
        });

        // 4. Broadcast to everyone that the user was kicked
        this.broadcastToRoom(roomCode, {
          type: 'USER_KICKED',
          userId: target.userId,
          userName: target.userName,
          reason,
        });

        this.broadcastToRoom(roomCode, {
          type: 'ACTIVITY_INDICATOR',
          userId: session.userId,
          userName: session.userName,
          action: `removed ${target.userName} from the study session`,
          timestamp: Date.now(),
        });

        try {
          target.ws.close(4003, 'Kicked by admin');
        } catch {
          // ignore
        }
        this.leaveRoom(target);
        break;
      }

      case 'CHAT_MESSAGE': {
        if (!roomCode) return;
        const trimmed = msg.text?.trim();
        if (!trimmed) {
          this.send(session.ws, {
            type: 'ERROR',
            message: 'Message cannot be empty.',
          });
          return;
        }

        const messageId = (msg as any).messageId || `msg_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;

        const chatMessage: BoardChatMessage = {
          id: messageId,
          userId: session.userId,
          userName: session.userName,
          userColor: session.userColor,
          role: session.role,
          isOwner: session.isCreator,
          text: trimmed,
          timestamp: Date.now(),
          status: 'sent',
        };

        if (!this.roomMessages.has(roomCode)) {
          this.roomMessages.set(roomCode, []);
        }
        const buffer = this.roomMessages.get(roomCode)!;
        if (!buffer.some(m => m.id === chatMessage.id)) {
          buffer.push(chatMessage);
          if (buffer.length > 100) {
            buffer.shift();
          }
        }

        // Persist message to MongoDB asynchronously
        boardRoomService.addChatMessage(roomCode, chatMessage).catch(err => {
          console.error(`[BoardSocket] Failed to persist chat message in room ${roomCode}:`, err);
        });

        // Broadcast to entire room including sender
        this.broadcastToRoom(roomCode, {
          type: 'CHAT_BROADCAST',
          message: chatMessage,
        });
        break;
      }

      case 'RAISE_HAND': {
        if (!roomCode) return;
        session.handRaised = Boolean(msg.raised);

        this.broadcastToRoom(roomCode, {
          type: 'HAND_STATE',
          userId: session.userId,
          userName: session.userName,
          handRaised: session.handRaised,
        });

        if (session.handRaised) {
          this.broadcastToRoom(roomCode, {
            type: 'ACTIVITY_INDICATOR',
            userId: session.userId,
            userName: session.userName,
            action: `raised their hand ✋`,
            timestamp: Date.now(),
          });
        }
        break;
      }

      case 'LOWER_HAND': {
        if (!roomCode) return;
        const isAdmin = session.role === 'admin' || session.isCreator;
        if (msg.targetUserId === 'ALL' && isAdmin) {
          const clients = this.roomClients.get(roomCode);
          clients?.forEach(c => {
            if (c.handRaised) {
              c.handRaised = false;
              this.broadcastToRoom(roomCode, {
                type: 'HAND_STATE',
                userId: c.userId,
                userName: c.userName,
                handRaised: false,
              });
            }
          });
          this.broadcastToRoom(roomCode, {
            type: 'ACTIVITY_INDICATOR',
            userId: session.userId,
            userName: session.userName,
            action: 'lowered all participants\' hands ✋',
            timestamp: Date.now(),
          });
          break;
        }

        let targetUser = session;
        if (msg.targetUserId && isAdmin) {
          const clients = this.roomClients.get(roomCode);
          const found = Array.from(clients || []).find(c => c.userId === msg.targetUserId);
          if (found) {
            targetUser = found;
          }
        }

        targetUser.handRaised = false;
        this.broadcastToRoom(roomCode, {
          type: 'HAND_STATE',
          userId: targetUser.userId,
          userName: targetUser.userName,
          handRaised: false,
        });
        break;
      }

      case 'CLAIM_HOST': {
        if (!roomCode) return;
        const { isCreator, token } = await boardRoomService.verifyOrClaimCreator(roomCode, msg.token);
        if (!isCreator) {
          this.send(session.ws, {
            type: 'ERROR',
            message: 'Invalid Host Key. Host authority could not be claimed.',
          });
          return;
        }

        session.isCreator = true;
        session.creatorToken = token;
        session.role = 'admin';
        if (!this.roomAdmins.has(roomCode)) {
          this.roomAdmins.set(roomCode, new Set());
        }
        this.roomAdmins.get(roomCode)!.add(session.userId);

        this.send(session.ws, {
          type: 'HOST_CLAIMED',
          success: true,
          creatorToken: token,
        });

        this.broadcastToRoom(roomCode, {
          type: 'ROLE_UPDATED',
          userId: session.userId,
          role: 'admin',
          userName: session.userName,
        });

        this.broadcastToRoom(roomCode, {
          type: 'ACTIVITY_INDICATOR',
          userId: session.userId,
          userName: session.userName,
          action: 'claimed Classroom Host authority 👑',
          timestamp: Date.now(),
        });
        break;
      }

      case 'SEND_REACTION': {
        if (!roomCode) return;
        const emoji = msg.emoji?.trim() || '👍';
        this.broadcastToRoom(roomCode, {
          type: 'REACTION_BURST',
          id: `rx_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
          userId: session.userId,
          userName: session.userName,
          emoji,
        });
        break;
      }

      case 'START_PRESENTING': {
        if (!roomCode) return;
        const isAdmin = session.role === 'admin' || session.isCreator;
        if (!isAdmin) {
          this.send(session.ws, {
            type: 'ERROR',
            message: 'Only a Room Admin can start presenting.',
          });
          return;
        }

        this.roomPresenters.set(roomCode, session.userId);
        this.broadcastToRoom(roomCode, {
          type: 'PRESENTATION_STATE',
          presenterUserId: session.userId,
          presenterName: session.userName,
        });
        this.broadcastToRoom(roomCode, {
          type: 'ACTIVITY_INDICATOR',
          userId: session.userId,
          userName: session.userName,
          action: 'started presenting the board',
          timestamp: Date.now(),
        });
        break;
      }

      case 'STOP_PRESENTING': {
        if (!roomCode) return;
        const isAdmin = session.role === 'admin' || session.isCreator;
        const isCurrentPresenter = this.roomPresenters.get(roomCode) === session.userId;
        if (!isAdmin && !isCurrentPresenter) {
          this.send(session.ws, {
            type: 'ERROR',
            message: 'Only a Room Admin or the active presenter can end presentation mode.',
          });
          return;
        }
        this.roomPresenters.set(roomCode, null);
        this.broadcastToRoom(roomCode, {
          type: 'PRESENTATION_STATE',
          presenterUserId: null,
        });
        this.broadcastToRoom(roomCode, {
          type: 'ACTIVITY_INDICATOR',
          userId: session.userId,
          userName: session.userName,
          action: 'ended presentation mode',
          timestamp: Date.now(),
        });
        break;
      }

      case 'LIVE_DRAW': {
        if (!roomCode) return;
        const canEdit =
          session.role === 'admin' ||
          session.isCreator ||
          (this.roomPermissions.get(roomCode) ?? true);
        if (!canEdit) {
          this.send(session.ws, {
            type: 'ERROR',
            message: 'Drawing is currently locked by a Room Admin.',
          });
          return;
        }

        // Broadcast active stroke chunks in real time
        this.broadcastToRoom(
          roomCode,
          {
            type: 'LIVE_DRAW_CHUNK',
            userId: session.userId,
            userName: session.userName,
            strokeId: msg.strokeId,
            points: msg.points,
            color: msg.color,
            strokeWidth: msg.strokeWidth,
            isHighlighter: msg.isHighlighter,
            isFinished: msg.isFinished,
          },
          session.userId
        );
        break;
      }

      case 'VIEWPORT_SYNC': {
        if (!roomCode) return;
        const isAdmin = session.role === 'admin' || session.isCreator;
        const isCurrentPresenter = this.roomPresenters.get(roomCode) === session.userId;
        if (!isAdmin && !isCurrentPresenter) {
          this.send(session.ws, {
            type: 'ERROR',
            message: 'Only a Room Admin or active presenter can broadcast viewport sync.',
          });
          return;
        }
        // Viewport sync from Admin/Presenter to participants
        this.broadcastToRoom(
          roomCode,
          {
            type: 'VIEWPORT_UPDATE',
            userId: session.userId,
            panX: msg.panX,
            panY: msg.panY,
            zoom: msg.zoom,
          },
          session.userId
        );
        break;
      }

      case 'ACTIVITY_BROADCAST': {
        if (!roomCode) return;
        this.broadcastToRoom(
          roomCode,
          {
            type: 'ACTIVITY_INDICATOR',
            userId: session.userId,
            userName: session.userName,
            action: msg.action,
            details: msg.details,
            timestamp: Date.now(),
          },
          session.userId
        );
        break;
      }

      case 'TOGGLE_PERMISSIONS': {
        if (!roomCode) return;
        const isAdmin = session.role === 'admin' || session.isCreator;
        if (!isAdmin) {
          this.send(session.ws, {
            type: 'ERROR',
            message: 'Only a Room Admin can change editing permissions.',
          });
          return;
        }

        this.roomPermissions.set(roomCode, msg.allowParticipantEditing);
        await boardRoomService.updatePermissions(roomCode, msg.allowParticipantEditing);

        this.broadcastToRoom(roomCode, {
          type: 'PERMISSIONS_UPDATED',
          allowParticipantEditing: msg.allowParticipantEditing,
        });
        break;
      }

      case 'ELEMENTS_UPDATE': {
        if (!roomCode) return;
        const canEdit =
          session.role === 'admin' ||
          session.isCreator ||
          (this.roomPermissions.get(roomCode) ?? true);
        if (!canEdit) {
          this.send(session.ws, {
            type: 'ERROR',
            message: 'Editing is locked by a Room Admin.',
          });
          return;
        }

        this.pendingElements.set(roomCode, msg.elements as BoardElement[]);
        this.scheduleDebouncedSave(roomCode, msg.elements as BoardElement[]);

        this.broadcastToRoom(
          roomCode,
          {
            type: 'ELEMENTS_SYNC',
            elements: msg.elements as BoardElement[],
          },
          session.userId
        );
        break;
      }

      case 'ELEMENT_CHANGE': {
        if (!roomCode) return;
        const canEdit =
          session.role === 'admin' ||
          session.isCreator ||
          (this.roomPermissions.get(roomCode) ?? true);
        if (!canEdit) {
          this.send(session.ws, {
            type: 'ERROR',
            message: 'Editing is locked by a Room Admin.',
          });
          return;
        }

        // Apply incremental change to canonical room elements and schedule DB persistence
        let currentElements = this.pendingElements.get(roomCode);
        if (!currentElements) {
          const roomDoc = await boardRoomService.getRoom(roomCode);
          currentElements = roomDoc?.elements || [];
        }
        const incoming = msg.element as BoardElement;
        let nextElements: BoardElement[];
        if (msg.action === 'delete') {
          nextElements = currentElements.filter(el => el.id !== incoming.id);
        } else {
          const idx = currentElements.findIndex(el => el.id === incoming.id);
          if (idx >= 0) {
            nextElements = [...currentElements];
            nextElements[idx] = incoming;
          } else {
            nextElements = [...currentElements, incoming];
          }
        }
        this.pendingElements.set(roomCode, nextElements);
        this.scheduleDebouncedSave(roomCode, nextElements);

        this.broadcastToRoom(
          roomCode,
          {
            type: 'ELEMENT_SYNC',
            element: incoming,
            action: msg.action,
          },
          session.userId
        );
        break;
      }

      case 'CLEAR_BOARD': {
        if (!roomCode) return;
        const canEdit =
          session.role === 'admin' ||
          session.isCreator ||
          (this.roomPermissions.get(roomCode) ?? true);
        if (!canEdit) {
          this.send(session.ws, {
            type: 'ERROR',
            message: 'Only authorized Room Admins can clear the board.',
          });
          return;
        }

        this.pendingElements.set(roomCode, []);
        await boardRoomService.clearElements(roomCode);

        this.broadcastToRoom(roomCode, {
          type: 'BOARD_CLEARED',
        });
        break;
      }

      case 'VOICE_JOIN': {
        if (!roomCode) return;
        const voice = this.ensureRoomVoiceState(roomCode);
        if (!voice.enabled) {
          this.send(session.ws, {
            type: 'VOICE_REJECTED',
            reason: 'VOICE_DISABLED',
            message: 'Voice chat is currently turned off by the host.',
          });
          return;
        }

        const existing = voice.participants.get(session.userId);
        if (existing) {
          // Idempotent rejoin: never consumes a second slot; never auto-unmutes
          existing.listenOnly = Boolean(msg.listenOnly);
          existing.muted = true;
          existing.role = session.isCreator || session.role === 'admin' ? 'admin' : 'participant';
          existing.handRaised = Boolean(session.handRaised);
          this.broadcastVoiceState(roomCode);
          return;
        }

        if (voice.participants.size >= MAX_BOARD_VOICE_PARTICIPANTS) {
          this.send(session.ws, {
            type: 'VOICE_REJECTED',
            reason: 'ROOM_FULL',
            message: `Voice chat is full (${MAX_BOARD_VOICE_PARTICIPANTS}/${MAX_BOARD_VOICE_PARTICIPANTS}). You can still use the Study Board.`,
          });
          return;
        }

        const participant: BoardVoiceParticipantState = {
          userId: session.userId,
          name: session.userName,
          color: session.userColor,
          role: session.isCreator || session.role === 'admin' ? 'admin' : 'participant',
          joinedAt: Date.now(),
          muted: true, // Microphone is always OFF by default on join
          listenOnly: Boolean(msg.listenOnly),
          speakRestricted: false,
          handRaised: Boolean(session.handRaised),
          speakRequested: false,
        };
        voice.participants.set(session.userId, participant);
        this.broadcastVoiceState(roomCode);
        break;
      }

      case 'VOICE_LEAVE': {
        if (!roomCode) return;
        const voice = this.roomVoice.get(roomCode);
        if (voice && voice.participants.delete(session.userId)) {
          this.broadcastVoiceState(roomCode);
        }
        break;
      }

      case 'VOICE_SET_SELF_STATE': {
        if (!roomCode) return;
        const voice = this.roomVoice.get(roomCode);
        const self = voice?.participants.get(session.userId);
        if (!voice || !self) {
          this.send(session.ws, {
            type: 'VOICE_REJECTED',
            reason: 'NOT_IN_VOICE',
            message: 'Join voice chat first before changing microphone state.',
          });
          return;
        }
        const nextListenOnly = msg.listenOnly !== undefined ? Boolean(msg.listenOnly) : self.listenOnly;
        self.listenOnly = nextListenOnly;
        if (nextListenOnly) {
          self.muted = true;
        } else if (self.speakRestricted && msg.muted === false) {
          self.muted = true;
          this.send(session.ws, {
            type: 'VOICE_REJECTED',
            reason: 'RESTRICTED',
            message: 'Speaking is currently restricted by the host.',
          });
        } else {
          self.muted = Boolean(msg.muted);
          if (!self.muted) {
            self.speakRequested = false;
          }
        }
        this.broadcastVoiceState(roomCode);
        break;
      }

      case 'VOICE_REQUEST_SPEAK': {
        if (!roomCode) return;
        const voice = this.roomVoice.get(roomCode);
        const self = voice?.participants.get(session.userId);
        if (!voice || !self) return;
        self.speakRequested = Boolean(msg.requested);
        this.broadcastVoiceState(roomCode);
        break;
      }

      case 'VOICE_SIGNAL': {
        if (!roomCode) return;
        const now = Date.now();
        if (now - session.voiceSignalWindowStart > 1000) {
          session.voiceSignalWindowStart = now;
          session.voiceSignalCount = 1;
        } else {
          session.voiceSignalCount++;
          if (session.voiceSignalCount > 45) {
            this.send(session.ws, {
              type: 'VOICE_REJECTED',
              reason: 'RATE_LIMITED',
              message: 'Too many voice signaling messages. Please wait a moment.',
            });
            return;
          }
        }

        const voice = this.roomVoice.get(roomCode);
        if (!voice || !voice.enabled) return;
        if (msg.targetUserId === session.userId) return;
        if (!voice.participants.has(session.userId) || !voice.participants.has(msg.targetUserId)) {
          return;
        }

        const clients = this.roomClients.get(roomCode);
        const target = clients ? Array.from(clients).find(c => c.userId === msg.targetUserId) : null;
        if (!target) return;

        this.send(target.ws, {
          type: 'VOICE_SIGNAL',
          fromUserId: session.userId,
          signalType: msg.signalType,
          sdp: msg.sdp,
          candidate: msg.candidate,
        });
        break;
      }

      case 'VOICE_HOST_MUTE': {
        if (!roomCode) return;
        if (!(session.isCreator || session.role === 'admin')) {
          this.send(session.ws, {
            type: 'VOICE_REJECTED',
            reason: 'UNAUTHORIZED',
            message: 'Only the host or an admin can mute participants.',
          });
          return;
        }
        const voice = this.roomVoice.get(roomCode);
        const targetState = voice?.participants.get(msg.targetUserId);
        if (!voice || !targetState) return;
        targetState.muted = true;
        this.broadcastVoiceState(roomCode);
        const targetClient = Array.from(this.roomClients.get(roomCode) || []).find(
          c => c.userId === msg.targetUserId
        );
        if (targetClient && targetClient.userId !== session.userId) {
          this.send(targetClient.ws, { type: 'VOICE_HOST_MUTED', byUserName: session.userName });
        }
        break;
      }

      case 'VOICE_HOST_MUTE_ALL': {
        if (!roomCode) return;
        if (!(session.isCreator || session.role === 'admin')) {
          this.send(session.ws, {
            type: 'VOICE_REJECTED',
            reason: 'UNAUTHORIZED',
            message: 'Only the host or an admin can mute all participants.',
          });
          return;
        }
        const voice = this.roomVoice.get(roomCode);
        if (!voice) return;
        const clients = this.roomClients.get(roomCode) || new Set<ClientSession>();
        for (const [uid, pState] of voice.participants.entries()) {
          if (uid === session.userId) continue;
          if (!pState.muted) {
            pState.muted = true;
            const targetClient = Array.from(clients).find(c => c.userId === uid);
            if (targetClient) {
              this.send(targetClient.ws, { type: 'VOICE_HOST_MUTED', byUserName: session.userName });
            }
          }
        }
        this.broadcastVoiceState(roomCode);
        break;
      }

      case 'VOICE_HOST_SET_RESTRICT': {
        if (!roomCode) return;
        if (!(session.isCreator || session.role === 'admin')) {
          this.send(session.ws, {
            type: 'VOICE_REJECTED',
            reason: 'UNAUTHORIZED',
            message: 'Only the host or an admin can manage speaking permissions.',
          });
          return;
        }
        const voice = this.roomVoice.get(roomCode);
        const targetState = voice?.participants.get(msg.targetUserId);
        if (!voice || !targetState) return;
        const restricted = Boolean(msg.restricted);
        targetState.speakRestricted = restricted;
        // Restricting forces muted=true. Restoring permission NEVER remotely unmutes!
        targetState.muted = true;
        if (!restricted) {
          targetState.speakRequested = false;
        }
        this.broadcastVoiceState(roomCode);
        if (restricted) {
          const targetClient = Array.from(this.roomClients.get(roomCode) || []).find(
            c => c.userId === msg.targetUserId
          );
          if (targetClient && targetClient.userId !== session.userId) {
            this.send(targetClient.ws, { type: 'VOICE_HOST_MUTED', byUserName: session.userName });
          }
        }
        break;
      }

      case 'VOICE_HOST_REMOVE': {
        if (!roomCode) return;
        if (!(session.isCreator || session.role === 'admin')) {
          this.send(session.ws, {
            type: 'VOICE_REJECTED',
            reason: 'UNAUTHORIZED',
            message: 'Only the host or an admin can remove participants from voice.',
          });
          return;
        }
        const voice = this.roomVoice.get(roomCode);
        if (!voice || !voice.participants.delete(msg.targetUserId)) return;
        const targetClient = Array.from(this.roomClients.get(roomCode) || []).find(
          c => c.userId === msg.targetUserId
        );
        if (targetClient) {
          this.send(targetClient.ws, {
            type: 'VOICE_REMOVED',
            reason: `Removed from voice chat by ${session.userName}. You can still use the Study Board.`,
          });
        }
        this.broadcastVoiceState(roomCode);
        break;
      }

      case 'VOICE_HOST_SET_ENABLED': {
        if (!roomCode) return;
        if (!(session.isCreator || session.role === 'admin')) {
          this.send(session.ws, {
            type: 'VOICE_REJECTED',
            reason: 'UNAUTHORIZED',
            message: 'Only the host or an admin can enable or disable voice chat.',
          });
          return;
        }
        const voice = this.ensureRoomVoiceState(roomCode);
        voice.enabled = Boolean(msg.enabled);
        if (!voice.enabled && voice.participants.size > 0) {
          const removedIds = Array.from(voice.participants.keys());
          voice.participants.clear();
          const clients = this.roomClients.get(roomCode) || new Set<ClientSession>();
          for (const uid of removedIds) {
            const c = Array.from(clients).find(x => x.userId === uid);
            if (c) {
              this.send(c.ws, {
                type: 'VOICE_REMOVED',
                reason: `Voice chat was disabled by ${session.userName}.`,
              });
            }
          }
        }
        this.broadcastVoiceState(roomCode);
        break;
      }

      case 'PING': {
        session.isAlive = true;
        this.send(session.ws, {
          type: 'PONG',
        });
        break;
      }
    }
  }

  private scheduleDebouncedSave(roomCode: string, elements: BoardElement[]) {
    const existing = this.saveDebounceTimers.get(roomCode);
    if (existing) {
      clearTimeout(existing);
    }

    const timer = setTimeout(async () => {
      try {
        await boardRoomService.updateElements(roomCode, elements);
        this.saveDebounceTimers.delete(roomCode);
      } catch (err) {
        console.error(`[BoardSocket] Failed to persist elements for room ${roomCode}:`, err);
      }
    }, 2000); // 2 second debounce for database efficiency

    this.saveDebounceTimers.set(roomCode, timer);
  }

  private async flushPendingElements(roomCode: string) {
    const elements = this.pendingElements.get(roomCode);
    if (elements) {
      const timer = this.saveDebounceTimers.get(roomCode);
      if (timer) clearTimeout(timer);
      this.saveDebounceTimers.delete(roomCode);
      try {
        await boardRoomService.updateElements(roomCode, elements);
      } catch (err) {
        console.error(`[BoardSocket] Flush error for room ${roomCode}:`, err);
      }
      this.pendingElements.delete(roomCode);
    }
  }

  private broadcastToRoom(
    roomCode: string,
    message: BoardSocketServerMessage,
    excludeUserId?: string
  ) {
    const clients = this.roomClients.get(roomCode);
    if (!clients) return;

    const data = JSON.stringify(message);
    clients.forEach(client => {
      if (client.userId !== excludeUserId && client.ws.readyState === WebSocket.OPEN) {
        client.ws.send(data);
      }
    });
  }

  private send(ws: WebSocket, message: BoardSocketServerMessage) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(message));
    }
  }

  public syncElementsFromRest(roomCode: string, elements: BoardElement[]): void {
    const timer = this.saveDebounceTimers.get(roomCode);
    if (timer) {
      clearTimeout(timer);
      this.saveDebounceTimers.delete(roomCode);
    }
    this.pendingElements.set(roomCode, elements);
    this.broadcastToRoom(roomCode, {
      type: 'ELEMENTS_SYNC',
      elements,
    });
  }

  public syncClearFromRest(roomCode: string): void {
    const timer = this.saveDebounceTimers.get(roomCode);
    if (timer) {
      clearTimeout(timer);
      this.saveDebounceTimers.delete(roomCode);
    }
    this.pendingElements.set(roomCode, []);
    this.broadcastToRoom(roomCode, {
      type: 'BOARD_CLEARED',
    });
  }

  public closeExpiredRooms(roomCodes: string[]): void {
    for (const code of roomCodes) {
      const timer = this.saveDebounceTimers.get(code);
      if (timer) {
        clearTimeout(timer);
        this.saveDebounceTimers.delete(code);
      }
      this.pendingElements.delete(code);
      const clients = this.roomClients.get(code);
      if (clients) {
        for (const client of Array.from(clients)) {
          this.send(client.ws, { type: 'ROOM_EXPIRED' });
          try {
            client.ws.close(4010, 'Room expired');
          } catch {
            // ignore close error
          }
        }
      }
      this.roomClients.delete(code);
      this.roomPermissions.delete(code);
      this.roomAdmins.delete(code);
      this.roomPresenters.delete(code);
      this.roomMessages.delete(code);
      this.roomKickedUsers.delete(code);
      this.roomVoice.delete(code);
    }
  }

  private ensureRoomVoiceState(roomCode: string): RoomVoiceState {
    let voice = this.roomVoice.get(roomCode);
    if (!voice) {
      voice = { enabled: true, participants: new Map() };
      this.roomVoice.set(roomCode, voice);
    }
    return voice;
  }

  private buildVoiceRoomSnapshot(roomCode: string): BoardVoiceRoomState {
    const voice = this.roomVoice.get(roomCode);
    if (!voice) {
      return {
        enabled: true,
        maxParticipants: MAX_BOARD_VOICE_PARTICIPANTS,
        participants: [],
      };
    }
    const clients = this.roomClients.get(roomCode);
    const byId = new Map<string, ClientSession>();
    clients?.forEach(c => byId.set(c.userId, c));
    return {
      enabled: voice.enabled,
      maxParticipants: MAX_BOARD_VOICE_PARTICIPANTS,
      participants: Array.from(voice.participants.values()).map(p => {
        const live = byId.get(p.userId);
        return {
          ...p,
          role: live ? (live.isCreator || live.role === 'admin' ? 'admin' : 'participant') : p.role,
          handRaised: live ? Boolean(live.handRaised) : p.handRaised,
        };
      }),
    };
  }

  private broadcastVoiceState(roomCode: string): void {
    this.broadcastToRoom(roomCode, {
      type: 'VOICE_STATE',
      voiceState: this.buildVoiceRoomSnapshot(roomCode),
    });
  }

  public async closeAll(): Promise<void> {
    if (this.pingInterval) {
      clearInterval(this.pingInterval);
      this.pingInterval = null;
    }
    const flushPromises: Promise<void>[] = [];
    for (const code of Array.from(this.pendingElements.keys())) {
      flushPromises.push(this.flushPendingElements(code));
    }
    await Promise.allSettled(flushPromises);
    if (this.wss) {
      this.wss.clients.forEach(c => {
        try {
          c.terminate();
        } catch {
          // ignore terminate error
        }
      });
      this.wss.close();
    }
  }

  getMetrics(): { activeRooms: number; connectionCount: number } {
    let connectionCount = 0;
    this.roomClients.forEach(set => {
      connectionCount += set.size;
    });
    return {
      activeRooms: this.roomClients.size,
      connectionCount,
    };
  }
}

export const boardWebSocketManager = new BoardWebSocketManager();
