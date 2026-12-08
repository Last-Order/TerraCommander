import { ActionIcon, Menu } from '@mantine/core';
import { Cloud, Copy, Folder, FolderOpen, HardDrive, Plus, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { ContextMenu, type ContextMenuPosition } from '@renderer/components/ContextMenu';
import type { StorageConnectionSummary, StorageProvider } from '@shared/storage-browser';
import { formatStorageLabel } from '../storage-labels';
import { useDirectoryTabs, useDirectoryTabsStore } from './directory-tabs-context';
import type { DirectoryTab } from './directory-tabs-store';
import classes from './DirectoryTabBar.module.css';

interface TabContextMenuState extends ContextMenuPosition {
  tabId: string;
}

function tabIconFor(tab: DirectoryTab, provider: StorageProvider | undefined) {
  if (!tab.location) return FolderOpen;
  if (tab.location.trail.length > 1) return Folder;
  return provider === 'google-drive' ? Cloud : HardDrive;
}

export function DirectoryTabBar({
  connections,
}: {
  connections: readonly StorageConnectionSummary[];
}) {
  const { t } = useTranslation('storage');
  const tabsStore = useDirectoryTabsStore();
  const tabs = useDirectoryTabs((state) => state.tabs);
  const activeTabId = useDirectoryTabs((state) => state.activeTabId);
  const activeTabRef = useRef<HTMLDivElement>(null);
  const [contextMenu, setContextMenu] = useState<TabContextMenuState | null>(null);

  const providerByConnection = useMemo(
    () => new Map(connections.map((connection) => [connection.id, connection.provider])),
    [connections],
  );

  useEffect(() => {
    if (!activeTabId) return;
    activeTabRef.current?.scrollIntoView({ inline: 'nearest', block: 'nearest' });
  }, [activeTabId]);

  if (tabs.length === 0) return null;

  const closeMenu = () => setContextMenu(null);
  const menuTabIndex = contextMenu ? tabs.findIndex((tab) => tab.id === contextMenu.tabId) : -1;
  const activeContextMenu = menuTabIndex >= 0 ? contextMenu : null;
  const menuTabCount = tabs.length;
  const menuHasRightTabs = menuTabIndex >= 0 && menuTabIndex < menuTabCount - 1;

  return (
    <div className={classes.tabBar}>
      <div
        className={classes.tabList}
        role="tablist"
        aria-label={t('tabsLabel')}
        onWheel={(event) => {
          if (Math.abs(event.deltaY) > Math.abs(event.deltaX)) {
            event.currentTarget.scrollLeft += event.deltaY;
          }
        }}
      >
        {tabs.map((tab) => {
          const active = tab.id === activeTabId;
          const provider = tab.location
            ? providerByConnection.get(tab.location.space.connectionId)
            : undefined;
          const Icon = tabIconFor(tab, provider);
          const currentLocation = tab.location?.trail.at(-1);
          const label = currentLocation ? formatStorageLabel(currentLocation.name, t) : t('newTab');
          const tooltip = tab.location
            ? tab.location.trail.map((item) => formatStorageLabel(item.name, t)).join(' / ')
            : label;

          const tabPointerHandlers = {
            onMouseDown: (event: MouseEvent<HTMLButtonElement>) => {
              if (event.button === 1) event.preventDefault();
            },
            onAuxClick: (event: MouseEvent<HTMLButtonElement>) => {
              if (event.button === 1) {
                event.preventDefault();
                tabsStore.getState().closeTab(tab.id);
              }
            },
            onContextMenu: (event: MouseEvent<HTMLButtonElement>) => {
              event.preventDefault();
              setContextMenu({
                tabId: tab.id,
                x: event.clientX,
                y: event.clientY,
              });
            },
          };

          return (
            <div
              key={tab.id}
              ref={active ? activeTabRef : undefined}
              data-active={active || undefined}
              className={classes.tabItem}
            >
              <button
                type="button"
                role="tab"
                id={`directory-tab-${tab.id}`}
                aria-selected={active}
                aria-controls={active ? 'directory-tabpanel' : undefined}
                title={tooltip}
                className={classes.tabButton}
                onClick={() => tabsStore.getState().activateTab(tab.id)}
                {...tabPointerHandlers}
              >
                <Icon size={14} strokeWidth={1.75} aria-hidden="true" className={classes.tabIcon} />
                <span className={classes.tabLabel}>{label}</span>
              </button>
              <button
                type="button"
                className={classes.tabClose}
                aria-label={t('closeTabWithTitle', { name: label })}
                title={t('closeTab')}
                onClick={() => tabsStore.getState().closeTab(tab.id)}
                {...tabPointerHandlers}
              >
                <X size={13} strokeWidth={1.75} aria-hidden="true" />
              </button>
            </div>
          );
        })}
      </div>
      <ActionIcon
        size={26}
        variant="subtle"
        color="gray"
        className={classes.newTabButton}
        aria-label={t('newTab')}
        title={t('newTab')}
        onClick={() => tabsStore.getState().openEmptyTab()}
      >
        <Plus size={15} strokeWidth={1.75} aria-hidden="true" />
      </ActionIcon>

      <ContextMenu
        position={activeContextMenu}
        anchorKey={activeContextMenu?.tabId}
        onClose={closeMenu}
      >
        {activeContextMenu && (
          <>
            <Menu.Item
              leftSection={<Copy size={15} strokeWidth={1.5} aria-hidden="true" />}
              onClick={() => {
                const targetId = activeContextMenu.tabId;
                closeMenu();
                tabsStore.getState().duplicateTab(targetId);
              }}
            >
              {t('duplicateTab')}
            </Menu.Item>
            <Menu.Divider />
            <Menu.Item
              onClick={() => {
                const targetId = activeContextMenu.tabId;
                closeMenu();
                tabsStore.getState().closeTab(targetId);
              }}
            >
              {t('closeTab')}
            </Menu.Item>
            <Menu.Item
              disabled={menuTabCount <= 1}
              onClick={() => {
                const targetId = activeContextMenu.tabId;
                closeMenu();
                tabsStore.getState().closeOtherTabs(targetId);
              }}
            >
              {t('closeOtherTabs')}
            </Menu.Item>
            <Menu.Item
              disabled={!menuHasRightTabs}
              onClick={() => {
                const targetId = activeContextMenu.tabId;
                closeMenu();
                tabsStore.getState().closeTabsToRight(targetId);
              }}
            >
              {t('closeTabsToRight')}
            </Menu.Item>
          </>
        )}
      </ContextMenu>
    </div>
  );
}
