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

type AiSelectPhase =
  | { readonly kind: 'idle' }
  | { readonly kind: 'preparing'; readonly token: number }
  | { readonly kind: 'confirming'; readonly pending: PendingAiSelectionConfirmation }
  | { readonly kind: 'running'; readonly requestId: string };

interface UseDirectoryAiSelectOptions {
  opened: boolean;
  rows: readonly DirectoryRow[];
  enabled: boolean;
  onOpen: () => void;
  onClose: () => void;
  onApplySelection: (locators: readonly string[], primaryLocator: string | null) => void;
}

async function fetchPreflightState() {
  const [profilesSnapshot, confirmBeforeSelect, contextFields] = await Promise.all([
    resultOf(window.desktop.decisions.getProfiles()),
    resultOf(window.desktop.settings.get('decisions.confirmBeforeSelect')),
    resultOf(window.desktop.settings.get('decisions.contextFields')),
  ]);
  const activeProfile =
    profilesSnapshot.profiles.find((item) => item.id === profilesSnapshot.activeProfileId) ?? null;
  return { activeProfile, confirmBeforeSelect, contextFields };
}

export function useDirectoryAiSelect({
  opened,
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
  const mountedRef = useRef(true);
  const prepareTokenRef = useRef(0);
  const phaseRef = useRef<AiSelectPhase>({ kind: 'idle' });

  const [phase, setPhase] = useState<AiSelectPhase>({ kind: 'idle' });
  const [query, setQuery] = useState('');
  const [mode, setMode] = useState<AiSelectionMode>('replace');
  const [feedback, setFeedback] = useState<AiSelectFeedback>({ kind: 'idle' });
  const [undoSnapshot, setUndoSnapshot] = useState<PreviousSelectionSnapshot | null>(null);

  const transition = useCallback((next: AiSelectPhase) => {
    phaseRef.current = next;
    setPhase(next);
  }, []);

  const cancelRunningRequest = useCallback(() => {
    const current = phaseRef.current;
    if (current.kind !== 'running') return;
    void window.desktop.decisions.cancelSelection(current.requestId);
  }, []);

  const resetActivity = useCallback(() => {
    cancelRunningRequest();
    if (phaseRef.current.kind !== 'idle') {
      transition({ kind: 'idle' });
    }
  }, [cancelRunningRequest, transition]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      cancelRunningRequest();
    };
  }, [cancelRunningRequest]);

  const open = useCallback(() => {
    if (!enabled) return;
    onOpen();
    setFeedback((previous) => (previous.kind === 'error' ? { kind: 'idle' } : previous));
    inputRef.current?.focus({ preventScroll: true });
    inputRef.current?.select();
  }, [enabled, onOpen]);

  const close = useCallback(() => {
    if (!opened) return;
    resetActivity();
    onClose();
  }, [opened, resetActivity, onClose]);

  const changeQuery = useCallback(
    (nextQuery: string) => {
      setQuery(nextQuery);
      if (phaseRef.current.kind === 'confirming') {
        transition({ kind: 'idle' });
      }
      setFeedback((previous) => (previous.kind === 'idle' ? previous : { kind: 'idle' }));
    },
    [transition],
  );

  const changeMode = useCallback((nextMode: AiSelectionMode) => {
    setMode(nextMode);
  }, []);

  const cancel = useCallback(() => {
    if (phaseRef.current.kind !== 'running') return;
    resetActivity();
  }, [resetActivity]);

  const executeSelection = useCallback(
    async (
      trimmedQuery: string,
      effectiveMode: AiSelectionMode,
      candidates: readonly DecisionSelectionEntry[],
      previousSnapshot: PreviousSelectionSnapshot,
    ) => {
      const requestId = crypto.randomUUID();
      transition({ kind: 'running', requestId });
      setFeedback({ kind: 'idle' });

      const isStillActive = () =>
        mountedRef.current &&
        phaseRef.current.kind === 'running' &&
        phaseRef.current.requestId === requestId;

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

        if (!isStillActive()) return;
        transition({ kind: 'idle' });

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
        if (!isStillActive()) return;
        transition({ kind: 'idle' });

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
      }
    },
    [directoryLabel, listingStore, onApplySelection, t, transition],
  );

  const submit = useCallback(async () => {
    if (!enabled || phaseRef.current.kind !== 'idle') return;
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

    const token = ++prepareTokenRef.current;
    transition({ kind: 'preparing', token });

    const isStillPreparing = () =>
      mountedRef.current &&
      phaseRef.current.kind === 'preparing' &&
      phaseRef.current.token === token;

    try {
      const { activeProfile, confirmBeforeSelect, contextFields } = await fetchPreflightState();
      if (!isStillPreparing()) return;

      if (!activeProfile) {
        transition({ kind: 'idle' });
        setFeedback({ kind: 'unconfigured' });
        return;
      }

      if (confirmBeforeSelect) {
        transition({
          kind: 'confirming',
          pending: {
            query: trimmed,
            effectiveMode,
            candidates,
            previousSnapshot,
            profile: activeProfile,
            contextFields,
          },
        });
        return;
      }

      await executeSelection(trimmed, effectiveMode, candidates, previousSnapshot);
    } catch (failure) {
      if (!isStillPreparing()) return;
      transition({ kind: 'idle' });
      setFeedback({ kind: 'error', message: t(`errors:${errorKey(failure)}`) });
    }
  }, [enabled, query, listingStore, rows, mode, executeSelection, t, transition]);

  const confirmPendingSelection = useCallback(
    async (dontAskAgain: boolean) => {
      if (phaseRef.current.kind !== 'confirming') return;
      const { pending } = phaseRef.current;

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
    [mutateGlobal, executeSelection],
  );

  const dismissPendingConfirmation = useCallback(() => {
    if (phaseRef.current.kind !== 'confirming') return;
    transition({ kind: 'idle' });
    inputRef.current?.focus({ preventScroll: true });
  }, [transition]);

  const undo = useCallback(() => {
    if (!undoSnapshot || phaseRef.current.kind !== 'idle') return;
    const latestEntries = listingStore.getState().entries;
    const restored = undoSnapshot.locators.filter((locator) => latestEntries.has(locator));
    const primary =
      undoSnapshot.primaryLocator !== null && restored.includes(undoSnapshot.primaryLocator)
        ? undoSnapshot.primaryLocator
        : (restored[0] ?? null);
    onApplySelection(restored, primary);
    setUndoSnapshot(null);
    setFeedback({ kind: 'idle' });
  }, [undoSnapshot, listingStore, onApplySelection]);

  const busy = phase.kind === 'running';
  const pendingConfirmation = phase.kind === 'confirming' ? phase.pending : null;

  const handleEscape = useCallback(() => {
    if (phaseRef.current.kind === 'running') {
      cancel();
    } else {
      close();
    }
  }, [cancel, close]);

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
    canUndo: undoSnapshot !== null && phase.kind === 'idle',
    pendingConfirmation,
    open,
    close,
    resetActivity,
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
