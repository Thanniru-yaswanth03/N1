import { Router, Request, Response, NextFunction } from 'express';
import { createBoardRoomSchema, updateBoardElementsSchema } from '@n1/validation';
import { boardRoomService } from '../services/board-room.service.js';
import { boardCreationRateLimiter } from '../security/rate-limiter.js';
import { boardWebSocketManager } from '../websocket/board.socket.js';
import { env } from '../config/env.js';
import { buildBoardIpKickMarker, verifyBoardParticipantToken } from '../security/tokens.js';

function extractCreatorToken(req: Request, res?: Response): string | undefined {
  const headerToken = (req.headers['x-creator-token'] as string | undefined) ||
    (req.body?.creatorToken as string | undefined);
  const queryToken =
    (req.query.token as string | undefined) ||
    (req.query.creatorToken as string | undefined) ||
    (req.query.host as string | undefined);

  if (!headerToken && queryToken && res && !res.headersSent) {
    res.setHeader('X-N1-Deprecated-Auth', 'query-token');
  }

  return (headerToken || queryToken)?.trim() || undefined;
}

function collectKickedCheckIdentifiers(
  req: Request,
  roomCode: string,
  hasValidCreator: boolean
): string[] {
  const identifiers: string[] = [];
  const clientId = ((req.headers['x-client-id'] as string) || (req.query.clientId as string))?.trim();
  if (clientId) identifiers.push(clientId);

  const rawParticipantToken = req.headers['x-board-participant-token'] as string | undefined;
  const verifiedParticipant = verifyBoardParticipantToken(
    rawParticipantToken,
    roomCode,
    env.JWT_SECRET
  );
  if (verifiedParticipant.valid && verifiedParticipant.participantId) {
    identifiers.push(verifiedParticipant.participantId);
  } else if (!hasValidCreator) {
    const ipMarker = buildBoardIpKickMarker(req.headers['x-forwarded-for'], req.ip || req.socket?.remoteAddress);
    if (ipMarker) identifiers.push(ipMarker);
  }
  return identifiers;
}

export const boardRouter = Router();

/**
 * POST /api/board/rooms
 * Creates a new anonymous study board room.
 */
boardRouter.post(
  '/rooms',
  boardCreationRateLimiter,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const parseResult = createBoardRoomSchema.safeParse(req.body);
      if (!parseResult.success) {
        res.status(400).json({
          success: false,
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Invalid room configuration',
            details: parseResult.error.errors.map(e => ({
              field: e.path.join('.'),
              issue: e.message,
            })),
          },
          timestamp: new Date().toISOString(),
        });
        return;
      }

      const room = await boardRoomService.createRoom(parseResult.data);

      res.status(201).json({
        success: true,
        data: room,
        timestamp: new Date().toISOString(),
      });
      return;
    } catch (err) {
      next(err);
      return;
    }
  }
);

/**
 * GET /api/board/rooms/:code
 * Retrieves room metadata and canvas elements.
 */
boardRouter.get(
  '/rooms/:code',
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const code = req.params.code?.toUpperCase().trim();
      if (!code || !/^[A-Z0-9]{6}$/.test(code)) {
        res.status(400).json({
          success: false,
          error: {
            code: 'INVALID_CODE',
            message: 'Room code must be a 6-character alphanumeric string',
          },
          timestamp: new Date().toISOString(),
        });
        return;
      }

      const token = extractCreatorToken(req, res);

      const room = await boardRoomService.getRoom(code, token);
      if (!room) {
        res.status(404).json({
          success: false,
          error: {
            code: 'ROOM_NOT_FOUND',
            message: 'Study room not found',
          },
          timestamp: new Date().toISOString(),
        });
        return;
      }

      // SEC-10: Authoritative kicked check across signed participantId, clientId, and salted IP marker
      const kickIds = collectKickedCheckIdentifiers(req, code, Boolean(room.isCreator));
      if (
        kickIds.length > 0 &&
        room.kickedUserIds &&
        kickIds.some(id => room.kickedUserIds.includes(id))
      ) {
        res.status(403).json({
          success: false,
          error: {
            code: 'USER_KICKED',
            message: 'You have been removed from this study room by an admin.',
          },
          timestamp: new Date().toISOString(),
        });
        return;
      }

      if (room.isExpired) {
        res.status(410).json({
          success: false,
          error: {
            code: 'ROOM_EXPIRED',
            message: 'This Study Board room has expired and its content was permanently deleted.',
          },
          timestamp: new Date().toISOString(),
        });
        return;
      }

      res.status(200).json({
        success: true,
        data: room,
        timestamp: new Date().toISOString(),
      });
      return;
    } catch (err) {
      next(err);
      return;
    }
  }
);

/**
 * POST /api/board/rooms/:code/claim-host
 * Verifies host token or claims host authority for room creator.
 */
boardRouter.post(
  '/rooms/:code/claim-host',
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const code = req.params.code?.toUpperCase().trim();
      const token = (req.body?.token as string)?.trim();
      if (!code || !token) {
        res.status(400).json({
          success: false,
          error: {
            code: 'INVALID_REQUEST',
            message: 'Room code and Host Key are required.',
          },
          timestamp: new Date().toISOString(),
        });
        return;
      }

      const result = await boardRoomService.verifyOrClaimCreator(code, token);
      if (!result.isCreator) {
        res.status(403).json({
          success: false,
          error: {
            code: 'INVALID_HOST_KEY',
            message: 'Invalid Host Key provided.',
          },
          timestamp: new Date().toISOString(),
        });
        return;
      }

      res.status(200).json({
        success: true,
        data: {
          isCreator: true,
          token: result.token,
        },
        timestamp: new Date().toISOString(),
      });
      return;
    } catch (err) {
      next(err);
      return;
    }
  }
);

/**
 * PUT /api/board/rooms/:code/elements
 * Updates/syncs canvas elements (HTTP fallback for WebSockets).
 */
boardRouter.put(
  '/rooms/:code/elements',
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const code = req.params.code?.toUpperCase().trim();
      if (!code || !/^[A-Z0-9]{6}$/.test(code)) {
        res.status(400).json({
          success: false,
          error: {
            code: 'INVALID_CODE',
            message: 'Invalid room code format',
          },
          timestamp: new Date().toISOString(),
        });
        return;
      }

      const token = extractCreatorToken(req, res);
      const room = await boardRoomService.getRoom(code, token);
      if (!room) {
        res.status(404).json({
          success: false,
          error: {
            code: 'ROOM_NOT_FOUND',
            message: 'Study room not found or expired',
          },
          timestamp: new Date().toISOString(),
        });
        return;
      }

      const kickIds = collectKickedCheckIdentifiers(req, code, Boolean(room.isCreator));
      if (kickIds.length > 0 && (await boardRoomService.isUserKicked(code, kickIds))) {
        res.status(403).json({
          success: false,
          error: {
            code: 'USER_KICKED',
            message: 'You have been removed from this room by an admin.',
          },
          timestamp: new Date().toISOString(),
        });
        return;
      }

      if (room.isExpired) {
        res.status(410).json({
          success: false,
          error: {
            code: 'ROOM_EXPIRED',
            message: 'This Study Board room has expired and its content was permanently deleted.',
          },
          timestamp: new Date().toISOString(),
        });
        return;
      }

      if (!room.allowParticipantEditing && !room.isCreator) {
        res.status(403).json({
          success: false,
          error: {
            code: 'EDITING_LOCKED',
            message: 'Editing is currently locked by the Room Host.',
          },
          timestamp: new Date().toISOString(),
        });
        return;
      }

      const parseResult = updateBoardElementsSchema.safeParse(req.body);
      if (!parseResult.success || parseResult.data.elements.length > 5000) {
        res.status(400).json({
          success: false,
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Invalid or oversized canvas elements payload (max 5000 elements)',
          },
          timestamp: new Date().toISOString(),
        });
        return;
      }

      const success = await boardRoomService.updateElements(code, parseResult.data.elements);
      if (!success) {
        res.status(404).json({
          success: false,
          error: {
            code: 'ROOM_UNAVAILABLE',
            message: 'Room not found or expired',
          },
          timestamp: new Date().toISOString(),
        });
        return;
      }

      boardWebSocketManager.syncElementsFromRest(code, parseResult.data.elements);

      res.status(200).json({
        success: true,
        data: { updated: true },
        timestamp: new Date().toISOString(),
      });
      return;
    } catch (err) {
      next(err);
      return;
    }
  }
);

/**
 * POST /api/board/rooms/:code/clear
 * Clears canvas elements from an active room.
 */
boardRouter.post(
  '/rooms/:code/clear',
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const code = req.params.code?.toUpperCase().trim();
      if (!code || !/^[A-Z0-9]{6}$/.test(code)) {
        res.status(400).json({
          success: false,
          error: {
            code: 'INVALID_CODE',
            message: 'Invalid room code format',
          },
          timestamp: new Date().toISOString(),
        });
        return;
      }

      const token = extractCreatorToken(req, res);
      const room = await boardRoomService.getRoom(code, token);
      if (!room) {
        res.status(404).json({
          success: false,
          error: {
            code: 'ROOM_NOT_FOUND',
            message: 'Study room not found or expired',
          },
          timestamp: new Date().toISOString(),
        });
        return;
      }

      const kickIds = collectKickedCheckIdentifiers(req, code, Boolean(room.isCreator));
      if (kickIds.length > 0 && (await boardRoomService.isUserKicked(code, kickIds))) {
        res.status(403).json({
          success: false,
          error: {
            code: 'USER_KICKED',
            message: 'You have been removed from this room by an admin.',
          },
          timestamp: new Date().toISOString(),
        });
        return;
      }

      if (room.isExpired) {
        res.status(410).json({
          success: false,
          error: {
            code: 'ROOM_EXPIRED',
            message: 'This Study Board room has expired and its content was permanently deleted.',
          },
          timestamp: new Date().toISOString(),
        });
        return;
      }

      if (!room.allowParticipantEditing && !room.isCreator) {
        res.status(403).json({
          success: false,
          error: {
            code: 'EDITING_LOCKED',
            message: 'Only authorized Room Host can clear a locked board.',
          },
          timestamp: new Date().toISOString(),
        });
        return;
      }

      const success = await boardRoomService.clearElements(code);
      if (!success) {
        res.status(404).json({
          success: false,
          error: {
            code: 'ROOM_UNAVAILABLE',
            message: 'Room not found or expired',
          },
          timestamp: new Date().toISOString(),
        });
        return;
      }

      boardWebSocketManager.syncClearFromRest(code);

      res.status(200).json({
        success: true,
        data: { cleared: true },
        timestamp: new Date().toISOString(),
      });
      return;
    } catch (err) {
      next(err);
      return;
    }
  }
);
