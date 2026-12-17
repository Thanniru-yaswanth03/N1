'use client';

import React, { useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Button, Badge } from '../components/ui';
import { FirstUseGuide } from '../components/onboarding/FirstUseGuide';
import { N1SpatialCore } from '../components/spatial/N1SpatialCore';
import type { BrandPillar } from '../components/brand/BrandLogo';
import { PortalQuickStudioDock } from '../components/shell/PortalQuickStudioDock';
import { TOOLS } from '../lib/tools-data';

const SampleWorkflowDemo = dynamic(
  () => import('../components/portal/SampleWorkflowDemo').then(m => m.SampleWorkflowDemo),
  {
    ssr: false,
    loading: () => (
      <div className="h-[360px] rounded-2xl border border-n1-border bg-n1-surface animate-pulse" />
    ),
  }
);

const PILLAR_INDEX = [
  {
    href: '/drop',
    title: 'N1 Drop',
    tag: 'Server-Mediated',
    accent: 'text-n1-drop',
    summary:
      'Temporary HTTPS transfers up to 10 files / 200 MB or 10,000 text chars, 15m–7d expiry, salted bcryptjs passphrases, single-opening view limits & ZIP bundles.',
  },
  {
    href: '/board',
    title: 'Study Board',
    tag: 'Live WebSocket',
    accent: 'text-n1-board',
    summary:
      'Collaborative vector whiteboard with host kick & edit locks, follow-mode presentation, 9 academic templates, and PNG/SVG export.',
  },
  {
    href: '/duel',
    title: 'Quably Duel',
    tag: '60s 1v1 Arena',
    accent: 'text-n1-duel',
    summary:
      'Timed 1v1 technical sprints across 10 engineering tracks with unique deduplicated rounds and synchronized two-player rematches.',
  },
  {
    href: '/tools',
    title: 'Developer Toolbox',
    tag: `${TOOLS.length} Browser-Local`,
    accent: 'text-n1-tools',
    summary:
      'Zero-upload client utilities: Batch Image Converter (HEIC/AAE/WebP/AVIF), JSON, JWT, Regex Worker, Cron Parser, Diff & Calculators.',
  },
] as const;

const STUDIO_INDEX = [
  { href: '/studio/image', name: 'Image Studio', detail: 'Non-destructive edits, redaction, EXIF strip & ZIP' },
  { href: '/studio/pdf', name: 'PDF Studio', detail: 'Thumbnails, merge, split, annotate & visual sign' },
  { href: '/studio/developer', name: 'Developer Studio', detail: 'JSON/YAML/SQLite WASM, API client & sandbox' },
  { href: '/studio/file', name: 'File Studio', detail: 'Batch rename, SHA-256 duplicates & AES-256-GCM' },
  { href: '/studio/ocr', name: 'Local OCR Studio', detail: 'Browser WASM OCR (EN / HI / TE) & scanned PDFs' },
  { href: '/studio/media', name: 'Audio & Video Studio', detail: 'Trim, normalize, MP3/MP4/GIF & SRT/VTT' },
  { href: '/flow', name: 'N1 Flow', detail: '23-node visual DAG automation & preset library' },
  { href: '/pair', name: 'QR Device Pair', detail: 'Single-use QR codes & WebRTC P2P file handoff' },
] as const;

export default function HomePage() {
  const router = useRouter();
  const [quickCode, setQuickCode] = useState('');
  const [codeError, setCodeError] = useState<string | null>(null);
  const [activePillar, setActivePillar] = useState<BrandPillar>('core');

  const handleQuickLookup = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = quickCode.toUpperCase().trim();
    if (!clean) {
      setCodeError('Please enter a 6-character Drop code');
      return;
    }
    if (!/^[A-Z0-9]{6}$/.test(clean)) {
      setCodeError('Code must be exactly 6 alphanumeric characters (e.g. 7K2M9X)');
      return;
    }
    router.push(`/d/${clean}`);
  };

  return (
    <div className="max-w-[1160px] mx-auto px-4 sm:px-6">
      {/* ── First Viewport: Clear Action Hierarchy + Interactive Spatial Core ── */}
      <section className="pt-4 pb-10 md:pt-10 md:pb-14 border-b border-n1-border-subtle">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
          {/* Left Column: Primary / Secondary / Demo Hierarchy */}
          <div className="lg:col-span-7 space-y-5 text-left">
            <div className="inline-flex flex-wrap items-center gap-2">
              <Badge variant="primary" dot>
                Anonymous • Zero-Account Platform
              </Badge>
              <Badge variant="gold">Self-Destructing by Design</Badge>
            </div>

            <h1 className="type-display text-n1-text-primary">
              Temporary file sharing.{' '}
              <span className="block text-n1-accent-text mt-1">Browser-local studios.</span>
            </h1>

            <p className="max-w-[58ch] text-base sm:text-[17px] text-n1-text-secondary leading-relaxed">
              Send expiring files via Drop, collaborate on real-time whiteboards, or edit media,
              PDFs, and code inside your browser—with zero sign-up or tracking cookies.
            </p>

            {/* Tier 1 (Primary) + Tier 3 (Product Demonstration) Actions */}
            <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-3 pt-1">
              <Link href="/drop" className="w-full sm:w-auto">
                <Button
                  size="lg"
                  variant="primary"
                  className="w-full sm:w-auto"
                  rightIcon={
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14 5l7 7m0 0l-7 7m7-7H3" />
                    </svg>
                  }
                >
                  Share a file
                </Button>
              </Link>

              <a
                href="#sample-workflow"
                className="inline-flex items-center justify-center min-h-[44px] px-4 rounded-lg border border-n1-border bg-n1-surface-raised text-sm font-semibold text-n1-text-primary hover:bg-n1-surface-overlay hover:border-n1-accent-border transition-colors focus-ring w-full sm:w-auto"
              >
                Try a sample workflow ↓
              </a>

              <Link
                href="/tools"
                className="inline-flex items-center justify-center min-h-[44px] px-3.5 text-sm font-medium text-n1-text-secondary hover:text-n1-text-primary transition-colors focus-ring rounded-lg w-full sm:w-auto"
              >
                {TOOLS.length} Local Tools →
              </Link>
            </div>

            {/* Tier 2: Secondary Action — Compact Drop Code Retrieval */}
            <div className="max-w-lg rounded-xl bg-n1-surface border border-n1-border p-3.5">
              <form
                onSubmit={handleQuickLookup}
                className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2"
              >
                <label
                  htmlFor="homepage-drop-code-input"
                  className="type-meta text-n1-text-secondary flex items-center gap-2 shrink-0 sm:pr-2"
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-n1-drop" aria-hidden="true" />
                  <span>Enter Drop Code</span>
                </label>
                <input
                  id="homepage-drop-code-input"
                  name="dropCode"
                  aria-label="Enter 6-character Drop Code"
                  type="text"
                  placeholder="7K2M9X"
                  value={quickCode}
                  onChange={e => {
                    setQuickCode(e.target.value.toUpperCase());
                    if (codeError) setCodeError(null);
                  }}
                  maxLength={6}
                  autoComplete="off"
                  spellCheck="false"
                  className="w-full sm:flex-1 min-h-[42px] bg-n1-surface-recessed border border-n1-border rounded-lg px-3.5 py-2 text-center sm:text-left text-base sm:text-sm font-mono tracking-[0.2em] uppercase text-n1-text-primary font-bold placeholder:tracking-normal placeholder:font-normal placeholder:text-n1-text-muted focus-ring"
                />
                <Button
                  type="submit"
                  variant="secondary"
                  size="md"
                  className="w-full sm:w-auto shrink-0 font-semibold"
                >
                  Open Drop →
                </Button>
              </form>

              {codeError && (
                <p role="alert" className="text-xs text-n1-error-text mt-2 font-medium animate-fade-in">
                  {codeError}
                </p>
              )}
            </div>
          </div>

          {/* Right Column: Interactive 3D Spatial Core Navigator */}
          <div className="lg:col-span-5 space-y-2.5">
            <N1SpatialCore
              selectedPillar={activePillar}
              onSelectPillar={setActivePillar}
            />
            <div className="grid grid-cols-3 divide-x divide-n1-border-subtle rounded-lg border border-n1-border-subtle bg-n1-surface text-left">
              <div className="px-3 py-2">
                <span className="text-[10px] font-mono uppercase text-n1-text-muted block">Local</span>
                <span className="text-xs font-bold text-n1-text-primary">{TOOLS.length} Tools</span>
              </div>
              <div className="px-3 py-2">
                <span className="text-[10px] font-mono uppercase text-n1-text-muted block">Studios</span>
                <span className="text-xs font-bold text-n1-text-primary">6 + Flow</span>
              </div>
              <div className="px-3 py-2">
                <span className="text-[10px] font-mono uppercase text-n1-text-muted block">Drop Cap</span>
                <span className="text-xs font-bold text-n1-text-primary">200 MB</span>
              </div>
            </div>
          </div>
        </div>

        <PortalQuickStudioDock
          activePillar={activePillar}
          onSelectPillar={setActivePillar}
        />
      </section>

      <div className="pt-8">
        <FirstUseGuide />
      </div>

      {/* ── Interactive Browser-Local Flow Demonstration ── */}
      <section id="sample-workflow" className="py-12 border-b border-n1-border-subtle space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div>
            <span className="type-meta text-n1-accent-text block mb-1">Interactive Product Demo</span>
            <h2 className="type-title text-n1-text-primary">Try a sample workflow</h2>
          </div>
          <p className="text-xs text-n1-text-secondary max-w-md">
            Adjust real optimization settings and execute the bundled N1 Flow pipeline right here—nothing leaves your device.
          </p>
        </div>

        <SampleWorkflowDemo />
      </section>

      {/* ── Structured Modular Directory (Replaces Repetitive Card Grids) ── */}
      <section id="capabilities" className="py-12 border-b border-n1-border-subtle space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div>
            <span className="type-meta text-n1-accent-text block mb-1">Architecture Directory</span>
            <h2 className="type-title text-n1-text-primary">Four pillars, six studios</h2>
          </div>
          <Link href="/workspace" className="text-xs font-semibold text-n1-accent-text hover:underline focus-ring rounded">
            Open Multi-Tool Workspace →
          </Link>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Core 4 Pillars Hairline Index */}
          <div className="lg:col-span-6 rounded-xl border border-n1-border bg-n1-surface divide-y divide-n1-border-subtle">
            {PILLAR_INDEX.map(item => (
              <Link
                key={item.href}
                href={item.href}
                className="flex items-start justify-between gap-4 p-4 hover:bg-n1-surface-raised transition-colors group focus-ring first:rounded-t-xl last:rounded-b-xl"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-display font-bold text-n1-text-primary group-hover:text-n1-accent-text transition-colors">
                      {item.title}
                    </h3>
                    <span className={`text-[10px] font-mono ${item.accent}`}>{item.tag}</span>
                  </div>
                  <p className="text-xs text-n1-text-secondary leading-relaxed">{item.summary}</p>
                </div>
                <span className="text-xs font-mono text-n1-text-muted group-hover:text-n1-text-primary group-hover:translate-x-0.5 transition-transform pt-0.5 shrink-0">
                  →
                </span>
              </Link>
            ))}
          </div>

          {/* Dedicated Studios + Flow Compact Index */}
          <div className="lg:col-span-6 rounded-xl border border-n1-border bg-n1-surface overflow-hidden">
            <div className="px-4 py-2.5 border-b border-n1-border-subtle bg-n1-surface-raised flex items-center justify-between text-xs">
              <span className="font-semibold text-n1-text-primary">Browser-Local Studios &amp; Automation</span>
              <Link href="/tools" className="text-n1-accent-text font-medium hover:underline">
                View all →
              </Link>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-n1-border-subtle">
              {[0, 1].map(colIdx => (
                <div key={colIdx} className="divide-y divide-n1-border-subtle">
                  {STUDIO_INDEX.slice(colIdx * 4, colIdx * 4 + 4).map(st => (
                    <Link
                      key={st.href}
                      href={st.href}
                      className="flex items-center justify-between gap-2 px-4 py-3 hover:bg-n1-surface-raised transition-colors group focus-ring"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-n1-text-primary group-hover:text-n1-accent-text truncate">
                          {st.name}
                        </div>
                        <div className="text-[11px] text-n1-text-muted truncate">{st.detail}</div>
                      </div>
                      <span className="text-xs text-n1-text-muted group-hover:text-n1-text-primary shrink-0">
                        →
                      </span>
                    </Link>
                  ))}
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ── Explicit Privacy Boundaries Table ── */}
      <section className="py-10">
        <div className="rounded-xl border border-n1-border bg-n1-surface grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-n1-border-subtle">
          <div className="p-4 space-y-1">
            <span className="type-meta text-n1-accent-text block">01 • Identity</span>
            <h3 className="text-xs font-bold text-n1-text-primary">Zero Accounts</h3>
            <p className="text-xs text-n1-text-secondary leading-relaxed">
              No sign-ups, tracking cookies, or user profiles across tools or rooms.
            </p>
          </div>
          <div className="p-4 space-y-1">
            <span className="type-meta text-n1-error-text block">02 • Server Drop</span>
            <h3 className="text-xs font-bold text-n1-text-primary">Temporary Storage</h3>
            <p className="text-xs text-n1-text-secondary leading-relaxed">
              Files unlink and text clears on expiry, view limit, or burn; minimal status/moderation logs may remain.
            </p>
          </div>
          <div className="p-4 space-y-1">
            <span className="type-meta text-n1-tools block">03 • Local Processing</span>
            <h3 className="text-xs font-bold text-n1-text-primary">Zero-Upload Studios</h3>
            <p className="text-xs text-n1-text-secondary leading-relaxed">
              All {TOOLS.length} tools, 6 studios &amp; File Studio AES-256-GCM run inside browser Workers/Crypto.
            </p>
          </div>
          <div className="p-4 space-y-1">
            <span className="type-meta text-n1-success-text block">04 • Passphrases</span>
            <h3 className="text-xs font-bold text-n1-text-primary">12-Round bcryptjs</h3>
            <p className="text-xs text-n1-text-secondary leading-relaxed">
              Protected Drops verify passphrases with salted bcryptjs and single-opening view limits.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
