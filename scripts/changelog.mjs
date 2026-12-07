import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export const CHANGELOG_SECTIONS = ['Breaking Changes', 'Added', 'Changed', 'Fixed', 'Removed'];

export const UNRELEASED_TEMPLATE = `${CHANGELOG_SECTIONS.map((section) => `## ${section}\n`).join('\n')}`;

const SEMVER_PATTERN =
  /^\d+\.\d+\.\d+(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;

export function isValidSemver(version) {
  return typeof version === 'string' && SEMVER_PATTERN.test(version);
}

export function isPrereleaseVersion(version) {
  const withoutBuild = version.split('+', 1)[0];
  return withoutBuild.includes('-');
}

export function readPackageManifest(rootDir) {
  const raw = readFileSync(join(rootDir, 'package.json'), 'utf8');
  return JSON.parse(raw);
}

export function readPackageVersion(rootDir) {
  const manifest = readPackageManifest(rootDir);
  if (!isValidSemver(manifest.version)) {
    throw new Error(`Invalid package.json version: ${String(manifest.version)}`);
  }
  return manifest.version;
}

export function resolveVersionChangelogPath(rootDir, version) {
  return join(rootDir, 'changelog', `v${version}.md`);
}

export function resolveUnreleasedChangelogPath(rootDir) {
  return join(rootDir, 'changelog', 'unreleased.md');
}

function stripHtmlComments(text) {
  return text.replace(/<!--[\s\S]*?-->/g, '');
}

/**
 * Normalizes a changelog markdown file by dropping an optional top-level `# ...`
 * title and omitting any `## ...` sections that contain no entries.
 */
export function extractMeaningfulChangelog(markdown) {
  const cleaned = stripHtmlComments(markdown).replace(/\r\n/g, '\n');
  const lines = cleaned.split('\n');

  let index = 0;
  while (index < lines.length && lines[index].trim() === '') {
    index += 1;
  }
  if (index < lines.length && /^#\s+/.test(lines[index])) {
    index += 1;
  }

  const introLines = [];
  const sections = [];
  let currentSection = null;

  for (; index < lines.length; index += 1) {
    const line = lines[index];
    const headingMatch = /^##\s+(.+)$/.exec(line);
    if (headingMatch) {
      currentSection = { heading: headingMatch[1].trim(), lines: [] };
      sections.push(currentSection);
    } else if (currentSection) {
      currentSection.lines.push(line);
    } else {
      introLines.push(line);
    }
  }

  const parts = [];
  const intro = introLines.join('\n').trim();
  if (intro.length > 0) {
    parts.push(intro);
  }

  for (const section of sections) {
    const body = section.lines.join('\n').trim();
    if (body.length > 0) {
      parts.push(`## ${section.heading}\n\n${body}`);
    }
  }

  return parts.join('\n\n').trim();
}
