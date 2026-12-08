export const externalLinks = ['repository', 'releases', 'issues', 'googleDriveSetupGuide'] as const;
export type ExternalLink = (typeof externalLinks)[number];

export interface AppInfo {
  name: string;
  version: string;
  platform: string;
  arch: string;
  versions: { electron: string; chromium: string; node: string };
}

const platformNames = new Map<string, string>([
  ['win32', 'Windows'],
  ['darwin', 'macOS'],
  ['linux', 'Linux'],
]);

export function formatPlatform(platform: string, arch?: string): string {
  const name = platformNames.get(platform) ?? platform;
  return arch ? `${name} (${arch})` : name;
}
