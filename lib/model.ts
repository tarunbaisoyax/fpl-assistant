// The points forecast. Plain arithmetic, no AI: every number can be traced.
//
// For each player and match it asks: how long will they play, how many goals
// should each side score, and what is this player's share of the points?
// scripts/backtest.mjs measures how good it is on past gameweeks.

export type Game = {
  // one player in one gameweek
  player: number;
  team: number | null; // team at the time, null if unknown
  gw: number;
  minutes: number;
  starts: number;
  points: number;
  goals: number;
  assists: number;
  xg: number;
  xa: number;
  saves: number;
  bonus: number;
  defensive: number; // defensive contributions
  yellow: number;
  red: number;
};
export type Fixture = {
  gw: number | null;
  home: number;
  away: number;
  homeScore: number | null;
  awayScore: number | null;
  finished: boolean;
  kickoff: string | null;
};
export type Who = {
  id: number;
  team: number;
  pos: number;
  price: number;
  status: string;
  chance: number | null;
  news: string;
};
export type ByPosition = Record<number, number>;
export type Scoring = {
  goal: ByPosition;
  cleanSheet: ByPosition;
  concededPair: ByPosition; // per two goals conceded
  defensive: ByPosition;
  assist: number;
  appearance: number;
  sixty: number; // total for playing 60 minutes or more
  yellow: number;
  red: number;
  savesPerPoint: number;
};
export type Forecast = {
  points: number;
  start: number; // chance of starting
  minutes: number;
  goals: number;
  assists: number;
  cleanSheet: number; // chance
};

// Tuned on the 2025-26 season only, then checked on 2026-27.
export const SETTINGS = {
  xgWeight: 0.85, // trust chances more than goals, which are noisier
  teamMemory: 40, // gameweeks for a result to lose about two thirds of its weight
  teamPrior: 2, // matches' worth of "average team" mixed in
  playerMemory: 16,
  playerPrior: 15, // matches' worth of "typical player at this price"
  minutesMemory: 1.2, // line-ups change fast: last week matters most
  homeAdvantage: 1.2,
  lineupFade: 0.75, // how quickly last week's line-up stops mattering
};
export type Settings = typeof SETTINGS;

const GKP = 1, DEF = 2;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

// E[floor(X / size)] for X ~ Poisson(mean): saves come in threes, goals conceded in twos.
function expectedGroups(mean: number, size: number): number {
  let p = Math.exp(-mean), total = 0;
  for (let k = 0; k < 25; k++) {
    total += p * Math.floor(k / size);
    p *= mean / (k + 1);
  }
  return total;
}

export type Model = ReturnType<typeof buildModel>;

// Uses only games before `nextGw`, so the same code can be tested on the past.
export function buildModel(
  games: Game[], fixtures: Fixture[], people: Who[], scoring: Scoring, nextGw: number,
  settings: Settings = SETTINGS,
) {
  const s = settings;
  const past = games.filter((g) => g.gw < nextGw);
  const played = fixtures.filter((f) => f.gw !== null && f.gw < nextGw && f.finished && f.homeScore !== null);
  const teams = [...new Set(fixtures.flatMap((f) => [f.home, f.away]))];

  // ---- how many matches each team had each gameweek (0, 1 or 2)
  const matches = new Map<string, number>();
  for (const f of played)
    for (const t of [f.home, f.away]) matches.set(`${t}:${f.gw}`, (matches.get(`${t}:${f.gw}`) ?? 0) + 1);
  const matchesFor = (team: number, gw: number) => matches.get(`${team}:${gw}`) ?? 0;

  // ---- team strength
  const teamXg = new Map<string, number>();
  for (const g of past)
    if (g.team !== null) teamXg.set(`${g.team}:${g.gw}`, (teamXg.get(`${g.team}:${g.gw}`) ?? 0) + g.xg);
  const created = (team: number, gw: number, goals: number) =>
    s.xgWeight * ((teamXg.get(`${team}:${gw}`) ?? goals) / Math.max(1, matchesFor(team, gw))) + (1 - s.xgWeight) * goals;

  const results = played.map((f) => ({
    home: f.home,
    away: f.away,
    homeMade: created(f.home, f.gw!, f.homeScore!),
    awayMade: created(f.away, f.gw!, f.awayScore!),
    weight: Math.exp(-(nextGw - f.gw!) / s.teamMemory),
  }));
  const weightSum = results.reduce((a, r) => a + r.weight, 0);
  const average = weightSum
    ? results.reduce((a, r) => a + r.weight * (r.homeMade + r.awayMade), 0) / (2 * weightSum)
    : 1.4;
  const homeUp = Math.sqrt(s.homeAdvantage), awayDown = 1 / homeUp;

  // Each side's goals = average x its attack x the opponent's leakiness. Solve
  // both by repeating, so a team isn't flattered by weak opponents.
  let attack = new Map(teams.map((t) => [t, 1]));
  let leak = new Map(teams.map((t) => [t, 1]));
  for (let round = 0; round < 12; round++) {
    const made = new Map(teams.map((t) => [t, [s.teamPrior, s.teamPrior]]));
    const let_in = new Map(teams.map((t) => [t, [s.teamPrior, s.teamPrior]]));
    for (const r of results)
      for (const [us, them, goals, venue] of [
        [r.home, r.away, r.homeMade, homeUp], [r.away, r.home, r.awayMade, awayDown],
      ] as const) {
        const a = made.get(us)!, l = let_in.get(them)!;
        a[0] += (r.weight * goals) / average;
        a[1] += r.weight * leak.get(them)! * venue;
        l[0] += (r.weight * goals) / average;
        l[1] += r.weight * attack.get(us)! * venue;
      }
    attack = new Map([...made].map(([t, [x, y]]) => [t, x / y]));
    leak = new Map([...let_in].map(([t, [x, y]]) => [t, x / y]));
  }
  // Goals `team` should score against `opponent`.
  const goalsFor = (team: number, opponent: number, home: boolean) =>
    average * (attack.get(team) ?? 1) * (leak.get(opponent) ?? 1) * (home ? homeUp : awayDown);
  // How this match compares with the team's usual one: above 1 is easier to score in.
  const ease = (opponent: number, home: boolean) => (leak.get(opponent) ?? 1) * (home ? homeUp : awayDown);

  const easeInGw = new Map<string, number>();
  for (const f of played)
    for (const [t, o, home] of [[f.home, f.away, true], [f.away, f.home, false]] as const) {
      const key = `${t}:${f.gw}`;
      easeInGw.set(key, (easeInGw.get(key) ?? 0) + ease(o, home) / matchesFor(t, f.gw!));
    }

  // ---- players
  const byPlayer = new Map<number, Game[]>();
  for (const g of past) {
    const list = byPlayer.get(g.player);
    if (list) list.push(g);
    else byPlayer.set(g.player, [g]);
  }

  type Totals = { nineties: number; goal: number; assist: number; save: number; bonus: number; card: number; starts: number; solid: number };
  const totals = new Map<number, Totals>();
  for (const p of people) {
    const t: Totals = { nineties: 0, goal: 0, assist: 0, save: 0, bonus: 0, card: 0, starts: 0, solid: 0 };
    for (const g of byPlayer.get(p.id) ?? []) {
      if (g.minutes === 0) continue;
      const w = Math.exp(-(nextGw - g.gw) / s.playerMemory);
      const easier = g.team === null ? 1 : (easeInGw.get(`${g.team}:${g.gw}`) ?? 1);
      t.nineties += (w * g.minutes) / 90;
      // Divide by how easy the match was, to compare like with like.
      t.goal += (w * (s.xgWeight * g.xg + (1 - s.xgWeight) * g.goals)) / easier;
      t.assist += (w * (s.xgWeight * g.xa + (1 - s.xgWeight) * g.assists)) / easier;
      t.save += w * g.saves;
      t.bonus += w * g.bonus;
      t.card += w * (g.yellow * scoring.yellow + g.red * scoring.red);
      t.starts += w * g.starts;
      t.solid += w * Math.min(g.starts, Math.floor(g.defensive / (p.pos === DEF ? 10 : 12)));
    }
    totals.set(p.id, t);
  }

  // What a player at this price and position usually does, from everyone's data.
  type Rate = "goal" | "assist" | "save" | "bonus" | "card" | "solid";
  const typical = new Map<string, (price: number) => number>();
  for (const pos of [1, 2, 3, 4])
    for (const rate of ["goal", "assist", "save", "bonus", "card", "solid"] as Rate[]) {
      let w = 0, wx = 0, wy = 0, wxx = 0, wxy = 0;
      for (const p of people) {
        if (p.pos !== pos) continue;
        const t = totals.get(p.id)!;
        const size = rate === "solid" ? t.starts : t.nineties;
        if (size < 0.5) continue;
        const y = t[rate] / size;
        w += size; wx += size * p.price; wy += size * y; wxx += size * p.price * p.price; wxy += size * p.price * y;
      }
      const spread = w * wxx - wx * wx;
      const slope = w > 0 && spread > 1e-6 ? (w * wxy - wx * wy) / spread : 0;
      const base = w > 0 ? (wy - slope * wx) / w : 0;
      typical.set(`${pos}:${rate}`, (price) => (rate === "card" ? Math.min(0, base + slope * price) : Math.max(0, base + slope * price)));
    }
  const rateOf = (p: Who, rate: Rate) => {
    const t = totals.get(p.id)!;
    const size = rate === "solid" ? t.starts : t.nineties;
    return (t[rate] + s.playerPrior * typical.get(`${p.pos}:${rate}`)!(p.price)) / (size + s.playerPrior);
  };

  // ---- playing time, from recent matches
  const time = new Map<number, { recent: number; usual: number; sub: number; startMinutes: number; subMinutes: number }>();
  for (const p of people) {
    let w = 0, start = 0, sub = 0, sm = 0, bm = 0;
    let longW = 0, longStart = 0;
    const mine = byPlayer.get(p.id) ?? [];
    for (const g of mine) {
      const n = g.team === null ? 1 : matchesFor(g.team, g.gw);
      if (n === 0) continue;
      const k = Math.exp(-(nextGw - g.gw) / s.minutesMemory) * n;
      const long = Math.exp(-(nextGw - g.gw) / 10) * n;
      const share = Math.min(1, g.starts / n);
      const came = g.minutes > 0 && g.starts === 0 ? 1 / n : 0;
      w += k; start += k * share; sub += k * came;
      if (g.starts > 0) sm += (k * share * g.minutes) / g.starts;
      else bm += k * came * g.minutes;
      longW += long; longStart += long * share;
    }
    const recent = w > 0 ? start / w : 0;
    const usual = longW > 0 ? longStart / longW : 0;
    time.set(p.id, {
      recent, usual,
      sub: w > 0 ? sub / w : 0,
      startMinutes: start > 0 ? clamp(sm / start, 45, 90) : 75,
      subMinutes: sub > 0 ? clamp(bm / sub, 5, 45) : 20,
    });
  }

  // Forecast for one player in one match. `fit` is the chance they are available
  // and `ahead` is how many gameweeks past the next one it is: last week's
  // line-up says a lot about this week, but less about next month.
  function match(p: Who, opponent: number, home: boolean, fit = 1, ahead = 0): Forecast {
    const t = time.get(p.id)!;
    const trust = 0.8 * s.lineupFade ** ahead;
    const likely = clamp(trust * t.recent + (1 - trust) * t.usual, 0, 0.97);
    const start = likely * fit;
    const sub = Math.min(t.sub, 1 - likely) * fit;
    const minutes = start * t.startMinutes + sub * t.subMinutes;
    const sixty = start * clamp((t.startMinutes - 45) / 35, 0.3, 0.96);
    const share = minutes / 90;
    const easier = ease(opponent, home);
    const against = goalsFor(opponent, p.team, !home);

    const goals = rateOf(p, "goal") * share * easier;
    const assists = rateOf(p, "assist") * share * easier;
    const cleanSheet = sixty * Math.exp(-against);
    let points = (start + sub) * scoring.appearance + sixty * (scoring.sixty - scoring.appearance);
    points += goals * scoring.goal[p.pos] + assists * scoring.assist;
    points += cleanSheet * scoring.cleanSheet[p.pos];
    points += sixty * expectedGroups(against, 2) * scoring.concededPair[p.pos];
    if (p.pos === GKP) points += start * expectedGroups(rateOf(p, "save") * (against / average), scoring.savesPerPoint);
    points += start * rateOf(p, "solid") * scoring.defensive[p.pos];
    points += rateOf(p, "bonus") * share * Math.sqrt(easier) + rateOf(p, "card") * share;
    return { points, start, minutes, goals, assists, cleanSheet };
  }

  return { match, goalsFor, attack, leak, average };
}

// ------------------------------------------------------------- availability

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

// "Suspended until 2 Jan", "Expected back 14 Feb": the date, if FPL gives one.
export function returnDate(news: string, now: Date): Date | null {
  const m = news.match(/(\d{1,2}) (jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/i);
  if (!m) return null;
  const month = MONTHS.indexOf(m[2].toLowerCase());
  const date = new Date(Date.UTC(now.getUTCFullYear(), month, Number(m[1])));
  // In December, "2 Jan" means next year.
  if (date.getTime() < now.getTime() - 120 * 86400_000) date.setUTCFullYear(date.getUTCFullYear() + 1);
  return date;
}

// Chance a player is available `ahead` gameweeks from the next one (0 = next).
export function availability(p: Who, ahead: number, kickoff: Date, now: Date): number {
  if (p.status === "a") return 1;
  if (p.status === "u" || p.status === "n") return 0;
  const back = returnDate(p.news, now);
  if (back) return kickoff >= back ? 0.9 : 0;
  const next = (p.chance ?? 0) / 100;
  // No date given: assume they drift back, sooner for those already close.
  const later = next > 0 ? 0.85 + 0.03 * ahead : 0.12 * ahead;
  return ahead === 0 ? next : clamp(Math.max(next, later), 0, 0.9);
}

// ------------------------------------------------------- reading FPL's rules

type RawScoring = Record<string, unknown>;
const NAMES = ["GKP", "DEF", "MID", "FWD"];
export function readScoring(raw: RawScoring): Scoring {
  const by = (key: string): ByPosition =>
    Object.fromEntries(NAMES.map((n, i) => [i + 1, (raw[key] as Record<string, number>)[n]]));
  const num = (key: string) => raw[key] as number;
  return {
    goal: by("goals_scored"), cleanSheet: by("clean_sheets"), concededPair: by("goals_conceded"),
    defensive: by("defensive_contribution"), assist: num("assists"), appearance: num("short_play"),
    sixty: num("long_play"), yellow: num("yellow_cards"), red: num("red_cards"), savesPerPoint: 3,
  };
}
