import dotenv from 'dotenv';
import path from 'node:path';
import { SERVER_DEFAULTS } from '@n1/config';

// Load monorepo root .env first, then local overrides if present
dotenv.config({ path: path.resolve(process.cwd(), '../../.env') });
dotenv.config();

const INSECURE_PLACEHOLDER_SECRETS = new Set([
  'dev_fallback_secret_for_n1_drop_key_32chars_zero_cost',
  'replace_with_a_secure_random_64_char_hex_secret_in_production',
  'replace_with_random_pepper_secret',
  'n1_admin_secret_api_key_32chars_zero_cost_secure',
  'N1SecureAdminPassword2026!',
  'changeme',
  'secret',
]);

export interface ApiEnv {
  NODE_ENV: string;
  PORT: number;
  CLIENT_URL: string;
  API_URL: string;
  TRUST_PROXY: boolean | number | string;
  STORAGE_DRIVER: 'local' | 's3';
  LOCAL_STORAGE_PATH: string;
  MONGODB_URI: string;
  JWT_SECRET: string;
  ADMIN_USERNAME: string;
  ADMIN_PASSWORD: string;
  ADMIN_API_KEY: string;
  CLEANUP_INTERVAL_SECONDS: number;
  TOMBSTONE_RETENTION_SECONDS: number;
}

function parseFiniteInt(raw: string | undefined, fallback: number, min = 0): number {
  if (raw === undefined || raw.trim() === '') return fallback;
  const n = Number(raw);
  return Number.isFinite(n) && n >= min ? Math.floor(n) : fallback;
}

function parseTrustProxy(raw: string | undefined, nodeEnv: string): boolean | number | string {
  if (raw === undefined || raw.trim() === '') {
    return nodeEnv === 'production' ? 1 : false;
  }
  const normalized = raw.trim().toLowerCase();
  if (normalized === 'true') return 1;
  if (normalized === 'false') return false;
  const asNum = Number(normalized);
  if (Number.isInteger(asNum) && asNum >= 0) return asNum;
  return raw.trim();
}

/**
 * Builds and validates API environment configuration.
 * Fails fast in production when required credentials or cryptographic secrets are missing or placeholders.
 */
export function buildApiEnv(sourceEnv: NodeJS.ProcessEnv = process.env): ApiEnv {
  const nodeEnv = sourceEnv['NODE_ENV'] || SERVER_DEFAULTS.NODE_ENV;
  const isProd = nodeEnv === 'production';

  const jwtSecret = sourceEnv['JWT_SECRET']?.trim();
  const adminPassword = sourceEnv['ADMIN_PASSWORD']?.trim();
  const adminApiKey = sourceEnv['ADMIN_API_KEY']?.trim();
  const adminUsername = sourceEnv['ADMIN_USERNAME']?.trim() || 'admin';
  const mongoUri = sourceEnv['MONGODB_URI']?.trim();

  if (isProd) {
    const errors: string[] = [];
    if (!jwtSecret || jwtSecret.length < 32 || INSECURE_PLACEHOLDER_SECRETS.has(jwtSecret)) {
      errors.push('JWT_SECRET must be set to a unique random secret of at least 32 characters.');
    }
    if (!adminPassword || adminPassword.length < 12 || INSECURE_PLACEHOLDER_SECRETS.has(adminPassword)) {
      errors.push('ADMIN_PASSWORD must be explicitly configured (min 12 chars, non-default).');
    }
    if (!adminApiKey || adminApiKey.length < 24 || INSECURE_PLACEHOLDER_SECRETS.has(adminApiKey)) {
      errors.push('ADMIN_API_KEY must be set to a unique random secret of at least 24 characters.');
    }
    if (!mongoUri) {
      errors.push('MONGODB_URI must be explicitly configured in production.');
    }
    if (errors.length > 0) {
      throw new Error(
        `[N1 API] Refusing production startup due to insecure or missing configuration:\n - ${errors.join('\n - ')}`
      );
    }
  }

  return {
    NODE_ENV: nodeEnv,
    PORT: parseFiniteInt(sourceEnv['PORT'], SERVER_DEFAULTS.PORT, 1),
    CLIENT_URL: sourceEnv['CLIENT_URL'] || SERVER_DEFAULTS.CLIENT_URL,
    API_URL: sourceEnv['API_URL'] || SERVER_DEFAULTS.API_URL,
    TRUST_PROXY: parseTrustProxy(sourceEnv['TRUST_PROXY'], nodeEnv),
    STORAGE_DRIVER:
      (sourceEnv['STORAGE_DRIVER'] as 'local' | 's3') || SERVER_DEFAULTS.STORAGE_DRIVER,
    LOCAL_STORAGE_PATH: sourceEnv['LOCAL_STORAGE_PATH'] || SERVER_DEFAULTS.LOCAL_STORAGE_PATH,
    MONGODB_URI: mongoUri || SERVER_DEFAULTS.MONGODB_URI,
    JWT_SECRET: jwtSecret || 'dev_fallback_secret_for_n1_drop_key_32chars_zero_cost',
    ADMIN_USERNAME: adminUsername,
    ADMIN_PASSWORD: adminPassword || 'N1SecureAdminPassword2026!',
    ADMIN_API_KEY: adminApiKey || 'n1_admin_secret_api_key_32chars_zero_cost_secure',
    CLEANUP_INTERVAL_SECONDS: parseFiniteInt(
      sourceEnv['CLEANUP_INTERVAL_SECONDS'],
      SERVER_DEFAULTS.CLEANUP_INTERVAL_SECONDS,
      1
    ),
    TOMBSTONE_RETENTION_SECONDS: parseFiniteInt(
      sourceEnv['TOMBSTONE_RETENTION_SECONDS'],
      SERVER_DEFAULTS.TOMBSTONE_RETENTION_SECONDS,
      0
    ),
  };
}

export const env: ApiEnv = buildApiEnv();
