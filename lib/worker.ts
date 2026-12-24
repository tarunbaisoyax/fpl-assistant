// Runs the searches off the main thread, so the page never freezes.
import { Advisor, type Limits, type Pick, type State } from "./advice.ts";
import { analyse, seasonPlan } from "./season.ts";
import type { ChipState } from "./team.ts";

export type Question =
  | { kind: "advise"; state: State }
  | { kind: "season"; state: State; chips: ChipState[]; nextGw: number; remaining: number }
  | { kind: "analyse"; state: State }
  | { kind: "fit"; state: State; player: number };

export type Answers = {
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
        : q.kind === "season" ? seasonPlan(advisor, q.state, q.chips, q.nextGw, q.remaining)
          : q.kind === "analyse" ? analyse(advisor, q.state)
            : advisor.fit(q.state, q.player);
    self.postMessage({ id, answer });
  } catch (error) {
    self.postMessage({ id, error: String(error) });
  }
};
