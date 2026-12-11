-- What kind of app a run builds. Existing runs are web apps.
alter table public.runs
  add column kind text not null default 'web' check (kind in ('web', 'mobile', 'desktop'));
