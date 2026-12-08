import { useEffect, useMemo } from 'react';
import {
  hasOpenModal,
  useKeyboardShortcuts,
  type KeyboardShortcut,
} from '@renderer/shortcuts/useKeyboardShortcuts';
import type { DirectoryTabsStore } from './directory-tabs-store';

export function useTabShortcuts(tabsStore: DirectoryTabsStore) {
  useEffect(() => {
    return window.desktop.onWorkspaceCommand((command) => {
      if (hasOpenModal()) return;
      const state = tabsStore.getState();
      if (command === 'new-tab') {
        state.openEmptyTab();
      } else if (command === 'close-tab' && state.activeTabId !== null) {
        state.closeTab(state.activeTabId);
      }
    });
  }, [tabsStore]);

  const shortcuts = useMemo<KeyboardShortcut[]>(() => {
    const digitShortcuts = Array.from({ length: 9 }, (_, index) => {
      const key = String(index + 1);
      const select = () => {
        const state = tabsStore.getState();
        if (state.tabs.length === 0) return;
        const targetIndex = index === 8 ? state.tabs.length - 1 : index;
        state.activateTabByIndex(targetIndex);
      };
      return [
        { key, ctrlKey: true, allowInEditable: true, onTrigger: select },
        { key, metaKey: true, allowInEditable: true, onTrigger: select },
      ];
    }).flat();

    return [
      {
        key: 'Tab',
        ctrlKey: true,
        allowInEditable: true,
        onTrigger: () => tabsStore.getState().activateAdjacentTab(1),
      },
      {
        key: 'Tab',
        ctrlKey: true,
        shiftKey: true,
        allowInEditable: true,
        onTrigger: () => tabsStore.getState().activateAdjacentTab(-1),
      },
      ...digitShortcuts,
    ];
  }, [tabsStore]);

  useKeyboardShortcuts(shortcuts);
}
