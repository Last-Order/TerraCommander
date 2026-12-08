import { vi } from 'vitest';
import { dayjs } from '@shared/date';

export const TEST_TIME = dayjs.utc('2026-11-04').valueOf();

export function createSafeStorageMock() {
  const state = {
    available: true,
    failEncryption: false,
    failDecryption: false,
    needsReEncryption: false,
  };
  const safeStorage = {
    isAsyncEncryptionAvailable: vi.fn(async () => state.available),
    encryptStringAsync: vi.fn(async (plaintext: string) => {
      if (state.failEncryption) throw new Error('fake private encryption detail');
      return Buffer.from(`test:${plaintext}`, 'utf8');
    }),
    decryptStringAsync: vi.fn(async (bytes: Buffer) => {
      if (state.failDecryption) throw new Error('fake private decryption detail');
      const text = bytes.toString('utf8');
      if (!text.startsWith('test:')) throw new Error('invalid ciphertext');
      return { result: text.slice('test:'.length), shouldReEncrypt: state.needsReEncryption };
    }),
  };
  return { state, safeStorage };
}
