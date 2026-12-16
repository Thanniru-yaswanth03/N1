'use client';

import React, { useMemo, useRef, useState } from 'react';
import { Button } from '../ui/Button';
import { Badge } from '../ui/Badge';
import { useToast } from '../../hooks/use-toast';
import {
  buildRequestUrlWithParams,
  executeBrowserHttpRequest,
  exportDraftAsCurl,
  isDestructiveHttpMethod,
  isForbiddenBrowserHeader,
  parseCurlCommand,
} from '../../lib/developer-studio/api-client';
import {
  DEV_STUDIO_LIMITS,
  type ApiAuthMode,
  type ApiBodyMode,
  type ApiRequestDraft,
  type ApiResponseRecord,
  type HttpMethod,
} from '../../lib/developer-studio/types';

const METHODS: HttpMethod[] = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'];

function createDefaultDraft(): ApiRequestDraft {
  return {
    method: 'GET',
    url: 'http://localhost:5000/api/health',
    queryParams: [{ id: 'qp-1', key: '', value: '', enabled: true }],
    headers: [{ id: 'hd-1', key: 'Accept', value: 'application/json', enabled: true }],
    bodyMode: 'none',
    bodyText: '{\n  "ping": "n1"\n}',
    authMode: 'none',
    bearerToken: '',
    basicUsername: '',
    basicPassword: '',
    timeoutMs: DEV_STUDIO_LIMITS.defaultApiTimeoutMs,
  };
}

export function ApiStudioPanel() {
  const { toast } = useToast();
  const abortRef = useRef<AbortController | null>(null);

  const [draft, setDraft] = useState<ApiRequestDraft>(createDefaultDraft);
  const [reqTab, setReqTab] = useState<'params' | 'headers' | 'body' | 'auth' | 'curl'>('params');
  const [respTab, setRespTab] = useState<'pretty' | 'raw' | 'headers'>('pretty');
  const [curlImportInput, setCurlImportInput] = useState('');
  const [pendingConfirmReason, setPendingConfirmReason] = useState<string | null>(null);
  const [importedUnconfirmed, setImportedUnconfirmed] = useState(false);
  const [sending, setSending] = useState(false);
  const [response, setResponse] = useState<ApiResponseRecord | null>(null);

  const forbiddenHeadersUsed = useMemo(
    () =>
      draft.headers
        .filter(h => h.enabled && isForbiddenBrowserHeader(h.key))
        .map(h => h.key.trim()),
    [draft.headers]
  );

  const generatedCurl = useMemo(() => {
    try {
      return exportDraftAsCurl(draft, { includeSensitiveAuth: false });
    } catch {
      return '# Enter a valid http:// or https:// URL to preview cURL export';
    }
  }, [draft]);

  const actuallySend = async () => {
    setPendingConfirmReason(null);
    setImportedUnconfirmed(false);
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setSending(true);
    try {
      const res = await executeBrowserHttpRequest(draft, controller.signal);
      setResponse(res);
    } catch (err) {
      toast({
        variant: 'error',
        title: 'Invalid request configuration',
        description: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setSending(false);
    }
  };

  const handleRequestSendClick = () => {
    if (isDestructiveHttpMethod(draft.method) || importedUnconfirmed) {
      setPendingConfirmReason(
        importedUnconfirmed
          ? `Imported cURL request (${draft.method}) has not been reviewed/executed yet.`
          : `${draft.method} can modify remote server state.`
      );
      return;
    }
    void actuallySend();
  };

  const handleCancelRequest = () => {
    abortRef.current?.abort();
    setSending(false);
  };

  const handleImportCurl = () => {
    try {
      const parsed = parseCurlCommand(curlImportInput);
      setDraft(prev => ({
        ...prev,
        ...parsed.draft,
        headers:
          parsed.draft.headers && parsed.draft.headers.length > 0
            ? parsed.draft.headers
            : prev.headers,
        bearerToken: '',
        basicUsername: '',
        basicPassword: '',
      }));
      setImportedUnconfirmed(true);
      setReqTab('headers');
      toast({
        variant: parsed.importedSensitiveCredentials ? 'warning' : 'success',
        title: 'cURL parsed locally (not executed)',
        description:
          parsed.warnings[0] || 'Review URL, headers, and body before clicking Send Request.',
      });
    } catch (err) {
      toast({
        variant: 'error',
        title: 'cURL parse failed',
        description: err instanceof Error ? err.message : String(err),
      });
    }
  };

  const previewResolvedUrl = useMemo(() => {
    try {
      return buildRequestUrlWithParams(draft.url, draft.queryParams);
    } catch {
      return draft.url;
    }
  }, [draft.url, draft.queryParams]);

  return (
    <div className="space-y-4">
      {/* Network-dependent transparency & CORS/secret disclosure */}
      <div className="p-3 rounded-xl border border-n1-warning-border bg-n1-warning-soft flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2 font-semibold text-n1-warning-text">
            <Badge variant="warning">Network-Dependent Client</Badge>
            <span>Direct Browser Fetch (Zero Proxy)</span>
          </div>
          <p className="text-[11px] text-n1-text-secondary">
            Requests travel directly from your browser. Destination servers must allow CORS; forbidden headers (`Cookie`, `Host`, `Origin`, `Referer`, `User-Agent`, `Sec-*`) are controlled by your browser. Auth tokens &amp; bodies stay in RAM only (never persisted).
          </p>
        </div>
      </div>

      {/* URL + Method bar */}
      <div className="p-3 rounded-xl border border-n1-border bg-n1-surface space-y-2.5">
        <div className="flex flex-col sm:flex-row gap-2">
          <select
            aria-label="HTTP method"
            value={draft.method}
            onChange={e => setDraft(prev => ({ ...prev, method: e.target.value as HttpMethod }))}
            className="min-h-[42px] px-3 rounded-lg border border-n1-border bg-n1-surface-recessed text-xs font-mono font-bold text-n1-accent-text"
          >
            {METHODS.map(m => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
          <input
            aria-label="Request URL"
            type="url"
            value={draft.url}
            onChange={e => setDraft(prev => ({ ...prev, url: e.target.value }))}
            placeholder="https://api.example.com/v1/resource"
            className="flex-1 min-h-[42px] px-3 rounded-lg border border-n1-border bg-n1-surface-recessed text-xs font-mono text-n1-text-primary focus:outline-none focus:border-n1-accent"
          />
          <label className="flex items-center gap-1.5 text-xs text-n1-text-secondary shrink-0">
            Timeout (ms)
            <input
              aria-label="Timeout ms"
              type="number"
              min={500}
              max={60000}
              step={500}
              value={draft.timeoutMs}
              onChange={e => setDraft(prev => ({ ...prev, timeoutMs: Number(e.target.value) || 15000 }))}
              className="w-20 min-h-[42px] px-2 rounded-lg border border-n1-border bg-n1-surface-recessed text-xs font-mono text-n1-text-primary"
            />
          </label>
          {sending ? (
            <Button variant="secondary" size="sm" onClick={handleCancelRequest}>
              Cancel Request
            </Button>
          ) : (
            <Button variant="primary" size="sm" onClick={handleRequestSendClick}>
              Send Request
            </Button>
          )}
        </div>

        <div className="text-[11px] font-mono text-n1-text-muted truncate">
          Target: {previewResolvedUrl}
        </div>

        {pendingConfirmReason && (
          <div
            role="alert"
            className="p-2.5 rounded-lg border border-n1-warning-border bg-n1-surface-recessed flex flex-wrap items-center justify-between gap-2 text-xs"
          >
            <span className="text-n1-warning-text font-medium">{pendingConfirmReason} Confirm sending?</span>
            <div className="flex gap-2">
              <Button variant="primary" size="sm" onClick={() => void actuallySend()}>
                Confirm &amp; Send {draft.method}
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setPendingConfirmReason(null)}>
                Abort
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* Request Builder + Response Viewer */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-xl border border-n1-border bg-n1-surface overflow-hidden flex flex-col">
          <div className="px-3 py-2 bg-n1-surface-recessed border-b border-n1-border-subtle flex flex-wrap gap-1.5">
            {(
              [
                { id: 'params', label: 'Query Params' },
                { id: 'headers', label: 'Headers' },
                { id: 'body', label: 'Body' },
                { id: 'auth', label: 'Auth (RAM)' },
                { id: 'curl', label: 'cURL Import/Export' },
              ] as const
            ).map(t => (
              <button
                key={t.id}
                type="button"
                onClick={() => setReqTab(t.id)}
                className={`min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-medium cursor-pointer ${
                  reqTab === t.id
                    ? 'bg-n1-accent text-n1-accent-foreground font-semibold'
                    : 'text-n1-text-secondary hover:text-n1-text-primary'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="p-3 space-y-2.5 flex-1">
            {reqTab === 'params' && (
              <div className="space-y-2">
                {draft.queryParams.map(pair => (
                  <div key={pair.id} className="flex gap-1.5 items-center">
                    <input
                      type="checkbox"
                      checked={pair.enabled}
                      onChange={e =>
                        setDraft(prev => ({
                          ...prev,
                          queryParams: prev.queryParams.map(p =>
                            p.id === pair.id ? { ...p, enabled: e.target.checked } : p
                          ),
                        }))
                      }
                    />
                    <input
                      type="text"
                      placeholder="key"
                      value={pair.key}
                      onChange={e =>
                        setDraft(prev => ({
                          ...prev,
                          queryParams: prev.queryParams.map(p =>
                            p.id === pair.id ? { ...p, key: e.target.value } : p
                          ),
                        }))
                      }
                      className="flex-1 min-w-0 px-2 py-1.5 rounded border border-n1-border bg-n1-surface-recessed text-xs font-mono text-n1-text-primary"
                    />
                    <input
                      type="text"
                      placeholder="value"
                      value={pair.value}
                      onChange={e =>
                        setDraft(prev => ({
                          ...prev,
                          queryParams: prev.queryParams.map(p =>
                            p.id === pair.id ? { ...p, value: e.target.value } : p
                          ),
                        }))
                      }
                      className="flex-1 min-w-0 px-2 py-1.5 rounded border border-n1-border bg-n1-surface-recessed text-xs font-mono text-n1-text-primary"
                    />
                  </div>
                ))}
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() =>
                    setDraft(prev => ({
                      ...prev,
                      queryParams: [
                        ...prev.queryParams,
                        { id: `qp-${Date.now()}`, key: '', value: '', enabled: true },
                      ],
                    }))
                  }
                >
                  + Add Param
                </Button>
              </div>
            )}

            {reqTab === 'headers' && (
              <div className="space-y-2">
                {forbiddenHeadersUsed.length > 0 && (
                  <div className="p-2 rounded-lg border border-n1-warning-border bg-n1-warning-soft text-[11px] text-n1-warning-text">
                    Browser Fetch forbids custom setting of: {forbiddenHeadersUsed.join(', ')}. They are skipped during browser dispatch.
                  </div>
                )}
                {draft.headers.map(h => (
                  <div key={h.id} className="flex gap-1.5 items-center">
                    <input
                      type="checkbox"
                      checked={h.enabled}
                      onChange={e =>
                        setDraft(prev => ({
                          ...prev,
                          headers: prev.headers.map(item =>
                            item.id === h.id ? { ...item, enabled: e.target.checked } : item
                          ),
                        }))
                      }
                    />
                    <input
                      type="text"
                      placeholder="Header-Name"
                      value={h.key}
                      onChange={e =>
                        setDraft(prev => ({
                          ...prev,
                          headers: prev.headers.map(item =>
                            item.id === h.id ? { ...item, key: e.target.value } : item
                          ),
                        }))
                      }
                      className="flex-1 min-w-0 px-2 py-1.5 rounded border border-n1-border bg-n1-surface-recessed text-xs font-mono text-n1-text-primary"
                    />
                    <input
                      type="text"
                      placeholder="Value"
                      value={h.value}
                      onChange={e =>
                        setDraft(prev => ({
                          ...prev,
                          headers: prev.headers.map(item =>
                            item.id === h.id ? { ...item, value: e.target.value } : item
                          ),
                        }))
                      }
                      className="flex-1 min-w-0 px-2 py-1.5 rounded border border-n1-border bg-n1-surface-recessed text-xs font-mono text-n1-text-primary"
                    />
                  </div>
                ))}
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() =>
                    setDraft(prev => ({
                      ...prev,
                      headers: [
                        ...prev.headers,
                        { id: `hd-${Date.now()}`, key: '', value: '', enabled: true },
                      ],
                    }))
                  }
                >
                  + Add Header
                </Button>
              </div>
            )}

            {reqTab === 'body' && (
              <div className="space-y-2">
                <div className="flex flex-wrap gap-1.5">
                  {(['none', 'json', 'text', 'form-urlencoded'] as ApiBodyMode[]).map(bm => (
                    <button
                      key={bm}
                      type="button"
                      onClick={() => setDraft(prev => ({ ...prev, bodyMode: bm }))}
                      className={`px-2.5 py-1 rounded text-xs font-mono cursor-pointer ${
                        draft.bodyMode === bm
                          ? 'bg-n1-accent text-n1-accent-foreground'
                          : 'border border-n1-border bg-n1-surface-recessed text-n1-text-secondary'
                      }`}
                    >
                      {bm}
                    </button>
                  ))}
                </div>
                {draft.bodyMode !== 'none' && (
                  <textarea
                    aria-label="Request body"
                    value={draft.bodyText}
                    onChange={e => setDraft(prev => ({ ...prev, bodyText: e.target.value }))}
                    className="w-full h-44 p-2.5 rounded-lg border border-n1-border bg-n1-surface-recessed text-xs font-mono text-n1-text-primary resize-none focus:outline-none focus:border-n1-accent"
                    spellCheck={false}
                  />
                )}
              </div>
            )}

            {reqTab === 'auth' && (
              <div className="space-y-3">
                <div className="flex gap-1.5">
                  {(['none', 'bearer', 'basic'] as ApiAuthMode[]).map(am => (
                    <button
                      key={am}
                      type="button"
                      onClick={() => setDraft(prev => ({ ...prev, authMode: am }))}
                      className={`px-2.5 py-1 rounded text-xs font-mono uppercase cursor-pointer ${
                        draft.authMode === am
                          ? 'bg-n1-accent text-n1-accent-foreground'
                          : 'border border-n1-border bg-n1-surface-recessed text-n1-text-secondary'
                      }`}
                    >
                      {am}
                    </button>
                  ))}
                </div>
                {draft.authMode === 'bearer' && (
                  <input
                    type="password"
                    aria-label="Bearer token"
                    autoComplete="off"
                    value={draft.bearerToken}
                    onChange={e => setDraft(prev => ({ ...prev, bearerToken: e.target.value }))}
                    placeholder="Bearer token (held in session memory only)"
                    className="w-full px-3 py-2 rounded-lg border border-n1-border bg-n1-surface-recessed text-xs font-mono text-n1-text-primary"
                  />
                )}
                {draft.authMode === 'basic' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="text"
                      aria-label="Basic username"
                      autoComplete="off"
                      value={draft.basicUsername}
                      onChange={e => setDraft(prev => ({ ...prev, basicUsername: e.target.value }))}
                      placeholder="Username"
                      className="px-3 py-2 rounded-lg border border-n1-border bg-n1-surface-recessed text-xs font-mono text-n1-text-primary"
                    />
                    <input
                      type="password"
                      aria-label="Basic password"
                      autoComplete="off"
                      value={draft.basicPassword}
                      onChange={e => setDraft(prev => ({ ...prev, basicPassword: e.target.value }))}
                      placeholder="Password"
                      className="px-3 py-2 rounded-lg border border-n1-border bg-n1-surface-recessed text-xs font-mono text-n1-text-primary"
                    />
                  </div>
                )}
                <p className="text-[11px] text-n1-text-muted">
                  Credentials are never saved to localStorage, session history, or exported diagnostics.
                </p>
              </div>
            )}

            {reqTab === 'curl' && (
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <label className="text-[11px] font-semibold uppercase tracking-wider text-n1-text-secondary">
                    Import cURL (Text Parse Only — Never Auto-Executes)
                  </label>
                  <textarea
                    value={curlImportInput}
                    onChange={e => setCurlImportInput(e.target.value)}
                    placeholder={`curl -X POST "http://localhost:5000/api/..." -H "Content-Type: application/json" -d '{"ok":true}'`}
                    className="w-full h-24 p-2.5 rounded-lg border border-n1-border bg-n1-surface-recessed text-xs font-mono text-n1-text-primary resize-none"
                    spellCheck={false}
                  />
                  <Button variant="secondary" size="sm" onClick={handleImportCurl}>
                    Parse cURL into Draft
                  </Button>
                </div>
                <div className="space-y-1.5 pt-2 border-t border-n1-border-subtle">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-n1-text-secondary">
                      Exported cURL (Secrets Redacted)
                    </span>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={async () => {
                        await navigator.clipboard.writeText(generatedCurl);
                        toast({ variant: 'success', title: 'Redacted cURL copied' });
                      }}
                    >
                      Copy cURL
                    </Button>
                  </div>
                  <pre className="p-2.5 rounded-lg border border-n1-border bg-n1-surface-recessed text-[11px] font-mono text-n1-text-primary overflow-x-auto whitespace-pre-wrap break-all">
                    {generatedCurl}
                  </pre>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Response pane */}
        <div className="rounded-xl border border-n1-border bg-n1-surface overflow-hidden flex flex-col">
          <div className="px-3 py-2 bg-n1-surface-recessed border-b border-n1-border-subtle flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs">
              <span className="font-semibold text-n1-text-secondary">Response</span>
              {response && (
                <>
                  <Badge variant={response.ok ? 'success' : 'error'}>
                    {response.status > 0 ? `${response.status} ${response.statusText}` : response.statusText}
                  </Badge>
                  <span className="font-mono text-[11px] text-n1-text-muted">
                    {response.durationMs} ms · {response.byteLength} B
                  </span>
                </>
              )}
            </div>
            <div className="flex gap-1">
              {(['pretty', 'raw', 'headers'] as const).map(t => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setRespTab(t)}
                  className={`px-2 py-1 rounded text-[11px] font-mono uppercase cursor-pointer ${
                    respTab === t
                      ? 'bg-n1-accent-soft text-n1-accent-text border border-n1-accent-border'
                      : 'text-n1-text-muted'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          <div className="p-3 flex-1 overflow-auto max-h-80">
            {!response ? (
              <p className="text-xs text-n1-text-muted py-10 text-center">
                Send a request to inspect status, timing, response headers, and body.
              </p>
            ) : response.error ? (
              <div className="p-3 rounded-lg border border-n1-error-border bg-n1-error-soft text-xs font-mono text-n1-error-text space-y-1">
                <p className="font-semibold">{response.statusText}</p>
                <p>{response.error}</p>
              </div>
            ) : respTab === 'headers' ? (
              <div className="divide-y divide-n1-border-subtle text-xs font-mono">
                {response.headers.map((h, i) => (
                  <div key={`${h.name}-${i}`} className="py-1.5 flex justify-between gap-3">
                    <span className="text-n1-accent-text shrink-0">{h.name}</span>
                    <span className="text-n1-text-primary break-all text-right">{h.value}</span>
                  </div>
                ))}
              </div>
            ) : (
              <pre className="text-xs font-mono text-n1-text-primary whitespace-pre-wrap break-words">
                {respTab === 'pretty' && response.formattedJsonBody
                  ? response.formattedJsonBody
                  : response.rawBody || '(empty body)'}
              </pre>
            )}
          </div>

          {response && (response.rawBody || response.formattedJsonBody) && (
            <div className="px-3 py-2 border-t border-n1-border-subtle flex justify-end gap-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={async () => {
                  await navigator.clipboard.writeText(
                    response.formattedJsonBody || response.rawBody
                  );
                  toast({ variant: 'success', title: 'Response body copied' });
                }}
              >
                Copy Response
              </Button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
