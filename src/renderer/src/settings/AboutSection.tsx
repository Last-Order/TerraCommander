import { Button, Divider, Skeleton, Stack, Text } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { ArrowUpRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import useSWR from 'swr';
import logoUrl from '@renderer/assets/logo.png';
import { formatPlatform, type ExternalLink } from '@shared/app-info';
import { errorKey, resultOf } from '../storage/storage-client';
import classes from './AboutSection.module.css';

const aboutErrorNotification = 'settings-about-error';
const appInfoCacheKey = 'app-info';

export function AboutSection() {
  const { t, i18n } = useTranslation(['settings', 'common', 'errors']);
  const {
    data: info,
    isLoading,
    error,
    mutate,
  } = useSWR(appInfoCacheKey, () => resultOf(window.desktop.getAppInfo()));

  async function openLink(link: ExternalLink) {
    try {
      await resultOf(window.desktop.openExternalLink(link));
    } catch (failure) {
      notifications.show({
        id: aboutErrorNotification,
        color: 'red',
        message: i18n.t(errorKey(failure), { ns: 'errors' }),
      });
    }
  }

  const links: readonly { id: ExternalLink; label: string }[] = [
    { id: 'repository', label: t('aboutRepository') },
    { id: 'releases', label: t('aboutReleases') },
    { id: 'issues', label: t('aboutIssues') },
  ];

  const appName = info?.name ?? 'TerraCommander';

  return (
    <Stack gap="md" className={classes.section}>
      <div className={classes.identity}>
        <img className={classes.logo} src={logoUrl} alt="" aria-hidden="true" />
        <div className={classes.identityMeta}>
          <Text fw={600} size="lg" lh={1.25}>
            {appName}
          </Text>
          {isLoading && <Skeleton height="1rem" width="10rem" aria-label={t('aboutLoading')} />}
          {info && !isLoading && (
            <Text size="sm" c="dimmed" className={classes.versionLine}>
              v{info.version} · {formatPlatform(info.platform, info.arch)}
            </Text>
          )}
        </div>
      </div>

      <Text size="sm" c="dimmed">
        {t('aboutDescription')}
      </Text>

      {error && !isLoading && (
        <Stack gap="xs" align="flex-start" role="alert">
          <Text size="sm" c="red">
            {t(`errors:${errorKey(error)}`)}
          </Text>
          <Button size="compact-sm" variant="subtle" onClick={() => void mutate()}>
            {t('common:retry')}
          </Button>
        </Stack>
      )}

      <Divider />

      <div className={classes.links}>
        {links.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            className={classes.linkButton}
            onClick={() => void openLink(id)}
          >
            <span>{label}</span>
            <ArrowUpRight size={14} strokeWidth={1.5} aria-hidden="true" />
          </button>
        ))}
      </div>
    </Stack>
  );
}
