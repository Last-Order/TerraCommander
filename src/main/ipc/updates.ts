import type { BrowserWindow } from 'electron';
import { z } from 'zod';
import { channels } from '@shared/contracts';
import { isTrustedRenderer } from '../security';
import type { ApplicationServices } from '../services/application-services';
import type { UpdateService } from '../services/updates/update-service';
import type { TrustedIpc } from './helpers';

const noArguments = z.tuple([]);
const versionSchema = z.string().min(1).max(64);
const releaseTagSchema = z
  .string()
  .min(1)
  .max(72)
  .regex(/^v\d+\.\d+\.\d+(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/);

export function registerUpdateIpc(
  ipc: TrustedIpc,
  entryUrl: string,
  services: ApplicationServices,
): void {
  const observed = new WeakMap<UpdateService, Set<number>>();

  async function getUpdates(window: BrowserWindow): Promise<UpdateService> {
    const updates = await services.updates.get();
    if (
      window.webContents.isDestroyed() ||
      !isTrustedRenderer(window.webContents.mainFrame.url, entryUrl)
    ) {
      throw new Error('Renderer session closed');
    }
    let owners = observed.get(updates);
    if (!owners) {
      owners = new Set();
      observed.set(updates, owners);
    }
    const owner = window.webContents.id;
    if (!owners.has(owner)) {
      owners.add(owner);
      const unsubscribe = updates.subscribe((event) => {
        try {
          if (
            !window.webContents.isDestroyed() &&
            isTrustedRenderer(window.webContents.mainFrame.url, entryUrl)
          ) {
            window.webContents.send(channels.updateEvent, event);
          }
        } catch {
          // Renderer frame may close while a main-process update event is emitting.
        }
      });
      window.webContents.once('destroyed', () => {
        unsubscribe();
        owners.delete(owner);
      });
    }
    return updates;
  }

  function handleUpdate<A extends unknown[], T>(
    channel: string,
    schema: z.ZodType<A>,
    run: (updates: UpdateService, ...args: A) => T | Promise<T>,
  ): void {
    ipc.handle(channel, schema, async (window, ...args) => run(await getUpdates(window), ...args));
  }

  handleUpdate(channels.getUpdateSnapshot, noArguments, (updates) => updates.getSnapshot());
  handleUpdate(channels.getReleaseHistory, noArguments, (updates) => updates.getReleaseHistory());
  handleUpdate(channels.checkForUpdates, noArguments, (updates) => updates.checkForUpdates());
  handleUpdate(channels.downloadUpdate, noArguments, (updates) => updates.downloadUpdate());
  handleUpdate(channels.restartAndInstallUpdate, noArguments, (updates) =>
    updates.restartAndInstall(),
  );
  handleUpdate(channels.dismissUpdateNotice, z.tuple([versionSchema]), (updates, version) =>
    updates.dismissUpdateNotice(version),
  );
  handleUpdate(
    channels.openReleasePage,
    z.union([noArguments, z.tuple([releaseTagSchema])]),
    (updates, tag?: string) => updates.openReleasePage(tag),
  );
}
