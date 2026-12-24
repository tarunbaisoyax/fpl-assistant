import type { FplData } from "./data";
import type { Slot, Squad } from "./squad";
import {
  boughtFor, chipStates, freeTransfers, sellingPrice, squadGameweek,
  type ChipPlay, type ChipState, type HistoryRow, type Transfer,
} from "./team";

// Reads one manager's team from FPL. Only runs on the server: FPL blocks calls
// from browsers. Vercel keeps each reply, so repeat visits don't reach FPL.

const FPL = process.env.FPL_API_BASE ?? "https://fantasy.premierleague.com/api";
const TEN_MINUTES = 600;
const ONE_DAY = 86400;

export type Team = {
  id: number;
  name: string;
  manager: string;
  joinedIn: number;
  history: HistoryRow[];
  transfers: Transfer[];
  chips: ChipState[];
  played: ChipPlay[];
  bank: number;
  freeTransfers: number;
  squadFrom: number; // the gameweek the squad was last confirmed in
  squad: Squad; // includes the plan: selling prices, budget, free transfers
  estimated: number[]; // players whose purchase price we could not find
};

export type TeamResult =
  | { ok: true; team: Team }
  | { ok: false; reason: "not-found" | "not-started" | "updating" | "unreachable" };

class FplError extends Error {
  constructor(readonly status: number) {
    super(`FPL returned HTTP ${status}`);
  }
}

async function read<T>(path: string, seconds: number): Promise<T> {
  const res = await fetch(`${FPL}/${path}/`, {
    headers: { "User-Agent": "fpl-assistant (student learning project)" },
    next: { revalidate: seconds },
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new FplError(res.status);
  return res.json();
}

type Entry = { name: string; player_first_name: string; player_last_name: string; started_event: number };
type Picks = {
  picks: { element: number; position: number; element_type: number; is_captain: boolean; is_vice_captain: boolean }[];
};

export async function getTeam(id: number, data: FplData): Promise<TeamResult> {
  try {
    const [entry, season, transfers] = await Promise.all([
      read<Entry>(`entry/${id}`, TEN_MINUTES),
      read<{ current: HistoryRow[]; chips: ChipPlay[] }>(`entry/${id}/history`, TEN_MINUTES),
      read<Transfer[]>(`entry/${id}/transfers`, TEN_MINUTES),
    ]);
    const history = season.current;
    if (history.length === 0) return { ok: false, reason: "not-started" };

    const squadFrom = squadGameweek(history, season.chips);
    const { picks } = await read<Picks>(`entry/${id}/event/${squadFrom}/picks`, TEN_MINUTES);
    const ordered = [...picks].sort((a, b) => a.position - b.position);
    const slots: Slot[] = ordered.map((p) => ({ pos: p.element_type, id: p.element }));
    const lineup = {
      xi: slots.slice(0, 11),
      bench: slots.slice(11),
      captain: ordered.find((p) => p.is_captain)?.element ?? null,
      vice: ordered.find((p) => p.is_vice_captain)?.element ?? null,
    };

    const players = new Map(data.players.map((p) => [p.id, p]));
    const ids = ordered.map((p) => p.element);
    const bought = boughtFor(ids, transfers, season.chips);
    const estimated: number[] = [];
    const sellPrices: Record<number, number> = {};
    await Promise.all(
      ids.map(async (player) => {
        const now = players.get(player)?.price ?? 0;
        let paid = bought.get(player) ?? null;
        if (paid === null) {
          paid = await priceInGameweek(player, entry.started_event).catch(() => null);
          if (paid === null) estimated.push(player);
        }
        sellPrices[player] = paid === null ? now : sellingPrice(paid, now);
      }),
    );

    // The bank after the gameweek the squad belongs to, not a Free Hit's bank.
    const bank = history.find((h) => h.event === squadFrom)!.bank;
    const free = freeTransfers(history, season.chips, data.rules.maxFreeTransfers);
    const gameweek = data.next?.id ?? squadFrom;

    return {
      ok: true,
      team: {
        id,
        name: entry.name,
        manager: `${entry.player_first_name} ${entry.player_last_name}`,
        joinedIn: entry.started_event,
        history,
        transfers: [...transfers].sort((a, b) => b.time.localeCompare(a.time)),
        chips: chipStates(data.chips, season.chips),
        played: season.chips,
        bank,
        freeTransfers: free,
        squadFrom,
        estimated,
        squad: {
          id: `fpl-${id}-gw${gameweek}`,
          name: `${entry.name}, GW${gameweek}`.slice(0, 40),
          ...lineup,
          plan: {
            teamId: id,
            gameweek,
            freeTransfers: free,
            budget: bank + ids.reduce((sum, p) => sum + sellPrices[p], 0),
            sellPrices,
            start: lineup,
          },
        },
      },
    };
  } catch (error) {
    const status = error instanceof FplError ? error.status : 0;
    if (status === 404) return { ok: false, reason: "not-found" };
    if (status === 503) return { ok: false, reason: "updating" };
    console.error(`Loading team ${id} failed:`, error);
    return { ok: false, reason: "unreachable" };
  }
}

// Players in someone's first squad never appear in their transfers, so look up
// what they cost that gameweek.
async function priceInGameweek(player: number, gameweek: number): Promise<number | null> {
  const { history } = await read<{ history: { round: number; value: number }[] }>(
    `element-summary/${player}`,
    ONE_DAY,
  );
  return history.find((h) => h.round === gameweek)?.value ?? null;
}
