import {
  googleDriveAdapterFactory,
  googleDriveSpaceSemantics,
  myDriveSpace,
} from '@main/storage/providers/google-drive/google-drive-adapter';
import type { StorageProviderIntegration } from '../storage-provider';

export function createGoogleDriveStorageProvider(): StorageProviderIntegration {
  return {
    provider: 'google-drive',
    authMode: 'browser',
    credentialTypes: ['google-oauth-client'],
    builtInClientDisplayId: () => import.meta.env.VITE_GOOGLE_DRIVE_CLIENT_ID || undefined,
    connection: {
      kind: 'account',
      defaultAuthentication: { method: 'browser' },
      summarize: (account, spaces, needsAuthorization) => ({
        id: account.id,
        provider: 'google-drive',
        name: account.displayName || account.email || 'Google Drive',
        detail:
          account.email && account.displayName ? 'Google Drive · ' + account.email : 'Google Drive',
        needsAuthorization,
        removable: true,
        spaces,
      }),
    },
    spaceSemantics: googleDriveSpaceSemantics,
    createAdapterFactory: () => googleDriveAdapterFactory(),
    builtInSpace: (connectionId) => myDriveSpace(connectionId),
    canonicalEntryKey: (ref) => {
      // 'root' is per-account My Drive; all other Drive file/folder IDs are globally unique.
      if (ref.locator === 'root') {
        return `google-drive:${ref.connectionId}:my-drive:root`;
      }
      return `google-drive:${ref.locator}`;
    },
  };
}
