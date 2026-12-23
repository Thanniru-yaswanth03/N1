'use client';

import React, { useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { Button } from '../ui/Button';
import { Badge } from '../ui/Badge';
import { useToast } from '../../hooks/use-toast';
import { clipboardStore } from '../../lib/clipboard/clipboard-store';
import { sharedAssetStore } from '../../lib/processing/asset-store';
import { processingEngine } from '../../lib/processing/engine';
import { DEV_STUDIO_LIMITS, type StructuredDataFormat } from '../../lib/developer-studio/types';
import {
  analyzeJsonLossless,
  compareJsonStructures,
  detectCsvDelimiter,
  explainLossyJsonBlockReason,
  formatJsonLossless,
  formatJsonText,
  inspectJsonPaths,
  jsonToTypeScriptInterfaces,
  parseCsvText,
  parseJsonSafe,
  validateAndFormatXml,
} from '../../lib/developer-studio/data-engine';
import { runHeavyJsonDiffInBlobWorker } from '../../lib/developer-studio/data-worker';
import { registerDeveloperStudioOperations } from '../../lib/developer-studio/operations';
import type { CodeSyntaxLanguage } from './CodeEditorSurface';

const CodeEditorSurface = dynamic(
  () => import('./CodeEditorSurface').then(m => m.CodeEditorSurface),
  {
    ssr: false,
    loading: () => (
      <div className="h-64 rounded-xl border border-n1-border bg-n1-surface animate-pulse" />
    ),
  }
);

type DataSubMode = 'convert' | 'tree' | 'json-diff' | 'csv' | 'xml' | 'typescript';

interface DataStudioPanelProps {
  inputText: string;
  onChangeInput: (val: string) => void;
  compareInputText: string;
  onChangeCompareInput: (val: string) => void;
  subMode: DataSubMode;
  onChangeSubMode: (mode: DataSubMode) => void;
}

const DEFAULT_JSON = `{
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

export function DataStudioPanel({
  inputText,
  onChangeInput,
  compareInputText,
  onChangeCompareInput,
  subMode,
  onChangeSubMode,
}: DataStudioPanelProps) {
  const { toast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [sourceFormat, setSourceFormat] = useState<StructuredDataFormat>('json');
  const [targetFormat, setTargetFormat] = useState<StructuredDataFormat>('yaml');
  const [outputText, setOutputText] = useState<string>('');
  const [errorDetail, setErrorDetail] = useState<string | null>(null);
  const [treeQuery, setTreeQuery] = useState('');
  const [collapsedPaths, setCollapsedPaths] = useState<Record<string, boolean>>({});
  const [protectCsvFormulas, setProtectCsvFormulas] = useState(true);
  const [selectedCsvCols, setSelectedCsvCols] = useState<string[]>([]);
  const [csvDelimiterOverride, setCsvDelimiterOverride] = useState<'auto' | ',' | ';' | '\t' | '|'>('auto');
  const [busy, setBusy] = useState(false);

  const activeJsonLossless = useMemo(() => {
    if (sourceFormat !== 'json' && subMode === 'convert') return null;
    if (subMode === 'convert' || subMode === 'tree' || subMode === 'json-diff' || subMode === 'typescript') {
      if (!inputText.trim()) return null;
      return analyzeJsonLossless(inputText);
    }
    return null;
  }, [inputText, sourceFormat, subMode]);

  const activeJsonParsed = useMemo(() => {
    if (sourceFormat !== 'json' && subMode === 'convert') return null;
    if (subMode === 'convert' || subMode === 'tree' || subMode === 'json-diff' || subMode === 'typescript') {
      return parseJsonSafe(inputText);
    }
    return null;
  }, [inputText, sourceFormat, subMode]);

  const jsonTreeResult = useMemo(() => {
    if (subMode !== 'tree' || !activeJsonParsed?.ok) return null;
    return inspectJsonPaths(activeJsonParsed.value, treeQuery);
  }, [subMode, activeJsonParsed, treeQuery]);

  const jsonDiffResult = useMemo(() => {
    if (subMode !== 'json-diff') return null;
    const leftLossy = explainLossyJsonBlockReason(inputText);
    if (leftLossy) return { error: `Left JSON: ${leftLossy}`, entries: [] };
    const rightLossy = explainLossyJsonBlockReason(compareInputText);
    if (rightLossy) return { error: `Right JSON: ${rightLossy}`, entries: [] };
    const leftParsed = parseJsonSafe(inputText);
    const rightParsed = parseJsonSafe(compareInputText);
    if (!leftParsed.ok) {
      return { error: `Left JSON error: ${leftParsed.error?.message}`, entries: [] };
    }
    if (!rightParsed.ok) {
      return { error: `Right JSON error: ${rightParsed.error?.message}`, entries: [] };
    }
    const diff = compareJsonStructures(leftParsed.value, rightParsed.value);
    return { error: null, entries: diff.entries, truncated: diff.truncated };
  }, [subMode, inputText, compareInputText]);

  const csvPreviewResult = useMemo(() => {
    if (subMode !== 'csv') return null;
    try {
      const delim = csvDelimiterOverride === 'auto' ? detectCsvDelimiter(inputText) : csvDelimiterOverride;
      return {
        parsed: parseCsvText(inputText, delim, DEV_STUDIO_LIMITS.maxCsvPreviewRows),
        error: null,
      };
    } catch (err) {
      return { parsed: null, error: err instanceof Error ? err.message : String(err) };
    }
  }, [subMode, inputText, csvDelimiterOverride]);

  const runConvert = async (nextFrom = sourceFormat, nextTo = targetFormat) => {
    setErrorDetail(null);
    setOutputText('');
    setBusy(true);
    try {
      if (nextFrom === 'json' && nextTo === 'json') {
        const res = formatJsonLossless(inputText, 2);
        if (!res.ok) throw new Error(res.error?.message || 'Invalid JSON');
        setOutputText(res.formatted);
        return;
      }
      registerDeveloperStudioOperations();
      const job = processingEngine.submitJob<
        { from: StructuredDataFormat; to: StructuredDataFormat; protectCsvFormulaInjection: boolean; selectedCsvColumns?: string[] },
        { text: string },
        { output: string }
      >({
        ownerId: 'studio:developer:data',
        operationId: 'studio.dev.data-transform',
        labelSafe: `Convert ${nextFrom.toUpperCase()} -> ${nextTo.toUpperCase()}`,
        input: { text: inputText },
        config: {
          from: nextFrom,
          to: nextTo,
          protectCsvFormulaInjection: protectCsvFormulas,
          selectedCsvColumns: selectedCsvCols.length > 0 ? selectedCsvCols : undefined,
        },
      });
      const result = await job.promise;
      setOutputText(result.output);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setOutputText('');
      setErrorDetail(msg);
    } finally {
      setBusy(false);
    }
  };

  const handleFormatJson = async (indent: 2 | 4 | 'minify') => {
    setErrorDetail(null);
    setOutputText('');
    setSourceFormat('json');
    setTargetFormat('json');
    setBusy(true);
    try {
      if (indent === 2 && inputText.length > 180_000) {
        const res = await runHeavyJsonDiffInBlobWorker({ mode: 'json-format', primary: inputText }).promise;
        setOutputText(String(res));
      } else {
        setOutputText(formatJsonText(inputText, indent));
      }
    } catch (err) {
      setOutputText('');
      setErrorDetail(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleGenerateTypeScript = () => {
    setErrorDetail(null);
    setOutputText('');
    const lossyReason = explainLossyJsonBlockReason(inputText);
    if (lossyReason) {
      setErrorDetail(lossyReason);
      return;
    }
    const parsed = parseJsonSafe(inputText);
    if (!parsed.ok) {
      setErrorDetail(parsed.error?.message || 'Invalid JSON');
      return;
    }
    setOutputText(jsonToTypeScriptInterfaces(parsed.value, 'DevStudioPayload'));
  };

  const handleValidateXml = () => {
    setErrorDetail(null);
    setOutputText('');
    try {
      const res = validateAndFormatXml(inputText);
      setOutputText(res.formatted);
      toast({
        variant: 'success',
        title: 'Valid XML (XXE-safe)',
        description: `Root <${res.rootTag}> with ${res.nodeCount} element(s).`,
      });
    } catch (err) {
      setOutputText('');
      setErrorDetail(err instanceof Error ? err.message : String(err));
    }
  };

  const handleLoadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > DEV_STUDIO_LIMITS.maxDataInputChars) {
      toast({
        variant: 'error',
        title: 'File exceeds size cap',
        description: `Max ${Math.round(DEV_STUDIO_LIMITS.maxDataInputChars / 1_000_000)}M characters supported.`,
      });
      return;
    }
    const text = await file.text();
    onChangeInput(text);
    const lower = file.name.toLowerCase();
    if (lower.endsWith('.yaml') || lower.endsWith('.yml')) setSourceFormat('yaml');
    else if (lower.endsWith('.toml')) setSourceFormat('toml');
    else if (lower.endsWith('.csv') || lower.endsWith('.tsv')) {
      setSourceFormat('csv');
      onChangeSubMode('csv');
    } else if (lower.endsWith('.xml')) {
      setSourceFormat('xml');
      onChangeSubMode('xml');
    } else {
      setSourceFormat('json');
    }
    await sharedAssetStore.acquireFromBlob({
      blob: file,
      filename: file.name,
      mimeType: file.type || 'text/plain',
      ownerId: 'studio:developer:data',
      sessionId: 'dev_studio_data',
      retention: 'temporary',
    });
  };

  const handleCopy = async (txt: string, label: string) => {
    if (!txt) return;
    await navigator.clipboard.writeText(txt);
    toast({ variant: 'success', title: `${label} copied` });
  };

  const handleSaveToClipboardShelf = () => {
    const payload = errorDetail ? '' : outputText;
    if (!payload.trim()) return;
    clipboardStore.addTextItem({
      title: `Developer Data (${subMode.toUpperCase()})`,
      text: payload,
      source: 'tool-output',
      sourceLabel: 'Developer Studio',
    });
    toast({ variant: 'success', title: 'Saved to N1 Smart Clipboard' });
  };

  const handleDownloadOutput = () => {
    if (errorDetail || !outputText) return;
    const content = outputText;
    const ext =
      subMode === 'typescript'
        ? 'ts'
        : subMode === 'xml'
        ? 'xml'
        : subMode === 'csv'
        ? 'csv'
        : targetFormat;
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `n1-data-output.${ext}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const inputLang: CodeSyntaxLanguage =
    subMode === 'xml'
      ? 'xml'
      : subMode === 'csv'
      ? 'text'
      : subMode === 'convert'
      ? sourceFormat === 'csv'
        ? 'text'
        : sourceFormat
      : 'json';

  const outputLang: CodeSyntaxLanguage =
    subMode === 'typescript'
      ? 'javascript'
      : subMode === 'xml'
      ? 'xml'
      : targetFormat === 'csv'
      ? 'text'
      : targetFormat;

  const subModes: Array<{ id: DataSubMode; label: string }> = [
    { id: 'convert', label: 'Format & Convert' },
    { id: 'tree', label: 'JSON Tree & Paths' },
    { id: 'json-diff', label: 'JSON Diff' },
    { id: 'csv', label: 'CSV Inspector' },
    { id: 'xml', label: 'XML Validator' },
    { id: 'typescript', label: 'JSON -> TypeScript' },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-n1-border-subtle">
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Data Studio modes">
          {subModes.map(m => (
            <button
              key={m.id}
              type="button"
              role="tab"
              aria-selected={subMode === m.id}
              onClick={() => {
                setErrorDetail(null);
                onChangeSubMode(m.id);
              }}
              className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                subMode === m.id
                  ? 'bg-n1-accent text-n1-accent-foreground font-semibold'
                  : 'border border-n1-border bg-n1-surface-recessed text-n1-text-secondary hover:text-n1-text-primary'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,.yaml,.yml,.toml,.csv,.tsv,.xml,.txt"
            onChange={handleLoadFile}
            className="hidden"
          />
          <Button variant="secondary" size="sm" onClick={() => fileInputRef.current?.click()}>
            Import File
          </Button>
          <Button variant="ghost" size="sm" onClick={() => onChangeInput(DEFAULT_JSON)}>
            Sample JSON
          </Button>
        </div>
      </div>

      {/* Controls row */}
      {subMode === 'convert' && (
        <div className="p-3 rounded-xl border border-n1-border bg-n1-surface flex flex-wrap items-center gap-2.5">
          <label className="text-xs font-medium text-n1-text-secondary flex items-center gap-1.5">
            From
            <select
              aria-label="Source format"
              value={sourceFormat}
              onChange={e => setSourceFormat(e.target.value as StructuredDataFormat)}
              className="px-2.5 py-1.5 rounded-lg border border-n1-border bg-n1-surface-recessed text-xs font-mono text-n1-text-primary"
            >
              <option value="json">JSON</option>
              <option value="yaml">YAML (Safe Core Schema)</option>
              <option value="toml">TOML</option>
              <option value="csv">CSV</option>
              <option value="xml">XML</option>
            </select>
          </label>
          <span className="text-xs text-n1-text-muted">→</span>
          <label className="text-xs font-medium text-n1-text-secondary flex items-center gap-1.5">
            To
            <select
              aria-label="Target format"
              value={targetFormat}
              onChange={e => setTargetFormat(e.target.value as StructuredDataFormat)}
              className="px-2.5 py-1.5 rounded-lg border border-n1-border bg-n1-surface-recessed text-xs font-mono text-n1-text-primary"
            >
              <option value="json">JSON</option>
              <option value="yaml">YAML</option>
              <option value="toml">TOML</option>
              <option value="csv">CSV</option>
              <option value="xml">XML (Validate & Format)</option>
            </select>
          </label>
          <Button variant="primary" size="sm" disabled={busy} onClick={() => void runConvert()}>
            {busy ? 'Running...' : 'Convert'}
          </Button>
          <Button variant="secondary" size="sm" disabled={busy} onClick={() => void handleFormatJson(2)}>
            Beautify JSON
          </Button>
          <Button variant="secondary" size="sm" disabled={busy} onClick={() => void handleFormatJson('minify')}>
            Minify JSON
          </Button>
          <label className="ml-auto inline-flex items-center gap-1.5 text-[11px] text-n1-text-secondary cursor-pointer">
            <input
              type="checkbox"
              checked={protectCsvFormulas}
              onChange={e => setProtectCsvFormulas(e.target.checked)}
              className="rounded border-n1-border"
            />
            CSV formula-injection protection
          </label>
        </div>
      )}

      {subMode === 'typescript' && (
        <div className="p-3 rounded-xl border border-n1-border bg-n1-surface flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-n1-text-secondary">
            Generates structural TypeScript `interface` declarations including optional array fields.
          </span>
          <Button variant="primary" size="sm" onClick={handleGenerateTypeScript}>
            Generate TypeScript Interfaces
          </Button>
        </div>
      )}

      {subMode === 'xml' && (
        <div className="p-3 rounded-xl border border-n1-border bg-n1-surface flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-n1-text-secondary">
            Strict local XML tokenizer. Rejects <code>&lt;!DOCTYPE&gt;</code> &amp; <code>&lt;!ENTITY&gt;</code> (XXE blocked).
          </span>
          <Button variant="primary" size="sm" onClick={handleValidateXml}>
            Validate &amp; Format XML
          </Button>
        </div>
      )}

      {activeJsonLossless?.ok && activeJsonLossless.duplicateWarnings.length > 0 && (
        <div role="status" className="p-3 rounded-xl border border-amber-500/30 bg-amber-500/10 text-xs text-amber-800 dark:text-amber-200 space-y-1">
          <p className="font-semibold">
            Duplicate object keys detected ({activeJsonLossless.duplicateWarnings.length}) — lossless JSON Beautify/Minify preserves all members cleanly, while YAML/TOML/CSV/Diff conversions are blocked to avoid dropping data.
          </p>
          <p className="font-mono text-[11px]">
            {activeJsonLossless.duplicateWarnings
              .slice(0, 4)
              .map(w => `"${w.key}" at ${w.path} (line ${w.line})`)
              .join(' · ')}
          </p>
        </div>
      )}

      {errorDetail && (
        <div role="alert" className="p-3 rounded-xl border border-n1-error-border bg-n1-error-soft text-xs font-mono text-n1-error-text">
          {errorDetail}
        </div>
      )}

      {/* Dual editor / tree / diff / csv layouts */}
      {subMode === 'json-diff' ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <CodeEditorSurface
              label="Left JSON"
              value={inputText}
              onChange={onChangeInput}
              language="json"
              minHeightClass="h-56"
            />
            <CodeEditorSurface
              label="Right JSON"
              value={compareInputText}
              onChange={onChangeCompareInput}
              language="json"
              minHeightClass="h-56"
            />
          </div>
          <div className="rounded-xl border border-n1-border bg-n1-surface p-4 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-n1-text-secondary">
                Structural Differences
              </span>
              {!jsonDiffResult?.error && (
                <Badge variant={jsonDiffResult?.entries.length ? 'warning' : 'success'}>
                  {jsonDiffResult?.entries.length ?? 0} difference(s)
                </Badge>
              )}
            </div>
            {jsonDiffResult?.error ? (
              <p className="text-xs font-mono text-n1-error-text">{jsonDiffResult.error}</p>
            ) : jsonDiffResult?.entries.length === 0 ? (
              <p className="text-xs text-n1-text-muted">Both JSON structures are semantically identical.</p>
            ) : (
              <div className="max-h-64 overflow-auto divide-y divide-n1-border-subtle text-xs font-mono">
                {jsonDiffResult?.entries.map((entry, idx) => (
                  <div key={`${entry.path}-${idx}`} className="py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <span className="text-n1-text-primary font-semibold break-all">{entry.path}</span>
                    <div className="flex items-center gap-2 flex-wrap">
                      <Badge
                        variant={
                          entry.kind === 'added'
                            ? 'success'
                            : entry.kind === 'removed'
                            ? 'error'
                            : 'warning'
                        }
                      >
                        {entry.kind}
                      </Badge>
                      <span className="text-n1-text-muted">
                        {entry.leftValue !== undefined ? JSON.stringify(entry.leftValue) : '—'} →{' '}
                        {entry.rightValue !== undefined ? JSON.stringify(entry.rightValue) : '—'}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : subMode === 'tree' ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <CodeEditorSurface
            label="JSON Source"
            value={inputText}
            onChange={onChangeInput}
            language="json"
            minHeightClass="h-80"
          />
          <div className="rounded-xl border border-n1-border bg-n1-surface flex flex-col h-80 overflow-hidden">
            <div className="p-2.5 border-b border-n1-border-subtle bg-n1-surface-recessed flex items-center gap-2">
              <input
                type="search"
                aria-label="Filter JSON paths"
                value={treeQuery}
                onChange={e => setTreeQuery(e.target.value)}
                placeholder="Search key, value, or $.path..."
                className="flex-1 px-2.5 py-1.5 rounded-lg border border-n1-border bg-n1-surface text-xs font-mono text-n1-text-primary focus:outline-none focus:border-n1-accent"
              />
              {activeJsonParsed?.ok && jsonTreeResult && (
                <Badge variant="muted">{jsonTreeResult.nodes.length} nodes</Badge>
              )}
            </div>
            <div className="flex-1 overflow-auto p-3 font-mono text-xs space-y-1">
              {!activeJsonParsed?.ok ? (
                <div className="text-n1-error-text">
                  {activeJsonParsed?.error?.message || 'Invalid JSON'}{' '}
                  {activeJsonParsed?.error?.line ? `(Line ${activeJsonParsed.error.line}, Col ${activeJsonParsed.error.column})` : ''}
                </div>
              ) : (
                jsonTreeResult?.nodes.map(node => {
                  const isHiddenUnderCollapsed = Object.keys(collapsedPaths).some(
                    cp => collapsedPaths[cp] && node.path !== cp && (node.path.startsWith(`${cp}.`) || node.path.startsWith(`${cp}[`))
                  );
                  if (isHiddenUnderCollapsed) return null;
                  const expandable = node.type === 'object' || node.type === 'array';
                  return (
                    <div
                      key={node.path}
                      style={{ paddingLeft: `${node.depth * 14}px` }}
                      className="flex items-center justify-between gap-2 py-0.5 rounded hover:bg-n1-surface-hover px-1"
                    >
                      <div className="flex items-center gap-1.5 min-w-0">
                        {expandable ? (
                          <button
                            type="button"
                            onClick={() =>
                              setCollapsedPaths(prev => ({ ...prev, [node.path]: !prev[node.path] }))
                            }
                            className="w-4 text-n1-text-muted hover:text-n1-text-primary cursor-pointer"
                            aria-label={`Toggle ${node.path}`}
                          >
                            {collapsedPaths[node.path] ? '▸' : '▾'}
                          </button>
                        ) : (
                          <span className="w-4 inline-block" />
                        )}
                        <span className="text-n1-accent-text font-semibold truncate">{node.key}</span>
                        <span className="text-n1-text-muted truncate">{node.preview}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleCopy(node.path, 'JSONPath')}
                        className="text-[10px] text-n1-text-muted hover:text-n1-accent-text shrink-0 cursor-pointer"
                      >
                        {node.path}
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      ) : subMode === 'csv' ? (
        <div className="space-y-4">
          <div className="p-3 rounded-xl border border-n1-border bg-n1-surface flex flex-wrap items-center gap-3">
            <label className="text-xs font-medium text-n1-text-secondary flex items-center gap-1.5">
              Delimiter
              <select
                aria-label="CSV delimiter"
                value={csvDelimiterOverride}
                onChange={e => setCsvDelimiterOverride(e.target.value as 'auto' | ',' | ';' | '\t' | '|')}
                className="px-2 py-1 rounded-lg border border-n1-border bg-n1-surface-recessed text-xs font-mono text-n1-text-primary"
              >
                <option value="auto">Auto ({csvPreviewResult?.parsed?.delimiter === '\t' ? 'TAB' : csvPreviewResult?.parsed?.delimiter ?? ','})</option>
                <option value=",">Comma (,)</option>
                <option value=";">Semicolon (;)</option>
                <option value="\t">Tab (\t)</option>
                <option value="|">Pipe (|)</option>
              </select>
            </label>
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                setSourceFormat('csv');
                setTargetFormat('json');
                void runConvert('csv', 'json');
              }}
            >
              Export Selected Columns -&gt; JSON
            </Button>
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <CodeEditorSurface
              label="CSV / Delimited Source"
              value={inputText}
              onChange={onChangeInput}
              language="text"
              minHeightClass="h-64"
            />
            <CodeEditorSurface
              label="Converted JSON Output"
              value={outputText}
              readOnly
              language="json"
              minHeightClass="h-64"
            />
          </div>
          {csvPreviewResult?.parsed && csvPreviewResult.parsed.headers.length > 0 && (
            <div className="rounded-xl border border-n1-border bg-n1-surface overflow-hidden">
              <div className="p-2.5 bg-n1-surface-recessed border-b border-n1-border-subtle flex flex-wrap items-center gap-2 text-xs">
                <span className="font-semibold text-n1-text-secondary">Columns ({csvPreviewResult.parsed.headers.length}):</span>
                {csvPreviewResult.parsed.headers.map(col => {
                  const active = selectedCsvCols.length === 0 || selectedCsvCols.includes(col);
                  return (
                    <button
                      key={col}
                      type="button"
                      onClick={() =>
                        setSelectedCsvCols(prev =>
                          prev.includes(col) ? prev.filter(c => c !== col) : [...prev, col]
                        )
                      }
                      className={`px-2 py-0.5 rounded border text-[11px] font-mono cursor-pointer ${
                        active
                          ? 'border-n1-accent-border bg-n1-accent-soft text-n1-accent-text'
                          : 'border-n1-border bg-n1-surface text-n1-text-muted'
                      }`}
                    >
                      {col}
                    </button>
                  );
                })}
                {selectedCsvCols.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedCsvCols([])}
                    className="text-[11px] text-n1-text-muted underline ml-auto cursor-pointer"
                  >
                    All columns
                  </button>
                )}
              </div>
              <div className="overflow-auto max-h-64">
                <table className="w-full text-left text-xs font-mono">
                  <thead className="bg-n1-surface-recessed border-b border-n1-border-subtle">
                    <tr>
                      {csvPreviewResult.parsed.headers.map((h, i) => (
                        <th key={`${h}-${i}`} className="px-3 py-2 text-n1-text-secondary font-semibold whitespace-nowrap">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-n1-border-subtle">
                    {csvPreviewResult.parsed.rows.slice(0, 100).map((row, rIdx) => (
                      <tr key={rIdx} className="hover:bg-n1-surface-hover">
                        {csvPreviewResult.parsed!.headers.map((_, cIdx) => (
                          <td key={cIdx} className="px-3 py-1.5 text-n1-text-primary whitespace-nowrap max-w-[220px] truncate">
                            {row[cIdx] ?? ''}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <CodeEditorSurface
            label="Input Source"
            value={inputText}
            onChange={onChangeInput}
            language={inputLang}
            minHeightClass="h-80"
          />
          <CodeEditorSurface
            label="Validated / Converted Output"
            value={outputText}
            readOnly
            placeholder="Run conversion, format, validation, or TypeScript generation..."
            language={outputLang}
            minHeightClass="h-80"
          />
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <span className="text-[11px] text-n1-text-muted">
          Local bounded engine (12M char limit, YAML `CORE_SCHEMA`, XXE blocked, CSV formula-safe).
        </span>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            disabled={Boolean(errorDetail) || !outputText}
            onClick={() => void handleCopy(outputText, 'Data output')}
          >
            Copy Output
          </Button>
          <Button
            variant="secondary"
            size="sm"
            disabled={Boolean(errorDetail) || !outputText}
            onClick={handleSaveToClipboardShelf}
          >
            + N1 Clipboard
          </Button>
          <Button
            variant="secondary"
            size="sm"
            disabled={Boolean(errorDetail) || !outputText}
            onClick={handleDownloadOutput}
          >
            Download File
          </Button>
        </div>
      </div>
    </div>
  );
}
