import { existsSync } from 'node:fs';
import Store from 'electron-store';
import type { AccountSnapshot } from '../core/models';

/** Construct only after acquiring the application's profile-specific instance lock. */
export class ElectronAccountStore {
  private readonly store: Store<Record<string, unknown>>;

  constructor(directory: string) {
    this.store = new Store({
      cwd: directory,
      name: 'accounts',
      accessPropertiesByDotNotation: false,
      clearInvalidConfig: false,
    });
  }

  read(): unknown {
    if (!existsSync(this.store.path)) return undefined;
    return this.store.store;
  }

  write(snapshot: AccountSnapshot): void {
    // One replacement keeps metadata and its encrypted grant consistent after a crash.
    this.store.store = structuredClone(snapshot);
  }
}
