import { app } from 'electron';
import log from 'electron-log/main';
import Store from 'electron-store';
import { z } from 'zod';
import { AccountError } from '@main/accounts/core/errors';
import {
  defaultTransferConcurrency,
  maxTransferConcurrency,
  minTransferConcurrency,
  type TransferSettings,
} from '@shared/tasks';

export const transferConcurrencySchema = z
  .number()
  .int()
  .min(minTransferConcurrency)
  .max(maxTransferConcurrency);

/** Persists transfer task settings and notifies active listeners on change. */
export class TransferPreferences {
  private readonly store: Store<{ concurrencyLimit: unknown }>;
  private concurrencyLimit: number = defaultTransferConcurrency;
  private readonly listeners = new Set<(settings: TransferSettings) => void>();

  constructor() {
    this.store = new Store<{ concurrencyLimit: unknown }>({
      cwd: app.getPath('userData'),
      name: 'transfers',
      clearInvalidConfig: true,
    });
    try {
      const saved = transferConcurrencySchema.safeParse(this.store.get('concurrencyLimit'));
      if (saved.success) this.concurrencyLimit = saved.data;
    } catch {
      log.warn('Could not read the transfer concurrency preference');
    }
  }

  get(): TransferSettings {
    return { concurrencyLimit: this.concurrencyLimit };
  }

  setConcurrencyLimit(limit: number): TransferSettings {
    const parsed = transferConcurrencySchema.safeParse(limit);
    if (!parsed.success) {
      throw new RangeError(
        `Transfer concurrency limit must be an integer between ${minTransferConcurrency} and ${maxTransferConcurrency}.`,
      );
    }
    try {
      this.store.set('concurrencyLimit', parsed.data);
    } catch (error) {
      log.warn('Could not save the transfer concurrency preference');
      throw new AccountError('PersistenceFailed', error);
    }
    this.concurrencyLimit = parsed.data;
    const settings = this.get();
    for (const listener of this.listeners) listener(settings);
    return settings;
  }

  subscribe(listener: (settings: TransferSettings) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
}
