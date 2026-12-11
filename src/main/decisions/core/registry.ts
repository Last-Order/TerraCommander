import { getCredentialTypeDefinition } from '@main/credentials';
import { LazyService } from '@main/services/lazy-service';
import type {
  DecisionCatalog,
  DecisionFieldDescriptor,
  DecisionModelDescriptor,
  DecisionModelId,
  DecisionProviderDescriptor,
  DecisionProviderId,
} from '@shared/decisions';
import { assertNotCancelled, DecisionError, normalizeDecisionError } from './errors';
import type {
  DecisionModelBinding,
  DecisionProvider,
  DecisionProviderRegistration,
  DecisionProviderServices,
} from './ports';

interface RegisteredProviderEntry {
  readonly registration: DecisionProviderRegistration;
  readonly descriptor: DecisionProviderDescriptor;
  readonly modelsById: ReadonlyMap<DecisionModelId, DecisionModelBinding>;
  readonly service: LazyService<DecisionProvider>;
}

function composeProviderDescriptor(
  registration: DecisionProviderRegistration,
): DecisionProviderDescriptor {
  const seenKeys = new Set<string>();
  const fields: DecisionFieldDescriptor[] = [];

  for (const field of registration.attributeFields) {
    if (field.secret || seenKeys.has(field.key)) {
      throw new DecisionError('InvalidArgument');
    }
    seenKeys.add(field.key);
    fields.push(structuredClone(field));
  }

  if (registration.credentialType) {
    const credentialDescriptor = getCredentialTypeDefinition(
      registration.credentialType,
    ).descriptor;
    for (const field of credentialDescriptor.fields) {
      if (seenKeys.has(field.key)) {
        throw new DecisionError('InvalidArgument');
      }
      seenKeys.add(field.key);
      fields.push({
        key: field.key,
        kind: field.kind,
        required: field.required,
        secret: field.secret,
      });
    }
  }

  return {
    id: registration.id,
    ...(registration.credentialType ? { credentialType: registration.credentialType } : {}),
    fields,
  };
}

/** Holds SDK-free provider registrations and initializes provider adapters only on first use. */
export class DecisionProviderRegistry {
  private readonly entries = new Map<DecisionProviderId, RegisteredProviderEntry>();
  private closed = false;
  private disposal: Promise<void> | undefined;

  constructor(private readonly services: DecisionProviderServices) {}

  register(registration: DecisionProviderRegistration): void {
    this.assertOpen();
    if (this.entries.has(registration.id)) {
      throw new DecisionError('InvalidArgument');
    }

    const modelsById = new Map<DecisionModelId, DecisionModelBinding>();
    for (const binding of registration.models) {
      if (modelsById.has(binding.modelId)) {
        throw new DecisionError('InvalidArgument');
      }
      modelsById.set(binding.modelId, structuredClone(binding));
    }

    const descriptor = composeProviderDescriptor(registration);
    const service = new LazyService<DecisionProvider>({
      create: async (signal) => {
        const provider = await registration.create(this.services, signal);
        if (provider.id !== registration.id) {
          await provider.dispose();
          throw new DecisionError('InvalidResponse');
        }
        return provider;
      },
      dispose: (provider) => provider.dispose(),
    });

    this.entries.set(registration.id, { registration, descriptor, modelsById, service });
  }

  getCatalog(): DecisionCatalog {
    this.assertOpen();
    const providers: DecisionProviderDescriptor[] = [];
    const modelsById = new Map<
      DecisionModelId,
      {
        providers: DecisionProviderId[];
        maxItemsPerRequest: number;
        maxContextTokens: number;
        supportsGlobalComparison: boolean;
      }
    >();

    for (const entry of this.entries.values()) {
      providers.push(structuredClone(entry.descriptor));
      for (const binding of entry.modelsById.values()) {
        const existing = modelsById.get(binding.modelId);
        if (existing) {
          existing.providers.push(entry.registration.id);
          existing.maxItemsPerRequest = Math.min(
            existing.maxItemsPerRequest,
            binding.maxItemsPerRequest,
          );
          existing.maxContextTokens = Math.min(existing.maxContextTokens, binding.maxContextTokens);
          existing.supportsGlobalComparison =
            existing.supportsGlobalComparison && binding.supportsGlobalComparison;
        } else {
          modelsById.set(binding.modelId, {
            providers: [entry.registration.id],
            maxItemsPerRequest: binding.maxItemsPerRequest,
            maxContextTokens: binding.maxContextTokens,
            supportsGlobalComparison: binding.supportsGlobalComparison,
          });
        }
      }
    }

    const models: DecisionModelDescriptor[] = [...modelsById.entries()].map(([id, summary]) => ({
      id,
      providers: summary.providers,
      maxItemsPerRequest: summary.maxItemsPerRequest,
      maxContextTokens: summary.maxContextTokens,
      supportsGlobalComparison: summary.supportsGlobalComparison,
    }));

    return { models, providers };
  }

  registration(id: DecisionProviderId): DecisionProviderRegistration {
    return this.entry(id).registration;
  }

  descriptor(id: DecisionProviderId): DecisionProviderDescriptor {
    return structuredClone(this.entry(id).descriptor);
  }

  modelBinding(modelId: DecisionModelId, providerId: DecisionProviderId): DecisionModelBinding {
    const binding = this.entry(providerId).modelsById.get(modelId);
    if (!binding) throw new DecisionError('InvalidArgument');
    return structuredClone(binding);
  }

  async get(id: DecisionProviderId, signal?: AbortSignal): Promise<DecisionProvider> {
    this.assertOpen();
    assertNotCancelled(signal);
    const entry = this.entries.get(id);
    if (!entry) throw new DecisionError('Unsupported');
    try {
      const provider = await entry.service.get(signal);
      this.assertOpen();
      assertNotCancelled(signal);
      return provider;
    } catch (error) {
      this.assertOpen();
      throw normalizeDecisionError(error, signal);
    }
  }

  dispose(): Promise<void> {
    if (this.disposal) return this.disposal;
    this.closed = true;
    const shutdowns: Promise<void>[] = [];
    this.disposal = Promise.resolve().then(async () => {
      const failures = (await Promise.allSettled(shutdowns)).filter(
        (result) => result.status === 'rejected',
      );
      if (failures.length) {
        throw new AggregateError(
          failures.map((result) => result.reason as unknown),
          'Decision provider cleanup failed.',
        );
      }
    });
    for (const entry of this.entries.values()) {
      shutdowns.push(entry.service.dispose());
    }
    return this.disposal;
  }

  private entry(id: DecisionProviderId): RegisteredProviderEntry {
    this.assertOpen();
    const entry = this.entries.get(id);
    if (!entry) throw new DecisionError('Unsupported');
    return entry;
  }

  private assertOpen(): void {
    if (this.closed) throw new DecisionError('Cancelled');
  }
}
