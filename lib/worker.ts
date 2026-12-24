// Runs the searches off the main thread, so the page never freezes.
import { Advisor, type Limits, type Pick, type State } from "./advice.ts";
import { analyse, chipWeek, seasonPlan } from "./season.ts";
import type { ChipState } from "./team.ts";

export type Question =
  | { kind: "advise"; state: State }
  | { kind: "season"; state: State; chips: ChipState[]; nextGw: number; remaining: number; picked: State | null }
  | { kind: "analyse"; state: State; weeks?: number }
  | { kind: "chip"; state: State; chip: "freehit" | "wildcard"; mine: State | null }
  | { kind: "fit"; state: State; player: number; weeks?: number };

export type Answers = {
  chip: ReturnType<typeof chipWeek>;
  advise: ReturnType<Advisor["advise"]>;
  season: ReturnType<typeof seasonPlan>;
  analyse: ReturnType<typeof analyse>;
  fit: ReturnType<Advisor["fit"]>;
};

let advisor: Advisor;

self.onmessage = ({ data }: MessageEvent<{ pool: Pick[]; limits: Limits } | { id: number; question: Question }>) => {
  if ("pool" in data) {
    advisor = new Advisor(data.pool, data.limits);
    return;
  }
  const { id, question: q } = data;
  try {
    const answer =
      q.kind === "advise" ? advisor.advise(q.state)
        : q.kind === "season" ? seasonPlan(advisor, q.state, q.chips, q.nextGw, q.remaining, q.picked)
          : q.kind === "analyse" ? analyse(advisor, q.state, q.weeks)
          : q.kind === "chip" ? chipWeek(advisor, q.state, q.chip, q.mine)
            : advisor.fit(q.state, q.player, q.weeks);
    self.postMessage({ id, answer });
  } catch (error) {
    self.postMessage({ id, error: String(error) });
  }
};
