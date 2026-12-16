import {
  DEV_STUDIO_LIMITS,
  type ApiKeyValuePair,
  type ApiRequestDraft,
  type ApiResponseRecord,
  type HttpMethod,
} from './types';

export const FORBIDDEN_BROWSER_HEADERS = new Set([
  'host',
  'origin',
  'referer',
  'cookie',
  'cookie2',
  'user-agent',
  'content-length',
  'connection',
  'keep-alive',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
  'date',
  'expect',
]);

export function isForbiddenBrowserHeader(name: string): boolean {
  const lower = name.trim().toLowerCase();
  if (!lower) return false;
  if (FORBIDDEN_BROWSER_HEADERS.has(lower)) return true;
  return lower.startsWith('sec-') || lower.startsWith('proxy-');
}

export function isDestructiveHttpMethod(method: HttpMethod): boolean {
  return method === 'POST' || method === 'PUT' || method === 'PATCH' || method === 'DELETE';
}

export function buildRequestUrlWithParams(
  rawUrl: string,
  queryParams: ApiKeyValuePair[]
): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    throw new Error('Request URL is required.');
  }
  const parsed = new URL(trimmed);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`Only http:// and https:// URLs are supported (received ${parsed.protocol}).`);
  }
  for (const param of queryParams) {
    if (!param.enabled || !param.key.trim()) continue;
    parsed.searchParams.set(param.key.trim(), param.value);
  }
  return parsed.toString();
}

function tokenizeCurlArgs(command: string): string[] {
  const tokens: string[] = [];
  let cur = '';
  let quote: '"' | "'" | null = null;
  let escaped = false;

  const cleaned = command.replace(/\\\r?\n/g, ' ').trim();
  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i]!;
    if (escaped) {
      cur += ch;
      escaped = false;
      continue;
    }
    if (ch === '\\' && quote !== "'") {
      escaped = true;
      continue;
    }
    if (quote) {
      if (ch === quote) {
        quote = null;
      } else {
        cur += ch;
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (/\s/.test(ch)) {
      if (cur.length > 0) {
        tokens.push(cur);
        cur = '';
      }
      continue;
    }
    cur += ch;
  }
  if (cur.length > 0) tokens.push(cur);
  return tokens;
}

const SUPPORTED_METHODS = new Set<HttpMethod>([
  'GET',
  'POST',
  'PUT',
  'PATCH',
  'DELETE',
  'HEAD',
  'OPTIONS',
]);

/**
 * Pure string cURL importer. Never executes shell commands or auto-fires network requests.
 */
export function parseCurlCommand(curlInput: string): {
  draft: Partial<ApiRequestDraft>;
  importedSensitiveCredentials: boolean;
  warnings: string[];
} {
  const tokens = tokenizeCurlArgs(curlInput);
  if (tokens.length === 0) {
    throw new Error('Empty cURL input.');
  }
  const startIdx = tokens[0]?.toLowerCase() === 'curl' ? 1 : 0;
  let method: HttpMethod | null = null;
  let url = '';
  const headers: ApiKeyValuePair[] = [];
  let bodyText = '';
  let importedSensitiveCredentials = false;
  const warnings: string[] = [];

  for (let i = startIdx; i < tokens.length; i++) {
    const tok = tokens[i]!;
    if (tok === '-X' || tok === '--request') {
      const m = (tokens[++i] || '').toUpperCase() as HttpMethod;
      if (SUPPORTED_METHODS.has(m)) {
        method = m;
      } else {
        warnings.push(`Unsupported method "${m}" defaulted to GET.`);
      }
    } else if (tok === '-H' || tok === '--header') {
      const hdr = tokens[++i] || '';
      const sep = hdr.indexOf(':');
      if (sep > 0) {
        const key = hdr.slice(0, sep).trim();
        const value = hdr.slice(sep + 1).trim();
        if (key.toLowerCase() === 'authorization' || key.toLowerCase().includes('api-key')) {
          importedSensitiveCredentials = true;
        }
        if (isForbiddenBrowserHeader(key)) {
          warnings.push(`Browser fetch restricts forbidden header "${key}".`);
        }
        headers.push({
          id: `hdr-${i}-${key}`,
          key,
          value,
          enabled: true,
        });
      }
    } else if (
      tok === '-d' ||
      tok === '--data' ||
      tok === '--data-raw' ||
      tok === '--data-binary' ||
      tok === '--data-urlencode'
    ) {
      bodyText = tokens[++i] || '';
      if (!method) method = 'POST';
    } else if (tok === '-u' || tok === '--user') {
      const userPass = tokens[++i] || '';
      importedSensitiveCredentials = true;
      warnings.push('Imported Basic credentials from -u; stored in memory only (never saved).');
      const [basicUsername = '', basicPassword = ''] = userPass.split(':');
      if (basicUsername || basicPassword) {
        headers.push({
          id: `hdr-basic-${i}`,
          key: 'Authorization',
          value: `Basic ${btoa(`${basicUsername}:${basicPassword}`)}`,
          enabled: false,
        });
      }
    } else if (!tok.startsWith('-') && !url) {
      url = tok;
    }
  }

  if (!url) {
    throw new Error('Could not find target http(s) URL inside cURL command.');
  }

  return {
    draft: {
      method: method ?? 'GET',
      url,
      headers,
      bodyMode: bodyText ? (bodyText.trim().startsWith('{') || bodyText.trim().startsWith('[') ? 'json' : 'text') : 'none',
      bodyText,
      bearerToken: '',
      basicUsername: '',
      basicPassword: '',
    },
    importedSensitiveCredentials,
    warnings,
  };
}

export function exportDraftAsCurl(
  draft: ApiRequestDraft,
  options?: { includeSensitiveAuth?: boolean }
): string {
  const fullUrl = buildRequestUrlWithParams(draft.url, draft.queryParams);
  const parts = [`curl -X ${draft.method} ${JSON.stringify(fullUrl)}`];
  for (const h of draft.headers) {
    if (!h.enabled || !h.key.trim()) continue;
    const isSecret = h.key.trim().toLowerCase() === 'authorization';
    const val = isSecret && !options?.includeSensitiveAuth ? '[REDACTED]' : h.value;
    parts.push(`  -H ${JSON.stringify(`${h.key.trim()}: ${val}`)}`);
  }
  if (draft.authMode === 'bearer' && draft.bearerToken.trim()) {
    const val = options?.includeSensitiveAuth ? draft.bearerToken.trim() : '[REDACTED_TOKEN]';
    parts.push(`  -H ${JSON.stringify(`Authorization: Bearer ${val}`)}`);
  } else if (draft.authMode === 'basic' && (draft.basicUsername || draft.basicPassword)) {
    const creds = options?.includeSensitiveAuth
      ? btoa(`${draft.basicUsername}:${draft.basicPassword}`)
      : '[REDACTED_BASIC]';
    parts.push(`  -H ${JSON.stringify(`Authorization: Basic ${creds}`)}`);
  }
  if (draft.method !== 'GET' && draft.method !== 'HEAD' && draft.bodyMode !== 'none' && draft.bodyText) {
    parts.push(`  --data-raw ${JSON.stringify(draft.bodyText)}`);
  }
  return parts.join(' \\\n');
}

export async function executeBrowserHttpRequest(
  draft: ApiRequestDraft,
  externalSignal?: AbortSignal
): Promise<ApiResponseRecord> {
  const targetUrl = buildRequestUrlWithParams(draft.url, draft.queryParams);
  const timeoutMs = Math.max(250, Math.min(draft.timeoutMs || DEV_STUDIO_LIMITS.defaultApiTimeoutMs, 60_000));

  const controller = new AbortController();
  let timedOut = false;
  const timeoutId = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  const onExternalAbort = () => controller.abort();
  externalSignal?.addEventListener('abort', onExternalAbort, { once: true });

  const requestHeaders = new Headers();
  for (const h of draft.headers) {
    if (!h.enabled || !h.key.trim()) continue;
    if (isForbiddenBrowserHeader(h.key)) continue;
    requestHeaders.set(h.key.trim(), h.value);
  }

  if (draft.authMode === 'bearer' && draft.bearerToken.trim()) {
    requestHeaders.set('Authorization', `Bearer ${draft.bearerToken.trim()}`);
  } else if (draft.authMode === 'basic' && (draft.basicUsername || draft.basicPassword)) {
    const encoded = btoa(`${draft.basicUsername}:${draft.basicPassword}`);
    requestHeaders.set('Authorization', `Basic ${encoded}`);
  }

  let body: string | undefined;
  if (draft.method !== 'GET' && draft.method !== 'HEAD' && draft.bodyMode !== 'none') {
    body = draft.bodyText;
    if (!requestHeaders.has('Content-Type')) {
      if (draft.bodyMode === 'json') requestHeaders.set('Content-Type', 'application/json');
      else if (draft.bodyMode === 'form-urlencoded') {
        requestHeaders.set('Content-Type', 'application/x-www-form-urlencoded');
      } else {
        requestHeaders.set('Content-Type', 'text/plain;charset=UTF-8');
      }
    }
  }

  const startedAt = performance.now();
  try {
    const res = await fetch(targetUrl, {
      method: draft.method,
      headers: requestHeaders,
      body,
      mode: 'cors',
      credentials: 'omit',
      signal: controller.signal,
    });

    const elapsedMs = Math.round(performance.now() - startedAt);
    const buffer = await res.arrayBuffer();
    const byteLength = buffer.byteLength;
    const truncated = byteLength > DEV_STUDIO_LIMITS.maxApiResponseBytes;
    const slice = truncated ? buffer.slice(0, DEV_STUDIO_LIMITS.maxApiResponseBytes) : buffer;
    const rawBody = new TextDecoder().decode(slice);

    let formattedJsonBody: string | null = null;
    const ct = res.headers.get('content-type') || '';
    if (ct.includes('json') || rawBody.trim().startsWith('{') || rawBody.trim().startsWith('[')) {
      try {
        formattedJsonBody = JSON.stringify(JSON.parse(rawBody), null, 2);
      } catch {
        formattedJsonBody = null;
      }
    }

    const headers: Array<{ name: string; value: string }> = [];
    res.headers.forEach((value, name) => {
      headers.push({ name, value });
    });

    return {
      ok: res.ok,
      status: res.status,
      statusText: res.statusText,
      durationMs: elapsedMs,
      responseUrl: res.url || targetUrl,
      headers,
      rawBody,
      formattedJsonBody,
      byteLength,
      truncated,
    };
  } catch (err) {
    const elapsedMs = Math.round(performance.now() - startedAt);
    const abortedByUser = externalSignal?.aborted && !timedOut;
    const message = timedOut
      ? `Request timed out after ${timeoutMs} ms.`
      : abortedByUser
      ? 'Request was cancelled by user.'
      : err instanceof Error
      ? err.message
      : String(err);

    const likelyCors = !timedOut && !abortedByUser && err instanceof TypeError;
    return {
      ok: false,
      status: 0,
      statusText: timedOut ? 'Timeout' : abortedByUser ? 'Cancelled' : 'Network / CORS Blocked',
      durationMs: elapsedMs,
      responseUrl: targetUrl,
      headers: [],
      rawBody: '',
      formattedJsonBody: null,
      byteLength: 0,
      truncated: false,
      likelyCorsIssue: likelyCors,
      error: likelyCors
        ? `${message}. Browser CORS blocked cross-origin access or destination is unreachable. N1 executes requests directly from your browser with zero unrestricted server proxy.`
        : message,
    };
  } finally {
    clearTimeout(timeoutId);
    externalSignal?.removeEventListener('abort', onExternalAbort);
  }
}
