import type { CredentialFieldKind, CredentialType } from '../credentials';
import type { Entry } from '../storage';
import type { BrowserResult } from '../storage-browser';

export const decisionModels = ['gemini-decision-1'] as const;
export type DecisionModelId = (typeof decisionModels)[number];

export const decisionProviders = ['google-ai-studio'] as const;
export type DecisionProviderId = (typeof decisionProviders)[number];

export const decisionContextFields = [
  'kind',
  'size',
  'modifiedAt',
  'mediaType',
  'directoryPath',
] as const;
export type DecisionContextField = (typeof decisionContextFields)[number];

export const defaultDecisionContextFields: readonly DecisionContextField[] = [
  ...decisionContextFields,
];

export const minDecisionSelectionThreshold = 0.05;
export const maxDecisionSelectionThreshold = 0.95;
export const decisionSelectionThresholdStep = 0.05;
export const defaultDecisionSelectionThreshold = 0.8;

export type DecisionFieldKind = CredentialFieldKind;

export type DecisionProfileAttributeValue = string | number | boolean;
export type DecisionProfileAttributes = Record<string, DecisionProfileAttributeValue>;
export type DecisionProfileSecrets = Record<string, string>;

export interface DecisionModelDescriptor {
  readonly id: DecisionModelId;
  readonly providers: readonly DecisionProviderId[];
  readonly maxItemsPerRequest: number;
  readonly maxContextTokens: number;
  readonly supportsGlobalComparison: boolean;
}

export interface DecisionFieldDescriptor {
  readonly key: string;
  readonly kind: DecisionFieldKind;
  readonly required: boolean;
  readonly secret: boolean;
}

export interface DecisionProviderDescriptor {
  readonly id: DecisionProviderId;
  readonly credentialType?: CredentialType | undefined;
  readonly fields: readonly DecisionFieldDescriptor[];
}

export interface DecisionCatalog {
  readonly models: readonly DecisionModelDescriptor[];
  readonly providers: readonly DecisionProviderDescriptor[];
}

/** Public summary returned across IPC; secret values never leave the main process. */
export interface DecisionProfileSummary {
  readonly id: string;
  readonly name: string;
  readonly model: DecisionModelId;
  readonly provider: DecisionProviderId;
  readonly attributes: DecisionProfileAttributes;
  readonly configuredSecrets: readonly string[];
  readonly secretHints: Readonly<Record<string, string>>;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface DecisionProfilesSnapshot {
  readonly activeProfileId: string | null;
  readonly profiles: readonly DecisionProfileSummary[];
}

export interface CreateDecisionProfileRequest {
  readonly name: string;
  readonly model: DecisionModelId;
  readonly provider: DecisionProviderId;
  readonly attributes?: DecisionProfileAttributes | undefined;
  readonly secrets?: DecisionProfileSecrets | undefined;
  readonly activate?: boolean | undefined;
}

export interface UpdateDecisionProfileRequest {
  readonly id: string;
  readonly name?: string | undefined;
  readonly attributes?: DecisionProfileAttributes | undefined;
  /** Omit a key to keep its existing secret; pass an empty string to clear an optional secret. */
  readonly secrets?: DecisionProfileSecrets | undefined;
}

export interface TestDecisionConnectionRequest {
  readonly model: DecisionModelId;
  readonly provider: DecisionProviderId;
  readonly attributes?: DecisionProfileAttributes | undefined;
  readonly secrets?: DecisionProfileSecrets | undefined;
  /** When testing an edited profile without replacing secrets, reuse its saved credential. */
  readonly profileId?: string | undefined;
}

export interface DecisionSelectionEntry {
  readonly locator: string;
  readonly name: string;
  readonly kind: Entry['kind'];
  readonly size?: number | undefined;
  readonly modifiedAt?: string | undefined;
  readonly mediaType?: string | undefined;
}

export interface DecisionSelectionRequest {
  readonly requestId: string;
  readonly query: string;
  readonly directoryLabel: string;
  readonly entries: readonly DecisionSelectionEntry[];
  readonly currentTimeIso?: string | undefined;
  readonly timeZone?: string | undefined;
}

export interface DecisionSelectionResult {
  readonly matchedLocators: readonly string[];
  readonly primaryLocator: string | null;
  readonly evaluatedCount: number;
  readonly globalComparisonPreserved: boolean;
}

export interface DecisionsApi {
  getCatalog(): Promise<BrowserResult<DecisionCatalog>>;
  getProfiles(): Promise<BrowserResult<DecisionProfilesSnapshot>>;
  createProfile(
    request: CreateDecisionProfileRequest,
  ): Promise<BrowserResult<DecisionProfilesSnapshot>>;
  updateProfile(
    request: UpdateDecisionProfileRequest,
  ): Promise<BrowserResult<DecisionProfilesSnapshot>>;
  removeProfile(id: string): Promise<BrowserResult<DecisionProfilesSnapshot>>;
  setActiveProfile(id: string | null): Promise<BrowserResult<DecisionProfilesSnapshot>>;
  testProfile(id: string): Promise<BrowserResult<void>>;
  testConnection(request: TestDecisionConnectionRequest): Promise<BrowserResult<void>>;
  selectEntries(request: DecisionSelectionRequest): Promise<BrowserResult<DecisionSelectionResult>>;
  cancelSelection(requestId: string): Promise<BrowserResult<void>>;
}
