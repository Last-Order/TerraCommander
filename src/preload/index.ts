import { contextBridge, ipcRenderer, webUtils } from 'electron';
import { channels, type DesktopApi } from '@shared/contracts';

const api: DesktopApi = {
  settings: {
    get: (key) => ipcRenderer.invoke(channels.getSetting, key),
    set: (key, value) => ipcRenderer.invoke(channels.setSetting, key, value),
  },
  downloads: {
    chooseDirectory: (path) => ipcRenderer.invoke(channels.chooseDownloadDirectory, path),
  },
  getAppInfo: () => ipcRenderer.invoke(channels.getAppInfo),
  openExternalLink: (link) => ipcRenderer.invoke(channels.openExternalLink, link),
  onWorkspaceCommand: (listener) => {
    const handler = (_event: Electron.IpcRendererEvent, command: Parameters<typeof listener>[0]) =>
      listener(command);
    ipcRenderer.on(channels.workspaceCommand, handler);
    return () => {
      ipcRenderer.removeListener(channels.workspaceCommand, handler);
    };
  },
  language: {
    get: () => ipcRenderer.invoke(channels.getLanguage),
    set: (preference) => ipcRenderer.invoke(channels.setLanguage, preference),
  },
  credentials: {
    list: () => ipcRenderer.invoke(channels.listCredentials),
    listTypes: () => ipcRenderer.invoke(channels.listCredentialTypes),
    create: (request) => ipcRenderer.invoke(channels.createCredential, request),
    update: (request) => ipcRenderer.invoke(channels.updateCredential, request),
    remove: (id) => ipcRenderer.invoke(channels.removeCredential, id),
    parseImport: (type, content) =>
      ipcRenderer.invoke(channels.parseCredentialImport, type, content),
  },
  decisions: {
    getCatalog: () => ipcRenderer.invoke(channels.getDecisionCatalog),
    getProfiles: () => ipcRenderer.invoke(channels.getDecisionProfiles),
    createProfile: (request) => ipcRenderer.invoke(channels.createDecisionProfile, request),
    updateProfile: (request) => ipcRenderer.invoke(channels.updateDecisionProfile, request),
    removeProfile: (id) => ipcRenderer.invoke(channels.removeDecisionProfile, id),
    setActiveProfile: (id) => ipcRenderer.invoke(channels.setActiveDecisionProfile, id),
    testProfile: (id) => ipcRenderer.invoke(channels.testDecisionProfile, id),
    testConnection: (request) => ipcRenderer.invoke(channels.testDecisionConnection, request),
    selectEntries: (request) => ipcRenderer.invoke(channels.selectDirectoryEntries, request),
    cancelSelection: (requestId) =>
      ipcRenderer.invoke(channels.cancelDirectorySelection, requestId),
  },
  storage: {
    listConnections: () => ipcRenderer.invoke(channels.listConnections),
    listSpaces: (id, refresh) => ipcRenderer.invoke(channels.listSpaces, id, refresh),
    saveSpaces: (id, spaces) => ipcRenderer.invoke(channels.saveSpaces, id, spaces),
    getProviderSetupInfo: (provider) => ipcRenderer.invoke(channels.getProviderSetupInfo, provider),
    addConnection: (provider, setup) => ipcRenderer.invoke(channels.addConnection, provider, setup),
    removeConnection: (id) => ipcRenderer.invoke(channels.removeConnection, id),
    reauthorize: (id) => ipcRenderer.invoke(channels.reauthorize, id),
    cancelAuthorization: () => ipcRenderer.invoke(channels.cancelAuthorization),
    listDirectory: (parent, cursor) => ipcRenderer.invoke(channels.listDirectory, parent, cursor),
    measureDirectorySize: (id, folders) =>
      ipcRenderer.invoke(channels.measureDirectorySize, id, folders),
    cancelDirectoryMeasurement: (id) => ipcRenderer.invoke(channels.cancelDirectoryMeasurement, id),
  },
  tasks: {
    getSnapshot: () => ipcRenderer.invoke(channels.getTaskSnapshot),
    enqueueCreateDirectory: (request) =>
      ipcRenderer.invoke(channels.enqueueCreateDirectoryTask, request),
    enqueueRename: (request) => ipcRenderer.invoke(channels.enqueueRenameTask, request),
    enqueueDelete: (request) => ipcRenderer.invoke(channels.enqueueDeleteTask, request),
    getPathForFile: (file) => webUtils.getPathForFile(file),
    transferFromLocalDialog: (request) =>
      ipcRenderer.invoke(channels.transferFromLocalDialogTask, request),
    transferFromLocalPaths: (request) =>
      ipcRenderer.invoke(channels.transferFromLocalPathsTask, request),
    transferToLocalDirectory: (request) =>
      ipcRenderer.invoke(channels.transferToLocalDirectoryTask, request),
    confirmTransfer: (confirmationId) =>
      ipcRenderer.invoke(channels.confirmTransferTask, confirmationId),
    cancelTransferConfirmation: (confirmationId) =>
      ipcRenderer.invoke(channels.cancelTransferConfirmation, confirmationId),
    pasteEntries: (request) => ipcRenderer.invoke(channels.pasteEntriesTask, request),
    pause: (taskId) => ipcRenderer.invoke(channels.pauseTask, taskId),
    resume: (taskId) => ipcRenderer.invoke(channels.resumeTask, taskId),
    cancel: (taskId) => ipcRenderer.invoke(channels.cancelTask, taskId),
    retry: (taskId) => ipcRenderer.invoke(channels.retryTask, taskId),
    clearFinished: () => ipcRenderer.invoke(channels.clearFinishedTasks),
    onEvent: (listener) => {
      const handler = (_event: Electron.IpcRendererEvent, event: Parameters<typeof listener>[0]) =>
        listener(event);
      ipcRenderer.on(channels.taskEvent, handler);
      return () => {
        ipcRenderer.removeListener(channels.taskEvent, handler);
      };
    },
  },
  updates: {
    getSnapshot: () => ipcRenderer.invoke(channels.getUpdateSnapshot),
    getReleaseHistory: () => ipcRenderer.invoke(channels.getReleaseHistory),
    checkForUpdates: () => ipcRenderer.invoke(channels.checkForUpdates),
    downloadUpdate: () => ipcRenderer.invoke(channels.downloadUpdate),
    restartAndInstall: () => ipcRenderer.invoke(channels.restartAndInstallUpdate),
    dismissUpdateNotice: (version) => ipcRenderer.invoke(channels.dismissUpdateNotice, version),
    openReleasePage: (tag) =>
      tag === undefined
        ? ipcRenderer.invoke(channels.openReleasePage)
        : ipcRenderer.invoke(channels.openReleasePage, tag),
    onEvent: (listener) => {
      const handler = (_event: Electron.IpcRendererEvent, event: Parameters<typeof listener>[0]) =>
        listener(event);
      ipcRenderer.on(channels.updateEvent, handler);
      return () => {
        ipcRenderer.removeListener(channels.updateEvent, handler);
      };
    },
  },
};

contextBridge.exposeInMainWorld('desktop', api);
