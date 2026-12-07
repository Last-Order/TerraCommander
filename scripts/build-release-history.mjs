import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  compareSemverDesc,
  isPrereleaseVersion,
  isValidSemver,
  parseStructuredChangelog,
  readPackageManifest,
  resolveUnreleasedChangelogPath,
  resolveVersionChangelogPath,
} from './changelog.mjs';

export const DEFAULT_HISTORY_LIMIT = 8;
const DEFAULT_REPOSITORY = 'Last-Order/TerraCommander';
const VERSION_FILE_PATTERN = /^v(.+)\.md$/;

function parseGitHubRepo(url) {
  if (typeof url !== 'string') return null;
  const match = /github\.com[:/]([^/]+\/[^/.]+?)(?:\.git)?$/i.exec(url.trim());
  return match ? match[1] : null;
}

function detectGitHubRepo(rootDir) {
  if (process.env.GITHUB_REPOSITORY) return process.env.GITHUB_REPOSITORY;
  try {
    const manifest = readPackageManifest(rootDir);
    const repoField = manifest.repository;
    const repoUrl = typeof repoField === 'string' ? repoField : repoField?.url;
    return parseGitHubRepo(repoUrl) ?? DEFAULT_REPOSITORY;
  } catch {
    return DEFAULT_REPOSITORY;
  }
}

function readGitDate(rootDir, args) {
  try {
    const output = execFileSync('git', args, {
      cwd: rootDir,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    return /^\d{4}-\d{2}-\d{2}$/.test(output) ? output : undefined;
  } catch {
    return undefined;
  }
}

function resolvePublishedDate(rootDir, tag, filePath) {
  return (
    readGitDate(rootDir, ['log', '-1', '--format=%cs', `refs/tags/${tag}`]) ??
    readGitDate(rootDir, ['log', '-1', '--format=%cs', '--', filePath])
  );
}

/**
 * Builds a structured release-history manifest from archived `changelog/v*.md` files.
 */
export function buildReleaseHistory(rootDir, options = {}) {
  const limit = options.limit ?? DEFAULT_HISTORY_LIMIT;
  const repo = options.repo ?? detectGitHubRepo(rootDir);
  const changelogDir = join(rootDir, 'changelog');
  const entriesByVersion = new Map();

  if (existsSync(changelogDir)) {
    for (const fileName of readdirSync(changelogDir)) {
      const match = VERSION_FILE_PATTERN.exec(fileName);
      if (!match) continue;
      const version = match[1];
      if (!isValidSemver(version)) continue;

      const filePath = join(changelogDir, fileName);
      const parsed = parseStructuredChangelog(readFileSync(filePath, 'utf8'));
      if (!parsed.summary && parsed.sections.length === 0) continue;

      const tag = `v${version}`;
      const publishedAt =
        options.currentVersion === version && options.publishedAt
          ? options.publishedAt
          : resolvePublishedDate(rootDir, tag, filePath);

      entriesByVersion.set(version, {
        version,
        tag,
        ...(publishedAt ? { publishedAt } : {}),
        prerelease: isPrereleaseVersion(version),
        ...(parsed.summary ? { summary: parsed.summary } : {}),
        sections: parsed.sections,
        releaseUrl: `https://github.com/${repo}/releases/tag/${tag}`,
      });
    }
  }

  if (
    options.currentVersion &&
    isValidSemver(options.currentVersion) &&
    !entriesByVersion.has(options.currentVersion)
  ) {
    const versionFile = resolveVersionChangelogPath(rootDir, options.currentVersion);
    const unreleasedFile = resolveUnreleasedChangelogPath(rootDir);
    let sourcePath = null;
    if (existsSync(versionFile)) sourcePath = versionFile;
    else if (existsSync(unreleasedFile)) sourcePath = unreleasedFile;
    const parsed = sourcePath
      ? parseStructuredChangelog(readFileSync(sourcePath, 'utf8'))
      : { sections: [] };
    const tag = `v${options.currentVersion}`;
    entriesByVersion.set(options.currentVersion, {
      version: options.currentVersion,
      tag,
      ...(options.publishedAt ? { publishedAt: options.publishedAt } : {}),
      prerelease: isPrereleaseVersion(options.currentVersion),
      ...(parsed.summary ? { summary: parsed.summary } : {}),
      sections: parsed.sections,
      releaseUrl: `https://github.com/${repo}/releases/tag/${tag}`,
    });
  }

  const releases = [...entriesByVersion.values()]
    .sort((left, right) => compareSemverDesc(left.version, right.version))
    .slice(0, limit);

  return {
    schemaVersion: 1,
    releases,
  };
}

function parseArgs(argv) {
  const options = {
    version: null,
    publishedAt: null,
    repo: null,
    limit: DEFAULT_HISTORY_LIMIT,
    output: null,
  };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    const next = argv[index + 1] ?? null;
    if (arg === '--version') {
      options.version = next;
      index += 1;
    } else if (arg === '--published-at') {
      options.publishedAt = next;
      index += 1;
    } else if (arg === '--repo') {
      options.repo = next;
      index += 1;
    } else if (arg === '--limit') {
      const parsed = Number.parseInt(next ?? '', 10);
      if (!Number.isInteger(parsed) || parsed < 1) {
        throw new Error(`Invalid --limit value: ${String(next)}`);
      }
      options.limit = parsed;
      index += 1;
    } else if (arg === '--output') {
      options.output = next;
      index += 1;
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  return options;
}

function main() {
  const rootDir = resolve('.');
  const args = parseArgs(process.argv.slice(2));
  const history = buildReleaseHistory(rootDir, {
    currentVersion: args.version ?? undefined,
    publishedAt: args.publishedAt ?? undefined,
    repo: args.repo ?? undefined,
    limit: args.limit,
  });
  const json = `${JSON.stringify(history, null, 2)}\n`;
  if (args.output) {
    const outputPath = resolve(rootDir, args.output);
    mkdirSync(dirname(outputPath), { recursive: true });
    writeFileSync(outputPath, json, 'utf8');
  } else {
    process.stdout.write(json);
  }
}

const isEntrypoint = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isEntrypoint) {
  try {
    main();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    process.stderr.write(`${message}\n`);
    process.exitCode = 1;
  }
}
