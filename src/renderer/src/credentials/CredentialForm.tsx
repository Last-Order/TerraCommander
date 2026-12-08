import {
  Button,
  Checkbox,
  NumberInput,
  PasswordInput,
  Stack,
  Text,
  Textarea,
  TextInput,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { ArrowUpRight, Upload } from 'lucide-react';
import { useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { AppDialogContent } from '@renderer/components/AppDialog';
import type {
  CredentialAttributes,
  CredentialFieldDescriptor,
  CredentialProfileSummary,
  CredentialSecrets,
  CredentialTypeDescriptor,
} from '@shared/credentials';
import { errorKey, resultOf } from '../storage/storage-client';
import {
  credentialFieldLabel,
  credentialFieldPlaceholder,
  credentialTypeLabel,
} from './credential-labels';
import classes from './CredentialForm.module.css';

const credentialFormNotification = 'credential-form-notification';

interface CredentialFormProps {
  descriptor: CredentialTypeDescriptor;
  editing?: CredentialProfileSummary | undefined;
  lead?: ReactNode | undefined;
  submitLabel?: string | undefined;
  cancelLabel?: string | undefined;
  onBack?: (() => void) | undefined;
  onCancel?: (() => void) | undefined;
  onSaved: (profile: CredentialProfileSummary) => void;
}

function initialAttributes(
  descriptor: CredentialTypeDescriptor,
  editing: CredentialProfileSummary | undefined,
): CredentialAttributes {
  const result: CredentialAttributes = {};
  for (const field of descriptor.fields) {
    if (field.secret) continue;
    const saved = editing?.attributes[field.key];
    if (saved !== undefined) {
      result[field.key] = saved;
    } else if (field.kind === 'boolean') {
      result[field.key] = false;
    } else {
      result[field.key] = '';
    }
  }
  return result;
}

export function CredentialForm({
  descriptor,
  editing,
  lead,
  submitLabel,
  cancelLabel,
  onBack,
  onCancel,
  onSaved,
}: CredentialFormProps) {
  const { t } = useTranslation(['credentials', 'common', 'errors']);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(editing?.name ?? '');
  const [attributes, setAttributes] = useState<CredentialAttributes>(() =>
    initialAttributes(descriptor, editing),
  );
  const [secrets, setSecrets] = useState<CredentialSecrets>({});
  const [clearedSecrets, setClearedSecrets] = useState<Record<string, boolean>>({});
  const [submitting, setSubmitting] = useState(false);

  const inUse = (editing?.usedBy.length ?? 0) > 0;

  function showError(failure: unknown) {
    notifications.show({
      id: credentialFormNotification,
      color: 'red',
      message: t(`errors:${errorKey(failure)}`),
    });
  }

  async function openGoogleGuide() {
    try {
      await resultOf(window.desktop.openExternalLink('googleDriveSetupGuide'));
    } catch (failure) {
      showError(failure);
    }
  }

  async function handleJsonFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const content = await file.text();
      const parsed = await resultOf(
        window.desktop.credentials.parseImport(descriptor.type, content),
      );
      setAttributes((previous) => ({ ...previous, ...parsed.attributes }));
      if (parsed.secrets) {
        setSecrets((previous) => ({ ...previous, ...parsed.secrets }));
        setClearedSecrets({});
      }
      if (!name.trim() && parsed.suggestedName) {
        setName(parsed.suggestedName);
      }
      notifications.show({
        id: credentialFormNotification,
        color: 'teal',
        message: t('importSuccess'),
      });
    } catch (failure) {
      showError(failure);
    }
  }

  function buildAttributePayload(): CredentialAttributes {
    const payload: CredentialAttributes = {};
    for (const field of descriptor.fields) {
      if (field.secret) continue;
      const value = attributes[field.key];
      if (typeof value === 'string') {
        const trimmed = value.trim();
        if (trimmed.length > 0 || field.required) payload[field.key] = trimmed;
      } else if (value !== undefined) {
        payload[field.key] = value;
      }
    }
    return payload;
  }

  function buildSecretPayload(): CredentialSecrets {
    const payload: CredentialSecrets = {};
    for (const field of descriptor.fields) {
      if (!field.secret) continue;
      if (clearedSecrets[field.key]) {
        payload[field.key] = '';
        continue;
      }
      const value = secrets[field.key];
      if (value !== undefined && value.trim().length > 0) {
        payload[field.key] = value.trim();
      }
    }
    return payload;
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setSubmitting(true);
    try {
      const nextAttributes = buildAttributePayload();
      const nextSecrets = buildSecretPayload();
      let saved: CredentialProfileSummary;
      if (editing) {
        saved = await resultOf(
          window.desktop.credentials.update({
            id: editing.id,
            name: name.trim(),
            attributes: nextAttributes,
            ...(Object.keys(nextSecrets).length > 0 ? { secrets: nextSecrets } : {}),
          }),
        );
      } else {
        saved = await resultOf(
          window.desktop.credentials.create({
            name: name.trim(),
            type: descriptor.type,
            attributes: nextAttributes,
            ...(Object.keys(nextSecrets).length > 0 ? { secrets: nextSecrets } : {}),
          }),
        );
      }
      onSaved(saved);
    } catch (failure) {
      showError(failure);
    } finally {
      setSubmitting(false);
    }
  }

  function renderField(field: CredentialFieldDescriptor) {
    const label = credentialFieldLabel(field, t);
    const hasSavedSecret = editing?.configuredSecrets.includes(field.key) ?? false;
    const locked = Boolean(!field.secret && field.immutableWhenInUse && inUse);
    const placeholder = credentialFieldPlaceholder(field, hasSavedSecret, t);

    if (field.secret) {
      const willClear = Boolean(clearedSecrets[field.key]);
      return (
        <div key={field.key}>
          <PasswordInput
            label={label}
            required={field.required && !hasSavedSecret}
            placeholder={placeholder}
            value={secrets[field.key] ?? ''}
            disabled={submitting}
            onChange={(event) => {
              const value = event.currentTarget.value;
              setSecrets((previous) => ({ ...previous, [field.key]: value }));
              if (willClear && value.length > 0) {
                setClearedSecrets((previous) => ({ ...previous, [field.key]: false }));
              }
            }}
          />
          {editing && hasSavedSecret && !field.required && (
            <div className={classes.secretActions}>
              <Text size="xs" c="dimmed">
                {willClear ? t('secretWillBeCleared') : ''}
              </Text>
              <Button
                size="compact-xs"
                variant="subtle"
                color={willClear ? 'gray' : 'red'}
                disabled={submitting}
                onClick={() => {
                  const next = !willClear;
                  setClearedSecrets((previous) => ({ ...previous, [field.key]: next }));
                  if (next) setSecrets((previous) => ({ ...previous, [field.key]: '' }));
                }}
              >
                {willClear ? t('common:cancel') : t('clearSecret')}
              </Button>
            </div>
          )}
        </div>
      );
    }

    if (field.kind === 'boolean') {
      return (
        <Checkbox
          key={field.key}
          label={label}
          checked={Boolean(attributes[field.key])}
          disabled={submitting || locked}
          onChange={(event) => {
            const checked = event.currentTarget.checked;
            setAttributes((previous) => ({ ...previous, [field.key]: checked }));
          }}
        />
      );
    }

    if (field.kind === 'number') {
      const value = attributes[field.key];
      return (
        <NumberInput
          key={field.key}
          label={label}
          required={field.required}
          value={typeof value === 'number' ? value : ''}
          disabled={submitting || locked}
          onChange={(next) => {
            if (typeof next === 'number') {
              setAttributes((previous) => ({ ...previous, [field.key]: next }));
            }
          }}
        />
      );
    }

    if (field.kind === 'textarea') {
      const value = attributes[field.key];
      return (
        <Textarea
          key={field.key}
          label={label}
          required={field.required}
          placeholder={placeholder}
          value={typeof value === 'string' ? value : ''}
          disabled={submitting || locked}
          minRows={3}
          onChange={(event) => {
            const next = event.currentTarget.value;
            setAttributes((previous) => ({ ...previous, [field.key]: next }));
          }}
        />
      );
    }

    const value = attributes[field.key];
    return (
      <TextInput
        key={field.key}
        label={label}
        required={field.required}
        placeholder={placeholder}
        description={locked ? t('lockedFieldHint') : undefined}
        value={typeof value === 'string' ? value : ''}
        disabled={submitting || locked}
        onChange={(event) => {
          const next = event.currentTarget.value;
          setAttributes((previous) => ({ ...previous, [field.key]: next }));
        }}
      />
    );
  }

  return (
    <AppDialogContent
      onSubmit={(event) => void handleSubmit(event)}
      footer={
        <>
          {onBack && (
            <Button variant="subtle" color="gray" disabled={submitting} onClick={onBack}>
              {t('common:back')}
            </Button>
          )}
          {onCancel && (
            <Button variant="default" disabled={submitting} onClick={onCancel}>
              {cancelLabel ?? t('common:cancel')}
            </Button>
          )}
          <Button type="submit" loading={submitting}>
            {submitLabel ?? (editing ? t('common:save') : t('common:create'))}
          </Button>
        </>
      }
    >
      <Stack gap="sm">
        {lead}

        {descriptor.supportsJsonImport && !inUse && (
          <div className={classes.importRow}>
            <Text size="xs" c="dimmed">
              {credentialTypeLabel(descriptor.type, t)}
            </Text>
            <Button
              size="compact-sm"
              variant="light"
              leftSection={<Upload size={14} strokeWidth={1.75} aria-hidden="true" />}
              disabled={submitting}
              onClick={() => fileInputRef.current?.click()}
            >
              {t('importJson')}
            </Button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              className={classes.hiddenInput}
              onChange={(event) => void handleJsonFile(event)}
            />
          </div>
        )}

        <TextInput
          label={t('nameLabel')}
          placeholder={t('namePlaceholder')}
          required
          value={name}
          disabled={submitting}
          onChange={(event) => setName(event.currentTarget.value)}
        />

        {descriptor.fields.map((field) => renderField(field))}

        {descriptor.type === 'google-oauth-client' && (
          <div className={classes.guideBox}>
            <Text size="xs" fw={600} mb={4}>
              {t('googleGuideTitle')}
            </Text>
            <Text size="xs" c="dimmed">
              {t('googleGuideSteps')}
            </Text>
            <button
              type="button"
              className={classes.guideLink}
              disabled={submitting}
              onClick={() => void openGoogleGuide()}
            >
              <span>{t('googleGuideLink')}</span>
              <ArrowUpRight size={13} strokeWidth={1.6} aria-hidden="true" />
            </button>
          </div>
        )}
      </Stack>
    </AppDialogContent>
  );
}
