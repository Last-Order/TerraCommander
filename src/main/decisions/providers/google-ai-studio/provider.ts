import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { experimental_decide, type Experimental_DecisionQuestion } from 'ai';
import { net } from 'electron';
import { assertNotCancelled, DecisionError } from '@main/decisions/core/errors';
import type {
  DecisionAnswer,
  DecisionEvaluationInput,
  DecisionEvaluationOptions,
  DecisionEvaluationResult,
  DecisionProvider,
  DecisionProviderServices,
  DecisionQuestion,
  DecisionStatePart,
  ResolvedDecisionProfile,
} from '@main/decisions/core/ports';
import { normalizeGoogleAiStudioError } from './errors';

type DecisionStateInput = Parameters<typeof experimental_decide>[0]['state'];

/** Uses Electron's net.fetch so desktop system proxy settings apply automatically. */
const desktopFetch: typeof fetch = (input, init) =>
  net.fetch(input instanceof URL ? input.href : input, init);

function toAiSdkState(parts: readonly DecisionStatePart[]): DecisionStateInput {
  return parts.map((part) =>
    part.type === 'text'
      ? { type: 'text' as const, text: part.text }
      : { type: 'json' as const, value: part.value },
  );
}

function toAiSdkQuestions(
  questions: Readonly<Record<string, DecisionQuestion>>,
): Record<string, Experimental_DecisionQuestion> {
  const mapped: Record<string, Experimental_DecisionQuestion> = {};
  for (const [key, question] of Object.entries(questions)) {
    mapped[key] = {
      type: 'boolean',
      instructions: question.instructions,
      ...(question.criteria
        ? {
            criteria: {
              ...(question.criteria.true !== undefined ? { true: question.criteria.true } : {}),
              ...(question.criteria.false !== undefined ? { false: question.criteria.false } : {}),
            },
          }
        : {}),
    };
  }
  return mapped;
}

export class GoogleAiStudioProvider implements DecisionProvider {
  readonly id = 'google-ai-studio' as const;

  constructor(private readonly services: DecisionProviderServices) {}

  async evaluate(
    profile: ResolvedDecisionProfile,
    input: DecisionEvaluationInput,
    options: DecisionEvaluationOptions = {},
  ): Promise<DecisionEvaluationResult> {
    assertNotCancelled(options.signal);
    const apiKey = profile.secrets.apiKey?.trim();
    if (!apiKey) {
      throw new DecisionError('DecisionApiKeyInvalid');
    }

    const google = createGoogleGenerativeAI({
      apiKey,
      fetch: desktopFetch,
    });
    const model = google.decisionModel(profile.upstreamModelId);
    const state = toAiSdkState(input.state);
    const questions = toAiSdkQuestions(input.questions);

    try {
      const result = await experimental_decide({
        model,
        state,
        questions,
        maxRetries: options.maxRetries ?? 2,
        ...(options.signal ? { abortSignal: options.signal } : {}),
      });
      assertNotCancelled(options.signal);

      const answers: Record<string, DecisionAnswer> = {};
      for (const key of Object.keys(input.questions)) {
        const answer = result.answers[key];
        if (!answer || answer.type !== 'boolean') {
          throw new DecisionError('InvalidResponse');
        }
        answers[key] = {
          type: 'boolean',
          probability: answer.probability,
        };
      }

      this.services.logger.event('decisions.evaluate.completed', {
        provider: this.id,
        model: profile.model,
        questions: Object.keys(input.questions).length,
        ...(result.usage.inputTokens !== undefined
          ? { inputTokens: result.usage.inputTokens }
          : {}),
      });

      return {
        answers,
        usage:
          result.usage.inputTokens !== undefined
            ? { inputTokens: result.usage.inputTokens }
            : undefined,
      };
    } catch (error) {
      throw normalizeGoogleAiStudioError(error, options.signal);
    }
  }

  async verifyConnection(profile: ResolvedDecisionProfile, signal?: AbortSignal): Promise<void> {
    const result = await this.evaluate(
      profile,
      {
        state: [{ type: 'text', text: 'ping' }],
        questions: {
          ok: {
            type: 'boolean',
            instructions: 'Is the input equal to "ping"?',
          },
        },
      },
      { maxRetries: 0, signal },
    );
    if (result.answers.ok?.type !== 'boolean') {
      throw new DecisionError('InvalidResponse');
    }
  }

  async dispose(): Promise<void> {}
}
