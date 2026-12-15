import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { sendExtract } from '../../ai/client';
import { useCurrentUser } from '../../app/auth';
import { googleCalendarUrl } from '../../lib/calendar';
import { formatDate, formatTimeRange, todayKey } from '../../lib/format';
import { describeError } from '../../lib/records';
import { ConfirmDialog, DateField, ErrorMessage, FormField, Loading, PeoplePicker, Select, TextInput } from '../../ui';
import { copy } from '../../copy/en';
import { useAddLogEntry } from '../activities/api';
import { activityTypeLabel } from '../activities/display';
import type { LogType } from '../activities/rules';
import { useSaveTask } from '../tasks/api';
import { useQuickAddLists, type Deal } from './api';
import { readSentence, type ReadResult, type Warning } from './parse';
import { formFrom, linkableDeals, planSave, type QuickForm, type Role } from './save';
import { useVoice } from './voice';
import { useAiSwitch } from '../suggestions/api';

const t = copy.quickAdd;
const c = t.check;
const MEETING_KINDS = ['meeting', 'call', 'bd_call', 'review', 'planning', 'internal', 'investor'] as const;
const DATE_WARNINGS = new Set<Warning['kind']>(['dateOrder', 'nextWeekday', 'sameWeekday', 'assumedToday', 'past', 'noDate']);
const day = (key: string) => formatDate(key, { weekday: true });

type Saved = { kind: 'meeting' | 'task'; title: string; date: string; start: string | null; end: string | null; details: string };

/** What AI search read from a sentence; the check screen opens filled in with it. */
export interface QuickAddPrefill {
  sentence: string;
  type: LogType | null;
  title: string | null;
  date: string | null;
  companyId: string | null;
}

export function QuickAddDialog({ onClose, prefill }: { onClose: () => void; prefill?: QuickAddPrefill }) {
  const user = useCurrentUser();
  const role: Role = user.role === 'management' ? 'management' : 'team';
  const lists = useQuickAddLists(true);
  const [sentence, setSentence] = useState(prefill?.sentence ?? '');
  const [step, setStep] = useState<'sentence' | 'check' | 'done'>('sentence');
  const [read, setRead] = useState<ReadResult | null>(null);
  const [form, setForm] = useState<QuickForm | null>(null);
  const [saved, setSaved] = useState<Saved | null>(null);
  const [sentenceError, setSentenceError] = useState<string | null>(null);

  function readIt() {
    if (!sentence.trim()) {
      setSentenceError(t.emptySentence);
      return;
    }
    if (!lists.data) return;
    const r = readSentence(sentence, { today: todayKey(), people: lists.data.people, companies: lists.data.companies });
    setRead(r);
    setForm(formFrom(r, lists.data.deals, role, user.id));
    setStep('check');
  }

  // From AI search: read the sentence by the rules, then use what AI read where it read more.
  const prefilled = useRef(false);
  useEffect(() => {
    if (!prefill || prefilled.current || !lists.data) return;
    prefilled.current = true;
    const r = readSentence(prefill.sentence, { today: todayKey(), people: lists.data.people, companies: lists.data.companies });
    const company = lists.data.companies.find((x) => x.id === prefill.companyId) ?? r.company;
    const merged: ReadResult = {
      ...r,
      type: prefill.type ?? r.type,
      title: prefill.title ?? r.title,
      date: prefill.date ?? r.date,
      company,
      companyChoices: company ? [] : r.companyChoices,
      // Warnings about what AI read differently no longer apply.
      warnings: r.warnings.filter(
        (w) =>
          !(prefill.date && prefill.date !== r.date && DATE_WARNINGS.has(w.kind)) &&
          !(prefill.type && w.kind === 'noType') &&
          !(company && w.kind === 'severalCompanies'),
      ),
    };
    setRead(merged);
    setForm(formFrom(merged, lists.data.deals, role, user.id));
    setStep('check');
  }, [prefill, lists.data, role, user.id]);

  if (step === 'done' && saved) return <DoneDialog saved={saved} onClose={onClose} onAnother={() => { setSentence(''); setSaved(null); setStep('sentence'); }} />;
  if (step === 'check' && read && form && lists.data) {
    return (
      <CheckDialog
        sentence={sentence}
        read={read}
        form={form}
        setForm={setForm}
        deals={lists.data.deals}
        companies={lists.data.companies}
        people={lists.data.people}
        role={role}
        me={user.id}
        onBack={() => setStep('sentence')}
        onClose={onClose}
        onSaved={(s) => {
          setSaved(s);
          setStep('done');
        }}
      />
    );
  }
  return (
    <ConfirmDialog
      open
      title={t.title}
      body={t.body}
      confirmLabel={t.read}
      cancelLabel={t.cancel}
      confirmDisabled={!lists.data}
      onConfirm={readIt}
      onCancel={onClose}
    >
      {lists.isPending && <Loading />}
      {lists.isError && <ErrorMessage message={t.loadError} onRetry={() => void lists.refetch()} />}
      <SentenceBox
        value={sentence}
        onChange={(v) => {
          setSentence(v);
          setSentenceError(null);
        }}
        onSubmit={readIt}
        error={sentenceError}
      />
    </ConfirmDialog>
  );
}

function SentenceBox({ value, onChange, onSubmit, error }: { value: string; onChange: (v: string) => void; onSubmit: () => void; error: string | null }) {
  const voice = useVoice((text) => onChange(text));
  return (
    <>
      <FormField label={t.sentence} error={error ?? undefined}>
        <TextInput
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              onSubmit();
            }
          }}
          placeholder={t.placeholder}
          maxLength={300}
          autoComplete="off"
          autoFocus
        />
      </FormField>
      {voice.supported ? (
        <div className="ui-quickadd__voice">
          <button
            type="button"
            className={`ui-btn ui-btn--small${voice.listening ? ' ui-btn--primary' : ''}`}
            aria-label={voice.listening ? t.micStop : t.micLabel}
            aria-pressed={voice.listening}
            onClick={voice.listening ? voice.stop : voice.start}
          >
            {voice.listening ? t.micStop : t.mic}
          </button>
          <span className="ui-muted" role="status">
            {voice.listening ? t.listening : t.voiceNote}
          </span>
        </div>
      ) : (
        <p className="ui-muted">{t.noVoice}</p>
      )}
      {voice.problem && <p className="ui-message ui-message--warning">{t.voiceProblems[voice.problem]}</p>}
    </>
  );
}

function warningText(w: Warning): string {
  const x = c.warnings;
  switch (w.kind) {
    case 'dateOrder':
      return x.dateOrder(day(w.chosen), day(w.other));
    case 'nextWeekday':
      return x.nextWeekday(day(w.chosen), day(w.other));
    case 'sameWeekday':
      return x.sameWeekday(day(w.chosen), day(w.other));
    case 'guessedPm':
      return x.guessedPm(formatTimeRange(w.time, null));
    case 'guessedAm':
      return x.guessedAm(formatTimeRange(w.time, null));
    case 'vagueTime':
      return x.vagueTime(w.word);
    case 'assumedToday':
      return x.assumedToday;
    case 'past':
      return x.past(day(w.date));
    case 'noDate':
      return x.noDate;
    case 'samePerson':
      return x.samePerson(w.word, w.names.join(' or '));
    case 'outsideName':
      return x.outsideName(w.name);
    case 'severalCompanies':
      return x.severalCompanies(w.names.join(', '));
    case 'noType':
      return x.noType;
  }
}

function CheckDialog({
  sentence,
  read,
  form,
  setForm,
  deals,
  companies,
  people,
  role,
  me,
  onBack,
  onClose,
  onSaved,
}: {
  sentence: string;
  read: ReadResult;
  form: QuickForm;
  setForm: (f: QuickForm) => void;
  deals: Deal[];
  companies: { id: string; name: string }[];
  people: { id: string; name: string }[];
  role: Role;
  me: string;
  onBack: () => void;
  onClose: () => void;
  onSaved: (s: Saved) => void;
}) {
  const addMeeting = useAddLogEntry();
  const navigate = useNavigate();
  const aiOn = useAiSwitch();
  const [aiBusy, setAiBusy] = useState(false);
  const [aiProblem, setAiProblem] = useState<string | null>(null);
  // Do requests: when the rules could not read every part, AI may try. Its
  // reading becomes a suggestion that is checked part by part before saving.
  const rulesStruggled =
    read.notUnderstood.length > 0 || read.warnings.some((w) => w.kind === 'noDate' || w.kind === 'noType' || w.kind === 'severalCompanies');

  async function readWithAi() {
    if (aiBusy) return;
    setAiBusy(true);
    setAiProblem(null);
    const r = await sendExtract(sentence, 'quick_add');
    setAiBusy(false);
    if (r.status === 'ok' && r.proposalId) {
      onClose();
      navigate(`/suggestions/${r.proposalId}`, { state: { existing: r.existing === true } });
    } else setAiProblem(r.message);
  }
  const addTask = useSaveTask();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const set = (patch: Partial<QuickForm>) => setForm({ ...form, ...patch });

  const mine = linkableDeals(deals, role, me);
  const dealsShown = form.companyId ? mine.filter((d) => d.company_id === form.companyId) : mine;
  const kinds = MEETING_KINDS.filter((k) => role === 'management' || k !== 'investor');
  const busy = addMeeting.isPending || addTask.isPending;

  async function save() {
    setFormError(null);
    const plan = planSave(form, deals, role, me);
    if (plan.kind === 'invalid') {
      setErrors(plan.errors);
      return;
    }
    setErrors({});
    try {
      const deal = deals.find((d) => d.id === form.dealId);
      if (plan.kind === 'task') await addTask.mutateAsync({ id: null, input: plan.input });
      else await addMeeting.mutateAsync(plan.input);
      onSaved({
        kind: plan.kind,
        title: plan.input.title,
        date: form.date,
        start: plan.kind === 'meeting' ? plan.input.start_time : null,
        end: plan.kind === 'meeting' ? plan.input.end_time : null,
        details: deal ? `${deal.company_name}${deal.name ? ` · ${deal.name}` : ''}` : '',
      });
    } catch (e) {
      setFormError(describeError(e));
    }
  }

  const alternative = (w: Warning) =>
    w.kind === 'dateOrder' || w.kind === 'nextWeekday' || w.kind === 'sameWeekday' ? (form.date === w.other ? w.chosen : w.other) : null;

  return (
    <ConfirmDialog
      open
      title={c.title}
      body={c.body}
      confirmLabel={c.save}
      cancelLabel={c.back}
      busy={busy}
      onConfirm={() => void save()}
      onCancel={onBack}
    >
      <p className="ui-quickadd__sentence">“{sentence}”</p>
      {read.warnings.length > 0 && (
        <div className="ui-message ui-message--warning" role="note" aria-label={c.checkThese}>
          <strong>{c.checkThese}</strong>
          <ul className="ui-quickadd__warnings">
            {read.warnings.map((w, i) => {
              const alt = alternative(w);
              return (
                <li key={i}>
                  {warningText(w)}{' '}
                  {alt && (
                    <button type="button" className="ui-btn ui-btn--small" onClick={() => set({ date: alt })}>
                      {c.use(day(alt))}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}
      {rulesStruggled && aiOn.data === true && (
        <div className="ui-message ui-message--info">
          <p>{copy.ai.paste.quickAddHint}</p>
          <button type="button" className="ui-btn ui-btn--small" disabled={aiBusy} aria-busy={aiBusy} onClick={() => void readWithAi()}>
            {copy.ai.paste.quickAddTry}
          </button>{' '}
          {aiBusy && <span role="status">{copy.ai.paste.reading}</span>}
          {aiProblem && <p role="alert">{aiProblem}</p>}
        </div>
      )}
      {read.dateText && <p className="ui-muted">{c.readFrom(read.dateText)}</p>}
      {read.notUnderstood.length > 0 && <p className="ui-muted">{c.notUnderstood(read.notUnderstood.join(', '))}</p>}

      <FormField label={c.saveAs}>
        <Select
          value={form.saveAs}
          onChange={(e) => set({ saveAs: e.target.value as QuickForm['saveAs'] })}
          options={[
            { value: 'meeting', label: c.asMeeting },
            { value: 'task', label: c.asTask },
          ]}
        />
      </FormField>
      <div className="ui-form-grid">
        {form.saveAs === 'meeting' && (
          <FormField label={c.type} error={errors.type}>
            <Select value={form.type} onChange={(e) => set({ type: e.target.value as QuickForm['type'] })} options={kinds.map((k) => ({ value: k, label: activityTypeLabel(k) }))} />
          </FormField>
        )}
        <FormField label={c.date} required error={errors.date ?? errors.due_date}>
          <DateField value={form.date} onChange={(v) => set({ date: v })} />
        </FormField>
      </div>
      <div className="ui-form-grid">
        <FormField label={c.start} error={errors.start_time}>
          <TextInput type="time" value={form.start} onChange={(e) => set({ start: e.target.value })} />
        </FormField>
        <FormField label={c.end} error={errors.end_time}>
          <TextInput type="time" value={form.end} onChange={(e) => set({ end: e.target.value })} />
        </FormField>
      </div>
      <FormField label={c.titleField} required error={errors.title}>
        <TextInput value={form.title} onChange={(e) => set({ title: e.target.value })} maxLength={200} />
      </FormField>
      {form.saveAs === 'meeting' && (
        <>
          <div className="ui-form-grid">
            <FormField label={c.company}>
              <Select
                value={form.companyId}
                onChange={(e) => {
                  const companyId = e.target.value;
                  const open = mine.filter((d) => d.company_id === companyId && !d.stage_is_terminal);
                  set({ companyId, dealId: open.length === 1 ? open[0].id : '' });
                }}
                options={[{ value: '', label: c.noCompany }, ...companies.map((x) => ({ value: x.id, label: x.name }))]}
              />
            </FormField>
            <FormField label={c.deal} hint={role === 'team' ? c.teamDealHint : undefined} error={errors.engagement_id}>
              <Select
                value={form.dealId}
                onChange={(e) => set({ dealId: e.target.value })}
                options={[
                  { value: '', label: c.noDeal },
                  ...dealsShown.map((d) => ({ value: d.id, label: `${d.company_name} · ${d.name ?? ''} (${d.track.toUpperCase()})` })),
                ]}
              />
            </FormField>
          </div>
          <PeoplePicker legend={c.people} people={people.map((p) => ({ id: p.name, name: p.name }))} value={form.people} onChange={(v) => set({ people: v })} />
          <FormField label={c.others} hint={c.othersHint}>
            <TextInput value={form.others} onChange={(e) => set({ others: e.target.value })} maxLength={500} />
          </FormField>
        </>
      )}
      {formError && <ErrorMessage message={formError} />}
    </ConfirmDialog>
  );
}

function DoneDialog({ saved, onClose, onAnother }: { saved: Saved; onClose: () => void; onAnother: () => void }) {
  const d = t.done;
  const when = `${day(saved.date)}${saved.start ? `, ${formatTimeRange(saved.start, saved.end)}` : ''}`;
  return (
    <ConfirmDialog open title={d.title} confirmLabel={d.close} cancelLabel={d.another} onConfirm={onClose} onCancel={onAnother}>
      <p role="status">{saved.kind === 'meeting' ? d.meeting(saved.title, when) : d.task(saved.title, day(saved.date))}</p>
      {saved.kind === 'meeting' && (
        <>
          <p className="ui-muted">{d.calendarHint}</p>
          <a
            className="ui-btn ui-btn--primary"
            href={googleCalendarUrl({ title: saved.title, date: saved.date, start: saved.start, end: saved.end, details: saved.details || null })}
            target="_blank"
            rel="noopener noreferrer"
          >
            {d.calendar}
          </a>
        </>
      )}
    </ConfirmDialog>
  );
}
