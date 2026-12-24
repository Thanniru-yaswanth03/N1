'use client';

import React, { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { DuelCategory, DuelDifficulty, DUEL_CATEGORIES } from '@n1/shared';
import { createDuelRoom, DuelSocketClient } from '../../lib/duel-client';
import { Button } from '../../components/ui/Button';
import { Breadcrumbs } from '../../components/ui/Breadcrumbs';

export default function DuelHubPage() {
  const router = useRouter();
  const [selectedCategory, setSelectedCategory] = useState<DuelCategory>('javascript');
  const [selectedDifficulty, setSelectedDifficulty] = useState<DuelDifficulty>('medium');
  const [questionCount, setQuestionCount] = useState<number>(10);
  const [playerName, setPlayerName] = useState<string>('');
  const [joinCode, setJoinCode] = useState<string>('');
  const [isCreating, setIsCreating] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Real-time matchmaking queue state
  const [isMatchmaking, setIsMatchmaking] = useState<boolean>(false);
  const [queueSeconds, setQueueSeconds] = useState<number>(0);
  const [queuePosition, setQueuePosition] = useState<number>(1);
  const [matchFoundStatus, setMatchFoundStatus] = useState<string | null>(null);
  const queueClientRef = useRef<DuelSocketClient | null>(null);

  useEffect(() => {
    let interval: NodeJS.Timeout | null = null;
    if (isMatchmaking) {
      interval = setInterval(() => {
        setQueueSeconds(s => s + 1);
      }, 1000);
    } else {
      setQueueSeconds(0);
    }
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [isMatchmaking]);

  const [hasCancelled, setHasCancelled] = useState<boolean>(false);

  useEffect(() => {
    return () => {
      queueClientRef.current?.leaveQueue();
    };
  }, []);

  const handleStartMatchmaking = () => {
    setErrorMessage(null);
    setMatchFoundStatus(null);
    setHasCancelled(false);
    setIsMatchmaking(true);
    setQueueSeconds(0);

    const client = new DuelSocketClient({
      onQueueJoined: data => {
        setQueuePosition(data.position);
      },
      onMatchFound: data => {
        setMatchFoundStatus(`Match found against ${data.opponent.name}! Launching duel arena...`);
        if (typeof window !== 'undefined') {
          sessionStorage.setItem(`duel_token_${data.roomCode}`, data.token);
          sessionStorage.setItem(`duel_name_${data.roomCode}`, playerName.trim() || 'Player');
        }
        setTimeout(() => {
          router.push(`/duel/${data.roomCode}`);
        }, 1200);
      },
      onError: msg => {
        setErrorMessage(msg);
        setIsMatchmaking(false);
      },
    });

    queueClientRef.current = client;
    client.joinQueue(selectedCategory, selectedDifficulty, playerName.trim() || undefined);
  };

  const handleCancelMatchmaking = () => {
    queueClientRef.current?.leaveQueue();
    queueClientRef.current = null;
    setIsMatchmaking(false);
    setMatchFoundStatus(null);
    setHasCancelled(true);
    setTimeout(() => setHasCancelled(false), 3500);
  };

  const handleCreateChallenge = async () => {
    setIsCreating(true);
    setErrorMessage(null);

    try {
      const result = await createDuelRoom({
        category: selectedCategory,
        difficulty: selectedDifficulty,
        questionCount,
        hostName: playerName.trim() || undefined,
      });

      // Store host token in sessionStorage so host identity is preserved upon navigation
      if (typeof window !== 'undefined') {
        sessionStorage.setItem(`duel_token_${result.code}`, result.hostToken);
        sessionStorage.setItem(`duel_name_${result.code}`, result.hostPlayer.name);
      }

      router.push(`/duel/${result.code}`);
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to create challenge room');
      setIsCreating(false);
    }
  };

  const handleJoinDirect = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = joinCode.toUpperCase().trim();
    if (clean.length === 6) {
      if (typeof window !== 'undefined' && playerName.trim()) {
        sessionStorage.setItem(`duel_name_${clean}`, playerName.trim());
      }
      router.push(`/duel/${clean}`);
    } else {
      setErrorMessage('Room code must be exactly 6 characters');
    }
  };

  return (
    <div className="min-h-screen text-n1-text-primary py-8 sm:py-10 px-4 sm:px-6 lg:px-8">
      <div className="max-w-5xl mx-auto space-y-8 animate-fade-in">
        <Breadcrumbs items={[{ label: 'Home', href: '/' }, { label: 'Duel', active: true }]} className="mb-2" />

        {/* Arena Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 pb-6 border-b border-n1-border-subtle">
          <div className="space-y-3 max-w-2xl">
            <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-md border border-n1-duel-border bg-n1-duel-soft text-n1-duel type-meta">
              <span className="w-1.5 h-1.5 rounded-full bg-n1-duel" aria-hidden="true" />
              <span>N1 Quably Duel • 1v1 Sprint</span>
            </div>
            <h1 className="type-display text-n1-text-primary">
              Challenge a friend to a quiz.
            </h1>
            <p className="text-n1-text-secondary text-sm sm:text-base leading-relaxed">
              Start a 1v1 quiz room, share the code, and answer together. You both have 60 seconds to answer.
            </p>
          </div>

          {/* Direct Room Code Entry */}
          <div className="w-full md:w-auto md:min-w-[300px] md:max-w-[380px] min-w-0 bg-n1-surface border border-n1-border rounded-xl p-4 shadow-sm">
            <div className="text-xs font-semibold text-n1-text-secondary mb-2">
              Have a Challenge Code?
            </div>
            <form
              onSubmit={handleJoinDirect}
              className="flex flex-col min-[400px]:flex-row items-stretch min-[400px]:items-center gap-2 min-w-0"
            >
              <input
                type="text"
                aria-label="Enter 6-character duel room code"
                placeholder="e.g. 7K2M9X"
                value={joinCode}
                onChange={e => setJoinCode(e.target.value.toUpperCase())}
                maxLength={6}
                className="min-w-0 w-full min-[400px]:flex-1 min-h-[44px] bg-n1-surface-recessed border border-n1-border rounded-lg px-3 py-1.5 text-center text-base sm:text-sm font-mono tracking-[0.18em] uppercase text-n1-duel font-bold placeholder:text-n1-text-muted focus-ring"
              />
              <Button type="submit" variant="secondary" size="md" className="shrink-0 w-full min-[400px]:w-auto">
                Join Duel
              </Button>
            </form>
          </div>
        </div>

        {errorMessage && (
          <div role="alert" className="p-4 bg-n1-error-soft border border-n1-error-border rounded-xl text-n1-error-text text-sm text-center">
            {errorMessage}
          </div>
        )}

        {/* Challenge Configurator */}
        <div className="bg-n1-surface border border-n1-border rounded-xl p-5 sm:p-8 space-y-8 shadow-sm">
          {/* Step 1: Select Category */}
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h2 className="text-lg font-display font-bold text-n1-text-primary flex items-center gap-2.5">
                <span className="w-6 h-6 rounded-md bg-n1-duel-soft text-n1-duel border border-n1-duel-border flex items-center justify-center text-xs font-mono">
                  1
                </span>
                Choose Category
              </h2>
              <span className="type-meta text-n1-text-muted">10 Technical Tracks</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              {DUEL_CATEGORIES.map(cat => {
                const isSelected = selectedCategory === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => setSelectedCategory(cat.id)}
                    className={`p-3.5 rounded-lg border text-left transition-colors relative group flex flex-col justify-between min-h-[104px] focus-ring cursor-pointer ${
                      isSelected
                        ? 'bg-n1-duel-soft border-n1-duel ring-1 ring-n1-duel shadow-sm'
                        : 'bg-n1-surface-recessed border-n1-border-subtle hover:border-n1-border-strong hover:bg-n1-surface-raised'
                    }`}
                  >
                    <div>
                      <div className={`font-bold text-sm transition-colors ${isSelected ? 'text-n1-duel' : 'text-n1-text-primary'}`}>
                        {cat.name}
                      </div>
                      <p className="text-[11px] text-n1-text-secondary line-clamp-2 mt-1 leading-snug">
                        {cat.shortDesc}
                      </p>
                    </div>

                    <div className="flex items-center justify-between mt-2 pt-2 border-t border-n1-border-subtle text-[10px] font-mono text-n1-text-muted">
                      <span>60s sprint</span>
                      {isSelected && <span className="text-n1-duel font-bold">Active</span>}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Step 2, 3, 4: Difficulty, Question Count & Nickname */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-5 border-t border-n1-border-subtle">
            <div className="space-y-3">
              <div className="text-sm font-bold text-n1-text-primary flex items-center gap-2">
                <span className="w-5 h-5 rounded bg-n1-duel-soft text-n1-duel border border-n1-duel-border flex items-center justify-center text-xs font-mono">
                  2
                </span>
                Difficulty
              </div>
              <div className="grid grid-cols-2 gap-2">
                {(['easy', 'medium', 'hard', 'mixed'] as DuelDifficulty[]).map(diff => {
                  const isSelected = selectedDifficulty === diff;
                  return (
                    <button
                      key={diff}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => setSelectedDifficulty(diff)}
                      className={`min-h-[40px] py-2 px-3 rounded-lg border text-xs font-bold capitalize transition-colors focus-ring cursor-pointer ${
                        isSelected
                          ? 'bg-n1-accent border-n1-accent text-n1-accent-fg shadow-sm'
                          : 'bg-n1-surface-recessed border-n1-border text-n1-text-secondary hover:text-n1-text-primary hover:bg-n1-surface-raised'
                      }`}
                    >
                      {diff}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-3">
              <div className="text-sm font-bold text-n1-text-primary flex items-center gap-2">
                <span className="w-5 h-5 rounded bg-n1-duel-soft text-n1-duel border border-n1-duel-border flex items-center justify-center text-xs font-mono">
                  3
                </span>
                Question Count
              </div>
              <div className="flex items-center gap-2">
                {[3, 5, 10, 15, 20].map(cnt => {
                  const isSelected = questionCount === cnt;
                  return (
                    <button
                      key={cnt}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => setQuestionCount(cnt)}
                      className={`flex-1 min-h-[40px] py-2 rounded-lg border text-xs font-mono font-bold transition-colors focus-ring cursor-pointer ${
                        isSelected
                          ? 'bg-n1-accent border-n1-accent text-n1-accent-fg shadow-sm'
                          : 'bg-n1-surface-recessed border-n1-border text-n1-text-secondary hover:text-n1-text-primary hover:bg-n1-surface-raised'
                      }`}
                    >
                      {cnt}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-3">
              <label htmlFor="duel-nickname-input" className="text-sm font-bold text-n1-text-primary flex items-center gap-2">
                <span className="w-5 h-5 rounded bg-n1-duel-soft text-n1-duel border border-n1-duel-border flex items-center justify-center text-xs font-mono">
                  4
                </span>
                Your Nickname
              </label>
              <input
                id="duel-nickname-input"
                type="text"
                placeholder="e.g. MasterCoder"
                maxLength={20}
                value={playerName}
                onChange={e => setPlayerName(e.target.value)}
                className="w-full min-h-[44px] bg-n1-surface-recessed border border-n1-border rounded-lg px-3.5 py-2 text-base sm:text-sm text-n1-text-primary placeholder:text-n1-text-muted focus-ring"
              />
            </div>
          </div>

          {hasCancelled && (
            <div role="status" className="bg-n1-warning-soft border border-n1-warning-border rounded-lg p-3.5 flex items-center justify-between gap-3 text-xs text-n1-warning-text">
              <div className="flex items-center gap-2">
                <span className="type-meta px-2 py-0.5 rounded bg-n1-surface border border-n1-warning-border">
                  Cancelled
                </span>
                <span>Matchmaking paused. Queue again anytime or start a private duel room.</span>
              </div>
              <button
                type="button"
                onClick={() => setHasCancelled(false)}
                className="font-semibold hover:underline focus-ring rounded px-1.5 py-0.5 cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}

          {isMatchmaking ? (
            <div className="pt-5 border-t border-n1-border-subtle">
              <div className="bg-n1-surface-raised border border-n1-accent-border rounded-xl p-6 text-center space-y-4">
                <div className="flex flex-wrap items-center justify-center gap-3">
                  <span className="w-2.5 h-2.5 rounded-full bg-n1-accent animate-pulse" aria-hidden="true" />
                  <span className="text-base font-bold text-n1-text-primary">
                    {matchFoundStatus ? 'Match Confirmed!' : `Searching for an opponent in ${selectedCategory.toUpperCase()}...`}
                  </span>
                  <span
                    className={`type-meta px-2.5 py-0.5 rounded border ${
                      matchFoundStatus
                        ? 'bg-n1-success-soft text-n1-success-text border-n1-success-border'
                        : 'bg-n1-warning-soft text-n1-warning-text border-n1-warning-border'
                    }`}
                  >
                    {matchFoundStatus ? 'Match Found' : 'Waiting'}
                  </span>
                </div>

                {matchFoundStatus ? (
                  <p className="text-sm text-n1-success-text font-medium">{matchFoundStatus}</p>
                ) : (
                  <div className="text-xs text-n1-text-secondary flex items-center justify-center gap-6 font-mono type-stat">
                    <div>
                      Elapsed: <span className="text-n1-accent-text font-bold">{queueSeconds}s</span>
                    </div>
                    <div>
                      Queue position: <span className="text-n1-accent-text font-bold">#{queuePosition}</span>
                    </div>
                  </div>
                )}

                {!matchFoundStatus && (
                  <Button variant="danger" size="sm" onClick={handleCancelMatchmaking}>
                    Cancel Search
                  </Button>
                )}
              </div>
            </div>
          ) : (
            <div className="pt-5 border-t border-n1-border-subtle flex flex-col sm:flex-row items-center justify-between gap-4">
              <div className="text-xs text-n1-text-secondary space-y-1 text-center sm:text-left">
                <div className="font-medium text-n1-text-primary">100% Anonymous • Server-Authoritative Scoring</div>
                <div>Synchronized 60-second clock with isolated WebSocket room validation</div>
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 w-full sm:w-auto">
                <Button
                  variant="secondary"
                  size="md"
                  onClick={handleCreateChallenge}
                  isLoading={isCreating}
                  className="w-full sm:w-auto px-5"
                >
                  {isCreating ? 'Generating Room...' : 'Create Challenge Room'}
                </Button>

                <Button
                  variant="primary"
                  size="lg"
                  onClick={handleStartMatchmaking}
                  className="w-full sm:w-auto px-7"
                >
                  Find Online Opponent
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
