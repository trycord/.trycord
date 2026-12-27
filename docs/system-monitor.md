# System Monitor and Trycord SMP

Instance Admin → Infrastructure → System Monitor (direct entry `/admin/system-monitor`). This uses host metrics available to the backend OS namespace, not the application-only Observatory measurements. Container deployments may see container limits or namespaces and do not reach a different host. Missing sensors are reported as unavailable; no fan or hardware controls exist. A bounded five-minute in-browser history uses existing snapshots only (no extra requests). CPU and RP1 ADC temperature readings are separated; RP1 is uncalibrated and CPU warning bands do not apply to it.

Minecraft control is disabled by default and requires the backend to run on the same host, as the same non-root account as the existing PM2 `trycord-smp` service. Configure these environment variables on the backend host (use actual local paths):

```dotenv
TRYCORD_SMP_ENABLED=true
TRYCORD_SMP_DIRECTORY=/home/ultim/trycord-smp
TRYCORD_SMP_PM2_HOME=/home/ultim/.pm2
TRYCORD_SMP_PM2_BINARY=/usr/local/bin/pm2
```

Find the PM2 executable with `command -v pm2`. The service must already exist, be in fork mode, have the configured working directory, and launch Java with `-jar paper.jar`. No service is created or deleted by the dashboard. For safe stop and restart configure `kill_timeout: 60000` in the service's PM2 ecosystem definition (at least 30000 ms is required); retain the original Java arguments, working directory and Minekube environment. Changes require the ordinary host-admin update/restart procedure. Start, stop and restart are explicit administrative operations, audited and scoped to the verified process ID. Minecraft console allows a bounded set of single-line Minecraft commands, not shell commands. Other commands continue to require local PM2 console. The log viewer reads only the server's `logs/latest.log`, shows at most 200 lines, and redacts common secret-bearing lines and IPv4/IPv6 addresses, including login socket ports. Never put credentials into Minecraft chat or commands.

### Minecraft management (RC24)
The Minecraft management panel includes scoped player administration, existing
server.properties settings, safe YAML/JSON configuration files for Paper/Bukkit/
Spigot and common installed plugins, and an installed-JAR inventory. It uses
the existing authenticated admin routes and local PM2 verification. Configuration
saves require a stopped process (PID zero), explicit confirmation, a matching
SHA-256 revision, and an audit record. Writes use anchored Linux file
descriptors, no-follow opens, bounded UTF-8 reads, and atomic replacement.
Secret-bearing or execution-related configuration files are rejected; arbitrary
filesystem paths, JAR upload/execution, password-bearing settings and host shell
commands are not supported. The next server startup applies settings. Keep a
local backup before editing. See the offline world-backup manager below.


### Plugin deployment and service credentials (RC25)

The Plugins tab stages a single JAR (16 MiB maximum, eight staged files,
60-minute staging lifetime). It checks ZIP metadata, rejects path traversal,
encrypted or duplicate entries and symlinks, and reads only the bounded Paper
plugin descriptor. The SHA-256 digest identifies the reviewed upload; it **does
not** establish trust or prove the plugin's behavior or compatibility.

Local environment switches, disabled by default:

* `TRYCORD_SMP_PLUGIN_STAGE_ENABLED=true`
* `TRYCORD_SMP_PLUGIN_INSTALL_ENABLED=true`
* `TRYCORD_SMP_ALLOW_SAME_UID_PLUGIN_INSTALL=true`
* `TRYCORD_SMP_SERVICE_TOKENS_ENABLED=true`

The existing SMP local PM2 verification must also pass. The third switch
explicitly acknowledges that the backend and Minecraft presently share one OS
account: arbitrary plugin code can access that account's data, including
Trycord files. Prefer a separate Minecraft account and isolated hosting
architecture before delegating installations; this release does not provide
cross-account process control. Do not enable installation for untrusted tools.

Stop Paper normally, review its staged digest, explicitly confirm installation,
and optionally approve replacement of an existing filename. Replacement makes
a bounded local backup in `.trycord-plugin-backup`. Installation does not start
or restart Minecraft. The plugin inventory reports files, not loaded status.

Service credentials are temporary, revocable and bound to this backend process
and the fixed trycord-smp service; they are not Trycord sessions, cannot use
general admin endpoints, and become invalid on backend restart or when their
issuer loses platform administration permission. They are stored as SHA-256
hashes in process memory; the secret is shown once at issuance. Use a secure
credential manager, never chat or logs. Scopes are read, stage, install. TTL is
5–120 minutes, maximum ten active credentials.

The credential-specific API expects `Authorization: Bearer <service token>`:

* `GET /api/smp-service/status` (read scope)
* `POST /api/smp-service/stage` multipart form: field `plugin`, JAR file
  (stage scope). Returns ID, plugin metadata and digest.
* `POST /api/smp-service/install` JSON:
  `{"id":"<staged-id>","sha256":"<reviewed-digest>","confirmation":"install-plugin","replace":false}`
  (install scope, stopped Paper, explicit local risk opt-in).
* Revoke credentials through the authenticated administration panel.

Credentials do not authorize lifecycle operations or access to the host file
manager. The backend's existing authentication and rate limits continue to
protect administrative issuance and revocation. No arbitrary download URLs or
remote shells are accepted.

### Offline world backups and host file manager (RC26)

The Minecraft Backups tab creates a bounded, asynchronous gzip/tar archive
of the configured Minecraft world plus existing Nether and End folders. Paper
must be stopped with a zero PID. The dashboard shares the Minecraft operation
lock and regularly verifies the local PM2 identity while archiving, aborting
if it changes. Archives contain world data only: server credentials, plugin
files and session locks are excluded. Symlinks and special files are rejected.
Keep a maximum of five archives, at most 30,000 entries, 1 GiB source data and
256 MiB compressed; an additional 128 MiB free disk reserve is required.
The compression job is time-bounded. Interrupted temporary files are cleaned
on future backup attempts; complete archives are never automatically deleted.
Admin-only downloads and explicit revision-specific deletion are available.
There is no automated restore: restore manually into a separate stopped
server environment and verify the world before replacing a production world.

The separate Host files tab is disabled by default and has no access to the
service-token API. Configure explicit local roots in the backend environment:

```bash
TRYCORD_HOST_FILES_ENABLED=true
TRYCORD_HOST_FILES_ROOTS=[{"id":"wiki","label":"BS wiki","kind":"wiki","mode":"write","path":"/home/USER/trycord-wiki","allowHtml":false},{"id":"smp","label":"SMP config","kind":"smp","mode":"read","path":"/home/USER/trycord-smp"},{"id":"site","label":"Trycord static deployment","kind":"deployment","mode":"read","path":"/home/USER/.trycord/frontend"}]
```

Replace the example paths with actual canonical directories owned by the
non-root backend account. Roots must be under that account's home, /srv, or
/var/www, and cannot point to the home itself or system/sensitive directories.
SMP and deployment roots are read-only; the existing Minecraft configuration
editor is the correct way to make stopped-server configuration edits. A
writable wiki root must be a dedicated static output directory, not a Git
checkout, executable application, or server root. Set `allowHtml:true` only
if the owner explicitly accepts writes to active browser content.

Browse existing permitted files, edit UTF-8 text up to 256 KiB with revision
checks, upload bounded files up to 8 MiB without overwriting existing names,
create directories, download permitted files and explicitly delete individual
files. No recursively destructive operations, unrestricted shell, executables,
SSH credentials, JARs, SVGs or arbitrary OS paths. The manager rejects linked
files, reserved secrets/code directories, sensitive text and invalid raster
signatures. The scanner is defense in depth, not a proof that content is
public: configure only roots whose contents you are willing to expose to
platform administrators. File paths and operation metadata, never file
contents, are audited. Absolute root paths are not returned to the frontend.
