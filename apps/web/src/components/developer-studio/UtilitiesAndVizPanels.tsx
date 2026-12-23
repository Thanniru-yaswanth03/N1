'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Button } from '../ui/Button';
import { Badge } from '../ui/Badge';
import { useToast } from '../../hooks/use-toast';
import { RegexTesterTool } from '../tools/impl/RegexTesterTool';
import { CronParserTool } from '../tools/impl/CronParserTool';
import {
  analyzeLogs,
  compareEnvFiles,
  computeLineDiff,
  digestTextSha,
  generateCryptoPassword,
  inspectJwtToken,
  transformEncodedText,
  type TextEncodingMode,
} from '../../lib/developer-studio/utilities-engine';
import {
  buildGradientCss,
  DEFAULT_MERMAID_DIAGRAM,
  GIT_COMMAND_REFERENCE,
  parseAndConvertColor,
  renderSanitizedMermaidDiagram,
  type GradientStop,
  type GradientType,
} from '../../lib/developer-studio/visualization-engine';
import { useTheme } from '../theme-provider';

type UtilSubMode = 'jwt' | 'regex' | 'cron' | 'encode' | 'crypto' | 'diff' | 'env' | 'logs';

export function DeveloperUtilitiesPanel({
  externalText,
  initialSubMode = 'jwt',
}: {
  externalText?: string;
  initialSubMode?: UtilSubMode;
}) {
  const { toast } = useToast();
  const [subMode, setSubMode] = useState<UtilSubMode>(initialSubMode);

  // JWT
  const [jwtInput, setJwtInput] = useState(
    'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJ1c2VyXzAxIiwibmFtZSI6IkRldiBTdHVkaW8iLCJpYXQiOjE3MDAwMDAwMDAsImV4cCI6MTg5MDAwMDAwMH0.signature_not_checked'
  );
  const jwtInfo = useMemo(() => inspectJwtToken(jwtInput), [jwtInput]);

  // Encoders
  const [encInput, setEncInput] = useState('Hello N1 2.0 Developer Studio! π = 3.14');
  const [encMode, setEncMode] = useState<TextEncodingMode>('base64-encode');
  const encOutput = useMemo(() => {
    try {
      return { ok: true as const, value: transformEncodedText(encInput, encMode) };
    } catch (err) {
      return { ok: false as const, error: err instanceof Error ? err.message : String(err) };
    }
  }, [encInput, encMode]);

  // Crypto / UUID / Hash / Timestamp
  const [hashInput, setHashInput] = useState('n1-developer-studio');
  const [sha256, setSha256] = useState('');
  const [sha512, setSha512] = useState('');
  const [pwLength, setPwLength] = useState(24);
  const [pwResult, setPwResult] = useState<{ password: string; entropyBits: number } | null>(null);
  const [uuidList, setUuidList] = useState<string[]>([]);
  const [epochSec, setEpochSec] = useState(() => Math.floor(Date.now() / 1000));

  useEffect(() => {
    let active = true;
    void Promise.all([
      digestTextSha(hashInput, 'SHA-256'),
      digestTextSha(hashInput, 'SHA-512'),
    ]).then(([h256, h512]) => {
      if (!active) return;
      setSha256(h256);
      setSha512(h512);
    });
    return () => {
      active = false;
    };
  }, [hashInput]);

  useEffect(() => {
    if (!externalText) return;
    const trimmed = externalText.trim();
    if (trimmed.split('.').length === 3 && trimmed.startsWith('eyJ')) {
      setJwtInput(trimmed);
      setSubMode('jwt');
    } else if (/^\s*\{.*"level"|\b(ERROR|WARN|INFO)\b/.test(trimmed)) {
      setLogsInput(trimmed);
      setSubMode('logs');
    } else if (/^[A-Z0-9_]+=/m.test(trimmed)) {
      setEnvRight(trimmed);
      setSubMode('env');
    }
  }, [externalText]);

  // Text & Code Diff
  const [diffLeft, setDiffLeft] = useState('const mode = "local";\nconst workers = 2;\nexport default mode;');
  const [diffRight, setDiffRight] = useState('const mode = "local-worker";\nconst workers = 4;\nconst strictCsp = true;\nexport default mode;');
  const lineDiffResult = useMemo(() => computeLineDiff(diffLeft, diffRight), [diffLeft, diffRight]);

  // .env Compare with Secret Masking
  const [envLeft, setEnvLeft] = useState('NODE_ENV=development\nPORT=5000\nJWT_SECRET=dev_local_secret_9876\nAPI_KEY=sk_live_example_12345');
  const [envRight, setEnvRight] = useState('NODE_ENV=production\nPORT=5000\nJWT_SECRET=prod_rotated_secret_5555\nCDN_ORIGIN=https://n1.local');
  const [revealEnvSecrets, setRevealEnvSecrets] = useState(false);
  const envDiffRows = useMemo(() => compareEnvFiles(envLeft, envRight), [envLeft, envRight]);

  // Logs Analyzer
  const [logsInput, setLogsInput] = useState(
    '{"timestamp":"2026-12-16T10:00:00Z","level":"info","message":"Worker pool initialized","workers":2}\n{"timestamp":"2026-12-16T10:00:05Z","level":"warn","message":"Slow parse threshold crossed","durationMs":412}\n2026-12-16T10:00:10Z ERROR sqlite query aborted cleanly after timeout'
  );
  const [logLevelFilter, setLogLevelFilter] = useState<'all' | 'error' | 'warn' | 'info' | 'debug'>('all');
  const [logSearch, setLogSearch] = useState('');
  const parsedLogs = useMemo(() => analyzeLogs(logsInput), [logsInput]);
  const filteredLogRecords = useMemo(
    () =>
      parsedLogs.records.filter(rec => {
        if (logLevelFilter !== 'all' && rec.level !== logLevelFilter) return false;
        if (logSearch.trim() && !rec.raw.toLowerCase().includes(logSearch.toLowerCase())) return false;
        return true;
      }),
    [parsedLogs.records, logLevelFilter, logSearch]
  );

  const modes: Array<{ id: UtilSubMode; label: string }> = [
    { id: 'jwt', label: 'JWT Inspector' },
    { id: 'regex', label: 'Regex Tester' },
    { id: 'cron', label: 'Cron Evaluator' },
    { id: 'encode', label: 'Encoders' },
    { id: 'crypto', label: 'Crypto / UUID / Time' },
    { id: 'diff', label: 'Text & Code Diff' },
    { id: 'env', label: '.env Compare' },
    { id: 'logs', label: 'Log Analyzer' },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-1.5 pb-2 border-b border-n1-border-subtle" role="tablist">
        {modes.map(m => (
          <button
            key={m.id}
            type="button"
            role="tab"
            aria-selected={subMode === m.id}
            onClick={() => setSubMode(m.id)}
            className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
              subMode === m.id
                ? 'bg-n1-accent text-n1-accent-foreground font-semibold'
                : 'border border-n1-border bg-n1-surface-recessed text-n1-text-secondary hover:text-n1-text-primary'
            }`}
          >
            {m.label}
          </button>
        ))}
      </div>

      {subMode === 'jwt' && (
        <div className="space-y-4">
          <div role="alert" className="p-3 rounded-xl border border-n1-warning-border bg-n1-warning-soft text-xs font-medium text-n1-warning-text">
            {jwtInfo.securityNotice}
          </div>
          <textarea
            aria-label="JWT token input"
            value={jwtInput}
            onChange={e => setJwtInput(e.target.value)}
            className="w-full h-24 p-3 rounded-xl border border-n1-border bg-n1-surface text-xs font-mono text-n1-text-primary resize-none"
            spellCheck={false}
          />
          {jwtInfo.error ? (
            <p className="text-xs font-mono text-n1-error-text">{jwtInfo.error}</p>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="p-3 rounded-xl border border-n1-border bg-n1-surface space-y-2">
                <div className="flex justify-between text-xs font-semibold text-n1-text-secondary">
                  <span>HEADER</span>
                  <Badge variant="warning">alg: {jwtInfo.algorithm} (Unverified)</Badge>
                </div>
                <pre className="text-xs font-mono text-n1-text-primary overflow-auto max-h-64">
                  {JSON.stringify(jwtInfo.header, null, 2)}
                </pre>
              </div>
              <div className="p-3 rounded-xl border border-n1-border bg-n1-surface space-y-2">
                <div className="flex justify-between text-xs font-semibold text-n1-text-secondary">
                  <span>CLAIMS</span>
                  {jwtInfo.expiresAtIso && (
                    <Badge variant={jwtInfo.isExpired ? 'error' : 'success'}>
                      {jwtInfo.isExpired ? 'Expired' : 'Within exp'}
                    </Badge>
                  )}
                </div>
                <pre className="text-xs font-mono text-n1-text-primary overflow-auto max-h-64">
                  {JSON.stringify(jwtInfo.payload, null, 2)}
                </pre>
              </div>
            </div>
          )}
        </div>
      )}

      {subMode === 'regex' && <RegexTesterTool />}
      {subMode === 'cron' && <CronParserTool />}

      {subMode === 'encode' && (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ['base64-encode', 'Base64 Encode'],
                ['base64-decode', 'Base64 Decode'],
                ['url-encode', 'URL Encode'],
                ['url-decode', 'URL Decode'],
                ['utf8-hex-encode', 'UTF-8 -> HEX'],
                ['utf8-hex-decode', 'HEX -> UTF-8'],
                ['unicode-escape', 'Unicode Escape'],
                ['unicode-unescape', 'Unicode Unescape'],
              ] as Array<[TextEncodingMode, string]>
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setEncMode(id)}
                className={`px-2.5 py-1.5 rounded-lg text-xs cursor-pointer ${
                  encMode === id
                    ? 'bg-n1-accent text-n1-accent-foreground font-semibold'
                    : 'border border-n1-border bg-n1-surface text-n1-text-secondary'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <textarea
              aria-label="Encoding input"
              value={encInput}
              onChange={e => setEncInput(e.target.value)}
              className="w-full h-44 p-3 rounded-xl border border-n1-border bg-n1-surface text-xs font-mono text-n1-text-primary resize-none"
            />
            <textarea
              aria-label="Encoding output"
              readOnly
              value={encOutput.ok ? encOutput.value : encOutput.error}
              className="w-full h-44 p-3 rounded-xl border border-n1-border bg-n1-surface-recessed text-xs font-mono text-n1-text-primary resize-none"
            />
          </div>
        </div>
      )}

      {subMode === 'crypto' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="p-4 rounded-xl border border-n1-border bg-n1-surface space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-n1-text-secondary">
                Web Crypto Password Generator
              </h3>
              {pwResult && <Badge variant="success">{pwResult.entropyBits} bits</Badge>}
            </div>
            <div className="flex items-center gap-2">
              <label className="text-xs text-n1-text-secondary">
                Length:
                <input
                  type="number"
                  min={8}
                  max={128}
                  value={pwLength}
                  onChange={e => setPwLength(Number(e.target.value) || 24)}
                  className="ml-2 w-16 px-2 py-1 rounded border border-n1-border bg-n1-surface-recessed text-xs font-mono text-n1-text-primary"
                />
              </label>
              <Button
                variant="primary"
                size="sm"
                onClick={() =>
                  setPwResult(
                    generateCryptoPassword({
                      length: pwLength,
                      uppercase: true,
                      lowercase: true,
                      numbers: true,
                      symbols: true,
                      excludeAmbiguous: true,
                    })
                  )
                }
              >
                Generate Password
              </Button>
            </div>
            {pwResult && (
              <div className="p-2.5 rounded-lg border border-n1-border-subtle bg-n1-surface-recessed font-mono text-xs text-n1-text-primary break-all select-all">
                {pwResult.password}
              </div>
            )}

            <div className="pt-2 border-t border-n1-border-subtle space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-n1-text-secondary">
                  UUID v4 &amp; Unix Timestamp
                </span>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() =>
                    setUuidList(
                      Array.from({ length: 4 }, () => globalThis.crypto.randomUUID())
                    )
                  }
                >
                  Generate 4 UUIDs
                </Button>
              </div>
              {uuidList.length > 0 && (
                <pre className="p-2 rounded border border-n1-border-subtle bg-n1-surface-recessed text-[11px] font-mono text-n1-text-primary">
                  {uuidList.join('\n')}
                </pre>
              )}
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <input
                  type="number"
                  aria-label="Unix seconds"
                  value={epochSec}
                  onChange={e => setEpochSec(Number(e.target.value) || 0)}
                  className="px-2.5 py-1.5 rounded border border-n1-border bg-n1-surface-recessed font-mono text-n1-text-primary"
                />
                <span className="font-mono text-n1-text-muted">
                  UTC: {new Date(epochSec * 1000).toISOString()}
                </span>
              </div>
            </div>
          </div>

          <div className="p-4 rounded-xl border border-n1-border bg-n1-surface space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-n1-text-secondary">
              SHA-256 &amp; SHA-512 Digest (SubtleCrypto)
            </h3>
            <textarea
              aria-label="Text to hash"
              value={hashInput}
              onChange={e => setHashInput(e.target.value)}
              className="w-full h-24 p-2.5 rounded-lg border border-n1-border bg-n1-surface-recessed text-xs font-mono text-n1-text-primary resize-none"
            />
            <div className="space-y-1 text-[11px] font-mono">
              <div className="text-n1-text-secondary">SHA-256:</div>
              <div className="p-2 rounded bg-n1-surface-recessed text-n1-text-primary break-all select-all">
                {sha256}
              </div>
              <div className="text-n1-text-secondary pt-1">SHA-512:</div>
              <div className="p-2 rounded bg-n1-surface-recessed text-n1-text-primary break-all select-all">
                {sha512}
              </div>
            </div>
          </div>
        </div>
      )}

      {subMode === 'diff' && (
        <div className="space-y-3">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <textarea
              aria-label="Original text"
              value={diffLeft}
              onChange={e => setDiffLeft(e.target.value)}
              className="w-full h-44 p-3 rounded-xl border border-n1-border bg-n1-surface text-xs font-mono text-n1-text-primary resize-none"
            />
            <textarea
              aria-label="Modified text"
              value={diffRight}
              onChange={e => setDiffRight(e.target.value)}
              className="w-full h-44 p-3 rounded-xl border border-n1-border bg-n1-surface text-xs font-mono text-n1-text-primary resize-none"
            />
          </div>
          <div className="p-3 rounded-xl border border-n1-border bg-n1-surface font-mono text-xs space-y-1 max-h-64 overflow-auto">
            <div className="flex gap-2 pb-2 text-[11px]">
              <Badge variant="success">+{lineDiffResult.addedLines} added</Badge>
              <Badge variant="error">-{lineDiffResult.removedLines} removed</Badge>
            </div>
            {lineDiffResult.hunks.map((hunk, i) => (
              <pre
                key={i}
                className={`px-2 py-1 rounded whitespace-pre-wrap break-all ${
                  hunk.added
                    ? 'bg-n1-success-soft text-n1-success-text'
                    : hunk.removed
                    ? 'bg-n1-error-soft text-n1-error-text'
                    : 'text-n1-text-secondary'
                }`}
              >
                {hunk.value}
              </pre>
            ))}
          </div>
        </div>
      )}

      {subMode === 'env' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-n1-text-secondary">
              Keys like <code>SECRET</code>, <code>TOKEN</code>, <code>KEY</code>, <code>PASSWORD</code> are masked by default.
            </span>
            <label className="inline-flex items-center gap-1.5 text-xs text-n1-text-primary cursor-pointer">
              <input
                type="checkbox"
                checked={revealEnvSecrets}
                onChange={e => setRevealEnvSecrets(e.target.checked)}
              />
              Reveal secrets locally
            </label>
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <textarea
              aria-label="Left .env"
              value={envLeft}
              onChange={e => setEnvLeft(e.target.value)}
              className="w-full h-36 p-3 rounded-xl border border-n1-border bg-n1-surface text-xs font-mono text-n1-text-primary resize-none"
            />
            <textarea
              aria-label="Right .env"
              value={envRight}
              onChange={e => setEnvRight(e.target.value)}
              className="w-full h-36 p-3 rounded-xl border border-n1-border bg-n1-surface text-xs font-mono text-n1-text-primary resize-none"
            />
          </div>
          <div className="rounded-xl border border-n1-border bg-n1-surface overflow-auto max-h-64">
            <table className="w-full text-left text-xs font-mono">
              <thead className="bg-n1-surface-recessed border-b border-n1-border-subtle">
                <tr>
                  <th className="px-3 py-2">Variable</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2">Left</th>
                  <th className="px-3 py-2">Right</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-n1-border-subtle">
                {envDiffRows.map(row => (
                  <tr key={row.key}>
                    <td className="px-3 py-1.5 font-semibold text-n1-text-primary">{row.key}</td>
                    <td className="px-3 py-1.5">
                      <Badge
                        variant={
                          row.status === 'same'
                            ? 'muted'
                            : row.status === 'added'
                            ? 'success'
                            : row.status === 'removed'
                            ? 'error'
                            : 'warning'
                        }
                      >
                        {row.status}
                      </Badge>
                    </td>
                    <td className="px-3 py-1.5 text-n1-text-muted break-all">
                      {revealEnvSecrets ? row.leftValue ?? '—' : row.maskedLeft ?? '—'}
                    </td>
                    <td className="px-3 py-1.5 text-n1-text-muted break-all">
                      {revealEnvSecrets ? row.rightValue ?? '—' : row.maskedRight ?? '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subMode === 'logs' && (
        <div className="space-y-3">
          <textarea
            aria-label="Logs input"
            value={logsInput}
            onChange={e => setLogsInput(e.target.value)}
            placeholder="Paste NDJSON or plaintext application logs..."
            className="w-full h-36 p-3 rounded-xl border border-n1-border bg-n1-surface text-xs font-mono text-n1-text-primary resize-none"
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              {(['all', 'error', 'warn', 'info', 'debug'] as const).map(lvl => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => setLogLevelFilter(lvl)}
                  className={`px-2.5 py-1 rounded text-xs font-mono cursor-pointer ${
                    logLevelFilter === lvl
                      ? 'bg-n1-accent text-n1-accent-foreground font-semibold'
                      : 'border border-n1-border bg-n1-surface text-n1-text-secondary'
                  }`}
                >
                  {lvl.toUpperCase()} (
                  {lvl === 'all' ? parsedLogs.records.length : parsedLogs.counts[lvl]})
                </button>
              ))}
            </div>
            <input
              type="search"
              aria-label="Filter logs"
              value={logSearch}
              onChange={e => setLogSearch(e.target.value)}
              placeholder="Search log lines..."
              className="px-2.5 py-1.5 rounded-lg border border-n1-border bg-n1-surface text-xs font-mono text-n1-text-primary"
            />
          </div>
          <div className="rounded-xl border border-n1-border bg-n1-surface divide-y divide-n1-border-subtle max-h-64 overflow-auto text-xs font-mono">
            {filteredLogRecords.map(rec => (
              <div key={rec.lineNumber} className="px-3 py-2 flex items-start gap-2.5">
                <Badge
                  variant={
                    rec.level === 'error'
                      ? 'error'
                      : rec.level === 'warn'
                      ? 'warning'
                      : rec.level === 'info'
                      ? 'success'
                      : 'muted'
                  }
                >
                  {rec.level}
                </Badge>
                <div className="min-w-0 flex-1 break-all text-n1-text-primary">
                  {rec.timestamp && <span className="text-n1-text-muted mr-2">{rec.timestamp}</span>}
                  {rec.message}
                </div>
              </div>
            ))}
          </div>
          <div className="flex justify-end">
            <Button
              variant="secondary"
              size="sm"
              onClick={async () => {
                await navigator.clipboard.writeText(JSON.stringify(filteredLogRecords, null, 2));
                toast({ variant: 'success', title: 'Filtered logs JSON copied' });
              }}
            >
              Copy Filtered Logs JSON
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

type VizSubMode = 'mermaid' | 'gradient' | 'color' | 'git';

export function DeveloperVisualizationPanel() {
  const { toast } = useToast();
  const { resolvedTheme } = useTheme();
  const [subMode, setSubMode] = useState<VizSubMode>('mermaid');

  // Mermaid
  const [mermaidSrc, setMermaidSrc] = useState(DEFAULT_MERMAID_DIAGRAM);
  const [renderedSvg, setRenderedSvg] = useState('');
  const [mermaidError, setMermaidError] = useState<string | null>(null);
  const [renderingMermaid, setRenderingMermaid] = useState(false);

  const handleRenderMermaid = async () => {
    setMermaidError(null);
    setRenderingMermaid(true);
    try {
      const res = await renderSanitizedMermaidDiagram(
        mermaidSrc,
        resolvedTheme === 'light' ? 'light' : 'dark'
      );
      setRenderedSvg(res.svg);
    } catch (err) {
      setMermaidError(err instanceof Error ? err.message : String(err));
    } finally {
      setRenderingMermaid(false);
    }
  };

  // Gradient Builder
  const [gradType, setGradType] = useState<GradientType>('linear');
  const [gradAngle, setGradAngle] = useState(135);
  const [gradStops, setGradStops] = useState<GradientStop[]>([
    { id: 's1', color: '#ff7138', position: 0 },
    { id: 's2', color: '#06B6D4', position: 100 },
  ]);
  const gradientCss = useMemo(
    () => buildGradientCss(gradType, gradAngle, gradStops),
    [gradType, gradAngle, gradStops]
  );

  // Color converter
  const [colorHex, setColorHex] = useState('#ff7138');
  const colorMetrics = useMemo(() => {
    try {
      return { ok: true as const, data: parseAndConvertColor(colorHex) };
    } catch (err) {
      return { ok: false as const, error: err instanceof Error ? err.message : String(err) };
    }
  }, [colorHex]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-1.5 pb-2 border-b border-n1-border-subtle" role="tablist">
        {(
          [
            { id: 'mermaid', label: 'Mermaid Diagrams' },
            { id: 'gradient', label: 'CSS Gradient Builder' },
            { id: 'color', label: 'Color & WCAG Palette' },
            { id: 'git', label: 'Git Reference (Copy-Only)' },
          ] as Array<{ id: VizSubMode; label: string }>
        ).map(m => (
          <button
            key={m.id}
            type="button"
            role="tab"
            aria-selected={subMode === m.id}
            onClick={() => setSubMode(m.id)}
            className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
              subMode === m.id
                ? 'bg-n1-accent text-n1-accent-foreground font-semibold'
                : 'border border-n1-border bg-n1-surface-recessed text-n1-text-secondary'
            }`}
          >
            {m.label}
          </button>
        ))}
      </div>

      {subMode === 'mermaid' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-n1-text-muted">
              Lazy-loaded Mermaid (`securityLevel: strict`, HTML labels disabled) + DOMPurify SVG sanitization.
            </span>
            <div className="flex gap-2">
              <Button variant="primary" size="sm" disabled={renderingMermaid} onClick={() => void handleRenderMermaid()}>
                {renderingMermaid ? 'Rendering...' : 'Render Diagram'}
              </Button>
              {renderedSvg && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    const blob = new Blob([renderedSvg], { type: 'image/svg+xml' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = 'n1-diagram.svg';
                    a.click();
                    URL.revokeObjectURL(url);
                  }}
                >
                  Download SVG
                </Button>
              )}
            </div>
          </div>

          {mermaidError && (
            <div role="alert" className="p-3 rounded-xl border border-n1-error-border bg-n1-error-soft text-xs font-mono text-n1-error-text">
              {mermaidError}
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <textarea
              aria-label="Mermaid diagram definition"
              value={mermaidSrc}
              onChange={e => setMermaidSrc(e.target.value)}
              className="w-full h-72 p-3 rounded-xl border border-n1-border bg-n1-surface text-xs font-mono text-n1-text-primary resize-none"
              spellCheck={false}
            />
            <div className="h-72 rounded-xl border border-n1-border bg-n1-surface p-3 overflow-auto flex items-center justify-center">
              {renderedSvg ? (
                <div className="w-full" dangerouslySetInnerHTML={{ __html: renderedSvg }} />
              ) : (
                <p className="text-xs text-n1-text-muted">Click Render Diagram to load Mermaid locally.</p>
              )}
            </div>
          </div>
        </div>
      )}

      {subMode === 'gradient' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="p-4 rounded-xl border border-n1-border bg-n1-surface space-y-3">
            <div className="flex flex-wrap gap-2">
              {(['linear', 'radial', 'conic'] as GradientType[]).map(t => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setGradType(t)}
                  className={`px-3 py-1 rounded text-xs font-mono uppercase cursor-pointer ${
                    gradType === t
                      ? 'bg-n1-accent text-n1-accent-foreground font-semibold'
                      : 'border border-n1-border bg-n1-surface-recessed text-n1-text-secondary'
                  }`}
                >
                  {t}
                </button>
              ))}
              {gradType !== 'radial' && (
                <label className="ml-auto text-xs text-n1-text-secondary flex items-center gap-2">
                  Angle {gradAngle}°
                  <input
                    type="range"
                    min={0}
                    max={360}
                    value={gradAngle}
                    onChange={e => setGradAngle(Number(e.target.value))}
                  />
                </label>
              )}
            </div>

            <div className="space-y-2">
              {gradStops.map((stop, idx) => (
                <div key={stop.id} className="flex items-center gap-2 text-xs">
                  <input
                    type="color"
                    aria-label={`Stop ${idx + 1} color`}
                    value={stop.color}
                    onChange={e =>
                      setGradStops(prev =>
                        prev.map(s => (s.id === stop.id ? { ...s, color: e.target.value } : s))
                      )
                    }
                  />
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={stop.position}
                    onChange={e =>
                      setGradStops(prev =>
                        prev.map(s =>
                          s.id === stop.id ? { ...s, position: Number(e.target.value) } : s
                        )
                      )
                    }
                    className="flex-1"
                  />
                  <span className="font-mono w-10 text-right">{stop.position}%</span>
                </div>
              ))}
            </div>

            <pre className="p-2.5 rounded-lg border border-n1-border bg-n1-surface-recessed text-xs font-mono text-n1-text-primary break-all whitespace-pre-wrap">
              background: {gradientCss};
            </pre>
            <Button
              variant="secondary"
              size="sm"
              onClick={async () => {
                await navigator.clipboard.writeText(`background: ${gradientCss};`);
                toast({ variant: 'success', title: 'CSS gradient copied' });
              }}
            >
              Copy CSS Rule
            </Button>
          </div>
          <div
            className="h-64 rounded-xl border border-n1-border"
            style={{ background: gradientCss }}
            aria-label="CSS gradient live preview"
          />
        </div>
      )}

      {subMode === 'color' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="p-4 rounded-xl border border-n1-border bg-n1-surface space-y-3">
            <div className="flex items-center gap-3">
              <input
                type="color"
                aria-label="Color picker"
                value={colorMetrics.ok ? colorMetrics.data.hex : '#ff7138'}
                onChange={e => setColorHex(e.target.value)}
                className="w-12 h-10 rounded cursor-pointer"
              />
              <input
                type="text"
                aria-label="Hex color input"
                value={colorHex}
                onChange={e => setColorHex(e.target.value)}
                className="flex-1 px-3 py-2 rounded-lg border border-n1-border bg-n1-surface-recessed font-mono text-xs text-n1-text-primary"
              />
            </div>
            {colorMetrics.ok ? (
              <div className="space-y-2 text-xs font-mono">
                <div>HEX: {colorMetrics.data.hex}</div>
                <div>RGB: {colorMetrics.data.rgbCss}</div>
                <div>HSL: {colorMetrics.data.hslCss}</div>
                <div className="flex gap-2 pt-1">
                  <Badge variant={colorMetrics.data.contrastWhite >= 4.5 ? 'success' : 'warning'}>
                    vs White: {colorMetrics.data.contrastWhite}:1
                  </Badge>
                  <Badge variant={colorMetrics.data.contrastBlack >= 4.5 ? 'success' : 'warning'}>
                    vs Black: {colorMetrics.data.contrastBlack}:1
                  </Badge>
                </div>
              </div>
            ) : (
              <p className="text-xs text-n1-error-text">{colorMetrics.error}</p>
            )}
          </div>
          {colorMetrics.ok && (
            <div className="p-4 rounded-xl border border-n1-border bg-n1-surface space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-n1-text-secondary">
                Generated Tonal Scale
              </h3>
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                {colorMetrics.data.palette.map(swatch => (
                  <button
                    key={swatch}
                    type="button"
                    onClick={async () => {
                      await navigator.clipboard.writeText(swatch);
                      toast({ variant: 'success', title: `Copied ${swatch}` });
                    }}
                    className="rounded-lg border border-n1-border overflow-hidden text-center cursor-pointer"
                  >
                    <div className="h-12 w-full" style={{ backgroundColor: swatch }} />
                    <div className="py-1 text-[10px] font-mono text-n1-text-primary bg-n1-surface-recessed">
                      {swatch}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {subMode === 'git' && (
        <div className="space-y-3">
          <p className="text-xs text-n1-text-muted">
            Copyable Git cheat-sheet reference. N1 never executes Git or shell commands from your browser.
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {GIT_COMMAND_REFERENCE.map(item => (
              <div
                key={item.id}
                className="p-3.5 rounded-xl border border-n1-border bg-n1-surface flex flex-col justify-between gap-2"
              >
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-n1-text-primary">{item.title}</span>
                    <Badge variant="muted">{item.category}</Badge>
                  </div>
                  <p className="text-[11px] text-n1-text-muted">{item.summary}</p>
                </div>
                <div className="flex items-center justify-between gap-2 p-2 rounded-lg bg-n1-surface-recessed border border-n1-border-subtle">
                  <code className="text-[11px] font-mono text-n1-accent-text break-all">
                    {item.command}
                  </code>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={async () => {
                      await navigator.clipboard.writeText(item.command);
                      toast({ variant: 'success', title: 'Command copied' });
                    }}
                  >
                    Copy
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
