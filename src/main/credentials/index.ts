export {
  CredentialProfileRepository,
  type CredentialProfileRecord,
} from './credential-profile-repository';
export {
  CredentialProfileService,
  type ResolvedCredentialProfile,
} from './credential-profile-service';
export { CredentialProfileError, type CredentialServiceErrorCode } from './errors';
export {
  getCredentialScope,
  getCredentialTypeDefinition,
  listCredentialTypeDescriptors,
} from './types';
