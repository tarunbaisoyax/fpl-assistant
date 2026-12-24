"use client";

import { Outlook, mainButton, pts, quietButton, signed } from "./parts";
import { useAdvice } from "./useAdvice";
import type { State } from "@/lib/advice";
import type { FplData, Team } from "@/lib/data";
import { money, nextSix, type Player } from "@/lib/squad";

type Props = {
  player: Player;
  data: FplData;
  teams: Map<number, Team>;
  players: Map<number, Player>;
  state: State | null; // null until the squad has 15 players
  owned: boolean;
  onSwap: (out: number, into: number) => void;
  onClose: () => void;
};

// Everything about one player, and whether they suit this squad.
export default function PlayerCard({ player: p, data, teams, players, state, owned, onSwap, onClose }: Props) {
  const position = data.rules.positions.find((x) => x.id === p.pos)!.name;
  return (
    <section aria-label={`About ${p.name}`} className="border-b border-line p-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-2xl font-semibold leading-7">{p.name}</h2>
          <p className="text-base leading-5 text-muted">{position}, {teams.get(p.team)?.name}, {money(p.price)}, owned by {p.owned.toFixed(1)}%</p>
          {p.news && <p className="text-base leading-5 text-warn">{p.news}</p>}
        </div>
        <button type="button" onClick={onClose} className={quietButton}>Close</button>
      </div>
      <div className="mt-2 flex flex-wrap items-end gap-x-5 gap-y-2">
        <Outlook player={p} data={data} teams={teams} />
        <p className="min-w-52 flex-1 text-base leading-5">
          {Math.round(p.start * 100)}% likely to start{data.next && ` GW${data.next.id}`}. Expected: {pts(p.goals, 2)} goals, {pts(p.assists, 2)} assists{p.pos < 4 && `, ${Math.round(p.cleanSheet * 100)}% chance of a clean sheet`}. {pts(nextSix(p))} points over six gameweeks.
        </p>
      </div>
      <div className="mt-2.5 border-t border-line/60 pt-2.5" aria-live="polite">
        {state === null
          ? <p className="text-base text-muted">Pick all 15 players and this will tell you whether {p.name} improves your squad.</p>
          : owned
            ? <Owned p={p} data={data} players={players} state={state} onSwap={onSwap} />
            : <Fit p={p} data={data} teams={teams} players={players} state={state} onSwap={onSwap} />}
      </div>
    </section>
  );
}

type PartProps = Pick<Props, "data" | "players" | "onSwap"> & { p: Player; state: State };

function Fit({ p, data, teams, players, state, onSwap }: PartProps & { teams: Map<number, Team> }) {
  const { answer, stale, failed } = useAdvice<"fit">(data, { kind: "fit", state, player: p.id });
  if (failed) return <p className="text-base">Couldn&apos;t check this player. Close this and try again.</p>;
  if (!answer || stale) return <p className="text-base text-muted">Checking how he fits your squad…</p>;
  const name = (id: number) => players.get(id)?.name ?? "Unknown player";
  const { best, ifMoney } = answer;

  if (!best && !ifMoney)
    return <Verdict title="Doesn't fit: club limit">You already have {data.rules.clubLimit} players from {teams.get(p.team)?.name}. Sell one of them first.</Verdict>;

  // A better swap exists, but there isn't the money for it.
  const wish = ifMoney && ifMoney.short > 0 && ifMoney.gain > Math.max(1, best?.gain ?? -99) + 1 ? ifMoney : null;
  if (!best)
    return (
      <Verdict title="Doesn't fit: too expensive">
        You are {money(ifMoney!.short)} short, even selling {name(ifMoney!.out)}. {ifMoney!.gain > 1
          ? `He would add ${pts(ifMoney!.gain)} points over six gameweeks, so consider downgrading someone else to pay for him.`
          : "He wouldn't add much anyway."}
      </Verdict>
    );

  const title =
    best.gain >= 4 ? "Strong fit" : best.gain >= 1.5 ? "Good fit" : best.gain > -0.5 ? "No real difference" : "Not an upgrade";
  return (
    <Verdict
      title={title}
      action={<button type="button" className={best.gain >= 1.5 ? mainButton : quietButton} onClick={() => onSwap(best.out, p.id)}>Swap for {name(best.out)}</button>}
    >
      {best.gain > -0.5
        ? `Best swapped for ${name(best.out)}: ${signed(best.gain)} points over six gameweeks, ${signed(best.next)} next gameweek. `
        : `Even the best swap, for ${name(best.out)}, loses ${pts(-best.gain)} points over six gameweeks. `}
      {best.starts >= 5 ? "He would start for you nearly every week." : best.starts > 0 ? `He would start for you in ${best.starts} of the six.` : "He would sit on your bench."}
      {wish && ` For ${money(wish.short)} more you could swap him for ${name(wish.out)} instead, worth ${signed(wish.gain)}.`}
    </Verdict>
  );
}

function Owned({ p, data, players, state, onSwap }: PartProps) {
  const { answer, stale, failed } = useAdvice<"analyse">(data, { kind: "analyse", state });
  if (failed) return <p className="text-base">Couldn&apos;t check this player. Close this and try again.</p>;
  if (!answer || stale) return <p className="text-base text-muted">Looking for better options…</p>;
  const swaps = answer.players.find((x) => x.id === p.id)?.swaps.filter((s) => s.gain >= 0.5) ?? [];
  if (swaps.length === 0) return <Verdict title="Keep him">Nobody you can afford is forecast to do better for your team.</Verdict>;
  return (
    <Verdict title={swaps[0].gain >= 2 ? "Worth replacing" : "Fine to keep"}>
      Best replacements you can afford, by points added over six gameweeks:
      <span className="mt-1.5 flex flex-wrap gap-2">
        {swaps.map((s) => (
          <button key={s.in} type="button" className={quietButton} onClick={() => onSwap(p.id, s.in)}>
            {players.get(s.in)?.name} {signed(s.gain)}
          </button>
        ))}
      </span>
    </Verdict>
  );
}

const Verdict = ({ title, action, children }: { title: string; action?: React.ReactNode; children: React.ReactNode }) => (
  <div className="flex flex-wrap items-center gap-3">
    <div className="min-w-60 flex-1 text-base leading-5"><p className="text-lg font-semibold leading-6">{title}</p>{children}</div>
    {action}
  </div>
);
