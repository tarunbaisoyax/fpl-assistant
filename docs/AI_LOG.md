# AI log: what went wrong and how it was caught

| # | Phase | What was wrong | How it was caught | Fix |
|---|---|---|---|---|
| 1 | 1 | Plan assumed FPL's team strength ratings could feed the fixture model. This season `strength` is null and the attack/defence ratings are all 0. | Looked at the live API response instead of trusting how it worked last season | Columns left out of the schema; we calculate team strength from results in Phase 2 |
| 2 | 1 | First test run failed on fixtures: scores arrived as "0.0", not 0. | Ran the script against a real database | The fault was in the test data (a CSV copy), not the script. Fixed the test data and left the script strict |
| 3 | 1 | The AI said connecting GitHub was enough for it to push code. Reading worked, writing was refused. | The push failed with a 403 | Installed the Claude GitHub App on this repo only |
| 4 | 1 | The AI's usual way of caching pages (`export const revalidate`) does not fit this version of Next.js, which uses `"use cache"` instead. | Read the docs bundled with the installed version before coding | Used `"use cache"` with `cacheLife` |
| 5 | 1 | First squad builder layout was 22px too wide on a 1024px laptop window. | Measured the page at six screen sizes in a real browser | Hid the Points column at that width |
| 6 | 2 | At 1280x620 the forwards overlapped the bench. The automated size check passed, because it only measured each row on its own. | Looked at the screenshot | Changed the layout, and added a check that compares the pitch with the bench |
| 7 | 2 | A player selected in one squad could stay selected after opening another, because Next.js keeps previous pages alive in the background. | A browser test found two copies of the page | A selection now belongs to one squad |

Verified 24 Dec 2026: the first GitHub Actions run fetched live FPL data and stored it. FPL did not block GitHub's servers.
