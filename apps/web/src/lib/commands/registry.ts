import { TOOL_REGISTRY } from '../tools/registry';
import type { CommandContext, CommandDefinition } from './types';

const NATURAL_TOOL_ALIASES: Readonly<Record<string, readonly string[]>> = {
  'image-converter': [
    'convert HEIC',
    'heif photo converter',
    'apple aae sidecar',
    'batch convert images',
    'webp avif bmp jpg',
  ],
  'jpg-to-pdf': [
    'images to document',
    'photos to pdf',
    'assemble pdf',
    'combine jpg pages',
  ],
  'regex-tester': ['test pattern', 'regular expression match', 'find regex'],
  'word-counter': ['count characters', 'character count', 'reading time', 'words'],
  'cron-parser': ['cron schedule', 'crontab next run', 'cron expression'],
  'json-formatter': ['prettify json', 'validate json', 'minify json'],
  'jwt-debugger': ['decode jwt token', 'inspect jwt claims'],
  'qr-code-generator': ['create qr code', 'qr generator', 'wifi qr'],
  'image-metadata': ['inspect exif', 'strip gps photo', 'camera info'],
  'markdown-formatter': ['markdown preview', 'md to html'],
};

function buildToolCommands(): CommandDefinition[] {
  return TOOL_REGISTRY.map(entry => ({
    id: `tool.${entry.slug}`,
    title: entry.title,
    description: entry.shortDescription,
    category: 'tool',
    aliases: [...entry.aliases, ...(NATURAL_TOOL_ALIASES[entry.slug] ?? [])],
    keywords: [entry.category, ...entry.tags, ...entry.operations],
    toolSlug: entry.slug,
    href: `/tools/${entry.slug}`,
    supportsWorkspaceTargets: true,
    isNetworkDependent: false,
    execute(ctx, handlers, target = 'default') {
      if (target === 'new-tab' || target === 'split-pane' || target === 'current-tab') {
        return handlers.openToolInWorkspace(entry.slug, target);
      }
      if (target === 'default' && ctx.pathname.startsWith('/workspace')) {
        return handlers.openToolInWorkspace(entry.slug, 'new-tab');
      }
      handlers.navigate(`/tools/${entry.slug}`);
      return { ok: true, navigatedTo: `/tools/${entry.slug}` };
    },
  }));
}

function buildBuiltinCommands(): CommandDefinition[] {
  return [
    // Pillars
    {
      id: 'pillar.drop',
      title: 'Create Drop',
      description: 'Send files or confidential text with self-destruct timers',
      category: 'pillar',
      aliases: ['send file', 'upload file', 'transfer confidential file', 'ephemeral drop'],
      keywords: ['drop', 'share', 'upload', 'burn', 'password'],
      href: '/drop',
      isNetworkDependent: true,
      execute(_ctx, handlers) {
        handlers.navigate('/drop');
        return { ok: true, navigatedTo: '/drop' };
      },
    },
    {
      id: 'pillar.board',
      title: 'Open Study Board',
      description: 'Launch a real-time collaborative whiteboard session',
      category: 'pillar',
      aliases: ['whiteboard', 'collaborate canvas', 'draw session'],
      keywords: ['board', 'sketch', 'realtime', 'host'],
      href: '/board',
      isNetworkDependent: true,
      execute(_ctx, handlers) {
        handlers.navigate('/board');
        return { ok: true, navigatedTo: '/board' };
      },
    },
    {
      id: 'pillar.duel',
      title: 'Enter Quably Duel',
      description: 'Compete in live 60-second peer technical quiz battles',
      category: 'pillar',
      aliases: ['1v1 quiz', 'technical duel', 'peer quiz match'],
      keywords: ['duel', 'quiz', 'matchmaking', 'arena'],
      href: '/duel',
      isNetworkDependent: true,
      execute(_ctx, handlers) {
        handlers.navigate('/duel');
        return { ok: true, navigatedTo: '/duel' };
      },
    },
    {
      id: 'pillar.tools',
      title: 'Browse Developer Tools',
      description: `Open catalog of all ${TOOL_REGISTRY.length} browser-local utilities`,
      category: 'pillar',
      aliases: ['all tools', 'toolbox catalog', 'utilities'],
      keywords: ['tools', 'offline', 'local', 'catalog'],
      href: '/tools',
      isNetworkDependent: false,
      execute(_ctx, handlers) {
        handlers.navigate('/tools');
        return { ok: true, navigatedTo: '/tools' };
      },
    },
    {
      id: 'pillar.portal',
      title: 'Go to N1 Portal',
      description: 'Return to homepage with interactive N1 Spatial Core',
      category: 'navigation',
      aliases: ['home', 'portal spatial core'],
      keywords: ['portal', 'home', '3d'],
      href: '/',
      isNetworkDependent: false,
      execute(_ctx, handlers) {
        handlers.navigate('/');
        return { ok: true, navigatedTo: '/' };
      },
    },

    // Multi-Tool Workspace Actions
    {
      id: 'workspace.open',
      title: 'Open Multi-Tool Workspace',
      description: 'Work with multiple independent tool tabs and split panes side by side',
      category: 'workspace',
      aliases: ['multi tool', 'tab workspace', 'split screen tools'],
      keywords: ['workspace', 'tabs', 'split', 'multitask'],
      href: '/workspace',
      isNetworkDependent: false,
      execute(_ctx, handlers) {
        handlers.navigate('/workspace');
        return { ok: true, navigatedTo: '/workspace' };
      },
    },
    {
      id: 'workspace.split-horizontal',
      title: 'Workspace: Split Screen Side-by-Side',
      description: 'Switch active workspace layout to dual horizontal split panes',
      category: 'workspace',
      aliases: ['split left right', 'two pane horizontal', 'dual panel'],
      keywords: ['split', 'panes', 'horizontal'],
      isNetworkDependent: false,
      execute(_ctx, handlers) {
        return handlers.setWorkspaceLayout('split-horizontal');
      },
    },
    {
      id: 'workspace.split-vertical',
      title: 'Workspace: Split Screen Top & Bottom',
      description: 'Switch active workspace layout to stacked vertical split panes',
      category: 'workspace',
      aliases: ['split top bottom', 'two pane vertical'],
      keywords: ['split', 'panes', 'vertical'],
      isNetworkDependent: false,
      execute(_ctx, handlers) {
        return handlers.setWorkspaceLayout('split-vertical');
      },
    },
    {
      id: 'workspace.single-pane',
      title: 'Workspace: Single Pane Focus Mode',
      description: 'Focus active tab in single-pane layout without closing other tabs',
      category: 'workspace',
      aliases: ['exit split', 'single panel'],
      keywords: ['single', 'focus', 'pane'],
      isNetworkDependent: false,
      getAvailability(ctx) {
        return ctx.openWorkspaceTabs > 0
          ? { status: 'available' }
          : { status: 'disabled', reason: 'Open a tool in Workspace first' };
      },
      execute(_ctx, handlers) {
        return handlers.setWorkspaceLayout('single');
      },
    },
    {
      id: 'workspace.reopen-tab',
      title: 'Workspace: Reopen Last Closed Tab',
      description: 'Restore the most recently closed workspace tool tab',
      category: 'workspace',
      aliases: ['restore tab', 'undo close tab'],
      keywords: ['reopen', 'tab', 'restore'],
      isNetworkDependent: false,
      execute(_ctx, handlers) {
        return handlers.reopenClosedTab();
      },
    },
    {
      id: 'workspace.clear-tabs',
      title: 'Workspace: Clear All Tabs',
      description: 'Close every open workspace tool instance and release local temporary assets',
      category: 'workspace',
      aliases: ['close all tabs', 'reset workspace tabs'],
      keywords: ['clear', 'close', 'workspace'],
      requiresConfirmation: true,
      confirmationPrompt: 'Close all open workspace tabs and discard unsaved tool inputs?',
      isNetworkDependent: false,
      getAvailability(ctx) {
        return ctx.openWorkspaceTabs > 0
          ? { status: 'available' }
          : { status: 'disabled', reason: 'No open workspace tabs' };
      },
      execute(_ctx, handlers) {
        return handlers.clearWorkspaceTabs();
      },
    },

    // Personal Dashboard
    {
      id: 'dashboard.open',
      title: 'Open Personal Dashboard',
      description: 'Customize quick modules, personal tool collections, and favorites',
      category: 'dashboard',
      aliases: ['custom dashboard', 'my dashboard', 'collections'],
      keywords: ['dashboard', 'customize', 'collections', 'favorites'],
      href: '/dashboard',
      isNetworkDependent: false,
      execute(_ctx, handlers) {
        handlers.navigate('/dashboard');
        return { ok: true, navigatedTo: '/dashboard' };
      },
    },
    {
      id: 'dashboard.reset-layout',
      title: 'Dashboard: Reset Default Layout',
      description: 'Restore default module order, visibility, and layout density on /dashboard',
      category: 'dashboard',
      aliases: ['restore dashboard defaults'],
      keywords: ['reset', 'dashboard', 'layout'],
      requiresConfirmation: true,
      confirmationPrompt: 'Reset all dashboard modules and density settings to defaults?',
      isNetworkDependent: false,
      execute(_ctx, handlers) {
        return handlers.resetDashboard();
      },
    },

    // Appearance & Graphics Quality
    {
      id: 'appearance.dark',
      title: 'Appearance: Precision Obsidian (Dark Theme)',
      description: 'Switch interface to high-contrast Obsidian Dark palette',
      category: 'appearance',
      aliases: ['dark mode', 'night theme', 'obsidian dark'],
      keywords: ['dark', 'theme', 'appearance'],
      isNetworkDependent: false,
      execute(_ctx, handlers) {
        handlers.setTheme('dark');
        return { ok: true, message: 'Switched to Dark Theme' };
      },
    },
    {
      id: 'appearance.light',
      title: 'Appearance: Warm Mineral Paper (Light Theme)',
      description: 'Switch interface to calibrated Mineral Paper Light palette',
      category: 'appearance',
      aliases: ['light mode', 'day theme', 'paper light'],
      keywords: ['light', 'theme', 'appearance'],
      isNetworkDependent: false,
      execute(_ctx, handlers) {
        handlers.setTheme('light');
        return { ok: true, message: 'Switched to Light Theme' };
      },
    },
    {
      id: 'appearance.system',
      title: 'Appearance: Follow System Theme',
      description: 'Synchronize Light/Dark mode automatically with OS setting',
      category: 'appearance',
      aliases: ['system theme', 'auto theme'],
      keywords: ['system', 'theme'],
      isNetworkDependent: false,
      execute(_ctx, handlers) {
        handlers.setTheme('system');
        return { ok: true, message: 'Theme synced to OS preference' };
      },
    },
    {
      id: 'graphics.auto',
      title: 'Graphics: Auto Adaptive Quality',
      description: 'Let N1 adapt 3D and motion tiers cleanly to device capabilities',
      category: 'graphics',
      aliases: ['auto graphics', 'adaptive 3d'],
      keywords: ['graphics', '3d', 'auto', 'quality'],
      isNetworkDependent: false,
      execute(_ctx, handlers) {
        handlers.setGraphicsMode('auto');
        return { ok: true, message: 'Graphics tier set to Auto' };
      },
    },
    {
      id: 'graphics.low',
      title: 'Graphics: Low Quality (Disable Heavy 3D)',
      description: 'Use lightweight CSS/SVG fallbacks and minimize GPU/battery draw',
      category: 'graphics',
      aliases: ['low graphics', 'disable 3d', 'battery saver'],
      keywords: ['low', 'graphics', 'performance', 'webgl off'],
      isNetworkDependent: false,
      execute(_ctx, handlers) {
        handlers.setGraphicsMode('low');
        return { ok: true, message: 'Graphics tier set to Low' };
      },
    },
    {
      id: 'graphics.reduced-motion',
      title: 'Graphics: Reduced Motion',
      description: 'Minimize spatial movement and spring transitions for accessibility',
      category: 'graphics',
      aliases: ['reduce motion', 'static accessibility ui'],
      keywords: ['reduced motion', 'accessibility', 'a11y'],
      isNetworkDependent: false,
      execute(_ctx, handlers) {
        handlers.setGraphicsMode('reduced-motion');
        return { ok: true, message: 'Graphics tier set to Reduced Motion' };
      },
    },
    {
      id: 'graphics.balanced',
      title: 'Graphics: Balanced Quality',
      description: 'Conservative WebGL pixel ratio with efficient on-demand rendering',
      category: 'graphics',
      aliases: ['balanced graphics', 'medium 3d'],
      keywords: ['balanced', 'graphics'],
      isNetworkDependent: false,
      execute(_ctx, handlers) {
        handlers.setGraphicsMode('balanced');
        return { ok: true, message: 'Graphics tier set to Balanced' };
      },
    },
    {
      id: 'graphics.ultra',
      title: 'Graphics: Ultra Quality',
      description: 'Enable full spatial geometry and dynamic lighting on capable GPUs',
      category: 'graphics',
      aliases: ['ultra graphics', 'high quality 3d'],
      keywords: ['ultra', 'graphics', '3d'],
      isNetworkDependent: false,
      execute(_ctx, handlers) {
        handlers.setGraphicsMode('ultra');
        return { ok: true, message: 'Graphics tier set to Ultra' };
      },
    },

    // Processing & Privacy Settings
    {
      id: 'settings.low-memory',
      title: 'Processing: Toggle Low-Memory Mode',
      description: 'Cap heavy batch workers to sequential execution (1 worker)',
      category: 'settings',
      aliases: ['low memory mode', 'sequential worker', 'ram saver'],
      keywords: ['memory', 'worker', 'concurrency', 'processing'],
      isNetworkDependent: false,
      execute(_ctx, handlers) {
        const next = handlers.toggleLowMemoryMode();
        return {
          ok: true,
          message: `Low-Memory Mode ${next ? 'enabled (1 worker)' : 'disabled'}`,
        };
      },
    },
    {
      id: 'settings.clear-temp-assets',
      title: 'Processing: Clear Inactive Temporary Assets',
      description: 'Purge unreferenced OPFS/IndexedDB temporary processing blobs',
      category: 'settings',
      aliases: ['clean cache', 'clear opfs blobs'],
      keywords: ['cleanup', 'opfs', 'storage', 'assets'],
      isNetworkDependent: false,
      async execute(_ctx, handlers) {
        const cleared = await handlers.clearTemporaryAssets();
        return { ok: true, message: `Cleared ${cleared} inactive temporary asset(s)` };
      },
    },
    {
      id: 'settings.clear-recents',
      title: 'Privacy: Clear Recent Activity History',
      description: 'Remove local recently-used tools and command history from this browser',
      category: 'settings',
      aliases: ['clear history', 'wipe recent tools'],
      keywords: ['privacy', 'history', 'recent', 'clear'],
      requiresConfirmation: true,
      confirmationPrompt: 'Clear local recently-used tool and command history?',
      isNetworkDependent: false,
      execute(_ctx, handlers) {
        handlers.clearRecentHistory();
        return { ok: true, message: 'Cleared recent local history' };
      },
    },

    // N1 Lens, Smart Clipboard & Background Activity (Phase 07)
    {
      id: 'lens.open',
      title: 'Open N1 Lens (File Inspector)',
      description: 'Inspect file signatures, image EXIF, PDF info, archives, .AAE sidecars, and SHA-256 checksums locally',
      category: 'pillar',
      aliases: ['inspect file', 'file inspector', 'check hash', 'sha256', 'magic bytes', 'lens'],
      keywords: ['inspect', 'lens', 'exif', 'checksum', 'signature', 'aae'],
      href: '/inspect',
      isNetworkDependent: false,
      execute(_ctx, handlers) {
        handlers.navigate('/inspect');
        return { ok: true, navigatedTo: '/inspect' };
      },
    },
    {
      id: 'clipboard.open',
      title: 'Open N1 Clipboard Shelf',
      description: 'View session-scoped pasted text, JSON, images, and shared asset references',
      category: 'workspace',
      aliases: ['clipboard shelf', 'paste shelf', 'copied items'],
      keywords: ['clipboard', 'shelf', 'handoff', 'paste'],
      isNetworkDependent: false,
      execute(_ctx, handlers) {
        handlers.openClipboard();
        return { ok: true, message: 'Opened N1 Clipboard' };
      },
    },
    {
      id: 'clipboard.paste',
      title: 'Paste System Clipboard into N1 Shelf',
      description: 'Explicitly import current clipboard text or PNG image into N1 Clipboard',
      category: 'workspace',
      aliases: ['paste into n1 clipboard', 'import clipboard'],
      keywords: ['clipboard', 'paste', 'import'],
      isNetworkDependent: false,
      async execute(_ctx, handlers) {
        return await handlers.pasteToClipboard();
      },
    },
    {
      id: 'clipboard.clear',
      title: 'Clipboard: Clear All Session Items',
      description: 'Remove all items from N1 Clipboard and release retained asset references',
      category: 'settings',
      aliases: ['wipe clipboard', 'empty clipboard shelf'],
      keywords: ['clipboard', 'clear', 'privacy'],
      requiresConfirmation: true,
      confirmationPrompt: 'Clear all N1 Clipboard session items (including pinned items)?',
      isNetworkDependent: false,
      execute(_ctx, handlers) {
        const count = handlers.clearClipboard();
        return { ok: true, message: `Cleared ${count} clipboard item(s)` };
      },
    },
    {
      id: 'activity.open',
      title: 'Open N1 Activity (Background Task Manager)',
      description: 'Monitor running, queued, completed, and failed local worker jobs',
      category: 'workspace',
      aliases: ['task manager', 'background jobs', 'activity console', 'running tasks'],
      keywords: ['activity', 'tasks', 'jobs', 'worker', 'progress'],
      isNetworkDependent: false,
      execute(_ctx, handlers) {
        handlers.openActivity('all');
        return { ok: true, message: 'Opened N1 Activity' };
      },
    },
    {
      id: 'activity.running',
      title: 'Activity: Show Running Tasks',
      description: 'Filter Background Task Manager to active and paused operations',
      category: 'workspace',
      aliases: ['running jobs', 'active tasks'],
      keywords: ['running', 'active', 'tasks'],
      isNetworkDependent: false,
      execute(_ctx, handlers) {
        handlers.openActivity('running');
        return { ok: true, message: 'Showing running tasks' };
      },
    },
    {
      id: 'activity.failed',
      title: 'Activity: Show Failed Tasks',
      description: 'Inspect failed or interrupted jobs and trigger eligible retries',
      category: 'workspace',
      aliases: ['failed jobs', 'errors', 'retry jobs'],
      keywords: ['failed', 'error', 'retry'],
      isNetworkDependent: false,
      execute(_ctx, handlers) {
        handlers.openActivity('failed');
        return { ok: true, message: 'Showing failed tasks' };
      },
    },
    {
      id: 'activity.cancel-all',
      title: 'Activity: Cancel All Active Jobs',
      description: 'Abort all queued and running processing jobs safely',
      category: 'settings',
      aliases: ['stop all jobs', 'abort tasks'],
      keywords: ['cancel', 'abort', 'stop', 'tasks'],
      requiresConfirmation: true,
      confirmationPrompt: 'Cancel all active and queued background processing jobs?',
      isNetworkDependent: false,
      execute(_ctx, handlers) {
        const cancelled = handlers.cancelAllActiveJobs();
        return { ok: true, message: `Requested cancellation for ${cancelled} active/queued job(s)` };
      },
    },

    // Informational / Design System / Docs
    {
      id: 'studio.image.open',
      title: 'Open N1 Image Studio',
      description: 'Non-destructive image editor, batch compressor, redaction, watermark, duplicates, palette & collage',
      category: 'navigation',
      aliases: ['image studio', 'photo editor', 'edit image'],
      keywords: ['image', 'studio', 'photo', 'edit', 'batch', 'heic'],
      href: '/studio/image',
      isNetworkDependent: false,
      execute(_ctx, handlers) {
        handlers.navigate('/studio/image');
        return { ok: true, navigatedTo: '/studio/image' };
      },
    },
    ...(
      [
        { id: 'studio.image.crop', mode: 'crop', title: 'Image Studio: Crop & Rotate Image', aliases: ['crop image', 'rotate photo', 'straighten'] },
        { id: 'studio.image.resize', mode: 'resize', title: 'Image Studio: Resize Images', aliases: ['resize photo', 'scale pixels', 'downscale'] },
        { id: 'studio.image.compress', mode: 'compress', title: 'Image Studio: Compress Images (Target KB)', aliases: ['compress image', 'shrink jpg', 'reduce photo size'] },
        { id: 'studio.image.watermark', mode: 'watermark', title: 'Image Studio: Watermark Images', aliases: ['add watermark', 'logo stamp'] },
        { id: 'studio.image.privacy', mode: 'privacy', title: 'Image Studio: Remove Metadata & Redact Image', aliases: ['redact image', 'strip exif', 'remove gps', 'blur face'] },
        { id: 'studio.image.duplicates', mode: 'analyze', title: 'Image Studio: Find Duplicate Images & Extract Palette', aliases: ['duplicate images', 'similar photos', 'color palette', 'eyedropper'] },
        { id: 'studio.image.collage', mode: 'collage', title: 'Image Studio: Build Photo Collage', aliases: ['build collage', 'photo grid'] },
      ] as const
    ).map(item => ({
      id: item.id,
      title: item.title,
      description: `Open N1 Image Studio directly in ${item.mode} mode`,
      category: 'navigation' as const,
      aliases: [...item.aliases],
      keywords: ['image', 'studio', item.mode],
      href: `/studio/image?mode=${item.mode}`,
      isNetworkDependent: false,
      execute(_ctx: unknown, handlers: { navigate: (href: string) => void }) {
        const href = `/studio/image?mode=${item.mode}`;
        handlers.navigate(href);
        return { ok: true, navigatedTo: href };
      },
    })),
    {
      id: 'studio.pdf.open',
      title: 'Open N1 PDF Studio',
      description: 'Merge, split, reorder, rotate, image/PDF convert, extract text, optimize, annotate & scrub metadata',
      category: 'navigation',
      aliases: ['pdf studio', 'pdf editor', 'merge pdf', 'split pdf', 'sign pdf', 'compress pdf'],
      keywords: ['pdf', 'studio', 'merge', 'split', 'rotate', 'annotate', 'sign'],
      href: '/studio/pdf',
      isNetworkDependent: false,
      execute(_ctx, handlers) {
        handlers.navigate('/studio/pdf');
        return { ok: true, navigatedTo: '/studio/pdf' };
      },
    },
    ...(
      [
        { id: 'studio.pdf.organize', mode: 'organize', title: 'PDF Studio: Merge, Split & Reorder Pages', aliases: ['merge pdf', 'split pdf', 'reorder pdf pages', 'rotate pdf'] },
        { id: 'studio.pdf.images-to-pdf', mode: 'images-to-pdf', title: 'PDF Studio: Convert Images to PDF', aliases: ['images to pdf studio', 'photos to pdf'] },
        { id: 'studio.pdf.pdf-to-images', mode: 'pdf-to-images', title: 'PDF Studio: Convert PDF Pages to Images', aliases: ['pdf to png', 'pdf to jpg', 'render pdf'] },
        { id: 'studio.pdf.extract-text', mode: 'extract-text', title: 'PDF Studio: Extract Embedded PDF Text', aliases: ['extract pdf text', 'pdf to txt'] },
        { id: 'studio.pdf.compress', mode: 'compress', title: 'PDF Studio: Compress & Optimize PDF', aliases: ['compress pdf', 'shrink pdf', 'optimize pdf'] },
        { id: 'studio.pdf.annotate', mode: 'annotate', title: 'PDF Studio: Annotate, Watermark & Visually Sign PDF', aliases: ['annotate pdf', 'sign pdf', 'watermark pdf'] },
        { id: 'studio.pdf.metadata', mode: 'metadata', title: 'PDF Studio: Inspect & Strip PDF Metadata', aliases: ['pdf metadata', 'strip pdf author', 'pdf security scan'] },
      ] as const
    ).map(item => ({
      id: item.id,
      title: item.title,
      description: `Open N1 PDF Studio directly in ${item.mode} mode`,
      category: 'navigation' as const,
      aliases: [...item.aliases],
      keywords: ['pdf', 'studio', item.mode],
      href: `/studio/pdf?mode=${item.mode}`,
      isNetworkDependent: false,
      execute(_ctx: unknown, handlers: { navigate: (href: string) => void }) {
        const href = `/studio/pdf?mode=${item.mode}`;
        handlers.navigate(href);
        return { ok: true, navigatedTo: href };
      },
    })),
    {
      id: 'studio.dev.open',
      title: 'Open N1 Developer Studio',
      description: 'Data transforms (JSON/YAML/TOML/XML/CSV/TS), isolated code sandbox, API client, SQLite WASM, diff & diagrams',
      category: 'navigation',
      aliases: ['developer studio', 'dev studio', 'json yaml studio', 'sqlite playground', 'api studio'],
      keywords: ['developer', 'studio', 'json', 'yaml', 'toml', 'sql', 'sandbox', 'api', 'mermaid'],
      href: '/studio/developer',
      isNetworkDependent: false,
      execute(_ctx, handlers) {
        handlers.navigate('/studio/developer');
        return { ok: true, navigatedTo: '/studio/developer' };
      },
    },
    ...(
      [
        { id: 'studio.dev.data', mode: 'data', title: 'Developer Studio: Data Transforms & JSON/CSV/YAML/XML/TOML', aliases: ['json yaml', 'csv inspector', 'xml formatter', 'toml converter', 'json to typescript'], net: false },
        { id: 'studio.dev.playground', mode: 'playground', title: 'Developer Studio: Isolated HTML/CSS/JS Sandbox', aliases: ['code playground', 'js sandbox', 'html preview'], net: false },
        { id: 'studio.dev.api', mode: 'api', title: 'Developer Studio: Browser API Request Client (Network)', aliases: ['http client', 'curl test', 'api request', 'rest client'], net: true },
        { id: 'studio.dev.sqlite', mode: 'sqlite', title: 'Developer Studio: Local SQLite WASM Studio', aliases: ['sqlite studio', 'sql playground', 'open sqlite db'], net: false },
        { id: 'studio.dev.utilities', mode: 'utilities', title: 'Developer Studio: JWT, Regex, Cron, .env Diff & Logs', aliases: ['env diff', 'log analyzer', 'jwt inspector', 'password generator'], net: false },
        { id: 'studio.dev.visualize', mode: 'visualize', title: 'Developer Studio: Mermaid Diagrams, Gradients, Colors & Git Ref', aliases: ['mermaid diagram', 'css gradient builder', 'git cheat sheet'], net: false },
      ] as const
    ).map(item => ({
      id: item.id,
      title: item.title,
      description: `Open N1 Developer Studio directly in ${item.mode} module`,
      category: 'navigation' as const,
      aliases: [...item.aliases],
      keywords: ['developer', 'studio', item.mode],
      href: `/studio/developer?mode=${item.mode}`,
      isNetworkDependent: item.net,
      execute(_ctx: unknown, handlers: { navigate: (href: string) => void }) {
        const href = `/studio/developer?mode=${item.mode}`;
        handlers.navigate(href);
        return { ok: true, navigatedTo: href };
      },
    })),
    {
      id: 'studio.file.open',
      title: 'Open N1 File Studio',
      description: 'Batch rename copies, safe ZIP archives, folder stats, SHA-256 duplicates, manifests & AES-GCM encryption',
      category: 'navigation',
      aliases: ['file studio', 'batch rename', 'zip manager', 'encrypt file', 'duplicate finder'],
      keywords: ['file', 'studio', 'rename', 'zip', 'hash', 'duplicate', 'encrypt', 'aes'],
      href: '/studio/file',
      isNetworkDependent: false,
      execute(_ctx, handlers) {
        handlers.navigate('/studio/file');
        return { ok: true, navigatedTo: '/studio/file' };
      },
    },
    ...(
      [
        { id: 'studio.file.rename', mode: 'rename', title: 'File Studio: Batch Rename Copies', aliases: ['rename files', 'bulk rename', 'prefix suffix files'] },
        { id: 'studio.file.archive', mode: 'archive', title: 'File Studio: Safe ZIP Archive Manager', aliases: ['create zip', 'inspect zip', 'extract zip'] },
        { id: 'studio.file.duplicates', mode: 'duplicates', title: 'File Studio: Exact Duplicate File Finder', aliases: ['find duplicates', 'sha256 duplicate files'] },
        { id: 'studio.file.integrity', mode: 'integrity', title: 'File Studio: SHA Checksums & Binary Compare', aliases: ['verify checksum', 'compare files', 'sha256sums'] },
        { id: 'studio.file.crypto', mode: 'crypto', title: 'File Studio: AES-GCM File Encryption', aliases: ['encrypt file', 'decrypt file', 'password encrypt'] },
      ] as const
    ).map(item => ({
      id: item.id,
      title: item.title,
      description: `Open N1 File Studio directly in ${item.mode} mode`,
      category: 'navigation' as const,
      aliases: [...item.aliases],
      keywords: ['file', 'studio', item.mode],
      href: `/studio/file?mode=${item.mode}`,
      isNetworkDependent: false,
      execute(_ctx: unknown, handlers: { navigate: (href: string) => void }) {
        const href = `/studio/file?mode=${item.mode}`;
        handlers.navigate(href);
        return { ok: true, navigatedTo: href };
      },
    })),
    {
      id: 'studio.ocr.open',
      title: 'Open N1 Local OCR Studio',
      description: 'Extract English, Hindi & Telugu text locally from images and scanned PDFs',
      category: 'navigation',
      aliases: ['ocr studio', 'text recognition', 'scanned pdf ocr', 'hindi ocr', 'telugu ocr'],
      keywords: ['ocr', 'tesseract', 'scanned', 'pdf', 'english', 'hindi', 'telugu'],
      href: '/studio/ocr',
      isNetworkDependent: false,
      execute(_ctx, handlers) {
        handlers.navigate('/studio/ocr');
        return { ok: true, navigatedTo: '/studio/ocr' };
      },
    },
    {
      id: 'studio.media.open',
      title: 'Open N1 Audio & Video Studio',
      description: 'Trim, normalize, transcode MP3/WAV/MP4/WebM/GIF, capture frames, record & edit SRT/VTT subtitles',
      category: 'navigation',
      aliases: ['media studio', 'audio converter', 'video compressor', 'video to gif', 'subtitles srt vtt'],
      keywords: ['audio', 'video', 'mp3', 'wav', 'mp4', 'webm', 'gif', 'trim', 'subtitles'],
      href: '/studio/media',
      isNetworkDependent: false,
      execute(_ctx, handlers) {
        handlers.navigate('/studio/media');
        return { ok: true, navigatedTo: '/studio/media' };
      },
    },
    {
      id: 'flow.open',
      title: 'Open N1 Flow Visual Workflow Engine',
      description: 'Chain Image, PDF, Developer, File, OCR, and Media operations into local DAG workflows',
      category: 'navigation',
      aliases: ['n1 flow', 'workflow builder', 'automation dag', 'visual pipeline'],
      keywords: ['flow', 'workflow', 'automation', 'dag', 'pipeline', 'nodes'],
      href: '/flow',
      isNetworkDependent: false,
      execute(_ctx, handlers) {
        handlers.navigate('/flow');
        return { ok: true, navigatedTo: '/flow' };
      },
    },
    {
      id: 'flow.library.open',
      title: 'Browse Saved Workflows & Templates',
      description: 'Open N1 Flow Workflow Library with collections, tags, favorites, and quick run',
      category: 'navigation',
      aliases: ['saved workflows', 'workflow library', 'templates'],
      keywords: ['flow', 'library', 'saved', 'templates', 'workflows'],
      href: '/flow?tab=saved',
      isNetworkDependent: false,
      execute(_ctx, handlers) {
        handlers.navigate('/flow?tab=saved');
        return { ok: true, navigatedTo: '/flow?tab=saved' };
      },
    },
    {
      id: 'flow.presets.open',
      title: 'Manage Operation Presets',
      description: 'Configure and apply saved Image, PDF, File, OCR, and Media presets',
      category: 'navigation',
      aliases: ['operation presets', 'flow presets', 'image preset', 'pdf preset'],
      keywords: ['presets', 'flow', 'image', 'pdf', 'ocr', 'file', 'media'],
      href: '/flow?tab=presets',
      isNetworkDependent: false,
      execute(_ctx, handlers) {
        handlers.navigate('/flow?tab=presets');
        return { ok: true, navigatedTo: '/flow?tab=presets' };
      },
    },
    {
      id: 'flow.template.apple-photo',
      title: 'Template: Apple Photo Optimizer',
      description: 'Load Apple Photo HEIC/JPG WebP conversion + optimization workflow into N1 Flow',
      category: 'navigation',
      aliases: ['apple photo optimizer', 'heic preset'],
      keywords: ['template', 'apple', 'heic', 'webp', 'image', 'flow'],
      href: '/flow?template=tpl-apple-photo-optimizer',
      isNetworkDependent: false,
      execute(_ctx, handlers) {
        handlers.navigate('/flow?template=tpl-apple-photo-optimizer');
        return { ok: true, navigatedTo: '/flow?template=tpl-apple-photo-optimizer' };
      },
    },
    {
      id: 'flow.template.images-to-pdf',
      title: 'Template: Images to PDF',
      description: 'Load Images to PDF assembly workflow into N1 Flow',
      category: 'navigation',
      aliases: ['images to pdf workflow', 'pdf template'],
      keywords: ['template', 'images', 'pdf', 'flow'],
      href: '/flow?template=tpl-images-to-pdf',
      isNetworkDependent: false,
      execute(_ctx, handlers) {
        handlers.navigate('/flow?template=tpl-images-to-pdf');
        return { ok: true, navigatedTo: '/flow?template=tpl-images-to-pdf' };
      },
    },
    {
      id: 'pair.open',
      title: 'Open N1 QR Device Pairing',
      description: 'Pair two devices via short-lived QR code & WebRTC P2P transfer with Drop fallback',
      category: 'navigation',
      aliases: ['qr pairing', 'pair device', 'webrtc transfer', 'scan qr'],
      keywords: ['pair', 'qr', 'device', 'webrtc', 'transfer'],
      href: '/pair',
      isNetworkDependent: true,
      execute(_ctx, handlers) {
        handlers.navigate('/pair');
        return { ok: true, navigatedTo: '/pair' };
      },
    },
    {
      id: 'nav.design-system',
      title: 'Design System & Processing Diagnostics',
      description: 'Inspect tokens, 3D quality settings, and live N1ProcessingEngine telemetry',
      category: 'navigation',
      aliases: ['diagnostics', 'design tokens', '3d settings', 'worker telemetry'],
      keywords: ['design', 'ui', 'diagnostics', 'processing'],
      href: '/design-system',
      isNetworkDependent: false,
      execute(_ctx, handlers) {
        handlers.navigate('/design-system');
        return { ok: true, navigatedTo: '/design-system' };
      },
    },
    {
      id: 'nav.privacy',
      title: 'Privacy Center & Offline Controls',
      description: 'Inspect local storage usage, manage offline PWA packs, and configure session recovery',
      category: 'navigation',
      aliases: ['privacy center', 'privacy policy', 'offline packs', 'clear local storage'],
      keywords: ['privacy', 'policy', 'anonymous', 'pwa', 'offline', 'storage', 'recovery'],
      href: '/privacy',
      isNetworkDependent: false,
      execute(_ctx, handlers) {
        handlers.navigate('/privacy');
        return { ok: true, navigatedTo: '/privacy' };
      },
    },
    {
      id: 'nav.help',
      title: 'Help & Guide',
      description: 'Guides for Drops, Study Board, Quably Duel, Workspace & Tools',
      category: 'navigation',
      aliases: ['documentation', 'faq', 'how to use'],
      keywords: ['help', 'docs', 'guide'],
      href: '/help',
      isNetworkDependent: false,
      execute(_ctx, handlers) {
        handlers.navigate('/help');
        return { ok: true, navigatedTo: '/help' };
      },
    },

    // Authorization-Aware Admin Navigation
    {
      id: 'admin.login',
      title: 'Admin Login',
      description: 'Authenticate as platform administrator via session-scoped credentials',
      category: 'admin',
      aliases: ['moderator login', 'admin auth'],
      keywords: ['admin', 'login', 'moderation'],
      href: '/admin/login',
      isNetworkDependent: true,
      execute(_ctx, handlers) {
        handlers.navigate('/admin/login');
        return { ok: true, navigatedTo: '/admin/login' };
      },
    },
    {
      id: 'admin.console',
      title: 'Admin Moderation Console',
      description: 'Inspect drops, abuse reports, IP-hash blocklist, and operational metrics',
      category: 'admin',
      aliases: ['moderation console', 'admin panel', 'metrics'],
      keywords: ['admin', 'moderation', 'reports'],
      href: '/admin',
      isNetworkDependent: true,
      requiresAdminAuth: true,
      getAvailability(ctx: CommandContext) {
        return ctx.hasAdminSession
          ? { status: 'available' }
          : {
              status: 'disabled',
              reason: 'Authorization required: sign in first via Admin Login (/admin/login)',
            };
      },
      execute(_ctx, handlers) {
        handlers.navigate('/admin');
        return { ok: true, navigatedTo: '/admin' };
      },
    },
  ];
}

/**
 * Extensible centralized command registry consumed by the Global Command Center.
 * Built-in tool entries derive automatically from Phase 05's TOOL_REGISTRY,
 * while future studios (Phase 07+) can register additional contextual commands.
 */
export class N1CommandRegistry {
  private readonly extraCommands: CommandDefinition[] = [];
  private readonly builtinCommands: readonly CommandDefinition[];

  constructor() {
    this.builtinCommands = [...buildBuiltinCommands(), ...buildToolCommands()];
  }

  register(command: CommandDefinition): () => void {
    const existingIdx = this.extraCommands.findIndex(c => c.id === command.id);
    if (existingIdx >= 0) {
      this.extraCommands[existingIdx] = command;
    } else {
      this.extraCommands.push(command);
    }
    return () => {
      const idx = this.extraCommands.findIndex(c => c.id === command.id);
      if (idx >= 0) this.extraCommands.splice(idx, 1);
    };
  }

  getAll(): readonly CommandDefinition[] {
    return this.extraCommands.length > 0
      ? [...this.builtinCommands, ...this.extraCommands]
      : this.builtinCommands;
  }

  getById(id: string): CommandDefinition | undefined {
    return this.getAll().find(c => c.id === id);
  }
}

export const commandRegistry = new N1CommandRegistry();
