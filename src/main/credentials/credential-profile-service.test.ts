import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CredentialUsage } from '@shared/credentials';
import { CredentialProfileService } from './credential-profile-service';
import { CredentialProfileError } from './errors';

const mocks = vi.hoisted(() => {
  const cipher = {
    available: true,
    needsReEncryption: false,
  };
  return {
    cipher,
    safeStorage: {
      isAsyncEncryptionAvailable: vi.fn(async () => cipher.available),
      encryptStringAsync: vi.fn(async (plaintext: string) =>
        Buffer.from(`enc:${plaintext}`, 'utf8'),
      ),
      decryptStringAsync: vi.fn(async (bytes: Buffer) => {
        const text = bytes.toString('utf8');
        if (!text.startsWith('enc:')) throw new Error('corrupt ciphertext');
        return { result: text.slice(4), shouldReEncrypt: cipher.needsReEncryption };
      }),
    },
  };
});

vi.mock('electron', () => ({
  safeStorage: mocks.safeStorage,
}));

const tempDirs: string[] = [];
afterEach(() => {
  mocks.cipher.available = true;
  mocks.cipher.needsReEncryption = false;
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

function createService() {
  const directory = mkdtempSync(join(tmpdir(), 'terra-credentials-'));
  tempDirs.push(directory);
  return { directory, service: new CredentialProfileService(directory) };
}

describe('CredentialProfileService', () => {
  const clientId = 'personal-app.apps.googleusercontent.com';
  const secondClientId = 'work-app.apps.googleusercontent.com';

  it('creates, lists safely without secrets, updates, and removes credential profiles', async () => {
    const { directory, service } = createService();
    const created = await service.create({
      name: 'Personal Google Cloud',
      type: 'google-oauth-client',
      attributes: { clientId },
      secrets: { clientSecret: 'super-secret-value' },
    });

    expect(created.name).toBe('Personal Google Cloud');
    expect(created.attributes).toEqual({ clientId });
    expect(created.configuredSecrets).toEqual(['clientSecret']);
    expect(created.usedBy).toEqual([]);

    const rawFile = readFileSync(join(directory, 'credentials.json'), 'utf8');
    expect(rawFile).not.toContain('super-secret-value');

    const resolved = await service.resolve(created.id, 'google-oauth-client');
    expect(resolved.attributes).toEqual({ clientId });
    expect(resolved.secrets).toEqual({ clientSecret: 'super-secret-value' });

    // Omitting secrets preserves the saved encrypted secret while updating the name.
    const renamed = await service.update({ id: created.id, name: 'Personal Drive App' });
    expect(renamed.name).toBe('Personal Drive App');
    expect(renamed.configuredSecrets).toEqual(['clientSecret']);
    expect((await service.resolve(created.id, 'google-oauth-client')).secrets).toEqual({
      clientSecret: 'super-secret-value',
    });

    // Clearing an optional secret removes encrypted storage cleanly.
    const cleared = await service.update({ id: created.id, secrets: { clientSecret: '' } });
    expect(cleared.configuredSecrets).toEqual([]);
    expect((await service.resolve(created.id, 'google-oauth-client')).secrets).toEqual({});

    await service.remove(created.id);
    await expect(service.list()).resolves.toEqual([]);
    await service.dispose();
  });

  it('rejects duplicate names case-insensitively', async () => {
    const { service } = createService();
    await service.create({
      name: 'My Client',
      type: 'google-oauth-client',
      attributes: { clientId },
    });

    await expect(
      service.create({
        name: 'my client',
        type: 'google-oauth-client',
        attributes: { clientId: secondClientId },
      }),
    ).rejects.toMatchObject({ code: 'CredentialNameExists' });
    await service.dispose();
  });

  it('locks immutable fields and prevents deletion while referenced by connections', async () => {
    const { service } = createService();
    const created = await service.create({
      name: 'Shared Client',
      type: 'google-oauth-client',
      attributes: { clientId },
      secrets: { clientSecret: 'initial-secret' },
    });
    const usages: CredentialUsage[] = [
      { connectionId: 'conn-1', provider: 'google-drive', name: 'alice@example.test' },
    ];
    const unregisterUsage = service.registerUsageResolver((id) =>
      id === created.id ? usages : [],
    );
    const updates = vi.fn();
    service.subscribeUpdates(updates);

    await expect(service.remove(created.id)).rejects.toMatchObject({ code: 'CredentialInUse' });
    await expect(
      service.update({ id: created.id, attributes: { clientId: secondClientId } }),
    ).rejects.toMatchObject({ code: 'CredentialLocked' });

    // Renaming and rotating the client secret remain allowed while in use.
    const rotated = await service.update({
      id: created.id,
      name: 'Shared Client Renamed',
      secrets: { clientSecret: 'rotated-secret' },
    });
    expect(rotated.name).toBe('Shared Client Renamed');
    expect(updates).toHaveBeenCalledWith(created.id, 'google-oauth-client');
    expect((await service.resolve(created.id, 'google-oauth-client')).secrets).toEqual({
      clientSecret: 'rotated-secret',
    });

    // Once unused, immutable fields and deletion are unlocked.
    unregisterUsage();
    await service.update({ id: created.id, attributes: { clientId: secondClientId } });
    await service.remove(created.id);
    await service.dispose();
  });

  it('fails decryption if persisted non-secret attributes are tampered with', async () => {
    const { directory, service } = createService();
    const created = await service.create({
      name: 'Bound Client',
      type: 'google-oauth-client',
      attributes: { clientId },
      secrets: { clientSecret: 'bound-secret' },
    });
    await service.dispose();

    const filePath = join(directory, 'credentials.json');
    const tampered = readFileSync(filePath, 'utf8').replace(clientId, secondClientId);
    writeFileSync(filePath, tampered, 'utf8');

    const reopened = new CredentialProfileService(directory);
    await expect(reopened.resolve(created.id, 'google-oauth-client')).rejects.toBeInstanceOf(
      CredentialProfileError,
    );
    await expect(reopened.resolve(created.id, 'google-oauth-client')).rejects.toMatchObject({
      code: 'CredentialStoreUnavailable',
    });
    await reopened.dispose();
  });

  it('parses Google Desktop OAuth JSON and rejects Web OAuth JSON', async () => {
    const { service } = createService();
    const desktopJson = JSON.stringify({
      installed: {
        client_id: clientId,
        client_secret: 'desktop-secret',
        project_id: 'terra-commander-prod',
      },
    });
    expect(service.parseImport('google-oauth-client', desktopJson)).toEqual({
      suggestedName: 'terra-commander-prod',
      attributes: { clientId },
      secrets: { clientSecret: 'desktop-secret' },
    });

    const webJson = JSON.stringify({
      web: { client_id: clientId, client_secret: 'web-secret' },
    });
    expect(() => service.parseImport('google-oauth-client', webJson)).toThrow(
      expect.objectContaining({ code: 'InvalidCredentialImport' }),
    );
    expect(() => service.parseImport('google-oauth-client', '{not json')).toThrow(
      expect.objectContaining({ code: 'InvalidCredentialImport' }),
    );
    await service.dispose();
  });

  it('isolates storage and ai scopes for listing, types, and name uniqueness while exposing secret hints', async () => {
    const { service } = createService();
    const storageProfile = await service.create({
      name: 'Personal Google',
      type: 'google-oauth-client',
      attributes: { clientId },
      secrets: { clientSecret: 'oauth-secret-4321' },
    });
    const aiProfile = await service.create({
      name: 'Personal Google',
      type: 'google-ai-studio-api-key',
      attributes: {},
      secrets: { apiKey: 'AIzaSyGeminiKey9876' },
    });

    expect(storageProfile.secretHints).toEqual({ clientSecret: '••••4321' });
    expect(aiProfile.secretHints).toEqual({ apiKey: '••••9876' });
    expect(service.listTypes('storage').map((item) => item.type)).toEqual(['google-oauth-client']);
    expect(service.listTypes('ai').map((item) => item.type)).toEqual(['google-ai-studio-api-key']);
    expect((await service.list('storage')).map((item) => item.id)).toEqual([storageProfile.id]);
    expect((await service.list('ai')).map((item) => item.id)).toEqual([aiProfile.id]);
    expect((await service.resolve(aiProfile.id, 'google-ai-studio-api-key')).secrets).toEqual({
      apiKey: 'AIzaSyGeminiKey9876',
    });
    await service.dispose();
  });
});
