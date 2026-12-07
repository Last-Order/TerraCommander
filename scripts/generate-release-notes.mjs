import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import {
  extractMeaningfulChangelog,
  isValidSemver,
  readPackageManifest,
  resolveUnreleasedChangelogPath,
  resolveVersionChangelogPath,
} from './changelog.mjs';

const VERSION_ONLY_COMMIT = /^v?\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;
const CONVENTIONAL_HEADER = /^([a-z]+)(?:\(([^)]+)\))?(!)?:\s*(.+)$/;
const IGNORED_TYPES = new Set(['docs', 'chore', 'ci', 'test', 'build']);
const IGNORED_SCOPES = new Set(['site', 'release']);

const COMMIT_GROUPS = [
  { key: 'breaking', heading: 'Breaking Changes' },
  { key: 'feat', heading: 'Features' },
  { key: 'fix', heading: 'Bug Fixes' },
  { key: 'perf', heading: 'Performance' },
  { key: 'improve', heading: 'Improvements' },
  { key: 'other', heading: 'Other Changes' },
];

function parseArgs(argv) {
  const options = {
    version: null,
    previousTag: null,
    repo: null,
    output: null,
  };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    const next = argv[index + 1] ?? null;
    if (arg === '--version') {
      options.version = next;
      index += 1;
    } else if (arg === '--previous-tag') {
      options.previousTag = next;
      index += 1;
    } else if (arg === '--repo') {
      options.repo = next;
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

function runGit(rootDir, args) {
  return execFileSync('git', args, {
    cwd: rootDir,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
}

function parseGitHubRepo(url) {
  if (typeof url !== 'string') return null;
  const trimmed = url.trim();
  const match = /github\.com[:/]([^/]+\/[^/.]+?)(?:\.git)?$/i.exec(trimmed);
  return match ? match[1] : null;
}

function detectGitHubRepo(rootDir, manifest) {
  if (process.env.GITHUB_REPOSITORY) {
    return process.env.GITHUB_REPOSITORY;
  }

  const repoField = manifest.repository;
  const repoUrl = typeof repoField === 'string' ? repoField : repoField?.url;
  const fromManifest = parseGitHubRepo(repoUrl);
  if (fromManifest) return fromManifest;

  try {
    return parseGitHubRepo(runGit(rootDir, ['remote', 'get-url', 'origin']));
  } catch {
    return null;
  }
}

function detectPreviousTag(rootDir, currentTag) {
  try {
    const output = runGit(rootDir, ['tag', '--merged', 'HEAD', '--sort=-v:refname', 'v*']);
    if (!output) return null;
    for (const tag of output.split('\n')) {
      const candidate = tag.trim();
      if (candidate && candidate !== currentTag) {
        return candidate;
      }
    }
    return null;
  } catch {
    return null;
  }
}

function readGitCommits(rootDir, previousTag) {
  const range = previousTag ? `${previousTag}..HEAD` : 'HEAD';
  let output = '';
  try {
    output = runGit(rootDir, ['log', range, '--no-merges', '--format=%H%x1f%h%x1f%s%x1f%b%x1e']);
  } catch {
    return [];
  }

  if (!output) return [];

  return output
    .split('\x1e')
    .map((record) => record.trim())
    .filter(Boolean)
    .map((record) => {
      const [hash = '', shortHash = '', subject = '', body = ''] = record.split('\x1f');
      return {
        hash: hash.trim(),
        shortHash: shortHash.trim(),
        subject: subject.trim(),
        body: body.trim(),
      };
    })
    .filter((commit) => commit.subject.length > 0);
}

function formatCommitBullet(description, scope, shortHash) {
  const prefix = scope ? `**${scope}**: ` : '';
  return `- ${prefix}${description} (${shortHash})`;
}

function generateFromGitCommits(rootDir, previousTag) {
  const commits = readGitCommits(rootDir, previousTag);
  const buckets = new Map(COMMIT_GROUPS.map((group) => [group.key, []]));

  for (const commit of commits) {
    if (VERSION_ONLY_COMMIT.test(commit.subject)) {
      continue;
    }

    const breakingFooter = /^BREAKING[ -]CHANGE:\s*(.+)$/m.exec(commit.body);
    const headerMatch = CONVENTIONAL_HEADER.exec(commit.subject);

    if (headerMatch) {
      const [, type, scope, bang, description] = headerMatch;
      const isBreaking = Boolean(bang) || Boolean(breakingFooter);
      const normalizedScope = scope?.trim() || null;

      if (isBreaking) {
        const breakingText = breakingFooter ? breakingFooter[1].trim() : description.trim();
        buckets
          .get('breaking')
          .push(formatCommitBullet(breakingText, normalizedScope, commit.shortHash));
        continue;
      }

      if (IGNORED_TYPES.has(type) || (normalizedScope && IGNORED_SCOPES.has(normalizedScope))) {
        continue;
      }

      if (type === 'feat' || type === 'fix' || type === 'perf') {
        buckets
          .get(type)
          .push(formatCommitBullet(description.trim(), normalizedScope, commit.shortHash));
      } else if (type === 'refactor' || type === 'style') {
        buckets
          .get('improve')
          .push(formatCommitBullet(description.trim(), normalizedScope, commit.shortHash));
      } else {
        buckets
          .get('other')
          .push(formatCommitBullet(description.trim(), normalizedScope, commit.shortHash));
      }
      continue;
    }

    if (breakingFooter) {
      buckets
        .get('breaking')
        .push(formatCommitBullet(breakingFooter[1].trim(), null, commit.shortHash));
    } else {
      buckets.get('other').push(formatCommitBullet(commit.subject, null, commit.shortHash));
    }
  }

  const sections = [];
  for (const group of COMMIT_GROUPS) {
    const entries = buckets.get(group.key);
    if (entries && entries.length > 0) {
      sections.push(`## ${group.heading}\n\n${entries.join('\n')}`);
    }
  }

  return sections.length > 0 ? sections.join('\n\n') : 'Maintenance release.';
}

function resolveNotesBody(rootDir, version, previousTag) {
  const versionChangelogPath = resolveVersionChangelogPath(rootDir, version);
  if (existsSync(versionChangelogPath)) {
    const notes = extractMeaningfulChangelog(readFileSync(versionChangelogPath, 'utf8'));
    if (notes) return notes;
  }

  const unreleasedChangelogPath = resolveUnreleasedChangelogPath(rootDir);
  if (existsSync(unreleasedChangelogPath)) {
    const notes = extractMeaningfulChangelog(readFileSync(unreleasedChangelogPath, 'utf8'));
    if (notes) {
      process.stderr.write(
        `Notice: changelog/v${version}.md was not found; using changelog/unreleased.md instead.\n`,
      );
      return notes;
    }
  }

  process.stderr.write(
    `Notice: no changelog entries found for v${version}; generating release notes from Git commits.\n`,
  );
  return generateFromGitCommits(rootDir, previousTag);
}

function main() {
  const rootDir = resolve('.');
  const args = parseArgs(process.argv.slice(2));
  const manifest = readPackageManifest(rootDir);
  const version = args.version ?? manifest.version;
  if (!isValidSemver(version)) {
    throw new Error(`Invalid version: ${String(version)}`);
  }

  const currentTag = `v${version}`;
  const previousTag = args.previousTag ?? detectPreviousTag(rootDir, currentTag);
  const repo = args.repo ?? detectGitHubRepo(rootDir, manifest);

  let body = resolveNotesBody(rootDir, version, previousTag);
  if (previousTag && repo && !body.includes('Full Changelog')) {
    body = `${body}\n\n**Full Changelog**: https://github.com/${repo}/compare/${previousTag}...${currentTag}`;
  }

  const finalText = `${body.trimEnd()}\n`;
  if (args.output) {
    const outputPath = resolve(rootDir, args.output);
    mkdirSync(dirname(outputPath), { recursive: true });
    writeFileSync(outputPath, finalText, 'utf8');
  } else {
    process.stdout.write(finalText);
  }
}

try {
  main();
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  process.stderr.write(`${message}\n`);
  process.exitCode = 1;
}
