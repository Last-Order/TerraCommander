import { safeStorage } from 'electron';
import { AccountError } from '../core/errors';

/** No application-owned encryption key or plaintext fallback is stored alongside the file. */
export class SafeStorageAccountCipher {
  async encrypt(plaintext: string): Promise<string> {
    try {
      await this.assertAvailable();
      return (await safeStorage.encryptStringAsync(plaintext)).toString('base64');
    } catch (error) {
      throw new AccountError('CredentialStoreUnavailable', error);
    }
  }

  async decrypt(ciphertext: string): Promise<{ plaintext: string; needsReEncryption: boolean }> {
    try {
      await this.assertAvailable();
      const bytes = Buffer.from(ciphertext, 'base64');
      if (!bytes.length || bytes.toString('base64') !== ciphertext) {
        throw new AccountError('CredentialStoreUnavailable');
      }
      const result = await safeStorage.decryptStringAsync(bytes);
      return { plaintext: result.result, needsReEncryption: result.shouldReEncrypt };
    } catch (error) {
      throw new AccountError('CredentialStoreUnavailable', error);
    }
  }

  private async assertAvailable(): Promise<void> {
    if (!(await safeStorage.isAsyncEncryptionAvailable())) {
      throw new AccountError('CredentialStoreUnavailable');
    }
  }
}
