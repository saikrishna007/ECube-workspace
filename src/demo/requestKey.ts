/**
 * The key a database request is recorded and found under: method, table or
 * function, the query in a fixed order, whether one row was asked for, and the
 * body. Times inside are cut to the day, so a request made seconds later still
 * finds its answer.
 */

const TIME = /(\d{4}-\d{2}-\d{2})T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?/g;

export function cutTimes(text: string): string {
  return text.replace(TIME, '$1');
}

function stable(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.keys(value as Record<string, unknown>)
        .sort()
        .map((k) => [k, stable((value as Record<string, unknown>)[k])]),
    );
  }
  return typeof value === 'string' ? cutTimes(value) : value;
}

export function canonicalBody(body: string | null | undefined): string {
  if (!body) return '';
  try {
    return JSON.stringify(stable(JSON.parse(body)));
  } catch {
    return cutTimes(body);
  }
}

export function requestKey(method: string, url: string, oneRow: boolean, body?: string | null): string {
  const u = new URL(url);
  const path = u.pathname.replace(/^.*\/rest\/v1/, '');
  const query = [...u.searchParams.entries()]
    .map(([k, v]) => `${k}=${cutTimes(v)}`)
    .sort()
    .join('&');
  const m = method.toUpperCase();
  const withBody = m !== 'GET' && m !== 'HEAD';
  return `${m} ${path}?${query}${oneRow ? ' [one]' : ''}${withBody ? ` ${canonicalBody(body)}` : ''}`;
}
