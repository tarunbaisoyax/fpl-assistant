"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Pitch from "./Pitch";
import PlayerTable from "./PlayerTable";
import type { FplData } from "@/lib/data";
import * as S from "@/lib/squad";
import { useSquads } from "@/lib/store";

const quiet = "h-8 rounded-md border border-line px-2.5 text-base hover:bg-raised";

export default function SquadBuilder({ data }: { data: FplData }) {
  const { rules, teams, next, upcoming } = data;
  const store = useSquads(data.season, rules);
  const { squad, update, ready } = store;

  const players: S.Players = useMemo(() => new Map(data.players.map((p) => [p.id, p])), [data.players]);
  const teamById = useMemo(() => new Map(teams.map((t) => [t.id, t])), [teams]);
  const clubName = useCallback((id: number) => teamById.get(id)?.name ?? "this club", [teamById]);

  const [selected, setSelected] = useState<S.SlotRef | null>(null);
  const [subbing, setSubbing] = useState(false);
  const [position, setPosition] = useState<number | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const deselect = () => {
    setSelected(null);
    setSubbing(false);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setSelected(null);
        setSubbing(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const slot = selected && S.slotAt(squad, selected);
  const current = slot?.id != null ? (players.get(slot.id) ?? null) : null;
  const picked = useMemo(() => new Set(S.pickedIds(squad)), [squad]);
  const bank = rules.budget - S.spent(squad, players);
  const issues = S.problems(squad, players, rules, clubName);

  // On a phone the list sits below the pitch, so bring it into view.
  const showList = () => {
    if (window.matchMedia("(max-width: 1023px)").matches)
      listRef.current?.scrollIntoView({ block: "start" });
  };

  const onSlot = (ref: S.SlotRef) => {
    if (subbing && selected) {
      if (S.canSwap(squad, selected, ref, rules)) update(S.swap(squad, selected, ref));
      deselect();
      return;
    }
    if (selected?.area === ref.area && selected.i === ref.i) {
      deselect();
      setPosition(null);
      return;
    }
    const target = S.slotAt(squad, ref);
    setSelected(ref);
    setPosition(target.pos);
    if (target.id === null) showList();
  };

  const add = (p: S.Player) => {
    update(S.addPlayer(squad, p, selected));
    if (selected) {
      deselect();
      setPosition(null);
    }
  };
  const remove = (p: S.Player) => {
    update(S.removePlayer(squad, p.id));
    deselect();
  };
  const changePosition = (pos: number | null) => {
    setPosition(pos);
    if (slot && slot.pos !== pos) deselect();
  };
  const switchSquad = (change: () => void) => {
    deselect();
    setPosition(null);
    change();
  };

  return (
    <div className="mx-auto flex min-h-dvh max-w-[1800px] flex-col gap-3 p-3 lg:h-dvh lg:min-h-[38rem]">
      <header className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <h1 className="text-xl font-semibold">FPL Assistant</h1>
        <div className="flex flex-wrap items-center gap-2">
          {store.squads.length > 1 && (
            <select
              value={squad.id}
              onChange={(e) => switchSquad(() => store.open(e.target.value))}
              aria-label="Open squad"
              className="h-8 max-w-44 rounded-md border border-line bg-page px-2 text-base"
            >
              {store.squads.map((s) => <option key={s.id} value={s.id}>{s.name || "Untitled squad"}</option>)}
            </select>
          )}
          <input
            value={squad.name}
            onChange={(e) => update({ ...squad, name: e.target.value })}
            disabled={!ready}
            maxLength={40}
            placeholder="Untitled squad"
            aria-label="Squad name"
            className="h-8 w-44 rounded-md border border-line bg-panel px-2 text-base font-medium"
          />
          <button type="button" className={quiet} disabled={!ready} onClick={() => switchSquad(store.create)}>New</button>
          <button type="button" className={quiet} disabled={!ready} onClick={() => switchSquad(store.duplicate)}>Duplicate</button>
          <button
            type="button"
            className={quiet}
            disabled={!ready}
            onClick={() => {
              if (picked.size === 0 || window.confirm(`Delete "${squad.name || "Untitled squad"}"? This can't be undone.`))
                switchSquad(store.remove);
            }}
          >
            Delete
          </button>
        </div>
        {ready && (
          <p className="text-base text-muted lg:ml-auto">
            {next && <>GW{next.id} deadline <span className="text-ink">{when(next.deadline)}</span>. </>}
            Data from {when(data.syncedAt)}.
          </p>
        )}
      </header>

      <main className="grid flex-1 gap-3 lg:min-h-0 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
        <section aria-label="Your squad" className="flex min-h-0 flex-col gap-2">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1 rounded-lg bg-panel px-3 py-2">
            <p className="text-base">
              <span className={`text-2xl font-semibold tabular-nums ${bank < 0 ? "text-bad" : ""}`}>
                {bank < 0 ? `−${S.money(-bank)}` : S.money(bank)}
              </span>{" "}
              left
            </p>
            <p className="text-base">
              <span className="text-2xl font-semibold tabular-nums">{picked.size}</span> of {squad.xi.length + squad.bench.length} picked
            </p>
            <label className="ml-auto flex items-center gap-2 text-base">
              Formation
              <select
                value={S.formationOf(squad, rules)}
                disabled={!ready}
                onChange={(e) => {
                  deselect();
                  update(S.setFormation(squad, e.target.value, rules));
                }}
                className="h-8 rounded-md border border-line bg-page px-2 text-base font-medium"
              >
                {S.formations(rules).map((f) => <option key={f}>{f}</option>)}
              </select>
            </label>
          </div>

          <div className="flex min-h-14 flex-wrap items-center gap-x-3 gap-y-1.5 rounded-lg bg-panel px-3 py-2" aria-live="polite">
            {subbing && current ? (
              <>
                <p className="min-w-0 flex-1 text-base">Choose who swaps with <strong className="font-semibold">{current.name}</strong>.</p>
                <button type="button" className={quiet} onClick={deselect}>Cancel</button>
              </>
            ) : current && selected ? (
              <>
                <div className="min-w-32 flex-1 leading-5">
                  <p className="text-base font-semibold">{current.name} <span className="font-normal text-muted">{S.money(current.price)}</span></p>
                  {current.news && <p className="text-sm leading-4 text-warn">{current.news}</p>}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {selected.area === "xi" && squad.captain !== current.id && (
                    <button type="button" className={quiet} onClick={() => update(S.setCaptain(squad, current.id))}>Captain</button>
                  )}
                  {selected.area === "xi" && squad.vice !== current.id && (
                    <button type="button" className={quiet} onClick={() => update(S.setVice(squad, current.id))}>Vice</button>
                  )}
                  <button type="button" className={quiet} onClick={() => setSubbing(true)}>
                    {selected.area === "xi" ? "Bench" : "Move"}
                  </button>
                  <button type="button" className={`${quiet} lg:hidden`} onClick={showList}>Replace</button>
                  <button type="button" className={quiet} onClick={() => remove(current)}>Remove</button>
                </div>
              </>
            ) : !ready ? (
              <p className="text-base text-muted">Loading your saved squad…</p>
            ) : issues.length > 0 ? (
              <p className="text-base">{issues.join(". ")}.</p>
            ) : (
              <p className="text-base font-medium">This squad is complete and within the rules.</p>
            )}
          </div>

          <Pitch
            squad={squad}
            players={players}
            rules={rules}
            teams={teamById}
            nextMatches={(team) => upcoming[team]?.[0] ?? []}
            selected={selected}
            canTake={subbing && selected ? (ref) => S.canSwap(squad, selected, ref, rules) : null}
            onSlot={onSlot}
          />
        </section>

        <div ref={listRef} className="grid min-h-0 scroll-mt-3">
          <PlayerTable
            players={data.players}
            positions={rules.positions}
            teams={teams}
            teamById={teamById}
            upcoming={upcoming}
            nextGw={next?.id ?? null}
            position={position}
            onPosition={changePosition}
            picked={picked}
            replacing={current}
            blocked={(p) => (ready ? S.whyBlocked(squad, p, selected, players, rules, clubName) : null)}
            onAdd={add}
            onRemove={remove}
          />
        </div>
      </main>
    </div>
  );
}

// Shown in the visitor's own time zone, so only after the page is live.
const when = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
