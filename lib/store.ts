"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";
import { emptySquad, type Lineup, type Rules, type Squad } from "./squad";

// Squads live in this browser's localStorage. The key includes the season
// because FPL reuses player ids: last season's squad would load as strangers.

type Saved = { activeId: string; squads: Squad[] };

const listeners = new Set<() => void>();
let memory: string | null = null; // used when storage is blocked or full

function readRaw(key: string): string | null {
  if (memory !== null) return memory;
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeRaw(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
    memory = null;
  } catch {
    memory = value;
  }
  listeners.forEach((notify) => notify());
}

function subscribe(notify: () => void) {
  listeners.add(notify);
  window.addEventListener("storage", notify); // edits made in another tab
  return () => {
    listeners.delete(notify);
    window.removeEventListener("storage", notify);
  };
}

function parse(raw: string | null, rules: Rules): Saved {
  try {
    const saved = JSON.parse(raw ?? "") as Saved;
    const ok =
      saved.squads.length > 0 &&
      saved.squads.every((s) => s.xi.length === 11 && s.bench.length === 4) &&
      saved.squads.some((s) => s.id === saved.activeId);
    if (ok) return saved;
  } catch {
    // nothing saved yet, or unreadable: start fresh
  }
  return { activeId: "first", squads: [emptySquad(rules, "first", "My squad")] };
}

const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

const LAST_TEAM = "fpl-last-team";

// The last team someone looked up, so they only type their ID once.
export function useLastTeam() {
  const raw = useSyncExternalStore<string | null | undefined>(
    subscribe,
    () => {
      try {
        return localStorage.getItem(LAST_TEAM);
      } catch {
        return null;
      }
    },
    () => undefined,
  );
  return useMemo(() => {
    try {
      const team = JSON.parse(raw ?? "") as { id: number; name: string };
      return Number.isInteger(team.id) ? team : null;
    } catch {
      return null;
    }
  }, [raw]);
}

// What FPL keeps private until the deadline, so the user has to tell us.
export type ThisWeek = {
  chip: string | null;
  // The team as it stands now, if they have already changed it.
  team: (Lineup & { ids: number[]; sell: Record<number, number>; bank: number; made: number }) | null;
};
const NOTHING: ThisWeek = { chip: null, team: null };
export const weekKey = (season: string, teamId: number, gw: number) => `fpl-week-${season}-${teamId}-${gw}`;

export function useThisWeek(key: string | null) {
  const raw = useSyncExternalStore<string | null | undefined>(
    subscribe,
    () => {
      try {
        return key ? localStorage.getItem(key) : null;
      } catch {
        return null;
      }
    },
    () => undefined,
  );
  const week = useMemo<ThisWeek>(() => {
    try {
      const saved = JSON.parse(raw ?? "") as ThisWeek;
      return saved.team && saved.team.ids.length !== 15 ? NOTHING : { ...NOTHING, ...saved };
    } catch {
      return NOTHING;
    }
  }, [raw]);
  return { week, ready: raw !== undefined };
}

export function saveThisWeek(key: string, week: ThisWeek) {
  try {
    localStorage.setItem(key, JSON.stringify(week));
  } catch {
    // storage blocked: the page still works, it just can't remember
  }
  listeners.forEach((notify) => notify());
}

export function rememberTeam(id: number, name: string) {
  try {
    localStorage.setItem(LAST_TEAM, JSON.stringify({ id, name }));
    listeners.forEach((notify) => notify());
  } catch {
    // storage blocked: they will just have to type the ID again
  }
}

export function useSquads(season: string, rules: Rules) {
  const key = `fpl-squads-${season}`;
  // undefined while the server renders: it cannot see this browser's storage.
  const raw = useSyncExternalStore<string | null | undefined>(
    subscribe,
    () => readRaw(key),
    () => undefined,
  );
  const saved = useMemo(() => parse(raw ?? null, rules), [raw, rules]);
  const squad = saved.squads.find((s) => s.id === saved.activeId)!;

  const save = useCallback((next: Saved) => writeRaw(key, JSON.stringify(next)), [key]);

  return {
    ready: raw !== undefined,
    squad,
    squads: saved.squads,
    update: (next: Squad) =>
      save({ ...saved, squads: saved.squads.map((s) => (s.id === next.id ? next : s)) }),
    open: (id: string) => save({ ...saved, activeId: id }),
    // Opens the plan for an imported team, creating it the first time. An
    // existing plan keeps its changes but gets today's prices.
    openPlan: (fresh: Squad) => {
      const old = saved.squads.find((s) => s.id === fresh.id);
      const plan = old ? { ...old, plan: fresh.plan } : fresh;
      const rest = saved.squads.filter((s) => s.id !== fresh.id);
      save({ activeId: fresh.id, squads: [...rest, plan] });
    },
    // Opens a suggested squad on its own, so it never overwrites your plan.
    openCopy: (fresh: Squad) =>
      save({ activeId: fresh.id, squads: [...saved.squads.filter((s) => s.id !== fresh.id), fresh] }),
    create: () => {
      const fresh = emptySquad(rules, newId(), `Squad ${saved.squads.length + 1}`);
      save({ activeId: fresh.id, squads: [...saved.squads, fresh] });
    },
    duplicate: () => {
      const copy = { ...squad, id: newId(), name: `${squad.name} copy` };
      save({ activeId: copy.id, squads: [...saved.squads, copy] });
    },
    remove: () => {
      const rest = saved.squads.filter((s) => s.id !== squad.id);
      const squads = rest.length ? rest : [emptySquad(rules, newId(), "My squad")];
      save({ activeId: squads[0].id, squads });
    },
  };
}
