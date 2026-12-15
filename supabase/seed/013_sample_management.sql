-- Sample investor conversations, candidates, compliance items and EI
-- disbursements for the TEST project only. Never run on live. Every name and
-- amount here is made up.
--
-- Run in the Supabase SQL editor of the test project after migration 013.
-- Due dates and months are set relative to today, so Compliance always shows
-- something overdue and something due soon, and the EI tracker has this
-- financial year's months. Safe to run twice: if the samples are already
-- there, nothing is added.

do $$
declare
  owners uuid[];
  today date := public.today_ist();
  fy_start date := make_date(public.fy_start_year(public.today_ist()), 4, 1);
  this_month date := date_trunc('month', public.today_ist())::date;
begin
  -- Owners: management people first; anyone who has signed in if there are none.
  select array_agg(p.id order by p.name) into owners
  from public.profiles p
  join public.allowed_users a on a.email = lower(p.email) and a.deleted_at is null and a.role = 'management'
  where p.deleted_at is null;
  if owners is null then
    select array_agg(id order by name) into owners from public.profiles where deleted_at is null;
  end if;
  if owners is null then
    raise notice 'No one has signed in yet. Sign in once, then run this file again.';
    return;
  end if;

  if exists (select 1 from public.investor_conversations where name like 'Sample %') then
    raise notice 'Sample management records are already there; nothing added.';
    return;
  end if;

  insert into public.investor_conversations (name, type, status, notes, owner_id, last_contacted_at)
  values
    ('Sample strategic investor', 'Strategic', 'onboard', 'Sample: equity tranche received last year.', owners[1], now() - interval '40 days'),
    ('Sample rights issue, existing shareholders', 'Existing shareholders', 'closed', 'Sample: all shareholders took part.', owners[1], now() - interval '90 days'),
    ('Sample overseas partner', 'Strategic', 'stalled', 'Sample: no reply after two follow-ups.', owners[array_length(owners, 1)], now() - interval '35 days'),
    ('Sample impact fund', 'Impact fund', 'in_progress', 'Sample: proposal and contacts expected soon.', owners[array_length(owners, 1)], now() - interval '6 days'),
    ('Sample family office', 'Family office', 'in_progress', 'Sample: first call done, deck shared.', owners[1], now() - interval '2 days'),
    ('Sample angel network', 'Angel network', 'in_progress', null, owners[1], null);

  insert into public.candidates (name, role, source, stage, notes, owner_id)
  values
    ('Sample Candidate One', 'ESG Analyst', 'Referral, 3 years experience', 'interview', 'Sample: second round next week.', owners[1]),
    ('Sample Candidate Two', 'Financial Analyst', 'Internal referral', 'assessment', 'Sample: case study sent.', owners[array_length(owners, 1)]),
    ('Sample Candidate Three', 'Content and partnerships', 'Direct application', 'review', null, owners[1]),
    ('Sample Candidate Four', 'ESG Analyst', 'Campus', 'offer', 'Sample: offer sent, reply due Friday.', owners[1]),
    ('Sample Candidate Five', 'Intern', 'Campus', 'joined', null, owners[array_length(owners, 1)]),
    ('Sample Candidate Six', 'Financial Analyst', 'Job portal', 'rejected', 'Sample: not enough modelling experience.', owners[1]);

  insert into public.compliance_items (title, authority, period, due_date, status, owner_id, source_url, notes)
  values
    ('Sample TDS return', 'Income Tax Department', 'Last quarter', today - 30, 'filed', owners[1], 'https://example.com/sample-tds', null),
    ('Sample GST return', 'GST Network', 'Last month', today + 6, 'pending', owners[1], 'https://example.com/sample-gst', 'Sample: invoices with the accountant.'),
    ('Sample annual company filing', 'Registrar of Companies', 'Last financial year', today - 3, 'in_progress', owners[array_length(owners, 1)], null, 'Sample: waiting for the auditor.'),
    ('Sample statutory audit', 'Statutory auditor', 'Last financial year', today + 40, 'in_progress', owners[1], null, null),
    ('Sample professional tax', 'State tax office', 'This year', today + 14, 'pending', owners[1], null, null),
    ('Sample board meeting minutes', 'Company secretary', 'This quarter', null, 'pending', owners[array_length(owners, 1)], null, 'Sample: date to be fixed.');

  insert into public.ei_disbursements (investee, month, amount, currency, kind, notes)
  select s.investee, s.month, s.amount, 'INR', case when s.month <= this_month then 'actual' else 'planned' end, s.notes
  from (values
    ('Sample Investee A', fy_start, 60000::numeric, 'Sample: advance.'),
    ('Sample Investee B', (fy_start + interval '1 month')::date, 500000::numeric, null),
    ('Sample Investee B', (fy_start + interval '3 months')::date, 600000::numeric, null),
    ('Sample Investee B', (fy_start + interval '4 months')::date, 800000::numeric, null),
    ('Sample Investee C', (fy_start + interval '6 months')::date, 400000::numeric, null),
    ('Sample Investee A', (fy_start + interval '8 months')::date, 750000::numeric, null),
    ('Sample Investee C', (fy_start + interval '10 months')::date, 900000::numeric, 'Sample: second tranche.')
  ) as s(investee, month, amount, notes);

  -- A sample commitment, only if none has been set.
  update public.settings set value = '6000000'
  where key = 'ei_annual_commitment' and (value is null or value = 'null'::jsonb);
end;
$$;
