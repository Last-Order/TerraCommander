import { useEffect, useEffectEvent, useRef } from 'react';
import useSWR, { type KeyedMutator } from 'swr';
import type { AppSettingsMap, SettingKey } from '@shared/settings';
import { resultOf } from '../storage/storage-client';

export function settingCacheKey<K extends SettingKey>(key: K) {
  return ['settings', key] as const;
}

export function saveSettingOptimistically<K extends SettingKey>(
  key: K,
  value: AppSettingsMap[K],
  mutate: KeyedMutator<AppSettingsMap[K]>,
) {
  return mutate(resultOf(window.desktop.settings.set(key, value)), {
    optimisticData: value,
    rollbackOnError: true,
    populateCache: true,
    revalidate: false,
  });
}

interface UseSettingOptions {
  onError?: (failure: unknown) => void;
}

export function useSetting<K extends SettingKey>(key: K, options?: UseSettingOptions) {
  const onError = options?.onError;
  return useSWR(
    settingCacheKey(key),
    ([, settingKey]) => resultOf(window.desktop.settings.get(settingKey)),
    onError ? { revalidateOnMount: true, onError } : { revalidateOnMount: true },
  );
}

interface UseDebouncedSettingOptions<V> {
  delayMs?: number;
  onError: (failure: unknown) => void;
  onSaved?: (saved: V) => void;
}

export function useDebouncedSetting<K extends SettingKey>(
  key: K,
  { delayMs = 300, onError, onSaved }: UseDebouncedSettingOptions<AppSettingsMap[K]>,
) {
  type Value = AppSettingsMap[K];

  const { data: savedValue, error, isValidating, mutate } = useSetting(key, { onError });
  const mounted = useRef(false);
  const pendingValue = useRef<Value | undefined>(undefined);
  const dirty = useRef(false);
  const revision = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const inFlightRevisions = useRef(new Set<number>());

  function cancelPending() {
    clearTimeout(timer.current);
    timer.current = undefined;
  }

  function persist(value: Value, version: number) {
    if (!dirty.current || inFlightRevisions.current.has(version)) return;
    inFlightRevisions.current.add(version);
    void (async () => {
      try {
        const saved = await resultOf(window.desktop.settings.set(key, value));
        if (version !== revision.current) return;
        pendingValue.current = saved;
        dirty.current = false;
        void mutate(saved, { revalidate: false });
        if (mounted.current) {
          onSaved?.(saved);
        }
      } catch (failure) {
        if (mounted.current && version === revision.current) {
          onError(failure);
        }
      } finally {
        inFlightRevisions.current.delete(version);
      }
    })();
  }

  function flush() {
    cancelPending();
    if (pendingValue.current !== undefined) {
      persist(pendingValue.current, revision.current);
    }
  }

  const flushOnUnmount = useEffectEvent(() => {
    flush();
  });

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      flushOnUnmount();
    };
  }, []);

  function scheduleSave(next: Value, immediate = false) {
    const current = pendingValue.current ?? savedValue;
    if (current === next) {
      if (dirty.current && immediate) flush();
      return;
    }
    pendingValue.current = next;
    dirty.current = true;
    revision.current += 1;
    cancelPending();
    if (immediate) {
      flush();
    } else {
      timer.current = setTimeout(flush, delayMs);
    }
  }

  function discardPending() {
    cancelPending();
    pendingValue.current = savedValue;
    dirty.current = false;
  }

  function retry() {
    void mutate();
  }

  return {
    savedValue,
    loaded: savedValue !== undefined,
    loadFailed: Boolean(error) && savedValue === undefined && !isValidating,
    scheduleSave,
    cancelPending,
    flush,
    discardPending,
    retry,
  };
}
