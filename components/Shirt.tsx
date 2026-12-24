import { kitFor } from "@/lib/clubs";

const BODY = "M14 5 L19 3 Q24 8 29 3 L34 5 L34 41 Q24 44 14 41 Z";

export default function Shirt({ club, className }: { club: string; className?: string }) {
  const kit = kitFor(club);
  return (
    <svg viewBox="0 0 48 46" className={className} aria-hidden="true">
      <g stroke="#0f1a24" strokeOpacity=".45" strokeWidth="1" strokeLinejoin="round">
        <path d="M14 5 L3 13 L8 22 L14 18 Z" fill={kit.sleeve} />
        <path d="M34 5 L45 13 L40 22 L34 18 Z" fill={kit.sleeve} />
        <path d={BODY} fill={kit.body} />
      </g>
      {kit.stripe && (
        <path d="M17.5 5 h3 v37 h-3 Z M27.5 5 h3 v37 h-3 Z" fill={kit.stripe} />
      )}
    </svg>
  );
}
