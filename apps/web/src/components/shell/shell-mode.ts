/**
 * Context-aware shell layout modes across all N1 routes.
 */

export type ShellMode =
  | 'portal'
  | 'workspace'
  | 'tool-workspace'
  | 'board-fullscreen'
  | 'duel-focused'
  | 'admin';

export const SIDEBAR_STORAGE_KEY = 'n1-sidebar-collapsed';

export function resolveShellMode(pathname: string | null | undefined): ShellMode {
  if (!pathname || pathname === '/') {
    return 'portal';
  }
  if (pathname.startsWith('/admin')) {
    return 'admin';
  }
  if (pathname.startsWith('/board/') && pathname !== '/board') {
    return 'board-fullscreen';
  }
  if (pathname.startsWith('/duel/') && pathname !== '/duel') {
    return 'duel-focused';
  }
  if (pathname.startsWith('/tools/') && pathname !== '/tools') {
    return 'tool-workspace';
  }
  if (pathname.startsWith('/studio/')) {
    return 'tool-workspace';
  }
  return 'workspace';
}

export function shouldShowDesktopSidebar(mode: ShellMode): boolean {
  return mode === 'workspace' || mode === 'tool-workspace';
}

export function shouldShowMobileBottomNav(mode: ShellMode): boolean {
  return mode === 'portal' || mode === 'workspace';
}

export function shouldShowNavbar(mode: ShellMode): boolean {
  return mode !== 'board-fullscreen' && mode !== 'admin';
}

export function shouldShowSiteFooter(mode: ShellMode): boolean {
  return mode !== 'board-fullscreen';
}
