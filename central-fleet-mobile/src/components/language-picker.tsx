import { Segmented } from './ui';
import { LANGUAGES, t, useLanguage, type Language } from '../i18n';
import { chooseLanguage } from '../i18n/storage';

/** English / Français for this app's screens. Saved on the phone; the whole app redraws at once. */
export function LanguagePicker({ disabled }: { disabled?: boolean }) {
  const language = useLanguage();
  return <Segmented<Language> label={t('App language')} value={language} disabled={disabled}
    options={LANGUAGES.map(item => ({ value: item.value, label: item.label }))} onChange={next => void chooseLanguage(next)} />;
}
