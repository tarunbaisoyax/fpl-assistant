-- Phase 1 schema. Paste into Supabase > SQL Editor > Run.
-- One season per database: FPL reuses ids 1..n every season, so mixing two
-- seasons in one table would silently corrupt it. The ingest script checks this.
-- All prices are integers in tenths of a million, as FPL sends them (62 = £6.2m).

begin;

create table public.teams (
  id          int  primary key,          -- FPL id, resets every season
  code        int  not null unique,      -- stable across seasons
  name        text not null,
  short_name  text not null
);

create table public.positions (
  id          int  primary key,          -- 1 GKP, 2 DEF, 3 MID, 4 FWD
  name        text not null,
  short_name  text not null,
  squad_count int  not null,             -- how many of the 15 (2/5/5/3)
  min_play    int  not null,             -- formation rule: min in starting XI
  max_play    int  not null              -- formation rule: max in starting XI
);

create table public.gameweeks (
  id             int primary key,
  name           text not null,
  deadline_time  timestamptz not null,
  is_previous    boolean not null,
  is_current     boolean not null,
  is_next        boolean not null,
  finished       boolean not null,
  data_checked   boolean not null,       -- true once bonus points are final
  average_score  int,
  highest_score  int
);

create table public.players (
  id                     int  primary key,       -- FPL id, resets every season
  code                   int  not null unique,   -- stable across seasons
  team_id                int  not null references public.teams (id),
  position_id            int  not null references public.positions (id),
  first_name             text not null,
  second_name            text not null,
  web_name               text not null,

  -- price and ownership
  now_cost               int  not null,
  cost_change_start      int  not null,
  selected_by_percent    numeric not null,
  transfers_in_event     int  not null,
  transfers_out_event    int  not null,

  -- availability
  status                 text not null,          -- a available, d doubtful, i injured,
                                                 -- s suspended, u unavailable/left, n ineligible
  can_select             boolean not null,       -- false = hide from the squad builder
  news                   text not null,
  news_added             timestamptz,
  chance_this_round      int,                    -- null = no news, NOT 0%
  chance_next_round      int,                    -- null = no news, NOT 0%

  -- season totals
  total_points           int  not null,
  event_points           int  not null,
  points_per_game        numeric not null,
  form                   numeric not null,
  ep_next                numeric,                -- FPL's own expected points
  minutes                int  not null,
  starts                 int  not null,
  goals_scored           int  not null,
  assists                int  not null,
  clean_sheets           int  not null,
  goals_conceded         int  not null,
  saves                  int  not null,
  bonus                  int  not null,
  bps                    int  not null,
  yellow_cards           int  not null,
  red_cards              int  not null,
  defensive_contribution int  not null,
  expected_goals         numeric not null,
  expected_assists       numeric not null,
  expected_goals_conceded numeric not null,

  -- set pieces (1 = first choice)
  penalties_order        int,
  corners_order          int,
  freekicks_order        int
);

-- One row per player per day. FPL's main feed only shows today's values, so this
-- history cannot be rebuilt later. Later runs on the same UTC day overwrite.
create table public.player_snapshots (
  snapshot_date        date not null,
  player_id            int  not null references public.players (id),
  now_cost             int  not null,
  selected_by_percent  numeric not null,
  transfers_in_event   int  not null,
  transfers_out_event  int  not null,
  status               text not null,
  chance_next_round    int,
  primary key (player_id, snapshot_date)
);

create table public.fixtures (
  id                int primary key,
  gameweek_id       int references public.gameweeks (id),  -- null = postponed, no new date
  kickoff_time      timestamptz,                           -- null = not scheduled
  home_team_id      int not null references public.teams (id),
  away_team_id      int not null references public.teams (id),
  home_score        int,
  away_score        int,
  home_difficulty   int not null,        -- how hard this is FOR the home team (1-5)
  away_difficulty   int not null,        -- how hard this is FOR the away team (1-5)
  started           boolean not null,
  finished          boolean not null,
  check (home_team_id <> away_team_id)
);

create table public.chips (
  id          int  primary key,
  name        text not null,             -- wildcard, freehit, bboost, 3xc
  start_gw    int  not null references public.gameweeks (id),
  stop_gw     int  not null references public.gameweeks (id)
);

-- Exactly one row. Rules come from FPL, so a rule change needs no code change.
create table public.game_config (
  id          int primary key default 1 check (id = 1),
  season      text  not null,            -- e.g. 2026-27
  settings    jsonb not null,            -- squad size, budget, max per club, ...
  scoring     jsonb,                     -- points per goal, assist, ... by position
  synced_at   timestamptz not null       -- written last, so it means "all tables are fresh"
);

-- One row per run, so you can see whether the pipeline is healthy.
create table public.ingest_runs (
  id           bigint generated always as identity primary key,
  finished_at  timestamptz not null default now(),
  status       text not null check (status in ('ok', 'skipped', 'error')),
  duration_ms  int,
  row_counts   jsonb,
  message      text
);

-- ---------------------------------------------------------------- access ---
-- Two locks, both needed. GRANT decides which role may touch a table at all;
-- RLS then decides which rows. New Supabase projects grant nothing by default.

alter table public.teams       enable row level security;
alter table public.positions   enable row level security;
alter table public.gameweeks   enable row level security;
alter table public.players     enable row level security;
alter table public.player_snapshots enable row level security;
alter table public.fixtures    enable row level security;
alter table public.chips       enable row level security;
alter table public.game_config enable row level security;
alter table public.ingest_runs enable row level security;

-- Older projects grant everything by default, so start from zero either way.
revoke all on public.teams, public.positions, public.gameweeks, public.players,
  public.fixtures, public.chips, public.game_config, public.ingest_runs,
  public.player_snapshots
  from anon, authenticated, service_role;

-- The browser (publishable key) may read FPL data and nothing else.
grant select on public.teams, public.positions, public.gameweeks, public.players,
  public.fixtures, public.chips, public.game_config, public.player_snapshots
  to anon, authenticated;

create policy "public read" on public.teams       for select to anon, authenticated using (true);
create policy "public read" on public.positions   for select to anon, authenticated using (true);
create policy "public read" on public.gameweeks   for select to anon, authenticated using (true);
create policy "public read" on public.players     for select to anon, authenticated using (true);
create policy "public read" on public.player_snapshots for select to anon, authenticated using (true);
create policy "public read" on public.fixtures    for select to anon, authenticated using (true);
create policy "public read" on public.chips       for select to anon, authenticated using (true);
create policy "public read" on public.game_config for select to anon, authenticated using (true);

-- The ingest script (secret key) may read and write. No delete: it never needs it.
grant select, insert, update on public.teams, public.positions, public.gameweeks,
  public.players, public.fixtures, public.chips, public.game_config, public.ingest_runs,
  public.player_snapshots
  to service_role;

commit;
