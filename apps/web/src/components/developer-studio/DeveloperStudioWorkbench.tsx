'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { useToast } from '../../hooks/use-toast';
import { DEV_STUDIO_TARGET, useIncomingToolHandoff } from '../../lib/handoff/handoff-store';
import { sharedAssetStore } from '../../lib/processing/asset-store';
import { registerDeveloperStudioOperations } from '../../lib/developer-studio/operations';
import type { DeveloperStudioSection } from '../../lib/developer-studio/types';
import { DataStudioPanel } from './DataStudioPanel';
import { CodePlaygroundPanel } from './CodePlaygroundPanel';
import { ApiStudioPanel } from './ApiStudioPanel';
import { SqliteStudioPanel } from './SqliteStudioPanel';
import { DeveloperUtilitiesPanel, DeveloperVisualizationPanel } from './UtilitiesAndVizPanels';

const SECTIONS: Array<{
  id: DeveloperStudioSection;
  label: string;
  badge: string;
  description: string;
}> = [
  {
    id: 'data',
    label: 'Data Studio',
    badge: 'Local',
    description: 'JSON, YAML, TOML, XML, CSV, TypeScript types & structural diff',
  },
  {
    id: 'playground',
    label: 'Code Sandbox',
    badge: 'Isolated',
    description: 'HTML/CSS/JS opaque-origin sandbox preview & console',
  },
  {
    id: 'api',
    label: 'API Client',
    badge: 'Network',
    description: 'Browser-direct HTTP requests, cURL import/export & CORS diagnostics',
  },
  {
    id: 'sqlite',
    label: 'SQLite Studio',
    badge: 'WASM',
    description: 'Isolated Web Worker SQLite 3 playground, schema & exports',
  },
  {
    id: 'utilities',
    label: 'Utilities',
    badge: 'Local',
    description: 'JWT inspector, Regex, Cron, Encoders, Crypto, .env & Logs',
  },
  {
    id: 'visualize',
    label: 'Visualize & Git',
    badge: 'Local',
    description: 'Sanitized Mermaid diagrams, CSS gradients, colors & Git ref',
  },
];

const DEFAULT_JSON_INPUT = `{
  "service": "n1-developer-studio",
  "version": "2.0.0",
  "privacy": {
    "localProcessing": true,
    "telemetry": false
  },
  "modules": [
    { "id": "data", "latencyMs": 1.4, "offline": true },
    { "id": "sqlite", "latencyMs": 3.8, "offline": true }
  ]
}`;

const DEFAULT_COMPARE_JSON = `{
  "service": "n1-developer-studio",
  "version": "2.0.1",
  "privacy": {
    "localProcessing": true,
    "telemetry": false
  },
  "modules": [
    { "id": "data", "latencyMs": 1.2, "offline": true },
    { "id": "sqlite", "latencyMs": 3.8, "offline": true },
    { "id": "api", "latencyMs": 12.0, "offline": false }
  ]
}`;

export function DeveloperStudioWorkbench() {
  const { toast } = useToast();
  const searchParams = useSearchParams();
  const [section, setSection] = useState<DeveloperStudioSection>('data');
  const [dataInput, setDataInput] = useState(DEFAULT_JSON_INPUT);
  const [compareInput, setCompareInput] = useState(DEFAULT_COMPARE_JSON);
  const [dataSubMode, setDataSubMode] = useState<
    'convert' | 'tree' | 'json-diff' | 'csv' | 'xml' | 'typescript'
  >('convert');
  const [externalCode, setExternalCode] = useState<string | undefined>(undefined);
  const [externalUtilText, setExternalUtilText] = useState<string | undefined>(undefined);
  const [sqliteBytes, setSqliteBytes] = useState<Uint8Array | null>(null);
  const [sqliteName, setSqliteName] = useState<string | null>(null);
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);

  useEffect(() => {
    registerDeveloperStudioOperations();
  }, []);

  useEffect(() => {
    const mode = searchParams?.get('mode') || searchParams?.get('tab');
    if (
      mode === 'data' ||
      mode === 'playground' ||
      mode === 'api' ||
      mode === 'sqlite' ||
      mode === 'utilities' ||
      mode === 'visualize'
    ) {
      setSection(mode);
    }
  }, [searchParams]);

  useIncomingToolHandoff(DEV_STUDIO_TARGET, async handoff => {
    try {
      if (handoff.textPayload !== undefined) {
        const txt = handoff.textPayload;
        const trimmed = txt.trim();
        if (trimmed.split('.').length === 3 && trimmed.startsWith('eyJ')) {
          setExternalUtilText(txt);
          setSection('utilities');
        } else if (/^\s*</.test(trimmed)) {
          setDataInput(txt);
          setDataSubMode('xml');
          setSection('data');
        } else if (/^\s*[[{]/.test(trimmed)) {
          setDataInput(txt);
          setSection('data');
        } else if (/\b(ERROR|WARN|INFO)\b/.test(trimmed)) {
          setExternalUtilText(txt);
          setSection('utilities');
        } else {
          setDataInput(txt);
          setExternalCode(txt);
          setSection('data');
        }
        toast({ variant: 'success', title: 'Loaded text into Developer Studio' });
        return;
      }

      const firstRef = handoff.assetRefs[0];
      if (!firstRef) return;
      const blob = await sharedAssetStore.readBlob(firstRef.id);
      if (!blob) return;

      const lower = firstRef.filename.toLowerCase();
      if (lower.endsWith('.sqlite') || lower.endsWith('.sqlite3') || lower.endsWith('.db')) {
        const bytes = new Uint8Array(await blob.arrayBuffer());
        setSqliteBytes(bytes);
        setSqliteName(firstRef.filename);
        setSection('sqlite');
        toast({ variant: 'success', title: `Opened ${firstRef.filename} in SQLite Studio` });
        return;
      }

      const text = await blob.text();
      if (lower.endsWith('.csv') || lower.endsWith('.tsv')) {
        setDataInput(text);
        setDataSubMode('csv');
        setSection('data');
      } else if (lower.endsWith('.xml')) {
        setDataInput(text);
        setDataSubMode('xml');
        setSection('data');
      } else if (lower.endsWith('.log')) {
        setExternalUtilText(text);
        setSection('utilities');
      } else if (lower.endsWith('.js') || lower.endsWith('.html') || lower.endsWith('.css')) {
        setExternalCode(text);
        setSection('playground');
      } else {
        setDataInput(text);
        setSection('data');
      }
      toast({ variant: 'success', title: `Loaded ${firstRef.filename}` });
    } catch (err) {
      toast({
        variant: 'error',
        title: 'Handoff import failed',
        description: err instanceof Error ? err.message : String(err),
      });
    }
  });

  const activeMeta = SECTIONS.find(s => s.id === section) ?? SECTIONS[0]!;

  return (
    <div className="space-y-4 pb-16 lg:pb-6">
      {/* Precision Workspace Header */}
      <header className="rounded-2xl border border-n1-border bg-n1-surface p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-n1-text-primary">
              N1 Developer Studio
            </h1>
            <Badge variant={section === 'api' ? 'warning' : 'success'}>
              {section === 'api' ? 'Network-Dependent' : '100% Browser-Local'}
            </Badge>
          </div>
          <p className="text-xs text-n1-text-secondary truncate">{activeMeta.description}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            className="lg:hidden min-h-[40px]"
            onClick={() => setMobileSheetOpen(v => !v)}
          >
            Switch Module ({activeMeta.label})
          </Button>
          <Link
            href="/tools"
            className="inline-flex items-center min-h-[40px] px-3 py-1.5 rounded-lg border border-n1-border bg-n1-surface-recessed text-xs font-medium text-n1-text-secondary hover:text-n1-text-primary"
          >
            All 32 Tools
          </Link>
        </div>
      </header>

      {/* Mobile module sheet */}
      {mobileSheetOpen && (
        <div className="lg:hidden rounded-2xl border border-n1-border bg-n1-surface p-3 grid grid-cols-2 gap-2">
          {SECTIONS.map(item => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setSection(item.id);
                setMobileSheetOpen(false);
              }}
              className={`min-h-[48px] p-2.5 rounded-xl text-left border cursor-pointer ${
                section === item.id
                  ? 'border-n1-accent bg-n1-accent-soft text-n1-accent-text'
                  : 'border-n1-border bg-n1-surface-recessed text-n1-text-secondary'
              }`}
            >
              <div className="text-xs font-semibold">{item.label}</div>
              <div className="text-[10px] opacity-80">{item.badge}</div>
            </button>
          ))}
        </div>
      )}

      {/* Desktop contextual rail + main workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <aside className="hidden lg:flex lg:col-span-3 xl:col-span-2 flex-col gap-1.5 p-2.5 rounded-2xl border border-n1-border bg-n1-surface sticky top-4">
          {SECTIONS.map(item => {
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id)}
                className={`w-full text-left p-2.5 rounded-xl transition-colors cursor-pointer ${
                  active
                    ? 'bg-n1-accent text-n1-accent-foreground'
                    : 'hover:bg-n1-surface-hover text-n1-text-secondary'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold">{item.label}</span>
                  <span
                    className={`text-[10px] font-mono px-1.5 py-0.5 rounded ${
                      active
                        ? 'bg-n1-surface/20 text-n1-accent-foreground'
                        : 'bg-n1-surface-recessed text-n1-text-muted'
                    }`}
                  >
                    {item.badge}
                  </span>
                </div>
              </button>
            );
          })}
        </aside>

        <section className="lg:col-span-9 xl:col-span-10 min-w-0 rounded-2xl border border-n1-border bg-n1-surface-recessed p-3 sm:p-4">
          {section === 'data' && (
            <DataStudioPanel
              inputText={dataInput}
              onChangeInput={setDataInput}
              compareInputText={compareInput}
              onChangeCompareInput={setCompareInput}
              subMode={dataSubMode}
              onChangeSubMode={setDataSubMode}
            />
          )}
          {section === 'playground' && <CodePlaygroundPanel externalJsCode={externalCode} />}
          {section === 'api' && <ApiStudioPanel />}
          {section === 'sqlite' && (
            <SqliteStudioPanel
              incomingSqliteBytes={sqliteBytes}
              incomingSqliteName={sqliteName}
            />
          )}
          {section === 'utilities' && <DeveloperUtilitiesPanel externalText={externalUtilText} />}
          {section === 'visualize' && <DeveloperVisualizationPanel />}
        </section>
      </div>

      {/* Mobile bottom switcher */}
      <nav
        aria-label="Developer Studio mobile navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 border-t border-n1-border bg-n1-surface px-2 py-1.5 grid grid-cols-6 gap-1 pb-[max(0.375rem,env(safe-area-inset-bottom))]"
      >
        {SECTIONS.map(item => (
          <button
            key={item.id}
            type="button"
            onClick={() => setSection(item.id)}
            className={`min-h-[42px] px-1 py-1 rounded-lg text-[10px] font-medium truncate cursor-pointer ${
              section === item.id
                ? 'bg-n1-accent text-n1-accent-foreground font-semibold'
                : 'text-n1-text-secondary'
            }`}
          >
            {item.label.split(' ')[0]}
          </button>
        ))}
      </nav>
    </div>
  );
}
