# Phase 1 setup

## 1. Accounts (all free, no card)

- GitHub: you have this.
- Supabase: sign in with GitHub. New project > region Mumbai (ap-south-1).
  Leave "Automatically expose new tables" off; the schema handles access itself.
- Vercel: you have this. Not needed until the squad builder is deployed.
- Gemini or Groq: skip until Phase 3.

Needs Node 22 or newer: `node -v`.

## 2. Repo

Create the app first, because create-next-app refuses a folder that has files in it.

    npx create-next-app@latest fpl-assistant --ts --app --eslint --tailwind --no-src-dir --import-alias "@/*" --use-npm
    cd fpl-assistant
    npm install @supabase/supabase-js
    cp -R ~/Downloads/fpl-phase1/. .
    cp env.example .env.local

The trailing `/.` in the cp line matters: it includes the hidden `.github` folder.

    fpl-assistant/
      app/                      the page
      components/               pitch, player table, squad builder
      lib/squad.ts              every squad rule, with tests in squad.test.ts
      lib/team.ts               free transfers, selling prices, chips, with tests
      lib/entry.ts              reads one FPL team by ID, cached for 10 minutes
      lib/model.ts              the points forecast
      lib/advice.ts, season.ts  transfers, chips, squad comparison (run in lib/worker.ts)
      lib/data.ts               reads Supabase, cached for 30 minutes
      lib/store.ts              saves squads in the browser
      scripts/ingest.mjs        FPL -> Supabase
      supabase/migrations/      schema, as numbered SQL files
      .github/workflows/        the schedule
      docs/                     this file and the AI log
      .env.local                your keys, never committed

## 3. Database

Supabase > SQL Editor > paste `supabase/migrations/0001_init.sql` > Run.

## 4. Keys

Put these in `.env.local`:

- SUPABASE_URL: the project URL, `https://xxxx.supabase.co`, with nothing after it.
- SUPABASE_SECRET_KEY: Project Settings > API Keys > secret key (`sb_secret_...`).

## 5. First run

    node --env-file=.env.local scripts/ingest.mjs

Expect 20 teams, 4 positions, 38 gameweeks, 650+ players, 500+ snapshots, 380 fixtures, 8 chips, then "Done".
Check in the SQL Editor:

    select p.web_name, t.short_name, p.now_cost / 10.0 as price, p.form
    from players p join teams t on t.id = p.team_id
    where p.can_select order by p.form desc limit 10;

## 6. Automate

1. Push to a **public** GitHub repo.
2. Repo > Settings > Secrets and variables > Actions > add SUPABASE_URL and SUPABASE_SECRET_KEY.
3. Actions tab > Ingest FPL data > Run workflow. Do this once by hand before trusting the schedule.

## 7. Deploy

Vercel > Add New > Project > import `fpl-assistant` > Deploy. No environment variables are needed:
the site uses only the public read-only key, which is in `lib/config.ts`.
Every push to `main` then redeploys by itself.

## Commands

    npm run dev      # the site at http://localhost:3000
    npm test         # rules, forecast and advice tests
    npm run backtest # how accurate the forecast has been
    npm run lint

## If it fails

| Message | Cause |
|---|---|
| permission denied for table | Publishable key used instead of secret, or the SQL was not run |
| FPL returned HTTP 403 in Actions but works on your Mac | FPL is blocking GitHub's servers; tell Claude, we move the fetch |
| Skipped: FPL is updating | Normal around deadlines; the next run catches up |
| Unexpected FPL data | FPL changed its API; your old data is untouched |
| Database holds 2026-27 but ... | New season started; empty the tables first |
