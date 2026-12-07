import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import {
  extractMeaningfulChangelog,
  isValidSemver,
  readPackageVersion,
  resolveUnreleasedChangelogPath,
  resolveVersionChangelogPath,
  UNRELEASED_TEMPLATE,
} from './changelog.mjs';

function parseArgs(argv) {
  let version = null;
  let force = false;

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--force') {
      force = true;
    } else if (arg === '--version') {
      version = argv[index + 1] ?? null;
      index += 1;
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  return { version, force };
}

function main() {
  const rootDir = resolve('.');
  const args = parseArgs(process.argv.slice(2));
  const version = args.version ?? readPackageVersion(rootDir);
  if (!isValidSemver(version)) {
    throw new Error(`Invalid version: ${String(version)}`);
  }

  const unreleasedPath = resolveUnreleasedChangelogPath(rootDir);
  if (!existsSync(unreleasedPath)) {
    throw new Error(`Missing unreleased changelog: ${relative(rootDir, unreleasedPath)}`);
  }

  const content = extractMeaningfulChangelog(readFileSync(unreleasedPath, 'utf8'));
  if (!content) {
    throw new Error('changelog/unreleased.md has no entries to archive.');
  }

  const targetPath = resolveVersionChangelogPath(rootDir, version);
  if (existsSync(targetPath) && !args.force) {
    throw new Error(
      `${relative(rootDir, targetPath)} already exists. Pass --force to overwrite it.`,
    );
  }

  mkdirSync(dirname(targetPath), { recursive: true });
  writeFileSync(targetPath, `# v${version}\n\n${content}\n`, 'utf8');
  writeFileSync(unreleasedPath, UNRELEASED_TEMPLATE, 'utf8');

  process.stdout.write(`Archived changelog to ${relative(rootDir, targetPath)}\n`);
}

try {
  main();
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  process.stderr.write(`${message}\n`);
  process.exitCode = 1;
}
