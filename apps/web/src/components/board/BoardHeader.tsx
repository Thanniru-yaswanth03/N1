'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { BoardIcons, N1BoardLogoMark } from './BoardIcons';
import { BoardSidePane } from './BoardSidePanel';
import { useTheme } from '../theme-provider';

export interface BoardHeaderProps {
  roomCode: string;
  roomTitle: string;
  expiresAt: string;
  isExpired: boolean;
  connectedCount: number;
  activePane: BoardSidePane | null;
  onTogglePane: (pane: BoardSidePane) => void;
  canEdit: boolean;
  isAdmin: boolean;
  unreadMessageCount: number;
  handRaised: boolean;
  onToggleRaiseHand: () => void;
  voiceCount?: number;
  voiceMax?: number;
  voiceJoined?: boolean;
  voiceMuted?: boolean;
  voiceListenOnly?: boolean;
  onExportPng: () => void;
  onExportSvg: () => void;
  onExportJson: () => void;
  onSendPngToImageStudio?: () => void;
  onSendPngToPdfStudio?: () => void;
  onSharePngViaDrop?: () => void;
  onClear: () => void;
}

export function BoardHeader({
  roomCode,
  roomTitle,
  expiresAt,
  isExpired,
  connectedCount,
  activePane,
  onTogglePane,
  canEdit,
  unreadMessageCount,
  handRaised,
  onToggleRaiseHand,
  voiceCount = 0,
  voiceMax = 5,
  voiceJoined = false,
  voiceMuted = true,
  voiceListenOnly = false,
  onExportPng,
  onExportSvg,
  onExportJson,
  onSendPngToImageStudio,
  onSendPngToPdfStudio,
  onSharePngViaDrop,
  onClear,
}: BoardHeaderProps) {
  const { theme, toggleTheme } = useTheme();
  const [sessionMenuOpen, setSessionMenuOpen] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [timeRemaining, setTimeRemaining] = useState('');
  const headerRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSessionMenuOpen(false);
        setExportMenuOpen(false);
        setConfirmClearOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    const onOutside = (e: MouseEvent | TouchEvent) => {
      if (headerRef.current && !headerRef.current.contains(e.target as Node)) {
        setSessionMenuOpen(false);
        setExportMenuOpen(false);
      }
    };
    document.addEventListener('pointerdown', onOutside);
    return () => document.removeEventListener('pointerdown', onOutside);
  }, []);

  useEffect(() => {
    if (!expiresAt || isExpired) {
      setTimeRemaining('Expired');
      return;
    }
    const update = () => {
      const diff = new Date(expiresAt).getTime() - Date.now();
      if (diff <= 0) {
        setTimeRemaining('Expired');
        return;
      }
      const hours = Math.floor(diff / 3_600_000);
      const mins = Math.floor((diff % 3_600_000) / 60_000);
      setTimeRemaining(hours > 0 ? `${hours}h ${mins}m` : `${mins}m`);
    };
    update();
    const id = setInterval(update, 30_000);
    return () => clearInterval(id);
  }, [expiresAt, isExpired]);

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(roomCode);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <>
      <header
        ref={headerRef}
        className="n1-board-header relative z-[55] flex flex-none items-center justify-between gap-2 select-none"
      >
        {/* Left: N1 silver+orange mark, divider, session menu */}
        <div className="flex items-center flex-1 min-w-0">
          <Link
            href="/"
            title="N1 home"
            aria-label="N1 home"
            className="inline-flex items-center shrink-0 rounded-lg focus-visible:outline-2 focus-visible:outline-[#ff8048]"
          >
            <N1BoardLogoMark />
          </Link>

          <span
            className="hidden min-[601px]:block w-px h-[21px] ml-4 mr-2.5 shrink-0"
            style={{ backgroundColor: 'var(--n1b-line)' }}
          />

          <div className="relative min-w-0 flex-1 sm:flex-initial">
            <button
              type="button"
              id="board-session-menu-btn"
              aria-label="Board menu"
              aria-expanded={sessionMenuOpen}
              aria-controls="board-session-menu"
              onClick={() => {
                setSessionMenuOpen(prev => !prev);
                setExportMenuOpen(false);
              }}
              className="n1-board-btn px-2 max-w-full sm:max-w-[260px] min-w-0 text-[15px] sm:text-[16px] font-semibold tracking-[-0.03em] overflow-hidden"
              style={{ color: 'var(--n1b-ink)' }}
            >
              <span className="truncate min-w-0">{roomTitle || 'Study session'}</span>
              <span className="shrink-0" style={{ color: 'var(--n1b-dim)' }}>
                <BoardIcons.ChevronDown size={15} />
              </span>
            </button>

            {sessionMenuOpen && (
              <nav
                id="board-session-menu"
                aria-label="Session options"
                className="absolute left-0 top-[calc(100%+6px)] w-[243px] max-w-[calc(100vw-20px)] max-h-[calc(100dvh-76px)] overflow-auto rounded-xl p-1.5 z-[60] shadow-2xl"
                style={{
                  backgroundColor: 'var(--n1b-panel)',
                  border: '1px solid var(--n1b-line)',
                }}
              >
                <Link
                  href="/"
                  onClick={() => setSessionMenuOpen(false)}
                  className="n1-board-btn w-full !justify-start px-3 gap-3.5 min-h-[44px]"
                >
                  <BoardIcons.House size={18} />
                  <span>N1 home</span>
                </Link>
                <Link
                  href="/tools"
                  onClick={() => setSessionMenuOpen(false)}
                  className="n1-board-btn w-full !justify-start px-3 gap-3.5 min-h-[44px]"
                >
                  <BoardIcons.LayoutGrid size={18} />
                  <span>All tools</span>
                </Link>
                <Link
                  href="/board"
                  onClick={() => setSessionMenuOpen(false)}
                  className="n1-board-btn w-full !justify-start px-3 gap-3.5 min-h-[44px]"
                >
                  <BoardIcons.LayoutTemplate size={18} />
                  <span>Study Board hub</span>
                </Link>

                <hr
                  className="my-1.5 border-0"
                  style={{ borderTop: '1px solid var(--n1b-hair)' }}
                />

                <button
                  type="button"
                  onClick={() => {
                    setSessionMenuOpen(false);
                    void handleCopyCode();
                  }}
                  className="n1-board-btn w-full !justify-between px-3 min-h-[44px]"
                >
                  <span className="flex items-center gap-3.5">
                    <BoardIcons.Copy size={18} />
                    <span>{copiedCode ? 'Code copied' : 'Copy room code'}</span>
                  </span>
                  <span
                    className="font-mono text-xs"
                    style={{ color: 'var(--n1b-dim)' }}
                  >
                    {roomCode}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setSessionMenuOpen(false);
                    onTogglePane('templates');
                  }}
                  className="n1-board-btn w-full !justify-start px-3 gap-3.5 min-h-[44px]"
                >
                  <BoardIcons.LayoutTemplate size={18} />
                  <span>Templates</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setSessionMenuOpen(false);
                    onExportPng();
                  }}
                  className="n1-board-btn w-full !justify-start px-3 gap-3.5 min-h-[44px]"
                >
                  <BoardIcons.Download size={18} />
                  <span>Save as PNG</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setSessionMenuOpen(false);
                    onToggleRaiseHand();
                  }}
                  className="n1-board-btn w-full !justify-start px-3 gap-3.5 min-h-[44px]"
                >
                  <BoardIcons.Hand size={18} />
                  <span>{handRaised ? 'Lower hand' : 'Raise hand'}</span>
                </button>

                <button
                  type="button"
                  id="board-theme-toggle"
                  onClick={() => {
                    toggleTheme();
                    setSessionMenuOpen(false);
                  }}
                  className="n1-board-btn w-full !justify-start px-3 gap-3.5 min-h-[44px]"
                >
                  {theme === 'dark' ? (
                    <BoardIcons.Sun size={18} />
                  ) : (
                    <BoardIcons.Moon size={18} />
                  )}
                  <span>{theme === 'dark' ? 'Light mode' : 'Dark mode'}</span>
                </button>

                {canEdit && (
                  <>
                    <hr
                      className="my-1.5 border-0"
                      style={{ borderTop: '1px solid var(--n1b-hair)' }}
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setSessionMenuOpen(false);
                        setConfirmClearOpen(true);
                      }}
                      className="n1-board-btn w-full !justify-start px-3 gap-3.5 min-h-[44px]"
                      style={{ color: 'var(--n1b-danger)' }}
                    >
                      <BoardIcons.Trash2 size={18} />
                      <span>Clear board</span>
                    </button>
                  </>
                )}
              </nav>
            )}
          </div>

          {timeRemaining && (
            <span
              className="hidden xl:inline-block ml-2.5 text-[13px] font-mono shrink-0"
              style={{ color: 'var(--n1b-soft)' }}
              title="Time until this board expires"
            >
              {timeRemaining}
            </span>
          )}
        </div>

        {/* Right: Neutral controls + primary orange Share */}
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => onTogglePane('templates')}
            aria-label="Templates"
            aria-pressed={activePane === 'templates'}
            title="Templates"
            className="hidden min-[821px]:inline-flex n1-board-btn px-3 min-h-[39px]"
            style={{ color: activePane === 'templates' ? 'var(--n1b-ink)' : 'var(--n1b-dim)' }}
          >
            <BoardIcons.LayoutTemplate size={18} />
            <span className="hidden lg:inline">Templates</span>
          </button>

          <div className="relative hidden min-[821px]:block">
            <button
              type="button"
              onClick={() => {
                setExportMenuOpen(prev => !prev);
                setSessionMenuOpen(false);
              }}
              aria-label="Export"
              aria-expanded={exportMenuOpen}
              title="Export board"
              className="n1-board-btn px-3 min-h-[39px]"
              style={{ color: 'var(--n1b-dim)' }}
            >
              <BoardIcons.Download size={18} />
              <span className="hidden lg:inline">Export</span>
            </button>

            {exportMenuOpen && (
              <div
                className="absolute right-0 top-[calc(100%+6px)] w-[215px] rounded-xl p-1.5 z-[60] shadow-2xl space-y-0.5"
                style={{
                  backgroundColor: 'var(--n1b-panel)',
                  border: '1px solid var(--n1b-line)',
                }}
              >
                <button
                  type="button"
                  onClick={() => {
                    setExportMenuOpen(false);
                    onExportPng();
                  }}
                  className="n1-board-btn w-full !justify-between px-3 min-h-[38px] text-xs"
                >
                  <span>Save as PNG</span>
                  <span className="font-mono" style={{ color: 'var(--n1b-dim)' }}>
                    .png
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setExportMenuOpen(false);
                    onExportSvg();
                  }}
                  className="n1-board-btn w-full !justify-between px-3 min-h-[38px] text-xs"
                >
                  <span>Save as SVG</span>
                  <span className="font-mono" style={{ color: 'var(--n1b-dim)' }}>
                    .svg
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setExportMenuOpen(false);
                    onExportJson();
                  }}
                  className="n1-board-btn w-full !justify-between px-3 min-h-[38px] text-xs"
                >
                  <span>Save as JSON</span>
                  <span className="font-mono" style={{ color: 'var(--n1b-dim)' }}>
                    .json
                  </span>
                </button>
                {(onSendPngToImageStudio || onSendPngToPdfStudio || onSharePngViaDrop) && (
                  <hr
                    className="my-1 border-0"
                    style={{ borderTop: '1px solid var(--n1b-hair)' }}
                  />
                )}
                {onSendPngToImageStudio && (
                  <button
                    type="button"
                    onClick={() => {
                      setExportMenuOpen(false);
                      onSendPngToImageStudio();
                    }}
                    className="n1-board-btn w-full !justify-start px-3 min-h-[38px] text-xs"
                  >
                    Send PNG to Image Studio
                  </button>
                )}
                {onSendPngToPdfStudio && (
                  <button
                    type="button"
                    onClick={() => {
                      setExportMenuOpen(false);
                      onSendPngToPdfStudio();
                    }}
                    className="n1-board-btn w-full !justify-start px-3 min-h-[38px] text-xs"
                  >
                    Send PNG to PDF Studio
                  </button>
                )}
                {onSharePngViaDrop && (
                  <button
                    type="button"
                    onClick={() => {
                      setExportMenuOpen(false);
                      onSharePngViaDrop();
                    }}
                    className="n1-board-btn w-full !justify-start px-3 min-h-[38px] text-xs"
                  >
                    Share PNG via Drop
                  </button>
                )}
              </div>
            )}
          </div>

          <span
            className="hidden min-[821px]:block w-px h-[21px] mx-1.5 shrink-0"
            style={{ backgroundColor: 'var(--n1b-line)' }}
          />

          <button
            type="button"
            onClick={onToggleRaiseHand}
            aria-label={handRaised ? 'Lower hand' : 'Raise hand'}
            aria-pressed={handRaised}
            title={handRaised ? 'Lower hand' : 'Raise hand'}
            className="hidden min-[821px]:inline-flex n1-board-btn w-10 h-10 p-0"
            style={{ color: handRaised ? 'var(--n1b-flame)' : 'var(--n1b-dim)' }}
          >
            <BoardIcons.Hand size={19} />
          </button>

          <button
            type="button"
            onClick={() => onTogglePane('chat')}
            aria-label="Chat"
            aria-pressed={activePane === 'chat'}
            title="Chat"
            className="relative n1-board-btn w-10 h-10 p-0"
            style={{ color: activePane === 'chat' ? 'var(--n1b-ink)' : 'var(--n1b-dim)' }}
          >
            <BoardIcons.MessageSquare size={19} />
            {unreadMessageCount > 0 && (
              <span
                className="absolute top-1 right-1 min-w-[16px] h-4 px-1 rounded-full text-[10px] font-mono font-bold grid place-items-center"
                style={{
                  backgroundColor: 'var(--n1b-action)',
                  color: 'var(--n1b-action-fg)',
                }}
              >
                {unreadMessageCount}
              </span>
            )}
          </button>

          <button
            type="button"
            id="board-voice-toggle"
            onClick={() => onTogglePane('voice')}
            aria-label={
              voiceJoined
                ? `Voice chat: ${voiceCount}/${voiceMax} connected (${voiceListenOnly ? 'listening' : voiceMuted ? 'muted' : 'unmuted'})`
                : `Join Voice: ${voiceCount}/${voiceMax} in voice`
            }
            aria-pressed={activePane === 'voice'}
            title={voiceJoined ? 'Voice controls' : 'Join Voice'}
            className="n1-board-btn px-2 sm:px-2.5 min-h-[40px] sm:min-h-[39px]"
            style={{
              color: voiceJoined
                ? !voiceMuted && !voiceListenOnly
                  ? 'var(--n1b-flame)'
                  : 'var(--n1b-good)'
                : activePane === 'voice'
                ? 'var(--n1b-ink)'
                : 'var(--n1b-dim)',
            }}
          >
            {voiceJoined ? (
              voiceListenOnly ? (
                <BoardIcons.Headphones size={18} />
              ) : voiceMuted ? (
                <BoardIcons.MicOff size={18} />
              ) : (
                <BoardIcons.Mic size={18} />
              )
            ) : (
              <BoardIcons.Mic size={18} />
            )}
            <span className="hidden min-[960px]:inline">
              {voiceJoined ? 'Voice' : 'Join Voice'}
            </span>
            <small
              className="hidden min-[420px]:inline font-mono text-[12px] font-normal"
              style={{ color: voiceCount >= voiceMax ? 'var(--n1b-flame)' : 'var(--n1b-dim)' }}
            >
              {voiceCount}/{voiceMax}
            </small>
          </button>

          <button
            type="button"
            id="board-people-toggle"
            onClick={() => onTogglePane('people')}
            aria-label={`People: ${connectedCount} connected`}
            aria-pressed={activePane === 'people'}
            title="People"
            className="n1-board-btn px-2.5 sm:px-3 min-h-[40px] sm:min-h-[39px]"
            style={{
              color: activePane === 'people' ? 'var(--n1b-ink)' : 'var(--n1b-dim)',
            }}
          >
            <BoardIcons.UsersRound size={19} />
            <span className="hidden min-[601px]:inline">People</span>
            <small
              className="font-mono text-[13px] font-normal"
              style={{ color: 'var(--n1b-dim)' }}
            >
              {connectedCount}
            </small>
          </button>

          <button
            type="button"
            id="board-share-btn"
            onClick={() => onTogglePane('share')}
            aria-label="Share board"
            title="Share board"
            className="n1-board-share-btn ml-1 sm:ml-2 px-2.5 sm:px-4 min-h-[40px] sm:min-h-[39px]"
          >
            <BoardIcons.UserPlus size={17} />
            <span className="hidden min-[601px]:inline">Share</span>
          </button>
        </div>
      </header>

      {/* Clear Board Confirmation Dialog */}
      {confirmClearOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Clear Study Board Confirmation"
          className="fixed inset-0 z-[75] flex items-center justify-center p-4 bg-black/55 backdrop-blur-xs"
          onClick={e => {
            if (e.target === e.currentTarget) setConfirmClearOpen(false);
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
            <h3 className="text-base font-bold m-0">Clear board for everyone?</h3>
            <p className="text-[13.5px] leading-[1.55]" style={{ color: 'var(--n1b-dim)' }}>
              All drawings, shapes, notes, and text on this board will be removed for everyone connected.
            </p>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setConfirmClearOpen(false)}
                className="n1-board-btn px-4 border text-sm"
                style={{ borderColor: 'var(--n1b-line)' }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmClearOpen(false);
                  onClear();
                }}
                className="n1-board-share-btn !bg-[#dc2626] !text-white hover:!bg-[#b91c1c] text-sm"
              >
                Clear board
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
