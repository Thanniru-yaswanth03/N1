'use client';

import React from 'react';
import Link from 'next/link';
import { ToolDefinition } from '../../types/tool';
import { ToolIcon } from './ToolIcons';
import { Badge } from '../ui/Badge';
import { cn } from '../../lib/utils';

interface ToolCardProps {
  tool: ToolDefinition;
  isFavorite?: boolean;
  onToggleFavorite?: (slug: string) => void;
  layoutMode?: 'grid' | 'list';
  className?: string;
}

export function ToolCard({
  tool,
  isFavorite = false,
  onToggleFavorite,
  layoutMode = 'grid',
  className,
}: ToolCardProps) {
  const categoryColors: Record<string, { bg: string; text: string; border: string }> = {
    developer: {
      bg: 'bg-n1-accent-soft',
      text: 'text-n1-accent-text',
      border: 'border-n1-accent-border',
    },
    text: {
      bg: 'bg-n1-info-soft',
      text: 'text-n1-info-text',
      border: 'border-n1-info-border',
    },
    calculator: {
      bg: 'bg-n1-tools-soft',
      text: 'text-n1-tools',
      border: 'border-n1-tools-border',
    },
    image: {
      bg: 'bg-n1-warning-soft',
      text: 'text-n1-warning-text',
      border: 'border-n1-warning-border',
    },
  };

  const style = categoryColors[tool.category] || {
    bg: 'bg-n1-accent-soft',
    text: 'text-n1-accent-text',
    border: 'border-n1-accent-border',
  };

  if (layoutMode === 'list') {
    return (
      <div
        className={cn(
          'group flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl px-4 py-3.5 transition-colors duration-200',
          'bg-n1-surface border border-n1-border-subtle hover:border-n1-border hover:shadow-n1-sm',
          className
        )}
      >
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <div
            className={cn(
              'flex items-center justify-center w-10 h-10 rounded-lg border shrink-0',
              style.bg,
              style.text,
              style.border
            )}
          >
            <ToolIcon name={tool.icon} className="w-5 h-5" />
          </div>
          <Link href={`/tools/${tool.slug}`} className="min-w-0 flex-1 focus:outline-none">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm sm:text-base font-semibold text-n1-text-primary group-hover:text-n1-tools transition-colors truncate">
                {tool.title}
              </h3>
              {tool.badge && (
                <Badge
                  variant={
                    tool.badge === 'Popular'
                      ? 'gold'
                      : tool.badge === 'New'
                      ? 'primary'
                      : 'outline'
                  }
                  size="sm"
                >
                  {tool.badge}
                </Badge>
              )}
            </div>
            <p className="text-xs text-n1-text-secondary line-clamp-1 mt-0.5">
              {tool.shortDescription}
            </p>
          </Link>
        </div>

        <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0 pl-13 sm:pl-0">
          <span className="text-[11px] font-mono uppercase tracking-wider text-n1-text-muted px-2 py-0.5 rounded bg-n1-surface-recessed border border-n1-border-subtle">
            {tool.category}
          </span>
          {onToggleFavorite && (
            <button
              type="button"
              onClick={e => {
                e.preventDefault();
                e.stopPropagation();
                onToggleFavorite(tool.slug);
              }}
              className={cn(
                'min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-lg border transition-colors duration-200 cursor-pointer focus-ring',
                isFavorite
                  ? 'border-n1-warning-border bg-n1-warning-soft text-n1-warning-text hover:bg-n1-warning/20'
                  : 'border-transparent text-n1-text-muted hover:text-n1-text-secondary hover:bg-n1-surface-raised'
              )}
              title={isFavorite ? 'Remove from favorites' : 'Add to favorites'}
              aria-label={isFavorite ? 'Remove from favorites' : 'Add to favorites'}
            >
              <svg
                className="w-4 h-4"
                fill={isFavorite ? 'currentColor' : 'none'}
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M11.049 2.927c.3-.921 1.603-.921 1.902 0l1.519 4.674a1 1 0 00.95.69h4.915c.969 0 1.371 1.24.588 1.81l-3.976 2.888a1 1 0 00-.363 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.976-2.888a1 1 0 00-1.176 0l-3.976 2.888c-.783.57-1.838-.197-1.538-1.118l1.518-4.674a1 1 0 00-.363-1.118l-3.976-2.888c-.784-.57-.38-1.81.588-1.81h4.914a1 1 0 00.951-.69l1.519-4.674z"
                />
              </svg>
            </button>
          )}
          <Link
            href={`/tools/${tool.slug}`}
            className="min-h-[40px] px-3 rounded-lg bg-n1-surface-raised hover:bg-n1-surface-elevated border border-n1-border text-xs font-semibold text-n1-accent-text inline-flex items-center gap-1 transition-colors focus-ring"
          >
            Open →
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div
      className={cn(
        'group relative flex flex-col justify-between rounded-2xl p-5 transition-all duration-300',
        'bg-n1-surface border border-n1-border-subtle hover:border-n1-border hover:shadow-n1-md',
        className
      )}
    >
      {/* Top Header: Icon + Category + Favorite */}
      <div>
        <div className="flex items-start justify-between gap-3 mb-3">
          <div
            className={cn(
              'flex items-center justify-center w-11 h-11 rounded-xl border transition-transform duration-300 group-hover:scale-105',
              style.bg,
              style.text,
              style.border
            )}
          >
            <ToolIcon name={tool.icon} className="w-5 h-5" />
          </div>

          <div className="flex items-center gap-1.5">
            {tool.badge && (
              <Badge
                variant={
                  tool.badge === 'Popular'
                    ? 'gold'
                    : tool.badge === 'New'
                    ? 'primary'
                    : 'outline'
                }
                size="sm"
              >
                {tool.badge}
              </Badge>
            )}

            {onToggleFavorite && (
              <button
                type="button"
                onClick={e => {
                  e.preventDefault();
                  e.stopPropagation();
                  onToggleFavorite(tool.slug);
                }}
                className={cn(
                  'min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-lg border transition-colors duration-200',
                  isFavorite
                    ? 'border-n1-warning-border bg-n1-warning-soft text-n1-warning-text hover:bg-n1-warning/20'
                    : 'border-transparent text-n1-text-muted hover:text-n1-text-secondary hover:bg-n1-surface-raised'
                )}
                title={isFavorite ? 'Remove from favorites' : 'Add to favorites'}
                aria-label={isFavorite ? 'Remove from favorites' : 'Add to favorites'}
              >
                <svg
                  className="w-4 h-4"
                  fill={isFavorite ? 'currentColor' : 'none'}
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth={2}
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M11.049 2.927c.3-.921 1.603-.921 1.902 0l1.519 4.674a1 1 0 00.95.69h4.915c.969 0 1.371 1.24.588 1.81l-3.976 2.888a1 1 0 00-.363 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.976-2.888a1 1 0 00-1.176 0l-3.976 2.888c-.783.57-1.838-.197-1.538-1.118l1.518-4.674a1 1 0 00-.363-1.118l-3.976-2.888c-.784-.57-.38-1.81.588-1.81h4.914a1 1 0 00.951-.69l1.519-4.674z"
                  />
                </svg>
              </button>
            )}
          </div>
        </div>

        {/* Title and Short Description */}
        <Link href={`/tools/${tool.slug}`} className="block focus:outline-none">
          <h3 className="text-base font-semibold text-n1-text-primary group-hover:text-n1-tools transition-colors line-clamp-1">
            {tool.title}
          </h3>
          <p className="mt-1.5 text-xs text-n1-text-secondary line-clamp-2 leading-relaxed">
            {tool.shortDescription}
          </p>
        </Link>
      </div>

      {/* Footer Link Button */}
      <div className="mt-5 pt-3.5 border-t border-n1-border-subtle flex items-center justify-between">
        <span className="text-[11px] font-medium tracking-wider uppercase text-n1-text-muted">
          {tool.category}
        </span>

        <Link
          href={`/tools/${tool.slug}`}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-n1-accent-text group-hover:underline transition-colors"
        >
          <span>Open Tool</span>
          <svg
            className="w-3.5 h-3.5 transition-transform duration-200 group-hover:translate-x-0.5"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={2}
          >
            <path strokeLinecap="round" strokeLinejoin="round" d="M14 5l7 7m0 0l-7 7m7-7H3" />
          </svg>
        </Link>
      </div>
    </div>
  );
}
