import { app } from 'electron';
import log from 'electron-log/main';
import { fallbackLanguage, type AppLanguage } from '@shared/language';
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
  const repository = new AccountRepository(app.getPath('userData'));
  const credentials = new CredentialStore();
  const providers = new AccountProviderRegistry({
    repository,
    credentials,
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
    credentials: new AccountCredentialResolver(repository, providers, (id) =>
      accounts.assertAccountAvailable(id),
    ),
    dispose: () => accounts.dispose(),
  };
}
