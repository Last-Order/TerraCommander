import { randomUUID } from 'node:crypto';
import { mkdtempDisposable, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { dayjs } from '@shared/date';
import type { AccountRecord } from '../core/models';
import { ElectronAccountStore } from '../infrastructure/electron-account-store';
import { TEST_TIME } from '../testing/fixtures';
import { AccountRepository } from './account-repository';

describe('shared account persistence boundaries', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('does not clear malformed or unsupported stored account data', async () => {
    for (const raw of [
      JSON.stringify({ version: 99, accounts: [] }),
      JSON.stringify({ version: 1, accounts: [{}] }),
      '"private malformed data"',
      '{corrupt json',
    ]) {
      await using directory = await mkdtempDisposable(join(tmpdir(), 'terra-account-repo-'));
      const file = join(directory.path, 'accounts.json');
      await writeFile(file, raw, 'utf8');
      expect(() => new AccountRepository(directory.path)).toThrow(
        expect.objectContaining({ code: 'StoreInvalid' }),
      );
      expect(await readFile(file, 'utf8')).toBe(raw);
    }
  });

  it('rejects duplicate identity bindings within one provider', async () => {
    await using directory = await mkdtempDisposable(join(tmpdir(), 'terra-account-repo-'));
    const record = accountRecord();
    await writeFile(
      join(directory.path, 'accounts.json'),
      JSON.stringify({
        version: 1,
        accounts: [record, { ...record, id: randomUUID(), credentialRef: randomUUID() }],
      }),
      'utf8',
    );
    expect(() => new AccountRepository(directory.path)).toThrow(
      expect.objectContaining({ code: 'StoreInvalid' }),
    );
  });

  it('serializes writes, snapshots inputs, and preserves the last commit after an I/O failure', async () => {
    await using directory = await mkdtempDisposable(join(tmpdir(), 'terra-account-repo-'));
    const repository = new AccountRepository(directory.path);
    const record = accountRecord();
    await repository.save(record, undefined, {});
    const renamed: AccountRecord = { ...record, displayName: 'Saved name', revision: 2 };
    const saving = repository.save(renamed, 1, {});
    renamed.displayName = 'Changed after saving was requested';
    await saving;
    expect(repository.get(record.id).displayName).toBe('Saved name');
    vi.spyOn(ElectronAccountStore.prototype, 'write').mockImplementationOnce(() => {
      throw new Error('fake private disk detail');
    });
    await expect(repository.save({ ...record, revision: 3 }, 2, {})).rejects.toMatchObject({
      code: 'PersistenceFailed',
    });
    expect(repository.get(record.id).revision).toBe(2);
    await repository.save({ ...record, revision: 3 }, 2, {});
    expect(repository.get(record.id).revision).toBe(3);
  });

  it('keeps provider identity and connection configuration immutable during updates', async () => {
    await using directory = await mkdtempDisposable(join(tmpdir(), 'terra-account-repo-'));
    const repository = new AccountRepository(directory.path);
    const record = accountRecord();
    await repository.save(record, undefined, {});
    for (const changed of [
      { ...record, provider: 'another-provider' },
      { ...record, identityKey: 'another-identity' },
      { ...record, configuration: { endpoint: 'replacement' } },
      { ...record, credentialRef: randomUUID() },
    ]) {
      await expect(repository.save({ ...changed, revision: 2 }, 1, {})).rejects.toMatchObject({
        code: 'IdentityMismatch',
      });
    }
    expect(repository.get(record.id)).toEqual(record);
  });
});

function accountRecord(): AccountRecord {
  const timestamp = dayjs.utc(TEST_TIME).toISOString();
  return {
    id: randomUUID(),
    provider: 'test-provider',
    identityKey: 'opaque-identity',
    credentialRef: randomUUID(),
    configuration: { endpoint: 'original' },
    providerData: { version: 1, payload: {} },
    createdAt: timestamp,
    updatedAt: timestamp,
    revision: 1,
  };
}
