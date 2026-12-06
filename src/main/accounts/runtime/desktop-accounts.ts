import { app } from 'electron';
import log from 'electron-log/main';
import { CredentialProfileService } from '@main/credentials';
import { fallbackLanguage, type AppLanguage } from '@shared/language';
import type { StorageProvider } from '@shared/storage-browser';
import { AccountCredentialResolver } from '../core/account-credential-resolver';
import { AccountManager } from '../core/account-manager';
import { AccountProviderRegistry } from '../core/account-provider-registry';
import { AccountRepository } from '../persistence/account-repository';
import { CredentialStore } from '../persistence/credential-store';
import { googleDriveDescriptor } from '../providers/google-drive/descriptor';

/** Opening the shared account store does not evaluate any provider's authentication module. */
export function createDesktopAccountServices(
  getLanguage: () => AppLanguage = () => fallbackLanguage,
) {
  const userData = app.getPath('userData');
  const repository = new AccountRepository(userData);
  const credentials = new CredentialStore();
  const credentialProfiles = new CredentialProfileService(userData);
  credentialProfiles.setUsageResolver((credentialId) =>
    repository
      .list()
      .filter((record) => record.configuration.credentialProfileId === credentialId)
      .map((record) => ({
        connectionId: record.id,
        provider: record.provider as StorageProvider,
        name: record.displayName || record.email || record.provider,
      })),
  );
  const providers = new AccountProviderRegistry({
    repository,
    credentials,
    credentialProfiles,
    logger: { event: (name, fields) => log.info(name, fields) },
  });
  providers.register({
    descriptor: googleDriveDescriptor,
    create: async (services, signal) => {
      const module = await import('../providers/google-drive/desktop-provider');
      signal.throwIfAborted();
      return module.createDesktopGoogleDriveProvider(services, getLanguage);
    },
  });
  const accounts = new AccountManager(repository, providers);
  return {
    accounts,
    credentialProfiles,
    credentials: new AccountCredentialResolver(repository, providers, (id) =>
      accounts.assertAccountAvailable(id),
    ),
    dispose: async () => {
      try {
        await accounts.dispose();
      } finally {
        await credentialProfiles.dispose();
      }
    },
  };
}
