import {
  CreateDuelRoomInput,
  DuelClientQuestion,
  DuelMatchResults,
  DuelPlayer,
  DuelRoomSummary,
  DuelSocketClientMessage,
  DuelSocketServerMessage,
} from '@n1/shared';
import { resolvePublicApiUrl, resolvePublicWsUrl } from './env';
import { ApiJsonEnvelope, executeApiFetch, safeReadJson } from './network-error';

export class DuelApiError extends Error {
  code: string;
  statusCode?: number;

  constructor(message: string, code = 'DUEL_API_ERROR', statusCode?: number) {
    super(message);
    this.name = 'DuelApiError';
    this.code = code;
    this.statusCode = statusCode;
  }
}

async function duelFetchJson<T>(
  url: string,
  init: RequestInit | undefined,
  fallbackMessage: string
): Promise<T> {
  const res = await executeApiFetch(
    url,
    init,
    'N1 Duel API',
    (msg, code) => new DuelApiError(msg, code, 0)
  );

  const body = await safeReadJson<ApiJsonEnvelope<T>>(res);
  if (!res.ok) {
    throw new DuelApiError(
      body?.error?.message || `${fallbackMessage} (HTTP ${res.status})`,
      body?.error?.code || (res.status === 404 ? 'ROOM_NOT_FOUND' : `HTTP_${res.status}`),
      res.status
    );
  }
  return body?.data as T;
}

const getApiBase = (): string => resolvePublicApiUrl();

const getWsBase = (): string => {
  if (typeof window === 'undefined') return 'ws://localhost:5000/ws/duel';
  return resolvePublicWsUrl('/ws/duel');
};

export async function createDuelRoom(data: CreateDuelRoomInput): Promise<{
  code: string;
  hostToken: string;
  hostPlayer: DuelPlayer;
  room: DuelRoomSummary;
}> {
  return duelFetchJson(
    `${getApiBase()}/api/duel/rooms`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    },
    'Failed to create duel challenge'
  );
}

export async function getDuelRoom(code: string): Promise<{
  room: DuelRoomSummary;
  host: { id: string; name: string; color: string };
  opponent: { id: string; name: string; color: string } | null;
}> {
  return duelFetchJson(
    `${getApiBase()}/api/duel/rooms/${code.toUpperCase().trim()}`,
    undefined,
    'Failed to retrieve duel room'
  );
}

export async function joinDuelRoom(
  code: string,
  playerName?: string
): Promise<{
  code: string;
  playerToken: string;
  player: DuelPlayer;
  room: DuelRoomSummary;
}> {
  return duelFetchJson(
    `${getApiBase()}/api/duel/rooms/${code.toUpperCase().trim()}/join`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ playerName }),
    },
    'Failed to join duel room'
  );
}

export interface DuelSocketCallbacks {
  onLobbyState?: (data: {
    room: DuelRoomSummary;
    players: DuelPlayer[];
    currentUser: DuelPlayer;
    sessionToken?: string;
  }) => void;
  onQueueJoined?: (data: { category: string; position: number }) => void;
  onMatchFound?: (data: { roomCode: string; token: string; opponent: { name: string } }) => void;
  onOpponentJoined?: (opponent: DuelPlayer) => void;
  onCountdownTick?: (secondsRemaining: number) => void;
  onMatchStart?: (data: {
    matchDurationSeconds: number;
    questions: DuelClientQuestion[];
    endsAt: string;
  }) => void;
  onAnswerResult?: (data: {
    questionIndex: number;
    selectedOption: number;
    isCorrect: boolean;
    scoreEarned: number;
    totalScore: number;
    nextQuestionIndex: number;
  }) => void;
  onPlayerProgress?: (data: {
    playerId: string;
    score: number;
    currentQuestionIndex: number;
    isFinished: boolean;
  }) => void;
  onMatchFinished?: (results: DuelMatchResults) => void;
  onOpponentDisconnected?: (gracePeriodSeconds: number) => void;
  onOpponentReconnected?: () => void;
  onOpponentForfeited?: (winnerId: string) => void;
  onRematchOffered?: (fromPlayerId: string) => void;
  onRematchAccepted?: (data: { nextRoomCode: string; sessionToken?: string }) => void;
  onError?: (message: string) => void;
  onConnectionChange?: (connected: boolean) => void;
}

export class DuelSocketClient {
  private ws: WebSocket | null = null;
  private roomCode: string = '';
  private token?: string;
  private playerName?: string;
  private reconnectAttempts = 0;
  private maxReconnectAttempts = 5;
  private intentionallyClosed = false;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(private callbacks: DuelSocketCallbacks) {}

  public connect(roomCode: string, token?: string, playerName?: string): void {
    this.roomCode = roomCode.toUpperCase().trim();
    this.token = token;
    this.playerName = playerName;
    this.intentionallyClosed = false;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      this.ws.onclose = null;
      this.ws.close();
      this.ws = null;
    }

    if (typeof window === 'undefined') return;

    const baseWs = getWsBase();
    const url = new URL(baseWs);
    url.searchParams.set('roomCode', this.roomCode);
    if (this.token) url.searchParams.set('token', this.token);
    if (this.playerName) url.searchParams.set('playerName', this.playerName);

    try {
      this.ws = new WebSocket(url.toString());

      this.ws.onopen = () => {
        this.reconnectAttempts = 0;
        this.callbacks.onConnectionChange?.(true);
      };

      this.ws.onmessage = (event: MessageEvent) => {
        try {
          const message: DuelSocketServerMessage = JSON.parse(event.data);
          this.handleServerMessage(message);
        } catch (err) {
          console.error('[DuelSocket] Failed to parse message', err);
        }
      };

      this.ws.onclose = () => {
        this.callbacks.onConnectionChange?.(false);
        if (!this.intentionallyClosed && this.reconnectAttempts < this.maxReconnectAttempts) {
          this.reconnectAttempts++;
          this.reconnectTimer = setTimeout(() => {
            this.reconnectTimer = null;
            if (!this.intentionallyClosed) {
              this.connect(this.roomCode, this.token, this.playerName);
            }
          }, 1500);
        }
      };

      this.ws.onerror = () => {
        this.callbacks.onError?.('Real-time connection error');
      };
    } catch (err) {
      console.error('[DuelSocket] Connection instantiation failed', err);
      this.callbacks.onError?.('Could not initiate WebSocket connection');
    }
  }

  public joinQueue(category?: string, difficulty?: string, playerName?: string): void {
    this.intentionallyClosed = false;
    if (typeof window === 'undefined') return;

    const baseWs = getWsBase();
    try {
      if (this.ws) {
        this.ws.close();
      }
      this.ws = new WebSocket(baseWs);

      this.ws.onopen = () => {
        this.callbacks.onConnectionChange?.(true);
        this.send({
          type: 'JOIN_QUEUE',
          category: category as any,
          difficulty: difficulty as any,
          playerName,
        });
      };

      this.ws.onmessage = (event: MessageEvent) => {
        try {
          const message: DuelSocketServerMessage = JSON.parse(event.data);
          this.handleServerMessage(message);
        } catch (err) {
          console.error('[DuelSocket] Failed to parse message', err);
        }
      };

      this.ws.onclose = () => {
        this.callbacks.onConnectionChange?.(false);
      };

      this.ws.onerror = () => {
        this.callbacks.onError?.('Matchmaking connection error');
      };
    } catch (err) {
      this.callbacks.onError?.('Could not connect to matchmaking queue');
    }
  }

  public leaveQueue(): void {
    this.send({ type: 'LEAVE_QUEUE' });
    this.disconnect();
  }


  private handleServerMessage(message: DuelSocketServerMessage): void {
    switch (message.type) {
      case 'QUEUE_JOINED':
        this.callbacks.onQueueJoined?.(message);
        break;
      case 'MATCH_FOUND':
        this.callbacks.onMatchFound?.(message);
        break;
      case 'LOBBY_STATE':
        if (message.sessionToken) {
          this.token = message.sessionToken;
        }
        this.callbacks.onLobbyState?.(message);
        break;
      case 'OPPONENT_JOINED':
        this.callbacks.onOpponentJoined?.(message.opponent);
        break;
      case 'COUNTDOWN_TICK':
        this.callbacks.onCountdownTick?.(message.secondsRemaining);
        break;
      case 'MATCH_START':
        this.callbacks.onMatchStart?.(message);
        break;
      case 'ANSWER_RESULT':
        this.callbacks.onAnswerResult?.(message);
        break;
      case 'PLAYER_PROGRESS':
        this.callbacks.onPlayerProgress?.(message);
        break;
      case 'MATCH_FINISHED':
        this.callbacks.onMatchFinished?.(message.results);
        break;
      case 'OPPONENT_DISCONNECTED':
        this.callbacks.onOpponentDisconnected?.(message.gracePeriodSeconds);
        break;
      case 'OPPONENT_RECONNECTED':
        this.callbacks.onOpponentReconnected?.();
        break;
      case 'OPPONENT_FORFEITED':
        this.callbacks.onOpponentForfeited?.(message.winnerId);
        break;
      case 'REMATCH_OFFERED':
        this.callbacks.onRematchOffered?.(message.fromPlayerId);
        break;
      case 'REMATCH_ACCEPTED':
        this.callbacks.onRematchAccepted?.({
          nextRoomCode: message.nextRoomCode,
          sessionToken: message.sessionToken,
        });
        break;
      case 'ERROR':
        this.callbacks.onError?.(message.message);
        break;
    }
  }

  public submitAnswer(questionIndex: number, selectedOption: number): void {
    this.send({
      type: 'SUBMIT_ANSWER',
      questionIndex,
      selectedOption,
    });
  }

  public requestRematch(): void {
    this.send({ type: 'REQUEST_REMATCH' });
  }

  public acceptRematch(): void {
    this.send({ type: 'ACCEPT_REMATCH' });
  }

  private send(msg: DuelSocketClientMessage): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
    }
  }

  public disconnect(): void {
    this.intentionallyClosed = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      this.ws.onclose = null;
      this.ws.close();
      this.ws = null;
    }
  }
}
