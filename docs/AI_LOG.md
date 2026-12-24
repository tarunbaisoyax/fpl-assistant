# AI log: what went wrong and how it was caught

| # | Phase | What was wrong | How it was caught | Fix |
|---|---|---|---|---|
| 1 | 1 | Plan assumed FPL's team strength ratings could feed the fixture model. This season `strength` is null and the attack/defence ratings are all 0. | Looked at the live API response instead of trusting how it worked last season | Columns left out of the schema; we calculate team strength from results in Phase 2 |
| 2 | 1 | First test run failed on fixtures: scores arrived as "0.0", not 0. | Ran the script against a real database | The fault was in the test data (a CSV copy), not the script. Fixed the test data and left the script strict |

Not yet verified: the script against the live FPL API from GitHub's servers. Tested only against a copy of 2026-27 data.
