import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { app } from 'electron';
import log from 'electron-log/main';
import bundledReleaseHistory from 'virtual:release-history';
import { z } from 'zod';
import {
  buildReleaseTagUrl,
  compareSemverDesc,
  formatReleaseTag,
  GITHUB_RELEASES_URL,
  isPrereleaseVersion,
  parseSemver,
  RELEASE_HISTORY_CACHE_LIMIT,
  releaseNoteSectionKinds,
  type ReleaseHistory,
  type ReleaseNoteEntry,
} from '@shared/updates';

const RELEASE_ASSET_TIMEOUT_MS = 10_000;
const RELEASE_URL_PREFIX = `${GITHUB_RELEASES_URL}/`;

const releaseNoteSectionSchema = z.object({
  kind: z.enum(releaseNoteSectionKinds),
  heading: z.string().min(1).max(120),
  items: z.array(z.string().min(1).max(2000)).max(100),
});

const releaseNoteEntrySchema = z.object({
  version: z
    .string()
    .min(1)
    .max(64)
    .refine((value) => parseSemver(value) !== null),
  tag: z.string().min(1).max(72),
  publishedAt: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  prerelease: z.boolean(),
  summary: z.string().min(1).max(2000).optional(),
  sections: z.array(releaseNoteSectionSchema).max(20),
  releaseUrl: z
    .string()
    .max(512)
    .refine((url) => url.startsWith(RELEASE_URL_PREFIX)),
});

export const releaseHistorySchema = z.object({
  schemaVersion: z.literal(1),
  releases: z.array(releaseNoteEntrySchema).max(20),
});

function normalizeEntry(entry: z.infer<typeof releaseNoteEntrySchema>): ReleaseNoteEntry {
  return {
    version: entry.version,
    tag: entry.tag,
    ...(entry.publishedAt ? { publishedAt: entry.publishedAt } : {}),
    prerelease: entry.prerelease,
    ...(entry.summary ? { summary: entry.summary } : {}),
    sections: entry.sections.map((section) => ({
      kind: section.kind,
      heading: section.heading,
      items: [...section.items],
    })),
    releaseUrl: entry.releaseUrl,
  };
}

export function parseReleaseHistory(raw: unknown): ReleaseHistory | null {
  const parsed = releaseHistorySchema.safeParse(raw);
  if (!parsed.success) return null;
  return {
    schemaVersion: 1,
    releases: parsed.data.releases.map(normalizeEntry),
  };
}

export function mergeReleaseHistories(
  primary: ReleaseHistory | null,
  fallback: ReleaseHistory,
  limit: number = RELEASE_HISTORY_CACHE_LIMIT,
): ReleaseHistory {
  const byVersion = new Map<string, ReleaseNoteEntry>();

  for (const entry of fallback.releases) {
    byVersion.set(entry.version, entry);
  }

  if (primary) {
    for (const entry of primary.releases) {
      const existing = byVersion.get(entry.version);
      if (existing && !entry.publishedAt && existing.publishedAt) {
        byVersion.set(entry.version, { ...entry, publishedAt: existing.publishedAt });
      } else {
        byVersion.set(entry.version, entry);
      }
    }
  }

  const releases = [...byVersion.values()]
    .sort((left, right) => compareSemverDesc(left.version, right.version))
    .slice(0, limit);

  return { schemaVersion: 1, releases };
}

function stripHtmlTags(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(?:p|li|div|h[1-6])>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\r\n/g, '\n')
    .trim();
}

export function synthesizeFallbackReleaseEntry(options: {
  version: string;
  publishedAt?: string;
  releaseNotes?: string | null;
}): ReleaseNoteEntry {
  const tag = formatReleaseTag(options.version);
  const plain = options.releaseNotes ? stripHtmlTags(options.releaseNotes) : '';
  const lines = plain
    .split('\n')
    .map((line) => line.replace(/^[-*+]\s+/, '').trim())
    .filter(Boolean)
    .slice(0, 30);

  return {
    version: options.version,
    tag,
    ...(options.publishedAt ? { publishedAt: options.publishedAt } : {}),
    prerelease: isPrereleaseVersion(options.version),
    sections:
      lines.length > 0
        ? [
            {
              kind: 'other',
              heading: 'Highlights',
              items: lines,
            },
          ]
        : [],
    releaseUrl: buildReleaseTagUrl(tag),
  };
}

export function buildReleaseHistoryAssetUrl(tag: string): string {
  return `${GITHUB_RELEASES_URL}/download/${encodeURIComponent(tag)}/release-history.json`;
}

/** Manages bundled, cached, and remote GitHub Release changelog history. */
export class ReleaseHistoryStore {
  private readonly bundled: ReleaseHistory;
  private readonly cachePath: string;
  private cached: ReleaseHistory | null | undefined;
  private inMemoryExtras: ReleaseHistory | null = null;
  private readonly fetchImpl: typeof fetch;

  constructor(options?: {
    bundled?: ReleaseHistory;
    cachePath?: string;
    fetchImpl?: typeof fetch;
  }) {
    this.bundled = options?.bundled ?? bundledReleaseHistory;
    this.cachePath =
      options?.cachePath ?? join(app.getPath('userData'), 'update-cache', 'release-history.json');
    this.fetchImpl = options?.fetchImpl ?? globalThis.fetch;
  }

  getHistory(): ReleaseHistory {
    const persisted = this.readCached();
    const combinedRemote =
      this.inMemoryExtras && persisted
        ? mergeReleaseHistories(persisted, this.inMemoryExtras)
        : (persisted ?? this.inMemoryExtras);
    return mergeReleaseHistories(combinedRemote, this.bundled);
  }

  async fetchForTag(
    tag: string,
    fallback?: { version: string; publishedAt?: string; releaseNotes?: string | null },
  ): Promise<ReleaseHistory> {
    const assetUrl = buildReleaseHistoryAssetUrl(tag);
    try {
      const response = await this.fetchImpl(assetUrl, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(RELEASE_ASSET_TIMEOUT_MS),
      });
      if (response.ok) {
        const json: unknown = await response.json();
        const parsed = parseReleaseHistory(json);
        if (parsed && parsed.releases.length > 0) {
          const merged = mergeReleaseHistories(parsed, this.getHistory());
          this.writeCached(merged);
          return merged;
        }
        log.warn('Remote release-history.json failed schema validation', { tag });
      }
    } catch (error) {
      log.debug('Could not fetch remote release-history.json', {
        tag,
        reason: error instanceof Error ? error.message : String(error),
      });
    }

    if (fallback && parseSemver(fallback.version)) {
      const current = this.getHistory();
      if (!current.releases.some((entry) => entry.version === fallback.version)) {
        const entry = synthesizeFallbackReleaseEntry(fallback);
        this.inMemoryExtras = mergeReleaseHistories(
          { schemaVersion: 1, releases: [entry] },
          this.inMemoryExtras ?? { schemaVersion: 1, releases: [] },
        );
      }
    }

    return this.getHistory();
  }

  private readCached(): ReleaseHistory | null {
    if (this.cached !== undefined) return this.cached;
    if (!existsSync(this.cachePath)) {
      this.cached = null;
      return null;
    }
    try {
      const raw = JSON.parse(readFileSync(this.cachePath, 'utf8')) as unknown;
      this.cached = parseReleaseHistory(raw);
      return this.cached;
    } catch {
      this.cached = null;
      return null;
    }
  }

  private writeCached(history: ReleaseHistory): void {
    this.cached = history;
    try {
      mkdirSync(dirname(this.cachePath), { recursive: true });
      writeFileSync(this.cachePath, `${JSON.stringify(history, null, 2)}\n`, 'utf8');
    } catch (error) {
      log.warn('Could not persist cached release history', {
        reason: error instanceof Error ? error.message : String(error),
      });
    }
  }
}
