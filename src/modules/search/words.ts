/**
 * Turns plain words typed in the search box into filters on the CB or SEM
 * list, without AI: names of people (owner), stage names, tracks, and a few
 * words for freshness and dates. Words that are not understood are kept as
 * the text search. Pure; tested in words.test.ts.
 */

export type Track = 'cb' | 'sem';

export interface Person {
  id: string;
  name: string;
}

export interface Stage {
  id: string;
  name: string;
  track: Track;
}

/** One understood word or phrase, shown as a removable chip. */
export interface Chip {
  /** The list filter it sets: track, owner, stage, freshness or next. */
  key: 'track' | 'owner' | 'stage' | 'freshness' | 'next';
  value: string;
  /** What the chip says, e.g. "Owner: Harsh Sample". */
  label: string;
  /** The words it came from, as typed. */
  words: string;
}

export interface Understood {
  chips: Chip[];
  /** Words left over, used as the text search. */
  rest: string;
  /** The list the filters apply to: the track named, else CB. */
  track: Track;
}

const TRACK_WORDS: Record<string, Track> = {
  cb: 'cb',
  'capacity building': 'cb',
  advisory: 'cb',
  sem: 'sem',
  listing: 'sem',
  listings: 'sem',
};

const FRESHNESS_WORDS: Record<string, string> = {
  stale: 'stale',
  ageing: 'ageing',
  aging: 'ageing',
  fresh: 'fresh',
};

const NEXT_WORDS: Record<string, string> = {
  overdue: 'overdue',
  late: 'overdue',
  'past due': 'overdue',
  'this week': 'week',
  today: 'today',
  'due today': 'today',
};

/** Words that only say "show me deals" and add nothing. */
const FILLER = new Set([
  'show', 'me', 'all', 'the', 'a', 'an', 'with', 'in', 'for', 'of', 'by', 'owned', 'owner', 'whose', 'which', 'what', 'are', 'is',
  'deals', 'deal', 'engagements', 'engagement', 'pipeline', 'list', 'stage', 'track', 'bd', 'and', 'at', 'on', 'that', 'need', 'needs',
  'next', 'step', 'steps', 'action', 'actions', 'due',
]);

export interface WordLabels {
  track: (name: string) => string;
  owner: (name: string) => string;
  stage: (name: string) => string;
  freshness: Record<string, string>;
  next: Record<string, string>;
  trackNames: Record<Track, string>;
  mine: string;
}

/** Words about other lists: the box then searches text only, and sets no deal filters. */
const OTHER_LISTS = new Set(['task', 'tasks', 'compliance', 'investor', 'investors', 'candidate', 'candidates', 'meeting', 'meetings', 'payment', 'payments', 'ei']);

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim();

/**
 * Reads the words. Longest phrases are matched first ("this week" before
 * "week", "capacity building" before "building"). A person matches by full
 * name or by first name when only one person has it; "my" or "mine" means
 * the signed-in person. A stage name that both tracks have is taken for the
 * track named, else CB.
 */
export function understand(
  input: string,
  ctx: { people: Person[]; stages: Stage[]; me?: Person; labels: WordLabels },
): Understood {
  let text = ` ${norm(input).replace(/[^\p{L}\p{N}\s'-]/gu, ' ').replace(/\s+/g, ' ')} `;
  if (text.split(' ').some((w) => OTHER_LISTS.has(w))) return { chips: [], rest: text.trim(), track: 'cb' };
  const found: { key: Chip['key']; value: string; words: string }[] = [];
  const take = (phrase: string): boolean => {
    const at = text.indexOf(` ${phrase} `);
    if (at < 0) return false;
    text = text.slice(0, at) + ' ' + text.slice(at + phrase.length + 1);
    return true;
  };
  const byLength = <T,>(entries: [string, T][]) => entries.sort((a, b) => b[0].length - a[0].length);

  // Track.
  let track: Track | undefined;
  for (const [phrase, t] of byLength(Object.entries(TRACK_WORDS))) {
    if (take(phrase)) {
      if (!track) {
        track = t;
        found.push({ key: 'track', value: t, words: phrase });
      }
    }
  }

  // People: full names first, then first names that are not shared.
  const firstNames = new Map<string, Person[]>();
  for (const p of ctx.people) {
    const first = norm(p.name).split(' ')[0];
    firstNames.set(first, [...(firstNames.get(first) ?? []), p]);
  }
  const personPhrases: [string, Person][] = [
    ...ctx.people.map((p) => [norm(p.name), p] as [string, Person]),
    ...[...firstNames].filter(([, ps]) => ps.length === 1).map(([first, ps]) => [first, ps[0]] as [string, Person]),
  ];
  for (const [phrase, p] of byLength(personPhrases)) {
    if (!found.some((f) => f.key === 'owner') && take(phrase)) found.push({ key: 'owner', value: p.id, words: phrase });
  }
  if (ctx.me && !found.some((f) => f.key === 'owner')) {
    for (const w of ['mine', 'my']) {
      if (take(w)) {
        found.push({ key: 'owner', value: ctx.me.id, words: w });
        break;
      }
    }
  }

  // Freshness and next-step dates.
  for (const [phrase, value] of byLength(Object.entries(NEXT_WORDS))) {
    if (!found.some((f) => f.key === 'next') && take(phrase)) found.push({ key: 'next', value, words: phrase });
  }
  for (const [phrase, value] of byLength(Object.entries(FRESHNESS_WORDS))) {
    if (!found.some((f) => f.key === 'freshness') && take(phrase)) found.push({ key: 'freshness', value, words: phrase });
  }

  // Stages: of the track named; else CB, else any track that has the name.
  const stageNames = byLength([...new Set(ctx.stages.map((s) => norm(s.name)))].map((n) => [n, n] as [string, string]));
  for (const [phrase] of stageNames) {
    if (found.some((f) => f.key === 'stage')) break;
    if (!take(phrase)) continue;
    const candidates = ctx.stages.filter((s) => norm(s.name) === phrase);
    const stage = candidates.find((s) => s.track === (track ?? 'cb')) ?? (track ? undefined : candidates[0]);
    if (!stage) {
      // Named a stage the chosen track does not have: keep the words as text.
      text = `${text}${phrase} `;
      continue;
    }
    if (!track) track = stage.track;
    found.push({ key: 'stage', value: stage.id, words: phrase });
  }

  const listTrack = track ?? 'cb';
  const anyFilter = found.some((f) => f.key !== 'track');
  const rest = text
    .split(' ')
    .filter((w) => w && !(anyFilter || track ? FILLER.has(w) : false))
    .join(' ');

  const L = ctx.labels;
  const chips: Chip[] = found.map((f) => {
    if (f.key === 'track') return { ...f, label: L.track(L.trackNames[f.value as Track]) };
    if (f.key === 'owner') {
      const name = f.value === ctx.me?.id && (f.words === 'my' || f.words === 'mine') ? L.mine : ctx.people.find((p) => p.id === f.value)?.name ?? f.words;
      return { ...f, label: L.owner(name) };
    }
    if (f.key === 'stage') return { ...f, label: L.stage(ctx.stages.find((s) => s.id === f.value)?.name ?? f.words) };
    if (f.key === 'freshness') return { ...f, label: L.freshness[f.value] ?? f.value };
    return { ...f, label: L.next[f.value] ?? f.value };
  });

  // Keep a fixed order: track, owner, stage, freshness, next.
  const order: Chip['key'][] = ['track', 'owner', 'stage', 'freshness', 'next'];
  chips.sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key));
  return { chips, rest, track: listTrack };
}

/** True when the words set at least one list filter (a track alone counts). */
export function hasFilters(u: Understood): boolean {
  return u.chips.length > 0;
}

/** The list address for the understood filters, e.g. /cb?owner=…&freshness=stale&view=list. */
export function listLink(u: Understood, without: Chip['key'][] = []): string {
  const params = new URLSearchParams();
  for (const c of u.chips) if (c.key !== 'track' && !without.includes(c.key)) params.set(c.key, c.value);
  if (u.rest) params.set('q', u.rest);
  params.set('view', 'list');
  return `/${u.track}?${params.toString()}`;
}
