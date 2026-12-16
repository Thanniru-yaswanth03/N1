/**
 * Shared classification helpers for distinguishing browser network / CORS preflight
 * failures from structured HTTP 4xx/5xx API responses (e.g. genuine 404 Room Not Found).
 */

export type ClientNetworkErrorCode = 'NETWORK_CORS_ERROR' | 'TIMEOUT_ERROR' | 'INVALID_RESPONSE';

/**
 * Wraps browser `fetch` so TypeError / CORS / offline / abort failures throw a structured error
 * instead of leaking opaque `"Failed to fetch"` strings that callers might mistake for 404s.
 */
export async function executeApiFetch(
  input: RequestInfo | URL,
  init: RequestInit | undefined,
  serviceLabel: string,
  mapNetworkError?: (message: string, code: ClientNetworkErrorCode) => Error
): Promise<Response> {
  try {
    return await fetch(input, init);
  } catch (err: unknown) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      const msg = `${serviceLabel} request timed out or was aborted.`;
      if (mapNetworkError) {
        throw mapNetworkError(msg, 'TIMEOUT_ERROR');
      }
      const timeoutErr = new Error(msg) as Error & {
        code: ClientNetworkErrorCode;
        statusCode?: number;
      };
      timeoutErr.code = 'TIMEOUT_ERROR';
      throw timeoutErr;
    }

    const msg = `Unable to connect to ${serviceLabel}. Check your internet connection, backend availability, or cross-origin (CORS) header compatibility.`;
    if (mapNetworkError) {
      throw mapNetworkError(msg, 'NETWORK_CORS_ERROR');
    }
    const netErr = new Error(msg) as Error & {
      code: ClientNetworkErrorCode;
      statusCode?: number;
      cause?: unknown;
    };
    netErr.code = 'NETWORK_CORS_ERROR';
    netErr.statusCode = 0;
    netErr.cause = err;
    throw netErr;
  }
}

/**
 * Safely parses a JSON response body, returning `null` if the server/proxy returned
 * non-JSON content (e.g. HTML 502 Bad Gateway page) without crashing the caller.
 */
export interface ApiErrorDetail {
  field?: string;
  issue: string;
}

export interface ApiJsonEnvelope<T = Record<string, unknown>> {
  success?: boolean;
  data?: T;
  error?: {
    code?: string;
    message?: string;
    details?: ApiErrorDetail[];
  };
}

export async function safeReadJson<T = ApiJsonEnvelope>(res: Response): Promise<T | null> {
  try {
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

/**
 * Identifies whether a thrown error represents a network / CORS transport failure
 * rather than a genuine HTTP response such as 404 Not Found.
 */
export function isNetworkOrCorsFailure(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const candidate = err as { code?: unknown; statusCode?: unknown; name?: unknown; message?: unknown };
  if (
    candidate.code === 'NETWORK_CORS_ERROR' ||
    candidate.code === 'NETWORK_ERROR' ||
    candidate.code === 'TIMEOUT_ERROR'
  ) {
    return true;
  }
  if (candidate.statusCode === 0) return true;
  if (candidate.name === 'TypeError' && typeof candidate.message === 'string') {
    const msg = candidate.message.toLowerCase();
    return msg.includes('failed to fetch') || msg.includes('networkerror') || msg.includes('load failed');
  }
  return false;
}
