'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Button } from '../ui/Button';
import { sharedAssetStore } from '../../lib/processing/asset-store';
import { BUILTIN_WORKFLOW_TEMPLATES } from '../../lib/flow/starter-graphs';
import type { FlowExecutionReport, FlowGraphDefinition, FlowNodeRunState } from '../../lib/flow/types';
import { formatBytes } from '../../lib/utils';

const DEMO_OWNER_ID = 'portal-sample-flow-demo';
const SAMPLE_IMAGE_URL = '/samples/n1-sample-photo.jpg';

interface OutputPreviewState {
  zipBlob: Blob;
  zipName: string;
  imageBlob: Blob | null;
  imageName: string;
  imageUrl: string | null;
  imageWidth?: number;
  imageHeight?: number;
  elapsedMs: number;
}

function triggerLocalDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function readImageDimensions(blob: Blob): Promise<{ width: number; height: number } | null> {
  return new Promise(resolve => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      const dims = { width: img.naturalWidth, height: img.naturalHeight };
      URL.revokeObjectURL(url);
      resolve(dims);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(null);
    };
    img.src = url;
  });
}

export function SampleWorkflowDemo() {
  const template =
    BUILTIN_WORKFLOW_TEMPLATES.find(t => t.id === 'tpl-apple-photo-optimizer') ??
    BUILTIN_WORKFLOW_TEMPLATES[0]!;

  // Visitor-adjustable node parameters (real Flow config)
  const [outputFormat, setOutputFormat] = useState<'jpeg' | 'webp' | 'png'>('jpeg');
  const [maxDimension, setMaxDimension] = useState<number>(1200);
  const [quality, setQuality] = useState<number>(0.84);
  const [stripMetadata, setStripMetadata] = useState<boolean>(true);

  // Input source (defaults cleanly to bundled local sample image, or user's own file)
  const [customFile, setCustomFile] = useState<File | null>(null);
  const [inputMeta, setInputMeta] = useState<{
    name: string;
    sizeBytes: number;
    width: number;
    height: number;
    previewUrl: string;
  }>({
    name: 'n1-sample-photo.jpg',
    sizeBytes: 127410,
    width: 1920,
    height: 1280,
    previewUrl: SAMPLE_IMAGE_URL,
  });

  // Live Flow execution state
  const [isRunning, setIsRunning] = useState(false);
  const [progressPct, setProgressPct] = useState(0);
  const [progressMsg, setProgressMsg] = useState('Ready — runs 100% inside your browser.');
  const [nodeStates, setNodeStates] = useState<Record<string, FlowNodeRunState>>({});
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [output, setOutput] = useState<OutputPreviewState | null>(null);

  const filePickerRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const createdAssetsRef = useRef<string[]>([]);
  const customPreviewUrlRef = useRef<string | null>(null);
  const outputImageUrlRef = useRef<string | null>(null);

  const cleanupCreatedAssets = useCallback(() => {
    for (const id of createdAssetsRef.current) {
      void sharedAssetStore.release(id);
    }
    createdAssetsRef.current = [];
  }, []);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      cleanupCreatedAssets();
      if (customPreviewUrlRef.current) URL.revokeObjectURL(customPreviewUrlRef.current);
      if (outputImageUrlRef.current) URL.revokeObjectURL(outputImageUrlRef.current);
    };
  }, [cleanupCreatedAssets]);

  const handleSelectCustomFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const dims = await readImageDimensions(file);
    if (!dims) {
      setErrorMsg('Selected file could not be decoded as an image.');
      return;
    }

    if (customPreviewUrlRef.current) URL.revokeObjectURL(customPreviewUrlRef.current);
    const nextUrl = URL.createObjectURL(file);
    customPreviewUrlRef.current = nextUrl;

    setCustomFile(file);
    setErrorMsg(null);
    setOutput(null);
    setInputMeta({
      name: file.name,
      sizeBytes: file.size,
      width: dims.width,
      height: dims.height,
      previewUrl: nextUrl,
    });
  };

  const handleResetToBundledSample = () => {
    if (customPreviewUrlRef.current) {
      URL.revokeObjectURL(customPreviewUrlRef.current);
      customPreviewUrlRef.current = null;
    }
    setCustomFile(null);
    setOutput(null);
    setErrorMsg(null);
    setNodeStates({});
    setInputMeta({
      name: 'n1-sample-photo.jpg',
      sizeBytes: 127410,
      width: 1920,
      height: 1280,
      previewUrl: SAMPLE_IMAGE_URL,
    });
  };

  const handleRunWorkflow = async () => {
    if (isRunning) return;
    setErrorMsg(null);
    setIsRunning(true);
    setProgressPct(5);
    setProgressMsg('Loading local Flow runtime...');

    const previousOutputUrl = outputImageUrlRef.current;
    outputImageUrlRef.current = null;
    setOutput(null);
    if (previousOutputUrl) URL.revokeObjectURL(previousOutputUrl);

    cleanupCreatedAssets();
    const ac = new AbortController();
    abortRef.current = ac;
    const t0 = performance.now();

    try {
      let sourceFile = customFile;
      if (!sourceFile) {
        const resp = await fetch(SAMPLE_IMAGE_URL, { cache: 'force-cache', signal: ac.signal });
        if (!resp.ok) throw new Error('Unable to load bundled sample image.');
        const blob = await resp.blob();
        sourceFile = new File([blob], 'n1-sample-photo.jpg', { type: 'image/jpeg' });
        const dims = await readImageDimensions(blob);
        if (dims) {
          setInputMeta(prev => ({
            ...prev,
            sizeBytes: blob.size,
            width: dims.width,
            height: dims.height,
          }));
        }
      }

      const [{ ensureFlowOperationsRegistered, runFlowWorkflowDag }, assetRef] = await Promise.all([
        import('../../lib/flow/executor'),
        sharedAssetStore.acquireFromBlob({
          blob: sourceFile,
          filename: sourceFile.name,
          mimeType: sourceFile.type || 'image/jpeg',
          ownerId: DEMO_OWNER_ID,
          sessionId: DEMO_OWNER_ID,
          retention: 'temporary',
        }),
      ]);
      createdAssetsRef.current.push(assetRef.id);
      ensureFlowOperationsRegistered();

      // Build customized Apple Photo Optimizer DAG cleanly
      const graph: FlowGraphDefinition = {
        ...template.graph,
        nodes: template.graph.nodes.map(node => {
          if (node.id === 'n_img') {
            return {
              ...node,
              config: {
                ...node.config,
                outputFormat,
                maxWidth: maxDimension,
                maxHeight: maxDimension,
                resizeEnabled: true,
                stripMetadata,
                quality,
              },
            };
          }
          if (node.id === 'n_zip') {
            return {
              ...node,
              config: { archiveName: `n1-optimized-${outputFormat}.zip` },
            };
          }
          return node;
        }),
      };

      const stagedInput = {
        id: `demo_in_${Date.now()}`,
        name: sourceFile.name,
        mimeType: sourceFile.type || 'image/jpeg',
        size: sourceFile.size,
        assetRef,
        previewKind: 'image' as const,
      };

      const report: FlowExecutionReport = await runFlowWorkflowDag({
        runId: `demo_run_${Date.now()}`,
        graph,
        stagedInputFiles: [stagedInput],
        ownerId: DEMO_OWNER_ID,
        createdAssetIds: createdAssetsRef.current,
        signal: ac.signal,
        onProgress: (fraction, msg) => {
          setProgressPct(Math.max(8, Math.round(fraction * 100)));
          setProgressMsg(msg);
        },
        onStateChange: snap => {
          setNodeStates({ ...snap.nodeStates });
        },
      });

      const zipArtifact = report.finalOutputs[0];
      const imgArtifact =
        report.nodeStates['n_img']?.outputs.images?.[0] ??
        report.nodeStates['n_img']?.outputs.items?.[0];

      if (!zipArtifact?.assetRef) {
        throw new Error('Workflow completed without an output ZIP archive.');
      }

      const [zipBlob, imageBlob] = await Promise.all([
        sharedAssetStore.readBlob(zipArtifact.assetRef.id),
        imgArtifact?.assetRef ? sharedAssetStore.readBlob(imgArtifact.assetRef.id) : Promise.resolve(null),
      ]);

      if (!zipBlob) {
        throw new Error('Generated archive could not be read from browser memory.');
      }

      let imageUrl: string | null = null;
      let imageDims: { width: number; height: number } | null = null;
      if (imageBlob) {
        imageUrl = URL.createObjectURL(imageBlob);
        outputImageUrlRef.current = imageUrl;
        imageDims = await readImageDimensions(imageBlob);
      }

      setOutput({
        zipBlob,
        zipName: zipArtifact.name || `n1-optimized-${outputFormat}.zip`,
        imageBlob,
        imageName: imgArtifact?.name || `n1-sample-photo.${outputFormat === 'jpeg' ? 'jpg' : outputFormat}`,
        imageUrl,
        imageWidth: imageDims?.width,
        imageHeight: imageDims?.height,
        elapsedMs: Math.round(performance.now() - t0),
      });
      setProgressPct(100);
      setProgressMsg('Completed locally in browser — zero bytes uploaded.');
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') {
        setErrorMsg(err instanceof Error ? err.message : 'Workflow execution failed.');
        setProgressMsg('Execution failed.');
      }
    } finally {
      setIsRunning(false);
      abortRef.current = null;
    }
  };

  const pipelineSteps = [
    { id: 'n_in', label: '1. Input Photo', detail: inputMeta.name },
    {
      id: 'n_img',
      label: '2. Optimize & Strip',
      detail: `${outputFormat.toUpperCase()} · ≤${maxDimension}px · Q${Math.round(quality * 100)}%`,
    },
    { id: 'n_zip', label: '3. Safe Archive', detail: `n1-optimized-${outputFormat}.zip` },
    { id: 'n_out', label: '4. Ready Output', detail: output ? formatBytes(output.zipBlob.size) : 'Pending' },
  ];

  return (
    <div
      data-testid="homepage-sample-workflow"
      className="rounded-2xl border border-n1-border bg-n1-surface overflow-hidden"
    >
      {/* Top Pipeline Strip */}
      <div className="px-4 sm:px-6 py-3.5 border-b border-n1-border-subtle bg-n1-surface-raised flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-bold text-n1-text-primary">{template.name}</span>
            <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-n1-success-soft text-n1-success-text border border-n1-success-border">
              Browser-Local Flow DAG
            </span>
          </div>
          <p className="text-xs text-n1-text-secondary">
            Real 4-node N1 Flow execution on a bundled 1920×1280 JPEG (or your own photo). Zero uploads.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <input
            ref={filePickerRef}
            type="file"
            accept="image/*"
            onChange={e => void handleSelectCustomFile(e)}
            className="hidden"
          />
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => filePickerRef.current?.click()}
          >
            {customFile ? 'Change Photo' : 'Use Your Photo'}
          </Button>
          {customFile && (
            <Button type="button" variant="ghost" size="sm" onClick={handleResetToBundledSample}>
              Reset Sample
            </Button>
          )}
          <Link
            href={`/flow?template=${template.id}`}
            className="inline-flex items-center min-h-[34px] px-3 rounded-md border border-n1-border bg-n1-surface text-xs font-medium text-n1-text-secondary hover:text-n1-text-primary transition-colors focus-ring"
          >
            Open in N1 Flow →
          </Link>
        </div>
      </div>

      {/* Node Execution Stepper */}
      <div className="px-4 sm:px-6 py-3 border-b border-n1-border-subtle bg-n1-surface-recessed/60 grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        {pipelineSteps.map(step => {
          const st = nodeStates[step.id]?.status ?? 'idle';
          const statusDot =
            st === 'completed'
              ? 'bg-n1-success'
              : st === 'running'
                ? 'bg-n1-accent animate-pulse'
                : st === 'failed'
                  ? 'bg-n1-error'
                  : 'bg-n1-border-strong';
          return (
            <div
              key={step.id}
              data-testid={`demo-node-${step.id}`}
              data-status={st}
              className="flex items-center gap-2.5 px-3 py-2 rounded-lg border border-n1-border-subtle bg-n1-surface min-w-0"
            >
              <span className={`w-2 h-2 rounded-full shrink-0 ${statusDot}`} aria-hidden="true" />
              <div className="min-w-0">
                <div className="text-xs font-semibold text-n1-text-primary truncate">{step.label}</div>
                <div className="text-[11px] font-mono text-n1-text-muted truncate">{step.detail}</div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Main Split Stage: Preview Surface (Left) + Real Settings & Output Actions (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12">
        {/* Visual Comparison Surface */}
        <div className="lg:col-span-7 p-4 sm:p-5 border-b lg:border-b-0 lg:border-r border-n1-border-subtle space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-mono text-n1-text-muted">
                <span>SOURCE INPUT</span>
                <span>
                  {inputMeta.width}×{inputMeta.height} · {formatBytes(inputMeta.sizeBytes)}
                </span>
              </div>
              <div className="aspect-[16/10] rounded-lg border border-n1-border-subtle bg-n1-surface-recessed overflow-hidden flex items-center justify-center">
                <img
                  src={inputMeta.previewUrl}
                  alt={`Source preview (${inputMeta.name})`}
                  className="w-full h-full object-cover"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-mono text-n1-text-muted">
                <span>PROCESSED OUTPUT</span>
                <span>
                  {output?.imageBlob
                    ? `${output.imageWidth ?? '?'}×${output.imageHeight ?? '?'} · ${formatBytes(output.imageBlob.size)}`
                    : 'Run workflow to generate'}
                </span>
              </div>
              <div className="aspect-[16/10] rounded-lg border border-n1-border-subtle bg-n1-surface-recessed overflow-hidden flex items-center justify-center text-center p-3">
                {output?.imageUrl ? (
                  <img
                    src={output.imageUrl}
                    alt={`Processed output (${output.imageName})`}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <p className="text-xs text-n1-text-muted max-w-[26ch]">
                    Real resized &amp; EXIF-stripped output renders here after local execution.
                  </p>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 text-xs text-n1-text-secondary pt-1">
            <span role="status" className="truncate font-mono text-[11px]">
              {progressMsg}
            </span>
            {isRunning && (
              <span className="font-mono text-[11px] text-n1-accent-text shrink-0">
                {progressPct}%
              </span>
            )}
          </div>
          {errorMsg && (
            <div
              role="alert"
              className="rounded-lg border border-n1-error-border bg-n1-error-soft px-3 py-2 text-xs text-n1-error-text"
            >
              {errorMsg}
            </div>
          )}
        </div>

        {/* Adjustable Settings & Real Output Download */}
        <div className="lg:col-span-5 p-4 sm:p-5 flex flex-col justify-between gap-4 bg-n1-surface">
          <div className="space-y-3">
            <div className="text-xs font-semibold uppercase tracking-wider text-n1-text-muted">
              Node Configuration (`flow.image.transform`)
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <label className="space-y-1 text-xs">
                <span className="text-n1-text-secondary block">Format</span>
                <select
                  aria-label="Sample output format"
                  value={outputFormat}
                  onChange={e => setOutputFormat(e.target.value as 'jpeg' | 'webp' | 'png')}
                  className="w-full min-h-[38px] rounded-lg border border-n1-border bg-n1-surface-recessed px-2.5 text-xs text-n1-text-primary focus-ring"
                >
                  <option value="jpeg">JPEG (.jpg)</option>
                  <option value="webp">WebP (.webp)</option>
                  <option value="png">PNG (.png)</option>
                </select>
              </label>

              <label className="space-y-1 text-xs">
                <span className="text-n1-text-secondary block">Max Width / Height</span>
                <select
                  aria-label="Sample max dimension"
                  value={maxDimension}
                  onChange={e => setMaxDimension(Number(e.target.value))}
                  className="w-full min-h-[38px] rounded-lg border border-n1-border bg-n1-surface-recessed px-2.5 text-xs font-mono text-n1-text-primary focus-ring"
                >
                  <option value={800}>800 px</option>
                  <option value={1200}>1200 px</option>
                  <option value={1600}>1600 px</option>
                </select>
              </label>
            </div>

            <div className="grid grid-cols-2 gap-2.5 items-end">
              <label className="space-y-1 text-xs">
                <span className="text-n1-text-secondary flex justify-between">
                  <span>Quality</span>
                  <span className="font-mono text-n1-text-primary">{Math.round(quality * 100)}%</span>
                </span>
                <input
                  aria-label="Sample quality"
                  type="range"
                  min={0.55}
                  max={0.96}
                  step={0.01}
                  disabled={outputFormat === 'png'}
                  value={quality}
                  onChange={e => setQuality(Number(e.target.value))}
                  className="w-full accent-n1-accent min-h-[28px]"
                />
              </label>

              <label className="flex items-center gap-2 min-h-[38px] px-2.5 rounded-lg border border-n1-border-subtle bg-n1-surface-recessed text-xs text-n1-text-primary cursor-pointer">
                <input
                  type="checkbox"
                  checked={stripMetadata}
                  onChange={e => setStripMetadata(e.target.checked)}
                  className="accent-n1-accent"
                />
                <span>Strip EXIF metadata</span>
              </label>
            </div>
          </div>

          <div className="space-y-2.5 pt-2 border-t border-n1-border-subtle">
            <Button
              type="button"
              variant="primary"
              size="lg"
              isLoading={isRunning}
              disabled={isRunning}
              onClick={() => void handleRunWorkflow()}
              className="w-full"
            >
              {isRunning ? 'Processing Locally…' : 'Run Sample Workflow'}
            </Button>

            {output && (
              <div
                data-testid="sample-workflow-result"
                className="rounded-xl border border-n1-success-border bg-n1-success-soft/60 p-3 space-y-2"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-n1-success-text">
                    Output ready in {output.elapsedMs} ms
                  </span>
                  <span className="font-mono text-n1-text-primary">
                    {formatBytes(output.zipBlob.size)} ZIP
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    onClick={() => triggerLocalDownload(output.zipBlob, output.zipName)}
                  >
                    Download ZIP ({output.zipName})
                  </Button>
                  {output.imageBlob && (
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => triggerLocalDownload(output.imageBlob!, output.imageName)}
                    >
                      Download Image
                    </Button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
