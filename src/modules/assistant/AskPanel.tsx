import { useEffect, useMemo, useRef, useState } from 'react';
import { checkDraft, markPieces, type Flag } from '../../ai/ask';
import { sendAsk, type AiAskEntry, type AiAskReply } from '../../ai/client';
import { PURPOSES, TONES, type Purpose, type Tone } from '../../ai/menu';
import { formatDate, todayKey } from '../../lib/format';
import { AnswerBox, CopyButton, FormField, MarkedText, Select, SourceList, TextArea, TextInput } from '../../ui';
import { copy } from '../../copy/en';
import { activityTypeLabel } from '../activities/display';
import { useAiSwitch } from '../suggestions/api';
import { useReadAloud } from './readAloud';

const t = copy.ai.ask;

const sources = (entries: AiAskEntry[], link: string | null) =>
  entries.map((e) => ({ key: e.id, date: formatDate(e.date), kind: activityTypeLabel(e.type), label: e.title, link }));

/** "Read aloud" for an answer, only when the person has turned it on for this device. */
function ReadAloudControls({ text }: { text: string }) {
  const voice = useReadAloud();
  if (!voice.supported) return null;
  return (
    <div className="ui-answer__row">
      <label className="ui-answer__note">
        <input type="checkbox" checked={voice.enabled} onChange={(e) => voice.setEnabled(e.target.checked)} /> {t.readAloudSetting}
      </label>
      {voice.enabled && (
        <button type="button" className="ui-btn ui-btn--small" onClick={() => (voice.speaking ? voice.stop() : voice.speak(text))}>
          {voice.speaking ? t.stopReading : t.readAloud}
        </button>
      )}
      {!voice.enabled && <span className="ui-answer__note">{t.readAloudHint}</span>}
    </div>
  );
}

/** Ask: a short summary of one deal, with the entries it used beside it. */
export function SummaryAnswer({ engagementId, dealLink, auto = false }: { engagementId: string; dealLink: string | null; auto?: boolean }) {
  const [reply, setReply] = useState<AiAskReply | null>(null);
  const [busy, setBusy] = useState(false);
  const started = useRef<string | null>(null);

  async function ask() {
    if (busy) return;
    setBusy(true);
    setReply(await sendAsk({ engagementId, mode: 'summary' }));
    setBusy(false);
  }
  useEffect(() => {
    if (auto && started.current !== engagementId) {
      started.current = engagementId;
      void ask();
    }
    // Starts once per deal.
  }, [auto, engagementId]);

  const ok = reply?.status === 'ok' && reply.summary;
  return (
    <AnswerBox
      title={t.summaryTitle}
      actions={
        <button type="button" className={`ui-btn${ok ? '' : ' ui-btn--primary'}`} onClick={() => void ask()} disabled={busy}>
          {busy ? t.summarising : ok ? t.again : t.summarise}
        </button>
      }
    >
      {busy && (
        <p className="ui-answer__note" role="status">
          {t.summarising}
        </p>
      )}
      {reply && reply.status !== 'ok' && <p className="ui-message ui-message--warning">{reply.message}</p>}
      {ok && (
        <>
          <p className="ui-answer__text">{reply.summary}</p>
          <p className="ui-answer__note">{(reply.entries ?? []).length ? t.usedNote : t.noEntries}</p>
          {(reply.used ?? []).length > 0 && (
            <>
              <h4>{t.usedLabel}</h4>
              <SourceList label={t.usedLabel} items={sources(reply.used ?? [], dealLink)} />
            </>
          )}
          <ReadAloudControls text={reply.summary ?? ''} />
        </>
      )}
    </AnswerBox>
  );
}

function flagNote(f: Flag): string {
  return t.flags[f.kind](f.text);
}

/** Draft: an editable message from the deal's recent trail; checked against the record; never sent. */
export function DraftAnswer({
  engagementId,
  dealLink,
  initial,
  auto = false,
}: {
  engagementId: string;
  dealLink: string | null;
  initial?: { purpose?: Purpose; tone?: Tone; topic?: string | null };
  auto?: boolean;
}) {
  const [purpose, setPurpose] = useState<Purpose>(initial?.purpose ?? 'follow_up');
  const [tone, setTone] = useState<Tone>(initial?.tone ?? 'warm');
  const [topic, setTopic] = useState(initial?.topic ?? '');
  const [reply, setReply] = useState<AiAskReply | null>(null);
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const started = useRef<string | null>(null);

  async function write() {
    if (busy) return;
    setBusy(true);
    const r = await sendAsk({ engagementId, mode: 'draft', purpose, tone, topic: topic.trim() || undefined });
    setReply(r);
    if (r.status === 'ok' && r.draft) {
      setSubject(r.draft.subject ?? '');
      setBody(r.draft.body);
    }
    setBusy(false);
  }
  useEffect(() => {
    if (auto && started.current !== engagementId) {
      started.current = engagementId;
      void write();
    }
    // Starts once per deal.
  }, [auto, engagementId]);

  const facts = reply?.status === 'ok' ? reply.facts : undefined;
  const today = reply?.today ?? todayKey();
  const subjectFlags = useMemo(() => (facts ? checkDraft(subject, facts, today) : []), [facts, subject, today]);
  const bodyFlags = useMemo(() => (facts ? checkDraft(body, facts, today) : []), [facts, body, today]);
  const allFlags = [...subjectFlags, ...bodyFlags];
  const hasDraft = reply?.status === 'ok' && !!reply.draft;

  return (
    <AnswerBox title={t.draftTitle}>
      <p className="ui-answer__note">{t.draftIntro}</p>
      <div className="ui-form-grid">
        <FormField label={t.purpose}>
          <Select value={purpose} onChange={(e) => setPurpose(e.target.value as Purpose)} options={PURPOSES.map((p) => ({ value: p, label: t.purposes[p] }))} />
        </FormField>
        <FormField label={t.tone}>
          <Select value={tone} onChange={(e) => setTone(e.target.value as Tone)} options={TONES.map((x) => ({ value: x, label: t.tones[x] }))} />
        </FormField>
        <FormField label={t.topic} hint={t.topicHint}>
          <TextInput value={topic} onChange={(e) => setTopic(e.target.value)} maxLength={200} />
        </FormField>
      </div>
      <div className="ui-answer__row">
        <button type="button" className={`ui-btn${hasDraft ? '' : ' ui-btn--primary'}`} onClick={() => void write()} disabled={busy}>
          {busy ? t.writing : t.write}
        </button>
        {busy && (
          <span className="ui-answer__note" role="status">
            {t.writing}
          </span>
        )}
      </div>
      {reply && reply.status !== 'ok' && <p className="ui-message ui-message--warning">{reply.message}</p>}
      {hasDraft && (
        <>
          <FormField label={t.subject}>
            <TextInput value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={150} />
          </FormField>
          <FormField label={t.body}>
            <TextArea value={body} onChange={(e) => setBody(e.target.value)} rows={10} maxLength={3000} />
          </FormField>
          <div className="ui-answer__row">
            <CopyButton text={subject ? `${subject}\n\n${body}` : body} label={t.copy} doneLabel={t.copied} failedLabel={t.copyFailed} />
          </div>
          <p className="ui-answer__note">{t.neverSent}</p>
          <h4>{t.checkTitle}</h4>
          {allFlags.length === 0 ? (
            <p className="ui-answer__note">{t.checkNone}</p>
          ) : (
            <>
              <ul className="ui-flag-list">
                {allFlags.map((f, i) => (
                  <li key={`${f.start}-${i}`}>{flagNote(f)}</li>
                ))}
              </ul>
              <MarkedText label={t.markedLabel} pieces={markPieces(body, bodyFlags).map((p) => ({ text: p.text, note: p.flag ? flagNote(p.flag) : null }))} />
            </>
          )}
          {(reply.entries ?? []).length > 0 && (
            <>
              <h4>{t.usedLabel}</h4>
              <SourceList label={t.usedLabel} items={sources(reply.entries ?? [], dealLink)} />
            </>
          )}
        </>
      )}
    </AnswerBox>
  );
}

/** On a deal page: Ask and Draft, when AI is on. */
export function DealAssistant({ engagementId }: { engagementId: string }) {
  const aiOn = useAiSwitch();
  const [open, setOpen] = useState<'summary' | 'draft' | null>(null);
  if (aiOn.data !== true) return aiOn.data === false ? <p className="ui-muted">{t.off}</p> : null;
  return (
    <div className="ui-stack">
      <p className="ui-muted">{t.panelIntro}</p>
      <div className="ui-answer__row">
        <button type="button" className={`ui-btn${open === 'summary' ? ' ui-btn--primary' : ''}`} aria-pressed={open === 'summary'} onClick={() => setOpen('summary')}>
          {t.summarise}
        </button>
        <button type="button" className={`ui-btn${open === 'draft' ? ' ui-btn--primary' : ''}`} aria-pressed={open === 'draft'} onClick={() => setOpen('draft')}>
          {t.draftTitle}
        </button>
      </div>
      {open === 'summary' && <SummaryAnswer engagementId={engagementId} dealLink={null} auto />}
      {open === 'draft' && <DraftAnswer engagementId={engagementId} dealLink={null} />}
    </div>
  );
}
