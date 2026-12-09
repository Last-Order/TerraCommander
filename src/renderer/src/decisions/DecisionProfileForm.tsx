import { ActionIcon, Button, NativeSelect, PasswordInput, Stack, TextInput } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { AlertCircle, Check, CheckCircle2, PlugZap } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { AppDialogContent } from '@renderer/components/AppDialog';
import type {
  DecisionCatalog,
  DecisionFieldDescriptor,
  DecisionModelId,
  DecisionProfileAttributes,
  DecisionProfileSecrets,
  DecisionProfilesSnapshot,
  DecisionProfileSummary,
  DecisionProviderDescriptor,
  DecisionProviderId,
} from '@shared/decisions';
import { errorKey, resultOf } from '../storage/storage-client';
import {
  decisionFieldLabel,
  decisionFieldPlaceholder,
  decisionModelName,
  decisionProviderLabel,
  suggestDecisionProfileName,
} from './decision-labels';
import classes from './DecisionProfileForm.module.css';

const decisionFormNotification = 'decision-profile-form-notification';

type TestStatus = { kind: 'idle' } | { kind: 'success' } | { kind: 'error'; message: string };

interface DecisionProfileFormProps {
  catalog: DecisionCatalog;
  existingNames: readonly string[];
  editing?: DecisionProfileSummary | undefined;
  onCancel: () => void;
  onSaved: (snapshot: DecisionProfilesSnapshot) => void;
}

function initialAttributes(
  provider: DecisionProviderDescriptor,
  editing: DecisionProfileSummary | undefined,
): DecisionProfileAttributes {
  const result: DecisionProfileAttributes = {};
  for (const field of provider.fields) {
    if (field.secret) continue;
    const saved = editing?.attributes[field.key];
    result[field.key] = saved ?? '';
  }
  return result;
}

export function DecisionProfileForm({
  catalog,
  existingNames,
  editing,
  onCancel,
  onSaved,
}: DecisionProfileFormProps) {
  const { t } = useTranslation(['decisions', 'common', 'errors']);
  const defaultModel =
    catalog.models.find((item) => item.id === editing?.model) ?? catalog.models[0]!;
  const defaultProviderId =
    editing?.provider ??
    defaultModel.providers.find((id) => catalog.providers.some((item) => item.id === id)) ??
    catalog.providers[0]!.id;
  const defaultProvider =
    catalog.providers.find((item) => item.id === defaultProviderId) ?? catalog.providers[0]!;

  const [modelId, setModelId] = useState<DecisionModelId>(defaultModel.id);
  const [providerId, setProviderId] = useState<DecisionProviderId>(defaultProvider.id);

  const model = catalog.models.find((item) => item.id === modelId) ?? defaultModel;
  const availableProviders = catalog.providers.filter((item) => model.providers.includes(item.id));
  const provider =
    availableProviders.find((item) => item.id === providerId) ??
    availableProviders[0] ??
    defaultProvider;

  const [name, setName] = useState(
    () => editing?.name ?? suggestDecisionProfileName(model.id, provider.id, existingNames),
  );
  const [nameEdited, setNameEdited] = useState(Boolean(editing));
  const [attributes, setAttributes] = useState<DecisionProfileAttributes>(() =>
    initialAttributes(provider, editing),
  );
  const [secrets, setSecrets] = useState<DecisionProfileSecrets>({});
  const [submitting, setSubmitting] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testStatus, setTestStatus] = useState<TestStatus>({ kind: 'idle' });

  const busy = submitting || testing;

  function showError(failure: unknown) {
    notifications.show({
      id: decisionFormNotification,
      color: 'red',
      message: t(`errors:${errorKey(failure)}`),
    });
  }

  function handleModelChange(nextModelId: DecisionModelId) {
    const nextModel = catalog.models.find((item) => item.id === nextModelId);
    if (!nextModel) return;
    setModelId(nextModel.id);

    const nextProviders = catalog.providers.filter((item) => nextModel.providers.includes(item.id));
    const nextProvider =
      nextProviders.find((item) => item.id === provider.id) ?? nextProviders[0] ?? provider;

    if (nextProvider.id !== provider.id) {
      setProviderId(nextProvider.id);
      setAttributes(initialAttributes(nextProvider, undefined));
      setSecrets({});
    }
    setTestStatus({ kind: 'idle' });
    if (!nameEdited) {
      setName(suggestDecisionProfileName(nextModel.id, nextProvider.id, existingNames));
    }
  }

  function handleProviderChange(nextProviderId: DecisionProviderId) {
    const nextProvider = availableProviders.find((item) => item.id === nextProviderId);
    if (!nextProvider) return;
    setProviderId(nextProvider.id);
    setAttributes(initialAttributes(nextProvider, undefined));
    setSecrets({});
    setTestStatus({ kind: 'idle' });
    if (!nameEdited) {
      setName(suggestDecisionProfileName(model.id, nextProvider.id, existingNames));
    }
  }

  function buildAttributesPayload(): DecisionProfileAttributes {
    const payload: DecisionProfileAttributes = {};
    for (const field of provider.fields) {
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

  function buildSecretsPayload(): DecisionProfileSecrets {
    const payload: DecisionProfileSecrets = {};
    for (const field of provider.fields) {
      if (!field.secret) continue;
      const value = secrets[field.key];
      if (value !== undefined && value.trim().length > 0) {
        payload[field.key] = value.trim();
      }
    }
    return payload;
  }

  const canTestConnection = provider.fields.every((field) => {
    if (!field.required) return true;
    if (field.secret) {
      const hasInput = (secrets[field.key]?.trim().length ?? 0) > 0;
      const hasSaved = editing?.configuredSecrets.includes(field.key) ?? false;
      return hasInput || hasSaved;
    }
    const value = attributes[field.key];
    return typeof value === 'string' ? value.trim().length > 0 : value !== undefined;
  });

  async function handleTestConnection() {
    if (!canTestConnection || busy) return;
    setTesting(true);
    setTestStatus({ kind: 'idle' });
    try {
      const nextAttributes = buildAttributesPayload();
      const nextSecrets = buildSecretsPayload();
      await resultOf(
        window.desktop.decisions.testConnection({
          model: model.id,
          provider: provider.id,
          attributes: nextAttributes,
          ...(Object.keys(nextSecrets).length > 0 ? { secrets: nextSecrets } : {}),
          ...(editing ? { profileId: editing.id } : {}),
        }),
      );
      setTestStatus({ kind: 'success' });
    } catch (failure) {
      setTestStatus({ kind: 'error', message: t(`errors:${errorKey(failure)}`) });
    } finally {
      setTesting(false);
    }
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setSubmitting(true);
    try {
      const nextAttributes = buildAttributesPayload();
      const nextSecrets = buildSecretsPayload();
      const resolvedName =
        name.trim() ||
        editing?.name ||
        suggestDecisionProfileName(model.id, provider.id, existingNames);
      const snapshot = editing
        ? await resultOf(
            window.desktop.decisions.updateProfile({
              id: editing.id,
              name: resolvedName,
              attributes: nextAttributes,
              ...(Object.keys(nextSecrets).length > 0 ? { secrets: nextSecrets } : {}),
            }),
          )
        : await resultOf(
            window.desktop.decisions.createProfile({
              name: resolvedName,
              model: model.id,
              provider: provider.id,
              attributes: nextAttributes,
              ...(Object.keys(nextSecrets).length > 0 ? { secrets: nextSecrets } : {}),
              activate: true,
            }),
          );
      onSaved(snapshot);
    } catch (failure) {
      showError(failure);
    } finally {
      setSubmitting(false);
    }
  }

  const inlineTestFieldIndex = provider.fields.length - 1;

  function renderTestButton() {
    const succeeded = testStatus.kind === 'success';
    const label = succeeded ? t('testDraftSuccess') : t('testConnection');
    return (
      <ActionIcon
        type="button"
        variant="subtle"
        color={succeeded ? 'teal' : 'gray'}
        size="input-sm"
        className={classes.testButton}
        loading={testing}
        disabled={!canTestConnection || submitting}
        aria-label={label}
        title={label}
        onClick={() => void handleTestConnection()}
      >
        {succeeded ? (
          <Check size={16} strokeWidth={1.75} aria-hidden="true" />
        ) : (
          <PlugZap size={16} strokeWidth={1.5} aria-hidden="true" />
        )}
      </ActionIcon>
    );
  }

  function renderTestStatus() {
    if (testStatus.kind === 'success') {
      return (
        <span className={classes.testStatus} data-kind="success" aria-live="polite">
          <CheckCircle2 size={14} strokeWidth={1.75} aria-hidden="true" />
          <span>{t('testDraftSuccess')}</span>
        </span>
      );
    }
    if (testStatus.kind === 'error') {
      return (
        <span className={classes.testStatus} role="alert">
          <AlertCircle size={14} strokeWidth={1.75} aria-hidden="true" />
          <span>{testStatus.message}</span>
        </span>
      );
    }
    return null;
  }

  function renderField(field: DecisionFieldDescriptor, index: number) {
    const label = decisionFieldLabel(field, t);
    const hasSavedSecret = editing?.configuredSecrets.includes(field.key) ?? false;
    const placeholder = decisionFieldPlaceholder(field, hasSavedSecret, t);
    const attachTestAction = index === inlineTestFieldIndex;

    const inputControl = field.secret ? (
      <PasswordInput
        className={attachTestAction ? classes.fieldInput : undefined}
        label={label}
        required={field.required && !hasSavedSecret}
        placeholder={placeholder}
        value={secrets[field.key] ?? ''}
        disabled={busy}
        data-autofocus={index === 0 || undefined}
        onChange={(event) => {
          const value = event.currentTarget.value;
          setSecrets((previous) => ({ ...previous, [field.key]: value }));
          setTestStatus({ kind: 'idle' });
        }}
      />
    ) : (
      <TextInput
        className={attachTestAction ? classes.fieldInput : undefined}
        label={label}
        required={field.required}
        placeholder={placeholder}
        value={typeof attributes[field.key] === 'string' ? String(attributes[field.key]) : ''}
        disabled={busy}
        data-autofocus={index === 0 || undefined}
        onChange={(event) => {
          const next = event.currentTarget.value;
          setAttributes((previous) => ({ ...previous, [field.key]: next }));
          setTestStatus({ kind: 'idle' });
        }}
      />
    );

    if (!attachTestAction) {
      return <div key={field.key}>{inputControl}</div>;
    }

    return (
      <div key={field.key}>
        <div className={classes.fieldWithAction}>
          {inputControl}
          {renderTestButton()}
        </div>
        {renderTestStatus()}
      </div>
    );
  }

  return (
    <AppDialogContent
      onSubmit={(event) => void handleSubmit(event)}
      footer={
        <>
          <Button variant="default" disabled={busy} onClick={onCancel}>
            {t('common:cancel')}
          </Button>
          <Button type="submit" loading={submitting} disabled={testing}>
            {editing ? t('common:save') : t('common:create')}
          </Button>
        </>
      }
    >
      <Stack gap="sm">
        <NativeSelect
          label={t('modelLabel')}
          value={model.id}
          disabled={busy || Boolean(editing)}
          onChange={(event) => handleModelChange(event.currentTarget.value as DecisionModelId)}
          data={catalog.models.map((item) => ({
            value: item.id,
            label: `${decisionModelName(item.id)} (${item.id})`,
          }))}
        />

        <NativeSelect
          label={t('providerLabel')}
          value={provider.id}
          disabled={busy || Boolean(editing)}
          onChange={(event) =>
            handleProviderChange(event.currentTarget.value as DecisionProviderId)
          }
          data={availableProviders.map((item) => ({
            value: item.id,
            label: decisionProviderLabel(item.id),
          }))}
        />

        {provider.fields.map((field, index) => renderField(field, index))}

        {provider.fields.length === 0 && (
          <div>
            {renderTestButton()}
            {renderTestStatus()}
          </div>
        )}

        <TextInput
          label={t('nameLabel')}
          placeholder={t('namePlaceholder')}
          value={name}
          disabled={busy}
          data-autofocus={provider.fields.length === 0 || undefined}
          onChange={(event) => {
            setName(event.currentTarget.value);
            setNameEdited(true);
          }}
        />
      </Stack>
    </AppDialogContent>
  );
}
