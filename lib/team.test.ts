import { test } from "node:test";
import assert from "node:assert/strict";
import * as T from "./team.ts";

const row = (event: number, transfers = 0, cost = 0, points = 50): T.HistoryRow => ({
  event, points, total_points: 0, rank: 1, overall_rank: 1, bank: 0, value: 1000,
  event_transfers: transfers, event_transfers_cost: cost, points_on_bench: 0,
});

// A real season, GW5 to GW16: [transfers, points cost]. It pins down the rule
// that a Wildcard (GW8) leaves free transfers unchanged: two moves in GW9 cost
// 4 points, so there was exactly one free transfer, not two.
const real = [[0, 0], [1, 0], [2, 4], [0, 0], [2, 4], [1, 0], [1, 0], [0, 0], [2, 0], [1, 0], [0, 0], [0, 0]]
  .map(([n, cost], i) => row(5 + i, n, cost));
const chips = [{ name: "3xc", event: 5 }, { name: "wildcard", event: 8 }];

test("free transfers: replaying a real season agrees with every hit FPL charged", () => {
  for (let n = 1; n < real.length; n++) {
    const before = T.freeTransfers(real.slice(0, n), chips, 5);
    const gw = real[n];
    if (chips.some((c) => c.name === "wildcard" && c.event === gw.event)) continue;
    assert.equal(Math.max(0, gw.event_transfers - before) * 4, gw.event_transfers_cost, `GW${gw.event}`);
  }
  assert.equal(T.freeTransfers(real, chips, 5), 3);
});

test("free transfers stop at the cap", () => {
  assert.equal(T.freeTransfers(Array.from({ length: 12 }, (_, i) => row(i + 1)), [], 5), 5);
});

test("after a Free Hit the earlier squad returns, and its transfers are ignored", () => {
  const h = [row(1), row(2), row(3)];
  const fh = [{ name: "freehit", event: 3 }];
  assert.equal(T.squadGameweek(h, fh), 2);
  assert.equal(T.squadGameweek(h, []), 3);
  const t = (event: number, id: number, cost: number) => ({
    element_in: id, element_in_cost: cost, element_out: 0, element_out_cost: 0, event, time: `2026-09-0${event}`,
  });
  const paid = T.boughtFor([7, 8], [t(3, 7, 90), t(2, 7, 60)], fh);
  assert.equal(paid.get(7), 60);
  assert.equal(paid.get(8), null);
});

test("a player bought twice uses the latest price", () => {
  const t = (day: number, cost: number) => ({
    element_in: 7, element_in_cost: cost, element_out: 0, element_out_cost: 0, event: day, time: `2026-09-0${day}`,
  });
  assert.equal(T.boughtFor([7], [t(5, 66), t(2, 60)], []).get(7), 66);
});

test("selling price: half the profit rounded down, all of the loss", () => {
  assert.equal(T.sellingPrice(50, 58), 54);
  assert.equal(T.sellingPrice(50, 53), 51);
  assert.equal(T.sellingPrice(50, 51), 50);
  assert.equal(T.sellingPrice(50, 47), 47);
});

test("each half-season chip is tracked on its own", () => {
  const s = T.chipStates(
    [{ name: "wildcard", start: 2, stop: 19 }, { name: "wildcard", start: 20, stop: 38 }],
    chips,
  );
  assert.deepEqual(s.map((c) => c.played), [8, null]);
});

test("average comparison counts hits and skips unfinished gameweeks", () => {
  const gws = [{ id: 1, finished: true, average: 40 }, { id: 2, finished: false, average: 0 }];
  assert.deepEqual(T.againstAverage([row(1, 2, 4, 60), row(2)], gws),
    { points: 56, average: 40, played: 1, difference: 16 });
});

test("team ID can be typed or pasted as a link", () => {
  assert.equal(T.parseTeamId(" 1234567 "), 1234567);
  assert.equal(T.parseTeamId("https://fantasy.premierleague.com/entry/1234567/event/16"), 1234567);
  assert.equal(T.parseTeamId("https://fantasy.premierleague.com/entry/1234567"), 1234567);
  for (const bad of ["", "0", "A Team", "12a", "https://fantasy.premierleague.com/leagues/99/"])
    assert.equal(T.parseTeamId(bad), null);
});
