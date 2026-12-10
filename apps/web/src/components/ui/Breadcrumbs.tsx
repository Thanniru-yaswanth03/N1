'use client';

import React from 'react';
import Link from 'next/link';
import { cn } from '../../lib/utils';

export interface BreadcrumbItem {
  label: string;
  href?: string;
  active?: boolean;
}

export interface BreadcrumbsProps {
  items: BreadcrumbItem[];
  className?: string;
}

export function Breadcrumbs({ items, className }: BreadcrumbsProps) {
  if (!items || items.length === 0) return null;

  const effectiveItems =
    items[0]?.label.toLowerCase() === 'home' || items[0]?.href === '/'
      ? items.slice(1)
      : items;

  return (
    <nav
      aria-label="Breadcrumb"
      className={cn('flex items-center max-w-full min-w-0 text-xs font-medium text-n1-text-secondary', className)}
    >
      <ol className="flex flex-wrap items-center gap-x-1.5 gap-y-1 min-w-0">
        <li className="shrink-0">
          <Link
            href="/"
            aria-label="Home"
            className="hover:text-n1-text-primary transition-colors inline-flex items-center gap-1 focus-ring rounded px-1 py-0.5"
          >
            <svg className="w-3.5 h-3.5 text-n1-text-muted shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6" />
            </svg>
            <span className="sr-only sm:not-sr-only">Home</span>
          </Link>
        </li>
        {effectiveItems.map((item, index) => {
          const isLast = index === effectiveItems.length - 1 || item.active;

          return (
            <li key={`${item.label}-${index}`} className="flex items-center gap-1.5 min-w-0">
              <span className="text-n1-text-muted select-none shrink-0" aria-hidden="true">
                /
              </span>
              {isLast || !item.href ? (
                <span
                  className="text-n1-text-primary font-semibold truncate max-w-[160px] sm:max-w-xs"
                  aria-current={isLast ? 'page' : undefined}
                >
                  {item.label}
                </span>
              ) : (
                <Link
                  href={item.href}
                  className="hover:text-n1-text-primary transition-colors truncate max-w-[120px] sm:max-w-none focus-ring rounded px-1 py-0.5"
                >
                  {item.label}
                </Link>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
