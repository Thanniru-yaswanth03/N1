'use client';

import React, { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import QRCode from 'qrcode';
import {
  BOARD_TEMPLATES,
  BoardChatMessage,
  BoardTemplate,
  BoardVoiceRoomState,
  ConnectedBoardUser,
} from '@n1/shared';
import type { PeerVoiceConnectionState } from '../../lib/board-voice/voice-manager';
import { BoardConnectionStatus } from '../../lib/board-client';
import { BoardIcons } from './BoardIcons';

const BoardVoicePanel = dynamic(
  () => import('./BoardVoicePanel').then(m => m.BoardVoicePanel),
  { ssr: false, loading: () => <div className="p-4 text-xs opacity-70">Loading voice controls...</div> }
);

export type BoardSidePane = 'people' | 'share' | 'chat' | 'templates' | 'voice';

export interface BoardSidePanelProps {
  activePane: BoardSidePane | null;
  onClose: () => void;
  onSwitchPane: (pane: BoardSidePane) => void;
  roomCode: string;
  roomTitle: string;
  template: BoardTemplate;
  connectionStatus: BoardConnectionStatus;
  connectedUsers: ConnectedBoardUser[];
  currentUser: ConnectedBoardUser | null;
  isAdmin: boolean;
  isCreator: boolean;
  canEdit: boolean;
  creatorToken?: string | null;
  allowParticipantEditing: boolean;
  onToggleParticipantEditing?: (allowed: boolean) => void;
  presenterUserId: string | null;
  isFollowingPresenter: boolean;
  onToggleFollowPresenter: () => void;
  onStartPresenting: () => void;
  onStopPresenting: () => void;
  onPromoteUser: (userId: string) => void;
  onRevokeAdmin: (userId: string) => void;
  onKickUser: (userId: string) => void;
  onLowerHand?: (userId: string) => void;
  onLowerAllHands?: () => void;
  onClaimHost?: (token: string) => Promise<boolean>;
  messages: BoardChatMessage[];
  onSendMessage: (text: string) => void;
  onRetrySendMessage?: (msg: BoardChatMessage) => void;
  onSendReaction: (emoji: string) => void;
  handRaised: boolean;
  onToggleRaiseHand: () => void;
  onSelectTemplate: (t: BoardTemplate) => void;
  voiceProps?: {
    voiceState: BoardVoiceRoomState;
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
  };
}

const QUICK_REACTIONS = ['👍', '👏', '💡', '❤️', '🔥'];

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]!.charAt(0)}${parts[1]!.charAt(0)}`.toUpperCase();
  }
  return name.slice(0, 2).toUpperCase() || '??';
}

export function BoardSidePanel({
  activePane,
  onClose,
  onSwitchPane,
  roomCode,
  roomTitle,
  template,
  connectionStatus,
  connectedUsers,
  currentUser,
  isAdmin,
  isCreator,
  canEdit,
  creatorToken,
  allowParticipantEditing,
  onToggleParticipantEditing,
  presenterUserId,
  isFollowingPresenter,
  onToggleFollowPresenter,
  onStartPresenting,
  onStopPresenting,
  onPromoteUser,
  onRevokeAdmin,
  onKickUser,
  onLowerHand,
  onLowerAllHands,
  onClaimHost,
  messages,
  onSendMessage,
  onRetrySendMessage,
  onSendReaction,
  handRaised,
  onToggleRaiseHand,
  onSelectTemplate,
  voiceProps,
}: BoardSidePanelProps) {
  const [recoveryOpen, setRecoveryOpen] = useState(false);
  const [showSecretValue, setShowSecretValue] = useState(false);
  const [copiedKey, setCopiedKey] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copyError, setCopyError] = useState<string | null>(null);
  const [claimInput, setClaimInput] = useState('');
  const [claimBusy, setClaimBusy] = useState(false);
  const [claimStatus, setClaimStatus] = useState<{ text: string; error: boolean } | null>(null);
  const [targetToRemove, setTargetToRemove] = useState<ConnectedBoardUser | null>(null);
  const [removing, setRemoving] = useState(false);
  const [chatText, setChatText] = useState('');
  const [showQr, setShowQr] = useState(true);
  const qrCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);

  const shareUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/board/${roomCode}`
      : `https://n1-pi-eight.vercel.app/board/${roomCode}`;

  const isCurrentPresenter = presenterUserId === currentUser?.id && Boolean(presenterUserId);
  const hostSessions = connectedUsers.filter(u => u.isOwner);
  const coHostUsers = connectedUsers.filter(u => !u.isOwner && u.role === 'admin');
  const studentUsers = connectedUsers.filter(u => !u.isOwner && u.role !== 'admin');
  const raisedHandsCount = connectedUsers.filter(u => u.handRaised).length;
  const hasOtherHostsOrCoHosts = hostSessions.length > 1 || coHostUsers.length > 0;

  // Render QR code when Share tab is active
  useEffect(() => {
    if (activePane === 'share' && showQr && qrCanvasRef.current && shareUrl) {
      QRCode.toCanvas(
        qrCanvasRef.current,
        shareUrl,
        {
          width: 176,
          margin: 1.5,
          color: { dark: '#101112', light: '#ffffff' },
        },
        () => {}
      );
    }
  }, [activePane, showQr, shareUrl]);

  // Scroll chat to newest message
  useEffect(() => {
    if (activePane === 'chat') {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, activePane]);

  // Close confirmation dialog or panel on Escape
  useEffect(() => {
    if (!activePane) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (targetToRemove) {
          setTargetToRemove(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activePane, targetToRemove, onClose]);

  if (!activePane) return null;

  const panelTitleMap: Record<BoardSidePane, string> = {
    people: 'People',
    share: 'Share board',
    chat: 'Chat',
    templates: 'Templates',
    voice: 'Voice',
  };

  const statusText =
    connectionStatus === 'CONNECTED'
      ? 'Connected'
      : connectionStatus === 'CONNECTING'
        ? 'Connecting'
        : connectionStatus === 'RECONNECTING'
          ? 'Reconnecting'
          : 'Disconnected';

  const copyText = async (
    value: string,
    onSuccess: () => void,
    errorFallback: string
  ) => {
    setCopyError(null);
    try {
      if (!navigator.clipboard) throw new Error('Clipboard unavailable');
      await navigator.clipboard.writeText(value);
      onSuccess();
    } catch {
      setCopyError(errorFallback);
    }
  };

  const handleDownloadQr = () => {
    if (!qrCanvasRef.current) return;
    const a = document.createElement('a');
    a.href = qrCanvasRef.current.toDataURL('image/png');
    a.download = `n1-board-${roomCode}-qr.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handleClaimSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onClaimHost || !claimInput.trim()) return;
    setClaimBusy(true);
    setClaimStatus(null);
    try {
      const ok = await onClaimHost(claimInput.trim());
      if (ok) {
        setClaimStatus({ text: 'Host access restored.', error: false });
        setClaimInput('');
      } else {
        setClaimStatus({
          text: 'That host key did not match this board.',
          error: true,
        });
      }
    } catch {
      setClaimStatus({
        text: 'Could not verify that host key right now.',
        error: true,
      });
    } finally {
      setClaimBusy(false);
    }
  };

  const handleChatSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = chatText.trim();
    if (!trimmed) return;
    onSendMessage(trimmed);
    setChatText('');
  };

  const renderPersonRow = (
    user: ConnectedBoardUser,
    roleLabel: string,
    subLabel: string | null,
    actions?: React.ReactNode
  ) => {
    const vp = voiceProps?.voiceState.participants.find(p => p.userId === user.id);
    const isSpeaking = Boolean(
      vp && voiceProps?.speakingUserIds[user.id] && !vp.muted && !vp.listenOnly && !vp.speakRestricted
    );
    return (
    <div key={user.id} className="space-y-1.5 py-1.5">
      <div className="flex items-center gap-3 min-w-0">
        <span
          className="w-[38px] h-[38px] rounded-full shrink-0 grid place-items-center text-[12.5px] font-bold tracking-[-0.03em] transition-shadow"
          style={{
            backgroundColor: 'var(--n1b-ctrl)',
            border: isSpeaking ? '1px solid var(--n1b-flame)' : '1px solid var(--n1b-line)',
            color: 'var(--n1b-ink)',
            boxShadow: isSpeaking ? '0 0 0 2px var(--n1b-flame)' : 'none',
          }}
        >
          {getInitials(user.name)}
        </span>
        <div className="min-w-0 flex-1">
          <div
            className="text-[15px] font-semibold leading-[1.3] tracking-[-0.03em] truncate"
            style={{ color: 'var(--n1b-ink)' }}
          >
            {user.name}
          </div>
          {(subLabel || vp) && (
            <div
              className="text-[13px] leading-[1.35] truncate"
              style={{ color: isSpeaking ? 'var(--n1b-flame)' : 'var(--n1b-dim)' }}
            >
              {subLabel ? subLabel : ''}
              {vp ? `${subLabel ? ' · ' : ''}${vp.speakRestricted ? 'Speak restricted' : vp.listenOnly ? 'Listening' : isSpeaking ? 'Speaking' : vp.muted ? 'Voice muted' : 'In voice'}` : ''}
            </div>
          )}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {user.handRaised && (
            <span
              title="Hand raised"
              aria-label={`${user.name} raised hand`}
              style={{ color: 'var(--n1b-flame)' }}
            >
              <BoardIcons.Hand size={16} />
            </span>
          )}
          <span className="text-[13.5px]" style={{ color: 'var(--n1b-dim)' }}>
            {roleLabel}
          </span>
        </div>
      </div>
      {actions && (
        <div className="flex flex-wrap items-center gap-2 pl-[50px]">{actions}</div>
      )}
    </div>
  );
  };

  const recoveryBlock = (
    <div className="pt-2 pb-4">
      <button
        type="button"
        id="board-recovery-toggle"
        aria-expanded={recoveryOpen}
        aria-controls="board-recovery-body"
        onClick={() => setRecoveryOpen(prev => !prev)}
        className="n1-board-btn w-full !justify-start px-0 min-h-[48px] text-[14.5px]"
        style={{ color: 'var(--n1b-chalk)' }}
      >
        <BoardIcons.LockKeyhole size={18} className="opacity-75" />
        <span>Recover host access</span>
        <span
          className={`ml-auto transition-transform duration-150 ${
            recoveryOpen ? 'rotate-90' : ''
          }`}
          style={{ color: 'var(--n1b-dim)' }}
        >
          <BoardIcons.ChevronRight size={15} />
        </span>
      </button>

      {recoveryOpen && (
        <div id="board-recovery-body" className="pl-[30px] pt-1 space-y-3 text-[13.5px]">
          {isCreator && creatorToken ? (
            <>
              <p className="leading-[1.55]" style={{ color: 'var(--n1b-dim)' }}>
                Keep your recovery link private. Anyone with it can control the board.
              </p>
              <div className="flex items-center gap-2">
                <input
                  type={showSecretValue ? 'text' : 'password'}
                  readOnly
                  aria-label="Private host recovery link"
                  value={`${shareUrl}?host=${creatorToken}`}
                  className="flex-1 min-w-0 px-2.5 py-2 rounded-lg font-mono text-xs focus:outline-none"
                  style={{
                    backgroundColor: 'var(--n1b-paper)',
                    border: '1px solid var(--n1b-line)',
                    color: 'var(--n1b-ink)',
                  }}
                />
                <button
                  type="button"
                  onClick={() => setShowSecretValue(prev => !prev)}
                  className="n1-board-btn px-2.5 text-xs border"
                  style={{ borderColor: 'var(--n1b-line)' }}
                >
                  {showSecretValue ? 'Hide' : 'Reveal'}
                </button>
              </div>
              <button
                type="button"
                onClick={() =>
                  void copyText(
                    `${shareUrl}?host=${creatorToken}`,
                    () => {
                      setCopiedKey(true);
                      setTimeout(() => setCopiedKey(false), 2000);
                    },
                    'Could not copy automatically. Reveal and copy the link manually.'
                  )
                }
                className="n1-board-btn px-3 text-xs border"
                style={{ borderColor: 'var(--n1b-line)' }}
              >
                {copiedKey ? 'Copied private link' : 'Copy private host link'}
              </button>
            </>
          ) : onClaimHost ? (
            <form onSubmit={handleClaimSubmit} className="space-y-2.5">
              <p className="leading-[1.55]" style={{ color: 'var(--n1b-dim)' }}>
                Enter your private host key to regain host control on this device.
              </p>
              <input
                type="password"
                value={claimInput}
                onChange={e => setClaimInput(e.target.value)}
                placeholder="Host key"
                aria-label="Host key"
                className="w-full px-3 py-2 rounded-lg font-mono text-xs focus:outline-none"
                style={{
                  backgroundColor: 'var(--n1b-paper)',
                  border: '1px solid var(--n1b-line)',
                  color: 'var(--n1b-ink)',
                }}
              />
              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  disabled={claimBusy || !claimInput.trim()}
                  className="n1-board-share-btn !min-h-[38px] !px-3.5 text-xs disabled:opacity-50"
                >
                  {claimBusy ? 'Checking...' : 'Recover'}
                </button>
                {claimInput && (
                  <button
                    type="button"
                    onClick={() => {
                      setClaimInput('');
                      setClaimStatus(null);
                    }}
                    className="n1-board-btn px-3 text-xs border"
                    style={{ borderColor: 'var(--n1b-line)' }}
                  >
                    Cancel
                  </button>
                )}
              </div>
              {claimStatus && (
                <p
                  role="status"
                  className="text-xs font-medium"
                  style={{
                    color: claimStatus.error ? 'var(--n1b-danger)' : 'var(--n1b-good)',
                  }}
                >
                  {claimStatus.text}
                </p>
              )}
            </form>
          ) : (
            <p className="leading-[1.55]" style={{ color: 'var(--n1b-dim)' }}>
              Keep your recovery link private. Anyone with it can control the board.
            </p>
          )}
          {copyError && (
            <p role="alert" className="text-xs" style={{ color: 'var(--n1b-danger)' }}>
              {copyError}
            </p>
          )}
        </div>
      )}
    </div>
  );

  return (
    <aside
      id="board-side-panel"
      aria-label="Board panel"
      className="n1-board-side"
    >
      {/* Sticky Heading + Accessible Close */}
      <div
        className="flex items-center justify-between sticky top-0 z-10 shrink-0"
        style={{
          minHeight: '64px',
          padding: '13px calc(var(--n1b-pad) - 9px) 9px var(--n1b-pad)',
          backgroundColor: 'var(--n1b-panel)',
        }}
      >
        <h1
          className="text-[21px] font-bold tracking-[-0.04em] m-0"
          style={{ color: 'var(--n1b-ink)' }}
        >
          {panelTitleMap[activePane]}
        </h1>
        <button
          ref={closeBtnRef}
          type="button"
          onClick={onClose}
          aria-label="Close panel"
          title="Close panel"
          className="n1-board-btn w-10 h-10 p-0"
          style={{ color: 'var(--n1b-dim)' }}
        >
          <BoardIcons.X size={19} />
        </button>
      </div>

      {/* ── VOICE PANE ── */}
      {activePane === 'voice' && voiceProps && (
        <div style={{ padding: '0 var(--n1b-pad) 24px' }} className="flex-1 overflow-y-auto">
          <BoardVoicePanel
            {...voiceProps}
            currentUserId={currentUser?.id ?? null}
            isAdmin={isAdmin}
          />
        </div>
      )}

      {/* ── PEOPLE PANE ── */}
      {activePane === 'people' && (
        <div style={{ padding: '0 var(--n1b-pad)' }} className="flex-1">
          <div
            className="pt-2 pb-4 space-y-1"
            style={{ borderBottom: '1px solid var(--n1b-hair)' }}
          >
            {hostSessions.map(host => {
              const isSelf = host.id === currentUser?.id;
              const sub = isSelf
                ? 'You'
                : isCreator
                  ? host.isSameDevice
                    ? 'Your other tab · Protected'
                    : 'Host on another device · Protected'
                  : null;
              return renderPersonRow(host, 'Host', sub);
            })}

            {hostSessions.length === 0 && isCreator && currentUser &&
              renderPersonRow(currentUser, 'Host', 'You')}

            {coHostUsers.map(user => {
              const isSelf = user.id === currentUser?.id;
              const actions =
                isCreator && !isSelf && !user.isOwner ? (
                  <>
                    <button
                      type="button"
                      onClick={() => onRevokeAdmin(user.id)}
                      className="n1-board-btn !min-h-[34px] px-2.5 text-xs border"
                      style={{ borderColor: 'var(--n1b-line)' }}
                    >
                      Remove co-host role
                    </button>
                    <button
                      type="button"
                      onClick={() => setTargetToRemove(user)}
                      className="n1-board-btn !min-h-[34px] px-2.5 text-xs border"
                      style={{
                        borderColor: 'var(--n1b-line)',
                        color: 'var(--n1b-danger)',
                      }}
                    >
                      Remove
                    </button>
                  </>
                ) : null;
              return renderPersonRow(user, 'Co-host', isSelf ? 'You' : null, actions);
            })}

            {studentUsers.map(user => {
              const isSelf = user.id === currentUser?.id;
              const actions =
                isAdmin && !isSelf && !user.isOwner ? (
                  <>
                    {user.handRaised && onLowerHand && (
                      <button
                        type="button"
                        onClick={() => onLowerHand(user.id)}
                        className="n1-board-btn !min-h-[34px] px-2.5 text-xs border"
                        style={{
                          borderColor: 'var(--n1b-line)',
                          color: 'var(--n1b-flame)',
                        }}
                      >
                        Lower hand
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onPromoteUser(user.id)}
                      className="n1-board-btn !min-h-[34px] px-2.5 text-xs border"
                      style={{ borderColor: 'var(--n1b-line)' }}
                    >
                      Make co-host
                    </button>
                    <button
                      type="button"
                      onClick={() => setTargetToRemove(user)}
                      className="n1-board-btn !min-h-[34px] px-2.5 text-xs border"
                      style={{
                        borderColor: 'var(--n1b-line)',
                        color: 'var(--n1b-danger)',
                      }}
                    >
                      Remove
                    </button>
                  </>
                ) : null;
              return renderPersonRow(user, 'Participant', isSelf ? 'You' : null, actions);
            })}

            {studentUsers.length === 0 && hasOtherHostsOrCoHosts && (
              <p className="text-[13px] pt-1" style={{ color: 'var(--n1b-dim)' }}>
                No students yet.
              </p>
            )}

            <button
              type="button"
              onClick={() => onSwitchPane('share')}
              className="n1-board-btn w-full !justify-start gap-3 px-0 min-h-[46px] mt-1 hover:!bg-transparent"
              style={{ color: 'var(--n1b-chalk)' }}
            >
              <span
                className="w-[38px] h-[38px] rounded-full grid place-items-center shrink-0"
                style={{ border: '1px dashed var(--n1b-line)' }}
              >
                <BoardIcons.Plus size={18} />
              </span>
              <span>Invite someone</span>
            </button>
          </div>

          {/* Host Controls (crisp reference switches) */}
          <div
            className="pt-6 pb-4"
            style={{ borderBottom: '1px solid var(--n1b-hair)' }}
          >
            <h2
              className="text-[16.5px] font-bold tracking-[-0.03em] mb-2.5"
              style={{ color: 'var(--n1b-ink)' }}
            >
              {isAdmin ? 'Host controls' : 'Board status'}
            </h2>

            {isAdmin ? (
              <div className="space-y-1">
                {onToggleParticipantEditing && (
                  <button
                    type="button"
                    role="switch"
                    aria-checked={allowParticipantEditing}
                    onClick={() => onToggleParticipantEditing(!allowParticipantEditing)}
                    className="w-full grid grid-cols-[20px_1fr_auto] gap-3 items-start text-left py-3 cursor-pointer bg-transparent border-0"
                  >
                    <span className="mt-0.5" style={{ color: 'var(--n1b-dim)' }}>
                      <BoardIcons.PencilLine size={18} />
                    </span>
                    <span className="min-w-0">
                      <span
                        className="block text-[15px] font-medium mb-1 leading-tight"
                        style={{ color: 'var(--n1b-ink)' }}
                      >
                        Allow editing
                      </span>
                      <span
                        className="block text-[13.5px] leading-[1.45]"
                        style={{ color: 'var(--n1b-dim)' }}
                      >
                        {allowParticipantEditing
                          ? 'Everyone can draw and add notes.'
                          : 'Only hosts can edit right now.'}
                      </span>
                    </span>
                    <span className="n1-board-switch-track mt-0.5" aria-hidden="true" />
                  </button>
                )}

                <button
                  type="button"
                  role="switch"
                  aria-checked={isCurrentPresenter}
                  onClick={() => {
                    if (isCurrentPresenter) onStopPresenting();
                    else onStartPresenting();
                  }}
                  className="w-full grid grid-cols-[20px_1fr_auto] gap-3 items-start text-left py-3 cursor-pointer bg-transparent border-0"
                >
                  <span className="mt-0.5" style={{ color: 'var(--n1b-dim)' }}>
                    <BoardIcons.ScreenShare size={18} />
                  </span>
                  <span className="min-w-0">
                    <span
                      className="block text-[15px] font-medium mb-1 leading-tight"
                      style={{ color: 'var(--n1b-ink)' }}
                    >
                      Follow my view
                    </span>
                    <span
                      className="block text-[13.5px] leading-[1.45]"
                      style={{ color: 'var(--n1b-dim)' }}
                    >
                      Show everyone the part of the board you&apos;re viewing.
                    </span>
                  </span>
                  <span className="n1-board-switch-track mt-0.5" aria-hidden="true" />
                </button>

                {raisedHandsCount > 0 && onLowerAllHands && (
                  <button
                    type="button"
                    onClick={onLowerAllHands}
                    className="n1-board-btn w-full !justify-between px-3 mt-2 text-xs border"
                    style={{
                      borderColor: 'var(--n1b-line)',
                      color: 'var(--n1b-flame)',
                    }}
                  >
                    <span>
                      {raisedHandsCount} hand{raisedHandsCount === 1 ? '' : 's'} raised
                    </span>
                    <span className="font-semibold">Lower all</span>
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-3 text-[13.5px]" style={{ color: 'var(--n1b-dim)' }}>
                <p>
                  {canEdit
                    ? 'You can draw, add notes, and edit on this board.'
                    : 'Only hosts can edit right now. You can still pan, zoom, and inspect.'}
                </p>
                {presenterUserId && (
                  <button
                    type="button"
                    onClick={onToggleFollowPresenter}
                    className="n1-board-btn w-full !justify-between px-3 border text-xs"
                    style={{ borderColor: 'var(--n1b-line)' }}
                  >
                    <span>Follow host view</span>
                    <span className="font-mono">{isFollowingPresenter ? 'On' : 'Off'}</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Collapsed Private Host Recovery */}
          {recoveryBlock}
        </div>
      )}

      {/* ── SHARE PANE ── */}
      {activePane === 'share' && (
        <div style={{ padding: '0 var(--n1b-pad)' }} className="flex-1 space-y-5 pt-2 pb-6">
          <div className="space-y-1.5">
            <h2
              className="text-[16.5px] font-bold tracking-[-0.03em]"
              style={{ color: 'var(--n1b-ink)' }}
            >
              Invite people
            </h2>
            <p className="text-[13.5px] leading-[1.55]" style={{ color: 'var(--n1b-dim)' }}>
              Share this code or link so others can join <strong style={{ color: 'var(--n1b-ink)' }}>{roomTitle}</strong>.
            </p>
          </div>

          <div
            className="py-4 flex items-center justify-between gap-3"
            style={{
              borderTop: '1px solid var(--n1b-hair)',
              borderBottom: '1px solid var(--n1b-hair)',
            }}
          >
            <div>
              <span className="text-xs block mb-1" style={{ color: 'var(--n1b-dim)' }}>
                Room code
              </span>
              <span
                className="font-mono text-xl font-bold tracking-[0.14em]"
                style={{ color: 'var(--n1b-ink)' }}
              >
                {roomCode}
              </span>
            </div>
            <button
              type="button"
              onClick={() =>
                void copyText(
                  roomCode,
                  () => {
                    setCopiedCode(true);
                    setTimeout(() => setCopiedCode(false), 2000);
                  },
                  'Could not copy room code automatically.'
                )
              }
              className="n1-board-btn px-3 text-xs border"
              style={{ borderColor: 'var(--n1b-line)' }}
            >
              {copiedCode ? <BoardIcons.Check size={15} /> : <BoardIcons.Copy size={15} />}
              <span>{copiedCode ? 'Copied' : 'Copy'}</span>
            </button>
          </div>

          <div className="space-y-2">
            <label
              htmlFor="board-share-link-input"
              className="text-xs font-medium block"
              style={{ color: 'var(--n1b-dim)' }}
            >
              Invite link
            </label>
            <div className="flex items-center gap-2">
              <input
                id="board-share-link-input"
                type="text"
                readOnly
                value={shareUrl}
                className="flex-1 min-w-0 px-3 py-2 rounded-lg font-mono text-xs focus:outline-none truncate"
                style={{
                  backgroundColor: 'var(--n1b-paper)',
                  border: '1px solid var(--n1b-line)',
                  color: 'var(--n1b-ink)',
                }}
              />
              <button
                type="button"
                onClick={() =>
                  void copyText(
                    shareUrl,
                    () => {
                      setCopiedLink(true);
                      setTimeout(() => setCopiedLink(false), 2000);
                    },
                    'Could not copy link automatically. Select and copy it manually.'
                  )
                }
                className="n1-board-share-btn !min-h-[38px] !px-3.5 text-xs shrink-0"
              >
                {copiedLink ? 'Copied' : 'Copy link'}
              </button>
            </div>
            {copyError && (
              <p role="alert" className="text-xs" style={{ color: 'var(--n1b-danger)' }}>
                {copyError}
              </p>
            )}
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium" style={{ color: 'var(--n1b-dim)' }}>
                QR code
              </span>
              <button
                type="button"
                onClick={() => setShowQr(v => !v)}
                className="text-xs underline cursor-pointer"
                style={{ color: 'var(--n1b-ink)' }}
              >
                {showQr ? 'Hide' : 'Show'}
              </button>
            </div>
            {showQr && (
              <div className="flex flex-col items-center gap-3 py-3 rounded-xl bg-white border border-[#dedfdf]">
                <canvas ref={qrCanvasRef} className="block rounded-lg" />
                <button
                  type="button"
                  onClick={handleDownloadQr}
                  className="text-xs font-medium text-[#131516] underline cursor-pointer"
                >
                  Download QR (.png)
                </button>
              </div>
            )}
          </div>

          <div style={{ borderTop: '1px solid var(--n1b-hair)' }}>{recoveryBlock}</div>
        </div>
      )}

      {/* ── CHAT PANE ── */}
      {activePane === 'chat' && (
        <div
          style={{ padding: '0 var(--n1b-pad)' }}
          className="flex-1 flex flex-col min-h-0 pt-2 pb-4 gap-3"
        >
          <div className="flex items-center justify-between gap-2">
            <p className="text-[13px]" style={{ color: 'var(--n1b-dim)' }}>
              Live messages for this room.
            </p>
            <button
              type="button"
              onClick={onToggleRaiseHand}
              aria-pressed={handRaised}
              className="n1-board-btn !min-h-[34px] px-2.5 text-xs border"
              style={{
                borderColor: handRaised ? 'var(--n1b-flame)' : 'var(--n1b-line)',
                color: handRaised ? 'var(--n1b-flame)' : 'var(--n1b-chalk)',
              }}
            >
              <BoardIcons.Hand size={15} />
              <span>{handRaised ? 'Raised' : 'Hand'}</span>
            </button>
          </div>

          <div
            aria-live="polite"
            className="flex-1 min-h-[160px] overflow-y-auto space-y-2.5 pr-1"
          >
            {messages.length === 0 ? (
              <p className="text-[13px] py-6" style={{ color: 'var(--n1b-dim)' }}>
                No messages yet. Say hello or ask a question.
              </p>
            ) : (
              messages.map(msg => {
                const isSelf = msg.userId === currentUser?.id;
                return (
                  <div
                    key={msg.id}
                    className={`rounded-xl px-3.5 py-2.5 text-[13.5px] leading-[1.45] ${
                      isSelf ? 'ml-5' : 'mr-5'
                    }`}
                    style={{
                      backgroundColor: isSelf ? 'var(--n1b-basket)' : 'var(--n1b-paper)',
                      border: '1px solid var(--n1b-hair)',
                      color: 'var(--n1b-ink)',
                    }}
                  >
                    <div
                      className="flex items-center justify-between gap-2 text-[11px] mb-0.5"
                      style={{ color: 'var(--n1b-dim)' }}
                    >
                      <span className="font-semibold truncate">
                        {isSelf ? 'You' : msg.userName}
                      </span>
                      <span className="font-mono">
                        {msg.status === 'sending'
                          ? 'Sending...'
                          : msg.status === 'failed'
                            ? 'Failed'
                            : new Date(msg.timestamp).toLocaleTimeString([], {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                      </span>
                    </div>
                    <p className="m-0 break-words">{msg.text}</p>
                    {msg.status === 'failed' && onRetrySendMessage && (
                      <button
                        type="button"
                        onClick={() => onRetrySendMessage(msg)}
                        className="text-[11px] underline mt-1"
                        style={{ color: 'var(--n1b-danger)' }}
                      >
                        Retry
                      </button>
                    )}
                  </div>
                );
              })
            )}
            <div ref={messagesEndRef} />
          </div>

          <div className="flex items-center gap-1.5 pt-1">
            {QUICK_REACTIONS.map(emoji => (
              <button
                key={emoji}
                type="button"
                onClick={() => onSendReaction(emoji)}
                aria-label={`Send ${emoji} reaction`}
                className="n1-board-btn !min-h-[34px] flex-1 text-sm"
              >
                {emoji}
              </button>
            ))}
          </div>

          <form
            onSubmit={handleChatSubmit}
            className="flex items-center gap-2 rounded-[10px] pl-3 pr-1 py-1"
            style={{
              backgroundColor: 'var(--n1b-paper)',
              border: '1px solid var(--n1b-line)',
            }}
          >
            <input
              type="text"
              value={chatText}
              onChange={e => setChatText(e.target.value)}
              maxLength={400}
              placeholder="Write a message"
              aria-label="Message"
              autoComplete="off"
              className="flex-1 min-w-0 bg-transparent border-0 outline-none text-[14px]"
              style={{ color: 'var(--n1b-ink)' }}
            />
            <button
              type="submit"
              disabled={!chatText.trim()}
              aria-label="Send message"
              className="n1-board-btn w-9 h-9 p-0"
            >
              <BoardIcons.Send size={17} />
            </button>
          </form>
        </div>
      )}

      {/* ── TEMPLATES PANE ── */}
      {activePane === 'templates' && (
        <div style={{ padding: '0 var(--n1b-pad)' }} className="flex-1 pt-2 pb-6 space-y-3">
          <p className="text-[13.5px] leading-[1.55]" style={{ color: 'var(--n1b-dim)' }}>
            Choose a starting layout. On a board with drawings, you&apos;ll be asked before anything is replaced.
          </p>
          <div className="space-y-1">
            {BOARD_TEMPLATES.map(t => {
              const isActive = template === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  disabled={!canEdit}
                  onClick={() => onSelectTemplate(t.id)}
                  className="n1-board-btn w-full !justify-start px-3 min-h-[46px] gap-3 text-left"
                  style={{
                    backgroundColor: isActive ? 'var(--n1b-ctrl)' : 'transparent',
                    color: 'var(--n1b-ink)',
                  }}
                >
                  <span style={{ color: 'var(--n1b-dim)' }}>
                    <BoardIcons.Network size={18} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-[14px] font-medium truncate">{t.name}</div>
                    <div
                      className="text-[12px] truncate"
                      style={{ color: 'var(--n1b-dim)' }}
                    >
                      {t.description}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Sticky Footer */}
      <div
        className="mt-auto sticky bottom-0 flex items-center gap-2 shrink-0 text-[13px]"
        style={{
          borderTop: '1px solid var(--n1b-hair)',
          backgroundColor: 'var(--n1b-panel)',
          padding: '14px var(--n1b-pad) calc(14px + env(safe-area-inset-bottom, 0px))',
          color: 'var(--n1b-soft)',
        }}
      >
        <span
          className="w-2 h-2 rounded-full shrink-0"
          style={{
            backgroundColor:
              connectionStatus === 'CONNECTED'
                ? 'var(--n1b-good)'
                : connectionStatus === 'RECONNECTING'
                  ? 'var(--n1b-danger)'
                  : 'var(--n1b-warn)',
          }}
        />
        <span>{statusText}</span>
        <Link
          href="/"
          className="ml-auto font-medium hover:underline"
          style={{ color: 'var(--n1b-ink)' }}
        >
          Explore N1
        </Link>
      </div>

      {/* Remove Participant Confirmation Dialog */}
      {targetToRemove && (
        <div
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="board-remove-title"
          className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/55 backdrop-blur-xs"
          onClick={e => {
            if (e.target === e.currentTarget && !removing) setTargetToRemove(null);
          }}
        >
          <div
            className="w-full max-w-sm rounded-xl p-6 space-y-4 shadow-2xl"
            style={{
              backgroundColor: 'var(--n1b-panel)',
              border: '1px solid var(--n1b-line)',
              color: 'var(--n1b-ink)',
            }}
          >
            <h3 id="board-remove-title" className="text-base font-bold m-0">
              Remove {targetToRemove.name} from this board?
            </h3>
            <p className="text-[13.5px] leading-[1.55]" style={{ color: 'var(--n1b-dim)' }}>
              They will be disconnected now and cannot rejoin with the same invite while this board is open. Existing drawings stay intact.
            </p>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={removing}
                onClick={() => setTargetToRemove(null)}
                className="n1-board-btn px-4 border text-sm"
                style={{ borderColor: 'var(--n1b-line)' }}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={removing}
                onClick={() => {
                  setRemoving(true);
                  try {
                    onKickUser(targetToRemove.id);
                  } finally {
                    setRemoving(false);
                    setTargetToRemove(null);
                  }
                }}
                className="n1-board-share-btn !bg-[#dc2626] !text-white hover:!bg-[#b91c1c] text-sm"
              >
                {removing ? 'Removing...' : 'Remove'}
              </button>
            </div>
          </div>
        </div>
      )}
    </aside>
  );
}
