'use client';

import React, { useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Button } from '../components/ui';
import { FirstUseGuide } from '../components/onboarding/FirstUseGuide';
import { N1SpatialCore } from '../components/spatial/N1SpatialCore';
import type { BrandPillar } from '../components/brand/BrandLogo';
import { PortalQuickStudioDock } from '../components/shell/PortalQuickStudioDock';
import { TOOLS } from '../lib/tools-data';
import { getHomeDirectShortcuts, searchDestinations } from '../lib/search/task-search';

const SampleWorkflowDemo = dynamic(
  () => import('../components/portal/SampleWorkflowDemo').then(m => m.SampleWorkflowDemo),
  {
    ssr: false,
    loading: () => (
      <div className="h-[360px] rounded-2xl border border-n1-border bg-n1-surface animate-pulse" />
    ),
  }
);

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
  const [taskQuery, setTaskQuery] = useState('');
  const taskResults = taskQuery.trim() ? searchDestinations(taskQuery).slice(0, 6) : [];
  const directShortcuts = getHomeDirectShortcuts();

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
            <h1 className="type-display text-n1-text-primary">
              Share files, edit photos and work together.
            </h1>

            <p className="max-w-[58ch] text-base sm:text-[17px] text-n1-text-secondary leading-relaxed">
              No account needed. Share files with a link that expires, or open a browser tool directly below.
            </p>

            {/* Direct task search: "What do you want to do?" */}
            <div className="max-w-xl space-y-2.5">
              <label htmlFor="home-task-search" className="text-xs font-semibold text-n1-text-primary block">
                What do you want to do?
              </label>
              <form
                onSubmit={e => {
                  e.preventDefault();
                  const first = taskResults[0];
                  if (first) router.push(first.href);
                }}
                className="relative"
              >
                <input
                  id="home-task-search"
                  type="text"
                  value={taskQuery}
                  onChange={e => setTaskQuery(e.target.value)}
                  placeholder="Try 'compress photo' or 'merge PDF'"
                  aria-label="What do you want to do?"
                  className="w-full min-h-[46px] pl-4 pr-20 rounded-xl border border-n1-border bg-n1-surface text-base sm:text-sm text-n1-text-primary placeholder:text-n1-text-muted focus-ring"
                />
                {taskQuery && (
                  <button
                    type="submit"
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 min-h-[34px] px-3 rounded-lg bg-n1-accent text-n1-accent-fg text-xs font-semibold"
                  >
                    Open
                  </button>
                )}
              </form>

              {taskQuery.trim() && (
                <div className="rounded-xl border border-n1-border bg-n1-surface divide-y divide-n1-border-subtle overflow-hidden">
                  {taskResults.length === 0 ? (
                    <div className="px-4 py-3 flex items-center justify-between text-xs text-n1-text-secondary">
                      <span>No matching tool for &ldquo;{taskQuery.trim()}&rdquo;.</span>
                      <button
                        type="button"
                        onClick={() => setTaskQuery('')}
                        className="text-n1-accent-text font-semibold"
                      >
                        Clear
                      </button>
                    </div>
                  ) : (
                    taskResults.map(res => (
                      <Link
                        key={res.id}
                        href={res.href}
                        className="flex items-center justify-between gap-3 px-4 py-2.5 hover:bg-n1-surface-raised transition-colors focus-ring"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-n1-text-primary truncate">{res.title}</div>
                          <div className="text-[11px] text-n1-text-muted truncate">{res.description}</div>
                        </div>
                        <span className="text-xs font-semibold text-n1-accent-text shrink-0">→</span>
                      </Link>
                    ))
                  )}
                </div>
              )}

              <div className="flex flex-wrap gap-1.5">
                {directShortcuts.map(shortcut => (
                  <Link
                    key={shortcut.href}
                    href={shortcut.href}
                    className="min-h-[34px] inline-flex items-center px-2.5 py-1 rounded-lg border border-n1-border bg-n1-surface hover:bg-n1-surface-raised hover:border-n1-accent-border text-xs font-medium text-n1-text-secondary hover:text-n1-text-primary transition-colors focus-ring"
                  >
                    {shortcut.label}
                  </Link>
                ))}
              </div>
            </div>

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
                  Create a link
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
                className="inline-flex items-center justify-center min-h-[44px] px-3 text-sm font-medium text-n1-text-secondary hover:text-n1-text-primary transition-colors focus-ring w-full sm:w-auto"
              >
                Browse tools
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
          <div className="lg:col-span-5">
            <N1SpatialCore
              selectedPillar={activePillar}
              onSelectPillar={setActivePillar}
            />
          </div>
        </div>

        <PortalQuickStudioDock activePillar={activePillar} />
      </section>

      {/* ── Interactive Browser-Local Flow Demonstration ── */}
      <section id="sample-workflow" className="py-10 border-b border-n1-border-subtle space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div>
            <h2 className="type-title text-n1-text-primary">Try a sample workflow</h2>
          </div>
          <p className="text-xs text-n1-text-secondary max-w-md">
            Adjust real photo resize settings and run this sample workflow directly on your device—nothing leaves your browser.
          </p>
        </div>

        <SampleWorkflowDemo />
      </section>

      {/* ── Structured Compact Directory (Thin Dividers, Zero Card Grid) ── */}
      <section id="capabilities" className="py-10 border-b border-n1-border-subtle space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div>
            <h2 className="type-title text-n1-text-primary">Studios &amp; Automations</h2>
            <p className="text-xs text-n1-text-secondary mt-0.5">
              Dedicated editors for photos, PDFs, audio, video, OCR, files, code, and multi-step workflows.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <Link href="/workspace" className="font-semibold text-n1-accent-text hover:underline focus-ring rounded">
              Open Workspace →
            </Link>
            <Link href="/tools" className="font-medium text-n1-text-secondary hover:text-n1-text-primary focus-ring rounded">
              View {TOOLS.length} tools →
            </Link>
          </div>
        </div>

        <div className="rounded-xl border border-n1-border bg-n1-surface overflow-hidden">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-n1-border-subtle">
            {[0, 1, 2, 3].map(colIdx => (
              <div key={colIdx} className="divide-y divide-n1-border-subtle">
                {STUDIO_INDEX.slice(colIdx * 2, colIdx * 2 + 2).map(st => (
                  <Link
                    key={st.href}
                    href={st.href}
                    className="flex items-center justify-between gap-2 px-4 py-3.5 hover:bg-n1-surface-raised transition-colors group focus-ring"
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

        <div className="pt-2">
          <FirstUseGuide />
        </div>
      </section>

      {/* ── Explicit Privacy Boundaries ── */}
      <section className="py-8">
        <div className="rounded-xl border border-n1-border bg-n1-surface grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-n1-border-subtle">
          <div className="p-4 space-y-1">
            <h3 className="text-xs font-bold text-n1-text-primary">No accounts</h3>
            <p className="text-xs text-n1-text-secondary leading-relaxed">
              Use every tool and room without signing up or creating a profile.
            </p>
          </div>
          <div className="p-4 space-y-1">
            <h3 className="text-xs font-bold text-n1-text-primary">Temporary links</h3>
            <p className="text-xs text-n1-text-secondary leading-relaxed">
              Drop files unlink and text clears on expiry, view limit, or delete after one opening; minimal operational records may remain.
            </p>
          </div>
          <div className="p-4 space-y-1">
            <h3 className="text-xs font-bold text-n1-text-primary">On-device tools</h3>
            <p className="text-xs text-n1-text-secondary leading-relaxed">
              All {TOOLS.length} utilities and 6 studios process files locally in your browser without uploading them.
            </p>
          </div>
          <div className="p-4 space-y-1">
            <h3 className="text-xs font-bold text-n1-text-primary">Password locks</h3>
            <p className="text-xs text-n1-text-secondary leading-relaxed">
              Optional link passwords protect Drop openings alongside single-opening view enforcement.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
