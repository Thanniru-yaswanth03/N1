import { WebSocketServer, WebSocket } from 'ws';
import http, { IncomingMessage } from 'http';
import {
  DuelCategory,
  DuelDifficulty,
  DuelPlayer,
  DuelSocketClientMessage,
  DuelSocketServerMessage,
} from '@n1/shared';
import { duelSocketClientMessageSchema } from '@n1/validation';
import { duelRoomService } from '../services/duel-room.service.js';
import { duelRoomRepository } from '../repositories/duel-room.repository.js';
import { IDuelRoomDocument } from '../models/duel-room.model.js';

interface QueuedPlayer {
  ws: SessionWebSocket;
  playerName: string;
  category: DuelCategory;
  difficulty: DuelDifficulty;
  joinedAt: number;
}

interface ActiveDuelState {
  code: string;
  roomDoc: IDuelRoomDocument;
  hostWs: SessionWebSocket | null;
  opponentWs: SessionWebSocket | null;
  hostId: string;
  opponentId: string | null;
  secondsRemaining: number;
  matchTimer: NodeJS.Timeout | null;
  countdownTimer: NodeJS.Timeout | null;
  forfeitTimer: NodeJS.Timeout | null;
  cleanupTimer: NodeJS.Timeout | null;
  matchStarted: boolean;
  matchFinished: boolean;
  isFinalizing: boolean;
  rematchOfferedByPlayerId: string | null;
  rematchCreating?: boolean;
  rematchNextCode?: string;
  answerQueue?: Promise<void>;
}

interface DuelSession {
  ws: SessionWebSocket;
  playerId: string;
  roomCode: string;
  isHost: boolean;
  isAlive: boolean;
}

interface SessionWebSocket extends WebSocket {
  __duelSession?: DuelSession;
  isAlive?: boolean;
}

function isDifficultyCompatible(a: DuelDifficulty, b: DuelDifficulty): boolean {
  return a === b || a === 'mixed' || b === 'mixed';
}

export class DuelWebSocketManager {
  private wss: WebSocketServer | null = null;
  private activeRooms = new Map<string, ActiveDuelState>();
  private matchmakingQueue: QueuedPlayer[] = [];
  private clientMsgCounts = new Map<WebSocket, { count: number; resetAt: number }>();
  private pingInterval: NodeJS.Timeout | null = null;
  private readonly MAX_MSGS_PER_SEC = 60;
  private readonly FINISHED_ROOM_TTL_MS = 5 * 60 * 1000;

  init(server: http.Server): WebSocketServer {
    this.wss = new WebSocketServer({ noServer: true });

    server.on('upgrade', (request, socket, head) => {
      const url = new URL(request.url || '', `http://${request.headers.host || 'localhost'}`);
      if (url.pathname === '/ws/duel') {
        this.wss?.handleUpgrade(request, socket, head, ws => {
          this.wss?.emit('connection', ws, request);
        });
      }
    });

    this.pingInterval = setInterval(() => {
      if (!this.wss) return;
      this.wss.clients.forEach(client => {
        const sws = client as SessionWebSocket;
        if (sws.isAlive === false) {
          return sws.terminate();
        }
        sws.isAlive = false;
        sws.ping();
      });
    }, 30000);

    if (typeof this.pingInterval.unref === 'function') {
      this.pingInterval.unref();
    }

    this.wss.on('connection', (ws: WebSocket, req: IncomingMessage) => {
      this.handleConnection(ws as SessionWebSocket, req);
    });

    this.wss.on('close', () => {
      if (this.pingInterval) {
        clearInterval(this.pingInterval);
        this.pingInterval = null;
      }
    });

    return this.wss;
  }

  private handleConnection(sessionWs: SessionWebSocket, req: IncomingMessage) {
    sessionWs.isAlive = true;

    sessionWs.on('pong', () => {
      sessionWs.isAlive = true;
    });

    const url = new URL(req.url || '', `http://${req.headers.host || 'localhost'}`);
    const queryRoomCode = url.searchParams.get('roomCode')?.toUpperCase().trim();
    const queryToken = url.searchParams.get('token')?.trim() || null;
    const queryPlayerName = url.searchParams.get('playerName')?.trim() || 'Anonymous';

    let initialJoinPromise: Promise<void> | null = null;
    if (queryRoomCode && /^[A-Z0-9]{6}$/.test(queryRoomCode)) {
      initialJoinPromise = this.handleJoin(sessionWs, queryRoomCode, queryToken, queryPlayerName);
    }

    sessionWs.on('message', async (data: Buffer | string) => {
      if (initialJoinPromise) {
        await initialJoinPromise;
        initialJoinPromise = null;
      }

      const now = Date.now();
      let rateRecord = this.clientMsgCounts.get(sessionWs);
      if (!rateRecord || now > rateRecord.resetAt) {
        rateRecord = { count: 1, resetAt: now + 1000 };
        this.clientMsgCounts.set(sessionWs, rateRecord);
      } else {
        rateRecord.count++;
        if (rateRecord.count > this.MAX_MSGS_PER_SEC) {
          this.sendToWs(sessionWs, {
            type: 'ERROR',
            message: 'Rate limit exceeded: too many socket requests',
          });
          return;
        }
      }

      let rawJson: unknown;
      try {
        rawJson = JSON.parse(data.toString());
      } catch {
        this.sendToWs(sessionWs, {
          type: 'ERROR',
          message: 'Malformed JSON payload',
        });
        return;
      }

      const parseResult = duelSocketClientMessageSchema.safeParse(rawJson);
      if (!parseResult.success) {
        this.sendToWs(sessionWs, {
          type: 'ERROR',
          message: `Malformed message payload: ${parseResult.error.issues[0]?.message || 'Schema validation failed'}`,
        });
        return;
      }

      try {
        await this.handleClientMessage(sessionWs, parseResult.data as DuelSocketClientMessage);
      } catch (err) {
        this.sendToWs(sessionWs, {
          type: 'ERROR',
          message: err instanceof Error ? err.message : 'Internal error processing message',
        });
      }
    });

    sessionWs.on('close', () => {
      this.clientMsgCounts.delete(sessionWs);
      this.removeFromQueue(sessionWs);
      this.handleDisconnect(sessionWs);
    });

    sessionWs.on('error', () => {
      this.clientMsgCounts.delete(sessionWs);
      this.removeFromQueue(sessionWs);
      this.handleDisconnect(sessionWs);
    });
  }

  private removeFromQueue(ws: WebSocket) {
    this.matchmakingQueue = this.matchmakingQueue.filter(p => p.ws !== ws);
  }

  private async handleJoinQueue(
    ws: SessionWebSocket,
    category: DuelCategory = 'javascript',
    difficulty: DuelDifficulty = 'medium',
    playerName = 'Anonymous'
  ) {
    this.removeFromQueue(ws);

    // Match queued player sharing the same category and compatible difficulty
    const matchIndex = this.matchmakingQueue.findIndex(
      p =>
        p.ws.readyState === WebSocket.OPEN &&
        p.ws !== ws &&
        p.category === category &&
        isDifficultyCompatible(p.difficulty, difficulty)
    );

    if (matchIndex !== -1) {
      const opponent = this.matchmakingQueue.splice(matchIndex, 1)[0];
      if (!opponent) return;

      const chosenCategory = category;
      const chosenDifficulty = difficulty !== 'mixed' ? difficulty : opponent.difficulty;

      try {
        const roomResult = await duelRoomService.createRoom({
          category: chosenCategory,
          difficulty: chosenDifficulty,
          questionCount: 10,
          hostName: opponent.playerName,
        });

        const joinResult = await duelRoomService.joinRoom(roomResult.room.code, playerName);

        this.sendToWs(opponent.ws, {
          type: 'MATCH_FOUND',
          roomCode: roomResult.room.code,
          token: roomResult.hostToken,
          opponent: { name: playerName },
        });

        this.sendToWs(ws, {
          type: 'MATCH_FOUND',
          roomCode: roomResult.room.code,
          token: joinResult.token,
          opponent: { name: opponent.playerName },
        });

        await this.handleJoin(opponent.ws, roomResult.room.code, roomResult.hostToken, opponent.playerName);
        await this.handleJoin(ws, roomResult.room.code, joinResult.token, playerName);
      } catch (err) {
        this.sendToWs(ws, {
          type: 'ERROR',
          message: err instanceof Error ? err.message : 'Matchmaking room creation failed',
        });
        if (opponent.ws.readyState === WebSocket.OPEN) {
          this.sendToWs(opponent.ws, {
            type: 'ERROR',
            message: err instanceof Error ? err.message : 'Matchmaking room creation failed',
          });
        }
      }
    } else {
      this.matchmakingQueue.push({
        ws,
        playerName,
        category,
        difficulty,
        joinedAt: Date.now(),
      });

      this.sendToWs(ws, {
        type: 'QUEUE_JOINED',
        category,
        position: this.matchmakingQueue.length,
      });
    }
  }

  private async handleJoin(
    ws: SessionWebSocket,
    roomCode: string,
    token: string | null,
    playerName?: string
  ) {
    const room = await duelRoomService.getRoomWithSecrets(roomCode);
    if (!room) {
      this.sendToWs(ws, { type: 'ERROR', message: 'Room not found' });
      try {
        ws.close(4004, 'Room not found');
      } catch {
        // ignore close error
      }
      return;
    }

    if (room.isExpired || room.status === 'EXPIRED' || room.expiresAt.getTime() <= Date.now()) {
      this.sendToWs(ws, { type: 'ERROR', message: 'Duel room has expired' });
      try {
        ws.close(4010, 'Duel room expired');
      } catch {
        // ignore close error
      }
      return;
    }

    const durationSeconds = room.matchDurationSeconds || 60;
    const computedRemaining =
      room.status === 'IN_PROGRESS' && room.endsAt
        ? Math.max(0, Math.ceil((room.endsAt.getTime() - Date.now()) / 1000))
        : durationSeconds;

    let state = this.activeRooms.get(roomCode);
    if (!state) {
      state = {
        code: roomCode,
        roomDoc: room,
        hostWs: null,
        opponentWs: null,
        hostId: room.host.id,
        opponentId: room.opponent?.id || null,
        secondsRemaining: computedRemaining,
        matchTimer: null,
        countdownTimer: null,
        forfeitTimer: null,
        cleanupTimer: null,
        matchStarted: room.status === 'IN_PROGRESS',
        matchFinished: room.status === 'FINISHED',
        isFinalizing: false,
        rematchOfferedByPlayerId: null,
      };
      this.activeRooms.set(roomCode, state);
    } else {
      state.roomDoc = room;
    }

    let isHost = false;
    let playerId = '';
    let issuedSessionToken: string | undefined;

    const isHostToken = duelRoomService.verifyPlayerToken(token, room.hostTokenHash);
    const isOpponentToken = duelRoomService.verifyPlayerToken(token, room.opponentTokenHash);

    if (isHostToken) {
      isHost = true;
      playerId = room.host.id;
      state.hostWs = ws;
    } else if (isOpponentToken && room.opponent) {
      isHost = false;
      playerId = room.opponent.id;
      state.opponentWs = ws;
    } else if (!token && !room.opponent && room.status === 'WAITING_FOR_OPPONENT') {
      // Unauthenticated visitor joining the open opponent slot directly by room code
      try {
        const joinResult = await duelRoomService.joinRoom(roomCode, playerName);
        isHost = false;
        playerId = joinResult.opponent.id;
        issuedSessionToken = joinResult.token;
        state.opponentId = playerId;
        state.opponentWs = ws;
        state.roomDoc = joinResult.room;
      } catch (joinErr: unknown) {
        this.sendToWs(ws, {
          type: 'ERROR',
          message: joinErr instanceof Error ? joinErr.message : 'Could not join room',
        });
        try {
          ws.close(4003, 'Could not join room');
        } catch {
          // ignore close error
        }
        return;
      }
    } else {
      this.sendToWs(ws, {
        type: 'ERROR',
        message: 'Unauthorized: invalid or missing player credential for this duel room',
      });
      try {
        ws.close(4001, 'Unauthorized duel access');
      } catch {
        // ignore close error
      }
      return;
    }

    if (state.forfeitTimer) {
      clearTimeout(state.forfeitTimer);
      state.forfeitTimer = null;
      this.broadcastToRoom(roomCode, { type: 'OPPONENT_RECONNECTED' });
    }

    await duelRoomRepository.setPlayerConnected(roomCode, isHost, true);

    const currentPlayer: DuelPlayer = isHost ? state.roomDoc.host : state.roomDoc.opponent!;
    const players: DuelPlayer[] = [state.roomDoc.host];
    if (state.roomDoc.opponent) {
      players.push(state.roomDoc.opponent);
    }

    ws.__duelSession = {
      ws,
      playerId,
      roomCode,
      isHost,
      isAlive: true,
    };

    // Keep sessionToken strictly on the private LOBBY_STATE sent only to the authenticated socket
    this.sendToWs(ws, {
      type: 'LOBBY_STATE',
      room: duelRoomService.toRoomSummary(state.roomDoc),
      players,
      currentUser: currentPlayer,
      ...(issuedSessionToken ? { sessionToken: issuedSessionToken } : {}),
    });

    if (!isHost && state.hostWs && state.roomDoc.opponent) {
      this.sendToWs(state.hostWs, {
        type: 'OPPONENT_JOINED',
        opponent: state.roomDoc.opponent,
      });
    }

    if (
      state.hostWs &&
      state.opponentWs &&
      state.roomDoc.status === 'WAITING_FOR_OPPONENT' &&
      !state.countdownTimer
    ) {
      this.startCountdown(roomCode);
    } else if (state.matchStarted && !state.matchFinished) {
      const clientQuestions = duelRoomService.getClientQuestions(state.roomDoc);
      const liveRemaining = state.roomDoc.endsAt
        ? Math.max(0, Math.ceil((state.roomDoc.endsAt.getTime() - Date.now()) / 1000))
        : state.secondsRemaining;
      state.secondsRemaining = liveRemaining;
      const endsAt = state.roomDoc.endsAt
        ? state.roomDoc.endsAt.toISOString()
        : new Date(Date.now() + liveRemaining * 1000).toISOString();

      this.sendToWs(ws, {
        type: 'MATCH_START',
        matchDurationSeconds: liveRemaining,
        questions: clientQuestions,
        endsAt,
      });
    } else if (state.matchFinished) {
      const results = duelRoomService.compileMatchResults(state.roomDoc);
      this.sendToWs(ws, { type: 'MATCH_FINISHED', results });
      if (state.rematchOfferedByPlayerId && state.rematchOfferedByPlayerId !== playerId) {
        this.sendToWs(ws, {
          type: 'REMATCH_OFFERED',
          fromPlayerId: state.rematchOfferedByPlayerId,
        });
      }
    }
  }

  private startCountdown(roomCode: string) {
    const state = this.activeRooms.get(roomCode);
    if (!state || state.countdownTimer) return;

    duelRoomRepository.updateStatus(roomCode, 'COUNTDOWN').catch(() => {});
    let countdown = 3;

    this.broadcastToRoom(roomCode, {
      type: 'COUNTDOWN_TICK',
      secondsRemaining: countdown,
    });

    state.countdownTimer = setInterval(async () => {
      countdown--;
      if (countdown > 0) {
        this.broadcastToRoom(roomCode, {
          type: 'COUNTDOWN_TICK',
          secondsRemaining: countdown,
        });
      } else {
        if (state.countdownTimer) {
          clearInterval(state.countdownTimer);
          state.countdownTimer = null;
        }
        await this.startMatch(roomCode);
      }
    }, 1000);
  }

  private async startMatch(roomCode: string) {
    const state = this.activeRooms.get(roomCode);
    if (!state || state.matchStarted || state.matchFinished) return;

    const startedAt = new Date();
    const durationSeconds = state.roomDoc.matchDurationSeconds || 60;
    const endsAt = new Date(startedAt.getTime() + durationSeconds * 1000);

    const updatedRoom = await duelRoomRepository.updateStatus(
      roomCode,
      'IN_PROGRESS',
      startedAt,
      endsAt
    );
    if (updatedRoom) {
      state.roomDoc = updatedRoom;
    }

    state.matchStarted = true;
    state.secondsRemaining = durationSeconds;

    const clientQuestions = duelRoomService.getClientQuestions(state.roomDoc);

    this.broadcastToRoom(roomCode, {
      type: 'MATCH_START',
      matchDurationSeconds: durationSeconds,
      questions: clientQuestions,
      endsAt: endsAt.toISOString(),
    });

    state.matchTimer = setInterval(async () => {
      if (state.matchFinished || state.isFinalizing) {
        if (state.matchTimer) {
          clearInterval(state.matchTimer);
          state.matchTimer = null;
        }
        return;
      }

      state.secondsRemaining = state.roomDoc.endsAt
        ? Math.max(0, Math.ceil((state.roomDoc.endsAt.getTime() - Date.now()) / 1000))
        : Math.max(0, state.secondsRemaining - 1);

      if (state.secondsRemaining <= 0) {
        if (state.matchTimer) {
          clearInterval(state.matchTimer);
          state.matchTimer = null;
        }
        await this.finishMatch(roomCode);
      }
    }, 1000);
  }

  private async finishMatch(roomCode: string, forfeitWinnerId?: string | null) {
    const state = this.activeRooms.get(roomCode);
    if (!state || state.matchFinished || state.isFinalizing) return;
    state.isFinalizing = true;

    try {
      if (state.countdownTimer) {
        clearInterval(state.countdownTimer);
        state.countdownTimer = null;
      }
      if (state.matchTimer) {
        clearInterval(state.matchTimer);
        state.matchTimer = null;
      }
      if (state.forfeitTimer) {
        clearTimeout(state.forfeitTimer);
        state.forfeitTimer = null;
      }

      state.matchFinished = true;

      const latestDoc = (await duelRoomService.getRoom(roomCode)) || state.roomDoc;
      await duelRoomRepository.updateStatus(roomCode, 'FINISHED');
      latestDoc.status = 'FINISHED';
      state.roomDoc = latestDoc;

      const results = duelRoomService.compileMatchResults(latestDoc, forfeitWinnerId);
      this.broadcastToRoom(roomCode, {
        type: 'MATCH_FINISHED',
        results,
      });

      this.scheduleRoomDisposal(roomCode);
    } finally {
      state.isFinalizing = false;
    }
  }

  private scheduleRoomDisposal(roomCode: string, delayMs: number = this.FINISHED_ROOM_TTL_MS) {
    const state = this.activeRooms.get(roomCode);
    if (!state) return;
    if (state.cleanupTimer) {
      clearTimeout(state.cleanupTimer);
    }
    state.cleanupTimer = setTimeout(() => {
      this.disposeRoom(roomCode);
    }, delayMs);
    if (typeof state.cleanupTimer.unref === 'function') {
      state.cleanupTimer.unref();
    }
  }

  private disposeRoom(roomCode: string) {
    const state = this.activeRooms.get(roomCode);
    if (!state) return;
    if (state.countdownTimer) clearInterval(state.countdownTimer);
    if (state.matchTimer) clearInterval(state.matchTimer);
    if (state.forfeitTimer) clearTimeout(state.forfeitTimer);
    if (state.cleanupTimer) clearTimeout(state.cleanupTimer);
    this.activeRooms.delete(roomCode);
  }

  private async handleClientMessage(
    ws: SessionWebSocket,
    message: DuelSocketClientMessage
  ) {
    const session = ws.__duelSession;

    switch (message.type) {
      case 'JOIN_QUEUE': {
        await this.handleJoinQueue(
          ws,
          message.category || 'javascript',
          message.difficulty || 'medium',
          message.playerName || 'Anonymous'
        );
        break;
      }

      case 'LEAVE_QUEUE': {
        this.removeFromQueue(ws);
        break;
      }

      case 'JOIN_DUEL': {
        await this.handleJoin(ws, message.roomCode.toUpperCase().trim(), null, message.playerName);
        break;
      }

      case 'SUBMIT_ANSWER': {
        if (!session) {
          this.sendToWs(ws, { type: 'ERROR', message: 'Not connected to a duel room' });
          return;
        }

        const state = this.activeRooms.get(session.roomCode);
        if (!state) {
          this.sendToWs(ws, { type: 'ERROR', message: 'Match is not in progress' });
          return;
        }

        state.answerQueue = (state.answerQueue ?? Promise.resolve()).then(async () => {
          const currentState = this.activeRooms.get(session.roomCode);
          if (!currentState || !currentState.matchStarted || currentState.matchFinished || currentState.isFinalizing) {
            this.sendToWs(ws, { type: 'ERROR', message: 'Match is not in progress' });
            return;
          }

          const remaining = currentState.roomDoc.endsAt
            ? Math.max(0, Math.ceil((currentState.roomDoc.endsAt.getTime() - Date.now()) / 1000))
            : currentState.secondsRemaining;

          if (remaining <= 0) {
            await this.finishMatch(session.roomCode);
            this.sendToWs(ws, { type: 'ERROR', message: 'Time has expired' });
            return;
          }

          try {
            const evalResult = await duelRoomService.evaluateAnswer(
              currentState.roomDoc,
              session.playerId,
              message.questionIndex,
              message.selectedOption,
              remaining
            );

            currentState.roomDoc = evalResult.room;

            this.sendToWs(ws, {
              type: 'ANSWER_RESULT',
              questionIndex: message.questionIndex,
              selectedOption: message.selectedOption,
              isCorrect: evalResult.isCorrect,
              scoreEarned: evalResult.scoreEarned,
              totalScore: evalResult.totalScore,
              nextQuestionIndex: evalResult.nextQuestionIndex,
            });

            const otherWs = session.isHost ? currentState.opponentWs : currentState.hostWs;
            if (otherWs) {
              this.sendToWs(otherWs, {
                type: 'PLAYER_PROGRESS',
                playerId: session.playerId,
                score: evalResult.totalScore,
                currentQuestionIndex: evalResult.nextQuestionIndex,
                isFinished: evalResult.isFinished,
              });
            }

            const hostFinished = currentState.roomDoc.host.isFinished;
            const oppFinished = currentState.roomDoc.opponent?.isFinished ?? false;
            if (hostFinished && oppFinished) {
              await this.finishMatch(session.roomCode);
            }
          } catch (err: unknown) {
            this.sendToWs(ws, {
              type: 'ERROR',
              message: err instanceof Error ? err.message : 'Error processing answer',
            });
          }
        });
        await state.answerQueue;
        break;
      }

      case 'REQUEST_REMATCH': {
        if (!session) return;
        const state = this.activeRooms.get(session.roomCode);
        if (!state || !state.matchFinished) return;
        if (state.rematchCreating || state.rematchNextCode) return;

        // If the rival had already requested a rematch, mutual click accepts cleanly once
        if (
          state.rematchOfferedByPlayerId &&
          state.rematchOfferedByPlayerId !== session.playerId
        ) {
          await this.executeRematchCreation(state, ws);
          return;
        }

        state.rematchOfferedByPlayerId = session.playerId;
        const otherWs = session.isHost ? state.opponentWs : state.hostWs;
        if (otherWs) {
          this.sendToWs(otherWs, {
            type: 'REMATCH_OFFERED',
            fromPlayerId: session.playerId,
          });
        }
        break;
      }

      case 'ACCEPT_REMATCH': {
        if (!session) return;
        const state = this.activeRooms.get(session.roomCode);
        if (!state || !state.matchFinished) {
          this.sendToWs(ws, {
            type: 'ERROR',
            message: 'Rematch is only available after a match has finished.',
          });
          return;
        }
        if (state.rematchCreating || state.rematchNextCode) {
          return;
        }
        if (
          !state.rematchOfferedByPlayerId ||
          state.rematchOfferedByPlayerId === session.playerId
        ) {
          this.sendToWs(ws, {
            type: 'ERROR',
            message: 'No pending rematch request from your opponent to accept.',
          });
          return;
        }

        await this.executeRematchCreation(state, ws);
        break;
      }
    }
  }

  private async executeRematchCreation(state: ActiveDuelState, triggerWs: SessionWebSocket): Promise<void> {
    if (state.rematchCreating || state.rematchNextCode) {
      return;
    }
    state.rematchCreating = true;
    try {
      state.rematchOfferedByPlayerId = null;
      const { room: newRoom, hostToken, opponentToken } = await duelRoomService.createRematch(
        state.roomDoc
      );
      state.rematchNextCode = newRoom.code;

      if (state.hostWs) {
        this.sendToWs(state.hostWs, {
          type: 'REMATCH_ACCEPTED',
          nextRoomCode: newRoom.code,
          sessionToken: hostToken,
        });
      }
      if (state.opponentWs) {
        this.sendToWs(state.opponentWs, {
          type: 'REMATCH_ACCEPTED',
          nextRoomCode: newRoom.code,
          ...(opponentToken ? { sessionToken: opponentToken } : {}),
        });
      }
    } catch (err: unknown) {
      this.sendToWs(triggerWs, {
        type: 'ERROR',
        message: err instanceof Error ? err.message : 'Failed to generate rematch',
      });
    } finally {
      state.rematchCreating = false;
    }
  }

  private handleDisconnect(ws: SessionWebSocket) {
    const session = ws.__duelSession;
    if (!session) return;

    const state = this.activeRooms.get(session.roomCode);
    if (!state) return;

    if (session.isHost) {
      if (state.hostWs === ws) state.hostWs = null;
    } else {
      if (state.opponentWs === ws) state.opponentWs = null;
    }

    duelRoomRepository.setPlayerConnected(session.roomCode, session.isHost, false).catch(() => {});

    // Cancel pending countdown cleanly if someone drops before match starts
    if (!state.matchStarted && !state.matchFinished && state.countdownTimer) {
      clearInterval(state.countdownTimer);
      state.countdownTimer = null;
      duelRoomRepository.updateStatus(session.roomCode, 'WAITING_FOR_OPPONENT').catch(() => {});
    }

    if (state.matchStarted && !state.matchFinished) {
      const remainingWs = session.isHost ? state.opponentWs : state.hostWs;
      if (remainingWs) {
        this.sendToWs(remainingWs, {
          type: 'OPPONENT_DISCONNECTED',
          gracePeriodSeconds: 15,
        });

        if (!state.forfeitTimer) {
          const disconnectedIsHost = session.isHost;
          state.forfeitTimer = setTimeout(async () => {
            if (state.matchFinished || state.isFinalizing) return;
            const winnerId = disconnectedIsHost ? state.opponentId || '' : state.hostId;
            this.broadcastToRoom(session.roomCode, {
              type: 'OPPONENT_FORFEITED',
              winnerId,
            });
            await this.finishMatch(session.roomCode, winnerId);
          }, 15000);
        }
      } else if (!state.hostWs && !state.opponentWs) {
        // Both players disconnected mid-match; keep state briefly for reconnect, then dispose
        this.scheduleRoomDisposal(session.roomCode, 30000);
      }
    } else if (state.matchFinished && !state.hostWs && !state.opponentWs) {
      this.disposeRoom(session.roomCode);
    }
  }

  public closeExpiredRooms(roomCodes: string[]): void {
    for (const code of roomCodes) {
      const state = this.activeRooms.get(code);
      if (!state) continue;
      if (state.hostWs && state.hostWs.readyState === WebSocket.OPEN) {
        this.sendToWs(state.hostWs, { type: 'ERROR', message: 'Duel room has expired' });
        try {
          state.hostWs.close(4010, 'Duel room expired');
        } catch {
          // ignore close error
        }
      }
      if (state.opponentWs && state.opponentWs.readyState === WebSocket.OPEN) {
        this.sendToWs(state.opponentWs, { type: 'ERROR', message: 'Duel room has expired' });
        try {
          state.opponentWs.close(4010, 'Duel room expired');
        } catch {
          // ignore close error
        }
      }
      this.disposeRoom(code);
    }
  }

  public closeAll(): void {
    if (this.pingInterval) {
      clearInterval(this.pingInterval);
      this.pingInterval = null;
    }
    this.matchmakingQueue = [];
    for (const code of Array.from(this.activeRooms.keys())) {
      this.disposeRoom(code);
    }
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

  private broadcastToRoom(roomCode: string, message: DuelSocketServerMessage) {
    const state = this.activeRooms.get(roomCode);
    if (!state) return;

    if (state.hostWs && state.hostWs.readyState === WebSocket.OPEN) {
      this.sendToWs(state.hostWs, message);
    }
    if (state.opponentWs && state.opponentWs.readyState === WebSocket.OPEN) {
      this.sendToWs(state.opponentWs, message);
    }
  }

  private sendToWs(ws: WebSocket, message: DuelSocketServerMessage) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(message));
    }
  }

  getMetrics(): { activeMatches: number; queuedPlayers: number; connectionCount: number } {
    let connectionCount = this.matchmakingQueue.length;
    this.activeRooms.forEach(room => {
      if (room.hostWs && room.hostWs.readyState === WebSocket.OPEN) connectionCount++;
      if (room.opponentWs && room.opponentWs.readyState === WebSocket.OPEN) connectionCount++;
    });
    return {
      activeMatches: this.activeRooms.size,
      queuedPlayers: this.matchmakingQueue.length,
      connectionCount,
    };
  }
}

export const duelWebSocketManager = new DuelWebSocketManager();
