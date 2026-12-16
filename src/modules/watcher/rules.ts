import { z } from 'zod';
import { formatDate, formatDateTime, toDateKey } from '../../lib/format';
import { copy } from '../../copy/en';
import { describeError } from '../../lib/records';

/** Outside watcher (Prompt 24a): sources and watch topics, checked here and again by the database. */

export const AREAS = ['regulation', 'finance', 'companies', 'funding'] as const;
export const KINDS = ['rss', 'api'] as const;
export const FREQUENCIES = ['daily', 'weekly'] as const;
export type Area = (typeof AREAS)[number];

const e = copy.watcher.errors;
const blankToNull = (v: unknown) => (typeof v === 'string' && v.trim() === '' ? null : v);

export function sourceInput(today: string) {
  return z
    .object({
      name: z.string().trim().min(1, e.name).max(120, e.name),
      area: z.enum(AREAS),
      url: z
        .string()
        .trim()
        .max(500, e.url)
        .regex(/^https:\/\/\S+$/, e.url),
      kind: z.enum(KINDS),
      frequency: z.enum(FREQUENCIES),
      enabled: z.boolean(),
      terms_checked_on: z.preprocess(
        blankToNull,
        z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/, e.terms)
          .refine((d) => d <= today, e.terms)
          .nullable(),
      ),
      notes: z.preprocess(blankToNull, z.string().trim().max(1000, e.notes).nullable()),
    })
    .refine((v) => !v.enabled || v.terms_checked_on !== null, { message: e.termsFirst, path: ['enabled'] });
}
export type SourceInput = z.infer<ReturnType<typeof sourceInput>>;

/** "BRSR, ESG  rating, brsr" → ["brsr", "esg rating"]: trimmed, lower case, no repeats. */
export function parseKeywords(text: string): string[] {
  const seen = new Set<string>();
  for (const raw of text.split(/[,\n]/)) {
    const k = raw.trim().replace(/\s+/g, ' ').toLowerCase();
    if (k) seen.add(k);
  }
  return [...seen];
}

export const topicInput = z.object({
  topic: z.string().trim().min(1, e.topic).max(120, e.topic),
  keywords: z
    .string()
    .transform(parseKeywords)
    .pipe(
      z
        .array(z.string().min(2, e.keyword).max(60, e.keyword))
        .min(1, e.keywords)
        .max(30, e.keywords),
    ),
  area: z.enum(AREAS),
  owner_id: z.preprocess(blankToNull, z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, e.owner).nullable()),
  notes: z.preprocess(blankToNull, z.string().trim().max(1000, e.notes).nullable()),
});
export type TopicInput = z.infer<typeof topicInput>;

/** Plain words for what the database refused. */
export function watcherErrorMessage(error: unknown): string {
  const message = error && typeof error === 'object' && 'message' in error ? String((error as { message: unknown }).message) : '';
  if (message.includes('external_sources_one_url')) return e.duplicateUrl;
  if (message.includes('external_sources_one_name')) return e.duplicateName;
  if (message.includes('watch_topics_one_topic')) return e.duplicateTopic;
  if (message.includes('external_sources_terms_first')) return e.termsFirst;
  if (message.includes('ECUBE_TERMS_FUTURE')) return e.terms;
  if (message.includes('ECUBE_TOPIC_KEYWORD')) return e.keyword;
  if (message.includes('external_sources_url')) return e.url;
  return describeError(error);
}

/** "Archived 2 old items and 1 old proposal." */
export function cleanUpText(result: { items: number; proposals: number }): string {
  return result.items + result.proposals === 0 ? copy.watcher.cleanUp.nothing : copy.watcher.cleanUp.done(result.items, result.proposals);
}

// ---------- Source health (Prompt 24b) ----------

export const HEALTH_STATES = ['failing', 'quiet', 'working', 'not_run', 'off'] as const;
export type HealthState = (typeof HEALTH_STATES)[number];

/** What source_health says about one source (migration 024). */
export type Health = {
  state: HealthState;
  ran_at: string | null;
  last_success_at: string | null;
  last_error: string | null;
  items_last_run: number | null;
  entries_seen: number | null;
  newest_entry_at: string | null;
  robots_blocked: boolean | null;
  outcome: string | null;
  late: boolean | null;
};

const h = copy.watcher.health;

/** One plain sentence on how a source is doing. */
export function healthText(health: Health | null, enabled: boolean): string {
  if (!enabled) return h.offText;
  if (!health || !health.ran_at) return h.notRunText;
  if (health.late) return h.lateText(formatDateTime(health.ran_at));
  if (health.state === 'failing') return h.failingText(formatDateTime(health.ran_at), health.last_error ?? h.unknownError);
  if (health.state === 'quiet') {
    return health.newest_entry_at ? h.quietSince(formatDate(toDateKey(new Date(health.newest_entry_at)))) : h.quietNever;
  }
  return h.workingText(formatDateTime(health.ran_at), health.entries_seen ?? 0, health.items_last_run ?? 0);
}

/** Dashboard warnings for management: each failing or quiet switched-on source. */
export function watcherWarnings(rows: { name: string; health: Health | null; enabled: boolean }[]): { key: string; text: string }[] {
  return rows
    .filter((r) => r.enabled && r.health && (r.health.state === 'failing' || r.health.state === 'quiet'))
    .map((r) => ({ key: r.name, text: `${r.name}: ${healthText(r.health, r.enabled)}` }));
}
