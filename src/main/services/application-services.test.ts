import { beforeEach, describe, expect, it, vi } from 'vitest';
import { deferred } from '../testing/deferred';

const mocks = vi.hoisted(() => ({
  whenReady: vi.fn<() => Promise<void>>(),
}));

vi.mock('electron', () => ({
  app: { whenReady: mocks.whenReady, getPath: () => 'test-user-data' },
}));

async function loadFreshServices(
  accountsFactory: () => Promise<{ createDesktopAccountServices: ReturnType<typeof vi.fn> }>,
) {
  vi.resetModules();
  const disposeCredentials = vi.fn(async () => undefined);
  vi.doMock('@main/credentials', () => ({
    CredentialProfileService: class {
      dispose = disposeCredentials;
    },
  }));
  vi.doMock('../accounts/runtime/desktop-accounts', accountsFactory);
  const [{ ApplicationServices }, { ServiceClosedError }] = await Promise.all([
    import('./application-services'),
    import('./lazy-service'),
  ]);
  return { ApplicationServices, ServiceClosedError, disposeCredentials };
}

function createFakeRuntime() {
  const dispose = vi.fn(async () => undefined);
  return {
    accounts: { list: vi.fn(async () => []) },
    credentials: { resolve: vi.fn() },
    dispose,
  };
}

describe('application service ownership', () => {
  beforeEach(() => {
    mocks.whenReady.mockReset().mockResolvedValue(undefined);
  });

  it('constructs and shuts down without loading the real integration or waiting for Electron', async () => {
    const { ApplicationServices, ServiceClosedError } = await loadFreshServices(() => {
      throw new Error(
        'The real account runtime must not load during host construction or shutdown.',
      );
    });
    const owner = new ApplicationServices();
    expect(mocks.whenReady).not.toHaveBeenCalled();
    const closing = owner.dispose();
    expect(owner.dispose()).toBe(closing);
    await closing;
    expect(mocks.whenReady).not.toHaveBeenCalled();
    await expect(owner.accounts.get()).rejects.toBeInstanceOf(ServiceClosedError);
    await expect(owner.credentials.get()).rejects.toBeInstanceOf(ServiceClosedError);
    await expect(owner.decisions.get()).rejects.toBeInstanceOf(ServiceClosedError);
    await expect(owner.tasks.get()).rejects.toBeInstanceOf(ServiceClosedError);
  });

  it('opens the account runtime after Electron is ready and disposes it with the host', async () => {
    const ready = deferred<void>();
    mocks.whenReady.mockReturnValue(ready.promise);
    const fakeRuntime = createFakeRuntime();
    const createDesktopAccountServices = vi.fn(() => fakeRuntime);
    const loadAccounts = vi.fn(async () => ({ createDesktopAccountServices }));
    const { ApplicationServices, disposeCredentials } = await loadFreshServices(loadAccounts);

    const owner = new ApplicationServices();
    const first = owner.accounts.get();
    await Promise.resolve();
    expect(loadAccounts).not.toHaveBeenCalled();
    ready.resolve();
    const runtime = await first;
    expect(loadAccounts).toHaveBeenCalledTimes(1);
    expect(createDesktopAccountServices).toHaveBeenCalledTimes(1);
    expect(await runtime.accounts.list()).toEqual([]);
    await owner.dispose();
    expect(fakeRuntime.dispose).toHaveBeenCalledTimes(1);
    expect(disposeCredentials).toHaveBeenCalledTimes(1);
  });

  it('does not load an integration after shutdown starts while Electron is becoming ready', async () => {
    const ready = deferred<void>();
    mocks.whenReady.mockReturnValue(ready.promise);
    const loadAccounts = vi.fn(async () => ({
      createDesktopAccountServices: vi.fn(() => createFakeRuntime()),
    }));
    const { ApplicationServices, ServiceClosedError } = await loadFreshServices(loadAccounts);
    const owner = new ApplicationServices();
    const first = owner.accounts.get();
    const rejected = expect(first).rejects.toBeInstanceOf(ServiceClosedError);
    await vi.waitFor(() => expect(mocks.whenReady).toHaveBeenCalled());
    const closing = owner.dispose();
    ready.resolve();
    await closing;
    await rejected;
    expect(loadAccounts).not.toHaveBeenCalled();
  });

  it('does not construct a runtime when its module finishes loading after shutdown', async () => {
    const createDesktopAccountServices = vi.fn(() => createFakeRuntime());
    const importing = deferred<{ createDesktopAccountServices: ReturnType<typeof vi.fn> }>();
    const loadAccounts = vi.fn(() => importing.promise);
    const { ApplicationServices, ServiceClosedError } = await loadFreshServices(loadAccounts);
    const owner = new ApplicationServices();
    const first = owner.accounts.get();
    const rejected = expect(first).rejects.toBeInstanceOf(ServiceClosedError);
    await vi.waitFor(() => expect(loadAccounts).toHaveBeenCalled());
    const closing = owner.dispose();
    importing.resolve({ createDesktopAccountServices });
    await closing;
    await rejected;
    expect(createDesktopAccountServices).not.toHaveBeenCalled();
  });
});
