import type { StorageLabel } from '../storage';
import type { BrowserResult, StorageProvider } from '../storage-browser';

export type CredentialScope = 'storage' | 'ai';

export const credentialTypes = ['google-oauth-client', 'google-ai-studio-api-key'] as const;
export type CredentialType = (typeof credentialTypes)[number];

export type CredentialAttributeValue = string | number | boolean;
export type CredentialAttributes = Record<string, CredentialAttributeValue>;
export type CredentialSecrets = Record<string, string>;

export type CredentialFieldKind = 'text' | 'secret' | 'url' | 'number' | 'boolean' | 'textarea';

export interface CredentialFieldDescriptor {
  readonly key: string;
  readonly kind: CredentialFieldKind;
  readonly required: boolean;
  readonly secret: boolean;
  readonly immutableWhenInUse?: boolean;
}

export interface CredentialTypeDescriptor {
  readonly type: CredentialType;
  readonly scope: CredentialScope;
  readonly providers: readonly StorageProvider[];
  readonly fields: readonly CredentialFieldDescriptor[];
  readonly supportsJsonImport?: boolean;
}

export interface CredentialUsage {
  readonly connectionId: string;
  readonly provider: StorageProvider;
  readonly name: StorageLabel;
}

/** Public summary returned across IPC; secret values never leave the main process. */
export interface CredentialProfileSummary {
  readonly id: string;
  readonly name: string;
  readonly type: CredentialType;
  readonly attributes: CredentialAttributes;
  readonly configuredSecrets: readonly string[];
  readonly secretHints: Readonly<Record<string, string>>;
  readonly usedBy: readonly CredentialUsage[];
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface CreateCredentialProfileRequest {
  readonly name: string;
  readonly type: CredentialType;
  readonly attributes: CredentialAttributes;
  readonly secrets?: CredentialSecrets | undefined;
}

export interface UpdateCredentialProfileRequest {
  readonly id: string;
  readonly name?: string | undefined;
  readonly attributes?: CredentialAttributes | undefined;
  /** Omit a key to keep its existing secret; pass an empty string to clear an optional secret. */
  readonly secrets?: CredentialSecrets | undefined;
}

export interface ParsedCredentialImport {
  readonly suggestedName?: string | undefined;
  readonly attributes: CredentialAttributes;
  readonly secrets?: CredentialSecrets | undefined;
}

export interface CredentialsApi {
  list(): Promise<BrowserResult<CredentialProfileSummary[]>>;
  listTypes(): Promise<BrowserResult<CredentialTypeDescriptor[]>>;
  create(request: CreateCredentialProfileRequest): Promise<BrowserResult<CredentialProfileSummary>>;
  update(request: UpdateCredentialProfileRequest): Promise<BrowserResult<CredentialProfileSummary>>;
  remove(id: string): Promise<BrowserResult<void>>;
  parseImport(
    type: CredentialType,
    content: string,
  ): Promise<BrowserResult<ParsedCredentialImport>>;
}
