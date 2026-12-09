import type { BrowserWindow } from 'electron';
import { z } from 'zod';
import { channels } from '@shared/contracts';
import { decisionModels, decisionProviders } from '@shared/decisions';
import { MAX_SELECTION_ENTRIES } from '../decisions';
import { isTrustedRenderer } from '../security';
import type { ApplicationServices } from '../services/application-services';
import type { DecisionService } from '../services/decisions/decision-service';
import type { TrustedIpc } from './helpers';

const noArguments = z.tuple([]);
const profileIdSchema = z.uuid();
const modelSchema = z.enum(decisionModels);
const providerSchema = z.enum(decisionProviders);
const profileNameSchema = z.string().trim().min(1).max(120);
const attributeValueSchema = z.union([z.string().max(4096), z.number().finite(), z.boolean()]);
const attributesSchema = z.record(z.string().min(1).max(128), attributeValueSchema);
const secretsSchema = z.record(z.string().min(1).max(128), z.string().max(65_536));

const createProfileRequestSchema = z.strictObject({
  name: profileNameSchema,
  model: modelSchema,
  provider: providerSchema,
  attributes: attributesSchema.optional(),
  secrets: secretsSchema.optional(),
  activate: z.boolean().optional(),
});

const updateProfileRequestSchema = z.strictObject({
  id: profileIdSchema,
  name: profileNameSchema.optional(),
  attributes: attributesSchema.optional(),
  secrets: secretsSchema.optional(),
});

const testConnectionRequestSchema = z.strictObject({
  model: modelSchema,
  provider: providerSchema,
  attributes: attributesSchema.optional(),
  secrets: secretsSchema.optional(),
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

export function registerDecisionIpc(
  ipc: TrustedIpc,
  entryUrl: string,
  services: ApplicationServices,
): void {
  const observedServices = new WeakMap<DecisionService, Set<number>>();

  async function getDecisionService(window: BrowserWindow): Promise<DecisionService> {
    const service = await services.decisions.get();
    if (
      window.webContents.isDestroyed() ||
      !isTrustedRenderer(window.webContents.mainFrame.url, entryUrl)
    ) {
      throw new Error('Renderer session closed');
    }
    let owners = observedServices.get(service);
    if (!owners) {
      owners = new Set();
      observedServices.set(service, owners);
    }
    const owner = window.webContents.id;
    if (!owners.has(owner)) {
      owners.add(owner);
      ipc.observeRendererSession(window, (id) => service.cancelOwnerOperations(id));
    }
    return service;
  }

  ipc.handle(channels.getDecisionCatalog, noArguments, async (window) =>
    (await getDecisionService(window)).getCatalog(),
  );
  ipc.handle(channels.getDecisionProfiles, noArguments, async (window) =>
    (await getDecisionService(window)).getProfiles(),
  );
  ipc.handle(
    channels.createDecisionProfile,
    z.tuple([createProfileRequestSchema]),
    async (window, request) => (await getDecisionService(window)).createProfile(request),
  );
  ipc.handle(
    channels.updateDecisionProfile,
    z.tuple([updateProfileRequestSchema]),
    async (window, request) => (await getDecisionService(window)).updateProfile(request),
  );
  ipc.handle(channels.removeDecisionProfile, z.tuple([profileIdSchema]), async (window, id) =>
    (await getDecisionService(window)).removeProfile(id),
  );
  ipc.handle(
    channels.setActiveDecisionProfile,
    z.tuple([profileIdSchema.nullable()]),
    async (window, id) => (await getDecisionService(window)).setActiveProfile(id),
  );
  ipc.handle(channels.testDecisionProfile, z.tuple([profileIdSchema]), async (window, id) =>
    (await getDecisionService(window)).testProfile(id, window.webContents.id),
  );
  ipc.handle(
    channels.testDecisionConnection,
    z.tuple([testConnectionRequestSchema]),
    async (window, request) =>
      (await getDecisionService(window)).testConnection(request, window.webContents.id),
  );
  ipc.handle(
    channels.selectDirectoryEntries,
    z.tuple([selectEntriesRequestSchema]),
    async (window, request) =>
      (await getDecisionService(window)).selectEntries(request, window.webContents.id),
  );
  ipc.handle(channels.cancelDirectorySelection, z.tuple([z.uuid()]), async (window, requestId) => {
    (await getDecisionService(window)).cancelSelection(requestId);
  });
}
