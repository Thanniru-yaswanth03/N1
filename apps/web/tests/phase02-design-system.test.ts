import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { N1_PRIMITIVES, N1_SEMANTIC_TOKENS, N1_DESIGN_SCALE } from '@n1/config';
import { BrandLogo, BrandMark } from '../src/components/brand/BrandLogo';
import {
  EmptyVaultGraphic,
  PillarMotif,
  PortalSpatialAperture,
  SignalFaultGraphic,
} from '../src/components/brand/Graphics';
import { Button } from '../src/components/ui/Button';
import { Badge } from '../src/components/ui/Badge';
import { StatusIndicator } from '../src/components/ui/StatusIndicator';
import { Switch } from '../src/components/ui/Switch';
import { Checkbox, RadioGroup } from '../src/components/ui/ChoiceControl';
import { Slider } from '../src/components/ui/Slider';
import { ProgressBar } from '../src/components/ui/ProgressBar';
import { CodeBlock } from '../src/components/ui/CodeBlock';
import { EmptyState } from '../src/components/ui/EmptyState';
import { ErrorState } from '../src/components/ui/ErrorState';
import { WorkspacePanel } from '../src/components/ui/WorkspacePanel';
import { ResponsiveTable } from '../src/components/ui/ResponsiveTable';
import { MOTION_DURATIONS, MOTION_EASINGS, MOTION_SPRINGS } from '../src/lib/motion';

function relativeLuminance(hex: string): number {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const toLinear = (c: number) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

function contrastRatio(hexA: string, hexB: string): number {
  const lumA = relativeLuminance(hexA);
  const lumB = relativeLuminance(hexB);
  const bright = Math.max(lumA, lumB);
  const dark = Math.min(lumA, lumB);
  return (bright + 0.05) / (dark + 0.05);
}

describe('N1 2.0 Phase 02: Visual Identity, Tokens, Fonts & Component Verification', () => {
  const webRoot = resolve(__dirname, '..');

  describe('1. Semantic Theme Tokens & WCAG Contrast Calibration', () => {
    it('defines identical token keys across dark and light modes with distinct surfaces', () => {
      const darkKeys = Object.keys(N1_SEMANTIC_TOKENS.dark).sort();
      const lightKeys = Object.keys(N1_SEMANTIC_TOKENS.light).sort();
      expect(lightKeys).toEqual(darkKeys);
      expect(N1_SEMANTIC_TOKENS.dark.bg).not.toBe(N1_SEMANTIC_TOKENS.light.bg);
      expect(N1_SEMANTIC_TOKENS.dark.accent).not.toBe(N1_SEMANTIC_TOKENS.light.accent);
      expect(N1_PRIMITIVES.obsidian[950]).toBe('#08090D');
      expect(N1_PRIMITIVES.paper[100]).toBe('#F6F7FB');
    });

    it('enforces WCAG AA (>= 4.5:1) contrast for primary, secondary, muted, and pillar text in Dark mode', () => {
      const dark = N1_SEMANTIC_TOKENS.dark;
      const surfaces = [dark.bg, dark.surface];
      const textTokens = [
        dark.textPrimary,
        dark.textSecondary,
        dark.textMuted,
        dark.accentText,
        dark.successText,
        dark.warningText,
        dark.errorText,
        dark.infoText,
        dark.pillarDrop,
        dark.pillarBoard,
        dark.pillarDuel,
        dark.pillarTools,
      ];

      for (const surface of surfaces) {
        for (const fg of textTokens) {
          expect(contrastRatio(fg, surface)).toBeGreaterThanOrEqual(4.5);
        }
      }
    });

    it('enforces WCAG AA (>= 4.5:1) contrast for primary, secondary, muted, and pillar text in Light mode', () => {
      const light = N1_SEMANTIC_TOKENS.light;
      const surfaces = [light.bg, light.surface];
      const textTokens = [
        light.textPrimary,
        light.textSecondary,
        light.textMuted,
        light.accentText,
        light.successText,
        light.warningText,
        light.errorText,
        light.infoText,
        light.pillarDrop,
        light.pillarBoard,
        light.pillarDuel,
        light.pillarTools,
      ];

      for (const surface of surfaces) {
        for (const fg of textTokens) {
          expect(contrastRatio(fg, surface)).toBeGreaterThanOrEqual(4.5);
        }
      }
    });

    it('enforces touch targets, fluid clamp scale, and motion scale specifications', () => {
      expect(N1_DESIGN_SCALE.layout.touchTargetMin).toBe('44px');
      expect(N1_DESIGN_SCALE.typography.display.size).toContain('clamp(');
      expect(MOTION_DURATIONS.fast).toBe(150);
      expect(MOTION_EASINGS.standard).toContain('cubic-bezier');
      expect(MOTION_SPRINGS.tactile.stiffness).toBeGreaterThan(300);
    });
  });

  describe('2. Bundled Local Typography, Brand Icons & Zero CDN Leaks', () => {
    it('bundles subsetted local WOFF2 variable fonts with SIL OFL 1.1 licenses under 120 KB total', () => {
      const fontDir = resolve(webRoot, 'src/fonts');
      const expectedFiles = [
        'plus-jakarta-sans-latin-wght-normal.woff2',
        'space-grotesk-latin-wght-normal.woff2',
        'jetbrains-mono-latin-wght-normal.woff2',
        'LICENSE-PlusJakartaSans.txt',
        'LICENSE-SpaceGrotesk.txt',
        'LICENSE-JetBrainsMono.txt',
      ];

      let totalWoff2Bytes = 0;
      for (const file of expectedFiles) {
        const full = resolve(fontDir, file);
        expect(existsSync(full)).toBe(true);
        const size = statSync(full).size;
        expect(size).toBeGreaterThan(500);
        if (file.endsWith('.woff2')) {
          totalWoff2Bytes += size;
        }
      }
      expect(totalWoff2Bytes).toBeLessThan(120 * 1024);
    });

    it('loads fonts via next/font/local in layout.tsx with zero Google Fonts CDN references', () => {
      const layoutSrc = readFileSync(resolve(webRoot, 'src/app/layout.tsx'), 'utf8');
      const shellSrc = readFileSync(resolve(webRoot, 'src/components/ui/SiteShell.tsx'), 'utf8');
      expect(layoutSrc).toContain("from 'next/font/local'");
      expect(layoutSrc).not.toContain('fonts.googleapis.com');
      expect(layoutSrc).not.toContain('fonts.gstatic.com');
      expect(layoutSrc).toContain('skip-link');
      expect(layoutSrc).toContain('SiteFooter');
      expect(shellSrc).toContain('Password-protected links');
    });

    it('provides original vector SVG favicon and app icon assets', () => {
      const faviconPath = resolve(webRoot, 'public/favicon.svg');
      const iconPath = resolve(webRoot, 'public/icon.svg');
      expect(existsSync(faviconPath)).toBe(true);
      expect(existsSync(iconPath)).toBe(true);
      expect(readFileSync(faviconPath, 'utf8')).toContain('<svg');
      expect(readFileSync(iconPath, 'utf8')).toContain('<svg');
    });

    it('defines matching dark/light custom properties and reduced-motion rules in globals.css', () => {
      const css = readFileSync(resolve(webRoot, 'src/app/globals.css'), 'utf8');
      expect(css).toContain("[data-theme='dark']");
      expect(css).toContain("[data-theme='light']");
      expect(css).toContain('@media (prefers-reduced-motion: reduce)');
      expect(css).toContain('--n1-board-canvas:');
    });
  });

  describe('3. Brand Marks, Vector Graphics & Shared UI Primitive SSR Output', () => {
    it('renders BrandLogo & BrandMark across all theme variants and studio pillars', () => {
      const themes = ['auto', 'dark', 'light', 'monochrome', 'high-contrast'] as const;
      const pillars = ['core', 'drop', 'board', 'duel', 'tools'] as const;

      for (const themeVariant of themes) {
        const html = renderToStaticMarkup(
          React.createElement(BrandLogo, { themeVariant, size: 'md' })
        );
        if (themeVariant === 'monochrome' || themeVariant === 'high-contrast') {
          expect(html).toContain('<svg');
        } else {
          expect(html).toContain('/icons/n1-192.png');
        }
        expect(html).toContain('N1');
      }

      for (const pillar of pillars) {
        const markHtml = renderToStaticMarkup(React.createElement(BrandMark, { pillar }));
        expect(markHtml).toContain(`data-pillar="${pillar}"`);
        expect(markHtml).toContain('/icons/n1-192.png');
      }
    });

    it('renders custom SVG vector motifs without missing markup', () => {
      const aperture = renderToStaticMarkup(React.createElement(PortalSpatialAperture));
      const dropMotif = renderToStaticMarkup(React.createElement(PillarMotif, { pillar: 'drop' }));
      const boardMotif = renderToStaticMarkup(React.createElement(PillarMotif, { pillar: 'board' }));
      const emptySvg = renderToStaticMarkup(React.createElement(EmptyVaultGraphic));
      const faultSvg = renderToStaticMarkup(React.createElement(SignalFaultGraphic));

      expect(aperture).toContain('<svg');
      expect(dropMotif).toContain('var(--n1-pillar-drop)');
      expect(boardMotif).toContain('var(--n1-pillar-board)');
      expect(emptySvg).toContain('<svg');
      expect(faultSvg).toContain('<svg');
    });

    it('renders accessible semantic UI controls and feedback components', () => {
      const btn = renderToStaticMarkup(React.createElement(Button, { variant: 'primary' }, 'Execute'));
      const badge = renderToStaticMarkup(React.createElement(Badge, { variant: 'board', dot: true }, 'Board'));
      const status = renderToStaticMarkup(
        React.createElement(StatusIndicator, { status: 'online', label: 'Ready' })
      );
      const sw = renderToStaticMarkup(
        React.createElement(Switch, { checked: true, onCheckedChange: () => {}, label: 'Encrypt' })
      );
      const chk = renderToStaticMarkup(
        React.createElement(Checkbox, { label: 'Strip GPS', checked: true, onChange: () => {} })
      );
      const rad = renderToStaticMarkup(
        React.createElement(RadioGroup, {
          value: 'balanced',
          onValueChange: () => {},
          options: [{ value: 'balanced', label: 'Balanced' }],
        })
      );
      const sld = renderToStaticMarkup(
        React.createElement(Slider, { label: 'Quality', value: 85, onValueChange: () => {} })
      );
      const bar = renderToStaticMarkup(React.createElement(ProgressBar, { value: 60, showLabel: true }));
      const code = renderToStaticMarkup(
        React.createElement(CodeBlock, { code: 'const ok = true;', language: 'ts', filename: 'ok.ts' })
      );
      const empty = renderToStaticMarkup(
        React.createElement(EmptyState, { title: 'Empty', description: 'None yet.' })
      );
      const err = renderToStaticMarkup(
        React.createElement(ErrorState, { title: 'Fault', message: 'Offline.' })
      );
      const panel = renderToStaticMarkup(
        React.createElement(WorkspacePanel, { title: 'Panel', children: 'Body' })
      );
      const tbl = renderToStaticMarkup(
        React.createElement(ResponsiveTable<{ id: string }>, {
          columns: [{ key: 'id', header: 'ID', render: r => r.id }],
          rows: [{ id: 'N1' }],
          rowKey: r => r.id,
        })
      );

      expect(btn).toContain('Execute');
      expect(badge).toContain('Board');
      expect(status).toContain('role="status"');
      expect(sw).toContain('role="switch"');
      expect(chk).toContain('type="checkbox"');
      expect(rad).toContain('type="radio"');
      expect(sld).toContain('type="range"');
      expect(bar).toContain('role="progressbar"');
      expect(code).toContain('ok.ts');
      expect(empty).toContain('Empty');
      expect(err).toContain('role="alert"');
      expect(panel).toContain('Panel');
      expect(tbl).toContain('<table');
    });
  });
});
