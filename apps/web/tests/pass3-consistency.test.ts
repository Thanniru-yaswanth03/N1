import { describe, expect, it } from 'vitest';
import { detectRollbackInSql } from '../src/lib/developer-studio/sqlite-client';
import { analyzeWordStats, cleanTextMultilingual } from '../src/lib/text-and-time';
import { TOOLS } from '../src/lib/tools-data';
import { DUEL_CATEGORIES, BOARD_TEMPLATES } from '@n1/shared';
import { HTTP_STATUS_CODES } from '../src/lib/http-statuses';

describe('Pass 3: Documentation, N1-16, and Pass 2 follow-ups', () => {
  it('detects SQL ROLLBACK statements while ignoring strings and comments', () => {
    expect(detectRollbackInSql('BEGIN; INSERT INTO t VALUES (1); ROLLBACK;')).toBe(true);
    expect(detectRollbackInSql("SELECT 'ROLLBACK' AS msg;")).toBe(false);
    expect(detectRollbackInSql('-- ROLLBACK\nSELECT 1;')).toBe(false);
    expect(detectRollbackInSql('/* ROLLBACK */ SELECT 1;')).toBe(false);
    expect(detectRollbackInSql('BEGIN; INSERT INTO t VALUES (1); COMMIT;')).toBe(false);
  });

  it('computes speakingMinutes (~130 wpm) separately from readingMinutes (~200 wpm)', () => {
    expect(analyzeWordStats('')).toMatchObject({
      wordCount: 0,
      readingMinutes: 0,
      speakingMinutes: 0,
    });
    const sample150 = Array.from({ length: 150 }, (_, i) => `word${i}`).join(' ');
    const stats = analyzeWordStats(sample150);
    expect(stats.wordCount).toBe(150);
    expect(stats.readingMinutes).toBe(1);
    expect(stats.speakingMinutes).toBe(2);
  });

  it('removes unsupported JSON repair claim and keeps HTTP count accurate', () => {
    const jsonTool = TOOLS.find(t => t.slug === 'json-formatter');
    expect(jsonTool?.description).not.toMatch(/\brepair\b/i);
    expect(jsonTool?.shortDescription).not.toMatch(/\brepair\b/i);

    const httpTool = TOOLS.find(t => t.slug === 'http-status');
    expect(httpTool?.shortDescription).toContain(String(HTTP_STATUS_CODES.length));
  });

  it('keeps shared registries non-empty and accurate', () => {
    expect(TOOLS).toHaveLength(32);
    expect(DUEL_CATEGORIES.map(c => c.name)).toContain('Debugging');
    expect(DUEL_CATEGORIES.map(c => c.name)).toContain('Aptitude');
    expect(DUEL_CATEGORIES.map(c => c.name)).toContain('Brain Puzzles');
    expect(DUEL_CATEGORIES.map(c => c.name)).not.toContain('React');
    expect(BOARD_TEMPLATES.length).toBeGreaterThan(0);
  });

  it('keeps Text Cleaner toggles independent', () => {
    const raw = '<p>One</p><p>Two</p>  😊';
    expect(
      cleanTextMultilingual(raw, {
        stripHtml: false,
        normalizeSpaces: false,
        removeBlankLines: false,
        removeEmojis: false,
        straightQuotes: false,
      })
    ).toBe(raw);
    expect(
      cleanTextMultilingual(raw, {
        stripHtml: false,
        normalizeSpaces: false,
        removeBlankLines: false,
        removeEmojis: true,
        straightQuotes: false,
      })
    ).toBe('<p>One</p><p>Two</p>  ');
  });
});
