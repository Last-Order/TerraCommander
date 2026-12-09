import type { AppInfo, ExternalLink } from './app-info';
import type { CredentialsApi } from './credentials';
import type { DecisionsApi } from './decisions';
import type { DownloadsApi } from './downloads';
import type { LanguagePreference, LanguageSettings } from './language';
import type { SettingsApi } from './settings';
import type { BrowserResult, StorageBrowserApi } from './storage-browser';
import type { TasksApi } from './tasks';
import type { UpdatesApi } from './updates';

export const channels = {
  getAppInfo: 'app:get-info',
  openExternalLink: 'app:open-external-link',
  getLanguage: 'app:get-language',
  setLanguage: 'app:set-language',
  listCredentials: 'credentials:list',
  listCredentialTypes: 'credentials:list-types',
  createCredential: 'credentials:create',
  updateCredential: 'credentials:update',
  removeCredential: 'credentials:remove',
  parseCredentialImport: 'credentials:parse-import',
  getDecisionCatalog: 'decisions:get-catalog',
  getDecisionProfiles: 'decisions:get-profiles',
  createDecisionProfile: 'decisions:create-profile',
  updateDecisionProfile: 'decisions:update-profile',
  removeDecisionProfile: 'decisions:remove-profile',
  setActiveDecisionProfile: 'decisions:set-active-profile',
  testDecisionProfile: 'decisions:test-profile',
  testDecisionConnection: 'decisions:test-connection',
  selectDirectoryEntries: 'decisions:select-entries',
  cancelDirectorySelection: 'decisions:cancel-selection',
  listConnections: 'storage:list-connections',
  listSpaces: 'storage:list-spaces',
  saveSpaces: 'storage:save-spaces',
  getProviderSetupInfo: 'storage:get-provider-setup-info',
  addConnection: 'storage:add-connection',
  removeConnection: 'storage:remove-connection',
  reauthorize: 'storage:reauthorize',
  cancelAuthorization: 'storage:cancel-authorization',
  listDirectory: 'storage:list-directory',
  measureDirectorySize: 'storage:measure-directory-size',
  cancelDirectoryMeasurement: 'storage:cancel-directory-measurement',
  getSetting: 'settings:get',
  setSetting: 'settings:set',
  chooseDownloadDirectory: 'downloads:choose-directory',
  getTaskSnapshot: 'tasks:snapshot',
  enqueueCreateDirectoryTask: 'tasks:enqueue-create-directory',
  enqueueRenameTask: 'tasks:enqueue-rename',
  enqueueDeleteTask: 'tasks:enqueue-delete',
  pasteEntriesTask: 'tasks:paste-entries',
  transferFromLocalDialogTask: 'tasks:transfer-from-local-dialog',
  transferFromLocalPathsTask: 'tasks:transfer-from-local-paths',
  transferToLocalDirectoryTask: 'tasks:transfer-to-local-directory',
  confirmTransferTask: 'tasks:confirm-transfer',
  cancelTransferConfirmation: 'tasks:cancel-transfer-confirmation',
  pauseTask: 'tasks:pause',
  resumeTask: 'tasks:resume',
  cancelTask: 'tasks:cancel',
  retryTask: 'tasks:retry',
  clearFinishedTasks: 'tasks:clear-finished',
  taskEvent: 'tasks:event',
  getUpdateSnapshot: 'updates:get-snapshot',
  getReleaseHistory: 'updates:get-release-history',
  checkForUpdates: 'updates:check',
  downloadUpdate: 'updates:download',
  restartAndInstallUpdate: 'updates:restart-and-install',
  dismissUpdateNotice: 'updates:dismiss-notice',
  openReleasePage: 'updates:open-release-page',
  updateEvent: 'updates:event',
  workspaceCommand: 'app:workspace-command',
} as const;

export type WorkspaceCommand = 'new-tab' | 'close-tab';

export { externalLinks, type AppInfo, type ExternalLink } from './app-info';

export interface DesktopApi {
  getAppInfo: () => Promise<BrowserResult<AppInfo>>;
  openExternalLink: (link: ExternalLink) => Promise<BrowserResult<void>>;
  onWorkspaceCommand: (listener: (command: WorkspaceCommand) => void) => () => void;
  language: {
    get(): Promise<BrowserResult<LanguageSettings>>;
    set(preference: LanguagePreference): Promise<BrowserResult<LanguageSettings>>;
  };
  storage: StorageBrowserApi;
  credentials: CredentialsApi;
  decisions: DecisionsApi;
  settings: SettingsApi;
  downloads: DownloadsApi;
  tasks: TasksApi;
  updates: UpdatesApi;
}
