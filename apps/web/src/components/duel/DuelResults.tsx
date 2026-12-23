'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { DuelMatchResults, DuelPlayer } from '@n1/shared';
import { Button } from '../ui/Button';
import { duelReviewToBoardStickyElement } from '../../lib/board-image';
import { dispatchToBoardRoom } from '../../lib/handoff/cross-pillar';

interface DuelResultsProps {
  results: DuelMatchResults;
  currentUser: DuelPlayer;
  rematchOfferedBy: string | null;
  onRequestRematch: () => void;
  onAcceptRematch: () => void;
}

export function DuelResults({
  results,
  currentUser,
  rematchOfferedBy,
  onRequestRematch,
  onAcceptRematch,
}: DuelResultsProps) {
  const router = useRouter();
  const [rematchRequested, setRematchRequested] = useState(false);
  const [rematchAccepting, setRematchAccepting] = useState(false);
  const [expandedQuestion, setExpandedQuestion] = useState<string | null>(null);
  const [boardRoomInput, setBoardRoomInput] = useState('');
  const [boardHandoffFeedback, setBoardHandoffFeedback] = useState<string | null>(null);

  const isUserHost = results.host.id === currentUser.id;
  const userStats = isUserHost ? results.host : results.opponent;
  const oppStats = isUserHost ? results.opponent : results.host;

  const isWinner = results.winnerId === currentUser.id;
  const isDraw = results.isDraw;

  const totalQuestions = results.review.length;
  const getSkippedCount = (answered: number) => Math.max(0, totalQuestions - answered);
  const userSkipped = getSkippedCount(userStats.totalAnswered);
  const oppSkipped = getSkippedCount(oppStats.totalAnswered);
  const userAccuracyLabel =
    userStats.totalAnswered === 0 ? 'No answers' : `${userStats.accuracy}% of answered`;
  const oppAccuracyLabel =
    oppStats.totalAnswered === 0 ? 'No answers' : `${oppStats.accuracy}% of answered`;

  const handleRematchClick = () => {
    if (rematchOfferedBy) {
      if (rematchAccepting) return;
      setRematchAccepting(true);
      onAcceptRematch();
    } else {
      if (rematchRequested) return;
      setRematchRequested(true);
      onRequestRematch();
    }
  };

  return (
    <div className="max-w-4xl mx-auto px-4 py-8 space-y-8 animate-fade-in">
      {/* Victory / Defeat / Draw Hero Banner */}
      <div className="text-center space-y-3">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-md text-xs font-mono font-bold uppercase tracking-wider border border-n1-success-border bg-n1-success-soft text-n1-success-text">
          <span className="w-1.5 h-1.5 rounded-full bg-n1-success" aria-hidden="true" />
          COMPLETED • Match Concluded
        </div>

        {isDraw ? (
          <h1 className="type-display text-n1-warning-text">STALEMATE — DRAW</h1>
        ) : isWinner ? (
          <div className="space-y-2">
            <h1 className="type-display text-n1-success-text">VICTORY</h1>
            <p className="text-n1-text-secondary text-sm sm:text-base">
              You outscored your rival on accuracy and response speed.
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            <h1 className="type-display text-n1-duel">DEFEAT</h1>
            <p className="text-n1-text-secondary text-sm sm:text-base">
              Close sprint! Request an instant rematch to run another round.
            </p>
          </div>
        )}
      </div>

      {/* Head-to-Head Comparative Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div
          className={`rounded-xl p-6 border shadow-sm relative overflow-hidden ${
            isWinner
              ? 'bg-n1-success-soft border-n1-success-border'
              : 'bg-n1-surface border-n1-border'
          }`}
        >
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-lg bg-n1-accent-soft border border-n1-accent-border flex items-center justify-center text-n1-accent-text text-lg font-bold">
                {userStats.name.charAt(0).toUpperCase()}
              </div>
              <div>
                <div className="font-bold text-n1-text-primary flex items-center gap-1.5">
                  {userStats.name}
                  <span className="text-xs text-n1-text-muted font-normal">(You)</span>
                </div>
                <div className="text-xs text-n1-accent-text font-mono">
                  Accuracy: {userAccuracyLabel}
                </div>
              </div>
            </div>
            {isWinner && (
              <span className="px-2.5 py-1 bg-n1-surface text-n1-success-text border border-n1-success-border text-xs font-bold rounded-md uppercase">
                Winner
              </span>
            )}
          </div>

          <div className="space-y-2 pt-3 border-t border-n1-border-subtle">
            <div className="flex justify-between items-center text-sm">
              <span className="text-n1-text-secondary">Final Score:</span>
              <span className="type-stat font-bold text-2xl text-n1-accent-text">
                {userStats.score} <span className="text-xs font-normal text-n1-text-muted">pts</span>
              </span>
            </div>
            <div className="flex justify-between items-center text-sm">
              <span className="text-n1-text-secondary">Summary:</span>
              <span className="type-stat font-bold text-n1-text-primary">
                {userStats.correctCount} of {totalQuestions} correct{userSkipped > 0 ? ` · ${userSkipped} skipped` : ''}
              </span>
            </div>
          </div>
        </div>

        <div
          className={`rounded-xl p-6 border shadow-sm relative overflow-hidden ${
            !isWinner && !isDraw
              ? 'bg-n1-success-soft border-n1-success-border'
              : 'bg-n1-surface border-n1-border'
          }`}
        >
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-lg bg-n1-duel-soft border border-n1-duel-border flex items-center justify-center text-n1-duel text-lg font-bold">
                {oppStats.name.charAt(0).toUpperCase()}
              </div>
              <div>
                <div className="font-bold text-n1-text-primary">{oppStats.name}</div>
                <div className="text-xs text-n1-duel font-mono">
                  Accuracy: {oppAccuracyLabel}
                </div>
              </div>
            </div>
            {!isWinner && !isDraw && (
              <span className="px-2.5 py-1 bg-n1-surface text-n1-success-text border border-n1-success-border text-xs font-bold rounded-md uppercase">
                Winner
              </span>
            )}
          </div>

          <div className="space-y-2 pt-3 border-t border-n1-border-subtle">
            <div className="flex justify-between items-center text-sm">
              <span className="text-n1-text-secondary">Final Score:</span>
              <span className="type-stat font-bold text-2xl text-n1-duel">
                {oppStats.score} <span className="text-xs font-normal text-n1-text-muted">pts</span>
              </span>
            </div>
            <div className="flex justify-between items-center text-sm">
              <span className="text-n1-text-secondary">Summary:</span>
              <span className="type-stat font-bold text-n1-text-primary">
                {oppStats.correctCount} of {totalQuestions} correct{oppSkipped > 0 ? ` · ${oppSkipped} skipped` : ''}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Rematch Actions Bar */}
      <div className="bg-n1-surface border border-n1-border rounded-xl p-6 flex flex-col sm:flex-row items-center justify-between gap-4 shadow-sm">
        <div>
          <h3 className="font-display font-bold text-n1-text-primary">Ready for Round 2?</h3>
          <p className="text-xs text-n1-text-secondary">
            Start an instant rematch with fresh randomized questions in this category.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 w-full sm:w-auto">
          <Link href="/duel" className="w-full sm:w-auto">
            <Button variant="secondary" size="md" className="w-full">
              Duel Hub
            </Button>
          </Link>

          {rematchRequested && !rematchOfferedBy && (
            <Button
              variant="secondary"
              size="md"
              onClick={() => setRematchRequested(false)}
              className="w-full sm:w-auto"
            >
              Cancel wait
            </Button>
          )}

          <Button
            variant="primary"
            size="md"
            disabled={rematchAccepting || (rematchRequested && !rematchOfferedBy)}
            onClick={handleRematchClick}
            className="w-full sm:w-auto gap-2"
          >
            {rematchAccepting ? (
              'Starting rematch...'
            ) : rematchOfferedBy ? (
              'Accept rematch'
            ) : rematchRequested ? (
              'Waiting for opponent...'
            ) : (
              'Play again'
            )}
          </Button>
        </div>
      </div>

      {/* Question Review Accordion */}
      <div className="space-y-4">
        <h2 className="type-section text-n1-text-primary flex items-center gap-2">
          <span>Question Review &amp; Explanations</span>
          <span className="text-xs font-normal text-n1-text-muted">({results.review.length} Questions)</span>
        </h2>

        <div className="space-y-3">
          {results.review.map((item, idx) => {
            const questionKey = `${item.questionId || 'q'}-${idx}`;
            const isExpanded = expandedQuestion === questionKey;
            const userAnswer = isUserHost ? item.hostAnswer : item.opponentAnswer;
            const isUserSkipped = userAnswer === null || userAnswer === undefined || userAnswer < 0;
            const isUserCorrect = !isUserSkipped && userAnswer === item.correctOption;

            return (
              <div key={questionKey} className="bg-n1-surface border border-n1-border rounded-xl p-5 space-y-4">
                <button
                  type="button"
                  aria-expanded={isExpanded}
                  className="w-full text-left flex items-start justify-between gap-4 cursor-pointer focus-ring rounded-lg p-1"
                  onClick={() => setExpandedQuestion(isExpanded ? null : questionKey)}
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-mono font-bold text-n1-text-muted">Q{idx + 1}</span>
                      <span
                        className={`text-xs px-2 py-0.5 rounded-md font-semibold border ${
                          isUserCorrect
                            ? 'bg-n1-success-soft border-n1-success-border text-n1-success-text'
                            : isUserSkipped
                            ? 'bg-n1-surface-raised border-n1-border text-n1-text-secondary'
                            : 'bg-n1-error-soft border-n1-error-border text-n1-error-text'
                        }`}
                      >
                        {isUserCorrect ? 'Correct' : isUserSkipped ? 'Skipped' : 'Incorrect'}
                      </span>
                    </div>
                    <div className="font-semibold text-n1-text-primary text-sm sm:text-base">
                      {item.question}
                    </div>
                  </div>

                  <span className="text-n1-text-secondary text-xs shrink-0 mt-1 font-medium">
                    {isExpanded ? 'Hide ▲' : 'Show Details ▼'}
                  </span>
                </button>

                {item.codeSnippet && (
                  <div className="bg-n1-editor-bg border border-n1-border rounded-lg p-3 text-xs font-mono text-n1-text-primary overflow-x-auto">
                    <pre>{item.codeSnippet}</pre>
                  </div>
                )}

                {isExpanded && (
                  <div className="space-y-4 pt-3 border-t border-n1-border-subtle animate-fade-in">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                      {item.options.map((opt, oIdx) => {
                        const isCorrectOption = oIdx === item.correctOption;
                        const isUserSelected = oIdx === userAnswer;

                        let cardClass = 'bg-n1-surface-recessed border-n1-border text-n1-text-secondary';
                        if (isCorrectOption) {
                          cardClass = 'bg-n1-success-soft border-n1-success text-n1-success-text font-semibold';
                        } else if (isUserSelected && !isCorrectOption) {
                          cardClass = 'bg-n1-error-soft border-n1-error text-n1-error-text';
                        }

                        return (
                          <div key={oIdx} className={`p-3 rounded-lg border flex items-center justify-between gap-2 ${cardClass}`}>
                            <span className="leading-snug">{opt}</span>
                            <div className="flex items-center gap-1 shrink-0">
                              {isCorrectOption && (
                                <span className="text-[10px] bg-n1-surface border border-n1-success-border text-n1-success-text px-1.5 py-0.5 rounded font-bold">
                                  Correct
                                </span>
                              )}
                              {isUserSelected && (
                                <span className="text-[10px] bg-n1-accent-soft border border-n1-accent-border text-n1-accent-text px-1.5 py-0.5 rounded">
                                  Your Pick
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    <div className="bg-n1-accent-soft border border-n1-accent-border rounded-lg p-4 text-xs text-n1-text-primary leading-relaxed">
                      <strong className="text-n1-accent-text block mb-1">Explanation:</strong>
                      {item.explanation}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-n1-border bg-n1-surface-recessed px-3 py-2 text-xs">
                      <span className="text-n1-text-muted">
                        Completed review note (live answers are never exported)
                      </span>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={boardRoomInput}
                          onChange={e => setBoardRoomInput(e.target.value.toUpperCase().slice(0, 6))}
                          placeholder="BOARD6"
                          aria-label={`Target board room for Q${idx + 1}`}
                          className="w-24 rounded-md border border-n1-border bg-n1-surface px-2 py-1 font-mono text-xs uppercase text-n1-text-primary"
                        />
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          onClick={async () => {
                            const sticky = duelReviewToBoardStickyElement(item, idx, { x: 140, y: 140 }, 10);
                            const res = await dispatchToBoardRoom({
                              sourceOwner: 'duel-results',
                              roomCode: boardRoomInput,
                              textPayload: sticky.content || item.question,
                              title: `Duel Review Q${idx + 1}`,
                              router,
                            });
                            if (!res.ok) {
                              setBoardHandoffFeedback(res.message || 'Invalid Study Board code.');
                            }
                          }}
                        >
                          Send Q to Study Board
                        </Button>
                      </div>
                      {boardHandoffFeedback && (
                        <p className="w-full text-[11px] text-n1-error-text">{boardHandoffFeedback}</p>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
