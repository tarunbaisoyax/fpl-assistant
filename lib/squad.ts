// Every squad rule lives here as plain functions: no React, no database.
// That keeps them easy to test (see squad.test.ts) and reusable in Phase 2.

export type Player = {
  id: number;
  name: string;
  fullName: string;
  team: number;
  pos: number; // 1 GKP, 2 DEF, 3 MID, 4 FWD
  price: number; // tenths of a million: 62 = £6.2m
  form: number;
  points: number;
  owned: number;
  gwPoints: number; // points in the current gameweek
  status: string;
  chance: number | null;
  news: string;
  selectable: boolean;
  forecast: number[]; // expected points per gameweek, from the next one
  start: number; // chance of starting the next match
  goals: number; // expected in the next gameweek, like the two below
  assists: number;
  cleanSheet: number;
};

export const PLAN_AHEAD = 6;
export const nextSix = (p: Player) => p.forecast.slice(0, PLAN_AHEAD).reduce((a, b) => a + b, 0);

export type Position = {
  id: number;
  name: string;
  short: string;
  count: number;
  min: number;
  max: number;
};

export type Rules = { budget: number; clubLimit: number; maxFreeTransfers: number; positions: Position[] };

export type Slot = { pos: number; id: number | null };
export type SlotRef = { area: "xi" | "bench"; i: number };

export type Squad = {
  id: string;
  name: string;
  xi: Slot[]; // always 11
  bench: Slot[]; // always 4, goalkeeper first, then outfield in order
  captain: number | null;
  vice: number | null;
  plan?: Plan; // only on squads imported from FPL
};

export type Lineup = Pick<Squad, "xi" | "bench" | "captain" | "vice">;

// What makes planning transfers different from building from scratch: you sell
// players for their selling price, and only some transfers are free.
export type Plan = {
  teamId?: number; // whose FPL team this is
  gameweek: number;
  freeTransfers: number;
  budget: number; // bank + every selling price
  sellPrices: Record<number, number>;
  start: Lineup;
  chip?: string | null; // Free Hit and Wildcard make every transfer free
};

export type Players = Map<number, Player>;

const GKP = 1;

export const money = (tenths: number) => `£${(tenths / 10).toFixed(1)}m`;

export const slotAt = (squad: Squad, ref: SlotRef) => squad[ref.area][ref.i];
const allSlots = (squad: Squad) => [...squad.xi, ...squad.bench];
export const pickedIds = (squad: Squad) =>
  allSlots(squad).flatMap((s) => (s.id === null ? [] : [s.id]));

// What a player costs in this squad: selling price if you already own them.
export const priceIn = (squad: Squad, player: Player) =>
  squad.plan?.sellPrices[player.id] ?? player.price;

export const budgetOf = (squad: Squad, rules: Rules) => squad.plan?.budget ?? rules.budget;

export const spent = (squad: Squad, players: Players) =>
  pickedIds(squad).reduce((sum, id) => {
    const player = players.get(id);
    return sum + (player ? priceIn(squad, player) : 0);
  }, 0);

const POINTS_PER_HIT = 4;

// Transfers made in a plan so far, and what they would cost in points.
export function transfersIn(squad: Squad) {
  if (!squad.plan) return null;
  const owned = squad.plan.sellPrices;
  const made = Object.keys(owned).length - pickedIds(squad).filter((id) => id in owned).length;
  const unlimited = squad.plan.chip === "freehit" || squad.plan.chip === "wildcard";
  if (unlimited) return { made, free: made, cost: 0, unlimited };
  const extra = Math.max(0, made - squad.plan.freeTransfers);
  return { made, free: squad.plan.freeTransfers, cost: extra * POINTS_PER_HIT, unlimited };
}

// ---------------------------------------------------------------- formation

const countIn = (slots: Slot[], pos: number) => slots.filter((s) => s.pos === pos).length;

// "4-4-2": outfield positions only
export const formationOf = (squad: Squad, rules: Rules) =>
  rules.positions
    .filter((p) => p.id !== GKP)
    .map((p) => countIn(squad.xi, p.id))
    .join("-");

export function formations(rules: Rules): string[] {
  const [def, mid, fwd] = rules.positions.filter((p) => p.id !== GKP);
  const out: string[] = [];
  for (let d = def.min; d <= def.max; d++)
    for (let m = mid.min; m <= mid.max; m++) {
      const f = 10 - d - m;
      if (f >= fwd.min && f <= fwd.max) out.push(`${d}-${m}-${f}`);
    }
  return out;
}

export function emptySquad(rules: Rules, id: string, name: string): Squad {
  const starting: Record<number, number> = { 1: 1, 2: 4, 3: 4, 4: 2 };
  const make = (pos: number, n: number): Slot[] =>
    Array.from({ length: n }, () => ({ pos, id: null }));
  return {
    id,
    name,
    xi: rules.positions.flatMap((p) => make(p.id, starting[p.id])),
    bench: rules.positions.flatMap((p) => make(p.id, p.count - starting[p.id])),
    captain: null,
    vice: null,
  };
}

const sortXi = (xi: Slot[]) => [...xi].sort((a, b) => a.pos - b.pos);

// Only starters can wear the armband. If the captain goes, the vice steps up.
function fixArmbands(squad: Squad): Squad {
  const starts = (id: number | null) => id !== null && squad.xi.some((s) => s.id === id);
  let { captain, vice } = squad;
  if (!starts(vice)) vice = null;
  if (!starts(captain)) {
    captain = vice;
    vice = null;
  }
  return { ...squad, captain, vice };
}

export function setFormation(squad: Squad, formation: string, rules: Rules): Squad {
  const targets = formation.split("-").map(Number);
  const outfield = rules.positions.filter((p) => p.id !== GKP);
  let xi = [...squad.xi];
  let bench = [...squad.bench];
  const toBench: Slot[] = [];

  outfield.forEach((p, n) => {
    while (countIn(xi, p.id) > targets[n]) {
      const same = xi.filter((s) => s.pos === p.id);
      const out = same.find((s) => s.id === null) ?? same[same.length - 1];
      xi = xi.filter((s) => s !== out);
      toBench.push(out);
    }
    while (countIn(xi, p.id) < targets[n]) {
      const same = bench.filter((s) => s.pos === p.id);
      const promoted = same.find((s) => s.id !== null) ?? same[0];
      bench = bench.filter((s) => s !== promoted);
      xi.push(promoted);
    }
  });
  return fixArmbands({ ...squad, xi: sortXi(xi), bench: [...bench, ...toBench] });
}

// ------------------------------------------------------------- substitutions

export function canSwap(squad: Squad, a: SlotRef, b: SlotRef, rules: Rules): boolean {
  if (a.area === b.area && a.i === b.i) return false;
  const [sa, sb] = [slotAt(squad, a), slotAt(squad, b)];
  if ((sa.pos === GKP) !== (sb.pos === GKP)) return false;
  if (a.area === "xi" && b.area === "xi") return false; // no effect
  if (a.area === "bench" && b.area === "bench") return true; // reorder
  if (sa.pos === sb.pos) return true;
  const [off, on] = a.area === "xi" ? [sa, sb] : [sb, sa];
  const rule = (pos: number) => rules.positions.find((p) => p.id === pos)!;
  return (
    countIn(squad.xi, off.pos) - 1 >= rule(off.pos).min &&
    countIn(squad.xi, on.pos) + 1 <= rule(on.pos).max
  );
}

export function swap(squad: Squad, a: SlotRef, b: SlotRef): Squad {
  const [sa, sb] = [slotAt(squad, a), slotAt(squad, b)];
  const next = { ...squad, xi: [...squad.xi], bench: [...squad.bench] };
  next[a.area][a.i] = sb;
  next[b.area][b.i] = sa;
  if (a.area !== b.area) {
    // Whoever comes on takes over the armband.
    const [off, on] = a.area === "xi" ? [sa, sb] : [sb, sa];
    if (off.id !== null && next.captain === off.id) next.captain = on.id;
    if (off.id !== null && next.vice === off.id) next.vice = on.id;
  }
  return fixArmbands({ ...next, xi: sortXi(next.xi) });
}

// ----------------------------------------------------------- adding, removing

// The slot a player would go into: the chosen one if it fits, else the first gap.
function slotFor(squad: Squad, player: Player, target: SlotRef | null): SlotRef | null {
  if (target && slotAt(squad, target).pos === player.pos) return target;
  for (const area of ["xi", "bench"] as const) {
    const i = squad[area].findIndex((s) => s.pos === player.pos && s.id === null);
    if (i >= 0) return { area, i };
  }
  return null;
}

// null = the pick is allowed. Otherwise a short reason to show the user.
export function whyBlocked(
  squad: Squad,
  player: Player,
  target: SlotRef | null,
  players: Players,
  rules: Rules,
  clubName: (team: number) => string,
): string | null {
  const ref = slotFor(squad, player, target);
  if (!ref) {
    const name = rules.positions.find((p) => p.id === player.pos)!.name.toLowerCase();
    return `All ${name} spots filled`;
  }
  if (!player.selectable) return "Not available in FPL";

  const leaving = slotAt(squad, ref).id;
  const staying = pickedIds(squad).filter((id) => id !== leaving);
  const fromClub = staying.filter((id) => players.get(id)?.team === player.team).length;
  if (fromClub >= rules.clubLimit) return `Already ${rules.clubLimit} from ${clubName(player.team)}`;

  const out = leaving === null ? undefined : players.get(leaving);
  const refund = out ? priceIn(squad, out) : 0;
  const short = priceIn(squad, player) - (budgetOf(squad, rules) - spent(squad, players) + refund);
  if (short > 0) return `${money(short)} short`;
  return null;
}

export function addPlayer(squad: Squad, player: Player, target: SlotRef | null): Squad {
  const ref = slotFor(squad, player, target);
  if (!ref) return squad;
  const next = { ...squad, xi: [...squad.xi], bench: [...squad.bench] };
  next[ref.area][ref.i] = { pos: player.pos, id: player.id };
  return fixArmbands(next);
}

export function removePlayer(squad: Squad, id: number): Squad {
  const clear = (s: Slot) => (s.id === id ? { ...s, id: null } : s);
  return fixArmbands({ ...squad, xi: squad.xi.map(clear), bench: squad.bench.map(clear) });
}

export function setCaptain(squad: Squad, id: number): Squad {
  // Promoting the vice swaps the two armbands.
  return { ...squad, captain: id, vice: squad.vice === id ? squad.captain : squad.vice };
}

export function setVice(squad: Squad, id: number): Squad {
  return { ...squad, vice: id, captain: squad.captain === id ? squad.vice : squad.captain };
}

// ------------------------------------------------------------------- status

// What still stops this being a legal FPL squad. Budget and club limits can
// break after saving, because prices move and players transfer.
export function problems(
  squad: Squad,
  players: Players,
  rules: Rules,
  clubName: (team: number) => string,
): string[] {
  const out: string[] = [];
  const ids = pickedIds(squad);
  const missing = allSlots(squad).length - ids.length;

  const over = spent(squad, players) - budgetOf(squad, rules);
  if (over > 0) out.push(`${money(over)} over budget`);

  const clubs = new Map<number, number>();
  for (const id of ids) {
    const team = players.get(id)?.team;
    if (team !== undefined) clubs.set(team, (clubs.get(team) ?? 0) + 1);
  }
  for (const [team, n] of clubs)
    if (n > rules.clubLimit) out.push(`${n} players from ${clubName(team)}, the limit is ${rules.clubLimit}`);

  if (missing > 0) out.push(`${missing} more ${missing === 1 ? "player" : "players"} to pick`);
  else {
    if (squad.captain === null) out.push("Choose a captain");
    else if (squad.vice === null) out.push("Choose a vice-captain");
  }
  return out;
}
