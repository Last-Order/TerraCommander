import type { StructuredLogger } from '@main/common/logger';
import type { CredentialType } from '@shared/credentials';
import type {
  DecisionFieldDescriptor,
  DecisionModelId,
  DecisionProfileAttributes,
  DecisionProfileSecrets,
  DecisionProviderId,
} from '@shared/decisions';

export type DecisionJsonValue =
  | string
  | number
  | boolean
  | null
  | { readonly [key: string]: DecisionJsonValue | undefined }
  | readonly DecisionJsonValue[];

export type DecisionStatePart =
  | { readonly type: 'text'; readonly text: string }
  | { readonly type: 'json'; readonly value: DecisionJsonValue };

export interface BooleanDecisionQuestion {
  readonly type: 'boolean';
  readonly instructions: string;
  readonly criteria?:
    | {
        readonly true?: string | undefined;
        readonly false?: string | undefined;
      }
    | undefined;
}

export type DecisionQuestion = BooleanDecisionQuestion;

export interface DecisionEvaluationInput {
  readonly state: readonly DecisionStatePart[];
  readonly questions: Readonly<Record<string, DecisionQuestion>>;
}

export interface DecisionEvaluationOptions {
  readonly maxRetries?: number | undefined;
  readonly signal?: AbortSignal | undefined;
}

export interface BooleanDecisionAnswer {
  readonly type: 'boolean';
  readonly probability: number;
}

export type DecisionAnswer = BooleanDecisionAnswer;

export interface DecisionEvaluationUsage {
  readonly inputTokens?: number | undefined;
}

export interface DecisionEvaluationResult {
  readonly answers: Readonly<Record<string, DecisionAnswer>>;
  readonly usage?: DecisionEvaluationUsage | undefined;
}

export interface DecisionModelBinding {
  readonly modelId: DecisionModelId;
  /** Provider-specific model identifier sent on the wire. */
  readonly upstreamModelId: string;
  readonly maxItemsPerRequest: number;
  readonly maxContextTokens: number;
  readonly supportsGlobalComparison: boolean;
}

export interface ResolvedDecisionProfile {
  readonly model: DecisionModelId;
  readonly upstreamModelId: string;
  readonly provider: DecisionProviderId;
  readonly attributes: DecisionProfileAttributes;
  readonly secrets: DecisionProfileSecrets;
}

export interface DecisionProviderServices {
  readonly logger: StructuredLogger;
}

export interface DecisionProvider {
  readonly id: DecisionProviderId;
  evaluate(
    profile: ResolvedDecisionProfile,
    input: DecisionEvaluationInput,
    options?: DecisionEvaluationOptions,
  ): Promise<DecisionEvaluationResult>;
  verifyConnection(profile: ResolvedDecisionProfile, signal?: AbortSignal): Promise<void>;
  dispose(): Promise<void>;
}

export interface DecisionProviderRegistration {
  readonly id: DecisionProviderId;
  readonly credentialType?: CredentialType | undefined;
  /** Provider-owned non-secret fields; secret fields are derived from credentialType. */
  readonly attributeFields: readonly DecisionFieldDescriptor[];
  readonly models: readonly DecisionModelBinding[];
  readonly validateAttributes: (input: unknown) => DecisionProfileAttributes;
  readonly create: (
    services: DecisionProviderServices,
    signal: AbortSignal,
  ) => Promise<DecisionProvider>;
}
