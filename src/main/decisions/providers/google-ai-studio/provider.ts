import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { experimental_decide } from 'ai';
import { net } from 'electron';
import {
  assertNotCancelled,
  DecisionError,
  normalizeDecisionError,
} from '@main/decisions/core/errors';
import type {
  CandidateDecision,
  CandidateSelectionBatchResult,
  CandidateSelectionInput,
  DecisionProvider,
  DecisionProviderServices,
  ResolvedDecisionProfile,
} from '@main/decisions/core/ports';
import { buildGoogleSelectionPayload } from './prompt';

/** Uses Electron's net.fetch so desktop system proxy settings apply automatically. */
const desktopFetch: typeof fetch = (input, init) =>
  net.fetch(input instanceof URL ? input.href : input, init);

export class GoogleAiStudioProvider implements DecisionProvider {
  readonly id = 'google-ai-studio' as const;

  constructor(private readonly services: DecisionProviderServices) {}

  async evaluateSelection(
    profile: ResolvedDecisionProfile,
    input: CandidateSelectionInput,
    options: { threshold: number; signal?: AbortSignal | undefined },
  ): Promise<CandidateSelectionBatchResult> {
    assertNotCancelled(options.signal);
    const apiKey = profile.secrets.apiKey?.trim();
    if (!apiKey) {
      throw new DecisionError('DecisionApiKeyInvalid');
    }

    const google = createGoogleGenerativeAI({
      apiKey,
      fetch: desktopFetch,
    });
    const model = google.decisionModel(profile.model);
    const { state, questions } = buildGoogleSelectionPayload(input);

    try {
      const result = await experimental_decide({
        model,
        state,
        questions,
        maxRetries: 2,
        ...(options.signal ? { abortSignal: options.signal } : {}),
      });
      assertNotCancelled(options.signal);

      const decisions: CandidateDecision[] = [];
      for (const candidate of input.targetCandidates) {
        const answer = result.answers[String(candidate.index)];
        if (!answer || answer.type !== 'boolean') {
          throw new DecisionError('InvalidResponse');
        }
        const probability = answer.probability;
        decisions.push({
          index: candidate.index,
          selected: probability >= options.threshold,
          probability,
        });
      }

      this.services.logger.event('decisions.evaluate.completed', {
        provider: this.id,
        model: profile.model,
        targets: input.targetCandidates.length,
        ...(result.usage.inputTokens !== undefined
          ? { inputTokens: result.usage.inputTokens }
          : {}),
      });

      return { decisions };
    } catch (error) {
      throw normalizeDecisionError(error, options.signal);
    }
  }

  async verifyConnection(profile: ResolvedDecisionProfile, signal?: AbortSignal): Promise<void> {
    assertNotCancelled(signal);
    const apiKey = profile.secrets.apiKey?.trim();
    if (!apiKey) {
      throw new DecisionError('DecisionApiKeyInvalid');
    }

    const google = createGoogleGenerativeAI({
      apiKey,
      fetch: desktopFetch,
    });
    const model = google.decisionModel(profile.model);

    try {
      const result = await experimental_decide({
        model,
        state: 'ping',
        questions: {
          ok: {
            type: 'boolean',
            instructions: 'Is the input equal to "ping"?',
          },
        },
        maxRetries: 0,
        ...(signal ? { abortSignal: signal } : {}),
      });
      assertNotCancelled(signal);
      if (result.answers.ok.type !== 'boolean') {
        throw new DecisionError('InvalidResponse');
      }
    } catch (error) {
      throw normalizeDecisionError(error, signal);
    }
  }

  async dispose(): Promise<void> {}
}
