// The longer view: transfers week by week, when to play each chip, and how the
// squad compares with the best one the same money could buy.
import { Advisor, type Move, type State } from "./advice.ts";
import type { ChipState } from "./team.ts";

export const PLAN_WEEKS = 6;

export type Week = {
  gw: number;
  moves: Move[];
  free: number; // free transfers before the moves
  points: number; // forecast with the plan
  hold: number; // forecast if you never change the squad
  captain: number;
};
export type ChipAdvice = {
  name: string;
  start: number;
  stop: number;
  gw: number; // best week for it
  gain: number;
  weeks: { gw: number; gain: number }[];
};
export type SeasonPlan = { weeks: Week[]; chips: ChipAdvice[]; finalIds: number[] };

export function seasonPlan(advisor: Advisor, state: State, chips: ChipState[], nextGw: number, remaining: number): SeasonPlan {
  let now = state;
  const weeks: Week[] = [];
  const squads: State[] = [];
  const bestWeek = Math.min(PLAN_WEEKS, remaining);

  for (let n = 0; n < remaining; n++) {
    let moves: Move[] = [];
    const free = now.free;
    if (n < bestWeek) {
      // This week matches the "next gameweek" advice. Later weeks never pay a hit.
      const { pick } = n === 0 ? advisor.advise(now) : advisor.advise(now, n, Math.min(2, now.free));
      moves = pick.moves;
      now = advisor.apply(now, moves);
      now = { ...now, free: Math.min(advisor.limits.maxFree, Math.max(0, free - moves.length) + 1) };
    }
    squads.push(now);
    const lineup = advisor.lineup(now.ids, n);
    const paid = Math.max(0, moves.length - free) * advisor.tuning.hit;
    weeks.push({
      gw: nextGw + n, moves, free,
      points: lineup.points - paid,
      hold: advisor.lineup(state.ids, n).points,
      captain: lineup.captain,
    });
  }
  return { weeks, chips: chipAdvice(advisor, squads, chips, nextGw, new Set(weeks.filter((w) => w.moves.length > 0).map((w) => w.gw))), finalIds: now.ids };
}

const worth = (squad: State) => squad.bank + squad.ids.reduce((sum, id) => sum + squad.sell[id], 0);

function chipGain(advisor: Advisor, squads: State[], name: string, n: number): number {
  const squad = squads[n];
  const lineup = advisor.lineup(squad.ids, n);
  if (name === "3xc") return advisor.at(lineup.captain, n);
  if (name === "bboost") {
    const without = lineup.xi.reduce((sum, id) => sum + advisor.at(id, n), advisor.at(lineup.captain, n));
    const bench = lineup.bench.reduce((sum, id) => sum + advisor.at(id, n), 0);
    return without + bench - lineup.points;
  }
  if (name === "freehit") {
    const ids = advisor.ideal((p) => p.points[n] ?? 0, worth(squad), 0.05);
    return ids.length ? Math.max(0, advisor.lineup(ids, n).points - lineup.points) : 0;
  }
  // Wildcard: eight gameweeks with the best squad, against the planned one.
  const span = Math.min(8, squads.length - n);
  const sum = (points: number[]) => points.slice(n, n + span).reduce((a, b) => a + b, 0);
  const ids = advisor.ideal((p) => sum(p.points), worth(squad), 0.25);
  if (!ids.length) return 0;
  let gain = 0;
  for (let k = n; k < n + span; k++) gain += advisor.lineup(ids, k).points - advisor.lineup(squads[k].ids, k).points;
  return Math.max(0, gain);
}

// Only one chip can be played a week, so choose the weeks together.
function chipAdvice(advisor: Advisor, squads: State[], chips: ChipState[], nextGw: number, busy: Set<number>): ChipAdvice[] {
  const open = chips.filter((c) => c.played === null && c.stop >= nextGw);
  const scored = open.map((c) => {
    const weeks: { gw: number; gain: number }[] = [];
    for (let gw = Math.max(c.start, nextGw); gw <= c.stop && gw - nextGw < squads.length; gw++)
      weeks.push({ gw, gain: chipGain(advisor, squads, c.name, gw - nextGw) });
    return { ...c, weeks };
  });

  let best: { total: number; gws: number[] } = { total: -1, gws: [] };
  const choose = (i: number, used: number[], total: number) => {
    if (i === scored.length) {
      if (total > best.total) best = { total, gws: used };
      return;
    }
    // The few best weeks are enough to resolve clashes.
    // A Free Hit squad vanishes after a week, so transfers made then are wasted.
    const quiet = scored[i].name === "freehit" ? scored[i].weeks.filter((w) => !busy.has(w.gw)) : [];
    const options = [...(quiet.length ? quiet : scored[i].weeks)].sort((a, b) => b.gain - a.gain).slice(0, 5);
    for (const w of options) if (!used.includes(w.gw)) choose(i + 1, [...used, w.gw], total + w.gain);
  };
  choose(0, [], 0);
  if (best.gws.length < scored.length) return [];
  return scored.map((c, i) => ({
    name: c.name, start: c.start, stop: c.stop, weeks: c.weeks,
    gw: best.gws[i], gain: c.weeks.find((w) => w.gw === best.gws[i])!.gain,
  }));
}

export type Analysis = {
  players: { id: number; next: number; six: number; swaps: { in: number; gain: number }[] }[];
  yours: number[]; // points over six gameweeks: GKP, DEF, MID, FWD starters, then captain
  best: number[];
  yourNext: number;
  bestNext: number;
  bestIds: number[];
};

export function analyse(advisor: Advisor, state: State): Analysis {
  const span = PLAN_WEEKS;
  const six = (id: number) => {
    let total = 0;
    for (let n = 0; n < span; n++) total += advisor.at(id, n);
    return total;
  };
  const split = (ids: number[]) => {
    const parts = [0, 0, 0, 0, 0];
    for (let n = 0; n < span; n++) {
      const lineup = advisor.lineup(ids, n);
      for (const id of lineup.xi) parts[advisor.byId.get(id)!.pos - 1] += advisor.at(id, n);
      parts[4] += advisor.at(lineup.captain, n);
    }
    return parts;
  };
  const budget = worth(state);
  const bestIds = advisor.ideal((p) => p.points.slice(0, span).reduce((a, b) => a + b, 0), budget, 0.2);
  const swaps = advisor.bestSwaps(state);
  return {
    players: state.ids.map((id) => ({ id, next: advisor.at(id, 0), six: six(id), swaps: swaps.get(id)! })),
    yours: split(state.ids),
    best: split(bestIds.length ? bestIds : state.ids),
    yourNext: advisor.lineup(state.ids, 0).points,
    bestNext: advisor.lineup(bestIds.length ? bestIds : state.ids, 0).points,
    bestIds,
  };
}
