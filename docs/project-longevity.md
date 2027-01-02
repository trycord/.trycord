# Project Longevity

Original six Friday-to-Friday planning windows are preserved below for
historical context. The current delivery target is January 15, 2027 (Romania):
January 2–5 Genesis, Feather, Observatory, Continuum and Sanctuary; January 6–9
Foundry and Marketplace; January 10–12 responsive client and Activities
integration; January 13–15 recovery, release gates and handoff. Unverified gates
remain open rather than becoming completion claims.

Prefer changes that preserve and demonstrate working software. Each week ends in
a tested result, a documented limitation or a dependency, not a feature claim.

| Window | Work | Acceptance gate |
| --- | --- | --- |
| Dec 18–25 | **Genesis.** Architecture and Pi baseline; reuse PM2 and Compose paths. Installer/doctor preflight, service recovery, verified backups, staged updates and migration. | Restore a copy, boot it, authenticate, read retained data; separate Pi measurements and current install checks from simulated results. No blind pulls or destructive migrations. |
| Dec 25–Jan 1 | **Feather + Observatory.** Hardware detection; Feather/Core/Performance profiles first, documented Enterprise/Continuum boundaries; real module shutdown, worker budgets, idle behavior; health, private operations metrics, bounded history, incidents and benchmarks. | Under documented constraints, report resource deltas and prove messages/auth still work during optional job pressure; no public sensitive metrics or unmeasured hardware claims. |
| Jan 1–8 | **Continuum + Sanctuary.** Coordinate existing 1.3 work. Durable receipt/retry/expiry, trust and compatibility; consent-based friendship and DMs first. Review account, role, privacy, moderation, retention and supply-chain controls. Define established E2EE support boundaries. | Two isolated peers verify authorized delivery, blocking, restart/retry, and old-peer fallback. Unvalidated group/media/read-state/identity portability or encryption paths stay explicitly out of the verified release scope. |
| Jan 8–15 | **Foundry + Marketplace.** Reuse developer portal and JS bot SDK; versioned API/scopes, sandbox and SDK coverage. Build on existing community templates with declarative storefront builder, previews, lifecycle, permission checks and publisher/package governance. | An authorized admin edits, previews, publishes and rolls back a storefront; a developer completes a documented test workflow; no arbitrary marketplace code. Python and wider catalogue coverage tracked independently if unverified. |
| Jan 15–22 | **Emberglass, Emberframe + Aether + Ecosystem.** Existing tokens/workspaces; permissions and accessibility for Personal Spaces. Isolate Activity simulation from chat; shared SDK/lifecycle, persistence and configurable budgets without rewriting games. Document optional interoperability for Light and Pulse. | Run keyboard/mobile checks and deliberately stop a disposable Activity worker while chat stays healthy and a saved session recovers. No untested always-on world, forced identity provider or artwork replacement. |
| Jan 22–29 | **Independence + Legacy.** CI and release gates, contributor docs, architectural decisions, technical debt, exports, release support policy, recovery, migration and maintainer succession. | Another maintainer follows the verified install/restore/rollback runbooks using test infrastructure. Publish supported matrix and evidence with remaining gaps. Finish the timebox without claiming every feature is production-ready. |

Critical defensive fixes can advance earlier. No change to a live Pi as a side
effect of local development. No production reset, forced update, release signing
or breaking change disguised as a migration. User theme, content, IDs, federation
and Activities are regression subjects, not modernization collateral.

## Week 1: repository baseline, December 19

Read-only review of source base `efaef05`; not an audit of live credentials,
data or Pi settings.

- **Deployment:** native Node/PM2, image/Compose, distinct service roles and
  existing deploy validation. Two PM2 examples disagree on process name and
  the backend-local file hardcodes a different checkout path than the reference
  Pi (`~/.trycord/backend`, process reported as `trycord`). Prefer fixing
  path and environment handling over a second supervisor.
- **Data and recovery:** SQLite and MySQL are supported; existing SQL
  backup CLI refuses SQLite. Whole-instance recovery also needs uploads,
  configuration, identity and protected secrets, not just a database file.
- **Runtime:** existing jobs, liveness `/health`, database readiness `/ready`,
  status monitor and dedicated voice/TURN path are starting points, not
  duplicated services. Actual process, network, storage and thermal usage
  on the Pi remain unmeasured.
- **Product:** existing auth, roles, WebSockets, federation, Marketplace
  templates, developer routes/JS bot SDK, Personal Spaces, and Aether
  workspaces have existing test and documentation surfaces. Do not equate
  inventory with end-to-end verification or publicly supported capacity.
- **Verification:** deployment static check passed; nine deployment-role tests
  and three SQLite recovery tests passed. Restore drill used a fresh disposable
  instance, signed in as existing fixture users, read an existing private
  message, recovered a local file byte for byte, and denied a non-member.
  No Docker daemon or Pi hardware was used for these tests.
- **Sample only:** disposable x86-64 Linux, Node 24.24, SQLite, jobs disabled,
  no clients. One three-second sample: 85 MiB process RSS; observed startup
  255 ms; two loopback readiness probes returned HTTP 200 in 16 ms and 3 ms.
  This is a tooling smoke check, not a Pi benchmark or production SLO.

## Read-only Pi sample

Run from the checkout on the Pi once the script is available there. Supply the
actual Node process PID and configured port. The sampler reads no dotenv, process
arguments, logs or secrets, prints only aggregate data, and makes two requests to
loopback readiness. Repeat at idle and under a documented representative load.

```sh
cd ~/.trycord/backend
node scripts/longevity-baseline.mjs --pid "$(pm2 pid trycord)" --port 9971 --seconds 30
```

If the port is customized, use that port; omit `--pid` if unsure which PM2 app
to measure. This is diagnostic only and never restarts the server.

## SQLite recovery: verified database slice only

These commands target explicit files. Use the actual database path, not a guessed
default. Set up a private backup directory on approved storage with enough free
space. Restore only to a **new** file in an isolated deployment; never point this
drill at the production instance. A copy containing user data remains sensitive
even with file mode 0600; use approved encrypted storage and transfer separately.

```sh
cd ~/.trycord/backend
node scripts/sqlite-recovery.js backup /actual/instance.sqlite /private/backup/instance-snapshot.sqlite
node scripts/sqlite-recovery.js verify /private/backup/instance-snapshot.sqlite
node scripts/sqlite-recovery.js restore-to-new /private/backup/instance-snapshot.sqlite /private/test/instance.sqlite
```

The backup includes committed WAL data, checks integrity, and never overwrites an
existing file. The tool does not archive uploads, identity, configuration, or
secrets, verify off-site recovery, or activate a restored instance. Do not run
a recovery instance with the same federation identity against live peers.

### Local-media recovery drill

The SQLite CLI does not back up media. This drill covers the native SQLite +
`STORAGE_DRIVER=local` fixture only. In an isolated test clone, stop writes and
background jobs for the entire snapshot window. Back up the DB and copy the
complete configured `UPLOAD_DIR` to a separate private, new directory while
writes remain stopped. Without that common quiet window, the DB can point to
files absent from the capture. Do not copy test data over an existing store.

1. Restore the SQLite snapshot to a fresh DB file and the uploads snapshot to
   a fresh storage directory. Point the disposable server at **both** restored
   paths. Use a distinct test signing secret and database config path, bind to
   loopback, and keep federation, external integrations, and jobs off.
2. Check `/ready`, log in as a fixture member, read known private messages,
   and download known media. Compare its bytes to the fixture. Verify that a
   second authenticated fixture user without membership cannot download it.
3. Treat missing files, bad bytes, a failed login, or incorrect permissions as
   a failed drill, even if `/ready` was green. Keep the source and backups
   private; never use the drill as permission to switch or restart production.

Run the fixture proof from the repository root with installed backend dependencies:

```sh
node --test backend/tests/integration/sqlite-recovery.test.js
```

This does not validate object storage, MySQL, off-site persistence, preservation
of instance identity, or a hot, atomic snapshot across SQLite and media.

## Next Genesis work

Inventory the actual Pi non-invasively; align native service and port detection;
add an explicit installer/doctor preflight and appropriately tested deployment
paths. Validate whole-instance recovery in a disconnected clone (SQLite,
configuration, key material, identity, media, and supported persistent data).
Design the release checker to stage an explicit approved release and reject
unsafe migrations. Download-only fetch is not deployment. Require recovery
evidence before enabling an automatic apply policy. No changes were made to
the Pi or production.

### Read-only update preflight

`node backend/scripts/release-preflight.js --repo . --candidate FULL_LOCAL_COMMIT`
checks checkout cleanliness, Node major, fast-forward direction, and changes
under the known migration/runtime paths. It never fetches or applies an update.
A clean candidate is **manual-review**, not authorized or proven safe.
Run the recovery and staged health gates separately.

### Stage a release and rehearse rollback without switching traffic

1. Record the **exact** current and proposed commits or image digests, lockfile,
   launch method, and private locations of the matched pre-release DB and media
   captures. Keep the known-good release and untouched capture available
   separately. Review the preflight result and the migration contents. If a
   schema change cannot be reversed or older code cannot read the resulting
   schema, assume code-only rollback is **not safe**.
2. Build the trusted candidate in a fresh checkout, never over the running one.
   Start only a disposable staging instance on a separate loopback port with
   its own identity, test secrets, and restored test DB/media paths. Disable
   outbound integrations and background jobs. Allow it to run migrations on
   that disposable DB. Check build output and staging logs. Never point staging
   at production storage, secrets, or live peers.
3. Probe the staging server, then log in with fixtures and exercise at least
   one write, message retrieval after reconnect, and a private file download.
   Compare roles and permissions. Add `--require-client` for a bundled client
   and also open the mounted app and confirm its actual build marker:

   ```sh
   node backend/scripts/release-readiness.js --port 9972 \
     --instance-id genesis-stage --version 1.0.0-rc16
   ```

   Supply the expected ID and version of **your** staged instance. This checks
   only `/ready` and `/api/health`: 127.0.0.1 only, no redirects or tokens, exit
   2 on failure, and no response bodies logged. It detects a wrong instance
   or release version, not a wrong commit with the same version. Record the
   exact build separately. Do not treat HTTP success as approval to release.
4. To rehearse rollback, stop only staging. Leave candidate-mutated files
   intact for investigation. Boot the known-good release in a **second** fresh
   staging instance from new copies of the untouched matching DB and media.
   Repeat the HTTP probe and access checks there. If either restore or rehearsal
   fails, stop and fix the release before scheduling a production change.
5. For a separately authorized production release, agree on the write-freeze
   and cutover plan before any traffic switch. A snapshot rollback discards
   writes after the snapshot (including files and messages). If production has
   accepted writes since then, preserve both states and reconcile explicitly
   before restoring; do not silently overwrite or merge them and do not point
   old code at the migrated DB as a shortcut. Nothing here changes a live
   process, switches traffic, or automatically applies rollback.

The HTTP smoke currently covers a local API/unified process, not a split static
frontend, reverse proxy, real federation, or a full migration/rollback rehearsal
with distinct production releases.

### Two-revision fixture rehearsal (December 19)

A real bundled-app rehearsal ran on local Linux with SQLite and the local
uploads provider. Git archive headers verified known-good
`d766017666e354a7c3cdcd12279be0881a82f4ae` and candidate
`efaef05fea84a4748c7d03ebe34faec6b2b6562d`. Both trusted snapshots built
independently with identical dependency lockfiles. The mounted server served
an actual JS entry asset whose bytes matched that snapshot's local build.
The two asset hashes differed; the package version alone did not identify
the revision.

- The known-good instance wrote a private fixture message and a binary file
  on schema 17; login, message history and exact file bytes were verified.
- With all fixture writes stopped, the candidate booted on a copy of the
  matched DB/media snapshot, applied schema migration 18, read the same
  message and bytes, and then accepted a candidate-only fixture message.
- The previous build booted on a fresh copy of the untouched matching pair:
  schema 17, the previous web build, original message and binary bytes.
  Reopening the **separate** candidate state still served both messages; no
  candidate write was silently carried forward or discarded by the rollback.
  A production rollback with new writes still needs explicit reconciliation.

To reproduce, build the two exact commits in separate trusted directories with
their lockfile dependencies installed, then run from the Genesis checkout:

```sh
TRYCORD_REHEARSAL_OLD=/path/to/built-known-good \
TRYCORD_REHEARSAL_NEW=/path/to/built-candidate \
TRYCORD_REHEARSAL_OLD_SCHEMA=17 TRYCORD_REHEARSAL_NEW_SCHEMA=18 \
node --test backend/tests/rehearsals/sqlite-release-rollback.test.js
```

This fixture checks a revision pair that changes both schema and the served
entry asset. App assets and backend routes were exercised through HTTP, not an
interactive browser. It did not use Pi hardware, a reverse proxy, MySQL or
object storage; it did not test a downgrade against the candidate-mutated DB,
reconcile production writes, or contact live peers.

### Read-only installation doctor

From the repository root, run `npm --prefix backend run doctor -- --sqlite-smoke`
for runtime/dependency checks and an isolated in-memory SQLite native-module
test. The command doesn't parse your .env or open a configured database.
It prints JSON and exits 2 if a requested check fails; use npm's
`--silent` before `run` for JSON without npm's command banner.

For a backend you already started, pass `--port PORT --instance-id ID
--version VERSION` to also confirm the loopback readiness and API's database
status. Use `--require-client` for a deployment that serves the web client
itself (omit for a separate CDN). The target must be explicit, and the doctor
does not follow redirects or print unexpected response data. This does not
verify the public tunnel, a restore, disk space on other volumes, or compatibility
with a remote failover host. It never starts or restarts services.

### Reject the wrong SQLite capture before staging

For a release with a known ledger version, append `--expected-schema N` to
SQLite `backup`, `verify`, or `restore-to-new`. Set `N` from the exact
known-good release's migration ledger. In addition to SQLite integrity, strict
mode checks for Trycord's core tables and a complete applied ledger through
that version. A rejected copy is not published. Without the flag, the tool
still checks SQLite integrity only. A matching ledger does not prove which
instance owns the data, verify uploaded files, or replace the isolated restore
and real login/message/media checks.

### SQLite isolation regression (January 2)

The previous adapter serialized transactions against each other, but not
ordinary queries. A suspended transaction could expose its uncommitted rows
to another request and accidentally roll back that request's successful
write. A deterministic two-request fixture reproduced both behaviors. The
adapter now queues ordinary queries and transactions on the same connection;
transaction-owned calls retain their context, and leaked handles or nested
transactions are rejected. The regression proves reads and independent writes
wait until rollback or commit, plus recovery after rejected operations.
This is a SQLite adapter fix, not a MySQL concurrency guarantee.
