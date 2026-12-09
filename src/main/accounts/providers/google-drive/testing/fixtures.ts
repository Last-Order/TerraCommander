import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, vi } from 'vitest';
import type { AccountSnapshot } from '@main/accounts/core/models';
import { ElectronAccountStore } from '@main/accounts/infrastructure/electron-account-store';
import { createDesktopAccountServices } from '@main/accounts/runtime/desktop-accounts';
import { TEST_TIME } from '@main/accounts/testing/fixtures';
import type { StructuredLogger } from '@main/common/logger';
import type { OperationContext } from '@main/common/operation-context';
import { CredentialProfileService } from '@main/credentials';
import type { GoogleDriveAuthorization } from '@main/storage/providers/google-drive/authorization';
import { GOOGLE_DRIVE_SCOPES } from '../models';
import {
  GoogleSdkGateway,
  type GoogleAuthorizationGrant,
  type GoogleAuthorizationRequest,
} from '../oauth/google-sdk-gateway';
import type { AuthorizationCallback } from '../oauth/loopback-callback';

export { TEST_TIME } from '@main/accounts/testing/fixtures';
export const TEST_CLIENT_ID = 'test-desktop.apps.googleusercontent.com';

const mocks = vi.hoisted(() => {
  const cipher = {
    available: true,
    failEncryption: false,
    failDecryption: false,
    needsReEncryption: false,
  };
  let userDataPath = '';
  const openBrowser = vi.fn(async (_url: string) => undefined);
  const listen = vi.fn<() => Promise<AuthorizationCallback>>();
  const logEvent = vi.fn<StructuredLogger['event']>();
  return {
    cipher,
    getUserDataPath: () => userDataPath,
    setUserDataPath: (dir: string) => {
      userDataPath = dir;
    },
    openBrowser,
    listen,
    logEvent,
    safeStorage: {
      isAsyncEncryptionAvailable: vi.fn(async () => cipher.available),
      encryptStringAsync: vi.fn(async (plaintext: string) => {
        if (cipher.failEncryption) throw new Error('fake private encryption detail');
        return Buffer.from(`test:${plaintext}`, 'utf8');
      }),
      decryptStringAsync: vi.fn(async (bytes: Buffer) => {
        if (cipher.failDecryption) throw new Error('fake private decryption detail');
        const text = bytes.toString('utf8');
        if (!text.startsWith('test:')) throw new Error('invalid ciphertext');
        return { result: text.slice('test:'.length), shouldReEncrypt: cipher.needsReEncryption };
      }),
    },
  };
});

vi.mock('electron', () => ({
  app: { getPath: () => mocks.getUserDataPath() },
  shell: { openExternal: mocks.openBrowser },
  safeStorage: mocks.safeStorage,
}));

vi.mock('electron-log/main', () => ({
  default: { info: mocks.logEvent },
}));

vi.mock('../oauth/loopback-callback', () => ({
  listenForGoogleCallback: mocks.listen,
}));

const tempDirs: string[] = [];
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

export function authorizationGrant(subject = 'google-subject-personal'): GoogleAuthorizationGrant {
  return {
    subject,
    email: `${subject}@example.test`,
    accessToken: `access-${subject}`,
    refreshToken: `refresh-${subject}`,
    expiresAt: TEST_TIME + 3_600_000,
    grantedScopes: [...GOOGLE_DRIVE_SCOPES],
  };
}

export function accountFixture() {
  const directory = mkdtempSync(join(tmpdir(), 'terra-gd-accounts-'));
  tempDirs.push(directory);
  mocks.setUserDataPath(directory);
  vi.stubEnv('VITE_GOOGLE_DRIVE_CLIENT_ID', TEST_CLIENT_ID);

  mocks.cipher.available = true;
  mocks.cipher.failEncryption = false;
  mocks.cipher.failDecryption = false;
  mocks.cipher.needsReEncryption = false;

  const clock = { now: TEST_TIME };
  vi.spyOn(Date, 'now').mockImplementation(() => clock.now);

  const originalWrite = Object.getOwnPropertyDescriptor(ElectronAccountStore.prototype, 'write')!
    .value as (this: ElectronAccountStore, snapshot: AccountSnapshot) => void;
  const store = {
    failWrites: false,
    writes: 0,
    get data(): unknown {
      try {
        return JSON.parse(readFileSync(join(directory, 'accounts.json'), 'utf8')) as unknown;
      } catch {
        return undefined;
      }
    },
    get records() {
      return (store.data as AccountSnapshot | undefined)?.accounts ?? [];
    },
  };
  vi.spyOn(ElectronAccountStore.prototype, 'write').mockImplementation(function (
    this: ElectronAccountStore,
    snapshot,
  ) {
    if (store.failWrites) throw new Error('fake private disk detail');
    originalWrite.call(this, snapshot);
    store.writes++;
  });

  const gateway = {
    authorizationUrl: vi
      .spyOn(GoogleSdkGateway.prototype, 'authorizationUrl')
      .mockImplementation(
        (_request: GoogleAuthorizationRequest) => 'https://accounts.google.com/o/oauth2/v2/auth',
      ),
    exchange: vi
      .spyOn(GoogleSdkGateway.prototype, 'exchange')
      .mockResolvedValue(authorizationGrant()),
    refresh: vi.spyOn(GoogleSdkGateway.prototype, 'refresh').mockResolvedValue({
      accessToken: 'refreshed-access',
      expiresAt: TEST_TIME + 7_200_000,
    }),
    check: vi
      .spyOn(GoogleSdkGateway.prototype, 'check')
      .mockResolvedValue({ displayName: 'Personal Drive' }),
  };

  const close = vi.fn(async () => undefined);
  mocks.openBrowser.mockReset().mockResolvedValue(undefined);
  mocks.listen.mockReset().mockImplementation(async () => ({
    redirectUri: 'http://127.0.0.1:12345/oauth2/callback',
    code: Promise.resolve('authorization-code'),
    close,
  }));
  mocks.logEvent.mockReset();

  const environment = {
    openBrowser: mocks.openBrowser,
    listen: mocks.listen,
  };
  const logger = { event: mocks.logEvent };

  const createServices = () => {
    mocks.setUserDataPath(directory);
    const credentialProfiles = new CredentialProfileService(directory);
    const desktopRuntime = createDesktopAccountServices(credentialProfiles);
    const runtime = {
      ...desktopRuntime,
      dispose: async () => {
        try {
          await desktopRuntime.dispose();
        } finally {
          await credentialProfiles.dispose();
        }
      },
    };
    return {
      ...runtime,
      runtime,
      credentials: {
        resolve: async (reference: string, context: OperationContext) =>
          (await runtime.credentials.resolve(reference, context)) as GoogleDriveAuthorization,
      },
    };
  };

  return {
    store,
    cipher: mocks.cipher,
    clock,
    gateway,
    environment,
    close,
    logger,
    createServices,
    ...createServices(),
  };
}
