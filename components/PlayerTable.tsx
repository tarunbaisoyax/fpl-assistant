"use client";

import { memo, useMemo, useState } from "react";
import { Flag } from "./Pitch";
import type { Match, Team } from "@/lib/data";
import { nextSix, type Player, type Position } from "@/lib/squad";

type SortKey = "price" | "next" | "six" | "form" | "points" | "owned";
const value = (p: Player, key: SortKey) => (key === "next" ? (p.forecast[0] ?? 0) : key === "six" ? nextSix(p) : p[key]);
const COLUMNS: { key: SortKey; label: string; hide?: string; hint?: string }[] = [
  { key: "price", label: "Price" },
  { key: "next", label: "Next", hint: "Expected points next gameweek" },
  { key: "six", label: "Next 6", hint: "Expected points over the next six gameweeks" },
  { key: "form", label: "Form", hide: "hidden sm:table-cell lg:hidden xl:table-cell" },
  { key: "points", label: "Points", hide: "hidden min-[1536px]:table-cell" },
  { key: "owned", label: "Owned", hide: "hidden min-[1536px]:table-cell" },
];
const PAGE = 60;

// Lets a search for "Odegaard" find "Ødegaard".
const plain = (s: string) =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/ø/g, "o").replace(/ł/g, "l").replace(/đ/g, "d").replace(/ß/g, "ss").replace(/æ/g, "ae").replace(/ı/g, "i");

type Props = {
  players: Player[];
  positions: Position[];
  teams: Team[];
  teamById: Map<number, Team>;
  upcoming: Record<number, Match[][]>;
  nextGw: number | null;
  position: number | null;
  onPosition: (pos: number | null) => void;
  picked: Set<number>;
  replacing: Player | null;
  blocked: (p: Player) => string | null;
  onAdd: (p: Player) => void;
  onRemove: (p: Player) => void;
  oneWeek: boolean; // Free Hit: only the next gameweek matters
  open: number | null; // the player whose details are showing
  onOpen: (p: Player) => void;
  children?: React.ReactNode; // their details
};

export default function PlayerTable({
  players, positions, teams, teamById, upcoming, nextGw, position, onPosition,
  picked, replacing, blocked, onAdd, onRemove, oneWeek, open, onOpen, children,
}: Props) {
  const [query, setQuery] = useState("");
  const [team, setTeam] = useState(0);
  const [maxPrice, setMaxPrice] = useState(0);
  const [onlyAllowed, setOnlyAllowed] = useState(false);
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: oneWeek ? "next" : "six", desc: true });
  const [limit, setLimit] = useState(PAGE);

  const searchable = useMemo(
    () => players.filter((p) => p.selectable).map((p) => ({ p, text: plain(`${p.name} ${p.fullName}`) })),
    [players],
  );
  const prices = useMemo(() => {
    const top = Math.max(...players.map((p) => p.price));
    const out: number[] = [];
    for (let v = 40; v < top; v += 5) out.push(v);
    return out;
  }, [players]);

  const words = plain(query).split(/\s+/).filter(Boolean);
  const rows = searchable
    .filter(
      ({ p, text }) =>
        (position === null || p.pos === position) &&
        (team === 0 || p.team === team) &&
        (maxPrice === 0 || p.price <= maxPrice) &&
        words.every((w) => text.includes(w)) &&
        (!onlyAllowed || picked.has(p.id) || blocked(p) === null),
    )
    .map(({ p }) => p)
    .sort((a, b) => (sort.desc ? value(b, sort.key) - value(a, sort.key) : value(a, sort.key) - value(b, sort.key)) || b.points - a.points);

  const filtered = query || team || maxPrice || onlyAllowed || position !== null;
  const clear = () => {
    setQuery("");
    setTeam(0);
    setMaxPrice(0);
    setOnlyAllowed(false);
    onPosition(null);
  };

  const field = "h-9 rounded-md border border-line bg-page px-2 text-base text-ink";

  return (
    <section aria-label="Players" className="flex min-h-0 flex-col rounded-lg bg-panel">
      {children}
      <div className="flex flex-wrap items-center gap-2 p-3">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search players"
          aria-label="Search players"
          className={`${field} w-full placeholder:text-muted sm:w-40 sm:flex-1`}
        />
        <select value={team} onChange={(e) => setTeam(Number(e.target.value))} aria-label="Club" className={field}>
          <option value={0}>All clubs</option>
          {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
        <select value={maxPrice} onChange={(e) => setMaxPrice(Number(e.target.value))} aria-label="Maximum price" className={field}>
          <option value={0}>Any price</option>
          {prices.map((v) => <option key={v} value={v}>Up to £{(v / 10).toFixed(1)}m</option>)}
        </select>
        <div role="group" aria-label="Position" className="flex rounded-md border border-line">
          {[{ id: null, short: "All" }, ...positions].map((p) => (
            <button
              key={p.short}
              type="button"
              aria-pressed={position === p.id}
              onClick={() => onPosition(p.id)}
              className={`h-9 px-2.5 text-base first:rounded-l-[5px] last:rounded-r-[5px] ${position === p.id ? "bg-ink font-semibold text-page" : "text-ink hover:bg-raised"}`}
            >
              {p.short}
            </button>
          ))}
        </div>
        <label className="flex h-9 items-center gap-1.5 text-base">
          <input type="checkbox" checked={onlyAllowed} onChange={(e) => setOnlyAllowed(e.target.checked)} className="size-4 accent-armband" />
          Only players I can add
        </label>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto lg:min-h-40">
        <table className="w-full border-collapse text-base tabular-nums">
          <thead className="sticky top-0 z-10 bg-raised text-left text-sm">
            <tr>
              <th scope="col" className="py-1.5 pl-3 font-medium">Player</th>
              {COLUMNS.map((c) => (
                <th
                  key={c.key}
                  scope="col"
                  aria-sort={sort.key === c.key ? (sort.desc ? "descending" : "ascending") : undefined}
                  className={`text-right font-medium ${c.hide ?? ""}`}
                >
                  <button
                    type="button"
                    title={c.hint}
                    onClick={() => setSort({ key: c.key, desc: sort.key === c.key ? !sort.desc : true })}
                    className={`w-full whitespace-nowrap px-2 py-1.5 text-right hover:text-armband ${sort.key === c.key ? "font-semibold text-armband" : ""}`}
                  >
                    {c.label}
                    {sort.key === c.key && <span aria-hidden="true">{sort.desc ? " ↓" : " ↑"}</span>}
                  </button>
                </th>
              ))}
              <th scope="col" className="hidden px-2 font-medium md:table-cell md:whitespace-nowrap lg:whitespace-normal xl:whitespace-nowrap">
                {nextGw === null ? "Next games" : `From GW${nextGw} (CAPITALS = home)`}
              </th>
              <th scope="col" className="w-24 pr-3"><span className="sr-only">Add or remove</span></th>
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, limit).map((p) => {
              const inSquad = picked.has(p.id);
              return (
                <Row
                  key={p.id}
                  player={p}
                  club={teamById.get(p.team)?.short ?? ""}
                  games={upcoming[p.team]?.slice(0, 3)}
                  onOpen={onOpen}
                  open={open === p.id}
                  teamById={teamById}
                  inSquad={inSquad}
                  reason={inSquad ? null : blocked(p)}
                  verb={replacing && replacing.pos === p.pos ? "Swap in" : "Add"}
                  onAdd={onAdd}
                  onRemove={onRemove}
                />
              );
            })}
          </tbody>
        </table>
        {rows.length === 0 && (
          <div className="p-6 text-base">
            <p>No players match these filters.</p>
            {filtered && (
              <button type="button" onClick={clear} className="mt-2 font-semibold text-armband underline underline-offset-4">
                Clear filters
              </button>
            )}
          </div>
        )}
        {rows.length > limit && (
          <button type="button" onClick={() => setLimit(limit + PAGE)} className="w-full py-3 text-base font-medium hover:bg-raised">
            Show more ({rows.length - limit} left)
          </button>
        )}
      </div>
    </section>
  );
}

type RowProps = {
  player: Player; club: string; games: Match[][] | undefined; teamById: Map<number, Team>;
  inSquad: boolean; reason: string | null; verb: string; open: boolean; onOpen: (p: Player) => void;
  onAdd: (p: Player) => void; onRemove: (p: Player) => void;
};

const Row = memo(function Row({ player: p, club, games, teamById, inSquad, reason, verb, open, onOpen, onAdd, onRemove }: RowProps) {
  return (
    <tr className={`border-b border-line/50 ${inSquad ? "bg-raised/60" : ""}`}>
      <th scope="row" className="py-1.5 pl-3 text-left font-normal">
        <span className="flex items-center gap-1.5">
          <button type="button" aria-expanded={open} onClick={() => onOpen(p)} className="rounded-sm text-left font-semibold underline decoration-line decoration-2 underline-offset-4 hover:decoration-armband">{p.name}</button>
          <span className="text-sm text-muted">{club}</span>
          {p.status !== "a" && <Flag status={p.status} />}
        </span>
        {p.news && <span className="block text-sm leading-4 text-muted">{p.news}</span>}
      </th>
      <td className="px-2 text-right">{(p.price / 10).toFixed(1)}</td>
      <td className="px-2 text-right">{(p.forecast[0] ?? 0).toFixed(1)}</td>
      <td className="px-2 text-right font-semibold">{nextSix(p).toFixed(1)}</td>
      <td className="hidden px-2 text-right sm:table-cell lg:hidden xl:table-cell">{p.form.toFixed(1)}</td>
      <td className="hidden px-2 text-right min-[1536px]:table-cell">{p.points}</td>
      <td className="hidden px-2 text-right min-[1536px]:table-cell">{p.owned.toFixed(1)}%</td>
      <td className="hidden px-2 md:table-cell">
        <span className="flex gap-1">
          {games?.map((gw, n) => (
            <span key={n} className="flex min-w-10 flex-col gap-0.5">
              {gw.length === 0 && <span className="text-center text-sm text-muted">None</span>}
              {gw.map((m, k) => (
                <span
                  key={k}
                  title={`${m.home ? "Home" : "Away"} to ${teamById.get(m.opponent)?.name}, difficulty ${m.difficulty} of 5`}
                  className={`rounded-sm px-1 text-center text-sm leading-5 ${difficulty(m.difficulty)}`}
                >
                  {/* Same convention as FPL: capitals at home, lower case away */}
                  {m.home ? teamById.get(m.opponent)?.short : teamById.get(m.opponent)?.short.toLowerCase()}
                </span>
              ))}
            </span>
          ))}
        </span>
      </td>
      <td className="py-1 pr-3 text-right">
        {inSquad ? (
          <button type="button" onClick={() => onRemove(p)} aria-label={`Remove ${p.name}`} className="h-8 whitespace-nowrap rounded-md border border-line px-2.5 hover:bg-raised">
            Remove
          </button>
        ) : reason ? (
          <span className="block text-sm leading-4 text-muted">{reason}</span>
        ) : (
          <button type="button" onClick={() => onAdd(p)} aria-label={`${verb} ${p.name}`} className="h-8 whitespace-nowrap rounded-md bg-ink px-3 font-semibold text-page hover:bg-white">
            {verb}
          </button>
        )}
      </td>
    </tr>
  );
});

const difficulty = (d: number) =>
  d <= 2 ? "bg-[#8fdcae] text-page" : d === 3 ? "bg-[#c9d3dd] text-page" : d === 4 ? "bg-[#f2a08f] text-page" : "bg-[#a92d3c] text-white";
