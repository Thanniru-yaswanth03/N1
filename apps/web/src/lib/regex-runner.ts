export interface RegexMatchItem {
  match: string;
  index: number;
  length: number;
  captures: Array<string | undefined>;
  groups: Record<string, string | undefined> | undefined;
}

export interface RegexExecutionResult {
  matches: RegexMatchItem[];
  error: string | null;
  timedOut?: boolean;
  truncated?: boolean;
  elapsedMs: number;
}

export const DEFAULT_MAX_REGEX_MATCHES = 1000;
export const DEFAULT_REGEX_TIMEOUT_MS = 500;

const ALLOWED_FLAGS = new Set(['g', 'i', 'm', 's', 'u', 'y']);

/**
 * Normalizes flag characters safely in canonical order and rejects invalid flags.
 */
export function normalizeRegexFlags(flags: string): string {
  const seen = new Set<string>();
  let out = '';
  for (const ch of flags) {
    if (ALLOWED_FLAGS.has(ch) && !seen.has(ch)) {
      seen.add(ch);
      out += ch;
    }
  }
  return out;
}

/**
 * Computes next index advance for zero-width matches, respecting surrogate pairs under Unicode (`u`).
 */
function advancePastZeroWidth(input: string, index: number, unicode: boolean): number {
  if (index >= input.length) return input.length + 1;
  if (unicode) {
    const cp = input.codePointAt(index);
    if (cp !== undefined && cp > 0xffff) {
      return index + 2;
    }
  }
  return index + 1;
}

/**
 * Runs a regex synchronously with full zero-width match advancement and match count cap.
 */
export function runRegexSafelySync(
  pattern: string,
  flags: string,
  input: string,
  maxMatches: number = DEFAULT_MAX_REGEX_MATCHES
): RegexExecutionResult {
  const start = typeof performance !== 'undefined' ? performance.now() : Date.now();
  if (!pattern) {
    return { matches: [], error: null, elapsedMs: 0 };
  }

  try {
    const normalizedFlags = normalizeRegexFlags(flags);
    const regex = new RegExp(pattern, normalizedFlags);
    const matches: RegexMatchItem[] = [];
    let truncated = false;

    if (regex.global) {
      let match: RegExpExecArray | null;
      while ((match = regex.exec(input)) !== null) {
        if (matches.length >= maxMatches) {
          truncated = true;
          break;
        }
        matches.push({
          match: match[0],
          index: match.index,
          length: match[0].length,
          captures: match.slice(1),
          groups: match.groups ? Object.assign({}, match.groups) : undefined,
        });
        if (match[0].length === 0) {
          const nextIdx = advancePastZeroWidth(input, regex.lastIndex, regex.unicode);
          if (nextIdx > input.length) break;
          regex.lastIndex = nextIdx;
        }
      }
    } else {
      const match = regex.exec(input);
      if (match) {
        matches.push({
          match: match[0],
          index: match.index,
          length: match[0].length,
          captures: match.slice(1),
          groups: match.groups ? Object.assign({}, match.groups) : undefined,
        });
      }
    }

    const end = typeof performance !== 'undefined' ? performance.now() : Date.now();
    return {
      matches,
      error: null,
      truncated,
      elapsedMs: Math.round((end - start) * 100) / 100,
    };
  } catch (err: unknown) {
    const end = typeof performance !== 'undefined' ? performance.now() : Date.now();
    return {
      matches: [],
      error: err instanceof Error ? err.message : 'Invalid regular expression.',
      elapsedMs: Math.round((end - start) * 100) / 100,
    };
  }
}

const REGEX_WORKER_SOURCE = `
self.onmessage = function(event) {
  const { pattern, flags, input, maxMatches } = event.data;
  const start = performance.now();
  try {
    const regex = new RegExp(pattern, flags);
    const matches = [];
    let truncated = false;
    if (regex.global) {
      let match;
      while ((match = regex.exec(input)) !== null) {
        if (matches.length >= maxMatches) {
          truncated = true;
          break;
        }
        matches.push({
          match: match[0],
          index: match.index,
          length: match[0].length,
          captures: match.slice(1),
          groups: match.groups ? Object.assign({}, match.groups) : undefined
        });
        if (match[0].length === 0) {
          if (regex.lastIndex >= input.length) break;
          let step = 1;
          if (regex.unicode) {
            const cp = input.codePointAt(regex.lastIndex);
            if (cp !== undefined && cp > 0xffff) step = 2;
          }
          regex.lastIndex += step;
        }
      }
    } else {
      const match = regex.exec(input);
      if (match) {
        matches.push({
          match: match[0],
          index: match.index,
          length: match[0].length,
          captures: match.slice(1),
          groups: match.groups ? Object.assign({}, match.groups) : undefined
        });
      }
    }
    self.postMessage({
      matches,
      error: null,
      truncated,
      elapsedMs: Math.round((performance.now() - start) * 100) / 100
    });
  } catch (err) {
    self.postMessage({
      matches: [],
      error: err && err.message ? err.message : 'Invalid regular expression.',
      elapsedMs: Math.round((performance.now() - start) * 100) / 100
    });
  }
};
`;

/**
 * Executes regex matching inside a dedicated disposable Web Worker with hard timeout termination
 * to protect the UI thread against catastrophic backtracking (ReDoS).
 */
export function runRegexWithWorker(
  pattern: string,
  flags: string,
  input: string,
  options?: { timeoutMs?: number; maxMatches?: number }
): { promise: Promise<RegexExecutionResult>; cancel: () => void } {
  const timeoutMs = options?.timeoutMs ?? DEFAULT_REGEX_TIMEOUT_MS;
  const maxMatches = options?.maxMatches ?? DEFAULT_MAX_REGEX_MATCHES;

  if (!pattern) {
    return {
      promise: Promise.resolve({ matches: [], error: null, elapsedMs: 0 }),
      cancel: () => {},
    };
  }

  const normalizedFlags = normalizeRegexFlags(flags);

  // Quick syntax validation before spawning a worker
  try {
    // eslint-disable-next-line no-new
    new RegExp(pattern, normalizedFlags);
  } catch (err: unknown) {
    return {
      promise: Promise.resolve({
        matches: [],
        error: err instanceof Error ? err.message : 'Invalid regular expression.',
        elapsedMs: 0,
      }),
      cancel: () => {},
    };
  }

  if (typeof Worker === 'undefined' || typeof Blob === 'undefined' || typeof URL.createObjectURL !== 'function') {
    return {
      promise: Promise.resolve(runRegexSafelySync(pattern, normalizedFlags, input, maxMatches)),
      cancel: () => {},
    };
  }

  let worker: Worker | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let blobUrl: string | null = null;
  let settled = false;

  const cleanup = () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    if (worker) {
      try {
        worker.terminate();
      } catch {
        // ignore termination error
      }
      worker = null;
    }
    if (blobUrl) {
      URL.revokeObjectURL(blobUrl);
      blobUrl = null;
    }
  };

  let cancelFn = () => {
    settled = true;
    cleanup();
  };

  const promise = new Promise<RegexExecutionResult>(resolve => {
    try {
      const blob = new Blob([REGEX_WORKER_SOURCE], { type: 'application/javascript' });
      blobUrl = URL.createObjectURL(blob);
      worker = new Worker(blobUrl);

      cancelFn = () => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve({
          matches: [],
          error: null,
          elapsedMs: 0,
        });
      };

      timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve({
          matches: [],
          error: `Regex execution exceeded ${timeoutMs}ms timeout (aborted to prevent UI freeze / catastrophic backtracking).`,
          timedOut: true,
          elapsedMs: timeoutMs,
        });
      }, timeoutMs);

      worker.onmessage = (event: MessageEvent<RegexExecutionResult>) => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(event.data);
      };

      worker.onerror = event => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve({
          matches: [],
          error: event.message || 'Regex worker encountered an execution error.',
          elapsedMs: 0,
        });
      };

      worker.postMessage({ pattern, flags: normalizedFlags, input, maxMatches });
    } catch {
      cleanup();
      if (!settled) {
        settled = true;
        resolve(runRegexSafelySync(pattern, normalizedFlags, input, maxMatches));
      }
    }
  });

  return { promise, cancel: cancelFn };
}
