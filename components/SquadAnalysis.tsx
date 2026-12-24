"use client";

import { Failed, Working, listOf, pts, signed } from "./parts";
import { Flag } from "./Pitch";
import type { FplData, Team } from "@/lib/data";
import { money, type Player } from "@/lib/squad";
import type { Answers } from "@/lib/worker";

type Props = {
  data: FplData;
  teams: Map<number, Team>;
  players: Map<number, Player>;
  sell: Record<number, number>;
  analysis: { answer: Answers["analyse"] | null; stale: boolean; failed: boolean };
};

const AREAS = ["Goalkeeper", "Defence", "Midfield", "Attack", "Captain"];

export default function SquadAnalysis({ data, teams, players, sell, analysis }: Props) {
  if (analysis.failed) return <Failed />;
  if (!analysis.answer) return <Working>Comparing your squad with what else your money could buy…</Working>;
  const a = analysis.answer;
  const player = (id: number) => players.get(id)!;
  const yours = a.yours.reduce((x, y) => x + y, 0), best = a.best.reduce((x, y) => x + y, 0);
  const share = Math.min(100, Math.round((yours / best) * 100));
  const gaps = AREAS.map((area, i) => ({ area, gap: a.best[i] - a.yours[i] })).sort((x, y) => y.gap - x.gap);
  const scale = Math.max(...a.yours, ...a.best);
  const gw = data.next!.id;

  const risks: string[] = [];
  const clubs = new Map<number, string[]>();
  for (const { id } of a.players) clubs.set(player(id).team, [...(clubs.get(player(id).team) ?? []), player(id).name]);
  for (const [team, names] of clubs)
    if (names.length >= 3) risks.push(`${listOf(names)} all play for ${teams.get(team)?.name}, so one bad result hits three of your players.`);
  for (const { id } of a.players) {
    const p = player(id);
    if (p.news) risks.push(`${p.name}: ${p.news}.`);
    else if (p.start < 0.5) risks.push(`${p.name} has a ${Math.round(p.start * 100)}% chance of starting GW${gw}, so he is little use as cover.`);
  }

  return (
    <div>
      <h2 className="text-3xl font-semibold leading-8">{share}% of the best squad your money could buy</h2>
      <p className="mt-1 max-w-prose text-base leading-5 text-muted">
        Your starting team is forecast {pts(yours, 0)} points over six gameweeks. A squad picked from scratch for the same money is forecast {pts(best, 0)}.
        {gaps[0].gap > 2 && ` The biggest gap is ${gaps[0].area.toLowerCase()}.`}
      </p>

      <h3 className="mt-5 text-xl font-semibold">Where you&apos;re strong and weak</h3>
      <dl className="mt-2 space-y-2">
        {AREAS.map((area, i) => (
          <div key={area} className="grid grid-cols-[6rem_1fr_auto] items-center gap-x-3 text-base">
            <dt>{area}</dt>
            <dd className="col-start-2" aria-hidden="true">
              <div className="h-2.5 rounded-sm bg-armband" style={{ width: `${(a.yours[i] / scale) * 100}%` }} />
              <div className="mt-0.5 h-2.5 rounded-sm bg-muted" style={{ width: `${(a.best[i] / scale) * 100}%` }} />
            </dd>
            <dd className="w-24 text-right tabular-nums"><span className="sr-only">You </span>{pts(a.yours[i], 0)}<span className="text-muted"> of {pts(a.best[i], 0)}</span></dd>
          </div>
        ))}
      </dl>
      <p className="mt-2 flex flex-wrap gap-x-4 text-sm text-muted">
        <span className="flex items-center gap-1.5"><span aria-hidden="true" className="h-2 w-4 rounded-sm bg-armband" />You</span>
        <span className="flex items-center gap-1.5"><span aria-hidden="true" className="h-2 w-4 rounded-sm bg-muted" />Best squad for the same money</span>
      </p>
      <p className="mt-1 max-w-prose text-sm leading-4 text-muted">You can be ahead in one area because the best squad spends that money elsewhere.</p>

      {risks.length > 0 && (
        <>
          <h3 className="mt-6 text-xl font-semibold">Risks</h3>
          <ul className="mt-1 max-w-prose list-disc space-y-1 pl-5 text-base leading-5">{risks.map((r) => <li key={r}>{r}</li>)}</ul>
        </>
      )}

      <h3 className="mt-6 text-xl font-semibold">Player by player</h3>
      <p className="mt-1 text-sm leading-4 text-muted">&ldquo;Best swap&rdquo; is the top replacement you can afford today, and the points it adds to your team over six gameweeks.</p>
      <div className="mt-2 overflow-x-auto">
        <table className="w-full text-base tabular-nums">
          <thead className="text-left text-sm text-muted">
            <tr>
              <th scope="col" className="pb-1 font-medium">Player</th>
              <th scope="col" className="px-2 pb-1 text-right font-medium">Sells for</th>
              <th scope="col" className="px-2 pb-1 text-right font-medium">Starts</th>
              <th scope="col" className="px-2 pb-1 text-right font-medium">GW{gw}</th>
              <th scope="col" className="px-2 pb-1 text-right font-medium">Next 6</th>
              <th scope="col" className="pb-1 pl-3 font-medium">Best swap</th>
            </tr>
          </thead>
          <tbody>
            {[...a.players].sort((x, y) => y.six - x.six).map(({ id, next, six, swaps }) => {
              const p = player(id), swap = swaps[0];
              return (
                <tr key={id} className="border-t border-line/60">
                  <th scope="row" className="py-1.5 text-left font-normal">
                    <span className="flex items-center gap-1.5"><span className="font-semibold">{p.name}</span><span className="text-sm text-muted">{teams.get(p.team)?.short}</span>{p.status !== "a" && <Flag status={p.status} />}</span>
                  </th>
                  <td className="px-2 text-right">{money(sell[id])}</td>
                  <td className={`px-2 text-right ${p.start < 0.5 ? "text-warn" : ""}`}>{Math.round(p.start * 100)}%</td>
                  <td className="px-2 text-right">{pts(next)}</td>
                  <td className="px-2 text-right">{pts(six)}</td>
                  <td className="whitespace-nowrap py-1.5 pl-3">
                    {!swap || swap.gain < 0.5 ? <span className="text-muted">Keep</span> : <>{player(swap.in).name} <span className={swap.gain >= 2 ? "font-semibold text-armband" : "text-muted"}>{signed(swap.gain)}</span></>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
