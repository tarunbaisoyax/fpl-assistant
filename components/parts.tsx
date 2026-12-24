// Small pieces shared by the advice screens.
import type { FplData, Match, Team } from "@/lib/data";
import type { Player } from "@/lib/squad";

export const pts = (n: number, places = 1) => n.toFixed(places);
export const signed = (n: number) => (Math.abs(n) < 0.05 ? "0.0" : `${n > 0 ? "+" : "−"}${Math.abs(n).toFixed(1)}`);
export const listOf = (items: string[]) =>
  items.length < 2 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;

export const quietButton = "h-8 whitespace-nowrap rounded-md border border-line px-2.5 text-base hover:bg-raised disabled:opacity-50";
export const mainButton = "h-9 whitespace-nowrap rounded-md bg-armband px-4 text-base font-semibold text-page hover:bg-white disabled:opacity-60";

export function opponents(matches: Match[] | undefined, teams: Map<number, Team>) {
  if (!matches?.length) return "No game";
  return matches.map((m) => (m.home ? teams.get(m.opponent)?.short : teams.get(m.opponent)?.short.toLowerCase())).join(" ");
}

// A player's next six gameweeks as bars: height is expected points.
export function Outlook({ player, data, teams }: { player: Player; data: FplData; teams: Map<number, Team> }) {
  const next = data.next?.id ?? 0;
  return (
    <ol className="flex gap-1" aria-label="Expected points, next six gameweeks">
      {player.forecast.slice(0, 6).map((v, n) => (
        <li key={n} className="flex w-11 flex-col items-center text-sm leading-4">
          <span className="tabular-nums">{pts(v)}</span>
          <span aria-hidden="true" className="mt-0.5 flex h-9 w-full items-end rounded-sm bg-page">
            <span className="w-full rounded-sm bg-armband" style={{ height: `${Math.min(100, (v / 8) * 100)}%` }} />
          </span>
          <span className="mt-0.5 text-muted"><span className="sr-only">Gameweek {next + n}, </span>{opponents(data.upcoming[player.team]?.[n], teams)}</span>
        </li>
      ))}
    </ol>
  );
}

export function Working({ children }: { children: React.ReactNode }) {
  return <p role="status" className="py-6 text-lg text-muted">{children}</p>;
}
export const Failed = () => (
  <p role="alert" className="py-6 text-lg">The planner couldn&apos;t work this out. Reload the page to try again.</p>
);
