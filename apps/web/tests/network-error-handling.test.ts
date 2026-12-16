import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  BoardApiError,
  classifyBoardLoadError,
  fetchBoardRoom,
} from '../src/lib/board-client';
import { DuelApiError, getDuelRoom } from '../src/lib/duel-client';
import { confirmPairSession, createPairSession } from '../src/lib/pair/pair-client';
import { AdminApiError, getAdminSession } from '../src/lib/admin-client';

describe('Frontend Network / CORS Failure vs Genuine 404 Error Classification', () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('classifies CORS/network fetch failures on Board separately from genuine 404 Room Not Found', async () => {
    globalThis.fetch = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));

    let caught: unknown;
    try {
      await fetchBoardRoom('ABC123');
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(BoardApiError);
    expect((caught as BoardApiError).code).toBe('NETWORK_CORS_ERROR');
    expect((caught as BoardApiError).statusCode).toBe(0);

    const uiError = classifyBoardLoadError(caught);
    expect(uiError.title).toBe('Connection / API Compatibility Error');
    expect(uiError.title).not.toBe('Room Not Found');
  });

  it('preserves genuine 404 Room Not Found title for missing Study Board rooms', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          success: false,
          error: { code: 'ROOM_NOT_FOUND', message: 'Study room not found or expired' },
        }),
        { status: 404, headers: { 'Content-Type': 'application/json' } }
      )
    );

    let caught: unknown;
    try {
      await fetchBoardRoom('NOPE99');
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(BoardApiError);
    expect((caught as BoardApiError).statusCode).toBe(404);

    const uiError = classifyBoardLoadError(caught);
    expect(uiError.title).toBe('Room Not Found');
    expect(uiError.message).toContain('Study room not found');
  });

  it('handles non-JSON 502 server gateway responses cleanly without reporting Room Not Found', async () => {
    globalThis.fetch = vi
      .fn()
      .mockResolvedValue(new Response('Bad Gateway', { status: 502 }));

    let caught: unknown;
    try {
      await fetchBoardRoom('GW5021');
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(BoardApiError);
    expect((caught as BoardApiError).statusCode).toBe(502);

    const uiError = classifyBoardLoadError(caught);
    expect(uiError.title).toBe('Unable to Load Study Room');
  });

  it('distinguishes Duel CORS/network failure from 404 Room Not Found', async () => {
    globalThis.fetch = vi.fn().mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await expect(getDuelRoom('DUEL01')).rejects.toMatchObject({
      name: 'DuelApiError',
      code: 'NETWORK_CORS_ERROR',
      statusCode: 0,
    } satisfies Partial<DuelApiError>);

    globalThis.fetch = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          success: false,
          error: { code: 'ROOM_NOT_FOUND', message: 'Duel room not found or has expired' },
        }),
        { status: 404, headers: { 'Content-Type': 'application/json' } }
      )
    );
    await expect(getDuelRoom('DUEL02')).rejects.toMatchObject({
      name: 'DuelApiError',
      code: 'ROOM_NOT_FOUND',
      statusCode: 404,
    } satisfies Partial<DuelApiError>);
  });

  it('returns structured errors from Pair client on CORS/network failure and v1 404 mismatch', async () => {
    globalThis.fetch = vi.fn().mockRejectedValueOnce(new TypeError('Failed to fetch'));
    const netRes = await confirmPairSession('PAIR12', 'tok_123');
    expect(netRes.ok).toBe(false);
    expect(netRes.code).toBe('NETWORK_CORS_ERROR');

    globalThis.fetch = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          success: false,
          error: { code: 'NOT_FOUND', message: 'Endpoint POST /api/v1/pair/sessions not found' },
        }),
        { status: 404, headers: { 'Content-Type': 'application/json' } }
      )
    );
    const v1Res = await createPairSession('Host Browser', 180);
    expect(v1Res.ok).toBe(false);
    expect(v1Res.error).toContain('requires N1 v2 API');
  });

  it('maps Admin API network/CORS failure to AdminApiError NETWORK_CORS_ERROR', async () => {
    globalThis.fetch = vi.fn().mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await expect(getAdminSession()).rejects.toMatchObject({
      name: 'AdminApiError',
      code: 'NETWORK_CORS_ERROR',
      statusCode: 0,
    } satisfies Partial<AdminApiError>);
  });
});
