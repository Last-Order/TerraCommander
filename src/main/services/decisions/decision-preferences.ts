import { app } from 'electron';
import log from 'electron-log/main';
import Store from 'electron-store';
import { z } from 'zod';
import { DecisionError } from '@main/decisions';
import {
  decisionContextFields,
  defaultDecisionContextFields,
  type DecisionContextField,
} from '@shared/decisions';

const contextFieldSchema = z.enum(decisionContextFields);

export const decisionContextFieldsSchema = z
  .array(contextFieldSchema)
  .max(decisionContextFields.length)
  .transform((fields) => {
    const selected = new Set(fields);
    return decisionContextFields.filter((field) => selected.has(field));
  });

export const decisionConfirmBeforeSelectSchema = z.boolean();

export interface DecisionPreferenceValues {
  readonly contextFields: DecisionContextField[];
  readonly confirmBeforeSelect: boolean;
}

interface StoredDecisionPreferences {
  contextFields?: unknown;
  confirmBeforeSelect?: unknown;
}

/** Persists user preferences for decision-model context fields and pre-run confirmation. */
export class DecisionPreferences {
  private readonly store: Store<StoredDecisionPreferences>;
  private contextFields: DecisionContextField[] = [...defaultDecisionContextFields];
  private confirmBeforeSelect = true;

  constructor() {
    this.store = new Store<StoredDecisionPreferences>({
      cwd: app.getPath('userData'),
      name: 'decision-preferences',
      clearInvalidConfig: true,
    });

    try {
      const savedFields = decisionContextFieldsSchema.safeParse(this.store.get('contextFields'));
      if (savedFields.success) this.contextFields = savedFields.data;

      const savedConfirm = decisionConfirmBeforeSelectSchema.safeParse(
        this.store.get('confirmBeforeSelect'),
      );
      if (savedConfirm.success) this.confirmBeforeSelect = savedConfirm.data;
    } catch {
      log.warn('Could not read saved decision preferences');
    }
  }

  get(): DecisionPreferenceValues {
    return {
      contextFields: [...this.contextFields],
      confirmBeforeSelect: this.confirmBeforeSelect,
    };
  }

  setContextFields(fields: readonly DecisionContextField[]): DecisionPreferenceValues {
    const parsed = decisionContextFieldsSchema.safeParse(fields);
    if (!parsed.success) throw new DecisionError('InvalidArgument');
    try {
      this.store.set('contextFields', parsed.data);
    } catch (error) {
      log.warn('Could not save decision contextFields preference');
      throw new DecisionError('PersistenceFailed', error);
    }
    this.contextFields = parsed.data;
    return this.get();
  }

  setConfirmBeforeSelect(value: boolean): DecisionPreferenceValues {
    const parsed = decisionConfirmBeforeSelectSchema.safeParse(value);
    if (!parsed.success) throw new DecisionError('InvalidArgument');
    try {
      this.store.set('confirmBeforeSelect', parsed.data);
    } catch (error) {
      log.warn('Could not save decision confirmBeforeSelect preference');
      throw new DecisionError('PersistenceFailed', error);
    }
    this.confirmBeforeSelect = parsed.data;
    return this.get();
  }
}
