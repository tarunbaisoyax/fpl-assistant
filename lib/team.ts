// Facts worked out from an FPL team's public history. Plain functions, tested
// in team.test.ts.

export type HistoryRow = {
  event: number;
  points: number; // before transfer hits
  total_points: number; // after transfer hits
  rank: number | null;
  overall_rank: number | null;
  bank: number;
  value: number;
  event_transfers: number;
  event_transfers_cost: number;
  points_on_bench: number;
};
export type ChipPlay = { name: string; event: number };
export type Transfer = {
  element_in: number;
  element_in_cost: number;
  element_out: number;
  element_out_cost: number;
  event: number;
  time: string;
};

export const CHIP_NAMES: Record<string, string> = {
  wildcard: "Wildcard",
  freehit: "Free Hit",
  bboost: "Bench Boost",
  "3xc": "Triple Captain",
};
export const chipName = (name: string) => CHIP_NAMES[name] ?? name;

// FPL doesn't publish this number, so replay the season. One is added each
// gameweek up to the cap. Wildcard and Free Hit weeks leave it unchanged.
export function freeTransfers(history: HistoryRow[], chips: ChipPlay[], cap: number): number {
  let free = 1; // the first gameweek has unlimited changes, then you get one
  for (const gw of history.slice(1)) {
    const chip = chips.find((c) => c.event === gw.event)?.name;
    if (chip === "wildcard" || chip === "freehit") continue;
    // Paying a hit proves every free transfer was used.
    const left = gw.event_transfers_cost > 0 ? 0 : Math.max(0, free - gw.event_transfers);
    free = Math.min(cap, left + 1);
  }
  return free;
}

// A Free Hit squad lasts one gameweek, then the one before it comes back.
export function squadGameweek(history: HistoryRow[], chips: ChipPlay[]): number {
  const last = history[history.length - 1].event;
  const freeHit = chips.some((c) => c.name === "freehit" && c.event === last);
  return freeHit && history.length > 1 ? history[history.length - 2].event : last;
}

// What was paid for each player, or null if they were in the first squad.
export function boughtFor(ids: number[], transfers: Transfer[], chips: ChipPlay[]) {
  const freeHits = new Set(chips.filter((c) => c.name === "freehit").map((c) => c.event));
  const lasting = transfers
    .filter((t) => !freeHits.has(t.event))
    .sort((a, b) => a.time.localeCompare(b.time));
  return new Map(
    ids.map((id) => [id, lasting.findLast((t) => t.element_in === id)?.element_in_cost ?? null]),
  );
}

// You keep half of any profit, rounded down to £0.1m, and take all of any loss.
export const sellingPrice = (bought: number, now: number) =>
  now <= bought ? now : bought + Math.floor((now - bought) / 2);

export type ChipState = { name: string; start: number; stop: number; played: number | null };

export const chipStates = (
  windows: { name: string; start: number; stop: number }[],
  played: ChipPlay[],
): ChipState[] =>
  windows.map((w) => ({
    ...w,
    played: played.find((c) => c.name === w.name && c.event >= w.start && c.event <= w.stop)?.event ?? null,
  }));

// Points against the average manager, over finished gameweeks this team played.
export function againstAverage(
  history: HistoryRow[],
  gameweeks: { id: number; finished: boolean; average: number }[],
) {
  let points = 0, average = 0, played = 0;
  for (const row of history) {
    const gw = gameweeks.find((g) => g.id === row.event);
    if (!gw?.finished) continue;
    points += row.points - row.event_transfers_cost;
    average += gw.average;
    played++;
  }
  return { points, average, played, difference: points - average };
}

// Accepts "123", or any fantasy.premierleague.com address with /entry/123/ in it.
export function parseTeamId(text: string): number | null {
  const match = text.trim().match(/^(\d{1,9})$/) ?? text.match(/\/entry\/(\d{1,9})(?:\/|$|\?)/);
  const id = match ? Number(match[1]) : 0;
  return id > 0 ? id : null;
}
