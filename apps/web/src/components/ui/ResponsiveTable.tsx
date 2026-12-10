'use client';

import React from 'react';
import { cn } from '../../lib/utils';

export interface TableColumn<T> {
  key: string;
  header: string;
  align?: 'left' | 'right';
  render: (row: T) => React.ReactNode;
}

export interface ResponsiveTableProps<T> {
  columns: TableColumn<T>[];
  rows: T[];
  rowKey: (row: T, index: number) => string;
  caption?: string;
  className?: string;
}

export function ResponsiveTable<T>({
  columns,
  rows,
  rowKey,
  caption,
  className,
}: ResponsiveTableProps<T>) {
  return (
    <div className={cn('w-full rounded-xl border border-n1-border bg-n1-surface overflow-hidden', className)}>
      <div className="w-full overflow-x-auto">
        <table className="w-full border-collapse text-left text-xs sm:text-sm">
          {caption && <caption className="sr-only">{caption}</caption>}
          <thead className="bg-n1-surface-raised border-b border-n1-border">
            <tr>
              {columns.map(col => (
                <th
                  key={col.key}
                  scope="col"
                  className={cn(
                    'px-4 py-3 font-semibold text-n1-text-secondary whitespace-nowrap',
                    col.align === 'right' ? 'text-right' : 'text-left'
                  )}
                >
                  {col.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-n1-border-subtle">
            {rows.map((row, idx) => (
              <tr key={rowKey(row, idx)} className="hover:bg-n1-surface-recessed/60 transition-colors">
                {columns.map(col => (
                  <td
                    key={col.key}
                    className={cn(
                      'px-4 py-3 text-n1-text-primary',
                      col.align === 'right' ? 'text-right type-stat' : 'text-left'
                    )}
                  >
                    {col.render(row)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
