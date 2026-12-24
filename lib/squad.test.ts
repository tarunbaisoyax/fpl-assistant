import { test } from "node:test";
import assert from "node:assert/strict";
import * as S from "./squad.ts";

const rules: S.Rules = {
  budget: 1000,
  clubLimit: 3,
  maxFreeTransfers: 5,
  positions: [
    { id: 1, name: "Goalkeeper", short: "GKP", count: 2, min: 1, max: 1 },
    { id: 2, name: "Defender", short: "DEF", count: 5, min: 3, max: 5 },
    { id: 3, name: "Midfielder", short: "MID", count: 5, min: 2, max: 5 },
    { id: 4, name: "Forward", short: "FWD", count: 3, min: 1, max: 3 },
  ],
};
const club = (t: number) => `Club ${t}`;
const player = (id: number, pos: number, team: number, price = 50): S.Player => ({
  id, pos, team, price, name: `P${id}`, fullName: `P${id}`, form: 0, points: 0, owned: 0, gwPoints: 0,
  status: "a", chance: null, news: "", selectable: true, forecast: [], start: 0, goals: 0, assists: 0, cleanSheet: 0,
});
// 15 legal players: ids 1-2 GKP, 3-7 DEF, 8-12 MID, 13-15 FWD, two per club
const legal = [1, 1, 2, 2, 2, 2, 2, 3, 3, 3, 3, 3, 4, 4, 4].map((pos, n) =>
  player(n + 1, pos, Math.floor(n / 2) + 1));
const mapOf = (list: S.Player[]): S.Players => new Map(list.map((p) => [p.id, p]));
const full = () =>
  legal.reduce((s, p) => S.addPlayer(s, p, null), S.emptySquad(rules, "a", "A"));
const shape = (s: S.Squad) => {
  assert.equal(s.xi.length, 11);
  assert.equal(s.bench.length, 4);
  assert.equal(s.bench[0].pos, 1, "bench keeper stays first");
  for (const p of rules.positions)
    assert.equal([...s.xi, ...s.bench].filter((x) => x.pos === p.id).length, p.count);
};

test("a new squad is an empty 4-4-2", () => {
  const s = S.emptySquad(rules, "a", "A");
  shape(s);
  assert.equal(S.formationOf(s, rules), "4-4-2");
  assert.deepEqual(S.problems(s, mapOf([]), rules, club), ["15 more players to pick"]);
});

test("FPL's eight formations, and changing between any two keeps all 15", () => {
  const all = S.formations(rules);
  assert.deepEqual(all.sort(), ["3-4-3", "3-5-2", "4-3-3", "4-4-2", "4-5-1", "5-2-3", "5-3-2", "5-4-1"]);
  for (const a of all) for (const b of all) {
    const s = S.setFormation(S.setFormation(full(), a, rules), b, rules);
    shape(s);
    assert.equal(S.formationOf(s, rules), b);
    assert.equal(new Set(S.pickedIds(s)).size, 15);
  }
});

test("budget: exact fit allowed, 0.1 over blocked, replacing refunds the old price", () => {
  const cheap = legal.map((p) => ({ ...p, price: 60 })); // 14 x 60 = 840, leaves 160
  const s = cheap.slice(0, 14).reduce((q, p) => S.addPlayer(q, p, null), S.emptySquad(rules, "a", "A"));
  const at = (price: number) => player(99, 4, 20, price);
  const why = (p: S.Player, sq = s, t: S.SlotRef | null = null) =>
    S.whyBlocked(sq, p, t, mapOf([...cheap, p]), rules, club);
  assert.equal(why(at(160)), null);
  assert.equal(why(at(161)), "£0.1m short");
  const i = s.xi.findIndex((x) => x.pos === 4);
  assert.equal(why(at(220), s, { area: "xi", i }), null);
  assert.equal(why(at(221), s, { area: "xi", i }), "£0.1m short");
});

test("club limit counts bench players, and ignores the one being replaced", () => {
  const same = [player(1, 1, 7), player(2, 1, 7), player(3, 2, 7)];
  const s = same.reduce((q, p) => S.addPlayer(q, p, null), S.emptySquad(rules, "a", "A"));
  const extra = player(4, 2, 7);
  const m = mapOf([...same, extra]);
  assert.equal(S.whyBlocked(s, extra, null, m, rules, club), "Already 3 from Club 7");
  const i = s.xi.findIndex((x) => x.id === 3);
  assert.equal(S.whyBlocked(s, extra, { area: "xi", i }, m, rules, club), null);
});

test("a sixth defender is blocked", () => {
  const p = player(99, 2, 20);
  assert.equal(S.whyBlocked(full(), p, null, mapOf([...legal, p]), rules, club), "All defender spots filled");
});

test("every allowed swap leaves a legal shape; keepers only swap with keepers", () => {
  for (const f of S.formations(rules)) {
    const s = S.setFormation(full(), f, rules);
    for (let i = 0; i < 11; i++) for (let j = 0; j < 4; j++) {
      const [a, b] = [{ area: "xi", i }, { area: "bench", i: j }] as S.SlotRef[];
      const ok = S.canSwap(s, a, b, rules);
      assert.equal(ok, S.canSwap(s, b, a, rules), "order of clicks does not matter");
      if ((s.xi[i].pos === 1) !== (s.bench[j].pos === 1)) assert.equal(ok, false);
      if (ok) {
        const n = S.swap(s, a, b);
        shape(n);
        assert.ok(S.formations(rules).includes(S.formationOf(n, rules)));
      }
    }
  }
});

test("armbands: passed on when subbed, vice steps up when the captain is removed", () => {
  let s = S.setVice(S.setCaptain(full(), 3), 8);
  const i = s.xi.findIndex((x) => x.id === 3);
  const j = s.bench.findIndex((x) => x.pos === 2);
  const subbed = S.swap(s, { area: "xi", i }, { area: "bench", i: j });
  assert.equal(subbed.captain, s.bench[j].id);
  s = S.removePlayer(s, 3);
  assert.deepEqual([s.captain, s.vice], [8, null]);
  const t = S.setCaptain(S.setVice(S.setCaptain(full(), 3), 8), 8);
  assert.deepEqual([t.captain, t.vice], [8, 3]);
});

test("a price rise after saving is reported", () => {
  const dear = legal.map((p) => ({ ...p, price: 67 }));
  assert.ok(S.problems(full(), mapOf(dear), rules, club).includes("£0.5m over budget"));
});

test("a plan uses selling prices, and counts transfers and hits", () => {
  const now = legal.map((p) => ({ ...p, price: 70 })); // each bought at 60, sells at 65
  const sellPrices = Object.fromEntries(now.map((p) => [p.id, 65]));
  const base = full();
  const s: S.Squad = {
    ...base,
    plan: { gameweek: 17, freeTransfers: 1, budget: 15 * 65 + 2, sellPrices, start: base },
  };
  const m = (p: S.Player) => mapOf([...now, p]);
  const at = { area: "xi", i: s.xi.findIndex((x) => x.pos === 4) } as S.SlotRef;
  assert.equal(S.whyBlocked(s, player(90, 4, 20, 67), at, m(player(90, 4, 20, 67)), rules, club), null);
  assert.equal(S.whyBlocked(s, player(90, 4, 20, 68), at, m(player(90, 4, 20, 68)), rules, club), "£0.1m short");
  const one = S.addPlayer(s, player(90, 4, 20, 60), at);
  assert.deepEqual(S.transfersIn(one), { made: 1, free: 1, cost: 0, unlimited: false });
  const two = S.addPlayer(one, player(91, 4, 19, 60), { area: "xi", i: at.i + 1 });
  assert.deepEqual(S.transfersIn(two), { made: 2, free: 1, cost: 4, unlimited: false });
  // Bringing a sold player back undoes the transfer.
  const back = S.addPlayer(one, now.find((p) => p.id === s.xi[at.i].id)!, at);
  assert.deepEqual(S.transfersIn(back), { made: 0, free: 1, cost: 0, unlimited: false });
});
