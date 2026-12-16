'use client';

import type {
  PairRole,
  PairSessionSummary,
  PairSocketClientMessage,
  PairSocketServerMessage,
} from '@n1/shared';
import { apiClient } from '../api-client';

export interface CreatePairSessionResponse {
  code: string;
  redeemNonce: string;
  hostToken: string;
  session: PairSessionSummary;
}

export interface RedeemPairSessionResponse {
  guestToken: string;
  session: PairSessionSummary;
}

function normalizePairUrlBase(): string {
  const base = apiClient.getApiBaseUrl();
  return base.replace(/\/+$/, '');
}

export function buildPairWsUrl(): string {
  const httpBase = normalizePairUrlBase();
  const wsBase = httpBase.startsWith('https://')
    ? httpBase.replace(/^https:/, 'wss:')
    : httpBase.replace(/^http:/, 'ws:');
  return `${wsBase}/ws/pair`;
}

export function buildQrPairingUrl(origin: string, code: string, redeemNonce: string): string {
  const url = new URL('/pair', origin);
  url.searchParams.set('code', code.trim().toUpperCase());
  url.searchParams.set('nonce', redeemNonce.trim());
  return url.toString();
}

export function parseQrPairingInput(raw: string): { code: string; nonce?: string } | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (/^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{6}$/i.test(trimmed)) {
    return { code: trimmed.toUpperCase() };
  }

  try {
    const parsedUrl = new URL(trimmed);
    const code = parsedUrl.searchParams.get('code')?.trim().toUpperCase();
    const nonce = parsedUrl.searchParams.get('nonce')?.trim() || undefined;
    if (code && /^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{6}$/.test(code)) {
      return { code, nonce };
    }
  } catch {
    // Also accept N1-PAIR JSON format if manually pasted
    try {
      const json = JSON.parse(trimmed) as { code?: string; nonce?: string };
      const code = json?.code?.trim().toUpperCase();
      if (code && /^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{6}$/.test(code)) {
        return { code, nonce: json.nonce?.trim() || undefined };
      }
    } catch {
      return null;
    }
  }
  return null;
}

async function parseApiJson<T>(res: Response): Promise<{ ok: boolean; data?: T; error?: string; code?: string }> {
  const json = (await res.json().catch(() => null)) as
    | { success?: boolean; data?: T; error?: { code?: string; message?: string } }
    | null;
  if (!res.ok || !json?.success) {
    return {
      ok: false,
      code: json?.error?.code,
      error: json?.error?.message || `Request failed (${res.status})`,
    };
  }
  return { ok: true, data: json.data };
}

export async function createPairSession(
  hostLabel = 'N1 Browser',
  ttlSeconds = 180
): Promise<{ ok: boolean; data?: CreatePairSessionResponse; error?: string; code?: string }> {
  const res = await fetch(`${normalizePairUrlBase()}/api/v1/pair/sessions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ hostLabel, ttlSeconds }),
  });
  return parseApiJson<CreatePairSessionResponse>(res);
}

export async function redeemPairSession(params: {
  code: string;
  redeemNonce?: string;
  guestLabel?: string;
}): Promise<{ ok: boolean; data?: RedeemPairSessionResponse; error?: string; code?: string }> {
  const res = await fetch(`${normalizePairUrlBase()}/api/v1/pair/sessions/redeem`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  return parseApiJson<RedeemPairSessionResponse>(res);
}

export async function confirmPairSession(
  code: string,
  pairToken: string
): Promise<{ ok: boolean; data?: { role: PairRole; session: PairSessionSummary }; error?: string }> {
  const res = await fetch(
    `${normalizePairUrlBase()}/api/v1/pair/sessions/${encodeURIComponent(code.toUpperCase())}/confirm`,
    {
      method: 'POST',
      headers: { 'x-pair-token': pairToken },
    }
  );
  return parseApiJson<{ role: PairRole; session: PairSessionSummary }>(res);
}

export async function revokePairSession(
  code: string,
  pairToken: string
): Promise<{ ok: boolean; error?: string }> {
  const res = await fetch(
    `${normalizePairUrlBase()}/api/v1/pair/sessions/${encodeURIComponent(code.toUpperCase())}/revoke`,
    {
      method: 'POST',
      headers: { 'x-pair-token': pairToken },
    }
  );
  return parseApiJson(res);
}

export interface PairSignalClient {
  send: (msg: Exclude<PairSocketClientMessage, { type: 'AUTH' }>) => void;
  close: () => void;
}

export function connectPairSocket(params: {
  code: string;
  pairToken: string;
  onMessage: (msg: PairSocketServerMessage) => void;
  onClose?: () => void;
  onError?: (err: string) => void;
}): PairSignalClient {
  const ws = new WebSocket(buildPairWsUrl());
  let manuallyClosed = false;

  ws.onopen = () => {
    const authMsg: PairSocketClientMessage = {
      type: 'AUTH',
      code: params.code.trim().toUpperCase(),
      pairToken: params.pairToken,
    };
    ws.send(JSON.stringify(authMsg));
  };

  ws.onmessage = ev => {
    try {
      const msg = JSON.parse(String(ev.data)) as PairSocketServerMessage;
      params.onMessage(msg);
    } catch {
      params.onError?.('Malformed signaling message received.');
    }
  };

  ws.onerror = () => {
    params.onError?.('Pairing signaling socket encountered a network error.');
  };

  ws.onclose = () => {
    if (!manuallyClosed) {
      params.onClose?.();
    }
  };

  return {
    send(msg) {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify(msg));
      }
    },
    close() {
      manuallyClosed = true;
      if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
        ws.close(1000, 'Session closed');
      }
    },
  };
}
