import Shirt from "./Shirt";
import type { Match, Team } from "@/lib/data";
import type { Lineup, Player, Players, Rules, Slot, SlotRef } from "@/lib/squad";

type Props = {
  squad: Lineup;
  players: Players;
  rules: Rules;
  teams: Map<number, Team>;
  detail: (player: Player) => string; // the line under each name
  highlight?: Set<number>; // players to mark as new
  selected?: SlotRef | null;
  // While substituting: which slots the selected player can swap with.
  canTake?: ((ref: SlotRef) => boolean) | null;
  onSlot?: (ref: SlotRef) => void;
};

export default function Pitch(props: Props) {
  const { squad, rules } = props;
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg">
      <div className="grass relative flex flex-[4] flex-col">
        <Markings />
        {rules.positions.map((p) => (
          <div key={p.id} className="relative flex min-h-[5.25rem] short:min-h-20 flex-1 items-center justify-evenly px-1">
            {squad.xi.map((slot, i) =>
              slot.pos === p.id ? (
                <SlotButton key={i} {...props} slot={slot} at={{ area: "xi", i }} />
              ) : null,
            )}
          </div>
        ))}
      </div>
      <div className="flex min-h-[5.5rem] short:min-h-20 flex-1 items-center justify-evenly bg-raised px-1" aria-label="Bench" role="group">
        {squad.bench.map((slot, i) => (
          <SlotButton key={i} {...props} slot={slot} at={{ area: "bench", i }} />
        ))}
      </div>
    </div>
  );
}

function SlotButton({
  slot, at, squad, players, rules, teams, detail, highlight, selected = null, canTake = null, onSlot,
}: Props & { slot: Slot; at: SlotRef }) {
  const position = rules.positions.find((p) => p.id === slot.pos)!;
  const player = slot.id === null ? undefined : players.get(slot.id);
  const isSelected = selected?.area === at.area && selected.i === at.i;
  const target = canTake?.(at) ?? false;
  const disabled = canTake !== null && !target && !isSelected;
  const club = player ? (teams.get(player.team)?.short ?? "") : "";
  const armband = player && (squad.captain === player.id ? "C" : squad.vice === player.id ? "V" : null);

  const ring = isSelected
    ? "ring-2 ring-armband"
    : target
      ? "ring-2 ring-white"
      : "hover:bg-black/15";

  const label = player
    ? `${highlight?.has(player.id) ? "New: " : ""}${player.name}, ${position.name}, ${club}${armband === "C" ? ", captain" : armband === "V" ? ", vice-captain" : ""}, ${detail(player)}${player.news ? `, ${player.news}` : ""}`
    : `Empty ${position.name.toLowerCase()} spot${at.area === "bench" ? " on the bench" : ""}`;
  const isNew = player !== undefined && (highlight?.has(player.id) ?? false);
  const box = "flex w-[19%] max-w-28 flex-col items-center rounded-md px-0.5 py-0.5 tall:max-w-36";
  const content = player ? (
    <>
      <span className="relative">
        <Shirt club={club} className="h-9 w-auto sm:h-10 short:h-[2.125rem] tall:h-16" />
        {armband && (
          <span className="absolute -left-3 top-0 grid size-5 place-items-center rounded-full bg-armband text-xs font-semibold text-page">
            {armband}
          </span>
        )}
        {player.status !== "a" && <Flag status={player.status} className="absolute -right-3 top-0" />}
      </span>
      <span className={`mt-0.5 w-full truncate rounded-t-sm px-1 text-center text-xs font-semibold leading-5 text-page sm:text-sm tall:text-base ${isNew ? "bg-armband" : "bg-ink"}`}>
        {player.name}
      </span>
      <span className="w-full truncate rounded-b-sm bg-page px-1 text-center text-xs leading-[1.125rem] text-ink tall:text-sm">
        {detail(player)}
      </span>
    </>
  ) : (
    <>
      <span className="grid size-10 place-items-center rounded-full border-2 border-dashed border-chalk text-xl leading-none text-chalk">
        +
      </span>
      <span className="mt-1 text-sm font-medium text-chalk">{position.short}</span>
    </>
  );

  if (!onSlot) return <div role="img" aria-label={label} className={box}>{content}</div>;
  return (
    <button
      type="button"
      onClick={() => onSlot(at)}
      disabled={disabled}
      aria-pressed={isSelected}
      aria-label={label}
      className={`${box} disabled:opacity-35 ${ring}`}
    >
      {content}
    </button>
  );
}

export const fixtureText = (matches: Match[] | undefined, teams: Map<number, Team>) =>
  matches?.map((m) => `${teams.get(m.opponent)?.short} (${m.home ? "H" : "A"})`).join(", ") || "No game";

// Doubtful is amber; injured, suspended and unavailable are red.
export function Flag({ status, className = "" }: { status: string; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-grid size-[1.125rem] shrink-0 place-items-center rounded-full text-xs font-semibold text-page ${status === "d" ? "bg-warn" : "bg-bad"} ${className}`}
    >
      !
    </span>
  );
}

export function Markings() {
  return (
    <svg
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      aria-hidden="true"
      className="absolute inset-0 size-full fill-none stroke-chalk/35"
    >
      <g strokeWidth="1.5">
        <path vectorEffect="non-scaling-stroke" d="M3 100 V2 H97 V100" />
        <path vectorEffect="non-scaling-stroke" d="M25 2 V19 H75 V2" />
        <path vectorEffect="non-scaling-stroke" d="M38 2 V8 H62 V2" />
        <path vectorEffect="non-scaling-stroke" d="M40 19 Q50 26 60 19" />
        <path vectorEffect="non-scaling-stroke" d="M35 100 Q50 78 65 100" />
      </g>
    </svg>
  );
}
