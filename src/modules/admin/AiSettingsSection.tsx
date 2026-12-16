import { useState } from "react";
import { copy } from "../../copy/en";
import { sendAiTest, type AiTestReply } from "../../ai/client";
import { PROVIDERS, type Provider } from "../../ai/provider";
import {
  WATCHER_MODES,
  parseAiForm,
  toForm,
  type AiForm,
  type AiFormErrors,
  type AiSettings,
  type WatcherMode,
} from "../../ai/settings";
import {
  ErrorMessage,
  FormField,
  Loading,
  Section,
  SegmentedControl,
  Select,
  TextArea,
  TextInput,
  useToast,
} from "../../ui";
import { useAiCallsToday, useAiSettings, useSaveAiSettings } from "./api";
import { adminErrorMessage } from "./rules";

const t = copy.ai.settings;

/** Admin, Settings: the AI switch, provider, model and daily limits, and a test call. Management only. */
export function AiSettingsSection() {
  const settings = useAiSettings();
  return (
    <Section title={t.title}>
      <p className="ui-muted">{t.intro}</p>
      {settings.isPending ? (
        <Loading />
      ) : settings.isError ? (
        <ErrorMessage
          message={copy.admin.loadError}
          onRetry={() => void settings.refetch()}
        />
      ) : (
        <AiForm key={JSON.stringify(settings.data)} saved={settings.data} />
      )}
    </Section>
  );
}

function AiForm({ saved }: { saved: AiSettings }) {
  const save = useSaveAiSettings();
  const today = useAiCallsToday();
  const toast = useToast();
  const [form, setForm] = useState<AiForm>(toForm(saved));
  const [errors, setErrors] = useState<AiFormErrors>({});
  const [saveError, setSaveError] = useState<string | null>(null);
  const [testText, setTestText] = useState<string>(t.testSample);
  const [testing, setTesting] = useState(false);
  const [reply, setReply] = useState<AiTestReply | null>(null);
  const changed = JSON.stringify(form) !== JSON.stringify(toForm(saved));
  const set = <K extends keyof AiForm>(k: K, v: AiForm[K]) =>
    setForm((f) => ({ ...f, [k]: v }));

  async function submit() {
    const parsed = parseAiForm(form);
    if (!parsed.ok) {
      setErrors(parsed.errors);
      return;
    }
    setErrors({});
    setSaveError(null);
    const before = toForm(saved);
    const keyOf: Record<keyof AiForm, string> = {
      enabled: "ai_enabled",
      provider: "ai_provider",
      model: "ai_model",
      perUser: "ai_daily_limit_per_user",
      total: "ai_daily_limit_total",
      ollamaUrl: "ai_ollama_url",
      watcherLimit: "ai_daily_limit_watcher",
      triageModel: "ai_watcher_triage_model",
      watcherMode: "ai_watcher_mode",
    };
    const changes = Object.fromEntries(
      (Object.keys(keyOf) as (keyof AiForm)[])
        .filter((k) => form[k] !== before[k])
        .map((k) => [
          keyOf[k],
          parsed.values[keyOf[k] as keyof typeof parsed.values],
        ]),
    );
    try {
      await save.mutateAsync(changes);
      toast.show(t.saved);
    } catch (e) {
      setSaveError(adminErrorMessage(e));
    }
  }

  async function test() {
    setTesting(true);
    setReply(null);
    setReply(await sendAiTest(testText));
    setTesting(false);
    void today.refetch();
  }

  return (
    <>
      <div className="ui-form-grid">
        <FormField label={t.enabled} hint={t.enabledHint}>
          <SegmentedControl
            label={t.enabled}
            options={[
              { value: "on", label: t.on },
              { value: "off", label: t.off },
            ]}
            value={form.enabled ? "on" : "off"}
            onChange={(v) => set("enabled", v === "on")}
          />
        </FormField>
        <FormField label={t.provider} hint={t.providerHint}>
          <Select
            value={form.provider}
            onChange={(e) => set("provider", e.target.value as Provider)}
            options={PROVIDERS.map((p) => ({
              value: p,
              label: t.providers[p],
            }))}
          />
        </FormField>
        <FormField label={t.model} hint={t.modelHint} error={errors.model}>
          <TextInput
            value={form.model}
            onChange={(e) => set("model", e.target.value)}
            spellCheck={false}
          />
        </FormField>
        <FormField label={t.perUser} hint={t.limitHint} error={errors.perUser}>
          <TextInput
            inputMode="numeric"
            value={form.perUser}
            onChange={(e) => set("perUser", e.target.value)}
          />
        </FormField>
        <FormField label={t.total} error={errors.total}>
          <TextInput
            inputMode="numeric"
            value={form.total}
            onChange={(e) => set("total", e.target.value)}
          />
        </FormField>
        <FormField
          label={t.ollamaUrl}
          hint={t.ollamaHint}
          error={errors.ollamaUrl}
        >
          <TextInput
            value={form.ollamaUrl}
            onChange={(e) => set("ollamaUrl", e.target.value)}
            spellCheck={false}
          />
        </FormField>
      </div>
      <Section title={t.watcherTitle}>
        <p className="ui-muted">{t.watcherIntro}</p>
        <div className="ui-form-grid">
          <FormField
            label={t.watcherLimit}
            hint={t.watcherLimitHint}
            error={errors.watcherLimit}
          >
            <TextInput
              inputMode="numeric"
              value={form.watcherLimit}
              onChange={(e) => set("watcherLimit", e.target.value)}
            />
          </FormField>
          <FormField label={t.watcherMode} hint={t.watcherModeHint}>
            <SegmentedControl
              label={t.watcherMode}
              options={WATCHER_MODES.map((m) => ({
                value: m,
                label: t.watcherModes[m],
              }))}
              value={form.watcherMode}
              onChange={(v) => set("watcherMode", v as WatcherMode)}
            />
          </FormField>
          <FormField
            label={t.triageModel}
            hint={t.triageModelHint}
            error={errors.triageModel}
          >
            <TextInput
              value={form.triageModel}
              onChange={(e) => set("triageModel", e.target.value)}
              spellCheck={false}
            />
          </FormField>
        </div>
      </Section>
      {saveError && (
        <p className="ui-message ui-message--error" role="alert">
          {saveError}
        </p>
      )}
      <div className="ui-form-actions">
        <button
          type="button"
          className="ui-btn ui-btn--primary"
          onClick={() => void submit()}
          disabled={!changed || save.isPending}
        >
          {save.isPending ? copy.ui.saving : t.save}
        </button>
      </div>
      {today.data !== undefined && (
        <p className="ui-muted">{t.today(today.data, saved.total)}</p>
      )}

      <Section title={t.testTitle}>
        <FormField label={t.testLabel} hint={t.testHint}>
          <TextArea
            value={testText}
            onChange={(e) => setTestText(e.target.value)}
            rows={3}
            maxLength={2000}
          />
        </FormField>
        <div className="ui-form-actions">
          <button
            type="button"
            className="ui-btn"
            onClick={() => void test()}
            disabled={testing || testText.trim() === ""}
          >
            {testing ? copy.ui.saving : t.testButton}
          </button>
        </div>
        {reply && (
          <p
            role="status"
            className={
              reply.status === "ok"
                ? "ui-message"
                : "ui-message ui-message--error"
            }
          >
            {reply.status === "ok" && reply.result
              ? t.testResult(
                  reply.result.summary,
                  reply.result.words,
                  reply.ms ?? 0,
                )
              : reply.message}
          </p>
        )}
      </Section>
    </>
  );
}
