import { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { copy } from '../../copy/en';
import { sendExtract } from '../../ai/client';
import { EXTRACT_MAX_CHARS } from '../../ai/extract';
import { Card, FormField, Loading, Page, Section, TextArea } from '../../ui';
import { useVoice } from '../quickadd/voice';
import { useAiSwitch } from './api';

const t = copy.ai.paste;
const q = copy.quickAdd;

/** Shown whenever AI cannot help: the ordinary ways to make the same changes. */
export function ManualWays() {
  return (
    <Section title={t.manualTitle}>
      <p>{t.manualIntro}</p>
      <ul>
        <li>
          {t.manualLog} <Link to="/cb">{copy.nav.modules.cb}</Link> · <Link to="/sem">{copy.nav.modules.sem}</Link>
        </li>
        <li>
          {t.manualContact} <Link to="/companies">{copy.nav.modules.companies}</Link>
        </li>
        <li>{t.manualSentence}</li>
      </ul>
    </Section>
  );
}

export function PastePage() {
  const navigate = useNavigate();
  const aiOn = useAiSwitch();
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [problem, setProblem] = useState<{ message: string; manual: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  // What was in the box when speaking started, so speech adds to it.
  const before = useRef('');
  const voice = useVoice((spoken) => setText(before.current ? `${before.current} ${spoken}` : spoken));

  async function read() {
    if (busy) return;
    const note = text.trim();
    if (!note) {
      setError(t.empty);
      return;
    }
    if (note.length > EXTRACT_MAX_CHARS) {
      setError(t.tooLong);
      return;
    }
    setError(null);
    setProblem(null);
    setBusy(true);
    const r = await sendExtract(note, 'paste');
    setBusy(false);
    if (r.status === 'ok' && r.proposalId) {
      navigate(`/suggestions/${r.proposalId}`, { state: { existing: r.existing === true } });
      return;
    }
    setProblem({ message: r.message, manual: r.status !== 'signed_out' && r.status !== 'bad_request' });
  }

  if (aiOn.isPending) return <Loading />;
  const off = aiOn.data === false;

  return (
    <Page title={t.title} description={t.intro}>
      {off ? (
        <>
          <div className="ui-message ui-message--warning" role="status">
            <strong>{t.offTitle}.</strong> {copy.ai.status.off}
          </div>
          <ManualWays />
        </>
      ) : (
        <>
          <Card>
            <FormField label={t.label} hint={t.hint} error={error ?? undefined}>
              <TextArea
                rows={10}
                value={text}
                onChange={(e) => {
                  setText(e.target.value);
                  setError(null);
                }}
                placeholder={t.placeholder}
                maxLength={EXTRACT_MAX_CHARS}
                disabled={busy}
              />
            </FormField>
            {voice.supported ? (
              <div className="ui-quickadd__voice">
                <button
                  type="button"
                  className={`ui-btn ui-btn--small${voice.listening ? ' ui-btn--primary' : ''}`}
                  aria-label={voice.listening ? q.micStop : q.micLabel}
                  aria-pressed={voice.listening}
                  disabled={busy}
                  onClick={() => {
                    if (voice.listening) voice.stop();
                    else {
                      before.current = text.trim();
                      voice.start();
                    }
                  }}
                >
                  {voice.listening ? q.micStop : q.mic}
                </button>
                <span className="ui-muted" role="status">
                  {voice.listening ? q.listening : t.voiceNote}
                </span>
              </div>
            ) : (
              <p className="ui-muted">{q.noVoice}</p>
            )}
            {voice.problem && <p className="ui-message ui-message--warning">{q.voiceProblems[voice.problem]}</p>}
            <div className="ui-form-actions">
              <button type="button" className="ui-btn ui-btn--primary" onClick={() => void read()} disabled={busy} aria-busy={busy}>
                {t.read}
              </button>
              {busy && (
                <span className="ui-muted" role="status">
                  {t.reading}
                </span>
              )}
            </div>
          </Card>
          {problem && (
            <div className="ui-message ui-message--error" role="alert">
              {problem.message}
            </div>
          )}
          {problem?.manual && <ManualWays />}
        </>
      )}
    </Page>
  );
}
