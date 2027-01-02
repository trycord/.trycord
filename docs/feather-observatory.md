# Feather + Observatory — performance configuration preview

The backend still runs as **one authoritative API/gateway process**. Configure
Settings → Limits and performance. Stored changes apply at restart; the runtime
snapshot shows the effective, currently running budget separately from saved
settings. No schema migration, asset migration or new external service is
required for these controls.

## Profiles and worker limits

| Profile | Auto async slots | Explicit slot cap | Claim queries/sec (auto) | Idle polling | Historical backfills in auto mode |
|---|---:|---:|---:|---|---|
| Feather | 1 | 1 | 10 | 1–8 seconds | paused |
| Core | half effective CPUs, up to 8 | 256 | 200 | 1 second | on |
| Performance | half effective CPUs, up to 32 | 256 | 1000 | 0.5–1 second | on |

Explicit slot and per-kind limits are capped; they do not represent 256 CPU
cores. Available parallelism and visible Linux CPU quota (best effort, tightest
visible ancestor) inform auto mode. Concurrency applies to one authoritative
process; this is **not** a new active/active distributed worker protocol.
The claim rate includes empty polls; it is a ceiling, not a promised service
rate. Saturated kinds are excluded before the next database claim. Local claim
and kind reservations are serialized; database compare-and-update still owns
row uniqueness. Local immediate enqueues wake sleepers; other processes and
future scheduled rows are observed by bounded polling. Shutdown wakes sleepers,
waits for running work and closes the CPU executor. Crash recovery of an
in-flight row and a live MySQL deployment still need separate acceptance.

Historical search/link backfill jobs can be paused without marking them failed
or deleting them. Ordinary chat, authentication, new-message search indexing,
link previews and required security cleanup still work. Search writes distinct
words in bounded groups of 100 SQL rows instead of one query per word; actual
SQL tests use SQLite. The standalone status process now tests full response
deadlines, rejects oversized bodies/HTTP-200 offline HTML, honors configured
recovery threshold, ignores disabled targets in overall status, and hides private
probe URL/response values. Public status retains component names, states,
latency and availability; it no longer exposes internal base/target URLs.
Operator-authored incident history remains operator-authored.

## Genuine single/multi CPU modes

The asynchronous job pool is separate from the CPU executor. Off means supported
CPU transforms run on the API thread. On means historical search tokenization
uses real Node worker_threads; only bounded text batches enter workers. They
have empty environment, no database connections, no auth/session keys, and no
arbitrary code API. SQL, auth, gateway and permission checks remain in the
authoritative API process.

- CPU threads: 0 auto, 1–128 requested. Effective count also bounded by profile,
  visible CPU capacity (one core reserved where possible) and conservative
  visible memory estimate. If the machine cannot admit a worker, the effective
  execution mode is single. Thread count is an upper bound, not a promise of
  active threads at idle.
- Workers are lazy, retired after configured idle time, and have a bounded
  pending queue, old/young heap limits and task deadline. The queue saturation
  path fails/retries the durable job rather than piling up unbounded input.
- Historical tokenization is the verified multithread consumer. This does not
  pretend that every API function and MySQL operation is parallel CPU work or
  promise GPU acceleration. Existing game rendering remains on clients.

## Actual settings

All are editable in the existing performance category; none is a display-only
knob. Restart-required metadata is authoritative.

- Resource profile, asynchronous worker slots, concurrent jobs per kind.
- Database claim rate, minimum/maximum idle polling (effective minimum 100ms;
  zero uses profile defaults; upper interval cannot be below lower interval).
- Optional historical backfills auto/on/off; search batch (auto or up to 5,000)
  and subsequent delay, historical link sweep batch (auto or up to 500) and cadence.
- Federation outbound/inbound work and historical preview concurrency caps
  (also constrained by the global pool).
- Real CPU multi-threading toggle, CPU thread ceiling, heap, queue and idle
  lifetime. Threads are never allocated merely because a high ceiling is saved.
- Private metrics enable, cadence (1s–5min), bounded history (1–1,440 samples).
- The existing general request-rate control remains available. MySQL connection
  pool configuration remains in the existing database console because it is
  applied before settings load and must respect account/host limits; OS/PM2
  memory limits and hardware device controls remain deployment configuration.

## Live Observatory

Open the Limits and performance area to see the running backend's six graph
panels: CPU and event loop utilization, process memory, worker activity, CPU
pool pressure, job throughput, and database claim activity. All curves use
measured values; job rates are differences of counters over observed time.
The 5-minute, 15-minute, hourly and all-retained views show only retained
history, which is held in memory and resets on backend restart. Four utilization rings summarize process CPU share of visible CPU capacity, process RSS share of visible memory, active job slots, and current CPU tasks against the configured thread ceiling. Missing or zero capacity is unavailable, not fabricated as 0%.

Live mode automatically reads only while the view is visible, using the
configured sampling cadence (minimum 2 seconds, maximum 30 seconds for
HTTP polling); there is one outstanding read, an 8-second timeout, error
backoff, and explicit pause/resume and refresh. Authentication/authorization
failure clears the view. Live metric access is audited once per operator per
minute, while explicit reads remain individually audited. Metrics have their
own rate-limit budget and the same platform-admin permission. There are no
new history queries or historical storage writes. This is process telemetry,
not whole-host or GPU telemetry.

## Backend restart

The performance screen offers a discrete confirmed action, not an ordinary
setting write. Only a wildcard platform admin can request it. The CLI must be
explicitly configured with `TRYCORD_SELF_RESTART=pm2` or `systemd` and matching
supervisor markers. Before enabling, verify the external supervisor actually
relaunches this process on exit code 75. Standalone/imported test boots do not
enable it. An exact per-boot challenge, confirmation, audit record and dedup
guard precede an audited graceful drain/exit. No shell command, code pull or
other service restart; current installed build runs normal startup/migration
checks on relaunch. A lost response is uncertain, not a reason to retry.

## Private evidence

Fresh local b503634 source, no game/engine code changed. 48 focused + deployment,
auth, messaging and runtime/restart backend tests passed; 18 frontend tests,
strict TypeScript and full isolated frontend production build passed. Built
dashboard authenticated against the actual disposable backend in Chromium
1440px and iPhone-shaped 390px. Fixed real mobile horizontal overflow; final
390px document fits 390px. Saved multithreading toggle persisted and indicated
restart pending. No physical iPhone or live Pi perf benchmark. Backend CLI
restart verified by a local parent fixture that observes exit 75, launches a
fresh PID against same SQLite file, verifies login and retained message, rejects
stale nonce and records one audit. Actual PM2/systemd relaunch on Pi unverified.

An unrelated existing configuration ownership test fails on unchanged main for
voice.dmVideo; reproduced on clean baseline. The deployment checks pass after
building the client. A 12-second idle comparison records actual job claim
queries and separate CPU/RSS/wake numbers; tiny software-cloud runs are not
a physical Pi CPU/memory guarantee. No migrations, live config, push, signing
or public deployment were performed.

## Confirmed outage observations (local Longevity checkpoint, Jan 1)

The independent monitor now retains one latest confirmed outage per enabled
component in `/status.json` as `observedOutage` (null until observed). The
`startedAt` timestamp is confirmation at the failure threshold, not an estimate
of the actual interruption; `recoveredAt` stays null until the configured
consecutive timely checks pass. Intermittent success, slow responses and repeated
failures retain the same outage episode and down state rather than generating
duplicate recoveries. A later confirmed outage replaces the prior episode.
No probe URLs, response content or account data enter this field. Memory use is
constant per configured component, and observations reset on monitor restart.
They are not durable incident history, outbound notifications, or automatically
published operator-authored notices. No production configuration is required.
