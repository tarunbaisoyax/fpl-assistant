"use client";

import { useEffect, useRef, useState } from "react";

type Point = { gw: number; you: number; average: number | null };

const H = 190, LEFT = 30, RIGHT = 10, TOP = 10, BOTTOM = 24;

export default function SeasonChart({ points }: { points: Point[] }) {
  // Drawn at its real width, so the labels stay readable on a phone.
  const box = useRef<HTMLElement>(null);
  const [W, setW] = useState(640);
  useEffect(() => {
    const watch = new ResizeObserver(([entry]) => {
      if (entry.contentRect.width > 0) setW(entry.contentRect.width);
    });
    watch.observe(box.current!);
    return () => watch.disconnect();
  }, []);

  const [active, setActive] = useState<number | null>(null);
  const top = Math.ceil(Math.max(20, ...points.flatMap((p) => [p.you, p.average ?? 0])) / 20) * 20;
  const step = (W - LEFT - RIGHT) / Math.max(1, points.length - 1);
  const x = (i: number) => (points.length === 1 ? (LEFT + W - RIGHT) / 2 : LEFT + i * step);
  const y = (v: number) => TOP + (1 - Math.max(0, v) / top) * (H - TOP - BOTTOM);
  const line = (get: (p: Point) => number | null) =>
    points.flatMap((p, i) => { const v = get(p); return v === null ? [] : [`${x(i).toFixed(1)},${y(v).toFixed(1)}`]; }).join(" ");
  const shown = active === null ? null : points[active];

  return (
    <figure ref={box}>
      <figcaption className="flex min-h-6 flex-wrap items-center gap-x-4 text-base">
        <span className="font-semibold">{shown ? `Gameweek ${shown.gw}` : "Points each gameweek"}</span>
        <Key color="bg-armband" label={shown ? `You ${shown.you}` : "You"} />
        <Key color="bg-muted" label={shown ? `Average ${shown.average ?? "not in yet"}` : "Average manager"} />
      </figcaption>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="mt-1 w-full"
        role="img"
        aria-label="Your points against the average manager each gameweek. The same numbers are in the table below."
        onPointerLeave={() => setActive(null)}
      >
        {[0, top / 2, top].map((v) => (
          <g key={v}>
            <line x1={LEFT} x2={W - RIGHT} y1={y(v)} y2={y(v)} className="stroke-line" strokeWidth="1" />
            <text x={LEFT - 6} y={y(v) + 4} textAnchor="end" className="fill-muted text-[13px]">{v}</text>
          </g>
        ))}
        {active !== null && <line x1={x(active)} x2={x(active)} y1={TOP} y2={H - BOTTOM} className="stroke-ink" strokeWidth="1" />}
        <polyline points={line((p) => p.average)} className="fill-none stroke-muted" strokeWidth="2" strokeLinejoin="round" />
        <polyline points={line((p) => p.you)} className="fill-none stroke-armband" strokeWidth="2.5" strokeLinejoin="round" />
        {points.map((p, i) => (
          <g key={p.gw}>
            {active === i && p.average !== null && <circle cx={x(i)} cy={y(p.average)} r="4.5" className="fill-muted stroke-panel" strokeWidth="2" />}
            <circle cx={x(i)} cy={y(p.you)} r={active === i ? 6 : 4} className="fill-armband stroke-panel" strokeWidth="2" />
            {(step >= 18 || i % 3 === 0) && (
              <text x={x(i)} y={H - 6} textAnchor="middle" className="fill-muted text-[13px]">{p.gw}</text>
            )}
            <rect x={x(i) - step / 2} y={0} width={step} height={H} fill="transparent" onPointerEnter={() => setActive(i)} onPointerDown={() => setActive(i)} />
          </g>
        ))}
      </svg>
    </figure>
  );
}

const Key = ({ color, label }: { color: string; label: string }) => (
  <span className="flex items-center gap-1.5 tabular-nums"><span aria-hidden="true" className={`h-1 w-4 rounded-full ${color}`} />{label}</span>
);
