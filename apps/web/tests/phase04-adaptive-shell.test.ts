import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  resolveShellMode,
  shouldShowDesktopSidebar,
  shouldShowMobileBottomNav,
  shouldShowNavbar,
  shouldShowSiteFooter,
  SIDEBAR_STORAGE_KEY,
} from '../src/components/shell/shell-mode';
import { ShellProvider } from '../src/components/shell/ShellProvider';
import { AppSidebar } from '../src/components/shell/AppSidebar';
import { MobileBottomNav } from '../src/components/shell/MobileBottomNav';
import {
  AdaptiveSplitPane,
  CollapsiblePanel,
  WorkspaceContainer,
} from '../src/components/shell/WorkspacePrimitives';
import { PortalQuickStudioDock } from '../src/components/shell/PortalQuickStudioDock';
import { ToolCard } from '../src/components/tools/ToolCard';
import { ThemeProvider } from '../src/components/theme-provider';
import { GraphicsProvider } from '../src/components/spatial/GraphicsProvider';
import { TOOLS } from '../src/lib/tools-data';

describe('N1 2.0 Phase 04: Adaptive Application Shell & Responsive Primitives', () => {
  it('resolves all 6 context-aware shell modes across routes', () => {
    expect(SIDEBAR_STORAGE_KEY).toBe('n1-sidebar-collapsed');
    expect(resolveShellMode('/')).toBe('portal');
    expect(resolveShellMode(null)).toBe('portal');
    expect(resolveShellMode('/drop')).toBe('workspace');
    expect(resolveShellMode('/drop/success/ABC123')).toBe('workspace');
    expect(resolveShellMode('/d/ABC123')).toBe('workspace');
    expect(resolveShellMode('/board')).toBe('workspace');
    expect(resolveShellMode('/board/ROOM01')).toBe('board-fullscreen');
    expect(resolveShellMode('/duel')).toBe('workspace');
    expect(resolveShellMode('/duel/QUIZ99')).toBe('duel-focused');
    expect(resolveShellMode('/tools')).toBe('workspace');
    expect(resolveShellMode('/tools/json-formatter')).toBe('tool-workspace');
    expect(resolveShellMode('/admin')).toBe('admin');
    expect(resolveShellMode('/admin/login')).toBe('admin');
  });

  it('computes accurate chrome visibility per shell mode without overlap', () => {
    // Desktop sidebar: only workspace + tool-workspace
    expect(shouldShowDesktopSidebar('portal')).toBe(false);
    expect(shouldShowDesktopSidebar('workspace')).toBe(true);
    expect(shouldShowDesktopSidebar('tool-workspace')).toBe(true);
    expect(shouldShowDesktopSidebar('board-fullscreen')).toBe(false);
    expect(shouldShowDesktopSidebar('duel-focused')).toBe(false);
    expect(shouldShowDesktopSidebar('admin')).toBe(false);

    // Mobile bottom dock: portal + workspace only (stays clear of tool editors, rooms, admin)
    expect(shouldShowMobileBottomNav('portal')).toBe(true);
    expect(shouldShowMobileBottomNav('workspace')).toBe(true);
    expect(shouldShowMobileBottomNav('tool-workspace')).toBe(false);
    expect(shouldShowMobileBottomNav('board-fullscreen')).toBe(false);
    expect(shouldShowMobileBottomNav('duel-focused')).toBe(false);
    expect(shouldShowMobileBottomNav('admin')).toBe(false);

    // Top navbar & footer
    expect(shouldShowNavbar('portal')).toBe(true);
    expect(shouldShowNavbar('workspace')).toBe(true);
    expect(shouldShowNavbar('board-fullscreen')).toBe(false);
    expect(shouldShowNavbar('admin')).toBe(false);
    expect(shouldShowSiteFooter('board-fullscreen')).toBe(false);
    expect(shouldShowSiteFooter('workspace')).toBe(true);
  });

  it('renders AppSidebar in expanded and collapsed states and MobileBottomNav cleanly via SSR', () => {
    const expandedHtml = renderToStaticMarkup(
      React.createElement(
        ThemeProvider,
        null,
        React.createElement(
          GraphicsProvider,
          null,
          React.createElement(
            ShellProvider,
            null,
            React.createElement(AppSidebar, {
              collapsed: false,
              onToggleCollapse: () => {},
              activePillar: 'tools',
            })
          )
        )
      )
    );
    expect(expandedHtml).toContain('data-testid="n1-desktop-sidebar"');
    expect(expandedHtml).toContain('data-collapsed="false"');
    expect(expandedHtml).toContain('Collapse navigation sidebar');
    expect(expandedHtml).toContain('Study Board');

    const collapsedHtml = renderToStaticMarkup(
      React.createElement(
        ThemeProvider,
        null,
        React.createElement(
          GraphicsProvider,
          null,
          React.createElement(AppSidebar, {
            collapsed: true,
            onToggleCollapse: () => {},
            activePillar: 'drop',
          })
        )
      )
    );
    expect(collapsedHtml).toContain('data-collapsed="true"');
    expect(collapsedHtml).toContain('Expand navigation sidebar');

    const bottomHtml = renderToStaticMarkup(React.createElement(MobileBottomNav));
    expect(bottomHtml).toContain('data-testid="n1-mobile-bottom-nav"');
    expect(bottomHtml).toContain('Home');
    expect(bottomHtml).toContain('Drop');
    expect(bottomHtml).toContain('Board');
    expect(bottomHtml).toContain('Duel');
    expect(bottomHtml).toContain('Tools');
  });

  it('renders WorkspacePrimitives, PortalQuickStudioDock, and ToolCard Grid/List cleanly', () => {
    const splitChild = React.createElement(AdaptiveSplitPane, {
      leftTitle: 'Input',
      rightTitle: 'Output',
      left: React.createElement('div', null, 'Left content'),
      right: React.createElement('div', null, 'Right content'),
    });
    const panelChild = React.createElement(CollapsiblePanel, {
      title: 'Advanced Settings',
      subtitle: '4 options',
      children: React.createElement('span', null, 'Panel body'),
    });
    const primitivesHtml = renderToStaticMarkup(
      React.createElement(WorkspaceContainer, {
        size: 'wide',
        children: [splitChild, panelChild],
      })
    );
    expect(primitivesHtml).toContain('max-w-[1360px]');
    expect(primitivesHtml).toContain('Split Stack');
    expect(primitivesHtml).toContain('Advanced Settings');

    const dockHtml = renderToStaticMarkup(
      React.createElement(PortalQuickStudioDock, {
        activePillar: 'drop',
        onSelectPillar: () => {},
      })
    );
    expect(dockHtml).toContain('Drop Studio');
    expect(dockHtml).toContain('Server-Mediated Ephemeral');
    expect(dockHtml).toContain('Quick Utilities');

    const sampleTool = TOOLS[0]!;
    const expectedEscapedTitle = sampleTool.title.replace(/&/g, '&amp;');
    const gridCardHtml = renderToStaticMarkup(
      React.createElement(ToolCard, {
        tool: sampleTool,
        layoutMode: 'grid',
        isFavorite: true,
        onToggleFavorite: () => {},
      })
    );
    expect(gridCardHtml).toContain(expectedEscapedTitle);
    expect(gridCardHtml).toContain('Open Tool');

    const listCardHtml = renderToStaticMarkup(
      React.createElement(ToolCard, {
        tool: sampleTool,
        layoutMode: 'list',
        isFavorite: false,
        onToggleFavorite: () => {},
      })
    );
    expect(listCardHtml).toContain(expectedEscapedTitle);
    expect(listCardHtml).toContain('Open →');
  });
});
