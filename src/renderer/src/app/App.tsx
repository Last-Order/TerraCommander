import { MantineProvider } from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { Notifications } from '@mantine/notifications';
import { useCallback, useState } from 'react';
import { SWRConfig } from 'swr';
import type { LanguagePreference } from '@shared/language';
import { SettingsDialog, type SettingsTab } from '../settings/SettingsDialog';
import { StorageWorkspace } from '../storage/StorageWorkspace';
import { UpdateProvider } from '../updates/UpdateController';
import { colorSchemeManager, defaultColorScheme, theme } from './theme';

export function App({ languagePreference }: { languagePreference: LanguagePreference }) {
  const [settingsOpened, { open: openSettings, close: closeSettings }] = useDisclosure();
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('general');

  const openAbout = useCallback(() => {
    setSettingsTab('about');
    openSettings();
  }, [openSettings]);

  const openAiSettings = useCallback(() => {
    setSettingsTab('ai');
    openSettings();
  }, [openSettings]);

  return (
    <SWRConfig
      value={{
        revalidateOnFocus: false,
        revalidateOnReconnect: false,
        shouldRetryOnError: false,
      }}
    >
      <MantineProvider
        theme={theme}
        defaultColorScheme={defaultColorScheme}
        colorSchemeManager={colorSchemeManager}
      >
        <Notifications position="top-right" />
        <UpdateProvider onOpenAbout={openAbout}>
          <StorageWorkspace onOpenSettings={openSettings} onOpenAiSettings={openAiSettings} />
          <SettingsDialog
            opened={settingsOpened}
            onClose={closeSettings}
            activeTab={settingsTab}
            onTabChange={setSettingsTab}
            initialPreference={languagePreference}
          />
        </UpdateProvider>
      </MantineProvider>
    </SWRConfig>
  );
}
