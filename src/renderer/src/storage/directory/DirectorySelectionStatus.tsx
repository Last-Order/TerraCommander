import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useStore } from 'zustand';
import { formatSize } from '@renderer/format/size';
import { useDirectoryTabs } from '../tabs/directory-tabs-context';
import type { DirectoryListingStore } from './state/directory-listing-store';

export function DirectorySelectionStatus() {
  const activeListing = useDirectoryTabs((state) => state.activeListingStore);
  if (!activeListing) return null;
  return <ActiveDirectorySelectionStatus listingStore={activeListing} />;
}

function ActiveDirectorySelectionStatus({ listingStore }: { listingStore: DirectoryListingStore }) {
  const summary = useStore(listingStore, (state) => state.selectionSummary);
  const { t, i18n } = useTranslation('storage');
  const locale = i18n.resolvedLanguage;
  const sizeFormatter = useMemo(
    () => new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }),
    [locale],
  );

  if (summary === null) return null;

  let text: string;
  if (summary.sizeBytes === undefined) {
    text = t('selectionStatusCount', { count: summary.count });
  } else {
    const size = formatSize(summary.sizeBytes, sizeFormatter);
    text = summary.estimated
      ? t('selectionStatusEstimatedSize', { count: summary.count, size })
      : t('selectionStatusSize', { count: summary.count, size });
  }

  return <span aria-live="polite">{text}</span>;
}
