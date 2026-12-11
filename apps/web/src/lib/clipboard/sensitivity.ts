import type { ClipboardItemType, ClipboardSensitivity } from './types';

const PATTERNS: Array<{ reason: string; regex: RegExp }> = [
  {
    reason: 'Resembles a JWT token',
    regex: /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/,
  },
  {
    reason: 'Contains a PEM private key block',
    regex: /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----/,
  },
  {
    reason: 'Resembles a Bearer authorization header',
    regex: /\bAuthorization\s*:\s*Bearer\s+\S{8,}/i,
  },
  {
    reason: 'Contains URL embedded credentials',
    regex: /https?:\/\/[^:\s/@]+:[^@\s/]+@/i,
  },
  {
    reason: 'Resembles an API key or secret token prefix',
    regex: /\b(sk_live_|sk_test_|ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|AIza[0-9A-Za-z_-]{30,}|xox[baprs]-[0-9A-Za-z-]{10,})\b/,
  },
  {
    reason: 'Contains database connection string with credentials',
    regex: /\b(mongodb(\+srv)?|postgres(ql)?|mysql|redis):\/\/[^:\s/@]+:[^@\s/]+@/i,
  },
];

/**
 * Best-effort local heuristic check for potentially sensitive content.
 * Explicitly non-exhaustive; never claims comprehensive secret detection.
 */
export function assessClipboardSensitivity(params: {
  text?: string;
  hasGpsMetadata?: boolean;
  forceSensitive?: boolean;
}): ClipboardSensitivity {
  const reasons: string[] = [];
  if (params.hasGpsMetadata) {
    reasons.push('Image reports EXIF GPS location metadata');
  }
  if (params.text) {
    for (const rule of PATTERNS) {
      if (rule.regex.test(params.text)) {
        reasons.push(rule.reason);
      }
    }
  }
  const isSensitive = Boolean(params.forceSensitive) || reasons.length > 0;
  return {
    isSensitive,
    reasons,
    userControlled: Boolean(params.forceSensitive),
    heuristicOnly: true,
  };
}

export function inferClipboardTextType(text: string): ClipboardItemType {
  const trimmed = text.trim();
  if (!trimmed) return 'text';
  if (/^https?:\/\/\S+$/i.test(trimmed)) return 'url';
  if (
    (trimmed.startsWith('{') && trimmed.endsWith('}')) ||
    (trimmed.startsWith('[') && trimmed.endsWith(']'))
  ) {
    try {
      JSON.parse(trimmed);
      return 'json';
    } catch {
      // Not valid JSON
    }
  }
  if (/^[0-9a-f]{32,128}$/i.test(trimmed)) return 'checksum';
  if (
    trimmed.includes('\n') &&
    (/\b(function|const|let|import|export|SELECT|FROM|class)\b/.test(trimmed) ||
      /[{};=>]/.test(trimmed))
  ) {
    return 'code';
  }
  return 'text';
}

export function maskSensitivePreview(text: string): string {
  const len = text.length;
  if (len <= 8) return '••••••••';
  return `•••• (${len} chars hidden — click Reveal to inspect)`;
}
