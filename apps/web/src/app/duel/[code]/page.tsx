'use client';

import React, { useState, useEffect, useRef } from 'react';
import { useParams, useRouter } from 'next/navigation';
import {
  DuelClientQuestion,
  DuelMatchResults,
  DuelPlayer,
  DuelRoomStatus,
  DuelRoomSummary,
} from '@n1/shared';
import { DuelApiError, DuelSocketClient, getDuelRoom } from '../../../lib/duel-client';
import { isNetworkOrCorsFailure } from '../../../lib/network-error';
import { DuelLobby } from '../../../components/duel/DuelLobby';
import { DuelArena } from '../../../components/duel/DuelArena';
import { DuelResults } from '../../../components/duel/DuelResults';
import { Button } from '../../../components/ui/Button';
import { Breadcrumbs } from '../../../components/ui/Breadcrumbs';

export default function DuelRoomPage() {
  const params = useParams();
  const router = useRouter();
  const roomCode = ((params?.code as string) || '').toUpperCase().trim();

  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<{ title: string; message: string } | null>(null);

  // Room & Player State
  const [room, setRoom] = useState<DuelRoomSummary | null>(null);
  const [players, setPlayers] = useState<DuelPlayer[]>([]);
  const [currentUser, setCurrentUser] = useState<DuelPlayer | null>(null);
  const [opponent, setOpponent] = useState<DuelPlayer | null>(null);

  // Match Flow State
  const [status, setStatus] = useState<DuelRoomStatus>('WAITING_FOR_OPPONENT');
  const [countdownSeconds, setCountdownSeconds] = useState<number | null>(null);
  const [questions, setQuestions] = useState<DuelClientQuestion[]>([]);
  const [matchDurationSeconds, setMatchDurationSeconds] = useState<number>(60);
  const [endsAt, setEndsAt] = useState<string>('');
  const [results, setResults] = useState<DuelMatchResults | null>(null);

  // Live Answer Feedback State
  const [lastAnswerResult, setLastAnswerResult] = useState<{
    questionIndex: number;
    selectedOption: number;
    isCorrect: boolean;
    scoreEarned: number;
    totalScore: number;
    nextQuestionIndex: number;
  } | null>(null);

  // Disconnection & Rematch State
  const [disconnectGrace, setDisconnectGrace] = useState<number | null>(null);
  const [forfeitNotice, setForfeitNotice] = useState<string | null>(null);
  const [rematchOfferedBy, setRematchOfferedBy] = useState<string | null>(null);
  const [needsNamePrompt, setNeedsNamePrompt] = useState<boolean>(false);
  const [joiningName, setJoiningName] = useState<string>('');

  const socketClientRef = useRef<DuelSocketClient | null>(null);

  // 1. Initial Room Inspection via REST
  useEffect(() => {
    if (!roomCode) return;

    let isMounted = true;

    async function inspectRoom() {
      try {
        const data = await getDuelRoom(roomCode);
        if (!isMounted) return;

        setRoom(data.room);

        // Check for a previously issued session token (never treat public player IDs as bearer tokens)
        const storedToken = sessionStorage.getItem(`duel_token_${roomCode}`);
        const storedName = sessionStorage.getItem(`duel_name_${roomCode}`) || undefined;

        if (!storedToken) {
          if (data.room.status === 'WAITING_FOR_OPPONENT' && !data.opponent) {
            // New rival visitor joining an open challenge
            setNeedsNamePrompt(true);
            setLoading(false);
            return;
          }
          setError({
            title: 'Unable to Join Duel',
            message: 'This Duel match is already occupied or requires an active participant token.',
          });
          setLoading(false);
          return;
        }

        // Connect using issued credential token
        connectWebSocket(storedToken, storedName);
      } catch (err: unknown) {
        if (!isMounted) return;
        const apiErr = err as { code?: string; statusCode?: number; message?: string };
        if (isNetworkOrCorsFailure(err) || apiErr?.code === 'NETWORK_CORS_ERROR') {
          setError({
            title: 'Connection / API Error',
            message: apiErr?.message || 'Unable to reach N1 Duel API.',
          });
        } else if (
          (err instanceof DuelApiError && (err.statusCode === 404 || err.code === 'ROOM_NOT_FOUND')) ||
          apiErr?.statusCode === 404 ||
          apiErr?.code === 'ROOM_NOT_FOUND'
        ) {
          setError({
            title: 'Room Not Found',
            message: apiErr?.message || 'Duel room not found or has expired',
          });
        } else {
          setError({
            title: 'Unable to Join Duel',
            message: err instanceof Error ? err.message : 'Could not load challenge room',
          });
        }
        setLoading(false);
      }
    }

    inspectRoom();

    return () => {
      isMounted = false;
      socketClientRef.current?.disconnect();
    };
  }, [roomCode]);

  const connectWebSocket = (token?: string, customName?: string) => {
    let localPlayerId = '';
    let localPlayerName = customName || '';
    const client = new DuelSocketClient({
      onLobbyState: data => {
        localPlayerId = data.currentUser.id;
        localPlayerName = data.currentUser.name;
        setRoom(data.room);
        setPlayers(data.players);
        setCurrentUser(data.currentUser);

        const opp = data.players.find(p => p.id !== data.currentUser.id) || null;
        setOpponent(opp);
        setStatus(data.room.status);
        setLoading(false);

        // Persist server-issued private session token only (never public player.id)
        if (data.sessionToken) {
          sessionStorage.setItem(`duel_token_${roomCode}`, data.sessionToken);
        }
      },

      onOpponentJoined: opp => {
        setOpponent(opp);
        setPlayers(prev => {
          const filtered = prev.filter(p => p.id !== opp.id);
          return [...filtered, opp];
        });
      },

      onCountdownTick: seconds => {
        setStatus('COUNTDOWN');
        setCountdownSeconds(seconds);
      },

      onMatchStart: data => {
        setStatus('IN_PROGRESS');
        setCountdownSeconds(null);
        setQuestions(data.questions);
        setMatchDurationSeconds(data.matchDurationSeconds);
        setEndsAt(data.endsAt);
        setDisconnectGrace(null);
      },

      onAnswerResult: result => {
        setLastAnswerResult(result);
        setCurrentUser(prev => (prev ? { ...prev, score: result.totalScore } : null));
      },

      onPlayerProgress: progress => {
        setOpponent(prev =>
          prev
            ? {
                ...prev,
                score: progress.score,
                currentQuestionIndex: progress.currentQuestionIndex,
                isFinished: progress.isFinished,
              }
            : null
        );
      },

      onMatchFinished: res => {
        setStatus('FINISHED');
        setResults(res);
        setDisconnectGrace(null);
      },

      onOpponentDisconnected: graceSeconds => {
        setDisconnectGrace(graceSeconds);
      },

      onOpponentReconnected: () => {
        setDisconnectGrace(null);
      },

      onOpponentForfeited: winnerId => {
        setDisconnectGrace(null);
        setForfeitNotice(
          winnerId === localPlayerId ? 'Opponent forfeited! You win!' : 'Match ended by forfeit.'
        );
      },

      onRematchOffered: fromId => {
        setRematchOfferedBy(fromId);
      },

      onRematchAccepted: ({ nextRoomCode, sessionToken }) => {
        if (typeof window !== 'undefined') {
          if (sessionToken) {
            sessionStorage.setItem(`duel_token_${nextRoomCode}`, sessionToken);
          }
          const preservedName = localPlayerName || sessionStorage.getItem(`duel_name_${roomCode}`);
          if (preservedName) {
            sessionStorage.setItem(`duel_name_${nextRoomCode}`, preservedName);
          }
        }
        router.push(`/duel/${nextRoomCode}`);
      },

      onError: msg => {
        setError({
          title: msg.toLowerCase().includes('not found') ? 'Room Not Found' : 'Unable to Join Duel',
          message: msg,
        });
        setLoading(false);
      },
    });

    socketClientRef.current = client;
    client.connect(roomCode, token, customName);
  };

  const handleJoinWithName = (e: React.FormEvent) => {
    e.preventDefault();
    setNeedsNamePrompt(false);
    setLoading(true);
    connectWebSocket(undefined, joiningName.trim() || undefined);
  };

  const handleAnswerSubmit = (questionIndex: number, selectedOption: number) => {
    socketClientRef.current?.submitAnswer(questionIndex, selectedOption);
  };

  const handleRequestRematch = () => {
    socketClientRef.current?.requestRematch();
  };

  const handleAcceptRematch = () => {
    socketClientRef.current?.acceptRematch();
  };

  if (loading) {
    return (
      <div className="min-h-[70dvh] bg-n1-bg flex flex-col items-center justify-center p-4">
        <div className="space-y-3 text-center">
          <div className="w-10 h-10 border-4 border-n1-accent-border border-t-n1-accent rounded-full animate-spin mx-auto" />
          <div className="text-n1-text-primary font-medium text-sm">Entering Duel Arena...</div>
          <div className="text-xs font-mono text-n1-text-muted">Room: {roomCode}</div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-[70dvh] bg-n1-bg flex flex-col items-center justify-center p-4">
        <div className="max-w-md w-full bg-n1-surface border border-n1-border rounded-xl p-6 text-center space-y-4 shadow-md">
          <div className="w-12 h-12 rounded-full bg-n1-error-soft border border-n1-error-border text-n1-error-text flex items-center justify-center mx-auto text-xl font-bold">
            !
          </div>
          <h2 className="text-xl font-display font-bold text-n1-text-primary">{error.title}</h2>
          <p className="text-n1-text-secondary text-sm">{error.message}</p>
          <Button variant="primary" onClick={() => router.push('/duel')} className="w-full">
            Return to Duel Hub
          </Button>
        </div>
      </div>
    );
  }

  // Name prompt modal for anonymous rival visitors
  if (needsNamePrompt && room) {
    return (
      <div className="min-h-[70dvh] bg-n1-bg flex flex-col items-center justify-center p-4 animate-fade-in">
        <div className="max-w-md w-full bg-n1-surface-raised border border-n1-border rounded-2xl p-6 sm:p-8 space-y-6 shadow-md">
          <div className="text-center space-y-2">
            <span className="inline-block px-3 py-1 bg-n1-duel-soft text-n1-duel border border-n1-duel-border rounded-md text-xs font-bold uppercase tracking-wider">
              Duel Challenge Received
            </span>
            <h2 className="text-2xl font-display font-bold text-n1-text-primary">You Have Been Challenged!</h2>
            <p className="text-xs text-n1-text-secondary">
              Host <strong className="text-n1-accent-text">{room.hostName}</strong> is waiting in the{' '}
              <span className="font-mono uppercase">{room.category}</span> arena.
            </p>
          </div>

          <form onSubmit={handleJoinWithName} className="space-y-4">
            <div>
              <label htmlFor="rival-nickname-input" className="text-xs font-semibold text-n1-text-secondary block mb-1.5">
                Enter Your Duel Nickname
              </label>
              <input
                id="rival-nickname-input"
                type="text"
                required
                maxLength={20}
                placeholder="e.g. CodeSlayer"
                value={joiningName}
                onChange={e => setJoiningName(e.target.value)}
                className="w-full min-h-[44px] bg-n1-surface-recessed border border-n1-border rounded-lg px-4 py-2.5 text-base sm:text-sm text-n1-text-primary placeholder:text-n1-text-muted focus-ring"
              />
            </div>

            <Button type="submit" variant="primary" size="lg" className="w-full">
              Accept Challenge &amp; Enter
            </Button>
          </form>
        </div>
      </div>
    );
  }

  const currentStageBadge = (() => {
    if (disconnectGrace !== null) {
      return {
        label: 'OPPONENT DISCONNECTED',
        cls: 'bg-n1-warning-soft text-n1-warning-text border-n1-warning-border',
      };
    }
    if (status === 'FINISHED') {
      return {
        label: 'COMPLETED',
        cls: 'bg-n1-success-soft text-n1-success-text border-n1-success-border',
      };
    }
    if (status === 'IN_PROGRESS') {
      return {
        label: 'LIVE',
        cls: 'bg-n1-error-soft text-n1-error-text border-n1-error-border',
      };
    }
    if (status === 'COUNTDOWN') {
      return {
        label: 'STARTING',
        cls: 'bg-n1-accent-soft text-n1-accent-text border-n1-accent-border',
      };
    }
    if (players.length >= 2) {
      return {
        label: 'MATCH FOUND',
        cls: 'bg-n1-board-soft text-n1-board border-n1-board-border',
      };
    }
    return {
      label: 'WAITING',
      cls: 'bg-n1-warning-soft text-n1-warning-text border-n1-warning-border',
    };
  })();

  return (
    <div className="min-h-screen bg-n1-bg text-n1-text-primary py-6 sm:py-8">
      {/* Top Header Breadcrumbs & Status */}
      <div className="max-w-4xl mx-auto px-4 mb-4 flex items-center justify-between gap-3 flex-wrap">
        <Breadcrumbs
          items={[
            { label: 'Home', href: '/' },
            { label: 'Duel', href: '/duel' },
            { label: `Room ${roomCode}` },
          ]}
        />
        <div className="flex items-center gap-2">
          <span className="type-meta text-[10px] text-n1-text-muted">Status</span>
          <span className={`px-2.5 py-0.5 rounded-md text-[10px] font-mono font-bold uppercase tracking-wider border ${currentStageBadge.cls}`}>
            {currentStageBadge.label}
          </span>
        </div>
      </div>

      {/* Opponent Disconnect Grace Period Banner */}
      {disconnectGrace !== null && (
        <div role="status" className="max-w-4xl mx-auto px-4 mb-4">
          <div className="bg-n1-warning-soft border border-n1-warning-border rounded-lg px-4 py-2.5 text-xs sm:text-sm text-n1-warning-text flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-n1-warning animate-pulse shrink-0" aria-hidden="true" />
            <span>Opponent disconnected. Waiting {disconnectGrace}s grace period before forfeit resolution.</span>
          </div>
        </div>
      )}

      {forfeitNotice && (
        <div role="status" className="max-w-4xl mx-auto px-4 mb-4">
          <div className="rounded-lg border border-n1-success-border bg-n1-success-soft px-4 py-2.5 text-sm text-n1-success-text flex items-center justify-between gap-3">
            <span>{forfeitNotice}</span>
            <button
              type="button"
              onClick={() => setForfeitNotice(null)}
              className="text-xs px-2 py-1 rounded bg-n1-surface border border-n1-border text-n1-text-primary font-medium focus-ring cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Render current view based on status */}
      {status === 'FINISHED' && results && currentUser ? (
        <DuelResults
          results={results}
          currentUser={currentUser}
          rematchOfferedBy={rematchOfferedBy}
          onRequestRematch={handleRequestRematch}
          onAcceptRematch={handleAcceptRematch}
        />
      ) : status === 'IN_PROGRESS' && currentUser ? (
        <DuelArena
          questions={questions}
          matchDurationSeconds={matchDurationSeconds}
          endsAt={endsAt}
          currentUser={currentUser}
          opponent={opponent}
          onAnswerSubmit={handleAnswerSubmit}
          lastAnswerResult={lastAnswerResult}
        />
      ) : room && currentUser ? (
        <DuelLobby
          room={room}
          players={players}
          currentUser={currentUser}
          countdownSeconds={countdownSeconds}
        />
      ) : null}
    </div>
  );
}
