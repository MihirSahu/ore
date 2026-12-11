---
name: ore-app-contract
description: The rules every Ore-built app must follow so it passes Ore's ship gate (auth, per-user data, Row Level Security, migrations). Load before creating tables, writing RLS policies, adding auth, or touching anything that stores user data.
---

# Ore app contract

Ore's ship gate runs these checks before the app can deploy:

1. **Build** – `npm run build` (typecheck + Vite build) must succeed.
2. **Sign-up** – a new user can sign up with email and password and gets a session immediately (email confirmation is turned off for this project).
3. **Cross-user attack** – Ore signs up user A and user B. A creates rows. B then tries to `select`, `update` and `delete` A's rows in every table in the `public` schema, using the anon key and B's session. Any success fails the gate. Ore also tries reading every table with no session at all.
4. **Security Advisor** – Supabase's security lints must report no `ERROR`-level issues (for example, RLS disabled on a public table).

## Rules

### Auth
- Email + password with `supabase.auth.signUp` / `signInWithPassword`. No magic links or OAuth (there is no email inbox and no OAuth app).
- Show a sign-in view (sign in + sign up in one view) whenever there is no session. Track the session with `supabase.auth.getSession()` plus `supabase.auth.onAuthStateChange`.
- Provide a sign-out action (in the sidebar, a menu or a settings view).

### Tables
- Every table in `public` that holds user data has `user_id uuid not null default auth.uid() references auth.users(id) on delete cascade`.
- Turn on RLS in the same migration that creates the table: `alter table public.x enable row level security;`
- Write one policy per action, scoped to `authenticated`, comparing `(select auth.uid()) = user_id`:

```sql
create policy "x_select_own" on public.x for select to authenticated using ((select auth.uid()) = user_id);
create policy "x_insert_own" on public.x for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "x_update_own" on public.x for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "x_delete_own" on public.x for delete to authenticated using ((select auth.uid()) = user_id);
create index on public.x (user_id);
-- New projects may not expose tables to the Data API by default: grant explicitly.
grant select, insert, update, delete on public.x to authenticated;
```

- Data meant to be shared (a public feed, a shared board) is fine, but say so in a SQL comment on the policy (`comment on policy ... is 'public read: ...'`) and still restrict writes to the owner.
- Child tables (for example `items` under `lists`) also carry their own `user_id`. Do not rely on joins for access control.
- Never use the service role key, `security definer` functions that bypass RLS, or `grant ... to anon` on user data. Grant table privileges to `authenticated` only (plus `select` to `anon` for data that is deliberately public).
- Views must use `with (security_invoker = true)`.
- Functions must set `search_path`: `create function ... set search_path = ''`.

### Migrations
- One file per change in `supabase/migrations/`, named `<YYYYMMDDHHMMSS>_<snake_name>.sql`, never edited after it is applied.
- Apply with `./ore/db-push.sh`. If it fails, read the error, write a new migration that fixes it, and push again.
- Write TypeScript types for your tables by hand in `src/lib/types.ts`.

### Client code
- Insert without sending `user_id`. The column default fills it in.
- Handle errors from every Supabase call and show them in the UI (a toast is fine).
