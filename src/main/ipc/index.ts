import { app, shell, type BrowserWindow } from 'electron';
import { z } from 'zod';
import type { AccountSetupRequest } from '@shared/accounts';
import { channels, externalLinks, type AppInfo, type ExternalLink } from '@shared/contracts';
import { storageProviders } from '@shared/storage-browser';
import { AccountError } from '../accounts/core/errors';
import { accountSetupSchema } from '../accounts/core/models';
import { isTrustedRenderer } from '../security';
import type { ApplicationServices } from '../services/application-services';
import {
  languagePreferenceSchema,
  type LanguagePreferencesPort,
} from '../services/preferences/language-preferences';
import type { StorageBrowser } from '../services/storage/storage-browser';
import { entryRefSchema } from '../storage/core/validation';
import { registerCredentialsIpc } from './credentials';
import { registerDecisionIpc } from './decisions';
import { registerDownloadIpc } from './downloads';
import { createTrustedIpc } from './helpers';
import { registerSettingsIpc } from './settings';
import { registerTaskIpc } from './tasks';
import { registerUpdateIpc } from './updates';

const connectionId = z
  .string()
  .min(1)
  .max(128)
  .regex(/^[A-Za-z0-9-]+$/);
const spaceId = z.string().min(1).max(1024);
const directory = entryRefSchema.extend({
  connectionId,
  spaceId,
  locator: z.string().min(1).max(32_768),
});
const noArguments = z.tuple([]);

const externalLinkUrls: Record<ExternalLink, string> = {
  repository: 'https://github.com/Last-Order/TerraCommander',
  releases: 'https://github.com/Last-Order/TerraCommander/releases',
  issues: 'https://github.com/Last-Order/TerraCommander/issues',
  googleDriveSetupGuide: 'https://last-order.github.io/TerraCommander/google-drive-setup.html',
};

function readAppInfo(): AppInfo {
  return {
    name: app.getName(),
    version: app.getVersion(),
    platform: process.platform,
    arch: process.arch,
    versions: {
      electron: process.versions.electron ?? 'unknown',
      chromium: process.versions.chrome ?? 'unknown',
      node: process.versions.node,
    },
  };
}

export function registerIpcHandlers(
  getWindow: () => BrowserWindow | null,
  entryUrl: string,
  services: ApplicationServices,
  language: LanguagePreferencesPort,
): void {
  const ipc = createTrustedIpc(getWindow, entryUrl);
  const observedBrowsers = new WeakMap<StorageBrowser, Set<number>>();

  async function getStorageBrowser(window: BrowserWindow): Promise<StorageBrowser> {
    const { browser } = await services.storage.get();
    if (
      window.webContents.isDestroyed() ||
      !isTrustedRenderer(window.webContents.mainFrame.url, entryUrl)
    ) {
      throw new Error('Renderer session closed');
    }
    let owners = observedBrowsers.get(browser);
    if (!owners) {
      owners = new Set();
      observedBrowsers.set(browser, owners);
    }
    const owner = window.webContents.id;
    if (!owners.has(owner)) {
      owners.add(owner);
      ipc.observeRendererSession(window, (id) => browser.cancelOwnerOperations(id));
    }
    return browser;
  }

  ipc.handle(channels.getAppInfo, noArguments, (): AppInfo => readAppInfo());
  ipc.handle(channels.openExternalLink, z.tuple([z.enum(externalLinks)]), async (_window, link) => {
    try {
      const url =
        link === 'googleDriveSetupGuide'
          ? `${externalLinkUrls[link]}?lang=${encodeURIComponent(language.get().language)}`
          : externalLinkUrls[link];
      await shell.openExternal(url);
    } catch (error) {
      throw new AccountError('BrowserUnavailable', error);
    }
  });

  registerSettingsIpc(ipc, services);
  registerCredentialsIpc(ipc, services);
  registerDecisionIpc(ipc, entryUrl, services);
  registerDownloadIpc(ipc);
  registerTaskIpc(ipc, entryUrl, services);
  registerUpdateIpc(ipc, entryUrl, services);

  ipc.handle(channels.getLanguage, noArguments, () => language.get());
  ipc.handle(channels.setLanguage, z.tuple([languagePreferenceSchema]), (_window, preference) =>
    language.set(preference),
  );

  function handleStorage<A extends unknown[], T>(
    channel: string,
    schema: z.ZodType<A>,
    run: (browser: StorageBrowser, window: BrowserWindow, ...args: A) => T | Promise<T>,
  ): void {
    ipc.handle(channel, schema, async (window, ...args) =>
      run(await getStorageBrowser(window), window, ...args),
    );
  }

  handleStorage(channels.listConnections, noArguments, (browser) => browser.listConnections());
  handleStorage(
    channels.listSpaces,
    z.tuple([connectionId, z.boolean().optional()]),
    (browser, _window, id, refresh?: boolean) => browser.listSpaces(id, refresh),
  );
  handleStorage(
    channels.saveSpaces,
    z.tuple([connectionId, z.array(spaceId).refine((ids) => new Set(ids).size === ids.length)]),
    (browser, _window, id, spaces) => browser.saveSpaces(id, spaces),
  );
  handleStorage(
    channels.getProviderSetupInfo,
    z.tuple([z.enum(storageProviders)]),
    (browser, _window, provider) => browser.getProviderSetupInfo(provider),
  );
  handleStorage(
    channels.addConnection,
    z.tuple([z.enum(storageProviders), accountSetupSchema.optional()]),
    (browser, window, provider, setup?: AccountSetupRequest) =>
      browser.addConnection(provider, setup, window.webContents.id),
  );
  handleStorage(channels.removeConnection, z.tuple([z.uuid()]), (browser, _window, id) =>
    browser.removeConnection(id),
  );
  handleStorage(channels.reauthorize, z.tuple([z.uuid()]), (browser, window, id) =>
    browser.reauthorize(id, window.webContents.id),
  );
  handleStorage(channels.cancelAuthorization, noArguments, (browser, window) =>
    browser.cancelAuthorization(window.webContents.id),
  );
  handleStorage(
    channels.listDirectory,
    z.tuple([directory, z.string().min(1).max(65_536).optional()]),
    (browser, _window, parent, cursor?: string) => browser.listDirectory(parent, cursor),
  );
  handleStorage(
    channels.measureDirectorySize,
    z.tuple([z.uuid(), z.array(directory).min(1)]),
    (browser, window, id, folders) =>
      browser.measureDirectorySize(id, folders, window.webContents.id),
  );
  handleStorage(channels.cancelDirectoryMeasurement, z.tuple([z.uuid()]), (browser, _window, id) =>
    browser.cancelDirectoryMeasurement(id),
  );
}
