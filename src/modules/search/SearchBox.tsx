import { useEffect, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { copy } from '../../copy/en';
import { useVoice } from '../quickadd/voice';

const t = copy.search;

/** The search box in the header, on every page. Enter opens the results. */
export function SearchBox() {
  const navigate = useNavigate();
  const location = useLocation();
  const [params] = useSearchParams();
  const onSearchPage = location.pathname === '/search';
  const [text, setText] = useState(onSearchPage ? params.get('q') ?? '' : '');
  // Speaking fills the same box; the person can edit before pressing Search.
  const voice = useVoice((spoken) => setText(spoken.slice(0, 300)));

  // Show the words searched for while on the results page.
  useEffect(() => {
    if (onSearchPage) setText(params.get('q') ?? '');
  }, [onSearchPage, params]);

  return (
    <form
      className="ui-searchbox"
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        const q = text.trim();
        if (q) navigate(`/search?q=${encodeURIComponent(q)}`);
      }}
    >
      <label className="ui-sr-only" htmlFor="ui-searchbox-input">
        {t.boxLabel}
      </label>
      <input
        id="ui-searchbox-input"
        type="search"
        className="ui-input"
        placeholder={t.boxPlaceholder}
        value={text}
        maxLength={300}
        autoComplete="off"
        onChange={(e) => setText(e.target.value)}
      />
      {voice.supported && (
        <button
          type="button"
          className={`ui-btn ui-btn--small${voice.listening ? ' ui-btn--primary' : ''}`}
          aria-label={voice.listening ? t.micStop : t.micLabel}
          aria-pressed={voice.listening}
          title={voice.problem ? copy.quickAdd.voiceProblems[voice.problem] : undefined}
          onClick={() => (voice.listening ? voice.stop() : voice.start())}
        >
          {voice.listening ? t.micStop : t.mic}
        </button>
      )}
      <button type="submit" className="ui-btn ui-btn--small ui-searchbox__go">
        {t.go}
      </button>
    </form>
  );
}
