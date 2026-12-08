import { defaultRangeExtractor, useVirtualizer, type Range } from '@tanstack/react-virtual';
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { DirectoryRow, DirectoryViewportCommand } from '../directory-types';
import {
  resolveDirectoryPageStep,
  resolveDirectoryScrollPadding,
  type DirectoryScrollPadding,
} from './directory-navigation';

const estimatedRowHeight = 36;
const emptyPinnedIndexes: readonly number[] = [];

function parsePixelValue(value: string): number {
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

interface UseDirectoryVirtualizerOptions {
  rows: readonly DirectoryRow[];
  getRowIndexByLocator: () => ReadonlyMap<string, number>;
  scrollElement: HTMLDivElement | null;
  activeLocator: string | null;
  pinnedLocators: readonly string[];
  subscribeViewportRequests: (listener: (command: DirectoryViewportCommand) => void) => () => void;
}

export function useDirectoryVirtualizer({
  rows,
  getRowIndexByLocator,
  scrollElement,
  activeLocator,
  pinnedLocators,
  subscribeViewportRequests,
}: UseDirectoryVirtualizerOptions) {
  const tableRef = useRef<HTMLTableElement>(null);
  const enabled = rows.length > 100;
  const [scrollMargin, setScrollMargin] = useState(0);
  const [scrollPadding, setScrollPadding] = useState<DirectoryScrollPadding>({ start: 0, end: 0 });
  const scrollPaddingRef = useRef<DirectoryScrollPadding>({ start: 0, end: 0 });
  const pendingCommandRef = useRef<DirectoryViewportCommand | null>(null);

  const pinnedIndexes = useMemo(() => {
    if (pinnedLocators.length === 0) return emptyPinnedIndexes;
    const rowIndexByLocator = getRowIndexByLocator();
    const indexes: number[] = [];
    for (const locator of pinnedLocators) {
      const index = rowIndexByLocator.get(locator);
      if (index !== undefined) indexes.push(index);
    }
    return indexes;
  }, [pinnedLocators, getRowIndexByLocator]);

  const rangeExtractor = useCallback(
    (range: Range) => {
      // Keep active, target, and dragged rows mounted even when scrolled out of view.
      const indexes = new Set(defaultRangeExtractor(range));
      for (const index of pinnedIndexes) indexes.add(index);
      return [...indexes].sort((a, b) => a - b);
    },
    [pinnedIndexes],
  );

  // oxlint-disable-next-line react/incompatible-library -- React Compiler is not enabled in this app.
  const virtualizer = useVirtualizer<HTMLDivElement, HTMLTableRowElement>({
    count: rows.length,
    getScrollElement: () => scrollElement,
    getItemKey: useCallback((index) => rows[index]?.entry.ref.locator ?? index, [rows]),
    estimateSize: () => estimatedRowHeight,
    overscan: 8,
    enabled,
    scrollMargin,
    scrollPaddingStart: scrollPadding.start,
    scrollPaddingEnd: scrollPadding.end,
    rangeExtractor,
  });

  const readScrollPadding = useCallback((): DirectoryScrollPadding => {
    if (!scrollElement) return { start: 0, end: 0 };
    const style = getComputedStyle(scrollElement);
    return resolveDirectoryScrollPadding({
      viewportHeight: scrollElement.clientHeight,
      headerHeight: tableRef.current?.tHead?.offsetHeight ?? 0,
      scrollPaddingStart: parsePixelValue(style.scrollPaddingTop),
      scrollPaddingEnd: parsePixelValue(style.scrollPaddingBottom),
      rowHeight: estimatedRowHeight,
    });
  }, [scrollElement]);

  const syncScrollPadding = useCallback(() => {
    const next = readScrollPadding();
    const changed =
      scrollPaddingRef.current.start !== next.start || scrollPaddingRef.current.end !== next.end;
    scrollPaddingRef.current = next;
    if (changed) {
      setScrollPadding(next);
    }
    return changed;
  }, [readScrollPadding]);

  useLayoutEffect(() => {
    const table = tableRef.current;
    const scroll = scrollElement;
    if (!enabled || !table?.tHead || !scroll) return;

    const header = table.tHead;
    const measureOffset = () => {
      setScrollMargin(
        header.getBoundingClientRect().bottom -
          scroll.getBoundingClientRect().top +
          scroll.scrollTop,
      );
      syncScrollPadding();
    };

    const resizeObserver = new ResizeObserver(measureOffset);
    const observeTargets = () => {
      resizeObserver.disconnect();
      resizeObserver.observe(scroll);
      resizeObserver.observe(header);
      // Siblings above the table can change the list's offset without resizing the viewport.
      for (const sibling of scroll.children) {
        if (sibling === table) break;
        resizeObserver.observe(sibling);
      }
    };

    observeTargets();
    measureOffset();

    const mutationObserver = new MutationObserver(() => {
      observeTargets();
      measureOffset();
    });
    mutationObserver.observe(scroll, { childList: true });

    return () => {
      mutationObserver.disconnect();
      resizeObserver.disconnect();
    };
  }, [enabled, scrollElement, syncScrollPadding]);

  const executeViewportCommand = useCallback(
    (command: DirectoryViewportCommand, allowDefer: boolean) => {
      const targetIndex = getRowIndexByLocator().get(command.locator) ?? -1;
      if (targetIndex < 0) return;

      const findRow = () =>
        tableRef.current?.querySelector<HTMLTableRowElement>(`tr[data-index="${targetIndex}"]`) ??
        null;

      if (allowDefer && enabled && syncScrollPadding()) {
        pendingCommandRef.current = command;
        return;
      }

      if (allowDefer && enabled && command.focus && !findRow()) {
        pendingCommandRef.current = command;
        return;
      }

      if (enabled) {
        virtualizer.scrollToIndex(targetIndex, { align: command.align });
      }
      const row = findRow();
      if (!enabled) {
        row?.scrollIntoView({
          block: command.align === 'center' ? 'center' : 'nearest',
          inline: 'nearest',
        });
      }
      if (command.focus) {
        row?.querySelector<HTMLButtonElement>('button')?.focus({ preventScroll: true });
      }
    },
    [enabled, getRowIndexByLocator, syncScrollPadding, virtualizer],
  );

  const onViewportRequest = useEffectEvent((command: DirectoryViewportCommand) => {
    pendingCommandRef.current = null;
    executeViewportCommand(command, true);
  });

  useEffect(() => subscribeViewportRequests(onViewportRequest), [subscribeViewportRequests]);

  useLayoutEffect(() => {
    const pending = pendingCommandRef.current;
    if (pending === null) return;
    pendingCommandRef.current = null;
    executeViewportCommand(pending, false);
  }, [rows, activeLocator, scrollPadding, executeViewportCommand]);

  const getPageStep = useCallback(() => {
    if (!scrollElement) return 10;
    return resolveDirectoryPageStep(
      scrollElement.clientHeight,
      readScrollPadding(),
      estimatedRowHeight,
    );
  }, [scrollElement, readScrollPadding]);

  return {
    tableRef,
    enabled,
    scrollMargin,
    virtualizer,
    getPageStep,
  };
}
