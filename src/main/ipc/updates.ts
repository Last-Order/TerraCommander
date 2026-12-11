import { z } from 'zod';
import { channels } from '@shared/contracts';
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

export function registerUpdateIpc(ipc: TrustedIpc, services: ApplicationServices): void {
  const getUpdates = ipc.bindService(
    () => services.updates.get(),
    (updates, window) =>
      updates.subscribe((event) => {
        ipc.send(window, channels.updateEvent, event);
      }),
  );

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
