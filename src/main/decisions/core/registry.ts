import { LazyService } from '@main/services/lazy-service';
import type {
  DecisionCatalog,
  DecisionModelDescriptor,
  DecisionModelId,
  DecisionProviderDescriptor,
  DecisionProviderId,
} from '@shared/decisions';
import { assertNotCancelled, DecisionError, normalizeDecisionError } from './errors';
import { getDecisionModelDescriptor, listDecisionModelDescriptors } from './models';
import type {
  DecisionProvider,
  DecisionProviderRegistration,
  DecisionProviderServices,
} from './ports';

/** Holds SDK-free provider descriptors and initializes provider adapters only on first use. */
export class DecisionProviderRegistry {
  private readonly entries = new Map<
    DecisionProviderId,
    {
      registration: DecisionProviderRegistration;
      service: LazyService<DecisionProvider>;
    }
  >();
  private closed = false;
  private disposal: Promise<void> | undefined;

  constructor(private readonly services: DecisionProviderServices) {}

  register(registration: DecisionProviderRegistration): void {
    this.assertOpen();
    const { descriptor } = registration;
    if (this.entries.has(descriptor.id)) {
      throw new DecisionError('InvalidArgument');
    }

    const service = new LazyService<DecisionProvider>({
      create: async (signal) => {
        const provider = await registration.create(this.services, signal);
        if (provider.id !== descriptor.id) {
          await provider.dispose();
          throw new DecisionError('InvalidResponse');
        }
        return provider;
      },
      dispose: (provider) => provider.dispose(),
    });

    this.entries.set(descriptor.id, { registration, service });
  }

  getCatalog(): DecisionCatalog {
    this.assertOpen();
    const providers = [...this.entries.values()].map(({ registration }) =>
      structuredClone(registration.descriptor),
    );
    const registeredProviderIds = new Set(providers.map((provider) => provider.id));
    const models = listDecisionModelDescriptors()
      .map((model) => ({
        ...model,
        providers: model.providers.filter((providerId) => registeredProviderIds.has(providerId)),
      }))
      .filter((model) => model.providers.length > 0);
    return { models, providers };
  }

  registration(id: DecisionProviderId): DecisionProviderRegistration {
    this.assertOpen();
    const entry = this.entries.get(id);
    if (!entry) throw new DecisionError('Unsupported');
    return entry.registration;
  }

  descriptor(id: DecisionProviderId): DecisionProviderDescriptor {
    return structuredClone(this.registration(id).descriptor);
  }

  modelDescriptor(
    modelId: DecisionModelId,
    providerId: DecisionProviderId,
  ): DecisionModelDescriptor {
    this.registration(providerId);
    return getDecisionModelDescriptor(modelId, providerId);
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

  private assertOpen(): void {
    if (this.closed) throw new DecisionError('Cancelled');
  }
}
