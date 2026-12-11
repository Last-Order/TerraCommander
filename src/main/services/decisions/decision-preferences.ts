import { app } from 'electron';
import log from 'electron-log/main';
import Store from 'electron-store';
import { z } from 'zod';
import { DecisionError } from '@main/decisions';
import {
  decisionContextFields,
  defaultDecisionContextFields,
  defaultDecisionSelectionThreshold,
  maxDecisionSelectionThreshold,
  minDecisionSelectionThreshold,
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

export const decisionSelectionThresholdSchema = z
  .number()
  .finite()
  .min(minDecisionSelectionThreshold)
  .max(maxDecisionSelectionThreshold)
  .transform((value) => Math.round(value * 100) / 100);

export interface DecisionPreferenceValues {
  readonly contextFields: DecisionContextField[];
  readonly confirmBeforeSelect: boolean;
  readonly selectionThreshold: number;
}

interface StoredDecisionPreferences {
  contextFields?: unknown;
  confirmBeforeSelect?: unknown;
  selectionThreshold?: unknown;
}

/** Persists user preferences for decision-model context fields, confirmation, and confidence threshold. */
export class DecisionPreferences {
  private readonly store: Store<StoredDecisionPreferences>;
  private contextFields: DecisionContextField[] = [...defaultDecisionContextFields];
  private confirmBeforeSelect = true;
  private selectionThreshold = defaultDecisionSelectionThreshold;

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

      const savedThreshold = decisionSelectionThresholdSchema.safeParse(
        this.store.get('selectionThreshold'),
      );
      if (savedThreshold.success) this.selectionThreshold = savedThreshold.data;
    } catch {
      log.warn('Could not read saved decision preferences');
    }
  }

  get(): DecisionPreferenceValues {
    return {
      contextFields: [...this.contextFields],
      confirmBeforeSelect: this.confirmBeforeSelect,
      selectionThreshold: this.selectionThreshold,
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

  setSelectionThreshold(value: number): DecisionPreferenceValues {
    const parsed = decisionSelectionThresholdSchema.safeParse(value);
    if (!parsed.success) throw new DecisionError('InvalidArgument');
    try {
      this.store.set('selectionThreshold', parsed.data);
    } catch (error) {
      log.warn('Could not save decision selectionThreshold preference');
      throw new DecisionError('PersistenceFailed', error);
    }
    this.selectionThreshold = parsed.data;
    return this.get();
  }
}
