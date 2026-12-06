import type { AccountProviderServices } from '@main/accounts/core/ports';
import type { AppLanguage } from '@shared/language';
import { GoogleDriveAccountProvider } from './account-provider';
import { GoogleAccountRepository } from './account-repository';
import { GoogleDriveCredentials } from './credentials';
import { AccountGrantWriter } from './grant-writer';
import { GoogleAuthorizationFlow } from './oauth/authorization-flow';
import { readGoogleClientConfiguration } from './oauth/client-configuration';
import { GoogleSdkGateway } from './oauth/google-sdk-gateway';
import { GoogleTokenProvider } from './token-provider';

/** Google authentication consumes shared persistence, encryption, and diagnostics. */
export function createDesktopGoogleDriveProvider(
  services: AccountProviderServices,
  getLanguage: () => AppLanguage,
) {
  const repository = new GoogleAccountRepository(services.repository);
  const credentials = new GoogleDriveCredentials(services.credentials);
  const gateway = new GoogleSdkGateway(
    readGoogleClientConfiguration(
      import.meta.env.VITE_GOOGLE_DRIVE_CLIENT_ID,
      import.meta.env.VITE_GOOGLE_DRIVE_CLIENT_SECRET,
    ),
  );
  const tokens = new GoogleTokenProvider({
    repository,
    credentials,
    gateway,
    credentialProfiles: services.credentialProfiles,
  });
  return new GoogleDriveAccountProvider({
    repository,
    tokens,
    gateway,
    grantWriter: new AccountGrantWriter({ repository, credentials, gateway }),
    authorization: new GoogleAuthorizationFlow(gateway, getLanguage),
    credentialProfiles: services.credentialProfiles,
    logger: services.logger,
  });
}
