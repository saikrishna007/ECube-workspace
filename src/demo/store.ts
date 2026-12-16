import { requestKey } from './requestKey';
import type { DemoRole } from './config';

/** One recorded answer from the sample database. */
export type DemoEntry = {
  method: string;
  url: string;
  one: boolean;
  body: string | null;
  status: number;
  contentRange: string | null;
  response: string;
};

export type DemoData = { recordedAt: string; roles: Record<DemoRole, DemoEntry[]> };

export type DemoIndex = Map<string, DemoEntry>;

export function buildIndex(entries: DemoEntry[]): DemoIndex {
  const index: DemoIndex = new Map();
  for (const e of entries) index.set(requestKey(e.method, e.url, e.one, e.body), e);
  return index;
}

let loading: Promise<Record<DemoRole, DemoIndex>> | null = null;

/** Loads demo-data.json (beside the page) once. */
export function loadDemo(): Promise<Record<DemoRole, DemoIndex>> {
  if (!loading) {
    loading = fetch(new URL('demo-data.json', document.baseURI).href)
      .then((r) => {
        if (!r.ok) throw new Error(`demo-data.json: ${r.status}`);
        return r.json() as Promise<DemoData>;
      })
      .then((d) => ({ management: buildIndex(d.roles.management), team: buildIndex(d.roles.team) }));
  }
  return loading;
}
