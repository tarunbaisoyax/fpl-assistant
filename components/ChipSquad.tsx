"use client";

import { Failed, Working, listOf, mainButton, pts, quietButton } from "./parts";
import type { FplData } from "@/lib/data";
import type { Player } from "@/lib/squad";
import { chipName } from "@/lib/team";
import type { Answers } from "@/lib/worker";

type Props = {
  data: FplData;
  players: Map<number, Player>;
  chip: "freehit" | "wildcard";
  result: { answer: Answers["chip"] | null; stale: boolean; failed: boolean };
  after: Answers["season"] | null; // the plan for the weeks that follow
  free: number;
  last: number;
  lineup: { captain: number; vice: number; bench: number[] } | null;
  showing: "mine" | "best"; // which squad is on the pitch
  onShow: (which: "mine" | "best") => void;
  onOpen: () => void; // open the suggested squad in the builder
};

// The main advice when every transfer is free this week.
export default function ChipSquad({ data, players, chip, result, after, free, last, lineup, showing, onShow, onOpen }: Props) {
  if (result.failed) return <Failed />;
  if (!result.answer || result.stale || !lineup) return <Working>Building the best {chipName(chip)} team your money can buy. This takes a few seconds…</Working>;
  const { points, before, gain, mine } = result.answer;
  const gw = data.next!.id;
  const name = (id: number) => players.get(id)?.name ?? "Unknown player";
  const freeHit = chip === "freehit";
  const following = after?.weeks[1];
  const close = mine !== null && points - mine.points < 1.5;

  return (
    <div>
      <h2 className="text-3xl font-semibold leading-8">
        {mine ? `Your ${chipName(chip)} team: ${pts(mine.points)} points` : `Best ${chipName(chip)} team: ${pts(points)} points`}
      </h2>
      <p className="mt-1 max-w-prose text-base leading-5 text-muted">
        {mine
          ? close
            ? `That's as good as it gets: the best team your money can buy is forecast ${pts(points)} in GW${gw}.`
            : `The best team your money can buy is forecast ${pts(points)} in GW${gw}. Your GW${last} team would get ${pts(before)}.`
          : freeHit
            ? `Your GW${last} team is forecast ${pts(before)} in GW${gw}, so the chip is worth about ${pts(gain)} points this week.`
            : `Forecast for GW${gw}. Over six gameweeks this squad is worth about ${pts(gain)} more points than your GW${last} team, before any other transfers.`}
      </p>

      {mine && !close && mine.fixes.length > 0 && (
        <>
          <h3 className="mt-5 text-xl font-semibold">Changes that help most</h3>
          <ul className="mt-1">
            {mine.fixes.map((m) => (
              <li key={m.out} className="flex items-baseline justify-between gap-3 border-t border-line/60 py-2 text-base">
                <span><span className="text-muted">{name(m.out)} out, </span><strong className="font-semibold">{name(m.in)}</strong> in</span>
                {freeHit && <span className="tabular-nums">{pts(players.get(m.out)?.forecast[0] ?? 0)} to {pts(players.get(m.in)?.forecast[0] ?? 0)} pts</span>}
              </li>
            ))}
          </ul>
          <p className="mt-1 text-sm leading-4 text-muted">Together they take you to {pts(mine.fixed)} in GW{gw}. Every change is free with this chip.</p>
        </>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button type="button" className={mine ? quietButton : mainButton} onClick={onOpen}>Open the best team in the squad builder</button>
        {mine && (
          <button type="button" className={quietButton} onClick={() => onShow(showing === "mine" ? "best" : "mine")}>
            Show {showing === "mine" ? "the best team" : "my team"} on the pitch
          </button>
        )}
      </div>

      <h3 className="mt-6 text-xl font-semibold">Line-up for {showing === "mine" ? "your team" : "the best team"}</h3>
      <p className="mt-1 max-w-prose text-base leading-6">
        Captain <strong className="font-semibold">{name(lineup.captain)}</strong> ({pts(players.get(lineup.captain)?.forecast[0] ?? 0)} expected, doubled), vice-captain{" "}
        <strong className="font-semibold">{name(lineup.vice)}</strong>. Bench {listOf(lineup.bench.map(name))}.
        {freeHit && showing === "best" && " The bench is deliberately cheap: with one gameweek to play, the money belongs in the starting team."}
      </p>

      {freeHit && (
        <>
          <h3 className="mt-6 text-xl font-semibold">After the Free Hit</h3>
          <p className="mt-1 max-w-prose text-base leading-6">
            Your GW{last} team comes back for GW{gw + 1}, still with {free} free {free === 1 ? "transfer" : "transfers"}.{" "}
            {!following ? "Working out what to do then…"
              : following.moves.length === 0 ? "Nothing needs changing then."
                : <>Best moves then: {listOf(following.moves.map((m) => `${name(m.out)} to ${name(m.in)}`))}. <strong className="font-semibold">Wait until the GW{gw} deadline has passed</strong>, because transfers made before it belong to the Free Hit team and disappear.</>}
          </p>
        </>
      )}
    </div>
  );
}
