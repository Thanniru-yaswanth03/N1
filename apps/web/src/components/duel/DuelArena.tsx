'use client';

import React, { useState, useEffect } from 'react';
import { DuelClientQuestion, DuelPlayer, DUEL_CATEGORIES } from '@n1/shared';
import { MotionReveal } from '../motion/MotionPrimitives';

interface DuelArenaProps {
  questions: DuelClientQuestion[];
  matchDurationSeconds: number;
  endsAt: string;
  currentUser: DuelPlayer;
  opponent: DuelPlayer | null;
  onAnswerSubmit: (questionIndex: number, selectedOption: number) => void;
  lastAnswerResult: {
    questionIndex: number;
    selectedOption: number;
    isCorrect: boolean;
    scoreEarned: number;
    totalScore: number;
    nextQuestionIndex: number;
  } | null;
}

export function DuelArena({
  questions,
  matchDurationSeconds,
  endsAt,
  currentUser,
  opponent,
  onAnswerSubmit,
  lastAnswerResult,
}: DuelArenaProps) {
  const [secondsRemaining, setSecondsRemaining] = useState<number>(matchDurationSeconds);
  const [currentQuestionIdx, setCurrentQuestionIdx] = useState<number>(currentUser.currentQuestionIndex || 0);
  const [selectedOption, setSelectedOption] = useState<number | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [showFeedback, setShowFeedback] = useState<boolean>(false);

  // Synchronized countdown timer based on authoritative endsAt timestamp
  useEffect(() => {
    const targetTime = new Date(endsAt).getTime();

    const updateTimer = () => {
      const now = Date.now();
      const diffSec = Math.max(0, Math.ceil((targetTime - now) / 1000));
      setSecondsRemaining(diffSec);
    };

    updateTimer();
    const interval = setInterval(updateTimer, 500);
    return () => clearInterval(interval);
  }, [endsAt]);

  // When answer result arrives from server
  useEffect(() => {
    if (lastAnswerResult && lastAnswerResult.questionIndex === currentQuestionIdx) {
      setShowFeedback(true);
      const timer = setTimeout(() => {
        setShowFeedback(false);
        setSelectedOption(null);
        setIsSubmitting(false);
        setCurrentQuestionIdx(lastAnswerResult.nextQuestionIndex);
      }, 750);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [lastAnswerResult, currentQuestionIdx]);

  const currentQuestion = questions[currentQuestionIdx];
  const isFinished = currentQuestionIdx >= questions.length;
  const categoryMeta = currentQuestion ? DUEL_CATEGORIES.find(c => c.id === currentQuestion.category) : null;

  const handleSelectOption = (idx: number) => {
    if (isSubmitting || showFeedback || isFinished || secondsRemaining <= 0) return;
    setSelectedOption(idx);
    setIsSubmitting(true);
    onAnswerSubmit(currentQuestionIdx, idx);
  };

  // Keyboard shortcut listener (1-4 and A-D)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (isSubmitting || showFeedback || isFinished) return;
      if (e.key === '1' || e.key === 'a' || e.key === 'A') handleSelectOption(0);
      if (e.key === '2' || e.key === 'b' || e.key === 'B') handleSelectOption(1);
      if (e.key === '3' || e.key === 'c' || e.key === 'C') handleSelectOption(2);
      if (e.key === '4' || e.key === 'd' || e.key === 'D') handleSelectOption(3);
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isSubmitting, showFeedback, isFinished, currentQuestionIdx]);

  // Timer color calculation
  const timerPercent = Math.max(
    0,
    Math.min(100, (secondsRemaining / Math.max(1, matchDurationSeconds)) * 100)
  );
  const isTimerCritical = secondsRemaining <= 10;
  const isTimerWarning = secondsRemaining <= 25 && !isTimerCritical;

  const timerColor = isTimerCritical
    ? 'text-n1-error-text'
    : isTimerWarning
      ? 'text-n1-warning-text'
      : 'text-n1-accent-text';

  const userScore = lastAnswerResult?.totalScore ?? currentUser.score;
  const oppScore = opponent?.score ?? 0;

  return (
    <div className="max-w-4xl mx-auto px-4 py-4 space-y-5 animate-fade-in">
      {/* Top Arena Header: Head-to-Head & Synchronized Timer */}
      <div className="bg-n1-surface border border-n1-border rounded-xl p-3.5 sm:p-5 shadow-sm">
        <div className="flex items-center justify-between gap-2 sm:gap-4">
          {/* User Score Card */}
          <div className="flex items-center gap-2 sm:gap-3 flex-1 min-w-0">
            <div className="w-9 h-9 sm:w-12 sm:h-12 rounded-lg bg-n1-accent-soft border border-n1-accent-border flex items-center justify-center text-n1-accent-text font-bold text-sm sm:text-lg shrink-0">
              {currentUser.name.charAt(0).toUpperCase()}
            </div>
            <div className="min-w-0">
              <div className="text-[11px] sm:text-xs text-n1-text-secondary font-medium truncate max-w-[80px] sm:max-w-[160px]">
                {currentUser.name} (You)
              </div>
              <div className="text-base sm:text-2xl font-display font-bold text-n1-accent-text type-stat">
                {userScore} <span className="text-[10px] sm:text-xs font-normal text-n1-text-muted">pts</span>
              </div>
            </div>
          </div>

          {/* Synchronized Circular Timer */}
          <div className="flex flex-col items-center justify-center shrink-0">
            <div className="relative w-12 h-12 sm:w-20 sm:h-20 flex items-center justify-center">
              <svg className="w-full h-full -rotate-90 transform" viewBox="0 0 36 36" aria-hidden="true">
                <path
                  className="text-n1-border"
                  strokeWidth="3.2"
                  stroke="currentColor"
                  fill="none"
                  d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                />
                <path
                  className={`transition-all duration-300 ${timerColor}`}
                  strokeDasharray={`${timerPercent}, 100`}
                  strokeWidth="3.2"
                  strokeLinecap="round"
                  stroke="currentColor"
                  fill="none"
                  d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                />
              </svg>
              <div className={`absolute text-center type-stat font-bold text-sm sm:text-xl ${timerColor}`}>
                {secondsRemaining}s
              </div>
            </div>
            <div className="flex items-center gap-1 px-2 py-0.5 rounded bg-n1-error-soft border border-n1-error-border text-[9px] sm:text-[10px] font-mono font-bold uppercase tracking-wider text-n1-error-text mt-1">
              <span className="w-1.5 h-1.5 rounded-full bg-n1-error" aria-hidden="true" />
              LIVE
            </div>
          </div>

          {/* Opponent Score Card */}
          <div className="flex items-center gap-2 sm:gap-3 flex-1 justify-end text-right min-w-0">
            <div className="min-w-0">
              <div className="text-[11px] sm:text-xs text-n1-text-secondary font-medium truncate max-w-[80px] sm:max-w-[160px]">
                {opponent?.name || 'Rival'}
              </div>
              <div className="text-base sm:text-2xl font-display font-bold text-n1-duel type-stat">
                {oppScore} <span className="text-[10px] sm:text-xs font-normal text-n1-text-muted">pts</span>
              </div>
            </div>
            <div className="w-9 h-9 sm:w-12 sm:h-12 rounded-lg bg-n1-duel-soft border border-n1-duel-border flex items-center justify-center text-n1-duel font-bold text-sm sm:text-lg shrink-0">
              {opponent?.name ? opponent.name.charAt(0).toUpperCase() : 'R'}
            </div>
          </div>
        </div>

        {/* Progress Comparison Bar */}
        <div className="mt-4 pt-3 border-t border-n1-border-subtle flex items-center justify-between text-xs text-n1-text-secondary type-stat">
          <div>
            Question <span className="text-n1-text-primary font-bold">{Math.min(questions.length, currentQuestionIdx + 1)}</span> / {questions.length}
          </div>
          <div>
            Rival: <span className="text-n1-text-primary font-bold">{opponent?.currentQuestionIndex || 0}</span> / {questions.length} answered
          </div>
        </div>
      </div>

      {/* Main Arena Content Area */}
      {isFinished ? (
        <div className="bg-n1-surface border border-n1-border rounded-xl p-8 sm:p-12 text-center space-y-4 shadow-sm">
          <div className="w-14 h-14 mx-auto rounded-xl bg-n1-accent-soft border border-n1-accent-border flex items-center justify-center text-n1-accent-text text-2xl font-bold">
            ✓
          </div>
          <h2 className="type-title text-n1-text-primary">All Questions Completed!</h2>
          <p className="text-n1-text-secondary text-sm max-w-md mx-auto">
            Answered every question with a score of{' '}
            <strong className="text-n1-accent-text">{userScore} pts</strong>. Waiting for rival completion or clock end.
          </p>
          <div className="inline-flex items-center gap-2 text-xs font-mono text-n1-text-muted type-stat">
            <span className="w-2 h-2 rounded-full bg-n1-accent" aria-hidden="true" />
            Match ends in {secondsRemaining}s
          </div>
        </div>
      ) : currentQuestion ? (
        <div className="bg-n1-surface border border-n1-border rounded-xl p-5 sm:p-8 space-y-6 shadow-sm">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-md text-xs font-semibold border border-n1-duel-border bg-n1-duel-soft text-n1-duel">
                {categoryMeta?.name || currentQuestion.category}
              </span>
              <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-n1-surface-raised text-n1-text-secondary border border-n1-border capitalize">
                {currentQuestion.difficulty}
              </span>
            </div>
            <div className="text-xs font-mono text-n1-text-muted type-stat">
              Q{currentQuestionIdx + 1}
            </div>
          </div>

          <h3 className="text-lg sm:text-xl font-display font-bold text-n1-text-primary leading-snug break-words">
            {currentQuestion.question}
          </h3>

          {currentQuestion.codeSnippet && (
            <div className="bg-n1-editor-bg border border-n1-border rounded-lg p-3.5 sm:p-4 overflow-x-auto text-xs sm:text-sm font-mono text-n1-text-primary leading-relaxed">
              <pre className="whitespace-pre-wrap break-words">{currentQuestion.codeSnippet}</pre>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
            {currentQuestion.options.map((optionText, optIdx) => {
              const isSelected = selectedOption === optIdx;
              const optionLetters = ['A', 'B', 'C', 'D'];

              let optionStyle =
                'bg-n1-surface-recessed border-n1-border hover:border-n1-border-strong hover:bg-n1-surface-raised text-n1-text-primary';

              if (showFeedback && isSelected && lastAnswerResult) {
                optionStyle = lastAnswerResult.isCorrect
                  ? 'bg-n1-success-soft border-n1-success text-n1-success-text ring-1 ring-n1-success'
                  : 'bg-n1-error-soft border-n1-error text-n1-error-text ring-1 ring-n1-error';
              } else if (isSelected) {
                optionStyle = 'bg-n1-accent-soft border-n1-accent text-n1-accent-text ring-1 ring-n1-accent';
              }

              return (
                <button
                  key={optIdx}
                  type="button"
                  onClick={() => handleSelectOption(optIdx)}
                  disabled={isSubmitting || showFeedback}
                  className={`flex items-start gap-3 p-4 min-h-[52px] rounded-xl border text-left transition-colors focus-ring cursor-pointer ${optionStyle}`}
                >
                  <span className="w-6 h-6 rounded-md bg-n1-surface border border-n1-border flex items-center justify-center text-xs font-mono font-bold text-n1-text-secondary shrink-0 mt-0.5">
                    {optionLetters[optIdx]}
                  </span>
                  <span className="text-sm font-medium leading-relaxed flex-1 min-w-0 break-words">{optionText}</span>

                  {showFeedback && isSelected && lastAnswerResult && (
                    <MotionReveal delay={0}>
                      <span
                        className={`text-xs font-bold px-2 py-0.5 rounded border shrink-0 type-stat inline-block ${
                          lastAnswerResult.isCorrect
                            ? 'bg-n1-success-soft text-n1-success-text border-n1-success-border'
                            : 'bg-n1-error-soft text-n1-error-text border-n1-error-border'
                        }`}
                      >
                        {lastAnswerResult.isCorrect ? `+${lastAnswerResult.scoreEarned}` : '+0'}
                      </span>
                    </MotionReveal>
                  )}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-n1-text-muted pt-2 border-t border-n1-border-subtle">
            <span>Tip: Press keys 1–4 or A–D for instant answer submission</span>
            <span>Speed bonus awards up to +50 pts</span>
          </div>
        </div>
      ) : null}
    </div>
  );
}
