import { randomUUID } from 'node:crypto';
import type { OperationContext } from '@main/common/operation-context';
import type {
  CreateCredentialProfileRequest,
  CredentialAttributes,
  CredentialProfileSummary,
  CredentialSecrets,
  CredentialType,
  CredentialTypeDescriptor,
  CredentialUsage,
  ParsedCredentialImport,
  UpdateCredentialProfileRequest,
} from '@shared/credentials';
import {
  CredentialProfileRepository,
  type CredentialProfileRecord,
} from './credential-profile-repository';
import { CredentialProfileError } from './errors';
import { getCredentialTypeDefinition, listCredentialTypeDescriptors } from './types';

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
  private usageResolver: UsageResolver = () => [];

  constructor(directory: string) {
    this.repository = new CredentialProfileRepository(directory);
  }

  setUsageResolver(resolver: UsageResolver): void {
    this.usageResolver = resolver;
  }

  subscribeUpdates(listener: UpdateListener): () => void {
    this.updateListeners.add(listener);
    return () => {
      this.updateListeners.delete(listener);
    };
  }

  listTypes(): CredentialTypeDescriptor[] {
    return listCredentialTypeDescriptors();
  }

  async list(type?: CredentialType): Promise<CredentialProfileSummary[]> {
    const records = this.repository.list(type);
    const summaries = await Promise.all(
      records.map(async (record) => this.summarize(record, await this.usageResolver(record.id))),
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
    const now = new Date().toISOString();
    const encryptedSecrets = await this.repository.encryptSecrets(
      { id, type: request.type, attributes },
      secrets,
      ctx,
    );
    const record: CredentialProfileRecord = {
      id,
      name,
      type: request.type,
      attributes,
      configuredSecrets: Object.keys(secrets).toSorted(),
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
    const usedBy = await this.usageResolver(existing.id);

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
    }

    const updated: CredentialProfileRecord = {
      id: existing.id,
      name: nextName,
      type: existing.type,
      attributes: nextAttributes,
      configuredSecrets,
      ...(encryptedSecrets ? { encryptedSecrets } : {}),
      createdAt: existing.createdAt,
      updatedAt: new Date().toISOString(),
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
    const usedBy = await this.usageResolver(id);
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
        updatedAt: new Date().toISOString(),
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

  private validateName(name: string): string {
    const trimmed = name.trim();
    if (trimmed.length === 0 || trimmed.length > 120) {
      throw new CredentialProfileError('InvalidArgument');
    }
    return trimmed;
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
      usedBy: structuredClone([...usedBy]),
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
    };
  }
}
