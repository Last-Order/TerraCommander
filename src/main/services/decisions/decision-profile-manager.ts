import { randomUUID } from 'node:crypto';
import type { OperationContext } from '@main/common/operation-context';
import { profileNameSchema } from '@main/common/profile-schemas';
import {
  CredentialProfileError,
  getCredentialTypeDefinition,
  type CredentialProfileService,
} from '@main/credentials';
import {
  DecisionError,
  type DecisionProfileRecord,
  type DecisionProfileRepository,
  type DecisionProviderRegistry,
  type ResolvedDecisionProfile,
} from '@main/decisions';
import { nowIso } from '@shared/date';
import type {
  CreateDecisionProfileRequest,
  DecisionProfileSecrets,
  DecisionProfilesSnapshot,
  DecisionProfileSummary,
  TestDecisionConnectionRequest,
  UpdateDecisionProfileRequest,
} from '@shared/decisions';

export function mapCredentialError(
  error: unknown,
  fallback: 'InvalidArgument' | 'DecisionApiKeyInvalid',
): DecisionError {
  if (error instanceof DecisionError) return error;
  if (error instanceof CredentialProfileError) {
    switch (error.code) {
      case 'CredentialNameExists':
        return new DecisionError('DecisionProfileNameExists', error);
      case 'CredentialStoreUnavailable':
        return new DecisionError('CredentialStoreUnavailable', error);
      case 'PersistenceFailed':
        return new DecisionError('PersistenceFailed', error);
      case 'Cancelled':
        return new DecisionError('Cancelled', error);
      case 'InvalidArgument':
        return new DecisionError('InvalidArgument', error);
      case 'NotFound':
      case 'ClientConfigurationInvalid':
        return new DecisionError(fallback, error);
      default:
        return new DecisionError(fallback, error);
    }
  }
  return new DecisionError(fallback, error);
}

/** Owns decision profile CRUD, shared credential lifecycle synchronization, and secret resolution. */
export class DecisionProfileManager {
  constructor(
    private readonly repository: DecisionProfileRepository,
    private readonly registry: DecisionProviderRegistry,
    private readonly credentialProfiles: CredentialProfileService,
  ) {}

  getActiveProfileId(): string | null {
    return this.repository.getState().activeProfileId;
  }

  snapshot(): DecisionProfilesSnapshot {
    const state = this.repository.getState();
    const profiles = state.profiles
      .map((record) => this.summarize(record))
      .toSorted((left, right) => left.name.localeCompare(right.name));
    return {
      activeProfileId: state.activeProfileId,
      profiles,
    };
  }

  async createProfile(
    request: CreateDecisionProfileRequest,
    ctx: OperationContext = {},
  ): Promise<DecisionProfilesSnapshot> {
    const name = this.validateName(request.name);
    if (this.repository.hasName(name)) {
      throw new DecisionError('DecisionProfileNameExists');
    }
    this.registry.modelBinding(request.model, request.provider);
    const registration = this.registry.registration(request.provider);
    const attributes = registration.validateAttributes(request.attributes ?? {});

    let credentialProfileId: string | undefined;
    const { credentialType } = registration;
    if (credentialType) {
      try {
        const credential = await this.credentialProfiles.create(
          {
            name,
            type: credentialType,
            attributes: {},
            secrets: request.secrets,
          },
          ctx,
        );
        credentialProfileId = credential.id;
      } catch (error) {
        throw mapCredentialError(error, 'InvalidArgument');
      }
    }

    const id = randomUUID();
    const now = nowIso();
    const record: DecisionProfileRecord = {
      id,
      name,
      model: request.model,
      provider: request.provider,
      attributes,
      ...(credentialProfileId ? { credentialProfileId } : {}),
      createdAt: now,
      updatedAt: now,
      revision: 1,
    };

    try {
      await this.repository.save(record, undefined, { activate: request.activate }, ctx);
    } catch (error) {
      if (credentialProfileId) {
        await this.credentialProfiles.remove(credentialProfileId).catch(() => undefined);
      }
      throw error;
    }

    return this.snapshot();
  }

  async updateProfile(
    request: UpdateDecisionProfileRequest,
    ctx: OperationContext = {},
  ): Promise<DecisionProfilesSnapshot> {
    const existing = this.repository.get(request.id);
    const registration = this.registry.registration(existing.provider);
    const nextName = request.name !== undefined ? this.validateName(request.name) : existing.name;
    if (this.repository.hasName(nextName, existing.id)) {
      throw new DecisionError('DecisionProfileNameExists');
    }

    const nextAttributes =
      request.attributes !== undefined
        ? registration.validateAttributes(request.attributes)
        : existing.attributes;
    const hasSecretEdits = request.secrets !== undefined && Object.keys(request.secrets).length > 0;
    const nameChanged = nextName !== existing.name;

    let credentialProfileId = existing.credentialProfileId;
    let createdCredentialId: string | undefined;
    const { credentialType } = registration;

    // Capture prior secrets so we can best-effort restore if repository.save fails on revision/disk error.
    let previousSecrets: DecisionProfileSecrets | undefined;
    if (credentialType && (hasSecretEdits || nameChanged)) {
      try {
        if (credentialProfileId) {
          if (hasSecretEdits) {
            previousSecrets = (
              await this.credentialProfiles.resolve(credentialProfileId, credentialType, ctx)
            ).secrets;
          }
          await this.credentialProfiles.update(
            {
              id: credentialProfileId,
              ...(nameChanged ? { name: nextName } : {}),
              ...(hasSecretEdits ? { secrets: request.secrets } : {}),
            },
            ctx,
          );
        } else if (hasSecretEdits) {
          const created = await this.credentialProfiles.create(
            {
              name: nextName,
              type: credentialType,
              attributes: {},
              secrets: request.secrets,
            },
            ctx,
          );
          credentialProfileId = created.id;
          createdCredentialId = created.id;
        }
      } catch (error) {
        throw mapCredentialError(error, 'InvalidArgument');
      }
    }

    const updated: DecisionProfileRecord = {
      id: existing.id,
      name: nextName,
      model: existing.model,
      provider: existing.provider,
      attributes: nextAttributes,
      ...(credentialProfileId ? { credentialProfileId } : {}),
      createdAt: existing.createdAt,
      updatedAt: nowIso(),
      revision: existing.revision + 1,
    };

    try {
      await this.repository.save(updated, existing.revision, {}, ctx);
    } catch (error) {
      if (createdCredentialId) {
        await this.credentialProfiles.remove(createdCredentialId).catch(() => undefined);
      } else if (existing.credentialProfileId && (hasSecretEdits || nameChanged)) {
        await this.credentialProfiles
          .update({
            id: existing.credentialProfileId,
            ...(nameChanged ? { name: existing.name } : {}),
            ...(previousSecrets !== undefined ? { secrets: previousSecrets } : {}),
          })
          .catch(() => undefined);
      }
      throw error;
    }

    return this.snapshot();
  }

  async removeProfile(id: string, ctx: OperationContext = {}): Promise<DecisionProfilesSnapshot> {
    const existing = this.repository.get(id);
    await this.repository.remove(id, existing.revision, ctx);

    const credentialId = existing.credentialProfileId;
    if (credentialId) {
      const stillReferenced = this.repository
        .list()
        .some((profile) => profile.credentialProfileId === credentialId);
      if (!stillReferenced) {
        await this.credentialProfiles.remove(credentialId, ctx).catch(() => undefined);
      }
    }

    return this.snapshot();
  }

  async setActiveProfile(
    id: string | null,
    ctx: OperationContext = {},
  ): Promise<DecisionProfilesSnapshot> {
    await this.repository.setActiveProfile(id, ctx);
    return this.snapshot();
  }

  async resolveProfile(id: string, ctx: OperationContext = {}): Promise<ResolvedDecisionProfile> {
    const record = this.repository.get(id);
    const binding = this.registry.modelBinding(record.model, record.provider);
    const { credentialType } = this.registry.registration(record.provider);
    let secrets: DecisionProfileSecrets = {};

    if (credentialType) {
      if (!record.credentialProfileId) {
        throw new DecisionError('DecisionApiKeyInvalid');
      }
      try {
        const resolved = await this.credentialProfiles.resolve(
          record.credentialProfileId,
          credentialType,
          ctx,
        );
        secrets = structuredClone(resolved.secrets);
      } catch (error) {
        throw mapCredentialError(error, 'DecisionApiKeyInvalid');
      }
    }

    return {
      model: record.model,
      upstreamModelId: binding.upstreamModelId,
      provider: record.provider,
      attributes: structuredClone(record.attributes),
      secrets,
    };
  }

  async resolveConnectionRequest(
    request: TestDecisionConnectionRequest,
    ctx: OperationContext = {},
  ): Promise<ResolvedDecisionProfile> {
    const binding = this.registry.modelBinding(request.model, request.provider);
    const registration = this.registry.registration(request.provider);
    const attributes = registration.validateAttributes(request.attributes ?? {});
    const { credentialType } = registration;

    let secrets: DecisionProfileSecrets = {};
    if (credentialType) {
      const providedSecrets = request.secrets ?? {};
      const hasProvidedSecrets = Object.values(providedSecrets).some(
        (value) => value.trim().length > 0,
      );
      if (hasProvidedSecrets) {
        try {
          secrets = getCredentialTypeDefinition(credentialType).validateSecrets(providedSecrets);
        } catch (error) {
          throw mapCredentialError(error, 'InvalidArgument');
        }
      } else if (request.profileId) {
        const saved = await this.resolveProfile(request.profileId, ctx);
        if (saved.provider !== request.provider || saved.model !== request.model) {
          throw new DecisionError('InvalidArgument');
        }
        secrets = saved.secrets;
      } else {
        throw new DecisionError('InvalidArgument');
      }
    }

    return {
      model: request.model,
      upstreamModelId: binding.upstreamModelId,
      provider: request.provider,
      attributes,
      secrets,
    };
  }

  flush(): Promise<void> {
    return this.repository.flush();
  }

  private summarize(record: DecisionProfileRecord): DecisionProfileSummary {
    const credential = record.credentialProfileId
      ? this.credentialProfiles.peekSummary(record.credentialProfileId)
      : undefined;
    return {
      id: record.id,
      name: record.name,
      model: record.model,
      provider: record.provider,
      attributes: structuredClone(record.attributes),
      configuredSecrets: credential ? [...credential.configuredSecrets] : [],
      secretHints: credential ? structuredClone(credential.secretHints) : {},
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
    };
  }

  private validateName(name: string): string {
    const parsed = profileNameSchema.safeParse(name);
    if (!parsed.success) {
      throw new DecisionError('InvalidArgument');
    }
    return parsed.data;
  }
}
