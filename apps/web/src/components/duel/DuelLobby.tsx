'use client';

import React, { useState, useEffect } from 'react';
import QRCode from 'qrcode';
import { DuelPlayer, DuelRoomSummary, DUEL_CATEGORIES } from '@n1/shared';
import { Button } from '../ui/Button';

interface DuelLobbyProps {
  room: DuelRoomSummary;
  players: DuelPlayer[];
  currentUser: DuelPlayer;
  countdownSeconds: number | null;
}

export function DuelLobby({ room, players, currentUser, countdownSeconds }: DuelLobbyProps) {
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [showQr, setShowQr] = useState(false);

  const categoryMeta = DUEL_CATEGORIES.find(c => c.id === room.category);
  const shareUrl = typeof window !== 'undefined' ? `${window.location.origin}/duel/${room.code}` : '';

  useEffect(() => {
    if (shareUrl) {
      QRCode.toDataURL(shareUrl, {
        width: 240,
        margin: 2,
        color: { dark: '#000000', light: '#ffffff' },
      })
        .then(url => setQrDataUrl(url))
        .catch(err => console.error('Failed to generate QR code', err));
    }
  }, [shareUrl]);

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(room.code);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      // fallback
    }
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // fallback
    }
  };

  const hostPlayer = players.find(p => p.isHost) || {
    id: 'host',
    name: room.hostName,
    color: '#6366f1',
    isHost: true,
  };
  const opponentPlayer = players.find(p => !p.isHost);

  return (
    <div className="relative max-w-4xl mx-auto px-4 py-8">
      {/* Synchronized 3-2-1 Countdown Overlay */}
      {countdownSeconds !== null && countdownSeconds > 0 && (
        <div className="fixed inset-0 z-modal flex flex-col items-center justify-center bg-[var(--n1-backdrop)] backdrop-blur-md animate-fade-in">
          <div className="bg-n1-surface border border-n1-border rounded-2xl p-8 sm:p-10 text-center space-y-4 shadow-lg max-w-sm w-full mx-4">
            <div className="type-meta text-n1-accent-text">Synchronized Countdown</div>
            <div className="text-7xl sm:text-8xl font-display font-bold type-stat text-n1-duel">
              {countdownSeconds}
            </div>
            <p className="text-n1-text-secondary text-sm">
              Synchronizing arena state. 60 seconds on the server clock.
            </p>
          </div>
        </div>
      )}

      {/* Main Challenge Header */}
      <div className="text-center space-y-3 mb-8">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-md border border-n1-duel-border bg-n1-duel-soft text-n1-duel type-meta">
          <span className="w-1.5 h-1.5 rounded-full bg-n1-duel" aria-hidden="true" />
          Multiplayer Quiz Arena
        </div>
        <h1 className="type-title text-n1-text-primary">Challenge Lobby</h1>
        <p className="text-n1-text-secondary text-sm sm:text-base max-w-lg mx-auto">
          Share your room code or link. As soon as your opponent connects, the synchronized 60-second sprint starts.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* Match Rules Card */}
        <div className="bg-n1-surface border border-n1-border rounded-xl p-6 flex flex-col justify-between shadow-sm">
          <div className="space-y-5">
            <h2 className="type-meta text-n1-text-muted">Match Rules</h2>

            <div className="space-y-4">
              <div>
                <div className="text-xs text-n1-text-muted mb-1">Category</div>
                <span className="inline-flex px-2.5 py-1 rounded-md text-xs font-semibold border border-n1-duel-border bg-n1-duel-soft text-n1-duel">
                  {categoryMeta?.name || room.category}
                </span>
                <p className="text-xs text-n1-text-secondary mt-1.5 leading-relaxed">
                  {categoryMeta?.shortDesc}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3 pt-3 border-t border-n1-border-subtle">
                <div>
                  <div className="text-xs text-n1-text-muted">Difficulty</div>
                  <div className="text-sm font-semibold capitalize text-n1-text-primary">{room.difficulty}</div>
                </div>
                <div>
                  <div className="text-xs text-n1-text-muted">Questions</div>
                  <div className="text-sm font-semibold text-n1-text-primary type-stat">
                    {room.questionCount} Questions
                  </div>
                </div>
                <div>
                  <div className="text-xs text-n1-text-muted">Timer</div>
                  <div className="text-sm font-semibold text-n1-warning-text">60 Seconds</div>
                </div>
                <div>
                  <div className="text-xs text-n1-text-muted">Scoring</div>
                  <div className="text-sm font-semibold text-n1-success-text">100 + Speed Bonus</div>
                </div>
              </div>

              {room.requestedQuestionCount && room.questionCount < room.requestedQuestionCount && (
                <div
                  role="status"
                  className="rounded-lg border border-n1-warning-border bg-n1-warning-soft px-3 py-2 text-[11px] text-n1-warning-text leading-snug"
                >
                  Shortened round: {room.questionCount} of {room.requestedQuestionCount} requested unique{' '}
                  {categoryMeta?.name || room.category} ({room.difficulty}) questions available without repeats.
                </div>
              )}
            </div>
          </div>

          <div className="mt-6 pt-4 border-t border-n1-border-subtle text-xs text-n1-text-secondary flex items-center gap-2">
            <svg className="w-4 h-4 text-n1-success-text shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
            </svg>
            Authoritative validation &amp; token separation
          </div>
        </div>

        {/* Players & Invitation */}
        <div className="md:col-span-2 space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Host Card */}
            <div className="bg-n1-surface border border-n1-accent-border rounded-xl p-5 relative overflow-hidden shadow-sm">
              <div className="absolute top-0 right-0 px-2.5 py-1 bg-n1-accent-soft text-n1-accent-text text-[10px] font-bold uppercase rounded-bl-lg">
                Host / Challenger
              </div>
              <div className="flex items-center gap-3 mt-1">
                <div className="w-12 h-12 rounded-lg bg-n1-accent text-n1-accent-fg flex items-center justify-center text-lg font-bold shadow-sm shrink-0">
                  {hostPlayer.name.charAt(0).toUpperCase()}
                </div>
                <div className="min-w-0">
                  <div className="font-bold text-n1-text-primary flex items-center gap-1.5 truncate">
                    <span className="truncate">{hostPlayer.name}</span>
                    {currentUser.isHost && <span className="text-[11px] text-n1-text-muted font-normal shrink-0">(You)</span>}
                  </div>
                  <div className="text-xs text-n1-success-text flex items-center gap-1.5 mt-0.5">
                    <span className="w-2 h-2 rounded-full bg-n1-success" aria-hidden="true" />
                    Ready in Lobby
                  </div>
                </div>
              </div>
            </div>

            {/* Opponent Card */}
            <div
              className={`rounded-xl p-5 relative overflow-hidden transition-colors shadow-sm ${
                opponentPlayer
                  ? 'bg-n1-surface border border-n1-duel-border'
                  : 'bg-n1-surface-recessed border border-dashed border-n1-border-strong'
              }`}
            >
              <div className="absolute top-0 right-0 px-2.5 py-1 bg-n1-surface-overlay text-n1-text-secondary text-[10px] font-bold uppercase rounded-bl-lg">
                Opponent
              </div>

              {opponentPlayer ? (
                <div className="flex items-center gap-3 mt-1 animate-fade-in">
                  <div className="w-12 h-12 rounded-lg bg-n1-duel text-white flex items-center justify-center text-lg font-bold shadow-sm shrink-0">
                    {opponentPlayer.name.charAt(0).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <div className="font-bold text-n1-text-primary flex items-center gap-1.5 truncate">
                      <span className="truncate">{opponentPlayer.name}</span>
                      {!currentUser.isHost && <span className="text-[11px] text-n1-text-muted font-normal shrink-0">(You)</span>}
                    </div>
                    <div className="text-xs text-n1-success-text flex items-center gap-1.5 mt-0.5">
                      <span className="w-2 h-2 rounded-full bg-n1-success" aria-hidden="true" />
                      Opponent Connected
                    </div>
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-3 mt-1">
                  <div className="w-12 h-12 rounded-lg bg-n1-surface border border-n1-border flex items-center justify-center text-n1-text-muted shrink-0">
                    <svg className="w-5 h-5 animate-spin" fill="none" viewBox="0 0 24 24" aria-hidden="true">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
                    </svg>
                  </div>
                  <div>
                    <div className="font-semibold text-n1-text-primary text-sm">
                      Waiting for Opponent...
                    </div>
                    <div className="text-xs text-n1-text-secondary mt-0.5">
                      Share link to challenge a friend
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Invitation Card */}
          <div className="bg-n1-surface border border-n1-border rounded-xl p-6 space-y-5 shadow-sm">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="type-meta text-n1-text-muted">Room Access Code</div>
                <div className="text-3xl font-bold font-mono tracking-widest text-n1-accent-text mt-1">
                  {room.code}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button variant="secondary" size="sm" onClick={handleCopyCode} className="gap-2 flex-1 sm:flex-initial">
                  {copiedCode ? 'Copied Code!' : 'Copy Code'}
                </Button>

                <Button variant="secondary" size="sm" onClick={() => setShowQr(!showQr)} className="gap-1.5 flex-1 sm:flex-initial">
                  {showQr ? 'Hide QR' : 'QR Code'}
                </Button>
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="duel-share-url" className="text-xs text-n1-text-secondary font-medium">
                Direct Room Link
              </label>
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                <input
                  id="duel-share-url"
                  type="text"
                  readOnly
                  value={shareUrl}
                  className="w-full min-h-[40px] bg-n1-surface-recessed border border-n1-border rounded-lg px-3 py-2 text-xs font-mono text-n1-text-primary focus-ring select-all"
                />
                <Button variant="primary" size="sm" onClick={handleCopyLink} className="shrink-0">
                  {copiedLink ? 'Copied!' : 'Copy Link'}
                </Button>
              </div>
            </div>

            {showQr && qrDataUrl && (
              <div className="p-4 bg-n1-surface-recessed border border-n1-border rounded-lg flex flex-col items-center gap-3 animate-fade-in">
                <img
                  src={qrDataUrl}
                  alt="Room QR Code"
                  className="w-44 h-44 rounded-lg border border-n1-border p-2 bg-white"
                />
                <p className="text-xs text-n1-text-secondary">Scan with camera to join instantly</p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
