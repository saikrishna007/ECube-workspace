import { useCallback, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useCurrentUser } from '../../app/auth';
import { formatDate } from '../../lib/format';
import { EmptyState, ErrorMessage, Loading, Page, Section } from '../../ui';
import { copy } from '../../copy/en';
import { useSearch, useWordContext, type SearchHit } from './api';
import { hitLink, KIND_ORDER, MANAGEMENT_KINDS } from './links';
import { hasFilters, listLink, understand, type Chip } from './words';
import { AiSearch } from '../assistant/AiSearch';

const t = copy.search;

/** Results of the header search box: words read as deal filters, then matches grouped by kind. */
export function SearchPage() {
  const [params] = useSearchParams();
  const q = (params.get('q') ?? '').trim();
  const user = useCurrentUser();
  const words = useWordContext();
  const [removed, setRemoved] = useState<{ q: string; keys: Chip['key'][] }>({ q: '', keys: [] });
  const removedKeys = removed.q === q ? removed.keys : [];

  const understood = useMemo(
    () =>
      words.data
        ? understand(q, { people: words.data.people, stages: words.data.stages, me: { id: user.id, name: user.name }, labels: t.asList.chips })
        : null,
    [q, words.data, user.id, user.name],
  );
  const asList = understood && hasFilters(understood) ? understood : null;
  const textQuery = asList ? asList.rest : q;
  const search = useSearch(textQuery);
  const [aiAnswered, setAiAnswered] = useState<{ q: string; yes: boolean }>({ q: '', yes: false });
  const onAnswered = useCallback((yes: boolean) => setAiAnswered({ q, yes }), [q]);
  const hideEmpty = aiAnswered.q === q && aiAnswered.yes;

  return (
    <Page title={t.title} description={t.description}>
      {q.length < 2 ? (
        <p className="ui-muted">{t.tooShort}</p>
      ) : (
        <>
          {asList && (
            <Section title={t.asList.title}>
              <p className="ui-muted">{t.asList.body}</p>
              <ul className="ui-chips" aria-label={t.asList.title}>
                {asList.chips
                  .filter((c) => !removedKeys.includes(c.key))
                  .map((c) => (
                    <li key={c.key} className="ui-chip">
                      <span>{c.label}</span>
                      {c.key !== 'track' && (
                        <button
                          type="button"
                          className="ui-chip__remove"
                          aria-label={t.asList.removeLabel(c.label)}
                          onClick={() => setRemoved({ q, keys: [...removedKeys, c.key] })}
                        >
                          ×
                        </button>
                      )}
                    </li>
                  ))}
              </ul>
              {asList.rest && <p className="ui-muted">{t.asList.rest(asList.rest)}</p>}
              <p>
                <Link className="ui-btn ui-btn--primary" to={listLink(asList, removedKeys)}>
                  {t.asList.open(t.asList.chips.trackNames[asList.track])}
                </Link>
              </p>
            </Section>
          )}
          {words.data && <AiSearch q={q} rulesUnderstood={asList !== null} plainHits={search.isSuccess ? search.data.length : undefined} onAnswered={onAnswered} />}
          {textQuery.length >= 2 && <Results q={textQuery} query={search} hideEmpty={hideEmpty} />}
        </>
      )}
    </Page>
  );
}

function Results({ q, query, hideEmpty = false }: { q: string; query: ReturnType<typeof useSearch>; hideEmpty?: boolean }) {
  if (query.isPending) return <Loading />;
  if (query.isError) return <ErrorMessage message={t.loadError} onRetry={() => void query.refetch()} />;
  const hits = query.data;
  if (hits.length === 0) return hideEmpty ? null : <EmptyState title={t.noneTitle} body={t.noneBody} />;
  return (
    <>
      <p className="ui-muted" role="status">
        {t.results(hits.length, q)}
      </p>
      {KIND_ORDER.map((kind) => {
        const group = hits.filter((h) => h.kind === kind);
        if (group.length === 0) return null;
        return (
          <Section key={kind} title={`${t.kinds[kind]} (${group.length})`} actions={MANAGEMENT_KINDS.has(kind) ? <span className="ui-muted">{t.managementOnly}</span> : undefined}>
            <ul className="ui-results">
              {group.map((h) => (
                <Hit key={h.id} hit={h} q={q} />
              ))}
            </ul>
            {group.length === 25 && <p className="ui-muted">{t.capped}</p>}
          </Section>
        );
      })}
    </>
  );
}

function Hit({ hit, q }: { hit: SearchHit; q: string }) {
  const detail = [hit.detail, hit.kind === 'activity' && hit.on_date ? t.activityOn(formatDate(hit.on_date)) : null].filter(Boolean).join(' ');
  return (
    <li>
      <Link to={hitLink(hit)} className="ui-results__title">
        <Marked text={hit.title} q={q} />
      </Link>
      {detail && <span className="ui-results__detail">{detail}</span>}
      {hit.snippet && (
        <p className="ui-results__snippet">
          <Marked text={hit.snippet} q={q} />
        </p>
      )}
    </li>
  );
}

/** The text with the searched words marked, ignoring case. */
function Marked({ text, q }: { text: string; q: string }) {
  const at = text.toLowerCase().indexOf(q.toLowerCase());
  if (!q || at < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, at)}
      <mark>{text.slice(at, at + q.length)}</mark>
      {text.slice(at + q.length)}
    </>
  );
}
