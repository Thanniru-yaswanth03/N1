import DOMPurify from 'dompurify';

export const DEFAULT_MERMAID_DIAGRAM = `flowchart LR
  Input["User Data / Code"] --> Engine["N1 Local Worker"]
  Engine -->|JSON / YAML / SQL| View["Validated Output"]
  Engine -->|Sandbox Iframe| Safe["Opaque Origin Preview"]`;

/**
 * Deterministic defense-in-depth SVG sanitizer used alongside DOMPurify in browser contexts.
 * Strips script tags, foreignObject HTML injections, inline event handlers, javascript:/data:
 * URIs, and external stylesheet/image references.
 */
export function sanitizeDiagramSvg(rawSvg: string): string {
  let cleaned = rawSvg
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject\b[^>]*>[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/<iframe\b[^>]*>[\s\S]*?<\/iframe>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/\b(?:href|xlink:href)\s*=\s*(?:"(?:javascript:|data:|https?:\/\/)[^"]*"|'(?:javascript:|data:|https?:\/\/)[^']*')/gi, '')
    .replace(/url\(\s*['"]?\s*https?:\/\/[^)'"]+['"]?\s*\)/gi, 'none');

  if (typeof window !== 'undefined' && typeof DOMPurify?.sanitize === 'function') {
    cleaned = DOMPurify.sanitize(cleaned, {
      USE_PROFILES: { svg: true, svgFilters: true },
      FORBID_TAGS: ['script', 'foreignObject', 'iframe', 'object', 'embed', 'style-external'],
      FORBID_ATTR: [
        'onload',
        'onerror',
        'onclick',
        'onmouseover',
        'onmouseenter',
        'onfocus',
        'onblur',
        'formaction',
      ],
      ADD_TAGS: ['style'],
      ALLOW_UNKNOWN_PROTOCOLS: false,
    });
  }

  return cleaned;
}

let mermaidInitializedTheme: 'dark' | 'default' | null = null;

/**
 * Lazy-loads Mermaid strictly when Visualization -> Mermaid runs, initializes with
 * `securityLevel: 'strict'` + HTML labels disabled (`htmlLabels: false` avoids foreignObject),
 * and sanitizes produced SVG before mounting.
 */
export async function renderSanitizedMermaidDiagram(
  definition: string,
  theme: 'dark' | 'light' = 'dark'
): Promise<{ svg: string }> {
  const source = definition.trim();
  if (!source) {
    throw new Error('Mermaid diagram source is empty.');
  }
  if (source.length > 100_000) {
    throw new Error('Mermaid diagram exceeds 100,000 character safety bound.');
  }

  const mermaidMod = await import('mermaid');
  const mermaid = mermaidMod.default;
  const targetTheme = theme === 'dark' ? 'dark' : 'default';

  if (mermaidInitializedTheme !== targetTheme) {
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: 'strict',
      theme: targetTheme,
      htmlLabels: false,
      flowchart: { htmlLabels: false },
      sequence: { mirrorActors: false },
    });
    mermaidInitializedTheme = targetTheme;
  }

  const renderId = `n1_mmd_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const { svg } = await mermaid.render(renderId, source);
  return { svg: sanitizeDiagramSvg(svg) };
}

export type GradientType = 'linear' | 'radial' | 'conic';

export interface GradientStop {
  id: string;
  color: string;
  position: number; // 0..100
}

export function buildGradientCss(
  type: GradientType,
  angleDeg: number,
  stops: GradientStop[]
): string {
  const sorted = [...stops].sort((a, b) => a.position - b.position);
  const stopsCss = sorted.map(s => `${s.color} ${Math.max(0, Math.min(100, s.position))}%`).join(', ');
  if (type === 'radial') {
    return `radial-gradient(circle at center, ${stopsCss})`;
  }
  if (type === 'conic') {
    return `conic-gradient(from ${angleDeg}deg at 50% 50%, ${stopsCss})`;
  }
  return `linear-gradient(${angleDeg}deg, ${stopsCss})`;
}

export interface ConvertedColorMetrics {
  hex: string;
  rgb: { r: number; g: number; b: number };
  hsl: { h: number; s: number; l: number };
  rgbCss: string;
  hslCss: string;
  contrastWhite: number;
  contrastBlack: number;
  palette: string[];
}

function relativeLuminance(r: number, g: number, b: number): number {
  const toLinear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

function contrastRatio(l1: number, l2: number): number {
  const hi = Math.max(l1, l2);
  const lo = Math.min(l1, l2);
  return Math.round(((hi + 0.05) / (lo + 0.05)) * 100) / 100;
}

function hslToHex(h: number, s: number, l: number): string {
  const sN = Math.max(0, Math.min(100, s)) / 100;
  const lN = Math.max(0, Math.min(100, l)) / 100;
  const a = sN * Math.min(lN, 1 - lN);
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    const color = lN - a * Math.max(Math.min(k - 3, 9 - k, 1), -1);
    return Math.round(255 * color)
      .toString(16)
      .padStart(2, '0');
  };
  return `#${f(0)}${f(8)}${f(4)}`.toUpperCase();
}

export function parseAndConvertColor(input: string): ConvertedColorMetrics {
  let clean = input.trim();
  if (!clean.startsWith('#')) clean = `#${clean}`;
  if (/^#[0-9A-Fa-f]{3}$/.test(clean)) {
    clean = `#${clean[1]}${clean[1]}${clean[2]}${clean[2]}${clean[3]}${clean[3]}`;
  }
  if (!/^#[0-9A-Fa-f]{6}$/.test(clean)) {
    throw new Error('Enter a valid 3-digit or 6-digit HEX color (e.g. #7C3AED).');
  }
  const hex = clean.toUpperCase();
  const r = Number.parseInt(hex.slice(1, 3), 16);
  const g = Number.parseInt(hex.slice(3, 5), 16);
  const b = Number.parseInt(hex.slice(5, 7), 16);

  const rN = r / 255;
  const gN = g / 255;
  const bN = b / 255;
  const max = Math.max(rN, gN, bN);
  const min = Math.min(rN, gN, bN);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case rN:
        h = (gN - bN) / d + (gN < bN ? 6 : 0);
        break;
      case gN:
        h = (bN - rN) / d + 2;
        break;
      case bN:
        h = (rN - gN) / d + 4;
        break;
    }
    h *= 60;
  }

  const hDeg = Math.round(h);
  const sPct = Math.round(s * 100);
  const lPct = Math.round(l * 100);
  const lum = relativeLuminance(r, g, b);

  const palette = [92, 78, 64, 50, 36, 22].map(lightness => hslToHex(hDeg, sPct, lightness));

  return {
    hex,
    rgb: { r, g, b },
    hsl: { h: hDeg, s: sPct, l: lPct },
    rgbCss: `rgb(${r}, ${g}, ${b})`,
    hslCss: `hsl(${hDeg}, ${sPct}%, ${lPct}%)`,
    contrastWhite: contrastRatio(1, lum),
    contrastBlack: contrastRatio(lum, 0),
    palette,
  };
}

export interface GitCommandRefItem {
  id: string;
  category: 'Branch & Worktree' | 'Sync & Rebase' | 'Inspect & Diff' | 'Undo & Recovery' | 'Stash & Bisect';
  title: string;
  command: string;
  summary: string;
}

export const GIT_COMMAND_REFERENCE: GitCommandRefItem[] = [
  {
    id: 'git-switch-create',
    category: 'Branch & Worktree',
    title: 'Create and switch branch',
    command: 'git switch -c feat/my-change',
    summary: 'Creates a new branch from HEAD and checks it out immediately.',
  },
  {
    id: 'git-worktree-add',
    category: 'Branch & Worktree',
    title: 'Add parallel worktree',
    command: 'git worktree add ../repo-review origin/main',
    summary: 'Inspect or test another branch concurrently without stashing local edits.',
  },
  {
    id: 'git-rebase-onto',
    category: 'Sync & Rebase',
    title: 'Rebase onto latest remote branch',
    command: 'git fetch origin && git rebase origin/main',
    summary: 'Replays local commits cleanly atop updated upstream history.',
  },
  {
    id: 'git-push-lease',
    category: 'Sync & Rebase',
    title: 'Safely force-push private rebased branch',
    command: 'git push --force-with-lease origin feat/my-change',
    summary: 'Refuses overwrite if remote moved unexpectedly since your last fetch.',
  },
  {
    id: 'git-log-graph',
    category: 'Inspect & Diff',
    title: 'Compact branch history graph',
    command: 'git log --oneline --decorate --graph -n 20',
    summary: 'Shows concise commit hashes, refs, and merge topology.',
  },
  {
    id: 'git-diff-staged',
    category: 'Inspect & Diff',
    title: 'Review staged patch delta',
    command: 'git diff --staged --stat',
    summary: 'Audits modified staged files before creating a commit.',
  },
  {
    id: 'git-reset-soft',
    category: 'Undo & Recovery',
    title: 'Undo last commit keeping staged edits',
    command: 'git reset --soft HEAD~1',
    summary: 'Moves HEAD back one commit without losing any working or staged changes.',
  },
  {
    id: 'git-reflog',
    category: 'Undo & Recovery',
    title: 'Recover lost commit via reflog',
    command: 'git reflog -n 15',
    summary: 'Lists recent HEAD movements to recover commits after accidental resets.',
  },
  {
    id: 'git-stash-include',
    category: 'Stash & Bisect',
    title: 'Stash tracked and untracked edits with label',
    command: 'git stash push -u -m "wip: checkpoint"',
    summary: 'Temporarily shelves current modifications safely.',
  },
  {
    id: 'git-bisect',
    category: 'Stash & Bisect',
    title: 'Binary search regression commit',
    command: 'git bisect start HEAD v1.0.0 && git bisect run pnpm test',
    summary: 'Automatically isolates the exact commit introducing a failing test.',
  },
];
