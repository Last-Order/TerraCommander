import { existsSync } from 'node:fs';
import Store from 'electron-store';
import { z } from 'zod';
import type { OperationContext } from '@main/common/operation-context';
import { decisionModels, decisionProviders } from '@shared/decisions';
import { assertNotCancelled, DecisionError } from '../core/errors';

const attributeValueSchema = z.union([z.string().max(4096), z.number().finite(), z.boolean()]);
const attributesSchema = z.record(z.string().min(1).max(128), attributeValueSchema);

/** Stores only non-secret model configuration; secrets live in CredentialProfileService. */
const decisionProfileRecordSchema = z.strictObject({
  id: z.uuid(),
  name: z.string().trim().min(1).max(120),
  model: z.enum(decisionModels),
  provider: z.enum(decisionProviders),
  attributes: attributesSchema,
  credentialProfileId: z.uuid().optional(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  revision: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
});

const snapshotSchema = z.strictObject({
  version: z.literal(1),
  activeProfileId: z.uuid().nullable(),
  profiles: z.array(decisionProfileRecordSchema),
});

export type DecisionProfileRecord = z.infer<typeof decisionProfileRecordSchema>;
type DecisionProfilesState = z.infer<typeof snapshotSchema>;

function normalizedName(name: string): string {
  return name.trim().toLowerCase();
}

/** Sole writer of non-secret decision model profiles; secrets stay in shared credentials. */
export class DecisionProfileRepository {
  private readonly store: Store<Record<string, unknown>>;
  private snapshot: DecisionProfilesState;
  private pendingWrite: Promise<void> = Promise.resolve();

  constructor(directory: string) {
    try {
      this.store = new Store({
        cwd: directory,
        name: 'decision-profiles',
        accessPropertiesByDotNotation: false,
        clearInvalidConfig: false,
      });
      const input = existsSync(this.store.path) ? this.store.store : undefined;
      if (input === undefined) {
        this.snapshot = { version: 1, activeProfileId: null, profiles: [] };
      } else {
        const parsed = snapshotSchema.safeParse(input);
        if (!parsed.success) throw new DecisionError('StoreInvalid');
        this.snapshot = parsed.data;
      }
      this.validateSnapshot(this.snapshot);
    } catch (error) {
      if (error instanceof DecisionError) throw error;
      throw new DecisionError('StoreInvalid', error);
    }
  }

  getState(): DecisionProfilesState {
    return structuredClone(this.snapshot);
  }

  list(): DecisionProfileRecord[] {
    return structuredClone(this.snapshot.profiles);
  }

  get(id: string): DecisionProfileRecord {
    const profile = this.snapshot.profiles.find((entry) => entry.id === id);
    if (!profile) throw new DecisionError('NotFound');
    return structuredClone(profile);
  }

  hasName(name: string, excludeId?: string): boolean {
    const key = normalizedName(name);
    return this.snapshot.profiles.some(
      (entry) => entry.id !== excludeId && normalizedName(entry.name) === key,
    );
  }

  save(
    record: DecisionProfileRecord,
    expectedRevision: number | undefined,
    options: { activate?: boolean | undefined } = {},
    ctx: OperationContext = {},
  ): Promise<void> {
    const parsed = decisionProfileRecordSchema.safeParse(record);
    if (!parsed.success) throw new DecisionError('InvalidArgument');
    const candidate = parsed.data;
    return this.serialize(() => {
      const current = this.snapshot.profiles.find((entry) => entry.id === candidate.id);
      if (current?.revision !== expectedRevision) {
        throw new DecisionError('Cancelled');
      }
      if (
        current &&
        (current.model !== candidate.model ||
          current.provider !== candidate.provider ||
          current.createdAt !== candidate.createdAt)
      ) {
        throw new DecisionError('InvalidArgument');
      }
      if (candidate.revision !== (expectedRevision ?? 0) + 1) {
        throw new DecisionError('InvalidArgument');
      }
      const profiles = this.snapshot.profiles.filter((entry) => entry.id !== candidate.id);
      profiles.push(candidate);
      let activeProfileId = this.snapshot.activeProfileId;
      if (options.activate === true || activeProfileId === null) {
        activeProfileId = candidate.id;
      }
      this.commit({ version: 1, activeProfileId, profiles }, ctx);
    });
  }

  remove(id: string, expectedRevision: number, ctx: OperationContext = {}): Promise<void> {
    return this.serialize(() => {
      const current = this.snapshot.profiles.find((entry) => entry.id === id);
      if (current?.revision !== expectedRevision) {
        throw new DecisionError('Cancelled');
      }
      const profiles = this.snapshot.profiles.filter((entry) => entry.id !== id);
      let activeProfileId = this.snapshot.activeProfileId;
      if (activeProfileId === id) {
        activeProfileId = profiles[0]?.id ?? null;
      }
      this.commit({ version: 1, activeProfileId, profiles }, ctx);
    });
  }

  setActiveProfile(id: string | null, ctx: OperationContext = {}): Promise<void> {
    return this.serialize(() => {
      if (id !== null && !this.snapshot.profiles.some((entry) => entry.id === id)) {
        throw new DecisionError('NotFound');
      }
      if (this.snapshot.activeProfileId === id) return;
      this.commit(
        {
          version: 1,
          activeProfileId: id,
          profiles: [...this.snapshot.profiles],
        },
        ctx,
      );
    });
  }

  async flush(): Promise<void> {
    await this.pendingWrite;
  }

  private commit(snapshot: DecisionProfilesState, ctx: OperationContext): void {
    this.validateSnapshot(snapshot);
    assertNotCancelled(ctx.signal);
    try {
      this.store.store = structuredClone(snapshot);
    } catch (error) {
      throw new DecisionError('PersistenceFailed', error);
    }
    this.snapshot = snapshot;
  }

  private serialize(write: () => void): Promise<void> {
    const operation = this.pendingWrite.then(write);
    this.pendingWrite = operation.catch(() => undefined);
    return operation;
  }

  private validateSnapshot(snapshot: DecisionProfilesState): void {
    const ids = new Set<string>();
    const names = new Set<string>();
    for (const profile of snapshot.profiles) {
      const nameKey = normalizedName(profile.name);
      if (ids.has(profile.id)) throw new DecisionError('StoreInvalid');
      if (names.has(nameKey)) throw new DecisionError('DecisionProfileNameExists');
      ids.add(profile.id);
      names.add(nameKey);
    }
    if (snapshot.activeProfileId !== null && !ids.has(snapshot.activeProfileId)) {
      throw new DecisionError('StoreInvalid');
    }
  }
}
