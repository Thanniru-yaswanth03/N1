import { describe, expect, it } from 'vitest';
import { MAX_BOARD_VOICE_PARTICIPANTS } from '@n1/shared';
import { boardSocketClientMessageSchema } from '@n1/validation';
import { buildVoiceIceConfig, DEFAULT_STUN_SERVERS } from '../src/lib/board-voice/ice-config';
import { mapMicrophoneErrorMessage, VOICE_AUDIO_CONSTRAINTS } from '../src/lib/board-voice/voice-manager';

describe('Phase 41 — Board Voice Config, Schemas & Error Mapping', () => {
  it('enforces the 5-person voice limit constant', () => {
    expect(MAX_BOARD_VOICE_PARTICIPANTS).toBe(5);
  });

  it('builds free default STUN config and supports optional TURN safely', () => {
    const def = buildVoiceIceConfig({ stunUrlsEnv: '', turnUrlsEnv: '' });
    expect(def.hasTurn).toBe(false);
    expect(def.iceServers[0]?.urls).toEqual([...DEFAULT_STUN_SERVERS]);

    const withTurn = buildVoiceIceConfig({
      stunUrlsEnv: 'stun:custom.example.com:3478,invalid-url',
      turnUrlsEnv: 'turn:relay.example.com:3478',
    });
    expect(withTurn.hasTurn).toBe(true);
    expect(withTurn.iceServers[0]?.urls).toEqual(['stun:custom.example.com:3478']);
    expect(withTurn.iceServers[1]?.urls).toEqual(['turn:relay.example.com:3478']);

    const withDynamicTurn = buildVoiceIceConfig({
      stunUrlsEnv: '',
      turnUrlsEnv: '',
      dynamicTurnServers: [
        { urls: 'turns:turn.example.com:5349', username: 'ephemeral:user', credential: 'short-lived' },
      ],
    });
    expect(withDynamicTurn.hasTurn).toBe(true);
    expect(withDynamicTurn.iceServers.some(s => s.urls === 'turns:turn.example.com:5349' && s.username === 'ephemeral:user')).toBe(true);
  });

  it('validates voice signaling bounds via Zod schema', () => {
    expect(
      boardSocketClientMessageSchema.safeParse({
        type: 'VOICE_SIGNAL',
        targetUserId: 'u_abc',
        signalType: 'offer',
        sdp: 'v=0',
      }).success
    ).toBe(true);

    // Oversized SDP rejected
    expect(
      boardSocketClientMessageSchema.safeParse({
        type: 'VOICE_SIGNAL',
        targetUserId: 'u_abc',
        signalType: 'offer',
        sdp: 'x'.repeat(40000),
      }).success
    ).toBe(false);

    // Oversized ICE candidate rejected
    expect(
      boardSocketClientMessageSchema.safeParse({
        type: 'VOICE_SIGNAL',
        targetUserId: 'u_abc',
        signalType: 'ice-candidate',
        candidate: { candidate: 'a'.repeat(3000) },
      }).success
    ).toBe(false);

    // Invalid host action rejected
    expect(
      boardSocketClientMessageSchema.safeParse({
        type: 'VOICE_HOST_UNMUTE',
        targetUserId: 'u_abc',
      }).success
    ).toBe(false);
  });

  it('maps microphone errors to plain-English listen-only guidance', () => {
    expect(mapMicrophoneErrorMessage({ name: 'NotAllowedError' })).toMatch(/denied/i);
    expect(mapMicrophoneErrorMessage({ name: 'NotFoundError' })).toMatch(/No microphone/i);
    expect(mapMicrophoneErrorMessage({ name: 'NotReadableError' })).toMatch(/already in use/i);
    expect(mapMicrophoneErrorMessage({ name: 'AbortError' })).toMatch(/dismissed/i);
  });

  it('requests mono voice-call constraints with echo cancellation, noise suppression, and AGC', () => {
    expect(VOICE_AUDIO_CONSTRAINTS).toEqual({
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
      channelCount: { ideal: 1 },
    });
  });
});
