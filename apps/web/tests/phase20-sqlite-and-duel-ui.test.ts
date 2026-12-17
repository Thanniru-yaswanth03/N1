import { describe, expect, it } from 'vitest';
import { DEFAULT_SAMPLE_SQL_SCHEMA } from '../src/lib/developer-studio/sqlite-client';

describe('Phase 20 Web Regression Checks: SQLite Idempotent Seed', () => {
  it('uses idempotent INSERT OR IGNORE for tools_catalog starter seed', () => {
    expect(DEFAULT_SAMPLE_SQL_SCHEMA).toContain('CREATE TABLE IF NOT EXISTS tools_catalog');
    expect(DEFAULT_SAMPLE_SQL_SCHEMA).toContain('INSERT OR IGNORE INTO tools_catalog');
    expect(DEFAULT_SAMPLE_SQL_SCHEMA).not.toMatch(/\bDROP\s+TABLE\b/i);
  });
});
