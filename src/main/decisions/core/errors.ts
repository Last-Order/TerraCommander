import {
  APICallError,
  Experimental_DecisionRefusalError,
  InvalidResponseDataError,
  LoadAPIKeyError,
  RetryError,
} from 'ai';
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

function classifyApiCallError(error: APICallError): DecisionErrorCode {
  const status = error.statusCode;
  const details = `${error.message} ${error.responseBody ?? ''}`;

  if (status === 401 || status === 403) {
    return 'DecisionApiKeyInvalid';
  }
  if (status === 429) {
    return 'DecisionRateLimited';
  }
  if (status === 400) {
    if (/api[_\s-]*key|permission|unauthenticated|credential/i.test(details)) {
      return 'DecisionApiKeyInvalid';
    }
    if (/too large|exceed|token|context|limit|maximum/i.test(details)) {
      return 'DecisionRequestTooLarge';
    }
    return 'InvalidArgument';
  }
  if (status === 413) {
    return 'DecisionRequestTooLarge';
  }
  return 'DecisionServiceUnavailable';
}

export function normalizeDecisionError(error: unknown, signal?: AbortSignal): DecisionError {
  if (signal?.aborted || isAbortLike(error)) {
    return new DecisionError('Cancelled', error);
  }
  if (error instanceof DecisionError) {
    return error;
  }
  if (RetryError.isInstance(error)) {
    return normalizeDecisionError(error.lastError, signal);
  }
  if (Experimental_DecisionRefusalError.isInstance(error)) {
    return new DecisionError('DecisionRequestBlocked', error);
  }
  if (LoadAPIKeyError.isInstance(error)) {
    return new DecisionError('DecisionApiKeyInvalid', error);
  }
  if (InvalidResponseDataError.isInstance(error)) {
    return new DecisionError('InvalidResponse', error);
  }
  if (APICallError.isInstance(error)) {
    return new DecisionError(classifyApiCallError(error), error);
  }
  return new DecisionError('DecisionServiceUnavailable', error);
}
