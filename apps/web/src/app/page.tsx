'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Button, Badge, Card } from '../components/ui';
import { FirstUseGuide } from '../components/onboarding/FirstUseGuide';
import { PillarMotif } from '../components/brand/Graphics';
import { N1SpatialCore } from '../components/spatial/N1SpatialCore';
import type { BrandPillar } from '../components/brand/BrandLogo';
import { PortalQuickStudioDock } from '../components/shell/PortalQuickStudioDock';
import { TOOLS } from '../lib/tools-data';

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
    <div className="max-w-[1120px] mx-auto px-4 sm:px-6">
      {/* ── Asymmetric Split Workspace Hero ── */}
      <section className="pt-4 pb-10 md:pt-12 md:pb-16 border-b border-n1-border-subtle">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
          {/* Left Column: Editorial Statement + Instant Transfer Terminal */}
          <div className="lg:col-span-7 space-y-6 text-left">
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

            <p className="max-w-[60ch] text-base sm:text-[17px] text-n1-text-secondary leading-relaxed">
              An anonymous privacy instrument combining {TOOLS.length} browser-local tools and studios
              with temporary server-mediated Drop transfers, Study Boards, and 1v1 Duels. Zero user
              accounts and zero tracking cookies.
            </p>

            {/* Primary Actions */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-1">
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
                  Create a Drop
                </Button>
              </Link>
              <Link href="/tools" className="w-full sm:w-auto">
                <Button size="lg" variant="secondary" className="w-full sm:w-auto">
                  Developer Toolbox ({TOOLS.length} Tools)
                </Button>
              </Link>
            </div>

            {/* Integrated Drop Code Lookup Terminal */}
            <div className="max-w-lg p-4 rounded-xl bg-n1-surface border border-n1-border shadow-sm">
              <div className="flex items-center justify-between gap-2 mb-2.5">
                <label
                  htmlFor="homepage-drop-code-input"
                  className="type-meta text-n1-text-secondary flex items-center gap-2"
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-n1-drop" aria-hidden="true" />
                  <span>Enter Drop Code</span>
                </label>
                <span className="text-[11px] font-mono text-n1-text-muted">6-char retrieval</span>
              </div>

              <form onSubmit={handleQuickLookup} className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                <input
                  id="homepage-drop-code-input"
                  name="dropCode"
                  aria-label="Enter 6-character Drop Code"
                  type="text"
                  placeholder="e.g. 7K2M9X"
                  value={quickCode}
                  onChange={e => {
                    setQuickCode(e.target.value.toUpperCase());
                    if (codeError) setCodeError(null);
                  }}
                  maxLength={6}
                  autoComplete="off"
                  spellCheck="false"
                  className="w-full sm:flex-1 min-h-[44px] bg-n1-surface-recessed border border-n1-border rounded-lg px-4 py-2 text-center sm:text-left text-base sm:text-sm font-mono tracking-[0.2em] uppercase text-n1-text-primary font-bold placeholder:tracking-normal placeholder:font-normal placeholder:text-n1-text-muted focus-ring"
                />
                <Button type="submit" variant="primary" size="md" className="w-full sm:w-auto shrink-0 font-semibold">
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

          {/* Right Column: Progressive N1 Spatial Core (3D on capable GPUs, instant SVG fallback) */}
          <div className="lg:col-span-5 space-y-3">
            <N1SpatialCore
              selectedPillar={activePillar}
              onSelectPillar={setActivePillar}
            />
            <div className="grid grid-cols-2 gap-2.5 text-left">
              <div className="p-3 rounded-lg bg-n1-surface border border-n1-border-subtle">
                <span className="type-meta text-n1-text-muted block">Local Tools</span>
                <span className="type-stat text-sm font-bold text-n1-text-primary mt-0.5 block">
                  {TOOLS.length} Zero-Upload
                </span>
              </div>
              <div className="p-3 rounded-lg bg-n1-surface border border-n1-border-subtle">
                <span className="type-meta text-n1-text-muted block">Max Payload</span>
                <span className="type-stat text-sm font-bold text-n1-text-primary mt-0.5 block">
                  200 MB / 10 Files
                </span>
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

      {/* ── Asymmetric Four-Pillar Studio Grid ── */}
      <section id="capabilities" className="py-14 md:py-16">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
          <div>
            <span className="type-meta text-n1-accent-text block mb-1.5">Modular Workspace</span>
            <h2 className="type-title text-n1-text-primary">Platform Capabilities</h2>
          </div>
          <p className="text-sm text-n1-text-secondary max-w-md">
            Four distinct workspaces sharing one privacy architecture and semantic design token system.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-5">
          {/* Pillar 1: N1 Drop (7 cols) */}
          <Link href="/drop" className="md:col-span-7 group focus-ring rounded-xl">
            <Card variant="default" interactive className="p-6 h-full flex flex-col justify-between border-n1-border hover:border-n1-drop-border">
              <div>
                <div className="flex items-start justify-between gap-4 mb-5">
                  <PillarMotif pillar="drop" />
                  <Badge variant="drop" size="sm">
                    Ephemeral Sharing
                  </Badge>
                </div>
                <h3 className="text-xl font-display font-bold text-n1-text-primary mb-2 group-hover:text-n1-drop transition-colors">
                  N1 Drop
                </h3>
                <p className="text-sm text-n1-text-secondary leading-relaxed mb-6 max-w-xl">
                  Transfer up to 10 files (50 MB each, 200 MB total) or 10,000 characters of confidential text.
                  Includes countdown presets (15m to 7d), salted bcryptjs passphrases, burn-after-reading,
                  and streaming ZIP bundles.
                </p>
              </div>
              <div className="text-xs text-n1-drop font-semibold flex items-center justify-between pt-3 border-t border-n1-border-subtle">
                <span>Launch Drop Creator</span>
                <span className="transition-transform group-hover:translate-x-1">→</span>
              </div>
            </Card>
          </Link>

          {/* Pillar 2: Developer Toolbox (5 cols) */}
          <Link href="/tools" className="md:col-span-5 group focus-ring rounded-xl">
            <Card variant="raised" interactive className="p-6 h-full flex flex-col justify-between border-n1-border hover:border-n1-tools-border">
              <div>
                <div className="flex items-start justify-between gap-4 mb-5">
                  <PillarMotif pillar="tools" />
                  <Badge variant="tools" size="sm">
                    {TOOLS.length} Local Tools
                  </Badge>
                </div>
                <h3 className="text-xl font-display font-bold text-n1-text-primary mb-2 group-hover:text-n1-tools transition-colors">
                  Developer Toolbox
                </h3>
                <p className="text-sm text-n1-text-secondary leading-relaxed mb-6">
                  {TOOLS.length} privacy-first utilities executing purely in browser memory and Web Workers:
                  HEIC/AAE Batch Image Converter, JSON, JWT, Regex Worker, Cron scheduler, and PDF tools.
                </p>
              </div>
              <div className="text-xs text-n1-tools font-semibold flex items-center justify-between pt-3 border-t border-n1-border-subtle">
                <span>Browse All {TOOLS.length} Tools</span>
                <span className="transition-transform group-hover:translate-x-1">→</span>
              </div>
            </Card>
          </Link>

          {/* Pillar 3: Study Board (5 cols) */}
          <Link href="/board" className="md:col-span-5 group focus-ring rounded-xl">
            <Card variant="raised" interactive className="p-6 h-full flex flex-col justify-between border-n1-border hover:border-n1-board-border">
              <div>
                <div className="flex items-start justify-between gap-4 mb-5">
                  <PillarMotif pillar="board" />
                  <Badge variant="board" size="sm">
                    Real-Time Canvas
                  </Badge>
                </div>
                <h3 className="text-xl font-display font-bold text-n1-text-primary mb-2 group-hover:text-n1-board transition-colors">
                  Study Board
                </h3>
                <p className="text-sm text-n1-text-secondary leading-relaxed mb-6">
                  Spatial collaborative whiteboard with 9 academic presets, WebSocket cursor presence,
                  presenter follow mode, host moderation, and PNG/SVG/JSON exports.
                </p>
              </div>
              <div className="text-xs text-n1-board font-semibold flex items-center justify-between pt-3 border-t border-n1-border-subtle">
                <span>Open Collaborative Board</span>
                <span className="transition-transform group-hover:translate-x-1">→</span>
              </div>
            </Card>
          </Link>

          {/* Pillar 4: Quably Duel (7 cols) */}
          <Link href="/duel" className="md:col-span-7 group focus-ring rounded-xl">
            <Card variant="default" interactive className="p-6 h-full flex flex-col justify-between border-n1-border hover:border-n1-duel-border">
              <div>
                <div className="flex items-start justify-between gap-4 mb-5">
                  <PillarMotif pillar="duel" />
                  <Badge variant="duel" size="sm">
                    1v1 Live Arena
                  </Badge>
                </div>
                <h3 className="text-xl font-display font-bold text-n1-text-primary mb-2 group-hover:text-n1-duel transition-colors">
                  Quably Duel
                </h3>
                <p className="text-sm text-n1-text-secondary leading-relaxed mb-6 max-w-xl">
                  60-second real-time 1v1 technical sprint arena. Authoritative server timer,
                  synchronized WebSocket scoring, speed bonuses, and instant peer rematches across 10 engineering tracks.
                </p>
              </div>
              <div className="text-xs text-n1-duel font-semibold flex items-center justify-between pt-3 border-t border-n1-border-subtle">
                <span>Enter Duel Arena</span>
                <span className="transition-transform group-hover:translate-x-1">→</span>
              </div>
            </Card>
          </Link>
        </div>
      </section>

      {/* ── Architectural Principles Strip (Flat Hairline Table Grid) ── */}
      <section className="pb-16">
        <div className="rounded-xl border border-n1-border bg-n1-surface overflow-hidden">
          <div className="px-6 py-5 border-b border-n1-border-subtle bg-n1-surface-raised flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="type-section text-n1-text-primary">Local Tools &amp; Temporary Server Pillars</h2>
              <p className="text-xs text-n1-text-secondary mt-0.5">
                Browser-local tools never upload files; Drop, Board, and Duel hold data temporarily on servers until expiry, burn, or cleanup.
              </p>
            </div>
            <Badge variant="gold" size="sm">
              Explicit Privacy Boundaries
            </Badge>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-n1-border-subtle">
            <div className="p-5 space-y-2">
              <span className="type-meta text-n1-accent-text block">01 • Identity</span>
              <h3 className="text-sm font-bold text-n1-text-primary">Zero Accounts</h3>
              <p className="text-xs text-n1-text-secondary leading-relaxed">
                No sign-ups, email lists, tracking cookies, or persistent user profiles.
              </p>
            </div>

            <div className="p-5 space-y-2">
              <span className="type-meta text-n1-error-text block">02 • Server Drop</span>
              <h3 className="text-sm font-bold text-n1-text-primary">Temporary Storage</h3>
              <p className="text-xs text-n1-text-secondary leading-relaxed">
                Drop files unlink and text clears on expiry, view limit, or deletion; minimal status and moderation records may remain.
              </p>
            </div>

            <div className="p-5 space-y-2">
              <span className="type-meta text-n1-tools block">03 • Execution</span>
              <h3 className="text-sm font-bold text-n1-text-primary">Browser-Local Computing</h3>
              <p className="text-xs text-n1-text-secondary leading-relaxed">
                All {TOOLS.length} tools and File Studio AES-256-GCM encryption compute strictly in local Workers, Canvas, and Web Crypto.
              </p>
            </div>

            <div className="p-5 space-y-2">
              <span className="type-meta text-n1-success-text block">04 • Passphrases</span>
              <h3 className="text-sm font-bold text-n1-text-primary">Salted bcryptjs Protection</h3>
              <p className="text-xs text-n1-text-secondary leading-relaxed">
                Drop passphrases use 12-round salted bcryptjs verification with scoped HMAC tokens.
              </p>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
