import { randomUUID } from 'node:crypto';
import type { OperationContext } from '@main/common/operation-context';
import { profileNameSchema } from '@main/common/profile-schemas';
import type {
  CreateCredentialProfileRequest,
  CredentialAttributes,
  CredentialProfileSummary,
  CredentialScope,
  CredentialSecrets,
  CredentialType,
  CredentialTypeDescriptor,
  CredentialUsage,
  ParsedCredentialImport,
  UpdateCredentialProfileRequest,
} from '@shared/credentials';
import { nowIso } from '@shared/date';
import {
  buildCredentialSecretHints,
  CredentialProfileRepository,
  type CredentialProfileRecord,
} from './credential-profile-repository';
import { CredentialProfileError } from './errors';
import {
  getCredentialScope,
  getCredentialTypeDefinition,
  listCredentialTypeDescriptors,
} from './types';

export interface ResolvedCredentialProfile {
  readonly id: string;
  readonly name: string;
  readonly type: CredentialType;
  readonly attributes: CredentialAttributes;
  readonly secrets: CredentialSecrets;
}

type UsageResolver = (credentialId: string) => Promise<CredentialUsage[]> | CredentialUsage[];
type UpdateListener = (credentialId: string, type: CredentialType) => void;

/** Owns CRUD, referential checks, and backend-only secret resolution for reusable credentials. */
export class CredentialProfileService {
  private readonly repository: CredentialProfileRepository;
  private readonly updateListeners = new Set<UpdateListener>();
  private readonly usageResolvers = new Set<UsageResolver>();

  constructor(directory: string) {
    this.repository = new CredentialProfileRepository(directory);
  }

  registerUsageResolver(resolver: UsageResolver): () => void {
    this.usageResolvers.add(resolver);
    return () => {
      this.usageResolvers.delete(resolver);
    };
  }

  subscribeUpdates(listener: UpdateListener): () => void {
    this.updateListeners.add(listener);
    return () => {
      this.updateListeners.delete(listener);
    };
  }

  listTypes(scope?: CredentialScope): CredentialTypeDescriptor[] {
    return listCredentialTypeDescriptors(scope);
  }

  scopeOf(id: string): CredentialScope {
    return getCredentialScope(this.repository.get(id).type);
  }

  /** Memory-only lookup for non-secret summary fields without decrypting secrets. */
  peekSummary(id: string): Omit<CredentialProfileSummary, 'usedBy'> | undefined {
    try {
      const record = this.repository.get(id);
      return {
        id: record.id,
        name: record.name,
        type: record.type,
        attributes: structuredClone(record.attributes),
        configuredSecrets: [...record.configuredSecrets],
        secretHints: structuredClone(record.secretHints ?? {}),
        createdAt: record.createdAt,
        updatedAt: record.updatedAt,
      };
    } catch {
      return undefined;
    }
  }

  async list(scope?: CredentialScope): Promise<CredentialProfileSummary[]> {
    const records = this.repository.list(scope);
    const summaries = await Promise.all(
      records.map(async (record) => this.summarize(record, await this.resolveUsage(record.id))),
    );
    return summaries.toSorted((a, b) => a.name.localeCompare(b.name));
  }

  async create(
    request: CreateCredentialProfileRequest,
    ctx: OperationContext = {},
  ): Promise<CredentialProfileSummary> {
    const name = this.validateName(request.name);
    const definition = getCredentialTypeDefinition(request.type);
    const attributes = definition.validateAttributes(request.attributes);
    const secrets = definition.validateSecrets(request.secrets ?? {});
    this.assertRequiredSecrets(definition.descriptor.fields, secrets);

    const id = randomUUID();
    const now = nowIso();
    const encryptedSecrets = await this.repository.encryptSecrets(
      { id, type: request.type, attributes },
      secrets,
      ctx,
    );
    const secretHints = buildCredentialSecretHints(secrets);
    const record: CredentialProfileRecord = {
      id,
      name,
      type: request.type,
      attributes,
      configuredSecrets: Object.keys(secrets).toSorted(),
      ...(Object.keys(secretHints).length > 0 ? { secretHints } : {}),
      ...(encryptedSecrets ? { encryptedSecrets } : {}),
      createdAt: now,
      updatedAt: now,
      revision: 1,
    };
    await this.repository.save(record, undefined, ctx);
    return this.summarize(record, []);
  }

  async update(
    request: UpdateCredentialProfileRequest,
    ctx: OperationContext = {},
  ): Promise<CredentialProfileSummary> {
    const existing = this.repository.get(request.id);
    const definition = getCredentialTypeDefinition(existing.type);
    const usedBy = await this.resolveUsage(existing.id);

    const nextName = request.name !== undefined ? this.validateName(request.name) : existing.name;
    const nextAttributes =
      request.attributes !== undefined
        ? definition.validateAttributes(request.attributes)
        : existing.attributes;

    if (usedBy.length > 0) {
      for (const field of definition.descriptor.fields) {
        if (
          !field.secret &&
          field.immutableWhenInUse &&
          nextAttributes[field.key] !== existing.attributes[field.key]
        ) {
          throw new CredentialProfileError('CredentialLocked');
        }
      }
    }

    const attributesChanged =
      JSON.stringify(nextAttributes) !== JSON.stringify(existing.attributes);
    const hasSecretEdits = request.secrets !== undefined && Object.keys(request.secrets).length > 0;
    let encryptedSecrets = existing.encryptedSecrets;
    let configuredSecrets = existing.configuredSecrets;
    let secretHints = existing.secretHints;

    if (attributesChanged || hasSecretEdits) {
      const opened = await this.repository.decryptSecrets(existing, ctx);
      const mergedSecrets = this.mergeSecrets(
        definition.descriptor.fields,
        opened.secrets,
        request.secrets,
      );
      const validatedSecrets = definition.validateSecrets(mergedSecrets);
      this.assertRequiredSecrets(definition.descriptor.fields, validatedSecrets);
      encryptedSecrets = await this.repository.encryptSecrets(
        { id: existing.id, type: existing.type, attributes: nextAttributes },
        validatedSecrets,
        ctx,
      );
      configuredSecrets = Object.keys(validatedSecrets).toSorted();
      const nextHints = buildCredentialSecretHints(validatedSecrets);
      secretHints = Object.keys(nextHints).length > 0 ? nextHints : undefined;
    }

    const updated: CredentialProfileRecord = {
      id: existing.id,
      name: nextName,
      type: existing.type,
      attributes: nextAttributes,
      configuredSecrets,
      ...(secretHints ? { secretHints } : {}),
      ...(encryptedSecrets ? { encryptedSecrets } : {}),
      createdAt: existing.createdAt,
      updatedAt: nowIso(),
      revision: existing.revision + 1,
    };
    await this.repository.save(updated, existing.revision, ctx);

    if (attributesChanged || hasSecretEdits) {
      for (const listener of this.updateListeners) {
        try {
          listener(updated.id, updated.type);
        } catch {
          // Listeners must not turn an already committed credential update into failure.
        }
      }
    }
    return this.summarize(updated, usedBy);
  }

  async remove(id: string, ctx: OperationContext = {}): Promise<void> {
    const existing = this.repository.get(id);
    const usedBy = await this.resolveUsage(id);
    if (usedBy.length > 0) {
      throw new CredentialProfileError('CredentialInUse');
    }
    await this.repository.remove(id, existing.revision, ctx);
  }

  parseImport(type: CredentialType, content: string): ParsedCredentialImport {
    const definition = getCredentialTypeDefinition(type);
    if (!definition.parseImport) throw new CredentialProfileError('Unsupported');
    return definition.parseImport(content);
  }

  async resolve(
    id: string,
    expectedType: CredentialType,
    ctx: OperationContext = {},
  ): Promise<ResolvedCredentialProfile> {
    const record = this.repository.get(id);
    if (record.type !== expectedType) {
      throw new CredentialProfileError('ClientConfigurationInvalid');
    }
    const opened = await this.repository.decryptSecrets(record, ctx);
    if (opened.needsReEncryption) {
      const reEncrypted = await this.repository.encryptSecrets(record, opened.secrets, ctx);
      const updated: CredentialProfileRecord = {
        ...record,
        ...(reEncrypted ? { encryptedSecrets: reEncrypted } : {}),
        updatedAt: nowIso(),
        revision: record.revision + 1,
      };
      await this.repository.save(updated, record.revision, ctx);
    }
    return {
      id: record.id,
      name: record.name,
      type: record.type,
      attributes: structuredClone(record.attributes),
      secrets: structuredClone(opened.secrets),
    };
  }

  dispose(): Promise<void> {
    return this.repository.flush();
  }

  private async resolveUsage(credentialId: string): Promise<CredentialUsage[]> {
    if (this.usageResolvers.size === 0) return [];
    const results = await Promise.all(
      [...this.usageResolvers].map((resolver) => Promise.resolve(resolver(credentialId))),
    );
    return results.flat();
  }

  private validateName(name: string): string {
    const parsed = profileNameSchema.safeParse(name);
    if (!parsed.success) {
      throw new CredentialProfileError('InvalidArgument');
    }
    return parsed.data;
  }

  private assertRequiredSecrets(
    fields: CredentialTypeDescriptor['fields'],
    secrets: CredentialSecrets,
  ): void {
    for (const field of fields) {
      if (field.secret && field.required && !secrets[field.key]) {
        throw new CredentialProfileError('InvalidArgument');
      }
    }
  }

  private mergeSecrets(
    fields: CredentialTypeDescriptor['fields'],
    existing: CredentialSecrets,
    updates: CredentialSecrets | undefined,
  ): CredentialSecrets {
    const merged: CredentialSecrets = { ...existing };
    if (!updates) return merged;
    const allowedSecretKeys = new Set(
      fields.filter((field) => field.secret).map((field) => field.key),
    );
    for (const [key, value] of Object.entries(updates)) {
      if (!allowedSecretKeys.has(key)) {
        throw new CredentialProfileError('InvalidArgument');
      }
      const trimmed = value.trim();
      if (trimmed.length === 0) {
        delete merged[key];
      } else {
        merged[key] = trimmed;
      }
    }
    return merged;
  }

  private summarize(
    record: CredentialProfileRecord,
    usedBy: readonly CredentialUsage[],
  ): CredentialProfileSummary {
    return {
      id: record.id,
      name: record.name,
      type: record.type,
      attributes: structuredClone(record.attributes),
      configuredSecrets: [...record.configuredSecrets],
      secretHints: structuredClone(record.secretHints ?? {}),
      usedBy: structuredClone([...usedBy]),
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
    };
  }
}
