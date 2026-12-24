import { test } from "node:test";
import assert from "node:assert/strict";
import { Advisor, type Pick, type State } from "./advice.ts";
import { availability, buildModel, returnDate, type Game, type Fixture, type Scoring } from "./model.ts";
import { analyse, chipWeek, seasonPlan } from "./season.ts";

// A small made-up league with repeatable "random" numbers.
let seed = 7;
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const SIZE: Record<number, number> = { 1: 2, 2: 5, 3: 5, 4: 3 };
const pool: Pick[] = [];
for (const pos of [1, 2, 3, 4])
  for (let i = 0; i < 30; i++) {
    const quality = random();
    pool.push({
      id: pool.length + 1, pos, team: 1 + (i % 10), price: 40 + Math.round(quality * 60),
      points: Array.from({ length: 22 }, () => 1 + quality * 4 + random()),
    });
  }
const limits = { clubLimit: 3, maxFree: 5 };
const advisor = new Advisor(pool, limits);
const ids = [1, 2, 3, 4].flatMap((pos) => {
  const clubs = new Set<number>();
  return pool.filter((p) => p.pos === pos && !clubs.has(p.team) && clubs.add(p.team)).slice(pos - 1, pos - 1 + SIZE[pos]).map((p) => p.id);
});
const price = (id: number) => advisor.byId.get(id)!.price;
const state: State = { ids, sell: Object.fromEntries(ids.map((id) => [id, price(id) - 1])), bank: 25, free: 2 };

const checkLegal = (s: State) => {
  assert.equal(new Set(s.ids).size, 15);
  assert.ok(s.bank >= 0, "within budget");
  for (const pos of [1, 2, 3, 4]) assert.equal(s.ids.filter((id) => advisor.byId.get(id)!.pos === pos).length, SIZE[pos]);
  for (let t = 1; t <= 10; t++) assert.ok(s.ids.filter((id) => advisor.byId.get(id)!.team === t).length <= 3, "club limit");
};

test("the fast total matches the full line-up", () => {
  for (let n = 0; n < 22; n++)
    assert.ok(Math.abs(advisor.value(ids, n, 1) - advisor.lineup(ids, n).points) < 1e-9);
});

test("a line-up is legal and captains the best starter", () => {
  const l = advisor.lineup(ids, 0);
  const count = (pos: number) => l.xi.filter((id) => advisor.byId.get(id)!.pos === pos).length;
  assert.equal(l.xi.length, 11);
  assert.equal(count(1), 1);
  assert.ok(count(2) >= 3 && count(3) >= 2 && count(4) >= 1);
  assert.equal(advisor.at(l.captain, 0), Math.max(...l.xi.map((id) => advisor.at(id, 0))));
  assert.equal(advisor.byId.get(l.bench[0])!.pos, 1);
});

test("every option is legal, and more transfers never score worse", () => {
  const { options, pick } = advisor.advise(state);
  assert.ok(options.length >= 2 && options.length <= 4);
  options.forEach((o, n) => {
    assert.ok(o.moves.length <= n);
    checkLegal(advisor.apply(state, o.moves));
    if (n) assert.ok(o.value > options[n - 1].value);
  });
  assert.equal(options[3]?.paid ?? 4, 4, "a third transfer with two free costs 4 points");
  assert.ok(options.every((o) => o.net <= pick.net + 1e-9));
});

test("the single-transfer answer is the true best, checked by brute force", () => {
  let best = advisor.value(ids);
  for (const out of ids)
    for (const p of pool) {
      if (p.pos !== advisor.byId.get(out)!.pos || ids.includes(p.id)) continue;
      const next = advisor.apply(state, [{ out, in: p.id }]);
      if (advisor.legal(next)) best = Math.max(best, advisor.value(next.ids));
    }
  assert.ok(Math.abs(advisor.best(state, 1)[1].value - best) < 1e-9);
});

test("kept players are never sold", () => {
  const sold = advisor.advise(state).options.at(-1)!.moves.map((m) => m.out);
  const kept = advisor.advise({ ...state, keep: sold }).options.flatMap((o) => o.moves.map((m) => m.out));
  assert.ok(sold.every((id) => !kept.includes(id)));
});

test("a tiny improvement isn't worth a transfer, unless free ones would be lost", () => {
  const flat = pool.map((p) => ({ ...p, points: p.points.map(() => 3) }));
  const target = flat.find((p) => p.pos === 4 && !ids.includes(p.id) && p.price <= 60)!;
  target.points = target.points.map(() => 3.15);
  const a = new Advisor(flat, limits);
  assert.equal(a.advise({ ...state, free: 1 }).pick.used, 0);
  assert.equal(a.advise({ ...state, free: 5 }).pick.used, 1);
});

test("the season plan stays legal and plays one chip a week", () => {
  const chips = [["freehit", 17, 19], ["bboost", 17, 19], ["3xc", 20, 38], ["bboost", 20, 38]]
    .map(([name, start, stop]) => ({ name: name as string, start: start as number, stop: stop as number, played: null }));
  const plan = seasonPlan(advisor, state, chips, 17, 22);
  assert.equal(plan.weeks.length, 22);
  let now = state;
  for (const w of plan.weeks) {
    now = advisor.apply(now, w.moves);
    checkLegal(now);
    assert.ok(w.free >= 1 && w.free <= 5);
  }
  assert.equal(new Set(plan.chips.map((c) => c.gw)).size, 4);
  for (const c of plan.chips) assert.ok(c.gw >= c.start && c.gw <= c.stop && c.gain >= 0);
});

test("the comparison squad is legal and at least as good as yours", () => {
  const a = analyse(advisor, state);
  const budget = state.bank + ids.reduce((sum, id) => sum + state.sell[id], 0);
  checkLegal({ ...state, ids: a.bestIds, bank: budget - a.bestIds.reduce((sum, id) => sum + price(id), 0) });
  assert.ok(a.best.reduce((x, y) => x + y) >= a.yours.reduce((x, y) => x + y));
});

test("fit: reports the shortfall when a player is too expensive", () => {
  const star = pool.filter((p) => !ids.includes(p.id) && p.pos === 3).sort((a, b) => b.price - a.price)[0];
  const f = advisor.fit({ ...state, bank: -100 }, star.id);
  assert.equal(f.best, null);
  assert.ok(f.ifMoney!.short > 0);
});

const now = new Date("2026-12-24T12:00:00Z");
const who = (status: string, news = "", chance: number | null = null) =>
  ({ id: 1, team: 1, pos: 3, price: 60, status, news, chance });

test("return dates cross the new year", () => {
  assert.equal(returnDate("Suspended until 2 Jan", now)!.toISOString().slice(0, 10), "2027-01-02");
  assert.equal(returnDate("Suspended until 30 Dec", now)!.toISOString().slice(0, 10), "2026-12-30");
  assert.equal(returnDate("Hamstring injury - Unknown return date", now), null);
});

test("availability follows FPL's news", () => {
  const boxing = new Date("2026-12-26T15:00:00Z"), later = new Date("2027-01-03T15:00:00Z");
  assert.equal(availability(who("a"), 0, boxing, now), 1);
  assert.equal(availability(who("u"), 5, later, now), 0);
  assert.equal(availability(who("s", "Suspended until 2 Jan", 0), 0, boxing, now), 0);
  assert.equal(availability(who("s", "Suspended until 2 Jan", 0), 1, later, now), 0.9);
  assert.equal(availability(who("d", "Knock - 75% chance of playing", 75), 0, boxing, now), 0.75);
});

test("the model never sees the future, and rates better players higher", () => {
  const by = (v: number[]) => ({ 1: v[0], 2: v[1], 3: v[2], 4: v[3] });
  const scoring: Scoring = {
    goal: by([10, 6, 5, 4]), cleanSheet: by([4, 4, 1, 0]), concededPair: by([-1, -1, 0, 0]), defensive: by([0, 2, 2, 2]),
    assist: 3, appearance: 1, sixty: 2, yellow: -1, red: -3, savesPerPoint: 3,
  };
  const people = [1, 2, 3, 4].map((id) => ({ ...who("a"), id, team: id <= 2 ? 1 : 2 }));
  const game = (player: number, gw: number, xg: number): Game => ({
    player, gw, xg, team: player <= 2 ? 1 : 2, minutes: 90, starts: 1, points: 2, goals: 0, assists: 0, xa: 0.1,
    saves: 0, bonus: 0, defensive: 4, yellow: 0, red: 0,
  });
  const fixtures: Fixture[] = [1, 2, 3, 4, 5].map((gw) =>
    ({ gw, home: 1, away: 2, homeScore: 1, awayScore: 1, finished: true, kickoff: null }));
  const past = [1, 2, 3].flatMap((gw) => [game(1, gw, 0.8), game(2, gw, 0.1), game(3, gw, 0.3), game(4, gw, 0.3)]);
  const future = [4, 5].flatMap((gw) => [game(1, gw, 0), game(2, gw, 3)]);
  const points = (games: Game[]) => {
    const m = buildModel(games, fixtures, people, scoring, 4);
    return people.map((p) => m.match(p, p.team === 1 ? 2 : 1, p.team === 1).points);
  };
  assert.deepEqual(points(past), points([...past, ...future]));
  assert.ok(points(past)[0] > points(past)[1]);
});

const played = (name: string, start: number, stop: number) => ({ name, start, stop, played: null });

test("Free Hit: a legal squad, better this week, and the real team returns untouched", () => {
  const week = chipWeek(advisor, state, "freehit", null);
  checkLegal(week.squad);
  assert.ok(week.points >= week.before);
  const chips = [played("freehit", 2, 19), played("bboost", 1, 19)];
  const plan = seasonPlan(advisor, { ...state, chip: "freehit" }, chips, 17, 22);
  assert.deepEqual(plan.weeks[0].moves, [], "no permanent transfers in a Free Hit week");
  assert.equal(plan.weeks[1].free, state.free, "free transfers are kept");
  for (const m of plan.weeks[1].moves) assert.ok(state.ids.includes(m.out), "later moves start from the real team");
  assert.deepEqual(plan.chips.map((c) => c.name), ["bboost"], "the chip isn't suggested again");
  assert.ok(plan.chips[0].gw > 17, "one chip a week");
});

test("Wildcard: the new squad is permanent", () => {
  const plan = seasonPlan(advisor, { ...state, chip: "wildcard" }, [played("wildcard", 2, 19)], 17, 22);
  const squad = advisor.unlimited(state, 0, 6);
  for (const m of plan.weeks[1].moves) assert.ok(squad.ids.includes(m.out));
});

test("Bench Boost counts all 15, Triple Captain counts the captain three times", () => {
  const all = ids.reduce((sum, id) => sum + advisor.at(id, 0), 0);
  const l = advisor.lineup(ids, 0);
  assert.ok(Math.abs(advisor.lineup(ids, 0, "bboost").points - (all + advisor.at(l.captain, 0))) < 1e-9);
  assert.ok(Math.abs(advisor.lineup(ids, 0, "3xc").points - l.points - advisor.at(l.captain, 0)) < 1e-9);
  for (const chip of ["bboost", "3xc", null])
    assert.ok(Math.abs(advisor.value(ids, 0, 1, 1, chip) - advisor.lineup(ids, 0, chip).points) < 1e-9);
});

test("a Free Hit team that is already best gets no changes", () => {
  const best = advisor.unlimited(state, 0, 1);
  const again = chipWeek(advisor, state, "freehit", best);
  assert.ok(again.mine!.fixed - again.mine!.points < 0.1);
});
