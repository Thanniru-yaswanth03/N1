import { Router, Request, Response } from 'express';
import { createPairSessionSchema, redeemPairSessionSchema } from '@n1/validation';
import { pairCreateRateLimiter, pairRedeemRateLimiter } from '../security/rate-limiter.js';
import { pairSessionService } from '../services/pair-session.service.js';
import { pairWebSocketManager } from '../websocket/pair.socket.js';

export const pairRouter = Router();

function extractPairToken(req: Request): string | undefined {
  const header = req.headers['x-pair-token'] as string | undefined;
  return header?.trim() || undefined;
}

pairRouter.post('/sessions', pairCreateRateLimiter, (req: Request, res: Response) => {
  const parsed = createPairSessionSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Invalid pairing session parameters',
        details: parsed.error.errors.map(e => ({ field: e.path.join('.'), issue: e.message })),
      },
      timestamp: new Date().toISOString(),
    });
    return;
  }

  const created = pairSessionService.createSession(parsed.data);
  pairWebSocketManager.notifySessionUpdate(created.session);

  res.status(201).json({
    success: true,
    data: created,
    timestamp: new Date().toISOString(),
  });
});

pairRouter.post('/sessions/redeem', pairRedeemRateLimiter, (req: Request, res: Response) => {
  const parsed = redeemPairSessionSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Invalid pairing redemption payload',
        details: parsed.error.errors.map(e => ({ field: e.path.join('.'), issue: e.message })),
      },
      timestamp: new Date().toISOString(),
    });
    return;
  }

  const result = pairSessionService.redeemSession(parsed.data);
  if (!result.ok || !result.session) {
    res.status(result.statusCode).json({
      success: false,
      error: {
        code: result.errorCode || 'PAIR_REDEEM_FAILED',
        message: result.message || 'Unable to redeem pairing credential.',
      },
      timestamp: new Date().toISOString(),
    });
    return;
  }

  pairWebSocketManager.notifySessionUpdate(result.session);

  res.status(200).json({
    success: true,
    data: {
      guestToken: result.guestToken,
      session: result.session,
    },
    timestamp: new Date().toISOString(),
  });
});

pairRouter.get('/sessions/:code', (req: Request, res: Response) => {
  const code = (req.params['code'] as string) || '';
  const auth = pairSessionService.authenticateToken(code, extractPairToken(req));
  if (!auth.ok || !auth.session) {
    res.status(auth.statusCode).json({
      success: false,
      error: {
        code: auth.errorCode || 'PAIR_UNAUTHORIZED',
        message: auth.message || 'Unauthorized',
      },
      timestamp: new Date().toISOString(),
    });
    return;
  }

  res.status(200).json({
    success: true,
    data: {
      role: auth.role,
      session: auth.session,
    },
    timestamp: new Date().toISOString(),
  });
});

pairRouter.post('/sessions/:code/confirm', (req: Request, res: Response) => {
  const code = (req.params['code'] as string) || '';
  const result = pairSessionService.confirmDevice(code, extractPairToken(req));
  if (!result.ok || !result.session) {
    res.status(result.statusCode).json({
      success: false,
      error: {
        code: result.errorCode || 'PAIR_CONFIRM_FAILED',
        message: result.message || 'Unable to confirm pairing.',
      },
      timestamp: new Date().toISOString(),
    });
    return;
  }

  pairWebSocketManager.notifySessionUpdate(result.session);

  res.status(200).json({
    success: true,
    data: {
      role: result.role,
      session: result.session,
    },
    timestamp: new Date().toISOString(),
  });
});

pairRouter.post('/sessions/:code/revoke', (req: Request, res: Response) => {
  const code = (req.params['code'] as string) || '';
  const result = pairSessionService.revokeSession(code, extractPairToken(req));
  if (!result.ok || !result.session) {
    res.status(result.statusCode).json({
      success: false,
      error: {
        code: result.errorCode || 'PAIR_REVOKE_FAILED',
        message: result.message || 'Unable to revoke pairing.',
      },
      timestamp: new Date().toISOString(),
    });
    return;
  }

  pairWebSocketManager.notifyRevoked(result.session.code, 'Pairing session revoked by participant.');

  res.status(200).json({
    success: true,
    data: {
      session: result.session,
    },
    timestamp: new Date().toISOString(),
  });
});
