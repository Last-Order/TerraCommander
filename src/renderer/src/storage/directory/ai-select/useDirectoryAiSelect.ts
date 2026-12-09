import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSWRConfig } from 'swr';
import { settingCacheKey } from '@renderer/settings/useSetting';
import { useKeyboardShortcuts } from '@renderer/shortcuts/useKeyboardShortcuts';
import { errorKey, resultOf, StorageBrowserError } from '@renderer/storage/storage-client';
import { useStorageWorkspace } from '@renderer/storage/storage-workspace-context';
import type {
  DecisionContextField,
  DecisionProfileSummary,
  DecisionSelectionEntry,
} from '@shared/decisions';
import { useCurrentDirectory } from '../current-directory-context';
import type { DirectoryRow } from '../directory-types';
import { useDirectoryListingStore } from '../state/directory-listing-context';
import {
  collectAiSelectionEntries,
  mergeAiSelectionResult,
  type AiSelectionMode,
} from './directory-ai-select';

type AiSelectFeedback =
  | { kind: 'idle' }
  | {
      kind: 'success';
      matchedCount: number;
      evaluatedCount: number;
      partialComparison: boolean;
    }
  | { kind: 'empty' }
  | { kind: 'unconfigured' }
  | { kind: 'error'; message: string };

interface PreviousSelectionSnapshot {
  readonly locators: readonly string[];
  readonly primaryLocator: string | null;
}

export interface PendingAiSelectionConfirmation {
  readonly query: string;
  readonly effectiveMode: AiSelectionMode;
  readonly candidates: readonly DecisionSelectionEntry[];
  readonly previousSnapshot: PreviousSelectionSnapshot;
  readonly profile: DecisionProfileSummary;
  readonly contextFields: readonly DecisionContextField[];
}

interface UseDirectoryAiSelectOptions {
  rows: readonly DirectoryRow[];
  enabled: boolean;
  onOpen?: () => void;
  onClose?: () => void;
  onApplySelection: (locators: readonly string[], primaryLocator: string | null) => void;
}

export function useDirectoryAiSelect({
  rows,
  enabled,
  onOpen,
  onClose,
  onApplySelection,
}: UseDirectoryAiSelectOptions) {
  const { t } = useTranslation(['storage', 'errors']);
  const { mutate: mutateGlobal } = useSWRConfig();
  const { path: directoryLabel } = useCurrentDirectory();
  const { openAiSettings } = useStorageWorkspace();
  const listingStore = useDirectoryListingStore();

  const inputRef = useRef<HTMLInputElement>(null);
  const activeRequestIdRef = useRef<string | null>(null);
  const preparingRef = useRef(false);
  const mountedRef = useRef(true);

  const [opened, setOpened] = useState(false);
  const [query, setQuery] = useState('');
  const [mode, setMode] = useState<AiSelectionMode>('replace');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<AiSelectFeedback>({ kind: 'idle' });
  const [undoSnapshot, setUndoSnapshot] = useState<PreviousSelectionSnapshot | null>(null);
  const [pendingConfirmation, setPendingConfirmation] =
    useState<PendingAiSelectionConfirmation | null>(null);

  const cancelActiveRequest = useCallback(() => {
    const requestId = activeRequestIdRef.current;
    if (!requestId) return;
    activeRequestIdRef.current = null;
    void window.desktop.decisions.cancelSelection(requestId);
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      cancelActiveRequest();
    };
  }, [cancelActiveRequest]);

  const open = useCallback(() => {
    if (!enabled) return;
    onOpen?.();
    setOpened(true);
    setFeedback((previous) => (previous.kind === 'error' ? { kind: 'idle' } : previous));
    inputRef.current?.focus({ preventScroll: true });
    inputRef.current?.select();
  }, [enabled, onOpen]);

  const close = useCallback(() => {
    if (!opened) return;
    cancelActiveRequest();
    setPendingConfirmation(null);
    setBusy(false);
    setOpened(false);
    onClose?.();
  }, [opened, cancelActiveRequest, onClose]);

  const changeQuery = useCallback((nextQuery: string) => {
    setQuery(nextQuery);
    setPendingConfirmation(null);
    setFeedback((previous) => (previous.kind === 'idle' ? previous : { kind: 'idle' }));
  }, []);

  const changeMode = useCallback((nextMode: AiSelectionMode) => {
    setMode(nextMode);
  }, []);

  const cancel = useCallback(() => {
    if (!busy) return;
    cancelActiveRequest();
    setBusy(false);
  }, [busy, cancelActiveRequest]);

  const executeSelection = useCallback(
    async (
      trimmedQuery: string,
      effectiveMode: AiSelectionMode,
      candidates: readonly DecisionSelectionEntry[],
      previousSnapshot: PreviousSelectionSnapshot,
    ) => {
      const requestId = crypto.randomUUID();
      activeRequestIdRef.current = requestId;
      setBusy(true);
      setFeedback({ kind: 'idle' });

      try {
        const result = await resultOf(
          window.desktop.decisions.selectEntries({
            requestId,
            query: trimmedQuery,
            directoryLabel,
            entries: candidates,
            currentTimeIso: new Date().toISOString(),
            timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          }),
        );

        if (!mountedRef.current || activeRequestIdRef.current !== requestId) return;
        activeRequestIdRef.current = null;

        const latestState = listingStore.getState();
        const merged = mergeAiSelectionResult(
          effectiveMode,
          latestState.selectedLocators,
          result,
          latestState.entries,
        );

        if (merged.matchedCount === 0) {
          setFeedback({ kind: 'empty' });
          return;
        }

        setUndoSnapshot(previousSnapshot);
        onApplySelection(merged.nextLocators, merged.primaryLocator);
        setFeedback({
          kind: 'success',
          matchedCount: merged.matchedCount,
          evaluatedCount: result.evaluatedCount,
          partialComparison: !result.globalComparisonPreserved,
        });
      } catch (failure) {
        if (!mountedRef.current || activeRequestIdRef.current !== requestId) return;
        activeRequestIdRef.current = null;

        if (failure instanceof StorageBrowserError && failure.code === 'Cancelled') {
          return;
        }
        if (
          failure instanceof StorageBrowserError &&
          failure.code === 'DecisionProfileNotConfigured'
        ) {
          setFeedback({ kind: 'unconfigured' });
          return;
        }
        setFeedback({ kind: 'error', message: t(`errors:${errorKey(failure)}`) });
      } finally {
        if (mountedRef.current && activeRequestIdRef.current === null) {
          setBusy(false);
        }
      }
    },
    [directoryLabel, listingStore, onApplySelection, t],
  );

  const submit = useCallback(async () => {
    if (!enabled || busy || preparingRef.current || pendingConfirmation !== null) return;
    const trimmed = query.trim();
    if (!trimmed) return;

    const currentState = listingStore.getState();
    const effectiveMode: AiSelectionMode =
      mode === 'refine' && currentState.selectedLocators.size === 0 ? 'replace' : mode;
    const candidates = collectAiSelectionEntries(
      rows,
      currentState.selectedLocators,
      effectiveMode,
    );
    if (candidates.length === 0) {
      setFeedback({ kind: 'empty' });
      return;
    }

    const previousSnapshot: PreviousSelectionSnapshot = {
      locators: [...currentState.selectedLocators],
      primaryLocator: currentState.activeLocator ?? currentState.anchorLocator,
    };

    preparingRef.current = true;
    try {
      const [profilesSnapshot, confirmBeforeSelect, contextFields] = await Promise.all([
        resultOf(window.desktop.decisions.getProfiles()),
        resultOf(window.desktop.settings.get('decisions.confirmBeforeSelect')),
        resultOf(window.desktop.settings.get('decisions.contextFields')),
      ]);
      if (!mountedRef.current) return;

      const activeProfile =
        profilesSnapshot.profiles.find((item) => item.id === profilesSnapshot.activeProfileId) ??
        null;
      if (!activeProfile) {
        setFeedback({ kind: 'unconfigured' });
        return;
      }

      if (confirmBeforeSelect) {
        setPendingConfirmation({
          query: trimmed,
          effectiveMode,
          candidates,
          previousSnapshot,
          profile: activeProfile,
          contextFields,
        });
        return;
      }

      await executeSelection(trimmed, effectiveMode, candidates, previousSnapshot);
    } catch (failure) {
      if (!mountedRef.current) return;
      setFeedback({ kind: 'error', message: t(`errors:${errorKey(failure)}`) });
    } finally {
      preparingRef.current = false;
    }
  }, [enabled, busy, pendingConfirmation, query, listingStore, rows, mode, executeSelection, t]);

  const confirmPendingSelection = useCallback(
    async (dontAskAgain: boolean) => {
      if (!pendingConfirmation) return;
      const pending = pendingConfirmation;
      setPendingConfirmation(null);

      if (dontAskAgain) {
        void (async () => {
          try {
            const saved = await resultOf(
              window.desktop.settings.set('decisions.confirmBeforeSelect', false),
            );
            await mutateGlobal(settingCacheKey('decisions.confirmBeforeSelect'), saved, {
              revalidate: false,
            });
          } catch {
            // Keep running the confirmed selection even if preference persistence fails.
          }
        })();
      }

      await executeSelection(
        pending.query,
        pending.effectiveMode,
        pending.candidates,
        pending.previousSnapshot,
      );
    },
    [pendingConfirmation, mutateGlobal, executeSelection],
  );

  const dismissPendingConfirmation = useCallback(() => {
    setPendingConfirmation(null);
    inputRef.current?.focus({ preventScroll: true });
  }, []);

  const undo = useCallback(() => {
    if (!undoSnapshot || busy) return;
    const latestEntries = listingStore.getState().entries;
    const restored = undoSnapshot.locators.filter((locator) => latestEntries.has(locator));
    const primary =
      undoSnapshot.primaryLocator !== null && restored.includes(undoSnapshot.primaryLocator)
        ? undoSnapshot.primaryLocator
        : (restored[0] ?? null);
    onApplySelection(restored, primary);
    setUndoSnapshot(null);
    setFeedback({ kind: 'idle' });
  }, [undoSnapshot, busy, listingStore, onApplySelection]);

  const handleEscape = useCallback(() => {
    if (busy) {
      cancel();
    } else {
      close();
    }
  }, [busy, cancel, close]);

  useKeyboardShortcuts([
    {
      key: 'f',
      ctrlKey: true,
      shiftKey: true,
      allowInEditable: true,
      enabled,
      onTrigger: open,
    },
    ...(opened && pendingConfirmation === null
      ? [{ key: 'Escape', allowInEditable: true, onTrigger: handleEscape }]
      : []),
  ]);

  return {
    opened,
    inputRef,
    query,
    mode,
    busy,
    feedback,
    canUndo: undoSnapshot !== null && !busy,
    pendingConfirmation,
    open,
    close,
    changeQuery,
    changeMode,
    submit,
    confirmPendingSelection,
    dismissPendingConfirmation,
    cancel,
    undo,
    openSettings: openAiSettings,
  };
}

export type DirectoryAiSelectController = ReturnType<typeof useDirectoryAiSelect>;
