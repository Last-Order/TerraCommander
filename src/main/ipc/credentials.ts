import { z } from 'zod';
import { channels } from '@shared/contracts';
import { credentialTypes } from '@shared/credentials';
import { CredentialProfileError, getCredentialScope } from '../credentials';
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

function assertStorageCredentialType(type: (typeof credentialTypes)[number]): void {
  if (getCredentialScope(type) !== 'storage') {
    throw new CredentialProfileError('InvalidArgument');
  }
}

export function registerCredentialsIpc(ipc: TrustedIpc, services: ApplicationServices): void {
  // Ensures storage-account usage resolvers are attached before inspecting or removing storage credentials.
  async function getStorageCredentials() {
    const { credentialProfiles } = await services.accounts.get();
    return credentialProfiles;
  }

  ipc.handle(channels.listCredentialTypes, noArguments, async () => {
    const credentialProfiles = await services.credentials.get();
    return credentialProfiles.listTypes('storage');
  });

  ipc.handle(channels.listCredentials, noArguments, async () => {
    const credentialProfiles = await getStorageCredentials();
    return credentialProfiles.list('storage');
  });

  ipc.handle(channels.createCredential, z.tuple([createCredentialSchema]), async (_w, request) => {
    assertStorageCredentialType(request.type);
    const credentialProfiles = await getStorageCredentials();
    return credentialProfiles.create(request);
  });

  ipc.handle(channels.updateCredential, z.tuple([updateCredentialSchema]), async (_w, request) => {
    const credentialProfiles = await getStorageCredentials();
    if (credentialProfiles.scopeOf(request.id) !== 'storage') {
      throw new CredentialProfileError('NotFound');
    }
    return credentialProfiles.update(request);
  });

  ipc.handle(channels.removeCredential, z.tuple([z.uuid()]), async (_w, id) => {
    const credentialProfiles = await getStorageCredentials();
    if (credentialProfiles.scopeOf(id) !== 'storage') {
      throw new CredentialProfileError('NotFound');
    }
    await credentialProfiles.remove(id);
  });

  ipc.handle(
    channels.parseCredentialImport,
    z.tuple([credentialTypeSchema, z.string().min(1).max(65_536)]),
    async (_w, type, content) => {
      assertStorageCredentialType(type);
      const credentialProfiles = await services.credentials.get();
      return credentialProfiles.parseImport(type, content);
    },
  );
}
