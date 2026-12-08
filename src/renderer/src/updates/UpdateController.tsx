import { Button, Group, Stack, Text } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useTranslation } from 'react-i18next';
import { AppDialog, AppDialogContent } from '@renderer/components/AppDialog';
import { summarizeTasks, topLevelEntries } from '@shared/task-selectors';
import type { UpdateSnapshot } from '@shared/updates';
import { resultOf } from '../storage/storage-client';
import { UpdateClient } from './update-client';
import { UpdateContext } from './update-context';

const updateReadyNotificationId = 'app-update-ready-notice';

interface UpdateProviderProps {
  onOpenAbout: () => void;
  children: ReactNode;
}

export function UpdateProvider({ onOpenAbout, children }: UpdateProviderProps) {
  const { t } = useTranslation(['settings', 'common']);
  const [client] = useState(() => new UpdateClient());
  const [activeTasksConfirm, setActiveTasksConfirm] = useState<number | null>(null);
  const [restarting, setRestarting] = useState(false);
  const shownNoticeKeyRef = useRef<string | null>(null);

  const executeRestart = useCallback(async () => {
    setRestarting(true);
    notifications.hide(updateReadyNotificationId);
    try {
      await client.restartAndInstall();
    } finally {
      setRestarting(false);
      setActiveTasksConfirm(null);
    }
  }, [client]);

  const requestRestart = useCallback(() => {
    void (async () => {
      try {
        const taskSnapshot = await resultOf(window.desktop.tasks.getSnapshot());
        const { active } = summarizeTasks(topLevelEntries(taskSnapshot.tasks, taskSnapshot.groups));
        if (active > 0) {
          setActiveTasksConfirm(active);
          return;
        }
      } catch {
        // Proceed with restart when the task queue cannot be inspected.
      }
      await executeRestart();
    })();
  }, [executeRestart]);

  const handleOpenAbout = useEffectEvent(() => {
    onOpenAbout();
  });

  const handleSnapshotNotice = useEffectEvent((snapshot: UpdateSnapshot | null) => {
    if (!snapshot) return;
    if (snapshot.phase === 'restarting') {
      notifications.hide(updateReadyNotificationId);
      return;
    }

    const isReady = snapshot.phase === 'ready' && snapshot.downloadedVersion;
    const isManualAvailable =
      snapshot.phase === 'available' &&
      snapshot.capability === 'manual-download' &&
      snapshot.availableVersion;

    let target = undefined;
    if (isReady) target = snapshot.downloadedVersion;
    else if (isManualAvailable) target = snapshot.availableVersion;

    if (!target) return;
    if (snapshot.dismissedVersion === target.version) return;

    const noticeKey = `${isReady ? 'ready' : 'manual'}:${target.version}`;
    if (shownNoticeKeyRef.current === noticeKey) return;
    shownNoticeKeyRef.current = noticeKey;

    const version = target.version;
    const tag = target.tag;

    notifications.show({
      id: updateReadyNotificationId,
      autoClose: false,
      withCloseButton: true,
      title: isReady
        ? t('settings:updateReadyToastTitle', { version })
        : t('settings:updateAvailableToastTitle', { version }),
      onClose: () => {
        void client.dismissUpdateNotice(version);
      },
      message: (
        <Stack gap="xs" mt={4}>
          <Text size="xs" c="dimmed">
            {isReady ? t('settings:updateReadyToastBody') : t('settings:updateAvailableToastBody')}
          </Text>
          <Group gap="xs">
            {isReady ? (
              <Button
                size="compact-xs"
                onClick={() => {
                  notifications.hide(updateReadyNotificationId);
                  requestRestart();
                }}
              >
                {t('settings:updateRestartNow')}
              </Button>
            ) : (
              <Button
                size="compact-xs"
                onClick={() => {
                  notifications.hide(updateReadyNotificationId);
                  void client.openReleasePage(tag);
                }}
              >
                {t('settings:updateDownload')}
              </Button>
            )}
            <Button
              size="compact-xs"
              variant="subtle"
              onClick={() => {
                notifications.hide(updateReadyNotificationId);
                onOpenAbout();
              }}
            >
              {t('settings:updateWhatsNew')}
            </Button>
            <Button
              size="compact-xs"
              variant="subtle"
              color="gray"
              onClick={() => {
                notifications.hide(updateReadyNotificationId);
                void client.dismissUpdateNotice(version);
              }}
            >
              {t('settings:updateLater')}
            </Button>
          </Group>
        </Stack>
      ),
    });
  });

  useEffect(() => {
    const unsubscribeNotice = client.store.subscribe((state, previous) => {
      if (state.snapshot !== previous.snapshot) {
        handleSnapshotNotice(state.snapshot);
      }
    });
    const disconnect = client.connect(handleOpenAbout);
    handleSnapshotNotice(client.store.getState().snapshot);
    return () => {
      unsubscribeNotice();
      disconnect();
    };
  }, [client]);

  const value = useMemo(
    () => ({ client, requestRestart, openAbout: onOpenAbout }),
    [client, requestRestart, onOpenAbout],
  );

  return (
    <UpdateContext.Provider value={value}>
      {children}
      {activeTasksConfirm !== null && (
        <AppDialog
          opened
          variant="compact"
          onClose={() => {
            if (!restarting) setActiveTasksConfirm(null);
          }}
          title={t('settings:updateActiveTasksTitle')}
        >
          <AppDialogContent
            footer={
              <>
                <Button
                  variant="default"
                  disabled={restarting}
                  onClick={() => setActiveTasksConfirm(null)}
                >
                  {t('common:cancel')}
                </Button>
                <Button color="orange" loading={restarting} onClick={() => void executeRestart()}>
                  {t('settings:updateRestartAndInstall')}
                </Button>
              </>
            }
          >
            <Text size="sm">
              {t('settings:updateActiveTasksMessage', { count: activeTasksConfirm })}
            </Text>
          </AppDialogContent>
        </AppDialog>
      )}
    </UpdateContext.Provider>
  );
}
