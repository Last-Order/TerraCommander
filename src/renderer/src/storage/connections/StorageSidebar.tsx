import { ActionIcon, Button, Menu, Skeleton } from '@mantine/core';
import {
  ChevronDown,
  Cloud,
  Ellipsis,
  FolderOpen,
  HardDrive,
  Monitor,
  Plus,
  RefreshCw,
  Settings,
  SlidersHorizontal,
  Trash2,
  type LucideIcon,
} from 'lucide-react';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ContextMenu, type ContextMenuPosition } from '@renderer/components/ContextMenu';
import { useUpdateSnapshot } from '@renderer/updates/update-context';
import type { Space } from '@shared/storage';
import type { StorageConnectionSummary, StorageProvider } from '@shared/storage-browser';
import { hasPendingUpdate } from '@shared/updates';
import { formatStorageLabel } from '../storage-labels';
import classes from './StorageSidebar.module.css';

const providerIcons: Record<StorageProvider, LucideIcon> = {
  local: Monitor,
  'google-drive': Cloud,
};

interface SidebarProps {
  connections: StorageConnectionSummary[];
  activeSpace: Space | null;
  loading: boolean;
  error: string | null;
  onOpenSettings: () => void;
  onRetry: () => void;
  onAdd: () => void;
  onManage: (connection: StorageConnectionSummary) => void;
  onReauthorize: (connection: StorageConnectionSummary) => void;
  onRemove: (connection: StorageConnectionSummary) => void;
  onOpen: (space: Space) => void;
  onOpenInNewTab: (space: Space, activate: boolean) => void;
}

interface SpaceContextMenuState extends ContextMenuPosition {
  connectionId: string;
  spaceId: string;
}

export function StorageSidebar({
  connections,
  activeSpace,
  loading,
  error,
  onOpenSettings,
  onRetry,
  onAdd,
  onManage,
  onReauthorize,
  onRemove,
  onOpen,
  onOpenInNewTab,
}: SidebarProps) {
  const { t, i18n } = useTranslation(['storage', 'common', 'settings']);
  const [spaceMenu, setSpaceMenu] = useState<SpaceContextMenuState | null>(null);
  const updateSnapshot = useUpdateSnapshot();
  const updatePending = updateSnapshot ? hasPendingUpdate(updateSnapshot) : false;
  const pendingVersion =
    updateSnapshot?.downloadedVersion?.version ?? updateSnapshot?.availableVersion?.version;
  let settingsTooltip: string | undefined;
  if (updatePending && pendingVersion) {
    settingsTooltip =
      updateSnapshot?.phase === 'ready'
        ? t('settings:updateReadyTooltip', { version: pendingVersion })
        : t('settings:updateAvailableTooltip', { version: pendingVersion });
  }
  const { compare } = new Intl.Collator(i18n.resolvedLanguage);
  const sorted = connections.toSorted((a, b) =>
    compare(formatStorageLabel(a.name, t), formatStorageLabel(b.name, t)),
  );
  const showSkeleton = loading && !error && connections.length === 0;
  let activeSpaceMenu: (SpaceContextMenuState & { space: Space }) | null = null;
  if (spaceMenu) {
    const connection = connections.find(
      (candidate) => candidate.id === spaceMenu.connectionId && !candidate.needsAuthorization,
    );
    const space = connection?.spaces.find((candidate) => candidate.id === spaceMenu.spaceId);
    if (space) {
      activeSpaceMenu = { ...spaceMenu, space };
    }
  }

  return (
    <aside className={classes.sidebar}>
      <nav
        className={classes.navigation}
        aria-label={t('title')}
        aria-busy={showSkeleton || undefined}
      >
        <div className={classes.sidebarHeading}>
          <h2>{t('title')}</h2>
          <ActionIcon
            size={24}
            variant="subtle"
            color="gray"
            aria-label={t('add')}
            title={t('add')}
            aria-haspopup="dialog"
            onClick={onAdd}
          >
            <Plus size={16} strokeWidth={1.5} aria-hidden="true" />
          </ActionIcon>
        </div>
        {showSkeleton && <SidebarSkeleton label={t('loading')} />}
        {error && (
          <div className={classes.sidebarStatus} role="alert">
            <p>{error}</p>
            <Button size="compact-sm" variant="subtle" onClick={onRetry}>
              {t('common:retry')}
            </Button>
          </div>
        )}
        {!loading && !error && connections.length === 0 && (
          <p className={classes.sidebarStatus}>{t('addPrompt')}</p>
        )}
        {sorted.map((connection) => (
          <ConnectionGroup
            key={connection.id}
            connection={connection}
            activeSpace={activeSpace}
            onManage={onManage}
            onReauthorize={onReauthorize}
            onRemove={onRemove}
            onOpen={onOpen}
            onOpenInNewTab={onOpenInNewTab}
            onSpaceContextMenu={(space, position) =>
              setSpaceMenu({ connectionId: space.connectionId, spaceId: space.id, ...position })
            }
          />
        ))}
      </nav>
      <ContextMenu
        position={activeSpaceMenu}
        anchorKey={
          activeSpaceMenu ? `${activeSpaceMenu.connectionId}:${activeSpaceMenu.spaceId}` : undefined
        }
        onClose={() => setSpaceMenu(null)}
      >
        {activeSpaceMenu && (
          <Menu.Item
            leftSection={<FolderOpen size={15} strokeWidth={1.5} aria-hidden="true" />}
            onClick={() => {
              const target = activeSpaceMenu.space;
              setSpaceMenu(null);
              onOpenInNewTab(target, true);
            }}
          >
            {t('openInNewTab')}
          </Menu.Item>
        )}
      </ContextMenu>
      <footer className={classes.sidebarFooter}>
        <Button
          size="compact-sm"
          fullWidth
          justify="flex-start"
          variant="subtle"
          color="gray"
          classNames={{ label: classes.settingsButtonLabel }}
          title={settingsTooltip}
          leftSection={<Settings size={16} strokeWidth={1.5} aria-hidden="true" />}
          aria-haspopup="dialog"
          onClick={onOpenSettings}
        >
          <span>{t('settings:title')}</span>
          {updatePending && (
            <span
              className={classes.updateBadge}
              aria-label={settingsTooltip ?? t('settings:updateBadgeLabel')}
            />
          )}
        </Button>
      </footer>
    </aside>
  );
}

interface GroupProps {
  connection: StorageConnectionSummary;
  activeSpace: Space | null;
  onManage: SidebarProps['onManage'];
  onReauthorize: SidebarProps['onReauthorize'];
  onRemove: SidebarProps['onRemove'];
  onOpen: SidebarProps['onOpen'];
  onOpenInNewTab: SidebarProps['onOpenInNewTab'];
  onSpaceContextMenu: (space: Space, position: { x: number; y: number }) => void;
}

function ConnectionGroup({
  connection,
  activeSpace,
  onManage,
  onReauthorize,
  onRemove,
  onOpen,
  onOpenInNewTab,
  onSpaceContextMenu,
}: GroupProps) {
  const { t } = useTranslation('storage');
  const [expanded, setExpanded] = useState(true);
  const spaceListId = useId();
  const Icon = providerIcons[connection.provider];
  const name = formatStorageLabel(connection.name, t);
  const detail = connection.detail && formatStorageLabel(connection.detail, t);

  return (
    <section className={classes.connection} aria-label={name}>
      <div className={classes.connectionHeading}>
        <button
          type="button"
          className={classes.connectionToggle}
          aria-expanded={expanded}
          aria-controls={spaceListId}
          onClick={() => setExpanded(!expanded)}
        >
          <ChevronDown size={16} strokeWidth={1.5} aria-hidden="true" className={classes.chevron} />
          <Icon size={16} strokeWidth={1.5} aria-hidden="true" />
          <span className={classes.connectionText}>
            <strong title={name}>{name}</strong>
            {detail && <small title={detail}>{detail}</small>}
          </span>
        </button>
        {connection.needsAuthorization && (
          <ActionIcon
            size={26}
            className={classes.connectionAction}
            variant="subtle"
            color="red"
            aria-label={t('reauthorize')}
            title={t('reauthorize')}
            aria-haspopup="dialog"
            onClick={() => onReauthorize(connection)}
          >
            <RefreshCw size={14} strokeWidth={1.5} aria-hidden="true" />
          </ActionIcon>
        )}
        {connection.removable ? (
          <Menu position="bottom-end" withinPortal>
            <Menu.Target>
              <ActionIcon
                size={26}
                className={classes.connectionAction}
                variant="subtle"
                color="gray"
                aria-label={t('connectionActions', { name })}
                title={t('moreActions')}
              >
                <Ellipsis size={14} strokeWidth={1.5} aria-hidden="true" />
              </ActionIcon>
            </Menu.Target>
            <Menu.Dropdown>
              {!connection.needsAuthorization && (
                <Menu.Item
                  leftSection={<SlidersHorizontal size={14} strokeWidth={1.5} aria-hidden="true" />}
                  onClick={() => onManage(connection)}
                >
                  {t('manageSpaces')}
                </Menu.Item>
              )}
              <Menu.Item
                leftSection={<RefreshCw size={14} strokeWidth={1.5} aria-hidden="true" />}
                onClick={() => onReauthorize(connection)}
              >
                {t('reauthorize')}
              </Menu.Item>
              <Menu.Divider />
              <Menu.Item
                color="red"
                leftSection={<Trash2 size={14} strokeWidth={1.5} aria-hidden="true" />}
                onClick={() => onRemove(connection)}
              >
                {t('removeConnection')}
              </Menu.Item>
            </Menu.Dropdown>
          </Menu>
        ) : (
          <ActionIcon
            size={26}
            className={classes.connectionAction}
            variant="subtle"
            color="gray"
            aria-label={t('manageConnectionSpaces', { name })}
            title={t('manageSpaces')}
            aria-haspopup="dialog"
            onClick={() => onManage(connection)}
          >
            <SlidersHorizontal size={14} strokeWidth={1.5} aria-hidden="true" />
          </ActionIcon>
        )}
      </div>
      <ul className={classes.spaces} id={spaceListId} hidden={!expanded}>
        {connection.spaces.length === 0 && (
          <li className={classes.sidebarStatus}>{t('noDisplayedSpaces')}</li>
        )}
        {connection.spaces.map((space) => {
          const label = formatStorageLabel(space.name, t);
          return (
            <li key={space.id}>
              <button
                type="button"
                className={classes.space}
                title={label}
                disabled={connection.needsAuthorization}
                aria-current={
                  activeSpace?.connectionId === connection.id && activeSpace.id === space.id
                    ? 'location'
                    : undefined
                }
                onClick={(event) => {
                  if (event.ctrlKey || event.metaKey) {
                    onOpenInNewTab(space, !event.shiftKey);
                  } else {
                    onOpen(space);
                  }
                }}
                onMouseDown={(event) => {
                  if (event.button === 1) event.preventDefault();
                }}
                onAuxClick={(event) => {
                  if (event.button === 1 && !connection.needsAuthorization) {
                    event.preventDefault();
                    onOpenInNewTab(space, false);
                  }
                }}
                onContextMenu={(event) => {
                  if (connection.needsAuthorization) return;
                  event.preventDefault();
                  onSpaceContextMenu(space, { x: event.clientX, y: event.clientY });
                }}
              >
                <HardDrive size={16} strokeWidth={1.5} aria-hidden="true" />
                <span>{label}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

const skeletonGroups = [
  { titleWidth: '52%', detailWidth: '38%', spaceWidths: ['45%'] },
  { titleWidth: '64%', detailWidth: '48%', spaceWidths: ['58%', '42%'] },
] as const;

function SidebarSkeleton({ label }: { label: string }) {
  return (
    <output className={classes.skeleton} aria-label={label}>
      {skeletonGroups.map((group, groupIndex) => (
        <div key={groupIndex} className={classes.connection} aria-hidden="true">
          <div className={classes.skeletonConnectionRow}>
            <Skeleton className={classes.skeletonIcon} />
            <div className={classes.skeletonConnectionText}>
              <Skeleton width={group.titleWidth} height="0.75rem" />
              <Skeleton width={group.detailWidth} height="0.625rem" />
            </div>
          </div>
          <ul className={classes.spaces}>
            {group.spaceWidths.map((width, spaceIndex) => (
              <li key={spaceIndex} className={classes.skeletonSpaceRow}>
                <Skeleton className={classes.skeletonIcon} />
                <Skeleton width={width} height="0.75rem" />
              </li>
            ))}
          </ul>
        </div>
      ))}
    </output>
  );
}
