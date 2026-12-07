import { describe, expect, it } from 'vitest';
import { formatPlatform } from './app-info';

describe('formatPlatform', () => {
  it('formats known operating system identifiers with optional architecture', () => {
    expect(formatPlatform('win32', 'x64')).toBe('Windows (x64)');
    expect(formatPlatform('darwin', 'arm64')).toBe('macOS (arm64)');
    expect(formatPlatform('linux', 'x64')).toBe('Linux (x64)');
    expect(formatPlatform('win32')).toBe('Windows');
  });

  it('preserves unknown platform identifiers', () => {
    expect(formatPlatform('freebsd', 'x64')).toBe('freebsd (x64)');
    expect(formatPlatform('freebsd')).toBe('freebsd');
  });
});
