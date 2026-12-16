'use client';

import React from 'react';
import { cn } from '../../lib/utils';

export interface WorkspacePanelProps {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}

export function WorkspacePanel({
  title,
  subtitle,
  actions,
  children,
  className,
}: WorkspacePanelProps) {
  return (
    <section
      className={cn(
        'rounded-xl border border-n1-border bg-n1-surface shadow-sm overflow-hidden flex flex-col',
        className
      )}
    >
      <header className="px-4 py-3 bg-n1-surface-raised border-b border-n1-border-subtle flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-sm font-display font-bold text-n1-text-primary truncate">{title}</h3>
          {subtitle && <p className="text-[11px] text-n1-text-secondary truncate">{subtitle}</p>}
        </div>
        {actions && <div className="flex items-center gap-2 shrink-0">{actions}</div>}
      </header>
      <div className="p-4 flex-1 min-w-0">{children}</div>
    </section>
  );
}
