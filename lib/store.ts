"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";
import { emptySquad, type Rules, type Squad } from "./squad";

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
