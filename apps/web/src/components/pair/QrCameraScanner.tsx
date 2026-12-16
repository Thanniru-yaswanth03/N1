'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Button } from '../ui/Button';

export interface QrCameraScannerProps {
  onDetected: (rawText: string) => void;
  onClose: () => void;
}

interface BarcodeDetectorLike {
  detect: (source: ImageBitmapSource) => Promise<Array<{ rawValue?: string }>>;
}

export function QrCameraScanner({ onDetected, onClose }: QrCameraScannerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const detectedRef = useRef(onDetected);
  detectedRef.current = onDetected;
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState('Initializing camera scanner...');

  const stopAllTracks = () => {
    const stream = streamRef.current;
    if (stream) {
      for (const track of stream.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  };

  useEffect(() => {
    let cancelled = false;
    let rafTimer: number | null = null;

    const DetectorCtor = (
      window as unknown as {
        BarcodeDetector?: new (opts: { formats: string[] }) => BarcodeDetectorLike;
      }
    ).BarcodeDetector;

    const startCamera = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setErrorMsg('Camera access unavailable in this browser. Use manual pairing code fallback.');
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' },
          audio: false,
        });
        if (cancelled) {
          for (const t of stream.getTracks()) t.stop();
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => undefined);
        }

        if (!DetectorCtor) {
          setStatusMsg('Camera preview active. Native BarcodeDetector unsupported here — enter 6-char code manually.');
          return;
        }

        const detector = new DetectorCtor({ formats: ['qr_code'] });
        setStatusMsg('Point camera at the N1 pairing QR code...');

        const scanLoop = async () => {
          if (cancelled || !videoRef.current || videoRef.current.readyState < 2) {
            if (!cancelled) rafTimer = window.setTimeout(() => void scanLoop(), 250);
            return;
          }
          try {
            const hits = await detector.detect(videoRef.current);
            const raw = hits.find(h => h.rawValue)?.rawValue;
            if (raw) {
              stopAllTracks();
              detectedRef.current(raw);
              return;
            }
          } catch {
            // Continue next frame cleanly
          }
          if (!cancelled) {
            rafTimer = window.setTimeout(() => void scanLoop(), 250);
          }
        };

        rafTimer = window.setTimeout(() => void scanLoop(), 250);
      } catch (err) {
        setErrorMsg(
          err instanceof Error
            ? `Camera permission denied or unavailable (${err.message}). Enter pairing code manually.`
            : 'Camera access denied. Use manual 6-char code fallback.'
        );
      }
    };

    void startCamera();

    return () => {
      cancelled = true;
      if (rafTimer !== null) clearTimeout(rafTimer);
      stopAllTracks();
    };
  }, []);

  return (
    <div className="rounded-2xl border border-n1-border bg-n1-surface-recessed p-4 space-y-3 text-xs">
      <div className="flex items-center justify-between">
        <span className="font-semibold text-n1-text-primary">Live QR Camera Scanner</span>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={() => {
            stopAllTracks();
            onClose();
          }}
        >
          Stop Camera
        </Button>
      </div>

      {errorMsg ? (
        <div className="rounded-xl border border-n1-warning-border bg-n1-warning-soft px-3 py-2 text-n1-warning-text">
          {errorMsg}
        </div>
      ) : (
        <>
          <video
            ref={videoRef}
            playsInline
            muted
            className="w-full max-h-60 rounded-xl bg-black object-cover"
          />
          <p className="text-[11px] text-n1-text-muted">{statusMsg}</p>
        </>
      )}
    </div>
  );
}
