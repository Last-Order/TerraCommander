import { z } from 'zod';
import {
  type CredentialAttributes,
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
};

export function listCredentialTypeDescriptors(): CredentialTypeDescriptor[] {
  return Object.values(definitions).map((definition) => structuredClone(definition.descriptor));
}

export function getCredentialTypeDefinition(type: CredentialType): CredentialTypeDefinition {
  const definition = definitions[type];
  if (!definition) throw new CredentialProfileError('Unsupported');
  return definition;
}
