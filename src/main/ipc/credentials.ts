import { z } from 'zod';
import { channels } from '@shared/contracts';
import { credentialTypes } from '@shared/credentials';
import type { ApplicationServices } from '../services/application-services';
import type { TrustedIpc } from './helpers';

const noArguments = z.tuple([]);
const credentialTypeSchema = z.enum(credentialTypes);
const attributeValueSchema = z.union([z.string().max(4096), z.number().finite(), z.boolean()]);
const attributesSchema = z.record(z.string().min(1).max(128), attributeValueSchema);
const secretsSchema = z.record(z.string().min(1).max(128), z.string().max(65_536));

const createCredentialSchema = z.strictObject({
  name: z.string().min(1).max(120),
  type: credentialTypeSchema,
  attributes: attributesSchema,
  secrets: secretsSchema.optional(),
});

const updateCredentialSchema = z.strictObject({
  id: z.uuid(),
  name: z.string().min(1).max(120).optional(),
  attributes: attributesSchema.optional(),
  secrets: secretsSchema.optional(),
});

export function registerCredentialsIpc(ipc: TrustedIpc, services: ApplicationServices): void {
  ipc.handle(channels.listCredentialTypes, noArguments, async () => {
    const { credentialProfiles } = await services.accounts.get();
    return credentialProfiles.listTypes();
  });

  ipc.handle(channels.listCredentials, noArguments, async () => {
    const { credentialProfiles } = await services.accounts.get();
    return credentialProfiles.list();
  });

  ipc.handle(channels.createCredential, z.tuple([createCredentialSchema]), async (_w, request) => {
    const { credentialProfiles } = await services.accounts.get();
    return credentialProfiles.create(request);
  });

  ipc.handle(channels.updateCredential, z.tuple([updateCredentialSchema]), async (_w, request) => {
    const { credentialProfiles } = await services.accounts.get();
    return credentialProfiles.update(request);
  });

  ipc.handle(channels.removeCredential, z.tuple([z.uuid()]), async (_w, id) => {
    const { credentialProfiles } = await services.accounts.get();
    await credentialProfiles.remove(id);
  });

  ipc.handle(
    channels.parseCredentialImport,
    z.tuple([credentialTypeSchema, z.string().min(1).max(65_536)]),
    async (_w, type, content) => {
      const { credentialProfiles } = await services.accounts.get();
      return credentialProfiles.parseImport(type, content);
    },
  );
}
