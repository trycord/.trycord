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
local backup before editing. A dedicated backup manager and delegated plugin
installation are not yet available.
