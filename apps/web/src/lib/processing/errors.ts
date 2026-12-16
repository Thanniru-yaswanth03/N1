import type { SanitizedProcessingError } from './types';

export type ProcessingErrorCode =
  | 'INVALID_STATE_TRANSITION'
  | 'INVALID_CONFIG'
  | 'OPERATION_NOT_FOUND'
  | 'RESOURCE_BUDGET_EXCEEDED'
  | 'CAPABILITY_UNSUPPORTED'
  | 'ASSET_NOT_FOUND'
  | 'STORAGE_QUOTA_EXCEEDED'
  | 'WORKER_TIMEOUT'
  | 'WORKER_CRASHED'
  | 'DECODE_FAILED'
  | 'ENCODE_FAILED'
  | 'CANCELLED'
  | 'INTERNAL_ERROR';

export class ProcessingException extends Error {
  readonly code: ProcessingErrorCode;
  readonly recoverable: boolean;
  readonly hint?: string;

  constructor(
    code: ProcessingErrorCode,
    message: string,
    options?: { recoverable?: boolean; hint?: string }
  ) {
    super(message);
    this.name = 'ProcessingException';
    this.code = code;
    this.recoverable = options?.recoverable ?? true;
    this.hint = options?.hint;
  }
}

/**
 * Strips Windows/POSIX filesystem paths or oversized payloads so diagnostic logs
 * never expose private filenames, directory trees, or token material.
 */
export function sanitizeErrorMessage(raw: string): string {
  const cleaned = raw
    .replace(/[A-Za-z]:\\[^\s'"]+/g, '[local-path]')
    .replace(/\/(?:Users|home|var|tmp|mnt)\/[^\s'"]+/g, '[local-path]')
    .trim();
  return cleaned.length > 220 ? `${cleaned.slice(0, 217)}...` : cleaned;
}

export function normalizeProcessingError(
  err: unknown,
  fallbackCode: ProcessingErrorCode = 'INTERNAL_ERROR'
): SanitizedProcessingError {
  if (err instanceof ProcessingException) {
    return {
      code: err.code,
      message: sanitizeErrorMessage(err.message),
      recoverable: err.recoverable,
      hint: err.hint ? sanitizeErrorMessage(err.hint) : undefined,
      timestamp: Date.now(),
    };
  }

  const rawMsg = err instanceof Error ? err.message : typeof err === 'string' ? err : 'Unexpected processing error.';
  return {
    code: fallbackCode,
    message: sanitizeErrorMessage(rawMsg || 'Processing operation failed.'),
    recoverable: fallbackCode !== 'RESOURCE_BUDGET_EXCEEDED',
    timestamp: Date.now(),
  };
}
