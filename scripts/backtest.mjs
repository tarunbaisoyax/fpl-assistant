// How good is the forecast? For each past gameweek, forecast it using only
// earlier gameweeks, then compare with what happened.
// Run:  npm run backtest      (needs no keys: it only reads public tables)
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from '../lib/config.ts';
import { buildModel, readScoring } from '../lib/model.ts';

const FIRST = 6; // earlier than this there is too little to go on

async function read(path) {
  const rows = [];
  for (let from = 0; ; from += 1000) {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
      headers: { apikey: SUPABASE_PUBLISHABLE_KEY, Range: `${from}-${from + 999}` },
    });
    if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
    const page = await res.json();
    rows.push(...page);
    if (page.length < 1000) return rows;
  }
}

const [history, fixtureRows, players, [config]] = await Promise.all([
  read('player_gameweeks?order=gameweek_id,player_id'),
  read('fixtures?order=id'),
  read('players?select=id,team_id,position_id,now_cost&order=id'),
  read('game_config?select=scoring'),
]);
const games = history.map((r) => ({ ...r, player: r.player_id, team: r.team_id, gw: r.gameweek_id }));
const fixtures = fixtureRows.map((f) => ({
  gw: f.gameweek_id, home: f.home_team_id, away: f.away_team_id, homeScore: f.home_score,
  awayScore: f.away_score, finished: f.finished, kickoff: f.kickoff_time,
}));
const people = players.map((p) => ({
  id: p.id, team: p.team_id, pos: p.position_id, price: p.now_cost, status: 'a', chance: null, news: '',
}));

const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length;
const score = { forecast: { miss: [], top: [] }, form: { miss: [], top: [] } };
const last = Math.max(...games.map((g) => g.gw));

for (let gw = FIRST; gw <= last; gw++) {
  const model = buildModel(games, fixtures, people, readScoring(config.scoring), gw);
  const matches = fixtures.filter((f) => f.gw === gw);
  const actual = new Map(games.filter((g) => g.gw === gw).map((g) => [g.player, g.points]));
  const rows = [];
  for (const p of people) {
    const recent = games.filter((g) => g.player === p.id && g.gw < gw && g.gw >= gw - 4);
    // Judge on players anyone might pick: on the pitch in the last three weeks.
    if (!actual.has(p.id) || !recent.some((g) => g.gw >= gw - 3 && g.minutes > 0)) continue;
    let forecast = 0;
    for (const f of matches) {
      if (f.home === p.team) forecast += model.match(p, f.away, true).points;
      if (f.away === p.team) forecast += model.match(p, f.home, false).points;
    }
    rows.push({ actual: actual.get(p.id), forecast, form: recent.reduce((sum, g) => sum + g.points, 0) / 4 });
  }
  for (const by of ['forecast', 'form']) {
    score[by].miss.push(...rows.map((r) => (r[by] - r.actual) ** 2));
    score[by].top.push(mean([...rows].sort((a, b) => b[by] - a[by]).slice(0, 30).map((r) => r.actual)));
  }
}

console.log(`GW${FIRST} to GW${last}`);
console.table(Object.fromEntries(Object.entries(score).map(([by, s]) => [
  by === 'form' ? 'last four gameweeks (form)' : 'this forecast',
  { 'typical miss (points)': Math.sqrt(mean(s.miss)).toFixed(2), 'average score of its top 30': mean(s.top).toFixed(2) },
])));
