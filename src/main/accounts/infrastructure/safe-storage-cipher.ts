import { SafeStorageCipher } from '@main/common/safe-storage-cipher';
import { AccountError } from '../core/errors';

/** No application-owned encryption key or plaintext fallback is stored alongside the file. */
export class SafeStorageAccountCipher {
  private readonly cipher = new SafeStorageCipher();

  async encrypt(plaintext: string): Promise<string> {
    try {
      return await this.cipher.encrypt(plaintext);
    } catch (error) {
      throw new AccountError('CredentialStoreUnavailable', error);
    }
  }

  async decrypt(ciphertext: string): Promise<{ plaintext: string; needsReEncryption: boolean }> {
    try {
      return await this.cipher.decrypt(ciphertext);
    } catch (error) {
      throw new AccountError('CredentialStoreUnavailable', error);
    }
  }
}
