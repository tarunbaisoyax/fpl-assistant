// Runs the model over every remaining gameweek. Used by the scheduled job.
import { availability, buildModel, type Fixture, type Game, type Scoring, type Who } from "./model.ts";

const round = (n: number, places = 2) => Number(n.toFixed(places));
const LAST_GAMEWEEK = 38;

export function forecastAll(games: Game[], fixtures: Fixture[], people: Who[], scoring: Scoring, next: number, now: Date) {
  const model = buildModel(games, fixtures, people, scoring, next);
  const weeks = Array.from({ length: LAST_GAMEWEEK - next + 1 }, (_, n) => next + n);
  const inWeek = new Map(weeks.map((gw) => [gw, fixtures.filter((f) => f.gw === gw)]));

  const players = people.map((p) => {
    const points = weeks.map((gw, ahead) => {
      let total = 0;
      for (const f of inWeek.get(gw)!) {
        const home = f.home === p.team;
        if (!home && f.away !== p.team) continue;
        const fit = availability(p, ahead, new Date(f.kickoff ?? now), now);
        total += model.match(p, home ? f.away : f.home, home, fit, ahead).points;
      }
      return round(total);
    });
    // The detail behind the next gameweek's number, summed over a double.
    const detail = { start: 0, goals: 0, assists: 0, clean: 0 };
    for (const f of inWeek.get(next)!) {
      const home = f.home === p.team;
      if (!home && f.away !== p.team) continue;
      const m = model.match(p, home ? f.away : f.home, home, availability(p, 0, new Date(f.kickoff ?? now), now));
      detail.start = Math.max(detail.start, m.start);
      detail.goals += m.goals;
      detail.assists += m.assists;
      detail.clean = Math.max(detail.clean, m.cleanSheet);
    }
    return {
      player_id: p.id, from_gameweek: next, points,
      start_chance: round(detail.start), goals: round(detail.goals),
      assists: round(detail.assists), clean_sheet: round(detail.clean),
    };
  });

  const ids = [...new Set(fixtures.flatMap((f) => [f.home, f.away]))];
  const teams = ids.map((team) => {
    const sum = (side: "for" | "against") =>
      weeks.map((gw) =>
        round(inWeek.get(gw)!.reduce((total, f) => {
          const home = f.home === team;
          if (!home && f.away !== team) return total;
          const other = home ? f.away : f.home;
          return total + (side === "for" ? model.goalsFor(team, other, home) : model.goalsFor(other, team, !home));
        }, 0)),
      );
    return { team_id: team, from_gameweek: next, scored: sum("for"), conceded: sum("against") };
  });
  return { players, teams };
}
