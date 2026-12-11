import type { DecisionErrorCode } from '@shared/decisions';

export class DecisionError extends Error {
  readonly code: DecisionErrorCode;

  constructor(code: DecisionErrorCode, cause?: unknown) {
    super(code, cause === undefined ? undefined : { cause });
    this.name = 'DecisionError';
    this.code = code;
  }
}

export function assertNotCancelled(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw new DecisionError('Cancelled', signal.reason);
  }
}

function isAbortLike(error: unknown): boolean {
  if (error instanceof DOMException && error.name === 'AbortError') return true;
  if (error instanceof Error && error.name === 'AbortError') return true;
  return false;
}

export function normalizeDecisionError(error: unknown, signal?: AbortSignal): DecisionError {
  if (signal?.aborted || isAbortLike(error)) {
    return new DecisionError('Cancelled', error);
  }
  if (error instanceof DecisionError) {
    return error;
  }
  return new DecisionError('DecisionServiceUnavailable', error);
}
