import { KeyRound } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { CredentialTypeDescriptor } from '@shared/credentials';
import { credentialTypeDescription, credentialTypeOptionLabel } from './credential-labels';
import classes from './CredentialTypePicker.module.css';

interface CredentialTypePickerProps {
  types: readonly CredentialTypeDescriptor[];
  onSelect: (descriptor: CredentialTypeDescriptor) => void;
}

export function CredentialTypePicker({ types, onSelect }: CredentialTypePickerProps) {
  const { t } = useTranslation('credentials');

  return (
    <div className={classes.picker} aria-label={t('chooseTypePrompt')}>
      <ul className={classes.options}>
        {types.map((item) => (
          <li key={item.type}>
            <button type="button" className={classes.option} onClick={() => onSelect(item)}>
              <span className={classes.icon} aria-hidden="true">
                <KeyRound size={18} strokeWidth={1.75} />
              </span>
              <span className={classes.text}>
                <span className={classes.name}>{credentialTypeOptionLabel(item.type, t)}</span>
                <span className={classes.description}>
                  {credentialTypeDescription(item.type, t)}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
