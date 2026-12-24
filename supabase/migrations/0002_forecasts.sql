-- Phase 2: what every player did each gameweek, and what we expect next.

-- One row per player per gameweek (double gameweeks are added together).
create table public.player_gameweeks (
  player_id    int not null references public.players (id),
  gameweek_id  int not null references public.gameweeks (id),
  team_id      int references public.teams (id),  -- null if they have since moved club
  minutes      int not null,
  starts       int not null,
  points       int not null,
  goals        int not null,
  assists      int not null,
  xg           numeric not null,
  xa           numeric not null,
  saves        int not null,
  bonus        int not null,
  defensive    int not null,
  yellow       int not null,
  red          int not null,
  primary key (gameweek_id, player_id)
);

-- Written by the scheduled job, so the website only has to read. Arrays start
-- at from_gameweek and hold one number per remaining gameweek.
create table public.player_forecasts (
  player_id      int primary key references public.players (id),
  from_gameweek  int not null references public.gameweeks (id),
  points         numeric[] not null,
  start_chance   numeric not null,   -- the rest describe the next gameweek only
  goals          numeric not null,
  assists        numeric not null,
  clean_sheet    numeric not null
);

create table public.team_forecasts (
  team_id        int primary key references public.teams (id),
  from_gameweek  int not null references public.gameweeks (id),
  scored         numeric[] not null,  -- expected goals for
  conceded       numeric[] not null   -- expected goals against
);

-- The last forecast made before each deadline, to check accuracy later.
create table public.forecast_log (
  gameweek_id  int not null references public.gameweeks (id),
  player_id    int not null references public.players (id),
  points       numeric not null,
  primary key (gameweek_id, player_id)
);

alter table public.player_gameweeks enable row level security;
alter table public.player_forecasts enable row level security;
alter table public.team_forecasts   enable row level security;
alter table public.forecast_log     enable row level security;

revoke all on public.player_gameweeks, public.player_forecasts,
  public.team_forecasts, public.forecast_log
  from anon, authenticated, service_role;

grant select on public.player_gameweeks, public.player_forecasts,
  public.team_forecasts, public.forecast_log to anon, authenticated;
grant select, insert, update on public.player_gameweeks, public.player_forecasts,
  public.team_forecasts, public.forecast_log to service_role;

create policy "public read" on public.player_gameweeks for select to anon, authenticated using (true);
create policy "public read" on public.player_forecasts for select to anon, authenticated using (true);
create policy "public read" on public.team_forecasts   for select to anon, authenticated using (true);
create policy "public read" on public.forecast_log     for select to anon, authenticated using (true);
