import type { TFunction } from 'i18next';
import type { LucideIcon } from 'lucide-react';
import { Cloud, HardDrive } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { StorageProvider, StorageProviderAuthMode } from '@shared/storage-browser';
import classes from './StorageTypePicker.module.css';

type StorageCategory = 'local' | 'cloud';
type CategoryTitleKey = 'storageCategoryLocal' | 'storageCategoryCloud';
type TypeNameKey = 'localFileSystem';
type TypeDescriptionKey = 'localFileSystemDescription' | 'googleDriveDescription';

export interface StorageTypeOption {
  id: StorageProvider;
  authMode: StorageProviderAuthMode;
  category: StorageCategory;
  icon: LucideIcon;
  /** Translation key, or a literal for brand names. */
  name: { key: TypeNameKey } | { literal: string };
  descriptionKey: TypeDescriptionKey;
}

// New storage types are added here; categories render only when they have options.
const categories: readonly { id: StorageCategory; titleKey: CategoryTitleKey }[] = [
  { id: 'local', titleKey: 'storageCategoryLocal' },
  { id: 'cloud', titleKey: 'storageCategoryCloud' },
];

const options: readonly StorageTypeOption[] = [
  {
    id: 'local',
    authMode: 'none',
    category: 'local',
    icon: HardDrive,
    name: { key: 'localFileSystem' },
    descriptionKey: 'localFileSystemDescription',
  },
  {
    id: 'google-drive',
    authMode: 'browser',
    category: 'cloud',
    icon: Cloud,
    name: { literal: 'Google Drive' },
    descriptionKey: 'googleDriveDescription',
  },
];

export function storageProviderOption(provider: StorageProvider): StorageTypeOption | undefined {
  return options.find((option) => option.id === provider);
}

export function storageProviderOrder(provider: StorageProvider): number {
  const index = options.findIndex((option) => option.id === provider);
  return index === -1 ? options.length : index;
}

export function formatStorageTypeName(option: StorageTypeOption, t: TFunction<'storage'>): string {
  return 'key' in option.name ? t(option.name.key) : option.name.literal;
}

interface StorageTypePickerProps {
  disabled?: boolean;
  providers?: readonly StorageProvider[] | undefined;
  onSelect: (option: StorageTypeOption) => void;
}

export function StorageTypePicker({
  disabled = false,
  providers,
  onSelect,
}: StorageTypePickerProps) {
  const { t } = useTranslation('storage');
  const visibleOptions = providers
    ? options.filter((option) => providers.includes(option.id))
    : options;

  return (
    <div className={classes.picker}>
      {categories.map((category) => {
        const items = visibleOptions.filter((option) => option.category === category.id);
        if (items.length === 0) return null;
        const titleId = `storage-type-category-${category.id}`;
        return (
          <section key={category.id} className={classes.category} aria-labelledby={titleId}>
            <h3 id={titleId} className={classes.categoryTitle}>
              {t(category.titleKey)}
            </h3>
            <ul className={classes.options}>
              {items.map((option) => {
                const Icon = option.icon;
                const name = formatStorageTypeName(option, t);
                return (
                  <li key={option.id}>
                    <button
                      type="button"
                      className={classes.option}
                      disabled={disabled}
                      onClick={() => onSelect(option)}
                    >
                      <span className={classes.icon} aria-hidden="true">
                        <Icon size={18} strokeWidth={1.75} />
                      </span>
                      <span className={classes.text}>
                        <span className={classes.name}>{name}</span>
                        <span className={classes.description}>{t(option.descriptionKey)}</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
