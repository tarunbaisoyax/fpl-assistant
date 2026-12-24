"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import Pitch, { fixtureText } from "./Pitch";
import NextGameweek from "./NextGameweek";
import Season from "./Season";
import SeasonChart from "./SeasonChart";
import SquadAnalysis from "./SquadAnalysis";
import { listOf as list, pts, quietButton } from "./parts";
import { limitsOf, poolOf, useAdvice } from "./useAdvice";
import { Advisor, type State } from "@/lib/advice";
import type { FplData } from "@/lib/data";
import type { Team } from "@/lib/entry";
import { money, type Lineup, type Player } from "@/lib/squad";
import { rememberTeam, useSquads } from "@/lib/store";
import { againstAverage, chipName } from "@/lib/team";

const number = (n: number) => n.toLocaleString("en-GB");
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

type Page = "next" | "plan" | "analysis" | "history";
const PAGES: [Page, string][] = [
  ["next", "Next gameweek"], ["plan", "Season plan"], ["analysis", "Squad analysis"], ["history", "My season"],
];

export default function TeamView({ data, team }: { data: FplData; team: Team }) {
  const router = useRouter();
  const store = useSquads(data.season, data.rules);
  useEffect(() => rememberTeam(team.id, team.name), [team.id, team.name]);

  const players = useMemo(() => new Map(data.players.map((p) => [p.id, p])), [data.players]);
  const teams = useMemo(() => new Map(data.teams.map((t) => [t.id, t])), [data.teams]);
  const latest = team.history[team.history.length - 1];
  // Points on the pitch only make sense if this squad played the current gameweek.
  const canShowPoints = team.squadFrom === data.current && data.gameweeks.find((g) => g.id === data.current)?.finished === true;
  const [view, setView] = useState<"forecast" | "next" | "points">("forecast");
  const canAdvise = data.next !== null && data.players.some((p) => p.forecast.length > 0);
  const [page, setPage] = useState<Page>(canAdvise ? "next" : "history");
  const [tab, setTab] = useState<"season" | "transfers">("season");

  // ---- advice
  const plan = team.squad.plan!;
  const [keep, setKeep] = useState<number[]>([]);
  const [choice, setChoice] = useState<number | null>(null); // null = the recommended one
  const owned = useMemo(() => [...team.squad.xi, ...team.squad.bench].map((s) => s.id!), [team]);
  const state: State = useMemo(
    () => ({ ids: owned, sell: plan.sellPrices, bank: team.bank, free: team.freeTransfers, keep }),
    [owned, plan, team, keep],
  );
  const advisor = useMemo(() => new Advisor(poolOf(data), limitsOf(data)), [data]);
  const advice = useAdvice<"advise">(data, canAdvise ? { kind: "advise", state } : null);
  const remaining = Math.max(...data.gameweeks.map((g) => g.id)) - (data.next?.id ?? 0) + 1;
  const season = useAdvice<"season">(
    // Asked for once the main advice is ready: the first page mentions chips too.
    data, canAdvise && advice.answer ? { kind: "season", state, chips: team.chips, nextGw: data.next!.id, remaining } : null,
  );
  const analysis = useAdvice<"analyse">(data, canAdvise && page === "analysis" ? { kind: "analyse", state } : null);

  const options = advice.answer?.options ?? [];
  const chosen = Math.min(choice ?? options.findIndex((o) => o === advice.answer?.pick), options.length - 1);
  const moves = options[chosen]?.moves ?? [];
  const lineup = canAdvise ? advisor.lineup(advisor.apply(state, moves).ids, 0) : null;

  // On the advice page the pitch shows the suggested team; elsewhere, your own.
  const suggested: Lineup | null = lineup && {
    xi: lineup.xi.map((id) => ({ id, pos: advisor.byId.get(id)!.pos })).sort((a, b) => a.pos - b.pos),
    bench: lineup.bench.map((id) => ({ id, pos: advisor.byId.get(id)!.pos })),
    captain: lineup.captain,
    vice: lineup.vice,
  };
  const showSuggested = page === "next" && view !== "points" && advice.answer !== null && suggested !== null;
  const onPitch: Lineup = showSuggested ? suggested : team.squad;

  const captainPlayed = team.played.some((c) => c.event === team.squadFrom && c.name === "3xc") ? 3 : 2;
  const detail = (p: Player) => {
    if (view === "next") return fixtureText(data.upcoming[p.team]?.[0], teams);
    if (view === "points") return plural(p.gwPoints * (p.id === team.squad.captain ? captainPlayed : 1), "pt");
    return `${pts((p.forecast[0] ?? 0) * (p.id === onPitch.captain ? 2 : 1))} pts`;
  };

  const tryIt = () => {
    if (moves.length && suggested)
      store.openCopy({ ...team.squad, ...suggested, id: `${team.squad.id}-idea`, name: `${team.name}, GW${plan.gameweek} idea`.slice(0, 40) });
    else store.openPlan(team.squad);
    router.push("/builder");
  };

  const versus = againstAverage(team.history, data.gameweeks);
  const verdict =
    versus.played === 0 ? "Your first gameweek is under way"
      : versus.difference === 0 ? "Level with the average manager"
        : `${plural(Math.abs(versus.difference), "point")} ${versus.difference > 0 ? "above" : "below"} the average manager`;

  const nextGw = data.next?.id ?? null;
  const live = nextGw === null ? [] : team.chips.filter((c) => c.stop >= nextGw && c.start <= nextGw);
  const usable = live.filter((c) => c.played === null);
  const later = nextGw === null ? [] : team.chips.filter((c) => c.start > nextGw);
  const planned = store.squads.some((s) => s.id === team.squad.id);
  const nameOf = (id: number) => players.get(id)?.name ?? "Unknown player";

  const toggle = (on: boolean) =>
    `h-8 px-3 text-base first:rounded-l-[5px] last:rounded-r-[5px] ${on ? "bg-ink font-semibold text-page" : "hover:bg-raised"}`;

  return (
    <main className="grid flex-1 grid-cols-[minmax(0,1fr)] gap-3 lg:min-h-0 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <section aria-label="Your squad" className="flex min-h-0 min-w-0 flex-col gap-2">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg bg-panel px-3 py-2">
          <div className="min-w-40 flex-1">
            <h1 className="text-2xl font-semibold leading-7">{team.name}</h1>
            <p className="text-base leading-5 text-muted">{team.manager}</p>
          </div>
          <div role="group" aria-label="Show under each player" className="flex rounded-md border border-line">
            {canAdvise && <button type="button" aria-pressed={view === "forecast"} onClick={() => setView("forecast")} className={toggle(view === "forecast")}>Forecast</button>}
            <button type="button" aria-pressed={view === "next"} onClick={() => setView("next")} className={toggle(view === "next")}>Next game</button>
            {canShowPoints && <button type="button" aria-pressed={view === "points"} onClick={() => setView("points")} className={toggle(view === "points")}>GW{data.current} points</button>}
          </div>
          {data.next && (
            <button type="button" disabled={!store.ready} className={quietButton} onClick={() => { store.openPlan(team.squad); router.push("/builder"); }}>
              {planned ? "Open my plan" : "Plan my own changes"}
            </button>
          )}
        </div>
        <Pitch squad={onPitch} players={players} rules={data.rules} teams={teams} detail={detail} highlight={showSuggested ? new Set(moves.map((m) => m.in)) : undefined} />
        <p className="text-sm leading-4 text-muted">
          {showSuggested
            ? `Suggested team for GW${plan.gameweek}${moves.length ? ", new players in yellow" : ""}. `
            : `Your squad at the GW${team.squadFrom} deadline. `}
          {team.squadFrom !== latest.event
            ? `You played your Free Hit in GW${latest.event}, so this is the squad you return to.`
            : showSuggested ? "Already made transfers since GW" + team.squadFrom + "? Add them in the squad builder."
              : "FPL keeps later transfers private until the next deadline."}
        </p>
      </section>

      <div className="flex min-h-0 min-w-0 flex-col rounded-lg bg-panel">
        {canAdvise && (
          <div role="tablist" aria-label="Team advice" className="flex shrink-0 overflow-x-auto overflow-y-hidden border-b border-line px-2">
            {PAGES.map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                id={`tab-${id}`}
                aria-selected={page === id}
                aria-controls="advice"
                onClick={() => setPage(id)}
                className={`whitespace-nowrap border-b-2 px-3 py-2.5 text-base ${page === id ? "border-armband font-semibold" : "border-transparent text-muted hover:text-ink"}`}
              >
                {label}
              </button>
            ))}
          </div>
        )}
        <div role="tabpanel" id="advice" aria-labelledby={canAdvise ? `tab-${page}` : undefined} key={page} className="relative min-h-0 flex-1 p-4 lg:overflow-y-auto">
        {page === "next" && (
          <NextGameweek
            data={data} teams={teams} players={players} advice={advice} free={team.freeTransfers}
            chosen={chosen} onChoose={setChoice}
            keep={keep} onKeep={(ids) => { setKeep(ids); setChoice(null); }}
            onPlan={tryIt} lineup={lineup} chips={season.answer?.chips ?? null}
            nextPoints={options.map((o) => advisor.lineup(advisor.apply(state, o.moves).ids, 0).points)}
          />
        )}
        {page === "plan" && <Season data={data} teams={teams} players={players} owned={owned} scored={latest.total_points} plan={season} />}
        {page === "analysis" && <SquadAnalysis data={data} teams={teams} players={players} sell={plan.sellPrices} analysis={analysis} />}
        {page === "history" && <div className="flex flex-col gap-4">
        <section aria-label="Season summary">
          <h2 className="text-3xl font-semibold leading-8">{verdict}</h2>
          <p className="mt-1 max-w-prose text-base leading-5 text-muted">
            {versus.played > 0 && `You have ${number(versus.points)} points from ${plural(versus.played, "gameweek")}. The average is ${number(versus.average)}. `}
            {latest.overall_rank !== null && `Overall rank ${number(latest.overall_rank)}. `}
            {team.joinedIn > 1 &&
              `You started in GW${team.joinedIn}, so that rank puts you against people who have played ${plural(team.joinedIn - 1, "more gameweek")}. The average here only counts gameweeks you played.`}
          </p>
        </section>

        <section aria-label={nextGw === null ? "Budget" : `For gameweek ${nextGw}`} className="border-t border-line pt-3">
          <dl className="flex flex-wrap gap-x-8 gap-y-2 text-base">
            <Fact label="Free transfers" value={String(team.freeTransfers)} />
            <Fact label="In the bank" value={money(team.bank)} />
            <Fact label="If you sold everyone" value={money(plan.budget)} />
          </dl>
          {nextGw !== null && (
            <div className="mt-3 text-base leading-6">
              {usable.length > 0 ? (
                <p>
                  <strong className="font-semibold">{list(usable.map((c) => chipName(c.name)))}</strong>{" "}
                  {usable.length === 1 ? "is" : "are"} still unused.{" "}
                  <span className={usable.some((c) => c.stop - nextGw < 5) ? "font-semibold text-warn" : "text-muted"}>
                    {expiry(usable, nextGw)}
                  </span>
                </p>
              ) : (
                live.length > 0 && <p>You have played every chip available right now.</p>
              )}
              {team.played.length > 0 && (
                <p className="text-muted">Played: {list(team.played.map((c) => `${chipName(c.name)} in GW${c.event}`))}.</p>
              )}
              {later.length > 0 && <p className="text-muted">A new set of {later.length} chips unlocks in GW{Math.min(...later.map((c) => c.start))}.</p>}
            </div>
          )}
          {team.estimated.length > 0 && (
            <p className="mt-2 text-sm leading-4 text-muted">
              FPL didn&apos;t return what you paid for {list(team.estimated.map(nameOf))}, so their current price is used. You may get slightly less.
            </p>
          )}
        </section>

        <section className="border-t border-line pt-3">
          <SeasonChart
            points={team.history.map((h) => {
              const gw = data.gameweeks.find((g) => g.id === h.event);
              return { gw: h.event, you: h.points, average: gw?.finished ? gw.average : null };
            })}
          />
          <div role="group" aria-label="Details" className="mt-3 inline-flex rounded-md border border-line">
            <button type="button" aria-pressed={tab === "season"} onClick={() => setTab("season")} className={toggle(tab === "season")}>Gameweeks</button>
            <button type="button" aria-pressed={tab === "transfers"} onClick={() => setTab("transfers")} className={toggle(tab === "transfers")}>Transfers</button>
          </div>
          {tab === "season" ? <Gameweeks team={team} data={data} /> : <Transfers team={team} nameOf={nameOf} />}
        </section>
        </div>}
        </div>
      </div>
    </main>
  );
}

function expiry(chips: { stop: number }[], next: number) {
  const stop = Math.min(...chips.map((c) => c.stop));
  const left = stop - next + 1;
  return left === 1 ? `GW${stop} is the last chance to use ${chips.length === 1 ? "it" : "them"}.` : `Use by GW${stop}, which leaves ${left} gameweeks.`;
}

const Fact = ({ label, value }: { label: string; value: string }) => (
  <div>
    <dt className="text-muted">{label}</dt>
    <dd className="text-2xl font-semibold leading-7 tabular-nums">{value}</dd>
  </div>
);

function Gameweeks({ team, data }: { team: Team; data: FplData }) {
  const cell = "px-2 py-1.5 text-right";
  return (
    <div className="mt-2 overflow-x-auto">
      <table className="w-full whitespace-nowrap text-base tabular-nums">
        <thead className="text-sm text-muted">
          <tr>
            <th scope="col" className="py-1.5 pr-2 text-left font-medium">GW</th>
            <th scope="col" className={`${cell} font-medium`}>Points</th>
            <th scope="col" className={`${cell} font-medium`}>Average</th>
            <th scope="col" className={`${cell} font-medium`}>On bench</th>
            <th scope="col" className={`${cell} font-medium`}>Transfers</th>
            <th scope="col" className={`${cell} hidden font-medium sm:table-cell`}>Overall rank</th>
            <th scope="col" className="py-1.5 pl-3 text-left font-medium">Chip</th>
          </tr>
        </thead>
        <tbody>
          {[...team.history].reverse().map((h) => {
            const gw = data.gameweeks.find((g) => g.id === h.event);
            const chip = team.played.find((c) => c.event === h.event);
            return (
              <tr key={h.event} className="border-t border-line/60">
                <th scope="row" className="py-1.5 pr-2 text-left font-semibold">{h.event}</th>
                <td className={`${cell} font-semibold`}>{h.points}</td>
                <td className={cell}>{gw?.finished ? gw.average : "Not in yet"}</td>
                <td className={cell}>{h.points_on_bench}</td>
                <td className={cell}>
                  {h.event_transfers}
                  {h.event_transfers_cost > 0 && <span className="text-bad"> (−{h.event_transfers_cost} pts)</span>}
                </td>
                <td className={`${cell} hidden sm:table-cell`}>{h.overall_rank === null ? "" : number(h.overall_rank)}</td>
                <td className="py-1.5 pl-3">{chip && chipName(chip.name)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Transfers({ team, nameOf }: { team: Team; nameOf: (id: number) => string }) {
  if (team.transfers.length === 0) return <p className="mt-3 text-base">No transfers yet this season.</p>;
  const weeks = [...new Set(team.transfers.map((t) => t.event))];
  return (
    <ul className="mt-2">
      {weeks.map((gw) => {
        const chip = team.played.find((c) => c.event === gw && (c.name === "wildcard" || c.name === "freehit"));
        return (
          <li key={gw} className="flex gap-4 border-t border-line/60 py-2 text-base first:border-t-0">
            <div className="w-20 shrink-0">
              <p className="font-semibold">GW{gw}</p>
              {chip && <p className="text-sm text-muted">{chipName(chip.name)}</p>}
            </div>
            <ul className="min-w-0 flex-1">
              {team.transfers.filter((t) => t.event === gw).map((t) => (
                <li key={`${t.time}-${t.element_in}`} className="grid grid-cols-2 gap-x-3">
                  <span className="truncate"><span className="text-muted">Out </span>{nameOf(t.element_out)} <span className="text-muted">{money(t.element_out_cost)}</span></span>
                  <span className="truncate"><span className="text-muted">In </span><span className="font-semibold">{nameOf(t.element_in)}</span> <span className="text-muted">{money(t.element_in_cost)}</span></span>
                </li>
              ))}
            </ul>
          </li>
        );
      })}
    </ul>
  );
}
