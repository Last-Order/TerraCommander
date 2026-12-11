import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CredentialProfileService } from '@main/credentials';
import { createDesktopDecisionService } from '@main/decisions/runtime/desktop-decisions';
import { DecisionPreferences } from './decision-preferences';

const mocks = vi.hoisted(() => {
  let userDataPath = '';
  return {
    getUserDataPath: () => userDataPath,
    setUserDataPath: (dir: string) => {
      userDataPath = dir;
    },
    netFetch: vi.fn<typeof fetch>(),
    safeStorage: {
      isAsyncEncryptionAvailable: vi.fn(async () => true),
      encryptStringAsync: vi.fn(async (plaintext: string) =>
        Buffer.from(`enc:${plaintext}`, 'utf8'),
      ),
      decryptStringAsync: vi.fn(async (bytes: Buffer) => {
        const text = bytes.toString('utf8');
        if (!text.startsWith('enc:')) throw new Error('corrupt ciphertext');
        return { result: text.slice(4), shouldReEncrypt: false };
      }),
    },
  };
});

vi.mock('electron', () => ({
  app: { getPath: () => mocks.getUserDataPath() },
  net: { fetch: mocks.netFetch },
  safeStorage: mocks.safeStorage,
}));

vi.mock('electron-log/main', () => ({
  default: { info: vi.fn() },
}));

const tempDirs: string[] = [];
afterEach(() => {
  mocks.netFetch.mockReset();
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

function createDesktopServices() {
  const directory = mkdtempSync(join(tmpdir(), 'terra-decisions-'));
  tempDirs.push(directory);
  mocks.setUserDataPath(directory);
  const credentialProfiles = new CredentialProfileService(directory);
  const preferences = new DecisionPreferences();
  const service = createDesktopDecisionService(credentialProfiles, preferences);
  return { directory, service, credentialProfiles, preferences };
}

describe('DecisionService', () => {
  it('exposes the model-to-provider catalog cleanly', async () => {
    const { service, credentialProfiles } = createDesktopServices();
    const catalog = service.getCatalog();
    expect(catalog.models).toEqual([
      expect.objectContaining({
        id: 'gemini-decision-1',
        providers: ['google-ai-studio'],
      }),
    ]);
    expect(catalog.providers).toEqual([
      expect.objectContaining({
        id: 'google-ai-studio',
        credentialType: 'google-ai-studio-api-key',
        fields: [{ key: 'apiKey', kind: 'secret', required: true, secret: true }],
      }),
    ]);
    await service.dispose();
    await credentialProfiles.dispose();
  });

  it('stores secrets in CredentialProfileService, keeps decision-profiles non-secret, and cleans up on removal', async () => {
    const { directory, service, credentialProfiles } = createDesktopServices();

    // Same-name storage credential coexists cleanly because uniqueness is scoped by credential scope.
    await credentialProfiles.create({
      name: 'Personal Google',
      type: 'google-oauth-client',
      attributes: { clientId: 'personal-app.apps.googleusercontent.com' },
      secrets: { clientSecret: 'oauth-secret-value' },
    });

    const first = await service.createProfile({
      name: 'Personal Google',
      model: 'gemini-decision-1',
      provider: 'google-ai-studio',
      secrets: { apiKey: 'AIzaSyTestSecretKey1234' },
    });

    expect(first.profiles).toHaveLength(1);
    const firstProfile = first.profiles[0]!;
    expect(first.activeProfileId).toBe(firstProfile.id);
    expect(firstProfile.configuredSecrets).toEqual(['apiKey']);
    expect(firstProfile.secretHints).toEqual({ apiKey: '••••1234' });

    const persistedDecisions = readFileSync(join(directory, 'decision-profiles.json'), 'utf8');
    expect(persistedDecisions).not.toContain('AIzaSyTestSecretKey1234');
    expect(persistedDecisions).not.toContain('encryptedSecrets');
    expect(persistedDecisions).toContain('credentialProfileId');

    const persistedCredentials = readFileSync(join(directory, 'credentials.json'), 'utf8');
    expect(persistedCredentials).not.toContain('AIzaSyTestSecretKey1234');

    // Storage credential listing stays isolated from AI credentials.
    expect(await credentialProfiles.list('storage')).toHaveLength(1);
    expect(await credentialProfiles.list('ai')).toHaveLength(1);

    // Duplicate decision profile names are rejected case-insensitively.
    await expect(
      service.createProfile({
        name: 'personal google',
        model: 'gemini-decision-1',
        provider: 'google-ai-studio',
        secrets: { apiKey: 'AIzaSyAnotherKey9999' },
      }),
    ).rejects.toMatchObject({ code: 'DecisionProfileNameExists' });

    // Omitting secrets during rename preserves the existing encrypted key.
    const renamed = await service.updateProfile({
      id: firstProfile.id,
      name: 'Renamed Gemini',
    });
    expect(renamed.profiles[0]?.name).toBe('Renamed Gemini');
    expect(renamed.profiles[0]?.secretHints).toEqual({ apiKey: '••••1234' });

    const second = await service.createProfile({
      name: 'Work Gemini',
      model: 'gemini-decision-1',
      provider: 'google-ai-studio',
      secrets: { apiKey: 'AIzaSyWorkKey5678' },
      activate: true,
    });
    const workId = second.profiles.find((p) => p.name === 'Work Gemini')!.id;
    expect(second.activeProfileId).toBe(workId);
    expect(await credentialProfiles.list('ai')).toHaveLength(2);

    // Removing the active profile falls back to the remaining profile and deletes its orphan credential.
    const afterRemove = await service.removeProfile(workId);
    expect(afterRemove.activeProfileId).toBe(firstProfile.id);
    expect(afterRemove.profiles).toHaveLength(1);
    expect(await credentialProfiles.list('ai')).toHaveLength(1);

    await service.dispose();
    await credentialProfiles.dispose();
  });

  it('tests unsaved draft connections and saved profiles without re-entering secrets', async () => {
    const { service, credentialProfiles } = createDesktopServices();
    mocks.netFetch.mockImplementation(
      async () =>
        new Response(
          JSON.stringify({ answers: { ok: { type: 'noul', noul: 0.99, confidence: 0.99 } } }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
    );

    // Draft test before saving
    await expect(
      service.testConnection(
        {
          model: 'gemini-decision-1',
          provider: 'google-ai-studio',
          secrets: { apiKey: 'AIzaSyDraftKey1234' },
        },
        1,
      ),
    ).resolves.toBeUndefined();

    const firstHeaders = new Headers(mocks.netFetch.mock.calls[0]?.[1]?.headers);
    expect(firstHeaders.get('x-goog-api-key')).toBe('AIzaSyDraftKey1234');

    // Save profile, then test via profileId without passing secrets
    const created = await service.createProfile({
      name: 'Saved Gemini',
      model: 'gemini-decision-1',
      provider: 'google-ai-studio',
      secrets: { apiKey: 'AIzaSySavedKey5678' },
    });
    await expect(
      service.testConnection(
        {
          model: 'gemini-decision-1',
          provider: 'google-ai-studio',
          profileId: created.profiles[0]!.id,
        },
        1,
      ),
    ).resolves.toBeUndefined();

    const secondHeaders = new Headers(mocks.netFetch.mock.calls[1]?.[1]?.headers);
    expect(secondHeaders.get('x-goog-api-key')).toBe('AIzaSySavedKey5678');

    await service.dispose();
    await credentialProfiles.dispose();
  });

  it('rejects selectEntries when no active decision profile is configured', async () => {
    const { service, credentialProfiles } = createDesktopServices();
    await expect(
      service.selectEntries(
        {
          requestId: '11111111-1111-4111-8111-111111111111',
          query: 'select pdfs',
          directoryLabel: 'Docs',
          entries: [{ locator: 'a', name: 'a.pdf', kind: 'file' }],
        },
        1,
      ),
    ).rejects.toMatchObject({ code: 'DecisionProfileNotConfigured' });
    await service.dispose();
    await credentialProfiles.dispose();
  });

  it('batches directories larger than 1000 items across Gemini Decisions calls and merges matches', async () => {
    const { service, credentialProfiles } = createDesktopServices();
    await service.createProfile({
      name: 'Gemini',
      model: 'gemini-decision-1',
      provider: 'google-ai-studio',
      secrets: { apiKey: 'AIzaSyBatchKey1234' },
    });

    mocks.netFetch.mockImplementation(async (_url, init) => {
      const rawBody = typeof init?.body === 'string' ? init.body : '';
      const parsed = JSON.parse(rawBody) as { questions: Record<string, unknown> };
      const answers = Object.fromEntries(
        Object.keys(parsed.questions).map((key) => {
          let noul = 0.05;
          if (key === '1') noul = 0.85;
          else if (key === '1001') noul = 0.97;
          return [key, { type: 'noul', noul, confidence: Math.max(noul, 1 - noul) }];
        }),
      );
      return new Response(JSON.stringify({ answers }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    });

    const entries = Array.from({ length: 1001 }, (_, idx) => ({
      locator: `loc-${idx + 1}`,
      name: `file-${idx + 1}.txt`,
      kind: 'file' as const,
    }));

    const result = await service.selectEntries(
      {
        requestId: '22222222-2222-4222-8222-222222222222',
        query: 'select first and last',
        directoryLabel: 'LargeFolder',
        entries,
      },
      1,
    );

    expect(mocks.netFetch).toHaveBeenCalledTimes(2);
    expect(result.globalComparisonPreserved).toBe(true);
    expect(result.matchedLocators).toEqual(['loc-1', 'loc-1001']);
    expect(result.primaryLocator).toBe('loc-1001');
    await service.dispose();
    await credentialProfiles.dispose();
  });

  it('cancels an in-flight selection request when cancelSelection is called', async () => {
    const { service, credentialProfiles } = createDesktopServices();
    await service.createProfile({
      name: 'Gemini',
      model: 'gemini-decision-1',
      provider: 'google-ai-studio',
      secrets: { apiKey: 'AIzaSyCancelKey1234' },
    });

    let startedResolve!: () => void;
    const started = new Promise<void>((resolve) => {
      startedResolve = resolve;
    });

    mocks.netFetch.mockImplementation(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          startedResolve();
          init?.signal?.addEventListener('abort', () => {
            reject(new DOMException('Aborted', 'AbortError'));
          });
        }),
    );

    const requestId = '33333333-3333-4333-8333-333333333333';
    const pending = service.selectEntries(
      {
        requestId,
        query: 'select pdfs',
        directoryLabel: 'Reports',
        entries: [{ locator: 'loc-1', name: 'one.pdf', kind: 'file' }],
      },
      42,
    );

    await started;
    service.cancelSelection(requestId);
    await expect(pending).rejects.toMatchObject({ code: 'Cancelled' });
    await service.dispose();
    await credentialProfiles.dispose();
  });

  it('omits disabled context fields and directory path from requests sent to the model', async () => {
    const { service, credentialProfiles, preferences } = createDesktopServices();
    await service.createProfile({
      name: 'Gemini',
      model: 'gemini-decision-1',
      provider: 'google-ai-studio',
      secrets: { apiKey: 'AIzaSyContextKey1234' },
    });
    preferences.setContextFields(['size']);

    let capturedBody = '';
    mocks.netFetch.mockImplementation(async (_url, init) => {
      capturedBody = typeof init?.body === 'string' ? init.body : '';
      return new Response(
        JSON.stringify({ answers: { '1': { type: 'noul', noul: 0.9, confidence: 0.9 } } }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    });

    await service.selectEntries(
      {
        requestId: '44444444-4444-4444-8444-444444444444',
        query: 'select large files',
        directoryLabel: 'Private/SecretFolder',
        entries: [
          {
            locator: 'loc-1',
            name: 'report.pdf',
            kind: 'file',
            size: 2048,
            modifiedAt: '2026-12-01T00:00:00.000Z',
            mediaType: 'application/pdf',
          },
        ],
      },
      1,
    );

    expect(capturedBody).toContain('report.pdf');
    expect(capturedBody).toContain('2048');
    expect(capturedBody).not.toContain('Private/SecretFolder');
    expect(capturedBody).not.toContain('2026-12-01T00:00:00.000Z');
    expect(capturedBody).not.toContain('application/pdf');
    expect(capturedBody).not.toContain('"kind"');

    await service.dispose();
    await credentialProfiles.dispose();
  });

  it('applies the configured selectionThreshold preference when selecting entries', async () => {
    const { service, credentialProfiles, preferences } = createDesktopServices();
    await service.createProfile({
      name: 'Gemini',
      model: 'gemini-decision-1',
      provider: 'google-ai-studio',
      secrets: { apiKey: 'AIzaSyThresholdKey1234' },
    });
    preferences.setSelectionThreshold(0.8);

    mocks.netFetch.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          answers: {
            '1': { type: 'noul', noul: 0.85, confidence: 0.85 },
            '2': { type: 'noul', noul: 0.65, confidence: 0.65 },
          },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      ),
    );

    const result = await service.selectEntries(
      {
        requestId: '55555555-5555-4555-8555-555555555555',
        query: 'select matching files',
        directoryLabel: 'Docs',
        entries: [
          { locator: 'loc-1', name: 'high.pdf', kind: 'file' },
          { locator: 'loc-2', name: 'medium.pdf', kind: 'file' },
        ],
      },
      1,
    );

    expect(result.matchedLocators).toEqual(['loc-1']);
    expect(result.primaryLocator).toBe('loc-1');

    await service.dispose();
    await credentialProfiles.dispose();
  });

  it('reads catalog and profiles without loading the Vercel AI SDK or provider SDK', async () => {
    vi.resetModules();
    vi.doMock('ai', () => {
      throw new Error('The Vercel AI SDK must not load before provider execution.');
    });
    vi.doMock('@ai-sdk/google', () => {
      throw new Error('The Google AI SDK must not load before provider execution.');
    });
    try {
      const directory = mkdtempSync(join(tmpdir(), 'terra-decisions-lazy-'));
      tempDirs.push(directory);
      mocks.setUserDataPath(directory);

      const [
        { CredentialProfileService: FreshCredentials },
        { DecisionPreferences: FreshPreferences },
        { createDesktopDecisionService: createFreshService },
      ] = await Promise.all([
        import('@main/credentials'),
        import('./decision-preferences'),
        import('@main/decisions/runtime/desktop-decisions'),
      ]);

      const credentialProfiles = new FreshCredentials(directory);
      const preferences = new FreshPreferences();
      const service = createFreshService(credentialProfiles, preferences);

      expect(service.getCatalog().providers[0]?.id).toBe('google-ai-studio');
      expect(service.getProfiles().profiles).toEqual([]);

      await service.dispose();
      await credentialProfiles.dispose();
    } finally {
      vi.doUnmock('ai');
      vi.doUnmock('@ai-sdk/google');
      vi.resetModules();
    }
  });
});
