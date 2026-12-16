'use client';

import React, { useState, useEffect, useRef } from 'react';
import { BoardChatMessage, ConnectedBoardUser } from '@n1/shared';

export interface BoardChatDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  messages: BoardChatMessage[];
  currentUser: ConnectedBoardUser | null;
  onSendMessage: (text: string) => void;
  onRetrySendMessage?: (msg: BoardChatMessage) => void;
  onSendReaction: (emoji: string) => void;
  handRaised: boolean;
  onToggleRaiseHand: () => void;
  isAdmin?: boolean;
  onKickUser?: (userId: string) => void;
}

const QUICK_REACTIONS = ['👏', '👍', '❤️', '💡', '🔥', '🎉', '😂', '🙌'];

export function BoardChatDrawer({
  isOpen,
  onClose,
  messages,
  currentUser,
  onSendMessage,
  onRetrySendMessage,
  onSendReaction,
  handRaised,
  onToggleRaiseHand,
  isAdmin = false,
  onKickUser,
}: BoardChatDrawerProps) {
  const [inputText, setInputText] = useState('');
  const [confirmKickUserId, setConfirmKickUserId] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  // Auto-scroll to bottom on new message
  useEffect(() => {
    if (isOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isOpen]);

  // Focus input when drawer opens
  useEffect(() => {
    if (!isOpen) return undefined;
    const timer = setTimeout(() => inputRef.current?.focus(), 150);
    return () => clearTimeout(timer);
  }, [isOpen]);

  const handleSend = (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = inputText.trim();
    if (!trimmed) return;
    onSendMessage(trimmed);
    setInputText('');
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Classroom Chat and Q&A"
      className="fixed inset-0 z-50 flex justify-end bg-n1-backdrop backdrop-blur-xs animate-in fade-in duration-200"
      onClick={e => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full sm:w-[380px] md:w-[420px] h-[100dvh] max-h-[100dvh] bg-n1-surface border-l border-n1-border shadow-2xl flex flex-col animate-in slide-in-from-right duration-200 select-none overflow-hidden text-n1-text-primary">
        {/* Header */}
        <div className="p-3 pt-[calc(0.75rem+env(safe-area-inset-top,0px))] sm:p-4 border-b border-n1-border-subtle flex items-center justify-between bg-n1-surface-raised">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-n1-board-soft border border-n1-board-border flex items-center justify-center text-n1-board font-bold text-sm">
              💬
            </div>
            <div>
              <h2 className="text-sm font-bold text-n1-text-primary flex items-center gap-2">
                <span>Classroom Chat & Q&A</span>
                <span className="px-2 py-0.2 rounded-full text-[11px] font-mono bg-n1-board-soft text-n1-board border border-n1-board-border font-semibold">
                  {messages.length}
                </span>
              </h2>
              <p className="text-[11px] text-n1-text-muted">
                Live messages and quick questions
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {/* Raise Hand Button in Chat Header */}
            <button
              type="button"
              onClick={onToggleRaiseHand}
              title={handRaised ? 'Lower your hand' : 'Raise hand to ask question'}
              className={`px-2.5 py-1.5 min-h-[36px] rounded-xl text-xs font-semibold border transition-all flex items-center gap-1.5 ${
                handRaised
                  ? 'bg-n1-warning-soft text-n1-warning-text border-n1-warning-border shadow-sm animate-pulse'
                  : 'bg-n1-surface hover:bg-n1-surface-overlay text-n1-text-secondary border-n1-border'
              }`}
            >
              <span>✋</span>
              <span className="hidden xs:inline">{handRaised ? 'Hand Raised' : 'Raise Hand'}</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close chat"
              className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded-lg text-n1-text-muted hover:text-n1-text-primary hover:bg-n1-surface-overlay transition-colors"
            >
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
        </div>

        {/* Quick Emoji Reaction Bar (Zoom-style) */}
        <div className="px-3 py-2 border-b border-n1-border-subtle bg-n1-surface-recessed flex items-center justify-between gap-1">
          <span className="text-[10px] font-mono uppercase tracking-wider text-n1-text-muted shrink-0">
            Reactions:
          </span>
          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar py-0.5">
            {QUICK_REACTIONS.map(emoji => (
              <button
                key={emoji}
                type="button"
                onClick={() => onSendReaction(emoji)}
                title={`React with ${emoji}`}
                className="w-8 h-8 rounded-lg hover:bg-n1-surface-raised active:scale-125 transition-transform flex items-center justify-center text-base"
              >
                {emoji}
              </button>
            ))}
          </div>
        </div>

        {/* Message Stream */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-4 space-y-3 select-text">
          {messages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center p-6 text-n1-text-muted space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-n1-board-soft border border-n1-board-border flex items-center justify-center text-2xl">
                💬
              </div>
              <div className="space-y-1">
                <div className="text-sm font-semibold text-n1-text-primary">No messages yet</div>
                <p className="text-xs max-w-xs">
                  Ask a question, share notes, or send reactions to interact with teacher and peers.
                </p>
              </div>
              <div className="flex items-center gap-1.5 pt-2">
                {QUICK_REACTIONS.slice(0, 4).map(emoji => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => onSendReaction(emoji)}
                    className="px-2.5 py-1 rounded-lg bg-n1-surface-raised hover:bg-n1-surface-overlay text-sm border border-n1-border active:scale-110 transition-transform"
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map(msg => {
              const isSelf = msg.userId === currentUser?.id;
              const isOwner = msg.isOwner;
              const isAuthorAdmin = msg.role === 'admin' || isOwner;

              const timeStr = new Date(msg.timestamp).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
              });

              return (
                <div
                  key={msg.id}
                  className={`flex items-start gap-2.5 ${isSelf ? 'flex-row-reverse' : ''}`}
                >
                  {/* User Avatar */}
                  <div
                    style={{ backgroundColor: msg.userColor || '#00f0ff' }}
                    className="w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold text-[#0e111b] uppercase shrink-0 ring-1 ring-n1-border shadow-sm mt-0.5"
                    title={msg.userName}
                  >
                    {msg.userName.charAt(0)}
                  </div>

                  {/* Message Bubble */}
                  <div
                    className={`max-w-[82%] rounded-2xl p-2.5 text-xs shadow-sm space-y-1 text-n1-text-primary ${
                      isSelf
                        ? 'bg-n1-board-soft border border-n1-board-border rounded-tr-none'
                        : isAuthorAdmin
                        ? 'bg-n1-accent-soft border border-n1-accent-border rounded-tl-none'
                        : 'bg-n1-surface-raised border border-n1-border-subtle rounded-tl-none'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 justify-between">
                      <div className="flex items-center gap-1 truncate">
                        <span className="font-semibold text-n1-text-primary truncate text-[11px]">
                          {msg.userName}
                        </span>
                        {isSelf && (
                          <span className="text-[9px] font-mono text-n1-board bg-n1-board-soft px-1 rounded">
                            You
                          </span>
                        )}
                        {isOwner ? (
                          <span className="text-[9px] font-extrabold text-n1-warning-text bg-n1-warning-soft px-1.5 py-0.2 rounded border border-n1-warning-border shadow-xs">
                            👑 Host
                          </span>
                        ) : msg.role === 'admin' ? (
                          <span className="text-[9px] font-bold text-n1-board bg-n1-board-soft px-1 rounded border border-n1-board-border">
                            🛡️ Co-Host
                          </span>
                        ) : null}
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {isAdmin && !isSelf && !isOwner && onKickUser && (
                          confirmKickUserId === msg.userId ? (
                            <span className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  onKickUser(msg.userId);
                                  setConfirmKickUserId(null);
                                }}
                                className="text-[9px] text-n1-accent-fg px-1.5 py-0.5 rounded bg-n1-error hover:bg-n1-error/90 border border-n1-error-border font-bold transition-colors"
                              >
                                Confirm Kick
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmKickUserId(null)}
                                className="text-[9px] text-n1-text-secondary hover:text-n1-text-primary px-1.5 py-0.5 rounded bg-n1-surface-overlay transition-colors"
                              >
                                Cancel
                              </button>
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmKickUserId(msg.userId)}
                              title={`Kick ${msg.userName}`}
                              className="text-[9px] text-n1-error-text hover:text-n1-accent-fg px-1.5 py-0.5 rounded bg-n1-error-soft hover:bg-n1-error border border-n1-error-border transition-all font-semibold"
                            >
                              🚫 Kick
                            </button>
                          )
                        )}
                        <span className="text-[9px] text-n1-text-muted font-mono">
                          {timeStr}
                        </span>
                      </div>
                    </div>

                    <div className="whitespace-pre-wrap break-words leading-relaxed">
                      {msg.text}
                    </div>

                    {/* Status indicator for sending/sent/failed */}
                    {isSelf && msg.status && (
                      <div className="flex items-center justify-end gap-1 text-[9px] pt-0.5">
                        {msg.status === 'sending' && (
                          <span className="text-n1-board flex items-center gap-1 font-mono">
                            <span className="w-1.5 h-1.5 rounded-full bg-n1-board animate-pulse" />
                            sending...
                          </span>
                        )}
                        {msg.status === 'failed' && (
                          <div className="flex items-center gap-1.5 text-n1-error-text font-medium">
                            <span>⚠️ Failed</span>
                            {onRetrySendMessage && (
                              <button
                                type="button"
                                onClick={() => onRetrySendMessage(msg)}
                                className="underline hover:text-n1-text-primary font-bold cursor-pointer"
                              >
                                Retry
                              </button>
                            )}
                          </div>
                        )}
                        {msg.status === 'sent' && (
                          <span className="text-n1-board font-mono" title="Sent">
                            ✓
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Input Bar */}
        <form
          onSubmit={handleSend}
          className="p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] border-t border-n1-border-subtle bg-n1-surface-raised flex items-center gap-2"
        >
          <input
            ref={inputRef}
            type="text"
            value={inputText}
            onChange={e => setInputText(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Type a message or question..."
            maxLength={1000}
            className="flex-1 px-3 py-2 min-h-[40px] rounded-xl bg-n1-surface-recessed border border-n1-border text-n1-text-primary placeholder-n1-text-muted text-xs focus:outline-none focus:border-n1-board transition-all"
          />

          <button
            type="submit"
            disabled={!inputText.trim()}
            title="Send Message (Enter)"
            className="px-3.5 py-2 min-h-[40px] rounded-xl bg-n1-accent hover:bg-n1-accent-hover disabled:opacity-40 text-n1-accent-fg font-bold text-xs transition-all flex items-center justify-center shrink-0 shadow-sm"
          >
            <span>Send</span>
          </button>
        </form>
      </div>
    </div>
  );
}
