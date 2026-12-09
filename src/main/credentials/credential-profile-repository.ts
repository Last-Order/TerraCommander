import { existsSync } from 'node:fs';
import Store from 'electron-store';
import { z } from 'zod';
import { jsonFingerprint } from '@main/common/canonical-json';
import type { OperationContext } from '@main/common/operation-context';
import { SafeStorageCipher } from '@main/common/safe-storage-cipher';
import {
  credentialTypes,
  type CredentialAttributes,
  type CredentialScope,
  type CredentialSecrets,
} from '@shared/credentials';
import { CredentialProfileError } from './errors';
import { getCredentialScope } from './types';

const attributeValueSchema = z.union([z.string().max(4096), z.number().finite(), z.boolean()]);
const attributesSchema = z.record(z.string().min(1).max(128), attributeValueSchema);
const secretsSchema = z.record(z.string().min(1).max(128), z.string().min(1).max(65_536));
const secretHintsSchema = z.record(z.string().min(1).max(128), z.string().min(1).max(32));

export const credentialProfileRecordSchema = z.strictObject({
  id: z.uuid(),
  name: z.string().trim().min(1).max(120),
  type: z.enum(credentialTypes),
  attributes: attributesSchema,
  configuredSecrets: z.array(z.string().min(1).max(128)),
  secretHints: secretHintsSchema.optional(),
  encryptedSecrets: z.string().min(1).optional(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  revision: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
});

const snapshotSchema = z.strictObject({
  version: z.literal(1),
  profiles: z.array(credentialProfileRecordSchema),
});

const secretEnvelopeSchema = z.strictObject({
  version: z.literal(1),
  id: z.uuid(),
  type: z.enum(credentialTypes),
  attributesFingerprint: z.string().min(1),
  secrets: secretsSchema,
});

export type CredentialProfileRecord = z.infer<typeof credentialProfileRecordSchema>;
type CredentialSnapshot = z.infer<typeof snapshotSchema>;

function assertNotCancelled(signal?: AbortSignal): void {
  if (signal?.aborted) throw new CredentialProfileError('Cancelled', signal.reason);
}

function normalizedName(name: string): string {
  return name.trim().toLowerCase();
}

function attributesFingerprint(attributes: CredentialAttributes): string {
  return jsonFingerprint(attributes);
}

export function buildCredentialSecretHints(secrets: CredentialSecrets): Record<string, string> {
  const hints: Record<string, string> = {};
  for (const [key, value] of Object.entries(secrets)) {
    const trimmed = value.trim();
    if (!trimmed) continue;
    hints[key] = trimmed.length >= 8 ? `••••${trimmed.slice(-4)}` : '••••';
  }
  return hints;
}

/** Sole writer of user-managed credential profiles; secrets stay OS-encrypted at rest. */
export class CredentialProfileRepository {
  private readonly store: Store<Record<string, unknown>>;
  private readonly cipher = new SafeStorageCipher();
  private snapshot: CredentialSnapshot;
  private pendingWrite: Promise<void> = Promise.resolve();

  constructor(directory: string) {
    try {
      this.store = new Store({
        cwd: directory,
        name: 'credentials',
        accessPropertiesByDotNotation: false,
        clearInvalidConfig: false,
      });
      const input = existsSync(this.store.path) ? this.store.store : undefined;
      if (input === undefined) {
        this.snapshot = { version: 1, profiles: [] };
      } else {
        const parsed = snapshotSchema.safeParse(input);
        if (!parsed.success) throw new CredentialProfileError('StoreInvalid');
        this.snapshot = parsed.data;
      }
      this.validateUniqueness(this.snapshot.profiles);
    } catch (error) {
      if (error instanceof CredentialProfileError) throw error;
      throw new CredentialProfileError('StoreInvalid', error);
    }
  }

  list(scope?: CredentialScope): CredentialProfileRecord[] {
    return structuredClone(
      this.snapshot.profiles.filter(
        (profile) => scope === undefined || getCredentialScope(profile.type) === scope,
      ),
    );
  }

  get(id: string): CredentialProfileRecord {
    const profile = this.snapshot.profiles.find((entry) => entry.id === id);
    if (!profile) throw new CredentialProfileError('NotFound');
    return structuredClone(profile);
  }

  async encryptSecrets(
    binding: Pick<CredentialProfileRecord, 'id' | 'type' | 'attributes'>,
    secrets: CredentialSecrets,
    ctx: OperationContext = {},
  ): Promise<string | undefined> {
    assertNotCancelled(ctx.signal);
    const entries = Object.entries(secrets).filter(([, value]) => value.length > 0);
    if (entries.length === 0) return undefined;
    const envelope = {
      version: 1 as const,
      id: binding.id,
      type: binding.type,
      attributesFingerprint: attributesFingerprint(binding.attributes),
      secrets: Object.fromEntries(entries),
    };
    const parsed = secretEnvelopeSchema.safeParse(envelope);
    if (!parsed.success) throw new CredentialProfileError('InvalidArgument');
    try {
      const ciphertext = await this.cipher.encrypt(JSON.stringify(parsed.data));
      assertNotCancelled(ctx.signal);
      return ciphertext;
    } catch (error) {
      assertNotCancelled(ctx.signal);
      throw new CredentialProfileError('CredentialStoreUnavailable', error);
    }
  }

  async decryptSecrets(
    record: CredentialProfileRecord,
    ctx: OperationContext = {},
  ): Promise<{ secrets: CredentialSecrets; needsReEncryption: boolean }> {
    assertNotCancelled(ctx.signal);
    if (!record.encryptedSecrets) {
      if (record.configuredSecrets.length > 0) {
        throw new CredentialProfileError('CredentialStoreUnavailable');
      }
      return { secrets: {}, needsReEncryption: false };
    }
    try {
      const opened = await this.cipher.decrypt(record.encryptedSecrets);
      const parsed = secretEnvelopeSchema.safeParse(JSON.parse(opened.plaintext) as unknown);
      if (!parsed.success) throw new CredentialProfileError('CredentialStoreUnavailable');
      const expectedFingerprint = attributesFingerprint(record.attributes);
      if (
        parsed.data.id !== record.id ||
        parsed.data.type !== record.type ||
        parsed.data.attributesFingerprint !== expectedFingerprint
      ) {
        throw new CredentialProfileError('CredentialStoreUnavailable');
      }
      assertNotCancelled(ctx.signal);
      return { secrets: parsed.data.secrets, needsReEncryption: opened.needsReEncryption };
    } catch (error) {
      assertNotCancelled(ctx.signal);
      if (error instanceof CredentialProfileError) throw error;
      throw new CredentialProfileError('CredentialStoreUnavailable', error);
    }
  }

  save(
    record: CredentialProfileRecord,
    expectedRevision: number | undefined,
    ctx: OperationContext = {},
  ): Promise<void> {
    const parsed = credentialProfileRecordSchema.safeParse(record);
    if (!parsed.success) throw new CredentialProfileError('InvalidArgument');
    const candidate = parsed.data;
    return this.serialize(() => {
      const current = this.snapshot.profiles.find((entry) => entry.id === candidate.id);
      if (current?.revision !== expectedRevision) {
        throw new CredentialProfileError('Cancelled');
      }
      if (
        current &&
        (current.type !== candidate.type || current.createdAt !== candidate.createdAt)
      ) {
        throw new CredentialProfileError('InvalidArgument');
      }
      if (candidate.revision !== (expectedRevision ?? 0) + 1) {
        throw new CredentialProfileError('InvalidArgument');
      }
      const profiles = this.snapshot.profiles.filter((entry) => entry.id !== candidate.id);
      profiles.push(candidate);
      this.commit(profiles, ctx);
    });
  }

  remove(id: string, expectedRevision: number, ctx: OperationContext = {}): Promise<void> {
    return this.serialize(() => {
      const current = this.snapshot.profiles.find((entry) => entry.id === id);
      if (current?.revision !== expectedRevision) {
        throw new CredentialProfileError('Cancelled');
      }
      this.commit(
        this.snapshot.profiles.filter((entry) => entry.id !== id),
        ctx,
      );
    });
  }

  async flush(): Promise<void> {
    await this.pendingWrite;
  }

  private commit(profiles: CredentialProfileRecord[], ctx: OperationContext): void {
    this.validateUniqueness(profiles);
    assertNotCancelled(ctx.signal);
    const snapshot: CredentialSnapshot = { version: 1, profiles };
    try {
      this.store.store = structuredClone(snapshot);
    } catch (error) {
      throw new CredentialProfileError('PersistenceFailed', error);
    }
    this.snapshot = snapshot;
  }

  private serialize(write: () => void): Promise<void> {
    const operation = this.pendingWrite.then(write);
    this.pendingWrite = operation.catch(() => undefined);
    return operation;
  }

  private validateUniqueness(profiles: CredentialProfileRecord[]): void {
    const ids = new Set<string>();
    const namesByScope = new Set<string>();
    for (const profile of profiles) {
      const scopedName = `${getCredentialScope(profile.type)}:${normalizedName(profile.name)}`;
      if (ids.has(profile.id)) throw new CredentialProfileError('StoreInvalid');
      if (namesByScope.has(scopedName)) throw new CredentialProfileError('CredentialNameExists');
      ids.add(profile.id);
      namesByScope.add(scopedName);
    }
  }
}
