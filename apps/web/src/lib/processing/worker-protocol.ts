/**
 * Typed structured worker communication protocol shared by Worker adapters.
 */

export interface WorkerRequestEnvelope<TPayload = unknown> {
  kind: 'INIT_HANDSHAKE' | 'RUN_JOB' | 'CANCEL_JOB';
  jobId?: string;
  attemptId?: string;
  operationId?: string;
  payload?: TPayload;
}

export interface WorkerResponseEnvelope<TPayload = unknown> {
  kind: 'READY' | 'PROGRESS' | 'RESULT' | 'ERROR';
  jobId?: string;
  attemptId?: string;
  progress?: number;
  stage?: string;
  payload?: TPayload;
  error?: string;
}

export function validateWorkerResponseEnvelope(msg: unknown): msg is WorkerResponseEnvelope {
  if (!msg || typeof msg !== 'object') return false;
  const candidate = msg as Record<string, unknown>;
  return (
    candidate.kind === 'READY' ||
    candidate.kind === 'PROGRESS' ||
    candidate.kind === 'RESULT' ||
    candidate.kind === 'ERROR'
  );
}
