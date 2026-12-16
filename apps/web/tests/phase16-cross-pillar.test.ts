import crypto from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { duelReviewToBoardStickyElement } from '../src/lib/board-image';
import { dispatchFilesToDropStaging } from '../src/lib/handoff/cross-pillar';
import {
  BOARD_TARGET,
  DROP_CREATE_TARGET,
  PAIR_TARGET,
  handoffStore,
} from '../src/lib/handoff/handoff-store';
import { buildQrPairingUrl, parseQrPairingInput } from '../src/lib/pair/pair-client';
import { sha256Hex } from '../src/lib/pair/webrtc-transfer';

describe('Phase 16 — Cross-Pillar Handoffs, QR Payload Parsing & Transfer Integrity', () => {
  beforeEach(() => {
    handoffStore.clearAllForTest();
  });

  it('builds and parses short-lived single-use QR URLs without file contents or long-lived tokens', () => {
    const nonce = '0123456789abcdef0123456789abcdef';
    const url = buildQrPairingUrl('https://n1.local', '9K4P7W', nonce);
    expect(url).toBe(`https://n1.local/pair?code=9K4P7W&nonce=${nonce}`);

    const parsed = parseQrPairingInput(url);
    expect(parsed).toEqual({ code: '9K4P7W', nonce });
    expect(parseQrPairingInput('7m3x9q')).toEqual({ code: '7M3X9Q' });
    expect(parseQrPairingInput('https://n1.local/pair?code=BAD')).toBeNull();
  });

  it('validates N1 Drop limits before staging files across studios', async () => {
    const push = vi.fn();
    const router = { push } as unknown as Parameters<typeof dispatchFilesToDropStaging>[0]['router'];

    // Disallowed executable/script extension blocked cleanly
    const badRes = await dispatchFilesToDropStaging({
      sourceOwner: 'image-studio',
      files: [new File(['alert(1)'], 'payload.html', { type: 'text/html' })],
      router,
    });
    expect(badRes.ok).toBe(false);
    expect(push).not.toHaveBeenCalled();

    // More than 10 files blocked cleanly
    const eleven = Array.from({ length: 11 }, (_, i) => new File(['hi'], `f${i}.txt`, { type: 'text/plain' }));
    const countRes = await dispatchFilesToDropStaging({
      sourceOwner: 'file-studio',
      files: eleven,
      router,
    });
    expect(countRes.ok).toBe(false);
    expect(push).not.toHaveBeenCalled();

    // Valid PDF file dispatches to DROP_CREATE_TARGET & navigates without auto-uploading
    const validRes = await dispatchFilesToDropStaging({
      sourceOwner: 'pdf-studio',
      files: [new File(['%PDF-1.7'], 'slides.pdf', { type: 'application/pdf' })],
      title: 'Slides Export',
      router,
    });
    expect(validRes.ok).toBe(true);
    expect(push).toHaveBeenCalledWith('/drop');

    const consumed = await handoffStore.consumeForTarget(DROP_CREATE_TARGET);
    expect(consumed?.files[0]?.name).toBe('slides.pdf');
  });

  it('dispatches and consumes BOARD_TARGET (with targetRoomCode metadata) and PAIR_TARGET payloads cleanly', async () => {
    const sticky = duelReviewToBoardStickyElement(
      {
        questionId: 'q1',
        question: 'What does TLS handshake establish?',
        options: ['Shared session keys', 'HTML layout', 'CSS grid', 'DNS TTL'],
        correctOption: 0,
        hostAnswer: 0,
        opponentAnswer: 1,
        explanation: 'TLS handshake negotiates cipher suites and derives ephemeral session keys.',
      },
      0,
      { x: 100, y: 120 },
      5
    );
    expect(sticky.type).toBe('sticky');
    expect(sticky.content).toContain('[Duel Review Q1]');
    expect(sticky.content).toContain('Shared session keys');

    const boardRes = await handoffStore.dispatchToTool({
      sourceOwner: 'duel-results',
      targetSlug: BOARD_TARGET,
      kind: 'text',
      textPayload: sticky.content,
      title: 'Duel Review Q1',
      meta: { targetRoomCode: '9K4P7W' },
      mode: 'standalone',
    });
    expect(boardRes.ok).toBe(true);
    const boardGot = await handoffStore.consumeForTarget(BOARD_TARGET);
    expect(boardGot?.meta?.targetRoomCode).toBe('9K4P7W');
    expect(boardGot?.textPayload).toContain('Shared session keys');

    const pairRes = await handoffStore.dispatchToTool({
      sourceOwner: 'flow',
      targetSlug: PAIR_TARGET,
      kind: 'file',
      files: [new File(['hello-pair'], 'note.txt', { type: 'text/plain' })],
      mode: 'standalone',
    });
    expect(pairRes.ok).toBe(true);
    const pairGot = await handoffStore.consumeForTarget(PAIR_TARGET);
    expect(pairGot?.files[0]?.name).toBe('note.txt');
  });

  it('computes Web Crypto SHA-256 matching Node crypto exactly for P2P chunk verification', async () => {
    const sample = new TextEncoder().encode('n1-webrtc-integrity-payload-v1');
    const actual = await sha256Hex(sample.buffer);
    const expected = crypto.createHash('sha256').update(sample).digest('hex');
    expect(actual).toBe(expected);
  });
});
