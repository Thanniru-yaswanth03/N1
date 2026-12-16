import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const monorepoRoot = path.resolve(__dirname, '../../');

/**
 * Parses ONLY NEXT_PUBLIC_* variables from an env file without overriding already-set values.
 * Private server-side secrets (JWT_SECRET, MONGODB_URI, ADMIN_*) are never forwarded to Next.js.
 */
function readPublicEnvValue(key) {
  const explicit = process.env[key]?.trim();
  if (explicit) return explicit;

  const nodeEnv = process.env.NODE_ENV || 'development';
  const candidateFiles = [
    ...(nodeEnv !== 'test' ? [path.join(__dirname, '.env.local')] : []),
    path.join(__dirname, `.env.${nodeEnv}`),
    path.join(__dirname, '.env'),
    ...(nodeEnv !== 'test' ? [path.join(monorepoRoot, '.env.local')] : []),
    path.join(monorepoRoot, `.env.${nodeEnv}`),
    path.join(monorepoRoot, '.env'),
  ];

  for (const filePath of candidateFiles) {
    if (!fs.existsSync(filePath)) continue;
    const raw = fs.readFileSync(filePath, 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eqIdx = trimmed.indexOf('=');
      if (eqIdx <= 0) continue;
      const parsedKey = trimmed.slice(0, eqIdx).trim();
      if (parsedKey !== key) continue;
      let val = trimmed.slice(eqIdx + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      if (val) return val;
    }
  }

  return undefined;
}

const isVercelHosted =
  process.env.VERCEL === '1' ||
  process.env.VERCEL_ENV === 'production' ||
  process.env.VERCEL_ENV === 'preview';

const DEFAULT_API_URL =
  isVercelHosted || process.env.NODE_ENV === 'production'
    ? 'https://n1-api.onrender.com'
    : 'http://localhost:5000';

const configuredApiUrl = readPublicEnvValue('NEXT_PUBLIC_API_URL');
const resolvedApiUrl = (configuredApiUrl || DEFAULT_API_URL).replace(/\/+$/, '');

try {
  const parsed = new URL(resolvedApiUrl);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`Unsupported protocol "${parsed.protocol}"`);
  }
} catch (err) {
  const reason = err instanceof Error ? err.message : String(err);
  throw new Error(`[N1 Web] Invalid NEXT_PUBLIC_API_URL ("${resolvedApiUrl}"): ${reason}`);
}

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  transpilePackages: ['@n1/shared', '@n1/config', '@n1/validation'],
  outputFileTracingRoot: monorepoRoot,
  webpack(config) {
    config.resolve = config.resolve || {};
    config.resolve.alias = {
      ...(config.resolve.alias || {}),
      canvas: false,
    };
    return config;
  },
  env: {
    NEXT_PUBLIC_API_URL: resolvedApiUrl,
  },
  async headers() {
    return [
      {
        source: '/sw.js',
        headers: [
          {
            key: 'Cache-Control',
            value: 'no-cache, no-store, must-revalidate',
          },
          {
            key: 'Service-Worker-Allowed',
            value: '/',
          },
        ],
      },
    ];
  },
  async rewrites() {
    return [
      {
        source: '/api/:path*',
        destination: `${resolvedApiUrl}/api/:path*`,
      },
    ];
  },
};

export default nextConfig;
