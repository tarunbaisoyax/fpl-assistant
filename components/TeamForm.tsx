"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useLastTeam } from "@/lib/store";
import { parseTeamId } from "@/lib/team";

export default function TeamForm({ showLast = true }: { showLast?: boolean }) {
  const router = useRouter();
  const last = useLastTeam();
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [loading, startLoading] = useTransition();

  return (
    <div className="mt-6">
      {showLast && last && (
        <Link href={`/team/${last.id}`} className="mb-5 block rounded-md bg-armband px-4 py-3 text-lg font-semibold text-page hover:bg-white">
          Continue with {last.name}
        </Link>
      )}
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          const id = parseTeamId(text);
          if (id === null) {
            setError(text.trim() ? "That isn't a team ID. It's a number, such as 1234567, and pasting the page address works too." : "Enter your team ID first.");
            return;
          }
          startLoading(() => router.push(`/team/${id}`));
        }}
      >
        <label htmlFor="team-id" className="text-base font-medium">
          {showLast && last ? "Or open another team by ID" : "Your FPL team ID"}
        </label>
        <div className="mt-1.5 flex gap-2">
          <input
            id="team-id"
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setError("");
            }}
            autoComplete="off"
            placeholder="For example, 1234567"
            aria-invalid={error !== ""}
            aria-describedby="team-id-help"
            className="h-12 min-w-0 flex-1 rounded-md border border-line bg-panel px-3 text-lg placeholder:text-muted"
          />
          <button type="submit" disabled={loading} className="h-12 shrink-0 rounded-md bg-ink px-5 text-lg font-semibold text-page hover:bg-white disabled:opacity-60">
            {loading ? "Opening…" : "Show team"}
          </button>
        </div>
        <p id="team-id-help" role={error ? "alert" : undefined} className={`mt-2 text-base leading-5 ${error ? "text-bad" : "text-muted"}`}>
          {error || "On the FPL website, open Points. Your ID is the number after /entry/ in the address. You never need your password here."}
        </p>
      </form>
      <Link href="/builder" className="mt-5 inline-block text-base font-medium underline underline-offset-4 hover:text-armband">
        Or build a squad from scratch
      </Link>
    </div>
  );
}
