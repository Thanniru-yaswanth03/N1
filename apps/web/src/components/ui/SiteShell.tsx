'use client';

import React from 'react';
import { usePathname } from 'next/navigation';
import { BrandLogo } from '../brand/BrandLogo';
import { TOOLS } from '../../lib/tools-data';
import { PageTransition } from '../motion/PageTransition';

function isFullscreenBoardRoom(pathname: string | null): boolean {
  return Boolean(pathname?.startsWith('/board/') && pathname !== '/board');
}

/**
 * Route-aware main landmark shell that removes global navbar top/bottom offsets
 * inside full-viewport Study Board rooms while keeping semantic `<main>` unique.
 */
export function MainShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isBoardRoom = isFullscreenBoardRoom(pathname);

  return (
    <main
      id="main-content"
      tabIndex={-1}
      className={isBoardRoom ? 'flex-1 min-h-[100dvh] outline-none' : 'flex-1 pt-24 pb-16 outline-none'}
    >
      {isBoardRoom ? children : <PageTransition>{children}</PageTransition>}
    </main>
  );
}

/**
 * Global semantic footer omitted inside full-viewport Study Board rooms so
 * collaborative canvas overlays never sit atop footer links.
 */
export function SiteFooter() {
  const pathname = usePathname();
  if (isFullscreenBoardRoom(pathname)) {
    return null;
  }

  return (
    <footer className="border-t border-n1-border bg-n1-surface-recessed/70 pt-12 pb-8 px-4 sm:px-6">
      <div className="max-w-[1120px] mx-auto">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-8 mb-10">
          {/* Brand & Mission */}
          <div className="md:col-span-1 space-y-3">
            <BrandLogo size="md" />
            <p className="text-xs text-n1-text-secondary leading-relaxed">
              Zero-account workspace for ephemeral transfers, live whiteboards, 1v1 duels,
              and browser-local developer tools.
            </p>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-n1-surface border border-n1-border text-[11px] text-n1-text-secondary font-mono">
              <span className="w-1.5 h-1.5 rounded-full bg-n1-success" aria-hidden="true" />
              <span>Ephemeral Storage • Auto Wipe</span>
            </div>
          </div>

          {/* Column 1: Products */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-n1-text-primary">
              Products
            </h3>
            <ul className="space-y-2 text-xs text-n1-text-secondary">
              <li>
                <a href="/drop" className="hover:text-n1-accent-text transition-colors">
                  Ephemeral Drop
                </a>
              </li>
              <li>
                <a href="/tools" className="hover:text-n1-accent-text transition-colors">
                  Developer Toolbox ({TOOLS.length})
                </a>
              </li>
              <li>
                <a href="/board" className="hover:text-n1-accent-text transition-colors">
                  Collaborative Whiteboard
                </a>
              </li>
              <li>
                <a href="/duel" className="hover:text-n1-accent-text transition-colors">
                  1v1 Quiz Battles
                </a>
              </li>
            </ul>
          </div>

          {/* Column 2: Security & Privacy */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-n1-text-primary">
              Security &amp; Privacy
            </h3>
            <ul className="space-y-2 text-xs text-n1-text-secondary">
              <li>
                <a href="/privacy" className="hover:text-n1-accent-text transition-colors">
                  Privacy Policy
                </a>
              </li>
              <li>
                <a href="/terms" className="hover:text-n1-accent-text transition-colors">
                  Terms of Service
                </a>
              </li>
              <li className="flex items-center gap-1.5 text-n1-text-secondary">
                <span className="text-n1-success-text" aria-hidden="true">
                  ✓
                </span>
                <span>Physical Disk Expunging</span>
              </li>
              <li className="flex items-center gap-1.5 text-n1-text-secondary">
                <span className="text-n1-success-text" aria-hidden="true">
                  ✓
                </span>
                <span>Salted bcryptjs Passphrases</span>
              </li>
            </ul>
          </div>

          {/* Column 3: Resources & Admin */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-n1-text-primary">
              Resources
            </h3>
            <ul className="space-y-2 text-xs text-n1-text-secondary">
              <li>
                <a href="/help" className="hover:text-n1-accent-text transition-colors">
                  Help &amp; Documentation
                </a>
              </li>
              <li>
                <a href="/design-system" className="hover:text-n1-text-primary transition-colors">
                  Design System Showcase
                </a>
              </li>
              <li>
                <a href="/admin/login" className="hover:text-n1-text-primary transition-colors">
                  Moderation Console
                </a>
              </li>
              <li>
                <span className="text-n1-text-muted">Status: Operational</span>
              </li>
            </ul>
          </div>
        </div>

        <div className="pt-6 border-t border-n1-border-subtle flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-n1-text-muted text-center sm:text-left">
          <p>© 2026 N1 Platform. Built for privacy, speed, and anonymity.</p>
          <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-4">
            <a href="/privacy" className="hover:text-n1-text-primary transition-colors">
              Privacy Policy
            </a>
            <span aria-hidden="true">·</span>
            <a href="/terms" className="hover:text-n1-text-primary transition-colors">
              Terms of Service
            </a>
            <span aria-hidden="true">·</span>
            <span>Self-Destructing by Design</span>
          </div>
        </div>
      </div>
    </footer>
  );
}
