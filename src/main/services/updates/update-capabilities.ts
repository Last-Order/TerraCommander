import type { UpdateCapability } from '@shared/updates';

export interface UpdateEnvironment {
  isPackaged: boolean;
  platform: NodeJS.Platform;
  env: NodeJS.ProcessEnv;
  macSigned: boolean;
}

/** Determines whether the running package supports in-place silent updates or manual download fallback. */
export function detectUpdateCapability(environment: UpdateEnvironment): UpdateCapability {
  if (!environment.isPackaged) return 'unsupported';

  if (environment.platform === 'win32') {
    return environment.env.PORTABLE_EXECUTABLE_DIR ? 'manual-download' : 'auto-install';
  }

  if (environment.platform === 'linux') {
    return environment.env.APPIMAGE ? 'auto-install' : 'manual-download';
  }

  if (environment.platform === 'darwin') {
    return environment.macSigned ? 'auto-install' : 'manual-download';
  }

  return 'manual-download';
}
