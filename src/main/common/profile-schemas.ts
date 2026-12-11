import { z } from 'zod';

export const profileNameSchema = z.string().trim().min(1).max(120);
export const profileAttributeValueSchema = z.union([
  z.string().max(4096),
  z.number().finite(),
  z.boolean(),
]);
export const profileAttributesSchema = z.record(
  z.string().min(1).max(128),
  profileAttributeValueSchema,
);
export const profileSecretsInputSchema = z.record(
  z.string().min(1).max(128),
  z.string().max(65_536),
);
export const profileStoredSecretsSchema = z.record(
  z.string().min(1).max(128),
  z.string().min(1).max(65_536),
);
export const profileSecretHintsSchema = z.record(
  z.string().min(1).max(128),
  z.string().min(1).max(32),
);
