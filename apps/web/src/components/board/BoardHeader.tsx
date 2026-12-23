'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { BoardTemplate, ConnectedBoardUser, BOARD_TEMPLATES } from '@n1/shared';
import { BoardConnectionStatus } from '../../lib/board-client';
import { Button } from '../ui/Button';
import { ParticipantsModal } from './ParticipantsModal';

export interface BoardHeaderProps {
  roomCode: string;
  roomTitle: string;
  template: BoardTemplate;
  expiresAt: string;
  isExpired: boolean;
  isConnected: boolean;
  connectionStatus?: BoardConnectionStatus;
  connectedUsers: ConnectedBoardUser[];
  currentUser: ConnectedBoardUser | null;
  isAdmin?: boolean;
  isCreator?: boolean;
  creatorToken?: string | null;
  presenterUserId?: string | null;
  isFollowingPresenter?: boolean;
  onToggleFollowPresenter?: () => void;
  onStartPresenting?: () => void;
  onStopPresenting?: () => void;
  onPromoteUser?: (userId: string) => void;
  onRevokeAdmin?: (userId: string) => void;
  onKickUser?: (userId: string) => void;
  onLowerHand?: (userId: string) => void;
  onLowerAllHands?: () => void;
  onClaimHost?: (token: string) => Promise<boolean>;
  onToggleChat?: () => void;
  unreadMessageCount?: number;
  handRaised?: boolean;
  onToggleRaiseHand?: () => void;
  allowParticipantEditing?: boolean;
  onToggleParticipantEditing?: (allowed: boolean) => void;
  recentActivity?: { action: string; details?: string; userName: string; timestamp: number } | null;
  onShare: () => void;
  onExportPng: () => void;
  onExportSvg: () => void;
  onExportJson: () => void;
  onSendPngToImageStudio?: () => void;
  onSendPngToPdfStudio?: () => void;
  onSharePngViaDrop?: () => void;
  onClear: () => void;
  onSelectTemplate: (t: BoardTemplate) => void;
}

export function BoardHeader({
  roomCode,
  roomTitle,
  template,
  expiresAt,
  isExpired,
  isConnected,
  connectionStatus = isConnected ? 'CONNECTED' : 'DISCONNECTED',
  connectedUsers,
  currentUser,
  isAdmin = false,
  isCreator = false,
  creatorToken = null,
  presenterUserId = null,
  isFollowingPresenter = true,
  onToggleFollowPresenter,
  onStartPresenting,
  onStopPresenting,
  onPromoteUser,
  onRevokeAdmin,
  onKickUser,
  onLowerHand,
  onLowerAllHands,
  onClaimHost,
  onToggleChat,
  unreadMessageCount = 0,
  handRaised = false,
  onToggleRaiseHand,
  allowParticipantEditing = true,
  onToggleParticipantEditing,
  recentActivity,
  onShare,
  onExportPng,
  onExportSvg,
  onExportJson,
  onSendPngToImageStudio,
  onSendPngToPdfStudio,
  onSharePngViaDrop,
  onClear,
  onSelectTemplate,
}: BoardHeaderProps) {
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedHostLink, setCopiedHostLink] = useState(false);
  const [showHostRecoveryLink, setShowHostRecoveryLink] = useState(false);
  const [participantsModalOpen, setParticipantsModalOpen] = useState(false);
  const canEdit = isAdmin || isCreator || allowParticipantEditing;
  const [templateMenuOpen, setTemplateMenuOpen] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [hostMenuOpen, setHostMenuOpen] = useState(false);
  const [claimHostModalOpen, setClaimHostModalOpen] = useState(false);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [claimKeyInput, setClaimKeyInput] = useState('');
  const [claimError, setClaimError] = useState<string | null>(null);
  const [isClaiming, setIsClaiming] = useState(false);
  const [timeRemaining, setTimeRemaining] = useState<string>('');

  const headerRef = useRef<HTMLElement | null>(null);

  // Close menus & dialogs on Escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setHostMenuOpen(false);
        setMoreMenuOpen(false);
        setExportMenuOpen(false);
        setTemplateMenuOpen(false);
        setClaimHostModalOpen(false);
        setConfirmClearOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Close menus when clicking outside
  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent | TouchEvent) => {
      if (headerRef.current && !headerRef.current.contains(e.target as Node)) {
        setHostMenuOpen(false);
        setMoreMenuOpen(false);
        setExportMenuOpen(false);
        setTemplateMenuOpen(false);
      }
    };
    document.addEventListener('pointerdown', handleOutsideClick);
    return () => document.removeEventListener('pointerdown', handleOutsideClick);
  }, []);

  // Live expiration countdown calculation
  useEffect(() => {
    if (!expiresAt || isExpired) {
      setTimeRemaining('Expired');
      return;
    }

    const updateCountdown = () => {
      const diff = new Date(expiresAt).getTime() - Date.now();
      if (diff <= 0) {
        setTimeRemaining('Expired');
        return;
      }

      const hours = Math.floor(diff / (1000 * 60 * 60));
      const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
      const seconds = Math.floor((diff % (1000 * 60)) / 1000);

      if (hours > 24) {
        const days = Math.floor(hours / 24);
        setTimeRemaining(`${days}d ${hours % 24}h`);
      } else if (hours > 0) {
        setTimeRemaining(`${hours}h ${minutes}m`);
      } else {
        setTimeRemaining(`${minutes}m ${seconds}s`);
      }
    };

    updateCountdown();
    const interval = setInterval(updateCountdown, 1000);
    return () => clearInterval(interval);
  }, [expiresAt, isExpired]);

  const copyCode = () => {
    navigator.clipboard.writeText(roomCode);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  const getStatusColor = () => {
    switch (connectionStatus) {
      case 'CONNECTED':
        return 'text-emerald-400 bg-emerald-400';
      case 'CONNECTING':
        return 'text-amber-400 bg-amber-400';
      case 'RECONNECTING':
        return 'text-rose-400 bg-rose-400';
      default:
        return 'text-zinc-400 bg-zinc-500';
    }
  };

  return (
    <>
      <header
        ref={headerRef}
        className="fixed top-0 left-0 right-0 z-[55] h-[calc(3.5rem+env(safe-area-inset-top,0px))] pt-[env(safe-area-inset-top,0px)] px-1.5 sm:px-4 border-b border-n1-border-subtle bg-n1-nav-bg backdrop-blur-xl flex items-center justify-between gap-1 sm:gap-2 select-none w-full max-w-full overflow-visible text-n1-text-primary"
      >
        {/* ── Left: Back Link, Room Code Badge, Role Pill, Title ── */}
        <div className="flex items-center gap-1 sm:gap-1.5 min-w-0 shrink">
          <Link
            href="/board"
            aria-label="Back to Study Board Hub"
            className="flex items-center justify-center gap-1 text-xs text-n1-text-muted hover:text-n1-board transition-colors shrink-0 p-1.5 min-w-[28px] sm:min-w-[36px] min-h-[38px] sm:min-h-[34px] rounded-xl hover:bg-n1-surface-raised active:scale-95"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
            </svg>
            <span className="hidden lg:inline font-medium">Hub</span>
          </Link>

          {/* Room Title (Desktop xl+) */}
          <span
            className="hidden xl:inline-block text-xs sm:text-sm font-bold text-n1-text-primary max-w-[140px] truncate"
            title={roomTitle}
          >
            {roomTitle}
          </span>

          {/* Room Code Badge with Copy */}
          <button
            type="button"
            onClick={copyCode}
            title="Click to copy Room Code"
            aria-label={`Room Code ${roomCode}. Click to copy.`}
            className="flex items-center gap-1 px-1.5 sm:px-2 py-1 rounded-lg font-mono text-[11px] sm:text-xs font-bold bg-n1-board-soft text-n1-board border border-n1-board-border hover:bg-n1-board/20 active:scale-95 transition-all shrink-0 min-h-[36px] sm:min-h-[34px] focus-ring"
          >
            <span>{roomCode}</span>
            {copiedCode ? (
              <span className="text-[10px] text-n1-success-text font-bold">✓</span>
            ) : (
              <svg className="w-3 h-3 opacity-70 hidden min-[360px]:block" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
              </svg>
            )}
          </button>

          {/* Role Badge (Mobile Host/Admin badge also toggles Host Controls) */}
          {isCreator ? (
            <button
              type="button"
              onClick={() => {
                setHostMenuOpen(prev => !prev);
                setMoreMenuOpen(false);
                setExportMenuOpen(false);
                setTemplateMenuOpen(false);
              }}
              aria-label="Host Controls"
              title="Classroom Host (Super Admin)"
              className="px-1.5 sm:px-2.5 py-0.5 rounded-full text-[10px] font-extrabold tracking-wide uppercase bg-n1-warning-soft text-n1-warning-text border border-n1-warning-border shadow-sm shrink-0 inline-flex items-center justify-center gap-1 min-h-[34px] sm:min-h-[26px] cursor-pointer"
            >
              <span>👑</span>
              <span className="hidden sm:inline">Host</span>
            </button>
          ) : isAdmin ? (
            <button
              type="button"
              onClick={() => {
                setHostMenuOpen(prev => !prev);
                setMoreMenuOpen(false);
                setExportMenuOpen(false);
                setTemplateMenuOpen(false);
              }}
              aria-label="Co-Host Controls"
              title="Classroom Admin (Co-Host)"
              className="px-1.5 sm:px-2 py-0.5 rounded-full text-[10px] font-bold tracking-wide uppercase bg-n1-board-soft text-n1-board border border-n1-board-border shrink-0 inline-flex items-center justify-center gap-1 min-h-[34px] sm:min-h-[26px] cursor-pointer"
            >
              <span>🛡️</span>
              <span className="hidden sm:inline">Admin</span>
            </button>
          ) : (
            <span
              title="Classroom Participant"
              className="px-1.5 sm:px-2 py-0.5 rounded-full text-[10px] font-semibold tracking-wide uppercase bg-n1-surface-raised text-n1-text-secondary border border-n1-border shrink-0 inline-flex items-center gap-1"
            >
              <span>👤</span>
              <span className="hidden sm:inline">User</span>
            </span>
          )}

          {/* Live Presenter Pill */}
          {presenterUserId && (
            <div className="hidden xl:flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-n1-accent-soft text-n1-accent-text border border-n1-accent-border shrink-0 animate-pulse">
              <span>📡 Live</span>
            </div>
          )}

          {/* Expiration Timer (Large screens) */}
          {timeRemaining && (
            <span
              className="hidden xl:inline-flex items-center gap-1 text-[10px] font-mono text-n1-text-muted bg-n1-surface-raised px-2 py-0.5 rounded border border-n1-border-subtle shrink-0"
              title="Time until room expires"
            >
              ⏳ {timeRemaining}
            </span>
          )}
        </div>

        {/* ── Right: Controls, Actions, Chat, Users, and Overflow Menu ── */}
        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          {/* Subtle Live Activity Banner (Desktop) */}
          {recentActivity && (
            <div className="hidden 2xl:flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-n1-board-soft border border-n1-board-border text-n1-board text-[11px] font-medium animate-fadeIn max-w-[240px] truncate shadow-sm">
              <span className="w-1.5 h-1.5 rounded-full bg-n1-board animate-pulse shrink-0" />
              <span className="truncate">
                <strong className="text-n1-text-primary">{recentActivity.userName}</strong>: {recentActivity.action}
              </span>
            </div>
          )}

          {/* ── 👑 Host Controls Dropdown (Host & Admins) ── */}
          {(isAdmin || isCreator) ? (
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setHostMenuOpen(prev => !prev);
                  setTemplateMenuOpen(false);
                  setExportMenuOpen(false);
                  setMoreMenuOpen(false);
                }}
                title="Host controls"
                className="hidden sm:flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-bold bg-n1-warning-soft text-n1-warning-text border border-n1-warning-border hover:bg-n1-warning/20 transition-all shadow-sm shrink-0 active:scale-95 cursor-pointer min-h-[38px]"
              >
                <span>👑</span>
                <span className="hidden sm:inline">Host</span>
                <svg
                  className={`w-3 h-3 ml-0.5 transition-transform duration-200 ${hostMenuOpen ? 'rotate-180' : ''}`}
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M19 9l-7 7-7-7" />
                </svg>
              </button>

              {hostMenuOpen && (
                <>
                  <div
                    className="fixed inset-0 z-[55] bg-n1-backdrop sm:hidden"
                    onClick={() => setHostMenuOpen(false)}
                  />
                  <div
                    role="menu"
                    aria-label="Host controls"
                    className="fixed top-[calc(3.5rem+env(safe-area-inset-top,0px)+6px)] right-2 left-2 sm:left-auto sm:right-3 max-h-[calc(100dvh-4.5rem-env(safe-area-inset-top,0px)-env(safe-area-inset-bottom,0px))] overflow-y-auto overscroll-contain p-2.5 rounded-2xl border border-n1-warning-border bg-n1-surface shadow-2xl w-auto sm:w-[300px] z-[60] space-y-2 animate-in fade-in zoom-in-95 duration-100 text-left"
                  >
                    <div className="px-2 py-1 border-b border-n1-border-subtle flex items-center justify-between sticky top-0 bg-n1-surface z-10">
                      <div>
                        <div className="text-[11px] font-bold uppercase tracking-wider text-n1-warning-text">
                          Host controls
                        </div>
                        <div className="text-[10px] text-n1-text-muted">Manage people and editing</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setHostMenuOpen(false)}
                        aria-label="Close host menu"
                        className="min-w-[36px] min-h-[36px] rounded-lg inline-flex items-center justify-center text-n1-text-muted hover:text-n1-text-primary hover:bg-n1-surface-raised"
                      >
                        ✕
                      </button>
                    </div>

                  <div className="space-y-1">
                    {/* Lock/Unlock Canvas Editing */}
                    {onToggleParticipantEditing && (
                      <button
                        type="button"
                        onClick={() => {
                          onToggleParticipantEditing(!allowParticipantEditing);
                        }}
                        className="w-full min-h-[44px] px-2.5 py-2 text-xs rounded-xl flex items-center justify-between transition-all bg-n1-surface-raised hover:bg-n1-surface-overlay text-n1-text-primary"
                      >
                        <div className="flex items-center gap-2">
                          <span>{allowParticipantEditing ? '🔓' : '🔒'}</span>
                          <div className="text-left">
                            <div className="font-semibold">Let participants draw and edit</div>
                            <div className="text-[10px] text-n1-text-muted">
                              {allowParticipantEditing ? 'Everyone can edit' : 'Only hosts can edit'}
                            </div>
                          </div>
                        </div>
                        <span className={`text-[10px] font-mono px-1.5 py-0.5 rounded font-bold shrink-0 ${allowParticipantEditing ? 'bg-n1-success-soft text-n1-success-text' : 'bg-n1-warning-soft text-n1-warning-text'}`}>
                          {allowParticipantEditing ? 'On' : 'Locked'}
                        </span>
                      </button>
                    )}

                    {/* Follow my view Toggle */}
                    <button
                      type="button"
                      onClick={() => {
                        setHostMenuOpen(false);
                        if (presenterUserId === currentUser?.id) {
                          onStopPresenting?.();
                        } else {
                          onStartPresenting?.();
                        }
                      }}
                      className="w-full min-h-[44px] px-2.5 py-2 text-xs rounded-xl flex items-center justify-between transition-all bg-n1-surface-raised hover:bg-n1-surface-overlay text-n1-text-primary"
                    >
                      <div className="flex items-center gap-2">
                        <span>📡</span>
                        <div className="text-left">
                          <div className="font-semibold">{presenterUserId === currentUser?.id ? 'Stop following my view' : 'Follow my view'}</div>
                          <div className="text-[10px] text-n1-text-muted">Everyone sees the area of the board you&apos;re looking at</div>
                        </div>
                      </div>
                      {presenterUserId === currentUser?.id && (
                        <span className="text-[9px] bg-n1-accent-soft text-n1-accent-text px-1.5 py-0.5 rounded font-bold animate-pulse shrink-0">
                          LIVE
                        </span>
                      )}
                    </button>

                    {/* Manage People */}
                    <button
                      type="button"
                      onClick={() => {
                        setHostMenuOpen(false);
                        setParticipantsModalOpen(true);
                      }}
                      className="w-full min-h-[44px] px-2.5 py-2 text-xs rounded-xl flex items-center justify-between transition-all bg-n1-surface-raised hover:bg-n1-surface-overlay text-n1-text-primary"
                    >
                      <div className="flex items-center gap-2">
                        <span>👥</span>
                        <div className="text-left">
                          <div className="font-semibold">Manage people</div>
                          <div className="text-[10px] text-n1-text-muted">Promote co-hosts or remove someone</div>
                        </div>
                      </div>
                      <span className="text-[10px] font-mono bg-n1-board-soft text-n1-board px-2 py-0.5 rounded font-bold shrink-0">
                        {connectedUsers.length}
                      </span>
                    </button>

                    {/* Lower All Hands */}
                    {onLowerAllHands && (
                      <button
                        type="button"
                        onClick={() => {
                          onLowerAllHands();
                          setHostMenuOpen(false);
                        }}
                        className="w-full min-h-[44px] px-2.5 py-2 text-xs rounded-xl flex items-center justify-between transition-all bg-n1-surface-raised hover:bg-n1-surface-overlay text-n1-text-primary"
                      >
                        <div className="flex items-center gap-2">
                          <span>✋</span>
                          <div className="text-left">
                            <div className="font-semibold">Lower all hands</div>
                            <div className="text-[10px] text-n1-text-muted">Clear raised hand alerts</div>
                          </div>
                        </div>
                      </button>
                    )}

                    {/* Recover host access (private) */}
                    {creatorToken && (
                      <div className="rounded-xl border border-n1-warning-border bg-n1-warning-soft overflow-hidden">
                        <button
                          type="button"
                          onClick={() => setShowHostRecoveryLink(prev => !prev)}
                          aria-expanded={showHostRecoveryLink}
                          className="w-full min-h-[44px] px-2.5 py-2 text-xs flex items-center justify-between text-n1-warning-text font-semibold"
                        >
                          <span className="flex items-center gap-2">
                            <span>🔑</span>
                            <span>Recover host access</span>
                          </span>
                          <span className="text-[10px] font-mono">{showHostRecoveryLink ? 'Hide' : 'Show'}</span>
                        </button>
                        {showHostRecoveryLink && (
                          <div className="px-2.5 pb-2.5 space-y-1.5">
                            <p className="text-[10px] text-n1-text-secondary">
                              Anyone with this link can control the board. Keep it private.
                            </p>
                            <button
                              type="button"
                              onClick={async () => {
                                const url = typeof window !== 'undefined' ? `${window.location.origin}/board/${roomCode}?host=${creatorToken}` : '';
                                if (url) {
                                  try {
                                    await navigator.clipboard.writeText(url);
                                    setCopiedHostLink(true);
                                    setTimeout(() => setCopiedHostLink(false), 2000);
                                  } catch {
                                    // ignore clipboard errors
                                  }
                                }
                              }}
                              className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg bg-n1-surface border border-n1-warning-border text-xs font-bold text-n1-warning-text"
                            >
                              {copiedHostLink ? 'Copied private link' : 'Copy private host link'}
                            </button>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Clear Entire Board (destructive, placed last) */}
                    <button
                      type="button"
                      onClick={() => {
                        setHostMenuOpen(false);
                        setConfirmClearOpen(true);
                      }}
                      className="w-full min-h-[44px] px-2.5 py-2 text-xs rounded-xl flex items-center justify-between transition-all bg-n1-error-soft hover:bg-n1-error/20 text-n1-error-text"
                    >
                      <div className="flex items-center gap-2">
                        <span>🗑️</span>
                        <div className="text-left">
                          <div className="font-semibold text-n1-error-text">Clear board for everyone</div>
                          <div className="text-[10px] text-n1-error-text/80">Erase all drawings and notes</div>
                        </div>
                      </div>
                    </button>
                  </div>
                </div>
              </>
            )}
            </div>
          ) : onClaimHost ? (
            <button
              type="button"
              onClick={() => setClaimHostModalOpen(true)}
              title="Are you the Host? Enter Host Key"
              className="hidden sm:flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-semibold bg-n1-surface-raised hover:bg-n1-surface-overlay text-n1-text-secondary hover:text-n1-text-primary border border-n1-border transition-all shrink-0 cursor-pointer min-h-[34px]"
            >
              <span>🔑</span>
              <span>Claim Host</span>
            </button>
          ) : null}

          {/* Participants Button (Primary action on all viewports) */}
          <button
            type="button"
            onClick={() => {
              setParticipantsModalOpen(true);
              setMoreMenuOpen(false);
              setHostMenuOpen(false);
            }}
            title="People"
            aria-label={`People: ${connectedUsers.length} connected`}
            className="flex items-center gap-1 sm:gap-1.5 px-2 sm:px-2.5 py-1 rounded-xl text-xs font-semibold bg-n1-board-soft text-n1-board border border-n1-board-border hover:bg-n1-board/20 active:scale-95 transition-all shrink-0 min-h-[40px] sm:min-h-[38px]"
          >
            <span>👥</span>
            <span className="hidden lg:inline">People</span>
            <span className="px-1.5 py-0.2 rounded-full text-[10px] font-mono bg-n1-accent text-n1-accent-fg font-bold">
              {connectedUsers.length}
            </span>
          </button>

          {/* Live Classroom Chat Button */}
          {onToggleChat && (
            <button
              type="button"
              onClick={() => {
                onToggleChat();
                setMoreMenuOpen(false);
                setHostMenuOpen(false);
              }}
              title="Open Classroom Chat &amp; Q&amp;A"
              aria-label="Classroom Chat"
              className="flex items-center gap-1 sm:gap-1.5 px-1.5 sm:px-2.5 py-1 rounded-xl text-xs font-semibold bg-n1-surface-raised hover:bg-n1-surface-overlay text-n1-text-primary border border-n1-border active:scale-95 transition-all shrink-0 relative min-h-[38px] sm:min-h-[34px]"
            >
              <span>💬</span>
              <span className="hidden lg:inline">Chat</span>
              {(unreadMessageCount || 0) > 0 && (
                <span className="px-1.5 py-0.2 rounded-full text-[10px] font-mono bg-n1-error text-n1-accent-fg font-bold animate-pulse shadow-sm">
                  {unreadMessageCount}
                </span>
              )}
            </button>
          )}

          {/* Desktop Raise Hand Button */}
          {onToggleRaiseHand && (
            <button
              type="button"
              onClick={onToggleRaiseHand}
              title={handRaised ? 'Lower your hand' : 'Raise hand to ask question'}
              aria-label={handRaised ? 'Lower Hand' : 'Raise Hand'}
              className={`hidden lg:flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-semibold border transition-all shrink-0 min-h-[34px] ${
                handRaised
                  ? 'bg-n1-warning-soft text-n1-warning-text border-n1-warning-border shadow-sm animate-pulse'
                  : 'bg-n1-surface-raised hover:bg-n1-surface-overlay text-n1-text-secondary border-n1-border'
              }`}
            >
              <span>✋</span>
              <span>{handRaised ? 'Raised' : 'Hand'}</span>
            </button>
          )}

          {/* Desktop Connection Status Indicator */}
          <div
            role="status"
            aria-label={`Connection status: ${connectionStatus}`}
            className="hidden xl:flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold tracking-wider uppercase border border-n1-border-subtle bg-n1-surface shrink-0"
          >
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                connectionStatus === 'CONNECTED'
                  ? 'bg-n1-success animate-pulse'
                  : connectionStatus === 'CONNECTING'
                  ? 'bg-n1-warning animate-pulse'
                  : connectionStatus === 'RECONNECTING'
                  ? 'bg-n1-error animate-pulse'
                  : 'bg-n1-text-muted'
              }`}
            />
            <span className={getStatusColor().split(' ')[0]}>
              {connectionStatus}
            </span>
          </div>

          {/* Desktop Connected Online Peer Avatars */}
          <div className="hidden xl:flex items-center -space-x-1.5 pr-1">
            {connectedUsers.slice(0, 4).map(u => (
              <div
                key={u.id}
                title={`${u.name} (${u.isOwner ? '👑 Creator' : u.role === 'admin' ? '🛡️ Admin' : 'Participant'})${
                  u.id === currentUser?.id ? ' - You' : ''
                }`}
                style={{ backgroundColor: u.color }}
                className={`w-6 h-6 rounded-full border-2 flex items-center justify-center text-[10px] font-bold text-[#0e111b] uppercase shadow-sm relative ${
                  u.isOwner
                    ? 'border-n1-accent ring-1 ring-n1-accent/50'
                    : u.role === 'admin'
                    ? 'border-n1-board ring-1 ring-n1-board/50'
                    : 'border-n1-surface'
                }`}
              >
                {u.name.charAt(0)}
                {u.isOwner ? (
                  <span className="absolute -top-1.5 -right-1 text-[8px] leading-none">👑</span>
                ) : u.role === 'admin' ? (
                  <span className="absolute -top-1.5 -right-1 text-[8px] leading-none">🛡️</span>
                ) : null}
              </div>
            ))}
            {connectedUsers.length > 4 && (
              <div className="w-6 h-6 rounded-full border-2 border-n1-surface bg-n1-surface-raised text-[9px] font-mono text-n1-text-primary flex items-center justify-center">
                +{connectedUsers.length - 4}
              </div>
            )}
          </div>

          {/* Template Switcher (Desktop lg+, hidden when view-only) */}
          {canEdit && (
            <div className="relative hidden lg:block">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setTemplateMenuOpen(!templateMenuOpen);
                  setExportMenuOpen(false);
                  setHostMenuOpen(false);
                }}
                className="text-xs min-h-[38px]"
              >
                <span>Template</span>
                <svg className="w-3 h-3 ml-1" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                </svg>
              </Button>

              {templateMenuOpen && (
                <div className="absolute top-full right-0 mt-2 p-1.5 rounded-xl border border-n1-border bg-n1-surface shadow-2xl min-w-[200px] z-[60] space-y-1 animate-in fade-in zoom-in-95 duration-100 text-left">
                  <div className="px-2 py-1 text-[10px] font-mono uppercase tracking-wider text-n1-text-muted">
                    Templates
                  </div>
                  {BOARD_TEMPLATES.map(t => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        onSelectTemplate(t.id);
                        setTemplateMenuOpen(false);
                      }}
                      className={`w-full px-2.5 py-1.5 rounded-lg text-xs text-left transition-colors flex items-center justify-between ${
                        template === t.id
                          ? 'bg-n1-board-soft text-n1-board font-bold'
                          : 'text-n1-text-secondary hover:bg-n1-surface-raised hover:text-n1-text-primary'
                      }`}
                    >
                      <span>{t.name}</span>
                      {template === t.id && <span className="text-n1-board">✓</span>}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Export Dropdown (Desktop lg+) */}
          <div className="relative hidden lg:block">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setExportMenuOpen(!exportMenuOpen);
                setTemplateMenuOpen(false);
                setMoreMenuOpen(false);
                setHostMenuOpen(false);
              }}
              className="text-xs px-2.5 min-h-[34px]"
              aria-label="Export Board"
            >
              <svg className="w-3.5 h-3.5 mr-1 text-n1-board" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
              </svg>
              <span>Export</span>
              <svg className="w-2.5 h-2.5 ml-1" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
              </svg>
            </Button>

            {exportMenuOpen && (
              <div className="absolute top-full right-0 mt-2 p-1.5 rounded-xl border border-n1-border bg-n1-surface shadow-2xl min-w-[170px] z-50 space-y-1 animate-in fade-in zoom-in-95 duration-100 text-left">
                <button
                  type="button"
                  onClick={() => {
                    onExportPng();
                    setExportMenuOpen(false);
                  }}
                  className="w-full px-3 py-2 text-left text-xs rounded-lg text-n1-text-secondary hover:bg-n1-surface-raised hover:text-n1-text-primary flex items-center justify-between"
                >
                  <span>Export as PNG</span>
                  <span className="text-[10px] font-mono text-n1-board">.png</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onExportSvg();
                    setExportMenuOpen(false);
                  }}
                  className="w-full px-3 py-2 text-left text-xs rounded-lg text-n1-text-secondary hover:bg-n1-surface-raised hover:text-n1-text-primary flex items-center justify-between"
                >
                  <span>Export as SVG</span>
                  <span className="text-[10px] font-mono text-n1-board">.svg</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onExportJson();
                    setExportMenuOpen(false);
                  }}
                  className="w-full px-3 py-2 text-left text-xs rounded-lg text-n1-text-secondary hover:bg-n1-surface-raised hover:text-n1-text-primary flex items-center justify-between"
                >
                  <span>Export as JSON</span>
                  <span className="text-[10px] font-mono text-n1-board">.json</span>
                </button>
                {onSendPngToImageStudio && (
                  <button
                    type="button"
                    onClick={() => {
                      onSendPngToImageStudio();
                      setExportMenuOpen(false);
                    }}
                    className="w-full px-3 py-2 text-left text-xs rounded-lg text-n1-text-secondary hover:bg-n1-surface-raised hover:text-n1-text-primary flex items-center justify-between border-t border-n1-border-subtle pt-2 mt-1"
                  >
                    <span>Send PNG → Image Studio</span>
                  </button>
                )}
                {onSendPngToPdfStudio && (
                  <button
                    type="button"
                    onClick={() => {
                      onSendPngToPdfStudio();
                      setExportMenuOpen(false);
                    }}
                    className="w-full px-3 py-2 text-left text-xs rounded-lg text-n1-text-secondary hover:bg-n1-surface-raised hover:text-n1-text-primary flex items-center justify-between"
                  >
                    <span>Send PNG → PDF Studio</span>
                  </button>
                )}
                {onSharePngViaDrop && (
                  <button
                    type="button"
                    onClick={() => {
                      onSharePngViaDrop();
                      setExportMenuOpen(false);
                    }}
                    className="w-full px-3 py-2 text-left text-xs rounded-lg text-n1-drop hover:bg-n1-surface-raised flex items-center justify-between"
                  >
                    <span>Share PNG via Drop</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Clear Canvas Button (Desktop xl+, hidden when view-only) */}
          {canEdit && (
            <button
              type="button"
              onClick={() => setConfirmClearOpen(true)}
              title="Clear board for everyone"
              aria-label="Clear board for everyone"
              className="hidden xl:inline-flex p-2 min-w-[38px] min-h-[38px] items-center justify-center rounded-xl text-n1-text-muted hover:text-n1-error-text hover:bg-n1-error-soft transition-colors focus-ring shrink-0"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
              </svg>
            </button>
          )}

          {/* Universal Share Button (Always directly visible & reachable across all viewports 320px-3840px) */}
          <Button
            variant="primary"
            size="sm"
            onClick={onShare}
            className="inline-flex items-center justify-center gap-1 font-bold text-[11px] sm:text-xs px-2 sm:px-3 shrink-0 min-h-[38px] sm:min-h-[34px]"
          >
            <svg className="w-3.5 h-3.5 hidden min-[360px]:inline shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8.684 13.342C8.886 12.938 9 12.482 9 12c0-.482-.114-.938-.316-1.342m0 2.684a3 3 0 110-2.684m0 2.684l6.632 3.316m-6.632-6l6.632-3.316m0 0a3 3 0 105.367-2.684 3 3 0 00-5.367 2.684zm0 9.316a3 3 0 105.368 2.684 3 3 0 00-5.368-2.684z" />
            </svg>
            <span>Share</span>
          </Button>

          {/* ── Compact Overflow Menu Button (Phone & Tablet < lg) ── */}
          <div className="relative lg:hidden">
            <button
              type="button"
              onClick={() => {
                setMoreMenuOpen(!moreMenuOpen);
                setExportMenuOpen(false);
                setTemplateMenuOpen(false);
                setHostMenuOpen(false);
              }}
              aria-label="More actions & options"
              title="More actions"
              className={`p-2 rounded-xl border transition-all flex items-center justify-center min-w-[36px] min-h-[36px] active:scale-95 ${
                moreMenuOpen
                  ? 'bg-n1-board-soft text-n1-board border-n1-board-border shadow-sm'
                  : 'bg-n1-surface-raised hover:bg-n1-surface-overlay text-n1-text-secondary border-n1-border'
              }`}
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M12 5v.01M12 12v.01M12 19v.01M12 6a1 1 0 110-2 1 1 0 010 2zm0 7a1 1 0 110-2 1 1 0 010 2zm0 7a1 1 0 110-2 1 1 0 010 2z" />
              </svg>
            </button>

            {moreMenuOpen && (
              <>
                <div
                  className="fixed inset-0 z-[55] bg-n1-backdrop sm:hidden"
                  onClick={() => setMoreMenuOpen(false)}
                />
                <div className="fixed top-[calc(3.5rem+env(safe-area-inset-top,0px)+6px)] right-2 left-2 sm:left-auto sm:right-3 p-2.5 rounded-2xl border border-n1-border bg-n1-surface/98 backdrop-blur-xl shadow-2xl w-auto sm:w-[280px] z-[60] space-y-2 animate-in fade-in zoom-in-95 duration-100 text-left max-h-[calc(100dvh-4.5rem-env(safe-area-inset-top,0px)-env(safe-area-inset-bottom,0px))] overflow-y-auto overscroll-contain">
                <div className="px-1.5 py-1 border-b border-n1-border-subtle flex items-center justify-between sticky top-0 bg-n1-surface z-10">
                  <span className="text-[10px] font-mono uppercase tracking-wider text-n1-board font-bold">
                    Board actions
                  </span>
                  <div className="flex items-center gap-2">
                    {timeRemaining && (
                      <span className="text-[10px] font-mono text-n1-text-muted">
                        ⏳ {timeRemaining}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => setMoreMenuOpen(false)}
                      aria-label="Close board actions menu"
                      className="min-w-[34px] min-h-[34px] rounded-lg inline-flex items-center justify-center text-n1-text-muted hover:text-n1-text-primary hover:bg-n1-surface-raised"
                    >
                      ✕
                    </button>
                  </div>
                </div>

                <div className="space-y-1">
                  {/* Share Room Button */}
                  <button
                    type="button"
                    onClick={() => {
                      setMoreMenuOpen(false);
                      onShare();
                    }}
                    className="w-full px-3 py-2 text-xs font-semibold rounded-xl bg-n1-board-soft text-n1-board border border-n1-board-border flex items-center justify-between transition-colors active:scale-98"
                  >
                    <span className="flex items-center gap-2">
                      <span>🔗</span>
                      <span>Share Room &amp; QR</span>
                    </span>
                    <span className="text-[10px] font-mono font-bold">{roomCode}</span>
                  </button>

                  {/* Raise / Lower Hand Toggle */}
                  {onToggleRaiseHand && (
                    <button
                      type="button"
                      onClick={() => {
                        onToggleRaiseHand();
                        setMoreMenuOpen(false);
                      }}
                      className={`w-full px-3 py-2 text-xs rounded-xl flex items-center justify-between transition-colors ${
                        handRaised
                          ? 'bg-n1-warning-soft text-n1-warning-text border border-n1-warning-border font-bold'
                          : 'bg-n1-surface-raised hover:bg-n1-surface-overlay text-n1-text-primary'
                      }`}
                    >
                      <span className="flex items-center gap-2">
                        <span>✋</span>
                        <span>{handRaised ? 'Lower Hand' : 'Raise Hand'}</span>
                      </span>
                      {handRaised && <span className="text-[10px] text-n1-warning-text font-mono">Active</span>}
                    </button>
                  )}

                  {/* Export Sub-actions */}
                  <div className="p-1.5 rounded-xl bg-n1-surface-recessed border border-n1-border-subtle space-y-1">
                    <div className="text-[9px] font-mono uppercase tracking-wider text-n1-text-muted px-1.5">
                      Export Canvas
                    </div>
                    <div className="grid grid-cols-3 gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setMoreMenuOpen(false);
                          onExportPng();
                        }}
                        className="py-1 px-1.5 text-center text-[11px] font-mono font-semibold rounded-lg bg-n1-surface hover:bg-n1-surface-raised text-n1-board transition-colors"
                      >
                        .PNG
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setMoreMenuOpen(false);
                          onExportSvg();
                        }}
                        className="py-1 px-1.5 text-center text-[11px] font-mono font-semibold rounded-lg bg-n1-surface hover:bg-n1-surface-raised text-n1-board transition-colors"
                      >
                        .SVG
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setMoreMenuOpen(false);
                          onExportJson();
                        }}
                        className="py-1 px-1.5 text-center text-[11px] font-mono font-semibold rounded-lg bg-n1-surface hover:bg-n1-surface-raised text-n1-board transition-colors"
                      >
                        .JSON
                      </button>
                    </div>
                  </div>

                  {/* Template Picker Toggle (hidden when view-only) */}
                  {canEdit && (
                    <div className="p-1.5 rounded-xl bg-n1-surface-recessed border border-n1-border-subtle space-y-1">
                      <div className="text-[9px] font-mono uppercase tracking-wider text-n1-text-muted px-1.5">
                        Templates
                      </div>
                      <div className="grid grid-cols-2 gap-1">
                        {BOARD_TEMPLATES.map(t => (
                          <button
                            key={t.id}
                            type="button"
                            onClick={() => {
                              onSelectTemplate(t.id);
                              setMoreMenuOpen(false);
                            }}
                            className={`px-2 py-1.5 min-h-[36px] text-[11px] rounded-lg text-left truncate transition-colors ${
                              template === t.id
                                ? 'bg-n1-board-soft text-n1-board font-bold border border-n1-board-border'
                                : 'bg-n1-surface text-n1-text-secondary hover:text-n1-text-primary'
                            }`}
                          >
                            {t.name}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Follow View Toggle (if presenter is active) */}
                  {presenterUserId && (
                    <button
                      type="button"
                      onClick={() => {
                        onToggleFollowPresenter?.();
                        setMoreMenuOpen(false);
                      }}
                      className="w-full px-3 py-2 text-xs rounded-xl bg-n1-accent-soft text-n1-accent-text border border-n1-accent-border flex items-center justify-between"
                    >
                      <span className="flex items-center gap-2">
                        <span>📡</span>
                        <span>{isFollowingPresenter ? 'Unfollow Presenter' : 'Follow Presenter View'}</span>
                      </span>
                      <span className="text-[9px] bg-n1-accent text-n1-accent-fg px-1.5 rounded font-bold">
                        {isFollowingPresenter ? 'ON' : 'OFF'}
                      </span>
                    </button>
                  )}

                  {/* Claim Host (for participants) */}
                  {!isCreator && !isAdmin && onClaimHost && (
                    <button
                      type="button"
                      onClick={() => {
                        setMoreMenuOpen(false);
                        setClaimHostModalOpen(true);
                      }}
                      className="w-full px-3 py-2 text-xs rounded-xl bg-n1-warning-soft text-n1-warning-text border border-n1-warning-border flex items-center gap-2 hover:bg-n1-warning/20 transition-colors"
                    >
                      <span>🔑</span>
                      <span>Claim Host Authority</span>
                    </button>
                  )}

                  {/* Clear Canvas (hidden when view-only) */}
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => {
                        setMoreMenuOpen(false);
                        setConfirmClearOpen(true);
                      }}
                      className="w-full min-h-[44px] px-3 py-2 text-xs rounded-xl bg-n1-error-soft hover:bg-n1-error/20 text-n1-error-text flex items-center justify-between transition-colors"
                    >
                      <span className="flex items-center gap-2">
                        <span>🗑️</span>
                        <span>Clear board for everyone</span>
                      </span>
                    </button>
                  )}
                </div>
              </div>
            </>
          )}
          </div>
        </div>
      </header>

      {/* Participants & Permissions Modal */}
      <ParticipantsModal
        isOpen={participantsModalOpen}
        onClose={() => setParticipantsModalOpen(false)}
        roomCode={roomCode}
        roomTitle={roomTitle}
        connectionStatus={connectionStatus}
        connectedUsers={connectedUsers}
        currentUser={currentUser}
        isAdmin={isAdmin}
        isCreator={isCreator}
        creatorToken={creatorToken}
        presenterUserId={presenterUserId}
        isFollowingPresenter={isFollowingPresenter}
        onToggleFollowPresenter={onToggleFollowPresenter || (() => {})}
        onStartPresenting={onStartPresenting || (() => {})}
        onStopPresenting={onStopPresenting || (() => {})}
        onPromoteUser={onPromoteUser || (() => {})}
        onRevokeAdmin={onRevokeAdmin || (() => {})}
        onKickUser={onKickUser || (() => {})}
        onLowerHand={onLowerHand}
        onLowerAllHands={onLowerAllHands}
        allowParticipantEditing={allowParticipantEditing}
        onToggleParticipantEditing={onToggleParticipantEditing}
        onClaimHost={onClaimHost}
      />

      {/* Claim Host Modal */}
      {claimHostModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-n1-backdrop backdrop-blur-md animate-in fade-in duration-150"
          onClick={e => {
            if (e.target === e.currentTarget) setClaimHostModalOpen(false);
          }}
        >
          <div className="w-full max-w-sm p-5 sm:p-6 rounded-panel border border-n1-warning-border bg-n1-surface shadow-2xl space-y-4 animate-in zoom-in-95 duration-150 text-left text-n1-text-primary">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-n1-warning-soft border border-n1-warning-border flex items-center justify-center text-xl shrink-0">
                👑
              </div>
              <div>
                <h3 className="text-sm font-bold text-n1-text-primary">Claim Host Authority</h3>
                <p className="text-[11px] text-n1-text-muted">
                  Enter the room&apos;s Host Key to unlock Super Admin control
                </p>
              </div>
            </div>

            <form
              onSubmit={async e => {
                e.preventDefault();
                if (!claimKeyInput.trim()) return;
                setIsClaiming(true);
                setClaimError(null);
                try {
                  const success = await onClaimHost?.(claimKeyInput.trim());
                  if (success) {
                    setClaimHostModalOpen(false);
                    setClaimKeyInput('');
                  } else {
                    setClaimError('Invalid Host Key. Please verify and try again.');
                  }
                } catch {
                  setClaimError('Failed to verify Host Key.');
                } finally {
                  setIsClaiming(false);
                }
              }}
              className="space-y-3"
            >
              <div>
                <label className="text-[11px] font-semibold text-n1-text-secondary block mb-1">
                  Host Secret Key
                </label>
                <input
                  type="text"
                  placeholder="e.g. cr_..."
                  value={claimKeyInput}
                  onChange={e => setClaimKeyInput(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-n1-warning-border bg-n1-surface-recessed text-xs font-mono text-n1-warning-text placeholder-n1-text-muted focus:outline-none focus:border-n1-warning"
                />
              </div>

              {claimError && (
                <div className="p-2 rounded-lg bg-n1-error-soft border border-n1-error-border text-xs text-n1-error-text">
                  {claimError}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setClaimHostModalOpen(false)}
                  className="px-3 py-1.5 rounded-xl text-xs font-medium text-n1-text-secondary hover:text-n1-text-primary bg-n1-surface-raised hover:bg-n1-surface-overlay transition-colors"
                >
                  Cancel
                </button>
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  disabled={isClaiming || !claimKeyInput.trim()}
                  className="text-xs font-bold cursor-pointer"
                >
                  {isClaiming ? 'Verifying...' : 'Claim Control →'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Non-Blocking Confirm Clear Canvas Modal */}
      {confirmClearOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Clear Study Board Confirmation"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-n1-backdrop backdrop-blur-md animate-in fade-in duration-150"
          onClick={e => {
            if (e.target === e.currentTarget) setConfirmClearOpen(false);
          }}
        >
          <div className="w-full max-w-sm p-5 sm:p-6 rounded-panel border border-n1-error-border bg-n1-surface shadow-2xl space-y-4 text-left text-n1-text-primary">
            <div className="space-y-1.5">
              <h3 className="text-base font-bold text-n1-text-primary">Clear Study Board?</h3>
              <p className="text-xs text-n1-text-secondary leading-relaxed">
                All drawings, shapes, notes, and text on this board will be erased for every collaborator in the session.
              </p>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmClearOpen(false)}
                className="px-3.5 py-2 rounded-xl text-xs font-medium text-n1-text-secondary hover:text-n1-text-primary bg-n1-surface-raised hover:bg-n1-surface-overlay transition-colors min-h-[38px]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmClearOpen(false);
                  onClear();
                }}
                className="px-4 py-2 rounded-xl text-xs font-bold text-n1-accent-fg bg-n1-error hover:bg-n1-error/90 transition-colors min-h-[38px]"
              >
                Clear Entire Board
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
