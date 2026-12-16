const PRODUCTION_FALLBACK_API_URL = 'https://n1-api.onrender.com';
const LOCAL_FALLBACK_API_URL = 'http://localhost:5000';

function isLoopbackHost(hostname: string): boolean {
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]';
}

function isPrivateNetworkHost(hostname: string): boolean {
  return (
    hostname.endsWith('.local') ||
    /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(hostname)
  );
}

/**
 * Resolves the public API base URL deterministically for local dev, local production builds,
 * isolated test servers, and hosted Vercel preview/production deployments.
 */
export function resolvePublicApiUrl(overrideEnv?: string, windowHostname?: string): string {
  const configured = (overrideEnv ?? process.env.NEXT_PUBLIC_API_URL ?? '')
    .trim()
    .replace(/\/+$/, '');
  const activeHost =
    windowHostname ?? (typeof window !== 'undefined' ? window.location.hostname : '');

  if (configured) {
    try {
      const parsed = new URL(configured);
      if (
        isLoopbackHost(parsed.hostname) &&
        activeHost &&
        !isLoopbackHost(activeHost) &&
        !isPrivateNetworkHost(activeHost)
      ) {
        return PRODUCTION_FALLBACK_API_URL;
      }
      return configured;
    } catch {
      // Ignore malformed value and fall back safely
    }
  }

  if (activeHost && !isLoopbackHost(activeHost) && !isPrivateNetworkHost(activeHost)) {
    return PRODUCTION_FALLBACK_API_URL;
  }

  return LOCAL_FALLBACK_API_URL;
}

/**
 * Resolves a WebSocket endpoint URL aligned with resolvePublicApiUrl().
 */
export function resolvePublicWsUrl(
  wsPath: string,
  overrideEnv?: string,
  windowHostname?: string
): string {
  const apiBase = resolvePublicApiUrl(overrideEnv, windowHostname);
  const parsed = new URL(apiBase);
  const protocol = parsed.protocol === 'https:' ? 'wss:' : 'ws:';
  const normalizedPath = wsPath.startsWith('/') ? wsPath : `/${wsPath}`;
  return `${protocol}//${parsed.host}${normalizedPath}`;
}
