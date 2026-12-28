# Scheduled work proposal

Approval pending. Counts assume the checked-in schedules are enabled, one delivery per tick, all three HTTP requests attempted, and no manual calls, retries or internal fan-out. Actual execution, database wake time and costs require telemetry.

## Option A — retain the three-hour worker

Retire only the midnight Vercel drain after verifying Cloudflare delivery, alerts and recovery ownership. This removes the midnight overlap but loses the independent daily fallback. At 30 days the worker still runs 240 times and scheduled Vercel requests fall from 750 to 720.

## Option B — six-hour worker

After option A, change both the Wrangler trigger and the scheduled handler's exact cron comparison from `0 */3 * * *` to `0 */6 * * *`. Update the worker tests together. Keep the manually authorized recovery path. Check for due watchlists before draining if refresh work depends on the drain.

| Scheduled events | Current per day | Proposed per day | Current 30 days | Proposed 30 days |
| --- | ---: | ---: | ---: | ---: |
| Cloudflare worker | 8 | 4 | 240 | 120 |
| Vercel drain including midnight | 9 | 4 | 270 | 120 |
| Vercel engagement | 8 | 4 | 240 | 120 |
| Vercel watchlists | 8 | 4 | 240 | 120 |
| Vercel total | 25 | 12 | 750 | 360 |

For D UTC days, total scheduled executions across both providers go from 33D to 16D. For 28, 29, 30 and 31 days respectively that is 924 to 448, 957 to 464, 990 to 480 and 1,023 to 496. Provider counts have different prices. A request does not imply a database wake.

Time to the next scheduled attempt can approach six hours instead of three. Delivery windows can be missed, queues can accumulate, and retries or stale locks can extend the delay. Keep the faster cadence if job recovery or notification targets require it.

## Verification and rollback

Before rollout, record successful ticks by endpoint, empty runs, oldest queued job, oldest overdue alert, notification delivery by local time, errors and Neon active minutes. Test synthetic overdue work, duplicate delivery, failed ticks and manual recovery in isolation. Agree on maximum delays first. Compare equivalent weekday windows after each step. Restore the previous handler and schedule together if a window is missed, backlog grows or delivery fails. Restore the daily fallback if needed. Do not replay notifications blindly.

## Idle traffic

A continuously visible signed-in tab with both pollers mounted has 43,200 one-minute sync opportunities and 21,600 two-minute notification opportunities in 30 days, excluding initial loads and wake events. Hidden tabs suppress these network polls. Actual requests depend on state, browser throttling and caching. Measure visibility and active tabs before considering one elected polling tab per account or longer idle intervals. Keep focus refresh and test leader loss, sign-out and account switching. Check database health probes and engagement log cleanup independently. A two-minute database-backed poll can keep a five-minute autosuspend timer from expiring even with fewer scheduled jobs.
