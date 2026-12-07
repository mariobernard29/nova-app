-- Nutrition (food log + custom foods) and weight goal. Same rules as the rest of NŌVA cloud:
-- owned by a user, cascade on account deletion, RLS "own rows", last writer wins by updated_at.

alter table public.profiles
  add column weight_goal text not null default 'maintain' check (weight_goal in ('lose', 'maintain', 'gain')),
  add column goal_rate_kg_week numeric(3, 2) not null default 0.5 check (goal_rate_kg_week between 0 and 1.5);

create table public.food_entries (
  user_id uuid not null references auth.users (id) on delete cascade,
  id uuid not null,
  date date not null,
  meal text not null check (meal in ('breakfast', 'lunch', 'dinner', 'snack')),
  food_id text check (char_length(food_id) <= 200),
  name text not null check (char_length(name) <= 300),
  grams numeric(7, 1) not null check (grams >= 0 and grams <= 100000),
  kcal numeric(7, 1) not null check (kcal >= 0),
  protein numeric(6, 1) not null check (protein >= 0),
  carbs numeric(6, 1) not null check (carbs >= 0),
  fat numeric(6, 1) not null check (fat >= 0),
  logged_at timestamptz not null,
  updated_at timestamptz not null,
  deleted boolean not null default false,
  primary key (user_id, id)
);
create index food_entries_user_date_idx on public.food_entries (user_id, date);

create table public.custom_foods (
  user_id uuid not null references auth.users (id) on delete cascade,
  id text not null check (char_length(id) <= 200),
  barcode text check (char_length(barcode) <= 32),
  name text not null check (char_length(name) <= 300),
  brand text check (char_length(brand) <= 200),
  kcal_100g numeric(7, 1) not null check (kcal_100g >= 0),
  protein_100g numeric(6, 1) not null check (protein_100g >= 0),
  carbs_100g numeric(6, 1) not null check (carbs_100g >= 0),
  fat_100g numeric(6, 1) not null check (fat_100g >= 0),
  fiber_100g numeric(6, 1) check (fiber_100g >= 0),
  serving_g numeric(7, 1) check (serving_g > 0),
  serving_label text check (char_length(serving_label) <= 100),
  updated_at timestamptz not null,
  primary key (user_id, id)
);

do $$
declare
  t text;
begin
  foreach t in array array['food_entries', 'custom_foods'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy "own rows: select" on public.%I for select to authenticated using ((select auth.uid()) = user_id)', t);
    execute format(
      'create policy "own rows: insert" on public.%I for insert to authenticated with check ((select auth.uid()) = user_id)', t);
    execute format(
      'create policy "own rows: update" on public.%I for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)', t);
    execute format(
      'create policy "own rows: delete" on public.%I for delete to authenticated using ((select auth.uid()) = user_id)', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end
$$;
