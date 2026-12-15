import { useState } from 'react';
import { formatNumberIN } from '../../lib/format';
import { ErrorMessage, FormField, ItemList, ItemRow, Loading, TextInput, useToast } from '../../ui';
import { copy } from '../../copy/en';
import { RatesSection } from '../rates/RatesSection';
import { AiSettingsSection } from './AiSettingsSection';
import { useSaveSetting, useSettings } from './api';
import { adminErrorMessage, parseSetting, SETTING_KEYS, type SettingKey } from './rules';

const t = copy.admin.settings;

export function SettingsTab() {
  const settings = useSettings();
  if (settings.isPending) return <Loading />;
  if (settings.isError) return <ErrorMessage message={copy.admin.loadError} onRetry={() => void settings.refetch()} />;
  return (
    <>
      <p className="ui-muted">{t.intro}</p>
      <ItemList label={t.caption}>
        {SETTING_KEYS.map((key) => (
          <SettingRow key={key} settingKey={key} current={settings.data} />
        ))}
      </ItemList>
      <RatesSection />
      <AiSettingsSection />
    </>
  );
}

function shown(key: SettingKey, value: number | null | undefined): string {
  if (value === null || value === undefined) return '';
  return key === 'ei_annual_commitment' ? formatNumberIN(value) : String(value);
}

function SettingRow({ settingKey, current }: { settingKey: SettingKey; current: Partial<Record<string, number | null>> }) {
  const item = t.items[settingKey];
  const save = useSaveSetting();
  const toast = useToast();
  const saved = shown(settingKey, current[settingKey]);
  const [text, setText] = useState(saved);
  const [error, setError] = useState<string | null>(null);
  const changed = text.trim() !== saved;

  async function submit() {
    const result = parseSetting(settingKey, text, current);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setError(null);
    try {
      await save.mutateAsync({ key: settingKey, value: result.value });
      toast.show(t.saved(item.label));
    } catch (e) {
      setError(adminErrorMessage(e));
    }
  }

  return (
    <ItemRow
      main={
        <FormField label={item.label} hint={item.hint} error={error ?? undefined}>
          <TextInput
            inputMode="decimal"
            value={text}
            placeholder={t.notSet}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void submit();
            }}
          />
        </FormField>
      }
      actions={
        <button type="button" className="ui-btn ui-btn--small ui-btn--primary" onClick={() => void submit()} disabled={!changed || save.isPending} aria-label={`${t.save}: ${item.label}`}>
          {save.isPending ? copy.ui.saving : t.save}
        </button>
      }
    />
  );
}
