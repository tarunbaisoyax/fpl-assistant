"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Header from "./Header";
import Pitch, { fixtureText } from "./Pitch";
import PlayerCard from "./PlayerCard";
import PlayerTable from "./PlayerTable";
import { limitsOf, poolOf } from "./useAdvice";
import { Advisor, BENCH_USE, type State } from "@/lib/advice";
import type { FplData } from "@/lib/data";
import * as S from "@/lib/squad";
import { saveThisWeek, useSquads, weekKey } from "@/lib/store";
import { chipName } from "@/lib/team";

const quiet = "h-8 rounded-md border border-line px-2.5 text-base hover:bg-raised";

export default function SquadBuilder({ data }: { data: FplData }) {
  const { rules, teams, next, upcoming } = data;
  const router = useRouter();
  const store = useSquads(data.season, rules);
  const { squad, update, ready } = store;

  const players: S.Players = useMemo(() => new Map(data.players.map((p) => [p.id, p])), [data.players]);
  const teamById = useMemo(() => new Map(teams.map((t) => [t.id, t])), [teams]);
  const clubName = useCallback((id: number) => teamById.get(id)?.name ?? "this club", [teamById]);

  // Next.js keeps this page's state when you visit another and come back, so a
  // selection only counts for the squad it was made in.
  const [selection, setSelection] = useState<{ squad: string; ref: S.SlotRef; subbing: boolean } | null>(null);
  const active = selection?.squad === squad.id ? selection : null;
  const selected = active?.ref ?? null;
  const subbing = active?.subbing ?? false;
  const [position, setPosition] = useState<number | null>(null);
  const [openId, setOpenId] = useState<number | null>(null);
  const opened = openId === null ? undefined : players.get(openId);
  const listRef = useRef<HTMLDivElement>(null);

  const deselect = () => setSelection(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSelection(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const slot = selected && S.slotAt(squad, selected);
  const current = slot?.id != null ? (players.get(slot.id) ?? null) : null;
  const picked = useMemo(() => new Set(S.pickedIds(squad)), [squad]);
  const transfers = S.transfersIn(squad);
  const bank = S.budgetOf(squad, rules) - S.spent(squad, players);
  const changed = squad.plan && JSON.stringify([squad.xi, squad.bench, squad.captain, squad.vice]) !==
    JSON.stringify([squad.plan.start.xi, squad.plan.start.bench, squad.plan.start.captain, squad.plan.start.vice]);
  const state: State | null = useMemo(() => {
    const ids = S.pickedIds(squad);
    if (ids.length < 15 || ids.some((id) => !players.has(id))) return null;
    return {
      ids, free: 1, bank: S.budgetOf(squad, rules) - S.spent(squad, players),
      sell: Object.fromEntries(ids.map((id) => [id, S.priceIn(squad, players.get(id)!)])),
    };
  }, [squad, players, rules]);
  const swapPlayers = (out: number, into: number) => {
    const area = squad.xi.some((s) => s.id === out) ? "xi" : "bench";
    const i = squad[area].findIndex((s) => s.id === out);
    update(S.addPlayer(squad, players.get(into)!, { area, i }));
    deselect();
    setPosition(null);
  };
  // What this line-up is expected to score, as arranged on the pitch.
  const forecast = squad.xi.reduce((sum, s) => {
    const p = s.id === null ? undefined : players.get(s.id);
    return sum + (p?.forecast[0] ?? 0) * (p && p.id === squad.captain ? (squad.plan?.chip === "3xc" ? 3 : 2) : 1);
  }, 0) + squad.bench.reduce(
    // A substitute only counts when a starter doesn't play, or all do with Bench Boost.
    (sum, s, i) => sum + (s.id === null ? 0 : (players.get(s.id)?.forecast[0] ?? 0)) * (squad.plan?.chip === "bboost" ? 1 : BENCH_USE[i]), 0);
  const oneWeek = squad.plan?.chip === "freehit";
  const advisor = useMemo(() => new Advisor(poolOf(data), limitsOf(data)), [data]);
  const best = state && next ? advisor.lineup(state.ids, 0, squad.plan?.chip) : null;
  const betterLineup = best !== null && best.points > forecast + 0.3;
  const applyBestLineup = () => {
    const slots = (ids: number[]) => ids.map((id) => ({ id, pos: players.get(id)!.pos }));
    update({ ...squad, xi: slots(best!.xi).sort((a, b) => a.pos - b.pos), bench: slots(best!.bench), captain: best!.captain, vice: best!.vice });
  };
  const confirmTeam = () => {
    const plan = squad.plan!;
    const ids = S.pickedIds(squad);
    saveThisWeek(weekKey(data.season, plan.teamId!, plan.gameweek), {
      chip: plan.chip ?? null,
      team: {
        xi: squad.xi, bench: squad.bench, captain: squad.captain, vice: squad.vice, ids, bank,
        sell: Object.fromEntries(ids.map((id) => [id, S.priceIn(squad, players.get(id)!)])),
        made: transfers!.made,
      },
    });
    router.push(`/team/${plan.teamId}`);
  };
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
    setSelection({ squad: squad.id, ref, subbing: false });
    setPosition(target.pos);
    if (target.id !== null) setOpenId(target.id);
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
    <div className="mx-auto flex min-h-dvh max-w-[1800px] flex-col gap-3 p-3 lg:h-dvh lg:min-h-[40rem] xl:min-h-[37.5rem]">
      <Header page="builder">
        <div className="flex flex-wrap items-center gap-2">
          {store.squads.length > 1 && (
            <select
              value={squad.id}
              onChange={(e) => switchSquad(() => store.open(e.target.value))}
              aria-label="Open squad"
              className="h-8 max-w-36 rounded-md border border-line bg-page px-2 text-base"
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
            className="h-8 w-40 rounded-md border border-line bg-panel px-2 text-base font-medium"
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
            <span className="xl:hidden min-[1440px]:inline">Data from {when(data.syncedAt)}.</span>
          </p>
        )}
      </Header>
      <h1 className="sr-only">Squad builder</h1>

      <main className="grid flex-1 gap-3 lg:min-h-0 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
        <section aria-label="Your squad" className="flex min-h-0 flex-col gap-2">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg bg-panel px-3 py-2">
            <p className="text-base">
              <span className={`text-2xl font-semibold tabular-nums ${bank < 0 ? "text-bad" : ""}`}>
                {bank < 0 ? `−${S.money(-bank)}` : S.money(bank)}
              </span>{" "}
              left
            </p>
            <p className="text-base">
              {picked.size === 15 && next
                ? <><span className="text-2xl font-semibold tabular-nums">{forecast.toFixed(1)}</span> pts in GW{next.id}</>
                : <><span className="text-2xl font-semibold tabular-nums">{picked.size}</span> of 15 picked</>}
            </p>
            {transfers && (
              <p className="text-base">
                <span className="text-2xl font-semibold tabular-nums">{transfers.made}</span>{" "}
                {transfers.made === 1 ? "transfer" : "transfers"}, {transfers.unlimited ? `free with ${chipName(squad.plan!.chip!)}` : `${transfers.free} free`}
                {transfers.cost > 0 && <strong className="font-semibold text-bad">, costs {transfers.cost} pts</strong>}
              </p>
            )}
            <label className="flex sm:ml-auto items-center gap-2 text-base">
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
                  <p className="text-base font-semibold">{current.name} <span className="font-normal text-muted">{S.money(current.price)}{squad.plan?.sellPrices[current.id] !== undefined && `, sells for ${S.money(S.priceIn(squad, current))}`}</span></p>
                  {current.news && <p className="text-sm leading-4 text-warn">{current.news}</p>}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {selected.area === "xi" && squad.captain !== current.id && (
                    <button type="button" className={quiet} onClick={() => update(S.setCaptain(squad, current.id))}>Captain</button>
                  )}
                  {selected.area === "xi" && squad.vice !== current.id && (
                    <button type="button" className={quiet} onClick={() => update(S.setVice(squad, current.id))}>Vice</button>
                  )}
                  <button type="button" className={quiet} onClick={() => setSelection({ squad: squad.id, ref: selected, subbing: true })}>
                    {selected.area === "xi" ? "Bench" : "Move"}
                  </button>
                  <button type="button" className={`${quiet} lg:hidden`} onClick={showList}>Replace</button>
                  <button type="button" className={quiet} onClick={() => remove(current)}>Remove</button>
                </div>
              </>
            ) : !ready ? (
              <p className="text-base text-muted">Loading your saved squad…</p>
            ) : issues.length > 0 ? (
              <p className="flex-1 text-base">{issues.join(". ")}.</p>
            ) : (
              <p className="flex-1 text-base font-medium">
                {betterLineup ? `Your best line-up from these players scores ${best!.points.toFixed(1)}.` : transfers?.made === 0 ? "This is your current team. Choose a player to replace or move them." : "This squad is complete and within the rules."}
              </p>
            )}
            {ready && betterLineup && !current && !subbing && issues.length === 0 && (
              <button type="button" className={quiet} onClick={applyBestLineup}>Use it</button>
            )}
            {ready && squad.plan?.teamId && squad.plan.gameweek === next?.id && !current && !subbing && changed && issues.length === 0 && (
              <button type="button" className="h-8 whitespace-nowrap rounded-md bg-armband px-3 text-base font-semibold text-page hover:bg-white" onClick={confirmTeam}>
                This is my GW{next.id} team
              </button>
            )}
            {ready && squad.plan && !current && !subbing && changed && (
              <button type="button" className={quiet} onClick={() => switchSquad(() => update({ ...squad, ...squad.plan!.start }))}>
                Undo changes
              </button>
            )}
          </div>

          <Pitch
            squad={squad}
            players={players}
            rules={rules}
            teams={teamById}
            detail={(p) => fixtureText(upcoming[p.team]?.[0], teamById)}
            selected={selected}
            canTake={subbing && selected ? (ref) => S.canSwap(squad, selected, ref, rules) : null}
            onSlot={onSlot}
          />
        </section>

        <div ref={listRef} className="grid min-h-0 scroll-mt-3">
          <PlayerTable
            key={oneWeek ? "one" : "six"}
            oneWeek={oneWeek}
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
            open={openId}
            onOpen={(p) => setOpenId(openId === p.id ? null : p.id)}
          >
            {ready && opened && (
              <PlayerCard
                player={opened} data={data} teams={teamById} players={players} state={state}
                weeks={oneWeek ? 1 : S.PLAN_AHEAD} owned={picked.has(opened.id)} onSwap={swapPlayers} onClose={() => setOpenId(null)}
              />
            )}
          </PlayerTable>
        </div>
      </main>
    </div>
  );
}

// Shown in the visitor's own time zone, so only after the page is live.
const when = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
