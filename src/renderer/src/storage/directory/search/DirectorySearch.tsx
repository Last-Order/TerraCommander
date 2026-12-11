import { TextInput } from '@mantine/core';
import type { TFunction } from 'i18next';
import { CaseSensitive, ChevronDown, ChevronUp, ListChecks, Regex, Search, X } from 'lucide-react';
import { useCallback, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import {
  DirectoryOverlayBar,
  OVERLAY_ACTION_BUTTON_SIZE,
  OVERLAY_ICON_SIZE,
  OVERLAY_TOGGLE_ICON_SIZE,
  OverlayIconButton,
} from '../DirectoryOverlayBar';
import type { DirectorySearchController } from './useDirectorySearch';
import classes from './DirectorySearch.module.css';

const navigationActions = [
  {
    direction: -1,
    labelKey: 'previousSearchMatch',
    shortcut: 'Shift+Enter',
    icon: ChevronUp,
  },
  {
    direction: 1,
    labelKey: 'nextSearchMatch',
    shortcut: 'Enter',
    icon: ChevronDown,
  },
] as const;

interface MatchStatus {
  text: string;
  ariaLabel?: string | undefined;
  title?: string | undefined;
  empty: boolean;
}

function getMatchStatus(
  query: string,
  index: number,
  total: number,
  invalidPattern: boolean,
  t: TFunction<'storage'>,
): MatchStatus {
  if (query.length === 0) {
    return { text: '', empty: false };
  }
  if (invalidPattern) {
    const label = t('invalidSearchPattern');
    return { text: label, ariaLabel: label, title: label, empty: true };
  }
  if (total === 0) {
    const label = t('noSearchResults');
    return { text: label, ariaLabel: label, title: label, empty: true };
  }
  const current = Math.max(index, 0) + 1;
  return {
    text: `${current}/${total}`,
    ariaLabel: t('searchMatchPosition', { current, total }),
    empty: false,
  };
}

function isMatchNavigationEvent(event: KeyboardEvent<HTMLInputElement>): boolean {
  return (
    event.key === 'Enter' &&
    !event.nativeEvent.isComposing &&
    !event.altKey &&
    !event.ctrlKey &&
    !event.metaKey
  );
}

interface DirectorySearchProps {
  search: Pick<
    DirectorySearchController,
    | 'opened'
    | 'inputRef'
    | 'query'
    | 'caseSensitive'
    | 'useRegex'
    | 'invalidPattern'
    | 'index'
    | 'total'
    | 'close'
    | 'changeQuery'
    | 'toggleCaseSensitive'
    | 'toggleRegex'
    | 'navigate'
    | 'selectAll'
  >;
}

export function DirectorySearch({ search }: DirectorySearchProps) {
  const { t } = useTranslation('storage');
  const {
    opened,
    inputRef,
    query,
    caseSensitive,
    useRegex,
    invalidPattern,
    index,
    total,
    close,
    changeQuery,
    toggleCaseSensitive,
    toggleRegex,
    navigate,
    selectAll,
  } = search;

  const hasMatches = query.length > 0 && total > 0;
  const status = getMatchStatus(query, index, total, invalidPattern, t);

  const assignInputRef = useCallback(
    (node: HTMLInputElement | null) => {
      inputRef.current = node;
      if (node && opened) node.focus({ preventScroll: true });
    },
    [inputRef, opened],
  );

  const focusInput = () => {
    inputRef.current?.focus({ preventScroll: true });
  };

  const handleInputKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (!isMatchNavigationEvent(event)) return;
    event.preventDefault();
    navigate(event.shiftKey ? -1 : 1);
  };

  const handleNavigate = (direction: -1 | 1) => {
    navigate(direction);
    focusInput();
  };

  const handleToggle = (toggle: () => void) => {
    toggle();
    focusInput();
  };

  return (
    <DirectoryOverlayBar opened={opened}>
      <search className={classes.search} data-invalid={invalidPattern || undefined}>
        <TextInput
          ref={assignInputRef}
          type="search"
          variant="unstyled"
          size="xs"
          className={classes.input}
          aria-label={t('searchDirectory')}
          aria-invalid={invalidPattern || undefined}
          aria-keyshortcuts="Control+f"
          placeholder={t('searchPlaceholder')}
          leftSection={<Search size={OVERLAY_ICON_SIZE} strokeWidth={1.5} aria-hidden="true" />}
          leftSectionWidth={OVERLAY_ACTION_BUTTON_SIZE}
          leftSectionPointerEvents="none"
          value={query}
          onChange={(event) => changeQuery(event.currentTarget.value)}
          onKeyDown={handleInputKeyDown}
        />
        <output
          className={classes.position}
          data-empty={status.empty || undefined}
          aria-label={status.ariaLabel}
          title={status.title}
        >
          {status.text}
        </output>
        <div className={classes.toggles}>
          <OverlayIconButton
            label={t('matchSearchCase')}
            shortcut="Alt+C"
            pressed={caseSensitive}
            className={classes.toggle}
            icon={CaseSensitive}
            iconSize={OVERLAY_TOGGLE_ICON_SIZE}
            onClick={() => handleToggle(toggleCaseSensitive)}
          />
          <OverlayIconButton
            label={t('useSearchRegex')}
            shortcut="Alt+R"
            pressed={useRegex}
            className={classes.toggle}
            icon={Regex}
            iconSize={OVERLAY_TOGGLE_ICON_SIZE}
            onClick={() => handleToggle(toggleRegex)}
          />
        </div>
        <span className={classes.divider} aria-hidden="true" />
        <div className={classes.actions}>
          <OverlayIconButton
            label={t('selectAllSearchMatches')}
            disabled={!hasMatches}
            icon={ListChecks}
            onClick={selectAll}
          />
          {navigationActions.map(({ direction, labelKey, shortcut, icon }) => (
            <OverlayIconButton
              key={direction}
              label={t(labelKey)}
              shortcut={shortcut}
              disabled={!hasMatches}
              icon={icon}
              onClick={() => handleNavigate(direction)}
            />
          ))}
          <OverlayIconButton
            label={t('closeSearch')}
            shortcut="Escape"
            shortcutHint="Esc"
            icon={X}
            onClick={close}
          />
        </div>
      </search>
    </DirectoryOverlayBar>
  );
}
