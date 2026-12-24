"use client";

import { Failed, Outlook, Working, listOf, mainButton, pts, quietButton, signed } from "./parts";
import type { Answers } from "@/lib/worker";
import type { FplData, Team } from "@/lib/data";
import { money, nextSix, type Player } from "@/lib/squad";
import { chipName } from "@/lib/team";

type Props = {
  data: FplData;
  teams: Map<number, Team>;
  players: Map<number, Player>;
  advice: { answer: Answers["advise"] | null; stale: boolean; failed: boolean };
  free: number;
  playing: string | null; // Bench Boost or Triple Captain this week
  chosen: number; // which option is on screen
  onChoose: (n: number) => void;
  keep: number[];
  onKeep: (ids: number[]) => void;
  onPlan: () => void;
  lineup: { xi: number[]; bench: number[]; captain: number; vice: number; points: number } | null;
  chips: Answers["season"]["chips"] | null; // null while being worked out
  nextPoints: number[]; // forecast for the next gameweek, per option
};

const WORDS = ["no", "one", "two", "three", "four", "five"];

export default function NextGameweek({
  data, teams, players, advice, free, playing, chosen, onChoose, keep, onKeep, onPlan, lineup, chips, nextPoints,
}: Props) {
  if (advice.failed) return <Failed />;
  if (!advice.answer || !lineup) return <Working>Comparing thousands of possible transfers…</Working>;
  const { options, pick } = advice.answer;
  const option = options[Math.min(chosen, options.length - 1)];
  const player = (id: number) => players.get(id)!;
  const gw = data.next!.id;
  const popular = option.moves.map((m) => player(m.out)).filter((p) => p.owned >= 40);

  return (
    <div className={advice.stale ? "opacity-60" : ""} aria-busy={advice.stale}>
      <h2 className="text-3xl font-semibold leading-8">
        {pick.used === 0 ? `Make no transfers for GW${gw}` : `Make ${WORDS[pick.used]} ${pick.used === 1 ? "transfer" : "transfers"} for GW${gw}`}
      </h2>
      <p className="mt-1 max-w-prose text-base leading-5 text-muted">
        {pick.used === 0
          ? `Nothing available improves your team enough to be worth a transfer. Saving it leaves you with ${Math.min(data.rules.maxFreeTransfers, free + 1)} next week.`
          : `Worth about ${pts(pick.gain)} more points over six gameweeks than changing nothing${pick.paid ? `, before the ${pick.paid}-point hit` : ""}.`}
      </p>

      <table className="mt-4 w-full text-base tabular-nums">
        <caption className="sr-only">Compare making different numbers of transfers</caption>
        <thead className="text-left text-sm text-muted">
          <tr>
            <th scope="col" className="pb-1 font-medium">Option</th>
            <th scope="col" className="px-2 pb-1 text-right font-medium">GW{gw} after hits</th>
            <th scope="col" className="px-2 pb-1 text-right font-medium">Over 6 gameweeks</th>
            <th scope="col" className="pb-1 pl-2 text-right font-medium">Points hit</th>
          </tr>
        </thead>
        <tbody>
          {options.map((o, n) => (
            <tr
              key={n}
              onClick={() => onChoose(n)}
              className={`cursor-pointer border-t border-line/60 ${option === o ? "bg-raised" : "hover:bg-raised/50"}`}
            >
              <th scope="row" className="py-1 text-left font-normal">
                <button type="button" aria-pressed={option === o} className="flex min-h-8 items-center gap-2 pl-2 text-left">
                  <span aria-hidden="true" className={`grid size-4 shrink-0 place-items-center rounded-full border ${option === o ? "border-armband" : "border-muted"}`}>
                    {option === o && <span className="size-2 rounded-full bg-armband" />}
                  </span>
                  <span className={option === o ? "font-semibold" : ""}>{n === 0 ? "No changes" : `${n} ${n === 1 ? "transfer" : "transfers"}`}</span>
                  {o === pick && <span className="rounded-sm bg-armband px-1.5 text-sm font-semibold text-page">Best</span>}
                </button>
              </th>
              <td className="px-2 text-right">{pts(nextPoints[n])}</td>
              <td className="px-2 text-right">{n === 0 ? "" : signed(o.gain)}</td>
              <td className={`pl-2 pr-2 text-right ${o.paid ? "text-bad" : ""}`}>{o.paid ? `−${o.paid}` : "None"}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-1.5 text-sm leading-4 text-muted">
        &ldquo;Best&rdquo; allows for hits, and counts each free transfer you use as 2 points, because a saved one helps later.
      </p>

      {option.moves.length > 0 && (
        <ul className="mt-4 space-y-3">
          {option.moves.map((m) => (
            <li key={m.out} className="rounded-md border border-line p-3">
              <div className="grid gap-x-4 gap-y-3 sm:grid-cols-2">
                {[["Sell", player(m.out)], ["Buy", player(m.in)]].map(([verb, value]) => {
                  const p = value as Player;
                  return (
                    <div key={verb as string}>
                      <p className="text-base leading-5">
                        <span className={verb === "Buy" ? "font-semibold text-armband" : "text-muted"}>{verb as string}</span>{" "}
                        <strong className="text-lg font-semibold">{p.name}</strong>{" "}
                        <span className="text-muted">{teams.get(p.team)?.short} {money(p.price)}</span>
                      </p>
                      <div className="mt-1.5"><Outlook player={p} data={data} teams={teams} /></div>
                    </div>
                  );
                })}
              </div>
              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                <p className="max-w-prose flex-1 text-base leading-5">{reason(player(m.out), player(m.in))}</p>
                <button type="button" className={quietButton} onClick={() => onKeep([...keep, m.out])}>Keep {player(m.out).name}</button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {popular.length > 0 && (
        <p className="mt-3 text-base leading-5 text-warn">
          {listOf(popular.map((p) => `${p.name} is owned by ${Math.round(p.owned)}% of managers`))}. If you sell and they have a big week, most people gain on you. Choose Keep if you don&apos;t want that risk.
        </p>
      )}
      {keep.length > 0 && (
        <p className="mt-3 flex flex-wrap items-center gap-2 text-base">
          Keeping {listOf(keep.map((id) => player(id).name))}.
          <button type="button" className="font-semibold underline underline-offset-4 hover:text-armband" onClick={() => onKeep([])}>Allow all sales again</button>
        </p>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button type="button" className={mainButton} onClick={onPlan}>
          {option.moves.length ? "Try this in the squad builder" : "Open my team in the squad builder"}
        </button>
      </div>

      <h3 className="mt-6 text-xl font-semibold">Your line-up</h3>
      <p className="mt-1 max-w-prose text-base leading-6">
        Captain <strong className="font-semibold">{player(lineup.captain).name}</strong> ({pts(player(lineup.captain).forecast[0])} expected, {playing === "3xc" ? "tripled" : "doubled"}), vice-captain{" "}
        <strong className="font-semibold">{player(lineup.vice).name}</strong> ({pts(player(lineup.vice).forecast[0])}). Bench{" "}
        {listOf(lineup.bench.map((id) => player(id).name))}, in that order. The pitch shows this team.
      </p>

      {playing && <p className="mt-3 max-w-prose text-base leading-6">This includes your {chipName(playing)}{playing === "bboost" ? ", so all 15 players count" : ""}.</p>}
      {chips && <Chips chips={chips} gw={gw} playing={playing} />}

      <details className="mt-5 text-base leading-5">
        <summary className="cursor-pointer font-medium">How far to trust this</summary>
        <div className="mt-2 max-w-prose space-y-2 text-muted">
          <p>Each forecast combines expected minutes, chances created, both teams&apos; strength, home advantage and injuries. It is arithmetic, not AI opinion.</p>
          <p>Tested on GW6 to GW16 this season using only what was known beforehand, its top 30 players averaged 4.6 points a gameweek. Picking the 30 in best form averaged 3.8.</p>
          <p>Any single score is still mostly luck: a typical forecast is out by about 2 points. Check late team news before the deadline.</p>
        </div>
      </details>
    </div>
  );
}

function Chips({ chips, gw, playing }: { chips: NonNullable<Props["chips"]>; gw: number; playing: string | null }) {
  const now = chips.find((c) => c.gw === gw);
  const coming = chips.filter((c) => c.start <= gw && c.gw > gw).sort((a, b) => a.gw - b.gw);
  if (!now && coming.length === 0) return null;
  return (
    <>
      <h3 className="mt-5 text-xl font-semibold">Chips</h3>
      <p className="mt-1 max-w-prose text-base leading-6">
        {now
          ? <>Play your <strong className="font-semibold">{chipName(now.name)}</strong> this week, worth about {pts(now.gain)} points. </>
          : playing ? "" : "Don't play a chip this week. "}
        {coming.length > 0 && <>Plan {listOf(coming.map((c) => `${chipName(c.name)} for GW${c.gw}`))}. </>}
        See the season plan for the reasons.
      </p>
    </>
  );
}

// Says why in numbers, leading with the biggest difference.
function reason(out: Player, into: Player): string {
  const lines: string[] = [];
  const gap = nextSix(into) - nextSix(out);
  if (gap > 0) lines.push(`${into.name} is forecast ${pts(gap)} more points over six gameweeks.`);
  else lines.push(`${into.name} is forecast ${pts(-gap)} fewer points, but frees ${money(Math.max(0, out.price - into.price))} for the rest of the team.`);
  if (out.news) lines.push(`${out.name}: ${out.news}.`);
  else if (out.start < 0.5) lines.push(`${out.name} is only ${Math.round(out.start * 100)}% likely to start.`);
  if (into.news) lines.push(`Note on ${into.name}: ${into.news}.`);
  return lines.join(" ");
}
