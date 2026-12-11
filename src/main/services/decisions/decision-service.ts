import type { OperationContext } from '@main/common/operation-context';
import type { CredentialProfileService } from '@main/credentials';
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
  type DecisionProfileRepository,
  type DecisionProviderRegistry,
} from '@main/decisions';
import { nowIso } from '@shared/date';
import type {
  CreateDecisionProfileRequest,
  DecisionCatalog,
  DecisionProfilesSnapshot,
  DecisionSelectionRequest,
  DecisionSelectionResult,
  TestDecisionConnectionRequest,
  UpdateDecisionProfileRequest,
} from '@shared/decisions';
import type { DecisionPreferences } from './decision-preferences';
import { DecisionProfileManager } from './decision-profile-manager';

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

/** Coordinates decision profiles, provider execution, batch scheduling, and cancellation. */
export class DecisionService {
  private readonly profiles: DecisionProfileManager;
  private readonly registry: DecisionProviderRegistry;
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
    this.profiles = new DecisionProfileManager(repository, registry, credentialProfiles);
    this.registry = registry;
    this.preferences = preferences;
  }

  getCatalog(): DecisionCatalog {
    this.assertOpen();
    return this.registry.getCatalog();
  }

  getProfiles(): DecisionProfilesSnapshot {
    this.assertOpen();
    return this.profiles.snapshot();
  }

  createProfile(
    request: CreateDecisionProfileRequest,
    ctx: OperationContext = {},
  ): Promise<DecisionProfilesSnapshot> {
    this.assertOpen();
    return this.profiles.createProfile(request, ctx);
  }

  updateProfile(
    request: UpdateDecisionProfileRequest,
    ctx: OperationContext = {},
  ): Promise<DecisionProfilesSnapshot> {
    this.assertOpen();
    return this.profiles.updateProfile(request, ctx);
  }

  removeProfile(id: string, ctx: OperationContext = {}): Promise<DecisionProfilesSnapshot> {
    this.assertOpen();
    return this.profiles.removeProfile(id, ctx);
  }

  setActiveProfile(
    id: string | null,
    ctx: OperationContext = {},
  ): Promise<DecisionProfilesSnapshot> {
    this.assertOpen();
    return this.profiles.setActiveProfile(id, ctx);
  }

  testProfile(id: string, owner: number): Promise<void> {
    return this.runVerification(owner, async (signal) => {
      const profile = await this.profiles.resolveProfile(id, { signal });
      const provider = await this.registry.get(profile.provider, signal);
      await provider.verifyConnection(profile, signal);
    });
  }

  testConnection(request: TestDecisionConnectionRequest, owner: number): Promise<void> {
    return this.runVerification(owner, async (signal) => {
      const profile = await this.profiles.resolveConnectionRequest(request, { signal });
      const provider = await this.registry.get(profile.provider, signal);
      await provider.verifyConnection(profile, signal);
    });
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

    const targetProfileId = this.profiles.getActiveProfileId();
    if (!targetProfileId) {
      throw new DecisionError('DecisionProfileNotConfigured');
    }

    const controller = new AbortController();
    this.activeSelections.set(request.requestId, { owner, controller });

    try {
      const profile = await this.profiles.resolveProfile(targetProfileId, {
        signal: controller.signal,
      });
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
      await this.profiles.flush();
    }
  }

  private async runVerification(
    owner: number,
    run: (signal: AbortSignal) => Promise<void>,
  ): Promise<void> {
    this.assertOpen();
    const controller = new AbortController();
    const operation: ActiveOperation = { owner, controller };
    this.activeVerifications.add(operation);
    try {
      await run(controller.signal);
    } catch (error) {
      throw normalizeDecisionError(error, controller.signal);
    } finally {
      this.activeVerifications.delete(operation);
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

  private assertOpen(): void {
    if (this.disposed) throw new DecisionError('Cancelled');
  }
}
