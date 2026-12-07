import {
  Accordion,
  Button,
  Divider,
  Group,
  Progress,
  Skeleton,
  Stack,
  Switch,
  Text,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { ArrowUpRight, Download, RefreshCw, RotateCcw } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import useSWR from 'swr';
import logoUrl from '@renderer/assets/logo.png';
import { formatSize } from '@renderer/format/size';
import { formatPlatform, type ExternalLink } from '@shared/app-info';
import {
  compareSemver,
  RECENT_RELEASE_DISPLAY_COUNT,
  type ReleaseNoteEntry,
  type ReleaseNoteSection,
  type UpdateErrorCode,
} from '@shared/updates';
import { errorKey, resultOf } from '../storage/storage-client';
import { useReleaseHistory, useUpdateContext, useUpdateSnapshot } from '../updates/update-context';
import { useSetting } from './useSetting';
import classes from './AboutSection.module.css';

const aboutErrorNotification = 'settings-about-error';
const appInfoCacheKey = 'app-info';

function errorMessageKey(
  code: UpdateErrorCode,
): 'updateDownloadFailed' | 'updateInstallFailed' | 'updateCheckFailed' {
  switch (code) {
    case 'DownloadFailed':
      return 'updateDownloadFailed';
    case 'InstallFailed':
      return 'updateInstallFailed';
    case 'CheckFailed':
      return 'updateCheckFailed';
  }
}

export function AboutSection() {
  const { t, i18n } = useTranslation(['settings', 'common', 'errors']);
  const {
    data: info,
    isLoading,
    error,
    mutate,
  } = useSWR(appInfoCacheKey, () => resultOf(window.desktop.getAppInfo()));
  const { client, requestRestart } = useUpdateContext();
  const snapshot = useUpdateSnapshot();
  const history = useReleaseHistory();

  const autoDownloadSetting = useSetting('updates.autoDownload');
  const includePrereleasesSetting = useSetting('updates.includePrereleases');
  const [savingAutoDownload, setSavingAutoDownload] = useState(false);
  const [savingPrereleases, setSavingPrereleases] = useState(false);

  const recentReleases = useMemo(
    () => (history?.releases ?? []).slice(0, RECENT_RELEASE_DISPLAY_COUNT),
    [history],
  );
  const topReleaseVersion = recentReleases[0]?.version;
  const [expandedVersions, setExpandedVersions] = useState<string[] | null>(null);
  const activeExpandedVersions = expandedVersions ?? (topReleaseVersion ? [topReleaseVersion] : []);

  const sizeFormatter = useMemo(
    () => new Intl.NumberFormat(i18n.resolvedLanguage, { maximumFractionDigits: 1 }),
    [i18n.resolvedLanguage],
  );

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

  async function openRelease(tag: string) {
    try {
      await client.openReleasePage(tag);
    } catch (failure) {
      notifications.show({
        id: aboutErrorNotification,
        color: 'red',
        message: i18n.t(errorKey(failure), { ns: 'errors' }),
      });
    }
  }

  async function toggleAutoDownload(checked: boolean) {
    setSavingAutoDownload(true);
    try {
      const saved = await resultOf(window.desktop.settings.set('updates.autoDownload', checked));
      void autoDownloadSetting.mutate(saved, { revalidate: false });
    } catch {
      notifications.show({
        id: aboutErrorNotification,
        color: 'red',
        message: t('updatePreferenceSaveFailed'),
      });
    } finally {
      setSavingAutoDownload(false);
    }
  }

  async function toggleIncludePrereleases(checked: boolean) {
    setSavingPrereleases(true);
    try {
      const saved = await resultOf(
        window.desktop.settings.set('updates.includePrereleases', checked),
      );
      void includePrereleasesSetting.mutate(saved, { revalidate: false });
    } catch {
      notifications.show({
        id: aboutErrorNotification,
        color: 'red',
        message: t('updatePreferenceSaveFailed'),
      });
    } finally {
      setSavingPrereleases(false);
    }
  }

  function renderSectionHeading(section: ReleaseNoteSection): string {
    switch (section.kind) {
      case 'breaking':
        return t('releaseSectionBreaking');
      case 'added':
        return t('releaseSectionAdded');
      case 'changed':
        return t('releaseSectionChanged');
      case 'fixed':
        return t('releaseSectionFixed');
      case 'removed':
        return t('releaseSectionRemoved');
      case 'other':
        return section.heading;
    }
  }

  const links: readonly { id: ExternalLink; label: string }[] = [
    { id: 'repository', label: t('aboutRepository') },
    { id: 'releases', label: t('aboutReleases') },
    { id: 'issues', label: t('aboutIssues') },
  ];

  const appName = info?.name ?? 'TerraCommander';
  const currentVersion = snapshot?.currentVersion ?? info?.version;
  const capability = snapshot?.capability ?? 'unsupported';
  const phase = snapshot?.phase ?? 'idle';
  const downloadedVersion = snapshot?.downloadedVersion;
  const availableVersion = snapshot?.availableVersion;

  function renderUpdateAction() {
    if (!snapshot) return null;

    if (capability === 'unsupported') {
      return (
        <Button
          size="compact-sm"
          variant="default"
          disabled
          title={t('updateUnsupportedDev')}
          leftSection={<RefreshCw size={14} strokeWidth={1.5} aria-hidden="true" />}
        >
          {t('updateCheckNow')}
        </Button>
      );
    }

    if (phase === 'ready' && capability === 'auto-install') {
      return (
        <Button
          size="compact-sm"
          leftSection={<RotateCcw size={14} strokeWidth={1.5} aria-hidden="true" />}
          onClick={requestRestart}
        >
          {t('updateRestartAndInstall')}
        </Button>
      );
    }

    if (phase === 'restarting') {
      return (
        <Button size="compact-sm" loading disabled>
          {t('updateRestarting')}
        </Button>
      );
    }

    if (phase === 'available' && availableVersion) {
      if (capability === 'manual-download') {
        return (
          <Button
            size="compact-sm"
            variant="light"
            leftSection={<Download size={14} strokeWidth={1.5} aria-hidden="true" />}
            onClick={() => void openRelease(availableVersion.tag)}
          >
            {t('updateDownloadVersion', { version: availableVersion.version })}
          </Button>
        );
      }
      return (
        <Button
          size="compact-sm"
          leftSection={<Download size={14} strokeWidth={1.5} aria-hidden="true" />}
          onClick={() => void client.downloadUpdate()}
        >
          {t('updateDownloadVersion', { version: availableVersion.version })}
        </Button>
      );
    }

    if (phase === 'downloading') {
      return (
        <Button size="compact-sm" variant="default" loading disabled>
          {t('updateDownloading')}
        </Button>
      );
    }

    return (
      <Button
        size="compact-sm"
        variant="default"
        loading={phase === 'checking'}
        leftSection={
          phase === 'checking' ? undefined : (
            <RefreshCw size={14} strokeWidth={1.5} aria-hidden="true" />
          )
        }
        onClick={() => void client.checkForUpdates()}
      >
        {phase === 'checking' ? t('updateChecking') : t('updateCheckNow')}
      </Button>
    );
  }

  function renderUpdateStatusDetail() {
    if (!snapshot) return null;

    if (capability === 'unsupported') {
      return (
        <Text size="xs" c="dimmed">
          {t('updateUnsupportedDev')}
        </Text>
      );
    }

    if (phase === 'ready' && downloadedVersion) {
      return (
        <output className={classes.updateBanner}>
          <Text size="sm" fw={500}>
            {t('updateReadyDetail', { version: downloadedVersion.version })}
          </Text>
          <Text size="xs" c="dimmed">
            {t('updateReadyHint')}
          </Text>
        </output>
      );
    }

    if (phase === 'downloading') {
      const progress = snapshot.progress;
      const percent = progress ? Math.round(progress.percent) : 0;
      const hasTotals = Boolean(progress && progress.totalBytes > 0);
      return (
        <output className={classes.updateProgress} aria-live="polite">
          <Group justify="space-between" gap="xs">
            <Text size="xs" fw={500}>
              {availableVersion
                ? t('updateDownloadingVersion', { version: availableVersion.version })
                : t('updateDownloading')}
            </Text>
            <Text size="xs" c="dimmed" className={classes.numeric}>
              {percent}%
              {hasTotals && progress
                ? ` · ${formatSize(progress.transferredBytes, sizeFormatter)} / ${formatSize(progress.totalBytes, sizeFormatter)}`
                : ''}
              {progress && progress.bytesPerSecond > 0
                ? ` · ${formatSize(progress.bytesPerSecond, sizeFormatter)}/s`
                : ''}
            </Text>
          </Group>
          <Progress value={percent} size="xs" radius="xl" />
        </output>
      );
    }

    if (phase === 'available' && availableVersion) {
      return (
        <output className={classes.updateBanner}>
          <Text size="sm" fw={500}>
            {t('updateAvailableDetail', { version: availableVersion.version })}
          </Text>
          {capability === 'manual-download' && (
            <Text size="xs" c="dimmed">
              {t('updateManualDownloadHint')}
            </Text>
          )}
        </output>
      );
    }

    if (phase === 'up-to-date') {
      return (
        <Text component="output" size="xs" c="dimmed">
          {t('updateUpToDate')}
        </Text>
      );
    }

    if (phase === 'error' && snapshot.error) {
      return (
        <Text size="xs" c="red" role="alert">
          {t(errorMessageKey(snapshot.error))}
        </Text>
      );
    }

    return null;
  }

  function renderReleaseTag(entry: ReleaseNoteEntry) {
    const isDownloaded = downloadedVersion?.version === entry.version;
    if (isDownloaded) {
      return <span className={classes.tagReady}>{t('releaseBadgeReady')}</span>;
    }
    const isAvailableNewer =
      availableVersion?.version === entry.version &&
      Boolean(currentVersion && compareSemver(entry.version, currentVersion) > 0);
    if (isAvailableNewer) {
      return <span className={classes.tagNew}>{t('releaseBadgeNew')}</span>;
    }
    if (currentVersion === entry.version) {
      return <span className={classes.tagCurrent}>{t('releaseBadgeCurrent')}</span>;
    }
    return null;
  }

  return (
    <Stack gap="md" className={classes.section}>
      <div className={classes.header}>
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
        <div className={classes.updateAction}>{renderUpdateAction()}</div>
      </div>

      {renderUpdateStatusDetail()}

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

      <Stack gap="xs" className={classes.preferences}>
        {capability !== 'manual-download' && (
          <Switch
            size="sm"
            label={t('updateAutoDownloadLabel')}
            description={t('updateAutoDownloadDescription')}
            checked={autoDownloadSetting.data ?? true}
            disabled={autoDownloadSetting.data === undefined || savingAutoDownload}
            onChange={(event) => void toggleAutoDownload(event.currentTarget.checked)}
          />
        )}
        <Switch
          size="sm"
          label={t('updateIncludePrereleasesLabel')}
          description={t('updateIncludePrereleasesDescription')}
          checked={includePrereleasesSetting.data ?? false}
          disabled={includePrereleasesSetting.data === undefined || savingPrereleases}
          onChange={(event) => void toggleIncludePrereleases(event.currentTarget.checked)}
        />
      </Stack>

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

      <Divider />

      <Stack gap={4}>
        <Text fw={600} size="sm">
          {t('releaseNotesHeading')}
        </Text>

        {recentReleases.length === 0 ? (
          <Text size="xs" c="dimmed">
            {t('releaseNotesEmpty')}
          </Text>
        ) : (
          <Accordion
            variant="default"
            chevronPosition="right"
            chevronSize={14}
            multiple
            value={activeExpandedVersions}
            onChange={setExpandedVersions}
            classNames={{
              item: classes.releaseItem,
              control: classes.releaseControl,
              chevron: classes.releaseChevron,
              label: classes.releaseLabel,
              content: classes.releaseContent,
            }}
          >
            {recentReleases.map((entry) => (
              <Accordion.Item key={entry.version} value={entry.version}>
                <Accordion.Control>
                  <div className={classes.releaseHeader}>
                    <span className={classes.releaseVersionGroup}>
                      <Text component="span" fw={500} size="sm" className={classes.numeric}>
                        v{entry.version}
                      </Text>
                      {renderReleaseTag(entry)}
                    </span>
                    {entry.publishedAt && (
                      <Text component="span" size="xs" c="dimmed" className={classes.numeric}>
                        {entry.publishedAt}
                      </Text>
                    )}
                  </div>
                </Accordion.Control>
                <Accordion.Panel>
                  <Stack gap="xs" className={classes.releaseBody}>
                    {entry.summary && (
                      <Text size="xs" c="dimmed" lh={1.55}>
                        {entry.summary}
                      </Text>
                    )}
                    {entry.sections.map((section, index) => (
                      <div key={`${section.heading}-${index}`} className={classes.releaseSection}>
                        <Text size="xs" fw={500} c="dimmed">
                          {renderSectionHeading(section)}
                        </Text>
                        <ul className={classes.releaseList}>
                          {section.items.map((item, itemIndex) => (
                            <li key={itemIndex}>{item}</li>
                          ))}
                        </ul>
                      </div>
                    ))}
                    {!entry.summary && entry.sections.length === 0 && (
                      <Text size="xs" c="dimmed">
                        {t('releaseNotesNoDetails')}
                      </Text>
                    )}
                    <div>
                      <button
                        type="button"
                        className={classes.subtleLinkButton}
                        onClick={() => void openRelease(entry.tag)}
                      >
                        <span>{t('releaseNotesViewOnGitHub')}</span>
                        <ArrowUpRight size={12} strokeWidth={1.5} aria-hidden="true" />
                      </button>
                    </div>
                  </Stack>
                </Accordion.Panel>
              </Accordion.Item>
            ))}
          </Accordion>
        )}
      </Stack>
    </Stack>
  );
}
