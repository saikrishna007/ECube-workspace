import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { useLocation } from 'react-router-dom';
import { describeError } from '../../lib/records';
import { requireSupabase } from '../../lib/supabase';
import { ConfirmDialog, ErrorMessage, FormField, TextArea, useToast } from '../../ui';
import { copy } from '../../copy/en';
import { feedbackInput, pageAddress } from './rules';

const t = copy.feedback;

/** "Send feedback" in the top bar of every page. Sends the message and the page address. */
export function FeedbackButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="ui-btn ui-btn--small" onClick={() => setOpen(true)}>
        {t.button}
      </button>
      {open && <FeedbackDialog onClose={() => setOpen(false)} />}
    </>
  );
}

function FeedbackDialog({ onClose }: { onClose: () => void }) {
  const location = useLocation();
  const page = pageAddress(location.pathname, location.search);
  const toast = useToast();
  const [message, setMessage] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const send = useMutation({
    mutationFn: async (text: string) => {
      // Insert only: the sender is filled in by the database.
      const { error: e } = await requireSupabase().from('feedback').insert({ page, message: text });
      if (e) throw e;
    },
  });

  async function submit() {
    setFormError(null);
    const parsed = feedbackInput.safeParse(message);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? t.required);
      return;
    }
    setError(null);
    try {
      await send.mutateAsync(parsed.data);
      toast.show(t.sent);
      onClose();
    } catch (e) {
      setFormError(describeError(e));
    }
  }

  return (
    <ConfirmDialog open title={t.title} body={t.body} confirmLabel={t.send} busy={send.isPending} onConfirm={() => void submit()} onCancel={onClose}>
      <FormField label={t.field} required hint={t.page(page)} error={error ?? undefined}>
        <TextArea value={message} onChange={(e) => setMessage(e.target.value)} rows={5} maxLength={2000} placeholder={t.placeholder} autoFocus />
      </FormField>
      {formError && <ErrorMessage message={formError} />}
    </ConfirmDialog>
  );
}
