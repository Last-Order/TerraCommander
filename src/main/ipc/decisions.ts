import type { BrowserWindow } from 'electron';
import { z } from 'zod';
import {
  profileAttributesSchema,
  profileNameSchema,
  profileSecretsInputSchema,
} from '@main/common/profile-schemas';
import { channels } from '@shared/contracts';
import { decisionModels, decisionProviders } from '@shared/decisions';
import { MAX_SELECTION_ENTRIES } from '../decisions';
import type { ApplicationServices } from '../services/application-services';
import type { DecisionService } from '../services/decisions/decision-service';
import type { TrustedIpc } from './helpers';

const noArguments = z.tuple([]);
const profileIdSchema = z.uuid();
const modelSchema = z.enum(decisionModels);
const providerSchema = z.enum(decisionProviders);

const createProfileRequestSchema = z.strictObject({
  name: profileNameSchema,
  model: modelSchema,
  provider: providerSchema,
  attributes: profileAttributesSchema.optional(),
  secrets: profileSecretsInputSchema.optional(),
  activate: z.boolean().optional(),
});

const updateProfileRequestSchema = z.strictObject({
  id: profileIdSchema,
  name: profileNameSchema.optional(),
  attributes: profileAttributesSchema.optional(),
  secrets: profileSecretsInputSchema.optional(),
});

const testConnectionRequestSchema = z.strictObject({
  model: modelSchema,
  provider: providerSchema,
  attributes: profileAttributesSchema.optional(),
  secrets: profileSecretsInputSchema.optional(),
  profileId: profileIdSchema.optional(),
});

const selectionEntrySchema = z.strictObject({
  locator: z.string().min(1).max(32_768),
  name: z.string().min(1).max(1024),
  kind: z.enum(['file', 'directory', 'link', 'other']),
  size: z.number().nonnegative().finite().optional(),
  modifiedAt: z.string().min(1).max(128).optional(),
  mediaType: z.string().min(1).max(256).optional(),
});

const selectEntriesRequestSchema = z.strictObject({
  requestId: z.uuid(),
  query: z.string().trim().min(1).max(2000),
  directoryLabel: z.string().max(1024),
  entries: z.array(selectionEntrySchema).max(MAX_SELECTION_ENTRIES),
  currentTimeIso: z.string().min(1).max(64).optional(),
  timeZone: z.string().min(1).max(128).optional(),
});

export function registerDecisionIpc(ipc: TrustedIpc, services: ApplicationServices): void {
  const getDecisionService = ipc.bindService(
    () => services.decisions.get(),
    (service, window) => {
      ipc.observeRendererSession(window, (id) => service.cancelOwnerOperations(id));
    },
  );

  function handleDecision<A extends unknown[], T>(
    channel: string,
    schema: z.ZodType<A>,
    run: (service: DecisionService, window: BrowserWindow, ...args: A) => T | Promise<T>,
  ): void {
    ipc.handle(channel, schema, async (window, ...args) =>
      run(await getDecisionService(window), window, ...args),
    );
  }

  handleDecision(channels.getDecisionCatalog, noArguments, (service) => service.getCatalog());
  handleDecision(channels.getDecisionProfiles, noArguments, (service) => service.getProfiles());
  handleDecision(
    channels.createDecisionProfile,
    z.tuple([createProfileRequestSchema]),
    (service, _window, request) => service.createProfile(request),
  );
  handleDecision(
    channels.updateDecisionProfile,
    z.tuple([updateProfileRequestSchema]),
    (service, _window, request) => service.updateProfile(request),
  );
  handleDecision(
    channels.removeDecisionProfile,
    z.tuple([profileIdSchema]),
    (service, _window, id) => service.removeProfile(id),
  );
  handleDecision(
    channels.setActiveDecisionProfile,
    z.tuple([profileIdSchema.nullable()]),
    (service, _window, id) => service.setActiveProfile(id),
  );
  handleDecision(channels.testDecisionProfile, z.tuple([profileIdSchema]), (service, window, id) =>
    service.testProfile(id, window.webContents.id),
  );
  handleDecision(
    channels.testDecisionConnection,
    z.tuple([testConnectionRequestSchema]),
    (service, window, request) => service.testConnection(request, window.webContents.id),
  );
  handleDecision(
    channels.selectDirectoryEntries,
    z.tuple([selectEntriesRequestSchema]),
    (service, window, request) => service.selectEntries(request, window.webContents.id),
  );
  handleDecision(
    channels.cancelDirectorySelection,
    z.tuple([z.uuid()]),
    (service, _window, requestId) => {
      service.cancelSelection(requestId);
    },
  );
}
