# AI log: what went wrong and how it was caught

| # | Phase | What was wrong | How it was caught | Fix |
|---|---|---|---|---|
| 1 | 1 | Plan assumed FPL's team strength ratings could feed the fixture model. This season `strength` is null and the attack/defence ratings are all 0. | Looked at the live API response instead of trusting how it worked last season | Columns left out of the schema; we calculate team strength from results in Phase 2 |
| 2 | 1 | First test run failed on fixtures: scores arrived as "0.0", not 0. | Ran the script against a real database | The fault was in the test data (a CSV copy), not the script. Fixed the test data and left the script strict |
| 3 | 1 | The AI said connecting GitHub was enough for it to push code. Reading worked, writing was refused. | The push failed with a 403 | Installed the Claude GitHub App on this repo only |

Verified 24 Dec 2026: the first GitHub Actions run fetched live FPL data and stored it. FPL did not block GitHub's servers.
