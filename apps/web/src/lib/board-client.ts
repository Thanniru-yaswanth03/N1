import {
  BoardElement,
  BoardRoomSummary,
  BoardTemplate,
  BoardSocketClientMessage,
  BoardSocketServerMessage,
  BoardVoiceIceCandidatePayload,
  BoardVoiceRejectReason,
  BoardVoiceRoomState,
  BoardVoiceSignalType,
  ConnectedBoardUser,
  BoardChatMessage,
} from '@n1/shared';
import { resolvePublicApiUrl, resolvePublicWsUrl } from './env';
import { ApiJsonEnvelope, executeApiFetch, isNetworkOrCorsFailure, safeReadJson } from './network-error';

export class BoardApiError extends Error {
  code: string;
  statusCode?: number;

  constructor(message: string, code = 'BOARD_API_ERROR', statusCode?: number) {
    super(message);
    this.name = 'BoardApiError';
    this.code = code;
    this.statusCode = statusCode;
  }
}

export function classifyBoardLoadError(err: unknown): { title: string; message: string } {
  const apiErr = err as { code?: string; statusCode?: number; message?: string };
  if (isNetworkOrCorsFailure(err) || apiErr?.code === 'NETWORK_CORS_ERROR') {
    return {
      title: 'Connection / API Compatibility Error',
      message:
        apiErr?.message ||
        'Could not reach the Study Board server. This is a network, CORS preflight, or backend version error — not necessarily a missing room.',
    };
  }
  if (
    (err instanceof BoardApiError &&
      (err.statusCode === 404 || err.code === 'ROOM_NOT_FOUND' || err.code === 'INVALID_CODE')) ||
    apiErr?.statusCode === 404 ||
    apiErr?.code === 'ROOM_NOT_FOUND' ||
    apiErr?.code === 'INVALID_CODE'
  ) {
    return {
      title: 'Room Not Found',
      message: apiErr?.message || 'Study room not found or expired',
    };
  }
  return {
    title: 'Unable to Load Study Room',
    message: apiErr?.message || 'Failed to load study room',
  };
}

export function getBoardApiBase(): string {
  return resolvePublicApiUrl();
}

export interface BoardRoomDetail {
  code: string;
  title: string;
  template: BoardTemplate;
  elements: BoardElement[];
  messages?: BoardChatMessage[];
  kickedUserIds?: string[];
  createdAt: string;
  expiresAt: string;
  isExpired: boolean;
  timeRemainingSeconds: number;
  allowParticipantEditing?: boolean;
  creatorToken?: string;
  isCreator?: boolean;
}

export interface LocalBoardRecord {
  code: string;
  title: string;
  template: BoardTemplate;
  lastVisited: string;
}

export function saveCreatorToken(code: string, token: string): void {
  try {
    localStorage.setItem(`n1_board_creator_${code.toUpperCase().trim()}`, token);
  } catch {
    // LocalStorage might be disabled
  }
}

export function getStoredCreatorToken(code: string): string | null {
  try {
    const clean = code.toUpperCase().trim();
    return (
      localStorage.getItem(`n1_board_creator_${clean}`) ||
      localStorage.getItem(`board_creator_token_${clean}`) ||
      localStorage.getItem(`board_creator_${clean}`) ||
      localStorage.getItem(`creator_token_${clean}`) ||
      null
    );
  } catch {
    return null;
  }
}

/**
 * Returns a stable client identifier for anonymous room participation and kick enforcement.
 */
export function getBoardClientId(): string {
  if (typeof window === 'undefined') return 'cl_ssr';
  try {
    let id = localStorage.getItem('n1_board_client_id');
    if (!id) {
      id = `cl_${Math.random().toString(36).substring(2, 9)}_${Date.now().toString(36)}`;
      localStorage.setItem('n1_board_client_id', id);
    }
    return id;
  } catch {
    return `cl_${Math.random().toString(36).substring(2, 9)}`;
  }
}

/**
 * Stores local kick marker so browser navigation immediately bounces kicked user.
 */
export function markUserKicked(code: string): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(`n1_kicked_${code.toUpperCase().trim()}`, 'true');
  } catch {
    // ignore
  }
}

/**
 * Checks if user is marked as kicked locally.
 */
export function isUserKickedLocally(code: string): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return localStorage.getItem(`n1_kicked_${code.toUpperCase().trim()}`) === 'true';
  } catch {
    return false;
  }
}

/**
 * Creates a new Study Board room via REST API.
 */
export async function createBoardRoom(
  title: string = 'Study Session',
  template: BoardTemplate = 'blank',
  expiresInHours: number = 24
): Promise<BoardRoomSummary> {
  const apiBase = getBoardApiBase();
  const res = await executeApiFetch(
    `${apiBase}/api/board/rooms`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title, template, expiresInHours }),
    },
    'N1 Study Board API',
    (msg, code) => new BoardApiError(msg, code, 0)
  );

  const json = await safeReadJson<ApiJsonEnvelope<BoardRoomSummary>>(res);
  if (!res.ok || !json?.success || !json.data) {
    throw new BoardApiError(
      json?.error?.message || `Failed to create Study Board room (HTTP ${res.status})`,
      json?.error?.code || `HTTP_${res.status}`,
      res.status
    );
  }

  if (json.data.creatorToken) {
    saveCreatorToken(json.data.code, json.data.creatorToken);
  }

  saveRecentBoard({
    code: json.data.code,
    title: json.data.title,
    template: json.data.template,
    lastVisited: new Date().toISOString(),
  });

  return json.data;
}

export function getStoredParticipantToken(code: string): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return sessionStorage.getItem(`n1_board_participant_${code.toUpperCase().trim()}`);
  } catch {
    return null;
  }
}

export function saveParticipantToken(code: string, token: string): void {
  if (typeof window === 'undefined' || !token) return;
  try {
    sessionStorage.setItem(`n1_board_participant_${code.toUpperCase().trim()}`, token);
  } catch {
    // ignore
  }
}

/**
 * Fetches an active room by code.
 */
export async function fetchBoardRoom(code: string, token?: string | null): Promise<BoardRoomDetail> {
  const cleanCode = code.toUpperCase().trim();
  const clientId = getBoardClientId();
  const apiBase = getBoardApiBase();
  const resolvedToken = token || getStoredCreatorToken(cleanCode);
  const participantToken = getStoredParticipantToken(cleanCode);

  const headers: Record<string, string> = {
    'x-client-id': clientId,
  };
  if (resolvedToken) {
    headers['x-creator-token'] = resolvedToken;
  }
  if (participantToken) {
    headers['x-board-participant-token'] = participantToken;
  }

  const res = await executeApiFetch(
    `${apiBase}/api/board/rooms/${cleanCode}`,
    { headers },
    'N1 Study Board API',
    (msg, code) => new BoardApiError(msg, code, 0)
  );

  const json = await safeReadJson<ApiJsonEnvelope<BoardRoomDetail>>(res);

  if (res.status === 403 && json?.error?.code === 'USER_KICKED') {
    markUserKicked(cleanCode);
    throw new BoardApiError(
      json.error.message || 'You have been removed from this room by an admin.',
      'USER_KICKED',
      403
    );
  }

  if (res.status === 410) {
    return {
      code: cleanCode,
      title: 'Expired Room',
      template: 'blank',
      elements: [],
      messages: [],
      createdAt: '',
      expiresAt: '',
      isExpired: true,
      timeRemainingSeconds: 0,
    };
  }

  if (res.status === 404) {
    throw new BoardApiError(
      json?.error?.message || 'Study room not found or expired',
      json?.error?.code || 'ROOM_NOT_FOUND',
      404
    );
  }

  if (!res.ok || !json?.success || !json.data) {
    throw new BoardApiError(
      json?.error?.message || `Failed to load study room (HTTP ${res.status})`,
      json?.error?.code || `HTTP_${res.status}`,
      res.status
    );
  }

  if (json.data?.isCreator && json.data?.creatorToken) {
    saveCreatorToken(cleanCode, json.data.creatorToken);
  }

  saveRecentBoard({
    code: json.data.code,
    title: json.data.title,
    template: json.data.template,
    lastVisited: new Date().toISOString(),
  });

  return json.data;
}

/**
 * Claims host authority using a secret Host Key.
 */
export async function claimBoardHost(code: string, token: string): Promise<boolean> {
  const cleanCode = code.toUpperCase().trim();
  const apiBase = getBoardApiBase();
  try {
    const res = await fetch(`${apiBase}/api/board/rooms/${cleanCode}/claim-host`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: token.trim() }),
    });
    const json = await res.json();
    if (res.ok && json.success && json.data?.isCreator) {
      saveCreatorToken(cleanCode, json.data.token || token.trim());
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * Updates canvas elements via REST API (fallback for WebSockets).
 */
export async function syncBoardElements(code: string, elements: BoardElement[]): Promise<boolean> {
  try {
    const cleanCode = code.toUpperCase().trim();
    const clientId = getBoardClientId();
    const apiBase = getBoardApiBase();
    const creatorToken = getStoredCreatorToken(cleanCode);
    const participantToken = getStoredParticipantToken(cleanCode);
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'x-client-id': clientId,
    };
    if (creatorToken) {
      headers['x-creator-token'] = creatorToken;
    }
    if (participantToken) {
      headers['x-board-participant-token'] = participantToken;
    }
    const res = await fetch(`${apiBase}/api/board/rooms/${cleanCode}/elements`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({ elements }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Clears canvas elements from a room.
 */
export async function clearBoardElements(code: string): Promise<boolean> {
  try {
    const cleanCode = code.toUpperCase().trim();
    const clientId = getBoardClientId();
    const apiBase = getBoardApiBase();
    const creatorToken = getStoredCreatorToken(cleanCode);
    const participantToken = getStoredParticipantToken(cleanCode);
    const headers: Record<string, string> = {
      'x-client-id': clientId,
    };
    if (creatorToken) {
      headers['x-creator-token'] = creatorToken;
    }
    if (participantToken) {
      headers['x-board-participant-token'] = participantToken;
    }
    const res = await fetch(`${apiBase}/api/board/rooms/${cleanCode}/clear`, {
      method: 'POST',
      headers,
    });
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Saves a board to localStorage recent list.
 */
export function saveRecentBoard(record: LocalBoardRecord): void {
  try {
    const existing = getRecentBoards();
    const filtered = existing.filter(b => b.code !== record.code);
    const updated = [record, ...filtered].slice(0, 10);
    localStorage.setItem('n1_recent_boards', JSON.stringify(updated));
  } catch {
    // LocalStorage may fail in private mode
  }
}

/**
 * Retrieves recent boards from localStorage.
 */
export function getRecentBoards(): LocalBoardRecord[] {
  try {
    const raw = localStorage.getItem('n1_recent_boards');
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export type BoardConnectionStatus = 'CONNECTING' | 'CONNECTED' | 'RECONNECTING' | 'DISCONNECTED';

/**
 * Real-time WebSocket connection helper.
 */
export interface BoardSocketCallbacks {
  onRoomState: (
    room: BoardRoomSummary,
    elements: BoardElement[],
    users: ConnectedBoardUser[],
    currentUser: ConnectedBoardUser,
    isCreator: boolean,
    allowParticipantEditing: boolean,
    role?: 'admin' | 'participant',
    presenterUserId?: string | null,
    recentMessages?: BoardChatMessage[],
    voiceState?: BoardVoiceRoomState
  ) => void;
  onUserJoined: (user: ConnectedBoardUser) => void;
  onUserLeft: (userId: string) => void;
  onUserCursor: (userId: string, userName: string, userColor: string, x: number, y: number) => void;
  onElementsSync: (elements: BoardElement[]) => void;
  onElementSync: (element: BoardElement, action: 'add' | 'update' | 'delete') => void;
  onBoardCleared: () => void;
  onRoomExpired: () => void;
  onError?: (message: string) => void;
  onConnectionChange: (connected: boolean) => void;
  onConnectionStatusChange?: (status: BoardConnectionStatus) => void;
  onChatMessage?: (message: BoardChatMessage) => void;
  onHandState?: (state: { userId: string; userName: string; handRaised: boolean }) => void;
  onReactionBurst?: (reaction: { id: string; userId: string; userName: string; emoji: string }) => void;
  onUserKicked?: (event: { userId: string; userName: string; reason?: string }) => void;
  onKicked?: (reason?: string) => void;
  onLiveDrawChunk?: (chunk: {
    userId: string;
    userName: string;
    strokeId: string;
    points: { x: number; y: number }[];
    color: string;
    strokeWidth: number;
    isHighlighter?: boolean;
    isFinished?: boolean;
  }) => void;
  onViewportUpdate?: (viewport: {
    userId: string;
    panX: number;
    panY: number;
    zoom: number;
  }) => void;
  onActivityIndicator?: (activity: {
    userId: string;
    userName: string;
    action: string;
    details?: string;
    timestamp: number;
  }) => void;
  onPermissionsUpdated?: (allowParticipantEditing: boolean) => void;
  onRoleUpdated?: (update: {
    userId: string;
    role: 'admin' | 'participant';
    userName?: string;
  }) => void;
  onPresentationState?: (state: {
    presenterUserId: string | null;
    presenterName?: string;
  }) => void;
  onHostClaimed?: (creatorToken?: string) => void;
  onVoiceState?: (voiceState: BoardVoiceRoomState) => void;
  onVoiceSignal?: (signal: {
    fromUserId: string;
    signalType: BoardVoiceSignalType;
    sdp?: string;
    candidate?: BoardVoiceIceCandidatePayload;
  }) => void;
  onVoiceRejected?: (event: { reason: BoardVoiceRejectReason; message: string }) => void;
  onVoiceRemoved?: (event: { reason: string }) => void;
  onVoiceHostMuted?: (event: { byUserName: string }) => void;
}

export function connectBoardSocket(
  roomCode: string,
  callbacks: BoardSocketCallbacks,
  userName?: string,
  creatorToken?: string | null
): {
  sendCursor: (x: number, y: number) => void;
  sendElementsUpdate: (elements: BoardElement[]) => void;
  sendElementChange: (element: BoardElement, action: 'add' | 'update' | 'delete') => void;
  sendClearBoard: () => void;
  sendLiveDraw: (
    strokeId: string,
    points: { x: number; y: number }[],
    color: string,
    strokeWidth: number,
    isHighlighter?: boolean,
    isFinished?: boolean
  ) => void;
  sendViewportSync: (panX: number, panY: number, zoom: number) => void;
  sendActivityBroadcast: (action: string, details?: string) => void;
  sendTogglePermissions: (allowParticipantEditing: boolean) => void;
  sendPromoteUser: (targetUserId: string) => void;
  sendRevokeAdmin: (targetUserId: string) => void;
  sendKickUser: (targetUserId: string, reason?: string) => void;
  sendChatMessage: (text: string, messageId?: string) => void;
  sendRaiseHand: (raised: boolean) => void;
  sendLowerHand: (targetUserId?: string) => void;
  sendLowerAllHands: () => void;
  sendClaimHost: (token: string) => void;
  sendReaction: (emoji: string) => void;
  sendStartPresenting: () => void;
  sendStopPresenting: () => void;
  sendVoiceJoin: (listenOnly?: boolean, muted?: boolean) => void;
  sendVoiceLeave: () => void;
  sendVoiceSetSelfState: (muted: boolean, listenOnly?: boolean) => void;
  sendVoiceRequestSpeak: (requested: boolean) => void;
  sendVoiceSignal: (
    targetUserId: string,
    signalType: BoardVoiceSignalType,
    payload: { sdp?: string; candidate?: BoardVoiceIceCandidatePayload }
  ) => void;
  sendVoiceHostMute: (targetUserId: string) => void;
  sendVoiceHostMuteAll: () => void;
  sendVoiceHostSetRestrict: (targetUserId: string, restricted: boolean) => void;
  sendVoiceHostRemove: (targetUserId: string) => void;
  sendVoiceHostSetEnabled: (enabled: boolean) => void;
  disconnect: () => void;
} {
  let ws: WebSocket | null = null;
  let isClosedManually = false;
  let hasConnectedOnce = false;
  let isRoomJoined = false;
  let reconnectTimeout: NodeJS.Timeout | null = null;
  let pingInterval: NodeJS.Timeout | null = null;

  const clientId = getBoardClientId();
  const resolvedToken = creatorToken || getStoredCreatorToken(roomCode);
  const participantToken = getStoredParticipantToken(roomCode);

  const wsUrl = (() => {
    return resolvePublicWsUrl('/ws/board');
  })();

  const sendJoinPayload = () => {
    if (ws && ws.readyState === WebSocket.OPEN) {
      try {
        ws.send(
          JSON.stringify({
            type: 'JOIN',
            roomCode: roomCode.toUpperCase().trim(),
            userName: userName || undefined,
            clientId,
            creatorToken: resolvedToken || undefined,
            token: resolvedToken || undefined,
            participantToken: participantToken || undefined,
          })
        );
      } catch {
        // ignore send error
      }
    }
  };

  const connect = () => {
    try {
      callbacks.onConnectionStatusChange?.(hasConnectedOnce ? 'RECONNECTING' : 'CONNECTING');
      ws = new WebSocket(wsUrl);

      ws.onopen = () => {
        hasConnectedOnce = true;
        callbacks.onConnectionChange(true);
        callbacks.onConnectionStatusChange?.('CONNECTED');

        // Always send explicit JOIN message immediately on socket open for maximum reverse-proxy compatibility
        sendJoinPayload();

        // Application-level keepalive heartbeat every 18 seconds
        if (pingInterval) clearInterval(pingInterval);
        pingInterval = setInterval(() => {
          if (ws && ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'PING' }));
          }
        }, 18000);
      };

      ws.onmessage = event => {
        try {
          const msg = JSON.parse(event.data) as BoardSocketServerMessage;
          switch (msg.type) {
            case 'ROOM_STATE':
              isRoomJoined = true;
              if (msg.room.creatorToken) {
                saveCreatorToken(roomCode, msg.room.creatorToken);
              }
              if (msg.participantToken) {
                saveParticipantToken(roomCode, msg.participantToken);
              }
              callbacks.onRoomState(
                msg.room,
                msg.elements,
                msg.users,
                msg.currentUser,
                msg.isCreator,
                msg.allowParticipantEditing,
                msg.role,
                msg.presenterUserId,
                msg.recentMessages,
                msg.voiceState
              );
              break;
            case 'USER_JOINED':
              callbacks.onUserJoined(msg.user);
              break;
            case 'USER_LEFT':
              callbacks.onUserLeft(msg.userId);
              break;
            case 'USER_KICKED':
              callbacks.onUserKicked?.(msg);
              break;
            case 'KICKED':
              markUserKicked(roomCode);
              callbacks.onKicked?.(msg.reason);
              break;
            case 'HOST_CLAIMED':
              if (msg.creatorToken) {
                saveCreatorToken(roomCode, msg.creatorToken);
              }
              callbacks.onHostClaimed?.(msg.creatorToken);
              break;
            case 'CHAT_BROADCAST':
              callbacks.onChatMessage?.(msg.message);
              break;
            case 'HAND_STATE':
              callbacks.onHandState?.(msg);
              break;
            case 'REACTION_BURST':
              callbacks.onReactionBurst?.(msg);
              break;
            case 'USER_CURSOR':
              callbacks.onUserCursor(msg.userId, msg.userName, msg.userColor, msg.x, msg.y);
              break;
            case 'ELEMENTS_SYNC':
              callbacks.onElementsSync(msg.elements);
              break;
            case 'ELEMENT_SYNC':
              callbacks.onElementSync(msg.element, msg.action);
              break;
            case 'BOARD_CLEARED':
              callbacks.onBoardCleared();
              break;
            case 'ROOM_EXPIRED':
              callbacks.onRoomExpired();
              break;
            case 'ERROR':
              if (msg.message === 'Unauthorized: must join a room first') {
                // Auto-recover: re-emit JOIN message immediately
                sendJoinPayload();
              }
              callbacks.onError?.(msg.message);
              break;
            case 'LIVE_DRAW_CHUNK':
              callbacks.onLiveDrawChunk?.(msg);
              break;
            case 'VIEWPORT_UPDATE':
              callbacks.onViewportUpdate?.(msg);
              break;
            case 'ACTIVITY_INDICATOR':
              callbacks.onActivityIndicator?.(msg);
              break;
            case 'PERMISSIONS_UPDATED':
              callbacks.onPermissionsUpdated?.(msg.allowParticipantEditing);
              break;
            case 'ROLE_UPDATED':
              callbacks.onRoleUpdated?.(msg);
              break;
            case 'PRESENTATION_STATE':
              callbacks.onPresentationState?.(msg);
              break;
            case 'VOICE_STATE':
              callbacks.onVoiceState?.(msg.voiceState);
              break;
            case 'VOICE_SIGNAL':
              callbacks.onVoiceSignal?.(msg);
              break;
            case 'VOICE_REJECTED':
              callbacks.onVoiceRejected?.(msg);
              break;
            case 'VOICE_REMOVED':
              callbacks.onVoiceRemoved?.(msg);
              break;
            case 'VOICE_HOST_MUTED':
              callbacks.onVoiceHostMuted?.(msg);
              break;
            case 'PONG':
              // Keepalive acknowledged
              break;
          }
        } catch {
          // ignore malformed message
        }
      };

      ws.onclose = event => {
        isRoomJoined = false;
        if (pingInterval) {
          clearInterval(pingInterval);
          pingInterval = null;
        }
        callbacks.onConnectionChange(false);
        if (isClosedManually) {
          callbacks.onConnectionStatusChange?.('DISCONNECTED');
          return;
        }

        if (event.code === 4010) {
          callbacks.onConnectionStatusChange?.('DISCONNECTED');
          callbacks.onRoomExpired();
          return;
        }

        if (event.code === 4003) {
          markUserKicked(roomCode);
          callbacks.onConnectionStatusChange?.('DISCONNECTED');
          callbacks.onKicked?.('You have been removed from this study room by an admin.');
          return;
        }

        if (event.code !== 4004 && event.code !== 4003) {
          callbacks.onConnectionStatusChange?.('RECONNECTING');
          reconnectTimeout = setTimeout(connect, 2500);
        } else {
          callbacks.onConnectionStatusChange?.('DISCONNECTED');
        }
      };

      ws.onerror = () => {
        callbacks.onConnectionChange(false);
        callbacks.onConnectionStatusChange?.(hasConnectedOnce ? 'RECONNECTING' : 'DISCONNECTED');
      };
    } catch {
      callbacks.onConnectionChange(false);
      callbacks.onConnectionStatusChange?.('DISCONNECTED');
    }
  };

  connect();

  const send = (msg: BoardSocketClientMessage) => {
    if (ws && ws.readyState === WebSocket.OPEN) {
      // Prioritize JOIN and PING; hold other messages until room membership is confirmed
      if (!isRoomJoined && msg.type !== 'JOIN' && msg.type !== 'PING') {
        return;
      }
      ws.send(JSON.stringify(msg));
    }
  };

  return {
    sendCursor: (x: number, y: number) => {
      send({ type: 'CURSOR_MOVE', x, y });
    },
    sendElementsUpdate: (elements: BoardElement[]) => {
      send({ type: 'ELEMENTS_UPDATE', elements });
    },
    sendElementChange: (element: BoardElement, action: 'add' | 'update' | 'delete') => {
      send({ type: 'ELEMENT_CHANGE', element, action });
    },
    sendClearBoard: () => {
      send({ type: 'CLEAR_BOARD' });
    },
    sendLiveDraw: (
      strokeId: string,
      points: { x: number; y: number }[],
      color: string,
      strokeWidth: number,
      isHighlighter?: boolean,
      isFinished?: boolean
    ) => {
      send({
        type: 'LIVE_DRAW',
        strokeId,
        points,
        color,
        strokeWidth,
        isHighlighter,
        isFinished,
      });
    },
    sendViewportSync: (panX: number, panY: number, zoom: number) => {
      send({ type: 'VIEWPORT_SYNC', panX, panY, zoom });
    },
    sendActivityBroadcast: (action: string, details?: string) => {
      send({ type: 'ACTIVITY_BROADCAST', action, details });
    },
    sendTogglePermissions: (allowParticipantEditing: boolean) => {
      send({ type: 'TOGGLE_PERMISSIONS', allowParticipantEditing });
    },
    sendPromoteUser: (targetUserId: string) => {
      send({ type: 'PROMOTE_USER', targetUserId });
    },
    sendRevokeAdmin: (targetUserId: string) => {
      send({ type: 'REVOKE_ADMIN', targetUserId });
    },
    sendKickUser: (targetUserId: string, reason?: string) => {
      send({ type: 'KICK_USER', targetUserId, reason });
    },
    sendChatMessage: (text: string, messageId?: string) => {
      send({ type: 'CHAT_MESSAGE', text, messageId });
    },
    sendRaiseHand: (raised: boolean) => {
      send({ type: 'RAISE_HAND', raised });
    },
    sendLowerHand: (targetUserId?: string) => {
      send({ type: 'LOWER_HAND', targetUserId });
    },
    sendLowerAllHands: () => {
      send({ type: 'LOWER_HAND', targetUserId: 'ALL' });
    },
    sendClaimHost: (token: string) => {
      send({ type: 'CLAIM_HOST', token });
    },
    sendReaction: (emoji: string) => {
      send({ type: 'SEND_REACTION', emoji });
    },
    sendStartPresenting: () => {
      send({ type: 'START_PRESENTING' });
    },
    sendStopPresenting: () => {
      send({ type: 'STOP_PRESENTING' });
    },
    sendVoiceJoin: (listenOnly = false, muted = true) => {
      send({ type: 'VOICE_JOIN', listenOnly, muted });
    },
    sendVoiceLeave: () => {
      send({ type: 'VOICE_LEAVE' });
    },
    sendVoiceSetSelfState: (muted: boolean, listenOnly?: boolean) => {
      send({ type: 'VOICE_SET_SELF_STATE', muted, listenOnly });
    },
    sendVoiceRequestSpeak: (requested: boolean) => {
      send({ type: 'VOICE_REQUEST_SPEAK', requested });
    },
    sendVoiceSignal: (targetUserId, signalType, payload) => {
      send({
        type: 'VOICE_SIGNAL',
        targetUserId,
        signalType,
        sdp: payload.sdp,
        candidate: payload.candidate,
      });
    },
    sendVoiceHostMute: (targetUserId: string) => {
      send({ type: 'VOICE_HOST_MUTE', targetUserId });
    },
    sendVoiceHostMuteAll: () => {
      send({ type: 'VOICE_HOST_MUTE_ALL' });
    },
    sendVoiceHostSetRestrict: (targetUserId: string, restricted: boolean) => {
      send({ type: 'VOICE_HOST_SET_RESTRICT', targetUserId, restricted });
    },
    sendVoiceHostRemove: (targetUserId: string) => {
      send({ type: 'VOICE_HOST_REMOVE', targetUserId });
    },
    sendVoiceHostSetEnabled: (enabled: boolean) => {
      send({ type: 'VOICE_HOST_SET_ENABLED', enabled });
    },
    disconnect: () => {
      isClosedManually = true;
      if (pingInterval) {
        clearInterval(pingInterval);
        pingInterval = null;
      }
      if (reconnectTimeout) clearTimeout(reconnectTimeout);
      if (ws) {
        ws.close();
      }
    },
  };
}
