// Fetches bootstrap-static + fixtures from FPL and upserts them into Supabase.
// Run locally:  node --env-file=.env.local scripts/ingest.mjs
// Safe to re-run: every write is an upsert (insert, or update if the id exists).

import { createClient } from '@supabase/supabase-js';
import { forecastAll } from '../lib/forecast.ts';
import { readScoring } from '../lib/model.ts';

const FPL = process.env.FPL_API_BASE || 'https://fantasy.premierleague.com/api';
const { SUPABASE_URL, SUPABASE_SECRET_KEY } = process.env;

if (!SUPABASE_URL || !SUPABASE_SECRET_KEY) {
  console.error('Missing SUPABASE_URL or SUPABASE_SECRET_KEY.');
  process.exit(1);
}

const db = createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, {
  auth: { persistSession: false },
});

// ------------------------------------------------------------------ fetch ---

class GameUpdating extends Error {}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function fetchFpl(path, attempts = 3) {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(`${FPL}/${path}/`, {
        headers: { 'User-Agent': 'fpl-assistant (student learning project)' },
        signal: AbortSignal.timeout(30_000),
      });
      // FPL returns 503 while it processes a deadline. Expected, not a bug.
      if (res.status === 503) throw new GameUpdating(`FPL is updating (${path} returned 503)`);
      if (!res.ok) throw new Error(`FPL ${path} returned HTTP ${res.status}`);
      return await res.json();
    } catch (err) {
      if (attempt >= attempts) throw err;
      console.warn(`${err.message} - retry ${attempt} of ${attempts - 1}`);
      await sleep(attempt * 2000);
    }
  }
}

// --------------------------------------------------------------- validate ---
// The API is unofficial and can change without notice. Checking before writing
// means a bad response leaves yesterday's good data in place.

function validate(boot, fixtures) {
  const problems = [];
  const check = (ok, message) => ok || problems.push(message);

  check(boot.teams?.length === 20, `expected 20 teams, got ${boot.teams?.length}`);
  check(boot.events?.length === 38, `expected 38 gameweeks, got ${boot.events?.length}`);
  check(boot.element_types?.length === 4, `expected 4 positions, got ${boot.element_types?.length}`);
  check(boot.elements?.length >= 300, `expected 300+ players, got ${boot.elements?.length}`);
  check(boot.chips?.length > 0, 'no chips');
  check(boot.game_settings?.squad_total_spend > 0, 'no budget in game_settings');
  check(fixtures?.length === 380, `expected 380 fixtures, got ${fixtures?.length}`);

  if (problems.length) throw new Error(`Unexpected FPL data: ${problems.join('; ')}`);
}

// '2026-08-21T17:30:00Z' -> '2026-27'
function seasonOf(events) {
  const year = new Date(events[0].deadline_time).getUTCFullYear();
  return `${year}-${String(year + 1).slice(2)}`;
}

// -------------------------------------------------------------- transform ---
// Pick only the columns we use. A renamed FPL field arrives as undefined, and
// the "not null" columns in the schema then reject it instead of storing blanks.

const toTeam = (t) => ({ id: t.id, code: t.code, name: t.name, short_name: t.short_name });

const toPosition = (p) => ({
  id: p.id,
  name: p.singular_name,
  short_name: p.singular_name_short,
  squad_count: p.squad_select,
  min_play: p.squad_min_play,
  max_play: p.squad_max_play,
});

const toGameweek = (e) => ({
  id: e.id,
  name: e.name,
  deadline_time: e.deadline_time,
  is_previous: e.is_previous,
  is_current: e.is_current,
  is_next: e.is_next,
  finished: e.finished,
  data_checked: e.data_checked,
  average_score: e.average_entry_score,
  highest_score: e.highest_score,
});

const toPlayer = (p) => ({
  id: p.id,
  code: p.code,
  team_id: p.team,
  position_id: p.element_type,
  first_name: p.first_name,
  second_name: p.second_name,
  web_name: p.web_name,
  now_cost: p.now_cost,
  cost_change_start: p.cost_change_start,
  selected_by_percent: p.selected_by_percent,
  transfers_in_event: p.transfers_in_event,
  transfers_out_event: p.transfers_out_event,
  status: p.status,
  can_select: p.can_select,
  news: p.news,
  news_added: p.news_added,
  chance_this_round: p.chance_of_playing_this_round,
  chance_next_round: p.chance_of_playing_next_round,
  total_points: p.total_points,
  event_points: p.event_points,
  points_per_game: p.points_per_game,
  form: p.form,
  ep_next: p.ep_next,
  minutes: p.minutes,
  starts: p.starts,
  goals_scored: p.goals_scored,
  assists: p.assists,
  clean_sheets: p.clean_sheets,
  goals_conceded: p.goals_conceded,
  saves: p.saves,
  bonus: p.bonus,
  bps: p.bps,
  yellow_cards: p.yellow_cards,
  red_cards: p.red_cards,
  defensive_contribution: p.defensive_contribution,
  expected_goals: p.expected_goals,
  expected_assists: p.expected_assists,
  expected_goals_conceded: p.expected_goals_conceded,
  penalties_order: p.penalties_order,
  corners_order: p.corners_and_indirect_freekicks_order,
  freekicks_order: p.direct_freekicks_order,
});

// Players who have left the league are skipped: their numbers no longer change.
const toSnapshot = (date) => (p) => ({
  snapshot_date: date,
  player_id: p.id,
  now_cost: p.now_cost,
  selected_by_percent: p.selected_by_percent,
  transfers_in_event: p.transfers_in_event,
  transfers_out_event: p.transfers_out_event,
  status: p.status,
  chance_next_round: p.chance_of_playing_next_round,
});

const toFixture = (f) => ({
  id: f.id,
  gameweek_id: f.event,
  kickoff_time: f.kickoff_time,
  home_team_id: f.team_h,
  away_team_id: f.team_a,
  home_score: f.team_h_score,
  away_score: f.team_a_score,
  home_difficulty: f.team_h_difficulty,
  away_difficulty: f.team_a_difficulty,
  started: f.started ?? false, // null while a fixture has no date
  finished: f.finished,
});

const toChip = (c) => ({ id: c.id, name: c.name, start_gw: c.start_event, stop_gw: c.stop_event });

// One gameweek's results for every player, from event/{id}/live.
function toGames(gw, live, boot, fixtures) {
  const teamOf = new Map(boot.elements.map((p) => [p.id, p.team]));
  const sides = new Map(fixtures.map((f) => [f.id, [f.team_h, f.team_a]]));
  return live.elements
    .filter((e) => teamOf.has(e.id) && e.explain.length > 0)
    .map((e) => {
      const team = teamOf.get(e.id);
      const s = e.stats;
      return {
        player_id: e.id,
        gameweek_id: gw,
        // If their club wasn't in that match, they have moved since.
        team_id: e.explain.every((x) => sides.get(x.fixture)?.includes(team)) ? team : null,
        minutes: s.minutes,
        starts: s.starts,
        points: s.total_points,
        goals: s.goals_scored,
        assists: s.assists,
        xg: s.expected_goals,
        xa: s.expected_assists,
        saves: s.saves,
        bonus: s.bonus,
        defensive: s.defensive_contribution,
        yellow: s.yellow_cards,
        red: s.red_cards,
      };
    });
}

// ------------------------------------------------------------------ store ---

async function upsert(table, rows) {
  const { error } = await db.from(table).upsert(rows);
  if (error) throw new Error(`Writing ${table} failed: ${error.message}`);
  console.log(`${table}: ${rows.length}`);
  return rows.length;
}

// Supabase returns at most 1,000 rows a time.
async function readAll(table, order) {
  const rows = [];
  for (let from = 0; ; from += 1000) {
    let query = db.from(table).select('*');
    for (const column of order) query = query.order(column);
    const { data, error } = await query.range(from, from + 999);
    if (error) throw new Error(`Reading ${table} failed: ${error.message}`);
    rows.push(...data);
    if (data.length < 1000) return rows;
  }
}

// Fetches any gameweek we don't have, plus the latest two, which can still
// change: bonus points and corrections arrive after the final whistle.
async function updateHistory(boot, fixtures) {
  const latest = boot.events.find((e) => e.is_current)?.id ?? 0;
  const stored = new Set((await readAll('player_gameweeks', ['gameweek_id', 'player_id'])).map((r) => r.gameweek_id));
  let written = 0;
  for (let gw = 1; gw <= latest; gw++) {
    if (stored.has(gw) && gw < latest - 1) continue;
    const rows = toGames(gw, await fetchFpl(`event/${gw}/live`), boot, fixtures);
    if (rows.length) written += await upsert('player_gameweeks', rows);
  }
  return written;
}

async function updateForecasts(boot, fixtures) {
  const next = boot.events.find((e) => e.is_next)?.id;
  if (!next) return 0; // the season is over
  const history = await readAll('player_gameweeks', ['gameweek_id', 'player_id']);
  const games = history.map((r) => ({ ...r, player: r.player_id, team: r.team_id, gw: r.gameweek_id }));
  const matches = fixtures.map((f) => ({
    gw: f.event, home: f.team_h, away: f.team_a, homeScore: f.team_h_score, awayScore: f.team_a_score,
    finished: f.finished_provisional ?? f.finished, kickoff: f.kickoff_time,
  }));
  const people = boot.elements.map((p) => ({
    id: p.id, team: p.team, pos: p.element_type, price: p.now_cost,
    status: p.can_select ? p.status : 'u', chance: p.chance_of_playing_next_round, news: p.news,
  }));
  const { players, teams } = forecastAll(
    games, matches, people, readScoring(boot.game_config.scoring), next, new Date(),
  );
  await upsert('player_forecasts', players);
  await upsert('team_forecasts', teams);
  await upsert('forecast_log', players.map((p) => ({
    gameweek_id: next, player_id: p.player_id, points: p.points[0],
  })));
  return players.length;
}

async function assertSameSeason(season) {
  const { data, error } = await db.from('game_config').select('season').maybeSingle();
  if (error) throw new Error(`Reading game_config failed: ${error.message}`);
  if (data && data.season !== season) {
    throw new Error(
      `Database holds ${data.season} but FPL is now serving ${season}. ` +
        'Player ids are reused each season: empty the tables before loading the new one.',
    );
  }
}

async function logRun(run) {
  const { error } = await db.from('ingest_runs').insert(run);
  if (error) console.error(`Could not log this run: ${error.message}`);
}

// ------------------------------------------------------------------- main ---

const startedAt = Date.now();
const elapsed = () => Date.now() - startedAt;

try {
  const [boot, fixtures] = await Promise.all([fetchFpl('bootstrap-static'), fetchFpl('fixtures')]);
  validate(boot, fixtures);

  const season = seasonOf(boot.events);
  await assertSameSeason(season);

  // Order matters: parents before the rows that reference them.
  // These are separate requests, not one transaction. If one fails midway the
  // next run repairs it, because every write is an upsert.
  const counts = {};
  counts.teams = await upsert('teams', boot.teams.map(toTeam));
  counts.positions = await upsert('positions', boot.element_types.map(toPosition));
  counts.gameweeks = await upsert('gameweeks', boot.events.map(toGameweek));
  counts.players = await upsert('players', boot.elements.map(toPlayer));
  const today = new Date().toISOString().slice(0, 10); // UTC date
  counts.player_snapshots = await upsert(
    'player_snapshots',
    boot.elements.filter((p) => p.can_select).map(toSnapshot(today)),
  );
  counts.fixtures = await upsert('fixtures', fixtures.map(toFixture));
  counts.chips = await upsert('chips', boot.chips.map(toChip));
  counts.player_gameweeks = await updateHistory(boot, fixtures);
  counts.player_forecasts = await updateForecasts(boot, fixtures);
  await upsert('game_config', [
    {
      id: 1,
      season,
      settings: boot.game_settings,
      scoring: boot.game_config?.scoring ?? null,
      synced_at: new Date().toISOString(),
    },
  ]);

  await logRun({ status: 'ok', duration_ms: elapsed(), row_counts: counts });
  console.log(`Done: ${season}, ${elapsed()} ms`);
} catch (err) {
  const skipped = err instanceof GameUpdating;
  await logRun({ status: skipped ? 'skipped' : 'error', duration_ms: elapsed(), message: err.message });
  if (skipped) {
    console.log(`Skipped: ${err.message}`);
  } else {
    console.error(err.message);
    process.exitCode = 1; // makes the GitHub Actions run go red and email you
  }
}
