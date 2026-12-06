import { defaultRangeExtractor, useVirtualizer, type Range } from '@tanstack/react-virtual';
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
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
  pinnedLocators: readonly string[];
  viewportCommand: DirectoryViewportCommand | null;
  onViewportCommandHandled: (seq: number) => void;
}

export function useDirectoryVirtualizer({
  rows,
  getRowIndexByLocator,
  scrollElement,
  pinnedLocators,
  viewportCommand,
  onViewportCommandHandled,
}: UseDirectoryVirtualizerOptions) {
  const tableRef = useRef<HTMLTableElement>(null);
  const enabled = rows.length > 100;
  const [scrollMargin, setScrollMargin] = useState(0);
  const [scrollPadding, setScrollPadding] = useState<DirectoryScrollPadding>({ start: 0, end: 0 });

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
    setScrollPadding((previous) =>
      previous.start === next.start && previous.end === next.end ? previous : next,
    );
    return next;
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

  useLayoutEffect(() => {
    if (viewportCommand === null) return;
    const targetIndex = getRowIndexByLocator().get(viewportCommand.locator) ?? -1;
    if (targetIndex < 0) {
      onViewportCommandHandled(viewportCommand.seq);
      return;
    }
    if (enabled) {
      virtualizer.scrollToIndex(targetIndex, { align: viewportCommand.align });
    }
    const row = tableRef.current?.querySelector<HTMLTableRowElement>(
      `tr[data-index="${targetIndex}"]`,
    );
    if (!enabled) {
      row?.scrollIntoView({
        block: viewportCommand.align === 'center' ? 'center' : 'nearest',
        inline: 'nearest',
      });
    }
    if (viewportCommand.focus) {
      row?.querySelector<HTMLButtonElement>('button')?.focus({ preventScroll: true });
    }
    onViewportCommandHandled(viewportCommand.seq);
  }, [viewportCommand, getRowIndexByLocator, enabled, virtualizer, onViewportCommandHandled]);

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
    syncScrollPadding,
  };
}
