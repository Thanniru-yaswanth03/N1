'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '../../lib/utils';
import { useShell } from './ShellProvider';

const NAV_ITEMS = [
  {
    href: '/',
    label: 'Home',
    match: (p: string) => p === '/',
    iconPath: 'M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6',
  },
  {
    href: '/drop',
    label: 'Drop',
    match: (p: string) => p === '/drop' || p.startsWith('/drop/') || p.startsWith('/d/'),
    iconPath: 'M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12',
  },
  {
    href: '/board',
    label: 'Board',
    match: (p: string) => p === '/board',
    iconPath: 'M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z',
  },
  {
    href: '/duel',
    label: 'Duel',
    match: (p: string) => p === '/duel',
    iconPath: 'M13 10V3L4 14h7v7l9-11h-7z',
  },
  {
    href: '/tools',
    label: 'Tools',
    match: (p: string) => p === '/tools',
    iconPath: 'M14.7 6.3a1 1 0 000 1.4l1.6 1.6a1 1 0 001.4 0l3.77-3.77a6 6 0 01-7.94 7.94l-6.91 6.91a2.12 2.12 0 01-3-3l6.91-6.91a6 6 0 017.94-7.94l-3.76 3.76z',
  },
];

/**
 * Compact, safe-area-aware bottom navigation dock for small screens (`< md`).
 * Automatically omitted in focused Board rooms, Duel matches, Tool editors, short landscape viewports,
 * and while mobile virtual keyboards are open on text inputs.
 */
export function MobileBottomNav() {
  const pathname = usePathname() || '/';
  const { mobileDrawerOpen } = useShell();
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const [isSmallScreen, setIsSmallScreen] = useState(true);

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)');
    const syncViewport = () => setIsSmallScreen(mq.matches);
    syncViewport();
    mq.addEventListener('change', syncViewport);
    return () => mq.removeEventListener('change', syncViewport);
  }, []);

  useEffect(() => {
    let blurTimer: number | null = null;
    const onFocusIn = (e: FocusEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT')
      ) {
        if (blurTimer !== null) {
          window.clearTimeout(blurTimer);
          blurTimer = null;
        }
        setKeyboardOpen(true);
      }
    };
    const onFocusOut = () => {
      if (blurTimer !== null) window.clearTimeout(blurTimer);
      // Delay slightly so tapping a form's submit button blurs the input without popping the fixed nav over the tap target mid-click
      blurTimer = window.setTimeout(() => {
        blurTimer = null;
        const active = document.activeElement as HTMLElement | null;
        if (
          !active ||
          (active.tagName !== 'INPUT' &&
            active.tagName !== 'TEXTAREA' &&
            active.tagName !== 'SELECT')
        ) {
          setKeyboardOpen(false);
        }
      }, 240);
    };
    window.addEventListener('focusin', onFocusIn);
    window.addEventListener('focusout', onFocusOut);
    return () => {
      if (blurTimer !== null) window.clearTimeout(blurTimer);
      window.removeEventListener('focusin', onFocusIn);
      window.removeEventListener('focusout', onFocusOut);
    };
  }, []);

  if (keyboardOpen || !isSmallScreen || mobileDrawerOpen) {
    return null;
  }

  return (
    <nav
      aria-label="Mobile bottom navigation"
      data-testid="n1-mobile-bottom-nav"
      className="md:hidden [@media(max-height:460px)]:hidden fixed bottom-0 left-0 right-0 z-header border-t border-n1-border bg-n1-nav-bg backdrop-blur-md pb-[env(safe-area-inset-bottom,0px)] shadow-lg"
    >
      <div className="grid grid-cols-5 h-[58px] px-1">
        {NAV_ITEMS.map(item => {
          const active = item.match(pathname);
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'flex flex-col items-center justify-center gap-0.5 min-h-[44px] min-w-[44px] rounded-lg mx-0.5 my-1 text-[10px] font-semibold transition-colors focus-ring',
                active
                  ? 'bg-n1-accent-soft text-n1-accent-text'
                  : 'text-n1-text-secondary hover:text-n1-text-primary'
              )}
            >
              <svg className="w-4 h-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={item.iconPath} />
              </svg>
              <span>{item.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
