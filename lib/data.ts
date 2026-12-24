import { cacheLife } from "next/cache";
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "./config";
import type { Player, Rules } from "./squad";

export type Team = { id: number; name: string; short: string };
export type Match = { opponent: number; home: boolean; difficulty: number };
export type Gameweek = { id: number; deadline: string; finished: boolean; average: number };
export type ChipWindow = { name: string; start: number; stop: number };
export type TeamForecast = { scored: number[]; conceded: number[] };
export type FplData = {
  teamForecasts: Record<number, TeamForecast>;
  season: string;
  syncedAt: string;
  rules: Rules;
  teams: Team[];
  players: Player[];
  gameweeks: Gameweek[];
  chips: ChipWindow[];
  current: number | null;
  next: { id: number; deadline: string } | null;
  // upcoming[teamId][n] = that team's matches in the nth gameweek from now.
  // Usually one; none in a blank gameweek, two in a double.
  upcoming: Record<number, Match[][]>;
};

const GAMEWEEKS_AHEAD = 8;

async function read<T>(path: string): Promise<T> {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    headers: { apikey: SUPABASE_PUBLISHABLE_KEY },
  });
  if (!res.ok) throw new Error(`Supabase ${path.split("?")[0]}: HTTP ${res.status}`);
  return res.json();
}

type PlayerRow = {
  id: number; web_name: string; first_name: string; second_name: string;
  team_id: number; position_id: number; now_cost: number; form: number;
  total_points: number; selected_by_percent: number; event_points: number; status: string;
  chance_next_round: number | null; news: string; can_select: boolean;
};
type PositionRow = {
  id: number; name: string; short_name: string;
  squad_count: number; min_play: number; max_play: number;
};
type FixtureRow = {
  gameweek_id: number; home_team_id: number; away_team_id: number;
  home_difficulty: number; away_difficulty: number;
};
type ForecastRow = {
  player_id: number; from_gameweek: number; points: number[];
  start_chance: number; goals: number; assists: number; clean_sheet: number;
};
type TeamForecastRow = { team_id: number; from_gameweek: number; scored: number[]; conceded: number[] };
type GameweekRow = {
  id: number; deadline_time: string; finished: boolean; average_score: number | null;
  is_current: boolean; is_next: boolean;
};
type ConfigRow = {
  season: string; synced_at: string;
  settings: { squad_total_spend: number; squad_team_limit: number; max_extra_free_transfers: number };
};

export async function getFplData(): Promise<FplData> {
  "use cache";
  // Visitors share one cached copy, refreshed at most every 30 minutes, so page
  // views never add load to Supabase. If a refresh fails, the old copy stays up.
  cacheLife({ stale: 300, revalidate: 1800, expire: 604800 });

  const [teams, positions, players, [config], gameweeks, chips, forecasts, teamForecasts] = await Promise.all([
    read<{ id: number; name: string; short_name: string }[]>("teams?select=id,name,short_name&order=name"),
    read<PositionRow[]>("positions?order=id"),
    read<PlayerRow[]>(
      "players?select=id,web_name,first_name,second_name,team_id,position_id,now_cost,form," +
        "total_points,selected_by_percent,event_points,status,chance_next_round,news,can_select&order=id",
    ),
    read<ConfigRow[]>("game_config?select=season,synced_at,settings"),
    read<GameweekRow[]>("gameweeks?select=id,deadline_time,finished,average_score,is_current,is_next&order=id"),
    read<{ name: string; start_gw: number; stop_gw: number }[]>("chips?select=name,start_gw,stop_gw&order=start_gw,id"),
    read<ForecastRow[]>("player_forecasts"),
    read<TeamForecastRow[]>("team_forecasts"),
  ]);
  if (!config || players.length === 0) throw new Error("The database is empty. Run the ingest first.");

  // By the clock, not FPL's flag: the flag only moves when our next fetch runs,
  // which can be hours after a deadline.
  const now = Date.now();
  const next = gameweeks.find((g) => new Date(g.deadline_time).getTime() > now);
  const upcoming: FplData["upcoming"] = {};
  if (next) {
    const fixtures = await read<FixtureRow[]>(
      `fixtures?gameweek_id=gte.${next.id}&gameweek_id=lt.${next.id + GAMEWEEKS_AHEAD}&order=kickoff_time`,
    );
    for (const t of teams) upcoming[t.id] = Array.from({ length: GAMEWEEKS_AHEAD }, () => []);
    for (const f of fixtures) {
      const n = f.gameweek_id - next.id;
      upcoming[f.home_team_id][n].push({ opponent: f.away_team_id, home: true, difficulty: f.home_difficulty });
      upcoming[f.away_team_id][n].push({ opponent: f.home_team_id, home: false, difficulty: f.away_difficulty });
    }
  }

  // Arrays start at the gameweek the forecast was made for. Drop any that have
  // passed, so index 0 is always the next gameweek.
  const fromNext = (row: { from_gameweek: number }, values: number[]) =>
    next ? values.slice(Math.max(0, next.id - row.from_gameweek)) : [];
  const forecastOf = new Map(forecasts.map((f) => [f.player_id, f]));

  return {
    teamForecasts: Object.fromEntries(
      teamForecasts.map((t) => [t.team_id, { scored: fromNext(t, t.scored), conceded: fromNext(t, t.conceded) }]),
    ),
    season: config.season,
    syncedAt: config.synced_at,
    rules: {
      budget: config.settings.squad_total_spend,
      clubLimit: config.settings.squad_team_limit,
      maxFreeTransfers: config.settings.max_extra_free_transfers + 1,
      positions: positions.map((p) => ({
        id: p.id, name: p.name, short: p.short_name,
        count: p.squad_count, min: p.min_play, max: p.max_play,
      })),
    },
    teams: teams.map((t) => ({ id: t.id, name: t.name, short: t.short_name })),
    players: players.map((p) => {
      const f = forecastOf.get(p.id);
      return {
      id: p.id, name: p.web_name, fullName: `${p.first_name} ${p.second_name}`,
      team: p.team_id, pos: p.position_id, price: p.now_cost, form: p.form,
      points: p.total_points, owned: p.selected_by_percent, gwPoints: p.event_points, status: p.status,
      chance: p.chance_next_round, news: p.news, selectable: p.can_select,
        forecast: f ? fromNext(f, f.points) : [], start: f?.start_chance ?? 0,
        goals: f?.goals ?? 0, assists: f?.assists ?? 0, cleanSheet: f?.clean_sheet ?? 0,
      };
    }),
    gameweeks: gameweeks.map((g) => ({
      id: g.id, deadline: g.deadline_time, finished: g.finished, average: g.average_score ?? 0,
    })),
    chips: chips.map((c) => ({ name: c.name, start: c.start_gw, stop: c.stop_gw })),
    current: gameweeks.find((g) => g.is_current)?.id ?? null,
    next: next ? { id: next.id, deadline: next.deadline_time } : null,
    upcoming,
  };
}
