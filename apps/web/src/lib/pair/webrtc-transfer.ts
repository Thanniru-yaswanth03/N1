'use client';

const CHUNK_SIZE_BYTES = 32 * 1024;
const HIGH_WATER_MARK = 256 * 1024;
const MAX_P2P_RECEIVE_BYTES = 100 * 1024 * 1024; // 100 MB safety cap

export interface TransferProgress {
  transferId: string;
  direction: 'send' | 'receive';
  name: string;
  bytesDone: number;
  totalBytes: number;
  percent: number;
  status: 'active' | 'completed' | 'cancelled' | 'error';
  errorMessage?: string;
}

export interface ReceivedPairPayload {
  id: string;
  kind: 'file' | 'text';
  name: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  verifiedIntegrity: boolean;
  file?: File;
  textContent?: string;
  receivedAt: number;
}

interface DataHeaderPacket {
  t: 'HEADER';
  transferId: string;
  kind: 'file' | 'text';
  name: string;
  mimeType: string;
  totalBytes: number;
  totalChunks: number;
  sha256: string;
}

interface DataEndPacket {
  t: 'COMPLETE' | 'CANCEL';
  transferId: string;
}

export async function sha256Hex(buffer: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', buffer);
  return Array.from(new Uint8Array(digest))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
}

export interface WebRtcTransferPeer {
  createOfferAndAttach: () => Promise<string>;
  acceptOfferAndCreateAnswer: (sdp: string) => Promise<string>;
  acceptAnswer: (sdp: string) => Promise<void>;
  addIceCandidate: (cand: RTCIceCandidateInit) => Promise<void>;
  sendFile: (file: File, onProgress: (p: TransferProgress) => void) => Promise<{ ok: boolean; cancelled?: boolean; error?: string }>;
  sendText: (text: string, label?: string, onProgress?: (p: TransferProgress) => void) => Promise<{ ok: boolean; error?: string }>;
  cancelActiveTransfer: () => void;
  close: () => void;
}

export function createWebRtcTransferPeer(callbacks: {
  isInitiator: boolean;
  onIceCandidate: (candidate: RTCIceCandidateInit) => void;
  onChannelStateChange: (state: 'connecting' | 'open' | 'closed' | 'failed') => void;
  onReceiveProgress: (progress: TransferProgress) => void;
  onReceiveComplete: (item: ReceivedPairPayload) => void;
  onError: (msg: string) => void;
}): WebRtcTransferPeer {
  // Zero paid external STUN/TURN infrastructure: direct local/LAN host candidates first,
  // with explicit server-mediated Drop fallback if strict cross-network NAT blocks ICE.
  const pc = new RTCPeerConnection({ iceServers: [] });
  let dc: RTCDataChannel | null = null;
  let activeSendCancel = false;
  let activeTransferId: string | null = null;

  let incomingHeader: DataHeaderPacket | null = null;
  let incomingBuffers: Uint8Array[] = [];
  let incomingReceivedBytes = 0;
  let incomingExpectedChunks = 0;

  const resetIncoming = () => {
    incomingHeader = null;
    incomingBuffers = [];
    incomingReceivedBytes = 0;
    incomingExpectedChunks = 0;
  };

  const wireDataChannel = (channel: RTCDataChannel) => {
    dc = channel;
    channel.binaryType = 'arraybuffer';
    channel.bufferedAmountLowThreshold = 64 * 1024;

    channel.onopen = () => callbacks.onChannelStateChange('open');
    channel.onclose = () => callbacks.onChannelStateChange('closed');
    channel.onerror = () => callbacks.onError('Direct WebRTC data channel error.');

    channel.onmessage = async ev => {
      if (typeof ev.data === 'string') {
        let pkt: DataHeaderPacket | DataEndPacket;
        try {
          pkt = JSON.parse(ev.data) as DataHeaderPacket | DataEndPacket;
        } catch {
          return;
        }

        if (pkt.t === 'HEADER') {
          if (pkt.totalBytes > MAX_P2P_RECEIVE_BYTES) {
            callbacks.onError(`Rejected incoming P2P payload exceeding ${MAX_P2P_RECEIVE_BYTES / (1024 * 1024)} MB limit.`);
            resetIncoming();
            return;
          }
          incomingHeader = pkt;
          incomingBuffers = [];
          incomingReceivedBytes = 0;
          incomingExpectedChunks = 0;
          callbacks.onReceiveProgress({
            transferId: pkt.transferId,
            direction: 'receive',
            name: pkt.name,
            bytesDone: 0,
            totalBytes: pkt.totalBytes,
            percent: 0,
            status: 'active',
          });
        } else if (pkt.t === 'CANCEL') {
          if (incomingHeader && incomingHeader.transferId === pkt.transferId) {
            callbacks.onReceiveProgress({
              transferId: pkt.transferId,
              direction: 'receive',
              name: incomingHeader.name,
              bytesDone: incomingReceivedBytes,
              totalBytes: incomingHeader.totalBytes,
              percent: 0,
              status: 'cancelled',
            });
            resetIncoming();
          }
        } else if (pkt.t === 'COMPLETE') {
          const hdr = incomingHeader;
          if (!hdr || hdr.transferId !== pkt.transferId) return;
          if (incomingExpectedChunks !== hdr.totalChunks || incomingReceivedBytes !== hdr.totalBytes) {
            callbacks.onError(`Integrity failure: expected ${hdr.totalBytes} bytes across ${hdr.totalChunks} chunks.`);
            resetIncoming();
            return;
          }

          const combined = new Uint8Array(incomingReceivedBytes);
          let offset = 0;
          for (const part of incomingBuffers) {
            combined.set(part, offset);
            offset += part.byteLength;
          }

          const actualSha = await sha256Hex(combined.buffer);
          const verified = actualSha === hdr.sha256;
          if (!verified) {
            callbacks.onError(`Checksum mismatch on received "${hdr.name}". Payload discarded.`);
            resetIncoming();
            return;
          }

          const payload: ReceivedPairPayload =
            hdr.kind === 'text'
              ? {
                  id: hdr.transferId,
                  kind: 'text',
                  name: hdr.name,
                  mimeType: 'text/plain',
                  sizeBytes: combined.byteLength,
                  sha256: actualSha,
                  verifiedIntegrity: true,
                  textContent: new TextDecoder().decode(combined),
                  receivedAt: Date.now(),
                }
              : {
                  id: hdr.transferId,
                  kind: 'file',
                  name: hdr.name,
                  mimeType: hdr.mimeType || 'application/octet-stream',
                  sizeBytes: combined.byteLength,
                  sha256: actualSha,
                  verifiedIntegrity: true,
                  file: new File([combined], hdr.name, {
                    type: hdr.mimeType || 'application/octet-stream',
                  }),
                  receivedAt: Date.now(),
                };

          callbacks.onReceiveProgress({
            transferId: hdr.transferId,
            direction: 'receive',
            name: hdr.name,
            bytesDone: combined.byteLength,
            totalBytes: combined.byteLength,
            percent: 100,
            status: 'completed',
          });
          callbacks.onReceiveComplete(payload);
          resetIncoming();
        }
        return;
      }

      if (ev.data instanceof ArrayBuffer && incomingHeader) {
        const chunk = new Uint8Array(ev.data);
        if (incomingReceivedBytes + chunk.byteLength > MAX_P2P_RECEIVE_BYTES) {
          callbacks.onError('Incoming transfer exceeded 100 MB safety cap.');
          resetIncoming();
          return;
        }
        incomingBuffers.push(chunk);
        incomingReceivedBytes += chunk.byteLength;
        incomingExpectedChunks += 1;
        const pct =
          incomingHeader.totalBytes > 0
            ? Math.min(99, Math.round((incomingReceivedBytes / incomingHeader.totalBytes) * 100))
            : 100;
        callbacks.onReceiveProgress({
          transferId: incomingHeader.transferId,
          direction: 'receive',
          name: incomingHeader.name,
          bytesDone: incomingReceivedBytes,
          totalBytes: incomingHeader.totalBytes,
          percent: pct,
          status: 'active',
        });
      }
    };
  };

  pc.onicecandidate = ev => {
    if (ev.candidate) {
      callbacks.onIceCandidate(ev.candidate.toJSON());
    }
  };

  pc.onconnectionstatechange = () => {
    if (pc.connectionState === 'failed' || pc.connectionState === 'disconnected') {
      callbacks.onChannelStateChange('failed');
    } else if (pc.connectionState === 'closed') {
      callbacks.onChannelStateChange('closed');
    }
  };

  if (callbacks.isInitiator) {
    const channel = pc.createDataChannel('n1-pair-data', { ordered: true });
    wireDataChannel(channel);
  } else {
    pc.ondatachannel = ev => {
      wireDataChannel(ev.channel);
    };
  }

  const sendBuffer = async (
    kind: 'file' | 'text',
    name: string,
    mimeType: string,
    buf: ArrayBuffer,
    onProgress?: (p: TransferProgress) => void
  ): Promise<{ ok: boolean; cancelled?: boolean; error?: string }> => {
    if (!dc || dc.readyState !== 'open') {
      return { ok: false, error: 'WebRTC data channel is not open. Use Drop fallback instead.' };
    }
    const transferId = `tx_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    activeSendCancel = false;
    activeTransferId = transferId;

    const totalBytes = buf.byteLength;
    const totalChunks = Math.max(1, Math.ceil(totalBytes / CHUNK_SIZE_BYTES));
    const digest = await sha256Hex(buf);

    const header: DataHeaderPacket = {
      t: 'HEADER',
      transferId,
      kind,
      name,
      mimeType,
      totalBytes,
      totalChunks,
      sha256: digest,
    };
    dc.send(JSON.stringify(header));

    let sentBytes = 0;
    for (let i = 0; i < totalChunks; i += 1) {
      if (activeSendCancel || !dc || dc.readyState !== 'open') {
        if (dc && dc.readyState === 'open') {
          dc.send(JSON.stringify({ t: 'CANCEL', transferId } satisfies DataEndPacket));
        }
        onProgress?.({
          transferId,
          direction: 'send',
          name,
          bytesDone: sentBytes,
          totalBytes,
          percent: totalBytes > 0 ? Math.round((sentBytes / totalBytes) * 100) : 0,
          status: 'cancelled',
        });
        activeTransferId = null;
        return { ok: false, cancelled: true };
      }

      if (dc.bufferedAmount > HIGH_WATER_MARK) {
        await new Promise<void>(resolve => {
          const timer = setTimeout(resolve, 60);
          if (dc) {
            dc.onbufferedamountlow = () => {
              clearTimeout(timer);
              resolve();
            };
          } else {
            clearTimeout(timer);
            resolve();
          }
        });
      }

      const start = i * CHUNK_SIZE_BYTES;
      const end = Math.min(totalBytes, start + CHUNK_SIZE_BYTES);
      dc.send(buf.slice(start, end));
      sentBytes = end;
      onProgress?.({
        transferId,
        direction: 'send',
        name,
        bytesDone: sentBytes,
        totalBytes,
        percent: totalBytes > 0 ? Math.min(99, Math.round((sentBytes / totalBytes) * 100)) : 100,
        status: 'active',
      });
    }

    dc.send(JSON.stringify({ t: 'COMPLETE', transferId } satisfies DataEndPacket));
    activeTransferId = null;
    onProgress?.({
      transferId,
      direction: 'send',
      name,
      bytesDone: totalBytes,
      totalBytes,
      percent: 100,
      status: 'completed',
    });
    return { ok: true };
  };

  return {
    async createOfferAndAttach() {
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      return offer.sdp || '';
    },
    async acceptOfferAndCreateAnswer(sdp: string) {
      await pc.setRemoteDescription({ type: 'offer', sdp });
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      return answer.sdp || '';
    },
    async acceptAnswer(sdp: string) {
      await pc.setRemoteDescription({ type: 'answer', sdp });
    },
    async addIceCandidate(cand: RTCIceCandidateInit) {
      if (cand?.candidate) {
        await pc.addIceCandidate(cand);
      }
    },
    async sendFile(file, onProgress) {
      const buf = await file.arrayBuffer();
      return sendBuffer('file', file.name, file.type || 'application/octet-stream', buf, onProgress);
    },
    async sendText(text, label = 'paired-snippet.txt', onProgress) {
      const encoded = new TextEncoder().encode(text);
      return sendBuffer('text', label, 'text/plain', encoded.buffer, onProgress);
    },
    cancelActiveTransfer() {
      if (activeTransferId) {
        activeSendCancel = true;
      }
    },
    close() {
      activeSendCancel = true;
      resetIncoming();
      try {
        dc?.close();
      } catch {
        // ignore close errors
      }
      dc = null;
      try {
        pc.close();
      } catch {
        // ignore close errors
      }
    },
  };
}
