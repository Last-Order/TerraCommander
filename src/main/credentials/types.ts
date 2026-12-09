import { z } from 'zod';
import {
  type CredentialAttributes,
  type CredentialScope,
  type CredentialSecrets,
  type CredentialType,
  type CredentialTypeDescriptor,
  type ParsedCredentialImport,
} from '@shared/credentials';
import { CredentialProfileError } from './errors';

export interface CredentialTypeDefinition {
  readonly descriptor: CredentialTypeDescriptor;
  readonly validateAttributes: (input: unknown) => CredentialAttributes;
  readonly validateSecrets: (input: unknown) => CredentialSecrets;
  readonly parseImport?: (content: string) => ParsedCredentialImport;
}

const googleClientIdRegex = /^[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/;

const googleOAuthAttributesSchema = z.strictObject({
  clientId: z.string().trim().regex(googleClientIdRegex),
});

const googleOAuthSecretsSchema = z.strictObject({
  clientSecret: z.string().trim().min(1).max(4096).optional(),
});

const geminiApiKeyAttributesSchema = z.strictObject({});

const geminiApiKeySecretsSchema = z.strictObject({
  apiKey: z.string().trim().min(1).max(4096),
});

const googleDesktopJsonSchema = z.object({
  installed: z.object({
    client_id: z.string().trim().regex(googleClientIdRegex),
    client_secret: z.string().trim().min(1).max(4096).optional(),
    project_id: z.string().trim().min(1).max(128).optional(),
  }),
});

function parseGoogleDesktopJson(content: string): ParsedCredentialImport {
  if (content.length === 0 || content.length > 65_536) {
    throw new CredentialProfileError('InvalidCredentialImport');
  }
  let raw: unknown;
  try {
    raw = JSON.parse(content) as unknown;
  } catch (error) {
    throw new CredentialProfileError('InvalidCredentialImport', error);
  }
  const parsed = googleDesktopJsonSchema.safeParse(raw);
  if (!parsed.success) {
    throw new CredentialProfileError('InvalidCredentialImport');
  }
  const {
    client_id: clientId,
    client_secret: clientSecret,
    project_id: projectId,
  } = parsed.data.installed;
  return {
    ...(projectId ? { suggestedName: projectId } : {}),
    attributes: { clientId },
    ...(clientSecret ? { secrets: { clientSecret } } : {}),
  };
}

function parseWithSchema<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success) throw new CredentialProfileError('InvalidArgument');
  return result.data;
}

const definitions: Record<CredentialType, CredentialTypeDefinition> = {
  'google-oauth-client': {
    descriptor: {
      type: 'google-oauth-client',
      scope: 'storage',
      providers: ['google-drive'],
      supportsJsonImport: true,
      fields: [
        {
          key: 'clientId',
          kind: 'text',
          required: true,
          secret: false,
          immutableWhenInUse: true,
        },
        {
          key: 'clientSecret',
          kind: 'secret',
          required: false,
          secret: true,
        },
      ],
    },
    validateAttributes: (input) => parseWithSchema(googleOAuthAttributesSchema, input),
    validateSecrets: (input) => {
      const parsed = parseWithSchema(googleOAuthSecretsSchema, input);
      return parsed.clientSecret ? { clientSecret: parsed.clientSecret } : {};
    },
    parseImport: parseGoogleDesktopJson,
  },
  'google-ai-studio-api-key': {
    descriptor: {
      type: 'google-ai-studio-api-key',
      scope: 'ai',
      providers: [],
      fields: [
        {
          key: 'apiKey',
          kind: 'secret',
          required: true,
          secret: true,
        },
      ],
    },
    validateAttributes: (input) => parseWithSchema(geminiApiKeyAttributesSchema, input),
    validateSecrets: (input) => {
      const parsed = parseWithSchema(geminiApiKeySecretsSchema, input);
      return { apiKey: parsed.apiKey };
    },
  },
};

export function listCredentialTypeDescriptors(scope?: CredentialScope): CredentialTypeDescriptor[] {
  return Object.values(definitions)
    .filter((definition) => scope === undefined || definition.descriptor.scope === scope)
    .map((definition) => structuredClone(definition.descriptor));
}

export function getCredentialTypeDefinition(type: CredentialType): CredentialTypeDefinition {
  const definition = definitions[type];
  if (!definition) throw new CredentialProfileError('Unsupported');
  return definition;
}

export function getCredentialScope(type: CredentialType): CredentialScope {
  return getCredentialTypeDefinition(type).descriptor.scope;
}
