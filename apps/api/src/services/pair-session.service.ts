import crypto from 'node:crypto';
import type { PairRole, PairSessionStatus, PairSessionSummary } from '@n1/shared';
import { generateDropCode, hashToken, isValidDropCode } from '../security/tokens.js';

interface InternalPairSession {
  code: string;
  nonceHash: string;
  hostTokenHash: string;
  guestTokenHash: string | null;
  status: PairSessionStatus;
  hostLabel: string;
  guestLabel: string | null;
  hostConfirmed: boolean;
  guestConfirmed: boolean;
  redeemed: boolean;
  failedAttempts: number;
  createdAtMs: number;
  expiresAtMs: number;
}

const MAX_ACTIVE_PAIR_SESSIONS = 1000;
const MAX_FAILED_ATTEMPTS = 5;

function safeEqualHex(aHex: string, bHex: string): boolean {
  if (!aHex || !bHex || aHex.length !== bHex.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(aHex, 'hex'), Buffer.from(bHex, 'hex'));
  } catch {
    return false;
  }
}

export class PairSessionService {
  private sessions = new Map<string, InternalPairSession>();
  private cleanupTimer: NodeJS.Timeout;

  constructor() {
    this.cleanupTimer = setInterval(() => this.pruneExpired(), 30_000);
    if (typeof this.cleanupTimer.unref === 'function') {
      this.cleanupTimer.unref();
    }
  }

  private toSummary(s: InternalPairSession): PairSessionSummary {
    const expired = s.expiresAtMs <= Date.now();
    const effectiveStatus: PairSessionStatus =
      s.status === 'REVOKED' ? 'REVOKED' : expired ? 'EXPIRED' : s.status;
    return {
      code: s.code,
      status: effectiveStatus,
      hostLabel: s.hostLabel,
      guestLabel: s.guestLabel,
      hostConfirmed: s.hostConfirmed,
      guestConfirmed: s.guestConfirmed,
      createdAt: new Date(s.createdAtMs).toISOString(),
      expiresAt: new Date(s.expiresAtMs).toISOString(),
    };
  }

  pruneExpired(): number {
    const cutoff = Date.now() - 60_000;
    let removed = 0;
    for (const [code, s] of this.sessions.entries()) {
      if (s.expiresAtMs <= cutoff || (s.status === 'REVOKED' && s.createdAtMs <= cutoff)) {
        this.sessions.delete(code);
        removed += 1;
      }
    }
    return removed;
  }

  createSession(params: { hostLabel?: string; ttlSeconds?: number } = {}): {
    code: string;
    redeemNonce: string;
    hostToken: string;
    session: PairSessionSummary;
  } {
    this.pruneExpired();

    // Evict oldest session if cap reached
    if (this.sessions.size >= MAX_ACTIVE_PAIR_SESSIONS) {
      const oldestKey = this.sessions.keys().next().value;
      if (oldestKey) this.sessions.delete(oldestKey);
    }

    let code = generateDropCode(6);
    for (let i = 0; i < 8 && this.sessions.has(code); i += 1) {
      code = generateDropCode(6);
    }

    const redeemNonce = crypto.randomBytes(16).toString('hex');
    const hostToken = `pair_host_${crypto.randomBytes(32).toString('hex')}`;
    const ttlMs = Math.max(60, Math.min(300, params.ttlSeconds ?? 180)) * 1000;
    const now = Date.now();

    const internal: InternalPairSession = {
      code,
      nonceHash: hashToken(redeemNonce),
      hostTokenHash: hashToken(hostToken),
      guestTokenHash: null,
      status: 'WAITING_GUEST',
      hostLabel: (params.hostLabel || 'Host Browser').trim().slice(0, 40),
      guestLabel: null,
      hostConfirmed: false,
      guestConfirmed: false,
      redeemed: false,
      failedAttempts: 0,
      createdAtMs: now,
      expiresAtMs: now + ttlMs,
    };

    this.sessions.set(code, internal);

    return {
      code,
      redeemNonce,
      hostToken,
      session: this.toSummary(internal),
    };
  }

  redeemSession(params: {
    code: string;
    redeemNonce?: string;
    guestLabel?: string;
  }): {
    ok: boolean;
    statusCode: number;
    errorCode?: string;
    message?: string;
    guestToken?: string;
    session?: PairSessionSummary;
  } {
    const cleanCode = params.code.trim().toUpperCase();
    if (!isValidDropCode(cleanCode, 6)) {
      return {
        ok: false,
        statusCode: 400,
        errorCode: 'INVALID_PAIR_CODE',
        message: 'Pairing code format is invalid.',
      };
    }

    const s = this.sessions.get(cleanCode);
    if (!s) {
      return {
        ok: false,
        statusCode: 404,
        errorCode: 'PAIR_NOT_FOUND',
        message: 'Pairing session not found.',
      };
    }

    if (s.status === 'REVOKED') {
      return {
        ok: false,
        statusCode: 410,
        errorCode: 'PAIR_REVOKED',
        message: 'Pairing session was revoked.',
      };
    }

    if (s.expiresAtMs <= Date.now()) {
      s.status = 'EXPIRED';
      return {
        ok: false,
        statusCode: 410,
        errorCode: 'PAIR_EXPIRED',
        message: 'Pairing credential has expired. Generate a fresh QR code.',
      };
    }

    if (s.redeemed) {
      return {
        ok: false,
        statusCode: 409,
        errorCode: 'CREDENTIAL_REPLAYED',
        message: 'Pairing credential has already been redeemed once.',
      };
    }

    if (params.redeemNonce !== undefined) {
      const providedHash = hashToken(params.redeemNonce);
      if (!safeEqualHex(providedHash, s.nonceHash)) {
        s.failedAttempts += 1;
        if (s.failedAttempts >= MAX_FAILED_ATTEMPTS) {
          s.status = 'REVOKED';
        }
        return {
          ok: false,
          statusCode: 403,
          errorCode: 'INVALID_QR_CREDENTIAL',
          message: 'QR pairing credential is invalid.',
        };
      }
    }

    // Consume single-use credential & invalidate nonce immediately
    const guestToken = `pair_guest_${crypto.randomBytes(32).toString('hex')}`;
    s.guestTokenHash = hashToken(guestToken);
    s.guestLabel = (params.guestLabel || 'Paired Device').trim().slice(0, 40);
    s.redeemed = true;
    s.nonceHash = '';
    s.status = 'PENDING_CONFIRMATION';

    return {
      ok: true,
      statusCode: 200,
      guestToken,
      session: this.toSummary(s),
    };
  }

  authenticateToken(
    code: string,
    rawToken: string | undefined
  ): {
    ok: boolean;
    statusCode: number;
    errorCode?: string;
    message?: string;
    role?: PairRole;
    session?: PairSessionSummary;
  } {
    const cleanCode = code.trim().toUpperCase();
    const s = this.sessions.get(cleanCode);
    if (!s) {
      return {
        ok: false,
        statusCode: 404,
        errorCode: 'PAIR_NOT_FOUND',
        message: 'Pairing session not found.',
      };
    }

    if (!rawToken || !rawToken.trim()) {
      return {
        ok: false,
        statusCode: 401,
        errorCode: 'PAIR_UNAUTHORIZED',
        message: 'Missing pairing session token.',
      };
    }

    const tokenHash = hashToken(rawToken);
    let role: PairRole | null = null;
    if (safeEqualHex(tokenHash, s.hostTokenHash)) {
      role = 'host';
    } else if (s.guestTokenHash && safeEqualHex(tokenHash, s.guestTokenHash)) {
      role = 'guest';
    }

    if (!role) {
      return {
        ok: false,
        statusCode: 403,
        errorCode: 'PAIR_FORBIDDEN',
        message: 'Pairing token does not match this session.',
      };
    }

    if (s.status === 'REVOKED') {
      return {
        ok: false,
        statusCode: 410,
        errorCode: 'PAIR_REVOKED',
        message: 'Pairing session has been revoked.',
      };
    }

    if (s.expiresAtMs <= Date.now()) {
      s.status = 'EXPIRED';
      return {
        ok: false,
        statusCode: 410,
        errorCode: 'PAIR_EXPIRED',
        message: 'Pairing session has expired.',
      };
    }

    return {
      ok: true,
      statusCode: 200,
      role,
      session: this.toSummary(s),
    };
  }

  confirmDevice(
    code: string,
    rawToken: string | undefined
  ): {
    ok: boolean;
    statusCode: number;
    errorCode?: string;
    message?: string;
    role?: PairRole;
    session?: PairSessionSummary;
  } {
    const auth = this.authenticateToken(code, rawToken);
    if (!auth.ok || !auth.role) return auth;

    const s = this.sessions.get(code.trim().toUpperCase())!;
    if (!s.redeemed) {
      return {
        ok: false,
        statusCode: 409,
        errorCode: 'AWAITING_PEER_JOIN',
        message: 'Wait for the remote device to redeem the pairing credential first.',
      };
    }

    if (auth.role === 'host') {
      s.hostConfirmed = true;
    } else {
      s.guestConfirmed = true;
    }

    if (s.hostConfirmed && s.guestConfirmed) {
      s.status = 'CONNECTED';
    } else {
      s.status = 'PENDING_CONFIRMATION';
    }

    return {
      ok: true,
      statusCode: 200,
      role: auth.role,
      session: this.toSummary(s),
    };
  }

  revokeSession(
    code: string,
    rawToken: string | undefined
  ): {
    ok: boolean;
    statusCode: number;
    errorCode?: string;
    message?: string;
    session?: PairSessionSummary;
  } {
    const auth = this.authenticateToken(code, rawToken);
    if (!auth.ok) {
      // Allow revoking an already expired session cleanly if token matches
      const s = this.sessions.get(code.trim().toUpperCase());
      if (s && rawToken) {
        const h = hashToken(rawToken);
        if (safeEqualHex(h, s.hostTokenHash) || (s.guestTokenHash && safeEqualHex(h, s.guestTokenHash))) {
          s.status = 'REVOKED';
          return { ok: true, statusCode: 200, session: this.toSummary(s) };
        }
      }
      return auth;
    }

    const s = this.sessions.get(code.trim().toUpperCase())!;
    s.status = 'REVOKED';
    s.nonceHash = '';
    return {
      ok: true,
      statusCode: 200,
      session: this.toSummary(s),
    };
  }

  isSessionConfirmedAndActive(code: string): boolean {
    const s = this.sessions.get(code.trim().toUpperCase());
    if (!s || s.status === 'REVOKED' || s.expiresAtMs <= Date.now()) {
      return false;
    }
    return Boolean(s.redeemed && s.hostConfirmed && s.guestConfirmed);
  }

  /** Test helper to fast-forward expiry safely */
  forceExpireForTests(code: string): void {
    const s = this.sessions.get(code.trim().toUpperCase());
    if (s) {
      s.expiresAtMs = Date.now() - 1000;
      s.status = 'EXPIRED';
    }
  }

  resetForTests(): void {
    this.sessions.clear();
  }
}

export const pairSessionService = new PairSessionService();
