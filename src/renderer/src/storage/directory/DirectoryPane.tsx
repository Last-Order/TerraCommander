import { ChevronRight, Cloud, FolderOpen, HardDrive } from 'lucide-react';
import { useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import type { Entry } from '@shared/storage';
import type { StorageProvider } from '@shared/storage-browser';
import { formatStorageLabel } from '../storage-labels';
import { useDirectoryTabsStore } from '../tabs/directory-tabs-context';
import type { TabDirectoryLocation } from '../tabs/directory-tabs-store';
import {
  createCurrentDirectoryValue,
  CurrentDirectoryContext,
  type CurrentDirectoryContextValue,
} from './current-directory-context';
import { DirectoryListing } from './DirectoryListing';
import { DirectoryListingContext } from './state/directory-listing-context';
import type { DirectoryListingStore } from './state/directory-listing-store';
import classes from './DirectoryPane.module.css';

interface DirectoryProps {
  tabId: string;
  navigationRevision: number;
  location: TabDirectoryLocation;
  provider: StorageProvider;
  listingStore: DirectoryListingStore;
}

export function DirectoryPane({
  tabId,
  navigationRevision,
  location,
  provider,
  listingStore,
}: DirectoryProps) {
  const { t } = useTranslation('storage');
  const tabsStore = useDirectoryTabsStore();
  const { space, trail } = location;
  const current = trail.at(-1) ?? { ref: space.root, name: space.name };
  const RootIcon = provider === 'google-drive' ? Cloud : HardDrive;

  const handleSaveScrollTop = useCallback(
    (scrollTop: number) => {
      tabsStore.setScrollTop(tabId, scrollTop);
    },
    [tabId, tabsStore],
  );
  const handleOpen = useCallback(
    (entry: Entry) => {
      tabsStore.getState().openDirectory(entry);
    },
    [tabsStore],
  );
  const handleOpenInNewTab = useCallback(
    (entry: Entry, activate: boolean) => {
      tabsStore.getState().openDirectory(entry, { inNewTab: true, activate });
    },
    [tabsStore],
  );
  const handleNavigateUp = useCallback(() => {
    tabsStore.getState().navigateUp();
  }, [tabsStore]);

  const currentDirectory = useMemo<CurrentDirectoryContextValue>(
    () =>
      createCurrentDirectoryValue({
        ref: current.ref,
        provider,
        path: trail.map(({ name }) => formatStorageLabel(name, t)).join(' / '),
        capabilities: current.capabilities,
        ancestors: trail.map(({ ref }) => ref),
      }),
    [current.ref, current.capabilities, provider, trail, t],
  );

  return (
    <main
      id="directory-tabpanel"
      role="tabpanel"
      aria-labelledby={`directory-tab-${tabId}`}
      className={classes.directory}
    >
      <CurrentDirectoryContext.Provider value={currentDirectory}>
        <DirectoryListingContext.Provider value={listingStore}>
          <DirectoryListing
            key={`${tabId}:${navigationRevision}`}
            initialScrollTop={tabsStore.getScrollTop(tabId)}
            onSaveScrollTop={handleSaveScrollTop}
            onOpen={handleOpen}
            onOpenInNewTab={handleOpenInNewTab}
            onNavigateUp={trail.length > 1 ? handleNavigateUp : undefined}
          >
            <nav className={classes.breadcrumbs} aria-label={t('currentDirectory')}>
              {trail.map((item, index) => {
                const name = formatStorageLabel(item.name, t);
                return (
                  <div className={classes.crumb} key={index}>
                    {index > 0 && (
                      <ChevronRight
                        size={14}
                        strokeWidth={1.5}
                        aria-hidden="true"
                        className={classes.crumbSeparator}
                      />
                    )}
                    {index === trail.length - 1 ? (
                      <span className={classes.crumbCurrent} aria-current="page" title={name}>
                        {index === 0 && (
                          <RootIcon
                            size={14}
                            strokeWidth={1.75}
                            aria-hidden="true"
                            className={classes.rootIcon}
                          />
                        )}
                        <span className={classes.crumbLabel}>{name}</span>
                      </span>
                    ) : (
                      <button
                        type="button"
                        className={classes.crumbButton}
                        onClick={() => tabsStore.getState().navigateToTrailIndex(index)}
                        title={name}
                      >
                        {index === 0 && (
                          <RootIcon
                            size={14}
                            strokeWidth={1.75}
                            aria-hidden="true"
                            className={classes.rootIcon}
                          />
                        )}
                        <span className={classes.crumbLabel}>{name}</span>
                      </button>
                    )}
                  </div>
                );
              })}
            </nav>
          </DirectoryListing>
        </DirectoryListingContext.Provider>
      </CurrentDirectoryContext.Provider>
    </main>
  );
}

export function EmptyDirectoryPane({ tabId }: { tabId?: string | undefined }) {
  const { t } = useTranslation('storage');
  return (
    <main
      id={tabId ? 'directory-tabpanel' : undefined}
      role={tabId ? 'tabpanel' : undefined}
      aria-labelledby={tabId ? `directory-tab-${tabId}` : undefined}
      className={classes.emptyDirectory}
    >
      <FolderOpen size={32} strokeWidth={1.5} aria-hidden="true" />
      <h1>{t('chooseSpace')}</h1>
      <p>{t('chooseSpaceHint')}</p>
    </main>
  );
}
