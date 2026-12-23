'use client';

import React, { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { Button } from '../ui/Button';
import { Badge } from '../ui/Badge';
import { useToast } from '../../hooks/use-toast';
import {
  buildDownloadablePlaygroundHtml,
  buildPlaygroundSandboxSrcdoc,
  PLAYGROUND_SANDBOX_ATTRS,
  validatePlaygroundMessageEvent,
  type PlaygroundDraft,
} from '../../lib/developer-studio/playground-sandbox';
import { DEV_STUDIO_LIMITS, type PlaygroundConsoleEntry } from '../../lib/developer-studio/types';

const CodeEditorSurface = dynamic(
  () => import('./CodeEditorSurface').then(m => m.CodeEditorSurface),
  {
    ssr: false,
    loading: () => <div className="h-56 rounded-xl border border-n1-border bg-n1-surface animate-pulse" />,
  }
);

const DEFAULT_DRAFT: PlaygroundDraft = {
  html: `<main class="card">
  <h1>N1 Isolated Sandbox</h1>
  <p id="status">Rendering inside opaque null origin...</p>
  <button id="btn" type="button">Trigger Log</button>
</main>`,
  css: `body {
  font-family: system-ui, sans-serif;
  margin: 0;
  padding: 20px;
  background: #0f1117;
  color: #f4f5f7;
}
.card {
  border: 1px solid rgba(255,255,255,0.14);
  border-radius: 12px;
  padding: 18px;
}
button {
  margin-top: 8px;
  padding: 8px 14px;
  border-radius: 8px;
  border: none;
  background: #ff7138; color: #1a100b;
  color: #fff;
  cursor: pointer;
}`,
  js: `const status = document.getElementById('status');
status.textContent = 'Sandbox origin: ' + String(window.origin);
console.log('Sandbox initialized safely.');

document.getElementById('btn').addEventListener('click', () => {
  console.info('User clicked button at ' + new Date().toISOString());
});`,
};

type EditorTab = 'html' | 'css' | 'js';
type PreviewWidthPreset = 'full' | 'tablet' | 'mobile';

export function CodePlaygroundPanel({
  externalJsCode,
}: {
  externalJsCode?: string;
}) {
  const { toast } = useToast();
  const [draft, setDraft] = useState<PlaygroundDraft>(DEFAULT_DRAFT);
  const [activeEditorTab, setActiveEditorTab] = useState<EditorTab>('html');
  const [livePreview, setLivePreview] = useState(true);
  const [previewWidth, setPreviewWidth] = useState<PreviewWidthPreset>('full');
  const [iframeKey, setIframeKey] = useState(1);
  const [isRunning, setIsRunning] = useState(false);
  const [stopped, setStopped] = useState(false);
  const [srcdoc, setSrcdoc] = useState('');
  const [consoleLogs, setConsoleLogs] = useState<PlaygroundConsoleEntry[]>([]);
  const runIdRef = useRef<string>(`pg_${Date.now()}`);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (externalJsCode !== undefined && externalJsCode.trim()) {
      setDraft(prev => ({ ...prev, js: externalJsCode }));
    }
  }, [externalJsCode]);

  const executeSandbox = React.useCallback((nextDraft: PlaygroundDraft) => {
    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
    const nextRunId = `pg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    runIdRef.current = nextRunId;
    setStopped(false);
    setIsRunning(true);
    setConsoleLogs([]);
    setSrcdoc(buildPlaygroundSandboxSrcdoc(nextDraft, nextRunId));
    setIframeKey(k => k + 1);

    timeoutRef.current = setTimeout(() => {
      setIsRunning(false);
    }, DEV_STUDIO_LIMITS.playgroundTimeoutMs);
  }, []);

  useEffect(() => {
    if (!livePreview) return;
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      debounceRef.current = null;
      executeSandbox(draft);
    }, 300);
    return () => {
      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
        debounceRef.current = null;
      }
    };
  }, [draft, livePreview, executeSandbox]);

  useEffect(() => {
    const onMessage = (ev: MessageEvent) => {
      const msg = validatePlaygroundMessageEvent(ev, runIdRef.current);
      if (!msg) return;
      if (msg.type === 'done' || msg.type === 'error') {
        if (timeoutRef.current) clearTimeout(timeoutRef.current);
        setIsRunning(false);
      }
      if (msg.type === 'console' || msg.type === 'error') {
        setConsoleLogs(prev => [
          ...prev.slice(-199),
          {
            id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            level: msg.level ?? (msg.type === 'error' ? 'error' : 'log'),
            message: msg.message || '',
            timestamp: Date.now(),
          },
        ]);
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  const handleStopAndResetFrame = () => {
    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
    runIdRef.current = `stopped_${Date.now()}`;
    setIsRunning(false);
    setStopped(true);
    setSrcdoc('');
    setIframeKey(k => k + 1);
    toast({ variant: 'info', title: 'Sandbox halted', description: 'Preview iframe unmounted cleanly.' });
  };

  const handleDownloadSource = (kind: 'bundle' | 'html' | 'css' | 'js') => {
    const map = {
      bundle: { name: 'n1-playground.html', content: buildDownloadablePlaygroundHtml(draft), mime: 'text/html' },
      html: { name: 'index.html', content: draft.html, mime: 'text/html' },
      css: { name: 'styles.css', content: draft.css, mime: 'text/css' },
      js: { name: 'script.js', content: draft.js, mime: 'text/javascript' },
    }[kind];
    const blob = new Blob([map.content], { type: `${map.mime};charset=utf-8` });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = map.name;
    a.click();
    URL.revokeObjectURL(url);
  };

  const widthClass =
    previewWidth === 'mobile'
      ? 'max-w-[390px] mx-auto'
      : previewWidth === 'tablet'
      ? 'max-w-[768px] mx-auto'
      : 'w-full';

  return (
    <div className="space-y-4">
      <div className="p-3 rounded-xl border border-n1-border bg-n1-surface flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="success">Isolated Opaque Origin Sandbox</Badge>
          <span className="text-[11px] font-mono text-n1-text-muted">
            sandbox=&quot;{PLAYGROUND_SANDBOX_ATTRS}&quot; · CSP connect-src &apos;none&apos;
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-1.5 text-xs text-n1-text-secondary cursor-pointer">
            <input
              type="checkbox"
              checked={livePreview}
              onChange={e => setLivePreview(e.target.checked)}
              className="rounded border-n1-border"
            />
            Live preview
          </label>
          <Button variant="primary" size="sm" onClick={() => executeSandbox(draft)}>
            Run Preview
          </Button>
          <Button variant="secondary" size="sm" onClick={handleStopAndResetFrame}>
            Stop / Unmount
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setDraft(DEFAULT_DRAFT);
              executeSandbox(DEFAULT_DRAFT);
            }}
          >
            Reset
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        {/* Editors side */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex gap-1.5" role="tablist" aria-label="Playground code tabs">
              {(['html', 'css', 'js'] as EditorTab[]).map(tab => (
                <button
                  key={tab}
                  type="button"
                  role="tab"
                  aria-selected={activeEditorTab === tab}
                  onClick={() => setActiveEditorTab(tab)}
                  className={`min-h-[36px] px-3 py-1 rounded-lg text-xs font-mono uppercase cursor-pointer ${
                    activeEditorTab === tab
                      ? 'bg-n1-accent text-n1-accent-foreground font-semibold'
                      : 'border border-n1-border bg-n1-surface-recessed text-n1-text-secondary'
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1.5">
              <Button
                variant="ghost"
                size="sm"
                onClick={async () => {
                  await navigator.clipboard.writeText(draft[activeEditorTab]);
                  toast({ variant: 'success', title: `${activeEditorTab.toUpperCase()} copied` });
                }}
              >
                Copy {activeEditorTab.toUpperCase()}
              </Button>
              <Button variant="secondary" size="sm" onClick={() => handleDownloadSource('bundle')}>
                Export .html
              </Button>
            </div>
          </div>

          <CodeEditorSurface
            label={`${activeEditorTab.toUpperCase()} Editor`}
            value={draft[activeEditorTab]}
            onChange={val => setDraft(prev => ({ ...prev, [activeEditorTab]: val }))}
            language={activeEditorTab === 'js' ? 'javascript' : activeEditorTab}
            minHeightClass="h-80"
          />
        </div>

        {/* Preview + Console side */}
        <div className="space-y-3">
          <div className="rounded-xl border border-n1-border bg-n1-surface overflow-hidden">
            <div className="px-3 py-2 bg-n1-surface-recessed border-b border-n1-border-subtle flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs">
                <span className="font-semibold text-n1-text-secondary">Preview</span>
                {isRunning && <Badge variant="warning">Running</Badge>}
                {stopped && <Badge variant="muted">Stopped</Badge>}
              </div>
              <div className="flex items-center gap-1">
                {(['full', 'tablet', 'mobile'] as PreviewWidthPreset[]).map(preset => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setPreviewWidth(preset)}
                    className={`px-2 py-1 rounded text-[11px] font-mono cursor-pointer ${
                      previewWidth === preset
                        ? 'bg-n1-accent-soft text-n1-accent-text border border-n1-accent-border'
                        : 'text-n1-text-muted hover:text-n1-text-primary'
                    }`}
                  >
                    {preset === 'full' ? '100%' : preset === 'tablet' ? '768px' : '390px'}
                  </button>
                ))}
              </div>
            </div>
            <div className="p-2 bg-n1-bg-subtle overflow-auto">
              {stopped ? (
                <div className="h-52 flex items-center justify-center text-xs text-n1-text-muted">
                  Sandbox stopped. Click Run Preview to mount a fresh isolated iframe.
                </div>
              ) : (
                <iframe
                  key={iframeKey}
                  title="N1 Isolated Code Playground Preview"
                  sandbox={PLAYGROUND_SANDBOX_ATTRS}
                  srcDoc={srcdoc}
                  className={`${widthClass} h-52 rounded-lg border border-n1-border bg-[#0f1117] block`}
                />
              )}
            </div>
          </div>

          <div className="rounded-xl border border-n1-border bg-n1-surface overflow-hidden">
            <div className="px-3 py-2 bg-n1-surface-recessed border-b border-n1-border-subtle flex items-center justify-between text-xs">
              <span className="font-semibold text-n1-text-secondary">
                Sandbox Console ({consoleLogs.length})
              </span>
              <button
                type="button"
                onClick={() => setConsoleLogs([])}
                className="text-[11px] text-n1-text-muted hover:text-n1-text-primary cursor-pointer"
              >
                Clear
              </button>
            </div>
            <div className="h-32 overflow-auto p-2.5 font-mono text-[11px] space-y-1">
              {consoleLogs.length === 0 ? (
                <p className="text-n1-text-muted">Console logs and runtime errors will appear here.</p>
              ) : (
                consoleLogs.map(entry => (
                  <div
                    key={entry.id}
                    className={
                      entry.level === 'error'
                        ? 'text-n1-error-text'
                        : entry.level === 'warn'
                        ? 'text-n1-warning-text'
                        : 'text-n1-text-primary'
                    }
                  >
                    [{entry.level.toUpperCase()}] {entry.message}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>

      <p className="text-[11px] text-n1-text-muted">
        Security boundary: code runs in a `null` opaque origin without access to N1 cookies, tokens, localStorage, or parent DOM, and CSP blocks outbound network calls. Note: tight synchronous infinite loops (`while(true){}`) still block the browser tab renderer thread until closed.
      </p>
    </div>
  );
}
