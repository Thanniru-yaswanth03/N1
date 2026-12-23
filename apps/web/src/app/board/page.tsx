'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { BoardTemplate, BOARD_TEMPLATES } from '@n1/shared';
import { createBoardRoom, getRecentBoards, LocalBoardRecord } from '../../lib/board-client';
import { Button } from '../../components/ui/Button';
import { Breadcrumbs } from '../../components/ui/Breadcrumbs';
import { PillarMotif } from '../../components/brand/Graphics';

const EXPIRATION_OPTIONS = [
  { hours: 1, label: '1 hour' },
  { hours: 6, label: '6 hours' },
  { hours: 24, label: '24 hours' },
  { hours: 72, label: '3 days' },
  { hours: 168, label: '7 days' },
];

export default function BoardHubPage() {
  const router = useRouter();

  // Create room state
  const [selectedTemplate, setSelectedTemplate] = useState<BoardTemplate>('blank');
  const [title, setTitle] = useState('');
  const [expiresInHours, setExpiresInHours] = useState(24);
  const [isCreating, setIsCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // Join room state
  const [joinCode, setJoinCode] = useState('');
  const [joinError, setJoinError] = useState<string | null>(null);

  // Recent boards from localStorage
  const [recentBoards, setRecentBoards] = useState<LocalBoardRecord[]>([]);

  useEffect(() => {
    setRecentBoards(getRecentBoards());
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsCreating(true);
    setCreateError(null);

    try {
      const room = await createBoardRoom(
        title.trim() || 'Study Session',
        selectedTemplate,
        expiresInHours
      );
      const dest = room.creatorToken ? `/board/${room.code}?host=${encodeURIComponent(room.creatorToken)}` : `/board/${room.code}`;
      router.push(dest);
    } catch (err: unknown) {
      setCreateError((err as Error).message || 'Failed to create room');
      setIsCreating(false);
    }
  };

  const handleJoin = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = joinCode.toUpperCase().trim();
    if (!clean || !/^[A-Z0-9]{6}$/.test(clean)) {
      setJoinError('Room code must be a 6-character code (e.g. X9K2LM)');
      return;
    }
    router.push(`/board/${clean}`);
  };

  return (
    <div className="min-h-screen py-8 sm:py-10 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto space-y-8 sm:space-y-10">
      <Breadcrumbs items={[{ label: 'Home', href: '/' }, { label: 'Board', active: true }]} className="mb-2 justify-center" />

      {/* ── Hero Section ── */}
      <div className="text-center space-y-4 max-w-3xl mx-auto">
        <div className="flex flex-col items-center gap-3">
          <PillarMotif pillar="board" size="md" />
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-mono font-medium tracking-wide uppercase bg-n1-board-soft text-n1-board border border-n1-board-border">
            <span className="w-2 h-2 rounded-full bg-n1-board animate-pulse" />
            <span>N1 Study Board • Anonymous Real-Time Canvas</span>
          </div>
        </div>

        <h1 className="type-display font-bold tracking-tight text-n1-text-primary leading-tight">
          Start a shared whiteboard.
        </h1>

        <p className="text-sm sm:text-base text-n1-text-secondary leading-relaxed">
          Create a board and invite others with a link. Choose when the room closes automatically.
        </p>
      </div>

      {/* ── Main Action Cards Grid (Join & Quick Start first on mobile!) ── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8 items-start">
        {/* Right on desktop / FIRST on mobile: Join Room Box */}
        <div className="lg:col-span-4 lg:order-2 space-y-6">
          <div className="p-5 sm:p-6 rounded-panel border border-n1-board-border bg-n1-surface shadow-n1-md space-y-4">
            <h2 className="text-base font-bold text-n1-text-primary flex items-center gap-2">
              <svg className="w-4 h-4 text-n1-board" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 16l-4-4m0 0l4-4m-4 4h14m-5 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013 3v1" />
              </svg>
              <span>Join a board</span>
            </h2>

            <p className="text-xs text-n1-text-secondary">
              Enter the 6-character code from the invite.
            </p>

            <form onSubmit={handleJoin} className="space-y-3">
              <div>
                <label htmlFor="board-join-code" className="sr-only">
                  6-character board code
                </label>
                <input
                  id="board-join-code"
                  type="text"
                  placeholder="e.g. UH5JLG"
                  value={joinCode}
                  onChange={e => {
                    setJoinCode(e.target.value.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 6));
                    if (joinError) setJoinError(null);
                  }}
                  maxLength={6}
                  className="w-full px-4 py-2.5 min-h-[44px] text-center font-mono tracking-widest text-base font-bold rounded-xl border border-n1-border bg-n1-surface-raised text-n1-board placeholder-n1-text-muted focus:outline-none focus:border-n1-board transition-colors uppercase"
                />
              </div>

              {joinError && (
                <p role="alert" className="text-xs text-n1-error-text text-center animate-fadeIn">{joinError}</p>
              )}

              <Button type="submit" variant="primary" size="md" className="w-full justify-center min-h-[44px] font-semibold">
                Join
              </Button>
            </form>
          </div>

          {/* Recent Boards (Client-side localStorage) */}
          <div className="p-5 sm:p-6 rounded-panel border border-n1-border bg-n1-surface shadow-n1-md space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-n1-text-primary flex items-center gap-2">
                <span>⏱️</span>
                <span>Recent boards</span>
              </h3>
              <span className="text-[10px] font-mono text-n1-text-muted">This device</span>
            </div>

            {recentBoards.length === 0 ? (
              <div className="py-5 text-center text-xs text-n1-text-muted space-y-1">
                <p>No recent boards on this device.</p>
                <p className="text-[11px]">Boards you create or join appear here.</p>
              </div>
            ) : (
              <div className="space-y-2 max-h-[220px] overflow-y-auto pr-1">
                {recentBoards.map(rb => (
                  <button
                    key={rb.code}
                    type="button"
                    onClick={() => router.push(`/board/${rb.code}`)}
                    className="w-full p-2.5 min-h-[44px] rounded-xl border border-n1-border-subtle bg-n1-surface-raised hover:border-n1-board-border text-left transition-all flex items-center justify-between group"
                  >
                    <div className="min-w-0 flex-1 mr-2">
                      <div className="text-xs font-semibold text-n1-text-primary truncate group-hover:text-n1-board transition-colors">
                        {rb.title || 'Study Session'}
                      </div>
                      <div className="text-[10px] font-mono text-n1-board font-bold mt-0.5">
                        #{rb.code}
                      </div>
                    </div>
                    <span className="text-xs text-n1-text-muted group-hover:text-n1-text-primary transition-colors">
                      →
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Left on desktop: Start a blank board / Choose a template (8 cols) */}
        <div className="lg:col-span-8 lg:order-1 p-5 sm:p-8 rounded-panel border border-n1-board-border bg-n1-surface shadow-n1-md space-y-6">
          <div className="flex items-center justify-between pb-4 border-b border-n1-border-subtle gap-3">
            <div>
              <h2 className="text-lg font-bold text-n1-text-primary">Start a blank board</h2>
              <p className="text-xs text-n1-text-secondary mt-0.5">
                Pick a template below, or start blank and draw right away.
              </p>
            </div>
            <span className="text-xs font-mono text-n1-board bg-n1-board-soft px-2.5 py-1 rounded-lg border border-n1-board-border shrink-0">
              No account needed
            </span>
          </div>

          <form onSubmit={handleCreate} className="space-y-6">
            {/* Room Title */}
            <div className="space-y-2">
              <label htmlFor="board-title-input" className="text-xs font-semibold text-n1-text-secondary">
                Board title (optional)
              </label>
              <input
                id="board-title-input"
                type="text"
                placeholder="e.g. Exam review, Group project notes"
                value={title}
                onChange={e => setTitle(e.target.value)}
                maxLength={100}
                className="w-full px-4 py-2.5 min-h-[44px] rounded-xl border border-n1-border bg-n1-surface-raised text-base sm:text-sm text-n1-text-primary placeholder-n1-text-muted focus:outline-none focus:border-n1-board transition-colors"
              />
            </div>

            {/* Expiration Duration Pills (visible before scrolling past templates) */}
            <div className="space-y-2">
              <label className="text-xs font-semibold text-n1-text-secondary">
                Board expires in
              </label>
              <div className="flex flex-wrap gap-2">
                {EXPIRATION_OPTIONS.map(opt => (
                  <button
                    key={opt.hours}
                    type="button"
                    onClick={() => setExpiresInHours(opt.hours)}
                    className={`px-3.5 py-2 min-h-[40px] text-xs font-mono rounded-xl border transition-all ${
                      expiresInHours === opt.hours
                        ? 'border-n1-board bg-n1-board-soft text-n1-board font-bold'
                        : 'border-n1-border-subtle text-n1-text-secondary hover:bg-n1-surface-raised hover:text-n1-text-primary'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <p className="text-[11px] text-n1-text-muted">
                Drawings and notes are removed when this timer ends.
              </p>
            </div>

            {createError && (
              <div role="alert" className="p-3 rounded-xl bg-n1-error-soft border border-n1-error-border text-xs text-n1-error-text">
                {createError}
              </div>
            )}

            <Button
              type="submit"
              variant="primary"
              size="lg"
              disabled={isCreating}
              className="w-full justify-center font-bold min-h-[48px]"
            >
              {isCreating ? (
                <div className="flex items-center gap-2">
                  <span className="w-4 h-4 border-2 border-n1-accent-fg/30 border-t-n1-accent-fg rounded-full animate-spin" />
                  <span>Creating board...</span>
                </div>
              ) : (
                'Create Shared Board →'
              )}
            </Button>

            {/* Template Selection Grid */}
            <div className="space-y-2.5 pt-2 border-t border-n1-border-subtle">
              <label className="text-xs font-semibold text-n1-text-secondary flex items-center justify-between">
                <span>Choose a template</span>
                <span className="text-[11px] font-mono text-n1-text-muted">
                  9 options
                </span>
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {BOARD_TEMPLATES.map(t => {
                  const isSelected = selectedTemplate === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setSelectedTemplate(t.id)}
                      className={`p-3.5 min-h-[44px] rounded-2xl border text-left transition-all relative overflow-hidden group ${
                        isSelected
                          ? 'border-n1-board bg-n1-board-soft shadow-n1-sm ring-1 ring-n1-board'
                          : 'border-n1-border-subtle bg-n1-surface-raised hover:border-n1-board-border'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-1.5">
                        <span className={`text-xs font-bold ${isSelected ? 'text-n1-board' : 'text-n1-text-primary'}`}>
                          {t.name}
                        </span>
                        {isSelected && (
                          <span className="w-2 h-2 rounded-full bg-n1-board" />
                        )}
                      </div>
                      <p className="text-[11px] text-n1-text-muted line-clamp-2 leading-relaxed">
                        {t.description}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
