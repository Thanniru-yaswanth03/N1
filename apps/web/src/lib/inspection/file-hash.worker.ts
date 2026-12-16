import { computeStreamingChecksums } from './hash-stream';

export interface HashWorkerRequest {
  type: 'HASH_FILE' | 'CANCEL';
  jobId: string;
  file?: File;
}

export interface HashWorkerResponse {
  type: 'PROGRESS' | 'RESULT' | 'CANCELLED' | 'ERROR';
  jobId: string;
  progress?: number;
  bytesProcessed?: number;
  totalBytes?: number;
  sha256?: string;
  sha512?: string;
  durationMs?: number;
  error?: string;
}

const activeControllers = new Map<string, AbortController>();

if (typeof self !== 'undefined') {
  self.onmessage = async (event: MessageEvent<HashWorkerRequest>) => {
    const msg = event.data;
    if (!msg) return;

    if (msg.type === 'CANCEL') {
      const controller = activeControllers.get(msg.jobId);
      controller?.abort('Cancelled by N1 Activity');
      return;
    }

    if (msg.type === 'HASH_FILE' && msg.file) {
      const controller = new AbortController();
      activeControllers.set(msg.jobId, controller);

      try {
        const res = await computeStreamingChecksums({
          file: msg.file,
          signal: controller.signal,
          onProgress: (progress, bytesProcessed, totalBytes) => {
            const payload: HashWorkerResponse = {
              type: 'PROGRESS',
              jobId: msg.jobId,
              progress,
              bytesProcessed,
              totalBytes,
            };
            self.postMessage(payload);
          },
        });

        const doneMsg: HashWorkerResponse = {
          type: 'RESULT',
          jobId: msg.jobId,
          sha256: res.sha256,
          sha512: res.sha512,
          bytesProcessed: res.bytesHashed,
          totalBytes: res.bytesHashed,
          durationMs: res.durationMs,
        };
        self.postMessage(doneMsg);
      } catch (err) {
        if (controller.signal.aborted) {
          self.postMessage({
            type: 'CANCELLED',
            jobId: msg.jobId,
          } satisfies HashWorkerResponse);
        } else {
          self.postMessage({
            type: 'ERROR',
            jobId: msg.jobId,
            error: err instanceof Error ? err.message : 'Hash calculation failed.',
          } satisfies HashWorkerResponse);
        }
      } finally {
        activeControllers.delete(msg.jobId);
      }
    }
  };
}
