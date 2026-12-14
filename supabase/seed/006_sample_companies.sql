-- Sample companies and contacts for the TEST project only. Never run on live.
-- Every name, email and phone number here is made up.
--
-- Run in the Supabase SQL editor of the test project after migration 006.
-- Owners are left empty: assign them from the app as management.
-- Safe to run twice: names that already exist are skipped.

insert into public.companies (name, sector, notes) values
  ('Sample Solar Co', 'Energy', 'Sample record. Rooftop solar developer.'),
  ('Demo Water Ltd', 'Water', 'Sample record. Water treatment.'),
  ('Test Agritech', 'Agriculture', 'Sample record.'),
  ('Example Health', 'Healthcare', 'Sample record. Clinic network.'),
  ('Mock Mobility', 'Transport', 'Sample record. Electric fleet operator.'),
  ('Placeholder Foods', 'Food', 'Sample record.'),
  ('Dummy Textiles', 'Manufacturing', 'Sample record.'),
  ('Trial Energy', 'Energy', 'Sample record. Wind and storage.'),
  ('Specimen Fintech', 'Financial services', 'Sample record.'),
  ('Fictional Cement', 'Manufacturing', 'Sample record.')
on conflict (name_key) do nothing;

-- Two or three contacts per company, some not contacted for over six months
-- so the Review contacts list has something to show.
insert into public.contacts (company_id, name, role, email, phone, last_contacted_at)
select c.id, v.name, v.role, v.email, v.phone, v.last_contacted_at
from (values
  ('Sample Solar Co', 'Asha Sample', 'CFO', 'asha.sample@example.com', '+91 90000 00001', now() - interval '20 days'),
  ('Sample Solar Co', 'Ravi Sample', 'Head of sustainability', 'ravi.sample@example.com', null, now() - interval '8 months'),
  ('Demo Water Ltd', 'Meera Sample', 'Managing director', 'meera.sample@example.com', '+91 90000 00002', now() - interval '3 months'),
  ('Test Agritech', 'Kabir Sample', 'Founder', 'kabir.sample@example.com', null, null),
  ('Example Health', 'Neha Sample', 'Company secretary', 'neha.sample@example.com', '+91 90000 00003', now() - interval '1 month'),
  ('Mock Mobility', 'Arjun Sample', 'CEO', 'arjun.sample@example.com', null, now() - interval '9 months'),
  ('Placeholder Foods', 'Divya Sample', 'Finance manager', 'divya.sample@example.com', null, now() - interval '2 months'),
  ('Dummy Textiles', 'Vikram Sample', 'Plant head', null, '+91 90000 00004', now() - interval '14 months'),
  ('Trial Energy', 'Priya Sample', 'Investor relations', 'priya.sample@example.com', null, now() - interval '10 days'),
  ('Specimen Fintech', 'Rahul Sample', 'COO', 'rahul.sample@example.com', null, now() - interval '7 months'),
  ('Fictional Cement', 'Sana Sample', 'ESG lead', 'sana.sample@example.com', '+91 90000 00005', now() - interval '5 days')
) as v(company, name, role, email, phone, last_contacted_at)
join public.companies c on c.name = v.company
where not exists (
  select 1 from public.contacts k where k.company_id = c.id and k.name = v.name
);
