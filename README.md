# FPL Assistant

A Fantasy Premier League squad builder and strategy tool. Learning project, built with AI on free tiers only.

- **Data:** GitHub Actions fetches FPL's public API four times a day and stores it in Supabase. Pages read Supabase, never FPL.
- **Principle:** code does the maths; the LLM only explains the numbers.
- **Forecast:** `lib/model.ts` estimates points from expected minutes, chances created, team strength, home advantage and injuries. Tuned on 2025-26 only. On GW6 to GW16 of 2026-27, which it had never seen, its top 30 players averaged 4.6 points a gameweek against 3.8 for the 30 in best form. Rerun it with `npm run backtest`.
- **Advice:** `lib/advice.ts` and `lib/season.ts` search for the best transfers, line-up and chip weeks. Played through the whole of 2025-26 from several starting squads, following it scored about 220 points more than never transferring. Chasing form scored less than doing nothing.
- **Setup:** [docs/SETUP.md](docs/SETUP.md)
- **What the AI got wrong:** [docs/AI_LOG.md](docs/AI_LOG.md)

Unofficial. Not affiliated with the Premier League.
