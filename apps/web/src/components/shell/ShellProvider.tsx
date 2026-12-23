'use client';

import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { usePathname } from 'next/navigation';
import type { BrandPillar } from '../brand/BrandLogo';
import {
  resolveShellMode,
  shouldShowDesktopSidebar,
  shouldShowMobileBottomNav,
  shouldShowNavbar,
  shouldShowSiteFooter,
  SIDEBAR_STORAGE_KEY,
  type ShellMode,
} from './shell-mode';

interface ShellContextValue {
  mode: ShellMode;
  activePillar: BrandPillar;
  showDesktopSidebar: boolean;
  showMobileBottomNav: boolean;
  showNavbar: boolean;
  showFooter: boolean;
  sidebarCollapsed: boolean;
  mobileDrawerOpen: boolean;
  commandPaletteOpen: boolean;
  setMobileDrawerOpen: (open: boolean) => void;
  setCommandPaletteOpen: (open: boolean) => void;
  toggleSidebar: () => void;
  setSidebarCollapsed: (collapsed: boolean) => void;
  desktopOffsetClass: string;
}

const ShellContext = createContext<ShellContextValue | null>(null);

function resolveActivePillar(pathname: string | null | undefined): BrandPillar {
  if (!pathname || pathname === '/') return 'core';
  if (pathname.startsWith('/drop') || pathname.startsWith('/d/')) return 'drop';
  if (pathname.startsWith('/board')) return 'board';
  if (pathname.startsWith('/duel')) return 'duel';
  if (pathname.startsWith('/tools')) return 'tools';
  return 'core';
}

/**
 * Provides route-derived layout mode, sidebar collapse state (with localStorage persistence),
 * and consistent responsive offsets across Navbar, AppSidebar, MainShell, MobileBottomNav, and SiteFooter.
 */
export function ShellProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || '/';
  const [sidebarCollapsed, setSidebarCollapsedState] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(SIDEBAR_STORAGE_KEY);
      if (saved === 'true' || saved === 'false') {
        setSidebarCollapsedState(saved === 'true');
        return;
      }
      // On compact laptops (1024-1279px) default to icon-rail mode so canvas/tool widths breathe.
      if (window.innerWidth >= 1024 && window.innerWidth < 1280) {
        setSidebarCollapsedState(true);
      }
    } catch {
      // Ignore storage access failures in strict privacy environments
    }
  }, []);

  const setSidebarCollapsed = (collapsed: boolean) => {
    setSidebarCollapsedState(collapsed);
    try {
      window.localStorage.setItem(SIDEBAR_STORAGE_KEY, collapsed ? 'true' : 'false');
    } catch {
      // Ignore storage write errors
    }
  };

  const toggleSidebar = () => {
    setSidebarCollapsed(!sidebarCollapsed);
  };

  const value = useMemo<ShellContextValue>(() => {
    const mode = resolveShellMode(pathname);
    // Keep resolveShellMode('/tools') === 'workspace' for tests, while hiding the outer
    // AppSidebar on the /tools directory so it renders a single clean category rail.
    const isToolkitDirectory = pathname === '/tools';
    const showDesktopSidebar = shouldShowDesktopSidebar(mode) && !isToolkitDirectory;
    const showMobileBottomNav = shouldShowMobileBottomNav(mode) && !isToolkitDirectory && pathname !== '/';
    const showNavbar = shouldShowNavbar(mode);
    const showFooter = shouldShowSiteFooter(mode);
    const activePillar = resolveActivePillar(pathname);
    const desktopOffsetClass = showDesktopSidebar
      ? sidebarCollapsed
        ? 'lg:pl-[68px]'
        : 'lg:pl-[236px]'
      : '';

    return {
      mode,
      activePillar,
      showDesktopSidebar,
      showMobileBottomNav,
      showNavbar,
      showFooter,
      sidebarCollapsed,
      mobileDrawerOpen,
      commandPaletteOpen,
      setMobileDrawerOpen,
      setCommandPaletteOpen,
      toggleSidebar,
      setSidebarCollapsed,
      desktopOffsetClass,
    };
  }, [pathname, sidebarCollapsed, mobileDrawerOpen, commandPaletteOpen]);

  return <ShellContext.Provider value={value}>{children}</ShellContext.Provider>;
}

export function useShell(): ShellContextValue {
  const ctx = useContext(ShellContext);
  if (!ctx) {
    return {
      mode: 'workspace',
      activePillar: 'core',
      showDesktopSidebar: false,
      showMobileBottomNav: false,
      showNavbar: true,
      showFooter: true,
      sidebarCollapsed: false,
      mobileDrawerOpen: false,
      commandPaletteOpen: false,
      setMobileDrawerOpen: () => {},
      setCommandPaletteOpen: () => {},
      toggleSidebar: () => {},
      setSidebarCollapsed: () => {},
      desktopOffsetClass: '',
    };
  }
  return ctx;
}
