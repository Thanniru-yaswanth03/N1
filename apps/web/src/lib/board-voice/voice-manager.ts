'use client';

import type {
  BoardVoiceIceCandidatePayload,
  BoardVoiceParticipantState,
  BoardVoiceSignalType,
} from '@n1/shared';
import { buildVoiceIceConfig } from './ice-config';

export type PeerVoiceConnectionState =
  | 'new'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'failed'
  | 'disconnected';

export interface VoiceManagerCallbacks {
  onSendSignal: (
    targetUserId: string,
    signalType: BoardVoiceSignalType,
    payload: { sdp?: string; candidate?: BoardVoiceIceCandidatePayload }
  ) => void;
  onPeerStateChange: (peerUserId: string, state: PeerVoiceConnectionState) => void;
  onSpeakingChange: (userId: string, speaking: boolean) => void;
  onAutoplayBlocked: (blocked: boolean) => void;
  onError: (message: string) => void;
}

interface PeerEntry {
  userId: string;
  pc: RTCPeerConnection;
  audioEl: HTMLAudioElement;
  polite: boolean;
  initialNegotiationDone: boolean;
  makingOffer: boolean;
  ignoreOffer: boolean;
  isSettingRemoteAnswerPending: boolean;
  queuedCandidates: RTCIceCandidateInit[];
  reconnectAttempts: number;
  reconnectTimer: ReturnType<typeof setTimeout> | null;
  volume: number;
  remoteMuted: boolean;
  remoteStream: MediaStream | null;
  remoteTrackId: string | null;
  speaking: boolean;
}

const MAX_RECONNECT_ATTEMPTS = 3;
const SPEAKING_THRESHOLD = 0.032;
const REMOTE_AUDIO_LEVEL_THRESHOLD = 0.04;
const SPEAKING_POLL_MS = 160;

/**
 * Standard voice-call microphone constraints for desktop, Android Chrome, and iOS Safari.
 * Requests mono capture so stereo/dual-mic arrays do not degrade browser AEC/NS pipelines.
 * Keeps autoGainControl enabled by default so quiet built-in laptop/phone mics remain audible.
 */
export const VOICE_AUDIO_CONSTRAINTS: MediaTrackConstraints = {
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true,
  channelCount: { ideal: 1 },
};

export interface AppliedMicrophoneSettings {
  echoCancellation?: boolean;
  noiseSuppression?: boolean;
  autoGainControl?: boolean;
  channelCount?: number;
  sampleRate?: number;
}

export function mapMicrophoneErrorMessage(err: unknown): string {
  if (typeof window !== 'undefined' && !window.isSecureContext) {
    return 'Microphone access requires HTTPS (or localhost). You can still join Listen-only.';
  }
  const e = err as { name?: string; message?: string };
  switch (e?.name) {
    case 'NotAllowedError':
    case 'PermissionDeniedError':
      return 'Microphone permission was denied. Allow mic access in browser settings or stay in Listen-only mode.';
    case 'NotFoundError':
    case 'DevicesNotFoundError':
      return 'No microphone was found on this device. You can still join Listen-only.';
    case 'NotReadableError':
    case 'TrackStartError':
      return 'Your microphone is already in use by another app or tab. Close it and try again, or stay in Listen-only mode.';
    case 'AbortError':
      return 'Microphone request was dismissed. Try again or stay in Listen-only mode.';
    case 'SecurityError':
      return 'Browser security settings blocked microphone access. You can still join Listen-only.';
    default:
      return e?.message || 'Could not access microphone. You can still join Listen-only.';
  }
}

export function isWebRtcVoiceSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof RTCPeerConnection !== 'undefined' &&
    typeof navigator !== 'undefined'
  );
}

/**
 * Browser-native WebRTC P2P mesh voice manager (max 4 remote peers / 5 total participants).
 *
 * - Audio-only getUserMedia with echo cancellation, noise suppression, auto gain control.
 * - Never auto-requests mic on board join or in listen-only mode.
 * - Uses deterministic Perfect Negotiation + ICE candidate buffering.
 * - Never persists audio, SDP, ICE, or streams to any storage.
 */
export class BoardVoiceManager {
  private selfUserId: string;
  private callbacks: VoiceManagerCallbacks;
  private iceServers: RTCIceServer[];
  private peers = new Map<string, PeerEntry>();
  private pendingSignals = new Map<
    string,
    Array<{ signalType: BoardVoiceSignalType; payload: { sdp?: string; candidate?: BoardVoiceIceCandidatePayload } }>
  >();
  private peerVolumes = new Map<string, number>();
  private localStream: MediaStream | null = null;
  private audioCtx: AudioContext | null = null;
  private localAnalyser: AnalyserNode | null = null;
  private localSource: MediaStreamAudioSourceNode | null = null;
  private localSpeaking = false;
  private micRequestId = 0;
  private appliedMicSettings: AppliedMicrophoneSettings | null = null;
  private speakingTimer: ReturnType<typeof setInterval> | null = null;
  private audioContainer: HTMLDivElement | null = null;
  private disposed = false;

  constructor(
    selfUserId: string,
    callbacks: VoiceManagerCallbacks,
    iceServers?: RTCIceServer[]
  ) {
    this.selfUserId = selfUserId;
    this.callbacks = callbacks;
    this.iceServers = iceServers ?? buildVoiceIceConfig().iceServers;

    if (typeof document !== 'undefined') {
      const container = document.createElement('div');
      container.setAttribute('data-n1-voice-audio', 'true');
      container.style.display = 'none';
      document.body.appendChild(container);
      this.audioContainer = container;
    }
  }

  public getHasLocalMicTrack(): boolean {
    return Boolean(this.localStream && this.localStream.getAudioTracks().some(t => t.readyState === 'live'));
  }

  public getAppliedMicrophoneSettings(): AppliedMicrophoneSettings | null {
    return this.appliedMicSettings ? { ...this.appliedMicSettings } : null;
  }

  public async listAudioInputs(): Promise<MediaDeviceInfo[]> {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) {
      return [];
    }
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      return devices.filter(d => d.kind === 'audioinput');
    } catch {
      return [];
    }
  }

  /**
   * Explicitly requests audio-only microphone access following user gesture.
   * Starts with track.enabled = false (muted) so callers never accidentally broadcast.
   */
  public async acquireMicrophone(deviceId?: string): Promise<MediaStream> {
    if (this.disposed) throw new Error('Voice session already closed.');
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      throw new Error('This browser does not support microphone capture. Try Listen-only mode.');
    }

    const requestId = ++this.micRequestId;
    const constraints: MediaStreamConstraints = {
      video: false,
      audio: {
        ...VOICE_AUDIO_CONSTRAINTS,
        ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
      },
    };

    const newStream = await navigator.mediaDevices.getUserMedia(constraints);
    // Abort and immediately release tracks if disposed or superseded by a newer mic request
    if (this.disposed || requestId !== this.micRequestId) {
      newStream.getTracks().forEach(t => {
        t.enabled = false;
        try {
          t.stop();
        } catch {
          // ignore
        }
      });
      throw new Error('Microphone request was cancelled.');
    }

    const audioTrack = newStream.getAudioTracks()[0];
    if (!audioTrack) {
      newStream.getTracks().forEach(t => t.stop());
      throw new Error('No audio track was returned by the microphone.');
    }

    // Record actual browser-applied settings for diagnostics (never records audio)
    try {
      const s = audioTrack.getSettings();
      this.appliedMicSettings = {
        echoCancellation: s.echoCancellation,
        noiseSuppression: s.noiseSuppression,
        autoGainControl: s.autoGainControl,
        channelCount: s.channelCount,
        sampleRate: s.sampleRate,
      };
    } catch {
      this.appliedMicSettings = null;
    }

    // Always start muted until caller explicitly unmutes
    audioTrack.enabled = false;

    // Handle microphone unplug / revocation gracefully
    audioTrack.onended = () => {
      if (!this.disposed) {
        this.callbacks.onSpeakingChange(this.selfUserId, false);
        this.callbacks.onError('Microphone was disconnected or stopped. You are now muted.');
      }
    };

    // Release previous stream tracks cleanly
    this.releaseLocalMicrophone();
    this.localStream = newStream;
    this.attachLocalAnalyser(newStream);

    // Hot-swap audio track on all active peer connections without creating duplicate transceivers
    for (const entry of this.peers.values()) {
      const transceiver = entry.pc
        .getTransceivers()
        .find(
          t =>
            t.sender?.track?.kind === 'audio' ||
            t.receiver?.track?.kind === 'audio'
        );
      if (transceiver) {
        try {
          if (transceiver.direction === 'recvonly') {
            transceiver.direction = 'sendrecv';
          } else if (transceiver.direction === 'inactive') {
            transceiver.direction = 'sendonly';
          }
        } catch {
          // ignore if direction cannot change in current signalingState
        }
        await transceiver.sender.replaceTrack(audioTrack).catch(() => {});
      } else if (!entry.polite || entry.initialNegotiationDone) {
        // Only create a new transceiver if none exists AND we are initiator or post-initial answer
        try {
          const t = entry.pc.addTransceiver('audio', { direction: 'sendrecv' });
          await t.sender.replaceTrack(audioTrack).catch(() => {});
        } catch {
          // Ignore if already closed
        }
      }
    }

    return newStream;
  }

  public setLocalMuted(muted: boolean): void {
    if (!this.localStream) return;
    for (const track of this.localStream.getAudioTracks()) {
      track.enabled = !muted;
    }
    if (muted) {
      if (this.localSpeaking) {
        this.localSpeaking = false;
        this.callbacks.onSpeakingChange(this.selfUserId, false);
      }
      if (this.audioCtx && this.audioCtx.state === 'running') {
        void this.audioCtx.suspend().catch(() => {});
      }
    } else if (this.audioCtx && this.audioCtx.state === 'suspended') {
      void this.audioCtx.resume().catch(() => {});
    }
  }

  public releaseLocalMicrophone(): void {
    this.appliedMicSettings = null;
    if (this.localSource) {
      try {
        this.localSource.disconnect();
      } catch {
        // ignore
      }
      this.localSource = null;
    }
    this.localAnalyser = null;
    if (this.audioCtx && this.audioCtx.state === 'running') {
      void this.audioCtx.suspend().catch(() => {});
    }

    if (this.localStream) {
      for (const track of this.localStream.getAudioTracks()) {
        track.onended = null;
        track.enabled = false;
        try {
          track.stop();
        } catch {
          // ignore
        }
      }
      for (const track of this.localStream.getTracks()) {
        try {
          track.stop();
        } catch {
          // ignore
        }
      }
      this.localStream = null;
    }

    for (const entry of this.peers.values()) {
      const transceiver = entry.pc
        .getTransceivers()
        .find(
          t =>
            t.sender?.track?.kind === 'audio' ||
            t.receiver?.track?.kind === 'audio'
        );
      if (transceiver) {
        try {
          if (transceiver.direction === 'sendrecv') {
            transceiver.direction = 'recvonly';
          }
        } catch {
          // ignore
        }
        void transceiver.sender.replaceTrack(null).catch(() => {});
      }
    }

    if (this.localSpeaking) {
      this.localSpeaking = false;
      this.callbacks.onSpeakingChange(this.selfUserId, false);
    }
  }

  public setPeerVolume(peerUserId: string, volume01: number): void {
    const clamped = Math.max(0, Math.min(1, volume01));
    this.peerVolumes.set(peerUserId, clamped);
    const peer = this.peers.get(peerUserId);
    if (peer) {
      peer.volume = clamped;
      peer.audioEl.volume = clamped;
    }
  }

  public unlockAudioPlayback(): void {
    let anyBlocked = false;
    for (const peer of this.peers.values()) {
      if (peer.audioEl.srcObject) {
        peer.audioEl.play().catch(() => {
          anyBlocked = true;
        });
      }
    }
    this.callbacks.onAutoplayBlocked(anyBlocked);
  }

  /**
   * Synchronizes active RTCPeerConnections strictly with the authoritative room voice roster.
   * Closes stale peers immediately and suppresses audio for muted/listen-only/restricted peers.
   */
  public syncParticipants(participants: BoardVoiceParticipantState[]): void {
    if (this.disposed) return;

    const remoteMap = new Map<string, BoardVoiceParticipantState>();
    for (const p of participants) {
      if (p.userId !== this.selfUserId) {
        remoteMap.set(p.userId, p);
      }
    }

    // 1. Close connections for departed/removed peers
    for (const peerId of Array.from(this.peers.keys())) {
      if (!remoteMap.has(peerId)) {
        this.closePeer(peerId);
      }
    }

    // 2. Ensure connection exists for every current remote peer & apply authoritative mute suppression
    for (const [peerId, pState] of remoteMap.entries()) {
      let entry = this.peers.get(peerId);
      let created = false;
      if (!entry) {
        entry = this.createPeer(peerId);
        created = true;
      }
      const shouldSuppress = Boolean(pState.muted || pState.listenOnly || pState.speakRestricted);
      entry.remoteMuted = shouldSuppress;
      entry.audioEl.muted = shouldSuppress;
      if (shouldSuppress && entry.speaking) {
        entry.speaking = false;
        this.callbacks.onSpeakingChange(peerId, false);
      }
      if (created) {
        const queued = this.pendingSignals.get(peerId);
        if (queued && queued.length > 0) {
          this.pendingSignals.delete(peerId);
          for (const sig of queued) {
            void this.handleSignal(peerId, sig.signalType, sig.payload);
          }
        }
      }
    }

    this.ensureSpeakingMonitor();
  }

  public async handleSignal(
    fromUserId: string,
    signalType: BoardVoiceSignalType,
    payload: { sdp?: string; candidate?: BoardVoiceIceCandidatePayload }
  ): Promise<void> {
    if (this.disposed || fromUserId === this.selfUserId) return;
    const entry = this.peers.get(fromUserId);
    if (!entry) {
      // Buffer early signals arriving just before the updated VOICE_STATE creates the PeerEntry
      const buf = this.pendingSignals.get(fromUserId) ?? [];
      if (buf.length < 32) {
        buf.push({ signalType, payload });
        this.pendingSignals.set(fromUserId, buf);
      }
      return;
    }

    try {
      if (signalType === 'offer' || signalType === 'answer') {
        if (!payload.sdp) return;
        const desc: RTCSessionDescriptionInit = { type: signalType, sdp: payload.sdp };
        const readyForOffer =
          !entry.makingOffer &&
          (entry.pc.signalingState === 'stable' || entry.isSettingRemoteAnswerPending);
        const offerCollision = signalType === 'offer' && !readyForOffer;

        entry.ignoreOffer = !entry.polite && offerCollision;
        if (entry.ignoreOffer) return;

        entry.isSettingRemoteAnswerPending = signalType === 'answer';
        await entry.pc.setRemoteDescription(desc);
        entry.isSettingRemoteAnswerPending = false;
        if (signalType === 'answer') {
          entry.initialNegotiationDone = true;
        }

        // Flush buffered ICE candidates now that remoteDescription is set
        while (entry.queuedCandidates.length > 0) {
          const cand = entry.queuedCandidates.shift();
          if (cand) {
            await entry.pc.addIceCandidate(cand).catch(() => {});
          }
        }

        if (signalType === 'offer') {
          // Reuse the single audio transceiver created by setRemoteDescription(offer)
          const audioTransceiver = entry.pc
            .getTransceivers()
            .find(
              t =>
                t.receiver?.track?.kind === 'audio' ||
                t.sender?.track?.kind === 'audio'
            );
          const localTrack = this.localStream?.getAudioTracks()[0] ?? null;
          if (audioTransceiver) {
            try {
              if (localTrack) {
                audioTransceiver.direction = 'sendrecv';
                await audioTransceiver.sender.replaceTrack(localTrack).catch(() => {});
              } else {
                audioTransceiver.direction = 'recvonly';
                await audioTransceiver.sender.replaceTrack(null).catch(() => {});
              }
            } catch {
              // ignore direction update errors in transitional states
            }
          }
          await entry.pc.setLocalDescription();
          entry.initialNegotiationDone = true;
          if (entry.pc.localDescription?.sdp) {
            this.callbacks.onSendSignal(fromUserId, 'answer', {
              sdp: entry.pc.localDescription.sdp,
            });
          }
        }
      } else if (signalType === 'ice-candidate' && payload.candidate) {
        if (entry.ignoreOffer) return;
        const candInit: RTCIceCandidateInit = {
          candidate: payload.candidate.candidate,
          sdpMid: payload.candidate.sdpMid ?? undefined,
          sdpMLineIndex: payload.candidate.sdpMLineIndex ?? undefined,
          usernameFragment: payload.candidate.usernameFragment ?? undefined,
        };
        if (entry.pc.remoteDescription && entry.pc.remoteDescription.type) {
          await entry.pc.addIceCandidate(candInit).catch(() => {});
        } else if (entry.queuedCandidates.length < 64) {
          entry.queuedCandidates.push(candInit);
        }
      }
    } catch {
      entry.isSettingRemoteAnswerPending = false;
      this.callbacks.onPeerStateChange(fromUserId, 'reconnecting');
    }
  }

  public retryPeer(peerUserId: string): void {
    const entry = this.peers.get(peerUserId);
    if (!entry || this.disposed) return;
    entry.reconnectAttempts = 0;
    this.triggerIceRestart(entry);
  }

  public dispose(): void {
    this.disposed = true;
    if (this.speakingTimer) {
      clearInterval(this.speakingTimer);
      this.speakingTimer = null;
    }
    this.releaseLocalMicrophone();
    for (const peerId of Array.from(this.peers.keys())) {
      this.closePeer(peerId);
    }
    this.peers.clear();
    this.pendingSignals.clear();
    if (this.audioCtx) {
      void this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
    }
    if (this.audioContainer) {
      this.audioContainer.remove();
      this.audioContainer = null;
    }
  }

  private ensureAudioContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.audioCtx) {
      const Ctor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return null;
      try {
        this.audioCtx = new Ctor();
      } catch {
        return null;
      }
    }
    if (this.audioCtx.state === 'suspended') {
      void this.audioCtx.resume().catch(() => {});
    }
    return this.audioCtx;
  }

  private attachLocalAnalyser(stream: MediaStream): void {
    const ctx = this.ensureAudioContext();
    if (!ctx) return;
    try {
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.6;
      // Intentionally NEVER connect analyser to ctx.destination (zero local monitoring/echo)
      source.connect(analyser);
      this.localSource = source;
      this.localAnalyser = analyser;
      // Start suspended since microphone always begins muted
      if (ctx.state === 'running') {
        void ctx.suspend().catch(() => {});
      }
      this.ensureSpeakingMonitor();
    } catch {
      this.localAnalyser = null;
    }
  }

  private getRemoteSpeakingLevel(entry: PeerEntry): number {
    try {
      const receivers = entry.pc.getReceivers();
      for (const receiver of receivers) {
        if (receiver.track?.kind !== 'audio') continue;
        if (typeof receiver.getSynchronizationSources === 'function') {
          const sources = receiver.getSynchronizationSources();
          if (sources && sources.length > 0) {
            const level = sources[0]?.audioLevel ?? 0;
            if (level > 0) return level;
          }
        }
      }
    } catch {
      // ignore if browser does not expose synchronization sources
    }
    return 0;
  }

  private computeRmsLevel(analyser: AnalyserNode): number {
    const data = new Uint8Array(analyser.fftSize);
    analyser.getByteTimeDomainData(data);
    let sumSq = 0;
    for (let i = 0; i < data.length; i++) {
      const norm = (data[i]! - 128) / 128;
      sumSq += norm * norm;
    }
    return Math.sqrt(sumSq / data.length);
  }

  private ensureSpeakingMonitor(): void {
    if (this.speakingTimer || this.disposed) return;
    this.speakingTimer = setInterval(() => {
      if (this.disposed) return;

      // Local mic level
      if (this.localAnalyser && this.localStream?.getAudioTracks().some(t => t.enabled && t.readyState === 'live')) {
        const speaking = this.computeRmsLevel(this.localAnalyser) > SPEAKING_THRESHOLD;
        if (speaking !== this.localSpeaking) {
          this.localSpeaking = speaking;
          this.callbacks.onSpeakingChange(this.selfUserId, speaking);
        }
      } else if (this.localSpeaking) {
        this.localSpeaking = false;
        this.callbacks.onSpeakingChange(this.selfUserId, false);
      }

      // Remote peer levels via native WebRTC RTCRtpReceiver.getSynchronizationSources()
      // (avoids routing remote WebRTC streams into AudioContext, protecting OS/iOS AEC)
      for (const entry of this.peers.values()) {
        if (entry.remoteMuted || entry.pc.connectionState !== 'connected') {
          if (entry.speaking) {
            entry.speaking = false;
            this.callbacks.onSpeakingChange(entry.userId, false);
          }
          continue;
        }
        const speaking = this.getRemoteSpeakingLevel(entry) > REMOTE_AUDIO_LEVEL_THRESHOLD;
        if (speaking !== entry.speaking) {
          entry.speaking = speaking;
          this.callbacks.onSpeakingChange(entry.userId, speaking);
        }
      }
    }, SPEAKING_POLL_MS);
  }

  private createPeer(peerUserId: string): PeerEntry {
    const pc = new RTCPeerConnection({ iceServers: this.iceServers });
    const audioEl = document.createElement('audio');
    audioEl.autoplay = true;
    (audioEl as HTMLAudioElement & { playsInline?: boolean }).playsInline = true;
    audioEl.setAttribute('playsinline', 'true');
    const savedVol = this.peerVolumes.get(peerUserId) ?? 1;
    audioEl.volume = savedVol;
    this.audioContainer?.appendChild(audioEl);

    const entry: PeerEntry = {
      userId: peerUserId,
      pc,
      audioEl,
      polite: this.selfUserId < peerUserId,
      initialNegotiationDone: false,
      makingOffer: false,
      ignoreOffer: false,
      isSettingRemoteAnswerPending: false,
      queuedCandidates: [],
      reconnectAttempts: 0,
      reconnectTimer: null,
      volume: savedVol,
      remoteMuted: true,
      remoteStream: null,
      remoteTrackId: null,
      speaking: false,
    };

    this.peers.set(peerUserId, entry);
    this.callbacks.onPeerStateChange(peerUserId, 'connecting');

    // Only the deterministic initiator (impolite peer) creates the single audio transceiver eagerly.
    // The polite answerer reuses the exact transceiver created by setRemoteDescription(offer),
    // preventing duplicate Unified Plan audio transceivers during Listen-only or mixed joins.
    if (!entry.polite) {
      const localTrack = this.localStream?.getAudioTracks()[0] ?? null;
      try {
        const t = pc.addTransceiver('audio', {
          direction: localTrack ? 'sendrecv' : 'recvonly',
        });
        if (localTrack) {
          void t.sender.replaceTrack(localTrack).catch(() => {});
        }
      } catch {
        // ignore if unsupported
      }
    }

    pc.onicecandidate = event => {
      if (event.candidate && !this.disposed) {
        this.callbacks.onSendSignal(peerUserId, 'ice-candidate', {
          candidate: {
            candidate: event.candidate.candidate,
            sdpMid: event.candidate.sdpMid,
            sdpMLineIndex: event.candidate.sdpMLineIndex,
            usernameFragment: event.candidate.usernameFragment,
          },
        });
      }
    };

    pc.ontrack = event => {
      if (this.disposed || event.track.kind !== 'audio') return;
      // Prevent duplicate audio binding / playback stutter when renegotiation re-fires ontrack
      // for the same live remote audio track.
      if (entry.remoteTrackId === event.track.id && entry.audioEl.srcObject) {
        entry.audioEl.muted = entry.remoteMuted;
        entry.audioEl.volume = entry.volume;
        return;
      }
      if (entry.audioEl.srcObject) {
        try {
          entry.audioEl.pause();
          entry.audioEl.srcObject = null;
        } catch {
          // ignore
        }
      }
      const stream = event.streams[0] ?? new MediaStream([event.track]);
      entry.remoteStream = stream;
      entry.remoteTrackId = event.track.id;
      entry.audioEl.srcObject = stream;
      entry.audioEl.muted = entry.remoteMuted;
      entry.audioEl.volume = entry.volume;
      entry.audioEl
        .play()
        .then(() => this.callbacks.onAutoplayBlocked(false))
        .catch(() => this.callbacks.onAutoplayBlocked(true));
    };

    pc.onnegotiationneeded = async () => {
      if (this.disposed || entry.pc.signalingState === 'closed') return;
      // Avoid initial offer glare across multi-peer mesh: the deterministic initiator (impolite peer)
      // opens initial SDP negotiation; once connected/answered, either side may renegotiate.
      if (!entry.initialNegotiationDone && entry.polite) {
        return;
      }
      try {
        entry.makingOffer = true;
        await pc.setLocalDescription();
        if (pc.localDescription?.sdp) {
          this.callbacks.onSendSignal(peerUserId, 'offer', {
            sdp: pc.localDescription.sdp,
          });
        }
      } catch {
        // handled on reconnect
      } finally {
        entry.makingOffer = false;
      }
    };

    pc.onconnectionstatechange = () => {
      if (this.disposed) return;
      const s = pc.connectionState;
      if (s === 'connected') {
        entry.reconnectAttempts = 0;
        if (entry.reconnectTimer) {
          clearTimeout(entry.reconnectTimer);
          entry.reconnectTimer = null;
        }
        this.callbacks.onPeerStateChange(peerUserId, 'connected');
      } else if (s === 'connecting' || s === 'new') {
        this.callbacks.onPeerStateChange(peerUserId, 'connecting');
      } else if (s === 'disconnected' || s === 'failed') {
        this.scheduleReconnect(entry);
      } else if (s === 'closed') {
        this.callbacks.onPeerStateChange(peerUserId, 'disconnected');
      }
    };

    return entry;
  }

  private scheduleReconnect(entry: PeerEntry): void {
    if (this.disposed || entry.reconnectTimer) return;
    if (entry.reconnectAttempts >= MAX_RECONNECT_ATTEMPTS) {
      this.callbacks.onPeerStateChange(entry.userId, 'failed');
      return;
    }
    entry.reconnectAttempts++;
    this.callbacks.onPeerStateChange(entry.userId, 'reconnecting');
    const delayMs = 800 * Math.pow(2, entry.reconnectAttempts - 1);
    entry.reconnectTimer = setTimeout(() => {
      entry.reconnectTimer = null;
      this.triggerIceRestart(entry);
    }, delayMs);
  }

  private triggerIceRestart(entry: PeerEntry): void {
    if (this.disposed || entry.pc.signalingState === 'closed') return;
    try {
      entry.pc.restartIce();
    } catch {
      this.callbacks.onPeerStateChange(entry.userId, 'failed');
    }
  }

  private closePeer(peerUserId: string): void {
    const entry = this.peers.get(peerUserId);
    if (!entry) return;
    this.peers.delete(peerUserId);
    if (entry.reconnectTimer) {
      clearTimeout(entry.reconnectTimer);
      entry.reconnectTimer = null;
    }
    entry.remoteStream = null;
    entry.remoteTrackId = null;
    try {
      entry.pc.onicecandidate = null;
      entry.pc.ontrack = null;
      entry.pc.onnegotiationneeded = null;
      entry.pc.onconnectionstatechange = null;
      entry.pc.close();
    } catch {
      // ignore
    }
    try {
      entry.audioEl.pause();
      entry.audioEl.srcObject = null;
      entry.audioEl.remove();
    } catch {
      // ignore
    }
    this.callbacks.onSpeakingChange(peerUserId, false);
    this.callbacks.onPeerStateChange(peerUserId, 'disconnected');
  }
}
