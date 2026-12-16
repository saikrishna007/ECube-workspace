import { describe, expect, it } from 'vitest';
import { parseAiForm, readAiSettings, toForm } from './settings';

describe('AI settings: the outside watcher fields', () => {
  it('falls back to the shipped defaults', () => {
    const s = readAiSettings({});
    expect(s.watcherLimit).toBe(50);
    expect(s.triageModel).toBe('@cf/meta/llama-3.1-8b-instruct-fp8-fast');
    expect(s.watcherMode).toBe('single');
    expect(readAiSettings({ ai_watcher_mode: 'two_stage' }).watcherMode).toBe('two_stage');
    expect(readAiSettings({ ai_watcher_mode: 'odd' }).watcherMode).toBe('single');
  });

  it('saves the watcher limit, mode and cheap model', () => {
    const form = { ...toForm(readAiSettings({})), watcherLimit: '1,000', watcherMode: 'two_stage' as const, triageModel: ' @cf/x/y ' };
    const r = parseAiForm(form);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.values.ai_daily_limit_watcher).toBe(1000);
      expect(r.values.ai_watcher_mode).toBe('two_stage');
      expect(r.values.ai_watcher_triage_model).toBe('@cf/x/y');
    }
  });

  it('refuses a watcher limit out of range and a bad model name', () => {
    const base = toForm(readAiSettings({}));
    for (const watcherLimit of ['0', '1001', 'ten', '']) {
      const r = parseAiForm({ ...base, watcherLimit });
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.errors.watcherLimit).toBeTruthy();
    }
    const r = parseAiForm({ ...base, triageModel: 'bad model!' });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.triageModel).toBeTruthy();
  });
});
