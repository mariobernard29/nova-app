-- NŌVA cloud (docs/PLAN.md §3.5, M6): aggregates only, never raw samples.
-- Every table is owned by a user, cascades on account deletion, and is protected by RLS.

-- ---------------------------------------------------------------- profiles
create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  birth_year smallint check (birth_year between 1900 and 2100),
  sex text check (sex in ('male', 'female', 'other')),
  height_cm smallint check (height_cm between 80 and 260),
  weight_kg numeric(5, 1) check (weight_kg between 20 and 400),
  sleep_goal_min smallint check (sleep_goal_min between 240 and 720),
  steps_goal integer check (steps_goal between 0 and 100000),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- devices (no raw MAC: a hash)
create table public.devices (
  user_id uuid not null references auth.users (id) on delete cascade,
  device_hash text not null,
  model text not null,
  firmware text,
  last_seen_at timestamptz,
  primary key (user_id, device_hash)
);

-- ---------------------------------------------------------------- daily scores
create table public.daily_metrics (
  user_id uuid not null references auth.users (id) on delete cascade,
  date date not null,
  status text not null check (status in ('ok', 'calibrating', 'no_data')),
  readiness smallint check (readiness between 0 and 100),
  readiness_label text,
  recovery smallint check (recovery between 0 and 100),
  recovery_zone text,
  sleep_score smallint check (sleep_score between 0 and 100),
  sleep_min smallint,
  in_bed_min smallint,
  efficiency real,
  latency_min smallint,
  consistency real,
  sleep_need_min smallint,
  deep_min smallint,
  rem_min smallint,
  strain real check (strain between 0 and 21),
  strain_level text,
  trimp integer,
  training_load smallint,
  rhr real,
  hrv real,
  temp real,
  temp_dev real,
  spo2 real,
  steps integer,
  kcal real,
  algo_version smallint not null,
  computed_at timestamptz not null,
  primary key (user_id, date)
);

-- ---------------------------------------------------------------- sleep summaries (no segments)
create table public.sleep_summaries (
  user_id uuid not null references auth.users (id) on delete cascade,
  night_of date not null,
  start_at timestamptz not null,
  end_at timestamptz not null,
  asleep_min smallint not null,
  in_bed_min smallint not null,
  light_min smallint not null,
  deep_min smallint not null,
  rem_min smallint not null,
  awake_min smallint not null,
  efficiency real,
  updated_at timestamptz not null default now(),
  primary key (user_id, night_of)
);

-- ---------------------------------------------------------------- journal (last writer wins by updated_at)
create table public.journal_entries (
  user_id uuid not null references auth.users (id) on delete cascade,
  date date not null,
  mood smallint check (mood between 1 and 4),
  notes text check (char_length(notes) <= 5000),
  habits jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null,
  primary key (user_id, date)
);

-- ---------------------------------------------------------------- consents (versioned, revocable)
create table public.consents (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('health_processing', 'cloud_sync', 'terms')),
  version text not null,
  accepted_at timestamptz not null default now(),
  revoked_at timestamptz
);
create index consents_user_id_idx on public.consents (user_id);

-- ---------------------------------------------------------------- RLS: each user sees only their rows
do $$
declare
  t text;
begin
  foreach t in array array['profiles', 'devices', 'daily_metrics', 'sleep_summaries', 'journal_entries', 'consents'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy "own rows: select" on public.%I for select to authenticated using ((select auth.uid()) = user_id)', t);
    execute format(
      'create policy "own rows: insert" on public.%I for insert to authenticated with check ((select auth.uid()) = user_id)', t);
    execute format(
      'create policy "own rows: update" on public.%I for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)', t);
    execute format(
      'create policy "own rows: delete" on public.%I for delete to authenticated using ((select auth.uid()) = user_id)', t);
    -- Only signed-in users reach these tables through the Data API; anon gets nothing.
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end
$$;
