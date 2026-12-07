import { mkdtempDisposable } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { GITHUB_RELEASES_URL, type ReleaseHistory } from '@shared/updates';
import { mergeReleaseHistories, parseReleaseHistory, ReleaseHistoryStore } from './release-history';

vi.mock('electron', () => ({
  app: { getPath: () => tmpdir() },
}));

function makeEntry(version: string, publishedAt?: string) {
  return {
    version,
    tag: `v${version}`,
    ...(publishedAt ? { publishedAt } : {}),
    prerelease: version.includes('-'),
    sections: [{ kind: 'added' as const, heading: 'Added', items: [`Feature in ${version}`] }],
    releaseUrl: `${GITHUB_RELEASES_URL}/tag/v${version}`,
  };
}

describe('release history validation and merging', () => {
  it('rejects untrusted release URLs and malformed versions', () => {
    expect(
      parseReleaseHistory({
        schemaVersion: 1,
        releases: [
          {
            ...makeEntry('1.0.0'),
            releaseUrl: 'https://evil.example/releases/tag/v1.0.0',
          },
        ],
      }),
    ).toBeNull();

    expect(
      parseReleaseHistory({
        schemaVersion: 1,
        releases: [{ ...makeEntry('1.0.0'), version: 'not-semver' }],
      }),
    ).toBeNull();
  });

  it('merges histories deduplicated by semver descending and preserves dates', () => {
    const fallback: ReleaseHistory = {
      schemaVersion: 1,
      releases: [makeEntry('1.0.0-beta.1', '2026-11-01'), makeEntry('1.0.0-beta.2', '2026-11-10')],
    };
    const primary: ReleaseHistory = {
      schemaVersion: 1,
      releases: [makeEntry('1.0.0', '2026-12-01'), makeEntry('1.0.0-beta.2')],
    };

    const merged = mergeReleaseHistories(primary, fallback, 3);
    expect(merged.releases.map((entry) => entry.version)).toEqual([
      '1.0.0',
      '1.0.0-beta.2',
      '1.0.0-beta.1',
    ]);
    expect(merged.releases[1]?.publishedAt).toBe('2026-11-10');
  });

  it('fetches, validates, caches, and falls back when remote release-history.json is unavailable', async () => {
    await using temp = await mkdtempDisposable(join(tmpdir(), 'terra-release-history-'));
    const cachePath = join(temp.path, 'update-cache', 'release-history.json');
    const bundled: ReleaseHistory = {
      schemaVersion: 1,
      releases: [makeEntry('1.0.0-beta.1', '2026-11-01')],
    };
    const remote: ReleaseHistory = {
      schemaVersion: 1,
      releases: [makeEntry('1.0.0', '2026-12-01'), makeEntry('1.0.0-beta.1', '2026-11-01')],
    };

    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response(JSON.stringify(remote), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const store = new ReleaseHistoryStore({ bundled, cachePath, fetchImpl });
    expect(store.getHistory().releases.map((entry) => entry.version)).toEqual(['1.0.0-beta.1']);

    const updated = await store.fetchForTag('v1.0.0');
    expect(updated.releases.map((entry) => entry.version)).toEqual(['1.0.0', '1.0.0-beta.1']);

    // A fresh store reads the persisted disk cache even while offline.
    const offlineFetch = vi.fn<typeof fetch>().mockRejectedValue(new Error('offline'));
    const reloaded = new ReleaseHistoryStore({ bundled, cachePath, fetchImpl: offlineFetch });
    expect(reloaded.getHistory().releases.map((entry) => entry.version)).toEqual([
      '1.0.0',
      '1.0.0-beta.1',
    ]);

    // When a new version lacks release-history.json, fallback release notes synthesize an entry safely.
    const synthesized = await reloaded.fetchForTag('v1.1.0', {
      version: '1.1.0',
      publishedAt: '2026-12-08',
      releaseNotes: '<p>- Added <b>sync</b> support</p>',
    });
    expect(synthesized.releases[0]).toMatchObject({
      version: '1.1.0',
      tag: 'v1.1.0',
      publishedAt: '2026-12-08',
      sections: [{ kind: 'other', items: ['Added sync support'] }],
    });
  });
});
