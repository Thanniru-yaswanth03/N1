/**
 * Pure URL & request classification policy shared between unit tests and N1 PWA UI.
 * Must stay strictly aligned with `apps/web/public/sw.js`.
 */

export const N1_SW_VERSION = '2026-12-17-v1';
export const N1_SHELL_CACHE = 'n1-shell-v1';
export const N1_PACKS_CACHE = 'n1-offline-packs-v1';

export const NEVER_CACHE_PATH_PREFIXES = [
  '/api/',
  '/ws/',
  '/d/',
  '/drop',
  '/board',
  '/duel',
  '/pair',
  '/admin',
] as const;

export const SENSITIVE_AUTH_HEADER_NAMES = [
  'authorization',
  'x-pair-token',
  'x-admin-key',
  'x-creator-token',
  'x-unlock-token',
  'x-view-token',
  'x-deletion-token',
  'cookie',
] as const;

export const SENSITIVE_QUERY_KEYS = [
  'token',
  'secret',
  'key',
  'auth',
  'passphrase',
  'password',
] as const;

export const OFFLINE_SHELL_ROUTES = [
  '/',
  '/tools',
  '/workspace',
  '/dashboard',
  '/flow',
  '/inspect',
  '/privacy',
  '/help',
  '/design-system',
  '/studio/image',
  '/studio/pdf',
  '/studio/developer',
  '/studio/file',
  '/studio/ocr',
  '/studio/media',
] as const;

export interface RequestPolicyInput {
  url: string;
  origin: string;
  method?: string;
  headerNames?: readonly string[];
}

export type CacheStrategyDecision =
  | { cacheable: false; reason: string }
  | { cacheable: true; strategy: 'pack-cache-first' | 'static-cache-first' | 'navigation-network-first'; cacheName: string };

export function evaluateServiceWorkerRequestPolicy(
  input: RequestPolicyInput
): CacheStrategyDecision {
  const method = (input.method ?? 'GET').toUpperCase();
  if (method !== 'GET') {
    return { cacheable: false, reason: `Non-GET method (${method}) is never cached` };
  }

  let parsed: URL;
  try {
    parsed = new URL(input.url, input.origin);
  } catch {
    return { cacheable: false, reason: 'Invalid URL' };
  }

  if (parsed.origin !== input.origin) {
    return { cacheable: false, reason: 'Cross-origin requests are excluded from SW shell cache' };
  }

  const lowerHeaders = new Set((input.headerNames ?? []).map(h => h.toLowerCase()));
  for (const h of SENSITIVE_AUTH_HEADER_NAMES) {
    if (lowerHeaders.has(h)) {
      return { cacheable: false, reason: `Authenticated header "${h}" is never cached` };
    }
  }

  for (const key of SENSITIVE_QUERY_KEYS) {
    if (parsed.searchParams.has(key)) {
      return { cacheable: false, reason: `Sensitive query param "${key}" is never cached` };
    }
  }

  const pathname = parsed.pathname;
  for (const prefix of NEVER_CACHE_PATH_PREFIXES) {
    if (
      pathname === prefix ||
      pathname.startsWith(prefix.endsWith('/') ? prefix : `${prefix}/`) ||
      pathname.startsWith('/api') ||
      pathname.startsWith('/ws')
    ) {
      return { cacheable: false, reason: `Private or live-network route "${prefix}" is excluded` };
    }
  }

  if (pathname.startsWith('/workers/')) {
    return {
      cacheable: true,
      strategy: 'pack-cache-first',
      cacheName: N1_PACKS_CACHE,
    };
  }

  if (
    pathname.startsWith('/_next/static/') ||
    pathname === '/favicon.svg' ||
    pathname === '/icon.svg' ||
    pathname === '/icon-192.png' ||
    pathname === '/icon-512.png' ||
    pathname === '/manifest.webmanifest'
  ) {
    return {
      cacheable: true,
      strategy: 'static-cache-first',
      cacheName: N1_SHELL_CACHE,
    };
  }

  if (pathname === '/sw.js') {
    return { cacheable: false, reason: 'Service Worker script bypasses HTTP cache policy' };
  }

  const eligiblePage =
    pathname === '/' ||
    pathname.startsWith('/tools') ||
    pathname.startsWith('/studio') ||
    pathname.startsWith('/workspace') ||
    pathname.startsWith('/dashboard') ||
    pathname.startsWith('/flow') ||
    pathname.startsWith('/inspect') ||
    pathname.startsWith('/privacy') ||
    pathname.startsWith('/help') ||
    pathname.startsWith('/terms') ||
    pathname.startsWith('/design-system');

  if (eligiblePage) {
    return {
      cacheable: true,
      strategy: 'navigation-network-first',
      cacheName: N1_SHELL_CACHE,
    };
  }

  return { cacheable: false, reason: 'Unlisted route defaults to network-only' };
}
