import type { OperationAdapter } from '../../types/tool';
import { processingEngine } from '../processing/engine';
import { convertStructuredData, validateAndFormatXml } from './data-engine';
import { runHeavyJsonDiffInBlobWorker } from './data-worker';
import type { StructuredDataFormat } from './types';
import { analyzeLogs, computeLineDiff } from './utilities-engine';
import { renderSanitizedMermaidDiagram } from './visualization-engine';

export const DEV_STUDIO_OPERATION_CATALOG = [
  { id: 'studio.dev.data-transform', title: 'Transform & Validate Structured Data (JSON / YAML / TOML / CSV / XML)', resourceClass: 'cpu-intensive' },
  { id: 'studio.dev.diff-compare', title: 'Compare Text & Structured Payloads', resourceClass: 'cpu-intensive' },
  { id: 'studio.dev.sqlite-query', title: 'Execute Isolated SQLite WASM Query', resourceClass: 'cpu-intensive' },
  { id: 'studio.dev.log-analyze', title: 'Parse & Group Structured Logs', resourceClass: 'cpu-intensive' },
  { id: 'studio.dev.mermaid-render', title: 'Render & Sanitize Mermaid Diagram', resourceClass: 'lightweight' },
] as const;

let devAdaptersRegistered = false;

export const studioDevDataTransformAdapter: OperationAdapter<
  { from: StructuredDataFormat; to: StructuredDataFormat; protectCsvFormulaInjection?: boolean; selectedCsvColumns?: string[] },
  { text: string },
  { output: string }
> = {
  operation: {
    id: 'studio.dev.data-transform',
    toolSlug: 'json-formatter',
    version: '2.0.0',
    title: 'Transform Structured Data',
    resourceClass: 'cpu-intensive',
    cancellable: true,
    supportsBatch: false,
    supportsRetry: true,
    supportsDetach: true,
  },
  async run(input, config, ctx) {
    if (ctx.signal.aborted) throw new Error('Operation cancelled');
    ctx.onProgress(20, 'validating-input');
    if (config.from === 'json' && config.to === 'json' && input.text.length > 180_000) {
      const handle = runHeavyJsonDiffInBlobWorker({ mode: 'json-format', primary: input.text });
      ctx.signal.addEventListener('abort', handle.cancel, { once: true });
      const formatted = String(await handle.promise);
      ctx.onProgress(100, 'completed');
      return { output: formatted };
    }
    if (config.from === 'xml' && config.to === 'xml') {
      const handle = runHeavyJsonDiffInBlobWorker({ mode: 'xml-format', primary: input.text });
      ctx.signal.addEventListener('abort', handle.cancel, { once: true });
      const res = (await handle.promise) as ReturnType<typeof validateAndFormatXml>;
      ctx.onProgress(100, 'completed');
      return { output: res.formatted };
    }
    const output = convertStructuredData(input.text, config.from, config.to, {
      protectCsvFormulaInjection: config.protectCsvFormulaInjection ?? true,
      selectedCsvColumns: config.selectedCsvColumns,
    });
    ctx.onProgress(100, 'completed');
    return { output };
  },
};

export const studioDevDiffAdapter: OperationAdapter<
  Record<string, never>,
  { left: string; right: string },
  ReturnType<typeof computeLineDiff>
> = {
  operation: {
    id: 'studio.dev.diff-compare',
    toolSlug: 'text-diff',
    version: '2.0.0',
    title: 'Compute Text / Code Diff',
    resourceClass: 'cpu-intensive',
    cancellable: true,
    supportsBatch: false,
    supportsRetry: true,
    supportsDetach: true,
  },
  async run(input, _config, ctx) {
    ctx.onProgress(25, 'diffing');
    const result = computeLineDiff(input.left, input.right);
    ctx.onProgress(100, 'completed');
    return result;
  },
};

export const studioDevLogAnalyzeAdapter: OperationAdapter<
  Record<string, never>,
  { logs: string },
  ReturnType<typeof analyzeLogs>
> = {
  operation: {
    id: 'studio.dev.log-analyze',
    toolSlug: 'json-formatter',
    version: '2.0.0',
    title: 'Analyze Structured Logs',
    resourceClass: 'cpu-intensive',
    cancellable: true,
    supportsBatch: false,
    supportsRetry: true,
    supportsDetach: true,
  },
  async run(input, _config, ctx) {
    ctx.onProgress(35, 'parsing-logs');
    const result = analyzeLogs(input.logs);
    ctx.onProgress(100, 'completed');
    return result;
  },
};

export const studioDevMermaidAdapter: OperationAdapter<
  { theme: 'dark' | 'light' },
  { source: string },
  { svg: string }
> = {
  operation: {
    id: 'studio.dev.mermaid-render',
    toolSlug: 'markdown-formatter',
    version: '2.0.0',
    title: 'Render Sanitized Mermaid Diagram',
    resourceClass: 'lightweight',
    cancellable: false,
    supportsBatch: false,
    supportsRetry: true,
    supportsDetach: false,
  },
  async run(input, config, ctx) {
    ctx.onProgress(40, 'rendering-svg');
    const res = await renderSanitizedMermaidDiagram(input.source, config.theme);
    ctx.onProgress(100, 'completed');
    return res;
  },
};

export function registerDeveloperStudioOperations(): void {
  if (devAdaptersRegistered) return;
  processingEngine.registerAdapter(studioDevDataTransformAdapter);
  processingEngine.registerAdapter(studioDevDiffAdapter);
  processingEngine.registerAdapter(studioDevLogAnalyzeAdapter);
  processingEngine.registerAdapter(studioDevMermaidAdapter);
  devAdaptersRegistered = true;
}
