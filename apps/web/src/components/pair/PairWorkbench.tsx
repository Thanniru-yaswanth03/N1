'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import type { PairRole, PairSessionSummary, PairSocketServerMessage } from '@n1/shared';
import { Button } from '../ui/Button';
import { Badge } from '../ui/Badge';
import { ProgressBar } from '../ui/ProgressBar';
import { useToast } from '../../hooks/use-toast';
import { formatBytes } from '../../lib/utils';
import { clipboardStore, openClipboardDrawer } from '../../lib/clipboard/clipboard-store';
import {
  IMAGE_STUDIO_TARGET,
  LENS_INSPECTOR_TARGET,
  PAIR_TARGET,
  PDF_STUDIO_TARGET,
  handoffStore,
  useIncomingToolHandoff,
} from '../../lib/handoff/handoff-store';
import { dispatchFilesToDropStaging, dispatchTextToDropStaging } from '../../lib/handoff/cross-pillar';
import {
  buildQrPairingUrl,
  confirmPairSession,
  connectPairSocket,
  createPairSession,
  parseQrPairingInput,
  redeemPairSession,
  revokePairSession,
  type PairSignalClient,
} from '../../lib/pair/pair-client';
import {
  createWebRtcTransferPeer,
  type ReceivedPairPayload,
  type TransferProgress,
  type WebRtcTransferPeer,
} from '../../lib/pair/webrtc-transfer';

const QrCameraScanner = dynamic(
  () => import('./QrCameraScanner').then(m => m.QrCameraScanner),
  { ssr: false }
);

export function PairWorkbench() {
  const router = useRouter();
  const { toast } = useToast();

  const [mode, setMode] = useState<'create' | 'join'>('create');
  const [deviceLabel, setDeviceLabel] = useState('N1 Browser');
  const [role, setRole] = useState<PairRole | null>(null);
  const [pairToken, setPairToken] = useState<string | null>(null);
  const [session, setSession] = useState<PairSessionSummary | null>(null);
  const [redeemNonce, setRedeemNonce] = useState<string | null>(null);
  const [peerOnline, setPeerOnline] = useState(false);

  // Join inputs
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [joinNonceInput, setJoinNonceInput] = useState('');
  const [scannerOpen, setScannerOpen] = useState(false);
  const [busyAction, setBusyAction] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Countdown
  const [secondsLeft, setSecondsLeft] = useState<number>(0);

  // WebRTC state
  const [rtcState, setRtcState] = useState<'idle' | 'connecting' | 'open' | 'closed' | 'failed'>('idle');
  const [fallbackRecommended, setFallbackRecommended] = useState(false);

  // Staged payloads (never uploaded/transferred silently)
  const [queuedFiles, setQueuedFiles] = useState<File[]>([]);
  const [textDraft, setTextDraft] = useState('');
  const [activeTransfer, setActiveTransfer] = useState<TransferProgress | null>(null);
  const [receivedItems, setReceivedItems] = useState<ReceivedPairPayload[]>([]);

  const qrCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const signalRef = useRef<PairSignalClient | null>(null);
  const peerRef = useRef<WebRtcTransferPeer | null>(null);
  const offerSentRef = useRef(false);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);

  // Receive local handoffs cleanly into Send Queue without silent transfer
  useIncomingToolHandoff(PAIR_TARGET, handoff => {
    if (handoff.files.length > 0) {
      setQueuedFiles(prev => [...prev, ...handoff.files]);
      toast({
        variant: 'info',
        title: 'Staged for device pairing',
        description: `${handoff.files.length} file(s) queued — pair and click Send when ready.`,
      });
    } else if (handoff.textPayload) {
      setTextDraft(handoff.textPayload);
      toast({
        variant: 'info',
        title: 'Text staged for paired transfer',
        description: 'Pair and confirm on both devices, then click Send Text.',
      });
    }
  });

  const cleanupConnectionResources = useCallback(() => {
    offerSentRef.current = false;
    pendingIceRef.current = [];
    peerRef.current?.close();
    peerRef.current = null;
    signalRef.current?.close();
    signalRef.current = null;
    setRtcState('idle');
    setPeerOnline(false);
  }, []);

  useEffect(() => {
    return () => {
      cleanupConnectionResources();
    };
  }, [cleanupConnectionResources]);

  // Countdown tick
  useEffect(() => {
    if (!session?.expiresAt) {
      setSecondsLeft(0);
      return;
    }
    const updateTick = () => {
      const rem = Math.max(0, Math.floor((new Date(session.expiresAt).getTime() - Date.now()) / 1000));
      setSecondsLeft(rem);
    };
    updateTick();
    const t = setInterval(updateTick, 1000);
    return () => clearInterval(t);
  }, [session?.expiresAt]);

  // Lazy-render QR code onto <canvas> when session + nonce active
  useEffect(() => {
    if (!session || !redeemNonce || session.status !== 'WAITING_GUEST' || !qrCanvasRef.current) {
      return;
    }
    let active = true;
    const qrUrl = buildQrPairingUrl(window.location.origin, session.code, redeemNonce);
    void import('qrcode').then(QRCode => {
      if (!active || !qrCanvasRef.current) return;
      void QRCode.toCanvas(qrCanvasRef.current, qrUrl, {
        width: 196,
        margin: 1,
      });
    });
    return () => {
      active = false;
    };
  }, [session, redeemNonce]);

  const ensureWebRtcPeer = useCallback(
    (activeRole: PairRole) => {
      if (peerRef.current) return peerRef.current;
      setRtcState('connecting');

      const peer = createWebRtcTransferPeer({
        isInitiator: activeRole === 'host',
        onIceCandidate: cand => {
          if (cand.candidate) {
            signalRef.current?.send({
              type: 'ICE_CANDIDATE',
              candidate: {
                candidate: cand.candidate,
                sdpMid: cand.sdpMid,
                sdpMLineIndex: cand.sdpMLineIndex,
              },
            });
          }
        },
        onChannelStateChange: st => {
          setRtcState(st);
          if (st === 'failed' || st === 'closed') {
            setFallbackRecommended(true);
          } else if (st === 'open') {
            setFallbackRecommended(false);
          }
        },
        onReceiveProgress: p => setActiveTransfer(p),
        onReceiveComplete: item => {
          setReceivedItems(prev => [item, ...prev]);
          toast({
            variant: 'success',
            title: `Verified transfer received: ${item.name}`,
            description: `SHA-256 verified (${item.sha256.slice(0, 12)}...).`,
          });
        },
        onError: msg => {
          setErrorMsg(msg);
          setFallbackRecommended(true);
        },
      });
      peerRef.current = peer;
      return peer;
    },
    [toast]
  );

  // Open WS signaling once authenticated token is issued
  useEffect(() => {
    if (!session?.code || !pairToken || !role) return;

    const sig = connectPairSocket({
      code: session.code,
      pairToken,
      onMessage: async (msg: PairSocketServerMessage) => {
        if (msg.type === 'AUTHENTICATED' || msg.type === 'SESSION_UPDATE') {
          setSession(msg.session);
          setPeerOnline(msg.peerOnline);
          if (msg.session.status === 'REVOKED' || msg.session.status === 'EXPIRED') {
            cleanupConnectionResources();
          }
          return;
        }
        if (msg.type === 'SESSION_REVOKED') {
          setErrorMsg(msg.reason);
          setSession(prev => (prev ? { ...prev, status: 'REVOKED' } : prev));
          cleanupConnectionResources();
          return;
        }
        if (msg.type === 'PEER_DISCONNECTED') {
          setPeerOnline(false);
          setRtcState('closed');
          return;
        }
        if (msg.type === 'FALLBACK_DROP_SHARED') {
          toast({
            variant: 'info',
            title: `Peer shared Drop ${msg.dropCode}`,
            description: `Open /d/${msg.dropCode} to retrieve via server-mediated Drop.`,
          });
          return;
        }
        if (msg.type === 'ERROR') {
          setErrorMsg(msg.message);
          return;
        }
        if (msg.type === 'SDP_OFFER' && role === 'guest') {
          const peer = ensureWebRtcPeer('guest');
          const answerSdp = await peer.acceptOfferAndCreateAnswer(msg.sdp);
          sig.send({ type: 'SDP_ANSWER', sdp: answerSdp });
          while (pendingIceRef.current.length > 0) {
            await peer.addIceCandidate(pendingIceRef.current.shift()!);
          }
          return;
        }
        if (msg.type === 'SDP_ANSWER' && role === 'host') {
          const peer = peerRef.current;
          if (peer) {
            await peer.acceptAnswer(msg.sdp);
            while (pendingIceRef.current.length > 0) {
              await peer.addIceCandidate(pendingIceRef.current.shift()!);
            }
          }
          return;
        }
        if (msg.type === 'ICE_CANDIDATE') {
          const peer = peerRef.current;
          if (peer) {
            await peer.addIceCandidate(msg.candidate);
          } else {
            pendingIceRef.current.push(msg.candidate);
          }
        }
      },
      onClose: () => setPeerOnline(false),
      onError: msg => setErrorMsg(msg),
    });

    signalRef.current = sig;
    return () => {
      sig.close();
    };
  }, [session?.code, pairToken, role, cleanupConnectionResources, ensureWebRtcPeer, toast]);

  // Initiate WebRTC offer ONLY when BOTH devices confirmed and peer WS is online
  useEffect(() => {
    if (
      session?.status !== 'CONNECTED' ||
      !peerOnline ||
      !role ||
      rtcState === 'open'
    ) {
      return;
    }

    ensureWebRtcPeer(role);
    if (role === 'host' && !offerSentRef.current && peerRef.current && signalRef.current) {
      offerSentRef.current = true;
      void peerRef.current.createOfferAndAttach().then(sdp => {
        signalRef.current?.send({ type: 'SDP_OFFER', sdp });
      });
    }

    const fallbackWatchdog = setTimeout(() => {
      setRtcState(cur => {
        if (cur === 'connecting') {
          setFallbackRecommended(true);
        }
        return cur;
      });
    }, 8000);

    return () => clearTimeout(fallbackWatchdog);
  }, [session?.status, peerOnline, role, rtcState, ensureWebRtcPeer]);

  const handleRedeem = useCallback(
    async (rawCode: string, rawNonce?: string) => {
      setErrorMsg(null);
      setBusyAction(true);
      cleanupConnectionResources();
      try {
        const res = await redeemPairSession({
          code: rawCode.trim().toUpperCase(),
          redeemNonce: rawNonce?.trim() || undefined,
          guestLabel: deviceLabel.trim() || 'Paired Device',
        });
        if (!res.ok || !res.data) {
          setErrorMsg(res.error || 'Pairing failed.');
          return;
        }
        setMode('join');
        setRole('guest');
        setPairToken(res.data.guestToken);
        setSession(res.data.session);
        setRedeemNonce(null);
        setFallbackRecommended(false);
      } finally {
        setBusyAction(false);
      }
    },
    [deviceLabel, cleanupConnectionResources]
  );

  // Parse URL query ?code=...&nonce=... safely without auto-confirming consent
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const qCode = params.get('code');
    const qNonce = params.get('nonce');
    if (qCode) {
      setMode('join');
      setJoinCodeInput(qCode.toUpperCase().slice(0, 6));
      if (qNonce) {
        setJoinNonceInput(qNonce);
        void handleRedeem(qCode, qNonce);
      }
    }
  }, [handleRedeem]);

  const handleCreateSession = async () => {
    setErrorMsg(null);
    setBusyAction(true);
    cleanupConnectionResources();
    try {
      const res = await createPairSession(deviceLabel.trim() || 'Host Browser', 180);
      if (!res.ok || !res.data) {
        setErrorMsg(res.error || 'Unable to start pairing session.');
        return;
      }
      setMode('create');
      setRole('host');
      setPairToken(res.data.hostToken);
      setRedeemNonce(res.data.redeemNonce);
      setSession(res.data.session);
      setFallbackRecommended(false);
    } finally {
      setBusyAction(false);
    }
  };

  const handleConfirmPairing = async () => {
    if (!session || !pairToken) return;
    setErrorMsg(null);
    setBusyAction(true);
    try {
      const res = await confirmPairSession(session.code, pairToken);
      if (!res.ok || !res.data) {
        setErrorMsg(res.error || 'Confirmation failed.');
        return;
      }
      setSession(res.data.session);
    } finally {
      setBusyAction(false);
    }
  };

  const handleRevoke = async () => {
    if (session && pairToken) {
      await revokePairSession(session.code, pairToken);
    }
    cleanupConnectionResources();
    setSession(null);
    setPairToken(null);
    setRedeemNonce(null);
    setRole(null);
  };

  const handleSendFileP2p = async (file: File) => {
    if (!peerRef.current || rtcState !== 'open') {
      setFallbackRecommended(true);
      setErrorMsg('Direct WebRTC channel is not open. Use Server-Mediated Drop fallback below.');
      return;
    }
    const res = await peerRef.current.sendFile(file, p => setActiveTransfer(p));
    if (res.ok) {
      toast({ variant: 'success', title: `Sent "${file.name}" directly via WebRTC` });
    } else if (res.error) {
      setErrorMsg(res.error);
    }
  };

  const handleSendTextP2p = async () => {
    if (!textDraft.trim()) return;
    if (!peerRef.current || rtcState !== 'open') {
      setFallbackRecommended(true);
      setErrorMsg('Direct WebRTC channel not open. Use Server-Mediated Drop fallback.');
      return;
    }
    const res = await peerRef.current.sendText(textDraft, 'paired-note.txt', p => setActiveTransfer(p));
    if (res.ok) {
      toast({ variant: 'success', title: 'Text sent directly via WebRTC' });
      setTextDraft('');
    }
  };

  const selfConfirmed = Boolean(
    session && ((role === 'host' && session.hostConfirmed) || (role === 'guest' && session.guestConfirmed))
  );

  return (
    <div className="mx-auto max-w-5xl space-y-5 pb-16 lg:pb-6">
      <header className="rounded-2xl border border-n1-border bg-n1-surface p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-display text-xl sm:text-2xl font-bold text-n1-text-primary">
              N1 QR Device Pairing
            </h1>
            <Badge variant={rtcState === 'open' ? 'success' : 'muted'}>
              {rtcState === 'open'
                ? 'Direct P2P Connected'
                : session
                ? session.status
                : 'Ready to Pair'}
            </Badge>
          </div>
          <p className="text-xs text-n1-text-secondary">
            Short-lived single-use QR pairing with explicit two-device consent and encrypted WebRTC DataChannels (plus explicit server-mediated Drop fallback).
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5">
          <Button
            type="button"
            size="sm"
            variant={mode === 'create' ? 'primary' : 'secondary'}
            onClick={() => setMode('create')}
          >
            Host QR Code
          </Button>
          <Button
            type="button"
            size="sm"
            variant={mode === 'join' ? 'primary' : 'secondary'}
            onClick={() => setMode('join')}
          >
            Scan / Enter Code
          </Button>
          {session && (
            <Button type="button" size="sm" variant="danger" onClick={() => void handleRevoke()}>
              Revoke &amp; Disconnect
            </Button>
          )}
        </div>
      </header>

      {errorMsg && (
        <div
          role="alert"
          className="rounded-xl border border-n1-error-border bg-n1-error-soft px-4 py-2.5 text-xs text-n1-error-text flex items-center justify-between gap-2"
        >
          <span>{errorMsg}</span>
          <button type="button" onClick={() => setErrorMsg(null)} className="font-semibold">
            Dismiss
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Left: Pairing Setup & Mutual Confirmation */}
        <section className="lg:col-span-5 rounded-2xl border border-n1-border bg-n1-surface p-4 space-y-4 text-xs">
          <label className="block space-y-1">
            <span className="text-n1-text-muted font-medium">This Device Label</span>
            <input
              type="text"
              value={deviceLabel}
              onChange={e => setDeviceLabel(e.target.value.slice(0, 40))}
              aria-label="Device label"
              className="w-full rounded-lg border border-n1-border bg-n1-surface-recessed px-3 py-2 text-xs text-n1-text-primary"
            />
          </label>

          {!session && mode === 'create' && (
            <div className="space-y-3">
              <p className="text-n1-text-secondary">
                Generates a short-lived 6-character code and single-use QR nonce (expires in 3 minutes). Zero files or long-lived tokens are stored in the QR code.
              </p>
              <Button
                type="button"
                variant="primary"
                size="md"
                disabled={busyAction}
                onClick={() => void handleCreateSession()}
                className="w-full justify-center"
              >
                Generate Pairing QR &amp; Code
              </Button>
            </div>
          )}

          {!session && mode === 'join' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-n1-text-primary">Manual Code / URL Fallback</span>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => setScannerOpen(v => !v)}
                >
                  {scannerOpen ? 'Close Camera' : 'Scan QR Camera'}
                </Button>
              </div>

              {scannerOpen && (
                <QrCameraScanner
                  onClose={() => setScannerOpen(false)}
                  onDetected={raw => {
                    setScannerOpen(false);
                    const parsed = parseQrPairingInput(raw);
                    if (!parsed) {
                      setErrorMsg('Scanned QR is not a valid N1 pairing credential.');
                      return;
                    }
                    setJoinCodeInput(parsed.code);
                    if (parsed.nonce) setJoinNonceInput(parsed.nonce);
                    void handleRedeem(parsed.code, parsed.nonce);
                  }}
                />
              )}

              <form
                className="space-y-2"
                onSubmit={e => {
                  e.preventDefault();
                  void handleRedeem(joinCodeInput, joinNonceInput || undefined);
                }}
              >
                <input
                  type="text"
                  value={joinCodeInput}
                  onChange={e => setJoinCodeInput(e.target.value.toUpperCase().slice(0, 6))}
                  placeholder="6-char pairing code (e.g. 9K4P7W)"
                  aria-label="Pairing code input"
                  className="w-full rounded-lg border border-n1-border bg-n1-surface-recessed px-3 py-2 font-mono uppercase text-sm tracking-widest text-n1-text-primary"
                />
                <Button
                  type="submit"
                  variant="primary"
                  size="md"
                  disabled={busyAction || joinCodeInput.trim().length !== 6}
                  className="w-full justify-center"
                >
                  Connect with Pairing Code
                </Button>
              </form>
            </div>
          )}

          {session && (
            session.status === 'REVOKED' ? (
              <div className="space-y-3 rounded-xl border border-n1-border bg-n1-surface-recessed p-4 text-center">
                <div className="text-sm font-semibold text-n1-text-primary">Disconnected</div>
                <p className="text-xs text-n1-text-secondary">
                  This pairing session has ended. Earlier received items remain below if any were saved.
                </p>
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  onClick={() => {
                    cleanupConnectionResources();
                    setSession(null);
                    setPairToken(null);
                    setRedeemNonce(null);
                    setRole(null);
                  }}
                >
                  Pair again
                </Button>
              </div>
            ) : (
            <div className="space-y-3 rounded-xl border border-n1-border bg-n1-surface-recessed p-3.5">
              <div className="flex items-center justify-between">
                <span className="font-mono text-lg font-bold tracking-widest text-n1-text-primary">
                  {session.code}
                </span>
                <Badge variant={secondsLeft > 30 ? 'muted' : 'warning'}>
                  Expires {Math.floor(secondsLeft / 60)}:{String(secondsLeft % 60).padStart(2, '0')}
                </Badge>
              </div>

              {role === 'host' && redeemNonce && session.status === 'WAITING_GUEST' && (
                <div className="flex flex-col items-center gap-2 rounded-xl bg-white p-3 text-center">
                  <canvas ref={qrCanvasRef} aria-label="Device pairing QR code" />
                  <span className="text-[11px] font-mono text-slate-700 break-all">
                    Single-use pairing link ready (expires automatically)
                  </span>
                </div>
              )}

              <div className="space-y-1 text-[11px] text-n1-text-secondary">
                <div>Host: <strong className="text-n1-text-primary">{session.hostLabel}</strong> {session.hostConfirmed ? '✓ Confirmed' : '(waiting to confirm)'}</div>
                <div>Guest: <strong className="text-n1-text-primary">{session.guestLabel || 'Waiting for other device...'}</strong> {session.guestConfirmed ? '✓ Confirmed' : ''}</div>
                <div>Connection: {peerOnline ? 'Online' : 'Waiting'} · Direct transfer: <strong>{rtcState}</strong></div>
              </div>

              {session.status === 'PENDING_CONFIRMATION' && !selfConfirmed && (
                <Button
                  type="button"
                  variant="primary"
                  size="md"
                  disabled={busyAction}
                  onClick={() => void handleConfirmPairing()}
                  className="w-full justify-center"
                >
                  Confirm Pairing on This Device
                </Button>
              )}

              {session.status === 'PENDING_CONFIRMATION' && selfConfirmed && (
                <div className="rounded-lg border border-n1-accent-border bg-n1-accent-soft px-3 py-2 text-n1-accent-text">
                  You confirmed. Waiting for the other device to click Confirm...
                </div>
              )}
            </div>
            )
          )}
        </section>

        {/* Right: Transfer Controls, Progress, Fallback & Received Assets */}
        <section className="lg:col-span-7 space-y-4 text-xs">
          <div className="rounded-2xl border border-n1-border bg-n1-surface p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-semibold text-sm text-n1-text-primary">
                Transfer Workspace ({queuedFiles.length} queued file(s))
              </h2>
              <div className="flex gap-1.5">
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  className="hidden"
                  onChange={e => {
                    const list = Array.from(e.target.files ?? []);
                    e.target.value = '';
                    if (list.length > 0) setQueuedFiles(prev => [...prev, ...list]);
                  }}
                />
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => fileInputRef.current?.click()}
                >
                  + Select Files
                </Button>
              </div>
            </div>

            {queuedFiles.length > 0 && (
              <ul className="space-y-1.5">
                {queuedFiles.map((file, i) => (
                  <li
                    key={`${file.name}-${i}`}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-n1-border bg-n1-surface-recessed px-3 py-2"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-medium text-n1-text-primary">{file.name}</div>
                      <div className="font-mono text-[10px] text-n1-text-muted">
                        {formatBytes(file.size)}
                      </div>
                    </div>
                    <div className="flex gap-1.5">
                      <Button
                        type="button"
                        size="sm"
                        variant="primary"
                        disabled={rtcState !== 'open'}
                        onClick={() => void handleSendFileP2p(file)}
                      >
                        Send Direct P2P
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          setQueuedFiles(prev => prev.filter((_, idx) => idx !== i))
                        }
                      >
                        Remove
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            )}

            <div className="space-y-2 pt-2 border-t border-n1-border">
              <textarea
                rows={3}
                value={textDraft}
                onChange={e => setTextDraft(e.target.value)}
                placeholder="Type or stage text/code snippet to transfer directly after pairing confirmation..."
                aria-label="Pair text message input"
                className="w-full rounded-xl border border-n1-border bg-n1-surface-recessed p-2.5 font-mono text-xs text-n1-text-primary"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="primary"
                  disabled={!textDraft.trim() || rtcState !== 'open'}
                  onClick={() => void handleSendTextP2p()}
                >
                  Send Text Directly (WebRTC)
                </Button>

                <Button
                  type="button"
                  size="sm"
                  variant={fallbackRecommended ? 'secondary' : 'ghost'}
                  disabled={queuedFiles.length === 0 && !textDraft.trim()}
                  onClick={async () => {
                    if (queuedFiles.length > 0) {
                      const res = await dispatchFilesToDropStaging({
                        sourceOwner: 'pair-fallback',
                        files: queuedFiles,
                        title: 'Pair Drop Fallback',
                        router,
                      });
                      if (!res.ok && res.message) setErrorMsg(res.message);
                    } else if (textDraft.trim()) {
                      await dispatchTextToDropStaging({
                        sourceOwner: 'pair-fallback',
                        textPayload: textDraft,
                        title: 'Pair Text Fallback',
                        router,
                      });
                    }
                  }}
                >
                  Fallback: Server-Mediated Drop
                </Button>
              </div>
              {fallbackRecommended && (
                <p className="text-[11px] text-n1-warning-text">
                  Direct peer-to-peer WebRTC channel is currently unavailable (strict NAT/firewall or unconfirmed peer). You can stage your payload via Server-Mediated N1 Drop (subject to 50 MB/file, 200 MB/10-file limits).
                </p>
              )}
            </div>

            {activeTransfer && (
              <div className="rounded-xl border border-n1-border bg-n1-surface-recessed p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-medium text-n1-text-primary">
                    {activeTransfer.direction === 'send' ? 'Sending' : 'Receiving'}: {activeTransfer.name}
                  </span>
                  <span className="font-mono text-[11px]">
                    {activeTransfer.percent}% ({activeTransfer.status})
                  </span>
                </div>
                <ProgressBar value={activeTransfer.percent} />
                {activeTransfer.status === 'active' && activeTransfer.direction === 'send' && (
                  <Button
                    type="button"
                    size="sm"
                    variant="danger"
                    onClick={() => peerRef.current?.cancelActiveTransfer()}
                  >
                    Cancel Transfer
                  </Button>
                )}
              </div>
            )}
          </div>

          {receivedItems.length > 0 && (
            <div className="rounded-2xl border border-n1-success-border bg-n1-surface p-4 space-y-2.5">
              <h2 className="font-semibold text-sm text-n1-text-primary">
                Received &amp; SHA-256 Verified ({receivedItems.length})
              </h2>
              <ul className="space-y-2">
                {receivedItems.map(item => (
                  <li
                    key={item.id}
                    className="rounded-xl border border-n1-border bg-n1-surface-recessed p-3 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-semibold text-n1-text-primary">{item.name}</span>
                        <span className="ml-2 font-mono text-[10px] text-n1-text-muted">
                          {formatBytes(item.sizeBytes)} · sha256:{item.sha256.slice(0, 10)}
                        </span>
                      </div>
                      <Badge variant="success">Integrity Verified</Badge>
                    </div>
                    {item.kind === 'text' && item.textContent && (
                      <pre className="rounded-lg border border-n1-border bg-n1-surface p-2 font-mono text-[11px] overflow-x-auto max-h-36">
                        {item.textContent}
                      </pre>
                    )}
                    <div className="flex flex-wrap gap-1.5">
                      {item.file && (
                        <>
                          <Button
                            type="button"
                            size="sm"
                            variant="primary"
                            onClick={() => {
                              const url = URL.createObjectURL(item.file!);
                              const a = document.createElement('a');
                              a.href = url;
                              a.download = item.name;
                              a.click();
                              setTimeout(() => URL.revokeObjectURL(url), 4000);
                            }}
                          >
                            Download
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="secondary"
                            onClick={async () => {
                              const res = await handoffStore.dispatchToTool({
                                sourceOwner: 'pair-receive',
                                targetSlug: LENS_INSPECTOR_TARGET,
                                kind: 'file',
                                title: item.name,
                                files: [item.file!],
                                mode: 'standalone',
                              });
                              if (res.ok) router.push('/inspect');
                            }}
                          >
                            N1 Lens
                          </Button>
                          {item.mimeType.startsWith('image/') && (
                            <Button
                              type="button"
                              size="sm"
                              variant="secondary"
                              onClick={async () => {
                                const res = await handoffStore.dispatchToTool({
                                  sourceOwner: 'pair-receive',
                                  targetSlug: IMAGE_STUDIO_TARGET,
                                  kind: 'file',
                                  title: item.name,
                                  files: [item.file!],
                                  mode: 'standalone',
                                });
                                if (res.ok) router.push('/studio/image');
                              }}
                            >
                              Image Studio
                            </Button>
                          )}
                          {item.mimeType === 'application/pdf' && (
                            <Button
                              type="button"
                              size="sm"
                              variant="secondary"
                              onClick={async () => {
                                const res = await handoffStore.dispatchToTool({
                                  sourceOwner: 'pair-receive',
                                  targetSlug: PDF_STUDIO_TARGET,
                                  kind: 'file',
                                  title: item.name,
                                  files: [item.file!],
                                  mode: 'standalone',
                                });
                                if (res.ok) router.push('/studio/pdf');
                              }}
                            >
                              PDF Studio
                            </Button>
                          )}
                        </>
                      )}
                      {item.kind === 'text' && item.textContent && (
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          onClick={() => {
                            const res = clipboardStore.addTextItem({
                              title: item.name,
                              text: item.textContent!,
                              type: 'text',
                              source: 'tool-output',
                              sourceLabel: 'QR Pair',
                            });
                            if (res.ok) openClipboardDrawer();
                          }}
                        >
                          Save to Clipboard
                        </Button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
