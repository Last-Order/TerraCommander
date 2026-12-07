import { describe, expect, it } from 'vitest';
import { detectUpdateCapability } from './update-capabilities';

describe('detectUpdateCapability', () => {
  it('disables updates in unpackaged development builds', () => {
    expect(
      detectUpdateCapability({
        isPackaged: false,
        platform: 'win32',
        env: {},
        macSigned: true,
      }),
    ).toBe('unsupported');
  });

  it('distinguishes Windows NSIS installs from portable executables', () => {
    expect(
      detectUpdateCapability({
        isPackaged: true,
        platform: 'win32',
        env: {},
        macSigned: false,
      }),
    ).toBe('auto-install');

    expect(
      detectUpdateCapability({
        isPackaged: true,
        platform: 'win32',
        env: { PORTABLE_EXECUTABLE_DIR: 'D:\\Portable' },
        macSigned: false,
      }),
    ).toBe('manual-download');
  });

  it('distinguishes Linux AppImage builds from deb/tarball installs', () => {
    expect(
      detectUpdateCapability({
        isPackaged: true,
        platform: 'linux',
        env: { APPIMAGE: '/opt/TerraCommander.AppImage' },
        macSigned: false,
      }),
    ).toBe('auto-install');

    expect(
      detectUpdateCapability({
        isPackaged: true,
        platform: 'linux',
        env: {},
        macSigned: false,
      }),
    ).toBe('manual-download');
  });

  it('requires signed macOS builds for automatic installation', () => {
    expect(
      detectUpdateCapability({
        isPackaged: true,
        platform: 'darwin',
        env: {},
        macSigned: false,
      }),
    ).toBe('manual-download');

    expect(
      detectUpdateCapability({
        isPackaged: true,
        platform: 'darwin',
        env: {},
        macSigned: true,
      }),
    ).toBe('auto-install');
  });
});
