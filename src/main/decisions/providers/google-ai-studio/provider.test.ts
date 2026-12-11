import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DecisionEvaluationInput, ResolvedDecisionProfile } from '@main/decisions/core/ports';
import { GoogleAiStudioProvider } from './provider';

const mocks = vi.hoisted(() => ({
  netFetch: vi.fn<typeof fetch>(),
}));

vi.mock('electron', () => ({
  net: { fetch: mocks.netFetch },
}));

afterEach(() => {
  mocks.netFetch.mockReset();
});

const baseProfile: ResolvedDecisionProfile = {
  model: 'gemini-decision-1',
  upstreamModelId: 'gemini-decision-1',
  provider: 'google-ai-studio',
  attributes: {},
  secrets: { apiKey: 'test-gemini-key' },
};

const baseInput: DecisionEvaluationInput = {
  state: [
    { type: 'text', text: 'Evaluate which items match user_request.' },
    {
      type: 'json',
      value: {
        user_request: 'Select PDF invoices larger than 1MB',
        entries: [
          { i: 1, name: 'invoice-nov.pdf', kind: 'file', size: 2_500_000 },
          { i: 2, name: 'notes.txt', kind: 'file', size: 512 },
        ],
      },
    },
  ],
  questions: {
    '1': {
      type: 'boolean',
      instructions: 'Should entry i=1 ("invoice-nov.pdf") be selected?',
      criteria: {
        true: 'Matches user_request.',
        false: 'Does not match user_request.',
      },
    },
    '2': {
      type: 'boolean',
      instructions: 'Should entry i=2 ("notes.txt") be selected?',
      criteria: {
        true: 'Matches user_request.',
        false: 'Does not match user_request.',
      },
    },
  },
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function createProvider() {
  return new GoogleAiStudioProvider({ logger: { event: vi.fn() } });
}

describe('GoogleAiStudioProvider', () => {
  it('calls the Gemini Decisions endpoint via Electron net.fetch and parses boolean probabilities', async () => {
    mocks.netFetch.mockResolvedValueOnce(
      jsonResponse({
        answers: {
          '1': { type: 'noul', noul: 0.94, confidence: 0.94 },
          '2': { type: 'noul', noul: 0.04, confidence: 0.96 },
        },
        usage: {
          total_input_tokens: 180,
          total_output_tokens: 0,
          total_tokens: 180,
        },
      }),
    );

    const provider = createProvider();
    const result = await provider.evaluate(baseProfile, baseInput);

    expect(mocks.netFetch).toHaveBeenCalledTimes(1);
    const [url, init] = mocks.netFetch.mock.calls[0]!;
    let resolvedUrl: string;
    if (typeof url === 'string') {
      resolvedUrl = url;
    } else if (url instanceof URL) {
      resolvedUrl = url.href;
    } else {
      resolvedUrl = url.url;
    }
    expect(resolvedUrl).toBe('https://generativelanguage.googleapis.com/v1beta/decisions');

    const headers = new Headers(init?.headers);
    expect(headers.get('x-goog-api-key')).toBe('test-gemini-key');

    const rawBody = typeof init?.body === 'string' ? init.body : '';
    const body = JSON.parse(rawBody) as {
      model: string;
      input: Array<{ type: string; text?: string }>;
      questions: Record<
        string,
        {
          type: string;
          instructions: string;
          criteria?: { true_description?: string; false_description?: string };
        }
      >;
    };
    expect(body.model).toBe('gemini-decision-1');
    expect(Object.keys(body.questions)).toEqual(['1', '2']);
    expect(body.questions['1']?.type).toBe('noul');
    expect(body.questions['1']?.criteria?.true_description).toBe('Matches user_request.');

    expect(result.answers).toEqual({
      '1': { type: 'boolean', probability: 0.94 },
      '2': { type: 'boolean', probability: 0.04 },
    });
    expect(result.usage).toEqual({ inputTokens: 180 });
  });

  it('sends upstreamModelId rather than assuming logical model ID matches wire ID', async () => {
    mocks.netFetch.mockResolvedValueOnce(
      jsonResponse({
        answers: {
          ok: { type: 'noul', noul: 0.99, confidence: 0.99 },
        },
      }),
    );

    const provider = createProvider();
    await provider.verifyConnection({
      ...baseProfile,
      upstreamModelId: 'gemini-decision-1-preview',
    });

    const rawBody =
      typeof mocks.netFetch.mock.calls[0]?.[1]?.body === 'string'
        ? mocks.netFetch.mock.calls[0][1].body
        : '';
    const body = JSON.parse(rawBody) as { model: string };
    expect(body.model).toBe('gemini-decision-1-preview');
  });

  it('maps safety filter prompt_feedback refusals to DecisionRequestBlocked', async () => {
    mocks.netFetch.mockResolvedValueOnce(
      jsonResponse({
        prompt_feedback: { block_reason: 'SAFETY' },
      }),
    );

    const provider = createProvider();
    await expect(provider.evaluate(baseProfile, baseInput)).rejects.toMatchObject({
      code: 'DecisionRequestBlocked',
    });
  });

  it('maps invalid API key responses to DecisionApiKeyInvalid', async () => {
    mocks.netFetch.mockResolvedValueOnce(
      jsonResponse(
        {
          error: {
            code: 400,
            message: 'API key not valid. Please pass a valid API key.',
            status: 'INVALID_ARGUMENT',
          },
        },
        400,
      ),
    );

    const provider = createProvider();
    await expect(provider.verifyConnection(baseProfile)).rejects.toMatchObject({
      code: 'DecisionApiKeyInvalid',
    });
  });

  it('maps 429 rate-limit responses to DecisionRateLimited', async () => {
    mocks.netFetch.mockResolvedValueOnce(
      jsonResponse(
        {
          error: {
            code: 429,
            message: 'Resource has been exhausted.',
            status: 'RESOURCE_EXHAUSTED',
          },
        },
        429,
      ),
    );

    const provider = createProvider();
    await expect(provider.verifyConnection(baseProfile)).rejects.toMatchObject({
      code: 'DecisionRateLimited',
    });
  });

  it('verifies connection with a minimal boolean probe', async () => {
    mocks.netFetch.mockResolvedValueOnce(
      jsonResponse({
        answers: {
          ok: { type: 'noul', noul: 0.99, confidence: 0.99 },
        },
      }),
    );

    const provider = createProvider();
    await expect(provider.verifyConnection(baseProfile)).resolves.toBeUndefined();
    expect(mocks.netFetch).toHaveBeenCalledTimes(1);
  });
});
