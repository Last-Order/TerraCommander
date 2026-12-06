import { randomUUID } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';

const mockCrypto = vi.hoisted(() => ({
  isAsyncEncryptionAvailable: vi.fn(async () => true),
  encryptStringAsync: vi.fn(async (plaintext: string) => Buffer.from(`test:${plaintext}`, 'utf8')),
  decryptStringAsync: vi.fn(async (bytes: Buffer) => ({
    result: bytes.toString('utf8').slice('test:'.length),
    shouldReEncrypt: false,
  })),
}));

vi.mock('electron', () => ({ safeStorage: mockCrypto }));

import { CredentialStore } from './credential-store';

describe('shared encrypted credential binding', () => {
  it('rejects ciphertext reused for another account, provider, reference, identity, or connection', async () => {
    const store = new CredentialStore();
    const binding = {
      id: randomUUID(),
      provider: 'keys',
      identityKey: 'user',
      credentialRef: randomUUID(),
      configuration: { endpoint: 'original' },
    };
    const ciphertext = await store.encrypt(binding, { privateKey: 'secret' }, {});
    expect((await store.decrypt(binding, ciphertext, {})).payload).toEqual({
      privateKey: 'secret',
    });
    const altered = [
      { ...binding, id: randomUUID() },
      { ...binding, provider: 'other' },
      { ...binding, credentialRef: randomUUID() },
      { ...binding, identityKey: 'other-user' },
      { ...binding, configuration: { endpoint: 'replacement' } },
    ];
    for (const candidate of altered) {
      await expect(store.decrypt(candidate, ciphertext, {})).rejects.toMatchObject({
        code: 'CredentialStoreUnavailable',
      });
    }
  });
});
