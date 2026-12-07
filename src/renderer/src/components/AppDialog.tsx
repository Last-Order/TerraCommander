import { Modal, type ModalProps } from '@mantine/core';
import type { FormEventHandler, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import classes from './AppDialog.module.css';

export type AppDialogVariant = 'compact' | 'panel' | 'wizard' | 'workspace';

const dialogSizes: Record<AppDialogVariant, string> = {
  compact: '27.5rem',
  panel: '36rem',
  wizard: '36rem',
  workspace: '50rem',
};

const variantClasses: Record<AppDialogVariant, string | undefined> = {
  compact: classes.compact,
  panel: classes.panel,
  wizard: classes.wizard,
  workspace: classes.workspace,
};

export interface AppDialogProps extends Omit<
  ModalProps,
  'size' | 'padding' | 'classNames' | 'xOffset' | 'yOffset'
> {
  variant: AppDialogVariant;
}

export function AppDialog({
  variant,
  centered = true,
  closeButtonProps,
  ...props
}: AppDialogProps) {
  const { t } = useTranslation('common');
  const contentClassName = [classes.content, variantClasses[variant]].filter(Boolean).join(' ');

  return (
    <Modal
      {...props}
      centered={centered}
      size={dialogSizes[variant]}
      padding={0}
      xOffset="clamp(1rem, 4vw, 3rem)"
      yOffset="clamp(1rem, 4dvh, 3rem)"
      closeButtonProps={{ 'aria-label': t('close'), ...closeButtonProps }}
      classNames={{
        content: contentClassName,
        header: classes.header,
        title: classes.title,
        body: classes.body,
      }}
    />
  );
}

export interface AppDialogContentProps {
  children: ReactNode;
  footer?: ReactNode;
  onSubmit?: FormEventHandler<HTMLFormElement> | undefined;
}

export function AppDialogContent({ children, footer, onSubmit }: AppDialogContentProps) {
  const content = (
    <>
      <div className={classes.stepBody}>{children}</div>
      {footer && <div className={classes.stepFooter}>{footer}</div>}
    </>
  );

  if (onSubmit) {
    return (
      <form className={classes.step} onSubmit={onSubmit}>
        {content}
      </form>
    );
  }

  return <div className={classes.step}>{content}</div>;
}
