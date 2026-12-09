import { safeStorage } from 'electron';

class SafeStorageUnavailableError extends Error {
  constructor(cause?: unknown) {
    super('OS credential storage is unavailable.', cause === undefined ? undefined : { cause });
    this.name = 'SafeStorageUnavailableError';
  }
}

/** Shared OS-backed cipher; no application-owned key or plaintext fallback is ever written. */
export class SafeStorageCipher {
  async encrypt(plaintext: string): Promise<string> {
    try {
      await this.assertAvailable();
      return (await safeStorage.encryptStringAsync(plaintext)).toString('base64');
    } catch (error) {
      if (error instanceof SafeStorageUnavailableError) throw error;
      throw new SafeStorageUnavailableError(error);
    }
  }

  async decrypt(ciphertext: string): Promise<{ plaintext: string; needsReEncryption: boolean }> {
    try {
      await this.assertAvailable();
      const bytes = Buffer.from(ciphertext, 'base64');
      if (!bytes.length || bytes.toString('base64') !== ciphertext) {
        throw new SafeStorageUnavailableError();
      }
      const result = await safeStorage.decryptStringAsync(bytes);
      return { plaintext: result.result, needsReEncryption: result.shouldReEncrypt };
    } catch (error) {
      if (error instanceof SafeStorageUnavailableError) throw error;
      throw new SafeStorageUnavailableError(error);
    }
  }

  private async assertAvailable(): Promise<void> {
    if (!(await safeStorage.isAsyncEncryptionAvailable())) {
      throw new SafeStorageUnavailableError();
    }
  }
}
