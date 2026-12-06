export const credentialErrorMessages = {
  CredentialInUse: 'This credential is still used by one or more storage connections.',
  CredentialLocked: 'This field cannot be changed while the credential is in use.',
  CredentialNameExists: 'A credential with that name already exists.',
  InvalidCredentialImport: 'The selected file is not a valid Desktop OAuth client JSON.',
} as const;

export type CredentialErrorCode = keyof typeof credentialErrorMessages;
