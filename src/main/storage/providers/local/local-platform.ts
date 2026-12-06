import { posix, win32 } from 'node:path';

const windowsInvalidNameChars = /[<>:"\\|?*]/;
const windowsTrailingDotOrSpace = /[. ]$/;
const windowsReservedName = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i;
const windowsInvalidLocatorChars = /[\\/:]|[. ]$/;

function hasControlCharacter(value: string): boolean {
  for (const character of value) {
    if (character.charCodeAt(0) < 32) return true;
  }
  return false;
}

export function isWindowsPlatform(): boolean {
  return process.platform === 'win32';
}

export function isLocalCaseSensitive(): boolean {
  return process.platform !== 'win32' && process.platform !== 'darwin';
}

export function isValidLocalEntryName(name: string): boolean {
  if (!name.trim() || name === '.' || name === '..' || name.includes('/') || name.includes('\0')) {
    return false;
  }
  if (!isWindowsPlatform()) return true;
  return !(
    windowsInvalidNameChars.test(name) ||
    windowsTrailingDotOrSpace.test(name) ||
    hasControlCharacter(name) ||
    windowsReservedName.test(name)
  );
}

export function isValidLocalLocatorSegment(segment: string): boolean {
  if (
    !segment ||
    segment === '.' ||
    segment === '..' ||
    segment.includes('/') ||
    segment.includes('\0')
  ) {
    return false;
  }
  if (!isWindowsPlatform()) return true;
  return !windowsInvalidLocatorChars.test(segment);
}

export function isSameOrSubpath(parentPath: string, childPath: string): boolean {
  const pathOps = isWindowsPlatform() ? win32 : posix;
  const caseSensitive = isLocalCaseSensitive();
  const parent = caseSensitive ? parentPath : parentPath.toLowerCase();
  const child = caseSensitive ? childPath : childPath.toLowerCase();
  const rel = pathOps.relative(parent, child);
  return (
    rel === '' || (rel !== '..' && !rel.startsWith(`..${pathOps.sep}`) && !pathOps.isAbsolute(rel))
  );
}

export function splitLocalLocator(locator: string): string[] {
  return locator === '.' ? [] : locator.split('/');
}

export function joinLocalLocator(parent: string, name: string): string {
  return posix.join(parent, name);
}

export function parentLocalLocator(locator: string): string {
  return posix.dirname(locator);
}
