import { Menu } from '@mantine/core';
import type { ReactNode } from 'react';

export interface ContextMenuPosition {
  x: number;
  y: number;
}

interface ContextMenuProps {
  position: ContextMenuPosition | null;
  anchorKey?: string | undefined;
  onClose: () => void;
  children: ReactNode;
}

export function ContextMenu({ position, anchorKey, onClose, children }: ContextMenuProps) {
  return (
    <Menu
      opened={position !== null}
      onChange={(opened) => {
        if (!opened) onClose();
      }}
      position="bottom-start"
      floatingStrategy="fixed"
      hideDetached={false}
      preventPositionChangeWhenVisible={false}
      transitionProps={{ duration: 0 }}
    >
      <Menu.Target>
        <div
          key={position ? `${anchorKey ?? ''}:${position.x}:${position.y}` : 'closed'}
          style={{
            position: 'fixed',
            left: position?.x ?? 0,
            top: position?.y ?? 0,
            width: 0,
            height: 0,
            pointerEvents: 'none',
          }}
        />
      </Menu.Target>
      <Menu.Dropdown>{children}</Menu.Dropdown>
    </Menu>
  );
}
