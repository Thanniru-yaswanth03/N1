'use client';

import React from 'react';
import type { BoardVoiceRoomState } from '@n1/shared';
import type { PeerVoiceConnectionState } from '../../lib/board-voice/voice-manager';
import { BoardIcons } from './BoardIcons';

export interface BoardVoicePanelProps {
  voiceState: BoardVoiceRoomState;
  currentUserId: string | null;
  isAdmin: boolean;
  joined: boolean;
  listenOnly: boolean;
  muted: boolean;
  pttEnabled: boolean;
  pttActive: boolean;
  autoplayBlocked: boolean;
  voiceError: string | null;
  peerStates: Record<string, PeerVoiceConnectionState>;
  speakingUserIds: Record<string, boolean>;
  peerVolumes: Record<string, number>;
  audioDevices: MediaDeviceInfo[];
  selectedDeviceId: string;
  onJoinVoice: (listenOnly: boolean) => void;
  onLeaveVoice: () => void;
  onToggleMute: () => void;
  onSwitchToListenOnly: () => void;
  onSwitchToMicMode: () => void;
  onTogglePtt: (enabled: boolean) => void;
  onPttStart: () => void;
  onPttEnd: () => void;
  onSelectDevice: (deviceId: string) => void;
  onSetPeerVolume: (peerUserId: string, volume01: number) => void;
  onRetryPeer: (peerUserId: string) => void;
  onUnlockAudio: () => void;
  onRequestSpeak: (requested: boolean) => void;
  onHostMute: (targetUserId: string) => void;
  onHostMuteAll: () => void;
  onHostSetRestrict: (targetUserId: string, restricted: boolean) => void;
  onHostRemove: (targetUserId: string) => void;
  onHostSetEnabled: (enabled: boolean) => void;
  onClearError: () => void;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]!.charAt(0)}${parts[1]!.charAt(0)}`.toUpperCase();
  }
  return name.slice(0, 2).toUpperCase() || '??';
}

export function BoardVoicePanel({
  voiceState,
  currentUserId,
  isAdmin,
  joined,
  listenOnly,
  muted,
  pttEnabled,
  pttActive,
  autoplayBlocked,
  voiceError,
  peerStates,
  speakingUserIds,
  peerVolumes,
  audioDevices,
  selectedDeviceId,
  onJoinVoice,
  onLeaveVoice,
  onToggleMute,
  onSwitchToListenOnly,
  onSwitchToMicMode,
  onTogglePtt,
  onPttStart,
  onPttEnd,
  onSelectDevice,
  onSetPeerVolume,
  onRetryPeer,
  onUnlockAudio,
  onRequestSpeak,
  onHostMute,
  onHostMuteAll,
  onHostSetRestrict,
  onHostRemove,
  onHostSetEnabled,
  onClearError,
}: BoardVoicePanelProps) {
  const count = voiceState.participants.length;
  const max = voiceState.maxParticipants || 5;
  const isFull = count >= max && !joined;
  const selfState = voiceState.participants.find(p => p.userId === currentUserId) ?? null;
  const isRestricted = Boolean(selfState?.speakRestricted);

  return (
    <div className="space-y-4">
      {/* Voice count & status bar */}
      <div
        className="rounded-xl p-3.5 space-y-3"
        style={{
          backgroundColor: 'var(--n1b-paper)',
          border: '1px solid var(--n1b-line)',
        }}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{
                backgroundColor: !voiceState.enabled
                  ? 'var(--n1b-danger)'
                  : joined
                  ? 'var(--n1b-good)'
                  : 'var(--n1b-dim)',
              }}
            />
            <span className="text-[13.5px] font-semibold truncate" style={{ color: 'var(--n1b-ink)' }}>
              {!voiceState.enabled
                ? 'Voice disabled by host'
                : joined
                ? listenOnly
                  ? 'Listening only'
                  : muted
                  ? 'Connected · Mic muted'
                  : 'Connected · Mic live'
                : 'Audio-only room voice'}
            </span>
          </div>
          <span
            className="font-mono text-xs px-2 py-0.5 rounded shrink-0"
            style={{
              backgroundColor: 'var(--n1b-panel)',
              border: '1px solid var(--n1b-line)',
              color: count >= max ? 'var(--n1b-flame)' : 'var(--n1b-dim)',
            }}
          >
            {count}/{max}
          </span>
        </div>

        {voiceError && (
          <div
            role="alert"
            className="rounded-lg p-2.5 text-xs flex items-start justify-between gap-2"
            style={{
              backgroundColor: 'rgba(220, 38, 38, 0.12)',
              border: '1px solid rgba(220, 38, 38, 0.35)',
              color: 'var(--n1b-danger)',
            }}
          >
            <span className="min-w-0 break-words leading-relaxed">{voiceError}</span>
            <button
              type="button"
              onClick={onClearError}
              aria-label="Dismiss voice error"
              className="shrink-0 font-bold px-1 cursor-pointer bg-transparent border-0"
              style={{ color: 'var(--n1b-danger)' }}
            >
              ×
            </button>
          </div>
        )}

        {autoplayBlocked && (
          <button
            type="button"
            onClick={onUnlockAudio}
            className="n1-board-share-btn w-full min-h-[42px] text-xs"
          >
            Tap to enable audio playback
          </button>
        )}

        {!joined ? (
          <div className="space-y-2">
            <button
              type="button"
              disabled={!voiceState.enabled || isFull}
              onClick={() => onJoinVoice(false)}
              className="n1-board-share-btn w-full min-h-[44px] text-sm disabled:opacity-50"
            >
              <BoardIcons.Mic size={17} />
              <span>
                {!voiceState.enabled
                  ? 'Voice disabled'
                  : isFull
                  ? `Voice full (${max}/${max})`
                  : 'Join Voice'}
              </span>
            </button>
            <button
              type="button"
              disabled={!voiceState.enabled || isFull}
              onClick={() => onJoinVoice(true)}
              className="n1-board-btn w-full min-h-[42px] text-xs border disabled:opacity-50"
              style={{ borderColor: 'var(--n1b-line)', color: 'var(--n1b-chalk)' }}
            >
              <BoardIcons.Headphones size={16} />
              <span>Join Listen-only (no mic needed)</span>
            </button>
            <p className="text-[11.5px] leading-relaxed" style={{ color: 'var(--n1b-dim)' }}>
              Up to {max} people can connect directly via peer-to-peer WebRTC audio. Microphone always starts muted. No audio is recorded or stored; connected peers may see each other&rsquo;s network IP address.
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {isRestricted ? (
              <div className="space-y-2">
                <p className="text-xs leading-relaxed" style={{ color: 'var(--n1b-flame)' }}>
                  Speaking is currently restricted by the host. You can keep listening or ask to speak.
                </p>
                <button
                  type="button"
                  onClick={() => onRequestSpeak(!selfState?.speakRequested)}
                  className="n1-board-btn w-full min-h-[42px] text-xs border"
                  style={{
                    borderColor: selfState?.speakRequested ? 'var(--n1b-flame)' : 'var(--n1b-line)',
                    color: selfState?.speakRequested ? 'var(--n1b-flame)' : 'var(--n1b-ink)',
                  }}
                >
                  <BoardIcons.Hand size={16} />
                  <span>{selfState?.speakRequested ? 'Cancel speak request' : 'Request to speak'}</span>
                </button>
              </div>
            ) : listenOnly ? (
              <button
                type="button"
                onClick={onSwitchToMicMode}
                className="n1-board-btn w-full min-h-[44px] text-xs border"
                style={{ borderColor: 'var(--n1b-line)', color: 'var(--n1b-ink)' }}
              >
                <BoardIcons.Mic size={16} />
                <span>Enable microphone</span>
              </button>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={onToggleMute}
                    aria-pressed={!muted}
                    className={`min-h-[44px] px-3 rounded-lg flex items-center justify-center gap-2 text-xs font-semibold cursor-pointer border transition-colors ${
                      muted ? '' : 'border-transparent'
                    }`}
                    style={
                      muted
                        ? {
                            backgroundColor: 'var(--n1b-panel)',
                            borderColor: 'var(--n1b-line)',
                            color: 'var(--n1b-ink)',
                          }
                        : {
                            backgroundColor: 'var(--n1b-action)',
                            color: 'var(--n1b-action-fg)',
                          }
                    }
                  >
                    {muted ? <BoardIcons.MicOff size={16} /> : <BoardIcons.Mic size={16} />}
                    <span>{muted ? 'Unmute' : 'Mute'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={onSwitchToListenOnly}
                    className="n1-board-btn min-h-[44px] text-xs border"
                    style={{ borderColor: 'var(--n1b-line)', color: 'var(--n1b-chalk)' }}
                  >
                    <BoardIcons.Headphones size={16} />
                    <span>Listen only</span>
                  </button>
                </div>

                {/* Push-to-talk controls */}
                <div className="flex items-center justify-between gap-2 pt-1">
                  <label
                    className="flex items-center gap-2 text-xs cursor-pointer select-none"
                    style={{ color: 'var(--n1b-chalk)' }}
                  >
                    <input
                      type="checkbox"
                      checked={pttEnabled}
                      onChange={e => onTogglePtt(e.target.checked)}
                      className="accent-[#ff7138]"
                    />
                    <span>Push-to-talk (hold Alt+V)</span>
                  </label>
                </div>

                {pttEnabled && (
                  <button
                    type="button"
                    onPointerDown={e => {
                      e.currentTarget.setPointerCapture(e.pointerId);
                      onPttStart();
                    }}
                    onPointerUp={onPttEnd}
                    onPointerCancel={onPttEnd}
                    onLostPointerCapture={onPttEnd}
                    className="w-full min-h-[48px] rounded-xl text-xs font-semibold border cursor-pointer select-none touch-none"
                    style={
                      pttActive
                        ? {
                            backgroundColor: 'var(--n1b-action)',
                            borderColor: 'var(--n1b-action)',
                            color: 'var(--n1b-action-fg)',
                          }
                        : {
                            backgroundColor: 'var(--n1b-panel)',
                            borderColor: 'var(--n1b-line)',
                            color: 'var(--n1b-ink)',
                          }
                    }
                  >
                    {pttActive ? 'Speaking — release to mute' : 'Hold to speak'}
                  </button>
                )}

                {audioDevices.length > 0 && (
                  <div className="space-y-1 pt-1">
                    <label
                      htmlFor="board-voice-mic-select"
                      className="block text-[11px] font-medium"
                      style={{ color: 'var(--n1b-dim)' }}
                    >
                      Microphone
                    </label>
                    <select
                      id="board-voice-mic-select"
                      value={selectedDeviceId}
                      onChange={e => onSelectDevice(e.target.value)}
                      className="w-full min-h-[38px] px-2.5 rounded-lg text-xs"
                      style={{
                        backgroundColor: 'var(--n1b-panel)',
                        border: '1px solid var(--n1b-line)',
                        color: 'var(--n1b-ink)',
                      }}
                    >
                      <option value="">System default microphone</option>
                      {audioDevices.map((d, i) => (
                        <option key={d.deviceId || `mic-${i}`} value={d.deviceId}>
                          {d.label || `Microphone ${i + 1}`}
                        </option>
                      ))}
                    </select>
                    <p className="text-[10.5px]" style={{ color: 'var(--n1b-dim)' }}>
                      Echo cancellation · Noise suppression · Auto gain (browser-dependent)
                    </p>
                  </div>
                )}
              </>
            )}

            <button
              type="button"
              onClick={onLeaveVoice}
              className="n1-board-btn w-full min-h-[42px] text-xs border"
              style={{ borderColor: 'rgba(220, 38, 38, 0.35)', color: 'var(--n1b-danger)' }}
            >
              <BoardIcons.PhoneOff size={15} />
              <span>Leave Voice</span>
            </button>
          </div>
        )}
      </div>

      {/* Host room-level controls */}
      {isAdmin && (
        <div className="flex flex-wrap items-center gap-2">
          {voiceState.participants.some(p => p.userId !== currentUserId && !p.muted) && (
            <button
              type="button"
              onClick={onHostMuteAll}
              className="n1-board-btn min-h-[36px] px-3 text-xs border"
              style={{ borderColor: 'var(--n1b-line)', color: 'var(--n1b-chalk)' }}
            >
              Mute all others
            </button>
          )}
          <button
            type="button"
            onClick={() => onHostSetEnabled(!voiceState.enabled)}
            className="n1-board-btn min-h-[36px] px-3 text-xs border"
            style={{
              borderColor: 'var(--n1b-line)',
              color: voiceState.enabled ? 'var(--n1b-danger)' : 'var(--n1b-good)',
            }}
          >
            {voiceState.enabled ? 'Disable room voice' : 'Enable room voice'}
          </button>
        </div>
      )}

      {/* Active voice participants */}
      <div className="space-y-2">
        <div
          className="text-[11px] font-semibold uppercase tracking-wider"
          style={{ color: 'var(--n1b-dim)' }}
        >
          In voice ({count}/{max})
        </div>

        {voiceState.participants.length === 0 ? (
          <p className="text-xs py-2" style={{ color: 'var(--n1b-dim)' }}>
            No one is in voice yet. Start a conversation or join Listen-only.
          </p>
        ) : (
          <div className="space-y-2">
            {voiceState.participants.map(p => {
              const isSelf = p.userId === currentUserId;
              const speaking = Boolean(speakingUserIds[p.userId]) && !p.muted && !p.listenOnly && !p.speakRestricted;
              const peerState = isSelf ? 'connected' : peerStates[p.userId] ?? 'connecting';
              const volPct = Math.round((peerVolumes[p.userId] ?? 1) * 100);
              const statusLabel = p.speakRestricted
                ? 'Restricted'
                : p.listenOnly
                ? 'Listening'
                : !isSelf && (peerState === 'connecting' || peerState === 'reconnecting')
                ? peerState === 'reconnecting'
                  ? 'Reconnecting'
                  : 'Connecting'
                : !isSelf && peerState === 'failed'
                ? 'Failed'
                : speaking
                ? 'Speaking'
                : p.muted
                ? 'Muted'
                : 'Ready';

              return (
                <div
                  key={p.userId}
                  className="rounded-xl p-2.5 space-y-2"
                  style={{
                    backgroundColor: 'var(--n1b-paper)',
                    border: speaking ? '1px solid var(--n1b-flame)' : '1px solid var(--n1b-line)',
                  }}
                >
                  <div className="flex items-center gap-2.5">
                    <span
                      className="w-8 h-8 rounded-full grid place-items-center text-[11px] font-bold shrink-0 transition-shadow"
                      style={{
                        backgroundColor: 'var(--n1b-panel)',
                        color: 'var(--n1b-ink)',
                        boxShadow: speaking ? '0 0 0 2px var(--n1b-flame)' : 'none',
                      }}
                    >
                      {getInitials(p.name)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="text-xs font-semibold truncate" style={{ color: 'var(--n1b-ink)' }}>
                          {p.name}
                          {isSelf ? ' (You)' : ''}
                        </span>
                        {p.speakRequested && (
                          <span className="text-[10px] font-mono" style={{ color: 'var(--n1b-flame)' }}>
                            Asked
                          </span>
                        )}
                      </div>
                      <div className="text-[11px]" style={{ color: speaking ? 'var(--n1b-flame)' : 'var(--n1b-dim)' }}>
                        {statusLabel}
                        {p.role === 'admin' ? ' · Host' : ''}
                      </div>
                    </div>

                    {!isSelf && peerState === 'failed' && (
                      <button
                        type="button"
                        onClick={() => onRetryPeer(p.userId)}
                        className="n1-board-btn min-h-[30px] px-2 text-[11px] border"
                        style={{ borderColor: 'var(--n1b-line)', color: 'var(--n1b-ink)' }}
                      >
                        Retry
                      </button>
                    )}
                  </div>

                  {/* Local volume slider for remote peers */}
                  {!isSelf && joined && (
                    <div className="flex items-center gap-2 pl-10">
                      <span className="text-[10px] w-7 font-mono shrink-0" style={{ color: 'var(--n1b-dim)' }}>
                        {volPct}%
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={volPct}
                        aria-label={`Volume for ${p.name}`}
                        onChange={e => onSetPeerVolume(p.userId, Number(e.target.value) / 100)}
                        className="flex-1 min-w-0 accent-[#ff7138]"
                      />
                    </div>
                  )}

                  {/* Host moderation controls */}
                  {isAdmin && !isSelf && (
                    <div className="flex flex-wrap items-center gap-1.5 pl-10">
                      {!p.muted && !p.listenOnly && (
                        <button
                          type="button"
                          onClick={() => onHostMute(p.userId)}
                          className="n1-board-btn !min-h-[28px] px-2 text-[11px] border"
                          style={{ borderColor: 'var(--n1b-line)' }}
                        >
                          Mute
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onHostSetRestrict(p.userId, !p.speakRestricted)}
                        className="n1-board-btn !min-h-[28px] px-2 text-[11px] border"
                        style={{ borderColor: 'var(--n1b-line)' }}
                      >
                        {p.speakRestricted ? 'Allow speak' : 'Restrict'}
                      </button>
                      <button
                        type="button"
                        onClick={() => onHostRemove(p.userId)}
                        className="n1-board-btn !min-h-[28px] px-2 text-[11px] border"
                        style={{ borderColor: 'var(--n1b-line)', color: 'var(--n1b-danger)' }}
                      >
                        Remove
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
