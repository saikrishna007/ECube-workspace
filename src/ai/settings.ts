/**
 * The AI settings as Admin shows and saves them. The database checks the same
 * rules again (settings_guard, migration 020); these give plain messages first.
 */
import { copy } from '../copy/en';
import { PROVIDERS, type Provider } from './provider';

export const AI_SETTING_KEYS = [
  'ai_enabled',
  'ai_provider',
  'ai_model',
  'ai_daily_limit_per_user',
  'ai_daily_limit_total',
  'ai_ollama_url',
  'ai_daily_limit_watcher',
  'ai_watcher_triage_model',
  'ai_watcher_mode',
] as const;

/** How the outside watcher uses AI (migration 025): the main model only, or the cheap model first. */
export const WATCHER_MODES = ['single', 'two_stage'] as const;
export type WatcherMode = (typeof WATCHER_MODES)[number];
export type AiSettingKey = (typeof AI_SETTING_KEYS)[number];

export interface AiSettings {
  enabled: boolean;
  provider: Provider;
  model: string;
  perUser: number;
  total: number;
  ollamaUrl: string;
  watcherLimit: number;
  triageModel: string;
  watcherMode: WatcherMode;
}

export interface AiForm {
  enabled: boolean;
  provider: Provider;
  model: string;
  perUser: string;
  total: string;
  ollamaUrl: string;
  watcherLimit: string;
  triageModel: string;
  watcherMode: WatcherMode;
}

/** Reads the stored values; anything missing or odd falls back to the shipped default. */
export function readAiSettings(values: Partial<Record<string, unknown>>): AiSettings {
  const str = (k: string, d: string) => (typeof values[k] === 'string' ? (values[k] as string) : d);
  const num = (k: string, d: number) => (typeof values[k] === 'number' ? (values[k] as number) : d);
  const provider = str('ai_provider', 'cloudflare');
  return {
    enabled: values.ai_enabled === true,
    provider: PROVIDERS.includes(provider as Provider) ? (provider as Provider) : 'cloudflare',
    model: str('ai_model', '@cf/google/gemma-4-26b-a4b-it'),
    perUser: num('ai_daily_limit_per_user', 30),
    total: num('ai_daily_limit_total', 300),
    ollamaUrl: str('ai_ollama_url', 'http://localhost:11434'),
    watcherLimit: num('ai_daily_limit_watcher', 50),
    triageModel: str('ai_watcher_triage_model', '@cf/meta/llama-3.1-8b-instruct-fp8-fast'),
    watcherMode: values.ai_watcher_mode === 'two_stage' ? 'two_stage' : 'single',
  };
}

export const toForm = (s: AiSettings): AiForm => ({ ...s, perUser: String(s.perUser), total: String(s.total), watcherLimit: String(s.watcherLimit) });

const whole = (text: string, max: number): number | null => {
  const t = text.trim().replace(/,/g, '');
  if (!/^\d+$/.test(t)) return null;
  const n = Number(t);
  return n >= 1 && n <= max ? n : null;
};

export type AiFormErrors = Partial<Record<'model' | 'perUser' | 'total' | 'ollamaUrl' | 'watcherLimit' | 'triageModel', string>>;
const MODEL_NAME = /^[A-Za-z0-9@/_.:-]{1,120}$/;

/** The values to save, in settings keys, or the errors to show by each field. */
export function parseAiForm(form: AiForm): { ok: true; values: Record<AiSettingKey, boolean | string | number> } | { ok: false; errors: AiFormErrors } {
  const e = copy.ai.settings.errors;
  const errors: AiFormErrors = {};
  const model = form.model.trim();
  if (!MODEL_NAME.test(model)) errors.model = e.model;
  const triageModel = form.triageModel.trim();
  if (!MODEL_NAME.test(triageModel)) errors.triageModel = e.model;
  const watcherLimit = whole(form.watcherLimit, 1000);
  if (watcherLimit === null) errors.watcherLimit = e.watcherLimit;
  const perUser = whole(form.perUser, 1000);
  if (perUser === null) errors.perUser = e.limit;
  const total = whole(form.total, 10000);
  if (total === null) errors.total = e.limit;
  const ollamaUrl = form.ollamaUrl.trim();
  if (!/^https?:\/\/[A-Za-z0-9.-]+(:[0-9]{1,5})?\/?$/.test(ollamaUrl)) errors.ollamaUrl = e.url;
  if (Object.keys(errors).length > 0 || perUser === null || total === null || watcherLimit === null) return { ok: false, errors };
  return {
    ok: true,
    values: {
      ai_enabled: form.enabled,
      ai_provider: form.provider,
      ai_model: model,
      ai_daily_limit_per_user: perUser,
      ai_daily_limit_total: total,
      ai_ollama_url: ollamaUrl,
      ai_daily_limit_watcher: watcherLimit,
      ai_watcher_triage_model: triageModel,
      ai_watcher_mode: WATCHER_MODES.includes(form.watcherMode) ? form.watcherMode : 'single',
    },
  };
}

/** Midnight UTC today: when the daily AI allowance starts again (5:30 am India time). */
export function aiDayStart(now: Date = new Date()): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}
