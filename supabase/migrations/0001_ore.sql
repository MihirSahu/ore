-- Ore's own database: runs, their live event timeline and ship gate checks.
-- Browsers read their own rows (RLS) and receive changes over Realtime.
-- Only Ore's server writes, with the service role.

create table public.runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  prompt text not null,
  title text not null,
  slug text not null,
  status text not null default 'queued'
    check (status in ('queued', 'provisioning', 'building', 'ready', 'gating', 'gate_failed', 'deploying', 'live', 'failed', 'stopped')),
  phase text,
  vm_name text,
  preview_url text,
  agent_session_id text,
  app_project_ref text,
  app_supabase_url text,
  deploy_url text,
  cost_usd numeric(10, 4) not null default 0,
  input_tokens bigint not null default 0,
  output_tokens bigint not null default 0,
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index runs_user_id_created_at_idx on public.runs (user_id, created_at desc);

create table public.run_events (
  id bigint generated always as identity primary key,
  run_id uuid not null references public.runs (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  -- status | user | text | tool | plan | result | error | gate | deploy
  kind text not null,
  title text not null,
  detail text,
  -- running | ok | error (tool calls update this when their result arrives)
  state text,
  tool_name text,
  tool_use_id text,
  data jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index run_events_run_id_id_idx on public.run_events (run_id, id);
create index run_events_user_id_idx on public.run_events (user_id);
create unique index run_events_tool_use_id_idx on public.run_events (run_id, tool_use_id) where tool_use_id is not null;

create table public.gate_checks (
  run_id uuid not null references public.runs (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  key text not null check (key in ('build', 'signup', 'cross_user', 'advisor')),
  position int not null,
  label text not null,
  status text not null default 'pending' check (status in ('pending', 'running', 'passed', 'failed', 'skipped')),
  summary text,
  detail jsonb,
  updated_at timestamptz not null default now(),
  primary key (run_id, key)
);

create index gate_checks_user_id_idx on public.gate_checks (user_id);

alter table public.runs enable row level security;
alter table public.run_events enable row level security;
alter table public.gate_checks enable row level security;

create policy "runs_select_own" on public.runs
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "run_events_select_own" on public.run_events
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "gate_checks_select_own" on public.gate_checks
  for select to authenticated using ((select auth.uid()) = user_id);

create or replace function public.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger runs_touch before update on public.runs
  for each row execute function public.touch_updated_at();
create trigger run_events_touch before update on public.run_events
  for each row execute function public.touch_updated_at();
create trigger gate_checks_touch before update on public.gate_checks
  for each row execute function public.touch_updated_at();

alter publication supabase_realtime add table public.runs, public.run_events, public.gate_checks;
