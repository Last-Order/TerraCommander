import {
  NativeSelect,
  Stack,
  Tabs,
  isMantineColorScheme,
  useMantineColorScheme,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { ArrowDownUp, Info, KeyRound, SlidersHorizontal, Sparkles } from 'lucide-react';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AppDialog } from '@renderer/components/AppDialog';
import { languagePreferences, type LanguagePreference } from '@shared/language';
import { hasPendingUpdate } from '@shared/updates';
import { CredentialManagerSection } from '../credentials/CredentialManagerSection';
import { DecisionBehaviorSection } from '../decisions/DecisionBehaviorSection';
import { DecisionSettingsSection } from '../decisions/DecisionSettingsSection';
import { resultOf } from '../storage/storage-client';
import { useUpdateSnapshot } from '../updates/update-context';
import { AboutSection } from './AboutSection';
import { DownloadSettingsSection } from './DownloadSettingsSection';
import { TransferConcurrencySection } from './TransferConcurrencySection';
import classes from './SettingsDialog.module.css';

const languageErrorNotification = 'settings-language-error';

export type SettingsTab = 'general' | 'transfers' | 'credentials' | 'ai' | 'about';

interface SettingsDialogProps {
  opened: boolean;
  onClose: () => void;
  activeTab: SettingsTab;
  onTabChange: (tab: SettingsTab) => void;
  initialPreference: LanguagePreference;
}

export function SettingsDialog({
  opened,
  onClose,
  activeTab,
  onTabChange,
  initialPreference,
}: SettingsDialogProps) {
  const { t, i18n } = useTranslation('settings');
  const { colorScheme, setColorScheme } = useMantineColorScheme();
  const [preference, setPreference] = useState(initialPreference);
  const languageRequestRef = useRef(0);
  const updateSnapshot = useUpdateSnapshot();
  const updatePending = updateSnapshot ? hasPendingUpdate(updateSnapshot) : false;

  async function changeLanguage(value: string) {
    const next = languagePreferences.find((option) => option === value);
    if (!next || next === preference) return;
    const previous = preference;
    const requestId = ++languageRequestRef.current;
    setPreference(next);
    try {
      const settings = await resultOf(window.desktop.language.set(next));
      if (requestId !== languageRequestRef.current) return;
      await i18n.changeLanguage(settings.language);
      if (requestId !== languageRequestRef.current) return;
      document.documentElement.lang = settings.language;
      setPreference(settings.preference);
    } catch {
      if (requestId !== languageRequestRef.current) return;
      setPreference(previous);
      notifications.show({
        id: languageErrorNotification,
        color: 'red',
        message: t('languageSaveFailed'),
      });
    }
  }

  return (
    <AppDialog variant="workspace" opened={opened} onClose={onClose} title={t('title')}>
      <Tabs
        className={classes.layout}
        value={activeTab}
        onChange={(value) => {
          if (
            value === 'general' ||
            value === 'transfers' ||
            value === 'credentials' ||
            value === 'ai' ||
            value === 'about'
          ) {
            onTabChange(value);
          }
        }}
        orientation="vertical"
        variant="pills"
      >
        <Tabs.List className={classes.categories} aria-label={t('categories')}>
          <Tabs.Tab
            className={classes.category}
            classNames={{ tabLabel: classes.categoryLabel }}
            value="general"
            leftSection={<SlidersHorizontal size={16} strokeWidth={1.5} aria-hidden="true" />}
            data-autofocus
          >
            {t('general')}
          </Tabs.Tab>
          <Tabs.Tab
            className={classes.category}
            classNames={{ tabLabel: classes.categoryLabel }}
            value="transfers"
            leftSection={<ArrowDownUp size={16} strokeWidth={1.5} aria-hidden="true" />}
          >
            {t('transfers')}
          </Tabs.Tab>
          <Tabs.Tab
            className={classes.category}
            classNames={{ tabLabel: classes.categoryLabel }}
            value="credentials"
            leftSection={<KeyRound size={16} strokeWidth={1.5} aria-hidden="true" />}
          >
            {t('credentials')}
          </Tabs.Tab>
          <Tabs.Tab
            className={classes.category}
            classNames={{ tabLabel: classes.categoryLabel }}
            value="ai"
            leftSection={<Sparkles size={16} strokeWidth={1.5} aria-hidden="true" />}
          >
            {t('ai')}
          </Tabs.Tab>
          <Tabs.Tab
            className={classes.category}
            classNames={{ tabLabel: classes.categoryLabel }}
            value="about"
            leftSection={<Info size={16} strokeWidth={1.5} aria-hidden="true" />}
            rightSection={
              updatePending ? (
                <span className={classes.updateDot} aria-label={t('updateBadgeLabel')} />
              ) : undefined
            }
          >
            {t('about')}
          </Tabs.Tab>
        </Tabs.List>
        <Tabs.Panel className={classes.panel} value="general">
          <Stack gap="md">
            <NativeSelect
              classNames={{ root: classes.setting }}
              label={t('language')}
              value={preference}
              onChange={(event) => void changeLanguage(event.currentTarget.value)}
              data={[
                { value: 'system', label: t('followSystem') },
                { value: 'zh-CN', label: '简体中文' },
                { value: 'en', label: 'English' },
                { value: 'ja', label: '日本語' },
              ]}
            />
            <NativeSelect
              classNames={{ root: classes.setting }}
              label={t('appearance')}
              value={colorScheme}
              onChange={(event) => {
                const { value } = event.currentTarget;
                if (isMantineColorScheme(value)) setColorScheme(value);
              }}
              data={[
                { value: 'auto', label: t('followSystem') },
                { value: 'light', label: t('lightTheme') },
                { value: 'dark', label: t('darkTheme') },
              ]}
            />
          </Stack>
        </Tabs.Panel>
        <Tabs.Panel className={classes.panel} value="transfers">
          <Stack gap="lg">
            <DownloadSettingsSection />
            <TransferConcurrencySection />
          </Stack>
        </Tabs.Panel>
        <Tabs.Panel className={classes.panel} value="credentials">
          <CredentialManagerSection />
        </Tabs.Panel>
        <Tabs.Panel className={classes.panel} value="ai">
          <Stack gap="xl">
            <DecisionSettingsSection />
            <DecisionBehaviorSection />
          </Stack>
        </Tabs.Panel>
        <Tabs.Panel className={classes.panel} value="about">
          <AboutSection />
        </Tabs.Panel>
      </Tabs>
    </AppDialog>
  );
}
