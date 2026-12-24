"use client";

import { quietButton } from "./parts";
import type { ThisWeek as Week } from "@/lib/store";
import { chipName } from "@/lib/team";

type Props = {
  gw: number;
  last: number; // the gameweek FPL last showed us
  available: string[]; // chips that could be played
  week: Week;
  onChip: (chip: string | null) => void;
  onEdit: () => void;
  onReset: () => void;
};

// FPL hides this week's chip and transfers until the deadline, so ask.
export default function ThisWeek({ gw, last, available, week, onChip, onEdit, onReset }: Props) {
  const unlimited = week.chip === "freehit" || week.chip === "wildcard";
  return (
    <section aria-label={`Your plans for gameweek ${gw}`} className="mb-5 rounded-md bg-raised/60 p-3 text-base leading-5">
      {available.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <span id="chip-question" className="font-semibold">Playing a chip in GW{gw}?</span>
          <div role="group" aria-labelledby="chip-question" className="flex flex-wrap rounded-md border border-line bg-panel">
            {[null, ...available].map((chip) => (
              <button
                key={chip ?? "none"}
                type="button"
                aria-pressed={week.chip === chip}
                onClick={() => onChip(chip)}
                className={`h-8 px-3 first:rounded-l-[5px] last:rounded-r-[5px] ${week.chip === chip ? "bg-ink font-semibold text-page" : "hover:bg-raised"}`}
              >
                {chip === null ? "No" : chipName(chip)}
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2">
        {week.team ? (
          <>
            <span>
              {unlimited ? `Using the ${chipName(week.chip!)} team you entered.` : `Using the team you entered, with ${week.team.made} ${week.team.made === 1 ? "transfer" : "transfers"} made.`}
            </span>
            <button type="button" className={quietButton} onClick={onEdit}>Edit it</button>
            <button type="button" className={quietButton} onClick={onReset}>{unlimited ? "Clear it" : `Go back to my GW${last} team`}</button>
          </>
        ) : (
          <>
            <span>{unlimited ? `Already picked your ${chipName(week.chip!)} team?` : `Already made transfers for GW${gw}?`}</span>
            <button type="button" className={quietButton} onClick={onEdit}>{unlimited ? "Enter my team" : "Update my team"}</button>
          </>
        )}
      </div>
      <p className="mt-2 text-sm leading-4 text-muted">FPL keeps chips and transfers private until the deadline, so this site can&apos;t see them unless you say. Your answers stay in this browser.</p>
    </section>
  );
}
