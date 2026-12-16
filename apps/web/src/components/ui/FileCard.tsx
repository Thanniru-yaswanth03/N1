'use client';

import React from 'react';
import { formatBytes, cn } from '../../lib/utils';
import { Badge } from './Badge';

export interface FileCardProps {
  name: string;
  sizeBytes: number;
  mimeType?: string;
  status?: 'ready' | 'uploading' | 'error';
  progress?: number;
  onDownload?: () => void;
  onDelete?: () => void;
  className?: string;
}

function getFileIcon(extension: string) {
  const ext = extension.toLowerCase();

  if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'heic', 'heif', 'avif', 'tiff'].includes(ext)) {
    return (
      <svg className="w-5 h-5 text-n1-accent-text" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
      </svg>
    );
  }

  if (['zip', 'rar', '7z', 'tar', 'gz'].includes(ext)) {
    return (
      <svg className="w-5 h-5 text-n1-warning-text" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M5 8h14M5 8a2 2 0 110-4h14a2 2 0 110 4M5 8v10a2 2 0 002 2h10a2 2 0 002-2V8m-9 4h4" />
      </svg>
    );
  }

  if (['ts', 'tsx', 'js', 'jsx', 'json', 'py', 'go', 'rs', 'html', 'css'].includes(ext)) {
    return (
      <svg className="w-5 h-5 text-n1-board" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4" />
      </svg>
    );
  }

  return (
    <svg className="w-5 h-5 text-n1-text-secondary" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
    </svg>
  );
}

export function FileCard({
  name,
  sizeBytes,
  status = 'ready',
  progress,
  onDownload,
  onDelete,
  className,
}: FileCardProps) {
  const extension = name.includes('.') ? name.split('.').pop() || 'FILE' : 'FILE';

  return (
    <div
      className={cn(
        'group relative flex items-center justify-between p-3.5 rounded-xl bg-n1-surface border border-n1-border transition-colors duration-150 hover:border-n1-border-strong',
        className
      )}
    >
      <div className="flex items-center gap-3 min-w-0 flex-1 pr-3">
        <div className="w-10 h-10 rounded-lg bg-n1-surface-recessed border border-n1-border-subtle flex items-center justify-center shrink-0">
          {getFileIcon(extension)}
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-sm font-semibold text-n1-text-primary truncate block" title={name}>
              {name}
            </span>
            <Badge variant="muted" size="sm" className="uppercase font-mono shrink-0">
              {extension}
            </Badge>
          </div>

          <div className="flex items-center gap-2 mt-0.5 text-xs text-n1-text-muted type-stat">
            <span>{formatBytes(sizeBytes)}</span>
            {status === 'uploading' && (
              <span className="text-n1-accent-text font-medium">
                Uploading {progress !== undefined ? `${progress}%` : ''}
              </span>
            )}
            {status === 'error' && <span className="text-n1-error-text font-medium">Failed</span>}
          </div>
        </div>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        {onDownload && status === 'ready' && (
          <button
            type="button"
            onClick={onDownload}
            aria-label={`Download ${name}`}
            className="min-w-[36px] min-h-[36px] p-2 inline-flex items-center justify-center text-n1-text-secondary hover:text-n1-text-primary hover:bg-n1-surface-raised rounded-lg transition-colors focus-ring cursor-pointer"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
            </svg>
          </button>
        )}

        {onDelete && (
          <button
            type="button"
            onClick={onDelete}
            aria-label={`Delete ${name}`}
            className="min-w-[36px] min-h-[36px] p-2 inline-flex items-center justify-center text-n1-text-muted hover:text-n1-error-text hover:bg-n1-error-soft rounded-lg transition-colors focus-ring cursor-pointer"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
            </svg>
          </button>
        )}
      </div>
    </div>
  );
}
