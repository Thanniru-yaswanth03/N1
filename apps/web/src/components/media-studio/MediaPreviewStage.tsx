'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Button } from '../ui/Button';
import { Badge } from '../ui/Badge';
import { formatBytes } from '../../lib/utils';
import type {
  MediaExportResult,
  MediaInspectionMeta,
  MediaJobFailureState,
} from '../../lib/media-studio/types';

export interface MediaPreviewStageProps {
  mediaMeta: MediaInspectionMeta | null;
  sourceBlob: Blob | null;
  waveformPeaks: number[];
  trimStartSec: number;
  trimEndSec: number;
  onCaptureVideoTime?: (timeSec: number) => void;
  exportResult: MediaExportResult | null;
  onDownloadExport: () => void;
  onSendExportToLens: () => void;
  onSendExportToImageStudio: () => void;
  onSaveExportToClipboard: () => void;
  extractedFrameResult?: MediaExportResult | null;
  onDownloadExtractedFrame?: () => void;
  onSendFrameToLens?: () => void;
  onSendFrameToImageStudio?: () => void;
  onSaveFrameToClipboard?: () => void;
  jobFailure?: MediaJobFailureState | null;
  onRetryFailedJob?: () => void;
  onFallbackExportWebm?: () => void;
  onDismissFailure?: () => void;
}

export function MediaPreviewStage({
  mediaMeta,
  sourceBlob,
  waveformPeaks,
  trimStartSec,
  trimEndSec,
  onCaptureVideoTime,
  exportResult,
  onDownloadExport,
  onSendExportToLens,
  onSendExportToImageStudio,
  onSaveExportToClipboard,
  extractedFrameResult = null,
  onDownloadExtractedFrame,
  onSendFrameToLens,
  onSendFrameToImageStudio,
  onSaveFrameToClipboard,
  jobFailure = null,
  onRetryFailedJob,
  onFallbackExportWebm,
  onDismissFailure,
}: MediaPreviewStageProps) {
  const [sourceUrl, setSourceUrl] = useState<string | null>(null);
  const [exportUrl, setExportUrl] = useState<string | null>(null);
  const [frameUrl, setFrameUrl] = useState<string | null>(null);
  const [playheadSec, setPlayheadSec] = useState<number>(0);

  const waveCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    if (!sourceBlob) {
      setSourceUrl(null);
      return;
    }
    const url = URL.createObjectURL(sourceBlob);
    setSourceUrl(url);
    return () => {
      setTimeout(() => URL.revokeObjectURL(url), 500);
    };
  }, [sourceBlob]);

  useEffect(() => {
    if (!exportResult) {
      setExportUrl(null);
      return;
    }
    const url = URL.createObjectURL(exportResult.blob);
    setExportUrl(url);
    return () => {
      setTimeout(() => URL.revokeObjectURL(url), 500);
    };
  }, [exportResult]);

  useEffect(() => {
    if (!extractedFrameResult) {
      setFrameUrl(null);
      return;
    }
    const url = URL.createObjectURL(extractedFrameResult.blob);
    setFrameUrl(url);
    return () => {
      setTimeout(() => URL.revokeObjectURL(url), 500);
    };
  }, [extractedFrameResult]);

  // Draw crisp responsive audio waveform highlighting trimmed range + playhead
  useEffect(() => {
    const canvas = waveCanvasRef.current;
    if (!canvas || waveformPeaks.length === 0 || !mediaMeta || mediaMeta.durationSec <= 0) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    const dur = mediaMeta.durationSec;
    const startRatio = Math.max(0, Math.min(1, trimStartSec / dur));
    const endRatio = Math.max(startRatio, Math.min(1, (trimEndSec || dur) / dur));
    const playRatio = Math.max(0, Math.min(1, playheadSec / dur));

    const barCount = waveformPeaks.length;
    const barGap = 1;
    const barW = Math.max(1, (w - barCount * barGap) / barCount);

    for (let i = 0; i < barCount; i++) {
      const ratio = i / barCount;
      const inSelection = ratio >= startRatio && ratio <= endRatio;
      const peak = waveformPeaks[i] ?? 0;
      const barH = Math.max(4, peak * (h - 14));
      const x = i * (barW + barGap);
      const y = (h - barH) / 2;
      ctx.fillStyle = inSelection ? '#6366f1' : 'rgba(148, 163, 184, 0.35)';
      ctx.fillRect(x, y, barW, barH);
    }

    // Playhead indicator
    const px = Math.round(playRatio * w);
    ctx.fillStyle = '#10b981';
    ctx.fillRect(px, 0, 2, h);
  }, [waveformPeaks, mediaMeta, trimStartSec, trimEndSec, playheadSec]);

  const handleWaveformClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!mediaMeta || mediaMeta.durationSec <= 0 || !waveCanvasRef.current) return;
    const rect = waveCanvasRef.current.getBoundingClientRect();
    const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
    const nextSec = frac * mediaMeta.durationSec;
    setPlayheadSec(nextSec);
    if (audioRef.current) {
      audioRef.current.currentTime = nextSec;
    }
  };

  const sizeDeltaPct =
    exportResult && exportResult.inputBytes > 0
      ? Math.round(((exportResult.outputBytes - exportResult.inputBytes) / exportResult.inputBytes) * 100)
      : null;

  return (
    <div className="space-y-4">
      <section
        aria-label="Media Preview Stage"
        className="rounded-2xl border border-n1-border bg-n1-surface overflow-hidden"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-n1-border px-4 py-2.5 bg-n1-surface-elevated/60">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="truncate text-xs font-semibold text-n1-text max-w-[240px]">
                {mediaMeta?.filename ?? 'No active media loaded'}
              </span>
              {mediaMeta && (
                <Badge variant="muted">{mediaMeta.containerSignature}</Badge>
              )}
            </div>
            {mediaMeta && (
              <p className="text-[11px] font-mono text-n1-text-muted mt-0.5">
                {formatBytes(mediaMeta.sizeBytes)}
                {mediaMeta.durationSec > 0 ? ` · ${mediaMeta.durationSec.toFixed(2)}s` : ''}
                {mediaMeta.width && mediaMeta.height ? ` · ${mediaMeta.width}×${mediaMeta.height}` : ''}
                {mediaMeta.sampleRate ? ` · ${mediaMeta.sampleRate} Hz (${mediaMeta.channels ?? 1}ch)` : ''}
              </p>
            )}
          </div>

          {mediaMeta?.mediaKind === 'video' && onCaptureVideoTime && (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => onCaptureVideoTime(videoRef.current?.currentTime ?? 0)}
            >
              Export Current Frame
            </Button>
          )}
        </div>

        <div className="p-4 bg-n1-bg/50 min-h-[240px] flex flex-col items-center justify-center gap-3">
          {!sourceUrl || !mediaMeta ? (
            <div className="text-center text-xs text-n1-text-muted max-w-sm space-y-1">
              <p className="font-medium text-n1-text">Import Audio, Video, or Subtitles</p>
              <p>
                Supports local MP3, WAV, M4A, OGG, WebM, MP4, MOV, SRT, and VTT files — or record cleanly from your microphone or screen.
              </p>
            </div>
          ) : mediaMeta.mediaKind === 'video' ? (
            <video
              ref={videoRef}
              src={sourceUrl}
              controls
              onTimeUpdate={e => setPlayheadSec(e.currentTarget.currentTime)}
              className="max-h-[380px] w-full rounded-xl bg-black object-contain"
            />
          ) : (
            <div className="w-full space-y-3">
              {waveformPeaks.length > 0 && (
                <canvas
                  ref={waveCanvasRef}
                  width={680}
                  height={110}
                  onClick={handleWaveformClick}
                  className="w-full h-[110px] rounded-xl border border-n1-border bg-n1-surface cursor-pointer"
                  title="Click waveform to scrub playback position"
                />
              )}
              <audio
                ref={audioRef}
                src={sourceUrl}
                controls
                onTimeUpdate={e => setPlayheadSec(e.currentTarget.currentTime)}
                className="w-full"
              />
            </div>
          )}
        </div>
      </section>

      {/* Actionable Export Failure Card (separate from source recording & any prior PNG snapshot) */}
      {jobFailure && (
        <section
          role="alert"
          data-testid="media-export-failure"
          aria-label="Export Failure Notice"
          className="rounded-2xl border border-n1-error-border bg-n1-surface p-4 space-y-3"
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Badge variant="error">Export Failed</Badge>
                <h3 className="text-xs font-semibold text-n1-text">{jobFailure.title}</h3>
              </div>
              <p className="text-xs text-n1-text-muted">{jobFailure.summary}</p>
            </div>
            {onDismissFailure && (
              <Button type="button" size="sm" variant="ghost" onClick={onDismissFailure}>
                Dismiss
              </Button>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            {onRetryFailedJob && (
              <Button type="button" size="sm" variant="primary" onClick={onRetryFailedJob}>
                Retry
              </Button>
            )}
            {jobFailure.canExportWebm && onFallbackExportWebm && (
              <Button type="button" size="sm" variant="secondary" onClick={onFallbackExportWebm}>
                Export WebM
              </Button>
            )}
          </div>

          {jobFailure.technicalDetails && (
            <details className="rounded-xl border border-n1-border bg-n1-surface-elevated px-3 py-2 text-[11px] text-n1-text-muted">
              <summary className="cursor-pointer font-medium text-n1-text select-none">
                Technical details
              </summary>
              <pre className="mt-2 whitespace-pre-wrap break-words font-mono text-[11px] text-n1-text-secondary">
                {jobFailure.technicalDetails}
              </pre>
            </details>
          )}
        </section>
      )}

      {/* Verified Audio/Video Output Preview & Compression Metrics */}
      {exportResult && exportUrl && (
        <section
          aria-label="Exported Media Output"
          data-testid="media-export-output"
          className="rounded-2xl border border-n1-success-border bg-n1-surface p-4 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <Badge variant="success">Exported Output</Badge>
                <h3 className="text-xs font-semibold text-n1-text">{exportResult.filename}</h3>
              </div>
              <p className="text-[11px] font-mono text-n1-text-muted mt-0.5">
                Input {formatBytes(exportResult.inputBytes)} → Output {formatBytes(exportResult.outputBytes)}
                {sizeDeltaPct !== null ? ` (${sizeDeltaPct > 0 ? '+' : ''}${sizeDeltaPct}%)` : ''}
                {exportResult.durationSec > 0 ? ` · ${exportResult.durationSec.toFixed(2)}s` : ''}
                {exportResult.width && exportResult.height ? ` · ${exportResult.width}×${exportResult.height}` : ''}
                {exportResult.codecUsed ? ` · ${exportResult.codecUsed}` : ''}
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <Button type="button" size="sm" variant="primary" onClick={onDownloadExport}>
                Download Output
              </Button>
              <Button type="button" size="sm" variant="secondary" onClick={onSaveExportToClipboard}>
                Clipboard
              </Button>
              <Button type="button" size="sm" variant="ghost" onClick={onSendExportToLens}>
                Inspect in Lens
              </Button>
              {exportResult.mimeType.startsWith('image/') && (
                <Button type="button" size="sm" variant="ghost" onClick={onSendExportToImageStudio}>
                  Image Studio
                </Button>
              )}
            </div>
          </div>

          {exportResult.warnings.length > 0 && (
            <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-800 dark:text-amber-200">
              {exportResult.warnings.map((w, i) => (
                <p key={i}>{w}</p>
              ))}
            </div>
          )}

          {exportResult.mimeType.startsWith('image/') ? (
            <img
              src={exportUrl}
              alt={exportResult.filename}
              className="max-h-[260px] rounded-xl border border-n1-border bg-n1-bg object-contain mx-auto"
            />
          ) : exportResult.mimeType.startsWith('video/') ? (
            <video src={exportUrl} controls className="max-h-[260px] w-full rounded-xl bg-black" />
          ) : (
            <audio src={exportUrl} controls className="w-full" />
          )}
        </section>
      )}

      {/* Separate Captured Frame Snapshot Card (never masquerades as a video export) */}
      {extractedFrameResult && frameUrl && (
        <section
          aria-label="Extracted Frame Snapshot"
          data-testid="media-frame-output"
          className="rounded-2xl border border-n1-border bg-n1-surface p-4 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <Badge variant="muted">
                  {`Previous export · ${extractedFrameResult.mimeType === 'image/png' ? 'PNG' : extractedFrameResult.mimeType.split('/')[1]?.toUpperCase() || 'FRAME'}`}
                </Badge>
                <h3 className="text-xs font-semibold text-n1-text">{extractedFrameResult.filename}</h3>
              </div>
              <p className="text-[11px] font-mono text-n1-text-muted mt-0.5">
                Captured frame snapshot (separate from video/audio export) · {formatBytes(extractedFrameResult.outputBytes)}
                {extractedFrameResult.width && extractedFrameResult.height
                  ? ` · ${extractedFrameResult.width}×${extractedFrameResult.height}`
                  : ''}
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {onDownloadExtractedFrame && (
                <Button type="button" size="sm" variant="secondary" onClick={onDownloadExtractedFrame}>
                  Download Frame
                </Button>
              )}
              {onSaveFrameToClipboard && (
                <Button type="button" size="sm" variant="ghost" onClick={onSaveFrameToClipboard}>
                  Clipboard
                </Button>
              )}
              {onSendFrameToLens && (
                <Button type="button" size="sm" variant="ghost" onClick={onSendFrameToLens}>
                  Inspect in Lens
                </Button>
              )}
              {onSendFrameToImageStudio && (
                <Button type="button" size="sm" variant="ghost" onClick={onSendFrameToImageStudio}>
                  Image Studio
                </Button>
              )}
            </div>
          </div>

          <img
            src={frameUrl}
            alt={extractedFrameResult.filename}
            className="max-h-[220px] rounded-xl border border-n1-border bg-n1-bg object-contain mx-auto"
          />
        </section>
      )}
    </div>
  );
}
