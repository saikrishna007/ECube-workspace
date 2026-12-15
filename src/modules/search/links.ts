import { mondayOf } from '../../lib/format';
import type { SearchHit } from './api';

/** Where a search result opens. */
export function hitLink(h: Pick<SearchHit, 'kind' | 'id' | 'track' | 'link_id' | 'on_date'>): string {
  switch (h.kind) {
    case 'company':
      return `/companies/${h.id}`;
    case 'contact':
      return `/companies/${h.link_id}`;
    case 'engagement':
      return `/${h.track}/${h.id}`;
    case 'activity':
      return h.link_id && h.track ? `/${h.track}/${h.link_id}` : `/weekly${h.on_date ? `?week=${mondayOf(h.on_date)}` : ''}`;
    case 'investor':
      return `/investors/${h.id}`;
    case 'candidate':
      return `/candidates/${h.id}`;
    case 'compliance':
      return `/compliance/${h.id}`;
  }
}

export const KIND_ORDER: SearchHit['kind'][] = ['engagement', 'company', 'contact', 'activity', 'investor', 'candidate', 'compliance'];
export const MANAGEMENT_KINDS = new Set<SearchHit['kind']>(['investor', 'candidate', 'compliance']);
