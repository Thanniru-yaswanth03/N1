import type { PlaygroundConsoleEntry } from './types';

export const PLAYGROUND_SANDBOX_ATTRS = 'allow-scripts';

export interface PlaygroundDraft {
  html: string;
  css: string;
  js: string;
}

export interface ValidatedPlaygroundMessage {
  channel: 'n1-dev-playground';
  runId: string;
  type: 'ready' | 'console' | 'error' | 'done';
  level?: 'log' | 'info' | 'warn' | 'error';
  message?: string;
}

const VALID_LEVELS = new Set(['log', 'info', 'warn', 'error']);

function escapeCloseScript(code: string): string {
  return code.replace(/<\/script/gi, '<\\/script');
}

function escapeCloseStyle(css: string): string {
  return css.replace(/<\/style/gi, '<\\/style');
}

/**
 * Generates an opaque-origin sandboxed srcdoc HTML document.
 * Combined with `<iframe sandbox="allow-scripts">` (NO allow-same-origin, NO allow-top-navigation,
 * NO allow-popups, NO allow-forms, NO allow-downloads), user JavaScript runs on a unique `null`
 * origin and CSP blocks all outbound fetch/XHR/WebSocket/navigation vectors.
 */
export function buildPlaygroundSandboxSrcdoc(draft: PlaygroundDraft, runId: string): string {
  const safeRunId = JSON.stringify(runId);
  const safeCss = escapeCloseStyle(draft.css);
  const safeJs = escapeCloseScript(draft.js);

  const csp =
    "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src 'none'; connect-src 'none'; base-uri 'none'; form-action 'none';";

  const bridgeScript = `
(function () {
  var RUN_ID = ${safeRunId};
  var emit = function (type, level, message) {
    try {
      window.parent.postMessage({
        channel: 'n1-dev-playground',
        runId: RUN_ID,
        type: type,
        level: level || 'log',
        message: typeof message === 'string' ? message.slice(0, 8000) : String(message)
      }, '*');
    } catch (_e) {}
  };
  var formatArg = function (arg) {
    if (arg === undefined) return 'undefined';
    if (arg === null) return 'null';
    if (typeof arg === 'string') return arg;
    if (typeof arg === 'number' || typeof arg === 'boolean') return String(arg);
    if (arg instanceof Error) return (arg.name || 'Error') + ': ' + (arg.message || '');
    try {
      return JSON.stringify(arg, null, 2);
    } catch (_e) {
      return Object.prototype.toString.call(arg);
    }
  };
  ['log', 'info', 'warn', 'error'].forEach(function (lvl) {
    var orig = console[lvl];
    console[lvl] = function () {
      var parts = [];
      for (var i = 0; i < arguments.length; i++) {
        parts.push(formatArg(arguments[i]));
      }
      emit('console', lvl, parts.join(' '));
      if (typeof orig === 'function') {
        try { orig.apply(console, arguments); } catch (_e) {}
      }
    };
  });
  window.addEventListener('error', function (ev) {
    var msg = (ev && ev.message ? ev.message : 'Runtime error') +
      (ev && ev.lineno ? ' (line ' + ev.lineno + ')' : '');
    emit('error', 'error', msg);
  });
  window.addEventListener('unhandledrejection', function (ev) {
    var reason = ev && ev.reason ? formatArg(ev.reason) : 'Unhandled promise rejection';
    emit('error', 'error', reason);
  });
  emit('ready', 'info', 'Isolated opaque-origin sandbox ready.');
})();
`;

  const userRunner = `
(function () {
  try {
${safeJs}
    window.parent.postMessage({
      channel: 'n1-dev-playground',
      runId: ${safeRunId},
      type: 'done',
      level: 'info',
      message: 'Script execution finished.'
    }, '*');
  } catch (err) {
    var msg = err && err.message ? (err.name + ': ' + err.message) : String(err);
    window.parent.postMessage({
      channel: 'n1-dev-playground',
      runId: ${safeRunId},
      type: 'error',
      level: 'error',
      message: msg
    }, '*');
  }
})();
`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta http-equiv="Content-Security-Policy" content="${csp}" />
<style>${safeCss}</style>
<script>${bridgeScript}${'</' + 'script>'}
</head>
<body>
${draft.html}
<script>${userRunner}${'</' + 'script>'}
</body>
</html>`;
}

/**
 * Validates incoming postMessage events from the sandboxed iframe strictly.
 * Rejects messages unless `origin === 'null'` (opaque sandbox origin), matching `runId`,
 * valid channel tag, and expected schema fields.
 */
export function validatePlaygroundMessageEvent(
  event: Pick<MessageEvent, 'origin' | 'data'>,
  expectedRunId: string
): ValidatedPlaygroundMessage | null {
  if (!expectedRunId) return null;
  if (event.origin !== 'null') return null;
  const raw = event.data as Record<string, unknown> | null | undefined;
  if (!raw || typeof raw !== 'object') return null;
  if (raw.channel !== 'n1-dev-playground') return null;
  if (raw.runId !== expectedRunId) return null;
  if (
    raw.type !== 'ready' &&
    raw.type !== 'console' &&
    raw.type !== 'error' &&
    raw.type !== 'done'
  ) {
    return null;
  }
  const level =
    typeof raw.level === 'string' && VALID_LEVELS.has(raw.level)
      ? (raw.level as PlaygroundConsoleEntry['level'])
      : 'log';
  const message = typeof raw.message === 'string' ? raw.message.slice(0, 8000) : '';
  return {
    channel: 'n1-dev-playground',
    runId: expectedRunId,
    type: raw.type,
    level,
    message,
  };
}

export function buildDownloadablePlaygroundHtml(draft: PlaygroundDraft): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>N1 Playground Export</title>
  <style>
${escapeCloseStyle(draft.css)}
  </style>
</head>
<body>
${draft.html}
  <script>
${escapeCloseScript(draft.js)}
  </script>
</body>
</html>`;
}
