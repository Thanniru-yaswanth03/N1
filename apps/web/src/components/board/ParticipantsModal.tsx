'use client';

import React, { useState } from 'react';
import { ConnectedBoardUser } from '@n1/shared';
import { BoardConnectionStatus } from '../../lib/board-client';
import { Button } from '../ui/Button';

export interface ParticipantsModalProps {
  isOpen: boolean;
  onClose: () => void;
  roomCode: string;
  roomTitle: string;
  connectionStatus: BoardConnectionStatus;
  connectedUsers: ConnectedBoardUser[];
  currentUser: ConnectedBoardUser | null;
  isAdmin: boolean;
  isCreator: boolean;
  creatorToken?: string | null;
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
  allowParticipantEditing: boolean;
  onToggleParticipantEditing?: (allowed: boolean) => void;
  onClaimHost?: (token: string) => Promise<boolean>;
}

export function ParticipantsModal({
  isOpen,
  onClose,
  roomCode,
  roomTitle,
  connectionStatus,
  connectedUsers,
  currentUser,
  isAdmin,
  isCreator,
  creatorToken,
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
  allowParticipantEditing,
  onToggleParticipantEditing,
  onClaimHost,
}: ParticipantsModalProps) {
  const [targetToKick, setTargetToKick] = useState<ConnectedBoardUser | null>(null);
  const [isRemoving, setIsRemoving] = useState(false);
  const [showHostKey, setShowHostKey] = useState(false);
  const [showRecoverySection, setShowRecoverySection] = useState(false);
  const [claimKeyInput, setClaimKeyInput] = useState('');
  const [claimMessage, setClaimMessage] = useState<{ text: string; error: boolean } | null>(null);
  const [isClaiming, setIsClaiming] = useState(false);
  const [copiedKey, setCopiedKey] = useState(false);

  if (!isOpen) return null;

  const isCurrentPresenter = presenterUserId === currentUser?.id;
  const presenter = connectedUsers.find(u => u.id === presenterUserId);

  // Authoritative hierarchy: keep ALL isOwner sessions (including H2) under Host so they are NEVER mislabeled as co-hosts
  const hostSessions = connectedUsers.filter(u => u.isOwner);
  const coHostUsers = connectedUsers.filter(u => !u.isOwner && u.role === 'admin');
  const regularParticipants = connectedUsers.filter(u => !u.isOwner && u.role !== 'admin');
  const raisedHandsCount = connectedUsers.filter(u => u.handRaised).length;
  const hasOtherHostsOrCoHosts = hostSessions.length > 1 || coHostUsers.length > 0;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="participants-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-n1-backdrop backdrop-blur-md animate-in fade-in duration-150"
      onClick={e => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg rounded-panel border border-n1-board-border bg-n1-surface shadow-2xl overflow-hidden flex flex-col max-h-[90dvh] text-n1-text-primary">
        {/* Header */}
        <div className="px-4 py-3.5 sm:px-6 sm:py-4 border-b border-n1-border-subtle flex items-center justify-between bg-n1-surface-raised">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-n1-warning-soft border border-n1-warning-border flex items-center justify-center text-lg shadow-sm">
              👑
            </div>
            <div>
              <h2 id="participants-title" className="text-sm sm:text-base font-bold text-n1-text-primary flex items-center gap-2">
                <span>People</span>
                <span className="px-2 py-0.5 rounded-full text-[11px] font-mono bg-n1-board-soft text-n1-board border border-n1-board-border font-bold">
                  {connectedUsers.length} connected
                </span>
              </h2>
              <p className="text-[11px] text-n1-text-muted truncate max-w-[240px] sm:max-w-xs">
                Room <strong className="text-n1-board font-mono">{roomCode}</strong> • {roomTitle}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close participants modal"
            className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded-xl text-n1-text-muted hover:text-n1-text-primary hover:bg-n1-surface-overlay transition-colors"
          >
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Presentation & Editing Permissions Control Bar */}
        <div className="p-3 sm:p-4 bg-n1-surface-recessed border-b border-n1-border-subtle space-y-2.5">
          {presenterUserId ? (
            <div className="p-3 rounded-2xl bg-n1-accent-soft border border-n1-accent-border flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-n1-accent animate-ping shrink-0" />
                <span className="text-xs text-n1-accent-text">
                  <strong className="text-n1-text-primary font-semibold">
                    {isCurrentPresenter ? 'You are' : `${presenter?.name || 'The Host'} is`}
                  </strong>{' '}
                  broadcasting the board live
                </span>
              </div>

              <div className="flex items-center gap-2 self-end sm:self-auto">
                {isCurrentPresenter ? (
                  <Button
                    variant="danger"
                    size="sm"
                    onClick={onStopPresenting}
                    className="text-xs py-1 px-3 font-bold"
                  >
                    Stop Broadcast
                  </Button>
                ) : (
                  <button
                    type="button"
                    onClick={onToggleFollowPresenter}
                    className={`px-3 py-1 rounded-xl text-xs font-semibold border transition-all ${
                      isFollowingPresenter
                        ? 'bg-n1-accent-soft text-n1-accent-text border-n1-accent-border'
                        : 'bg-n1-surface hover:bg-n1-surface-overlay text-n1-text-secondary border-n1-border'
                    }`}
                  >
                    {isFollowingPresenter ? '👁️ Following Host' : '🎯 Follow View'}
                  </button>
                )}
              </div>
            </div>
          ) : (
            isAdmin && (
              <div className="flex items-center justify-between p-2.5 rounded-2xl bg-n1-board-soft border border-n1-board-border gap-2">
                <div className="text-xs text-n1-text-secondary">
                  <span className="font-semibold text-n1-text-primary">Follow my view</span>
                  <p className="text-[11px] text-n1-text-muted">Everyone sees the area of the board you&apos;re looking at.</p>
                </div>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={onStartPresenting}
                  className="text-xs py-1.5 px-3 font-bold shrink-0 min-h-[40px]"
                >
                  Start following
                </Button>
              </div>
            )
          )}

          {/* Admin toggle for all participant editing */}
          {isAdmin && onToggleParticipantEditing && (
            <div className="flex items-center justify-between p-2.5 rounded-2xl bg-n1-surface border border-n1-border gap-2">
              <div>
                <div className="text-xs font-bold text-n1-text-primary flex items-center gap-1.5">
                  <span>Let participants draw and edit</span>
                  <span className={`text-[10px] font-mono px-1.5 rounded ${allowParticipantEditing ? 'text-n1-success-text bg-n1-success-soft' : 'text-n1-warning-text bg-n1-warning-soft'}`}>
                    {allowParticipantEditing ? 'On' : 'Locked'}
                  </span>
                </div>
                <div className="text-[11px] text-n1-text-muted">
                  {allowParticipantEditing
                    ? 'Everyone connected can draw and add notes'
                    : 'Only hosts can edit right now'}
                </div>
              </div>
              <button
                type="button"
                onClick={() => onToggleParticipantEditing(!allowParticipantEditing)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all border shrink-0 min-h-[40px] ${
                  allowParticipantEditing
                    ? 'bg-n1-success-soft text-n1-success-text border-n1-success-border hover:bg-n1-success/20'
                    : 'bg-n1-warning-soft text-n1-warning-text border-n1-warning-border hover:bg-n1-warning/20'
                }`}
              >
                {allowParticipantEditing ? 'Lock' : 'Unlock'}
              </button>
            </div>
          )}

          {/* Bulk Hand Lowering */}
          {isAdmin && raisedHandsCount > 0 && onLowerAllHands && (
            <div className="flex items-center justify-between p-2 rounded-xl bg-n1-warning-soft border border-n1-warning-border">
              <span className="text-xs text-n1-warning-text font-semibold flex items-center gap-1">
                <span>✋</span>
                <span>{raisedHandsCount} participant{raisedHandsCount > 1 ? 's have' : ' has'} raised hand</span>
              </span>
              <button
                type="button"
                onClick={onLowerAllHands}
                className="px-2.5 py-1 rounded-lg text-xs font-bold bg-n1-warning-soft hover:bg-n1-warning/20 text-n1-warning-text border border-n1-warning-border transition-all"
              >
                Lower All Hands
              </button>
            </div>
          )}
        </div>

        {/* Participant List with Authoritative Hierarchy */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-4 space-y-4">
          {/* ── 1. HOST SECTION (all owner sessions, never misclassified as co-hosts) ── */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-mono uppercase tracking-wider text-n1-warning-text font-bold px-1 flex items-center gap-1">
              <span>👑</span>
              <span>Host ({hostSessions.length || (isCreator ? 1 : 0)})</span>
            </div>

            {hostSessions.length > 0 ? (
              <div className="space-y-1.5">
                {hostSessions.map(hostSession => {
                  const isSelf = hostSession.id === currentUser?.id;
                  const secondaryLabel = !isSelf && isCreator
                    ? (hostSession.isSameDevice ? 'Your other tab' : 'Host on another device')
                    : 'Host';
                  return (
                    <div
                      key={hostSession.id}
                      className="p-3 rounded-2xl border border-n1-warning-border bg-n1-warning-soft space-y-2 shadow-sm"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div
                            style={{ backgroundColor: hostSession.color || '#f59e0b' }}
                            className="w-10 h-10 rounded-2xl flex items-center justify-center text-sm font-black text-[#0e111b] uppercase shrink-0 ring-2 ring-n1-warning shadow-md relative"
                          >
                            {hostSession.name.charAt(0)}
                            <span className="absolute -top-1.5 -right-1 text-xs">👑</span>
                          </div>

                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-sm font-extrabold text-n1-text-primary truncate">
                                {hostSession.name}
                              </span>
                              {isSelf && (
                                <span className="px-2 py-0.2 rounded-full text-[10px] font-mono bg-n1-warning text-[#0e111b] font-extrabold">
                                  You
                                </span>
                              )}
                              {hostSession.id === presenterUserId && (
                                <span className="px-2 py-0.2 rounded-full text-[10px] font-bold bg-n1-accent-soft text-n1-accent-text border border-n1-accent-border animate-pulse">
                                  Following
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] font-semibold text-n1-warning-text flex items-center gap-1.5 mt-0.5">
                              <span>{secondaryLabel}</span>
                              {!isSelf && (
                                <>
                                  <span className="text-n1-border-strong">•</span>
                                  <span className="text-[10px] text-n1-text-muted">Protected host session</span>
                                </>
                              )}
                            </div>
                          </div>
                        </div>

                        <span className="px-2.5 py-1 rounded-xl text-[10px] font-mono font-bold bg-n1-warning-soft text-n1-warning-text border border-n1-warning-border uppercase shrink-0">
                          Host
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="p-3 rounded-2xl border border-dashed border-n1-border text-xs text-n1-text-muted text-center">
                The host is offline right now. Use &quot;Recover host access&quot; below if you created this board.
              </div>
            )}
          </div>

          {/* ── 2. CO-HOSTS (ADMINS) SECTION ── */}
          {coHostUsers.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-[11px] font-mono uppercase tracking-wider text-n1-board font-bold px-1 flex items-center gap-1">
                <span>🛡️</span>
                <span>Co-Hosts & Classroom Admins ({coHostUsers.length})</span>
              </div>

              <div className="space-y-1.5">
                {coHostUsers.map(user => {
                  const isUserSelf = user.id === currentUser?.id;
                  const isUserPresenting = user.id === presenterUserId;

                  return (
                    <div
                      key={user.id}
                      className="flex items-center justify-between p-2.5 rounded-2xl border border-n1-board-border bg-n1-board-soft gap-2"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          style={{ backgroundColor: user.color || '#00f0ff' }}
                          className="w-8 h-8 rounded-xl flex items-center justify-center text-xs font-bold text-[#0e111b] uppercase shrink-0 ring-1 ring-n1-board"
                        >
                          {user.name.charAt(0)}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-xs sm:text-sm font-bold text-n1-text-primary truncate">
                              {user.name}
                            </span>
                            {isUserSelf && (
                              <span className="px-1.5 py-0.2 rounded text-[10px] font-mono bg-n1-surface text-n1-text-secondary border border-n1-border-subtle">
                                You
                              </span>
                            )}
                            {isUserPresenting && (
                              <span className="px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-n1-accent-soft text-n1-accent-text border border-n1-accent-border animate-pulse">
                                📡 Presenting
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-n1-board font-semibold mt-0.5">
                            🛡️ Promoted Co-Host
                          </div>
                        </div>
                      </div>

                      {/* Co-Host Management (Host can remove co-host role or remove from board) */}
                      <div className="flex items-center gap-1.5 shrink-0">
                        {isCreator && !isUserSelf && !user.isOwner && (
                          <>
                            <button
                              type="button"
                              onClick={() => onRevokeAdmin(user.id)}
                              title={`Remove co-host role from ${user.name}`}
                              className="px-2.5 py-1.5 min-h-[36px] rounded-xl text-xs font-semibold bg-n1-surface hover:bg-n1-surface-raised text-n1-text-secondary border border-n1-border transition-all"
                            >
                              Remove co-host role
                            </button>
                            <button
                              type="button"
                              onClick={() => setTargetToKick(user)}
                              title={`Remove ${user.name} from board`}
                              className="px-3 py-1.5 min-h-[36px] rounded-xl text-xs font-bold bg-n1-error-soft hover:bg-n1-error text-n1-error-text hover:text-n1-accent-fg border border-n1-error-border shadow-sm transition-all flex items-center gap-1 cursor-pointer"
                            >
                              <span>Remove</span>
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* ── 3. REGULAR PARTICIPANTS SECTION ── */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-mono uppercase tracking-wider text-n1-text-muted font-bold px-1 flex items-center justify-between">
              <span>👥 Students & Participants ({regularParticipants.length})</span>
            </div>

            {regularParticipants.length === 0 ? (
              <div className="p-4 rounded-2xl border border-n1-border-subtle bg-n1-surface-recessed text-center text-xs text-n1-text-muted">
                {hasOtherHostsOrCoHosts
                  ? 'No students yet.'
                  : 'No one else has joined yet. Share the invite link or room code.'}
              </div>
            ) : (
              <div className="space-y-1.5">
                {regularParticipants.map(user => {
                  const isUserSelf = user.id === currentUser?.id;

                  return (
                    <div
                      key={user.id}
                      className="flex items-center justify-between p-2.5 rounded-2xl border border-n1-border-subtle bg-n1-surface-raised hover:border-n1-border transition-colors gap-2"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          style={{ backgroundColor: user.color || '#00f0ff' }}
                          className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold text-[#0e111b] uppercase shrink-0 ring-1 ring-n1-border shadow-sm"
                        >
                          {user.name.charAt(0)}
                        </div>

                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-xs sm:text-sm font-semibold text-n1-text-primary truncate">
                              {user.name}
                            </span>
                            {isUserSelf && (
                              <span className="px-1.5 py-0.2 rounded text-[10px] font-mono bg-n1-surface text-n1-text-secondary border border-n1-border-subtle">
                                You
                              </span>
                            )}
                            {user.handRaised && (
                              <span className="px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-n1-warning-soft text-n1-warning-text border border-n1-warning-border animate-pulse flex items-center gap-0.5">
                                ✋ Raised Hand
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-n1-text-muted mt-0.5">
                            👤 Participant
                          </div>
                        </div>
                      </div>

                      {/* Participant Management Buttons */}
                      <div className="flex items-center gap-1.5 shrink-0 flex-wrap justify-end">
                        {/* Lower hand action */}
                        {isAdmin && user.handRaised && onLowerHand && (
                          <button
                            type="button"
                            onClick={() => onLowerHand(user.id)}
                            title="Lower student's hand"
                            className="px-2.5 py-1 rounded-xl text-xs font-semibold bg-n1-warning-soft hover:bg-n1-warning/20 text-n1-warning-text border border-n1-warning-border transition-all flex items-center gap-1"
                          >
                            ✋ Lower
                          </button>
                        )}

                        {/* Promote to Co-Host */}
                        {isAdmin && !isUserSelf && !user.isOwner && (
                          <button
                            type="button"
                            onClick={() => onPromoteUser(user.id)}
                            title={`Make ${user.name} a co-host`}
                            className="px-2.5 py-1.5 min-h-[36px] rounded-xl text-xs font-bold bg-n1-board-soft hover:bg-n1-board/20 text-n1-board border border-n1-board-border transition-all flex items-center gap-1 shadow-sm"
                          >
                            <span>Make co-host</span>
                          </button>
                        )}

                        {/* Remove User Button */}
                        {isAdmin && !isUserSelf && !user.isOwner && (
                          <button
                            type="button"
                            onClick={() => setTargetToKick(user)}
                            title={`Remove ${user.name} from board`}
                            className="px-3 py-1.5 min-h-[36px] rounded-xl text-xs font-bold bg-n1-error-soft hover:bg-n1-error text-n1-error-text hover:text-n1-accent-fg border border-n1-error-border shadow-sm transition-all flex items-center gap-1 active:scale-95 cursor-pointer"
                          >
                            <span>Remove</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* ── 4. RECOVER HOST ACCESS (masked by default) ── */}
          {isCreator && creatorToken ? (
            <div className="p-3 rounded-2xl border border-n1-warning-border bg-n1-warning-soft space-y-2 text-left">
              <button
                type="button"
                onClick={() => setShowRecoverySection(prev => !prev)}
                aria-expanded={showRecoverySection}
                className="w-full flex items-center justify-between text-left text-xs font-bold text-n1-warning-text"
              >
                <span>Recover host access (private)</span>
                <span className="text-[11px] font-mono">{showRecoverySection ? 'Hide' : 'Show'}</span>
              </button>
              {showRecoverySection && (
                <div className="space-y-2 pt-1">
                  <p className="text-[11px] text-n1-text-secondary">
                    Anyone with this key can control the board. Keep it private.
                  </p>
                  <div className="flex items-center gap-2">
                    <input
                      type={showHostKey ? 'text' : 'password'}
                      readOnly
                      value={creatorToken}
                      aria-label="Private host recovery key"
                      className="flex-1 bg-n1-surface-recessed px-2.5 py-1.5 text-xs text-n1-warning-text font-mono select-all focus:outline-none truncate rounded-xl border border-n1-warning-border"
                    />
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => setShowHostKey(prev => !prev)}
                      className="text-xs shrink-0"
                    >
                      {showHostKey ? 'Hide' : 'Reveal'}
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(creatorToken);
                          setCopiedKey(true);
                          setTimeout(() => setCopiedKey(false), 2000);
                        } catch {
                          setShowHostKey(true);
                        }
                      }}
                      className="text-xs font-bold shrink-0 cursor-pointer border-n1-warning-border text-n1-warning-text"
                    >
                      {copiedKey ? 'Copied' : 'Copy'}
                    </Button>
                  </div>
                </div>
              )}
            </div>
          ) : !isCreator && onClaimHost ? (
            <div className="p-3 rounded-2xl border border-n1-border bg-n1-surface-recessed space-y-2 text-left">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-n1-text-primary">
                  Recover host access
                </span>
              </div>
              <p className="text-[11px] text-n1-text-muted">
                Enter your private host key if you created this board on another device.
              </p>
              <form
                onSubmit={async e => {
                  e.preventDefault();
                  if (!claimKeyInput.trim()) return;
                  setIsClaiming(true);
                  setClaimMessage(null);
                  try {
                    const success = await onClaimHost(claimKeyInput.trim());
                    if (success) {
                      setClaimMessage({ text: 'Host access restored.', error: false });
                      setClaimKeyInput('');
                    } else {
                      setClaimMessage({ text: 'That host key did not match this board. Check it and try again.', error: true });
                    }
                  } catch {
                    setClaimMessage({ text: 'Could not check that host key. Please try again.', error: true });
                  } finally {
                    setIsClaiming(false);
                  }
                }}
                className="flex items-center gap-2 pt-1 flex-wrap"
              >
                <input
                  type="password"
                  placeholder="Enter host key"
                  value={claimKeyInput}
                  onChange={e => setClaimKeyInput(e.target.value)}
                  className="flex-1 min-w-[140px] bg-n1-surface px-2.5 py-1.5 text-xs text-n1-warning-text font-mono rounded-xl border border-n1-border placeholder-n1-text-muted focus:outline-none focus:border-n1-warning"
                />
                {claimKeyInput && (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setClaimKeyInput('');
                      setClaimMessage(null);
                    }}
                    className="text-xs shrink-0"
                  >
                    Cancel
                  </Button>
                )}
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  disabled={isClaiming || !claimKeyInput.trim()}
                  className="text-xs font-bold shrink-0 cursor-pointer"
                >
                  {isClaiming ? 'Checking...' : 'Recover'}
                </Button>
              </form>
              {claimMessage && (
                <div className={`text-[11px] font-semibold mt-1 ${claimMessage.error ? 'text-n1-error-text' : 'text-n1-success-text'}`}>
                  {claimMessage.text}
                </div>
              )}
            </div>
          ) : null}
        </div>

        {/* Kick Confirmation Dialog identifying target participant */}
        {targetToKick && (
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="kick-dialog-title"
            className="absolute inset-0 z-20 flex items-center justify-center p-4 bg-n1-backdrop backdrop-blur-md animate-in fade-in duration-150"
            onClick={e => {
              if (e.target === e.currentTarget) setTargetToKick(null);
            }}
          >
            <div className="w-full max-w-sm p-5 sm:p-6 rounded-panel border border-n1-error-border bg-n1-surface shadow-2xl space-y-4 animate-in zoom-in-95 duration-150 text-left">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-n1-error-soft border border-n1-error-border flex items-center justify-center text-n1-error-text text-xl shrink-0">
                  🚫
                </div>
                <div>
                  <h3 id="kick-dialog-title" className="text-sm font-bold text-n1-text-primary">
                    Remove {targetToKick.name} from this board?
                  </h3>
                  <p className="text-[11px] text-n1-text-muted">
                    They will be disconnected right away
                  </p>
                </div>
              </div>

              {/* Target Participant Identity */}
              <div className="p-3 rounded-2xl border border-n1-border bg-n1-surface-raised flex items-center gap-2.5">
                <div
                  style={{ backgroundColor: targetToKick.color || '#00f0ff' }}
                  className="w-9 h-9 rounded-full flex items-center justify-center text-xs font-bold text-[#0e111b] uppercase shrink-0 ring-1 ring-n1-border"
                >
                  {targetToKick.name.charAt(0)}
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-n1-text-primary truncate">{targetToKick.name}</div>
                  <div className="text-[10px] text-n1-text-muted">
                    {targetToKick.role === 'admin' ? 'Co-host' : 'Participant'}
                  </div>
                </div>
              </div>

              <p className="text-xs text-n1-text-secondary leading-relaxed">
                <strong>{targetToKick.name}</strong> will be disconnected from this board and cannot rejoin using the same invite while this board is open. Drawings already on the board stay intact.
              </p>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={isRemoving}
                  onClick={() => setTargetToKick(null)}
                  className="px-3.5 py-2 min-h-[40px] rounded-xl text-xs font-medium text-n1-text-secondary hover:text-n1-text-primary bg-n1-surface-raised hover:bg-n1-surface-overlay border border-n1-border transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isRemoving}
                  onClick={() => {
                    setIsRemoving(true);
                    try {
                      onKickUser(targetToKick.id);
                    } finally {
                      setIsRemoving(false);
                      setTargetToKick(null);
                    }
                  }}
                  className="px-4 py-2 min-h-[40px] rounded-xl text-xs font-bold text-n1-accent-fg bg-n1-error hover:bg-n1-error/90 shadow-md transition-all active:scale-95 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <span>{isRemoving ? 'Removing...' : 'Remove'}</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Footer info */}
        <div className="px-4 py-3 border-t border-n1-border-subtle bg-n1-surface-raised flex items-center justify-between text-xs text-n1-text-muted">
          <div className="flex items-center gap-1.5">
            <span
              className={`w-2 h-2 rounded-full ${
                connectionStatus === 'CONNECTED' ? 'bg-n1-success animate-pulse' : 'bg-n1-warning'
              }`}
            />
            <span>Connection: {connectionStatus}</span>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1 rounded-xl hover:bg-n1-surface-overlay text-n1-text-primary font-medium text-xs transition-colors cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
