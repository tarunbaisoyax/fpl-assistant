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
| 8 | 2 | FPL's own recorded forecasts looked far better than ours (top 30 averaged 6.7 points against 4.7). They had been saved after the matches, so they already knew the results. | It was too good to be true | Dropped the comparison and used recent form as the benchmark |
| 9 | 2 | The transfer search sometimes rated three transfers below two, which can't be right when the third is optional. Unaffordable ideas were crowding out good ones. | Read the numbers on the finished screen | Always keep the best affordable ideas, and added a test |
| 10 | 2 | The season plan put Free Hit in the same week as permanent transfers, wasting them. | Read the plan as an FPL player would | Free Hit now goes in a week without transfers |
| 11 | 2 | Advised permanent transfers when the user was playing Free Hit. FPL hides chips and transfers until the deadline, and the AI noted the limit in small print instead of asking. | The user spotted it | The site now asks about chips and transfers already made, and every page uses the answer |
| 12 | 2 | Points hits weren't taken off the gameweek forecast, so "2 transfers" could look better than it was. | Using the site with a stranger's team | Forecasts are shown after hits |
| 13 | 2 | Opening a rival's team replaced "My team". | Using the site as a new user | Only the first team is remembered, until you choose to change it |
| 14 | 2 | After a deadline, advice could stay on the old gameweek until the next data fetch, up to six hours or more. | Walked through a full gameweek | The next gameweek now comes from the clock |
| 15 | 2 | With Free Hit on, the squad builder judged players over six gameweeks when only one counted. | Tested the Free Hit flow end to end | Judged on one gameweek |

Checked, not a bug: the first advice included selling Haaland. Past forecasts for expensive players matched their real scores (Haaland 7.0 forecast, 7.2 actual in 2025-26), so the site keeps the advice, warns that most managers own him, and lets you lock him in.

Verified 24 Dec 2026: the first GitHub Actions run fetched live FPL data and stored it. FPL did not block GitHub's servers.
