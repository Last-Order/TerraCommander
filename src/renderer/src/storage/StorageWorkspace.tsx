import { Button, Text } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import useSWR, { useSWRConfig } from 'swr';
import { useStore } from 'zustand';
import { AppDialog, AppDialogContent } from '@renderer/components/AppDialog';
import type { Space } from '@shared/storage';
import type { StorageConnectionSummary } from '@shared/storage-browser';
import type { TaskMessage } from '@shared/tasks';
import { CREDENTIALS_LIST_KEY } from '../credentials/credential-labels';
import { TaskQueueDock } from '../tasks/TaskQueueDock';
import { StorageSetupModal, type SetupIntent } from './connections/StorageSetupModal';
import { StorageSidebar } from './connections/StorageSidebar';
import { DirectoryPane, EmptyDirectoryPane } from './directory/DirectoryPane';
import { DirectorySelectionStatus } from './directory/DirectorySelectionStatus';
import { DirectoryCache } from './directory/state/directory-cache';
import { DirectoryEffectsStore } from './directory/state/directory-effects';
import { errorKey, resultOf } from './storage-client';
import { formatStorageLabel } from './storage-labels';
import { StorageWorkspaceContext } from './storage-workspace-context';
import { DirectoryTabsContext } from './tabs/directory-tabs-context';
import { createDirectoryTabsStore } from './tabs/directory-tabs-store';
import { DirectoryTabBar } from './tabs/DirectoryTabBar';
import { useTabShortcuts } from './tabs/useTabShortcuts';
import { StorageTaskClient } from './tasks/storage-task-client';
import { presentStorageTask, presentStorageTaskGroup } from './tasks/storage-task-presenter';
import { StorageTaskQueueContext } from './tasks/storage-task-queue-context';
import classes from './StorageWorkspace.module.css';

const connectionsListKey = 'storage/connections';
const connectionsErrorNotification = 'storage-connections-error';

export function StorageWorkspace({
  onOpenSettings,
  onOpenAiSettings,
}: {
  onOpenSettings: () => void;
  onOpenAiSettings: () => void;
}) {
  const { t, i18n } = useTranslation(['errors', 'storage', 'common']);
  const { t: tStorage } = useTranslation('storage');
  const { mutate: mutateGlobal } = useSWRConfig();
  const hasConnections = useRef(false);
  const [directoryCache] = useState(() => new DirectoryCache());
  const [directoryEffects] = useState(() => new DirectoryEffectsStore());

  const refresh = useCallback(() => {
    void mutateGlobal(connectionsListKey);
  }, [mutateGlobal]);

  const [tabsStore] = useState(() =>
    createDirectoryTabsStore({
      cache: directoryCache,
      directoryEffects,
      i18n,
      onAuthRequired: refresh,
    }),
  );
  useEffect(() => tabsStore.connect(), [tabsStore]);
  useTabShortcuts(tabsStore);

  const { data, isLoading, isValidating, error, mutate } = useSWR(
    connectionsListKey,
    () => resultOf(window.desktop.storage.listConnections()),
    {
      onSuccess: (nextConnections) => {
        tabsStore.getState().reconcileConnections(nextConnections);
      },
      onError: (failure) => {
        if (hasConnections.current) {
          notifications.show({
            id: connectionsErrorNotification,
            color: 'red',
            message: t(errorKey(failure)),
          });
        }
      },
    },
  );
  const connections = data ?? [];
  useEffect(() => {
    hasConnections.current = connections.length > 0;
  }, [connections.length]);
  const [dialog, setDialog] = useState<SetupIntent | null>(null);
  const [removingConnection, setRemovingConnection] = useState<StorageConnectionSummary | null>(
    null,
  );
  const [removingBusy, setRemovingBusy] = useState(false);

  const reauthorize = useCallback(
    (connectionId: string) => {
      const connection = data?.find(({ id }) => id === connectionId);
      if (connection) setDialog({ kind: 'reauthorize', connection });
    },
    [data],
  );
  const workspace = useMemo(
    () => ({
      directoryCache,
      directoryEffects,
      onAuthRequired: refresh,
      reauthorize,
      openAiSettings: onOpenAiSettings,
    }),
    [directoryCache, directoryEffects, refresh, reauthorize, onOpenAiSettings],
  );

  const activeTab = useStore(tabsStore, (state) =>
    state.activeTabId !== null
      ? (state.tabs.find((tab) => tab.id === state.activeTabId) ?? null)
      : null,
  );
  const activeListingStore = useStore(tabsStore, (state) => state.activeListingStore);

  const [queue] = useState(
    () => new StorageTaskClient({ directoryCache, directoryEffects, onAuthRequired: refresh }),
  );
  useEffect(() => queue.connect(), [queue]);

  const translateTaskMessage = useCallback(
    (message: TaskMessage) => {
      const value: unknown = i18n.t(
        message.key as never,
        (message.values ? { ...message.values } : undefined) as never,
      );
      return typeof value === 'string' ? value : '';
    },
    [i18n],
  );

  const confirmRemoveConnection = useCallback(async () => {
    if (!removingConnection) return;
    setRemovingBusy(true);
    try {
      const target = removingConnection;
      await resultOf(window.desktop.storage.removeConnection(target.id));
      tabsStore.getState().closeConnectionTabs(target.id);
      directoryCache.invalidateConnection(target.id);
      setRemovingConnection(null);
      void mutate();
      void mutateGlobal(CREDENTIALS_LIST_KEY);
      notifications.show({
        color: 'teal',
        message: t('storage:removeConnectionSuccess', {
          name: formatStorageLabel(target.name, tStorage),
        }),
      });
    } catch (failure) {
      notifications.show({
        id: connectionsErrorNotification,
        color: 'red',
        message: t(errorKey(failure)),
      });
    } finally {
      setRemovingBusy(false);
    }
  }, [removingConnection, directoryCache, tabsStore, mutate, mutateGlobal, t, tStorage]);

  const handleOpenSpace = useCallback(
    (space: Space) => {
      tabsStore.getState().openSpace(space);
    },
    [tabsStore],
  );

  const handleOpenSpaceInNewTab = useCallback(
    (space: Space, activate: boolean) => {
      tabsStore.getState().openSpace(space, { inNewTab: true, activate });
    },
    [tabsStore],
  );

  const activeLocation = activeTab?.location ?? null;

  return (
    <StorageWorkspaceContext.Provider value={workspace}>
      <DirectoryTabsContext.Provider value={tabsStore}>
        <StorageTaskQueueContext.Provider value={queue}>
          <div className={classes.workspace}>
            <StorageSidebar
              connections={connections}
              activeSpace={activeLocation?.space ?? null}
              loading={isLoading}
              error={!isValidating && error && connections.length === 0 ? t(errorKey(error)) : null}
              onOpenSettings={onOpenSettings}
              onRetry={refresh}
              onAdd={() => setDialog({ kind: 'add' })}
              onManage={(connection) => setDialog({ kind: 'manage', connection })}
              onReauthorize={(connection) => setDialog({ kind: 'reauthorize', connection })}
              onRemove={(connection) => setRemovingConnection(connection)}
              onOpen={handleOpenSpace}
              onOpenInNewTab={handleOpenSpaceInNewTab}
            />
            <TaskQueueDock
              queue={queue}
              presentTask={presentStorageTask}
              presentGroup={presentStorageTaskGroup}
              translateMessage={translateTaskMessage}
              status={<DirectorySelectionStatus />}
            >
              <DirectoryTabBar connections={connections} />
              {activeTab && activeLocation && activeListingStore ? (
                <DirectoryPane
                  tabId={activeTab.id}
                  navigationRevision={activeTab.navigationRevision}
                  location={activeLocation}
                  provider={
                    connections.find(
                      (connection) => connection.id === activeLocation.space.connectionId,
                    )?.provider ?? 'local'
                  }
                  listingStore={activeListingStore}
                />
              ) : (
                <EmptyDirectoryPane tabId={activeTab?.id} />
              )}
            </TaskQueueDock>
            {dialog && (
              <StorageSetupModal
                intent={dialog}
                onClose={() => setDialog(null)}
                onChanged={refresh}
                onAuthorized={(id) => {
                  refresh();
                  directoryCache.invalidateConnection(id);
                }}
              />
            )}
            {removingConnection && (
              <AppDialog
                opened
                variant="compact"
                onClose={() => {
                  if (!removingBusy) setRemovingConnection(null);
                }}
                title={t('storage:removeConnectionTitle')}
              >
                <AppDialogContent
                  footer={
                    <>
                      <Button
                        variant="default"
                        disabled={removingBusy}
                        onClick={() => setRemovingConnection(null)}
                      >
                        {t('common:cancel')}
                      </Button>
                      <Button
                        color="red"
                        loading={removingBusy}
                        onClick={() => void confirmRemoveConnection()}
                      >
                        {t('storage:removeConnection')}
                      </Button>
                    </>
                  }
                >
                  <Text size="sm">
                    {t('storage:removeConnectionConfirmation', {
                      name: formatStorageLabel(removingConnection.name, tStorage),
                    })}
                  </Text>
                </AppDialogContent>
              </AppDialog>
            )}
          </div>
        </StorageTaskQueueContext.Provider>
      </DirectoryTabsContext.Provider>
    </StorageWorkspaceContext.Provider>
  );
}
