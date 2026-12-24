// Turns forecasts into decisions: who to start, who to sell, when to wait.
// Everything here compares expected points. No AI, and no React.

export type Pick = {
  id: number;
  team: number;
  pos: number;
  price: number;
  points: number[]; // forecast per gameweek, starting with the next one
};
export type State = {
  ids: number[]; // the 15 players owned
  sell: Record<number, number>; // selling price of each
  bank: number;
  free: number; // free transfers
  keep?: number[]; // players the user won't sell
  chip?: string | null; // chip being played in the next gameweek
};
export type Limits = { clubLimit: number; maxFree: number };
export type Move = { out: number; in: number };
export type Lineup = { xi: number[]; bench: number[]; captain: number; vice: number; points: number };

export const TUNING = {
  horizon: 6, // gameweeks to look ahead
  fade: 0.9, // each later gameweek counts a little less: forecasts get weaker
  waitValue: 2, // points a saved free transfer is worth later
  hit: 4, // points an extra transfer costs
};
export type Tuning = typeof TUNING;

const GKP = 1;
const LEAST: Record<number, number> = { 1: 1, 2: 3, 3: 2, 4: 1 };
// Chance a bench player is needed, by order: goalkeeper, then first to third sub.
export const BENCH_USE = [0.03, 0.2, 0.08, 0.03];

export class Advisor {
  readonly byId: Map<number, Pick>;
  readonly pool: Pick[];
  readonly limits: Limits;
  readonly tuning: Tuning;

  constructor(pool: Pick[], limits: Limits, tuning: Tuning = TUNING) {
    this.pool = pool;
    this.limits = limits;
    this.tuning = tuning;
    this.byId = new Map(pool.map((p) => [p.id, p]));
  }

  at(id: number, gw: number): number {
    return this.byId.get(id)?.points[gw] ?? 0;
  }

  // The best legal eleven and captain for one gameweek.
  lineup(ids: number[], gw: number, chip?: string | null): Lineup {
    const order = [...ids].sort((a, b) => this.at(b, gw) - this.at(a, gw));
    const xi: number[] = [];
    const count: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0 };
    const take = (id: number) => {
      xi.push(id);
      count[this.byId.get(id)!.pos]++;
    };
    for (const id of order) {
      const pos = this.byId.get(id)!.pos;
      if (count[pos] < LEAST[pos]) take(id);
    }
    for (const id of order)
      if (xi.length < 11 && !xi.includes(id) && this.byId.get(id)!.pos !== GKP) take(id);
    const rest = order.filter((id) => !xi.includes(id));
    const bench = [
      ...rest.filter((id) => this.byId.get(id)!.pos === GKP),
      ...rest.filter((id) => this.byId.get(id)!.pos !== GKP),
    ];
    const [captain, vice] = order.filter((id) => xi.includes(id));
    let points = this.at(captain, gw) * (chip === "3xc" ? 2 : 1);
    for (const id of xi) points += this.at(id, gw);
    bench.forEach((id, i) => (points += this.at(id, gw) * (chip === "bboost" ? 1 : BENCH_USE[i])));
    return { xi, bench, captain, vice, points };
  }

  // Same total as lineup(), without building the lists. The search calls this
  // hundreds of thousands of times, so it is written for speed.
  private lineupPoints(ids: number[], gw: number, chip?: string | null): number {
    const n = ids.length;
    for (let i = 0; i < n; i++) {
      const p = this.byId.get(ids[i])!;
      const v = p.points[gw] ?? 0;
      let j = i - 1;
      while (j >= 0 && this.sortV[j] < v) {
        this.sortV[j + 1] = this.sortV[j];
        this.sortP[j + 1] = this.sortP[j];
        j--;
      }
      this.sortV[j + 1] = v;
      this.sortP[j + 1] = p.pos;
    }
    // Starters: the minimum in each position, then the best four of the rest.
    const need = [0, 1, 3, 2, 1];
    let total = 0, best = 0, flex = 4, sub = 1;
    for (let i = 0; i < n; i++) {
      const pos = this.sortP[i], v = this.sortV[i];
      let starts = false;
      if (need[pos] > 0) {
        need[pos]--;
        starts = true;
      } else if (pos !== GKP && flex > 0) {
        flex--;
        starts = true;
      }
      if (starts) {
        total += v;
        if (v > best) best = v;
      } else total += v * (chip === "bboost" ? 1 : pos === GKP ? BENCH_USE[0] : BENCH_USE[sub++]);
    }
    return total + best * (chip === "3xc" ? 2 : 1);
  }
  private readonly sortV = new Float64Array(16);
  private readonly sortP = new Uint8Array(16);

  // Expected points over the coming gameweeks, nearer ones counting more.
  // `chip` applies to the next gameweek only.
  value(ids: number[], from = 0, horizon = this.tuning.horizon, fade = this.tuning.fade, chip?: string | null): number {
    let total = 0;
    for (let n = 0; n < horizon; n++) total += fade ** n * this.lineupPoints(ids, from + n, from + n === 0 ? chip : null);
    return total;
  }

  private worth(p: Pick, from: number, horizon: number): number {
    let total = 0;
    for (let n = 0; n < horizon; n++) total += this.tuning.fade ** n * (p.points[from + n] ?? 0);
    return total;
  }

  // Players worth considering: drop anyone when several others in their
  // position cost no more and are forecast to score more.
  shortlist(owned: number[], from = 0, horizon = this.tuning.horizon, depth = 4): Pick[] {
    const out: Pick[] = [];
    for (const pos of [1, 2, 3, 4]) {
      const ranked = this.pool
        .filter((p) => p.pos === pos && !owned.includes(p.id))
        .map((p) => ({ p, worth: this.worth(p, from, horizon) }))
        .sort((a, b) => b.worth - a.worth);
      const kept: Pick[] = [];
      for (const { p, worth } of ranked) {
        if (worth <= 0) break;
        if (kept.filter((k) => k.price <= p.price).length < depth) kept.push(p);
      }
      out.push(...kept);
    }
    return out;
  }

  apply(state: State, moves: Move[]): State {
    const ids = state.ids.map((id) => moves.find((m) => m.out === id)?.in ?? id);
    let bank = state.bank;
    const sell = { ...state.sell };
    for (const m of moves) {
      const price = this.byId.get(m.in)!.price;
      bank += state.sell[m.out] - price;
      delete sell[m.out];
      sell[m.in] = price;
    }
    return { ...state, ids, sell, bank };
  }

  legal(state: State): boolean {
    if (state.bank < 0) return false;
    const clubs = new Map<number, number>();
    for (const id of state.ids) {
      const team = this.byId.get(id)!.team;
      const n = (clubs.get(team) ?? 0) + 1;
      if (n > this.limits.clubLimit) return false;
      clubs.set(team, n);
    }
    return true;
  }

  // The best set of 0, 1, 2 … `most` transfers. Index = number of transfers.
  // Stops early once another transfer no longer helps.
  best(state: State, most: number, from = 0, horizon = this.tuning.horizon): { moves: Move[]; value: number }[] {
    const hold = { moves: [] as Move[], value: this.value(state.ids, from, horizon, undefined, state.chip) };
    const results = [hold];
    const targets = this.shortlist(state.ids, from, horizon);
    // Every single transfer, including ones that only free up money: they can
    // pay for a second one. Then build on the most promising.
    let front = [{ moves: [] as Move[], state, value: hold.value }];
    for (let n = 1; n <= most; n++) {
      const seen = new Map<string, { moves: Move[]; state: State; value: number }>();
      let winner: { moves: Move[]; value: number } | null = null;
      for (const base of front)
        for (const out of base.state.ids) {
          if (base.moves.some((m) => m.in === out) || state.keep?.includes(out)) continue;
          const pos = this.byId.get(out)!.pos;
          for (const target of targets) {
            if (target.pos !== pos || base.state.ids.includes(target.id)) continue;
            const next = this.apply(base.state, [{ out, in: target.id }]);
            if (next.bank < 0 && n === most) continue;
            const key = [...next.ids].sort((a, b) => a - b).join();
            if (seen.has(key)) continue;
            const value = this.value(next.ids, from, horizon, undefined, state.chip);
            const moves = [...base.moves, { out, in: target.id }];
            seen.set(key, { moves, state: next, value });
            if ((!winner || value > winner.value) && this.legal(next)) winner = { moves, value };
          }
        }
      if (!winner || winner.value <= results[n - 1].value + 0.01) break;
      results.push(winner);
      // Score unfinished ideas by value plus what their spare money could buy.
      const POINTS_PER_TENTH = 0.12;
      const ideas = [...seen.values()];
      const affordable = ideas.filter((i) => i.state.bank >= 0).sort((a, b) => b.value - a.value).slice(0, 20);
      const promising = ideas
        .sort((a, b) => b.value + b.state.bank * POINTS_PER_TENTH - (a.value + a.state.bank * POINTS_PER_TENTH))
        .slice(0, n === 1 ? 60 : 40);
      front = [...new Set([...affordable, ...promising])];
    }
    return results;
  }

  // Free transfers left over are worth something, unless already at the cap.
  cost(used: number, free: number): number {
    const paid = Math.max(0, used - free) * this.tuning.hit;
    const kept = Math.min(this.limits.maxFree, Math.max(0, free - used) + 1);
    const mostKept = Math.min(this.limits.maxFree, free + 1);
    return paid + (mostKept - kept) * this.tuning.waitValue;
  }

  // What to do before the next deadline.
  advise(state: State, from = 0, most = Math.min(3, state.free + 1)) {
    const options = this.best(state, most, from).map((o, used) => ({
      ...o,
      used,
      paid: Math.max(0, used - state.free) * this.tuning.hit,
      gain: o.value,
      net: o.value - this.cost(used, state.free),
    }));
    const hold = options[0];
    for (const o of options) {
      o.gain = o.value - hold.value;
      o.net -= hold.value - this.cost(0, state.free);
    }
    const pick = options.reduce((a, b) => (b.net > a.net + 1e-9 ? b : a));
    return { options, pick };
  }

  // The best squad money can buy, by improving the current one until nothing helps.
  rebuild(state: State, from: number, horizon: number): State {
    let now = state;
    for (let round = 0; round < 12; round++) {
      const before = this.value(now.ids, from, horizon);
      const found = this.best(now, 2, from, horizon).reduce((a, b) => (b.value > a.value ? b : a));
      if (found.value < before + 0.05) break;
      now = this.apply(now, found.moves);
    }
    return now;
  }

  // The best squad a budget can buy, ignoring who you own now. Puts a price on
  // money: each player's score minus rate x price, then finds the rate at which
  // the squad just fits the budget.
  ideal(score: (p: Pick) => number, budget: number, benchShare: number): number[] {
    const players = this.pool.map((p) => ({ p, score: score(p) }));
    const SQUAD: Record<number, number> = { 1: 2, 2: 5, 3: 5, 4: 3 };
    const build = (rate: number): { ids: number[]; cost: number } | null => {
      const clubs = new Map<number, number>();
      const count: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0 };
      const ids: number[] = [];
      let cost = 0;
      const add = (p: Pick) => {
        ids.push(p.id);
        cost += p.price;
        count[p.pos]++;
        clubs.set(p.team, (clubs.get(p.team) ?? 0) + 1);
      };
      const free = (p: Pick) => (clubs.get(p.team) ?? 0) < this.limits.clubLimit && !ids.includes(p.id);
      const starters = [...players].sort((a, b) => b.score - rate * b.p.price - (a.score - rate * a.p.price));
      for (const { p } of starters) if (count[p.pos] < LEAST[p.pos] && free(p)) add(p);
      for (const { p } of starters)
        if (ids.length < 11 && p.pos !== GKP && count[p.pos] < SQUAD[p.pos] && free(p)) add(p);
      const subs = [...players].sort(
        (a, b) => benchShare * b.score - rate * b.p.price - (benchShare * a.score - rate * a.p.price),
      );
      for (const { p } of subs) if (count[p.pos] < SQUAD[p.pos] && free(p)) add(p);
      return ids.length === 15 ? { ids, cost } : null;
    };
    let low = 0, high = 1, found: number[] | null = null;
    for (let i = 0; i < 24; i++) {
      const rate = i === 0 ? 0 : (low + high) / 2;
      const squad = build(rate);
      if (squad && squad.cost <= budget) {
        found = squad.ids;
        high = rate;
        if (i === 0) break;
      } else low = rate;
    }
    return found ?? [];
  }

  // For each player you own: the best single replacement you could make today.
  bestSwaps(state: State, weeks = this.tuning.horizon): Map<number, { in: number; gain: number }[]> {
    const now = this.value(state.ids, 0, weeks);
    const targets = this.shortlist(state.ids, 0, weeks, 6);
    return new Map(
      state.ids.map((out) => {
        const pos = this.byId.get(out)!.pos;
        const swaps = targets
          .filter((t) => t.pos === pos)
          .map((t) => ({ t, next: this.apply(state, [{ out, in: t.id }]) }))
          .filter(({ next }) => this.legal(next))
          .map(({ t, next }) => ({ in: t.id, gain: this.value(next.ids, 0, weeks) - now }))
          .sort((a, b) => b.gain - a.gain);
        return [out, swaps.slice(0, 3)];
      }),
    );
  }

  // Would this player improve the team, and who should make way?
  fit(state: State, id: number, weeks = this.tuning.horizon) {
    const target = this.byId.get(id)!;
    const now = this.value(state.ids, 0, weeks);
    const nowNext = this.value(state.ids, 0, 1);
    const swaps = state.ids
      .filter((out) => this.byId.get(out)!.pos === target.pos)
      .map((out) => {
        const next = this.apply(state, [{ out, in: id }]);
        const clubOk = this.legal({ ...next, bank: 0 });
        let starts = 0;
        for (let n = 0; n < weeks; n++) if (this.lineup(next.ids, n).xi.includes(id)) starts++;
        return {
          out,
          gain: this.value(next.ids, 0, weeks) - now,
          next: this.value(next.ids, 0, 1) - nowNext,
          short: Math.max(0, -next.bank),
          clubOk,
          starts,
        };
      })
      .sort((a, b) => b.gain - a.gain);
    const possible = swaps.filter((s) => s.short === 0 && s.clubOk);
    return { swaps, best: possible[0] ?? null, ifMoney: swaps.find((s) => s.clubOk) ?? null };
  }

  // Unlimited transfers, for Free Hit (one gameweek) and Wildcard (several).
  // Tries improving the current squad and a squad built from nothing.
  unlimited(state: State, from: number, horizon: number): State {
    // Two screens ask for the same squad, and it takes a few seconds.
    const key = JSON.stringify([state.ids, state.sell, state.bank, state.keep, from, horizon]);
    const known = this.solved.get(key);
    if (known) return known;
    const answer = this.solveUnlimited(state, from, horizon);
    this.solved.set(key, answer);
    return answer;
  }
  private readonly solved = new Map<string, State>();

  private solveUnlimited(state: State, from: number, horizon: number): State {
    const fromCurrent = this.rebuild({ ...state, chip: null }, from, horizon);
    if (state.keep?.length) return fromCurrent;
    const budget = state.bank + state.ids.reduce((sum, id) => sum + state.sell[id], 0);
    const score = (p: Pick) => p.points.slice(from, from + horizon).reduce((a, b) => a + b, 0);
    const ids = this.ideal(score, budget, horizon === 1 ? 0.05 : 0.2);
    if (ids.length === 0) return fromCurrent;
    const sell = Object.fromEntries(ids.map((id) => [id, state.sell[id] ?? this.byId.get(id)!.price]));
    const bank = budget - ids.reduce((sum, id) => sum + sell[id], 0);
    const fromNothing = this.rebuild({ ids, sell, bank, free: state.free }, from, horizon);
    return this.value(fromNothing.ids, from, horizon) > this.value(fromCurrent.ids, from, horizon) ? fromNothing : fromCurrent;
  }
}
