'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '../ui/Button';
import { Badge } from '../ui/Badge';
import { useToast } from '../../hooks/use-toast';
import { useModalFocusTrap } from '../../hooks/useModalFocusTrap';
import { formatBytes } from '../../lib/utils';
import { sharedAssetStore } from '../../lib/processing/asset-store';
import { processingEngine } from '../../lib/processing/engine';
import {
  clipboardStore,
  openClipboardDrawer,
} from '../../lib/clipboard/clipboard-store';
import { StudioPresetsPopover } from '../flow/StudioPresetsPopover';
import {
  handoffStore,
  IMAGE_STUDIO_TARGET,
  LENS_INSPECTOR_TARGET,
  MEDIA_STUDIO_TARGET,
  useIncomingToolHandoff,
} from '../../lib/handoff/handoff-store';
import {
  probeMediaCapabilities,
  validateVideoExportConfiguration,
} from '../../lib/media-studio/capabilities';
import {
  decodeAudioBufferFromBlob,
  inspectMediaSignature,
} from '../../lib/media-studio/audio-engine';
import {
  computeVideoExportDimensions,
  MediaExportError,
  probeVideoMetadata,
} from '../../lib/media-studio/video-engine';
import { ensureMediaOperationsRegistered } from '../../lib/media-studio/operations';
import {
  MEDIA_LOW_MEM_INPUT_BYTES,
  MEDIA_MAX_GIF_DURATION_SEC,
  MEDIA_MAX_INPUT_BYTES,
  type AudioEditConfig,
  type MediaCapabilityReport,
  type MediaExportResult,
  type MediaInspectionMeta,
  type MediaJobFailureState,
  type VideoEditConfig,
  type VideoExportConfigValidation,
} from '../../lib/media-studio/types';
import { MediaPreviewStage } from './MediaPreviewStage';
import { MediaSubtitlesPanel } from './MediaSubtitlesPanel';

type MediaStudioTab = 'audio' | 'video' | 'record' | 'subtitles';

const DEFAULT_AUDIO_CONFIG: AudioEditConfig = {
  trimStartSec: 0,
  trimEndSec: 0,
  volumeMultiplier: 1,
  normalizePeak: false,
  fadeInSec: 0,
  fadeOutSec: 0,
  outputFormat: 'wav',
  sampleRate: 44100,
  bitrateKbps: 192,
  channels: 2,
};

const DEFAULT_VIDEO_CONFIG: VideoEditConfig = {
  trimStartSec: 0,
  trimEndSec: 0,
  outputFormat: 'webm',
  targetWidth: 'original',
  fps: 24,
  rotationDeg: 0,
  videoBitrateKbps: 1200,
  includeAudio: true,
  frameExportFormat: 'png',
  frameExportTimeSec: 0,
};

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function MediaStudioWorkbench({ instanceId }: { instanceId?: string }) {
  const ownerId = instanceId ?? 'studio-media-main';
  const router = useRouter();
  const { toast } = useToast();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const activeJobIdRef = useRef<string | null>(null);
  const lastFailedActionRef = useRef<'audio' | 'video' | 'extract-audio' | null>(null);
  const sourceAssetIdRef = useRef<string | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recordTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const [tab, setTab] = useState<MediaStudioTab>('audio');
  const [capabilities, setCapabilities] = useState<MediaCapabilityReport | null>(null);
  const [configValidation, setConfigValidation] = useState<VideoExportConfigValidation | null>(null);
  const [mediaMeta, setMediaMeta] = useState<MediaInspectionMeta | null>(null);
  const [sourceBlob, setSourceBlob] = useState<Blob | null>(null);
  const [audioChannels, setAudioChannels] = useState<Float32Array[] | null>(null);
  const [audioSampleRate, setAudioSampleRate] = useState<number>(44100);
  const [waveformPeaks, setWaveformPeaks] = useState<number[]>([]);
  const [audioConfig, setAudioConfig] = useState<AudioEditConfig>(DEFAULT_AUDIO_CONFIG);
  const [videoConfig, setVideoConfig] = useState<VideoEditConfig>(DEFAULT_VIDEO_CONFIG);
  const [exportResult, setExportResult] = useState<MediaExportResult | null>(null);
  const [extractedFrameResult, setExtractedFrameResult] = useState<MediaExportResult | null>(null);
  const [jobFailure, setJobFailure] = useState<MediaJobFailureState | null>(null);
  const [isBusy, setIsBusy] = useState<boolean>(false);
  const [progressPct, setProgressPct] = useState<number>(0);
  const [progressLabel, setProgressLabel] = useState<string>('');
  const [recordingKind, setRecordingKind] = useState<'mic' | 'screen' | null>(null);
  const [recordingSec, setRecordingSec] = useState<number>(0);
  const [mobileSheetOpen, setMobileSheetOpen] = useState<boolean>(false);
  const mobileSheetRef = useModalFocusTrap<HTMLDivElement>(mobileSheetOpen, () =>
    setMobileSheetOpen(false)
  );

  const stopActiveStreamAndRecorder = () => {
    if (recordTimerRef.current !== null) {
      clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      try {
        recorderRef.current.stop();
      } catch {
        // ignore stop failure
      }
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => {
        try {
          track.stop();
        } catch {
          // ignore
        }
      });
      streamRef.current = null;
    }
    setRecordingKind(null);
  };

  useEffect(() => {
    ensureMediaOperationsRegistered();
    void probeMediaCapabilities().then(report => {
      setCapabilities(report);
      setVideoConfig(v => ({
        ...v,
        outputFormat: report.supportedVideoOutputs[0] ?? 'gif',
      }));
    });
    return () => {
      stopActiveStreamAndRecorder();
      if (activeJobIdRef.current) {
        processingEngine.cancelJob(activeJobIdRef.current, 'Media Studio unmounted');
      }
      if (sourceAssetIdRef.current) {
        void sharedAssetStore.release(sourceAssetIdRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (tab !== 'video' || !mediaMeta || mediaMeta.mediaKind !== 'video') {
      setConfigValidation(null);
      return;
    }
    let cancelled = false;
    const dims = computeVideoExportDimensions(
      mediaMeta.width || 1280,
      mediaMeta.height || 720,
      videoConfig.targetWidth,
      videoConfig.rotationDeg
    );
    void validateVideoExportConfiguration({
      width: dims.width,
      height: dims.height,
      fps: videoConfig.fps,
      bitrateKbps: videoConfig.videoBitrateKbps,
      outputFormat: videoConfig.outputFormat,
      includeAudio: videoConfig.includeAudio,
      rotationDeg: videoConfig.rotationDeg,
    }).then(result => {
      if (!cancelled) setConfigValidation(result);
    });
    return () => {
      cancelled = true;
    };
  }, [tab, mediaMeta, videoConfig]);

  const loadMediaFileRef = useRef<(file: File) => Promise<void>>(async () => {});
  loadMediaFileRef.current = async (file: File) => {
    if (!file || file.size === 0) {
      toast({
        variant: 'error',
        title: 'Invalid media input',
        description: `${file?.name || 'File'} is empty (0 bytes).`,
      });
      return;
    }

    const lowMem = processingEngine.getPreferences().lowMemoryMode;
    const sizeCap = lowMem ? MEDIA_LOW_MEM_INPUT_BYTES : MEDIA_MAX_INPUT_BYTES;
    if (file.size > sizeCap) {
      toast({
        variant: 'error',
        title: 'File exceeds memory limit',
        description: `${file.name} (${formatBytes(file.size)}) exceeds the safe browser cap of ${formatBytes(
          sizeCap
        )}.`,
      });
      return;
    }

    const headerSlice = new Uint8Array(await file.slice(0, 64).arrayBuffer());
    const sig = inspectMediaSignature(headerSlice, file.name, file.type || '');
    if (sig.mediaKind === 'unknown') {
      toast({
        variant: 'error',
        title: 'Unsupported media file',
        description: `${file.name} does not match a supported audio, video, or subtitle signature.`,
      });
      return;
    }

    if (sig.mediaKind === 'subtitle') {
      setTab('subtitles');
      toast({
        variant: 'info',
        title: 'Use Subtitles tab',
        description: 'Click "+ Import .SRT / .VTT" in the Subtitles tab to edit cues.',
      });
      return;
    }

    if (sourceAssetIdRef.current) {
      void sharedAssetStore.release(sourceAssetIdRef.current);
      sourceAssetIdRef.current = null;
    }

    const asset = await sharedAssetStore.acquireFromBlob({
      blob: file,
      filename: file.name,
      mimeType: file.type || (sig.mediaKind === 'video' ? 'video/mp4' : 'audio/wav'),
      ownerId,
      sessionId: 'media-studio',
      retention: 'temporary',
    });
    sourceAssetIdRef.current = asset.id;

    setExportResult(null);
    setExtractedFrameResult(null);
    setJobFailure(null);
    lastFailedActionRef.current = null;
    setSourceBlob(file);

    if (sig.mediaKind === 'audio') {
      try {
        const decoded = await decodeAudioBufferFromBlob(file);
        setAudioChannels(decoded.channels);
        setAudioSampleRate(decoded.sampleRate);
        setWaveformPeaks(decoded.peaks);
        setAudioConfig(prev => ({
          ...prev,
          trimStartSec: 0,
          trimEndSec: decoded.durationSec,
          sampleRate:
            decoded.sampleRate === 22050 || decoded.sampleRate === 48000
              ? decoded.sampleRate
              : 44100,
          channels: decoded.channels.length === 1 ? 1 : 2,
        }));
        setMediaMeta({
          filename: file.name,
          mimeType: asset.mimeType,
          sizeBytes: file.size,
          containerSignature: sig.containerSignature,
          mediaKind: 'audio',
          durationSec: decoded.durationSec,
          sampleRate: decoded.sampleRate,
          channels: decoded.channels.length,
          estimatedBitrateKbps:
            decoded.durationSec > 0
              ? Math.round((file.size * 8) / 1000 / decoded.durationSec)
              : undefined,
        });
        setTab('audio');
      } catch (err) {
        toast({
          variant: 'error',
          title: 'Audio decode error',
          description:
            err instanceof Error
              ? err.message
              : 'Browser could not decode this audio codec cleanly.',
        });
      }
      return;
    }

    // Video metadata via isolated offscreen video (resolves Chromium MediaRecorder Infinity duration)
    try {
      const dims = await probeVideoMetadata(file);

      setAudioChannels(null);
      setWaveformPeaks([]);
      setVideoConfig(prev => ({
        ...prev,
        trimStartSec: 0,
        trimEndSec: dims.durationSec,
        frameExportTimeSec: Math.min(0.5, dims.durationSec * 0.25),
      }));
      setMediaMeta({
        filename: file.name,
        mimeType: asset.mimeType,
        sizeBytes: file.size,
        containerSignature: sig.containerSignature,
        mediaKind: 'video',
        durationSec: dims.durationSec,
        width: dims.width,
        height: dims.height,
        estimatedBitrateKbps:
          dims.durationSec > 0 ? Math.round((file.size * 8) / 1000 / dims.durationSec) : undefined,
      });
      setTab('video');
    } catch (err) {
      toast({
        variant: 'error',
        title: 'Video decode error',
        description:
          err instanceof Error ? err.message : 'Browser could not decode this video file.',
      });
    }
  };

  useIncomingToolHandoff(MEDIA_STUDIO_TARGET, async handoff => {
    const first = handoff.assetRefs[0];
    if (!first) return;
    const blob = await sharedAssetStore.readBlob(first.id);
    if (!blob) return;
    await loadMediaFileRef.current(
      new File([blob], first.filename, { type: first.mimeType })
    );
  });

  const trackAndAwaitJob = async (
    jobId: string,
    promise: Promise<MediaExportResult>,
    initialLabel: string,
    meta: {
      kind: 'audio' | 'video' | 'extract-audio' | 'frame';
      requestedFormat?: 'mp4' | 'webm' | 'gif' | 'mp3' | 'wav';
    }
  ) => {
    activeJobIdRef.current = jobId;
    if (meta.kind !== 'frame') {
      setExportResult(null);
      setJobFailure(null);
    }
    setIsBusy(true);
    setProgressPct(0.05);
    setProgressLabel(initialLabel);

    const unsub = processingEngine.jobStore.subscribe(all => {
      const m = all.find(j => j.id === jobId);
      if (m) {
        setProgressPct(m.progress);
        setProgressLabel(m.stageLabel ?? initialLabel);
      }
    });

    try {
      const result = await promise;
      if (meta.kind === 'frame') {
        setExtractedFrameResult(result);
      } else {
        setExportResult(result);
        setJobFailure(null);
        lastFailedActionRef.current = null;
      }
    } catch (err) {
      const cancelled =
        (err instanceof DOMException && err.name === 'AbortError') ||
        /cancel|abort/i.test(err instanceof Error ? err.message : '');
      if (cancelled) {
        toast({
          variant: 'warning',
          title: 'Media Task Cancelled',
          description: 'Export cancelled. Your source recording is still loaded.',
        });
      } else if (meta.kind === 'frame') {
        toast({
          variant: 'error',
          title: 'Frame capture failed',
          description: err instanceof Error ? err.message : 'Unable to capture video frame.',
        });
      } else {
        lastFailedActionRef.current = meta.kind;
        const rawMessage = err instanceof Error ? err.message : 'Operation failed.';
        const tech =
          err instanceof MediaExportError && err.technicalDetails
            ? `${rawMessage}\n\n${err.technicalDetails}`
            : rawMessage;
        const headline =
          meta.requestedFormat === 'mp4'
            ? 'MP4 export failed. Your recording is still here.'
            : meta.requestedFormat === 'webm'
              ? 'WebM export failed. Your recording is still here.'
              : meta.requestedFormat === 'gif'
                ? 'GIF export failed. Your media is still here.'
                : 'Audio export failed. Your media is still here.';
        const canExportWebm =
          meta.kind === 'video' &&
          meta.requestedFormat === 'mp4' &&
          Boolean(capabilities?.webmVp8Supported || capabilities?.webmVp9Supported);
        const summary =
          meta.kind === 'video' && meta.requestedFormat === 'mp4'
            ? canExportWebm
              ? 'Try again or choose WebM.'
              : 'Try again or lower the resolution or frame rate.'
            : rawMessage;

        setJobFailure({
          jobId,
          jobType: meta.kind,
          requestedFormat: meta.requestedFormat,
          title: headline,
          summary,
          technicalDetails: tech,
          canRetry: true,
          canExportWebm,
        });
        toast({
          variant: 'error',
          title: headline,
          description: summary,
        });
      }
    } finally {
      unsub();
      activeJobIdRef.current = null;
      setIsBusy(false);
      setProgressPct(0);
      setProgressLabel('');
    }
  };

  const handleRunAudioExport = async () => {
    if (!mediaMeta || !audioChannels || !capabilities) return;
    const { job, promise } = processingEngine.submitJob<
      Record<string, never>,
      {
        sourceChannels: Float32Array[];
        sourceSampleRate: number;
        sourceFilename: string;
        inputBytes: number;
        config: AudioEditConfig;
        capabilityReport: MediaCapabilityReport;
      },
      MediaExportResult
    >({
      ownerId,
      operationId: 'studio.media.process-audio',
      labelSafe: `Audio export ${mediaMeta.filename}`,
      input: {
        sourceChannels: audioChannels,
        sourceSampleRate: audioSampleRate,
        sourceFilename: mediaMeta.filename,
        inputBytes: mediaMeta.sizeBytes,
        config: audioConfig,
        capabilityReport: capabilities,
      },
      config: {},
    });
    await trackAndAwaitJob(job.id, promise, `Exporting ${audioConfig.outputFormat.toUpperCase()}...`, {
      kind: 'audio',
      requestedFormat: audioConfig.outputFormat === 'mp3' ? 'mp3' : 'wav',
    });
  };

  const handleRunVideoExport = async (overrideConfig?: VideoEditConfig) => {
    if (!mediaMeta || !sourceBlob || !capabilities) return;
    const activeConfig = overrideConfig ?? videoConfig;
    const { job, promise } = processingEngine.submitJob<
      Record<string, never>,
      {
        videoBlob: Blob;
        filename: string;
        config: VideoEditConfig;
        capabilityReport: MediaCapabilityReport;
      },
      MediaExportResult
    >({
      ownerId,
      operationId: 'studio.media.process-video',
      labelSafe: `Video export ${mediaMeta.filename}`,
      input: {
        videoBlob: sourceBlob,
        filename: mediaMeta.filename,
        config: activeConfig,
        capabilityReport: capabilities,
      },
      config: {},
    });
    await trackAndAwaitJob(
      job.id,
      promise,
      `Encoding ${activeConfig.outputFormat.toUpperCase()}...`,
      {
        kind: 'video',
        requestedFormat: activeConfig.outputFormat,
      }
    );
  };

  const handleExtractAudioTrack = async () => {
    if (!mediaMeta || !sourceBlob || !capabilities) return;
    const targetFmt = audioConfig.outputFormat === 'mp3' ? 'mp3' : 'wav';
    const { job, promise } = processingEngine.submitJob<
      Record<string, never>,
      {
        videoBlob: Blob;
        filename: string;
        audioConfig: AudioEditConfig;
        capabilityReport: MediaCapabilityReport;
      },
      MediaExportResult
    >({
      ownerId,
      operationId: 'studio.media.extract-audio',
      labelSafe: `Extract audio ${mediaMeta.filename}`,
      input: {
        videoBlob: sourceBlob,
        filename: mediaMeta.filename,
        audioConfig: {
          ...audioConfig,
          outputFormat: targetFmt,
          trimStartSec: videoConfig.trimStartSec,
          trimEndSec: videoConfig.trimEndSec,
        },
        capabilityReport: capabilities,
      },
      config: {},
    });
    await trackAndAwaitJob(job.id, promise, 'Extracting audio track...', {
      kind: 'extract-audio',
      requestedFormat: targetFmt,
    });
  };

  const handleExtractFrame = async (overrideSec?: number) => {
    if (!mediaMeta || !sourceBlob) return;
    const { job, promise } = processingEngine.submitJob<
      Record<string, never>,
      {
        videoBlob: Blob;
        filename: string;
        timeSec: number;
        rotationDeg: 0 | 90 | 180 | 270;
        targetWidth: VideoEditConfig['targetWidth'];
        format: VideoEditConfig['frameExportFormat'];
      },
      MediaExportResult
    >({
      ownerId,
      operationId: 'studio.media.extract-frame',
      labelSafe: `Capture frame ${mediaMeta.filename}`,
      input: {
        videoBlob: sourceBlob,
        filename: mediaMeta.filename,
        timeSec: overrideSec ?? videoConfig.frameExportTimeSec,
        rotationDeg: videoConfig.rotationDeg,
        targetWidth: videoConfig.targetWidth,
        format: videoConfig.frameExportFormat,
      },
      config: {},
    });
    await trackAndAwaitJob(job.id, promise, 'Capturing video frame...', {
      kind: 'frame',
    });
  };

  const handleRetryFailedJob = () => {
    const failedKind = lastFailedActionRef.current;
    if (failedKind === 'audio') {
      void handleRunAudioExport();
    } else if (failedKind === 'extract-audio') {
      void handleExtractAudioTrack();
    } else {
      void handleRunVideoExport();
    }
  };

  const handleFallbackExportWebm = () => {
    const webmConfig: VideoEditConfig = { ...videoConfig, outputFormat: 'webm' };
    setVideoConfig(webmConfig);
    void handleRunVideoExport(webmConfig);
  };

  const sendResultToTool = async (
    result: MediaExportResult | null,
    targetSlug: typeof LENS_INSPECTOR_TARGET | typeof IMAGE_STUDIO_TARGET,
    route: string
  ) => {
    if (!result) return;
    const asset = await sharedAssetStore.acquireFromBlob({
      blob: result.blob,
      filename: result.filename,
      mimeType: result.mimeType,
      ownerId,
      sessionId: 'media-studio-export',
      retention: 'temporary',
    });
    const res = await handoffStore.dispatchToTool({
      sourceOwner: ownerId,
      targetSlug,
      kind: 'file',
      title: result.filename,
      assetRefs: [
        {
          id: asset.id,
          filename: asset.filename,
          mimeType: asset.mimeType,
          size: asset.size,
          backend: asset.backend,
          retention: asset.retention,
        },
      ],
      mode: 'standalone',
    });
    if (res.ok) router.push(route);
  };

  const saveResultToClipboard = (result: MediaExportResult | null) => {
    if (!result) return;
    void clipboardStore
      .addAssetItem({
        blob: result.blob,
        filename: result.filename,
        mimeType: result.mimeType,
        title: result.filename,
        source: 'tool-output',
        sourceLabel: 'Media Studio',
      })
      .then(res => {
        if (res.ok) openClipboardDrawer();
      });
  };

  const startLiveRecording = async (kind: 'mic' | 'screen') => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices || typeof MediaRecorder === 'undefined') {
      toast({
        variant: 'error',
        title: 'Recording unavailable',
        description: 'MediaDevices or MediaRecorder API is not supported in this browser.',
      });
      return;
    }

    stopActiveStreamAndRecorder();
    try {
      const stream =
        kind === 'mic'
          ? await navigator.mediaDevices.getUserMedia({ audio: true })
          : await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });

      streamRef.current = stream;
      const candidateMime =
        kind === 'mic'
          ? ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'].find(m =>
              MediaRecorder.isTypeSupported(m)
            )
          : ['video/webm;codecs=vp8', 'video/webm', 'video/mp4'].find(m =>
              MediaRecorder.isTypeSupported(m)
            );

      const recorder = candidateMime
        ? new MediaRecorder(stream, { mimeType: candidateMime })
        : new MediaRecorder(stream);
      recorderRef.current = recorder;

      const chunks: Blob[] = [];
      recorder.ondataavailable = ev => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };
      recorder.onstop = () => {
        const outMime = recorder.mimeType || candidateMime || (kind === 'mic' ? 'audio/webm' : 'video/webm');
        const ext = outMime.includes('mp4') ? (kind === 'mic' ? 'm4a' : 'mp4') : 'webm';
        const recordedFile = new File(
          chunks,
          `${kind === 'mic' ? 'mic-recording' : 'screen-recording'}-${Date.now()}.${ext}`,
          { type: outMime }
        );
        stopActiveStreamAndRecorder();
        if (recordedFile.size > 0) {
          void loadMediaFileRef.current(recordedFile);
        }
      };

      // Stop gracefully if user hits browser's native "Stop sharing" banner
      stream.getTracks().forEach(track => {
        track.onended = () => {
          if (recorderRef.current && recorderRef.current.state !== 'inactive') {
            recorderRef.current.stop();
          } else {
            stopActiveStreamAndRecorder();
          }
        };
      });

      setRecordingKind(kind);
      setRecordingSec(0);
      recordTimerRef.current = setInterval(() => {
        setRecordingSec(s => s + 1);
      }, 1000);
      recorder.start(250);
    } catch (err) {
      stopActiveStreamAndRecorder();
      toast({
        variant: 'error',
        title: 'Permission denied or cancelled',
        description:
          err instanceof Error
            ? err.message
            : 'Grant microphone or screen capture permission to record locally.',
      });
    }
  };

  const renderInspectorControls = () => (
    <div className="space-y-4 text-xs">
      {tab === 'audio' && (
        <div className="space-y-3 rounded-2xl border border-n1-border bg-n1-surface p-4">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-n1-text">
              Audio Controls &amp; Export
            </h2>
            <Badge variant="success">Web Audio + MP3</Badge>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1">
              <span className="text-n1-text-muted">Trim Start (s)</span>
              <input
                type="number"
                step={0.1}
                min={0}
                value={audioConfig.trimStartSec}
                onChange={e =>
                  setAudioConfig(c => ({ ...c, trimStartSec: Math.max(0, Number(e.target.value)) }))
                }
                aria-label="Audio trim start seconds"
                className="w-full rounded-lg border border-n1-border bg-n1-bg px-2.5 py-1.5 font-mono text-n1-text"
              />
            </label>
            <label className="space-y-1">
              <span className="text-n1-text-muted">Trim End (s)</span>
              <input
                type="number"
                step={0.1}
                min={0}
                value={audioConfig.trimEndSec}
                onChange={e =>
                  setAudioConfig(c => ({ ...c, trimEndSec: Math.max(0, Number(e.target.value)) }))
                }
                aria-label="Audio trim end seconds"
                className="w-full rounded-lg border border-n1-border bg-n1-bg px-2.5 py-1.5 font-mono text-n1-text"
              />
            </label>
          </div>

          <label className="block space-y-1">
            <div className="flex justify-between">
              <span className="text-n1-text">Volume Gain</span>
              <span className="font-mono text-n1-text-muted">
                {audioConfig.volumeMultiplier.toFixed(2)}×
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={2.5}
              step={0.05}
              value={audioConfig.volumeMultiplier}
              onChange={e =>
                setAudioConfig(c => ({ ...c, volumeMultiplier: Number(e.target.value) }))
              }
              className="w-full accent-n1-accent"
            />
          </label>

          <label className="flex items-center justify-between gap-2">
            <span className="text-n1-text">Peak Normalize (-1 dBFS)</span>
            <input
              type="checkbox"
              checked={audioConfig.normalizePeak}
              onChange={e =>
                setAudioConfig(c => ({ ...c, normalizePeak: e.target.checked }))
              }
              className="accent-n1-accent"
            />
          </label>

          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1">
              <span className="text-n1-text-muted">Fade In (s)</span>
              <input
                type="number"
                min={0}
                max={15}
                step={0.1}
                value={audioConfig.fadeInSec}
                onChange={e =>
                  setAudioConfig(c => ({ ...c, fadeInSec: Math.max(0, Number(e.target.value)) }))
                }
                className="w-full rounded-lg border border-n1-border bg-n1-bg px-2.5 py-1.5 font-mono text-n1-text"
              />
            </label>
            <label className="space-y-1">
              <span className="text-n1-text-muted">Fade Out (s)</span>
              <input
                type="number"
                min={0}
                max={15}
                step={0.1}
                value={audioConfig.fadeOutSec}
                onChange={e =>
                  setAudioConfig(c => ({ ...c, fadeOutSec: Math.max(0, Number(e.target.value)) }))
                }
                className="w-full rounded-lg border border-n1-border bg-n1-bg px-2.5 py-1.5 font-mono text-n1-text"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1">
              <span className="text-n1-text-muted">Output Format</span>
              <select
                aria-label="Audio output format"
                value={audioConfig.outputFormat}
                onChange={e =>
                  setAudioConfig(c => ({
                    ...c,
                    outputFormat: e.target.value as AudioEditConfig['outputFormat'],
                  }))
                }
                className="w-full rounded-lg border border-n1-border bg-n1-bg px-2.5 py-1.5 text-n1-text"
              >
                {(capabilities?.supportedAudioOutputs ?? ['wav', 'mp3']).map(fmt => (
                  <option key={fmt} value={fmt}>
                    {fmt.toUpperCase()}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-n1-text-muted">Sample Rate</span>
              <select
                value={audioConfig.sampleRate}
                onChange={e =>
                  setAudioConfig(c => ({
                    ...c,
                    sampleRate: Number(e.target.value) as AudioEditConfig['sampleRate'],
                  }))
                }
                className="w-full rounded-lg border border-n1-border bg-n1-bg px-2.5 py-1.5 font-mono text-n1-text"
              >
                <option value={22050}>22,050 Hz</option>
                <option value={44100}>44,100 Hz</option>
                <option value={48000}>48,000 Hz</option>
              </select>
            </label>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1">
              <span className="text-n1-text-muted">Channels</span>
              <select
                value={audioConfig.channels}
                onChange={e =>
                  setAudioConfig(c => ({
                    ...c,
                    channels: Number(e.target.value) as 1 | 2,
                  }))
                }
                className="w-full rounded-lg border border-n1-border bg-n1-bg px-2.5 py-1.5 text-n1-text"
              >
                <option value={2}>Stereo (2ch)</option>
                <option value={1}>Mono (1ch)</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-n1-text-muted">Bitrate (MP3/WebM/AAC)</span>
              <select
                value={audioConfig.bitrateKbps}
                onChange={e =>
                  setAudioConfig(c => ({
                    ...c,
                    bitrateKbps: Number(e.target.value) as AudioEditConfig['bitrateKbps'],
                  }))
                }
                className="w-full rounded-lg border border-n1-border bg-n1-bg px-2.5 py-1.5 font-mono text-n1-text"
              >
                <option value={96}>96 kbps</option>
                <option value={128}>128 kbps</option>
                <option value={192}>192 kbps</option>
                <option value={256}>256 kbps</option>
                <option value={320}>320 kbps</option>
              </select>
            </label>
          </div>

          <Button
            type="button"
            variant="primary"
            disabled={!audioChannels || isBusy}
            onClick={() => void handleRunAudioExport()}
            className="w-full"
          >
            Process &amp; Export Audio
          </Button>
        </div>
      )}

      {tab === 'video' && (
        <div className="space-y-3 rounded-2xl border border-n1-border bg-n1-surface p-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-n1-text">
              Video, Compression &amp; GIF
            </h2>
            {configValidation ? (
              <Badge variant={configValidation.supported ? 'success' : 'warning'}>
                {configValidation.supported
                  ? `Verified ${configValidation.width}×${configValidation.height} @ ${configValidation.fps}fps`
                  : 'Check Config'}
              </Badge>
            ) : (
              <Badge variant="muted">WebCodecs / GIF</Badge>
            )}
          </div>

          {configValidation && !configValidation.supported && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-800 dark:text-amber-200">
              {configValidation.reason || 'Requested encoder configuration is not supported in this browser.'}
            </div>
          )}
          {configValidation &&
            configValidation.supported &&
            videoConfig.includeAudio &&
            videoConfig.outputFormat !== 'gif' &&
            !configValidation.audioSupported && (
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-800 dark:text-amber-200">
                {configValidation.warnings[0] ||
                  'Browser audio encoder is unavailable for this container; export will save video track without re-encoded audio.'}
              </div>
            )}

          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1">
              <span className="text-n1-text-muted">Trim Start (s)</span>
              <input
                type="number"
                min={0}
                step={0.1}
                value={videoConfig.trimStartSec}
                onChange={e =>
                  setVideoConfig(v => ({ ...v, trimStartSec: Math.max(0, Number(e.target.value)) }))
                }
                aria-label="Video trim start seconds"
                className="w-full rounded-lg border border-n1-border bg-n1-bg px-2.5 py-1.5 font-mono text-n1-text"
              />
            </label>
            <label className="space-y-1">
              <span className="text-n1-text-muted">Trim End (s)</span>
              <input
                type="number"
                min={0}
                step={0.1}
                value={videoConfig.trimEndSec}
                onChange={e =>
                  setVideoConfig(v => ({ ...v, trimEndSec: Math.max(0, Number(e.target.value)) }))
                }
                aria-label="Video trim end seconds"
                className="w-full rounded-lg border border-n1-border bg-n1-bg px-2.5 py-1.5 font-mono text-n1-text"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1">
              <span className="text-n1-text-muted">Output Format</span>
              <select
                aria-label="Video output format"
                value={videoConfig.outputFormat}
                onChange={e =>
                  setVideoConfig(v => ({
                    ...v,
                    outputFormat: e.target.value as VideoEditConfig['outputFormat'],
                  }))
                }
                className="w-full rounded-lg border border-n1-border bg-n1-bg px-2.5 py-1.5 text-n1-text"
              >
                {(capabilities?.supportedVideoOutputs ?? ['webm', 'gif']).map(fmt => (
                  <option key={fmt} value={fmt}>
                    {fmt.toUpperCase()}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-n1-text-muted">Max Width</span>
              <select
                value={videoConfig.targetWidth}
                onChange={e => {
                  const val = e.target.value;
                  setVideoConfig(v => ({
                    ...v,
                    targetWidth:
                      val === 'original' ? 'original' : (Number(val) as 1920 | 1280 | 854 | 640),
                  }));
                }}
                className="w-full rounded-lg border border-n1-border bg-n1-bg px-2.5 py-1.5 text-n1-text"
              >
                <option value="original">Original</option>
                <option value={1920}>1920px (1080p)</option>
                <option value={1280}>1280px (720p)</option>
                <option value={854}>854px (480p)</option>
                <option value={640}>640px (Compact)</option>
              </select>
            </label>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1">
              <span className="text-n1-text-muted">Frame Rate</span>
              <select
                value={videoConfig.fps}
                onChange={e =>
                  setVideoConfig(v => ({
                    ...v,
                    fps: Number(e.target.value) as VideoEditConfig['fps'],
                  }))
                }
                className="w-full rounded-lg border border-n1-border bg-n1-bg px-2.5 py-1.5 font-mono text-n1-text"
              >
                <option value={30}>30 fps</option>
                <option value={24}>24 fps</option>
                <option value={15}>15 fps</option>
                <option value={10}>10 fps</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-n1-text-muted">Rotate</span>
              <select
                value={videoConfig.rotationDeg}
                onChange={e =>
                  setVideoConfig(v => ({
                    ...v,
                    rotationDeg: Number(e.target.value) as VideoEditConfig['rotationDeg'],
                  }))
                }
                className="w-full rounded-lg border border-n1-border bg-n1-bg px-2.5 py-1.5 font-mono text-n1-text"
              >
                <option value={0}>0°</option>
                <option value={90}>90° CW</option>
                <option value={180}>180°</option>
                <option value={270}>270° CW</option>
              </select>
            </label>
          </div>

          {videoConfig.outputFormat !== 'gif' ? (
            <>
              <label className="block space-y-1">
                <div className="flex justify-between">
                  <span className="text-n1-text">Video quality and file size</span>
                  <span className="font-mono text-n1-text-muted">
                    {videoConfig.videoBitrateKbps} kbps
                  </span>
                </div>
                <input
                  type="range"
                  min={350}
                  max={5000}
                  step={50}
                  value={videoConfig.videoBitrateKbps}
                  onChange={e =>
                    setVideoConfig(v => ({ ...v, videoBitrateKbps: Number(e.target.value) }))
                  }
                  className="w-full accent-n1-accent"
                />
              </label>

              <label className="flex items-center justify-between gap-2">
                <span className="text-n1-text">Keep Audio Track (when decodable)</span>
                <input
                  type="checkbox"
                  checked={videoConfig.includeAudio}
                  onChange={e =>
                    setVideoConfig(v => ({ ...v, includeAudio: e.target.checked }))
                  }
                  className="accent-n1-accent"
                />
              </label>
            </>
          ) : (
            <p className="rounded-lg border border-n1-border bg-n1-bg/50 px-2.5 py-2 text-[11px] text-n1-text-muted">
              Animated GIF export enforces max {MEDIA_MAX_GIF_DURATION_SEC}s duration, up to 640px width &amp; 15 fps to avoid browser OOM.
            </p>
          )}

          <div className="space-y-2 pt-1">
            <Button
              type="button"
              variant="primary"
              disabled={!mediaMeta || mediaMeta.mediaKind !== 'video' || isBusy}
              onClick={() => void handleRunVideoExport()}
              className="w-full"
            >
              Export {videoConfig.outputFormat.toUpperCase()}
            </Button>
            <div className="grid grid-cols-2 gap-2">
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={!mediaMeta || mediaMeta.mediaKind !== 'video' || isBusy}
                onClick={() => void handleExtractAudioTrack()}
              >
                Extract Audio ({audioConfig.outputFormat === 'mp3' ? 'MP3' : 'WAV'})
              </Button>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={!mediaMeta || mediaMeta.mediaKind !== 'video' || isBusy}
                onClick={() => void handleExtractFrame()}
              >
                Export Frame ({videoConfig.frameExportFormat.toUpperCase()})
              </Button>
            </div>
          </div>
        </div>
      )}

      {tab === 'record' && (
        <div className="space-y-3 rounded-2xl border border-n1-border bg-n1-surface p-4">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-n1-text">
            Local Microphone &amp; Screen Capture
          </h2>
          <p className="text-n1-text-muted">
            Explicit browser permission required. Streams record directly to RAM and stop all device tracks immediately when recording ends.
          </p>
          {recordingKind ? (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 space-y-2">
              <div className="flex items-center justify-between font-mono text-xs text-rose-500 font-semibold">
                <span>REC ({recordingKind === 'mic' ? 'Microphone' : 'Screen'})</span>
                <span>{recordingSec}s</span>
              </div>
              <Button
                type="button"
                variant="danger"
                onClick={stopActiveStreamAndRecorder}
                className="w-full"
              >
                Stop &amp; Load Recording
              </Button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-2">
              <Button
                type="button"
                variant="primary"
                disabled={!capabilities?.microphoneApi}
                onClick={() => void startLiveRecording('mic')}
              >
                Start Microphone Recording
              </Button>
              <Button
                type="button"
                variant="secondary"
                disabled={!capabilities?.screenCaptureApi}
                onClick={() => void startLiveRecording('screen')}
              >
                Start Screen Recording
              </Button>
            </div>
          )}
        </div>
      )}

      {/* Runtime Capability Disclosure */}
      {capabilities && (
        <details className="rounded-xl border border-n1-border bg-n1-surface px-3 py-2 text-[11px] text-n1-text-muted">
          <summary className="cursor-pointer font-medium text-n1-text select-none">
            Details &amp; browser codec support
          </summary>
          <div className="mt-2 space-y-1 pt-2 border-t border-n1-border">
            <div>
              Audio out:{' '}
              <span className="font-mono text-n1-text">
                {capabilities.supportedAudioOutputs.join(', ')}
              </span>
            </div>
            <div>
              Video out:{' '}
              <span className="font-mono text-n1-text">
                {capabilities.supportedVideoOutputs.join(', ')}
              </span>
            </div>
            {capabilities.disclosures.map((d, idx) => (
              <p key={idx}>{d}</p>
            ))}
          </div>
        </details>
      )}
    </div>
  );

  return (
    <div className="space-y-4">
      {/* Header */}
      <header className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-n1-border bg-n1-surface px-3.5 py-2.5">
        <div className="min-w-0 space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-display text-lg sm:text-xl font-bold tracking-tight text-n1-text">
              N1 Audio &amp; Video Studio
            </h1>
            <Badge variant="success">100% Local Processing</Badge>
          </div>
          <p className="text-xs text-n1-text-muted">
            Browser-local trim, normalize, fades, config-verified audio/video export, GIF, frame &amp; audio extraction, capture &amp; SRT/VTT subtitles.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="audio/*,video/*,.mp3,.wav,.m4a,.ogg,.webm,.mp4,.mov,.srt,.vtt"
            className="hidden"
            onChange={e => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) void loadMediaFileRef.current(f);
            }}
          />
          <Button
            type="button"
            size="sm"
            variant="primary"
            onClick={() => fileInputRef.current?.click()}
          >
            + Import Media
          </Button>
          {isBusy && (
            <Button
              type="button"
              size="sm"
              variant="danger"
              onClick={() => {
                if (activeJobIdRef.current) {
                  processingEngine.cancelJob(activeJobIdRef.current, 'Cancelled by user');
                }
              }}
            >
              Cancel Task
            </Button>
          )}
          {tab !== 'subtitles' && (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              className="lg:hidden"
              onClick={() => setMobileSheetOpen(true)}
            >
              Settings &amp; Export
            </Button>
          )}
          <StudioPresetsPopover category="media" />
        </div>
      </header>

      {/* Progress Strip */}
      {isBusy && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-xl border border-n1-accent/40 bg-n1-surface px-4 py-2.5 space-y-1.5"
        >
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-n1-text">{progressLabel}</span>
            <span className="font-mono text-n1-text-muted">{Math.round(progressPct * 100)}%</span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-n1-bg">
            <div
              className="h-full bg-n1-accent transition-all duration-150"
              style={{ width: `${Math.max(5, Math.round(progressPct * 100))}%` }}
            />
          </div>
        </div>
      )}

      {/* Mode Switcher */}
      <nav
        aria-label="Media Studio Modes"
        className="flex flex-wrap gap-1.5 rounded-xl border border-n1-border bg-n1-surface p-1"
      >
        {(
          [
            { id: 'audio', label: 'Audio Studio' },
            { id: 'video', label: 'Video & GIF' },
            { id: 'record', label: 'Mic & Screen Record' },
            { id: 'subtitles', label: 'Subtitles (SRT / VTT)' },
          ] as const
        ).map(m => (
          <button
            key={m.id}
            type="button"
            onClick={() => setTab(m.id)}
            className={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition ${
              tab === m.id
                ? 'bg-n1-accent text-n1-accent-fg'
                : 'text-n1-text-muted hover:text-n1-text hover:bg-n1-surface-elevated'
            }`}
          >
            {m.label}
          </button>
        ))}
      </nav>

      {/* Main Content */}
      {tab === 'subtitles' ? (
        <MediaSubtitlesPanel
          onDownloadText={(content, filename, mime) => {
            triggerBlobDownload(new Blob([content], { type: `${mime};charset=utf-8` }), filename);
            toast({ variant: 'success', title: `Exported ${filename}` });
          }}
          onSaveTextToClipboard={(title, text) => {
            const res = clipboardStore.addTextItem({
              title,
              text,
              type: 'text',
              source: 'tool-output',
              sourceLabel: 'Media Studio',
            });
            if (res.ok) openClipboardDrawer();
          }}
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_316px] gap-3 items-start">
          <MediaPreviewStage
            mediaMeta={mediaMeta}
            sourceBlob={sourceBlob}
            waveformPeaks={waveformPeaks}
            trimStartSec={tab === 'video' ? videoConfig.trimStartSec : audioConfig.trimStartSec}
            trimEndSec={tab === 'video' ? videoConfig.trimEndSec : audioConfig.trimEndSec}
            onCaptureVideoTime={t => void handleExtractFrame(t)}
            exportResult={exportResult}
            onDownloadExport={() => {
              if (exportResult) triggerBlobDownload(exportResult.blob, exportResult.filename);
            }}
            onSendExportToLens={() => void sendResultToTool(exportResult, LENS_INSPECTOR_TARGET, '/inspect')}
            onSendExportToImageStudio={() => void sendResultToTool(exportResult, IMAGE_STUDIO_TARGET, '/studio/image')}
            onSaveExportToClipboard={() => saveResultToClipboard(exportResult)}
            extractedFrameResult={extractedFrameResult}
            onDownloadExtractedFrame={() => {
              if (extractedFrameResult) {
                triggerBlobDownload(extractedFrameResult.blob, extractedFrameResult.filename);
              }
            }}
            onSendFrameToLens={() =>
              void sendResultToTool(extractedFrameResult, LENS_INSPECTOR_TARGET, '/inspect')
            }
            onSendFrameToImageStudio={() =>
              void sendResultToTool(extractedFrameResult, IMAGE_STUDIO_TARGET, '/studio/image')
            }
            onSaveFrameToClipboard={() => saveResultToClipboard(extractedFrameResult)}
            jobFailure={jobFailure}
            onRetryFailedJob={handleRetryFailedJob}
            onFallbackExportWebm={handleFallbackExportWebm}
            onDismissFailure={() => setJobFailure(null)}
          />

          <aside className="hidden lg:block">{renderInspectorControls()}</aside>
        </div>
      )}

      {/* Mobile Settings Sheet (< lg) */}
      {mobileSheetOpen && (
        <div
          ref={mobileSheetRef}
          role="dialog"
          aria-modal="true"
          aria-label="Media Studio Settings and Export"
          tabIndex={-1}
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-2 pb-[calc(0.5rem+env(safe-area-inset-bottom,0px))] lg:hidden outline-none"
        >
          <div className="max-h-[85dvh] w-full overflow-y-auto rounded-2xl border border-n1-border bg-n1-surface p-4 space-y-3 shadow-xl">
            <div className="flex items-center justify-between border-b border-n1-border pb-2">
              <span className="text-sm font-semibold text-n1-text-primary">Controls &amp; Export</span>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => setMobileSheetOpen(false)}
              >
                Done
              </Button>
            </div>
            {renderInspectorControls()}
          </div>
        </div>
      )}
    </div>
  );
}
