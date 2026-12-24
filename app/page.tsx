import Header from "@/components/Header";
import { Markings } from "@/components/Pitch";
import TeamForm from "@/components/TeamForm";

export default function Home() {
  return (
    <div className="mx-auto flex min-h-dvh max-w-[1800px] flex-col gap-3 p-3">
      <Header page="home" />
      <main className="grass relative flex flex-1 items-end overflow-hidden rounded-lg sm:items-center">
        <Markings />
        <div className="relative w-full max-w-xl bg-page p-6 sm:mx-auto sm:rounded-lg sm:p-8">
          <h1 className="text-4xl font-semibold leading-tight sm:text-5xl">See your FPL team clearly</h1>
          <p className="mt-3 text-lg leading-6 text-muted">
            Bring in your team to see how your season compares, what you have left to spend, and to try out transfers before you make them.
          </p>
          <TeamForm />
        </div>
      </main>
    </div>
  );
}
