import { notifications } from '@mantine/notifications';
import { useEffect, useRef, useState, type DragEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { errorKey } from '@renderer/storage/storage-client';
import { useStorageWorkspace } from '@renderer/storage/storage-workspace-context';
import { useStorageTaskQueue } from '@renderer/storage/tasks/storage-task-queue-context';
import type { PasteEntriesResponse } from '@shared/tasks';
import { useCurrentDirectory } from '../current-directory-context';
import type { DirectoryRow } from '../directory-types';
import type { DirectoryTransferConflictModal } from '../modals/DirectoryEntryModals';
import { useDirectoryListing, useDirectoryListingStore } from '../state/directory-listing-context';
import { useEntryBusy } from '../state/useDirectoryEffects';
import {
  buildLocalPathsDropRequest,
  canDropLocalFilesIntoDirectory,
  hasExternalFileDrag,
  resolveLocalFileDropTarget,
  type LocalFileDropTarget,
} from './directory-upload';

const uploadErrorNotification = 'directory-upload-error';

interface DirectoryUploadOptions {
  blocked: boolean;
}

interface UploadConflictState {
  confirmationId: string;
  conflicts?: readonly string[] | undefined;
  busy: boolean;
}

type HoveredDropTarget = { kind: 'current-directory' } | { kind: 'folder'; locator: string };

function toHoveredDropTarget(target: LocalFileDropTarget | null): HoveredDropTarget | null {
  if (target === null) return null;
  if (target.kind === 'current-directory') return target;
  return { kind: 'folder', locator: target.entry.ref.locator };
}

function isSameHoveredDropTarget(
  left: HoveredDropTarget | null,
  right: HoveredDropTarget | null,
): boolean {
  if (left === right) return true;
  if (!left || !right || left.kind !== right.kind) return false;
  return (
    left.kind === 'current-directory' || (right.kind === 'folder' && left.locator === right.locator)
  );
}

function resolveActiveDropTarget({
  hoveredTarget,
  hoveredFolderRow,
  hoveredFolderBusy,
  canDropLocalFiles,
  disabled,
}: {
  hoveredTarget: HoveredDropTarget | null;
  hoveredFolderRow: DirectoryRow | undefined;
  hoveredFolderBusy: boolean;
  canDropLocalFiles: boolean;
  disabled: boolean;
}): LocalFileDropTarget | null {
  if (disabled || hoveredTarget === null) return null;
  if (hoveredTarget.kind === 'current-directory') {
    return canDropLocalFiles ? hoveredTarget : null;
  }
  if (
    !hoveredFolderRow ||
    !canDropLocalFilesIntoDirectory(hoveredFolderRow.entry, () => hoveredFolderBusy)
  ) {
    return null;
  }
  return {
    kind: 'folder',
    entry: hoveredFolderRow.entry,
    name: hoveredFolderRow.name,
  };
}

function closestRowElement(target: EventTarget | null): HTMLTableRowElement | null {
  if (target instanceof Element) return target.closest<HTMLTableRowElement>('tr[data-index]');
  if (target instanceof Node) {
    return target.parentElement?.closest<HTMLTableRowElement>('tr[data-index]') ?? null;
  }
  return null;
}

export function useDirectoryUpload({ blocked }: DirectoryUploadOptions) {
  const { t } = useTranslation(['storage', 'errors']);
  const { directoryEffects, onAuthRequired } = useStorageWorkspace();
  const queue = useStorageTaskQueue();
  const listingStore = useDirectoryListingStore();
  const {
    ref: parent,
    provider,
    path: directoryPath,
    ancestors: targetAncestors,
    canDropLocalFiles,
  } = useCurrentDirectory();
  const [pending, setPending] = useState(false);
  const [hoveredTarget, setHoveredTarget] = useState<HoveredDropTarget | null>(null);
  const [conflict, setConflict] = useState<UploadConflictState | null>(null);
  const activeRef = useRef(true);
  const pendingConfirmationIdRef = useRef<string | null>(null);
  const disabled = blocked || pending;

  const hoveredFolderLocator =
    !disabled && hoveredTarget?.kind === 'folder' ? hoveredTarget.locator : null;
  const hoveredFolderRow = useDirectoryListing((state) => {
    if (hoveredFolderLocator === null) return undefined;
    const index = state.getRowIndexByLocator().get(hoveredFolderLocator);
    return index !== undefined ? state.rows[index] : undefined;
  });
  const hoveredFolderBusy = useEntryBusy(hoveredFolderRow?.entry.ref);
  const activeDropTarget = resolveActiveDropTarget({
    hoveredTarget,
    hoveredFolderRow,
    hoveredFolderBusy,
    canDropLocalFiles,
    disabled,
  });

  useEffect(() => {
    activeRef.current = true;
    return () => {
      activeRef.current = false;
      const pendingId = pendingConfirmationIdRef.current;
      pendingConfirmationIdRef.current = null;
      if (pendingId !== null) {
        void queue.cancelTransferConfirmation(pendingId).catch(() => {});
      }
    };
  }, [queue]);

  const handleFailure = (failure: unknown) => {
    const code = errorKey(failure);
    if (code !== 'cancelled') {
      notifications.show({
        id: uploadErrorNotification,
        color: 'red',
        message: t(`errors:${code}`),
      });
    }
    if (code === 'authRequired') onAuthRequired();
  };

  const startTransfer = async (run: () => Promise<PasteEntriesResponse>) => {
    setPending(true);
    try {
      const response = await run();
      if (!activeRef.current) {
        if (response.status === 'conflict') {
          void queue.cancelTransferConfirmation(response.confirmationId).catch(() => {});
        }
        return;
      }
      if (response.status === 'rejected') {
        const message = {
          'self-containment': t('pasteSelfContainmentError'),
          'permission-denied': t('errors:permissionDenied'),
          unsupported: t('errors:unsupported'),
        }[response.reason];
        notifications.show({
          id: uploadErrorNotification,
          color: 'red',
          message,
        });
        return;
      }
      if (response.status === 'conflict') {
        const previousId = pendingConfirmationIdRef.current;
        if (previousId !== null && previousId !== response.confirmationId) {
          void queue.cancelTransferConfirmation(previousId).catch(() => {});
        }
        pendingConfirmationIdRef.current = response.confirmationId;
        setConflict({
          confirmationId: response.confirmationId,
          conflicts: response.conflicts,
          busy: false,
        });
      }
    } catch (failure) {
      if (activeRef.current) handleFailure(failure);
    } finally {
      if (activeRef.current) setPending(false);
    }
  };

  const confirmConflict = () => {
    if (!conflict || conflict.busy) return;
    const { confirmationId } = conflict;
    pendingConfirmationIdRef.current = null;
    setConflict((current) => (current ? { ...current, busy: true } : null));
    void queue
      .confirmTransfer(confirmationId)
      .catch((failure: unknown) => {
        if (activeRef.current) handleFailure(failure);
      })
      .finally(() => {
        if (activeRef.current) setConflict(null);
      });
  };

  const cancelConflict = () => {
    if (!conflict) return;
    const { confirmationId } = conflict;
    if (pendingConfirmationIdRef.current === confirmationId) {
      pendingConfirmationIdRef.current = null;
    }
    setConflict(null);
    void queue.cancelTransferConfirmation(confirmationId).catch(() => {});
  };

  const transferConflict: DirectoryTransferConflictModal | null = conflict
    ? {
        busy: conflict.busy,
        conflicts: conflict.conflicts,
        confirmLabel: t(provider === 'local' ? 'overwriteAndCopy' : 'overwriteAndUpload'),
        onConfirm: confirmConflict,
        onCancel: cancelConflict,
      }
    : null;

  const resolveDropTarget = (target: EventTarget | null): LocalFileDropTarget | null => {
    const rowElement = closestRowElement(target);
    const hoveredRow = rowElement
      ? listingStore.getState().rows[Number(rowElement.dataset.index)]
      : undefined;
    return resolveLocalFileDropTarget({
      hoveredRow,
      canDropInCurrentDirectory: canDropLocalFiles,
      isBusy: (ref) => directoryEffects.isBusy(ref),
      disabled,
    });
  };

  const updateHoveredTarget = (next: LocalFileDropTarget | null) => {
    const nextHovered = toHoveredDropTarget(next);
    setHoveredTarget((current) =>
      isSameHoveredDropTarget(current, nextHovered) ? current : nextHovered,
    );
  };

  const dropZoneProps = {
    onDragEnter: (event: DragEvent<HTMLElement>) => {
      if (!hasExternalFileDrag(event.dataTransfer.types)) return;
      event.preventDefault();
      const target = resolveDropTarget(event.target);
      event.dataTransfer.dropEffect = target ? 'copy' : 'none';
      updateHoveredTarget(target);
    },
    onDragOver: (event: DragEvent<HTMLElement>) => {
      if (!hasExternalFileDrag(event.dataTransfer.types)) return;
      event.preventDefault();
      const target = resolveDropTarget(event.target);
      event.dataTransfer.dropEffect = target ? 'copy' : 'none';
      updateHoveredTarget(target);
    },
    onDragLeave: (event: DragEvent<HTMLElement>) => {
      const { currentTarget, relatedTarget } = event;
      if (!(relatedTarget instanceof Node && currentTarget.contains(relatedTarget))) {
        setHoveredTarget(null);
      }
    },
    onDrop: (event: DragEvent<HTMLElement>) => {
      if (!hasExternalFileDrag(event.dataTransfer.types)) return;
      event.preventDefault();
      event.stopPropagation();
      const target = resolveDropTarget(event.target);
      setHoveredTarget(null);
      if (!target) return;
      const paths = Array.from(event.dataTransfer.files)
        .map((file) => queue.getPathForFile(file))
        .filter((path) => path.length > 0);
      if (paths.length === 0) return;
      const request = buildLocalPathsDropRequest({
        target,
        parent,
        directoryPath,
        targetAncestors,
        paths,
      });
      void startTransfer(() => queue.transferFromLocalPaths(request));
    },
  };

  return {
    disabled,
    dropTarget: activeDropTarget,
    dropTargetFolderLocator:
      activeDropTarget?.kind === 'folder' ? activeDropTarget.entry.ref.locator : null,
    dropZoneProps,
    transferConflict,
    uploadFile: () =>
      startTransfer(() =>
        queue.transferFromLocalDialog({
          targetParent: parent,
          targetDirectoryPath: directoryPath,
          kind: 'file',
          targetAncestors,
        }),
      ),
    uploadFolder: () =>
      startTransfer(() =>
        queue.transferFromLocalDialog({
          targetParent: parent,
          targetDirectoryPath: directoryPath,
          kind: 'directory',
          targetAncestors,
        }),
      ),
  };
}

export type DirectoryUpload = ReturnType<typeof useDirectoryUpload>;
