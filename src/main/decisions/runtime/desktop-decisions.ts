import { app } from 'electron';
import log from 'electron-log/main';
import type { CredentialProfileService } from '@main/credentials';
import type { DecisionPreferences } from '@main/services/decisions/decision-preferences';
import { DecisionService } from '@main/services/decisions/decision-service';
import { DecisionProviderRegistry } from '../core/registry';
import { DecisionProfileRepository } from '../persistence/profile-repository';
import {
  googleAiStudioDescriptor,
  validateGoogleAiStudioAttributes,
} from '../providers/google-ai-studio/descriptor';

/** Registers SDK-free provider descriptors; provider SDK modules load only on first use. */
export function createDesktopDecisionService(
  credentialProfiles: CredentialProfileService,
  preferences: DecisionPreferences,
): DecisionService {
  const userData = app.getPath('userData');
  const repository = new DecisionProfileRepository(userData);
  const registry = new DecisionProviderRegistry({
    logger: { event: (name, fields) => log.info(name, fields) },
  });

  registry.register({
    descriptor: googleAiStudioDescriptor,
    validateAttributes: validateGoogleAiStudioAttributes,
    create: async (services, signal) => {
      const { GoogleAiStudioProvider } = await import('../providers/google-ai-studio/provider');
      signal.throwIfAborted();
      return new GoogleAiStudioProvider(services);
    },
  });

  return new DecisionService({ repository, registry, credentialProfiles, preferences });
}
