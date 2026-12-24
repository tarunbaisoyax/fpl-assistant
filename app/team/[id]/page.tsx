import type { Metadata } from "next";
import { Suspense } from "react";
import Header from "@/components/Header";
import TeamForm from "@/components/TeamForm";
import TeamView from "@/components/TeamView";
import { getFplData } from "@/lib/data";
import { getTeam } from "@/lib/entry";
import { parseTeamId } from "@/lib/team";

export const metadata: Metadata = { title: "My team" };

export default function TeamPage({ params }: PageProps<"/team/[id]">) {
  return (
    <div className="mx-auto flex min-h-dvh max-w-[1800px] flex-col gap-3 p-3 lg:h-dvh lg:min-h-[40rem] xl:min-h-[37.5rem]">
      <Header page="team" />
      <Suspense fallback={<Loading />}>
        <Team params={params} />
      </Suspense>
    </div>
  );
}

const PROBLEMS = {
  "not-found": ["No team has that ID", "Check the number in the address of your Points page on the FPL website."],
  "not-started": ["This team hasn't played a gameweek yet", "FPL only shows a squad after its first deadline. Come back then, or plan one in the squad builder."],
  updating: ["FPL is updating", "This happens around each deadline and usually takes under an hour. Your team will load once it's done."],
  unreachable: ["FPL didn't respond", "Your ID may be fine. Wait a minute, then reload this page."],
} as const;

async function Team({ params }: { params: Promise<{ id: string }> }) {
  const id = parseTeamId((await params).id);
  const data = await getFplData();
  const result = id === null ? ({ ok: false, reason: "not-found" } as const) : await getTeam(id, data);
  if (result.ok) return <TeamView data={data} team={result.team} />;

  const [title, help] = PROBLEMS[result.reason];
  return (
    <main className="max-w-xl rounded-lg bg-panel p-6">
      <h1 className="text-3xl font-semibold">{title}</h1>
      <p className="mt-2 text-lg leading-6 text-muted">{help}</p>
      <TeamForm showLast={false} />
    </main>
  );
}

function Loading() {
  return (
    <main className="grid flex-1 gap-3 lg:grid-cols-2" aria-busy="true">
      <div className="grass grid min-h-96 place-items-center rounded-lg text-lg font-medium text-chalk">Fetching your team from FPL…</div>
      <div className="rounded-lg bg-panel" />
    </main>
  );
}
