-- Sample Financials and Statement of accounts snapshots for the TEST project
-- only. Never run on live. Every figure is made up (not the demo's numbers and
-- not ECube's accounts), and both snapshots are marked as test figures, so the
-- screens show a "Test figures" warning above them.
--
-- Run in the Supabase SQL editor of the test project after migration 014.
-- Safe to run twice: it adds nothing if sample snapshots already exist.
-- Dates follow today: this financial year, snapshot at the end of last month.

do $$
declare
  fy integer := public.fy_start_year(public.today_ist());
  as_of date := greatest(make_date(fy, 4, 1), date_trunc('month', public.today_ist())::date - 1);
  n integer := (extract(year from as_of)::integer - fy) * 12 + extract(month from as_of)::integer - 3;
  soa jsonb;
  fin jsonb;
begin
  if exists (select 1 from public.sheet_snapshots where is_sample) then
    return;
  end if;

  -- 12 months, April first; actual figures only up to the snapshot month.
  create temp table m on commit drop as
    select g, g <= n as has_actual from generate_series(1, 12) g;

  soa := jsonb_build_array(
    jsonb_build_object('group', 'revenue', 'name', 'Training delivery', 'type', 'actual', 'value', null,
      'months', (select jsonb_agg(case when has_actual then 210000 + 15000 * (g % 4) end order by g) from m)),
    jsonb_build_object('group', 'revenue', 'name', 'Training delivery', 'type', 'budget', 'value', null,
      'months', (select jsonb_agg(240000 order by g) from m)),
    jsonb_build_object('group', 'revenue', 'name', 'Advisory fees', 'type', 'actual', 'value', null,
      'months', (select jsonb_agg(case when has_actual then 60000 * (g % 3) end order by g) from m)),
    jsonb_build_object('group', 'revenue', 'name', 'Advisory fees', 'type', 'budget', 'value', null,
      'months', (select jsonb_agg(70000 order by g) from m)),
    jsonb_build_object('group', 'cost_of_delivery', 'name', 'Trainer fees', 'type', 'actual', 'value', null,
      'months', (select jsonb_agg(case when has_actual then 70000 + 5000 * (g % 2) end order by g) from m)),
    jsonb_build_object('group', 'cost_of_delivery', 'name', 'Trainer fees', 'type', 'budget', 'value', null,
      'months', (select jsonb_agg(75000 order by g) from m)),
    jsonb_build_object('group', 'operating_expenses', 'name', 'Salaries', 'type', 'actual', 'value', null,
      'months', (select jsonb_agg(case when has_actual then 180000 end order by g) from m)),
    jsonb_build_object('group', 'operating_expenses', 'name', 'Salaries', 'type', 'budget', 'value', null,
      'months', (select jsonb_agg(185000 order by g) from m)),
    jsonb_build_object('group', 'operating_expenses', 'name', 'Travel', 'type', 'actual', 'value', null,
      'months', (select jsonb_agg(case when has_actual then 12000 + 4000 * (g % 3) end order by g) from m)),
    jsonb_build_object('group', 'operating_expenses', 'name', 'Travel', 'type', 'budget', 'value', null,
      'months', (select jsonb_agg(15000 order by g) from m)),
    jsonb_build_object('group', 'bank', 'name', 'opening_balance', 'type', 'actual', 'value', null,
      'months', (select jsonb_agg(case when g = 1 then 900000 end order by g) from m)),
    jsonb_build_object('group', 'bank', 'name', 'equity_raised', 'type', 'actual', 'value', null,
      'months', (select jsonb_agg(case when has_actual then case when g = 2 then 1500000 else 0 end end order by g) from m)),
    jsonb_build_object('group', 'bank', 'name', 'closing_balance', 'type', 'actual', 'value', null,
      'months', (select jsonb_agg(case when has_actual then 900000 + case when g >= 2 then 1500000 else 0 end - 20000 * g end order by g) from m))
  );

  fin := jsonb_build_array(
    jsonb_build_object('group', 'revenue', 'name', 'Training delivery', 'type', 'actual', 'value', null,
      'months', (select jsonb_agg(case when has_actual then 210000 + 15000 * (g % 4) end order by g) from m)),
    jsonb_build_object('group', 'revenue', 'name', 'Training delivery', 'type', 'budget', 'value', null,
      'months', (select jsonb_agg(240000 order by g) from m)),
    jsonb_build_object('group', 'revenue', 'name', 'Advisory fees', 'type', 'actual', 'value', null,
      'months', (select jsonb_agg(case when has_actual then 60000 * (g % 3) end order by g) from m)),
    jsonb_build_object('group', 'revenue', 'name', 'Advisory fees', 'type', 'budget', 'value', null,
      'months', (select jsonb_agg(70000 order by g) from m)),
    -- EBITDA as the sheet states it. The last month is deliberately off by
    -- 5,000 so the "Figures that disagree" list has something to show.
    jsonb_build_object('group', 'ebitda', 'name', null, 'type', 'actual', 'value', null,
      'months', (select jsonb_agg(case when has_actual then
        (210000 + 15000 * (g % 4)) + 60000 * (g % 3) - (70000 + 5000 * (g % 2)) - 180000 - (12000 + 4000 * (g % 3))
        + case when g = n then 5000 else 0 end end order by g) from m)),
    jsonb_build_object('group', 'ebitda', 'name', null, 'type', 'budget', 'value', null,
      'months', (select jsonb_agg(240000 + 70000 - 75000 - 185000 - 15000 order by g) from m)),
    jsonb_build_object('group', 'cash_balance', 'name', null, 'type', 'actual', 'value', null,
      'months', (select jsonb_agg(case when has_actual then 900000 + case when g >= 2 then 1500000 else 0 end - 20000 * g end order by g) from m)),
    jsonb_build_object('group', 'confirmed_pipeline', 'name', 'Base', 'type', null, 'value', 1850000,
      'months', (select jsonb_agg(null::numeric order by g) from m)),
    jsonb_build_object('group', 'deal', 'name', 'Sample Solar Co', 'type', null, 'value', 450000,
      'months', (select jsonb_agg(null::numeric order by g) from m)),
    jsonb_build_object('group', 'deal', 'name', 'Demo Water Ltd', 'type', null, 'value', 300000,
      'months', (select jsonb_agg(null::numeric order by g) from m))
  );

  insert into public.sheet_snapshots (source, fy_start, as_of, rows, file_name, is_sample) values
    ('statement_of_accounts', fy, as_of, soa, 'sample_statement_of_accounts.csv', true),
    ('financials', fy, as_of, fin, 'sample_financials.csv', true);
end $$;
