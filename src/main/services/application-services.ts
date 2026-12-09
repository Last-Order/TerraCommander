import { app } from 'electron';
import { CredentialProfileService } from '@main/credentials';
import type { AppLanguage } from '@shared/language';
import { DecisionPreferences } from './decisions/decision-preferences';
import type { DecisionService } from './decisions/decision-service';
import { LazyService } from './lazy-service';
import { DownloadPreferences } from './preferences/download-preferences';
import type { StorageServices } from './storage/storage-services';
import type { StorageTaskService } from './tasks/storage-task-service';
import { TransferPreferences } from './tasks/transfer-preferences';
import { UpdatePreferences } from './updates/update-preferences';
import type { UpdateService } from './updates/update-service';

type AccountModule = typeof import('../accounts/runtime/desktop-accounts');
export type AccountRuntime = ReturnType<AccountModule['createDesktopAccountServices']>;

/** Lightweight host: constructing it neither loads integrations nor opens their stores. */
export class ApplicationServices {
  readonly credentials: LazyService<CredentialProfileService>;
  readonly accounts: LazyService<AccountRuntime>;
  readonly decisionPreferences: LazyService<DecisionPreferences>;
  readonly decisions: LazyService<DecisionService>;
  readonly storage: LazyService<StorageServices>;
  readonly downloadPreferences: LazyService<DownloadPreferences>;
  readonly transferPreferences: LazyService<TransferPreferences>;
  readonly updatePreferences: LazyService<UpdatePreferences>;
  readonly updates: LazyService<UpdateService>;
  readonly tasks: LazyService<StorageTaskService>;
  private readonly taskPreferenceSubscriptions = new WeakMap<StorageTaskService, () => void>();
  private disposal: Promise<void> | undefined;

  constructor(getLanguage?: () => AppLanguage, prepareForQuit?: () => Promise<void>) {
    this.downloadPreferences = new LazyService({
      create: async (signal) => {
        await app.whenReady();
        signal.throwIfAborted();
        return new DownloadPreferences();
      },
      dispose: async () => {},
    });
    this.transferPreferences = new LazyService({
      create: async (signal) => {
        await app.whenReady();
        signal.throwIfAborted();
        return new TransferPreferences();
      },
      dispose: async () => {},
    });
    this.updatePreferences = new LazyService({
      create: async (signal) => {
        await app.whenReady();
        signal.throwIfAborted();
        return new UpdatePreferences();
      },
      dispose: async () => {},
    });
    this.updates = new LazyService({
      create: async (signal) => {
        const preferences = await this.updatePreferences.get(signal);
        signal.throwIfAborted();
        const { UpdateService } = await import('./updates/update-service');
        signal.throwIfAborted();
        return new UpdateService({
          preferences,
          prepareForQuit: prepareForQuit ?? (() => this.dispose()),
        });
      },
      dispose: (updates) => updates.dispose(),
    });
    this.credentials = new LazyService({
      create: async (signal) => {
        await app.whenReady();
        signal.throwIfAborted();
        return new CredentialProfileService(app.getPath('userData'));
      },
      dispose: (credentials) => credentials.dispose(),
    });
    this.accounts = new LazyService({
      create: async (signal) => {
        const credentialProfiles = await this.credentials.get(signal);
        signal.throwIfAborted();
        const module = await import('../accounts/runtime/desktop-accounts');
        signal.throwIfAborted();
        return module.createDesktopAccountServices(credentialProfiles, getLanguage);
      },
      dispose: (runtime) => runtime.dispose(),
    });
    this.decisionPreferences = new LazyService({
      create: async (signal) => {
        await app.whenReady();
        signal.throwIfAborted();
        return new DecisionPreferences();
      },
      dispose: async () => {},
    });
    this.decisions = new LazyService({
      create: async (signal) => {
        const [credentialProfiles, preferences] = await Promise.all([
          this.credentials.get(signal),
          this.decisionPreferences.get(signal),
        ]);
        signal.throwIfAborted();
        const { createDesktopDecisionService } =
          await import('../decisions/runtime/desktop-decisions');
        signal.throwIfAborted();
        return createDesktopDecisionService(credentialProfiles, preferences);
      },
      dispose: (decisions) => decisions.dispose(),
    });
    this.storage = new LazyService({
      create: async (signal) => {
        await app.whenReady();
        signal.throwIfAborted();
        const { createDesktopStorageServices } = await import('./storage/desktop-storage-services');
        signal.throwIfAborted();
        return createDesktopStorageServices((operation) => this.accounts.get(operation));
      },
      dispose: (storage) => storage.dispose(),
    });
    this.tasks = new LazyService({
      create: async (signal) => {
        const [storage, transferPreferences] = await Promise.all([
          this.storage.get(signal),
          this.transferPreferences.get(signal),
        ]);
        signal.throwIfAborted();
        const { StorageTaskService } = await import('./tasks/storage-task-service');
        signal.throwIfAborted();
        const service = new StorageTaskService(
          {
            operations: storage.operations,
            transfers: storage.transfers,
            localPathBridge: storage.localPathBridge,
          },
          {
            transferConcurrency: transferPreferences.get().concurrencyLimit,
          },
        );
        const unsubscribe = transferPreferences.subscribe((settings) => {
          service.setTransferConcurrency(settings.concurrencyLimit);
        });
        this.taskPreferenceSubscriptions.set(service, unsubscribe);
        return service;
      },
      dispose: (tasks) => {
        this.taskPreferenceSubscriptions.get(tasks)?.();
        this.taskPreferenceSubscriptions.delete(tasks);
        return tasks.dispose();
      },
    });
  }

  dispose(): Promise<void> {
    if (!this.disposal) {
      const shutdowns: Promise<void>[] = [];
      // Reserve owner cleanup before closing slots: their abort listeners may re-enter.
      this.disposal = Promise.resolve().then(async () => {
        const results = await Promise.allSettled(shutdowns);
        const failures = results
          .filter((result) => result.status === 'rejected')
          .map((result) => result.reason as unknown);
        if (failures.length)
          throw new AggregateError(failures, 'Application service cleanup failed.');
      });
      // Close slots immediately and directly; get() would initialize unused services.
      shutdowns.push(
        this.updates.dispose(),
        this.tasks.dispose(),
        this.storage.dispose(),
        this.decisions.dispose(),
        this.decisionPreferences.dispose(),
        this.accounts.dispose(),
        this.credentials.dispose(),
        this.downloadPreferences.dispose(),
        this.transferPreferences.dispose(),
        this.updatePreferences.dispose(),
      );
    }
    return this.disposal;
  }
}
