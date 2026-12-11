import { randomUUID } from 'node:crypto';
import type { OperationContext } from '@main/common/operation-context';
import {
  CredentialProfileError,
  getCredentialTypeDefinition,
  type CredentialProfileService,
} from '@main/credentials';
import {
  assertNotCancelled,
  buildSelectionEvaluationInput,
  DecisionError,
  normalizeDecisionError,
  parseSelectionBatchResult,
  planSelectionBatches,
  prepareSelectionCandidates,
  resolveSelectionResult,
  type CandidateDecision,
  type DecisionProfileRecord,
  type DecisionProfileRepository,
  type DecisionProviderRegistry,
  type ResolvedDecisionProfile,
} from '@main/decisions';
import { nowIso } from '@shared/date';
import type {
  CreateDecisionProfileRequest,
  DecisionCatalog,
  DecisionProfileSecrets,
  DecisionProfilesSnapshot,
  DecisionProfileSummary,
  DecisionSelectionRequest,
  DecisionSelectionResult,
  TestDecisionConnectionRequest,
  UpdateDecisionProfileRequest,
} from '@shared/decisions';
import type { DecisionPreferences } from './decision-preferences';

const BATCH_CONCURRENCY = 2;

interface ActiveOperation {
  readonly owner: number;
  readonly controller: AbortController;
}

export interface DecisionServiceDependencies {
  readonly repository: DecisionProfileRepository;
  readonly registry: DecisionProviderRegistry;
  readonly credentialProfiles: CredentialProfileService;
  readonly preferences: DecisionPreferences;
}

function mapCredentialError(error: unknown, fallback: 'InvalidArgument' | 'DecisionApiKeyInvalid') {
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

/** Coordinates decision profiles, shared credentials, provider execution, and cancellation. */
export class DecisionService {
  private readonly repository: DecisionProfileRepository;
  private readonly registry: DecisionProviderRegistry;
  private readonly credentialProfiles: CredentialProfileService;
  private readonly preferences: DecisionPreferences;
  private readonly activeSelections = new Map<string, ActiveOperation>();
  private readonly activeVerifications = new Set<ActiveOperation>();
  private disposed = false;

  constructor({
    repository,
    registry,
    credentialProfiles,
    preferences,
  }: DecisionServiceDependencies) {
    this.repository = repository;
    this.registry = registry;
    this.credentialProfiles = credentialProfiles;
    this.preferences = preferences;
  }

  getCatalog(): DecisionCatalog {
    this.assertOpen();
    return this.registry.getCatalog();
  }

  getProfiles(): DecisionProfilesSnapshot {
    this.assertOpen();
    return this.snapshot();
  }

  async createProfile(
    request: CreateDecisionProfileRequest,
    ctx: OperationContext = {},
  ): Promise<DecisionProfilesSnapshot> {
    this.assertOpen();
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
    this.assertOpen();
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
    const { credentialType } = registration;
    if (credentialType && (hasSecretEdits || nameChanged)) {
      try {
        if (credentialProfileId) {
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

    await this.repository.save(updated, existing.revision, {}, ctx);
    return this.snapshot();
  }

  async removeProfile(id: string, ctx: OperationContext = {}): Promise<DecisionProfilesSnapshot> {
    this.assertOpen();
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
    this.assertOpen();
    await this.repository.setActiveProfile(id, ctx);
    return this.snapshot();
  }

  async testProfile(id: string, owner: number): Promise<void> {
    this.assertOpen();
    const controller = new AbortController();
    const operation: ActiveOperation = { owner, controller };
    this.activeVerifications.add(operation);
    try {
      const profile = await this.resolveProfile(id, { signal: controller.signal });
      const provider = await this.registry.get(profile.provider, controller.signal);
      await provider.verifyConnection(profile, controller.signal);
    } catch (error) {
      throw normalizeDecisionError(error, controller.signal);
    } finally {
      this.activeVerifications.delete(operation);
    }
  }

  async testConnection(request: TestDecisionConnectionRequest, owner: number): Promise<void> {
    this.assertOpen();
    const controller = new AbortController();
    const operation: ActiveOperation = { owner, controller };
    this.activeVerifications.add(operation);
    try {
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
          const saved = await this.resolveProfile(request.profileId, { signal: controller.signal });
          if (saved.provider !== request.provider || saved.model !== request.model) {
            throw new DecisionError('InvalidArgument');
          }
          secrets = saved.secrets;
        } else {
          throw new DecisionError('InvalidArgument');
        }
      }

      const provider = await this.registry.get(request.provider, controller.signal);
      await provider.verifyConnection(
        {
          model: request.model,
          upstreamModelId: binding.upstreamModelId,
          provider: request.provider,
          attributes,
          secrets,
        },
        controller.signal,
      );
    } catch (error) {
      throw normalizeDecisionError(error, controller.signal);
    } finally {
      this.activeVerifications.delete(operation);
    }
  }

  async selectEntries(
    request: DecisionSelectionRequest,
    owner: number,
  ): Promise<DecisionSelectionResult> {
    this.assertOpen();
    const query = request.query.trim();
    if (!query) throw new DecisionError('InvalidArgument');
    if (this.activeSelections.has(request.requestId)) {
      throw new DecisionError('InvalidArgument');
    }

    const targetProfileId = this.repository.getState().activeProfileId;
    if (!targetProfileId) {
      throw new DecisionError('DecisionProfileNotConfigured');
    }

    const controller = new AbortController();
    this.activeSelections.set(request.requestId, { owner, controller });

    try {
      const profile = await this.resolveProfile(targetProfileId, { signal: controller.signal });
      const modelBinding = this.registry.modelBinding(profile.model, profile.provider);
      const { contextFields, selectionThreshold } = this.preferences.get();
      const { candidates, locatorByIndex } = prepareSelectionCandidates(
        request.entries,
        contextFields,
      );
      if (candidates.length === 0) {
        return {
          matchedLocators: [],
          primaryLocator: null,
          evaluatedCount: 0,
          globalComparisonPreserved: modelBinding.supportsGlobalComparison,
        };
      }

      const plan = planSelectionBatches(candidates, query, modelBinding);
      const provider = await this.registry.get(profile.provider, controller.signal);

      const currentTimeIso = request.currentTimeIso ?? nowIso();
      const timeZone = request.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
      const includeDirectoryPath = contextFields.includes('directoryPath');
      const context = {
        currentTimeIso,
        timeZone,
        ...(includeDirectoryPath ? { directoryLabel: request.directoryLabel } : {}),
        totalCount: candidates.length,
        globalComparisonPreserved: plan.globalComparisonPreserved,
      };

      const batchResults = await this.runBatches(plan.batches, controller.signal, async (batch) => {
        const evaluationInput = buildSelectionEvaluationInput({
          query,
          context,
          ...(batch.includeAllCandidates ? { allCandidates: candidates } : {}),
          targetCandidates: batch.targetCandidates,
        });
        const result = await provider.evaluate(profile, evaluationInput, {
          signal: controller.signal,
        });
        return parseSelectionBatchResult(batch.targetCandidates, result, selectionThreshold);
      });

      const decisions = batchResults.flat();
      return resolveSelectionResult(decisions, locatorByIndex, {
        evaluatedCount: candidates.length,
        globalComparisonPreserved: plan.globalComparisonPreserved,
      });
    } catch (error) {
      throw normalizeDecisionError(error, controller.signal);
    } finally {
      this.activeSelections.delete(request.requestId);
    }
  }

  cancelSelection(requestId: string): void {
    const active = this.activeSelections.get(requestId);
    if (!active) return;
    active.controller.abort();
  }

  cancelOwnerOperations(owner: number): void {
    for (const active of this.activeSelections.values()) {
      if (active.owner === owner) active.controller.abort();
    }
    for (const active of this.activeVerifications) {
      if (active.owner === owner) active.controller.abort();
    }
  }

  async dispose(): Promise<void> {
    if (this.disposed) return;
    this.disposed = true;
    for (const active of this.activeSelections.values()) active.controller.abort();
    for (const active of this.activeVerifications) active.controller.abort();
    this.activeSelections.clear();
    this.activeVerifications.clear();
    try {
      await this.registry.dispose();
    } finally {
      await this.repository.flush();
    }
  }

  private async runBatches<TBatch>(
    batches: readonly TBatch[],
    signal: AbortSignal,
    worker: (batch: TBatch) => Promise<readonly CandidateDecision[]>,
  ): Promise<Array<readonly CandidateDecision[]>> {
    const results: Array<readonly CandidateDecision[]> = Array.from(
      { length: batches.length },
      () => [],
    );
    let nextIndex = 0;
    const workerCount = Math.min(BATCH_CONCURRENCY, batches.length);

    const runWorker = async () => {
      while (true) {
        assertNotCancelled(signal);
        const current = nextIndex;
        if (current >= batches.length) return;
        nextIndex += 1;
        results[current] = await worker(batches[current]!);
      }
    };

    await Promise.all(Array.from({ length: workerCount }, () => runWorker()));
    return results;
  }

  private async resolveProfile(
    id: string,
    ctx: OperationContext = {},
  ): Promise<ResolvedDecisionProfile> {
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

  private snapshot(): DecisionProfilesSnapshot {
    const state = this.repository.getState();
    const profiles = state.profiles
      .map((record) => this.summarize(record))
      .toSorted((left, right) => left.name.localeCompare(right.name));
    return {
      activeProfileId: state.activeProfileId,
      profiles,
    };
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
    const trimmed = name.trim();
    if (trimmed.length === 0 || trimmed.length > 120) {
      throw new DecisionError('InvalidArgument');
    }
    return trimmed;
  }

  private assertOpen(): void {
    if (this.disposed) throw new DecisionError('Cancelled');
  }
}
