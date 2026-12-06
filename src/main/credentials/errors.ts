import type { AccountErrorCode } from '@shared/accounts';
import { accountErrorMessages } from '@shared/accounts';
import { credentialErrorMessages, type CredentialErrorCode } from '@shared/credentials';

export type CredentialServiceErrorCode = CredentialErrorCode | AccountErrorCode;

const messages: Record<CredentialServiceErrorCode, string> = {
  ...accountErrorMessages,
  ...credentialErrorMessages,
};

export class CredentialProfileError extends Error {
  override readonly name = 'CredentialProfileError';

  constructor(
    readonly code: CredentialServiceErrorCode,
    cause?: unknown,
  ) {
    super(messages[code], cause === undefined ? undefined : { cause });
  }
}
