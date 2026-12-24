"use client";

import { useState } from "react";
import { Failed, Working, listOf, opponents, pts, signed } from "./parts";
import type { FplData, Team } from "@/lib/data";
import { PLAN_WEEKS } from "@/lib/season";
import type { Player } from "@/lib/squad";
import { chipName } from "@/lib/team";
import type { Answers } from "@/lib/worker";

type Props = {
  data: FplData;
  teams: Map<number, Team>;
  players: Map<number, Player>;
  owned: number[];
  playing: string | null; // chip for the next gameweek
  scored: number; // points so far
  plan: { answer: Answers["season"] | null; stale: boolean; failed: boolean };
};

export default function Season({ data, teams, players, owned, playing, scored, plan }: Props) {
  if (plan.failed) return <Failed />;
  if (!plan.answer) return <Working>Planning every gameweek to the end of the season…</Working>;
  const { weeks, chips } = plan.answer;
  const name = (id: number) => players.get(id)?.name ?? "Unknown player";
  const planned = weeks.reduce((sum, w) => sum + w.points, 0);
  const hold = weeks.reduce((sum, w) => sum + w.hold, 0);
  const near = weeks.slice(0, PLAN_WEEKS);
  const next = weeks[0].gw;
  const firstStop = Math.min(...chips.map((c) => c.stop));
  const soon = chips.filter((c) => c.stop === firstStop && c.start <= next);
  const later = chips.filter((c) => !soon.includes(c));
  const sold = new Map(near.flatMap((w) => w.moves.map((m) => [m.out, w.gw] as const)));
  const stay = owned.filter((id) => !sold.has(id));

  return (
    <div className={plan.stale ? "opacity-60" : ""} aria-busy={plan.stale}>
      <h2 className="text-3xl font-semibold leading-8">Heading for about {Math.round((scored + planned) / 10) * 10} points</h2>
      <p className="mt-1 max-w-prose text-base leading-5 text-muted">
        That&apos;s your {scored} so far plus this plan. With no more transfers it would be about {Math.round((scored + hold) / 10) * 10}. Neither includes chips, or transfers after GW{near[near.length - 1].gw}, so there is room to do better.
      </p>

      <h3 className="mt-5 text-xl font-semibold">Transfers, week by week</h3>
      <ol className="mt-1">
        {near.map((w) => (
          <li key={w.gw} className="grid grid-cols-[3.25rem_1fr_auto] items-baseline gap-x-3 border-t border-line/60 py-2 text-base leading-5">
            <span className="font-semibold">GW{w.gw}</span>
            <span>
              {w.gw === next && playing && <span className="block font-semibold">Play {chipName(playing)}.</span>}
              {w.gw === next && (playing === "freehit" || playing === "wildcard")
                ? <span className="text-muted">{playing === "freehit" ? "Your usual team returns the week after." : "Rebuild the whole squad."}</span>
                : w.moves.length === 0
                ? <span className="text-muted">No transfers. {w.free < data.rules.maxFreeTransfers ? "Save the free one." : "Nothing worth buying."}</span>
                : <ul>{w.moves.map((m) => <li key={m.out}><span className="text-muted">{name(m.out)} out, </span><strong className="font-semibold">{name(m.in)}</strong> in</li>)}</ul>}
            </span>
            <span className="text-right tabular-nums">{pts(w.points, 0)} pts<span className="block text-sm text-muted">Captain {name(w.captain)}</span></span>
          </li>
        ))}
      </ol>
      <p className="mt-1 text-sm leading-4 text-muted">GW{next} matches the Next gameweek page. Treat later weeks as a direction: injuries and form will change them, and the forecasts update four times a day.</p>

      {soon.length > 0 && (
        <>
          <h3 className="mt-6 text-xl font-semibold">Chips to use by GW{firstStop}</h3>
          <ul className="mt-1">{soon.map((c) => <Chip key={c.name + c.start} chip={c} />)}</ul>
          <p className="mt-1 text-sm leading-4 text-muted">These disappear after GW{firstStop}, so a small gain beats not using them. You can only play one a week, and Free Hit goes in a week without transfers because its squad only lasts that week.</p>
        </>
      )}
      {later.length > 0 && (
        <>
          <h3 className="mt-6 text-xl font-semibold">Chips for the rest of the season</h3>
          <ul className="mt-1">{later.map((c) => <Chip key={c.name + c.start} chip={c} early />)}</ul>
          <p className="mt-1 max-w-prose text-sm leading-4 text-muted">
            An early view only. Postponed matches usually create gameweeks where some teams play twice, and those are the best weeks for Bench Boost and Triple Captain. FPL hasn&apos;t scheduled any yet, so hold these until it does. This list will change when that happens.
          </p>
        </>
      )}

      <h3 className="mt-6 text-xl font-semibold">Who to hold</h3>
      <p className="mt-1 max-w-prose text-base leading-6">
        {stay.length > 0 && <>Keep {listOf([...stay].sort((a, b) => six(players, b) - six(players, a)).map(name))} through GW{near[near.length - 1].gw}. </>}
        {sold.size > 0 && <>Move on {listOf([...sold].filter(([id]) => owned.includes(id)).map(([id, gw]) => `${name(id)} (GW${gw})`))}.</>}
      </p>

      <Fixtures data={data} teams={teams} />
    </div>
  );
}

const six = (players: Map<number, Player>, id: number) =>
  players.get(id)?.forecast.slice(0, PLAN_WEEKS).reduce((a, b) => a + b, 0) ?? 0;

function Chip({ chip, early = false }: { chip: Answers["season"]["chips"][number]; early?: boolean }) {
  const others = chip.weeks.filter((w) => w.gw !== chip.gw).sort((a, b) => b.gain - a.gain)[0];
  return (
    <li className="grid grid-cols-[8rem_1fr_auto] items-baseline gap-x-3 border-t border-line/60 py-2 text-base leading-5">
      <span className="font-semibold">{chipName(chip.name)}</span>
      <span>
        {early ? "Looks best around" : "Play in"} <strong className="font-semibold">GW{chip.gw}</strong>
        {!early && others && <span className="text-muted">, or GW{others.gw} for {signed(others.gain)}</span>}
      </span>
      <span className="tabular-nums">{signed(chip.gain)} pts</span>
    </li>
  );
}

const SHOWN = 8;

function Fixtures({ data, teams }: { data: FplData; teams: Map<number, Team> }) {
  const [side, setSide] = useState<"attack" | "defence">("attack");
  const next = data.next!.id;
  const rows = data.teams
    .map((t) => {
      const f = data.teamForecasts[t.id];
      const values = (side === "attack" ? f?.scored : f?.conceded)?.slice(0, SHOWN) ?? [];
      const total = values.slice(0, PLAN_WEEKS).reduce((a, b) => a + b, 0);
      return { t, values, total };
    })
    .sort((a, b) => (side === "attack" ? b.total - a.total : a.total - b.total));
  const toggle = (on: boolean) => `h-8 px-3 text-base first:rounded-l-[5px] last:rounded-r-[5px] ${on ? "bg-ink font-semibold text-page" : "hover:bg-raised"}`;
  // Easy, fair, hard: by expected goals in that match.
  const shade = (v: number) => {
    const good = side === "attack" ? v >= 1.7 : v <= 1.1;
    const bad = side === "attack" ? v < 1.15 : v > 1.6;
    return good ? "bg-[#8fdcae] text-page" : bad ? "bg-[#f2a08f] text-page" : "bg-[#c9d3dd] text-page";
  };
  return (
    <section className="mt-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-xl font-semibold">Which clubs to buy from</h3>
        <div role="group" aria-label="Rank clubs by" className="flex rounded-md border border-line">
          <button type="button" aria-pressed={side === "attack"} onClick={() => setSide("attack")} className={toggle(side === "attack")}>For goals</button>
          <button type="button" aria-pressed={side === "defence"} onClick={() => setSide("defence")} className={toggle(side === "defence")}>For clean sheets</button>
        </div>
      </div>
      <p className="mt-1 text-sm leading-4 text-muted">
        Each box is the opponent (capitals = home) and the goals this club should {side === "attack" ? "score" : "concede"}. Best six-gameweek run first.
      </p>
      <div className="mt-2 overflow-x-auto">
        <table className="w-full text-sm tabular-nums">
          <thead className="text-muted">
            <tr>
              <th scope="col" className="pr-2 text-left font-medium">Club</th>
              {Array.from({ length: SHOWN }, (_, n) => next + n).filter((gw) => gw <= 38).map((gw) => <th key={gw} scope="col" className="px-0.5 font-medium">{gw}</th>)}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ t, values }) => (
              <tr key={t.id}>
                <th scope="row" className="whitespace-nowrap py-0.5 pr-2 text-left text-base font-medium">{t.name}</th>
                {values.map((v, n) => {
                  const games = data.upcoming[t.id]?.[n];
                  return (
                    <td key={n} className="p-0.5">
                      <span className={`block min-w-10 rounded-sm px-1 py-0.5 text-center leading-4 ${games?.length ? shade(v / games.length) : "text-muted"}`}>
                        {opponents(games, teams)}{games?.length ? <span className="block">{pts(v)}</span> : null}
                      </span>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
