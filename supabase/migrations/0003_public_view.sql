-- Anyone can view every project (timeline, gate results, preview), signed in
-- or not, so judges and visitors can follow builds. Only Ore's server writes
-- (service role); starting and changing builds is checked in the API.
create policy "runs_select_public" on public.runs
  for select to anon, authenticated using (true);
create policy "run_events_select_public" on public.run_events
  for select to anon, authenticated using (true);
create policy "gate_checks_select_public" on public.gate_checks
  for select to anon, authenticated using (true);
