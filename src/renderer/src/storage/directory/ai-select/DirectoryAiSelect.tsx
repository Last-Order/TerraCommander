import {
  ActionIcon,
  Button,
  Checkbox,
  Loader,
  Stack,
  Text,
  TextInput,
  Transition,
  type MantineTransition,
} from '@mantine/core';
import { useReducedMotion } from '@mantine/hooks';
import {
  CornerDownLeft,
  ListChecks,
  ListFilter,
  ListPlus,
  Sparkles,
  Square,
  Undo2,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useCallback, useState, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { AppDialog, AppDialogContent } from '@renderer/components/AppDialog';
import {
  decisionContextFieldLabel,
  decisionModelName,
  decisionProviderLabel,
} from '@renderer/decisions/decision-labels';
import type { AiSelectionMode } from './directory-ai-select';
import type {
  DirectoryAiSelectController,
  PendingAiSelectionConfirmation,
} from './useDirectoryAiSelect';
import listingClasses from '../DirectoryListing.module.css';
import classes from './DirectoryAiSelect.module.css';

const overlayTransition: MantineTransition = {
  in: { opacity: 1, transform: 'translateY(0)' },
  out: { opacity: 0, transform: 'translateY(-4px)' },
  transitionProperty: 'opacity, transform',
};

const iconSize = 14;
const toggleIconSize = 15;
const actionButtonSize = 24;

function isSubmitEvent(event: KeyboardEvent<HTMLInputElement>): boolean {
  return (
    event.key === 'Enter' &&
    !event.nativeEvent.isComposing &&
    !event.shiftKey &&
    !event.altKey &&
    !event.ctrlKey &&
    !event.metaKey
  );
}

interface BarIconButtonProps {
  label: string;
  shortcut?: string;
  disabled?: boolean;
  pressed?: boolean;
  className?: string | undefined;
  icon: LucideIcon;
  iconSize?: number;
  onClick: () => void;
}

function BarIconButton({
  label,
  shortcut,
  disabled = false,
  pressed,
  className,
  icon: Icon,
  iconSize: size = iconSize,
  onClick,
}: BarIconButtonProps) {
  return (
    <ActionIcon
      size={actionButtonSize}
      variant="subtle"
      color="gray"
      className={className}
      disabled={disabled}
      aria-pressed={pressed}
      aria-label={label}
      aria-keyshortcuts={shortcut}
      title={shortcut ? `${label} (${shortcut})` : label}
      onClick={onClick}
    >
      <Icon size={size} strokeWidth={1.5} aria-hidden="true" />
    </ActionIcon>
  );
}

interface AiSelectConfirmDialogProps {
  pending: PendingAiSelectionConfirmation;
  onCancel: () => void;
  onConfirm: (dontAskAgain: boolean) => void;
}

function AiSelectConfirmDialog({ pending, onCancel, onConfirm }: AiSelectConfirmDialogProps) {
  const { t } = useTranslation(['storage', 'common']);
  const { t: td } = useTranslation('decisions');
  const [dontAskAgain, setDontAskAgain] = useState(false);

  const fieldNames = [
    td('contextFieldName'),
    ...pending.contextFields.map((field) => decisionContextFieldLabel(field, td)),
  ].join(td('contextFieldSeparator'));

  return (
    <AppDialog opened variant="compact" title={t('aiSelectConfirmTitle')} onClose={onCancel}>
      <AppDialogContent
        footer={
          <>
            <Button variant="default" onClick={onCancel}>
              {t('common:cancel')}
            </Button>
            <Button data-autofocus onClick={() => onConfirm(dontAskAgain)}>
              {t('aiSelectConfirmRun')}
            </Button>
          </>
        }
      >
        <Stack gap="sm">
          <Text size="sm">
            {t('aiSelectConfirmMessage', {
              count: pending.candidates.length,
              model: decisionModelName(pending.profile.model),
              provider: decisionProviderLabel(pending.profile.provider),
            })}
          </Text>
          <Text size="xs" c="dimmed">
            {t('aiSelectConfirmFields', { fields: fieldNames })}
          </Text>
          <Checkbox
            size="xs"
            checked={dontAskAgain}
            label={t('aiSelectDontAskAgain')}
            onChange={(event) => setDontAskAgain(event.currentTarget.checked)}
          />
        </Stack>
      </AppDialogContent>
    </AppDialog>
  );
}

interface DirectoryAiSelectProps {
  controller: DirectoryAiSelectController;
  hasSelection: boolean;
}

export function DirectoryAiSelect({ controller, hasSelection }: DirectoryAiSelectProps) {
  const { t } = useTranslation('storage');
  const reduceMotion = useReducedMotion();
  const {
    opened,
    inputRef,
    query,
    mode,
    busy,
    feedback,
    canUndo,
    pendingConfirmation,
    close,
    changeQuery,
    changeMode,
    submit,
    confirmPendingSelection,
    dismissPendingConfirmation,
    cancel,
    undo,
    openSettings,
  } = controller;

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

  const handleModeSelect = (nextMode: AiSelectionMode) => {
    changeMode(nextMode);
    focusInput();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (!isSubmitEvent(event)) return;
    event.preventDefault();
    void submit();
  };

  const effectiveMode: AiSelectionMode = mode === 'refine' && !hasSelection ? 'replace' : mode;
  const hasError = feedback.kind === 'error';

  let statusText = '';
  let statusEmpty = false;
  if (busy) {
    statusText = t('aiSelectRunning');
  } else if (feedback.kind === 'success') {
    statusText = `${feedback.matchedCount}/${feedback.evaluatedCount}`;
  } else if (feedback.kind === 'empty') {
    statusText = t('aiSelectNoMatches');
    statusEmpty = true;
  }

  return (
    <>
      <Transition
        mounted={opened}
        duration={reduceMotion ? 0 : 160}
        exitDuration={reduceMotion ? 0 : 120}
        timingFunction="ease-out"
        transition={overlayTransition}
      >
        {(styles) => (
          <div
            className={listingClasses.searchOverlay}
            data-directory-search
            style={styles}
            inert={!opened}
            aria-hidden={!opened || undefined}
          >
            <section
              className={classes.bar}
              data-error={hasError || undefined}
              aria-label={t('aiSelectTitle')}
            >
              <div className={classes.row}>
                <TextInput
                  ref={assignInputRef}
                  variant="unstyled"
                  size="xs"
                  className={classes.input}
                  aria-label={t('aiSelectInputLabel')}
                  aria-keyshortcuts="Control+Shift+F"
                  placeholder={t('aiSelectPlaceholder')}
                  leftSection={
                    busy ? (
                      <Loader size={13} />
                    ) : (
                      <Sparkles size={iconSize} strokeWidth={1.5} aria-hidden="true" />
                    )
                  }
                  leftSectionWidth={actionButtonSize}
                  leftSectionPointerEvents="none"
                  value={query}
                  disabled={busy}
                  onChange={(event) => changeQuery(event.currentTarget.value)}
                  onKeyDown={handleKeyDown}
                />

                {statusText && (
                  <output className={classes.status} data-empty={statusEmpty || undefined}>
                    {statusText}
                  </output>
                )}

                <div className={classes.toggles}>
                  <BarIconButton
                    label={t('aiSelectModeReplace')}
                    pressed={effectiveMode === 'replace'}
                    disabled={busy}
                    className={classes.toggle}
                    icon={ListChecks}
                    iconSize={toggleIconSize}
                    onClick={() => handleModeSelect('replace')}
                  />
                  <BarIconButton
                    label={t('aiSelectModeAdd')}
                    pressed={effectiveMode === 'add'}
                    disabled={busy}
                    className={classes.toggle}
                    icon={ListPlus}
                    iconSize={toggleIconSize}
                    onClick={() => handleModeSelect('add')}
                  />
                  <BarIconButton
                    label={t('aiSelectModeRefine')}
                    pressed={effectiveMode === 'refine'}
                    disabled={busy || !hasSelection}
                    className={classes.toggle}
                    icon={ListFilter}
                    iconSize={toggleIconSize}
                    onClick={() => handleModeSelect('refine')}
                  />
                </div>

                <span className={classes.divider} aria-hidden="true" />

                <div className={classes.actions}>
                  {busy ? (
                    <BarIconButton
                      label={t('aiSelectCancel')}
                      shortcut="Esc"
                      icon={Square}
                      onClick={cancel}
                    />
                  ) : (
                    <BarIconButton
                      label={t('aiSelectSubmit')}
                      shortcut="Enter"
                      disabled={query.trim().length === 0}
                      icon={CornerDownLeft}
                      onClick={() => void submit()}
                    />
                  )}
                  <BarIconButton
                    label={t('aiSelectUndo')}
                    disabled={!canUndo}
                    icon={Undo2}
                    onClick={undo}
                  />
                  <BarIconButton
                    label={t('aiSelectClose')}
                    shortcut="Esc"
                    icon={X}
                    onClick={close}
                  />
                </div>
              </div>

              {feedback.kind === 'unconfigured' && (
                <div className={classes.notice}>
                  <span className={classes.noticeText}>{t('aiSelectNotConfigured')}</span>
                  <Button size="compact-xs" variant="light" onClick={openSettings}>
                    {t('aiSelectOpenSettings')}
                  </Button>
                </div>
              )}

              {feedback.kind === 'error' && (
                <div className={classes.notice} data-error="true" role="alert">
                  <span className={classes.noticeText}>{feedback.message}</span>
                </div>
              )}

              {feedback.kind === 'success' && feedback.partialComparison && (
                <div className={classes.notice}>
                  <span className={classes.noticeText}>{t('aiSelectPartialComparisonNotice')}</span>
                </div>
              )}
            </section>
          </div>
        )}
      </Transition>

      {pendingConfirmation && (
        <AiSelectConfirmDialog
          pending={pendingConfirmation}
          onCancel={dismissPendingConfirmation}
          onConfirm={(dontAskAgain) => void confirmPendingSelection(dontAskAgain)}
        />
      )}
    </>
  );
}
