import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export const CHANGELOG_SECTIONS = ['Breaking Changes', 'Added', 'Changed', 'Fixed', 'Removed'];

export const UNRELEASED_TEMPLATE = `${CHANGELOG_SECTIONS.map((section) => `## ${section}\n`).join('\n')}`;

const SEMVER_PATTERN =
  /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/;

const SECTION_KIND_MAP = new Map([
  ['breaking changes', 'breaking'],
  ['added', 'added'],
  ['features', 'added'],
  ['changed', 'changed'],
  ['improvements', 'changed'],
  ['performance', 'changed'],
  ['fixed', 'fixed'],
  ['bug fixes', 'fixed'],
  ['removed', 'removed'],
]);

export function parseSemver(version) {
  if (typeof version !== 'string') return null;
  const match = SEMVER_PATTERN.exec(version.trim());
  if (!match) return null;
  const [, major, minor, patch, prerelease = ''] = match;
  return {
    major: Number(major),
    minor: Number(minor),
    patch: Number(patch),
    prerelease: prerelease ? prerelease.split('.') : [],
  };
}

export function isValidSemver(version) {
  return parseSemver(version) !== null;
}

export function isPrereleaseVersion(version) {
  const parsed = parseSemver(version);
  return parsed ? parsed.prerelease.length > 0 : false;
}

export function compareSemver(left, right) {
  const a = parseSemver(left);
  const b = parseSemver(right);
  if (!a || !b) return String(left).localeCompare(String(right));
  if (a.major !== b.major) return a.major - b.major;
  if (a.minor !== b.minor) return a.minor - b.minor;
  if (a.patch !== b.patch) return a.patch - b.patch;

  if (a.prerelease.length === 0 && b.prerelease.length === 0) return 0;
  if (a.prerelease.length === 0) return 1;
  if (b.prerelease.length === 0) return -1;

  const length = Math.max(a.prerelease.length, b.prerelease.length);
  for (let index = 0; index < length; index += 1) {
    const idA = a.prerelease[index];
    const idB = b.prerelease[index];
    if (idA === undefined) return -1;
    if (idB === undefined) return 1;
    const numA = /^\d+$/.test(idA) ? Number(idA) : null;
    const numB = /^\d+$/.test(idB) ? Number(idB) : null;
    if (numA !== null && numB !== null) {
      if (numA !== numB) return numA - numB;
    } else if (numA !== null) {
      return -1;
    } else if (numB !== null) {
      return 1;
    } else if (idA !== idB) {
      return idA < idB ? -1 : 1;
    }
  }
  return 0;
}

export function compareSemverDesc(left, right) {
  return compareSemver(right, left);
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

function parseSectionItems(lines) {
  const items = [];
  let current = '';

  const flush = () => {
    const trimmed = current.trim();
    if (trimmed) items.push(trimmed);
    current = '';
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      flush();
      continue;
    }
    const bulletMatch = /^[-*+]\s+(.+)$/.exec(trimmed);
    if (bulletMatch) {
      flush();
      current = bulletMatch[1].trim();
    } else if (current) {
      current = `${current} ${trimmed}`;
    } else {
      current = trimmed;
    }
  }
  flush();
  return items;
}

/**
 * Parses a changelog markdown file into a structured summary and non-empty sections.
 */
export function parseStructuredChangelog(markdown) {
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
  const rawSections = [];
  let currentSection = null;

  for (; index < lines.length; index += 1) {
    const line = lines[index];
    const headingMatch = /^##\s+(.+)$/.exec(line);
    if (headingMatch) {
      currentSection = { heading: headingMatch[1].trim(), lines: [] };
      rawSections.push(currentSection);
    } else if (currentSection) {
      currentSection.lines.push(line);
    } else {
      introLines.push(line);
    }
  }

  const summary = introLines
    .join('\n')
    .trim()
    .replace(/\n{2,}/g, '\n');
  const sections = [];

  for (const section of rawSections) {
    const items = parseSectionItems(section.lines);
    if (items.length === 0) continue;
    const kind = SECTION_KIND_MAP.get(section.heading.toLowerCase()) ?? 'other';
    sections.push({
      kind,
      heading: section.heading,
      items,
    });
  }

  return {
    ...(summary ? { summary } : {}),
    sections,
  };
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
