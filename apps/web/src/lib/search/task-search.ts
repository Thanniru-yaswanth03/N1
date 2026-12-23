import { TOOLS } from '../tools-data';

export interface SearchableDestination {
  id: string;
  title: string;
  description: string;
  href: string;
  kind: 'tool' | 'studio' | 'page';
  category: string;
  slug?: string;
  badge?: string;
  keywords: string[];
  aliases: string[];
}

export const STUDIO_DESTINATIONS: SearchableDestination[] = [
  {
    id: 'studio-image',
    title: 'Image Studio',
    description: 'Crop, resize, filter, compress, redact, remove EXIF, find duplicates & build collages.',
    href: '/studio/image',
    kind: 'studio',
    category: 'image',
    keywords: ['image', 'photo', 'picture', 'crop', 'resize', 'compress', 'watermark', 'redact', 'exif', 'duplicate', 'palette', 'collage', 'jpg', 'jpeg', 'png', 'webp'],
    aliases: ['edit photo', 'photo editor', 'image editor', 'remove background info', 'blur face'],
  },
  {
    id: 'studio-pdf-merge',
    title: 'Merge PDFs',
    description: 'Combine multiple PDF documents into one file and reorder pages locally.',
    href: '/studio/pdf?mode=merge',
    kind: 'studio',
    category: 'image',
    keywords: ['pdf', 'merge', 'combine', 'join', 'pages', 'document'],
    aliases: ['merge pdf', 'combine pdf', 'join pdfs', 'merge pdfs', 'put pdfs together'],
  },
  {
    id: 'studio-pdf-extract',
    title: 'Extract selectable text from a PDF',
    description: 'Pull embedded selectable text directly out of a digital PDF (use OCR for scans or photos).',
    href: '/studio/pdf?mode=extract-text',
    kind: 'studio',
    category: 'image',
    keywords: ['pdf', 'extract', 'text', 'copy', 'selectable', 'embedded'],
    aliases: ['pdf to text', 'extract pdf text', 'copy text from pdf'],
  },
  {
    id: 'studio-pdf',
    title: 'PDF Studio',
    description: 'Merge, split, reorder, rotate, extract text, optimize, annotate & sign PDFs locally.',
    href: '/studio/pdf',
    kind: 'studio',
    category: 'image',
    keywords: ['pdf', 'merge', 'split', 'reorder', 'rotate', 'pages', 'sign', 'annotate', 'extract', 'text', 'metadata', 'compress'],
    aliases: ['edit pdf', 'pdf editor', 'split pdf', 'sign pdf', 'rotate pdf'],
  },
  {
    id: 'studio-ocr',
    title: 'Copy text from a photo or scan (OCR)',
    description: 'Extract text from images and scanned PDFs on your device (English, Hindi & Telugu).',
    href: '/studio/ocr',
    kind: 'studio',
    category: 'image',
    keywords: ['ocr', 'extract', 'text', 'copy', 'scan', 'scanned', 'pdf', 'image', 'photo', 'english', 'hindi', 'telugu', 'searchable', 'tesseract'],
    aliases: ['ocr', 'extract text', 'copy text from photo', 'image to text', 'scan to text', 'photo to text', 'read text from image'],
  },
  {
    id: 'studio-media',
    title: 'Audio & Video Studio',
    description: 'Trim, adjust volume, convert MP3, WAV, MP4, WebM or GIF, record screen & edit subtitles.',
    href: '/studio/media',
    kind: 'studio',
    category: 'image',
    keywords: ['video', 'audio', 'mp3', 'wav', 'mp4', 'webm', 'gif', 'trim', 'cut', 'convert', 'transcode', 'compress', 'subtitles', 'srt', 'vtt', 'record', 'screen'],
    aliases: ['trim video', 'convert video', 'video to gif', 'video editor', 'audio editor', 'compress video', 'mp4 to webm'],
  },
  {
    id: 'studio-developer',
    title: 'Developer Studio',
    description: 'Convert JSON, YAML, TOML, XML, CSV & TypeScript, run SQLite queries, diff text & inspect APIs.',
    href: '/studio/developer',
    kind: 'studio',
    category: 'developer',
    keywords: ['developer', 'json', 'yaml', 'toml', 'xml', 'csv', 'typescript', 'sql', 'sqlite', 'diff', 'jwt', 'log', 'regex', 'diagram', 'api'],
    aliases: ['data studio', 'sqlite editor', 'api client', 'yaml to json'],
  },
  {
    id: 'studio-file',
    title: 'File Studio',
    description: 'Batch rename files, manage ZIP archives, analyze folders, find duplicates & encrypt with AES-GCM.',
    href: '/studio/file',
    kind: 'studio',
    category: 'developer',
    keywords: ['file', 'batch', 'rename', 'zip', 'archive', 'folder', 'duplicates', 'sha256', 'checksum', 'aes', 'encrypt'],
    aliases: ['zip files', 'unzip', 'batch rename', 'encrypt file', 'find duplicate files'],
  },
  {
    id: 'page-flow',
    title: 'N1 Flow',
    description: 'Connect local Image, PDF, Developer, File, OCR & Media steps into reusable workflows.',
    href: '/flow',
    kind: 'studio',
    category: 'developer',
    keywords: ['flow', 'workflow', 'automation', 'pipeline', 'batch', 'steps'],
    aliases: ['automate', 'batch workflow'],
  },
  {
    id: 'page-drop',
    title: 'Share files or text (Drop)',
    description: 'Send files or text with a temporary link that expires automatically. No account needed.',
    href: '/drop',
    kind: 'page',
    category: 'all',
    keywords: ['drop', 'share', 'file', 'text', 'link', 'upload', 'send', 'temporary', 'expire', 'password'],
    aliases: ['share file', 'send file', 'create link', 'temporary link', 'share text'],
  },
  {
    id: 'page-board',
    title: 'Study Board',
    description: 'Start or join a shared whiteboard with templates, sticky notes, drawing and chat.',
    href: '/board',
    kind: 'page',
    category: 'all',
    keywords: ['board', 'whiteboard', 'draw', 'study', 'collaborate', 'diagram', 'mindmap', 'flowchart'],
    aliases: ['whiteboard', 'shared board', 'study board', 'join board'],
  },
  {
    id: 'page-duel',
    title: 'Quiz a friend (Duel)',
    description: 'Start or join a two-player timed quiz across technical topics.',
    href: '/duel',
    kind: 'page',
    category: 'all',
    keywords: ['duel', 'quiz', 'game', 'friend', 'trivia', 'java', 'python', 'javascript', 'sql'],
    aliases: ['quiz', 'quiz a friend', 'duel', 'two player quiz', 'multiplayer quiz'],
  },
  {
    id: 'page-inspect',
    title: 'Check a file (Inspector)',
    description: 'See the real file type, size, dimensions and basic details locally.',
    href: '/inspect',
    kind: 'page',
    category: 'all',
    keywords: ['inspect', 'inspector', 'lens', 'check', 'file', 'type', 'mime', 'details', 'metadata'],
    aliases: ['check a file', 'inspect file', 'n1 lens', 'file details'],
  },
];

const EXTRA_TOOL_PHRASES: Record<string, string[]> = {
  'image-compressor': ['compress image', 'compress photo', 'shrink image', 'shrink photo', 'reduce image size', 'smaller photo', 'under 200 kb', 'make image smaller', 'compress picture'],
  'image-resizer': ['resize photo', 'resize image', 'change dimensions', 'change image size', 'scale photo', 'resize picture'],
  'image-converter': ['aae', 'aae to jpg', 'apple aae', 'convert photo', 'convert image', 'heic', 'heif', 'webp to jpg', 'png to jpg'],
  'jpg-to-pdf': ['photo to pdf', 'photos to pdf', 'image to pdf', 'images to pdf', 'png to pdf', 'jpg to pdf', 'jpeg to pdf', 'picture to pdf'],
  'qr-code-generator': ['make qr code', 'create qr code', 'generate qr', 'qr code', 'qr'],
  'json-formatter': ['json', 'format json', 'beautify json', 'pretty json', 'validate json', 'minify json'],
  'sql-formatter': ['sql', 'format sql', 'beautify sql'],
  'emi-calculator': ['emi', 'loan', 'mortgage', 'monthly payment'],
  'gst-calculator': ['gst', 'tax', 'vat'],
  'slug-generator': ['slug', 'url slug', 'permalink'],
  'word-counter': ['word count', 'words', 'reading time'],
  'character-counter': ['character count', 'letters', 'bytes'],
  'timestamp-converter': ['timestamp', 'unix', 'epoch', 'utc'],
};

const SYNONYM_MAP: Record<string, string> = {
  photo: 'image',
  photos: 'image',
  picture: 'image',
  pictures: 'image',
  pic: 'image',
  pics: 'image',
  jpeg: 'jpg',
  join: 'merge',
  combine: 'merge',
  shrink: 'compress',
  smaller: 'compress',
  reduce: 'compress',
  scan: 'ocr',
  duel: 'quiz',
  make: 'create',
  generate: 'create',
};

export function normalizeQuery(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function expandTokens(normalized: string): string[] {
  if (!normalized) return [];
  const raw = normalized.split(' ').filter(Boolean);
  const out = new Set<string>(raw);
  for (const t of raw) {
    const mapped = SYNONYM_MAP[t];
    if (mapped) out.add(mapped);
  }
  return Array.from(out);
}

export function buildUnifiedSearchIndex(): SearchableDestination[] {
  const toolItems: SearchableDestination[] = TOOLS.map(tool => {
    const extra = EXTRA_TOOL_PHRASES[tool.slug] || [];
    const displayTitle = tool.slug === 'jpg-to-pdf' ? 'Photos to PDF (JPG / PNG)' : tool.title;
    return {
      id: `tool-${tool.slug}`,
      title: displayTitle,
      description: tool.shortDescription,
      href: `/tools/${tool.slug}`,
      kind: 'tool',
      category: tool.category,
      slug: tool.slug,
      badge: tool.badge,
      keywords: [tool.slug.replace(/-/g, ' '), ...tool.tags],
      aliases: extra,
    };
  });
  return [...toolItems, ...STUDIO_DESTINATIONS];
}

const INDEX_CACHE = buildUnifiedSearchIndex();

export function searchDestinations(
  query: string,
  options?: { category?: string; includeKinds?: Array<SearchableDestination['kind']> }
): SearchableDestination[] {
  const normalized = normalizeQuery(query);
  if (!normalized) return [];

  const rawTokens = normalized.split(' ').filter(Boolean);
  const synonymTokens = expandTokens(normalized);
  const allowedKinds = options?.includeKinds;
  const category = options?.category;

  const scored: Array<{ item: SearchableDestination; score: number }> = [];

  for (const item of INDEX_CACHE) {
    if (allowedKinds && !allowedKinds.includes(item.kind)) continue;
    if (category && category !== 'all' && item.category !== category) continue;

    const normTitle = normalizeQuery(item.title);
    const normDesc = normalizeQuery(item.description);
    const normAliases = item.aliases.map(normalizeQuery);
    const normKeywords = item.keywords.map(normalizeQuery);
    const haystack = [normTitle, ...normAliases, ...normKeywords, normDesc].join(' ');
    const hayTokens = new Set(expandTokens(haystack));

    let score = 0;

    // Exact phrase match in title or aliases
    if (normTitle === normalized) score += 100;
    else if (normAliases.includes(normalized)) score += 95;
    else if (normTitle.includes(normalized)) score += 70;
    else if (normAliases.some(a => a.includes(normalized))) score += 65;
    else if (normKeywords.includes(normalized)) score += 55;

    // Word-order-independent token match (using synonyms like photo->image, join->merge, shrink->compress)
    const matchedRawCount = rawTokens.filter(t => {
      const mapped = SYNONYM_MAP[t] || t;
      return hayTokens.has(t) || hayTokens.has(mapped) || haystack.includes(t) || haystack.includes(mapped);
    }).length;

    if (matchedRawCount === 0) continue;

    if (matchedRawCount === rawTokens.length) {
      score += 40 + rawTokens.length * 6;
    } else if (rawTokens.length >= 3 && matchedRawCount >= rawTokens.length - 1) {
      score += 12;
    } else if (score === 0) {
      // Partial hit on only 1 word in a 2-word query shouldn't crowd out real results
      continue;
    }

    // Prefer exact token matches in slug or title
    for (const t of synonymTokens) {
      if (item.slug && normalizeQuery(item.slug).includes(t)) score += 8;
      if (normTitle.includes(t)) score += 6;
      if (normAliases.some(a => a.includes(t))) score += 5;
    }

    // Slight preference for direct single-purpose tools over generic studio hubs
    if (item.kind === 'tool') score += 4;
    if (item.id === 'studio-pdf-merge' && normalized.includes('merge')) score += 20;
    if (item.id === 'studio-ocr' && (normalized.includes('ocr') || normalized.includes('extract text') || normalized.includes('scan'))) score += 22;
    if (item.id === 'studio-pdf-extract' && normalized.includes('extract text')) score += 18;
    if (item.id === 'tool-image-compressor' && (normalized.includes('compress') || normalized.includes('shrink') || normalized.includes('reduce'))) score += 20;
    if (item.id === 'tool-image-resizer' && normalized.includes('resize')) score += 20;
    if (item.id === 'tool-jpg-to-pdf' && normalized.includes('pdf') && (normalized.includes('photo') || normalized.includes('image') || normalized.includes('png') || normalized.includes('jpg'))) score += 22;

    scored.push({ item, score });
  }

  return scored
    .sort((a, b) => b.score - a.score || a.item.title.localeCompare(b.item.title))
    .map(s => s.item);
}

export function getHomeDirectShortcuts() {
  return [
    { label: 'Compress photo', href: '/tools/image-compressor' },
    { label: 'Photos to PDF', href: '/tools/jpg-to-pdf' },
    { label: 'Merge PDFs', href: '/studio/pdf?mode=merge' },
    { label: 'Copy text from photo', href: '/studio/ocr' },
    { label: 'Resize photo', href: '/tools/image-resizer' },
    { label: 'Make QR code', href: '/tools/qr-code-generator' },
  ] as const;
}
