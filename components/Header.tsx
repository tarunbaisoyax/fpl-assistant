"use client";

import Link from "next/link";
import { useLastTeam } from "@/lib/store";

export default function Header({ page, children }: { page: "home" | "team" | "builder"; children?: React.ReactNode }) {
  const team = useLastTeam();
  const tab = (active: boolean) =>
    `rounded-md px-3 py-1 text-base ${active ? "bg-raised font-semibold" : "text-muted hover:text-ink"}`;
  return (
    <header className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <Link href="/" className="rounded-sm text-xl font-semibold">FPL Assistant</Link>
      <nav aria-label="Main" className="flex gap-1">
        <Link href={team ? `/team/${team.id}` : "/"} aria-current={page === "team" ? "page" : undefined} className={tab(page === "team")}>
          My team
        </Link>
        <Link href="/builder" aria-current={page === "builder" ? "page" : undefined} className={tab(page === "builder")}>
          Squad builder
        </Link>
      </nav>
      {children}
    </header>
  );
}
