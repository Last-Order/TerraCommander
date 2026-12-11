import { ActionIcon, Transition, type MantineTransition } from '@mantine/core';
import { useReducedMotion } from '@mantine/hooks';
import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import listingClasses from './DirectoryListing.module.css';

const overlayTransition: MantineTransition = {
  in: { opacity: 1, transform: 'translateY(0)' },
  out: { opacity: 0, transform: 'translateY(-4px)' },
  transitionProperty: 'opacity, transform',
};

export const OVERLAY_ICON_SIZE = 14;
export const OVERLAY_TOGGLE_ICON_SIZE = 15;
export const OVERLAY_ACTION_BUTTON_SIZE = 24;

interface DirectoryOverlayBarProps {
  opened: boolean;
  children: ReactNode;
}

export function DirectoryOverlayBar({ opened, children }: DirectoryOverlayBarProps) {
  const reduceMotion = useReducedMotion();

  return (
    <Transition
      mounted={opened}
      duration={reduceMotion ? 0 : 160}
      exitDuration={reduceMotion ? 0 : 120}
      timingFunction="ease-out"
      transition={overlayTransition}
    >
      {(styles) => (
        <div
          className={listingClasses.overlay}
          data-directory-overlay
          style={styles}
          inert={!opened}
          aria-hidden={!opened || undefined}
        >
          {children}
        </div>
      )}
    </Transition>
  );
}

interface OverlayIconButtonProps {
  label: string;
  shortcut?: string | undefined;
  shortcutHint?: string | undefined;
  disabled?: boolean | undefined;
  pressed?: boolean | undefined;
  className?: string | undefined;
  icon: LucideIcon;
  iconSize?: number | undefined;
  onClick: () => void;
}

export function OverlayIconButton({
  label,
  shortcut,
  shortcutHint = shortcut,
  disabled = false,
  pressed,
  className,
  icon: Icon,
  iconSize = OVERLAY_ICON_SIZE,
  onClick,
}: OverlayIconButtonProps) {
  return (
    <ActionIcon
      size={OVERLAY_ACTION_BUTTON_SIZE}
      variant="subtle"
      color="gray"
      className={className}
      disabled={disabled}
      aria-pressed={pressed}
      aria-label={label}
      aria-keyshortcuts={shortcut}
      title={shortcutHint ? `${label} (${shortcutHint})` : label}
      onClick={onClick}
    >
      <Icon size={iconSize} strokeWidth={1.5} aria-hidden="true" />
    </ActionIcon>
  );
}
