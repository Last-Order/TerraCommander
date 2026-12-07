interface ImportMetaEnv {
  readonly VITE_GOOGLE_DRIVE_CLIENT_ID?: string;
  readonly VITE_GOOGLE_DRIVE_CLIENT_SECRET?: string;
}

declare const __MAC_UPDATE_SIGNED__: boolean;

declare module 'virtual:release-history' {
  import type { ReleaseHistory } from '@shared/updates';
  const history: ReleaseHistory;
  export default history;
}
