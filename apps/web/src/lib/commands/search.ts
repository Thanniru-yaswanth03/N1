import type {
  CommandAvailability,
  CommandContext,
  CommandDefinition,
  RankedCommandResult,
} from './types';

function computeFuzzySubsequenceScore(haystack: string, needle: string): number {
  if (!needle) return 0;
  let hi = 0;
  let ni = 0;
  let contiguous = 0;
  let bestContiguous = 0;
  while (hi < haystack.length && ni < needle.length) {
    if (haystack[hi] === needle[ni]) {
      ni += 1;
      contiguous += 1;
      if (contiguous > bestContiguous) bestContiguous = contiguous;
    } else {
      contiguous = 0;
    }
    hi += 1;
  }
  if (ni !== needle.length) return 0;
  return 18 + bestContiguous * 4;
}

function scoreField(text: string, tokens: string[], fullQuery: string, baseWeight: number): number {
  const lower = text.toLowerCase();
  if (!lower) return 0;
  if (lower === fullQuery) return baseWeight * 3;
  if (lower.startsWith(fullQuery)) return Math.round(baseWeight * 2.2);
  if (lower.includes(fullQuery)) return Math.round(baseWeight * 1.6);

  // Multi-token partial match (every query token matches word/substring)
  if (tokens.length > 1 && tokens.every(tok => lower.includes(tok))) {
    return Math.round(baseWeight * 1.35);
  }

  let tokenHits = 0;
  for (const tok of tokens) {
    if (tok.length >= 2 && lower.includes(tok)) {
      tokenHits += 1;
    }
  }
  if (tokenHits > 0) {
    return Math.round((tokenHits / tokens.length) * baseWeight);
  }

  return computeFuzzySubsequenceScore(lower, fullQuery.replace(/\s+/g, ''));
}

export function resolveAvailability(
  cmd: CommandDefinition,
  ctx: CommandContext
): { status: CommandAvailability; reason?: string } {
  if (cmd.getAvailability) {
    return cmd.getAvailability(ctx);
  }
  if (cmd.requiresAdminAuth && !ctx.hasAdminSession) {
    return {
      status: 'disabled',
      reason: 'Requires active Admin session (/admin/login)',
    };
  }
  if (ctx.isOnline === false && cmd.isNetworkDependent) {
    return {
      status: 'disabled',
      reason: 'Offline mode: requires an active network connection',
    };
  }
  return { status: 'available' };
}

/**
 * Pure local deterministic ranking across titles, descriptions, aliases, and keywords
 * with priority boosts for user favorites and recently executed commands/tools.
 */
const COMMAND_SYNONYMS: Record<string, string> = {
  photo: 'image',
  photos: 'image',
  picture: 'image',
  pictures: 'image',
  jpeg: 'jpg',
  join: 'merge',
  combine: 'merge',
  shrink: 'compress',
  smaller: 'compress',
  reduce: 'compress',
  scan: 'ocr',
  duel: 'quiz',
};

function normalizeQueryWithSynonyms(raw: string): { query: string; tokens: string[] } {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return { query: '', tokens: [] };
  const mapped = cleaned.split(' ').map(tok => COMMAND_SYNONYMS[tok] || tok);
  return { query: mapped.join(' '), tokens: mapped };
}

export function rankCommands(
  commands: readonly CommandDefinition[],
  rawQuery: string,
  ctx: CommandContext
): RankedCommandResult[] {
  const { query, tokens } = normalizeQueryWithSynonyms(rawQuery);
  const favSet = new Set(ctx.favoriteSlugs);
  const recentSlugSet = new Set(ctx.recentSlugs);
  const recentCmdIdx = new Map(ctx.recentCommandIds.map((id, i) => [id, i]));

  const results: RankedCommandResult[] = [];

  for (const cmd of commands) {
    const avail = resolveAvailability(cmd, ctx);
    if (avail.status === 'hidden') continue;

    const isFavorite = Boolean(cmd.toolSlug && favSet.has(cmd.toolSlug));
    const isRecentTool = Boolean(cmd.toolSlug && recentSlugSet.has(cmd.toolSlug));
    const cmdRecency = recentCmdIdx.get(cmd.id);
    const isRecent = isRecentTool || cmdRecency !== undefined;

    let score = 0;
    if (!query) {
      // Empty query default prioritization: recent commands -> favorites -> recent tools -> workspace/pillars
      if (isFavorite) score += 200;
      if (cmdRecency !== undefined) score += 160 - cmdRecency * 12;
      if (isRecentTool) score += 110;
      if (cmd.category === 'workspace' || cmd.category === 'dashboard') score += 90;
      if (cmd.category === 'pillar') score += 80;
      if (cmd.category === 'appearance' || cmd.category === 'graphics') score += 60;
      if (cmd.category === 'tool') score += 35;
      if (avail.status === 'disabled') score -= 100;
    } else {
      const titleScore = scoreField(cmd.title, tokens, query, 90);
      let aliasScore = 0;
      for (const alias of cmd.aliases) {
        const s = scoreField(alias, tokens, query, 85);
        if (s > aliasScore) aliasScore = s;
      }
      let kwScore = 0;
      for (const kw of cmd.keywords) {
        const s = scoreField(kw, tokens, query, 60);
        if (s > kwScore) kwScore = s;
      }
      const descScore = scoreField(cmd.description, tokens, query, 38);

      score = Math.max(titleScore, aliasScore, kwScore, descScore);
      if (score <= 0) continue;

      // Combine top secondary match signal lightly without drowning exact matches
      const bonus = Math.min(25, Math.round((titleScore + aliasScore + descScore) * 0.08));
      score += bonus;

      if (isFavorite) score += 28;
      if (cmdRecency !== undefined) score += Math.max(4, 18 - cmdRecency * 2);
      if (isRecentTool) score += 12;
      if (avail.status === 'disabled') score -= 45;
    }

    results.push({
      command: cmd,
      availability: avail.status,
      unavailableReason: avail.reason,
      score,
      isFavorite,
      isRecent,
    });
  }

  results.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.command.title.localeCompare(b.command.title);
  });

  return results;
}
